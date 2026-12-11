// «Авиа бой»: средиземноморская растительность Прованса вокруг аэродромов - свои 3D-модели (сборщик «Прованс - дома и растительность»,
// формат «Деревья ред. 2»; упаковка - tools/avia/flora-pack.js → avia/flora/pv.bin + pv.json + атласы KTX2).
// Где и что растёт - по реальной карте покрытия (ESA WorldCover в cover.bin): лес - алеппская сосна, каменный дуб, пиния; гарига -
// розмарин, ладанник, кермесовый дуб, можжевельник и редкие деревца; поля - оливковые сады рядами и кипарисы-ветроломы; застройка -
// платаны, старые оливы, пинии, кипарисы парами; у самих полос - пусто (как на настоящих базах). Растения - только вокруг аэродромов
// (там камера ближе всего: взлёт, посадка), дальше - лес-импосторы (forest.js).
// Отрисовка: экземпляры (InstancedMesh) по ключу × уровню × части (кора / листва); каждые 0,4 с - ближайшие экземпляры по уровням
// (LOD0 / 1 / 2) с лимитом на уровень по пресету графики. Ветер - как у леса (weather.js uWind: порывы волнами) по весам вершин
// (COLOR_0: R гибкость, G фаза ветки, B дрожь края; A - затенение кроны), оттенок листвы - по снимку в этой точке (как forest.js).
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261209d';
import { CLOUD_GLSL, cloudShadowJS } from './clouds.js?v=20261209d';
import { ktxLoadUrl } from '../ktx.js?v=20261209d';
import { assetsBase } from '../offline.js?v=20261209d';
import { okey } from './houses.js?v=20261209d';

const h2 = (x, z, s) => { let h = (Math.round(x * 1.7) * 374761393 + Math.round(z * 1.7) * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vnoise = (x, z, s) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = h2(i, j, s), b = h2(i + 1, j, s), c = h2(i, j + 1, s), d = h2(i + 1, j + 1, s), su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v); return (a * (1 - su) + b * su) * (1 - sv) + (c * (1 - su) + d * su) * sv; };
const pick = (r, T) => { let x = r * T.reduce((s, t) => s + t[1], 0); for (const t of T) { if ((x -= t[1]) <= 0) return t[0]; } return T[0][0]; };
// что растёт по классу покрытия: [шаг сетки м, вероятность в клетке, [[ключ, вес]…]]; классы - world-real.py
const RULES = {
  4: [[10, 0.42, [['pv_aleppo', 40], ['pv_aleppo_b', 12], ['pv_holmoak', 22], ['pv_holmoak_b', 12], ['pv_umbrella', 10], ['pv_cypress', 4]]], [5, 0.12, [['pv_garrigue_kermes', 3], ['pv_garrigue_juniper', 2], ['pv_garrigue_cistus', 2], ['pv_garrigue_rosemary', 1]]]],
  10: [[5, 0.3, [['pv_garrigue_rosemary', 3], ['pv_garrigue_cistus', 3], ['pv_garrigue_kermes', 3], ['pv_garrigue_juniper', 2]]], [14, 0.08, [['pv_holmoak_b', 3], ['pv_aleppo_b', 3], ['pv_olive_y', 1], ['pv_umbrella', 1]]]],
  9: [[18, 0.08, [['pv_plane', 3], ['pv_plane_b', 2], ['pv_olive', 2], ['pv_umbrella', 2], ['pv_cypress', 2], ['pv_cypress_b', 1]]]],
  3: [[12, 0.03, [['pv_olive', 2], ['pv_holmoak_b', 2], ['pv_cypress', 1]]], [6, 0.03, [['pv_garrigue_rosemary', 1], ['pv_garrigue_cistus', 1]]]],
  5: [[6, 0.06, [['pv_garrigue_juniper', 3], ['pv_garrigue_kermes', 1]]]],
  8: [[8, 0.012, [['pv_garrigue_kermes', 1], ['pv_garrigue_rosemary', 1], ['pv_garrigue_juniper', 1]]]],
};
// лимиты экземпляров на уровень (ближайшие к камере) и дальности уровней, м - по пресету графики (k: 0 - выкл)
// ряды на полях (по 10 м отрезку): свои лимиты и дальности - их много, они низкие
const LIMR = (k, phone) => ({ n: [Math.round((phone ? 0 : 60) * k), Math.round((phone ? 40 : 300) * k), Math.round((phone ? 140 : 700) * k)], d: phone ? [60, 180, 420] : [120, 350, 800] });
const ROWS = { pv_vine_row: 2.4, pv_lavender_row: 1.8, pv_lavender_row_cut: 1.8, pv_orchard: 6 }; // междурядье, м
const LIM = (k, phone) => ({ n: [Math.round((phone ? 0 : 20) * k), Math.round((phone ? 24 : 120) * k), Math.round((phone ? 100 : 450) * k)], d: phone ? [90, 320, 750] : [180, 600, 1300] }); // телефон без полных моделей: 6 штук рядом стоили 3-4 мс (замер iPhone 2026-12-01)

export async function createFlora({ AU, W, cU8, H, sites, phone = false, k = 1, base = assetsBase() + 'avia/flora/', extra = null, occ = null }) { // extra - деревья у домов (houses.js: кипарисы у масов, платаны улиц, пинии вилл), occ - занятые домами клетки
  const group = new THREE.Group(); group.name = 'flora';
  if (!(k > 0)) return { group, update() {}, count: 0 };
  const [J, binBuf] = await Promise.all([fetch(base + 'pv.json').then((r) => r.json()), fetch(base + 'pv.bin').then((r) => r.arrayBuffer())]);
  const L = LIM(k, phone), LR = LIMR(k, phone), sfx = phone ? '_lo' : '';
  const DQ = new URLSearchParams(globalThis.location ? location.search : ''), FLDEF = {}; if (DQ.get('flcv') === '1') FLDEF.FL_CV = ''; if (DQ.get('flnd') === '1') FLDEF.FL_ND = ''; const LODMIN = +(DQ.get('fllod') || 0); /* замеры iPhone 2026-12-01 */
  // ── расстановка (один раз): клетки вокруг каждой площадки (прямоугольник площадки + 1,6 км), без самой площадки и её обочин ──
  const n = W.n, st = 2 * W.half / (n - 1), cls = (x, z) => { const i = Math.round((x + W.half) / st), j = Math.round((z + W.half) / st); return i < 0 || j < 0 || i >= n || j >= n ? 0 : cU8[j * n + i]; };
  const inst = new Map(); for (const key of Object.keys(J.keys)) inst.set(key, []);
  for (const s of sites) {
    const ca = Math.cos(s.a || 0), sa = Math.sin(s.a || 0), loc = (x, z) => { const dx = x - s.x, dz = z - s.z; return [dx * ca - dz * sa, dx * sa + dz * ca]; };
    const HW = s.w / 2 + 1600, HD = s.d / 2 + 1600, R = Math.hypot(HW, HD);
    for (const [ci, rules] of Object.entries(RULES)) for (const [step, p, T] of rules) {
      const salt = Math.round(step * 13 + p * 1000);
      for (let gz = s.z - R; gz < s.z + R; gz += step) for (let gx = s.x - R; gx < s.x + R; gx += step) {
        const r0 = h2(gx, gz, salt); if (r0 > p * 1.6) continue; // быстрый отсев - до дорогих проверок
        const x = gx + (h2(gx, gz, salt + 1) - 0.5) * step * 0.9, z = gz + (h2(gx, gz, salt + 2) - 0.5) * step * 0.9;
        const [lx, lz] = loc(x, z); if (Math.abs(lx) > HW || Math.abs(lz) > HD) continue;
        if (Math.abs(lx) < s.w / 2 + 60 && Math.abs(lz) < s.d / 2 + 60) continue; // площадка и обочины - пусто
        if (cls(x, z) !== +ci || (occ && occ.has(okey(x, z)))) continue;
        const dens = p * (0.35 + 1.3 * vnoise(x / 140, z / 140, salt)); if (r0 > dens) continue; // куртины и поляны (шум 140 м)
        const key = pick(h2(x, z, salt + 3), T); const y = H(x, z); if (y < 0.3) continue;
        inst.get(key).push(x, y, z, h2(x, z, salt + 4) * 6.2832, 0.85 + 0.3 * h2(x, z, salt + 5), h2(x, z, salt + 6));
      }
    }
  }
  if (extra) for (const [key, l] of Object.entries(extra)) if (inst.has(key)) { const d = inst.get(key); for (let q = 0; q < l.length; q++) d.push(l[q]); } /* без push(...l): у большого города (проба «Речного узла») деревьев у домов больше предела аргументов - растительность не грузилась */
  // кусты гариги внутри ограды аэродрома (сборщик аэродрома, ред. 3: place.shrubs в осях площадки - свои кусты издали читались камнями)
  await Promise.all(sites.map((s) => fetch(assetsBase() + `avia/airbase/av_air_place_${s.side === 'east' ? 'e' : 'w'}.json`).then((r) => r.json()).then((pl) => {
    const ca = Math.cos(s.a || 0), sa = Math.sin(s.a || 0), G = ['pv_garrigue_rosemary', 'pv_garrigue_cistus', 'pv_garrigue_kermes', 'pv_garrigue_juniper'];
    for (const [lx, lz] of pl.shrubs || []) { const x = s.x + lx * ca + lz * sa, z = s.z - lx * sa + lz * ca, y = H(x, z); const key = G[Math.floor(h2(x, z, 301) * G.length)]; if (inst.has(key)) inst.get(key).push(x, y, z, h2(x, z, 302) * 6.2832, 0.85 + 0.35 * h2(x, z, 303), h2(x, z, 304)); }
    // жизнь на аэродроме (Mark 2026-12-01: «у аэродрома нет деревьев и кустов - безжизненно»): как на аэродромах Прованса - ветрозащитные ряды
    // кипарисов и пиний вдоль ограды (изнутри и снаружи, с разрывами), купы платанов, пиний и олив у построек, гарига на травяных полях;
    // пусто - полосы с обочинами и подходами, стоянки и сами постройки
    const W2 = (lx, lz) => [s.x + lx * ca + lz * sa, s.z - lx * sa + lz * ca], put = (key, lx, lz, sc0, salt) => { if (!inst.has(key)) return; const [x, z] = W2(lx, lz), y = H(x, z); if (y < 0.3) return; inst.get(key).push(x, y, z, h2(x, z, salt) * 6.2832, sc0 * (0.85 + 0.3 * h2(x, z, salt + 1)), h2(x, z, salt + 2)); };
    const RW = pl.runways || [], SG = (pl.place || []).filter((q) => q.key === 'sign'), blocked = (lx, lz, m) => RW.some((r) => Math.abs(lz - r.z) < r.width / 2 + 55 + m && lx > Math.min(r.x0, r.x1) - 400 - m && lx < Math.max(r.x0, r.x1) + 400 + m) // полоса, обочина 55 м, подходы
      || (pl.stands || []).some((q) => Math.abs(lx - q.x) < 45 + m && Math.abs(lz - q.z) < 45 + m) || SG.some((q) => Math.abs(lx - q.x) < 35 && Math.abs(lz - q.z) < 35); // знаки - у рулёжек
    const P = pl.place || [], nearP = (lx, lz, r) => P.some((q) => Math.abs(lx - q.x) < r && Math.abs(lz - q.z) < r);
    const FX = Math.max(...(pl.fence || [[3480, 0]]).map((f) => Math.abs(f[0]))) - 14, FZ = Math.max(...(pl.fence || [[0, 1580]]).map((f) => Math.abs(f[1]))) - 14;
    const ROW = ['pv_cypress', 'pv_cypress', 'pv_cypress_b', 'pv_umbrella', 'pv_aleppo'];
    for (const [L0, horiz] of [[FX, false], [FZ, true]]) for (const sgn of [-1, 1]) for (const out of [0, 1]) { // ряды вдоль ограды: изнутри (0) и снаружи (1, в 30 м)
      const len = horiz ? FX : FZ, off = sgn * (L0 + (out ? 44 : 0));
      for (let t = -len; t <= len; t += 13) { const lx = horiz ? t : off, lz = horiz ? off : t; if (vnoise(lx / 220, lz / 220, 311 + out) < 0.42 || h2(lx, lz, 312) < 0.12) continue; if (!out && (blocked(lx, lz, 0) || nearP(lx, lz, 18))) continue;
        put(out ? 'pv_cypress' : ROW[Math.floor(h2(lx, lz, 313) * ROW.length)], lx + (h2(lx, lz, 314) - 0.5) * 3, lz + (h2(lx, lz, 315) - 0.5) * 3, 1, 316); } }
    // вдоль полос - периметр (Mark 2026-12-01: «деревья и кусты рядом с полосой, периметром - чтобы перекрывали остальной вид, вблизи красиво, покачивались»;
    // «ближе к полосе и плотнее - у нас много новых красивых деревьев»): от края полосы через 8 м - опушка гариги (Mark: «снизу свободное пространство»), за ней ряды деревьев всех пород Прованса
    // ступенями по высоте (низкие ближе, высокие дальше), разрывы редкие. Снаружи - семь рядов до 120 м от края; внутри (до рулёжки ~160 м) - шесть рядов («справа промежутки»),
    // кроме выездов на рулёжку (знаки у выездов), курсо-глиссадных антенн и конусов ветра. На земле аэродрома всё за периметром не рисуется (stand.js gndSite)
    const PB = P.filter((q) => !/^(tuft|cone)/.test(q.key)), nearB = (lx, lz, r) => PB.some((q) => Math.abs(lx - q.x) < r && Math.abs(lz - q.z) < r);
    const LOW = ['pv_olive', 'pv_olive_y', 'pv_holmoak_b', 'pv_olive', 'pv_aleppo_b'], MID = ['pv_holmoak', 'pv_aleppo', 'pv_cypress', 'pv_olive', 'pv_holmoak_b', 'pv_aleppo_b'],
      TALL = ['pv_umbrella', 'pv_cypress_b', 'pv_aleppo', 'pv_plane', 'pv_cypress', 'pv_holmoak', 'pv_plane_b', 'pv_umbrella'];
    for (const r of RW) { const so = Math.sign(r.z) || 1, hw = r.width / 2, xa = Math.min(r.x0, r.x1) - 150, xb = Math.max(r.x0, r.x1) + 150;
      const exits = SG.filter((q) => Math.sign(q.z) === so).map((q) => q.x), inner = (lx, lz) => exits.some((x) => Math.abs(lx - x) < 38) || nearB(lx, lz, 26);
      for (const [side, rows] of [[so, [[8, 4, null, 0.1], [20, 5, null, 0.15], [30, 9, LOW, 0.07], [46, 8, MID, 0.05], [62, 9, TALL, 0.05], [82, 10, MID, 0.1], [106, 11, TALL, 0.12]]], [-so, [[8, 4, null, 0.12], [20, 5, null, 0.18], [30, 9, LOW, 0.07], [46, 9, MID, 0.06], [64, 10, TALL, 0.07], [86, 11, MID, 0.12]]]]) {
        for (const [dz, step, T, gap] of rows) for (let lx = xa; lx <= xb; lx += step) {
          const x0 = lx + (h2(lx, dz * side, 339) - 0.5) * step * 0.6, lz = r.z + side * (hw + dz + (h2(lx, dz * side, 340) - 0.5) * (T ? 7 : 5));
          if (vnoise(lx / 140, dz * side, 341) < gap || h2(lx, dz * side, 342) < 0.04 || nearB(x0, lz, T ? 14 : 8) || side !== so && inner(x0, lz)) continue;
          if (!T) { for (let k = 0; k < 2; k++) { const xk = x0 + (h2(x0, k, 346) - 0.5) * 4, zk = lz + side * h2(x0, k, 345) * 6; put(G[Math.floor(h2(xk, zk, 349) * G.length)], xk, zk, 0.95 + 0.25 * h2(xk, zk, 348), 350); } continue; }
          put(T[Math.floor(h2(x0, lz, 343) * T.length)], x0, lz, 0.92 + 0.18 * h2(lx, dz, 338), 344);
        }
      }
    }
    const CL = ['pv_plane', 'pv_umbrella', 'pv_olive', 'pv_holmoak', 'pv_aleppo'];
    for (const q of P) { if (h2(q.x, q.z, 320) > 0.3) continue; const n = 2 + Math.floor(h2(q.x, q.z, 321) * 4); // купы у построек
      for (let i = 0; i < n; i++) { const a = h2(q.x + i, q.z, 322) * 6.2832, d = 22 + h2(q.x, q.z + i, 323) * 30, lx = q.x + Math.cos(a) * d, lz = q.z + Math.sin(a) * d; if (Math.abs(lx) > FX || Math.abs(lz) > FZ || blocked(lx, lz, 0) || nearP(lx, lz, 14)) continue; put(CL[Math.floor(h2(lx, lz, 324) * CL.length)], lx, lz, 1, 325); } }
    for (let lx = -FX; lx < FX; lx += 34) for (let lz = -FZ; lz < FZ; lz += 34) { // гарига на траве - куртинами
      const x0 = lx + (h2(lx, lz, 330) - 0.5) * 30, z0 = lz + (h2(lx, lz, 331) - 0.5) * 30; if (h2(lx, lz, 332) > 0.55 * vnoise(lx / 160, lz / 160, 333)) continue; if (blocked(x0, z0, 10) || nearP(x0, z0, 16)) continue;
      put(G[Math.floor(h2(x0, z0, 334) * G.length)], x0, z0, 0.9, 335); }
  }).catch(() => {})));
  {
    // поля (класс 11) - ряды виноградника, лаванды и оливковых садов: генерируются вокруг камеры по ходу полёта (rowGen)
  }
  // ── геометрия и материалы ──
  const tex = new Map(); const texP = (name) => tex.get(name) || tex.set(name, ktxLoadUrl(`${base}${name}${sfx}.ktx2`).then((t) => { t.anisotropy = 4; return t; }).catch(() => null)).get(name);
  const mats = new Map();
  function mat(name, leaf) {
    let m = mats.get(name); if (m) return m;
    const U = { ...AU, map: { value: null }, uLeaf: { value: leaf ? 1 : 0 } };
    texP(name).then((t) => { U.map.value = t; m.needsUpdate = true; });
    m = new THREE.ShaderMaterial({ uniforms: U, defines: FLDEF, side: THREE.FrontSide, vertexShader: `
uniform sampler2D tSat; uniform float uHalf, uSat, uLeaf; uniform vec4 uWind; uniform vec3 uCam;
attribute vec4 aNrm, aCol; attribute vec4 aI;
varying vec2 vUv; varying vec3 vN, vAT, vAL, vSunC, vK, vW, vCN; varying float vAO, vDist, vDirt, vCH;
${ATMO_GLSL}
${CLOUD_GLSL}
void main() {
  vec3 base = instanceMatrix[3].xyz; float Hm = aI.z; // высота экземпляра, м
  vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
  // ветер: ствол клонится порывами (волны по лесу), ветка - своей фазой, край кроны дрожит; хвойные и кусты - через веса вершин
  vec2 wd = uWind.xy; float flex = aCol.r, g = aCol.g * 6.2832, ph = aI.y * 6.2832;
  float gst = 0.55 + 0.45 * sin(dot(base.xz, wd) / 70.0 - uWind.w * 1.6 + ph * 0.25) * (0.6 + 0.4 * sin(dot(base.xz, vec2(-wd.y, wd.x)) / 230.0 + uWind.w * 0.37));
  float bend = uWind.z * (0.025 + 0.06 * gst) * Hm * flex;
  wp.xz += wd * bend + vec2(cos(g), sin(g)) * (0.006 + 0.01 * uWind.z) * Hm * flex * sin(uWind.w * 1.9 + g + ph);
  wp.y -= bend * 0.2 * flex;
  wp += uLeaf * aCol.b * (0.015 + 0.06 * uWind.z) * sin(uWind.w * vec3(6.1, 7.3, 5.2) + g * 3.0 + position.yzx * 2.1); // дрожь - только у листвы (у коры B - маска грязи у основания)
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * aNrm.xyz); vUv = uv; vAO = aCol.a; vW = wp; vCN = normalize(wp - (base + vec3(0.0, Hm * 0.62, 0.0)) * vec3(1.0, 1.0, 1.0)); vCH = clamp((wp.y - base.y) / max(Hm, 0.5), 0.0, 1.0); /* нормаль и высота в кроне - объём кроны (цветокор 2026-12-01) */ vDirt = (1.0 - uLeaf) * aCol.b;
  vec2 sq = (base.xz + uHalf) / (2.0 * uHalf); sq = 1.0 - abs(mod(sq, 2.0) - 1.0); vec3 sc = pow(textureLod(tSat, sq, 1.0).rgb, vec3(2.2));
  vK = mix(vec3(1.0), clamp(pow(sc / vec3(0.08, 0.105, 0.05), vec3(0.6)), vec3(0.55), vec3(1.35)), uSat * uLeaf * 0.45) * (0.9 + 0.2 * aI.x); // листва - в тон местности на снимке, ±10 % по экземпляру
  vDist = distance(wp, uCam);
  atmoVert(wp, uCam, vAT, vAL); vSunC = sunAt(wp.y) * (1.0 - aI.w); /* тень облаков - одно число на дерево (update: cloudShadowJS), не поле 3×3 в каждой вершине: замер iPhone - вершины деревьев дороги */
#ifdef FL_CV
  vAT = vec3(1.0); vAL = vec3(0.0); vSunC = vec3(uSunI); vK = vec3(1.0);
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`, fragmentShader: `
uniform sampler2D map; uniform vec3 uSun, uAmb, uCam; uniform float uLeaf;
varying vec2 vUv; varying vec3 vN, vAT, vAL, vSunC, vK, vW, vCN; varying float vAO, vDist, vDirt, vCH;
void main() {
  vec4 a = texture2D(map, vUv);
#ifndef FL_ND
  if (uLeaf > 0.5) { vec2 ts = vUv * 1024.0; float ml = 0.5 * log2(max(max(dot(dFdx(ts), dFdx(ts)), dot(dFdy(ts), dFdy(ts))), 1.0)); if (a.a < mix(0.5, 0.28, clamp((ml - 1.5) / 4.0, 0.0, 1.0))) discard; } // вдали порог ниже - крона не «облезает» (мипы альфы)
#endif
  vec3 alb = pow(a.rgb, vec3(2.2)) * vK;
  alb *= mix(vec3(1.0), vec3(0.62, 0.55, 0.45), vDirt); /* грязь и пыль у основания ствола (маска сборщика) */
  if (uLeaf > 0.5) { float ll = dot(alb, vec3(0.3, 0.59, 0.11)); alb = mix(vec3(ll) * vec3(1.0, 1.0, 0.82), alb, 0.8) / (1.0 + 4.0 * ll); } /* тон листвы - как у леса и деревьев города (яркие сжаты, тёмные почти не тронуты): виноградник не «неоновый» */
  vec3 N = normalize(vN); if (uLeaf > 0.5 && !gl_FrontFacing) N = -N;
  /* объём кроны (Mark 2026-12-01: днём растительность «плоская и выжженная»): свет листвы - по нормали кроны как шара от её центра (листовые
     карточки смотрят куда попало - крона светилась одинаково), теневая сторона и низ кроны темнее, сверху - чуть больше неба */
  if (uLeaf > 0.5) N = normalize(mix(N, normalize(vCN), 0.7));
  float nl = max(dot(N, uSun), 0.0), sky = 0.55 + 0.45 * N.y;
  vec3 V = normalize(uCam - vW); float back = uLeaf * pow(max(dot(-V, uSun), 0.0), 4.0) * 0.6; // против солнца листва просвечивает
  float wrap = uLeaf > 0.5 ? 0.22 + 0.78 * smoothstep(-0.2, 1.0, dot(N, uSun)) : nl;
  vec3 lit = vSunC * (uLeaf > 0.5 ? wrap + back : nl) + uAmb * sky * (uLeaf > 0.5 ? 0.85 : 1.0);
  vec3 c = alb * lit * (0.35 + 0.65 * vAO) * (uLeaf > 0.5 ? 0.84 + 0.16 * vCH : 1.0);
  gl_FragColor = vec4(c * vAT + vAL, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
    mats.set(name, m); return m;
  }
  const bin = binBuf; const sets = [];
  for (const [key, K] of Object.entries(J.keys)) {
    const row = key in ROWS, list = inst.get(key) || []; if (!list.length && !row) continue; if (row) inst.set(key, list);
    const N = list.length / 6, Hm = (K.size ? K.size[1] : 10) - 0.5;
    K.lods.forEach((parts, lod) => {
      const cap = row ? LR.n[lod] : Math.min(N, L.n[lod] * (lod === 2 ? 3 : 2)); if (!cap) return; // ×2 - запас для земли аэродрома (update: gs)
      const meshes = parts.map((pt) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, pt.pos, pt.nv * 3), 3));
        g.setAttribute('aNrm', new THREE.BufferAttribute(new Int8Array(bin, pt.nrm, pt.nv * 4), 4, true));
        g.setAttribute('uv', pt.uvF ? new THREE.BufferAttribute(new Float32Array(bin, pt.uv, pt.nv * 2), 2) : new THREE.BufferAttribute(new Uint16Array(bin, pt.uv, pt.nv * 2), 2, true));
        g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(bin, pt.col, pt.nv * 4), 4, true));
        g.setIndex(new THREE.BufferAttribute(pt.i32 ? new Uint32Array(bin, pt.idx, pt.ni) : new Uint16Array(bin, pt.idx, pt.ni), 1));
        g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
        const m = new THREE.InstancedMesh(g, mat(pt.tex, pt.leaf), cap); m.name = key + ":" + lod; m.count = 0; m.frustumCulled = false; m.matrixAutoUpdate = false; group.add(m); return m;
      });
      sets.push({ key, lod, cap, meshes, list, N, Hm });
    });
  }
  // ── каждые 0,4 с: ближайшие экземпляры по уровням ──
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S3 = new THREE.Vector3();
  const byKey = new Map(); for (const s of sets) { (byKey.get(s.key) || byKey.set(s.key, []).get(s.key))[s.lod] = s; }
  // общий бюджет на все породы (кусты гариги - 0,4 дерева): ближние - подробнее; уровень заполнен - экземпляр уходит в следующий
  const KS = [...byKey.entries()].map(([key, ls]) => ({ key, ls, list: ls.find(Boolean).list, w: /garrigue/.test(key) ? 0.25 : 1, g: key in ROWS ? 1 : 0 }));
  // ряды на полях: поле - блок 220 × 220 м в осях площадки, тип блока по хешу (виноградник чаще всего - Кот-дю-Рон у Оранжа, Вар у Кюэра),
  // ряды вдоль или поперёк оси площадки с разбросом ±4°; отрезки 10 м, торцы стыкуются; только на пашне (класс 11), не у полос
  const FT = [['pv_vine_row', 0.38], ['pv_lavender_row', 0.07], ['pv_lavender_row_cut', 0.05], ['pv_orchard', 0.1]];
  let gx0 = 1e9, gz0 = 1e9;
  function rowGen(cx, cz) {
    gx0 = cx; gz0 = cz; const R = LR.d[2] + 60, out = {}; for (const kk of Object.keys(ROWS)) out[kk] = [];
    sites.forEach((s, si) => {
      const ca = Math.cos(s.a || 0), sa = Math.sin(s.a || 0), dx0 = cx - s.x, dz0 = cz - s.z, lu = dx0 * ca - dz0 * sa, lv = dx0 * sa + dz0 * ca;
      const HW = s.w / 2 + 1600, HD = s.d / 2 + 1600; if (Math.abs(lu) > HW + R || Math.abs(lv) > HD + R) return;
      for (let bu = Math.floor((lu - R) / 220); bu <= Math.floor((lu + R) / 220); bu++) for (let bv = Math.floor((lv - R) / 220); bv <= Math.floor((lv + R) / 220); bv++) {
        let r = h2(bu * 7 + si * 131, bv * 11, 21), key = null; for (const [kk, p] of FT) { if (r < p) { key = kk; break; } r -= p; } if (!key) continue;
        const uc = bu * 220 + 110, vc = bv * 220 + 110; if (Math.abs(uc) > HW || Math.abs(vc) > HD) continue;
        const ph = (h2(bu, bv, 22) < 0.5 ? 0 : Math.PI / 2) + (h2(bu, bv, 23) - 0.5) * 0.14, du = Math.cos(ph), dv = Math.sin(ph), sp = ROWS[key];
        const wx = du * ca + dv * sa, wz = -du * sa + dv * ca, rot = Math.atan2(-wz, wx), list = out[key];
        for (let o = -158; o <= 158; o += sp) for (let a = -155; a <= 155; a += 10) {
          const u = uc + du * a - dv * o, v = vc + dv * a + du * o; if (Math.abs(u - uc) > 110 || Math.abs(v - vc) > 110) continue;
          if (Math.abs(u) < s.w / 2 + 120 && Math.abs(v) < s.d / 2 + 120) continue;
          const x = s.x + u * ca + v * sa, z = s.z - u * sa + v * ca; if ((x - cx) * (x - cx) + (z - cz) * (z - cz) > R * R || cls(x, z) !== 11 || (occ && occ.has(okey(x, z)))) continue;
          const y = H(x, z); if (y < 0.3) continue; list.push(x, y, z, rot, 1, h2(x, z, 24));
        }
      }
    });
    for (const K of KS) if (K.g === 1) K.list = out[K.key];
  }

  // тени деревьев на земле (цветокор 2026-12-01: «плоско и выжженно» - деревья висели над землёй без тени): мягкое пятно под кроной, сдвинутое
  // от солнца на высоту кроны и вытянутое при низком солнце; трафарет - пятна рощи и тени домов не темнеют дважды. До 450 м на телефоне и 800 м на ПК (пятно дешёвое)
  const BCAP = phone ? 400 : 1500, bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
  const blob = new THREE.InstancedMesh(bg, new THREE.ShaderMaterial({ uniforms: { uSun: AU.uSun, uOvc: AU.uOvc, uCam: AU.uCam }, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60,
    stencilWrite: true, stencilRef: 8, stencilFuncMask: 8, stencilWriteMask: 8, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, /* бит 8: земля пишет 1, вода 2 (terrain.js) */ vertexShader: `
uniform vec3 uSun, uCam; varying vec2 vQ; varying float vA;
void main() {
  vec3 b = instanceMatrix[3].xyz; float R = length(instanceMatrix[0].xyz), Hm = length(instanceMatrix[1].xyz);
  vec3 L = normalize(uSun); float ly = max(L.y, 0.2); vec2 d = length(L.xz) > 1e-3 ? -normalize(L.xz) : vec2(1.0, 0.0), n = vec2(-d.y, d.x);
  float st = min(1.0 + 0.7 * (1.0 / ly - 1.0), 2.6); vQ = position.xz * 2.0;
  vec2 c = b.xz + d * (length(L.xz) / ly) * Hm * 0.55, w = c + (d * position.x * st + n * position.z) * R * 2.0;
  vec3 wp = vec3(w.x, b.y + 0.3, w.y);
  vA = smoothstep(0.03, 0.2, L.y) * (1.0 - smoothstep(450.0, 800.0, distance(uCam, wp)));
  float dc = distance(uCam, wp); wp += (uCam - wp) / max(dc, 1.0) * min(0.6 + 0.012 * dc, 6.0); /* к камере: сетка земли вдали упрощена и бывает выше точной высоты - тень не тонет */
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`, fragmentShader: `
uniform float uOvc; varying vec2 vQ; varying float vA;
void main() { float r = length(vQ); if (r > 1.0) discard; gl_FragColor = vec4(0.04, 0.05, 0.04, 0.5 * vA * (1.0 - 0.8 * uOvc) * (1.0 - smoothstep(0.5, 1.0, r))); }` }), BCAP);
  blob.count = 0; blob.frustumCulled = false; blob.renderOrder = 0.32; group.add(blob); let bn = 0; const BM = new THREE.Matrix4(), BS = new THREE.Vector3(), BQ = new THREE.Quaternion();
  // на земле аэродрома (лес, дома и поля за периметром не рисуются): ПК - вдвое больше деревьев и дальше; телефон - только простых дальних (×2 всех уровней
  // стоило ~9 мс - телефон упирается в вершины), ближние - как в полёте; ?gmk= - множитель для замеров
  const GMK = +(DQ.get('gmk') || (phone ? 1.6 : 2)), LGS = phone ? { n: [L.n[0], L.n[1], Math.round(L.n[2] * 2.6 * GMK / 2)], d: [L.d[0], L.d[1], L.d[2] * 1.7] } : { n: L.n.map((v) => Math.round(v * GMK)), d: [L.d[0], L.d[1], L.d[2] * (GMK > 1 ? 1.6 : 1)] };
  let t0 = -1, cnt = 0; const near = [], ord = [];
  // gs - площадка, на земле которой стоит камера (stand.js gndSite): рисуется только то, что внутри ограды (+60 м - внешний ряд у ограды);
  // за полосой деревьев периметра остального не видно (Mark 2026-12-01)
  let gs0 = null; const outG = (gs, x, z) => { const dx = x - gs.x, dz = z - gs.z, ca = Math.cos(gs.a || 0), sa = Math.sin(gs.a || 0); return Math.abs(dx * ca - dz * sa) > gs.w / 2 + 60 || Math.abs(dx * sa + dz * ca) > gs.d / 2 + 60; };
  function update(cam, t, gs = null, nearA = false) {
    if (gs !== gs0) { gs0 = gs; t0 = -1; }
    if (t0 >= 0 && t - t0 < 0.4) return; t0 = t; cnt = 0;
    const cx = cam.position.x, cz = cam.position.z, cy = cam.position.y; near.length = 0; ord.length = 0;
    if (Math.hypot(cx - gx0, cz - gz0) > 120) rowGen(cx, cz); const LG = [gs || nearA ? LGS : L, LR], DG = [(LG[0].d[2]) ** 2, LR.d[2] * LR.d[2]]; // на земле аэродрома - вдвое больше деревьев и дальше: лес, дома и поля за периметром не рисуются
    KS.forEach((K, ki) => { if (gs && K.g) return; const l = K.list, N = l.length / 6; for (let i = 0; i < N; i++) { const dx = l[i * 6] - cx, dz = l[i * 6 + 2] - cz, dy = l[i * 6 + 1] - cy, d2 = dx * dx + dz * dz + dy * dy; if (d2 < DG[K.g] && !(gs && outG(gs, l[i * 6], l[i * 6 + 2]))) { ord.push(near.length); near.push(d2, ki, i); } } });
    ord.sort((a, b) => near[a] - near[b]);
    const used = [[0, 0, 0], [0, 0, 0]]; for (const K of KS) K.fill = [0, 0, 0]; bn = 0;
    for (const j of ord) {
      const d = Math.sqrt(near[j]), K = KS[near[j + 1]], i = near[j + 2], ls = K.ls, l = K.list, LL = LG[K.g], U = used[K.g]; let lod = Math.max(LODMIN, d < LL.d[0] ? 0 : d < LL.d[1] ? 1 : 2);
      while (lod < 3 && (!ls[lod] || U[lod] + K.w > LL.n[lod] || K.fill[lod] >= ls[lod].cap)) lod++; if (lod > 2) continue;
      U[lod] += K.w; const s = ls[lod], k = K.fill[lod]++, sc = l[i * 6 + 4];
      M4.compose(P.set(l[i * 6], l[i * 6 + 1], l[i * 6 + 2]), Q.setFromAxisAngle(Y, l[i * 6 + 3]), S3.setScalar(sc)); const csh = cloudShadowJS(AU, l[i * 6], l[i * 6 + 1] + s.Hm * sc * 0.5, l[i * 6 + 2]);
      for (const m of s.meshes) { m.setMatrixAt(k, M4); const a = m.geometry.attributes.aI.array; a[k * 4] = l[i * 6 + 5]; a[k * 4 + 1] = l[i * 6 + 5]; a[k * 4 + 2] = s.Hm * sc; a[k * 4 + 3] = csh; }
      if (d < (phone ? 450 : 800) && K.g === 0 && bn < BCAP) { const Hh = s.Hm * sc, R = Hh * (/garrigue/.test(K.key) ? 0.5 : /cypress/.test(K.key) ? 0.2 : 0.38); BM.compose(P, BQ, BS.set(R, Hh, R)); blob.setMatrixAt(bn++, BM); } /* тень под кроной */
    }
    blob.count = bn; blob.instanceMatrix.needsUpdate = true;
    for (const K of KS) K.ls.forEach((s, lod) => { if (!s) return; const fl = K.fill[lod]; for (const m of s.meshes) { const pf = m.count; m.count = fl; if (!fl && !pf) continue; m.instanceMatrix.updateRange.count = Math.max(fl, 1) * 16; m.instanceMatrix.needsUpdate = true; const aI = m.geometry.attributes.aI; aI.updateRange.count = Math.max(fl, 1) * 4; aI.needsUpdate = true; } cnt += fl; }); /* в видеокарту - только занятая часть, пустые наборы - без заливки */
  }
  const total = [...inst.values()].reduce((s, l) => s + l.length / 6, 0);
  return { group, update, get count() { return cnt; }, total };
}
