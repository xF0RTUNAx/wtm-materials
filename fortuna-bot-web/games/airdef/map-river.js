// «Речной узел» на реальной земле (tools/river/PLAN.md; Mark 2026-12-06: «Да, начинай»): слияние Роны и Дюранса у Авиньона,
// зона боя ±16 км (CITY.HALF), оси как в city.js (x - восток, z - юг, −Z - север). Мир - тот же, что у стенда «Авиа боя»
// (avia/world-avignon: 96 км, шаг 31,25 м; в зоне боя - IGN RGE ALTI и вода BD TOPO, tools/river/bake.py): земля, которую рисует
// avia/terrain.js, и высоты симуляции и сервера - одна сетка, одной формулой (terrain.js heightFn: билинейно, за краем - зеркально).
// Тот же интерфейс, что у buildCity / buildWinter / buildAutumn. Загрузка асинхронная - loadRiver(), сборка - синхронная, buildRiver(D).
// Вода с уровнем по точке: wyAt(x, z) - отметка воды (NaN - суша), waterAt(x, z) - вода над землёй.
import { ZONE, KIND, clamp, mapRuntime, siteParts, OBJ_HP } from './city.js?v=20261209b';
import { tr } from './i18n.js?v=20261209b';
import { cachedFetch } from './offline.js?v=20261209b'; // файлы мира - в постоянном кэше устройства (на сайте; ключ - адрес с версией ?b=)

export const RIVER_WD = new URL('avia/world-avignon/', import.meta.url);
let RD = null;
// файлы мира (браузер и сервер Deno - fetch; рядом с модулем). Заголовок файла (если есть) - отбрасывается, берётся хвост n² значений
export async function loadRiver(base = RIVER_WD) {
  if (RD) return RD;
  const W = await (await fetch(new URL('world.json?v=' + (new URL(import.meta.url).searchParams.get('v') || ''), base))).json(), v = W.bv ? '?b=' + W.bv : ''; for (const k of ['orthoT', 'orthoF']) if (W[k] && (W[k].v || W.bv)) W[k].v = W[k].v || W.bv; /* world.json - с версией модулей (R2 max-age сутки); слой снимка - своя версия, если ortho.py её пишет */ // плитки снимка - в постоянном кэше устройства (offline.js cachedFetch) под версией мира
  const get = async (f) => { const r = await cachedFetch(new URL(f + v, base).href); if (!r.ok) throw new Error('world-avignon/' + f + ' ' + r.status); return r.arrayBuffer(); };
  const bv = W.river && W.river.bld ? '?b=' + W.river.bld.v : '';
  const pv = W.river && W.river.props ? '?b=' + W.river.props.v : '';
  const [hb, wb, cb, bb, pb] = await Promise.all([get('height.bin'), get('water.bin'), get('cover.bin'),
    W.river && W.river.bld ? cachedFetch(new URL('bld.bin' + bv, base).href).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null) : null,
    W.river && W.river.props ? cachedFetch(new URL('props.bin' + pv, base).href).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null) : null]), n = W.n; // pb - периферия улиц (tools/river/props.py), river-props.js
  RD = { W, base: String(base), hb, wb, cb, bb, pb, hU16: new Uint16Array(hb, hb.byteLength - n * n * 2), wU16: new Uint16Array(wb, wb.byteLength - n * n * 2), cU8: new Uint8Array(cb, cb.byteLength - n * n) };
  return RD;
}

const RK2K = [KIND.HOUSE, KIND.PANEL, KIND.OFFICE, KIND.PLAIN, KIND.WAREHOUSE, KIND.PLAIN, KIND.PLAIN, KIND.PLAIN];
function bldOf(bb) {
  const n = bb ? Math.floor(bb.byteLength / 12) : 0, v = bb ? new DataView(bb) : null;
  const B = { n, x: new Float32Array(n), z: new Float32Array(n), w: new Float32Array(n), d: new Float32Array(n), h: new Float32Array(n), y0: new Float32Array(n), k: new Uint8Array(n), c: new Float32Array(n), r: new Float32Array(n), rk: new Uint8Array(n), f: new Uint8Array(n), pv: new Uint8Array(n) }; // f - фасад к −v (сторона дороги); pv - класс дома Прованса (houses.py: 1 храм, 2 ряды старого квартала, 3-6 мас, бастида, сарай, погреб)
  for (let i = 0, o = 0; i < n; i++, o += 12) {
    B.x[i] = v.getInt16(o, true) / 2; B.z[i] = v.getInt16(o + 2, true) / 2; B.w[i] = v.getUint16(o + 4, true) / 10; B.d[i] = v.getUint16(o + 6, true) / 10; B.h[i] = v.getUint16(o + 8, true) / 10;
    B.r[i] = v.getUint8(o + 10) / 256 * Math.PI; B.rk[i] = v.getUint8(o + 11) & 7; B.f[i] = v.getUint8(o + 11) >> 7; B.pv[i] = (v.getUint8(o + 11) >> 4) & 7; B.k[i] = RK2K[B.rk[i]] ?? KIND.PLAIN; B.c[i] = ((Math.imul(i + 1, 2654435761) >>> 8) & 0xffff) / 65536;
  }
  return B;
}

export function buildRiver(D, seed = 1) {
  const { W, hU16, wU16, cU8 } = D, n = W.n, half = W.half, st = 2 * half / (n - 1);
  const mir = (v) => { const L = 2 * half, q = ((v + half) % (2 * L) + 2 * L) % (2 * L); return (q > L ? 2 * L - q : q) - half; };
  const at = (i, j) => hU16[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] / 10 - 500;
  function groundH(x, z) { // как terrain.js heightFn
    x = mir(x); z = mir(z); const fx = (x + half) / st, fz = (z + half) / st, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }
  const fi = (x) => clamp((x + half) / st, 0, n - 1.001);
  const node = (x, z) => Math.round(fi(z)) * n + Math.round(fi(x));
  // отметка воды: средняя по узлам с водой из четырёх соседних; NaN - суша
  function wyAt(x, z) {
    const i = Math.floor(fi(x)), j = Math.floor(fi(z)), q = j * n + i; let s = 0, k = 0;
    for (const p of [q, q + 1, q + n, q + n + 1]) if (wU16[p]) { s += wU16[p] / 10 - 500; k++; }
    return k ? s / k : NaN;
  }
  const waterAt = (x, z) => { const w = wyAt(x, z); return w === w && groundH(x, z) < w - 0.3; };
  const slopeAt = (x, z) => Math.hypot(groundH(x + 20, z) - groundH(x - 20, z), groundH(x, z + 20) - groundH(x, z - 20)) / 40;
  // наибольшая высота земли в прямоугольнике (лучи и прямая видимость по грубой сетке)
  function cellMax(x0, z0, x1, z1) {
    const i0 = Math.floor(fi(x0)), i1 = Math.ceil(fi(x1)), j0 = Math.floor(fi(z0)), j1 = Math.ceil(fi(z1)); let m = -1e9;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const h = hU16[j * n + i] / 10 - 500; if (h > m) m = h; }
    return m;
  }
  // покров ESA WorldCover → зоны города (застройку по BD TOPO уточнит шаг «Дома»)
  const ZC = [ZONE.WATER, ZONE.WATER, ZONE.FIELD, ZONE.FIELD, ZONE.PARK, ZONE.FIELD, ZONE.FIELD, ZONE.FIELD, ZONE.AIR, ZONE.MID, ZONE.PARK, ZONE.FIELD];
  const coverAt = (x, z) => cU8[node(x, z)];
  const zoneAt = (x, z) => { if (waterAt(x, z)) return ZONE.WATER; const c = coverAt(x, z); return c <= 1 ? ZONE.FIELD : ZC[c] ?? ZONE.FIELD; };
  // постройки IGN BD TOPO (tools/river/houses.py → bld.bin, 12 байт: x, z int16 по 0,5 м; w, d, h uint16 по 0,1 м; поворот uint8 0…π; вид uint8):
  // r - поворот (ось w - (cos r, sin r) в осях x, z), rk - вид BD TOPO (0 дом, 1 многоэтажный, 2 общественный, 4 склад / цех, 5 прочее, 6 теплица, 7 храм, башня, замок)
  const B = bldOf(D.bb);
  // объекты-цели - те же сцены и ключи, что в городе (city.js makeObjects: на ключи ссылаются задания и обучение), на реальной земле:
  // места - tools/river/sites.py (ровные открытые площадки без воды, построек и крупных дорог), площадки выровнены bake.py (world.json river.sites)
  const S = (W.river && W.river.sites) || {}, objects = [];
  const add = (o) => { objects.push(Object.assign({ id: objects.length, value: 100, hp: 100 }, o)); };
  const site = (key, name, sk, extra) => { const q = S[key]; if (q) add({ key, name, x: q.x, z: q.z, w: q.w, d: q.d, lawn: true, site: sk, parts: siteParts(sk, q.x, q.z, groundH), ...extra }); };
  site('tv', tr('Узел связи'), 'site_tv_city', { value: 120, hp: OBJ_HP.S });         // на холмах Вильнёв-лез-Авиньона
  site('gov', tr('Командный пункт'), 'site_cp_city', { value: 160, hp: OBJ_HP.F });   // остров Бартелас напротив Авиньона
  site('tpp', tr('Склад боеприпасов'), 'site_ammo_city', { value: 180, hp: OBJ_HP.M }); // поля за Дюрансом
  site('oil', tr('Склад горючего'), 'site_fuel_city', { value: 170, hp: OBJ_HP.M });  // остров Бартелас, север
  site('stad', tr('Парк бронетехники'), 'site_park_city', { value: 90, hp: OBJ_HP.M }); // восточнее Авиньона
  // аэродром Авиньон-Прованс (LFMV): ВПП 17/35 по аэрофото IGN; сцена (ангары, укрытия, КДП) - у северного торца; zones - полоса для урона
  // (sim/strike.js: прямоугольники по осям - полоса под 11° к меридиану нарезана на 6 частей)
  const RW = S.air && S.air.rwy;
  const AP = RW ? { x: RW.x, z: RW.z, w: 1200, d: RW.L + 400, rwyL: RW.L, rwyW: RW.W, alongZ: true, hdg: RW.hdg } : { x: 6575, z: 1413, w: 1200, d: 2300, rwyL: 1866, rwyW: 45, alongZ: true, hdg: 348.7 };
  if (S.air) {
    const a = AP.hdg * Math.PI / 180, ux = Math.sin(a), uz = -Math.cos(a), n = 6, seg = AP.rwyL / n;
    const zones = Array.from({ length: n }, (_, i) => { const t = (i + 0.5) / n - 0.5; return { t: 'box', x: AP.x + ux * t * AP.rwyL, z: AP.z + uz * t * AP.rwyL, w: AP.rwyW + Math.abs(ux) * seg, d: Math.abs(uz) * seg, h: 1, k: 0.7 }; });
    site('air', tr('Военный аэродром'), 'site_air', { rz: S.air.rz, value: 150, hp: OBJ_HP.L, lawn: false, zones });
  }
  // военно-морская база - восточный берег Роны у Ле-Понте: суша сцены на своей высоте (y - ноль сцены: корабли на воде ниже), вода - с запада
  if (S.port) { const q = S.port; add({ key: 'port', name: tr('Военно-морская база'), x: q.x, z: q.z, w: q.w, d: q.d, rx: q.rx, value: 110, hp: OBJ_HP.L, site: 'site_port', parts: siteParts('site_port', q.x, q.z, groundH, q.h) }); }
  // середина обороны (дальние ЗРК вокруг неё - mission.js placeDefense, карта обороны - defense.js): средняя точка объектов
  const centre = objects.length ? { x: Math.round(objects.reduce((s, o) => s + o.x, 0) / objects.length), z: Math.round(objects.reduce((s, o) => s + o.z, 0) / objects.length) } : { x: 0, z: 0 };
  const rt = mapRuntime(seed, B, objects, groundH, -1e9, cellMax, 16400);
  rt.wetAt = waterAt;
  return { ...rt, kind: 'river', centre, zoneAt, waterAt, wyAt, slopeAt, coverAt, airport: AP, world: D,
    pads: [], roads: [], RX: new Uint8Array(0), RZ: new Uint8Array(0), roadT: () => 0, onRoad: () => false };
}
