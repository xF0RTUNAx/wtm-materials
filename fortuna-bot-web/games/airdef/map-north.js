// «Северный рубеж» на реальной земле (tools/north/PLAN.md; Mark 2026-12-07 выбрал Серр-Понсон): Верхние Альпы - водохранилище и плотина
// Серр-Понсон, Гап, аэродром Гап-Таллар, ж/д Гап - Бриансон; зона боя ±16 км, оси как в city.js (x - восток, z - юг, −Z - север).
// Мир - avia/world-serre (96 км, шаг 31,25 м; в зоне боя - IGN RGE ALTI и вода BD TOPO, tools/north/bake.py). Устроена как map-river.js
// («Речной узел»): тот же интерфейс buildCity, высоты - той же формулой и сеткой, что рисует avia/terrain.js; kind 'river' - общий путь реальной
// земли (city-render, mission, air, сервер), north - своя сцена земли (north-render.js), snow - зимний вид (снег на моделях, зимние погоды). Цели - ключи зимней карты
// (map-winter.js: на них ссылаются задания и обучение), сцены *_w - на реальных местах (tools/north/sites.py), ry - поворот сцены (кратно π/2).
import { ZONE, KIND, clamp, mapRuntime, siteParts, OBJ_HP } from './city.js?v=20261212a';
import { tr } from './i18n.js?v=20261212a';
import { cachedFetch } from './offline.js?v=20261212a'; // файлы мира - в постоянном кэше устройства (на сайте; ключ - адрес с версией ?b=)

export const NORTH_WD = new URL('avia/world-serre/', import.meta.url);
let ND = null;
// файлы мира (браузер и сервер Deno - fetch; рядом с модулем); формат - как у world-avignon (раздел world.json river - формат карты на реальной земле)
export async function loadNorth(base = NORTH_WD) {
  if (ND) return ND;
  const W = await (await fetch(new URL('world.json?v=' + (new URL(import.meta.url).searchParams.get('v') || ''), base))).json(), v = W.bv ? '?b=' + W.bv : ''; for (const k of ['orthoT', 'orthoF']) if (W[k] && (W[k].v || W.bv)) W[k].v = W[k].v || W.bv; /* world.json - с версией модулей (R2 max-age сутки); слой снимка - своя версия, если ortho.py её пишет */ // плитки снимка - в постоянном кэше устройства (offline.js cachedFetch) под версией мира
  const get = async (f) => { const r = await cachedFetch(new URL(f + v, base).href); if (!r.ok) throw new Error('world-serre/' + f + ' ' + r.status); return r.arrayBuffer(); };
  const R = W.river || {}, opt = (f, q) => (q ? cachedFetch(new URL(f + '?b=' + q.v, base).href).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null) : null);
  const [hb, wb, cb, bb, pb] = await Promise.all([get('height.bin'), get('water.bin'), get('cover.bin'), opt('bld.bin', R.bld), opt('props.bin', R.props)]), n = W.n;
  ND = { W, base: String(base), hb, wb, cb, bb, pb, hU16: new Uint16Array(hb, hb.byteLength - n * n * 2), wU16: new Uint16Array(wb, wb.byteLength - n * n * 2), cU8: new Uint8Array(cb, cb.byteLength - n * n) };
  return ND;
}

// постройки IGN BD TOPO (tools/north/houses.py → bld.bin, 12 байт - как у river: x, z int16 по 0,5 м; w, d, h uint16 по 0,1 м; поворот uint8 0…π; вид uint8)
const RK2K = [KIND.HOUSE, KIND.PANEL, KIND.OFFICE, KIND.PLAIN, KIND.WAREHOUSE, KIND.PLAIN, KIND.PLAIN, KIND.PLAIN];
function bldOf(bb) {
  const n = bb ? Math.floor(bb.byteLength / 12) : 0, v = bb ? new DataView(bb) : null;
  const B = { n, x: new Float32Array(n), z: new Float32Array(n), w: new Float32Array(n), d: new Float32Array(n), h: new Float32Array(n), y0: new Float32Array(n), k: new Uint8Array(n), c: new Float32Array(n), r: new Float32Array(n), rk: new Uint8Array(n), f: new Uint8Array(n), pv: new Uint8Array(n) };
  for (let i = 0, o = 0; i < n; i++, o += 12) {
    B.x[i] = v.getInt16(o, true) / 2; B.z[i] = v.getInt16(o + 2, true) / 2; B.w[i] = v.getUint16(o + 4, true) / 10; B.d[i] = v.getUint16(o + 6, true) / 10; B.h[i] = v.getUint16(o + 8, true) / 10;
    B.r[i] = v.getUint8(o + 10) / 256 * Math.PI; B.rk[i] = v.getUint8(o + 11) & 7; B.f[i] = v.getUint8(o + 11) >> 7; B.pv[i] = (v.getUint8(o + 11) >> 4) & 7; B.k[i] = RK2K[B.rk[i]] ?? KIND.PLAIN; B.c[i] = ((Math.imul(i + 1, 2654435761) >>> 8) & 0xffff) / 65536;
  }
  return B;
}

// поворот сцены (как rotation.y у three.js): местные (x, z) → мировые; части siteParts - вокруг нуля сцены, у коробок при ±π/2 меняются w и d
const rotXZ = (x, z, ry) => { const c = Math.cos(ry), s = Math.sin(ry); return [x * c + z * s, -x * s + z * c]; };
function rotParts(parts, ox, oz, ry) {
  if (!ry) return parts;
  const sw = Math.abs(Math.sin(ry)) > 0.5;
  return parts.map((p) => { const [dx, dz] = rotXZ(p.x - ox, p.z - oz, ry), q = { ...p, x: ox + dx, z: oz + dz }; if (p.t === 'box' && sw) { q.w = p.d; q.d = p.w; } return q; });
}

export function buildNorth(D, seed = 1) {
  const { W, hU16, wU16, cU8 } = D, n = W.n, half = W.half, st = 2 * half / (n - 1);
  const mir = (v) => { const L = 2 * half, q = ((v + half) % (2 * L) + 2 * L) % (2 * L); return (q > L ? 2 * L - q : q) - half; };
  const at = (i, j) => hU16[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] / 10 - 500;
  function groundH(x, z) { // как terrain.js heightFn
    x = mir(x); z = mir(z); const fx = (x + half) / st, fz = (z + half) / st, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }
  const fi = (x) => clamp((x + half) / st, 0, n - 1.001);
  const node = (x, z) => Math.round(fi(z)) * n + Math.round(fi(x));
  function wyAt(x, z) { // отметка воды: средняя по узлам с водой из четырёх соседних; NaN - суша
    const i = Math.floor(fi(x)), j = Math.floor(fi(z)), q = j * n + i; let s = 0, k = 0;
    for (const p of [q, q + 1, q + n, q + n + 1]) if (wU16[p]) { s += wU16[p] / 10 - 500; k++; }
    return k ? s / k : NaN;
  }
  const waterAt = (x, z) => { const w = wyAt(x, z); return w === w && groundH(x, z) < w - 0.3; };
  const slopeAt = (x, z) => Math.hypot(groundH(x + 20, z) - groundH(x - 20, z), groundH(x, z + 20) - groundH(x, z - 20)) / 40;
  function cellMax(x0, z0, x1, z1) {
    const i0 = Math.floor(fi(x0)), i1 = Math.ceil(fi(x1)), j0 = Math.floor(fi(z0)), j1 = Math.ceil(fi(z1)); let m = -1e9;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const h = hU16[j * n + i] / 10 - 500; if (h > m) m = h; }
    return m;
  }
  // покров (world.py + bake.py): 0-1 вода, 3 луг, 4 лес, 5 скалы, 6 снег (открытая земля зимой), 9 застройка, 11 поле
  const ZC = [ZONE.WATER, ZONE.WATER, ZONE.FIELD, ZONE.FIELD, ZONE.PARK, ZONE.FIELD, ZONE.FIELD, ZONE.FIELD, ZONE.AIR, ZONE.MID, ZONE.PARK, ZONE.FIELD];
  const coverAt = (x, z) => cU8[node(x, z)];
  const zoneAt = (x, z) => { if (waterAt(x, z)) return ZONE.WATER; const c = coverAt(x, z); return c <= 1 ? ZONE.FIELD : ZC[c] ?? ZONE.FIELD; };
  const B = bldOf(D.bb);
  // объекты-цели: сцены зимней карты на реальных местах (tools/north/sites.py, площадки выровнены bake.py: world.json river.sites)
  const S = (W.river && W.river.sites) || {}, objects = [];
  const add = (o) => { objects.push(Object.assign({ id: objects.length, value: 100, hp: 100 }, o)); };
  const site = (key, name, sk, extra = {}) => {
    const q = S[key]; if (!q || (q.h === undefined && q.sy === undefined)) return; // без площадки (w_dam у реальной плотины) - пока не ставим
    const ry = q.ry || 0, parts = rotParts(siteParts(sk, q.x, q.z, groundH, q.sy), q.x, q.z, ry);
    add({ key, name, x: q.x, z: q.z, w: q.w, d: q.d, ...(q.rx ? { rx: q.rx } : {}), ...(q.rz ? { rz: q.rz } : {}), ...(ry ? { ry } : {}), ...(q.sy !== undefined ? { sy: q.sy } : {}), lawn: !q.dam, site: sk, parts, ...extra });
  };
  // аэродром Гап-Таллар (LFNA 02/20): сцена авиабазы рядом с реальной полосой; zones - полоса для урона (sim/strike.js: прямоугольники по осям -
  // полоса под 26° к меридиану нарезана на 6 частей)
  const RW = S.w_air && S.w_air.rwy;
  const AP = RW ? { x: RW.x, z: RW.z, w: 600, d: RW.L + 400, rwyL: RW.L, rwyW: RW.W, alongZ: true, hdg: RW.hdg } : null;
  if (AP) {
    const a = AP.hdg * Math.PI / 180, ux = Math.sin(a), uz = -Math.cos(a), k = 6, seg = AP.rwyL / k;
    const zones = Array.from({ length: k }, (_, i) => { const t = (i + 0.5) / k - 0.5; return { t: 'box', x: AP.x + ux * t * AP.rwyL, z: AP.z + uz * t * AP.rwyL, w: AP.rwyW + Math.abs(ux) * seg, d: AP.rwyW + Math.abs(uz) * seg, h: 1, k: 0.7 }; });
    site('w_air', tr('Авиабаза'), 'site_air_w', { value: 170, hp: OBJ_HP.L, lawn: false, zones });
  }
  site('w_fuel', tr('Склад ГСМ'), 'site_fuel_w', { value: 160, hp: OBJ_HP.M });          // берег водохранилища
  site('w_ammo', tr('Арсенал в ущелье'), 'site_ammo_w', { value: 180, hp: OBJ_HP.M });   // дно долины Дюранса ниже плотины
  site('w_cp', tr('Командный пункт'), 'site_cp_w', { value: 160, hp: OBJ_HP.F });        // котловина Шансора
  site('w_radar', tr('РЛС на вершине'), 'site_radar', { value: 150, hp: OBJ_HP.S, peak: true }); // Монт-Коломби
  site('w_dam', tr('ГЭС на плотине'), 'site_dam_w', { value: 190, hp: OBJ_HP.L });       // плотина Серр-Понсон: стена поперёк горловины озера, ноль - от зеркала (bake.py)
  site('w_rail', tr('Железнодорожный узел'), 'site_rail_w', { value: 120, hp: OBJ_HP.L }); // линия Гап - Бриансон
  site('w_garr', tr('Военный городок'), 'site_garr_w', { value: 110, hp: OBJ_HP.M });     // у Гапа
  const centre = objects.length ? { x: Math.round(objects.reduce((s, o) => s + o.x, 0) / objects.length), z: Math.round(objects.reduce((s, o) => s + o.z, 0) / objects.length) } : { x: 0, z: 0 };
  const rt = mapRuntime(seed, B, objects, groundH, -1e9, cellMax, 16400);
  rt.wetAt = waterAt;
  return { ...rt, kind: 'river', north: true, real: true, snow: true, centre, zoneAt, waterAt, wyAt, slopeAt, coverAt, airport: AP, world: D,
    mapImg: typeof Image !== 'undefined' ? Object.assign(new Image(), { crossOrigin: 'anonymous', src: D.base + 'map.webp' + (D.W.bv ? '?b=' + D.W.bv : '') }) : null, /* подложка тактической карты: зимний снимок зоны ±16 км (menu.js northMapBase) */
    pads: [], roads: [], RX: new Uint8Array(0), RZ: new Uint8Array(0), roadT: () => 0, onRoad: () => false };
}
