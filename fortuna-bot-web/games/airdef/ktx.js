// Сжатые текстуры KTX2 (tools/airdef-tex/ktx.js): в памяти видеокарты в 4-8 раз меньше JPEG/WebP. Транскодер Basis
// (vendor/basis, three r128) переводит в формат устройства: ASTC (iPhone, Mac), BC7/BC3 (ПК), ETC2 (Android).
// Нет поддержки, ?ktx=0 или ошибка загрузки - вызывающий берёт прежний JPEG/WebP.
/* global THREE */
import { KTX2Loader } from './vendor/basis/KTX2Loader.js?v=20261209c';
import { zstdReset } from './vendor/basis/zstddec.module.js';
import { assetsBase } from './offline.js?v=20261209c';
const V = '20261022c';
// своя версия у перепечённых текстур (остальные игрокам заново не качать): импосторы деревьев - свои деревья, 2026-11-08
const VN = Object.fromEntries(['tr_city_a', 'tr_city_n', 'tr_city_a_lo', 'tr_city_n_lo', 'tr_winter_a', 'tr_winter_n', 'tr_winter_a_lo', 'tr_winter_n_lo'].map((n) => [n, '20261108h']).concat(['city2', 'winter2', 'autumn2'].flatMap((n) => ['a', 'n', 'a_lo', 'n_lo'].map((q) => [`tr_${n}_${q}`, '20261125d']))).concat(['sgt_c', 'sgt_n', 'spt_c', 'spt_n', 'sga_c', 'sga_n', 'sgw_c', 'sgw_n'].flatMap((n) => [`${n}_hi`, `${n}_lo`]).map((n) => [n, '20261125f'])).concat(['gt_c', 'gt_n', 'pt_c', 'pt_n', 'dc', 'dn', 'mt'].flatMap((n) => [`${n}_hi`, `${n}_lo`]).map((n) => [n, '20261116a']))); // свои атласы земли и дорог (city-render.js GT_V)
let L = null, META = null;
export function ktxInit(renderer) {
  R = renderer;
  if (L || !renderer || typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') return;
  if (typeof location !== 'undefined' && /[?&]ktx=0/.test(location.search)) return;
  try { L = new KTX2Loader().setTranscoderPath(new URL('./vendor/basis/', import.meta.url).href).detectSupport(renderer); } catch (e) { L = null; console.warn('KTX2 недоступен:', e.message); }
  // телефон: потоков распаковки 2, не 4 - у каждого своя память WASM под самую большую текстуру (4096 - десятки МБ), она сама не сжимается
  if (L && TOUCH) L.setWorkerLimit(2);
}
export const ktxOn = () => !!L;
// телефон: после загрузки на видеокарту копия уровней в памяти JS больше не нужна (как у моделей, models.js) - листы взрывов 4096 и земля
// держали её зря (до ~140 МБ, 2026-10-23); потеря контекста WebGL в бою - ktxRestore, вне боя main.js перезагружает страницу
const TOUCH = typeof matchMedia === 'function' && typeof location !== 'undefined' && (/[?&]touch=1/.test(location.search) || matchMedia('(pointer: coarse)').matches);
// again() - та же текстура заново (из кэша): после потери контекста WebGL в бою three грузит текстуры на видеокарту снова - из пустых уровней
// вышли бы чёрные земля, деревья и листы взрывов (ktxRestore возвращает уровни в тот же объект: ссылки материалов не меняются)
const KEEP = new Set();
// телефон: текстура, которая ещё не рисовалась (листы взрывов до первого взрыва, текстуры моделей в кэше, земля до боя), держала уровни в памяти JS
// до первого показа - в меню и в начале боя это ~170 МБ сверх видеокарты (Mark 2026-11-27: вылеты в «Исследованиях» и в начале боя). Через PRIME мс
// после загрузки - сразу на видеокарту (настройки повтора и фильтров вызывающие ставят в then() сразу, до этого срока), onUpdate освобождает уровни
// ОТКЛЮЧЕНО 2026-11-29 (Mark: «после последних правок игра стала вылетать очень часто»): на iPhone память видеокарты - в том же пределе, ранняя загрузка
// всех текстур (и тех, что в бою не нужны) поднимала пик. Включить для проверки - ?prime=1
const PRIME = typeof location !== 'undefined' && /[?&]prime=1/.test(location.search) ? 2500 : 0;
let R = null;
export function ktxFree(t, again) { // ktxBytes - для замеров
  t.ktxBytes = (t.mipmaps || []).reduce((s, m) => s + (m.data ? m.data.byteLength : 0), 0);
  if (TOUCH) {
    t.onUpdate = () => { t.mipmaps = []; };
    // слабая ссылка: сильная держала каждую текстуру (и уровни ещё не показанных) до конца страницы, даже выброшенную - ~70 МБ в меню «Речного узла» (замер 2026-12-08)
    if (again) { const k = { r: typeof WeakRef === 'function' ? new WeakRef(t) : { deref: () => t }, again }; KEEP.add(k); t.addEventListener('dispose', () => KEEP.delete(k)); }
    if (PRIME > 0) setTimeout(() => { if (R && R.initTexture && t.mipmaps && t.mipmaps.length && !(R.properties && R.properties.get(t).__webglTexture)) try { R.initTexture(t); } catch (_) { /* потеря контекста - three загрузит при показе */ } }, PRIME);
  }
  return t;
}
// по одной и сразу на видеокарту (initTexture → onUpdate снова освобождает): разом - пик памяти в сотни МБ на телефоне, который только что потерял
// контекст, а уровни текстур, не нужных в этом бою, висели бы до конца боя. Возвращаются только бывшие на видеокарте (уровни пусты); повторный вызов,
// пока очередь идёт, - не удваивает её
let restoring = false, rerun = false;
export const ktxBusy = () => restoring || rerun; // идёт возврат текстур после потери контекста (запечённая земля ждёт, ground-bake.js)
export async function ktxRestore(renderer) {
  if (restoring) { rerun = true; return; } restoring = true; // контекст потерян ещё раз, пока шла очередь, - пройти её снова после
  try {
    for (const k of KEEP) {
      const t = k.r.deref(); if (!t) { KEEP.delete(k); continue; } // текстура уже никому не нужна
      if (t.mipmaps && t.mipmaps.length) continue;
      try { const n = await k.again(); t.mipmaps = n.mipmaps; t.needsUpdate = true; if (renderer && renderer.initTexture) renderer.initTexture(t); } catch (_) { /* нет сети и кэша - останется чёрной до конца боя */ }
    }
  } finally { restoring = false; }
  if (rerun) { rerun = false; ktxRestore(renderer); }
}
let PEND = 0, LAST = 0, USED = false; const track = (p) => { PEND++; USED = true; const f = () => { PEND--; LAST = performance.now(); }; p.then(f, f); return p; };
// память распаковщика ZSTD (до 30+ МБ после атласов земли) - вернуть, когда 8 с ничего не грузится (main.js - раз в 10 с в бою)
// (потоки Basis закрывать в простое пробовали 2026-12-08 - после этого в бою не догружались подробные модели и трава: не закрываем)
export function ktxTrim() { if (USED && PEND === 0 && performance.now() - LAST > 8000) { zstdReset(); USED = false; return true; } return false; }
const raw = (url) => track(new Promise((ok, no) => L.load(url, (t) => { t.encoding = THREE.LinearEncoding; ok(t); }, undefined, no)));
// текстура tex/<name>.ktx2 (картинка - сверху вниз, как ImageBitmap без переворота); шейдеры игры сами переводят sRGB
export const ktxScanUrl = (name) => assetsBase() + `tex/${name}.ktx2?v=${VN[name] || V}`; // атлас земли по сканам в R2 - тот же адрес, что у ktxLoad («Скачать всё заранее»)
// в хранилище R2 (не в git): атласы земли по сканам основной игры и «Авиа боя» (av_n / av_f), атласы облаков «Авиа боя» (cl_hum / cl_med / cl_big)
export const R2TEX = /^(s[gp][atw]|av_[nf]|cl_(?:hum|med|big))_/;
export function ktxLoad(name) {
  if (!L) return Promise.reject(new Error('KTX2 выключен'));
  // атласы земли по сканам (s[gp][atw]_*, 131 МБ) - в хранилище R2 рядом с моделями, на GitHub Pages их нет (tools/airdef-models/r2-sync.js)
  const u = (R2TEX.test(name) ? assetsBase() + `tex/${name}.ktx2?v=${VN[name] || V}` : new URL(`./tex/${name}.ktx2?v=${VN[name] || V}`, import.meta.url).href); return raw(u).then((t) => ktxFree(t, () => raw(u)));
}
// текстура по адресу (раскадровки эффектов, flipbook.js): как ktxLoad - сырые значения, шейдер сам переводит sRGB
export function ktxLoadUrl(url) {
  if (!L) return Promise.reject(new Error('KTX2 выключен'));
  return raw(url).then((t) => ktxFree(t, () => raw(url)));
}
// средние цвета земли (из сжатой текстуры их не прочитать)
export const ktxMeta = () => META || (META = fetch(new URL(`./tex/ktx.json?v=${V}`, import.meta.url)).then((r) => r.json()));

// ── текстуры моделей (models.js): games/airdef/models/ktx/<модель>.<номер картинки>.ktx2 + index.json (tools/airdef-models/ktx-models.js) ──
// index.json: { "<модель>": { v: версия glb на момент кодирования, r: ревизия, img: [номера], alias?: { "<номер>": "<модель>.<номер>" - файл другой модели } } }.
// Сжатые UASTC в формат устройства переводит тот же транскодер; maxSize - предел размера (телефон): верхние уровни не переводятся и в память не попадают.
const MV = new URL(import.meta.url).searchParams.get('v') || '0'; // версия модулей - у index.json (адрес меняется с деплоем)
export const ktxIndexUrl = (base) => `${base}models/ktx/index.json?v=${MV}`;
// адрес файла для картинки i модели name (или null - нет файла / glb пересобран после кодирования, тогда игра берёт JPEG из glb); verOf(name) - версия glb сейчас
export function ktxUrlOf(base, idx, name, i, verOf) {
  const e = idx && idx[name]; if (!e || e.v !== verOf(name) || !e.img.includes(i)) return null;
  const stem = e.alias && e.alias[i] ? e.alias[i] : `${name}.${i}`, on = stem.slice(0, stem.lastIndexOf('.')), oe = idx[on];
  return oe && oe.v === verOf(on) ? `${base}models/ktx/${stem}.ktx2?v=${oe.v}.${oe.r || 0}` : null;
}
// все файлы, которые нужны этой версии игры: [{ url, stem }] (для «Скачать всё заранее»)
export function ktxAllUrls(base, idx, verOf) {
  const seen = new Map();
  for (const [name, e] of Object.entries(idx || {})) for (const i of e.img) { const u = ktxUrlOf(base, idx, name, i, verOf); if (u && !seen.has(u)) seen.set(u, (u.match(/ktx\/([^?]+)\.ktx2/) || [])[1]); }
  return [...seen].map(([url, stem]) => ({ url, stem }));
}
// разбор файла из памяти (cachedFetch → arrayBuffer): текстура с уровнями не больше maxSize (0 - все)
export function ktxParse(buffer, maxSize = 0) {
  if (!L) return Promise.reject(new Error('KTX2 выключен'));
  return track(new Promise((ok, no) => { try { L.parse(buffer, ok, no, maxSize); } catch (e) { no(e); } }));
}
