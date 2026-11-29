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

// ── раскладка карты (м): море на юго-западе, хребет на севере, долина с рекой посередине, озеро на востоке, аэродром - плато в центре-юге ──
const AIR = { x: 0, z: 14000, w: 7000, d: 3200, h: 180 }; // площадка аэродрома (две полосы ~3 км вдоль x)
const coastD = (x, z) => { const c = -38000 + 9000 * fbm(z / 40000, 3.1, 3) + 0.35 * (z + 20000) * 0.25; return x - c; }; // < 0 - море (берег идёт с севера на юг, бухты)
const LAKE = { x: 34000, z: 2000, r: 5200 };
function macro(x, z) {
  const cd = coastD(x, z), land = sm(-6000, 9000, cd); // 0 - море, 1 - суша
  const mtnMask = sm(-26000, -44000, z) * (1 - sm(52000, 70000, Math.abs(x))) + 0.55 * sm(70000, 90000, Math.hypot(x, z)); // хребет на севере (z < 0) + горы по краю
  const hills = 260 + 220 * fbm(x / 9000, z / 9000, 5) + 120 * fbm(x / 2500, z / 2500, 4);
  const mtn = 3200 * Math.pow(ridged(x / 28000, z / 28000, 7), 1.6) * mtnMask;
  const foot = 600 * sm(-8000, -34000, z) * (0.5 + 0.5 * fbm(x / 15000, z / 15000, 3));
  let h = (hills + mtn + foot) * land - 180 * (1 - land) * sm(0, -15000, cd);
  // долина реки: от гор к морю, плавная, шириной ~3 км (русло - после эрозии)
  return h;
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

// ── 3. озеро, площадка аэродрома ──
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = -HALF + i * ST, z = -HALF + j * ST, q = j * N + i;
  const ld = Math.hypot((x - LAKE.x) / 1.4, z - LAKE.z) - LAKE.r * (1 + 0.15 * simplex(x / 3000, z / 3000)); // озеро - вытянутое, неровный берег
  if (ld < 2500) H[q] = H[q] * sm(-1500, 2500, ld) + (120 - 25 * (1 - sm(-LAKE.r, 0, ld))) * (1 - sm(-1500, 2500, ld));
  const ax = Math.max(0, Math.abs(x - AIR.x) - AIR.w / 2), az = Math.max(0, Math.abs(z - AIR.z) - AIR.d / 2), ad = Math.hypot(ax, az);
  if (ad < 2500) H[q] = H[q] * sm(0, 2500, ad) + AIR.h * (1 - sm(0, 2500, ad));
}
log('озеро и аэродром');

// ── 4. файлы ──
const u16 = new Uint16Array(N * N); let hmin = 1e9, hmax = -1e9; for (let q = 0; q < N * N; q++) { const h = H[q]; hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); u16[q] = Math.max(0, Math.min(65535, Math.round((h + 500) * 10))); }
Deno.writeFileSync(new URL('height.bin', OUT), new Uint8Array(u16.buffer));
Deno.writeTextFileSync(new URL('world.json', OUT), JSON.stringify({ n: N, half: HALF, play: PLAY, step: ST, enc: '(h+500)*10 u16', seaY: 0, air: AIR, lake: { ...LAKE, y: 95 }, hmin: +hmin.toFixed(1), hmax: +hmax.toFixed(1) }, null, 1) + '\n');
log(`высоты ${hmin.toFixed(0)}…${hmax.toFixed(0)} м, файл ${(u16.byteLength / 1e6).toFixed(1)} МБ`);

// ── превью: затенённый рельеф, вода, граница игровой зоны ──
{
  const P = 1024, img = new Uint8Array(P * (P * 3 + 1)), k = (N - 1) / (P - 1);
  for (let y = 0; y < P; y++) { img[y * (P * 3 + 1)] = 0; for (let x = 0; x < P; x++) {
    const i = Math.round(x * k), j = Math.round(y * k), q = j * N + i, h = H[q], hx = H[Math.min(N * N - 1, q + 1)] - H[Math.max(0, q - 1)], hz = H[Math.min(N * N - 1, q + N)] - H[Math.max(0, q - N)];
    const sh = Math.max(0.25, Math.min(1.2, 0.75 + (-hx + hz) / (4 * ST) * 1.6)), wx = -HALF + i * ST, wz = -HALF + j * ST;
    let r, g, b; const lk = Math.hypot((wx - LAKE.x) / 1.4, wz - LAKE.z) < LAKE.r * (1 + 0.15 * simplex(wx / 3000, wz / 3000)) - 200;
    if (h < 0 || lk) { r = 40; g = 80; b = 130; } else if (h < 400) { r = 105 * sh; g = 135 * sh; b = 75 * sh; } else if (h < 1500) { r = 120 * sh; g = 120 * sh; b = 90 * sh; } else if (h < 2400) { r = 135 * sh; g = 125 * sh; b = 115 * sh; } else { r = 225 * sh; g = 230 * sh; b = 235 * sh; }
    const edge = Math.abs(Math.max(Math.abs(wx), Math.abs(wz)) - PLAY) < ST * 1.5 * k, air = Math.abs(wx - AIR.x) < AIR.w / 2 && Math.abs(wz - AIR.z) < AIR.d / 2;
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
