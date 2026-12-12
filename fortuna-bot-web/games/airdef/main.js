// «Воздушное превосходство» - ядро: город, рендер, бой (sim/strike.js + ИИ-налёт sim/raid.js), эффекты, звук, кадр,
// экраны паузы и итогов. Режимы - отдельные модули с общим контекстом C:
//   air.js      - вылет за самолёт против ИИ-ПВО;
//   defense.js  - «Оборона города»: расстановка, волны ИИ-ударников, командир и оператор ЗРК;
//   director.js - живой фон главного меню: ИИ-налёт против ИИ-ПВО и «режиссёр» камеры;
//   training.js - обучение за обе стороны (подсказки и объяснения на паузе);
//   menu.js     - карточка меню: режимы, вкладки «Бой», «Арсенал», «Руководство», «Настройки».
// Параметры адреса: ?gfx=low|medium|high|ultra, ?weather=…, ?touch=1, ?test=1 (window.__a), ?go=air|defense - сразу в бой,
// ?view=x,y,z,курс°,тангаж° - неподвижная камера (снимки города).
/* global THREE */
import { NS_ON, shadowPatch } from './near-shadow.js?v=20261212a';
import { localizeTree } from './lang/data.js?v=20261212a'; // язык: названия и описания из данных (arsenal, flight, heli) - до progress.js, который строит по ним дерево
import { TREE, BRANCHES } from './progress.js?v=20261212a';
import { trDom, tr, trIf, LANG, XL, askLang } from './i18n.js?v=20261212a';
import { ktxInit, ktxRestore, ktxBusy, ktxTrim } from './ktx.js?v=20261212a';
import { buildCity, CITY, SITES, bldMask, waterTop } from './city.js?v=20261212a';
import { buildRiver, loadRiver } from './map-river.js?v=20261212a';
import { setTerrainLite } from './avia/terrain.js?v=20261212a';
import { setForestLite } from './avia/forest.js?v=20261212a';
import { buildNorth, loadNorth } from './map-north.js?v=20261212a';
import { buildSwamp, loadSwamp } from './map-swamp.js?v=20261212a'; // «Туманная топь» на реальной земле (tools/swamp/PLAN.md), пока только ?map=swamp
import { buildWinter } from './map-winter.js?v=20261212a';
import { WINTER_KEYS } from './winter-render.js?v=20261212a';
import { buildAutumn } from './map-autumn.js?v=20261212a';
import { AUTUMN_KEYS } from './autumn-render.js?v=20261212a';
import { buildCityScene, updateCityScene, UPX, ENV, texStats, freezeTree, SITE_ANIMS, farFlat, unitSnow, meshTrim } from './city-render.js?v=20261212a';
import { addBlast } from './blast.js?v=20261212a';
import { mergeLocal } from './merge.js?v=20261212a';
import { createPipeline } from '../drone/post.js?v=20261212a';
import { setGround, D2R, clamp, fwdOf } from '../drone/sim/core.js?v=20261212a';
import { WEATHERS, FXU, FX_LAYER, FX_ADD_LAYER } from '../drone/world.js?v=20261212a';
import { AG, SAM, LOADOUTS, DEFENSE, PLANES, raidPlane, RETIRED_PLANES } from './arsenal.js?v=20261212a';
import { createStrike, MODES } from './sim/strike.js?v=20261212a';
import { createRaid } from './sim/raid.js?v=20261212a';
import { POD, RAIL, podLift } from './sim/combined.js?v=20261212a';
import { unitModel, weaponGeo, samMissileMesh, mountWpnFlame, narMesh, flameOf, wpnNozzle, strikerGeo, createFx, attachFlames, loadJetAtlas, setJetEnv, jetLight } from './units-render.js?v=20261212a';
import { gunMuzzles } from './gunfx.js?v=20261212a';
import { slotCount, LNCH, lnchToWorld, cylPose, mslView } from './launchers.js?v=20261212a';
import { makeBay, bayHold } from './bay.js?v=20261212a';
import { spinProps as spinRotors, spinSails, tipPods, modelStats, loadModels, releaseAllModels, FLY, planeModel, heliModel, classOfRole, weaponMesh, pylonMesh, seatStores, unitModelGlb, unitMissileGlb, samMissileLo, samNose, launcherGlb, isUnitModel, isObjModel, objModel, wantUnit, wantUnitNear, bldModel, wantBuildings, wantModel, wantWeapon, weaponPending, anyModel, setWings, glideWings, spinVanes, planeMeta , stOrder } from './models.js?v=20261212a';
import { planeDamageVis, updateDebris, clearDebris } from './plane-damage.js?v=20261212a';
import { createWreck } from './wreck.js?v=20261212a';
import { createSound } from './sound.js?v=20261212a';
import { createWaitMusic } from './music.js?v=20261212a';
import { loadTin } from './terrain-tin.js?v=20261212a';
import { ico, iconize } from './icons.js?v=20261212a';
import { createSideFeed } from './sidefeed.js?v=20261212a';
import { createAir } from './air.js?v=20261212a';
import { createDefense } from './defense.js?v=20261212a';
import { createDirector } from './director.js?v=20261212a';
import { createMenuBg } from './menubg.js?v=20261212a';
import { createHangar } from './hangar.js?v=20261212a';
import { createOnline } from './online.js?v=20261212a';
import { createProgress } from './progress-net.js?v=20261212a';
import { createDifficulty } from './difficulty.js?v=20261212a';
import { createResearch } from './research.js?v=20261212a';
import { createEvent, AUTUMN_OFF, HELI_ON, HELI_MAP } from './event.js?v=20261212a';
import { createAccount } from './account-ui.js?v=20261212a';
import { createRating } from './rating-ui.js?v=20261212a';
import { createSupport } from './support-ui.js?v=20261212a';
import { createShop } from './shop-ui.js?v=20261212a';
import { createPrem } from './prem.js?v=20261212a';
import { createPay } from './pay.js?v=20261212a';
import { createQuests } from './quests.js?v=20261212a';
import { createEndScreen } from './endscr.js?v=20261212a';
import { createHints } from './hints.js?v=20261212a';
import { motorOf, makeFlame, setPuffCam, trailPuffsOn } from './plume.js?v=20261212a';
import { createShell } from './shell.js?v=20261212a';
import { createDoors } from './doors.js?v=20261212a';
import { createCrashRep } from './crashrep.js?v=20261212a';
import { diagEarly, diagStart } from './diag.js?v=20261212a'; // ?diag=<ip:порт> - отчёт о работе на Мак (tools/airdef-headless/diag-server.js)
import { createTraining, LESSONS } from './training.js?v=20261212a';
import { createPhoto } from './photo.js?v=20261212a';
import { createMenu } from './menu.js?v=20261212a';
import { registerSW, assetsBase } from './offline.js?v=20261212a';
import { detectGpu, sharpFor, sharpCeil } from './gpu.js?v=20261212a';
import { orientGate } from '../orient-warn.js?v=20261212a';
import { createAero } from './aero.js?v=20261212a'; // шлейф без форсажа, «юбка», жгуты с законцовок
import { aviaLessonQuery } from './avia/lessons.js?v=20261212a';

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
localizeTree(TREE, BRANCHES); // страховка: узлы прокачки - по уже переведённым данным (если progress.js построил дерево раньше)
trDom(document.body); // язык: статичный HTML страницы - до того, как меню и бой допишут свой текст (i18n.js)
if (XL) { const mf = document.querySelector('link[rel="manifest"]'); if (mf) mf.href = 'airdef-en.webmanifest'; } // «На экран „Домой“» (Android) - английское описание
askLang(); // первый вход: язык ещё не выбран - спросить (угаданный по устройству / Telegram выделен)
// окна общих модулей (предупреждение о повороте телефона - orient-warn.js, «Летка» делит его с игрой), которые сами добавляют русский текст прямо в body
if (XL && typeof MutationObserver !== 'undefined') new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) trDom(n); }).observe(document.body, { childList: true });
if (Q.get('test') === '1') addEventListener('error', (e) => (window.__errs = window.__errs || []).push(e.error ? e.error.stack : e.message)); // для проверки: стеки ошибок
const IS_TOUCH = Q.get('touch') === '1' || matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('coarse', IS_TOUCH);
const ls = { get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* приватный режим */ } } };
// онлайн-бой шёл, а вкладка открылась заново (вылетела, iOS выгрузил её из памяти): запись online.js в хранилище вкладки не старше 110 с -
// сразу онлайн, сервер держит место 2 мин и возвращает в тот же бой (2026-10-26)
const LIVE = (() => { if (Q.get('test') === '1') return null; try { const o = JSON.parse(sessionStorage.getItem('fortuna_ad_live') || 'null'); return o && Date.now() - o.t < 110000 ? o : null; } catch (_) { return null; } })();

// ═════════════ Пресеты графики ═════════════
export const PRESETS = {
  low: { name: tr('Низкий'), skyOnly: true, fxLo: true, lodObj: 3500, desc: tr('слабые телефоны'), prCap: 1.25, prMul: 0.8, draw: 8000, houseK: 0.5, bldNear: 0, groundSeg: 160, zoneTex: 512, trees: 0, clouds: 0, roofDetail: false, shadows: false, particles: 1500,
    perf: { scale: 1, min: 0.75, aa: 'off', up: 'off' } },
  medium: { name: tr('Средний'), skyOnly: true, fxLo: true, lodObj: 4500, desc: tr('большинство телефонов'), prCap: 1.5, prMul: 1, draw: 11000, houseK: 0.8, bldNear: 300, bldFar: 1600, treeFar: 450, treeNear: 110, groundSeg: 256, zoneTex: 1024, trees: 3500, clouds: 150, roofDetail: true, particles: 2500,
    shadows: true, shadowMap: 1024, shadowBox: 240, shadowLite: true, /* дешёвые тени (Mark 2026-11-25): 2 × 1024², 5 выборок вместо 17, дома - коробками, деревья - подставными кронами, трава - без теней */
    perf: { scale: 1, min: 0.7, aa: 'fxaa', up: 'cas', sharp: 0.45 } },
  high: { name: tr('Высокий'), lodObj: 6000, desc: tr('мощные телефоны и ПК: тени, свечение'), prCap: 2, prMul: 1, draw: 16000, houseK: 1, bldNear: 450, bldFar: 2600, treeFar: 700, treeNear: 170, groundSeg: 320, zoneTex: 1024, trees: 14000, clouds: 500, roofDetail: true, particles: 4000,
    shadows: true, shadowMap: 2048, shadowBox: 600, aniso: 8, /* 4 → 8 (2026-10-23): земля и крыши под острым углом чётче, на телефонах почти бесплатно */
    perf: { scale: 1, min: 0.67, aa: 'msaa', up: 'cas', sharp: 0.4 }, post: { bloom: 0.35, grade: 0.18, vignette: 0.14 } },
  ultra: { name: tr('Ультра'), lodObj: 8000, desc: tr('тени 4K, тени деревьев, дальняя прорисовка'), prCap: 2, prMul: 1, draw: 20000, houseK: 1, bldNear: 650, bldFar: 3600, treeFar: 1000, treeNear: 260, groundSeg: 384, zoneTex: 2048, trees: 24000, clouds: 900, roofDetail: true, particles: 6000,
    shadows: true, treeShadows: true, shadowMap: 4096, shadowBox: 800, aniso: 8,
    perf: { scale: 1, min: 0.67, aa: 'msaa', up: 'fsr', sharp: 0.35 }, post: { bloom: 0.6, vignette: 0.18, grade: 0.3, exposure: 0.95 } },
  // «Кастомный» - последним, после «Ультра» (Mark 2026-10-23): всё настраивается (Настройки → «Кастомный»). Основа - техника, ракеты, бомбы, самолёты и эффекты как на
  // «Высоком» (тени вблизи, свечение, сглаживание), город проще
  custom: { name: tr('Кастомный'), lodObj: 5000, desc: tr('свои настройки: разрешение, тени, город, эффекты'), prCap: 1.5, prMul: 1, draw: 12000, houseK: 0.8, bldNear: 0, treeNear: 0, groundSeg: 256, zoneTex: 1024, trees: 5000, clouds: 300, roofDetail: true, particles: 4000,
    shadows: true, shadowMap: 2048, shadowBox: 450, aniso: 4, props: false,
    perf: { scale: 1, min: 0.6, aa: 'msaa', up: 'cas', sharp: 0.4 }, post: { bloom: 0.35, grade: 0.18, vignette: 0.14 } },
};
export const WEATHER_KEYS = ['day', 'morning', 'evening', 'sunset', 'overcast']; // ночь временно убрана (Mark, 2026-10-18): вернуть 'night' - и она снова в настройках
// цветокоррекция по погоде (post.js): gGain - оттенок светов, gLift - теней, gSat - насыщенность, gCon - контраст; сдержанно
const Q0LT0 = /[?&]lt=0/.test(location.search);
const GRADE = {
  day: Q0LT0 ? { gSat: 1.02 } : { gSat: 0.92, gCon: 1.08 }, // объёмный свет дня (city-render.js LAB.day); ?lt=0 - прежний
  morning: { gGain: [1.035, 1.0, 0.95], gLift: [0, 0.002, 0.005] },
  evening: { gGain: [1.05, 0.995, 0.92], gLift: [0.002, 0.002, 0.004], gSat: 0.97 },
  sunset: { gGain: [1.07, 0.98, 0.88], gLift: [0.003, 0.002, 0.005] },
  overcast: { gGain: [0.97, 1.0, 1.03], gSat: 0.86, gCon: 0.96 },
};
// «Речной узел» на реальной земле: аэрофото под кривой основной игры (без / 0,6 у ACES) - плоское и блёклое против «Авиа боя»; насыщенность и контраст - выше (?rsat=, ?rcon=)
// Mark 2026-12-12: «картинка плоская, одинаковая, выгоревшая» (референс - WT Mobile: тёмная насыщенная земля) - на всех пресетах; та же прибавка у «Северного рубежа» и болот (?rsat= ?rcon= - подбор)
const REAL_G = { river: [1.3, 1.15], north: [1.15, 1.08], swamp: [1.2, 1.1] };
const riverGrade = (g = {}) => { const d = REAL_G[MAP] || [1, 1]; return { gSat: (g.gSat || 1) * +(Q.get('rsat') || d[0]), gCon: (g.gCon || 1) * +(Q.get('rcon') || d[1]) }; };
// проба света города (?light=1 / 2, city-render.js LIGHT): контраст и чуть теплее свет - поверх цвета погоды
const LIGHT_GRADE = { 1: { gCon: 1.08, gSat: 1.05, gGain: [1.03, 1.0, 0.965] }, 2: { gCon: 1.045, gSat: 1.03, gGain: [1.015, 1.0, 0.98] },
  3: { grade: 0.42, gCon: 0.97, gSat: 0.94, gGain: [1.04, 1.0, 0.95], gLift: [0, 0.008, 0.016], vignette: 0.2 } }; // 3 - мягкий «кино»: холодные тени, тёплые света, без жёсткого контраста
const CINEMA = Q.get('gfx') === 'cinema'; // запись промо-ролика (tools/airdef-promo): «Ультра» на пределе; в меню его нет
let gfxKey = CINEMA ? 'ultra' : Q.get('gfx') || ls.get('fortuna_airdef_gfx') || (IS_TOUCH ? 'medium' : 'high');
if (!PRESETS[gfxKey]) gfxKey = 'medium';
// свои настройки пресета «Кастомный» (Настройки; применяются перезапуском): разрешение, динамическое
// разрешение и его цель, тени, город, детали улиц, эффекты кадра, сглаживание, дальность; на сенсорных - без ×2 (если не «полное»)
const GO = (() => { try { return JSON.parse(ls.get('fortuna_airdef_gfxo') || '{}') || {}; } catch (_) { return {}; } })();
// предел кадров для всех пресетов, кроме «Кастомного» (у него свой): 'auto' - на телефоне 60, на ПК без предела; 30 / 45 / 60; 0 - нет (ПК)
// чёткость на телефоне для всех пресетов, кроме «Кастомного» (Mark 2026-10-23: «мыльно»; после снижения нагрузки на процессор - можно чётче):
// 'auto' - как было (×1,25 у «Низкого» и «Среднего», ×1,5 у «Высокого» и «Ультра»), 'high' - ×1,75 / ×2, 'native' - как у экрана. Применяется перезапуском
const SHARP = (() => { const v = ls.get('fortuna_airdef_sharp'); return v === 'high' || v === 'native' ? v : 'auto'; })();
// видеочип телефона и его примерные баллы (gpu.js): по ним «Обычная» чёткость; ?gpu=<баллы> - проверить другую ступень (напр. ?gpu=1500 / 12000)
const GPU = (() => { const g = detectGpu(), q = Q.get('gpu'); if (q && Number.isFinite(+q)) g.score = +q; return g; })();
const GPU_NAME = GPU.name;
let fpsCap = (() => { const v = ls.get('fortuna_airdef_fps'); return v === null || v === 'auto' || !Number.isFinite(+v) ? 'auto' : +v; })();
function applyGfx(base, o) {
  const P = { ...base, perf: { ...base.perf }, post: base.post ? { ...base.post } : null };
  if (IS_TOUCH && !o.fullRes) P.prCap = Math.min(P.prCap, 1.5);
  if (o.rs) P.perf.scale = clamp(+o.rs, 0.4, 1);
  if (o.dyn === false) P.perf.dynOff = true;
  if (o.dynMin) P.perf.min = clamp(+o.dynMin, 0.35, 1);
  if (o.fps) P.perf.goal = +o.fps;
  if (o.sh === 'off') P.shadows = false;
  else if (o.sh === 'low') Object.assign(P, { shadows: true, shadowMap: 1024, shadowBox: 400, treeShadows: false });
  else if (o.sh === 'mid') Object.assign(P, { shadows: true, shadowMap: 2048, shadowBox: 600, treeShadows: false });
  else if (o.sh === 'high') Object.assign(P, { shadows: true, shadowMap: 4096, shadowBox: 800, treeShadows: true });
  // город: простой - коробки и мало деревьев; средний - дома и деревья моделями вблизи; полный - как на «Высоком»
  if (o.city === 'low') Object.assign(P, { bldNear: 0, treeNear: 0, bldFar: 0, treeFar: 0, trees: 3000, houseK: 0.6, groundSeg: Math.min(P.groundSeg, 192) });
  else if (o.city === 'mid') Object.assign(P, { bldNear: 250, treeNear: 100, bldFar: 1400, treeFar: 400, trees: 8000, houseK: 0.9 });
  else if (o.city === 'full') Object.assign(P, { bldNear: 450, treeNear: 170, bldFar: 2600, treeFar: 700, trees: 14000, houseK: 1 });
  if (o.trees !== undefined) { const k = clamp(+o.trees, 0, 2); P.trees = Math.round(P.trees * k); if (!k) P.treeNear = 0; }
  if (o.props === false) P.props = false; else if (o.props === true) P.props = true;
  if (o.fx === false) P.post = null;
  if (o.aa) P.perf.aa = o.aa;
  if (o.up) P.perf.up = o.up;
  if (o.draw) P.draw = Math.round(P.draw * clamp(+o.draw, 0.5, 1.3));
  if (o.clouds !== undefined) P.clouds = Math.round(P.clouds * clamp(+o.clouds, 0, 2));
  if (o.parts) P.particles = Math.round(P.particles * clamp(+o.parts, 0.3, 1.5));
  if (o.tex === 'low') Object.assign(P, { zoneTex: 512, aniso: 1 }); else if (o.tex === 'high') Object.assign(P, { zoneTex: 2048, aniso: 8 });
  if (o.pod) P.podHalf = o.pod === 'half';
  if (o.cap !== undefined) P.cap = +o.cap; // 0 - без ограничения (на сенсорных - 60)
  if (o.shRate) P.shEvery = +o.shRate;
  return P;
}
// сенсорные (телефоны, планшеты) - то, что почти не видно, но дорого видеочипу: тени ≤ 2048 и ближе, без MSAA (у «Кастомного» -
// как выбрано), свечение с четверти разрешения, облака и дым - в половине разрешения (post.js), фильтр теней попроще
function touchGfx(P, custom) {
  if (!IS_TOUCH) return P;
  if (P.shadowMap > 2048) Object.assign(P, { shadowMap: 2048, shadowBox: Math.min(P.shadowBox, 600) });
  if (!custom && P.perf.aa === 'msaa' && gfxKey !== 'ultra' && gfxKey !== 'high') P.perf.aa = 'fxaa'; // «Ультра» и «Высокий» - MSAA ×2 и на телефоне (Mark 2026-11-29: «мыльно»; FXAA размывает всё, а MSAA на плиточной видеокарте почти бесплатен)
  { const qa = /[?&]aa=(msaa|fxaa|off)/.exec(location.search); if (qa) P.perf.aa = qa[1]; } // замер на iPhone: ?aa=…
  if (!custom && gfxKey === 'high' && !/[?&]hiold=1/.test(location.search)) Object.assign(P, { shadowLite: true, bldNear: Math.min(P.bldNear || 0, 130) }); // телефон, «Высокий» - заметно стабильнее «Ультра» (Mark 2026-11-29: «на низких пресетах фпс и стабильность выше»; живой бой: оба проседали до 30): дешёвые тени, дома вблизи 130 м; ?hiold=1 - как было
  if (!custom && (gfxKey === 'ultra' || gfxKey === 'high')) P.perf.min = Math.max(P.perf.min || 0.7, 0.85); // «Средний» и «Низкий» - разрешение может опускаться ниже (слабые видеочипы чаще упираются в пиксели) // автоподстройка - не ниже 85 %: на iPhone разрешение почти ничего не стоит (видеочип упирается в геометрию), а мыло видно
  // «Низкий» и «Средний» - ровные 60 к/с при 100 % разрешения (Mark 2026-12-07; «Высокий» - допустимы небольшие просадки, «Ультра» - на красоту):
  const LITE = !custom && (gfxKey === 'low' || gfxKey === 'medium');
  if (LITE) setTerrainLite(1 + 2 + 4 + 16 + 128); // земля реальных карт без фактурных плиток вблизи, клеток классов и их шума: −~2,6 мс кадра (iPhone); цвет - снимок и фото 0,25 м, как было
  if (LITE) setForestLite(1); // кроны вблизи - один кадр снимка (avia/forest.js)
  if (LITE && gfxKey === 'medium') P.shadows = false; // тени на телефоне - ~1,3 мс кадра; «Средний» - пятно под машиной, как у слабых видеочипов
  if (!custom) P.pvK = { ultra: 1.2, high: 1, medium: 0.75, low: 0.6 }[gfxKey] || 1; // дома Прованса на реальной земле (river-render.js): дальности ×k, число ×k²
  if (!custom && P.shadows && !(P.shEvery > 1)) { P.shEvery = 2; P.shAuto = true; } // тени через кадр (main.js frame: камера низко - каждый кадр)
  if (gfxKey === 'medium' && GPU.score < 2000) P.shadows = false; // слабые видеочипы - как раньше, пятно под машиной
  if (/[?&]sh0=1/.test(location.search)) P.shadows = false; // замер: без теней
  P.bloomQ = true; P.halfFx = true; P.treeLoD = 1600;
  // треугольники (Mark 2026-11-17, снимки с телефона на «Ультра»: видеочип упирается в треугольники, не в пиксели; стенд: сетка земли 0,75 млн,
  // пролёты мостов и огни подхода ~0,45 млн - рисовались всегда): сетка земли ×0,75 (ячейка ~70 м вместо ~52), мосты моделью ближе 1 км (на ПК 1,6 км).
  // Дальние деревья и так импосторы (плоскости) - их не трогаем. ?lite=0 - как раньше
  if (!/[?&]lite=0/.test(location.search)) { P.groundSeg = Math.round(P.groundSeg * 0.75); P.brNear = 1000; }
  // бюджет треугольников телефона (Mark 2026-11-29: «число полигонов не должно превышать 0,5 млн… туман, дальние упрощать, меньше домов и деревьев»;
  // замер на iPhone 14: «Оборона» «Ультра» 3,3 млн - ближние дома модулями ~0,8 млн, трава ~0,6 млн, земля ~0,43 млн, подставные 0,3 млн):
  // подробные дома - ближе 160 м (дальше - упрощённые), деревья моделями - ближе 90 м, дальность прорисовки и туман - 9 км, сетка земли ≤ 280,
  // трава - свой радиус и плотность (city-render.js groundCover; только в секторе взгляда). ?lite=0 - как раньше, «Кастомный» - как выбрано
  if (!custom && !/[?&]lite=0/.test(location.search)) {
    const U = gfxKey === 'ultra', H = gfxKey === 'high';
    Object.assign(P, { bldNear: Math.min(P.bldNear || 0, U ? 180 : H ? 150 : 120), treeNear: Math.min(P.treeNear || 0, U ? 100 : H ? 80 : 60), bldFar: Math.min(P.bldFar || 0, U ? 2400 : H ? 2000 : 1400),
      treeFar: Math.min(P.treeFar || 0, U ? 600 : H ? 500 : 400), trees: Math.min(P.trees, U ? 10000 : H ? 8000 : 3500), tileDraw: Math.min(P.draw, U || H ? 8000 : 7000), /* только плитки домов и деревьев; дымка и дальность камеры - как у пресета (Mark 2026-11-29: плотная дымка делала горы плоскими силуэтами и выдавала край карты) */ lodObj: Math.min(P.lodObj, 4500),
      zoneTex: Math.min(P.zoneTex || 1024, 1024), /* зоны: размытие ~120 м - на 1024 то же, а расчёта вчетверо меньше (загрузка на iPhone) и −16 МБ видео */ groundSegMax: 280, gcR: U ? 70 : H ? 60 : 40, gcK: U ? 1 : H ? 0.9 : 0.6, siteFar: 3000 });
    for (const [k, f] of [['bn', 'bldNear'], ['bf', 'bldFar'], ['tn', 'treeNear'], ['tf', 'treeFar'], ['td', 'tileDraw'], ['gs', 'groundSegMax']]) { const v = /[?&]/.test(location.search) && new URLSearchParams(location.search).get(k); if (v) P[f] = +v; } // подбор бюджета на iPhone: ?bn=…&tf=… (отладка)
  }
  const b = PRESETS[gfxKey].prCap; // по пресету, а не по P: applyGfx уже срезал до 1,5 - «Высокий» и «Ультра» выходили ×1,25 (ревью 2026-10-23)
  // «Обычная» - по баллам видеочипа (2026-10-23): слабые - как было (×1,25 / ×1,5), дальше ступени до ×2; не тянет - динамическое разрешение само
  // опустит (perf.min)
  const RAW = sharpFor(GPU.score), CEIL = sharpCeil(), AUTO = {}; // ступень по баллам видеочипа (gpu.js): ниже прежнего не опускаем
  for (const k in RAW) AUTO[k] = Math.min(RAW[k], CEIL); // «Обычная» - не выше, чем различит глаз на этом экране (телефон ×1,75, планшет ×1,5; ?prtest=1 - проверка)
  if (!custom) P.prCap = SHARP === 'native' ? (IS_TOUCH ? 2 : 4) /* телефон: выше ×2 - вылет по памяти (замер iPhone 14, 2026-11-29) */ : SHARP === 'high' ? Math.max(RAW[gfxKey] || 0, b > 1.5 ? 2 : 1.75) : (AUTO[gfxKey] || Math.min(P.prCap, b > 1.5 ? 1.5 : 1.25));
  { const q = /[?&]prc=([\d.]+)/.exec(location.search); if (q) P.prCap = +q[1]; } // замер на iPhone: ?prc=2.5 - предел чёткости
  // ?fsrout=1 (проба): холст - в разрешении экрана, 3D - во внутреннем буфере той же чёткости, до экрана - FSR (края чётче, чем растяжка браузера)
  if (!custom && /[?&]fsrout=1/.test(location.search) && P.prCap < 4) {
    const native = (window.devicePixelRatio || 1) * (P.prMul || 1), k = Math.min(1, P.prCap / native);
    P.prCap = 4; P.perf.scale = k; P.perf.min = Math.max(0.35, k * (P.perf.min || 0.7)); P.perf.up = /[?&]fsrup=fsr/.test(location.search) ? 'fsr' : 'cr'; /* cr - Catmull-Rom одним проходом (post.js), ?fsrup=fsr - прежний Lanczos + RCAS */
  } // телефон и планшет: экран и так плотный - меньше пикселей, меньше нагрев (iPad Air M1: «Средний» упирался в видеочип)
  return P;
}
// окно контейнера через кадр - по умолчанию на всех пресетах
for (const k in PRESETS) if (PRESETS[k].podHalf === undefined) PRESETS[k].podHalf = true; // окно ТВ - 30 к/с везде (Mark 2026-11-16: «давай ТВ в 30 кадров»; на ПК «Ультра» −2,5 мс); «Кастомный» - выбор «Контейнер»
const P0 = touchGfx(gfxKey === 'custom' ? applyGfx(PRESETS.custom, GO) : applyGfx(PRESETS[gfxKey], { fullRes: GO.fullRes }), gfxKey === 'custom'); // свои настройки - только у «Кастомного»
const P = CINEMA ? Object.assign(P0, { name: tr('Кино'), lodObj: 1e9, draw: 26000, bldNear: 5000, treeNear: 3000, bldFar: 9000, treeFar: 5000, trees: 32000, clouds: 1100, particles: 9000, props: true, shadowMap: 4096, shadowBox: 900, // дома и деревья готовыми моделями на километры (комментарий съедал конец строки с 2026-10-09 - у «Кино» не было этих настроек)
  shEvery: 1, shAuto: false, // «Кино» - без уступок: тени каждый кадр
  treeShadows: true, aniso: 16, zoneTex: 2048, prCap: 2, podHalf: false, perf: { ...P0.perf, scale: 1, dynOff: true, aa: 'msaa', up: 'off' }, post: { ...P0.post, bloom: 0.5 } }) : P0;
// ?full=1 вместе с «Кино» - для кадров меню и ролика (Mark 2026-10-27: «в полном качестве даже на таком расстоянии»): дома, деревья, реквизит
// улиц - полными моделями на всю карту (±16 км), без упрощённых копий, импосторов и коробок; кадр медленный - только для записи
if (Q.get('tn') && Q.get('test') === '1') P.treeNear = +Q.get('tn'); // стенд цвета деревьев: радиус моделей (0 - только снимки)
if (CINEMA && Q.get('full') === '1') Object.assign(P, { bldNear: 24000, treeNear: 24000, bldFar: 0, treeFar: 0, bldLo: false, full: true, propNear: 5000, prCap: 3 }); // мелочь улиц (фонари, провода, надгробия) - в 5 км: дальше она тоньше пикселя и мерцает «крупой»; ×3 - сглаживание мелких моделей вдали
if (Q.get('bldfar') !== null) Object.assign(P, { bldFar: +Q.get('bldfar'), treeFar: +Q.get('bldfar') * 0.3 }); // проверка: ?bldfar=0 - без дальних копий моделей
// карта: «Мульти-волна» (и в онлайне) и «Кино» - только зимняя долина «Северный рубеж», вылеты, задания и уроки - город
// (?map=winter|city - принудительно); у зимы - свои погоды. Карта строится при загрузке: смена - перезагрузкой страницы
// «Съёмка» - карта на выбор (pmap: 'winter' | 'city', по умолчанию зимняя) и своя погода для каждой карты (pwx: { city, winter })
// Осенняя «Туманная топь» (Хеллоуин) - ?map=autumn, «Съёмка» (pmap 'autumn') и проверка вертолёта ?heli=…
const MAPS = ['winter', 'city', 'autumn', 'river', 'north', 'swamp']; // river - «Речной узел» на реальной земле (tools/river/PLAN.md), пока только ?map=river; north - «Северный рубеж» на реальной земле (tools/north/PLAN.md), пока только ?map=north
// Вылет и оборона (офлайн и онлайн) - карта каждый бой случайная: «Речной узел» или «Северный рубеж» (Mark 2026-10-27: «даже когда игрок жмёт
// ещё раз - случайным образом выпадает следующая карта»). Следующая выбрана заранее (fortuna_ad_map) и перевыбирается в начале каждого боя
// (C.start): выпала другая - «Ещё раз» перезагружает страницу сразу в бой (?go=…). Онлайн - карту боя выбирает сервер (комната r.map),
// страница перезагружается под неё (online.js mapFix → fortuna_ad_omap). «Туманная топь» - только в событии (вертолёты), «Мульти-волна» - зима
// 2026-12-07 (Mark: «убери из игры и загрузок старые карты после готовности зимы»): бои, обучение, «Мульти-волна», «Съёмка» и онлайн - только на
// реальной земле: город → «Речной узел» (river), зимняя долина → «Северный рубеж» (north). Старые city/winter/autumn остаются в архиве: открываются
// адресом ?map=city|winter|autumn (проверки и стенды), в «Обучении» (уроки на целях старых карт) и в онлайне, если на сервере нет файлов реальной земли
const LIVE_OF = { city: 'river', winter: 'north' }, OMAPS = ['river', 'north', 'swamp', 'city', 'winter'];
const RAND_MAPS = ['river', 'north', 'swamp']; // 2026-12-08 Mark: топь - в бои; держать равным ROLL_MAPS сервера (game-server/airdef-rooms.js)
let nextM = null; // без хранилища - на эту загрузку
function nextMap() { const m = ls.get('fortuna_ad_map'); if (RAND_MAPS.includes(m)) return m; if (!nextM) rerollMap(); return nextM; }
function rerollMap() { nextM = RAND_MAPS[Math.floor(Math.random() * RAND_MAPS.length)]; ls.set('fortuna_ad_map', nextM); }
// вылет на вертолёте (подвеска heli) - тоже на «Туманной топи»
function wantMap(game, pmap, era, lo, evd, tside) {
  if (MAPS.includes(Q.get('map'))) return Q.get('map');
  pmap = LIVE_OF[pmap] || pmap; // «Съёмка»: сохранённый выбор старой карты - её замена
  // обучение - на реальной земле (Mark 2026-12-07): самолёт и ПВО - «Речной узел» (те же ключи целей gov, tv, stad, tpp, oil, port; заходы в training.js - от целей),
  // «Мульти-волна» - «Северный рубеж»; вертолёт - пока «Туманная топь» (её перенос на реальную землю идёт)
  if (game === 'training') return tside === 'heli' && HELI_ON ? HELI_MAP : tside === 'matk' || tside === 'mdef' ? 'north' : 'river';
  if (HELI_ON && game === 'air' && LOADOUTS[era] && LOADOUTS[era][lo] && LOADOUTS[era][lo].heli) return HELI_MAP; // вертолёт - «Туманная топь» на реальной земле
  if (HELI_ON && game === 'defense' && evd) return HELI_MAP; // «Оборона от вертолётов» (event.js)
  if (game === 'photo') return pmap === 'river' || (pmap === 'autumn' && !AUTUMN_OFF) ? pmap : 'north';
  if (Q.get('heli') && HELI_ON) return HELI_MAP;
  if (game === 'air' || game === 'defense') return nextMap();
  const online = game === 'online' || Q.get('ad') || Q.get('mp') === '1';
  // онлайн - карта комнаты как есть (online.js mapFix): сервер без файлов реальной земли даёт прежние city/winter - тогда и клиент на них
  if (game === 'multi' || (online && ls.get('fortuna_ad_kind') === 'multi')) return online && ls.get('fortuna_ad_mmap') === 'winter' ? 'winter' : 'north';
  const om = Q.get('omap') || ls.get('fortuna_ad_omap'); // omap в адресе - перезагрузка под карту комнаты без хранилища (online.js mapFix)
  return online && OMAPS.includes(om) ? om : 'river';
}
const SETUP0 = (() => { try { return JSON.parse(ls.get('fortuna_airdef_setup') || '{}') || {}; } catch (_) { return {}; } })();
// вертолёт и оборона события - только при запуске из события (event.js: go=air&hlo=<подвеска в эпохе setup.era> / go=defense и setup.evd): сохранённая вертолётная подвеска обычный «Вылет» на осеннюю карту не уводит
const HLO = Q.get('hlo') !== null ? +Q.get('hlo') : -1;
// онлайн при загрузке: возвращение в бой (LIVE), кнопка сайта «Онлайн-бой» (?mp=1) и приглашение (?ad=) - карта комнаты, а не последнего режима
// (ревью 2026-10-28: последний режим «Вылет» → случайная карта вылета ≠ карте комнаты → перезагрузка по кругу)
const MAP = wantMap(!Q.get('go') && (LIVE || Q.get('mp') === '1' || Q.get('ad')) ? 'online' : SETUP0.game, SETUP0.pmap, SETUP0.era, Q.get('go') === 'air' ? HLO : -1, Q.get('go') === 'defense' && SETUP0.evd, SETUP0.tside);
// погода: «Съёмка» - выбранная для этой карты; зимняя карта иначе - всегда случайная из своих (общая настройка - только для города)
const weatherKey = Q.get('weather') || (SETUP0.game === 'photo' ? (SETUP0.pwx && SETUP0.pwx[MAP]) || 'random' : 'random'); // в боях погода всегда случайная, выбор - только в «Съёмке» (Mark 2026-12-07: «убери из настроек возможность выбирать погоду»)
try { localStorage.removeItem('fortuna_airdef_weather'); } catch (_) { /* хранилище закрыто */ }
const RND_KEYS = WEATHER_KEYS.filter((k) => k !== 'night'); // «Случайная» - без ночи; ночь - только по выбору и не в онлайне (?mp=1, приглашение ?ad=)
const MAP_KEYS = MAP === 'winter' || MAP === 'north' ? WINTER_KEYS : MAP === 'autumn' || MAP === 'swamp' ? AUTUMN_KEYS : null; // у зимы и осени - свои погоды
const W_KEY = MAP_KEYS ? (MAP_KEYS.includes(weatherKey) ? weatherKey : MAP_KEYS[Math.floor(Math.random() * MAP_KEYS.length)])
  : WEATHER_KEYS.includes(weatherKey) && !(weatherKey === 'night' && (Q.get('mp') === '1' || Q.get('ad'))) ? weatherKey : RND_KEYS[Math.floor(Math.random() * RND_KEYS.length)];
const W = WEATHERS[W_KEY];
if (CINEMA) { W.hazeK = (W.hazeK || 0) * 0.45; W.fogD = (W.fogD || 0) * 0.55; } // ролик: даль чище - высотки Сити не тонут в дымке

// ═════════════ Настройки боя (сохраняются) ═════════════
// game: 'air' - вылет, 'defense' - оборона, 'training'; diff - Аркада/Про; era; side - сторона ПВО города; lo - подвеска;
// tside - ветка обучения ('air' | 'def'), tl - урок
// op - «Операция» из 2 вылетов: lo1 - охота за ПВО, lo2 - удар
const setup = { game: 'air', diff: 'arcade', era: 2, side: 'east', lo: 0, op: false, lo1: 0, lo2: 0, tside: 'air', tl: 0 };
try { Object.assign(setup, JSON.parse(ls.get('fortuna_airdef_setup') || '{}')); } catch (_) { /* по умолчанию */ }
if (!MODES[setup.diff]) setup.diff = 'arcade';
if (!LOADOUTS[setup.era]) setup.era = 2;
if (!LOADOUTS[setup.era][setup.lo] || RETIRED_PLANES.has(LOADOUTS[setup.era][setup.lo].plane)) { const f = LOADOUTS[setup.era].findIndex((L) => !L.heli && !RETIRED_PLANES.has(L.plane) && (!LOADOUTS[setup.era][setup.lo] || L.side === LOADOUTS[setup.era][setup.lo].side)); setup.lo = f >= 0 ? f : 0; } // выведенный самолёт (Mark 2026-11-18) - первый доступный той же стороны
if (!DEFENSE[setup.side]) setup.side = 'east';
if (!['air', 'defense', 'multi', 'training', 'online', 'photo'].includes(setup.game)) setup.game = 'air';

// ═════════════ Город и рендер ═════════════
// мир реальной земли не загрузился (сеть, 404): другая случайная карта и перезагрузка (до 2 раз за сессию вкладки), дальше - сообщение вместо вечной загрузки
const ssGet = (k) => { try { return sessionStorage.getItem(k); } catch (_) { return null; } }, ssSet = (k, v) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (_) { /* без хранилища */ } };
async function loadWorld(load, dir) {
  try { const W = await load(assetsBase() + dir); ssSet('ad_wfail', null); return W; } catch (e) {
    console.error('мир не загрузился:', dir, e);
    const n = +(ssGet('ad_wfail') || 0) + 1; ssSet('ad_wfail', String(n));
    if (n <= 2 && !Q.get('map')) { const o = RAND_MAPS.filter((m) => m !== MAP); ls.set('fortuna_ad_map', o[Math.floor(Math.random() * o.length)]); location.reload(); }
    else { const t = document.getElementById('ldTxt'); if (t) t.textContent = tr('Карта не загрузилась. Проверьте соединение и перезапустите игру.'); }
    return new Promise(() => {}); // дальше не идём: перезагрузка или сообщение
  }
}
const city = MAP === 'winter' ? buildWinter(1) : MAP === 'autumn' ? buildAutumn(1) : MAP === 'river' ? buildRiver(await loadWorld(loadRiver, 'avia/world-avignon/')) : MAP === 'north' ? buildNorth(await loadWorld(loadNorth, 'avia/world-serre/')) : MAP === 'swamp' ? buildSwamp(await loadWorld(loadSwamp, 'avia/world-arree/')) : buildCity(1);
const MILLS = city.objects.filter((o) => (o.models || []).some((m) => m.m === 'obj_mill')).map((o) => o.id); // объекты с мельницей - крутить крылья
setGround(city.groundH);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
if (Q.get('test') !== '1' && !Q.get('diag')) renderer.debug.checkShaderErrors = false; /* ?diag - ошибки сборки шейдеров нужны в отчёте (diag.js) */ // без синхронного ожидания сборки каждого шейдера (рывки при первом показе; three r128 WebGLProgram) - ошибки шейдеров ловят проверки (?test=1)
diagEarly(renderer, Q.get('diag')); ktxInit(renderer); // сжатые текстуры (ktx.js): нужен рендерер - какие форматы есть у устройства
loadJetAtlas(assetsBase() + 'avia/flame/', IS_TOUCH).catch((e) => console.warn('пламя сопел (атлас) не загрузилось, процедурное:', e.message)); // пламя сопел - как в «Авиа бое» (units-render attachFlames); телефон - лёгкий атлас
// телефон: текстуры после загрузки на видеокарту освобождаются (models.js, ktx.js) - в бою (онлайн и одиночном) не выбрасывать игрока: сжатые
// текстуры (модели, земля, листы взрывов) грузятся заново из кэша (ktxRestore - иначе до конца боя чёрные), бой доигрывается, перезагрузка - при выходе в меню
canvas.addEventListener('webglcontextrestored', () => { if (!IS_TOUCH) return; if ((C.net && C.net.battle) || C.state === 'play') { C.reloadAfterBattle = true; ktxRestore(renderer); } else location.reload(); }); // и в одиночном бою (2026-10-22, «бои изредка вылетают»): свернул Telegram / пришло уведомление - iOS отбирает контекст WebGL, раньше страница сразу перезагружалась и бой пропадал
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMappingExposure = ((P.post && P.post.exposure) || 1.1) * (W.exposure || 1);
if (P.shadows && NS_ON) shadowPatch(renderer); // до сборки любых материалов (near-shadow.js)
renderer.shadowMap.enabled = !!P.shadows; renderer.shadowMap.type = IS_TOUCH ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.autoUpdate = false; // матрицы сцены - раз за кадр (frame, перед отрисовкой): каждый renderer.render обходил ~1000 объектов заново - основной кадр, облака и дым, огонь, окно ТВ (2026-11-16: ~3200 обходов за кадр → ~1000)
const camera = new THREE.PerspectiveCamera(62, 1, 3, 50000);
camera.rotation.order = 'YXZ';
const basePR = Math.min((window.devicePixelRatio || 1) * P.prMul, P.prCap);
const perf = { ...P.perf };
if (Q.get('dyn') === '0') perf.dynOff = true; // стенды: без динамического разрешения
// «Низкий» и «Средний» (без HDR-буфера, тон и гамму делают материалы), разбор 2026-11-25: 1) в r128 дымка подмешивалась ПОСЛЕ тонмаппинга и гаммы - линейный
// цвет ложился на уже готовую картинку (даль не того цвета, чем небо и чем на «Высоком»); 2) цветокоррекция погоды (GRADE) и тональная кривая «Высокого»
// до этих пресетов не доходили. Теперь дымка - до тонмаппинга, кривая (место Cineon в three.js: Custom занят ангаром) и коррекция - те же, что в drone/post.js (comp). ?ldr=0 - как было
const LDR_GRADE = Q.get('ldr') !== '0';
if (LDR_GRADE) {
  for (const k in THREE.ShaderLib) { const L = THREE.ShaderLib[k], fs = L.fragmentShader; if (fs && fs.includes('#include <fog_fragment>') && fs.includes('#include <tonemapping_fragment>')) L.fragmentShader = fs.replace('#include <fog_fragment>', '').replace('#include <tonemapping_fragment>', '#include <fog_fragment>\n\t#include <tonemapping_fragment>'); }
  const g = { gSat: 1, gCon: 1, gGain: [1, 1, 1], gLift: [0, 0, 0], ...(GRADE[W_KEY] || {}), ...(REAL_G[MAP] ? riverGrade(GRADE[W_KEY]) : {}) } /* «Средний» и «Низкий» (без постобработки): та же прибавка «Речного узла», что у «Высокого» (Mark 2026-12-12: «плоская, выгоревшая») */, n = (x) => Number(x).toFixed(4), v3 = (a) => `vec3(${a.map(n).join(', ')})`;
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 OptimizedCineonToneMapping\( vec3 color \) \{[^}]*\}/, () => `vec3 OptimizedCineonToneMapping( vec3 color ) {
    vec3 x = color * toneMappingExposure, c = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, c * mix(vec3(0.9, 0.99, 1.1), vec3(1.1, 1.0, 0.88), l), 0.18); c = max(mix(vec3(l), c, 1.027), 0.0);
    c = max(c * ${v3(g.gGain)} + ${v3(g.gLift)} * (1.0 - l), 0.0); c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, ${n(g.gSat)}), 0.0);
    return saturate(0.18 * pow(c / 0.18, vec3(${n(g.gCon)}))); }`);
}
let pipe = null, sceneTM = LDR_GRADE ? THREE.CineonToneMapping : THREE.ACESFilmicToneMapping;
if (P.post || perf.aa !== 'off' || perf.up !== 'off') {
  const ldr = !P.post;
  pipe = createPipeline(renderer, { ...(P.post || {}), ...(GRADE[W_KEY] || {}), ...(REAL_G[MAP] ? riverGrade(GRADE[W_KEY]) : {}), ...(MAP === 'city' && LIGHT_GRADE[Q.get('light')] && (W_KEY === 'day' || W_KEY === 'morning' || W_KEY === 'evening') ? LIGHT_GRADE[Q.get('light')] : {}), ...(Q.get('look') === '1' && MAP === 'city' ? { gGain: [1.045, 1.0, 0.94], gLift: [0.004, 0.002, 0], gCon: 1.12, gSat: 1.04 } : {}) /* проба «земля и свет» города (city-render.js LOOK) */, ldr, tone: +Q.get('tc') || 0, ...(Q.get('pp') ? JSON.parse(Q.get('pp')) : {}) /* стенды: свои настройки постобработки (?pp={"bloom":0}) */, exposure: renderer.toneMappingExposure, scale: perf.scale, upscaler: perf.up, sharp: perf.sharp || 0.4, aa: perf.aa,
    bloomQ: !!P.bloomQ, fx: !!P.halfFx, fxU: FXU, fxLayer: FX_LAYER, fxAddLayer: FX_ADD_LAYER, // fx - облака и дым в половине разрешения (слои FX_*)
    samples: CINEMA ? 4 : 2, aaCas1: Q.get('pp1') !== '0' }); // FXAA и резкость CAS - одним проходом (post.js; ?pp1=0 - двумя, как раньше)
  sceneTM = ldr ? (LDR_GRADE ? THREE.CineonToneMapping : THREE.ACESFilmicToneMapping) : THREE.NoToneMapping;
  renderer.setPixelRatio(basePR);
} else renderer.setPixelRatio(basePR * perf.scale);
renderer.toneMapping = sceneTM;
const snd = createSound();
const waitMusic = createWaitMusic('airdef/sounds/wait_elevator.mp3?v=20261202x', () => snd.muted, () => { const v = +(ls.get('fortuna_airdef_vol') ?? 0.8); return v >= 0 && v <= 1 ? v : 0.8; }); // пока закрыты створки перед боем
// настройки управления из хранилища: ступени газа - кратные 10 %, не меньше двух; режимы - только допустимые значения
function normSens(s) {
  const st = Array.isArray(s.thrSteps) ? [...new Set(s.thrSteps.map(Number).filter((v) => Number.isFinite(v) && v >= 0 && v <= 100).map((v) => Math.round(v / 10) * 10))].sort((a, b) => a - b) : [];
  s.thrSteps = st.length >= 2 ? st : [40, 60, 80, 100];
  s.padRoll = s.padRoll === 'tap' ? 'tap' : 'hold'; s.padPitch = s.padPitch === 'tap' ? 'tap' : 'hold'; s.thrMode = s.thrMode === 'slider' ? 'slider' : 'btn';
  delete s.padK; // «сила крестовины» убрана: крестовина даёт полное отклонение
  return s;
}

// ═════════════ Общий контекст режимов ═════════════
// NIGHT - темнота для правил боя (ТВ-головки не видят, контейнер в ИК, оптика ЗРК хуже): только у ночи. Ночь убрана (Mark 2026-10-18), а у заката
// W.night 0,6 - вылет на закате запрещал захват ТВ-бомбой «ночь» (Mark 2026-10-29); вид неба и света (W.night) - как был; онлайн-сервер - тоже 0
const C = {
  $, Q, IS_TOUCH, ls, LIVE, P, W, W_KEY, weatherKey, gfxKey, NIGHT: W_KEY === 'night' ? W.night || 0 : 0, city, scene, camera, renderer, snd, setup, MAP, wantMap, RAND_MAPS, OMAPS, AUTUMN_OFF, HELI_OFF: !HELI_ON, GPU_NAME,
  get pipe() { return pipe; }, get sceneTM() { return sceneTM; },
  SHARP, get fps() { return fps; }, get fpsCap() { return fpsCap; }, setFpsCap(v) { fpsCap = v === 'auto' ? 'auto' : +v; ls.set('fortuna_airdef_fps', String(fpsCap)); },
  VW: 1, VH: 1, fx: null, G: null, S: null, raid: null, player: null, ctrl: null, state: 'loading', paused: false, t: 0,
  hooks: {}, // события боя для текущего режима
  MODE: () => (C.net && C.net.battle ? MODES[C.net.battle.mode] : MODES[setup.diff]), // онлайн - режим комнаты
  // чувствительность: ручка (тангаж/крен), ведение контейнера, поворот обзора оператора
  // invert - вверх нос вниз (как в авиасимуляторах); pad - крестовина тангажа и крена (полное отклонение), padRoll / padPitch - её режим по осям: 'hold' (по удержанию) или 'tap' (по нажатию);
  // stick - скорость камеры пальцем; aim - наведение камерой (сенсорные), иначе ручка; thrSteps - ступени газа в % (форсаж - всегда последний), thrMode - газ в бою: 'btn' кнопка ступенями или 'slider' ползунок
  sens: normSens(Object.assign({ stick: 1, look: 1, invert: false, pad: true, padRoll: 'hold', padPitch: 'hold', thrSteps: [40, 60, 80, 100], thrMode: 'btn', aim: true }, (() => { try { return JSON.parse(ls.get('fortuna_airdef_sens') || '{}'); } catch (_) { return {}; } })())),
  saveSens: () => ls.set('fortuna_airdef_sens', JSON.stringify(C.sens)),
  // «АВТО» - помощь в бою (вылет и оператор ЗРК)
  auto: ls.get('fortuna_airdef_auto') === '1',
  setAuto(on) { C.auto = !!on; ls.set('fortuna_airdef_auto', on ? '1' : '0'); for (const id of ['tAuto', 'opAuto']) $(id).classList.toggle('on', C.auto); C.say(on ? tr('Авто включено: захват, сброс и пуск - сами (не идеально)') : tr('Авто выключено'), 2); snd.click(); },
  saveSetup: () => ls.set('fortuna_airdef_setup', JSON.stringify(setup)),
};

// ═════════════ Бой: город + ПВО + налёт (+ самолёт игрока) ═════════════
const unitMeshes = new Map(), wpnMeshes = new Map(), samMeshes = new Map(), planeMeshes = new Map(), wrecks = [], debris = [];
const breaks = []; // сбитые вблизи самолёты налёта разламываются и горят (wreck.js, Mark 2026-12-04: «разлом во всех пунктах»), не больше 3 разом
const evLaunch = new Map(); // пусковые «Мульти-волны»
C.unitMeshes = unitMeshes; C.planeMeshes = planeMeshes; // модели самолётов ИИ (промо-ролик: подвеска на пилонах)
const wMat = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x444444, shininess: 40 });
const unitMat = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x222222, shininess: 18 });
const deadMat = new THREE.MeshPhongMaterial({ color: 0x181614, specular: 0x050505, shininess: 4 });
const planeMat = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x666666, shininess: 50 });
C.mats = { wMat, unitMat, deadMat };
C.weaponGeo = weaponGeo;
// defSide - сторона ПВО города; атакующие - другая сторона. player - самолёт игрока (вылет) или null.
C.newBattle = function (o) {
  clearBattle();
  const rnd = o.rnd || Math.random;
  const S = createStrike({ city, rnd, mode: C.MODE, night: C.NIGHT, fx: simFx, game: o.game || null, // game - перезарядка ПВО: 'air' вылеты, 'multi' «Мульти-волна»
    aircraft: () => { const a = raid ? raid.alive() : []; return C.player && !C.player.dead ? [C.player, ...a] : a; },
    hurt: (a, dmg, by, from, unit) => { sfHurt0(a, by, unit); if (a === C.player) { if (C.hooks.hurtPlayer) C.hooks.hurtPlayer(dmg, by, from); } else raid.hurt(a, dmg * (C.hooks.aiDmgK || 1), from); sfHurt1(a, by, unit); },
    unitDmgK: () => C.hooks.unitDmgK ?? 1,
    laserSpot: (a) => (a === C.player ? (C.hooks.playerLaser ? C.hooks.playerLaser() : null) : raid.laserSpot(a)),
    spawnDecoy: (a, key, aim) => { const d = raid.spawnDecoy(a, key, aim); if (C.hooks.decoyOut) C.hooks.decoyOut(d); } });
  const raid = createRaid(S, city, rnd, { side: o.defSide === 'east' ? 'west' : 'east', era: o.era, fx: raidFx, helis: city.kind === 'autumn' || (!!city.swamp && !!setup.evd && setup.game === 'defense') }); // вертолёты в налёте - «Оборона от вертолётов»
  if (IS_TOUCH) { const as = o.defSide === 'east' ? 'west' : 'east'; for (const L of LOADOUTS[o.era] || []) if (L.side === as) for (const [k] of L.items) wantWeapon(k); } // телефон: оружие налёта - заранее, пока расстановка (models.js: оружие по требованию) // ИИ-вертолёты - только на «Туманной топи» (Mark 2026-10-21)
  if (C.diff && (setup.game === 'defense' || (setup.game === 'multi' && setup.mrole !== 'atk'))) raid.setHard(C.diff.knobs(setup.game, setup.diff)); // сложность: налёт против игрока за ПВО
  C.S = S; C.raid = raid; C.player = o.player || null; C.raidEra = o.era || 2;
  for (const ob of S.objects) objLook(ob.id, false);
  return S;
};
// вид объекта-цели: целый или разрушенный (осел и почернел) - процедурная часть, заглушка и готовые постройки
function objLook(id, ruin) {
  const so = C.S && C.S.objects.find((q) => q.id === id);
  if (so && so.site) { // объект-сцена: разрушенные - только разбитые постройки (siteLook), остальное (мельница у «Лысой горы») - как есть
    const b = C.G.objBox[id]; if (b) { b.material = ruin ? C.G.ruinMat : C.G.objMat; b.scale.y = ruin ? 0.35 : 1; b.updateMatrix(); }
    const g = C.G.objGroup[id]; if (g) g.userData.ruin = ruin;
    siteLook(so); return;
  }
  for (const m of [C.G.objMesh[id], C.G.objBox[id]]) if (m) { m.material = ruin ? C.G.ruinMat : C.G.objMat; m.scale.y = ruin ? 0.35 : 1; m.updateMatrix(); } // матрицы у неподвижного - вручную (city-render freezeTree)
  for (const g of [C.G.objGroup[id], C.G.objFar && C.G.objFar[id]]) { // и дальняя копия (если она придёт позже - objFarLook)
    if (g) { g.userData.ruin = ruin; g.scale.y = ruin ? 0.35 : 1; g.updateMatrix(); g.traverse((c) => { if (!c.isMesh) return; if (!c.userData.mat0) c.userData.mat0 = c.material; c.material = ruin ? C.G.ruinMat : c.userData.mat0; }); }
  }
}
// объект-сцена (city.js SITES): у каждой постройки видна целая (b_<имя>) или разрушенная (b_<имя>_ruin) часть модели - по бою (o.bld),
// и у подробной модели, и у дальней копии
function siteLook(o, now = false) { // now - постройка разбита на глазах (bldDestroyed): падающий кусок падает, а не сразу лежит
  if (!o || !o.site || !C.G) return;
  for (const g of [C.G.objGroup[o.id], C.G.objFar && C.G.objFar[o.id]]) {
    const m = g && g.userData.site; if (!m) continue;
    if (m.userData.siteMask) m.userData.siteMask(o.bld ? bldMask(o) : 0, now); // склеенная сцена: целые / руины - индексом по маске (city-render siteInstance)
    for (const k of g.userData.copies || []) k.traverse((c) => { if (!c.isMesh) return; if (!c.userData.mat0) c.userData.mat0 = c.material; c.material = o.dead ? C.G.ruinMat : c.userData.mat0; }); // копии моделей - сгоревшие, когда объект уничтожен
  }
}
// копии моделей игры на объекте-сцене (SITES place: П-18, вертолёт) - в группе подробной модели (видны вместе с ней); модели - по запросу,
// ставятся, как пришли (siteLod каждый кадр, пока не все на месте); стоят на площадке сцены, нос - по курсу (°, 0 - север)
const SITE_BB = new THREE.Box3();
function sitePlace(o, g) {
  const done = g.userData.placed || (g.userData.placed = new Set()), y0 = g.userData.site.position.y; let left = 0; g.userData.siteKey = o.site;
  for (const [i, [k, x, z, h, s = 1]] of (SITES[o.site].place || []).entries()) {
    if (done.has(i)) continue;
    const m = anyModel(k); if (!m) { wantModel(k); left++; continue; }
    const rc = Math.cos(o.ry || 0), rs = Math.sin(o.ry || 0), px = x * rc + z * rs, pz = -x * rs + z * rc; // поворот сцены o.ry (map-north.js: кратно π/2, как rotation.y)
    m.scale.setScalar(s); m.rotation.y = -h * D2R + (o.ry || 0); m.updateMatrixWorld(true); SITE_BB.setFromObject(m);
    // на площадке сцены (y0) или на земле, если она выше (сцена на склоне - РЛС на вершине); s - масштаб (стога карты - 1,4)
    m.position.set(o.x + px, Math.max(y0, city.groundH(o.x + px, o.z + pz)) + 0.1 - SITE_BB.min.y, o.z + pz);
    m.traverse((c) => { if (c.isMesh) { c.castShadow = !!P.shadows; c.receiveShadow = !!P.shadows; } });
    g.add(m); freezeTree(m); done.add(i); (g.userData.copies = g.userData.copies || []).push(m);
  }
  if (!left) { g.userData.placeDone = true; siteCopiesMerge(g); }
  if (g.userData.copies) siteLook((C.S && C.S.objects.find((q) => q.id === o.id)) || o);
}
// копий много (аэродром: 14 самолётов, 2 вертолёта, 3 ЗУ-23; у моделей - десятки материалов и картинок: склейка по материалу давала 140 сеток) -
// текстура запекается в цвет вершин (city-render farFlat, по уменьшенной копии картинки; с 200 м и дальше рисунок не виден), сетки - одним материалом:
// 1-5 вызовов отрисовки вместо сотен; сгоревший вид (siteLook) - так же, по сеткам склейки
function siteCopiesMerge(g) {
  const L = g.userData.copies; if (!L || !L.length || !SITES[g.userData.siteKey].merge) return; // только у сцен с флагом merge (аэродром): у фермы и вертолётной площадки копии - с текстурой
  g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), by = new Map();
  for (const k of L) k.traverse((c) => { if (!c.isMesh || Array.isArray(c.material) || c.isSkinnedMesh || c.isInstancedMesh) return;
    if (c.userData.mat0) c.material = c.userData.mat0; c.geometry = farFlat(c, c.geometry, c.geometry); const t = c.material;
    const key = [t.uuid === (c.userData.mat0 || t).uuid ? '' : t.uuid, t.type, t.map && t.map.uuid, t.normalMap && t.normalMap.uuid, t.alphaTest, t.transparent, t.opacity, t.side, t.vertexColors, t.color && t.color.getHexString(), t.specular && t.specular.getHexString(), t.shininess, t.emissive && t.emissive.getHexString(), t.onBeforeCompile === THREE.Material.prototype.onBeforeCompile ? '' : t.uuid, Object.entries(c.geometry.attributes).map(([a, A]) => a + A.itemSize).sort().join()].join('|');
    (by.get(key) || by.set(key, []).get(key)).push(c); });
  const root = new THREE.Group();
  for (const M of by.values()) { const m = new THREE.Mesh(mergeLocal(M.map((c) => ({ g: c.geometry, m: new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld) }))), M[0].material); m.castShadow = m.receiveShadow = !!P.shadows; root.add(m); }
  for (const k of L) g.remove(k); g.add(root); freezeTree(root); g.userData.copies = [root];
}
// вторичные взрывы складов объекта-сцены (SITES chain): очередь разрывов по площади постройки за ~5 с - только вид и звук (урона нет)
const chainQ = [];
function chainStep(dt) {
  for (let i = chainQ.length - 1; i >= 0; i--) { const e = chainQ[i]; if ((e.t -= dt) > 0) continue; chainQ.splice(i, 1); simFx.explosion(new THREE.Vector3(e.x, city.groundH(e.x, e.z) + 1, e.z), e.R, e.R > 20 ? 'bomb' : 'ground'); }
}
function clearBattle() {
  chainQ.length = 0;
  for (const m of [...unitMeshes.values(), ...wpnMeshes.values(), ...samMeshes.values(), ...planeMeshes.values()]) scene.remove(m);
  for (const w of [...wrecks, ...debris]) scene.remove(w.g); for (const w of breaks) w.dispose(); breaks.length = 0;
  unitMeshes.clear(); wpnMeshes.clear(); samMeshes.clear(); planeMeshes.clear(); wrecks.length = 0; debris.length = 0; clearDebris(scene);
  for (const g of evLaunch.values()) scene.remove(g); evLaunch.clear(); C.ev = null;
  if (C.fx) { C.fx.clearBurning(); C.fx.clearCraters(); }
  C.S = null; C.raid = null; C.player = null;
}
C.clearBattle = clearBattle;
// онлайн: зеркало боя (сервер считает, клиент повторяет по снимкам - games/airdef/net.js); не шагается
C.netBattle = function (N, o) {
  clearBattle(); C.simFx = simFx; C.raidFx = raidFx; // хуки эффектов - для зеркала (net.js)
  const S = createStrike({ city, rnd: Math.random, mode: () => MODES[o.mode] || C.MODE(), night: C.NIGHT, fx: simFx, game: o.game || null,
    aircraft: () => { const a = N.raid.alive(); return C.player && !C.player.dead && N.myCraft ? [C.player, ...a] : a; },
    hurt: () => {}, laserSpot: () => null, spawnDecoy: () => {} });
  C.S = S; C.raid = N.raid; C.player = o.player || C.player || null; C.net = N; C.raidEra = o.era || (N.battle && N.battle.era) || 2;
  for (const ob of S.objects) objLook(ob.id, false);
  return S;
};
C.objLook = (id, ruin) => objLook(id, ruin);
const OWN_UNITS = new Set(['osa', 'hawk', 'zu23', 's75', 's125', 'gepard', 'roland', 'rapier', 'skyguard', 'kub', 'tunguska', 'strela1', 'strela10', 'zsu234', 'm163', 'tor', 'torm2', 'buk', 'pantsir', 's300', 's400', 'patriot', 'pac3', 'sampt', 'nasams', 'hawk21', 'avenger', 'chaparral', 'gpsjam', 'gpsjamw']); // свои и переделанные модели техники
// модели комплексов - по списку боя (после расстановки или переезда)
C.syncUnits = function () {
  const S = C.S; if (!S) return;
  const ids = new Set(S.units.map((u) => u.id));
  for (const [id, g] of unitMeshes) if (!ids.has(id)) { scene.remove(g); unitMeshes.delete(id); }
  for (const u of S.units) {
    let g = unitMeshes.get(u.id);
    wantUnit(u.key); // готовая модель комплекса - загрузить, если есть (пересоберётся, когда придёт)
    if (!g) {
      const md = unitModel(u.key, u.S), gm = unitModelGlb(u.key); g = new THREE.Group();
      const mesh = (geo, parent) => { const m = new THREE.Mesh(geo, unitMat); m.castShadow = !!P.shadows; parent.add(m); return m; };
      const snow = (city.kind === 'winter' || city.snow) && OWN_UNITS.has(u.key); // снег - на своих моделях (стволы горячие - без снега)
      const obj = (o, parent) => { if (snow) o.traverse((q) => { if (q.isMesh && !q.userData.glass && !/barrel/.test((q.name || '') + (q.parent ? q.parent.name : ''))) q.material = Array.isArray(q.material) ? q.material.map((x) => unitSnow(x)) : unitSnow(q.material); }); o.traverse((q) => { if (q.isMesh && !q.userData.glass) { q.castShadow = !!P.shadows; q.receiveShadow = !!P.shadows; } }); parent.add(o); return o; };
      // готовая модель (корпус, башня, пакет - РЛС на башне) или процедурная
      if (gm) { if (gm.body) obj(gm.body, g); } else if (md.body) mesh(md.body, g); // у стрелка ПЗРК корпуса нет (только тело на башне)
      // «Тор-М2»: броне-шторки окон кабины в бою открыты - поворот вокруг X на петлях shut.piv (в осях машины)
      if (gm && md.LN && md.LN.shut) gm.sh.forEach((s, i) => { const P = md.LN.shut.piv[i]; if (!s || !P) return; const pv = new THREE.Group(); obj(s, pv); pv.position.fromArray(P); s.position.set(-P[0], -P[1], -P[2]); pv.rotation.x = md.LN.shut.open; g.add(pv); });
      if (md.dish && !gm) { const d = mesh(md.dish, g); d.position.set(md.dishXZ[0], md.dishY, md.dishXZ[1]); g.userData.dish = d; }
      // пусковые: башня (азимут) → качающаяся часть (угол места) → ракеты / крышки контейнеров по слотам
      const tur = [], slots = [];
      if (md.LN) for (const [li, Ld] of md.LN.L.entries()) {
        const tg = new THREE.Group(), cg = new THREE.Group(), T = { tg, cg }; tg.position.fromArray(Ld.tp); cg.position.fromArray(Ld.cp);
        if (gm && md.LN.crew) {
          // расчёт ПЗРК: наводчик (пусковая 0) - тело и головы по позам на башне, руки по позам и труба на качающейся части;
          // второй номер (пусковая 1, без ракет) - своё тело и рука, показывает на цель. Видна поза, ближайшая к углу места (crewPose)
          const body = li === 0 ? gm.turret : gm.turret1, heads = li === 0 ? gm.th : [], arms = li === 0 ? gm.ca : gm.cs;
          if (body) obj(body.clone(), tg);
          const hs = heads.map((h) => obj(h.clone(), tg)), as = arms.map((a) => obj(a.clone(), cg));
          if (li === 0) { const lg = launcherGlb(u.key); if (lg) { obj(lg, cg); lg.position.fromArray(Ld.tubeAt); } }
          T.pose = { els: (li === 0 ? md.LN.crew.poses : md.LN.crew.spot).map((d) => d * D2R), parts: [], cur: -1 };
          T.pose.parts = T.pose.els.map((_, i) => [hs[i], as[i]].filter(Boolean)); crewPose(T.pose, 0);
        } else if (gm) { if (gm.turret) obj(gm.turret.clone(), tg); if (gm.cradle) obj(gm.cradle.clone(), cg); }
        else if (li > 0 && md.LN.crew) { /* процедурный расчёт (пока не пришла модель): второй номер - в корпусе */ }
        else {
          if (md.turret) mesh(md.turret, tg);
          // ПЗРК: готовая труба вместо процедурной (ось трубы - через слот; центр модели ниже оси из-за рукоятки)
          const lg = launcherGlb(u.key);
          if (lg) { obj(lg, cg); lg.position.set(Ld.slots[0][0], Ld.slots[0][1] - 0.06, Ld.slots[0][2]); } else if (md.cradle) mesh(md.cradle, cg);
        }
        // ракеты модели на направляющих - в слотах (пустой слот прячется, как у процедурных)
        if (gm && gm.missile) for (const sp of Ld.slots) { const q = new THREE.Group(); obj(gm.missile.clone(), q); if (gm.booster) obj(gm.booster.clone(), q); q.position.fromArray(sp); cg.add(q); slots.push(q); }
        // «Бук-М1»: в модели пусковой ракет нет - целая своя ракета (msl_buk) в каждом слоте, дальше 400 м - облегчённая (msl_buk_lo, как сама машина);
        // пришла позже - машина пересоберётся (models.js isUnitModel)
        if (gm && !gm.missile && md.LN.railMsl) for (const sp of Ld.slots) {
          const q = unitMissileGlb(u.key, true); if (!q) break; const lo = samMissileLo(u.key);
          let o = q.missile; if (lo) { o = new THREE.LOD(); o.addLevel(q.missile, 0); o.addLevel(lo, 400); }
          obj(o, cg); o.position.fromArray(sp); slots.push(o);
        }
        // С-300: ракеты 9М83 в контейнерах - носы (видны через открытую крышку); дальше 400 м - пусто (как крышки: models.js near)
        if (gm && md.LN.inTube) for (const sp of Ld.slots) { const q = samNose(u.key, 2.2); if (!q) break; const L = new THREE.LOD(); obj(q, L); L.addLevel(q, 0); L.addLevel(new THREE.Object3D(), 400); L.position.fromArray(sp); cg.add(L); slots.push(L); }
        if (md.slotGeo && !gm) for (const sp of Ld.slots) { const sm = new THREE.Mesh(md.slotGeo, md.LN.box ? unitMat : wMat); sm.position.fromArray(sp); cg.add(sm); slots.push(sm); }
        tg.add(cg); g.add(tg); tur.push(T);
        // «Тор»: антенна сопровождения - на цапфе (tdish.p), крышки ячеек - на шарнирах по верхней кромке (lids.hinge; борт - по знаку x слота)
        if (gm && gm.tdish && md.LN.tdish) { const P = md.LN.tdish.p, pv = new THREE.Group(); obj(gm.tdish, pv); pv.position.fromArray(P); gm.tdish.position.set(-P[0], -P[1], -P[2]); tg.add(pv); g.userData.tdish = pv; }
        // M163: блок стволов - в люльке, крутится вокруг своей оси (spin); prepare.js кладёт barrels в оси башни (от tp) - сдвиг на −cp и на ось
        if (gm && gm.barrels && md.LN.spin) { const P = md.LN.spin.p, pv = new THREE.Group(); obj(gm.barrels, pv); pv.position.fromArray(P); gm.barrels.position.set(-Ld.cp[0] - P[0], -Ld.cp[1] - P[1], -Ld.cp[2] - P[2]); cg.add(pv); g.userData.spin = { o: pv, v: 0 }; }
        // «Шилка»: верхняя люлька на своих цапфах с тем же углом, тяга между люльками (обратным углом - остаётся параллельна себе), откат пар стволов
        if (gm && md.LN.twin && gm.cradle2) {
          const W = md.LN.twin, up = new THREE.Group(), at = (o, host, q) => { if (!o) return null; const z = new THREE.Group(); obj(o, z); o.position.set(-q[0], -q[1], -q[2]); host.add(z); return z; };
          up.position.fromArray(W.p); tg.add(up); at(gm.cradle2, up, W.p); let lk = null;
          if (gm.clink) { lk = new THREE.Group(); lk.position.set(W.link[0] - Ld.cp[0], W.link[1] - Ld.cp[1], W.link[2] - Ld.cp[2]); cg.add(lk); at(gm.clink, lk, W.link); }
          g.userData.twin = { up, lk, rl: at(gm.brl, cg, Ld.cp), ru: at(gm.bru, up, W.p), t: 0 };
        }
        // Skyguard: левый и правый ствол - дети люльки, ходят назад вдоль оси
        if (gm && md.LN.recoil && gm.brl) { const at = (o) => { const z = new THREE.Group(); obj(o, z); o.position.set(-Ld.cp[0], -Ld.cp[1], -Ld.cp[2]); cg.add(z); return z; }; g.userData.recoil = { b: [at(gm.brl), at(gm.bru)], t: 0 }; }
        // NASAMS: у каждой крышки свой шарнир (lids.piv, в осях башни; ось вдоль X - откидывается вперёд-вниз); С-300 - в осях пакета (onPack), поднимаются с ним
        if (gm && gm.lids.length && md.LN.lids) {
          const LD = md.LN.lids, H = LD.hinge; g.userData.lids = gm.lids.map((lid, i) => {
            const sp = Ld.slots[i], pv = new THREE.Group(); obj(lid, pv);
            if (LD.piv) { const q = LD.piv[i], c0 = LD.onPack ? Ld.cp : [0, 0, 0]; pv.position.fromArray(q); lid.position.set(-q[0] - c0[0], -q[1] - c0[1], -q[2] - c0[2]); } // prepare.js кладёт крышки в оси башни; на пакете (onPack) - ещё сдвиг на −cp («Оса»; у С-300 cp = 0)
            else { const sx = Math.sign(sp[0]); pv.position.set(sx * H[0], H[1], sp[1]); lid.position.set(-sx * H[0], -H[1], -sp[1]); pv.userData.sx = sx; }
            (LD.onPack ? cg : tg).add(pv); return pv;
          });
        }
        // Patriot: рвущиеся крышки - на пакете; prepare.js кладёт lid* в оси башни (от tp), пакет стоит в cp от неё - сдвиг на −cp (у С-300 cp = 0)
        // SAMP/T (blowLids 'tur'): пакет в модели уже стоит и не качается - крышки на башне, как их положил prepare.js
        if (gm && gm.lids.length && md.LN.blowLids) g.userData.blow = gm.lids.map((lid) => { if (!lid) return null; const onT = md.LN.blowLids === 'tur'; if (onT) lid.position.set(0, 0, 0); else lid.position.set(-Ld.cp[0], -Ld.cp[1], -Ld.cp[2]); return obj(lid, onT ? tg : cg); });
      }
      // С-300: штоки домкратов (вниз до земли) и гидроцилиндр подъёма - корпус на шарнире cylA смотрит на проушину стрелы, штоки выдвигаются (erectView)
      if (md.LN && md.LN.erect && md.LN.mode === 'cold' && C.fx && C.fx.wantLaunch) C.fx.wantLaunch(); // листы старта С-300 / С-400 - только в бою с ними
      // Patriot - так же, плюс подкос (cyl3…5, erect.cyl2) и секции мачты (в модели опущены, поднимаются на erect.mast м); цилиндры и мачта - на
      // поворотной плите (onTur: в группе башни, координаты частей - в осях машины при повороте 0, поэтому сдвиг на −tp)
      // «Бук-М1» - только цилиндр подъёма на башне (lift: без домкратов, угол пакета - наведение)
      if (gm && md.LN && (md.LN.erect || md.LN.lift)) {
        const E = md.LN.erect || md.LN.lift, onT = E.onTur && tur.length, host = onT ? tur[0].tg : g, T0 = onT ? md.LN.L[0].tp : [0, 0, 0];
        // SAMP/T: балки опор (E.arms) крутятся вокруг вертикали у своих шарниров, лапа - в группе своей балки (опускается в ней)
        if (E.arms && gm.arms.length) {
          g.userData.arms = E.arms.map((a, i) => { const pv = new THREE.Group(), o = a.o; pv.position.fromArray(o); g.add(pv); if (gm.arms[i]) { obj(gm.arms[i], pv); gm.arms[i].position.set(-o[0], -o[1], -o[2]); } return pv; });
          g.userData.jacks = gm.jacks.map((j, i) => { const q = new THREE.Group(), o = E.arms[i] ? E.arms[i].o : [0, 0, 0]; (g.userData.arms[i] || g).add(q); if (j) { obj(j, q); j.position.set(-o[0], -o[1], -o[2]); } return q; });
        } else g.userData.jacks = gm.jacks.filter(Boolean).map((j) => obj(j, g));
        // SAMP/T: пятка - ноги опускаются на heel.move, плита на шарнире heel.plate (низ ног) поворачивается на heel.a вокруг X
        if (E.heel && gm.heel) { const H = E.heel, legs = new THREE.Group(), pv = new THREE.Group(); g.add(legs); obj(gm.heel, legs); legs.add(pv); pv.position.fromArray(H.plate); if (gm.heelp) { obj(gm.heelp, pv); gm.heelp.position.set(-H.plate[0], -H.plate[1], -H.plate[2]); } g.userData.heel = { legs, pv }; }
        g.userData.cyl = [E, E.cyl2].filter(Boolean).map((c, k) => {
          const n = 1 + (c.rodFrac ? c.rodFrac.length : 2), ps = gm.cyl.slice(k * n, k * n + n), A = c.cylA; if (ps.length < n || !ps.every(Boolean)) return null; // SAMP/T - корпус и 3 штока (rodFrac)
          const pv = new THREE.Group(); pv.position.set(A[0] - T0[0], A[1] - T0[1], A[2] - T0[2]); host.add(pv);
          return { c, pv, parts: ps.map((p) => { const q = new THREE.Group(); obj(p, q); p.position.set(-A[0], -A[1], -A[2]); pv.add(q); return q; }) };
        }).filter(Boolean);
        if (E.mast) { const mg = new THREE.Group(); mg.position.set(-T0[0], -T0[1], -T0[2]); host.add(mg); g.userData.mast = gm.mast.map((m) => m && obj(m, mg)); }
        g.userData.erect = !!md.LN.erect;
      }
      // антенна обзора (готовая модель): на первой башне (без башни - на машине, Sentinel), ось вращения - центр её опоры (нижние 15 % по высоте)
      // «Тор-М2»: ось стакана - из паспорта (fold.axis), сама антенна (rfold) - на шарнире fold.hinge в стакане, в модели сложена (radarFold)
      if (gm && gm.radar) {
        const rd = gm.radar.clone(), pv = new THREE.Group(), F = md.LN && md.LN.fold; obj(rd, pv); (tur.length ? tur[0].tg : g).add(pv); const SR = md.LN && md.LN.sradar, ax = F ? F.axis : SR ? [SR.p[0], SR.p[2]] : (md.LN && md.LN.radarAx) || radarAxis(rd); pv.position.set(ax[0], 0, ax[1]); rd.position.set(-ax[0], 0, -ax[1]); g.userData.radar = pv;
        if (SR && gm.tdish) { const H = SR.dish, dp = new THREE.Group(); obj(gm.tdish, dp); dp.position.set(H[0] - ax[0], H[1], H[2] - ax[1]); gm.tdish.position.set(-H[0], -H[1], -H[2]); pv.add(dp); g.userData.sdish = dp; } // «Шилка»: зеркало - на антенне
        if (F && gm.rfold) { const H = F.hinge, fp = new THREE.Group(); obj(gm.rfold, fp); fp.position.set(H[0] - ax[0], H[1], H[2] - ax[1]); gm.rfold.position.set(-H[0], -H[1], -H[2]); pv.add(fp); g.userData.rfold = fp; }
      }
      g.userData.tur = tur; g.userData.slots = slots; g.userData.nSlots = md.LN ? slotCount(md.LN) : 0;
      if (md.LN && md.LN.mode === 'gun' || u.S.gun) g.userData.muz = muzzlesOf(u, g); // стрельба пушек: срезы стволов на подвижных частях (gunFx)
      addBlob(g, P.shadows ? (Q.get('blob') === '0' ? 0 : 0.75) : 1); // мягкое пятно под машиной: без карты теней - вместо тени, с ней - закрытое днищем небо (?blob=0)
      g.rotation.y = u.yaw; scene.add(g); unitMeshes.set(u.id, g); warmSoon(); // его ракета - собрать шейдеры заранее (оборона и онлайн ставят комплексы по ходу)
    }
    g.position.copy(u.pos); g.position.y -= 1.5; seat(g, u); // по рельефу: на склоне длинная машина не уходит в землю
  }
};
// расчёт ПЗРК: видна поза, ближайшая к углу места (позы через 15°; остальные скрыты), остаток докачивает сама качающаяся часть с руками и трубой
function crewPose(P, el) {
  let i = 0; for (let k = 1; k < P.els.length; k++) if (Math.abs(el - P.els[k]) < Math.abs(el - P.els[i])) i = k;
  if (i === P.cur) return; P.cur = i;
  P.parts.forEach((ps, k) => { for (const o of ps) o.visible = k === i; });
}
// «Тор», NASAMS, С-300: крышки ячеек и контейнеров (только вид; правило - как в sim/strike.js u.lid, чтобы и в онлайне, где u.lid не приходит).
// Следующая ячейка открывается, пока цель сопровождается и есть ракеты (у С-300 - и пакет поднят); ракета ушла - её крышка открыта ещё 3 с (С-300 - lids.hold, 5 с),
// следующая - заново с нуля
const sstep = (x) => x * x * (3 - 2 * x);
function torLids(u, g, dt) {
  const LN = LNCH[u.key], L = g.userData.lids, LD = LN.lids; if (!LD) return;
  const nS = slotCount(LN), nf = u.S.ammo - Math.max(0, Math.round(u.ammo)), st = u.lidSt || (u.lidSt = { n: nf, v: 0, a: L.map(() => 0), hold: L.map(() => 0) }); // на машине (u), не на модели: пересборка (подгрузка подробной) не сбрасывает
  if (nf > st.n) { for (let k = st.n; k < nf; k++) st.hold[(k % nS) % L.length] = LD.hold || 3; st.v = 0; }
  st.n = nf;
  const want = !!(u.track && !u.track.dead) && u.ammo > 0 && u.reloadT <= 0 && (!LN.erect || u.lel >= LN.el - 0.01), next = (nf % nS) % L.length;
  st.v = clamp(st.v + (want ? dt / LD.tOpen : -dt / LD.tClose), 0, 1);
  for (let k = 0; k < L.length; k++) {
    st.hold[k] = Math.max(0, st.hold[k] - dt);
    const tgt = st.hold[k] > 0 ? 1 : k === next ? st.v : 0;
    st.a[k] = k === next && !(st.hold[k] > 0) ? tgt : clamp(st.a[k] + clamp(tgt - st.a[k], -dt / LD.tClose, dt / LD.tOpen), 0, 1);
    const a = LD.open * sstep(st.a[k]);
    if (LD.minEl && LD.minEl[k] && (u.lel || 0) < LD.minEl[k]) { L[k].rotation.set(0, 0, 0); L[k].visible = tgt === 0 && st.a[k] < 0.01; continue; } // «Оса»: внутренние крышки при низком пакете упёрлись бы в станцию - срываются
    L[k].visible = true;
    if (LD.axis === 'y') L[k].rotation.y = LD.sgn[k] * a; else if (LD.piv) L[k].rotation.x = a; else L[k].rotation.z = L[k].userData.sx * a; // С-300 - наружу вокруг оси пакета, NASAMS - вокруг X, «Тор» - вбок
  }
}
// С-300 / С-400: домкраты и гидроцилиндр подъёма (только вид; угол пакета u.lel - из симуляции или снимка сервера). Домкраты внизу, пока РЛС
// включена или пакет не лёг (как график sim/strike.js erectStep: сначала домкраты, потом пакет; обратно - наоборот), ход - за jk с.
// Цилиндр - cylView ниже
function erectView(u, g, dt) {
  const LN = LNCH[u.key], E = LN.erect;
  u.jkV = clamp((u.jkV ?? (u.emit ? 1 : 0)) + ((u.emit && !u.dead) || u.lel > 0.001 ? dt : -dt) / E.jk, 0, 1);
  // SAMP/T: сначала балки опор (armT с из jk), потом лапы и пятка; выключили - в обратном порядке
  const tA = u.jkV * E.jk, kA = E.arms ? sstep(clamp(tA / E.armT, 0, 1)) : 1, kJ = E.arms ? sstep(clamp((tA - E.armT) / (E.jk - E.armT), 0, 1)) : sstep(u.jkV);
  const s = E.jack * kJ; for (const j of g.userData.jacks) j.position.y = -s;
  if (g.userData.arms) g.userData.arms.forEach((pv, i) => { pv.rotation.y = E.arms[i].a * kA; });
  if (g.userData.heel) { g.userData.heel.legs.position.y = -E.heel.move * kJ; g.userData.heel.pv.rotation.x = E.heel.a * kJ; }
  const M = g.userData.mast; // Patriot: мачта поднимается за mastT с, пока РЛС включена; выключили - опускается
  if (M) { u.mV = clamp((u.mV ?? (u.emit ? 1 : 0)) + (u.emit && !u.dead ? dt : -dt) / E.mastT, 0, 1); const k = sstep(u.mV); M.forEach((m, i) => { if (m) m.position.y = E.mast[i] * k; }); }
}
// гидроцилиндры подъёма (С-300, Patriot, «Бук-М1»): корпус поворачивается к проушине на пакете, штоки выдвигаются на половину и на всё удлинение
function cylView(u, g) {
  const LN = LNCH[u.key];
  for (const C of g.userData.cyl) {
    const q = cylPose(LN, u.lel, C.c); C.pv.rotation.x = q.rot;
    const F = C.c.rodFrac || [0.5, 1]; for (let i = 1; i < C.parts.length; i++) C.parts[i].position.fromArray(q.dir).multiplyScalar(q.ext * F[i - 1]); // штоки: С-300 - половина и всё удлинение, SAMP/T - rodFrac
  }
}
// «Тор-М2»: антенна обнаружения поднимается за fold.up с, пока РЛС включена (крутится - уже поднятая); выключили - стакан доворачивает на 0°
// (как в походе) и антенна складывается за fold.down с. Состояние - на машине (u.rfV): пересборка модели не сбрасывает
function radarFold(u, g, dt) {
  const F = LNCH[u.key].fold, R = g.userData.radar, on = u.emit && !u.dead;
  let v = u.rfV ?? (on ? 1 : 0);
  if (on) v += dt / F.up;
  else { const a = Math.atan2(Math.sin(R.rotation.y), Math.cos(R.rotation.y)), w = (RADAR_W[u.key] || 4) * Math.max(0, dt); if (Math.abs(a) > w) R.rotation.y = a - Math.sign(a) * w; else { R.rotation.y = 0; v -= dt / F.down; } }
  u.rfV = clamp(v, 0, 1); g.userData.rfold.rotation.x = F.angle * sstep(u.rfV);
}
// Patriot, PAC-3: крышка ячейки срывается при пуске - ушедших ракет крышек нет до перезарядки (по порядку слотов, как torLids; у PAC-3 слоты
// в порядке пуска - номер крышки слота в LN.lidOf)
function blowLids(u, g) {
  const L = g.userData.blow, ord = LNCH[u.key].lidOf, nf = u.S.ammo - Math.max(0, Math.round(u.ammo));
  L.forEach((l, j) => { if (l) l.visible = (ord ? ord.indexOf(j) : j) >= nf; });
}
// «Тор»: антенна сопровождения - по углу места цели (от положения покоя el0, в пределах lo…hi, не быстрее w рад/с); без цели - в покой
function torDish(u, g, dt) {
  const D = g.userData.tdish, DS = LNCH[u.key].tdish; let a = 0;
  if (DS.gun) a = clamp(u.lel || 0, DS.lo, DS.hi); // дальномер M163 смотрит по линии огня
  else if (u.track && !u.track.dead && u.emit) { D.getWorldPosition(LP); const t = u.track.pos; a = clamp(Math.atan2(t.y - LP.y, Math.hypot(t.x - LP.x, t.z - LP.z)) - DS.el0, DS.lo, DS.hi); }
  D.rotation.x += clamp(a - D.rotation.x, -DS.w * dt, DS.w * dt);
}
// блок стволов M163: раскрутка при стрельбе за 0,3 с, выбег ~1 с
function gunSpin(u, g, dt) {
  const s = g.userData.spin, w = LNCH[u.key].spin.w, on = u.gunOn && !u.dead; s.v = clamp(s.v + Math.max(0, dt) * (on ? w / 0.3 : -w), 0, w);
  if (s.v > 0) s.o.rotation.z += s.v * dt;
}
// Skyguard: стволы откатываются по очереди - рывок назад, накат медленнее
function gunRecoil(u, g, dt) {
  const W = g.userData.recoil, R = LNCH[u.key].recoil, on = u.gunOn && !u.dead; if (on) W.t += Math.max(0, dt) * R.rate;
  W.b.forEach((o, i) => { const f = (W.t + i * 0.5) % 1; o.position.z = on ? R.rec * (f < 0.2 ? f / 0.2 : (1 - f) / 0.8) : Math.max(0, o.position.z - Math.max(0, dt) * 0.6); });
}
// «Шилка»: верхняя люлька - тот же угол, тяга - обратный; откат пар стволов по очереди, пока стреляет (вблизи)
function twinGun(u, g, dt) {
  const W = g.userData.twin, R = LNCH[u.key].twin.rec; W.up.rotation.x = u.lel; if (W.lk) W.lk.rotation.x = -u.lel;
  const on = u.gunOn && !u.dead; if (on) W.t += Math.max(0, dt) * 14;
  const a = on ? (W.t % 1 < 0.5 ? R : 0) : 0; if (W.rl) W.rl.position.z = a; if (W.ru) W.ru.position.z = on ? R - a : 0;
}
// срезы стволов (gunfx.js, в осях машины при башне и люльке в покое) → на ту подвижную часть, к которой ближе: откатный ствол («Шилка», Skyguard),
// верхняя люлька, блок стволов M163, иначе люлька. Считается при сборке машины, пока всё в покое
function muzzlesOf(u, g) {
  const T = g.userData.tur[0]; if (!T) return null;
  const M = gunMuzzles(u.key), W = g.userData.twin, R = g.userData.recoil, Sp = g.userData.spin;
  const hosts = [W && W.rl, W && W.ru, ...(R ? R.b : []), Sp && Sp.o].filter(Boolean);
  g.updateMatrixWorld(true); const B = new THREE.Box3(), list = [];
  const pts = M.p || [[0, 0, 0]];
  for (const q of pts) {
    const wp = M.p ? g.localToWorld(new THREE.Vector3(...q)) : T.cg.localToWorld(new THREE.Vector3(0, 0, -2));
    let host = T.cg, best = 0.6;
    for (const h of hosts) { const d = B.setFromObject(h).distanceToPoint(wp); if (d < best) { best = d; host = h; } }
    const wd = new THREE.Vector3(0, 0, -1).transformDirection(g.matrixWorld), inv = new THREE.Matrix4().copy(host.matrixWorld).invert();
    list.push({ host, p: wp.applyMatrix4(inv), d: wd.transformDirection(inv), n: Math.floor(Math.random() * 12), slot: {} });
  }
  return { list, k: M.k, fl: M.fl, acc: 0, i: 0 };
}
// очередь: выстрелы по стволам по очереди с темпом комплекса; трассирующий - каждый 3-й снаряд ствола, клуб дыма - на каждый 4-й;
// вспышка и дым - ближе 1,5 км, трассеры - до 7 км; из своей машины (вид оператора) - только трассеры
const GP = new THREE.Vector3(), GD = new THREE.Vector3();
function gunFx(u, g, dt, fp) {
  const M = g.userData.muz, n0 = M.list.length, dc = camera.position.distanceTo(u.pos); if (u.dead || dc > 7000 || !n0) return;
  const G = u.S.gun || {}; M.acc += Math.max(0, dt) * (G.rof || 30); let n = Math.min(6, Math.floor(M.acc)); M.acc -= n;
  const near = dc < 1500 && !fp; // вид оператора: модели своей машины не видно - вспышка висела бы в воздухе
  if (n) for (const b of M.list) b.host.updateWorldMatrix(true, false);
  while (n-- > 0) {
    const b = M.list[M.i++ % n0]; b.n++;
    GP.copy(b.p).applyMatrix4(b.host.matrixWorld); GD.copy(b.d).transformDirection(b.host.matrixWorld);
    C.fx.gun.shot(GP, GD, M.k, M.fl, b.slot, b.n % 3 === 0, !fp && b.n % 4 === 0, G.v || 950, near);
  }
}
// антенна «Шилки»: секторный поиск ±S.sec от оси башни (сектор всегда смотрит туда же, куда башня; у РПК-2 - 30-80°), угол места при этом тоже меняется;
// цель на сопровождении - поворачивается на неё в том же секторе, зеркало - по углу места; РЛС выключена - стоит
function shilkaRadar(u, g, dt) {
  const S = LNCH[u.key].sradar, R = g.userData.radar, D = g.userData.sdish, w = S.w * Math.max(0, dt); let el = 0.05, az = null;
  if (u.emit && u.track && !u.track.dead) {
    D.getWorldPosition(LP); const t = u.track.pos; az = clamp(wrapA(Math.atan2(-(t.x - LP.x), -(t.z - LP.z)) - u.yaw - u.lyaw), -S.sec, S.sec);
    el = clamp(Math.atan2(t.y - LP.y, Math.hypot(t.x - LP.x, t.z - LP.z)), S.lo, S.hi);
  } else if (u.emit) { const q = g.userData.scan = (g.userData.scan || 0) + Math.max(0, dt) * S.rate / S.sec; az = S.sec * (Math.abs(((q + 1) % 4 + 4) % 4 - 2) - 1); el = 0.1 + 0.1 * Math.sin(q * 0.8); } // туда-обратно ровным ходом
  if (az !== null) R.rotation.y += clamp(az - R.rotation.y, -w, w);
  D.rotation.x += clamp(el - D.rotation.x, -w, w);
}
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// ось антенны обзора: центр (x, z) вершин её нижней части - опоры или мачты (тарелка бывает смещена от оси)
const RADAR_W = { gepard: 6.3, tor: 6.3, torm2: 6.3, osa: 3.5, pantsir: 4.2, roland: 6.3, tunguska: 6.3, rapier: 4, gpsjamw: 3.1, gpsjam: 0.63 }; // рад/с: Gepard и «Тор» ≈ 60 об/мин, «Оса» и «Панцирь» - медленнее, Sentinel - 30, П-18 - 6
function radarAxis(o) {
  o.updateMatrixWorld(true); const V = new THREE.Vector3(), P = [];
  o.traverse((m) => { if (!m.isMesh) return; const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) { V.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); P.push(V.x, V.y, V.z); } });
  let y0 = 1e9, y1 = -1e9; for (let i = 1; i < P.length; i += 3) { y0 = Math.min(y0, P[i]); y1 = Math.max(y1, P[i]); }
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const lim = y0 + (y1 - y0) * 0.15;
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] <= lim) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
  return x0 < 1e8 ? [(x0 + x1) / 2, (z0 + z1) / 2] : [0, 0];
}
// мягкое тёмное пятно под машиной по её габаритам (радиальный градиент, без записи глубины)
let blobTex = null;
function addBlob(g, k = 1) {
  if (!k) return;
  if (!blobTex) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext && c.getContext('2d'); if (x) { const gr = x.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); } blobTex = new THREE.CanvasTexture(c); }
  const sz = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()), q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, color: 0x000000, opacity: k }));
  q.rotation.x = -Math.PI / 2; q.scale.set(Math.max(2, sz.x * (k < 1 ? 1.2 : 1.35)), Math.max(2, sz.z * (k < 1 ? 1.15 : 1.25)), 1); q.position.y = 0.08; q.renderOrder = 1; g.add(q);
}
const dist = (p) => camera.position.distanceTo(p);
const TP = new THREE.Vector3();
// объекты-цели: готовые постройки (сотни тысяч треугольников на объект) - только ближе P.lodObj, дальше - их сильно упрощённые
// копии (city-render.js farIndex: та же форма и текстура), коробки - только пока модели грузятся. Окно ТВ - всё подробно (его узкое поле зрения само отсекает лишнее)
const objC = new Map();
// объект-сцена (city.js SITES): подробная модель (150 тыс. треугольников) - ближе SITE_NEAR, грузится, когда камера подлетела на SITE_NEAR · 1,6
// или окно ТВ смотрит на объект (at - точка взгляда; до того - только дальняя копия _lo); в окне ТВ (D огромное) - подробная, если пришла
// «Низкий» (слабые телефоны) - только дальняя копия: подробная - 13 МБ и 150 тыс. треугольников
const SITE_NEAR = 1200, SITE_HI = gfxKey !== 'low' || CINEMA;
// прицел с узким полем зрения приближает объект так же, как подлёт: порог - по видимому размеру (до ×2,5); вернуться к дальней копии - на 6 % дальше (без мигания на границе)
let LK = 1;
const lodFov = (fov) => Math.min(2.5, Math.max(1, Math.tan(27.5 * D2R) / Math.tan(Math.max(1, fov) * D2R / 2)));
function siteLod(o, g, c, p, D, at) {
  const G = C.G, f = G.objFar && G.objFar[o.id], b = G.objBox[o.id], d = Math.hypot(c.x - p.x, c.z - p.z) - c.r, Ds = D > 1e8 ? D : Math.min(D, SITE_NEAR * LK) * (g.visible ? 1.06 : 1);
  if (SITE_HI && !g.userData.want && (d < SITE_NEAR * 1.6 * LK || (at && Math.hypot(c.x - at.x, c.z - at.z) - c.r < 300))) { g.userData.want = true; wantModel(o.site); }
  const fr = !!(f && f.userData.site), full = !!g.userData.site && d < Ds, far = P.siteFar && d > P.siteFar * LK; // телефон: дальше siteFar - коробка вместо дальней копии (она ~10 тыс. треугольников на здание)
  g.visible = full; if (f) f.visible = !full && fr && !far; if (b) b.visible = !full && (!fr || far); // заглушка - пока нет ни подробной, ни дальней
  if (full && !g.userData.placeDone) sitePlace(o, g);
}
function objLod(p, D, at) {
  const G = C.G; if (!G || !G.objGroup) return;
  for (const o of city.objects) {
    const g = G.objGroup[o.id]; if (!g) continue;
    let c = objC.get(o.id);
    // стена игры у ГЭС (wall, до 2 км в стороны) - не сцена: в центр и радиус детализации не входит
    if (!c) { const L = !o.site && o.models && o.models.length ? o.models : o.parts.filter((q) => !q.wall); let x = 0, z = 0, r = 0; for (const q of L) { x += q.x; z += q.z; } x /= L.length; z /= L.length; for (const q of L) r = Math.max(r, Math.hypot(q.x - x, q.z - z)); objC.set(o.id, c = { x, z, r }); }
    if (o.site) { siteLod(o, g, c, p, D, at); continue; }
    const full = Math.hypot(c.x - p.x, c.z - p.z) - c.r < D * (D > 1e8 ? 1 : LK * (g.visible ? 1.06 : 1)), b = G.objBox[o.id], f = G.objFar && G.objFar[o.id], fr = !!(f && f.userData.ready);
    g.visible = full; if (f) { f.visible = !full && fr; if (fr && f.userData.ruin !== g.userData.ruin && g.userData.ruin !== undefined) objLook(o.id, g.userData.ruin); } // вдали - упрощённые копии тех же построек
    if (b) b.visible = (!full && !fr) || g.userData.left.size > 0; // коробка - пока не пришли модели (или нет дальних копий)
  }
}
// окно ТВ (контейнер): своя детализация на время его кадра - машины по размеру в пикселях окна, объекты подробно, дома и
// деревья моделями вокруг точки, куда смотрит контейнер, фасады - с детализацией по пикселю окна. Остальной кадр не трогается.
// at - точка взгляда, hPx - высота окна в пикселях; возвращает функцию «вернуть как было»
const podSaved = [];
C.podPass = function (cam, at, hPx) {
  const pk = hPx / 2 / Math.tan(cam.fov * D2R / 2); podSaved.length = 0;
  for (const g of unitMeshes.values()) { const R = g.userData.R; if (R === undefined) continue; const v = R * pk > 1.5 * cam.position.distanceTo(g.position); if (v !== g.visible) { podSaved.push(g, g.visible); g.visible = v; } }
  objLod(cam.position, 1e9, at);
  const px0 = UPX.value, c0 = ENV.uCam.value.clone();
  UPX.value = 2 * Math.tan(cam.fov * D2R / 2) / hPx; ENV.uCam.value.copy(cam.position);
  const d = cam.position.distanceTo(at), back = C.G && C.G.nearPod && P.bldNear ? C.G.nearPod(cam, at, clamp(d * Math.tan(cam.fov * D2R / 2) * 1.5, 150, 600)) : null;
  return () => {
    for (let i = 0; i < podSaved.length; i += 2) podSaved[i].visible = podSaved[i + 1];
    objLod(camera.position, P.lodObj); UPX.value = px0; ENV.uCam.value.copy(c0); if (back) back();
  };
};
const raidFx = {
  down(a) { C.fx.explosion(a.pos, a.role === 'decoy' ? 8 : 22, a.role === 'decoy' ? 'air' : 'plane'); /* 'plane' - свой лист: топливо и обломки */ if (a.role === 'decoy') snd.samBurst(dist(a.pos), 0.8); else snd.planeKill(dist(a.pos)); const g = planeMeshes.get(a.id); if (g) { planeMeshes.delete(a.id); const hi = g.userData.lod && g.userData.lod.hi; if (hi && hi.visible && g.visible && !a.heli && a.role !== 'decoy' && breaks.filter((w) => !w.done).length < (P.fxLo ? 2 : 3) && dist(a.pos) < 6000) { g.updateMatrixWorld(true); breaks.push(createWreck({ scene, model: hi, ship: g, vel: a.vel, ground: (x, z) => city.topAt(x, z), fx: C.fx, renderer, wind: C.windV || null, boom: false })); scene.remove(g); } else wrecks.push({ g, vel: a.vel.clone(), spin: (Math.random() - 0.5) * 3, t: 0 }); } sfDown(a); if (C.hooks.planeDown) C.hooks.planeDown(a); },
  out(a) { const g = planeMeshes.get(a.id); if (g) { scene.remove(g); planeMeshes.delete(a.id); } if (C.hooks.planeOut) C.hooks.planeOut(a); },
  release(a, key) { const k = AG[key] && AG[key].kind; if ((k === 'agm' || k === 'arm' || k === 'cruise') && a.role !== 'carrier') snd.airLaunch(dist(a.pos)); if (C.hooks.aiRelease) C.hooks.aiRelease(a, key); }, // ракета с самолёта ИИ - запись пуска
};
const aaaT = new Map();
const simFx = {
  // ракета в полёте: маршевая ступень (+ ускоритель), факел; старт - по типу пусковой (launchers.js)
  samLaunch(m) {
    // ракета из модели комплекса (если есть) или процедурная; ускоритель - отдельной частью, отвалится в полёте; факел - у среза сопла (units-render.js)
    const L = mslView(m).L, big = L > 5, g = samMissileMesh(m, unitMissileGlb(m.unit.key), wMat);
    g.position.copy(m.pos); g.lookAt(LP.copy(m.pos).sub(m.dir));
    scene.add(g); samMeshes.set(m.id, g);
    const mode = m.ln ? m.ln.mode : 'rail', d = dist(m.pos);
    if (mode === 'cold' && m.ln.ej.acc) {
      // С-300 / С-400 (своя пусковая 5П85): газ толкает ракету в контейнере - хвост выходит из устья через ej.tube: облако выброса (лист Blender у устья)
      // и хлопок записи; двигатель - через ej.t от начала: рёв записи и лист запуска двигателя (samIgnite). Рули 9М83 сложены - раскрываются после выхода
      const ej = m.ln.ej, Ld = m.ln.L[0], sp = Ld.slots[m.slot] || Ld.slots[0];
      m.ejAt = { t: ej.tube, p: lnchToWorld(m.unit, Ld, [sp[0], sp[1], sp[2] - ej.mouth], new THREE.Vector3()) };
      m.coldRec = !!snd.coldLaunch(d, false, { exit: Math.max(0, ej.tube - m.t), ign: Math.max(0, ej.t - m.t) });
      finsFold(g);
    } else if (mode === 'cold') {
      C.fx.launchCold(LP.copy(m.pos).addScaledVector(m.dir, L / 2), m.dir, big);
      // «Тор» (9М331): катапульта выбрасывает ракету, газовые рули склоняют её, двигатель - только через ≈ 1 с на ≈ 20 м. В записях С-300 рёв идёт
      // через 0,3-0,5 с после хлопка - факел загорался бы раньше двигателя. Поэтому здесь - хлопок катапульты, а вспышка, факел и рёв - в расчётный момент (samIgnite)
      if (m.ln.ej && m.ln.ej.tilt) { snd.eject(d, false); m.coldRec = false; }
      else { const rec = snd.coldLaunch(d, !big); m.coldRec = !!rec; if (rec) m.visIgn = rec.gap; } // С-300 / С-400: запись старта; вспышка и факел - когда в записи начинается рёв, полёт (зажигание в расчёте) - прежний
    }
    else if (mode === 'tube') { C.fx.launchTube(m.pos, m.dir); snd.eject(d, false); }
    else { C.fx.launchHot(m.pos, m.dir, big, m.unit.pos.clone().setY(city.groundH(m.unit.pos.x, m.unit.pos.z))); snd.samLaunch(d, big, m.unit.key); }
    if (C.hooks.samLaunch) C.hooks.samLaunch(m);
  },
  samIgnite(m) {
    if (m.visIgn !== undefined) return; // под запись - вспышка в отрисовке
    // С-300 / С-400: с клубами следа (plume.js) - розжиг самого факела (вспышка, язык огня, выхлоп клубами по калибру) и след от сопла по настоящему
    // пути ракеты (Mark 2026-11-01: лист «столб первой секунды» снят вертикально и плоский - ракета клонится к цели, а столб стоит). Без клубов (?wts=0) -
    // лист Blender: вспышка, огненный хвост и столб дыма первой секунды (≈ 42 м над точкой зажигания); свой след игры - выше него (trailY)
    const V = mslView(m), p = LP.copy(m.pos).addScaledVector(m.dir, -V.L / 2), own = m.ln && m.ln.ej && m.ln.ej.acc;
    if (own && trailPuffsOn()) { /* всё - в факеле (plume.js setIgnition) */ } else if (own && C.fx.launchSheet('launch_ignite', p)) m.trailY = p.y + 38; else C.fx.ignite(p, m.dir, V.L > 5);
    if (!m.coldRec) snd.samLaunch(dist(m.pos), V.L > 5, m.unit.key);
  },
  samJet(m) { C.fx.jet(m.pos, m.dir); },
  samStage(m) {
    const g = samMeshes.get(m.id), b = g && g.userData.booster; if (!b) return;
    // ускоритель отваливается и падает, кувыркаясь; факел переходит на срез маршевой ступени
    b.getWorldPosition(LP); g.remove(b);
    const q = new THREE.Group(); q.add(b); b.position.set(0, 0, 0); q.position.copy(LP); q.quaternion.copy(g.quaternion); scene.add(q);
    debris.push({ g: q, vel: m.dir.clone().multiplyScalar(m.speed * 0.85), spin: new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3), t: 0 });
    g.userData.booster = null;
    if (g.userData.nzM) { const n = g.userData.nzM; g.userData.flame.at(n.x, n.y, n.z); } else g.userData.flame.move(-m.M.L / 2 + m.M.L * m.ln.stage);
    C.fx.stage(LP, m.dir);
  },
  samTrail(m) { C.fx.samTrail(m); },
  samEnd(m, hit) { const g = samMeshes.get(m.id); if (g) { scene.remove(g); samMeshes.delete(m.id); } if (hit) sfIcp(m.unit, m.target, 1); if (C.hooks.samEnd) C.hooks.samEnd(m, hit); },
  wpnIgnite(w) { snd.tbmLaunch(dist(w.pos), true); C.fx.ignite(w.pos, w.dir, true); }, // «Кинжал» сошёл с пилона - двигатель
  wpnRelease(w) {
    const g = relMesh(w); scene.add(g); wpnMeshes.set(w.id, g);
    // «Мульти-волна»: старт баллистики с пусковой - рёв; крылатая с носителя - хлопок и запуск двигателя
    if (w.ev && !w.decoy && w.W.kind === 'tbm' && w.phase !== 'drop') snd.tbmLaunch(dist(w.pos)); // воздушный пуск - рёв при зажигании (wpnIgnite)
    else if (w.ev && w.owner && w.owner.role === 'carrier') snd.cruiseLaunch(dist(w.pos));
    if (w.owner === C.player) snd.release(w.W.kind === 'agm' || w.W.kind === 'arm');
    if (C.hooks.wpnRelease) C.hooks.wpnRelease(w);
  },
  wpnTrail(w) { // огонь и дым - из среза сопла (w.nzL - сопло в осях модели: +Z к хвосту, как после lookAt)
    if (!w.nzL) { C.fx.wpnTrail(w); return; }
    C.fx.wpnTrail(w, wpnNozzle(w, TP));
  },
  wpnEnd(w, res) { const g = wpnMeshes.get(w.id); if (g) { scene.remove(g); wpnMeshes.delete(w.id); } sfWpn(w, res); if (C.hooks.wpnEnd) C.hooks.wpnEnd(w, res); },
  explosion(p, R, kind) { if (kind !== 'air' && C.G && C.G.kitHit) C.G.kitHit(p, R); /* свои дома: разрушение от попадания и близкого разрыва */ C.fx.explosion(p, R, kind); C.fx.crater(p, R, kind, city.groundH(p.x, p.z), city.bldAt(p.x, p.z)); if (kind === 'air') snd.samBurst(dist(p), R / 12); else snd.explosion(dist(p), R / (kind === 'tbm' ? 13 : R >= 45 ? 16 : 20), kind); }, // в воздухе - подрыв ЗУР / перехват
  gunFire(u, t, hits, dt) {
    const gm = unitMeshes.get(u.id); if (!gm || !gm.userData.muz) C.fx.gunFire(u.pos, t.pos, hits, dt, u.S.gun && u.S.gun.v); // с моделью - трассеры из стволов (gunFx)
    if (snd.gunLoop(u.id, dist(u.pos), u.key)) return; // многоствольные - записанная очередь
    const k = (aaaT.get(u.id) || 0) - dt; if (k <= 0) { snd.aaa(dist(u.pos), /gepard|skyguard|skynex/.test(u.key) ? 35 : 23, u.S.gun && u.S.gun.rof); aaaT.set(u.id, 0.16); } else aaaT.set(u.id, k);
  },
  gunHit(u, t) { if (t.isMun) sfIcp(u, t, 2); else if (!t.dead) { if (t.sfBy) Object.assign(t.sfBy, { me: !!u.manual, key: 'g' + u.id + ':' + t.id }); sfPush(sfUnit(u), sfAir(t), 'hit', 'g' + u.id + ':' + t.id, 2); } }, // очередь попала: одна строка на цель раз в 2 с; сбитие - в sfDown / sfHurt1
  objectHit(o, amount, p) { if (C.hooks.objectHit) C.hooks.objectHit(o, amount, p); },
  bldDestroyed(o, b, now = true) { // постройка объекта-сцены разбита: разрушенный вид и пожар на ней; склад (chain) - серия вторичных взрывов;
    // now = false - снимок боя (онлайн, вход в идущий бой: net.js applyState): башня сразу лежит, вторичных взрывов нет
    siteLook(o, now); const q = o.parts.find((p) => p.b === b);
    // у штаба «П» - каждый корпус; у башни - только основание (пояса выше - не пожар); seat - стоит на нуле сцены (city.js siteParts y: насосная на плитах
    // набережной - земля игры под ними ниже), корабль - на палубе (дно реки ниже), размер - по ширине; секции плотины (nofire) - бетон, пожара нет
    if (C.fx && !SITES[o.site].b[b].nofire) for (const p of o.parts) if (p.b === b && (p.seat || !(p.y0 > city.groundH(p.x, p.z) + 3)))
      C.fx.burn(new THREE.Vector3(p.x, p.water ? p.y0 + p.h * 0.6 : p.seat ? p.y0 + 2 : city.groundH(p.x, p.z) + 2, p.z), Math.min(60, (p.water ? Math.min(p.w, p.d) : p.w || p.r * 2 || 20) * 0.6));
    if (q && now && SITES[o.site].b[b].chain) for (let i = 0, t = 0.25; i < 7; i++, t += 0.35 + Math.random() * 0.6) chainQ.push({ t, x: q.x + (Math.random() - 0.5) * (q.w || q.r * 2 || 10) * 0.8, z: q.z + (Math.random() - 0.5) * (q.d || q.r * 2 || 10) * 0.8, R: i ? 7 + Math.random() * 9 : 22 });
  },
  objectDestroyed(o, by) {
    objLook(o.id, true);
    if (!o.site) for (const q of o.parts) C.fx.burn(new THREE.Vector3(q.x, city.groundH(q.x, q.z) + 2, q.z), Math.min(60, (q.w || q.r * 2 || 20) * 0.6));
    if (C.hooks.objectDestroyed) C.hooks.objectDestroyed(o, by);
  },
  unitHit(u, a) { if (C.hooks.unitHit) C.hooks.unitHit(u, a); },
  unitDestroyed(u, by) {
    const g = unitMeshes.get(u.id); if (g) g.traverse((o) => { if (o.isMesh) o.material = deadMat; });
    C.fx.burn(u.pos, 10);
    if (C.hooks.unitDestroyed) C.hooks.unitDestroyed(u, by);
  },
  radarState(u) { if (C.hooks.radarState) C.hooks.radarState(u); },
  cmDrop(a, type, made) { C.fx.cmDrop(a, type, made); if (a === C.player) { if (type === 'flare') snd.flare(); else snd.chaff(); } },
  decoyed(m, f) { if (C.hooks.decoyed) C.hooks.decoyed(m, f); },
  trackBroken(u, a) { if (C.hooks.trackBroken) C.hooks.trackBroken(u, a); },
};
// ── лента справа (sidefeed.js, Mark 2026-12-06): попадания и уничтожения во всех режимах основной игры - «кто [чем] кого», 2 с. Свои - синим,
// противник - красным, игрок - золотом. Онлайн - нет (там своя лента сбитий, online.js). Оружие самолётов - по wpnEnd (что задело и что
// погибло - res), ЗУР и пушки по самолётам - через ctx.hurt (кто: by, unit), перехваты оружия - samEnd / gunHit, гибель самолёта - raidFx.down ──
const sideFeed = createSideFeed({ touch: IS_TOUCH }); C.sideFeed = sideFeed;
let sfRun = 1; const sfNew = () => { sideFeed.clear(); sfRun++; }; // новый бой: самолёт игрока тот же - метка «сбит уже записан» (sfK) - по номеру боя
const sfOff = () => C.state !== 'play' || C.ended || !!(C.net && C.net.battle) || C.lastGame === 'online';
const sfAtkMe = () => !!C.player || (setup.game === 'multi' && setup.mrole === 'atk'); // игрок за налёт: вылет, «Мульти-волна» за удар
const sfT = (atk) => (atk === sfAtkMe() ? 0 : 1); // 0 - своя команда, 1 - противник
function sfPlane(a) { // имя самолёта ИИ: носитель, ложная цель (её оружие), вертолёт, самолёт налёта
  if (a.role === 'carrier') return a.carrierName || '';
  if (a.role === 'decoy') return (AG[a.decoyKey] || {}).short || '';
  const k = a.heli ? a.plane : (planeModel(a.side, classOfRole(a.role), a.plane || raidPlane(a.side, C.raidEra, a.role)) || {}).name;
  return PLANES[k] ? trIf(PLANES[k]) : tr('Самолёт');
}
const sfAir = (a) => (a === C.player ? { n: tr('Вы'), t: sfT(true), me: true } : { n: sfPlane(a), t: sfT(true) });
const sfUnit = (u) => ({ n: u.S.short || u.S.name, t: sfT(false), me: !!u.manual }); // комплекс под управлением игрока - золотом
function sfPush(A, V, kind, key, gap = 1, w = '') {
  if (sfOff() || !V || !V.n) return;
  sideFeed.push({ a: A ? A.n : '', at: A ? A.t : 0, am: !!(A && A.me), w, v: V.n, vt: V.t, vm: !!V.me, kind, key, gap });
}
// ЗУР / пушка по самолёту: кто бил - до урона (гибель внутри raid.hurt → raidFx.down), строка попадания - после (если жив)
// key - строка попадания этого же стрелка: сбитие заменяет её, если она ещё на экране
function sfHurt0(a, by, unit) { if (a.isMun) return; const q = !unit && a.sfBy && a.sfBy.n === by && a.sfBy.key[0] === 'g' ? a.sfBy : null; /* та же пушка - ключ и «игрок» из gunHit */ a.sfBy = { n: by, t: sfT(false), me: q ? q.me : !!(unit && unit.manual), key: unit ? 's' + unit.id + ':' + a.id : q ? q.key : 'k' + a.id }; }
function sfHurt1(a, by, unit) {
  if (a.isMun || !a.sfBy) return;
  if (a.dead) { if (a === C.player && a.sfK !== sfRun) { a.sfK = sfRun; sfPush(a.sfBy, sfAir(a), 'kill', a.sfBy.key, 9); } return; }
  if (unit) sfPush(a.sfBy, sfAir(a), 'hit', 's' + unit.id + ':' + a.id, 1); // пушка - строкой в gunHit (там известен комплекс)
}
function sfDown(a) { if (a.sfK || !a.sfBy) return; a.sfK = true; sfPush(a.sfBy, sfAir(a), 'kill', a.sfBy.key, 9); } // упал без попаданий - не пишем
// перехват летящего оружия: ракетой (gap 1) или очередью (gap 2); у очереди попадание без перехвата - тоже строка
function sfIcp(u, w, gap) {
  if (!w || !w.isMun || w.decoy || !u) return;
  if (w.dead) { if (w.intercepted && !w.sfK) { w.sfK = true; sfPush(sfUnit(u), { n: w.W.short, t: sfT(true) }, 'kill', 'w' + w.id, 9); } }
  else if (gap > 1) sfPush(sfUnit(u), { n: w.W.short, t: sfT(true) }, 'hit', 'g' + u.id + ':w' + w.id, gap);
}
// оружие самолёта или «Мульти-волны» разорвалось: по каждому задетому объекту и комплексу - попадание или уничтожение (blast берёт только живых)
function sfWpn(w, res) {
  if (res.intercepted || w.decoy || (!res.objects.length && !res.units.length)) return;
  const A = w.owner ? sfAir(w.owner) : null, sh = w.W.short, ow = w.owner ? w.owner.id : 'ev', at = sfT(true);
  for (const o of res.objects) sfPush(A || { n: '', t: at }, { n: o.name, t: sfT(false) }, o.dead ? 'kill' : 'hit', 'o' + ow + sh + ':' + o.id, 1, sh);
  for (const u of res.units) sfPush(A || { n: '', t: at }, sfUnit(u), u.dead ? 'kill' : 'hit', 'u' + ow + sh + ':' + u.id, 1, sh);
}
// подвеска ИИ-самолёта с готовой моделью: тяжёлое - ближе к фюзеляжу (как у игрока); k - номер изделия этого типа
const LOD_D = 2500; // дальше LOD_D - простая модель самолёта
function hangLoad(g, stations, load, plane, inBay = false, outL = null) {
  const out = [], seatL = [], pmH = plane ? planeMeta(plane) : null, outSt = new Set((inBay && outL) || []), ord = stOrder(stations.length, !!(pmH && pmH.heli)); let oi = 0; // порядок развески - как у игрока (models.js stOrder)
  for (const l of [...load].sort((x, y) => AG[y.key].mass - AG[x.key].mass)) for (let k = 0; k < l.n && oi < ord.length; k++) {
    const TP = plane ? tipPods(plane, l.key) : null; if (TP) { if (weaponPending(l.key)) wantWeapon(l.key); for (const T of TP) { const m = pylonMesh(l.key, AG[l.key], weaponGeo, wMat); m.position.copy(T.p); m.rotation.z = T.rz; g.add(m); out.push({ m, l, k: 0, out: true }); } break; } // «Сорбция» на законцовках
    if (inBay && AG[l.key].kind === 'ecm') continue; // у малозаметных станция помех встроенная - в отсеке её нет (и место подвески она не занимает: иначе следующий груз сдвигался)
    const st = ord[oi++], W = AG[l.key], p = stations[st]; if (!p) continue;
    const m = pylonMesh(l.key, W, weaponGeo, wMat); if (weaponPending(l.key)) wantWeapon(l.key); // пришла - самолёты пересоберутся
    m.position.set(W.kind === 'tbm' ? 0 : p.x, p.y - (W.vis.hang ?? W.vis.r) - 0.05, p.z); g.add(m); out.push({ m, l, k, out: outSt.has(st) }); if (W.kind !== 'tbm' && (!inBay || outSt.has(st))) seatL.push({ m, st, key: l.key, W }); // «Кинжал» - под фюзеляжем по оси
  }
  if (inBay && !seatL.length) return out; // в отсеке - на точке, без балок и надставок
  const extra = seatStores(g, plane, seatL); if (extra) out.push({ m: extra, l: { n: 1 }, k: 0, out: inBay }); // балки и надставки: как подвеска, только вблизи
  return out;
}
// посадка машины на рельеф: наклон по высоте земли спереди / сзади и слева / справа, высота - по средней из четырёх точек
// (раньше - по центру: на склоне нос или корма длинной машины уходили в землю). Пересчёт - когда машину переставили
const SEAT_B = new THREE.Box3();
function seat(g, u) {
  if (u.roof) return; // ПЗРК на крыше
  const k = `${u.pos.x},${u.pos.z},${u.yaw}`;
  if (g.userData.seatK !== k) {
    g.userData.seatK = k;
    if (!g.userData.half) { const r0 = g.rotation.y, p0 = g.position.clone(); g.rotation.set(0, 0, 0); g.position.set(0, 0, 0); g.updateMatrixWorld(true); SEAT_B.setFromObject(g); g.rotation.y = r0; g.userData.half = [Math.max(0.8, (SEAT_B.max.x - SEAT_B.min.x) * 0.42), Math.max(1, (SEAT_B.max.z - SEAT_B.min.z) * 0.42)]; g.position.copy(p0); }
    const [hw, hl] = g.userData.half, c = Math.cos(u.yaw), s = Math.sin(u.yaw);
    const gh = (C.G && C.G.meshH) || city.groundH; // по высоте нарисованной сетки земли (на склоне и у реки точная высота карты расходится с ней на метры - машина висела или тонула)
    const h = (lx, lz) => gh(u.pos.x + lx * c + lz * s, u.pos.z - lx * s + lz * c);
    const hf = h(0, -hl), hb = h(0, hl), hL = h(-hw, 0), hR = h(hw, 0);
    if (C.S && C.S.unitTilt) C.S.unitTilt(u); // наклон - тот же, по которому считается старт ракеты (sim/strike.js)
    g.userData.seat = { dy: (hf + hb + hL + hR) / 4 - city.groundH(u.pos.x, u.pos.z), rx: u.tx ?? Math.atan2(hf - hb, 2 * hl), rz: u.tz ?? Math.atan2(hR - hL, 2 * hw) };
  }
  const st = g.userData.seat; g.rotation.order = 'YXZ'; g.rotation.set(st.rx, u.yaw, st.rz); g.position.y += st.dy;
}
// ── «Мульти-волна»: модели ракет и дронов, пусковые за городом ──
// ракета с пусковой (tbm у «Искандера», «Точки», «Скада»): копия части модели, центр - в середину, ось - вперёд (−Z)
const EVB = new THREE.Box3(), EVC = new THREE.Vector3();
function evPart(glb, part) {
  const m = anyModel(glb); if (!m) return null;
  const p = m.children.find((c) => c.name === part); if (!p) return null;
  const g = new THREE.Group(), inner = p.clone(); EVB.setFromObject(inner); EVB.getCenter(EVC); inner.position.sub(EVC);
  const tilt = new THREE.Group(); tilt.add(inner); g.add(tilt);
  const R = RAIL[glb]; if (R) tilt.quaternion.setFromUnitVectors(new THREE.Vector3(...R.a), new THREE.Vector3(0, 0, -1)); // ось ракеты на направляющей (RAIL.a; у «Искандера» - вверх, тот же поворот −90° вокруг X) в −Z
  else tilt.rotation.x = -Math.PI / 2; // стоит вертикально - нос в −Z
  return g;
}
// ложная цель баллистической ракеты - отделившаяся головная часть (w_tbmdec), сзади закрыта диском; двигателя у неё нет
function decoyMesh() {
  const m = anyModel('w_tbmdec'); if (!m) return null;
  const b = new THREE.Box3().setFromObject(m), r = (b.max.x - b.min.x) / 2;
  const cap = new THREE.Mesh(new THREE.CircleGeometry(r * 0.97, 16), new THREE.MeshLambertMaterial({ color: 0x3a3c3e })); cap.position.set((b.max.x + b.min.x) / 2, (b.max.y + b.min.y) / 2, b.max.z - 0.01); m.add(cap);
  m.traverse((q) => { if (q.isMesh) q.castShadow = !!P.shadows; }); return m;
}
// сброшенное оружие самолёта: готовая модель или временная фигура (модель ещё грузится - потом подменяется, см. «подменить
// временную»); у ракет с двигателем - факел из среза сопла
function relMesh(w) {
  if (w.ev) return evMesh(w);
  if (w.W.kind === 'rocket') { // НАР - одна ракета (калибр 70-80 мм), а не блок с пилона: своя модель из Blender (w_nar_<ключ>), пока грузится - простая фигура
    const own = anyModel('w_nar_' + w.key); if (!own) wantModel('w_nar_' + w.key);
    const g = own || narMesh(w.key, w.W, wMat); mountWpnFlame(w, g, false); return g;
  }
  const fly = FLY[w.key]; // ПТУР: в полёте - сама ракета (крылья и рули раскрываются - glideWings), на подвеске - контейнер
  if (fly) { const own = anyModel(fly); if (own) { own.userData.fly = true; /* своё сопло в кэше (units-render NZC) */ own.traverse((q) => { if (q.isMesh) q.castShadow = !!P.shadows; }); mountWpnFlame(w, own, false); return own; } wantModel(fly); }
  const g = weaponMesh(w.key, w.W, weaponGeo, wMat); if (weaponPending(w.key)) { g.userData.stub = true; wantWeapon(w.key); }
  mountWpnFlame(w, g, false);
  return g;
}
function evMesh(w) {
  const M = w.W.model;
  if (w.decoy && w.W.kind === 'tbm') { const d = decoyMesh(); if (d) return d; }
  let g = M && M.part ? evPart(M.glb, M.part) : M ? anyModel(M.glb) : null;
  if (!g) { g = weaponMesh(w.key, w.W, weaponGeo, wMat); if (M || weaponPending(w.key)) { g.userData.stub = true; if (!M) wantWeapon(w.key); } } // модель ещё грузится - временная (онлайн: ракета пущена раньше, чем пришла модель, - «Томагавк» оставался фигурой)
  g.traverse((q) => { if (q.isMesh) q.castShadow = !!P.shadows; });
  if (g.children.some((c) => /^prop/.test(c.name))) g.userData.props = true;
  mountWpnFlame(w, g, true);
  return g;
}
// винты дронов: части prop / prop2 крутятся вокруг своей оси (центр - по габаритам части, один раз)
function spinProps(g, dt) {
  for (const c of g.children) {
    if (!/^prop/.test(c.name)) continue;
    if (!c.userData.pivot) { EVB.setFromObject(c); const ctr = EVB.getCenter(new THREE.Vector3()); g.worldToLocal(ctr); const pv = new THREE.Group(); pv.position.copy(ctr); g.add(pv); c.position.sub(ctr); pv.add(c); pv.userData.prop = true; c.userData.pivot = pv; }
  }
  for (const c of g.children) if (c.userData.prop) c.rotation.z += dt * 70;
}
// пусковые: ставим, когда удар начался; ракеты на пусковой прячутся по мере пусков (evLaunch - рядом с unitMeshes)
C.evPreload = (comp) => { for (const [k, , , via] of comp) { const W = AG[k]; if (W.model) wantModel(W.model.glb); else wantWeapon(k); if (W.dec) wantModel('w_tbmdec'); if (W.launcher) wantModel(W.launcher); if (via) wantModel(via); } };
C.evReady = (ev) => {
  for (const [k] of ev.comp) { const W = AG[k]; if (W.model) wantModel(W.model.glb); else wantWeapon(k); if (W.dec) wantModel('w_tbmdec'); }
  for (const L of ev.launchers) wantModel(L.key);
  for (const a of ev.carriers) { wantModel(a.plane); for (const l of a.load) wantWeapon(l.key); }
};
function syncEv() {
  const ev = C.ev;
  if (!ev) { for (const g of evLaunch.values()) scene.remove(g); evLaunch.clear(); return; }
  for (const L of ev.launchers) {
    let g = evLaunch.get(L.id);
    if (!g) { const m = anyModel(L.key); if (!m) continue; g = m; g.traverse((q) => { if (q.isMesh) q.castShadow = !!P.shadows; }); scene.add(g); evLaunch.set(L.id, g); g.position.copy(L.pos); seat(g, { pos: L.pos, yaw: L.yaw, roof: false }, 0); } // по рельефу, как ЗРК
    const parts = g.children.filter((c) => /^tbm/.test(c.name));
    parts.forEach((c, i) => { c.visible = i >= L.fired && i < (L.n0 ?? parts.length); }); // n0 - сколько ракет заряжено (у последней пусковой при нечётном числе - одна: вторая не стоит весь бой)
    const PO = POD[L.key];
    if (PO) { // пакет HIMARS / стрела M752: поворот вокруг оси у кормы (своя «петля», один раз), подъём - по L.podEl; у M752 до стрелы - трап
      if (PO.turn) { himarsPose(g, L, PO); continue; } // своя модель HIMARS: платформа, цилиндры, контейнер и крышки
      if (!g.userData.podPivot) {
        // части группы (pod, rampA…; у каждой - свои материалы) - в «петлю» на оси h (оси модели); вложенная петля (par) стоит относительно своей (base)
        const hingeOf = (re, h, par = g, base = [0, 0, 0]) => { const ps = g.children.filter((c) => re.test(c.name)); if (!ps.length) return null; const pv = new THREE.Group(); pv.position.set(h[0] - base[0], h[1] - base[1], h[2] - base[2]); par.add(pv); for (const c of ps) { c.position.x -= h[0]; c.position.y -= h[1]; c.position.z -= h[2]; pv.add(c); } return pv; };
        g.userData.podPivot = hingeOf(/^pod/, PO.hinge);
        if (PO.rampA) { const a = hingeOf(/^rampA/, PO.rampA.hinge); g.userData.rampA = a; if (a) g.userData.rampB = hingeOf(/^rampB/, PO.rampB.hinge, a, PO.rampA.hinge); }
      }
      const pv = g.userData.podPivot;
      if (pv && PO.msl && !g.userData.msl) { // ракета на стреле (M752): копия модели оружия; центр - на срезе (POD.muzzle) в осях стрелы
        const m = anyModel(PO.msl); if (!m) wantModel(PO.msl);
        else { m.traverse((q) => { if (q.isMesh) q.castShadow = !!P.shadows; }); m.position.set(PO.muzzle[0] - PO.hinge[0], PO.muzzle[1] - PO.hinge[1], PO.muzzle[2] - PO.hinge[2]); pv.add(m); g.userData.msl = m; }
      }
      if (g.userData.msl) g.userData.msl.visible = L.fired < (L.n0 ?? 1);
      const el = L.podEl || 0;
      if (pv) pv.rotation.x = (PO.el - PO.rest) * podLift(PO, el);
      if (g.userData.rampA) { const r = PO.ramp ? Math.min(1, el / PO.ramp) : 1; g.userData.rampA.rotation.x = PO.rampA.a * Math.min(1, r * 2); if (g.userData.rampB) g.userData.rampB.rotation.x = PO.rampB.a * Math.max(0, r * 2 - 1); } // трап: сначала плита, потом её наружная половина
    }
  }
}
// M142 HIMARS, своя модель (Mark 2026-11-10: «интегрировать в игру анимации и другие ракеты хаймарса»). Части модели (prepare.js): body - машина, turn - поворотная
// платформа с корпусами цилиндров turnCl / turnCr, pod - качающаяся клетка со штоками podRl / podRr, контейнеры podA (одна труба: ATACMS и PrSM) и podG (шесть труб - запас под GMLRS),
// крышки труб podLA, podLG0…5. Только вид, симуляция не меняется: пуск идёт по курсу L.yaw со среза POD.muzzle, поэтому по курсу L.yaw стоит поднятая клетка, а сама
// машина припаркована под углом к нему (у каждой пусковой свой) - в походном положении клетка лежит вдоль машины, при подъёме платформа доворачивает её на цель
function himarsPose(g, L, PO) {
  let h = g.userData.him;
  if (!h) {
    const T = PO.turn, H = PO.hinge, nm = (c) => c.name.replace(/[|_].*$/, ''), named = (re) => g.children.filter((c) => re.test(nm(c))); // имя части - до «|материал» (или «_материал» после загрузчика)
    const into = (ps, piv, o) => { for (const c of ps) { c.position.x -= o[0]; c.position.y -= o[1]; c.position.z -= o[2]; piv.add(c); } return piv; };
    const at = (v, o) => { const q = new THREE.Group(); q.position.set(v[0] - o[0], v[1] - o[1], v[2] - o[2]); return q; };
    const body = at(T, [0, 0, 0]), turn = at(T, [0, 0, 0]), pod = at(H, T), cyl = [];
    for (const [sd, sx] of [['l', -1], ['r', 1]]) { // цилиндр подъёма: корпус на платформе, шток на клетке - каждый смотрит на опору другого
      const B = [PO.cylB[0] * sx, PO.cylB[1], PO.cylB[2]], R = [PO.cylR[0] * sx, PO.cylR[1], PO.cylR[2]];
      const cb = into(named(new RegExp('^turnC' + sd + '$')), at(B, T), B), rb = into(named(new RegExp('^podR' + sd + '$')), at(R, H), R); turn.add(cb); pod.add(rb);
      cyl.push({ cb, rb, B: new THREE.Vector3(...B), R: new THREE.Vector3(...R) });
    }
    const lids = {}; for (const c of named(/^podL/)) (lids[nm(c).slice(4)] = lids[nm(c).slice(4)] || []).push(c);
    const podA = named(/^podA$/), podG = named(/^podG$/);
    into(named(/^pod/), pod, H); into(named(/^turn/), turn, T); into(g.children.slice(), body, T); g.add(body, turn); turn.add(pod);
    const fr = (L.id * 0.618034) % 1; // у каждой пусковой свой угол стоянки: 26…54° влево или вправо от направления пуска
    h = g.userData.him = { body, turn, pod, cyl, lids, podA, podG, phi: (L.id % 2 ? 1 : -1) * (0.45 + 0.5 * fr), H: new THREE.Vector3(...H) };
    h.body.rotation.y = h.phi;
  }
  const el = L.podEl || 0, a = (PO.el - PO.rest) * el, k = Math.min(1, Math.max(0, (el - 0.12) / 0.5)), sm = k * k * (3 - 2 * k);
  h.pod.rotation.x = a; h.turn.rotation.y = h.phi * (1 - sm); // доворот на цель - после первых 7° подъёма (клетка уже выше кабины), заканчивается к 37°
  for (const c of h.cyl) {
    HV1.copy(c.R).sub(h.H).applyAxisAngle(HX, a).add(h.H).sub(c.B).normalize(); HV2.copy(c.R).sub(c.B).normalize(); c.cb.quaternion.setFromUnitVectors(HV2, HV1); // корпус: с опоры на проушину поднятой клетки
    HV1.copy(c.B).sub(h.H).applyAxisAngle(HX, -a).add(h.H).sub(c.R).normalize(); HV2.copy(c.B).sub(c.R).normalize(); c.rb.quaternion.setFromUnitVectors(HV2, HV1); // шток: с проушины на опору (в осях клетки)
  }
  const atk = L.wkey !== 'gmlrs'; for (const c of h.podA) c.visible = atk; for (const c of h.podG) c.visible = !atk; // ATACMS и PrSM - контейнер с одной большой трубой (Mark 2026-11-11: в игре пусковая на одну ракету; пуск идёт с оси этой трубы, POD.muzzle); контейнер на шесть труб со средней перекладиной дульной рамы - запас под будущие ракеты GMLRS (ключ gmlrs)
  for (const id in h.lids) { const v = id === 'A' ? atk && L.fired < 1 : !atk && L.fired <= +id.slice(1); for (const c of h.lids[id]) c.visible = v; } // крышка трубы пропадает с пуском из неё
}
const HV1 = new THREE.Vector3(), HV2 = new THREE.Vector3(), HX = new THREE.Vector3(1, 0, 0);
// рули 9М83 (части fin0…3 модели ракеты): в контейнере сложены - повёрнуты на −90° вокруг оси ракеты у своего шарнира (корень руля у корпуса,
// ПАСПОРТ 9М83), раскрываются за ej.fins с после выхода хвоста из устья (ej.tube)
function finsFold(g) {
  const M = g.children[0], fs = M ? M.children.filter((c) => /^fin\d$/.test(c.name)) : []; if (!fs.length) return;
  g.userData.fins = fs.map((f) => {
    const b = new THREE.Box3(); f.traverse((o) => { if (o.isMesh) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox); } });
    const c = b.getCenter(new THREE.Vector3()), h = new THREE.Vector3(Math.sign(c.x) * Math.min(Math.abs(b.min.x), Math.abs(b.max.x)), Math.sign(c.y) * Math.min(Math.abs(b.min.y), Math.abs(b.max.y)), c.z);
    const pv = new THREE.Group(); pv.position.copy(h); M.add(pv); f.position.sub(h); pv.add(f); pv.rotation.z = -Math.PI / 2; return pv;
  });
}
function finsSet(g, m) {
  const ej = m.ln.ej, k = clamp((m.t - ej.tube - ej.fins[0]) / (ej.fins[1] - ej.fins[0]), 0, 1);
  for (const pv of g.userData.fins) pv.rotation.z = -Math.PI / 2 * (1 - sstep(k));
}
// синхронизация моделей с боем
const LP = new THREE.Vector3();
// крен крылатого оружия в повороте (Mark 2026-11-16: «топорно поворачивается вокруг своей оси, а не кренится»): крылатые ракеты, ложные цели, дроны,
// планирующие бомбы с крыльями (паспорт модели: wings) поворачивают с креном, как самолёт: «верх» - по подъёмной силе (вес + боковое ускорение),
// сглажено ~0,25 с, не больше ~70°. Ракеты с крестовыми рулями (Х-29, Maverick) и баллистические (ATACMS) - без крена, как были
const BK_A = new THREE.Vector3(), BK_V = new THREE.Vector3(), BK_U = new THREE.Vector3(), BK_Y = new THREE.Vector3(0, 1, 0);
function wingBank(g, w, dt) {
  if (w.bk === undefined) { const W = w.W || {}; w.bk = W.kind === 'cruise' || W.kind === 'decoy' || !!W.glide; } // ПТУР, ПРР, корректируемые с крестовыми рулями - без крена
  if (!w.bk) return;
  const tw = w.t !== undefined ? w.t : (w.bkT0 = (w.bkT0 || 0) + dt); // время самого снаряда: ×4 и онлайн (скорость - по снимкам сервера, 15 раз в с)
  if (!w.bkU) { w.bkU = new THREE.Vector3(0, 1, 0); w.bkV = w.vel.clone(); w.bkT = tw; }
  const ds = tw - w.bkT;
  if (ds > 1e-4 && !w.vel.equals(w.bkV)) { // ускорение - только когда скорость обновилась, за время с прошлого обновления
    BK_A.subVectors(w.vel, w.bkV).divideScalar(ds); BK_A.y = 0; w.bkV.copy(w.vel); w.bkT = tw; // ускорение по горизонтали
    BK_V.set(w.vel.x, 0, w.vel.z); const l2 = BK_V.lengthSq();
    if (l2 > 1) BK_A.addScaledVector(BK_V, -BK_A.dot(BK_V) / l2); else BK_A.set(0, 0, 0); // только боковое (вдоль курса - разгон и торможение, не крен)
    if (BK_A.lengthSq() > 27 * 27) BK_A.setLength(27); // tg 70° ≈ 2,75 g
    BK_U.set(0, 9.81, 0).add(BK_A).normalize();
    w.bkU.lerp(BK_U, Math.min(1, ds * 4)).normalize();
  } else if (ds > 0.5) { w.bkT = tw; w.bkU.lerp(BK_Y, Math.min(1, ds * 4)).normalize(); } // скорость давно не менялась (прямо) - выровняться
  g.up.copy(w.bkU);
}
function syncWorld(dt, t) {
  setJetEnv(camera, C.G); // свет и камера для пламени сопел (units-render)
  const S = C.S; if (!S) return;
  for (const m of S.sams) {
    const g = samMeshes.get(m.id); if (!g) continue;
    g.position.copy(m.pos); g.lookAt(LP.copy(m.pos).sub(m.dir));
    if (m.ejAt && m.t >= m.ejAt.t) { if (!C.fx.launchSheet('launch_eject', m.ejAt.p)) C.fx.launchCold(m.ejAt.p, m.dir, true); m.ejAt = null; } // С-300: хвост вышел из устья - облако выброса
    if (g.userData.fins) finsSet(g, m);
    // под запись старта: факел и вспышка - с момента рёва в записи (m.visIgn), раньше расчётного зажигания; дальше - как в расчёте
    if (m.visIgn !== undefined && !m.visLit && m.t >= m.visIgn) { const V = mslView(m); m.visLit = true; C.fx.ignite(LP.copy(m.pos).addScaledVector(m.dir, -V.L / 2), m.dir, V.L > 5); }
    const on = (m.tb >= 0 || m.visLit) && (m.tb < m.M.burn || (m.M.sustain && m.tb < m.M.burn + m.M.sustain.t));
    if (m.tb >= m.M.burn && !m.susM) { m.susM = true; g.userData.flame.motor(motorOf(m.unit.key, 'sam', true)); } // маршевый двигатель (С-75 - жидкостный, «Куб» - прямоточный)
    const V = mslView(m); g.userData.flame.set(on ? (m.tb < m.M.burn && (V.L > 2.5 || g.userData.booster) ? 2 : 1) : 0, g.userData.booster ? V.r * m.ln.stageR : V.r, m.pos.y); // на высоте факел шире (plume.js)
  }
  // отделившиеся ускорители: падают, кувыркаются, первые секунды дымят
  for (let i = debris.length - 1; i >= 0; i--) {
    const b = debris[i]; b.t += dt; b.vel.y -= 9.8 * dt; b.vel.multiplyScalar(1 - 0.35 * dt);
    b.g.position.addScaledVector(b.vel, dt); b.g.rotation.x += b.spin.x * dt; b.g.rotation.y += b.spin.y * dt; b.g.rotation.z += b.spin.z * dt;
    if (b.t < 2.5 && Math.random() < dt * 20) C.fx.debrisSmoke(b.g.position);
    if (b.g.position.y < city.topAt(b.g.position.x, b.g.position.z) + 0.5 || b.t > 40) { C.fx.explosion(b.g.position, 3, 'ground'); scene.remove(b.g); debris.splice(i, 1); }
  }
  for (const g of planeMeshes.values()) { const hb = g.userData.bay; if (hb) for (const h of g.userData.hung) { const has = h.l.n > h.k; if (!has && !h.gone) { h.gone = true; if (!h.out) hb.fired(h.m.position); } else if (has) h.gone = false; } } // пуск из отсека: до цикла оружия, чтобы оно успело взять свою точку
  for (const w of S.wpns) {
    let g = wpnMeshes.get(w.id);
    if (g && g.userData.stub && (w.stubT = (w.stubT || 0) - dt) <= 0) { w.stubT = 1; const g2 = relMesh(w); if (!g2.userData.stub) { scene.remove(g); scene.add(g2); wpnMeshes.set(w.id, g2); g = g2; } } // модель пришла - подменить временную
    if (g) { g.position.copy(w.pos); if (w.vel.lengthSq() > 1e-4) { wingBank(g, w, dt); g.lookAt(LP.copy(w.pos).sub(w.vel)); } const inBay = bayHold(w, g, dt); if (g.userData.props) spinProps(g, dt); if (g.userData.flame) { flameOf(g, w); if (inBay) g.userData.flame.set(0); }
      if (g.userData.wings) glideWings(g, dt, w.vel.lengthSq() > 1e-4); if (g.userData.vanes) spinVanes(g, dt); } } // крылья раскрываются через 0,3 с после сброса (УМПК: сперва переворот на 180°, см. models.js); крыльчатки взрывателей (AN-M65A1) крутятся
  syncEv();
  const pxK = VH / 2 / Math.tan(camera.fov * D2R / 2); // пикселей на метр на расстоянии 1 м
  const fpU = C.ctrl && C.ctrl.fpUnit ? C.ctrl.fpUnit() : null; // «Оборона», вид от первого лица: камера в самом комплексе - его модель не рисуем (Mark 2026-11-29: «не рисовать только когда камера от 1 лица»)
  for (const u of S.units) {
    const g = unitMeshes.get(u.id); if (!g) continue;
    // машина на экране меньше ~1,5 пикселя - не рисуем (детальные модели тяжёлые, а вдали их не видно)
    if (g.userData.R === undefined) g.userData.R = Math.max(2, new THREE.Box3().setFromObject(g).getSize(LP).length() * 0.5);
    g.visible = u !== fpU && g.userData.R * pxK > (IS_TOUCH ? 4 : 1.5) * camera.position.distanceTo(u.pos); // телефон - от 4 пикселей
    if (g.visible && camera.position.distanceTo(u.pos) < 1500) wantUnitNear(u.key); // телефон: подробная модель - когда камера подлетела (models.js), до того - дальняя копия
    // подробная модель или дальняя копия (models.js: THREE.LOD по частям) - по расстоянию с поправкой на поле зрения
    // (у узкого окна ТВ и прицела оператора «ближе»); конвейер кадра сам LOD не переключает
    if (g.visible) {
      if (!g.userData.lods) { g.userData.lods = []; g.traverse((o) => { if (o.isLOD) { o.autoUpdate = false; g.userData.lods.push(o); } }); }
      const near = camera.position.distanceTo(u.pos) * Math.tan(camera.fov * D2R / 2) / 0.577 < 400;
      for (const l of g.userData.lods) { l.levels[0].object.visible = near; l.levels[1].object.visible = !near; }
    }
    if (u.dead) continue;
    // пусковые: азимут и угол места из симуляции; слот пуст - ракета ушла (или нет боекомплекта)
    for (const T of g.userData.tur) { T.tg.rotation.y = u.lyaw; T.cg.rotation.x = u.lel; if (T.pose) crewPose(T.pose, u.lel); }
    const N = g.userData.nSlots, sl = g.userData.slots;
    if (sl.length) {
      const rem = u.reloadT > 0 ? 0 : Math.max(0, Math.round(u.ammo)), fired = u.S.ammo - rem;
      for (let k = 0; k < sl.length; k++) sl[k].visible = (rem >= N || ((k - fired % N) + N) % N < rem) && !(u.slotT[k] > 0);
    }
    if (g.userData.rfold) radarFold(u, g, dt);
    if (g.userData.sdish) shilkaRadar(u, g, dt);
    else if (g.userData.radar && (u.emit || u.S.type === 'jammer') && !(g.userData.rfold && u.rfV < 1)) g.userData.radar.rotation.y += (RADAR_W[u.key] || 4) * Math.max(0, dt); // крутится, пока РЛС включена (станция РЭБ работает всегда)
    if (g.userData.lids) torLids(u, g, dt);
    if (g.userData.blow) blowLids(u, g);
    if (g.userData.erect) erectView(u, g, dt);
    if (g.userData.cyl && g.userData.cyl.length) cylView(u, g);
    if (g.userData.tdish) torDish(u, g, dt);
    if (g.userData.spin) gunSpin(u, g, dt);
    if (g.userData.twin) twinGun(u, g, dt);
    if (g.userData.recoil) gunRecoil(u, g, dt);
    if (u.gunOn && g.userData.muz && C.fx.gun) gunFx(u, g, dt, u === fpU);
    const d = g.userData.dish; if (!d) continue;
    if (u.track && u.emit) { LP.copy(u.track.pos).sub(u.pos); d.rotation.y = Math.atan2(-LP.x, -LP.z) - u.yaw; }
    else if (u.emit) d.rotation.y = t * 2.5 + u.id;
  }
  if (chainQ.length) chainStep(dt);
  if (SITE_ANIMS.size) for (const r of SITE_ANIMS) if (!r.userData.tick(dt)) SITE_ANIMS.delete(r); // падающий верх башни узла связи (city-render siteInstance)
  if (MILLS.length && C.G && C.G.objGroup) for (const id of MILLS) { const g = C.G.objGroup[id]; if (g && !g.userData.ruin) spinSails(g, dt); } // крылья мельницы (пока цела)
  if (C.raid) for (const a of C.raid.planes) {
    if (a.dead || a.out || a.phase === 'wait') continue;
    let g = planeMeshes.get(a.id);
    if (!g) {
      g = new THREE.Group(); g.rotation.order = 'YXZ';
      if (a.role === 'decoy') { const dm = weaponMesh(a.decoyKey, AG[a.decoyKey], weaponGeo, wMat); setWings(dm, 0); dm.userData.wingT = a.t || 0; /* возраст цели: пересборка самолётов в бою (пришла модель) не складывает крылья заново */ g.userData.dm = dm; /* крылья сложены, раскрываются после пуска (glideWings ниже, Mark 2026-11-08) */ g.add(dm); g.userData.flames = { update() {} }; }
      else if (a.heli) { // вертолёт налёта: ждём свою модель (пока грузится - не рисуем: иначе встал бы самолёт стороны), подвески - без отрисовки
        const hm = heliModel(a.plane); if (!hm) continue;
        hm.obj.traverse((o) => { if (o.isMesh && !o.userData.glass) o.castShadow = !!P.shadows; }); g.add(hm.obj); g.userData.flames = { update() {} };
      } else {
        // вблизи - готовая модель (подвеска отдельными моделями на пилонах, сброшенное пропадает), вдали - простая
        const pm = planeModel(a.mside || a.side, a.role === 'carrier' ? 'carrier' : classOfRole(a.role), a.plane || raidPlane(a.side, C.raidEra, a.role), a.camo || null, (a.load || []).map((l) => l.key)) /* a.camo - окраска другого игрока онлайна */, sg = strikerGeo(a.side), lo = new THREE.Mesh(sg.geo, planeMat); lo.castShadow = !!P.shadows; g.add(lo);
        if (pm) {
          pm.obj.traverse((o) => { if (o.isMesh && !o.userData.glass) o.castShadow = !!P.shadows; }); g.add(pm.obj);
          g.userData.dv = planeDamageVis(scene, pm.obj, pm.name, planeMeta(pm.name), () => C.fx); // зоны повреждений: отрыв частей, дым из зон
          // пламя - у каждой модели своё (вдали - у простой): иначе у длинных самолётов (Су-34) факелы висели за простой моделью
          const fh = attachFlames(pm.obj, pm.nozzles, pm.nr / 0.45, false, pm.dry, pm.name), fl = attachFlames(lo, pm.nozzles.length ? sg.nozzles : [], sg.nr / 0.45, false, pm.dry, pm.name); // вдали - так же: нет пламени у B-2 и F-117, слабое - без форсажа
          g.userData.flames = { update(t, ab) { fh.update(t, ab); fl.update(t, ab); } }; if (a.role !== 'carrier') g.userData.aero = createAero(pm.obj, { key: pm.name, nozzles: pm.nozzles, nr: pm.nr, dry: !!pm.dry }); /* шлейф без форсажа, «юбка», жгуты (aero.js) */ const bay = pm.internal ? makeBay(pm.obj, planeMeta(pm.name)) : null; if (bay) { g.userData.bay = bay; a.bayVis = bay; } g.userData.hung = pm.internal && !bay ? [] : hangLoad(g, pm.stations, a.load, pm.name, !!bay, pm.out); if (bay && bay.drum) for (const h of g.userData.hung) if (!h.out) bay.drumReg(h.m); // барабан (Ту-95МС): ракеты крутятся с ним // во внутренних отсеках без створок - не видно
          if (a.role === 'carrier') lo.visible = false; else g.userData.lod = { hi: pm.obj, lo }; // носитель велик - модель видна и издали
        } else g.userData.flames = attachFlames(g, sg.nozzles, sg.nr / 0.45);
      }
      scene.add(g); planeMeshes.set(a.id, g);
    }
    g.position.copy(a.pos); g.rotation.set(a.pitch, a.yaw, a.roll);
    spinRotors(g, dt, a.thr); // винты (Ту-95)
    if (g.userData.dm && g.userData.dm.userData.wings) glideWings(g.userData.dm, dt, false); // ложная цель: крылья раскрываются через 0,3 с после пуска за 0,8 с
    const L = g.userData.lod, near = !L || camera.position.distanceToSquared(a.pos) < LOD_D * LOD_D;
    if (L) { L.hi.visible = near; L.lo.visible = !near; }
    if (g.userData.aero && near && !a.dead) g.userData.aero.update(dt, C.fx, { thr: a.thr, light: jetLight() * 1.25, cam: camera.position });
    g.userData.flames.update(a.thr, a.ab); // после LOD: пламя строится только у видимой модели (units-render attachFlames)
    const hb = g.userData.bay; if (hb) hb.update(dt); // в отсеке: оружие видно только в открытом
    if (g.userData.hung) for (const h of g.userData.hung) h.m.visible = near && h.l.n > h.k && (!hb || h.out || hb.open(h.m.position) > 0.02);
  }
  // дым подбитых самолётов (ИИ и игрок): ветер - лёгкий, постоянный для боя. После того как модели встали на место этого кадра
  // (2026-10-25: раньше - до них, след выходил из прошлого положения: на 30 к/с в 6-10 м позади, в вираже - вбок)
  if (C.fx && dt > 0) {
    const W = C.windV || (C.windV = new THREE.Vector3(3.9, 0, 1.1)); // ~4 м/с
    // у самолётов с зонами повреждений (sim/damage.js) - дым и огонь из самих зон, отрыв частей (plane-damage.js); без зон - общий шлейф по прочности
    if (C.raid) for (const a of C.raid.planes) {
      if (a.dead || a.out || a.role === 'decoy' || !a.hpMax) continue;
      const dv = (planeMeshes.get(a.id) || { userData: {} }).userData.dv;
      if (dv && a.dz) { dv.sync(a); dv.update(dt, a, W); } else C.fx.damageSmoke(a, dt, a.hp / a.hpMax, W);
    }
    if (C.player && !C.player.dead && !C.player.dz) C.fx.damageSmoke(C.player, dt, C.player.hp / (C.player.hpMax || 100), W);
    updateDebris(scene, dt, city.groundH, W);
  }
  if (dt > 0) for (const f of S.flares) C.fx.flareTick(f, dt);
  for (let i = breaks.length - 1; i >= 0; i--) { const w = breaks[i]; w.update(dt); if (w.done && !w.gone) { w.dispose(); w.gone = true; } if (w.finished) breaks.splice(i, 1); } // разлом: части упали - убрать, пожар на земле догорает
  // обломки сбитых: падают, крутятся, дымят; на земле - пожар
  for (let i = wrecks.length - 1; i >= 0; i--) {
    const w = wrecks[i]; w.t += dt; w.vel.y -= 9.8 * dt; w.vel.multiplyScalar(1 - 0.15 * dt);
    w.g.position.addScaledVector(w.vel, dt); w.g.rotation.z += w.spin * dt; w.g.rotation.x += w.spin * 0.3 * dt;
    if (Math.random() < dt * 30) C.fx.wreckSmoke(w.g.position);
    if (w.g.position.y < city.topAt(w.g.position.x, w.g.position.z) + 2 || w.t > 25) { C.fx.explosion(w.g.position, 16, 'ground'); C.fx.burn(w.g.position, 12); scene.remove(w.g); wrecks.splice(i, 1); }
  }
}
// звук: двигатель игрока, объёмные голоса самолётов и ракет
const sndCands = [], sndPool = [];
// вертолёты: одна запись винта (UH-1) на всех - скорость по типу (тяжёлые Ми ниже), нагрузка - по общему шагу
const HELI_SND = { h_uh1: 1, h_ah1: 1.04, h_ah64: 1.06, h_mi24: 0.88, h_mi28: 0.9, h_ka52: 0.93, h_ka50: 0.93, h_mi8: 0.82, h_uh60: 0.97, h_rah66: 1.08 };
const heliPw = (a) => clamp(((a.col ?? 0.75) - 0.45) / 0.5, 0, 1);
function updateSound(dt) {
  if (!snd.A.ready) return;
  // меню на кадрах (menubg.js, бой не считается): самолёты и ракеты прошлого боя стоят на месте - их голоса молчат (иначе петли звучали в лобби)
  const bg = C.state === 'menu' && C.ctrl && C.ctrl.idle && C.ctrl.idle();
  const pl = C.player, on = !bg && (C.state === 'play' || C.state === 'menu');
  const live = pl && !pl.dead && C.state === 'play' && !C.paused;
  if (live && !pl.heli) {
    fwdOf(pl, LP); const rear = clamp((LP.dot(camera.getWorldDirection(new THREE.Vector3())) + 1) / 2, 0, 1);
    snd.frame(dt, { on: true, rpmTarget: pl.ab ? 1 : 0.6 + 0.4 * clamp((pl.thr - 0.55) / 0.45, 0, 1), ab: pl.ab, speed: pl.speed, mach: pl.speed / 330, sup: pl.speed > 340, n: pl.n || 1, rear, tprop: !!(pl.fm && pl.fm.s.prop), agl: pl.pos.y - city.groundH(pl.pos.x, pl.pos.z), rain: 0 });
  } else snd.frame(dt, { on: false });
  if (live && pl.heli) { fwdOf(pl, LP); snd.heli(dt, { on: true, pw: heliPw(pl), rate: HELI_SND[pl.hm && pl.hm.key] || 1, speed: pl.vel.length(), rear: clamp((LP.dot(camera.getWorldDirection(new THREE.Vector3())) + 1) / 2, 0, 1) }); } else snd.heli(dt, null);
  snd.gunTick(); snd.mapAmb(dt, live, city.kind);
  sndCands.length = 0;
  const cand = (o, kind, pos, vel, fwd, ab, gain) => { let c = sndPool[sndCands.length]; if (!c) sndPool.push(c = {}); Object.assign(c, { o, kind, pos, vel, fwd, ab, gain, pw: undefined, rate: undefined, air: undefined }); sndCands.push(c); return c; };
  const lv = pl && C.state === 'play' ? pl.vel : null, cp = camera.position;
  if (C.raid) for (const a of C.raid.planes) if (!a.dead && !a.out && a.phase !== 'wait') {
    a.sfwd = fwdOf(a, a.sfwd || new THREE.Vector3());
    if (a.heli) { const c = cand(a, 'heli', a.pos, a.vel, a.sfwd, false, 1.2); c.pw = heliPw(a); c.rate = HELI_SND[a.plane] || 1; continue; }
    // близкий пролёт: за 2,6 с до точки наибольшего сближения (промах < 300 м) - запись пролёта целиком, свой голос тише
    const rx = a.pos.x - cp.x, ry = a.pos.y - cp.y, rz = a.pos.z - cp.z, vx = a.vel.x - (lv ? lv.x : 0), vy = a.vel.y - (lv ? lv.y : 0), vz = a.vel.z - (lv ? lv.z : 0), vv = vx * vx + vy * vy + vz * vz;
    const tca = vv > 1 ? -(rx * vx + ry * vy + rz * vz) / vv : -1, now = performance.now() / 1000;
    if (tca > 0 && tca <= 2.6 && (a.stca ?? 9) > 2.6 && vv > 120 * 120 && !(now < (a.passT || 0) + 8)) {
      const miss = Math.hypot(rx + vx * tca, ry + vy * tca, rz + vz * tca);
      if (miss < 300 && snd.jetPass(miss, a.role === 'carrier')) a.passT = now;
    }
    a.stca = tca;
    cand(a, a.fm && a.fm.s.prop ? 'tprop' : 'jet', a.pos, a.vel, a.sfwd, a.ab, 1.1 * (now < (a.passT || 0) + 6 ? 0.35 : 1));
  }
  if (C.S) {
    for (const m of C.S.sams) if (!m.dead && m.tb >= 0 && m.tb < m.M.burn + (m.M.sustain ? m.M.sustain.t : 0)) { m.svel = (m.svel || new THREE.Vector3()).copy(m.dir).multiplyScalar(m.speed); cand(m, 'msl', m.pos, m.svel, null, false, 1); }
    for (const w of C.S.wpns) if (!w.dead && w.W.burn && w.t < w.W.burn) cand(w, 'msl', w.pos, w.vel, null, false, 0.8);
    // «Мульти-волна»: крылатые - маленький турбовентилятор, дроны - поршневой мотор, баллистика - рёв на разгоне и свист на спуске
    for (const w of C.S.wpns) {
      if (w.dead || !w.ev) continue;
      if (w.W.kind === 'tbm') { const c = cand(w, 'tbm', w.pos, w.vel, null, false, w.phase === 'boost' ? 1.5 : 0.9); c.pw = w.phase === 'boost' ? 1 : 0; c.air = w.phase === 'term' ? 1 : 0; } // разгон - двигатель, в небе - гул вдали, спуск - воздух (без «двигателя»)
      else if (w.W.uav) cand(w, 'prop', w.pos, w.vel, w.dir, false, 0.9);
      else cand(w, 'jet', w.pos, w.vel, w.dir, false, 0.55);
    }
  }
  snd.spatial(dt, camera, pl && C.state === 'play' ? pl.vel : null, sndCands, on && !C.paused);
}

// ═════════════ Общие помощники для режимов ═════════════
let VW = 1, VH = 1;
const hc = $('hudc'), hx = hc.getContext('2d');
C.hx = hx;
const PRJ = new THREE.Vector3();
C.proj = (p, cam = camera) => { PRJ.copy(p).project(cam); return PRJ.z < 1 && PRJ.z > -1 ? [(PRJ.x + 1) / 2 * VW, (1 - PRJ.y) / 2 * VH] : null; };
let msgT = 0;
C.say = (t, s = 2.4) => { const m = $('msg'); m.innerHTML = iconize(t); m.style.display = t ? 'block' : 'none'; msgT = s; };
C.hint = (h) => { const e = $('hint'); if (e._h === h) return; e._h = h; e.innerHTML = iconize(h || ''); e.style.display = h ? 'block' : 'none'; };
C.setBody = (cls, on) => document.body.classList.toggle(cls, on);
function resize() {
  VW = C.VW = window.innerWidth; VH = C.VH = window.innerHeight;
  renderer.setSize(VW, VH, false); camera.aspect = VW / VH; camera.updateProjectionMatrix();
  if (pipe) pipe.setSize();
  UPX.value = 2 * Math.tan(camera.fov * Math.PI / 360) / (VH * renderer.getPixelRatio() * (pipe ? pipe.scale : 1));
  const k = Math.min(2, devicePixelRatio || 1); hc.width = VW * k; hc.height = VH * k;
  C.hudK = k;
  document.body.classList.toggle('short', VH < 500);
  if (C.fx) { const sc = renderer.getPixelRatio() * (pipe ? pipe.scale : 1) * VH / (2 * Math.tan(camera.fov * D2R / 2)); for (const m of C.fx.mats) m.uniforms.scale.value = sc; }
  if (C.ctrl && C.ctrl.resize) C.ctrl.resize();
}
addEventListener('resize', resize);
C.resize = resize;
// проверка чёткости на телефоне (?prtest=1, Mark 2026-10-26: «подобрать такое значение, чтобы не было мыла, но и без лишнего разрешения»): кнопка
// вверху переключает разрешение 3D на ходу - ×1,25 / ×1,5 / ×1,75 / ×2 / как у экрана; динамическое разрешение на время проверки выключено
if (Q.get('prtest') === '1') {
  perf.dynOff = true; if (pipe) pipe.setScale(1);
  const dpr = window.devicePixelRatio || 1, L = [1.25, 1.5, 1.75, 2, dpr].filter((v, i, a) => v <= dpr + 0.01 && a.indexOf(v) === i);
  const b = document.createElement('button'); b.id = 'prTest';
  b.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 6px);left:50%;transform:translateX(-50%);z-index:99;font:600 14px system-ui;padding:8px 14px;border-radius:8px;border:1px solid #e8b04a;background:rgba(0,0,0,.72);color:#f3c96f';
  let i = Math.max(0, L.findIndex((v) => Math.abs(v - renderer.getPixelRatio()) < 0.01));
  const show = () => { const pr = renderer.getPixelRatio(); b.textContent = `×${+pr.toFixed(3)} · ${Math.round(VW * pr)}×${Math.round(VH * pr)} · ${(VW * VH * pr * pr / 1e6).toFixed(2)} MP`; };
  b.onpointerdown = (e) => e.stopPropagation();
  b.onclick = (e) => { e.stopPropagation(); i = (i + 1) % L.length; renderer.setPixelRatio(L[i]); resize(); show(); };
  document.body.appendChild(b); const t0 = setInterval(() => { if (VW > 10) { show(); clearInterval(t0); } }, 300); // размер окна - после первого resize
}
// поле зрения камеры (оператор ЗРК меняет увеличение): частицы и сглаживание линий - по новому FOV
C.setFov = (f) => { if (Math.abs(camera.fov - f) < 0.01) return; camera.fov = f; resize(); };
// Telegram: кнопки поверх страницы - отступ сверху
C.shell = createShell(C, { IS_TOUCH, ls });
// створки при входе в бой и выходе в меню (doors.js): стиль - случайно на каждый переход; картинки - заранее, через 4 с после загрузки
C.doors = createDoors(); setTimeout(() => C.doors.preload(), 4000);
// уход со страницы под новую карту, после потери контекста, «Применить» графики (Mark 2026-11-30: серия перезагрузок подряд - iOS убивал процесс:
// новая страница грузилась, пока память старой ещё не вернулась): сначала отпустить видеопамять, модели и текстуры, потом перейти; не ушли за 10 с - перезагрузка
C.leave = (url) => {
  C.leaving = true; // уход по своей воле - без вопроса «Покинуть сайт?» (shell.js beforeunload): ресурсы уже отпущены, «Остаться» оставило бы чёрный экран
  if (Q.get('test') === '1') { if (url) location.replace(url); else location.reload(); return; } // безголовые тесты подменяют переход и играют дальше в той же странице - без освобождения
  try { waitMusic.stop(); } catch (_) { /* нет */ }
  try { releaseAllModels(); } catch (_) { /* нет */ }
  try { snd.close(); } catch (_) { /* нет */ }
  try { const x = renderer.getContext().getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (_) { /* нет */ }
  setTimeout(() => { if (url) location.replace(url); else location.reload(); }, 60); setTimeout(() => { if (url) location.replace(url); else location.reload(); }, 10000);
};
window.airdefLeave = C.leave; // для модулей без C (i18n.js: выбор языка)
// уход со страницы (перезагрузка под карту, «Ещё раз»): видеопамять - сразу, а старая страница не остаётся в кэше переходов Safari - иначе новая грузится,
// пока старая (~1,5 ГБ) ещё в памяти, и iOS убивает процесс (Mark 2026-11-29, замер: каждый второй бой подряд падал на загрузке)
addEventListener('pagehide', (e) => { if (e.persisted) return; try { const x = renderer.getContext().getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (_) { /* нет */ } });
if (/^((?!chrome|crios|fxios|android).)*safari/i.test(navigator.userAgent)) addEventListener('unload', () => {}); // Safari: страница с unload в кэш переходов не попадает (Chrome такой обработчик запрещает)
setInterval(() => { if (C.state === 'play' || C.state === 'menu') { ktxTrim(); meshTrim(); } }, 10000); // память распаковщика текстур - вернуть, когда загрузки кончились (ktx.js); в меню тоже - после загрузки карты он держал ~40 МБ до боя
// реальная земля (river, north, swamp): копии текстур земли (высоты, нормали, цвет, снимки - ~210 МБ на «Северном рубеже») освобождаются при отправке
// в видеокарту (onUpdate в *-render.js, ktx.js), а она была только в первом кадре боя: в меню копии висели в памяти страницы, а вход в бой давал пик
// (копия и видеокарта разом) - iPhone вылетал ровно на входе в «Вылет» (Mark 2026-12-08, замер). Земля в бою нужна всегда - отправить заранее, по одной;
// снимки, что догружаются позже, - при следующем проходе
let primeBusy = false;
async function primeGround() {
  const U = C.G && C.G.river && C.G.river.terr && C.G.river.terr.uniforms;
  if (!U || primeBusy || !renderer.initTexture || renderer.getContext().isContextLost()) return;
  primeBusy = true;
  try {
    for (const k in U) {
      const t = U[k] && U[k].value;
      if (!t || !t.isTexture || !t.onUpdate || t.isDataTexture3D || t.isDataTexture2DArray || t.isCubeTexture) continue; // только те, что сами освобождают копию
      const has = (t.image && t.image.data) || (t.mipmaps && t.mipmaps.length && t.mipmaps[0] && t.mipmaps[0].data);
      if (!has || renderer.properties.get(t).__webglTexture) continue;
      try { renderer.initTexture(t); } catch (_) { /* потеря контекста - загрузится в первом кадре боя */ }
      await new Promise((r) => setTimeout(r, 60));
    }
  } finally { primeBusy = false; }
}
setInterval(() => { if (C.state !== 'play') primeGround(); }, 3000);
C.doors.onOpen = () => waitMusic.stop(); if (C.doors.held && C.doors.held.k === 'go') waitMusic.start(); // новая страница под карту: без нажатия Safari звук не даст - тогда тихо
setPuffCam(camera); // клубы следов ракет: вдали от камеры - реже (plume.js)
C.doors.gate = () => C.assetsDone === true; // после перезагрузки под карту створки расходятся, когда модели и текстуры пришли (не дольше 8 с)
C.crash = createCrashRep(C); // прошлый бой оборвался без выхода (вылет вкладки) - после меню предложим отправить отчёт
document.body.classList.toggle('nopad', !C.sens.pad); // крестовина выключена в настройках
document.body.classList.toggle('thrSlider', !!C.IS_TOUCH && C.sens.thrMode === 'slider'); // газ в бою ползунком вместо кнопки (сенсорные)
document.body.classList.toggle('nobino', C.sens.bino === false); // «Бинокль» вылета выключен в настройках

// ═════════════ Режимы: вход, пауза, итоги ═════════════
const ctrls = {};
C.start = function (game) {
  C.playT0 = performance.now(); // автоподстройка детализации (dynRes) - не первые 10 с боя (загрузка)
  if (C.doors && C.doors.busy && game !== 'online' && game !== 'photo') waitMusic.start(); // «В бой»: створки закрыты - тихая музыка до их расхода (music.js)
  if (game === 'online') { C.online.again(); return; } // «Ещё раз» после онлайн-боя - снова в поиск
  if (game === 'avia') { /* «Авиа бой» - своя страница (avia.html): тяжёлые модули режима грузятся только там; створки закрыты - она начнётся с них */
    ls.set('fortuna_airdef_setup', JSON.stringify(C.setup)); C.doors.carry('go'); const u = new URL('avia.html', location.href); u.searchParams.set('plane', C.setup.avPlane || 'mig29'); u.searchParams.set('atmo', C.setup.avWx || 'clear'); u.searchParams.set('load', C.setup.avLoad || 'base'); u.searchParams.set('mode', C.setup.diff === 'real' ? 'real' : 'arcade'); const wp = !C.avLesson && C.avWarParams && C.avWarParams(); if (wp) for (const [q, v] of Object.entries(wp)) u.searchParams.set(q, v); /* «Штурмовка и ПВО»: набор 2 + 2 + 2 (menu.js awFix) - war, ar, plane, load, role, lo, set */ if (C.avLesson) { u.search = aviaLessonQuery(C.avLesson); C.avLesson = null; } /* урок «Авиа боя» из «Обучения» (menu.js, avia/lessons.js): МиГ-29, базовая подвеска, ясно, «Аркада»; «Смешанные» - свой самолёт и набор */ location.replace(u.href); return; }
  // самолёт ↔ вертолёт: у них разные карты (город / «Туманная топь») - карта строится при загрузке: перезагрузка сразу в вылет
  // «Ещё раз» после потери контекста WebGL (текстуры моделей не вернуть): новый бой - с перезагрузкой, адрес страницы тот же (карта, вертолёт - как были)
  if (C.reloadAfterBattle && (game === 'air' || game === 'defense' || game === 'training' || game === 'multi')) { ls.set('fortuna_airdef_setup', JSON.stringify(C.setup)); C.doors.carry('go'); const u = new URL(location.href); u.searchParams.set('go', game); u.searchParams.set('weather', W_KEY); if (game === 'air' && LOADOUTS[C.setup.era] && LOADOUTS[C.setup.era][C.setup.lo] && LOADOUTS[C.setup.era][C.setup.lo].heli) u.searchParams.set('hlo', C.setup.lo); /* hlo и weather при загрузке из адреса убраны - вернуть: вертолёт «Топи» и её погода */ C.leave(u.href); return; }
  const contOp = game === 'air' && C.op && C.op.next; // второй вылет «Операции» - на той же карте (цели и уцелевшая ПВО - оттуда)
  if ((game === 'air' || game === 'defense' || game === 'training' || game === 'multi') && !Q.get('map') && !contOp && wantMap(game, C.setup.pmap, C.setup.era, C.setup.lo, C.setup.evd, C.setup.tside) !== MAP) {
    ls.set('fortuna_airdef_setup', JSON.stringify(C.setup)); C.doors.carry('go'); /* створки закрыты - новая страница начнётся с них */ const u = new URL(location.href); u.searchParams.set('go', game); u.searchParams.delete('heli'); u.searchParams.delete('hlo'); u.searchParams.delete('weather'); C.leave(u.href); return;
  }
  if ((game === 'air' || game === 'defense') && RAND_MAPS.includes(MAP) && !contOp && wantMap(game, C.setup.pmap, C.setup.era, C.setup.lo, C.setup.evd, C.setup.tside) === MAP) rerollMap(); // следующему бою - новая случайная карта
  snd.unlock();
  if (C.ctrl && C.ctrl.stop) C.ctrl.stop();
  snd.battleOff(); // «Ещё раз»: сирена и петли прошлого боя - не в новый
  C.hooks = {}; C.paused = false; C.hint(''); C.say(''); sfNew();
  C.endScr.reset(); C.bt = 0; C.blog = []; C.bkey = {}; // часы боя и журнал событий для «Разбора» (C.bev)
  $('menu').classList.remove('on'); $('end').classList.remove('on'); $('pauseScr').classList.remove('on');
  document.body.classList.remove('menuing'); document.body.classList.add('playing');
  C.state = 'play'; C.camera.clearViewOffset(); C.shell.play(true);
  C.nsBase = game === 'air' && MAP !== 'autumn' && !(LOADOUTS[C.setup.era] && LOADOUTS[C.setup.era][C.setup.lo] && LOADOUTS[C.setup.era][C.setup.lo].heli) ? 0.5 : 1; C.lodK = 1; C.applyNS(); // вертолёт («Туманная топь») летает низко - полный радиус; за самолёт земля видна сверху и издали: деревья, мелочь, контейнеры и цеха вблизи - в половинном радиусе (ПВО - полный)
  C.ctrl = ctrls[game]; C.ctrl.start(); prewarm(); warmSoon(); // шейдеры сцены - сейчас, а не при первом взрыве или первом появлении техники
  if (C.progress) C.progress.runStart(game === 'multi' ? 'multi' : game, C.setup.diff === 'real' ? 'real' : 'arcade', C.setup.era); // опыт за бой (обучение, съёмка - без)
  resize();
};
C.toMenu = function () {
  if (C.reloadAfterBattle) { C.doors.carry('menu'); C.leave(); return; } // контекст WebGL терялся в онлайн-бою - текстуры моделей вернёт только перезагрузка
  C.op = null; // «Операция» прервана
  C.endScr.reset();
  if (C.ctrl && C.ctrl.stop) C.ctrl.stop();
  snd.battleOff();
  C.hooks = {}; C.paused = false; C.hint(''); C.say(''); sfNew(); $('ask').style.display = 'none'; $('warn').style.display = 'none';
  for (const id of ['end', 'pauseScr', 'lesson']) $(id).classList.remove('on');
  for (const c of ['playing', 'flying', 'defense', 'dmap', 'oper']) document.body.classList.remove(c);
  document.body.classList.add('menuing');
  hx.setTransform(1, 0, 0, 1, 0, 0); hx.clearRect(0, 0, hc.width, hc.height);
  C.nsBase = 1; C.lodK = 1; C.applyNS();
  C.state = 'menu'; C.shell.play(false); C.ctrl = ctrls.hangar.has() ? ctrls.hangar : ctrls.menuBg.has() ? ctrls.menuBg : ctrls.director; C.ctrl.start(); C.menu.show(); // фон: ангар (hangar.js), без него - кадры, иначе живой бой
  resize();
};
C.togglePause = function () {
  if (C.state !== 'play' || C.ended) return;
  if (document.body.classList.contains('lsnOpen') && C.ctrl && C.ctrl.lsnClose) { C.ctrl.lsnClose(); return; } // открыта панель «Урок» (она и есть пауза) - Esc / пауза её закрывают
  if ($('lesson').classList.contains('on')) { C.closeLesson(); return; }
  C.paused = !C.paused;
  $('pauseScr').classList.toggle('on', C.paused);
  $('pauseHelp').innerHTML = iconize(C.ctrl.pauseHelp ? C.ctrl.pauseHelp() : '');
  if (C.paused) snd.silence();
};
// журнал боя для «Разбора» (endscr.js): { t - секунд боя, c - 'g' сделано · 'r' по вам, потери · 'y' ловушки, баллистика · '' - вехи, l - подпись }.
// key + gap - не чаще раза в gap секунд на один key (gap 1e9 - только первый раз)
C.bt = 0; C.blog = [];
C.bev = (c, l, key, gap = 0) => {
  if (!C.blog || C.blog.length >= 300) return;
  if (key) { const k = C.bkey || (C.bkey = {}); if (k[key] != null && C.bt - k[key] < gap) return; k[key] = C.bt; }
  C.blog.push({ t: Math.round(C.bt * 10) / 10, c, l });
};
// итоги: title, reason, stats [[число, подпись]], note, win (true/false/null), again; events и dur - лента боя «Разбора» (по умолчанию C.blog и C.bt);
// online - табло онлайн-боя (endscr.js boardOl / boardMw)
C.showEnd = function (o) {
  C.ended = true; $('againBtn').textContent = o.again || tr('Ещё раз'); // «Операция»: «Вылет 2: удар →»
  C.endScr.show({ ...o, events: o.events || C.blog, dur: o.dur ?? C.bt });
};
// объяснение на паузе (обучение и «?»)
C.openLesson = function (title, body, sub) {
  C.paused = true; snd.silence();
  $('lessonTitle').innerHTML = title; $('lessonBody').innerHTML = iconize(body); $('lessonSub').textContent = sub || tr('Объяснение · игра на паузе');
  $('lesson').classList.add('on');
};
C.closeLesson = function () { $('lesson').classList.remove('on'); C.paused = document.body.classList.contains('lsnOpen'); /* панель «Урок» открыта - пауза остаётся */ if (C.onLessonClose) { const f = C.onLessonClose; C.onLessonClose = null; f(); } };
$('lessonClose').onclick = () => C.closeLesson();
$('resumeBtn').onclick = () => C.togglePause();
$('pauseExit').onclick = () => C.doors.run(() => C.toMenu());
$('pauseSupport').onclick = () => C.support.open({ battle: true }); // «Поддержка» из паузы: с кадром боя (support-ui.js)
$('pauseEnd').onclick = () => { C.togglePause(); if (C.ctrl.finish) C.ctrl.finish(tr('Бой завершён досрочно')); };
$('pause').onclick = () => C.togglePause();
$('againBtn').onclick = () => orientGate(() => C.doors.run(() => { C.ended = false; C.start(C.lastGame || 'air'); }), IS_TOUCH);
$('closeBtn').onclick = () => C.doors.run(() => { C.ended = false; C.toMenu(); });
$('exit').onclick = () => C.doors.run(() => C.toMenu());
// кнопки-иконки (games/airdef/icons.js): прежняя надпись - во всплывающей подсказке и для экранного диктора
const ICO = { tMore: ['list', tr('Ещё: карта, бинокль, авто')], tBino: ['bino', tr('Бинокль: цель и своё оружие (B)')], tFlare: ['flares', tr('Ловушки')], tMap: ['map', tr('Карта')], tLock: ['target', tr('Цель')], tAuto: ['auto', tr('Авто - помощник')], tLook: ['camera', tr('Обзор - свободная камера')], tCam: ['camera', tr('Камера: следующий союзник')],
  tHelp: ['help', tr('Нужна помощь')], tPop: ['popUp', tr('Подскок')], opMap: ['map', tr('Карта')], opAuto: ['auto', tr('Авто - расчёт сам')], opCam: ['camera', tr('Камера')], opBino: ['bino', tr('Бинокль')], opRadar: ['radar', tr('РЛС: включить / выключить')],
  pause: ['pause', tr('Пауза')], plBtn: ['players', tr('Игроки')], lsnBtn: ['lesson', tr('Урок: задание и подсказки')], askBtn: ['lesson', tr('Объяснение')], wMap: ['map', tr('Карта')],
  exit: ['close', tr('Выйти')], lsnX: ['close', tr('Свернуть')], msClose: ['close', tr('Закрыть')], lessonX: ['close', tr('Закрыть')] };
for (const [id, [n, t]] of Object.entries(ICO)) { const e = $(id); if (!e) continue; e.innerHTML = ico(n); e.title = t; if (e.setAttribute) e.setAttribute('aria-label', t); e.classList.add('icb'); }
{ const pd = $('tPad'); if (pd && pd.querySelector) { for (const [c, n] of [['.pu', 'triU'], ['.pl', 'rollL'], ['.pr', 'rollR'], ['.pd', 'triD']]) { const e = pd.querySelector(c); if (e) e.innerHTML = ico(n); } } } // крестовина: треугольники вверх / вниз, крен - стрелки вращения
for (const [id, n, after] of [['wNext', 'tri', true], ['evBtn', 'list', false]]) { const e = $(id); if (e) e.innerHTML = after ? e.innerHTML + ico(n, 'ii') : ico(n, 'ii') + e.innerHTML; } // подпись и значок рядом
{ const pn = $('promoNav'); if (pn && pn.querySelector) for (const [s, n] of [['[data-nav="-1"]', 'triL'], ['[data-nav="1"]', 'tri']]) { const e = pn.querySelector(s); if (e) e.innerHTML = ico(n); } }
const muteIco = C.muteIco = () => { $('mute').innerHTML = ico(snd.muted ? 'soundOff' : 'soundOn'); $('mute').title = snd.muted ? tr('Звук выключен') : tr('Звук'); };
$('mute').onclick = () => { snd.unlock(); snd.setMuted(!snd.muted); muteIco();
for (const id of ['tAuto', 'opAuto']) $(id).classList.toggle('on', C.auto); };
muteIco();
for (const id of ['tAuto', 'opAuto']) $(id).classList.toggle('on', C.auto);
addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; // ввод текста (код комнаты, чат команды) - не управление
  if (C.support && C.support.isOpen()) return; // окно «Поддержка» (из паузы в бою): Esc закрывает его, а не снимает паузу
  if (C.state === 'play' && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { if (e.code === 'Escape' && !C.paused && C.ctrl && C.ctrl.onEsc && C.ctrl.onEsc()) return; C.togglePause(); return; } // Esc в расстановке - отмена размещения
  if (C.ctrl && C.ctrl.onKey && !C.paused) C.ctrl.onKey(e, true);
});
addEventListener('keyup', (e) => { if (C.ctrl && C.ctrl.onKey) C.ctrl.onKey(e, false); });
addEventListener('pointerdown', () => snd.unlock(), { once: true });
document.addEventListener('visibilitychange', () => { if (document.hidden && C.state === 'play' && !C.paused) C.togglePause(); });
// телефон вертикально - экран «Поверните телефон» поверх всего, бой - на паузу (повернул - снимает паузу кнопкой «Продолжить»)
function orient() {
  const p = IS_TOUCH && innerHeight > innerWidth * 1.05; document.body.classList.toggle('portrait', p);
  if (p && C.state === 'play' && !C.paused && !C.ended) C.togglePause();
}
addEventListener('resize', orient); addEventListener('orientationchange', () => setTimeout(orient, 120)); orient();

// ═════════════ Кадр ═════════════
let last = performance.now(), lastDraw = 0, last3D = 0, ms3D = 0, lastRaf = 0, rafEma = 16.7, fpsAcc = 0, fpsN = 0, fps = 0, shN = 0, capAcc = 0;
const msWin = [], dr = { scale: perf.scale, calm: 0, prev: 0, before: 0, hold: 0, miss: 0, lodUp: 0 };
const pf = { cpu: 0, n: 0, cpuS: 0, calls: 0, tris: 0, sim: 0, sync: 0, city: 0, rend: 0 }; // sim/sync/city/rend - разбивка ЦП (C.pfB, замеры с телефона по кабелю)
// строка в углу (пресет · к/с · %) - только когда текст сменился: запись каждый кадр - раскладка и отрисовка страницы 60 раз в секунду (2026-10-26)
let perfS = null; const setPerf = (x) => { if (x !== perfS) { perfS = x; $('perf').textContent = x; } };
C.perfHud = ls.get('fortuna_airdef_perfhud') === '1';
C.nsBase = 1; C.lodK = 1; C.applyNS = () => { if (C.G && C.G.nearScale) C.G.nearScale(C.nsBase * C.lodK); }; // радиус вблизи: режим × автоподстройка (dynRes)
if (renderer.info) renderer.info.autoReset = false; // счётчики - за весь кадр (постобработка рисует в несколько проходов); сброс - в начале кадра
C.gpuName = (() => { try { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (_) { return '?'; } })();
C.GO = GO; document.body.classList.toggle('perfhud', C.perfHud);
// динамическое разрешение: медиана 30 кадров (подгрузка моделей и сборка шейдеров не тянут вниз). Снизили - и кадр не ускорился
// (упор не в пиксели: вызовы, ЦП, ожидание экрана) - возвращаем как было и долго не трогаем, а не «мылим» картинку зря
function dynRes(ms) {
  if (perf.dynOff || C.probeOn) return;
  msWin.push(ms); if (msWin.length < 30) return;
  msWin.sort((a, b) => a - b); const med = msWin[15]; msWin.length = 0;
  const goal = 1000 / Math.min(perf.goal || 60, P.cap || 999); // при ограничении 30 к/с - цель не выше него
  let s = dr.scale;
  if (dr.prev) { // проверка прошлого снижения
    if (med > dr.before * 0.97) { s = dr.prev; dr.hold = 20 * ++dr.miss; } else dr.miss = 0; // не помогло - назад, пауза растёт (≈10 с, 20 с, …) (2026-12-07: порог 6 % при шаге 0,05 не выполнялся почти никогда - iPhone на «Среднем» стоял на 1,0 при 43 к/с; шаг 0,1, порог 3 %)
    dr.prev = 0;
  } else if (dr.hold > 0) dr.hold--;
  else if (med > goal * 1.15 && s > perf.min) { dr.prev = s; dr.before = med; s -= med > goal * 1.5 ? 0.15 : 0.1; dr.calm = 0; }
  else if (med < goal * 1.08 && ++dr.calm >= 3) { s += 0.05; dr.calm = 0; }
  s = clamp(s, perf.min, perf.scale);
  if (Math.abs(s - dr.scale) >= 0.01) { dr.scale = s; if (pipe) pipe.setScale(s); else renderer.setPixelRatio(basePR * s); resize(); }
  // детализация вблизи (Mark 2026-11-29: «низкие, средние и высокие - стабильнее, чтобы на слабых устройствах тоже хорошо»): разрешение уже на пределе
  // или его снижение не помогло, а кадр долгий - радиус подробных домов, деревьев и травы на 7 % меньше (не меньше 55 %); запас ~3 с - обратно
  if (C.state === 'play' && !C.paused && C.G && C.G.nearScale && performance.now() - (C.playT0 || 0) > 10000) { // первые 10 с боя - догрузка и сборка шейдеров, не по ним
    const stuck = dr.scale <= perf.min + 0.01 || dr.hold > 0 || dr.miss > 0;
    if (med > goal * 1.12 && stuck && C.lodK > 0.55) { C.lodK = Math.max(0.55, C.lodK - 0.07); dr.lodUp = 0; C.applyNS(); }
    else if (med < goal * 1.04 && C.lodK < 1 && ++dr.lodUp >= 5) { C.lodK = Math.min(1, C.lodK + 0.05); dr.lodUp = 0; C.applyNS(); }
  }
}
const view = Q.get('view') ? Q.get('view').split(',').map(Number) : null;
// неподвижный кадр (Mark 2026-10-26, нагрев): пауза одиночного боя, урок и итог боя рисовали один и тот же кадр 30 раз в секунду - половина
// нагрузки боя. Теперь 3D и HUD - заново, только если сдвинулась камера, сменился размер, игрок что-то нажал, двигает или поменял (+0,7 с),
// и раз в 2 с на всякий случай; первые 6 кадров - как обычно (сглаживание и дым устоятся). ?still=0 - как раньше
const STILL_ON = Q.get('still') !== '0', stillCam = new Float64Array(34);
let stillN = 0, stillT = 0, stillDirty = 0, stillWas = false, stillClock = 0;
const stillWake = () => { stillDirty = performance.now() + 700; };
for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'input', 'change', 'keydown', 'wheel', 'resize', 'pageshow']) addEventListener(ev, stillWake, true);
document.addEventListener('visibilitychange', stillWake); canvas.addEventListener('webglcontextrestored', stillWake); // вернулся на вкладку, контекст WebGL восстановлен - кадр заново
function stillMoved() {
  camera.updateMatrixWorld(); const a = camera.matrixWorld.elements, b = camera.projectionMatrix.elements; let m = false;
  for (let i = 0; i < 16; i++) { if (stillCam[i] !== a[i]) { stillCam[i] = a[i]; m = true; } if (stillCam[16 + i] !== b[i]) { stillCam[16 + i] = b[i]; m = true; } }
  if (stillCam[32] !== VW || stillCam[33] !== VH) { stillCam[32] = VW; stillCam[33] = VH; m = true; }
  return m;
}
const CAM_FLOOR = !/[?&]camfloor=0/.test(location.search), CAM_FW = new THREE.Vector3();
// вспышка взрыва светом (ИССЛЕДОВАНИЕ взрывов, шаг 4): два постоянных PointLight - заведены сразу (добавлять свет в бою - перекомпиляция всех
// шейдеров, рывок); яркая фаза у фугасного ВВ - десятые доли секунды (≈ 0,1-0,3 с × ∛(R/47)), потом гаснет. Телефонные пресеты (fxLo) - без них.
// Тряска камеры - когда до камеры дошла ударная волна (скорость звука), по силе ∝ R / расстояние; ?shake=0 - без неё
const FLASH = [], SHK = { a: 0, t: 0, at: 0, q: new THREE.Quaternion(), e: new THREE.Euler() };
function boomFlash(p, R, kind) {
  if (FLASH.length) { const F = FLASH.reduce((a, b) => (a.t > b.t ? a : b)); F.t = 0; F.R = R; F.L.position.set(p.x, p.y + Math.max(2, R * 0.35), p.z); F.dur = (0.12 + 0.22 * Math.cbrt(R / 47)) * (kind === 'plane' ? 2.5 : 1); }
  if (/[?&]shake=0/.test(location.search) || !camera) return;
  const pc = C.ctrl && C.ctrl.craft; if (pc && pc.pos && pc.pos.distanceTo(p) < 300) return; // разрыв у своего самолёта (попадание, гибель) - без тряски (Mark 2026-12-03)
  const d = camera.position.distanceTo(p), a = Math.min(0.012, 0.05 * R / (d + R * 3)); if (a < 0.0008) return;
  SHK.at = d / 343; SHK.a = Math.max(SHK.a, a); SHK.t = 0;
}
function flashTick(dt) {
  for (const F of FLASH) { F.t += dt; const x = F.t; const k = x < 0.025 ? x / 0.025 : Math.exp(-(x - 0.025) / Math.max(0.05, F.dur) * 2.2); F.L.intensity = k > 0.01 ? k * 7 * Math.sqrt(F.R / 30) : 0; F.L.distance = F.R * 9; }
  if (SHK.a > 0) { SHK.t += dt; if (SHK.t > SHK.at + 0.9) SHK.a = 0; }
}
function frame(now) {
  requestAnimationFrame(frame);
  // меню и пауза - 30 к/с (фон не должен греть телефон), бой на телефоне - не больше 60
  // «Кастомный»: своё ограничение (30 к/с - вдвое меньше нагрев и расход батареи)
  // телефон: 60 к/с - в полёте за самолёт, в обороне и «Мульти-волне» (Mark 2026-10-25: «разлочить 60 кадров, как во всей игре»);
  // остальное вне полёта - 30 к/с для 3D (нагрев и расход батареи вдвое меньше). Свой предел из «Кастомного» - главнее
  const cc = C.ctrl, fly = !!(cc && (cc.craft || cc.fps60 || (cc.inner && (cc.inner.craft || cc.inner.fps60)))); // «Съёмка» - тоже 60
  const idle = !!(cc && cc.idle && cc.idle()); // фон меню - готовые кадры: 3D не рисуется
  // Mark 2026-10-21: на телефоне вне полёта ограничение 30 к/с - только для 3D (нагрев и батарея - от видеочипа), а бой, экран боя и
  // кнопки (перезарядка, таймеры) - каждый кадр, без рывков
  // предел - накопителем времени (Mark 2026-10-23: телефоны с экраном 90 Гц грелись, игра шла 75-90 к/с): кадр рисуется, когда набралось
  // 1000/предел мс, остаток переносится - на 90 Гц предел 60 даёт ровно 60 (два кадра из трёх), а не 45, как порог «не раньше 14,7 мс»;
  // на телефоне 60 к/с по умолчанию при любой частоте экрана; 3D вне полёта - 30 к/с независимо от предела интерфейса (ревью 2026-10-21)
  const rd = now - lastRaf; lastRaf = now; if (rd > 0 && rd < 100) rafEma += (rd - rafEma) * 0.05;
  const uc = gfxKey === 'custom' ? P.cap : fpsCap === 'auto' ? undefined : fpsCap; // предел игрока (0 - нет)
  const menu = !C.probeOn && (idle || C.state === 'menu' || C.paused || C.endFreeze); // меню, пауза и итог одиночного боя - 30 к/с всему (и 3D, и интерфейсу); замер ?probe=1 - без предела
  const capUI = idle ? (cc.busy && cc.busy() ? 1000 / 60 : cc.anim && cc.anim() ? 1000 / cc.anim() : 1000 / 8) : menu ? 1000 / 30 : uc ? 1000 / uc : 0; // ангар: пока самолёт вращается - плавно, в покое кадр не считается
  const capMs = C.probeOn ? 0 : capUI || (uc !== 0 ? 1000 / 60 : 0); // «Авто» - 60 к/с и на ПК (Mark 2026-11-16: на экране 120 Гц Mac рисовал 120 кадров - вентиляторы); «Нет» - без предела
  const cap3D = !menu && IS_TOUCH && !fly ? 1000 / 30 : 0; // предел игрока (45, 60) - не отменяет 30 для 3D вне полёта
  if (capMs) { capAcc = Math.min(capAcc + Math.max(0, rd), capMs * 2); if (capAcc < capMs - 1.5) return; capAcc = Math.max(0, capAcc - capMs); } else capAcc = 0;
  const ms = now - lastDraw; lastDraw = now;
  let draw3D = !cap3D || now - last3D >= cap3D - 2; if (draw3D) { ms3D = now - last3D; last3D = now; }
  const t0 = performance.now(); if (renderer.info) renderer.info.reset(); // счётчик производительности: время ЦП и вызовы за кадр
  const dt = C.endFreeze ? 0 : clamp((now - last) / 1000, 0, 0.05), t = now / 1000; last = now; // время кадра не бывает отрицательным; итог одиночного боя (C.endFreeze) - бой стоит
  C.t = t;
  if (C.state === 'play' && !C.paused && !C.ended) C.bt += dt; // часы боя (лента «Разбора»): без пауз и итога
  const ctrl = C.ctrl;
  if (idle) { hx.setTransform(C.hudK, 0, 0, C.hudK, 0, 0); hx.clearRect(0, 0, VW, VH); updateSound(dt); setPerf(''); if (ctrl.paint) ctrl.paint(); return; } // меню: ни боя, ни 3D города
  const online = !!(C.net && C.net.battle); // онлайн: мир не встаёт на паузу (пауза - только меню), бой считает сервер
  // «Съёмка»: замедление и стоп-кадр (ctrl.dtK) - бой идёт медленнее, камера - как обычно
  const dts = dt * (ctrl && ctrl.dtK && !online ? ctrl.dtK() : 1); let tq = performance.now();
  if ((!C.paused || online) && ctrl && dts > 0) {
    // ускорение времени (смотреть удар «Мульти-волны»): несколько шагов боя за кадр
    const nK = !online && ctrl.timeK ? ctrl.timeK() : 1;
    for (let k = 0; k < nK; k++) {
      if (ctrl.update) ctrl.update(dts, t);
      if (online) C.net.update(dt);
      else if (C.S && ctrl.sim !== false) { if (C.raid) C.raid.step(dts); C.S.step(dts); }
      if (C.fx) C.fx.update(dts);
    }
  }
  if (C.perfHud) { const q = performance.now(); pf.sim += q - tq; tq = q; }
  if (view) { camera.position.set(view[0], view[1], view[2]); camera.rotation.set((view[4] || 0) * D2R, (view[3] || 0) * D2R, 0); }
  else if (ctrl && ctrl.camera) ctrl.camera(dt, t);
  // камера не уходит под землю (Mark 2026-11-18): любой вид - не ниже рельефа (и воды болота) под собой и чуть впереди, с запасом на ближнюю
  // плоскость отсечения (иначе склон перед камерой просвечивает). ?camfloor=0 - как было
  if (!view && CAM_FLOOR && C.state === 'play') {
    const cp = camera.position; camera.getWorldDirection(CAM_FW); const ax = cp.x + CAM_FW.x * 4, az = cp.z + CAM_FW.z * 4;
    let g = Math.max(city.groundH(cp.x, cp.z), city.groundH(ax, az)); if (city.autumn && city.autumn.WY != null) g = Math.max(g, city.autumn.WY); else if (city.wyAt) g = Math.max(g, waterTop(city, cp.x, cp.z), waterTop(city, ax, az));
    const pad = Math.max(1.6, Math.min(camera.near, 4) * 1.15), floor = g + pad;
    if (cp.y < floor) {
      // камера смотрит на модель (ctrl.focus: свой самолёт, комплекс за пультом) - подъезжает к ней по той же линии, пока не окажется над землёй,
      // и смотрит на неё (как камера «на штанге»); иначе - просто вверх
      const f = ctrl && ctrl.focus ? ctrl.focus() : null, fy = f ? Math.max(f.y, city.groundH(f.x, f.z) + pad + 1) : 0;
      const dx = f ? f.x - cp.x : 0, dy = f ? fy - cp.y : 0, dz = f ? f.z - cp.z : 0, d = Math.hypot(dx, dy, dz);
      let moved = false;
      if (f && f !== cp && d > 1 && d < 3000 && (dx * CAM_FW.x + dy * CAM_FW.y + dz * CAM_FW.z) / d > 0.7) {
        for (let i = 1; i <= 24; i++) {
          const k = i / 24, x = cp.x + dx * k, y = cp.y + dy * k, z = cp.z + dz * k;
          let gk = city.groundH(x, z); if (city.autumn && city.autumn.WY != null) gk = Math.max(gk, city.autumn.WY); else if (city.wyAt) gk = Math.max(gk, waterTop(city, x, z));
          if (y >= gk + pad && k < 0.97) { cp.set(x, y, z); camera.lookAt(f.x, f.y, f.z); moved = true; break; }
        }
      }
      if (!moved) cp.y = floor;
      camera.updateMatrixWorld();
    }
  }
  // ближняя плоскость отсечения растёт с высотой камеры: с 10 км точности глубины иначе не хватает (крыши «мерцают»)
  { let nearW = clamp((camera.position.y - city.groundH(camera.position.x, camera.position.z)) * 0.006, 3, 20);
    if (ctrl && ctrl.near && ctrl.near()) nearW = Math.min(nearW, ctrl.near()); // крупный план у самолёта - ближе
    const farW = C.G && C.G.river ? 130000 : 50000; /* реальная земля: кольца рельефа до ~130 км - за 50 км был резкий край карты на горизонте (Mark 2026-12-07), к 130 км земля уже в дымке */
    if (Math.abs(camera.near - nearW) > camera.near * 0.15 || camera.far !== farW) { camera.near = nearW; camera.far = farW; camera.updateProjectionMatrix(); } }
  const still = STILL_ON && !C.probeOn && C.state === 'play' && (C.endFreeze || (C.paused && !online)); let hold = false; // неподвижный кадр - держим (см. stillMoved)
  // часы сцены (вода, снегопад, антенны ЗРК, дрожание воздуха) на это время стоят - иначе страховочный кадр раз в 2 с прыгал бы (ревью)
  if (still && !stillWas) stillClock = t; stillWas = still; const t3 = still ? stillClock : t;
  if (C.perfHud) tq = performance.now(); syncWorld(C.paused ? 0 : dts, t3); if (C.perfHud) { const q = performance.now(); pf.sync += q - tq; tq = q; }
  if (still && draw3D) { const mv = stillMoved(); if (mv || now < stillDirty || now - stillT > 2000 || stillN < 6) { stillT = now; stillN = mv ? 0 : stillN + 1; } else { hold = true; draw3D = false; } } else if (!still) stillN = 0;
  const skip3 = !!(ctrl && ctrl.skip3D && ctrl.skip3D()); // тактическая карта обороны: 3D не рисуется - и не готовится (наборы вблизи, лес, LOD, тени, матрицы сцены)
  if (draw3D && !skip3) { LK = lodFov(camera.fov); objLod(camera.position, P.lodObj); }
  if (C.perfHud) { const q = performance.now(); pf.lod = (pf.lod || 0) + q - tq; tq = q; } // разбивка «city»: LOD объектов отдельно
  if (window.__fix) window.__fix(); // ?diag: снимки с заданной точки (камера ставится до набора моделей вблизи)
  if (draw3D && !skip3) updateCityScene(C.G, camera, P, ctrl && ctrl.focus ? ctrl.focus() : camera.position, t3); // окно ТВ - свой набор моделей вблизи (C.podPass)
  // тактическая карта обороны закрывает весь экран - 3D-кадр не рисуем (телефон не греется)
  // «Тени через кадр»: карта теней перерисовывается раз в P.shEvery кадров (город стоит, тени техники чуть запаздывают). На телефоне у пресетов
  // с тенями - по умолчанию (P.shAuto, 2026-10-23, нагрев), но камера ниже 150 м над землёй - каждый кадр: тень своего самолёта или вертолёта
  // рядом, её запаздывание (4 м на 250 м/с) было бы видно. У «Кастомного» - как выбрано (shRate), всегда
  if (C.perfHud) { const q = performance.now(); pf.city += q - tq; tq = q; }
  if (draw3D && !skip3 && renderer.shadowMap.enabled) {
    const k = P.shEvery > 1 && (!P.shAuto || camera.position.y - city.groundH(camera.position.x, camera.position.z) > 150) ? P.shEvery : 1;
    renderer.shadowMap.autoUpdate = k < 2; if (k > 1 && (++shN >= k || (C.G && C.G.sunL && C.G.sunL.castShadow && !C.G.sunL.shadow.map))) { shN = 0; renderer.shadowMap.needsUpdate = true; } // карты теней ещё нет (первый кадр боя) - сразу
  }
  if (C.fx && C.fx.setView) C.fx.setView(camera.position.y); // порядок дыма и облаков - по высоте камеры (units-render)
  if (!skip3 && (draw3D || (ctrl && ctrl.afterRender))) scene.updateMatrixWorld(); // scene.autoUpdate = false - здесь, раз за кадр (и для окна ТВ в afterRender)
  flashTick(C.paused ? 0 : dts); let shook = false;
  if (SHK.a > 0 && SHK.t > SHK.at) { const u = SHK.t - SHK.at, k = SHK.a * Math.exp(-u * 5) * Math.min(1, u * 30); SHK.q.copy(camera.quaternion); SHK.e.set(Math.sin(u * 61) * k, Math.sin(u * 47 + 1.3) * k * 0.7, Math.sin(u * 53 + 2.1) * k * 0.5); camera.quaternion.multiply(new THREE.Quaternion().setFromEuler(SHK.e)); camera.updateMatrixWorld(); shook = true; }
  if (C.perfHud) tq = performance.now(); if (draw3D && !skip3) { if (pipe) pipe.render(scene, camera, t3); else renderer.render(scene, camera); } if (C.perfHud) pf.rend += performance.now() - tq;
  if (shook) { camera.quaternion.copy(SHK.q); camera.updateMatrixWorld(); }
  if (C.perfHud && renderer.info) { pf.cpu += performance.now() - t0; pf.n++; pf.calls = renderer.info.render.calls; pf.tris = renderer.info.render.triangles; }
  if (!hold && ctrl && ctrl.afterRender) ctrl.afterRender(); // окно ТВ рисуется прямо на экран: без кадра сцены под ним экран был бы чёрным (ревью)
  if (!hold) { // кадр держим - HUD тоже (холст не меняется - экрану нечего пересобирать)
    hx.setTransform(C.hudK, 0, 0, C.hudK, 0, 0); hx.clearRect(0, 0, VW, VH);
    if (ctrl && ctrl.hud && !C.endFreeze) ctrl.hud(dt, t);
    if (C.extraHud && !C.endFreeze) C.extraHud(dt, t); // онлайн: журнал сбитий, метки «нужна помощь»
  }
  if (!C.endFreeze) updateSound(dt);
  if (msgT > 0 && (msgT -= dt) <= 0) C.say('');
  { const B = document.body.classList, run = C.state === 'play' && !C.paused && !C.ended; sideFeed.tick(run ? dt : 0, run && !sfOff() && !B.contains('photo') && !B.contains('apick') && !B.contains('endOn')); } // лента справа: на паузе и в итогах - скрыта и стоит
  fpsAcc += ms; fpsN++; if (fpsAcc > 500) { fps = Math.round(1000 * fpsN / fpsAcc); fpsAcc = fpsN = 0; }
  if (draw3D && !still && C.state === 'play' && !view && ms3D < 250 && !(ctrl && ctrl.skip3D && ctrl.skip3D())) dynRes(cap3D ? ms3D / 2 : ms3D); // 3D через кадр - время кадра на пару кадров интерфейса // на карте 3D не рисуется - мерить нечего
  const sc = Math.round((pipe ? pipe.scale : dr.scale) * 100);
  // онлайн: задержка и потери - в значке у «Игроков» (online.js netChip, 2026-10-26), здесь - только кадр
  if (C.perfHud && renderer.info) { // подробно: кадр, ЦП (подготовка кадра в JS), ГП ≈ остаток кадра, вызовы, треугольники, память - одна строка у верхнего края
    if (pf.n >= 20) { pf.cpuS = pf.cpu / pf.n; C.pfB = { sim: +(pf.sim / pf.n).toFixed(2), sync: +(pf.sync / pf.n).toFixed(2), city: +(pf.city / pf.n).toFixed(2), rend: +(pf.rend / pf.n).toFixed(2), lod: +((pf.lod || 0) / pf.n).toFixed(2) }; pf.lod = 0; pf.cpu = pf.n = pf.sim = pf.sync = pf.city = pf.rend = 0; }
    const frameMs = fps ? 1000 / fps : 0, mem = performance.memory ? tr(' · JS {0} МБ', [Math.round(performance.memory.usedJSHeapSize / 1048576)]) : '', gm = renderer.info.memory;
    setPerf(tr('{0} · {1} к/с · кадр {2} мс (ЦП {3} · ГП ≈{4}) · {5} выз. · {6} млн тр. · {7}% · геом. {8} · текст. {9}{10}', [P.name, fps, frameMs.toFixed(1), pf.cpuS.toFixed(1), Math.max(0, frameMs - pf.cpuS).toFixed(1), pf.calls, (pf.tris / 1e6).toFixed(2), sc, gm.geometries, gm.textures, mem]));
  } else setPerf(C.state === 'play' ? tr('{0} · {1} к/с · {2}%', [P.name, fps, sc]) : '');
}

// компиляция шейдеров всего, что есть в сцене (и скрытого - листы эффектов, дым): без неё первое появление эффекта = рывок кадра
// с постобработкой - в её буфер кадра (2026-10-26): кодировка цвета входит в ключ шейдера, а после кадра выбран экран (sRGB) - на «Высоком» и «Ультра»
// (буфер HalfFloat, линейный) прогрев собирал не тот вариант, и всё собиралось второй раз при первой отрисовке
function prewarm() {
  if (!renderer.compile) return; const rt = renderer.getRenderTarget();
  try { if (pipe) renderer.setRenderTarget(pipe.target); renderer.compile(scene, camera); } catch (_) { /* в проверках без WebGL - нет */ } finally { try { renderer.setRenderTarget(rt); } catch (_) { /* нет */ } }
  if (C.podWarm && C.state === 'play') C.podWarm(); // окно ТВ (air.js): свои варианты шейдеров - тоже заранее
}
// после прихода моделей и в начале боя - собрать шейдеры того, что ещё не рисовалось (2026-10-26: модель цели вблизи и первая ракета комплекса
// собирались посреди боя - рывок 0,1-0,7 с); ракеты комплексов этого боя - на время сборки в сцене невидимыми. Повторно, когда всё собрано, ≈ 3 мс
let warmT = 0, warmFl = null;
function warmSoon() { clearTimeout(warmT); warmT = setTimeout(warmNow, 400); }
function warmNow() {
  const tmp = new THREE.Group(), seen = new Set(); tmp.visible = false;
  if (C.state === 'play' && C.S && C.S.units) for (const u of C.S.units) if (u.key && !seen.has(u.key)) { seen.add(u.key); const gm = unitMissileGlb(u.key, true); if (gm) { tmp.add(gm.missile); if (gm.booster) tmp.add(gm.booster); } }
  if (!warmFl) { warmFl = new THREE.Group(); makeFlame(warmFl, 0, 1); } tmp.add(warmFl); // факел ракеты и свечение у сопла (создаются при первом пуске) - один на всё время
  scene.add(tmp); prewarm(); scene.remove(tmp);
}
// ═════════════ Запуск ═════════════
// готовые модели - в фоне; загрузилась - самолёты пересобираются уже с ней (постройки - ставятся, когда город собран)
const pendingObj = [];
registerSW(); // файлы игры - из кэша устройства (только на сайте; offline.js)
// замер частей кадра на телефоне (?probe=1): таблица мс поверх игры через 12 с боя (probe.js)
if (Q.get('lab') === '1') import('./lightlab.js?v=20261212a').then((m) => m.startLab(C, { renderer, scene, pipe, P, W_KEY, MAP, Q })); // стенд света (Mark 2026-11-16): ползунки света и цвета, ракурсы, сохранение
if (Q.get('probe') === '1') { C.perfScale = perf.scale; C.probeMap = MAP; import('./probe.js?v=20261212a').then((m) => m.startProbe(C, { renderer, scene, pipe })); }
loadModels(assetsBase(), (name) => {
  warmSoon(); // шейдеры пришедшей модели - сразу, а не когда она впервые попадёт в кадр
  if (C.G && C.G.attachBld && bldModel(name)) C.G.attachBld(name, bldModel(name)); // дома города вблизи (и цеха - та же модель, что у целей)
  if (isObjModel(name)) { if (C.G) C.G.attachObjModel(name, () => objModel(name)); else pendingObj.push(name); return; } // постройки целей
  if (name === 'gc' && C.G && C.G.gcAttach) C.G.gcAttach(bldModel(name)); // покров земли (city-render groundCover)
  if (bldModel(name)) return;
  if (isUnitModel(name)) { for (const g of unitMeshes.values()) scene.remove(g); unitMeshes.clear(); C.syncUnits(); return; } // комплексы - пересобрать
  for (const g of planeMeshes.values()) scene.remove(g); planeMeshes.clear();
  if (C.ctrl && C.ctrl.modelsReady) C.ctrl.modelsReady();
});
// запуск по этапам: между ними экран успевает показать, что сейчас строится (полоса и подпись)
// загрузочное окно: одно на всю загрузку (Mark 2026-11-04, вариант C): город - до 55 %, модели и текстуры - остальное; всё пришло или прошло 15 с от открытия страницы - ворота разъезжаются в меню
const LD_CITY = 0.55, LD_CAP = 15000;
function ldPaint(k, txt) { const t = $('ldTxt'), p = $('ldPct'), b = $('ldBar'), L = (b && b.children) || []; if (t && txt) t.textContent = txt; if (p) p.textContent = Math.round(k * 100) + ' %'; const n = Math.floor(k * L.length + 1e-6); for (let i = 0; i < L.length; i++) L[i].className = i < n ? 'on' : ''; }
function ldOpen() { const e = $('loading'); if (!e) return; ldPaint(1, tr('Готово')); e.classList.add('done'); setTimeout(() => { e.classList.add('open'); setTimeout(() => e.remove(), 1400); }, 420); }
let ldGate = false, ldGateT = 0; // ворота закрыты, город готов, ждём модели и текстуры
const ldStep = (txt, k) => new Promise((r) => { C.doors.note(`${txt} ${Math.round(k * 100)} %`); /* створки с прошлой страницы - подпись на шве */ ldPaint(k * LD_CITY, txt); setTimeout(r, 30); });
// догрузка после старта: модели техники и домов, текстуры - статус внизу, пока не придёт всё
let alShown = false;
setInterval(() => {
  const m = modelStats(), t = texStats, need = m.req + t.req, got = m.done + t.done, e = $('assetLoad');
  const left = need - got; C.assetsDone = left <= 0;
  if (ldGate) {
    const now = performance.now(), done = (((need > 0 && left <= 0) || (!need && now - ldGateT > 2500)) && (!C.hangar || C.hangar.ready())) || now > LD_CAP; // ворота открываются в готовый ангар: фон и самолёт на месте
    if (done) { ldGate = false; ldOpen(); } else { ldPaint(LD_CITY + (1 - LD_CITY) * (need ? got / need : 0), tr('Загружаем город')); return; }
  }
  if (!e || !need) return;
  if (left > 0 && C.state !== 'loading') {
    alShown = true; e.classList.add('on');
    $('alTxt').textContent = tr('Загружаем город: модели {0} из {1}{2}', [m.done, m.req, t.req ? tr(', текстуры {0} из {1}', [t.done, t.req]) : '']); C.doors.note(`${tr('Загружаем карту')} ${Math.round(100 * got / need)} %`);
    $('alBar').style.width = Math.round(100 * got / need) + '%';
  } else if (alShown && left <= 0) { alShown = false; $('alTxt').textContent = tr('Город загружен'); $('alBar').style.width = '100%'; setTimeout(() => { if (!alShown) e.classList.remove('on'); }, 1500); }
}, 400);
(async () => {
  await ldStep(tr('Строим улицы, дома и реку…'), 0.15);
  const t0 = performance.now();
  const tT = performance.now(); P.tin = city.kind === 'river' ? null : await loadTin(city.kind === 'winter' ? 'winter' : city.kind === 'autumn' ? 'autumn' : 'city', IS_TOUCH || gfxKey === 'low' || gfxKey === 'medium' ? 'lo' : 'hi'); // земля «по форме» (terrain-tin.js): нет за 6 с - прежняя сетка
  C.tinMs = Math.round(performance.now() - tT); const tB = performance.now();
  C.G = buildCityScene(scene, city, P, renderer, W_KEY); P.tin = null; C.sceneMs = Math.round(performance.now() - tB); // замеры загрузки (?diag) // форма земли уже в геометрии
  // запечённая земля - после загрузки моделей и текстур и возврата их после потери контекста: в разгар загрузки сжатых текстур графический процесс
  // Safari в симуляторе iPhone падал 3 раза из 4 (с ожиданием - 0 из 3, 2026-10-27)
  if (C.G.bake) C.G.bake.gate = () => C.assetsDone === true && !ktxBusy();
  C.G.onSite = (o) => siteLook((C.S && C.S.objects.find((q) => q.id === o.id)) || o); // модель объекта-сцены пришла - вид построек по бою
  for (const n of new Set(city.objects.map((o) => o.site).filter(Boolean))) { // объекты-сцены: дальняя копия - сразу, подробная - когда камера подлетит (siteLod);
    wantModel(n + '_lo'); if (SITE_HI) for (const [k] of SITES[n].place || []) wantModel(k); // копии моделей на объекте - тоже сразу: их приход пересобирает самолёты и комплексы - не посреди захода на цель
  }
  await ldStep(tr('Деревья, вода, облака и эффекты…'), 0.55);
  for (const n of pendingObj.splice(0)) C.G.attachObjModel(n, () => objModel(n));
  if (C.G.bldNames) { for (const n of C.G.bldNames) if (bldModel(n)) C.G.attachBld(n, bldModel(n)); wantBuildings(C.G.bldNames); } // дома вблизи - только если пресет их рисует
  if (C.G.gcAttach) { const gcAsk = () => { if ($('loading')) { setTimeout(gcAsk, 600); return; } if (bldModel('gc')) C.G.gcAttach(bldModel('gc')); else wantModel('gc'); }; gcAsk(); } // покров земли вблизи (пресет с моделями вблизи) - после экрана загрузки: он только для вида, ждать его 5 МБ незачем
  // постройки целей - только этой карты (models.js loadModels их сразу не грузит): модели объектов (у аэродрома города - и вышка КДП, city-render),
  // цеха - ещё и склады города вблизи (bldNames - уже известны здесь); пролёт моста и огни / заправщики аэродрома - только у города
  // (attachBridgeSegs, attachAirfield ставят их у аэродрома города - на зиме и осени они стояли в поле)
  for (const n of new Set([...city.objects.flatMap((o) => (o.models || []).map((q) => q.m)), ...(C.G.bldNames || []).filter(isObjModel),
    ...(city.kind === 'city' ? ['br_seg', 'af_appr'] : [])])) wantModel(n); // топливозаправщики у ангаров (af_fuel) не нужны - у сцены аэродрома свои
  C.fx = createFx(scene, P); C.fx.wind = () => C.windV || null; C.fx.cam = () => C.camera; C.fx.gun.setTone(W_KEY); /* вспышки и трассеры ночью ярче, дым темнее */ // ветер карты сносит дым взрывов (units-render)
  // цвет пыли взрыва - грунт под ним (линейный): снег, торф топи, бетон и асфальт в городе, суглинок (Mark 2026-11-26: взрыв «не взаимодействует с окружением»)
  C.fx.bldAt = (x, z) => (C.city ? C.city.bldAt(x, z) : 0); // клубы остатка облака не ставятся в дома и за стены (cloudpuffs)
  C.fx.groundCol = (p) => { const cy = C.city; if (!cy) return [0.18, 0.15, 0.11];
    if (cy.kind === 'winter' || cy.snow) return cy.iceAt && cy.iceAt(p.x, p.z) ? [0.5, 0.55, 0.6] : [0.62, 0.64, 0.68];
    if (cy.kind === 'autumn') return cy.waterAt && cy.waterAt(p.x, p.z) ? [0.12, 0.11, 0.09] : [0.13, 0.105, 0.075];
    return cy.bldAt(p.x, p.z) > 0 || (cy.onRoad && cy.onRoad(p.x, p.z, 6)) ? [0.3, 0.29, 0.27] : [0.19, 0.16, 0.12]; }; { const ex = C.fx.explosion; C.fx.explosion = (p, R, kind) => { addBlast(p, R, ENV.uTime.value); boomFlash(p, R, kind); if (kind !== 'air' && C.G && C.G.tf) C.G.tf.hit(p, R, ENV.uTime.value); ex(p, R, kind); }; } C.fx.groundH = (x, z) => city.groundH(x, z); // пыль от упавших комьев - по рельефу
  // заранее (2026-10-23, рывки при первом появлении): листы взрывов, огня и вспышек - на видеокарту, как только пришли; новые материалы - компилировать сразу
  C.fx.onTex = (t) => { try { if (renderer.initTexture) renderer.initTexture(t); } catch (_) { /* нет - загрузится при первом показе */ } };
  C.fx.onNewMats = () => prewarm();
  if (!P.fxLo && !/[?&]flash=0/.test(location.search)) for (let i = 0; i < 2; i++) { const L = new THREE.PointLight(0xffc48a, 0, 1, 2); scene.add(L); FLASH.push({ L, t: 1e9, R: 30, dur: 0.2 }); }
  if (pipe && pipe.fx) { C.fx.setLayers(FX_LAYER, FX_ADD_LAYER); if (C.G.clouds) C.G.clouds.layers.set(FX_LAYER); } // облака и дым - в половине разрешения
  await ldStep(tr('Режимы игры: вылет, оборона, обучение…'), 0.7);
  // живой тепловизор экрана оператора (Mark 2026-12-09: «чтобы можно было визуально понимать что это за юнит и как он летит при захвате»):
  // в окне - только модель цели, светлое тепло на тёмном фоне, камера от оператора на цель. Рисуется прямо на экран под прозрачным окном
  // холста экрана (scopes.js irLive), как окно ТВ в air.js; слой 7 включён только у непрозрачных узлов модели цели (пламя и дым не попадают).
  { const IR_L = 7, irCam = new THREE.PerspectiveCamera(5, 1.4, 2, 90000), IR = { obj: null, nodes: [] }, CC = new THREE.Color(); irCam.layers.set(IR_L);
    const irMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vV; void main() { float f = abs(dot(normalize(vN), normalize(vV))); float c = 0.36 + 0.6 * pow(f, 0.8); gl_FragColor = vec4(vec3(c), 1.0); }' });
    const pick = (obj) => { if (obj === IR.obj) return; for (const o of IR.nodes) o.layers.disable(IR_L); IR.nodes = []; IR.obj = obj;
      if (obj) obj.traverse((o) => { const m = o.material; if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !(m && (m.transparent || m.blending === THREE.AdditiveBlending))) { o.layers.enable(IR_L); IR.nodes.push(o); } });
      if (obj) scene.traverse((o) => { if (o.isLight) o.layers.enable(IR_L); }); }; /* свет на том же слое: иначе набор света в окне другой и three каждый кадр заново подбирает программы всех материалов */
    C.irRender = (r, eye, tg, len) => { // r - окно в css-пикселях экрана; tg - цель (или null - пустое окно)
      const obj = tg && !tg.dead ? (tg.isMun ? wpnMeshes.get(tg.id) : planeMeshes.get(tg.id)) || null : null; pick(obj);
      const VH = C.VH, y = VH - r.y - r.h; renderer.getClearColor(CC); const ca = renderer.getClearAlpha();
      renderer.setRenderTarget(null); renderer.setScissorTest(true); renderer.setScissor(r.x, y, r.w, r.h); renderer.setViewport(r.x, y, r.w, r.h);
      renderer.setClearColor(0x15181a, 1); renderer.clear(true, true, false);
      if (obj) { const d = Math.max(30, eye.distanceTo(tg.pos)); irCam.fov = THREE.MathUtils.clamp(2 * Math.atan((len || 15) * 0.6 / d) /* цель вдоль - около 60 % ширины окна */ * 180 / Math.PI, 0.05, 25); irCam.aspect = r.w / r.h; const L2 = 2 * (len || 15); irCam.near = Math.max(2, d - L2); irCam.far = d + L2; /* глубина только вокруг цели - без ряби дальних граней */ irCam.updateProjectionMatrix();
        irCam.position.copy(eye); irCam.up.set(0, 1, 0); irCam.lookAt(tg.pos); irCam.updateMatrixWorld();
        const bg = scene.background, fog = scene.fog, ov = scene.overrideMaterial, au = renderer.autoClear, sa = renderer.shadowMap.autoUpdate;
        scene.background = null; scene.fog = null; scene.overrideMaterial = irMat; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
        const LD = obj.userData.lod, hv = LD && LD.hi.visible, lv = LD && LD.lo.visible; if (LD) { LD.hi.visible = true; LD.lo.visible = false; } /* дальше 2,5 км на экране - общий макет, в окне - своя модель */
        renderer.render(scene, irCam); if (LD) { LD.hi.visible = hv; LD.lo.visible = lv; }
        scene.background = bg; scene.fog = fog; scene.overrideMaterial = ov; renderer.autoClear = au; renderer.shadowMap.autoUpdate = sa; }
      renderer.setClearColor(CC, ca); renderer.setScissorTest(false); renderer.setViewport(0, 0, C.VW, VH);
    }; }
  ctrls.air = createAir(C); ctrls.defense = createDefense(C);
  ctrls.multi = Object.assign(Object.create(ctrls.defense), { start: () => ctrls.defense.start({ multi: setup.mrole === 'atk' ? 'atk' : 'def', lastGame: 'multi' }) }); // «Мульти-волна» - та же карта обороны
  $('wNext').onclick = () => C.watchNext(); $('wMap').onclick = () => C.watchMap(); $('wSpeed').onclick = () => C.watchSpeed();
  ctrls.director = createDirector(C); ctrls.menuBg = createMenuBg(C); ctrls.hangar = C.hangar = createHangar(C, renderer); C.texQ = () => { const v = ls.get('fortuna_airdef_texq'); return ['opt', 'hangar', 'battle', 'both'].includes(v) ? v : 'hangar'; }; C.setTexQ = (v) => ls.set('fortuna_airdef_texq', v); C.texMax = (where) => { const v = C.texQ(); return v === 'both' || v === where; }; /* «Текстуры самолётов»: по умолчанию максимальные в ангаре (Mark) */ C.hangarFail = () => { if (C.ctrl === ctrls.hangar) { ctrls.hangar.stop(); C.ctrl = ctrls.menuBg.has() ? ctrls.menuBg : ctrls.director; C.ctrl.start(); C.menu.show(); } }; /* зал не загрузился - прежний фон */ ctrls.training = createTraining(C, ctrls); ctrls.photo = createPhoto(C, ctrls);
  C.diff = createDifficulty(ls); // сложность: режим + скрытая подстройка под игрока (difficulty.js)
  C.prem = createPrem(C); C.pay = createPay(C); // премиум и оплата Telegram Stars: знак и срок в ангаре, окно окончания, уведомление за вход (prem.js); счёт и ожидание оплаты (pay.js)
  C.progress = createProgress(C); C.research = createResearch(C, C.progress); // прокачка: состояние с сайта, экран «Исследования»
  createHints(C, ctrls); // подсказки клавиш в бою (ПК): «Настройки» или F1
  C.event = createEvent(C); // событие «Туманная топь»: экран вертолётов (кнопка в меню - #evtBtn)
  C.endScr = createEndScreen(C); // экраны итога боя (endscr.js)
  C.account = createAccount(C); C.rating = createRating(C); C.support = createSupport(C); C.shop = createShop(C); // аккаунт игры (строка в углу меню, окно) и рейтинг онлайна (кнопка #ratBtn, окно, «Мои бои»)
  C.quests = createQuests(C); // «Задания»: кнопка #qstBtn, экран и счёт на сервере (quests.js, quests-data.js)
  C.online = createOnline(C, ctrls); // до меню: оно спрашивает у онлайна текст кнопки и раздел
  C.menu = createMenu(C, { PRESETS, WEATHER_KEYS });
  C.progress.on(() => { if (C.state === 'menu') C.menu.render(); }); C.progress.refresh(); // замки «Про» - по купленному
  resize();
  C.buildMs = Math.round(performance.now() - t0);
  await ldStep(tr('Готовим графику (шейдеры)…'), 0.85);
  try { renderer.compile(scene, camera); } catch (_) { /* не критично */ }
  await ldStep(tr('Загружаем город'), 1);
  // сразу в бой, створки с прошлой страницы, стенды - без ворот
  if (Q.get('go') || Q.get('test') || C.doors.held || navigator.webdriver) $('loading').remove(); else { ldGate = true; ldGateT = performance.now(); }
  C.toMenu();
  requestAnimationFrame(frame);
  // go / hlo / weather - одноразовые (старт события, перезагрузка под карту): убрать из адреса, иначе следующая перезагрузка из меню
  // (смена режима, карты) снова запустит вылет на вертолёте или не тот режим
  { const u = new URL(location.href); let ch = false; for (const k of ['go', 'hlo', 'weather']) if (u.searchParams.has(k)) { u.searchParams.delete(k); ch = true; } if (ch) try { history.replaceState(history.state, '', u.href); } catch (_) { /* нет */ } }
  const om = Q.get('omock'); if (om) C.online.mock(om); // ?omock=lobby | battle (с ?rmock=1) - онлайн без сервера: лобби комнаты / бой с лентой сбитий и панелью «Игроки», у части игроков премиум (online.js mock)
  const em = Q.get('endmock'); if (em) { C.endScr.mock(em); } // ?endmock=solo-win | solo-lose | ol-win | ol-lose | mw-win | mw-lose - показать экран итога с примерными данными
  const go = Q.get('go'); if (go && ctrls[go]) { setup.game = go === 'training' ? 'training' : go; if (go === 'air' && HLO >= 0) setup.lo = HLO; /* меню при показе подменило вертолётную подвеску самолётной */ C.lastGame = go; C.doors.run(() => C.start(go)); }
  else C.doors.release(); // створки с прошлой страницы (выход в меню после потери контекста) - открыть; онлайн их откроет сам - вход в бой или лобби
  setTimeout(() => C.crash.offer(), 2000); // окно «Игра закрылась с ошибкой» - когда меню уже на экране
})();
diagStart(C, renderer);
if (Q.get('diag')) { window.__a = C; window.__r = renderer; window.__pipe = pipe; window.__scene = scene; window.__perf = perf; window.__dyn = () => dr; window.__cam = camera; Object.defineProperty(C, 'pipe', { get: () => pipe, configurable: true }); } // ?diag - замеры на телефоне через веб-инспектор (tools/airdef-headless/ios-bench.js)
if (Q.get('test') === '1') { window.__a = C; window.__frame = frame; C.ctrls = ctrls; C.resize = resize; C.lessons = LESSONS; if (!Object.getOwnPropertyDescriptor(C, 'pipe')) Object.defineProperty(C, 'pipe', { get: () => pipe }); } // проверка: доступ к игре и шаг кадра вручную (страница в фоне)
