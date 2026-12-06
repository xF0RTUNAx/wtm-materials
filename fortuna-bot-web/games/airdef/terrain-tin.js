// Земля «по форме» (Mark 2026-11-29: «горы вдали некрасивые», телефон упирается в треугольники): вместо равномерной сетки (телефон 280² -
// шаг 114 м, гребни гор срезаны до 118 м) - сетка, упрощённая заранее с допуском по высоте (tools/airdef-terrain/tin-bake.js): ровный
// город - крупными треугольниками, склоны и силуэты гор - с изгибами. В файле только форма (узлы густой сетки 1024² и треугольники),
// высоты - формулой карты здесь же; формула разъехалась с файлом (контрольные точки) - null, остаётся прежняя сетка. ?tin=0 - без неё.
/* global THREE */
import { assetsBase, cachedFetch } from './offline.js?v=20261206b';
const TIN_ON = typeof location === 'undefined' || !/[?&]tin=0/.test(location.search);

// загрузить форму для карты (lod: 'lo' - телефон, 'hi' - ПК); не пришла за ms - null
export const tinUrl = (file) => assetsBase() + `terrain/${file}?v=20261129a`; // тот же адрес, что у loadTin («Скачать всё заранее»)
export async function loadTin(map, lod, ms = 6000) {
  if (!TIN_ON) return null;
  const job = (async () => {
    const J = await (await cachedFetch(tinUrl('tin.json'))).json(), E = J[map], L = E && E.lods[lod]; if (!L) return null;
    const r = await cachedFetch(tinUrl(L.file)); if (!r.ok) return null;
    const buf = await r.arrayBuffer(), h = new Uint32Array(buf, 0, 4); if (h[0] !== 0x4e495431) return null;
    const nv = h[1], ni = h[2];
    return { seg: E.seg, half: E.half, check: E.check, nv, gi: new Uint16Array(buf, 16, nv), gj: new Uint16Array(buf, 16 + nv * 2, nv), idx: h[3] ? new Uint32Array(buf, 16 + nv * 4, ni) : new Uint16Array(buf, 16 + nv * 4, ni) };
  })().catch((e) => { console.warn('земля по форме не загрузилась:', e.message); return null; });
  return Promise.race([job, new Promise((ok) => setTimeout(() => ok(null), ms))]);
}

// геометрия и высота её поверхности: { g, H(x, z) }; gh - формула высоты карты; half - половина карты (для uv, как у прежней сетки)
export function tinBuild(T, gh, half) {
  if (!T || !T.nv) return null;
  const st = 2 * T.half / T.seg;
  for (const [i, j, h] of T.check || []) if (!(Math.abs(gh(-T.half + i * st, -T.half + j * st) - h) < 0.05)) { console.warn('земля по форме: формула рельефа разъехалась с файлом - прежняя сетка'); return null; }
  const n = T.nv, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let q = 0; q < n; q++) { const x = -T.half + T.gi[q] * st, z = -T.half + T.gj[q] * st; pos[q * 3] = x; pos[q * 3 + 1] = gh(x, z); pos[q * 3 + 2] = z; uv[q * 2] = (x + half) / (2 * half); uv[q * 2 + 1] = (z + half) / (2 * half); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(T.idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
  // высота поверхности (по ней ставятся дома, деревья, машины ПВО): корзины 62,5 м со списками треугольников; последний найденный - первым
  const B = 512, bw = 2 * T.half / B, I = T.idx, nt = I.length / 3, cnt = new Uint32Array(B * B + 1);
  const box = (t, f) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = 0; k < 3; k++) { const v = I[t * 3 + k]; x0 = Math.min(x0, pos[v * 3]); x1 = Math.max(x1, pos[v * 3]); z0 = Math.min(z0, pos[v * 3 + 2]); z1 = Math.max(z1, pos[v * 3 + 2]); }
    const i0 = Math.max(0, Math.floor((x0 + T.half) / bw)), i1 = Math.min(B - 1, Math.floor((x1 + T.half) / bw)), j0 = Math.max(0, Math.floor((z0 + T.half) / bw)), j1 = Math.min(B - 1, Math.floor((z1 + T.half) / bw));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * B + i); };
  for (let t = 0; t < nt; t++) box(t, (b) => { cnt[b + 1]++; });
  for (let b = 0; b < B * B; b++) cnt[b + 1] += cnt[b];
  const fill = cnt.slice(0, B * B), list = new Int32Array(cnt[B * B]); for (let t = 0; t < nt; t++) box(t, (b) => { list[fill[b]++] = t; });
  let lastT = 0;
  const inT = (t, x, z) => { const a = I[t * 3] * 3, c1 = I[t * 3 + 1] * 3, c2 = I[t * 3 + 2] * 3;
    const ax = pos[a], az = pos[a + 2], bx = pos[c1], bz = pos[c1 + 2], cx = pos[c2], cz = pos[c2 + 2];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) return null;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
    return l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6 ? l1 * pos[a + 1] + l2 * pos[c1 + 1] + l3 * pos[c2 + 1] : null; };
  const H = (x, z) => {
    { const h = inT(lastT, x, z); if (h !== null) return h; }
    const bi = Math.floor((x + T.half) / bw), bj = Math.floor((z + T.half) / bw); if (bi < 0 || bj < 0 || bi >= B || bj >= B) return gh(x, z);
    const b = bj * B + bi;
    for (let k = cnt[b]; k < cnt[b + 1]; k++) { const h = inT(list[k], x, z); if (h !== null) { lastT = list[k]; return h; } }
    return gh(x, z);
  };
  return { g, H, tris: nt };
}
