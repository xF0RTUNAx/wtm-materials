// «Авиа бой»: мир запекается заранее (AVIA_DESIGN.md, раздел 7) - рельеф с эрозией, побережье, река, озеро, площадка аэродрома.
// Игра только грузит готовые файлы (R2): карта высот N² на ±HALF м (Uint16: (h + 500) × 10), карта покрытия, превью.
//   deno run -A tools/avia/world-bake.js [N=3073] [капель эрозии=400000]
// → games/airdef/avia/world/height.bin, world.json, preview.png (затенённый рельеф с водой - посмотреть форму карты)
const N = +(Deno.args[0] || 3073), DROPS = +(Deno.args[1] || 400000), HALF = 96000, PLAY = 64000, ST = 2 * HALF / (N - 1);
const OUT = new URL('../../games/airdef/avia/world/', import.meta.url); Deno.mkdirSync(OUT, { recursive: true });
const t0 = performance.now(), log = (s) => console.log(`${((performance.now() - t0) / 1000).toFixed(1)} с  ${s}`);

// ── шум: градиентный 2D (simplex) с постоянным зерном ──
const perm = new Uint8Array(512); { let s = 1337; const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
const GR = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]], F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
function simplex(x, y) {
  const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s), t = (i + j) * G2, x0 = x - (i - t), y0 = y - (j - t), i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
  const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2, ii = i & 255, jj = j & 255; let n = 0;
  for (const [dx, dy, g] of [[x0, y0, perm[ii + perm[jj]]], [x1, y1, perm[ii + i1 + perm[jj + j1]]], [x2, y2, perm[ii + 1 + perm[jj + 1]]]]) { let q = 0.5 - dx * dx - dy * dy; if (q > 0) { q *= q; const G = GR[g & 7]; n += q * q * (G[0] * dx + G[1] * dy); } }
  return 70 * n; // -1…1
}
const fbm = (x, y, o, lac = 2, gain = 0.5) => { let a = 1, f = 1, s = 0, n = 0; for (let k = 0; k < o; k++) { s += a * simplex(x * f + k * 17.3, y * f - k * 9.1); n += a; a *= gain; f *= lac; } return s / n; };
const ridged = (x, y, o) => { let a = 1, f = 1, s = 0, n = 0, w = 1; for (let k = 0; k < o; k++) { let v = 1 - Math.abs(simplex(x * f + k * 31.7, y * f + k * 5.3)); v *= v * w; w = Math.min(1, v * 2); s += a * v; n += a; a *= 0.5; f *= 2.05; } return s / n; };
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ── раскладка карты (м), версия 3 (Mark 2026-11-30: рельеф и в центре, больше водоёмов, аэродромы сторон по диагонали) ──
// юг - море с бухтами, мысом и вытянутыми островами; центр - горный массив с каньоном насквозь (река, водохранилище с плотиной), горное озеро;
// река из массива к морю с дельтой (3 рукава, болотистая пойма); восток - плато со столовыми горами; равнины с полями чередуются с холмами
// аэродромы - по диагонали (Mark: «больше пространства и времени на манёвры»): юго-запад у моря, северо-восток; ~119 км, массив - посередине
const AIRS = [{ side: 'west', x: -48000, z: 34000, w: 7000, d: 3200, h: 90 }, { side: 'east', x: 48000, z: -36000, w: 7000, d: 3200, h: 280 }];
// озёра: [x, z, rx, rz, поворот] - вытянутые; уровень воды - по суше вокруг (после эрозии)
const LAKES = [{ x: -40000, z: -24000, rx: 6000, rz: 3000, a: 0.5, name: 'Северо-западное озеро' }, { x: 40000, z: 22000, rx: 6500, rz: 3800, a: -0.3, name: 'Восточное озеро' },
  { x: 6000, z: -30000, rx: 3200, rz: 1800, a: 1.1, name: 'Горное озеро' }, { x: 28000, z: -46000, rx: 4200, rz: 2200, a: 0.2, name: 'Озеро у аэродрома' }];
const coastZ = (x) => 46000 + 7000 * fbm(x / 30000, 7.7, 3) + 5000 * Math.sin(x / 21000) - 9000 * Math.exp(-(((x + 8000) / 9000) ** 2)) + 6000 * Math.exp(-(((x - 22000) / 6000) ** 2)); // мыс у -8 км, бухта у +22 км
const ISL = [{ x: -26000, z: 62000, rx: 6500, rz: 2200, a: 0.35 }, { x: 10000, z: 63000, rx: 3800, rz: 1600, a: -0.5 }, { x: 31000, z: 57000, rx: 2600, rz: 1100, a: 1.0 }, { x: -3000, z: 58500, rx: 1500, rz: 900, a: 0.2 }];
const MAS = { x: 0, z: -14000, rx: 30000, rz: 22000 }; // центральный массив
const MESA = { x: 42000, z: 4000, r: 17000 }; // плато со столовыми горами
// плавные кривые (Катмулл - Ром) по опорным точкам
const curve = (P, k = 14) => { const o = []; for (let i = 0; i < P.length - 1; i++) { const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)]; for (let s = 0; s < k; s++) { const t = s / k, t2 = t * t, t3 = t2 * t; o.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3))); } } o.push(P[P.length - 1]); return o; };
// каньон через массив с запада на восток (река течёт на восток: водохранилище, плотина, Восточное озеро)
const CANYON = curve([[-38000, -8000], [-22000, -14000], [-8000, -8000], [4000, -12500], [16000, -6000], [26000, 5000], [35000, 15000], [40000, 22000]]);
const RIVER_S = curve([[-4000, -2000], [-6500, 10000], [-14000, 21000], [-9500, 33000], [-12000, 42000]]); // из массива на юг
const DELTA = [curve([[-12000, 42000], [-16500, 47000], [-19000, 51500]]), curve([[-12000, 42000], [-11500, 47500], [-11000, 52000]]), curve([[-12000, 42000], [-7500, 46000], [-5000, 50500]])]; // три рукава
const DAM = { x: 16000, z: -6000 }; // плотина в каньоне: выше по течению - водохранилище
const ell = (x, z, E) => { const c = Math.cos(E.a), s2 = Math.sin(E.a), dx = x - E.x, dz = z - E.z, u = (dx * c + dz * s2) / E.rx, v = (-dx * s2 + dz * c) / E.rz; return Math.hypot(u, v); }; // 1 - на кромке эллипса
const segD = (x, z, P) => { let best = 1e12; for (let k = 0; k < P.length - 1; k++) { const [ax, az] = P[k], [bx, bz] = P[k + 1], vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1))), dx = x - ax - vx * t, dz = z - az - vz * t; best = Math.min(best, dx * dx + dz * dz); } return Math.sqrt(best); };
function macro(x, z) {
  const sea = sm(-4000, 3000, z - coastZ(x)); let isl = 0; for (const E of ISL) isl = Math.max(isl, 1 - sm(0.7, 1.25, ell(x, z, E) * (1 + 0.2 * simplex(x / 1800, z / 1800))));
  const fan = 1 - sm(5000, 8500, Math.hypot((x + 12000) * 0.62, (z - 47500) * 1.25) * (1 + 0.22 * fbm(x / 2500, z / 2500, 3))); // намытый веер дельты: низкая суша у устья
  const land = Math.max(1 - sea, isl, fan * (z < 52500 ? 1 : 0));
  if (fan > 0 && sea > 0.5) return 2 + 6 * fan * (fbm(x / 1500, z / 1500, 3) * 0.5 + 0.5) - 3 * sm(51000, 52500, z); // дельта: 2-8 м над водой, к морю - ниже
  const em = Math.hypot((x - MAS.x) / MAS.rx, (z - MAS.z) / MAS.rz), mas = 1 - sm(0.55, 1.15, em + 0.15 * fbm(x / 12000, z / 12000, 3)); // массив
  const rim = 0.6 * sm(80000, 92000, Math.max(Math.abs(x), Math.abs(z))) * (1 - sea); // горы по краю за игровой зоной
  const plain = sm(0.42, 0.62, fbm(x / 42000 + 5, z / 42000 - 3, 2) * 0.5 + 0.5); // равнины (поля): холмы там вчетверо ниже
  const hk = 1 - 0.75 * plain;
  const hills = 160 + hk * (240 * (fbm(x / 11000, z / 11000, 5) * 0.5 + 0.5) + 100 * fbm(x / 2600, z / 2600, 4));
  const ridges = hk * 480 * Math.pow(ridged(x / 16000 + 3, z / 16000 - 7, 5), 2) * (1 - mas) * (1 - sea); // гряды холмов
  const mtn = 2900 * Math.pow(ridged(x / 22000, z / 22000, 7), 1.5) * Math.max(mas, rim) + 900 * mas;
  const md = Math.hypot(x - MESA.x, z - MESA.z), mk = (1 - sm(MESA.r * 0.7, MESA.r, md)) * (1 - mas); let mesa = 0;
  if (mk > 0) { const b = fbm(x / 6500 + 11, z / 6500 - 4, 4); mesa = mk * (380 + 520 * sm(0.02, 0.07, b) + 160 * sm(0.22, 0.27, b)); } // столовые горы: крутые уступы, плоский верх
  return (hills + ridges + mtn + mesa) * land - 220 * (1 - land) * sm(0, 18000, z - coastZ(x));
}
// ── 1. высоты ──
let H = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = macro(-HALF + i * ST, -HALF + j * ST);
log(`высоты ${N}² (шаг ${ST.toFixed(1)} м)`);

// ── 2. эрозия каплями (Hans Theobald Beyer, 2015): вода уносит грунт со склонов и откладывает в низинах - естественные хребты, осыпи, русла ──
{
  let s = 4242; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const INERT = 0.05, CAP = 4, MINS = 0.01, ER = 0.3, DEP = 0.3, EVAP = 0.015, GRAV = 4, LIFE = 64, R = 2;
  const brush = []; for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const d = Math.hypot(di, dj); if (d <= R) brush.push([di, dj, R - d]); } const bw = brush.reduce((a, b) => a + b[2], 0); for (const b of brush) b[2] /= bw;
  const SC = ST; // высоты - в метрах, шаг сетки ST: склон в единицах «метров на клетку»
  const grad = (x, y) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, q = j * N + i, a = H[q], b = H[q + 1], c = H[q + N], d = H[q + N + 1]; return [(b - a) * (1 - v) + (d - c) * v, (c - a) * (1 - u) + (d - b) * u, a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v]; };
  for (let k = 0; k < DROPS; k++) {
    let x = 2 + rnd() * (N - 5), y = 2 + rnd() * (N - 5), dx = 0, dy = 0, sp = 1, w = 1, sed = 0;
    for (let l = 0; l < LIFE; l++) {
      const i = x | 0, j = y | 0, [gx, gy, h0] = grad(x, y);
      dx = dx * INERT - gx * (1 - INERT); dy = dy * INERT - gy * (1 - INERT); const L = Math.hypot(dx, dy); if (L < 1e-9) break; dx /= L; dy /= L;
      const nx = x + dx, ny = y + dy; if (nx < 2 || ny < 2 || nx > N - 3 || ny > N - 3) break;
      const h1 = grad(nx, ny)[2], dh = h1 - h0, c = Math.max(-dh / SC, MINS) * sp * w * CAP * SC;
      if (h0 < 0.5 && macro(-HALF + x * ST, -HALF + y * ST) < 0) break; // море
      if (sed > c || dh > 0) { const a = dh > 0 ? Math.min(dh, sed) : (sed - c) * DEP; sed -= a; const u = x - i, v = y - j, q = j * N + i; H[q] += a * (1 - u) * (1 - v); H[q + 1] += a * u * (1 - v); H[q + N] += a * (1 - u) * v; H[q + N + 1] += a * u * v; }
      else { const a = Math.min((c - sed) * ER, -dh); for (const [di, dj, bwt] of brush) { const q = (j + dj) * N + i + di; const t = Math.min(a * bwt, Math.max(0, H[q] + 1000)); H[q] -= t; sed += t; } }
      sp = Math.sqrt(Math.max(0, sp * sp + dh / SC * -GRAV * 0.5 + 0.01)); w *= 1 - EVAP; x = nx; y = ny;
    }
    if (k % 100000 === 99999) log(`эрозия: ${k + 1} капель`);
  }
  log('эрозия готова');
}

// ── 3. каньон и реки (дно - монотонно вниз по течению), водохранилище с плотиной, озёра, площадки аэродромов; карта воды ──
const W = new Float32Array(N * N).fill(-1e4); // уровень воды над клеткой (м), -1e4 - воды нет
const pathT = (P) => { const len = [0]; for (let k = 1; k < P.length; k++) len.push(len[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); const L = len[len.length - 1];
  return (x, z) => { let best = 1e12, tb = 0; for (let k = 0; k < P.length - 1; k++) { const [ax, az] = P[k], [bx, bz] = P[k + 1], vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1))), dx = x - ax - vx * t, dz = z - az - vz * t, d = dx * dx + dz * dz; if (d < best) { best = d; tb = (len[k] + t * (len[k + 1] - len[k])) / L; } } return [Math.sqrt(best), tb]; }; };
const carve = (P, w0, wWater, bed0, bed1, prof = 1.6) => { const T = pathT(P); const box = P.reduce((b, [x, z]) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)], [1e9, -1e9, 1e9, -1e9]);
  const i0 = Math.max(0, Math.floor((box[0] - w0 + HALF) / ST)), i1 = Math.min(N - 1, Math.ceil((box[1] + w0 + HALF) / ST)), j0 = Math.max(0, Math.floor((box[2] - w0 + HALF) / ST)), j1 = Math.min(N - 1, Math.ceil((box[3] + w0 + HALF) / ST));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = -HALF + i * ST, z = -HALF + j * ST, [d, t] = T(x, z); if (d > w0) continue; const q = j * N + i, bed = bed0 + (bed1 - bed0) * t, k = sm(w0, w0 * 0.12, d);
    H[q] = H[q] * (1 - k) + Math.min(H[q], bed + (d / w0) ** prof * Math.max(0, H[q] - bed)) * k; if (d < wWater) W[q] = Math.max(W[q], bed + 1.5); } return T; };
const CT = carve(CANYON, 2600, 140, 430, 40, 2.4); // каньон: крутые стены (профиль 2,4)
carve(RIVER_S, 1800, 110, 300, 6); for (const D of DELTA) carve(D, 700, 70, 6, -2, 1.2); // река к морю и три рукава дельты
// водохранилище: участок каньона выше плотины, вода - на уровне RES_Y
const [, tDam] = CT(DAM.x, DAM.z), bedDam = 430 + (40 - 430) * tDam, RES_Y = Math.round(bedDam + 130); // водохранилище - на несколько км вверх по каньону
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -HALF + i * ST, z = -HALF + j * ST; if (Math.abs(x - DAM.x) > 30000 || Math.abs(z - DAM.z) > 20000) continue; const [d, t] = CT(x, z), q = j * N + i;
  if (d < 2600 && t < tDam && H[q] < RES_Y) W[q] = Math.max(W[q], RES_Y);
  const dd = Math.hypot(x - DAM.x, z - DAM.z); if (dd < 260 && d < 900) H[q] = Math.max(H[q], RES_Y + 8 - dd * 0.02); } // тело плотины (модель - потом)
// озёра: уровень - по суше на кромке; дно - чашей
for (const L of LAKES) { let s2 = 0, n2 = 0; for (let a = 0; a < 6.283; a += 0.2) { const x = L.x + Math.cos(a) * L.rx * 1.15, z = L.z + Math.sin(a) * L.rz * 1.15, i = Math.round((x + HALF) / ST), j = Math.round((z + HALF) / ST); s2 += H[j * N + i]; n2++; } L.y = Math.round(s2 / n2 - 6); }
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = -HALF + i * ST, z = -HALF + j * ST, q = j * N + i;
  for (const L of LAKES) { const e = ell(x, z, L) * (1 + 0.12 * simplex(x / 2500 + L.x / 1000, z / 2500)); if (e < 1.6) { const k = sm(1.6, 1.0, e), bed = L.y - 18 * (1 - sm(0, 1, e)) - 2; H[q] = H[q] * (1 - k) + Math.min(H[q], e < 1 ? bed : L.y + (e - 1) * 60) * k; if (e < 1) W[q] = Math.max(W[q], L.y); } }
  for (const A of AIRS) { const ax = Math.max(0, Math.abs(x - A.x) - A.w / 2), az = Math.max(0, Math.abs(z - A.z) - A.d / 2), ad = Math.hypot(ax, az); if (ad < 3000) H[q] = H[q] * sm(0, 3000, ad) + A.h * (1 - sm(0, 3000, ad)); }
  if (H[q] < 0 && (z > coastZ(x) - 6000)) W[q] = Math.max(W[q], 0); // море
}
// низины рядом с водой ниже её уровня - тоже вода (до 8 клеток, 500 м): иначе берег ступеньками по краю русла
{ let fr = []; for (let q = 0; q < N * N; q++) if (W[q] > -1e3) fr.push(q);
  for (let it = 0; it < 8 && fr.length; it++) { const nx = [];
    for (const q of fr) { const i = q % N; for (const nb of [i > 0 ? q - 1 : -1, i < N - 1 ? q + 1 : -1, q - N, q + N]) if (nb >= 0 && nb < N * N && W[nb] <= -1e3 && H[nb] < W[q] - 0.05) { W[nb] = W[q]; nx.push(nb); } }
    fr = nx; } }
log(`каньон, реки, дельта, водохранилище (уровень ${RES_Y} м), озёра, аэродромы`);

// ── покрытие (для шейдера земли и растительности): 0 море, 1 пресная вода, 2 песок/галька, 3 поле/луг, 4 лес, 5 скалы, 6 снег, 7 болото, 8 аэродром ──
const C = new Uint8Array(N * N);
for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
  const q = j * N + i, x = -HALF + i * ST, z = -HALF + j * ST, h = H[q], sl = Math.hypot(H[q + 1] - H[q - 1], H[q + N] - H[q - N]) / (2 * ST), w = W[q];
  let c;
  if (w > h + 0.3) c = w <= 0.01 && h < 0 ? 0 : 1;
  else if (AIRS.some((A) => Math.abs(x - A.x) < A.w / 2 && Math.abs(z - A.z) < A.d / 2)) c = 8;
  else if (h < 5 && sl < 0.08 && z > coastZ(x) - 3500) c = 2;
  else if (h > 2350 - 300 * fbm(x / 3000, z / 3000, 2) && sl < 0.9) c = 6;
  else if (sl > 0.55 || h > 2100) c = 5;
  else if (h < 12 && sl < 0.03 && DELTA.some((D) => segD(x, z, D) < 2600)) c = 7;
  else { const f = fbm(x / 5000 + 21, z / 5000 - 13, 4) + 0.35 * sm(0.15, 0.4, sl) + 0.25 * sm(500, 1200, h) - 0.4 * sm(0.42, 0.62, fbm(x / 42000 + 5, z / 42000 - 3, 2) * 0.5 + 0.5); c = f > 0.05 ? 4 : 3; }
  C[q] = c;
}
log('покрытие');

// ── 4. файлы ──
const u16 = new Uint16Array(N * N); let hmin = 1e9, hmax = -1e9; for (let q = 0; q < N * N; q++) { const h = H[q]; hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); u16[q] = Math.max(0, Math.min(65535, Math.round((h + 500) * 10))); }
Deno.writeFileSync(new URL('height.bin', OUT), new Uint8Array(u16.buffer));
const wq = new Uint16Array(N * N); for (let q = 0; q < N * N; q++) wq[q] = W[q] > -1e3 ? Math.round((W[q] + 500) * 10) : 0; Deno.writeFileSync(new URL('water.bin', OUT), new Uint8Array(wq.buffer)); // уровень воды, 0 - нет
Deno.writeFileSync(new URL('cover.bin', OUT), C);
Deno.writeTextFileSync(new URL('world.json', OUT), JSON.stringify({ n: N, half: HALF, play: PLAY, step: ST, enc: '(h+500)*10 u16', water: 'water.bin: (уровень+500)*10 u16, 0 - нет', cover: 'cover.bin u8: 0 море, 1 пресная вода, 2 песок, 3 поле, 4 лес, 5 скалы, 6 снег, 7 болото, 8 аэродром', seaY: 0, airs: AIRS, lakes: LAKES, dam: { ...DAM, y: RES_Y }, islands: ISL, mesa: MESA, hmin: +hmin.toFixed(1), hmax: +hmax.toFixed(1) }, null, 1) + '\n');
log(`высоты ${hmin.toFixed(0)}…${hmax.toFixed(0)} м, файл ${(u16.byteLength / 1e6).toFixed(1)} МБ`);

// ── превью: затенённый рельеф, вода, граница игровой зоны ──
{
  const P = 1024, img = new Uint8Array(P * (P * 3 + 1)), k = (N - 1) / (P - 1);
  for (let y = 0; y < P; y++) { img[y * (P * 3 + 1)] = 0; for (let x = 0; x < P; x++) {
    const i = Math.round(x * k), j = Math.round(y * k), q = j * N + i, h = H[q], hx = H[Math.min(N * N - 1, q + 1)] - H[Math.max(0, q - 1)], hz = H[Math.min(N * N - 1, q + N)] - H[Math.max(0, q - N)];
    const sh = Math.max(0.25, Math.min(1.2, 0.75 + (-hx + hz) / (4 * ST) * 1.6)), wx = -HALF + i * ST, wz = -HALF + j * ST;
    const PAL = [[38, 74, 120], [52, 96, 140], [196, 184, 140], [128, 150, 82], [64, 100, 52], [124, 118, 108], [235, 238, 242], [92, 108, 70], [70, 70, 70]], c0 = PAL[C[q]];
    let [r, g, b] = c0; if (C[q] > 1) { r *= sh; g *= sh; b *= sh; }
    const edge = Math.abs(Math.max(Math.abs(wx), Math.abs(wz)) - PLAY) < ST * 1.5 * k;
    if (edge) { r = 230; g = 60; b = 60; }
    const o = y * (P * 3 + 1) + 1 + x * 3; img[o] = Math.min(255, r); img[o + 1] = Math.min(255, g); img[o + 2] = Math.min(255, b);
  } }
  const crcT = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k2 = 0; k2 < 8; k2++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const o = new Uint8Array(12 + d.length), v = new DataView(o.buffer); v.setUint32(0, d.length); o.set(new TextEncoder().encode(t), 4); o.set(d, 8); v.setUint32(8 + d.length, crc(o.subarray(4, 8 + d.length))); return o; };
  const ihdr = new Uint8Array(13), hv = new DataView(ihdr.buffer); hv.setUint32(0, P); hv.setUint32(4, P); ihdr[8] = 8; ihdr[9] = 2;
  const z = new Uint8Array(await new Response(new Blob([img]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', new Uint8Array())];
  const png = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { png.set(p, o); o += p.length; }
  Deno.writeFileSync(new URL('preview.png', OUT), png); log('превью preview.png');
}
