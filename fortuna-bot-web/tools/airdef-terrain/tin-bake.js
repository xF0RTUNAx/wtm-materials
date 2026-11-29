// Сетка земли «по форме» (Mark 2026-11-29: горы вдали угловатые, телефон упирается в треугольники): густая сетка рельефа SEG² (шаг 31 м)
// упрощается RTIN (rtin.js) с допуском по высоте - ровный город сворачивается в крупные треугольники, склоны и силуэты гор остаются.
// Хранится только форма: какие узлы густой сетки остались (номера i, j) и треугольники; высоты игра считает формулой карты в этих узлах
// (city-render.js tinGeometry), так что правка формулы рельефа не ломает землю - а если узлы разъехались с формулой, проверка по
// контрольным точкам вернёт прежнюю равномерную сетку.
//   deno run -A tools/airdef-terrain/tin-bake.js [city winter autumn]
// → games/airdef/terrain/tin_<карта>_<lo|hi>.bin + tin.json. lo - телефон (допуск 1 м), hi - ПК (0,5 м).
const ROOT = new URL('../../games/airdef/', import.meta.url);
import { rtin } from './rtin.js';
const { CITY, buildCity } = await import(new URL('city.js', ROOT).href);
const { buildWinter } = await import(new URL('map-winter.js', ROOT).href);
const { buildAutumn } = await import(new URL('map-autumn.js', ROOT).href);
const SEG = 1024, HALF = CITY.HALF, ST = 2 * HALF / SEG, N1 = SEG + 1;
const LODS_BY = { city: { lo: 0.75, hi: 0.3 }, winter: { lo: 10, hi: 2 }, autumn: { lo: 4, hi: 1.5 } }; // допуск, м: зима изрезана - на 1 м вышло бы 870 тыс. треугольников (сейчас на телефоне 280² - ошибка до 118 м)
const maps = Deno.args.length ? Deno.args : ['city', 'winter', 'autumn'];
const OUT = new URL('terrain/', ROOT); Deno.mkdirSync(OUT, { recursive: true });
const jsonUrl = new URL('tin.json', OUT); let J = {}; try { J = JSON.parse(Deno.readTextFileSync(jsonUrl)); } catch (_) { /* новый */ }
for (const map of maps) {
  const t0 = performance.now(), city = map === 'winter' ? buildWinter(1) : map === 'autumn' ? buildAutumn(1) : buildCity(1), gh = city.groundH;
  const pos = new Float32Array(N1 * N1 * 3); let y0 = 1e9, y1 = -1e9;
  for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) { const x = -HALF + i * ST, z = -HALF + j * ST, y = gh(x, z), o = (j * N1 + i) * 3; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const idx = new Uint32Array(SEG * SEG * 6); let k = 0;
  for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) { const a = j * N1 + i, b = a + 1, c = a + N1, d = c + 1; if ((i + j) & 1) { idx[k++] = a; idx[k++] = c; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = b; } else { idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; } }
  const ext = Math.max(2 * HALF, y1 - y0), entry = { seg: SEG, half: HALF, lods: {} };
  for (const [lod, tol] of Object.entries(LODS_BY[map] || LODS_BY.city)) {
    // RTIN (rtin.js): ошибка по высоте не больше tol (meshopt мерил по нормали и выворачивал треугольники на крутых склонах зимы - «плита» над кустами)
    const hv = new Float32Array(N1 * N1); for (let q = 0; q < N1 * N1; q++) hv[q] = pos[q * 3 + 1];
    const R = rtin(hv, N1, tol), vs = Array.from(R.nodes), out = new Uint32Array(R.tris.length); for (let q = 0; q < out.length; q++) out[q] = vs[R.tris[q]];
    { const a = out[0], b = out[1], c = out[2], s2 = (pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2]) - (pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[c * 3] - pos[a * 3]); if (s2 > 0) for (let q = 0; q < out.length; q += 3) { const t = out[q + 1]; out[q + 1] = out[q + 2]; out[q + 2] = t; } } // нормали - вверх
    const remap = new Int32Array(N1 * N1).fill(-1); for (let q = 0; q < vs.length; q++) remap[vs[q]] = q;
    const nv = vs.length, big = nv > 65535, tri = big ? new Uint32Array(out.length) : new Uint16Array(out.length); for (let q = 0; q < out.length; q++) tri[q] = remap[out[q]];
    // настоящая ошибка по высоте: каждый узел густой сетки - против плоскости треугольника упрощённой сетки над ним (корзины 64 × 64)
    const B = 64, bw = 2 * HALF / B, bins = Array.from({ length: B * B }, () => []); const P = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    for (let t = 0; t < out.length; t += 3) { const a = P(out[t]), b = P(out[t + 1]), c = P(out[t + 2]); const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0], c[0]) + HALF) / bw)), i1 = Math.min(B - 1, Math.floor((Math.max(a[0], b[0], c[0]) + HALF) / bw)), j0 = Math.max(0, Math.floor((Math.min(a[2], b[2], c[2]) + HALF) / bw)), j1 = Math.min(B - 1, Math.floor((Math.max(a[2], b[2], c[2]) + HALF) / bw)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) bins[j * B + i].push(t); }
    let maxE = 0, sumE = 0, cnt = 0, miss = 0;
    for (let j = 0; j < N1; j += 2) for (let i = 0; i < N1; i += 2) { const x = -HALF + i * ST, z = -HALF + j * ST, y = pos[(j * N1 + i) * 3 + 1], bi = Math.min(B - 1, Math.floor((x + HALF) / bw)), bj = Math.min(B - 1, Math.floor((z + HALF) / bw)); let h = null;
      for (const t of bins[bj * B + bi]) { const a = P(out[t]), b = P(out[t + 1]), c = P(out[t + 2]); const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) continue; const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, l3 = 1 - l1 - l2; if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) { h = l1 * a[1] + l2 * b[1] + l3 * c[1]; break; } }
      if (h === null) { miss++; continue; } const e = Math.abs(h - y); maxE = Math.max(maxE, e); sumE += e; cnt++; }
    const gi = new Uint16Array(nv), gj = new Uint16Array(nv); for (let q = 0; q < nv; q++) { gi[q] = vs[q] % N1; gj[q] = Math.floor(vs[q] / N1); }
    const head = new Uint32Array([0x4e495431, nv, tri.length, big ? 1 : 0]), file = `tin_${map}_${lod}.bin`; // «1TIN»
    const buf = new Uint8Array(16 + nv * 4 + tri.byteLength); buf.set(new Uint8Array(head.buffer), 0); buf.set(new Uint8Array(gi.buffer), 16); buf.set(new Uint8Array(gj.buffer), 16 + nv * 2); buf.set(new Uint8Array(tri.buffer), 16 + nv * 4);
    Deno.writeFileSync(new URL(file, OUT), buf);
    entry.lods[lod] = { file, tris: tri.length / 3, verts: nv, tol, maxErr: +maxE.toFixed(2), meanErr: +(sumE / Math.max(1, cnt)).toFixed(3), bytes: buf.length };
    console.log(`${map} ${lod}: допуск ${tol} м → ${tri.length / 3} треуг., ${nv} узлов, ошибка макс ${maxE.toFixed(2)} м, средн ${(sumE / Math.max(1, cnt)).toFixed(3)} м${miss ? `, вне сетки ${miss}` : ''}, ${(buf.length / 1e6).toFixed(2)} МБ`);
  }
  // контрольные точки (игра сверяет формулу с запечённой картой: разъехалось - прежняя сетка)
  entry.check = []; for (let q = 0; q < 24; q++) { const i = (q * 389 + 17) % N1, j = (q * 613 + 101) % N1; entry.check.push([i, j, +pos[(j * N1 + i) * 3 + 1].toFixed(3)]); }
  J[map] = entry; console.log(`${map}: ${Math.round(performance.now() - t0)} мс`);
}
Deno.writeTextFileSync(jsonUrl, JSON.stringify(J, null, 1) + '\n');
