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

// ── раскладка карты (м), версия 2 (Mark 2026-11-30: рельеф и в центре, больше водоёмов, у каждой стороны свой аэродром по концам карты) ──
// юг - море с бухтами, мысом и островами; центр - горный массив с каньоном (река, водохранилище с плотиной); запад и восток - аэродромы сторон;
// восток - плато со столовыми горами; реки: из массива к морю (дельта) и к восточному озеру; озёра: горное, равнинные у сторон
// аэродромы - по диагонали (Mark 2026-11-30: «больше пространства и времени на манёвры»): юго-запад у моря, северо-восток в долине; ~130 км между ними, массив - посередине
const AIRS = [{ side: 'west', x: -48000, z: 34000, w: 7000, d: 3200, h: 90 }, { side: 'east', x: 48000, z: -36000, w: 7000, d: 3200, h: 280 }];
const LAKES = [{ x: -40000, z: -24000, r: 4200, y: 0, name: 'Северо-западное озеро' }, { x: 40000, z: 22000, r: 5000, y: 0, name: 'Восточное озеро' }, { x: 6000, z: -30000, r: 2600, y: 0, name: 'Горное озеро' }, { x: 30000, z: -46000, r: 3000, y: 0, name: 'Озеро у северо-восточного аэродрома' }];
const coastZ = (x) => 46000 + 7000 * fbm(x / 30000, 7.7, 3) + 5000 * Math.sin(x / 21000) - 9000 * Math.exp(-(((x + 8000) / 9000) ** 2)); // берег: z > coastZ - море; мыс у x ≈ -8 км
const ISL = [[-26000, 62000, 3800], [12000, 64000, 2600], [30000, 58000, 1800]]; // острова [x, z, r]
const MAS = { x: 0, z: -14000, rx: 30000, rz: 22000 }; // центральный массив
// каньон: ломаная через массив с запада на восток (река течёт на восток к водохранилищу и дальше к Восточному озеру)
const CANYON = [[-36000, -9000], [-20000, -13000], [-8000, -8000], [4000, -12000], [16000, -6000], [26000, 4000], [36000, 16000], [40000, 22000]];
// река к морю: из массива на юг, в дельту
const RIVER_S = [[-4000, -2000], [-6000, 10000], [-14000, 22000], [-10000, 34000], [-12000, 44000], [-11000, 52000]];
const DAM = { x: 16000, z: -6000 }; // плотина в каньоне (водохранилище выше по течению)
const segD = (x, z, P) => { let best = 1e12; for (let k = 0; k < P.length - 1; k++) { const [ax, az] = P[k], [bx, bz] = P[k + 1], vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))), dx = x - ax - vx * t, dz = z - az - vz * t; best = Math.min(best, dx * dx + dz * dz); } return Math.sqrt(best); };
function macro(x, z) {
  const sea = sm(-4000, 3000, z - coastZ(x)); let isl = 0; for (const [ix, iz, r] of ISL) isl = Math.max(isl, 1 - sm(r * 0.6, r * 1.3, Math.hypot(x - ix, z - iz) * (1 + 0.25 * simplex(x / 2000, z / 2000))));
  const land = Math.max(1 - sea, isl);
  const em = Math.hypot((x - MAS.x) / MAS.rx, (z - MAS.z) / MAS.rz), mas = 1 - sm(0.55, 1.15, em + 0.15 * fbm(x / 12000, z / 12000, 3)); // массив
  const rim = 0.6 * sm(80000, 92000, Math.max(Math.abs(x), Math.abs(z))) * (1 - sea); // горы по краю за игровой зоной
  const hills = 180 + 260 * (fbm(x / 11000, z / 11000, 5) * 0.5 + 0.5) + 110 * fbm(x / 2600, z / 2600, 4);
  const ridges = 500 * Math.pow(ridged(x / 16000 + 3, z / 16000 - 7, 5), 2) * (1 - mas) * (1 - sea); // гряды холмов по всей карте
  const mtn = 2900 * Math.pow(ridged(x / 22000, z / 22000, 7), 1.5) * Math.max(mas, rim) + 900 * mas;
  const pl = sm(20000, 34000, x) * (1 - sm(-30000, -20000, -z)) * (1 - mas); let plat = 0; if (pl > 0) { const b = 350 + 400 * (fbm(x / 7000 + 9, z / 7000, 3) * 0.5 + 0.5); plat = pl * (Math.floor(b / 140) * 140 + 140 * sm(0.75, 0.95, (b / 140) % 1)); } // столовые горы - уступами
  let h = (hills + ridges + mtn + plat) * land - 220 * (1 - land) * sm(0, 18000, z - coastZ(x));
  return h;
}
const AIR = AIRS[0];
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

// ── 3. каньон и реки (русло - монотонно вниз по течению), водохранилище, озёра, площадки аэродромов ──
const carve = (P, w0, depth, bed0, bed1) => { // P - ломаная; дно от bed0 к bed1 (м) по длине; склоны - до w0 м от оси
  const len = []; let L = 0; for (let k = 0; k < P.length; k++) { if (k) L += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); len.push(L); }
  const tAt = (x, z) => { let best = 1e12, tb = 0; for (let k = 0; k < P.length - 1; k++) { const [ax, az] = P[k], [bx, bz] = P[k + 1], vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))), dx = x - ax - vx * t, dz = z - az - vz * t, d = dx * dx + dz * dz; if (d < best) { best = d; tb = (len[k] + t * (len[k + 1] - len[k])) / L; } } return [Math.sqrt(best), tb]; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -HALF + i * ST, z = -HALF + j * ST; const [d, t] = tAt(x, z); if (d > w0) continue; const q = j * N + i, bed = bed0 + (bed1 - bed0) * t + depth * 0 , k = sm(w0, w0 * 0.12, d); H[q] = H[q] * (1 - k) + Math.min(H[q], bed + (d / w0) ** 1.6 * Math.max(0, H[q] - bed)) * k; }
};
carve(CANYON, 2600, 0, 420, 40);   // каньон через массив: отвесные склоны - узкий профиль, дно от 420 м к Восточному озеру
carve(RIVER_S, 1800, 0, 300, -2);  // река к морю: пойма, дно до уровня моря у дельты
// водохранилище: выше плотины по каньону - уровень воды 330 м; плотина - перемычка
const RES_Y = 330;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = -HALF + i * ST, z = -HALF + j * ST, q = j * N + i;
  for (const L of LAKES) { const ld = Math.hypot((x - L.x) / 1.3, z - L.z) - L.r * (1 + 0.18 * simplex(x / 3000 + L.x, z / 3000)); if (ld < 2500) { const base = L.y || (L.y = Math.max(40, Math.round(macro(L.x, L.z) * 0.6))); H[q] = H[q] * sm(-1200, 2500, ld) + (base - 30 * (1 - sm(-L.r, 0, ld))) * (1 - sm(-1200, 2500, ld)); } }
  for (const A of AIRS) { const ax = Math.max(0, Math.abs(x - A.x) - A.w / 2), az = Math.max(0, Math.abs(z - A.z) - A.d / 2), ad = Math.hypot(ax, az); if (ad < 3000) H[q] = H[q] * sm(0, 3000, ad) + A.h * (1 - sm(0, 3000, ad)); }
}
log('каньон, реки, озёра, аэродромы');

// ── 4. файлы ──
const u16 = new Uint16Array(N * N); let hmin = 1e9, hmax = -1e9; for (let q = 0; q < N * N; q++) { const h = H[q]; hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); u16[q] = Math.max(0, Math.min(65535, Math.round((h + 500) * 10))); }
Deno.writeFileSync(new URL('height.bin', OUT), new Uint8Array(u16.buffer));
Deno.writeTextFileSync(new URL('world.json', OUT), JSON.stringify({ n: N, half: HALF, play: PLAY, step: ST, enc: '(h+500)*10 u16', seaY: 0, airs: AIRS, lakes: LAKES, canyon: CANYON, riverS: RIVER_S, dam: DAM, islands: ISL, hmin: +hmin.toFixed(1), hmax: +hmax.toFixed(1) }, null, 1) + '\n');
log(`высоты ${hmin.toFixed(0)}…${hmax.toFixed(0)} м, файл ${(u16.byteLength / 1e6).toFixed(1)} МБ`);

// ── превью: затенённый рельеф, вода, граница игровой зоны ──
{
  const P = 1024, img = new Uint8Array(P * (P * 3 + 1)), k = (N - 1) / (P - 1);
  for (let y = 0; y < P; y++) { img[y * (P * 3 + 1)] = 0; for (let x = 0; x < P; x++) {
    const i = Math.round(x * k), j = Math.round(y * k), q = j * N + i, h = H[q], hx = H[Math.min(N * N - 1, q + 1)] - H[Math.max(0, q - 1)], hz = H[Math.min(N * N - 1, q + N)] - H[Math.max(0, q - N)];
    const sh = Math.max(0.25, Math.min(1.2, 0.75 + (-hx + hz) / (4 * ST) * 1.6)), wx = -HALF + i * ST, wz = -HALF + j * ST;
    let r, g, b; const lk = LAKES.some((L) => Math.hypot((wx - L.x) / 1.3, wz - L.z) < L.r * (1 + 0.18 * simplex(wx / 3000 + L.x, wz / 3000)) - 150) || (segD(wx, wz, RIVER_S) < 160 && h < 320) || (segD(wx, wz, CANYON) < 140 && h < 430);
    if (h < 0 || lk) { r = 40; g = 80; b = 130; } else if (h < 400) { r = 105 * sh; g = 135 * sh; b = 75 * sh; } else if (h < 1500) { r = 120 * sh; g = 120 * sh; b = 90 * sh; } else if (h < 2400) { r = 135 * sh; g = 125 * sh; b = 115 * sh; } else { r = 225 * sh; g = 230 * sh; b = 235 * sh; }
    const edge = Math.abs(Math.max(Math.abs(wx), Math.abs(wz)) - PLAY) < ST * 1.5 * k, air = AIRS.some((A) => Math.abs(wx - A.x) < A.w / 2 && Math.abs(wz - A.z) < A.d / 2);
    if (edge) { r = 230; g = 60; b = 60; } if (air) { r = 70; g = 70; b = 70; }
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
