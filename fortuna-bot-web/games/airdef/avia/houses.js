// «Авиа бой»: дома Прованса вокруг аэродромов - свои модели сборщика «Прованс - дома и растительность» (упаковка tools/avia/houses-pack.js
// → avia/flora/ph.bin, ph.json, house_c.ktx2). Расстановка - по реальной застройке (ESA WorldCover, класс 9) и полям:
//  - деревня: кварталы 300 м, улицы через 25 м вдоль или поперёк оси площадки, дома стена к стене фасадом к улице, два ряда спина к спине
//    (pv_village_2/3/4, узкие и широкие вперемешку, проулки), на главных улицах - платаны аллеей; в части кварталов - церковь, винный кооператив;
//  - окраины застройки - виллы с бассейнами (участки ~30 м) и пиниями; плотная середина - редкие дома 1970-х (pv_hlm);
//  - поля - масы одиночно (кипарисы парой у ворот, каменный сарай, сельский ангар), изредка бастида с аллеей платанов.
// Деревья у домов возвращаются в flora.js (extra), занятые клетки (occ) - чтобы лес и ряды на дома не наезжали.
// Штукатурка и ставни - перекраска по палитре экземпляра (паспорт сборщика), кровля ×0,9-1,1. Свет - как у леса: солнце, небо, тень облаков,
// воздушная перспектива. Уровни LOD0 / 1 / 2 - ближайшие дома с бюджетом по пресету графики.
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261212a';
import { CLOUD_GLSL, cloudShadowJS } from './clouds.js?v=20261212a';
import { ktxLoadUrl } from '../ktx.js?v=20261212a';
import { assetsBase } from '../offline.js?v=20261212a';

const vnz = (x, z) => { const i = Math.floor(x / 90), j = Math.floor(z / 90), u = x / 90 - i, v = z / 90 - j, f = (a, b) => h2(a * 90, b * 90, 7); return (f(i, j) * (1 - u) + f(i + 1, j) * u) * (1 - v) + (f(i, j + 1) * (1 - u) + f(i + 1, j + 1) * u) * v; };
const h2 = (x, z, s) => { let h = (Math.round(x * 1.3) * 374761393 + Math.round(z * 1.3) * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const LIMH = (k, phone) => ({ n: [Math.round((phone ? 8 : 120) * k), Math.round((phone ? 50 : 600) * k), Math.round((phone ? 200 : 2200) * k)], d: phone ? [150, 700, 2000] : [350, 1500, 4000] });
const ST9 = 9; // экземпляр: x, y, z, поворот, штукатурка, ставни, масштаб x, y, z
const PH_V = '20261207a'; // версия упаковки домов (tools/avia/houses-pack.js): поднять после перепаковки, иначе браузер и хранилище отдадут старые ph.bin / house_c
export const OC = 10, okey = (x, z) => Math.floor(x / OC) * 100003 + Math.floor(z / OC);

// place(add) - свои экземпляры вместо расстановки по площадкам (карта river основной игры: дома Прованса на контурах IGN): add(key, x, y, z, rot, sx, sy, sz);
// lim - свой бюджет { n: [LOD0, 1, 2], d: [м] }; reach - докуда в этот раз хватило бюджета (дальше - коробки игры)
export async function createHouses({ AU, W, cU8, H, sites, phone = false, k = 1, base = assetsBase() + 'avia/flora/', place = null, lim = null, bright = 1, snow = 0 }) { // snow 0…1 - снег на том, что смотрит вверх (north-render.js: «Северный рубеж»; 0 - шейдер прежний)
  const group = new THREE.Group(); group.name = 'houses'; const occ = new Set(), trees = {};
  const empty = { group, update() {}, occ, trees, count: 0 };
  if (!(k > 0)) return empty;
  const [J, bin] = await Promise.all([fetch(base + 'ph.json?v=' + PH_V).then((r) => r.json()), fetch(base + 'ph.bin?v=' + PH_V).then((r) => r.arrayBuffer())]);
  const L = lim || LIMH(k, phone), n = W.n, st = 2 * W.half / (n - 1);
  const cls = (x, z) => { const i = Math.round((x + W.half) / st), j = Math.round((z + W.half) / st); return i < 0 || j < 0 || i >= n || j >= n ? 0 : cU8[j * n + i]; };
  const edge = (x, z) => cls(x + st, z) !== 9 || cls(x - st, z) !== 9 || cls(x, z + st) !== 9 || cls(x, z - st) !== 9;
  const core = (x, z) => { let c = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) if (cls(x + a * st, z + b * st) === 9) c++; return c >= 8; };
  const inst = new Map(); for (const key of Object.keys(J.keys)) inst.set(key, []);
  const WALL = Object.values(J.palette.штукатурка), SHUT = Object.values(J.palette.ставни);
  const free = (x, z) => !occ.has(okey(x, z)); const mark = (x, z, r) => { for (let a = -r; a <= r; a += OC) for (let b = -r; b <= r; b += OC) occ.add(okey(x + a, z + b)); };
  const tree = (key, x, z, rot, sc) => { const y = H(x, z); if (y < 0.3) return; (trees[key] || (trees[key] = [])).push(x, y, z, rot, sc, h2(x, z, 91)); };
  const CARS = [[0.92, 0.92, 0.9], [0.5, 0.52, 0.54], [0.12, 0.16, 0.3], [0.55, 0.08, 0.07], [0.68, 0.7, 0.72]]; // кузова: белый, серый, тёмно-синий, красный, серебристый (паспорт)
  const put = (key, x, z, rot, s0, recolor = true) => { const y = Math.min(H(x, z), H(x + Math.sin(rot) * 6, z + Math.cos(rot) * 6)); if (y < 0.3) return false;
    const car = /car/.test(key); inst.get(key).push(x, y, z, rot, car ? Math.floor(h2(x, z, s0) * CARS.length) : recolor ? Math.floor(h2(x, z, s0) * WALL.length) : -1, Math.floor(h2(x, z, s0 + 1) * SHUT.length), 1, 1, 1); return true; };
  const wires = []; // провода ЛЭП: отрезки [x1, y1, z1, x2, y2, z2]
  const VK = [['pv_village_2n', 5.2, 22], ['pv_village_2w', 7.6, 22], ['pv_village_3n', 5.2, 22], ['pv_village_3w', 7.6, 18], ['pv_village_4n', 5.2, 8], ['pv_village_4w', 7.6, 8]];
  const pickV = (r) => { let x = r * 100; for (const v of VK) { if ((x -= v[2]) <= 0) return v; } return VK[0]; };
  sites.forEach((s, si) => {
    const ca = Math.cos(s.a || 0), sa = Math.sin(s.a || 0), HW = s.w / 2 + 1600, HD = s.d / 2 + 1600;
    const W2 = (u, v) => [s.x + u * ca + v * sa, s.z - u * sa + v * ca]; // оси площадки → мир
    const nearPad = (u, v, m) => Math.abs(u) < s.w / 2 + m && Math.abs(v) < s.d / 2 + m;
    // ── деревни: кварталы 300 м ──
    for (let bu = Math.floor(-HW / 300); bu <= Math.floor(HW / 300); bu++) for (let bv = Math.floor(-HD / 300); bv <= Math.floor(HD / 300); bv++) {
      const uc = bu * 300 + 150, vc = bv * 300 + 150; let built = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const [x, z] = W2(uc + a * 100, vc + b * 100); if (cls(x, z) === 9) built++; }
      if (!built) continue;
      const ph = (h2(bu + si * 17, bv, 31) < 0.5 ? 0 : Math.PI / 2) + (h2(bu, bv, 32) - 0.5) * 0.12, eu = [Math.cos(ph), Math.sin(ph)], ev = [-Math.sin(ph), Math.cos(ph)];
      const P2 = (a, b) => W2(uc + eu[0] * a + ev[0] * b, vc + eu[1] * a + ev[1] * b), D2 = (dx, dz) => [dx * ca + dz * sa, -dx * sa + dz * ca];
      const evW = D2(ev[0], ev[1]), rotA = Math.atan2(evW[0], evW[1]); // дом стороны «A» (выше улицы): +Z модели → +ev
      // церковь в середине части кварталов, винный кооператив - на краю
      const [cx, cz] = P2(0, 12.5); if (built >= 4 && h2(bu, bv, 33) < 0.45 && cls(cx, cz) === 9 && !nearPad(uc, vc, 250)) { if (put('pv_church', cx, cz, rotA + Math.PI, 34)) mark(cx, cz + 0, 22); }
      { const [kx, kz] = P2(130, 12.5); if (built >= 3 && h2(bu, bv, 35) < 0.3 && cls(kx, kz) === 9 && free(kx, kz)) { if (put('pv_cave', kx, kz, rotA + Math.PI, 36)) mark(kx, kz, 25); } }
      { const [wx, wz] = P2(-135, -137.5); if (built >= 5 && h2(bu, bv, 85) < 0.3 && cls(wx, wz) === 9 && free(wx, wz)) { if (put('pv_kit_watertower', wx, wz, h2(wx, wz, 86) * 6.28, 87, false)) mark(wx, wz, 12); } } // водонапорная башня на краю квартала
      for (let vs = -150 + 12.5; vs < 150; vs += 25) {
        const main = h2(bu * 13 + vs, bv, 37) < 0.3; // главная улица - платаны аллеей
        for (const side of [1, -1]) {
          let a = -150; while (a < 150) {
            const [w0, ww] = [pickV(h2(bu * 31 + a, bv * 7 + vs + side, 38)), 0]; const w = w0[1] + ww;
            const [ox, oz] = P2(a + w / 2, vs + side * 3.5), [fx, fz] = P2(a + w / 2, vs + side * 8);
            const [lu, lv] = [uc + eu[0] * (a + w / 2) + ev[0] * (vs + side * 8), vc + eu[1] * (a + w / 2) + ev[1] * (vs + side * 8)];
            if (Math.abs(lu) < HW && Math.abs(lv) < HD && !nearPad(lu, lv, 200) && cls(fx, fz) === 9 && !edge(fx, fz) && free(fx, fz) && free(ox, oz) && vnz(fx, fz) > 0.3) { // vnz - сады и пустыри внутри застройки
              if (core(fx, fz) && h2(fx, fz, 39) < 0.02) { if (put(h2(fx, fz, 40) < 0.5 ? 'pv_hlm' : 'pv_hlm_b', ox, oz, side > 0 ? rotA : rotA + Math.PI, 41)) mark(fx, fz, 20); a += 30; continue; }
              put(w0[0], ox, oz, side > 0 ? rotA : rotA + Math.PI, 42); mark(fx, fz, 0);
            }
            a += w; if (h2(a, vs + side, 43) < 0.16) a += 4 + 9 * h2(a, vs, 44); // проулок / двор
          }
          { const euW = D2(eu[0], eu[1]), rc = Math.atan2(-euW[1], euW[0]); for (let a = -140; a < 145; a += 13) { if (h2(a * 3 + bu, vs + side * 5 + bv, 81) > 0.28) continue; const [qx, qz] = P2(a, vs + side * (main ? 1.2 : 2.3)); if (cls(qx, qz) === 9 && free(qx, qz)) put(['pv_kit_car_a', 'pv_kit_car_b', 'pv_kit_car_c'][Math.floor(h2(qx, qz, 82) * 3)], qx, qz, rc + (h2(qx, qz, 83) < 0.5 ? 0 : Math.PI), 84); } } // машины у тротуара
          if (main) for (let a = -145; a < 150; a += 9) { const [tx, tz] = P2(a, vs + side * 2.4); if (cls(tx, tz) === 9 && free(tx, tz)) tree(h2(tx, tz, 45) < 0.7 ? 'pv_plane' : 'pv_plane_b', tx, tz, h2(tx, tz, 46) * 6.28, 0.85 + 0.3 * h2(tx, tz, 47)); }
        }
      }
    }
    // ── окраины застройки: виллы (по клеткам карты 62,5 м, по два участка) ──
    for (let gz = s.z - HW - HD; gz < s.z + HW + HD; gz += st) for (let gx = s.x - HW - HD; gx < s.x + HW + HD; gx += st) {
      const dx = gx - s.x, dz = gz - s.z, lu = dx * ca - dz * sa, lv = dx * sa + dz * ca; if (Math.abs(lu) > HW || Math.abs(lv) > HD || nearPad(lu, lv, 250)) continue;
      if (cls(gx, gz) !== 9 || !edge(gx, gz)) continue;
      for (const [ou, ov] of [[-15, -15], [15, 15]]) {
        const [x, z] = [gx + ou * ca + ov * sa, gz - ou * sa + ov * ca]; if (!free(x, z) || h2(x, z, 50) < 0.25) continue;
        const rot = (s.a || 0) + Math.floor(h2(x, z, 51) * 4) * Math.PI / 2, key = ['pv_villa_a', 'pv_villa_b', 'pv_villa_c'][Math.floor(h2(x, z, 52) * 3)];
        if (put(key, x, z, rot, 53)) { mark(x, z, 15); const sr = Math.sin(rot), cr = Math.cos(rot); for (const bx of [-11, 11]) if (h2(x + bx, z, 54) < 0.55) tree('pv_umbrella', x + bx * cr + 24 * sr, z - bx * sr + 24 * cr, h2(x, z, 55) * 6.28, 0.9 + 0.2 * h2(x, z, 56)); }
      }
    }
    // ── поля: масы (сетка 450 м), бастиды (700 м) ──
    for (const [grid, p, kind] of [[450, 0.45, 'mas'], [700, 0.08, 'bastide']]) for (let lu = -HW; lu < HW; lu += grid) for (let lv = -HD; lv < HD; lv += grid) {
      const u = lu + (h2(lu, lv, 60 + grid) - 0.5) * grid * 0.6, v = lv + (h2(lu, lv, 61 + grid) - 0.5) * grid * 0.6; if (h2(lu, lv, 62 + grid) > p || nearPad(u, v, 300)) continue;
      const [x, z] = W2(u, v), c = cls(x, z); if ((c !== 11 && c !== 3) || !free(x, z)) continue;
      let town = false; for (const [a, b] of [[120, 0], [-120, 0], [0, 120], [0, -120]]) if (cls(x + a, z + b) === 9) town = true; if (town) continue;
      const rot = (s.a || 0) + Math.floor(h2(x, z, 63) * 4) * Math.PI / 2, sr = Math.sin(rot), cr = Math.cos(rot), L2 = (a, b) => [x + a * cr + b * sr, z - a * sr + b * cr];
      if (kind === 'mas') {
        if (!put(h2(x, z, 64) < 0.5 ? 'pv_mas_a' : 'pv_mas_b', x, z, rot, 65)) continue; mark(x, z, 35);
        for (const a of [-4.5, 4.5]) { const [tx, tz] = L2(a, -2); tree('pv_cypress', tx, tz, h2(tx, tz, 66) * 6.28, 0.9 + 0.25 * h2(tx, tz, 67)); } // кипарисы парой у ворот
        if (h2(x, z, 68) < 0.7) { const [sx, sz] = L2(20, 12); put('pv_shed_b', sx, sz, rot, 69); }
        if (h2(x, z, 70) < 0.4) { const [sx, sz] = L2(-30, 18); put('pv_shed', sx, sz, rot + Math.PI / 2, 71); mark(sx, sz, 15); }
        if (h2(x, z, 72) < 0.6) { const [ox, oz] = L2(-14, 26); tree('pv_olive', ox, oz, h2(ox, oz, 73) * 6.28, 1); }
      } else {
        if (!put('pv_bastide', x, z, rot, 74)) continue; mark(x, z, 40);
        for (let b = -12; b > -90; b -= 9) for (const a of [-5, 5]) { const [tx, tz] = L2(a, b); tree('pv_plane', tx, tz, h2(tx, tz, 75) * 6.28, 0.9 + 0.2 * h2(tx, tz, 76)); } // аллея платанов к воротам
      }
    }
    // рулоны сена на полях (сетка 250 м), машина у маса не нужна - у масов свой двор
    for (let lu = -HW; lu < HW; lu += 250) for (let lv = -HD; lv < HD; lv += 250) {
      if (h2(lu + si, lv, 88) > 0.22 || nearPad(lu, lv, 250)) continue; const [x, z] = W2(lu + (h2(lu, lv, 89) - 0.5) * 150, lv + (h2(lu, lv, 90) - 0.5) * 150);
      if (cls(x, z) === 11 && free(x, z)) { put('pv_kit_bales', x, z, h2(x, z, 91) * 6.28, 92, false); mark(x, z, 8); }
    }
    // ЛЭП 63 кВ: прямая вдоль полосы в ~1 км сбоку, опоры через 320 м, провода с провисом (4 провода: ±4,2 м на 16 м, ±3,4 м на 19 м)
    { const side = h2(si, 0, 93) < 0.5 ? 1 : -1, vL = side * (s.d / 2 + 950), perp = [sa, ca], rp = Math.atan2(-ca, sa); let prev = null;
      for (let u = -HW + 100; u < HW; u += 320) { const [x, z] = W2(u, vL); const c = cls(x, z), y = H(x, z); if (c <= 1 || y < 0.3 || !free(x, z)) { prev = null; continue; }
        put('pv_kit_pylon', x, z, rp, 94, false); mark(x, z, 6); const pts = [[4.2, 16], [-4.2, 16], [3.4, 19], [-3.4, 19]].map(([o, h]) => [x + perp[0] * o, y + h, z + perp[1] * o]);
        if (prev) for (let w = 0; w < 4; w++) { const A = prev[w], B = pts[w], L2 = Math.hypot(B[0] - A[0], B[2] - A[2]); let q = A; for (let k = 1; k <= 10; k++) { const t = k / 10, sg = 4 * t * (1 - t) * L2 * 0.02, r = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - sg, A[2] + (B[2] - A[2]) * t]; wires.push(...q, ...r); q = r; } }
        prev = pts; } }
  });
  if (place) place((key, x, y, z, rot, sx, sy, sz) => { const l = inst.get(key); if (l) l.push(x, y, z, rot, Math.floor(h2(x, z, 42) * WALL.length), Math.floor(h2(x, z, 43) * SHUT.length), sx, sy, sz); });
  for (const [k, l] of inst) inst.set(k, Float32Array.from(l)); // список собран - в Float32Array: обычный массив чисел держал по 8 байт на число с запасом роста (Mark 2026-12-12: память iPhone; «Речной узел» - ~16 МБ)
  if (wires.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2b2c2e, transparent: true, opacity: 0.85 })); ln.frustumCulled = true; group.add(ln); }
  // ── геометрия, материал ──
  const texK = { value: null }; if (Object.values(J.keys).some((K) => K.mat === 'kit')) ktxLoadUrl(`${base}kit_c${phone ? '_lo' : ''}.ktx2`).then((t) => { t.anisotropy = 4; texK.value = t; }).catch(() => {}); // нет деталей kit (Бретань, flora-bz) - не грузим, иначе 404
  const tex = { value: null }; ktxLoadUrl(`${base}house_c${phone ? '_lo' : ''}.ktx2?v=${PH_V}`).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; tex.value = t; }).catch(() => {});
  // смена уровней - точками по полосе (как коробки и модели города, city-render.js FD_N): уровень i виден на [D(i-1), D(i)], на полосе bw за
  // границей уходящий и приходящий дополняют друг друга одним и тем же узором; дальше бюджета - коробка игры (setFade: та же полоса и узор)
  const BW = L.d.map((d) => d * 0.15), FADE = { uFT: { value: 0 }, uFW: { value: 1 }, uFP: { value: new THREE.Vector3() }, uLT: { value: 0 } };
  const mkMat = (kit, lod) => new THREE.ShaderMaterial({ defines: { KIT: kit ? 1 : 0 }, side: kit ? THREE.DoubleSide : THREE.FrontSide, uniforms: { ...AU, ...FADE,
    uBwI: { value: lod > 0 ? BW[lod - 1] : 1 }, uBwO: { value: lod < 2 ? BW[lod] : 1 }, map: kit ? texK : tex, uWall: { value: (kit ? [...CARS, ...WALL.slice(0, 1)] : WALL).map((c) => new THREE.Vector3(...c)) }, uShut: { value: SHUT.map((c) => new THREE.Vector3(...c)) }, uBK: { value: bright } }, vertexShader: `
uniform vec3 uCam; uniform vec3 uWall[${kit ? CARS.length + 1 : WALL.length}], uShut[${SHUT.length}];
attribute vec4 aNrm, aCol; attribute float aPart; attribute vec4 aI; attribute vec2 aB; /* aB - полоса экземпляра на этом уровне: [от, до] (−1 / 1e9 - без полосы) */
uniform float uBwI, uBwO, uFT, uFW, uLT; uniform vec3 uFP;
varying vec2 vUv; varying vec3 vN, vAT, vAL, vSunC, vTint; varying float vDirt, vRoof, vIn, vOut, vBx, vHo;${snow > 0 ? ' varying vec3 vWs;' : ''}
${ATMO_GLSL}
${CLOUD_GLSL}
void main() {
  vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * aNrm.xyz); vUv = uv;${snow > 0 ? ' vWs = wp;' : ''}
  vRoof = aPart > 2.5 ? 1.0 : 0.0; vDirt = aCol.a < 0.999 ? aCol.a : 0.0; /* COLOR_0.A - грязь у основания (1 у земли → 0 на 0,7 м); старые файлы - A = 1 везде */
  vTint = aCol.rgb * (aPart < 0.5 ? vec3(1.0) : aPart < 1.5 ? (aI.x < -0.5 ? vec3(1.0) : uWall[int(aI.x + 0.5)]) : aPart < 2.5 ? uShut[int(aI.y + 0.5)] : vec3(0.9 + 0.2 * aI.z)); // штукатурка и ставни - по палитре экземпляра
  atmoVert(wp, uCam, vAT, vAL); vSunC = sunAt(wp.y) * (1.0 - aI.w); /* тень облаков - одно число на дом (update: cloudShadowJS) */
  vec3 ip = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float di = distance(ip, uCam); vHo = wp.y - ip.y;
  { float f = aB.x < 0.0 ? 1.0 : clamp((uLT - aB.x) / 0.45, 0.0, 1.0); vIn = aB.y > 0.0 ? f : 1.0; vOut = aB.y < 0.0 ? f : 0.0; } /* смена уровня - по времени, 0,45 с (Mark 2026-12-07: дома вдали «какими-то переходами»): aB = (начало, +1 проступает / −1 тает), −1 - без смены; полоса по расстоянию держала дома полупрозрачными, пока камера в ней */
  vBx = uFT > 0.0 ? clamp((distance(ip.xz, uFP.xz) - uFT + uFW) / uFW, 0.0, 1.0) : 0.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`, fragmentShader: `
uniform sampler2D map; uniform vec3 uSun, uAmb; uniform float uBK; varying float vIn, vOut, vBx; /* uBK - яркость под экспозицию основной игры (карта river) */
varying vec2 vUv; varying vec3 vN, vAT, vAL, vSunC, vTint; varying float vDirt, vRoof, vHo;${snow > 0 ? ' varying vec3 vWs;' : ''}
void main() {
  { float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (n >= vIn || n < vOut || n < vBx) discard; } /* смена уровней и с коробкой - точками */
  vec4 tx = texture2D(map, vUv);
  #if KIT
  if (tx.a < 0.5) discard; /* сетка-рабица, решётки - альфой */
  #endif
  vec3 alb = pow(tx.rgb, vec3(2.2)) * vTint, N = normalize(vN); if (!gl_FrontFacing) N = -N;
  alb *= mix(vec3(1.0), vec3(0.6, 0.54, 0.44), vDirt * 0.8); /* брызги и пыль у цоколя - переход в землю */
  /* цветокор (Mark 2026-12-01: днём дома «плоские и выжженные»): штукатурка и черепица на солнце не в белое - альбедо ниже, черепица -
     чуть приглушённее и темнее (терракота на фото Прованса - не кислотно-оранжевая); тень - заметно темнее света (было почти поровну) */
  float lum = dot(alb, vec3(0.299, 0.587, 0.114)); alb = mix(vec3(lum), alb, mix(1.0, 0.8, vRoof)) * mix(0.86, 0.8, vRoof);${snow > 0 ? '' : `
  alb *= mix(1.0, min(1.0, 0.3 / max(dot(alb, vec3(0.299, 0.587, 0.114)), 1e-3)), vRoof); /* светлый профнастил сараев и цехов - не белее 0,3: вдали на закате он вспыхивал белыми штрихами (Mark 2026-12-07) */`}${snow > 0 ? `
  alb = mix(vec3(dot(alb, vec3(0.299, 0.587, 0.114))), alb, 0.5); /* зима: штукатурка и черепица приглушённее (холодный свет, снег вокруг) - охра кварталов издали не желтела пятном */
  alb = mix(alb, vec3(0.95, 1.0, 1.1), ${snow.toFixed(2)} * max(max(smoothstep(0.45, 0.75, N.y), vRoof * 0.9), smoothstep(0.5, 0.8, abs(normalize(cross(dFdx(vWs), dFdy(vWs))).y)))); /* снег на скатах и козырьках (ярче и холоднее альбедо снега: дома темнее земли под экспозицию uBK, белое на них выходило кремовым); vRoof - вся черепица, нормаль грани по самой геометрии - у дальних уровней нормали атрибута грубые (кварталы издали желтели) */` : ''}
  vec3 c = alb * (vSunC * max(dot(N, uSun), 0.0) * 1.08 + uAmb * (0.3 + 0.3 * N.y) * mix(0.5, 1.0, smoothstep(0.0, 2.2, vHo)) /* низ стены видит меньше неба: дом стоит на земле */ + vSunC * max(uSun.y, 0.0) * ${snow > 0 ? 'vec3(0.74, 0.77, 0.82) * 0.45' : 'vec3(0.3, 0.26, 0.2) * 0.26'} * (1.0 - N.y)); /* + отражённый свет от сухой земли на стены (тень не синеет); зимой (snow) - от снега: холоднее и сильнее */
  gl_FragColor = vec4(c * uBK * vAT + vAL, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
  const MAT = [0, 1, 2].map((l) => mkMat(false, l)), MATK = [0, 1, 2].map((l) => mkMat(true, l));
  // тени домов и мелочей на землю (как в больших играх без карт теней на дальних объектах): та же геометрия, сплющенная на уровень основания
  // по направлению солнца; трафарет - каждый пиксель земли темнеет один раз; сила - от солнца (под облачностью и низким солнцем - слабее)
  const shMat = new THREE.ShaderMaterial({ uniforms: { uSun: AU.uSun, uOvc: AU.uOvc, uCam: AU.uCam }, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60,
    stencilWrite: true, stencilRef: 8, stencilFuncMask: 8, stencilWriteMask: 8, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, /* бит 8: земля пишет 1, вода 2 (terrain.js) */ vertexShader: `
uniform vec3 uSun, uCam; varying float vA;
void main() {
  vec4 o = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
  vec3 L = normalize(uSun); float ly = max(L.y, 0.18), h = max(wp.y - o.y, 0.0);
  wp.xz -= L.xz / ly * h; wp.y = o.y + 0.3; /* основание дома бывает чуть ниже сетки земли - тень приподнята */
  vA = smoothstep(0.02, 0.2, L.y) * (1.0 - smoothstep(600.0, 1100.0, distance(uCam, wp)));
  float dc = distance(uCam, wp); wp += (uCam - wp) / max(dc, 1.0) * min(0.6 + 0.012 * dc, 6.0); /* к камере: сетка земли вдали упрощена и бывает выше точной высоты - тень не тонет */
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`, fragmentShader: `
uniform float uOvc; varying float vA;
void main() { gl_FragColor = vec4(0.05, 0.05, 0.06, 0.5 * vA * (1.0 - 0.8 * uOvc)); }` });
  const KS = [];
  for (const [key, K] of Object.entries(J.keys)) {
    const list = inst.get(key); if (!list.length) continue; const N = list.length / ST9, ls = [];
    K.lods.forEach((pt, lod) => { if (!pt) return; const cap = Math.min(N, L.n[lod]); if (!cap) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, pt.pos, pt.nv * 3), 3));
      g.setAttribute('aNrm', new THREE.BufferAttribute(new Int8Array(bin, pt.nrm, pt.nv * 4), 4, true));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, pt.uv, pt.nv * 2), 2));
      g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(bin, pt.col, pt.nv * 4), 4, true));
      g.setAttribute('aPart', new THREE.BufferAttribute(new Uint8Array(bin, pt.part, pt.nv), 1));
      g.setIndex(new THREE.BufferAttribute(pt.i32 ? new Uint32Array(bin, pt.idx, pt.ni) : new Uint16Array(bin, pt.idx, pt.ni), 1));
      g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2));
      const m = new THREE.InstancedMesh(g, (K.mat === 'kit' ? MATK : MAT)[lod], cap); m.name = key + ':' + lod; m.count = 0; m.frustumCulled = false; group.add(m); ls[lod] = { m, cap };
      if (lod < (phone ? 1 : 2) && K.mat !== 'kit' || lod === 0 && K.mat === 'kit' && !phone) { const sm = new THREE.InstancedMesh(g, shMat, cap); sm.instanceMatrix = m.instanceMatrix; sm.count = 0; sm.frustumCulled = false; sm.renderOrder = 0.32; group.add(sm); ls[lod].sh = sm; } /* тень - те же экземпляры */
    });
    KS.push({ key, list, ls, lv: new Int8Array(N).fill(-1), fr: new Int8Array(N).fill(-1), ts: new Float32Array(N), seen: new Uint32Array(N), w: /car|bales/.test(key) ? 0.12 : /kit|shed_b/.test(key) ? 0.3 : 1 }); // мелочи в бюджете дешевле дома
  }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), SC = new THREE.Vector3();
  let t0 = -1, cnt = 0, reach = 0, upd = 0; const near = [], ord = [];
  // gs - площадка, на земле которой стоит камера (stand.js gndSite): рисуется только то, что внутри ограды (+60 м - внешний ряд у ограды);
  // за полосой деревьев периметра остального не видно (Mark 2026-12-01)
  let gs0 = null; const outG = (gs, x, z) => { const dx = x - gs.x, dz = z - gs.z, ca = Math.cos(gs.a || 0), sa = Math.sin(gs.a || 0); return Math.abs(dx * ca - dz * sa) > gs.w / 2 + 60 || Math.abs(dx * sa + dz * ca) > gs.d / 2 + 60; };
  const LT = 0.45, lvOf = (d) => (d < L.d[0] ? 0 : d < L.d[1] ? 1 : 2);
  function update(cam, t, gs = null) {
    const tl = performance.now() / 1000; FADE.uLT.value = tl;
    if (gs !== gs0) { gs0 = gs; t0 = -1; }
    if (t0 >= 0 && t - t0 < 0.5) return; upd++; t0 = t; cnt = 0; near.length = 0; ord.length = 0;
    const cx = cam.position.x, cz = cam.position.z, cy = cam.position.y, D2 = L.d[2] * L.d[2];
    KS.forEach((K, ki) => { const l = K.list, N = l.length / ST9; for (let i = 0; i < N; i++) { const dx = l[i * ST9] - cx, dz = l[i * ST9 + 2] - cz, dy = l[i * ST9 + 1] - cy, d2 = dx * dx + dz * dz + dy * dy; if (d2 < D2 && !(gs && outG(gs, l[i * ST9], l[i * ST9 + 2]))) { ord.push(near.length); near.push(d2, ki, i); } } K.fill = [0, 0, 0]; });
    ord.sort((a, b) => near[a] - near[b]); const used = [0, 0, 0]; reach = L.d[2];
    // уровень экземпляра - по расстоянию (с запасом 6 % у порога, чтобы на границе не прыгал туда-обратно); свой уровень переполнен - ближайший
    // свободный выше. Сменился уровень - 0,45 с рисуются оба: новый проступает, старый тает тем же узором (по времени, а не полосой расстояния)
    const put1 = (K, i, l, a0, a1) => { const s = K.ls[l], k = K.fill[l]++, li = K.list; used[l] += K.w;
      M4.compose(P.set(li[i * ST9], li[i * ST9 + 1], li[i * ST9 + 2]), Q.setFromAxisAngle(Y, li[i * ST9 + 3]), SC.set(li[i * ST9 + 6], li[i * ST9 + 7], li[i * ST9 + 8])); s.m.setMatrixAt(k, M4);
      const a = s.m.geometry.attributes.aI.array; a[k * 4] = li[i * ST9 + 4]; a[k * 4 + 1] = li[i * ST9 + 5]; a[k * 4 + 2] = h2(li[i * ST9], li[i * ST9 + 2], 99); a[k * 4 + 3] = cloudShadowJS(AU, li[i * ST9], li[i * ST9 + 1] + 6, li[i * ST9 + 2]);
      const b = s.m.geometry.attributes.aB.array; b[k * 2] = a0; b[k * 2 + 1] = a1; };
    const free = (K, l) => K.ls[l] && used[l] + K.w <= L.n[l] && K.fill[l] < K.ls[l].cap;
    for (const j of ord) {
      const d = Math.sqrt(near[j]), K = KS[near[j + 1]], i = near[j + 2], was = K.seen[i] === upd - 1 ? K.lv[i] : -1; K.seen[i] = upd;
      let p = lvOf(d); if (was >= 0 && p !== was && (lvOf(d * 1.06) === was || lvOf(d / 1.06) === was)) p = was;
      if (!free(K, p)) { let l = p + 1; while (l < 3 && !free(K, l)) l++; if (l > 2) { if (d < reach) reach = d; K.lv[i] = -1; continue; } p = l; }
      if (was >= 0 && p !== was) { K.fr[i] = was; K.ts[i] = tl; } else if (was < 0) K.fr[i] = -1;
      K.lv[i] = p; const fading = K.fr[i] >= 0 && tl - K.ts[i] < LT;
      put1(K, i, p, fading ? K.ts[i] : -1, 1);
      if (fading && free(K, K.fr[i])) put1(K, i, K.fr[i], K.ts[i], -1); else K.fr[i] = -1;
    }
    for (const K of KS) K.ls.forEach((s, lod) => { if (!s) return; const fl = K.fill[lod], pf = s.pf || 0; s.m.count = fl; if (s.sh) s.sh.count = fl; s.pf = fl; cnt += fl; if (!fl && !pf) return; /* в видеокарту - только занятая часть буфера (раньше весь запас каждые 0,5 с, и пустые наборы тоже) */
      const up = (at, k) => { at.updateRange.offset = 0; at.updateRange.count = Math.max(fl, 1) * k; at.needsUpdate = true; }; up(s.m.instanceMatrix, 16); up(s.m.geometry.attributes.aI, 4); up(s.m.geometry.attributes.aB, 2); });
  }
  const total = KS.reduce((s, K) => s + K.list.length / ST9, 0);
  // setFade(T, W, p) - коробки игры приходят на полосе [T − W, T] от точки p (city-render.js uMdl / uHide): модели уходят тем же узором
  const setFade = (T, W, p) => { FADE.uFT.value = T; FADE.uFW.value = Math.max(W, 0.01); FADE.uFP.value.copy(p); };
  return { group, update, setFade, occ, trees, get count() { return cnt; }, get reach() { return reach; }, total };
}
