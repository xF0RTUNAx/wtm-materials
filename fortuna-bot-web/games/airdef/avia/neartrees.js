// «Северный рубеж», вид от ЗРК (Mark 2026-12-07: «около пво не было мыло»): деревья вблизи - свои 3D-модели зимнего набора основной игры
// (models/trees_w.glb: ели w_fir1 / w_fir3 / w_fir_b, сосны w_pine1 / w_pine2, береза, дуб; уровни @0 / @1 / @2), а не карточки forest.js.
// Где стоят - по кронам на зимнем фото (тот же признак, что treeK: тёмное и зеленоватое; tools/north/snow.py оставил кроны только в лесу BD TOPO),
// клетки S м в радиусе R; forest.js в этом радиусе карточек не ставит (опция nearCut - uniform uNearR, край растворяется штриховкой).
// Пересчёт - сдвиг камеры на S м; раскладка клетки считается один раз. Выше HMAX над землёй - выкл. (сверху хватает карточек).
//   const nt = createNearTrees({ scene, AU: terr.uniforms, H: city.groundH, W: WJ, base: WD, phone }); каждый кадр: nt.update(camera); nt.R - радиус
/* global THREE */
import { wantModel, modelLoaded, anyModel, setModelBase } from '../models.js?v=20261206b';
import { assetsBase } from '../offline.js?v=20261206b';
import { coverMat } from './cover.js?v=20261206b';

// [модель, высота модели м, вес]: в горах - ели и сосны, лиственных мало
// осень («Туманная топь», swamp-render.js: autumn) - models/trees_a.glb: дубы, буки-липы, клёны, берёзы, сосны посадок; сухое дерево изредка
const SPA = [['a_oak', 10.36, 30], ['a_oak_h', 9.6, 12], ['tr_pine', 12.71, 14], ['tr_pine_b', 14.5, 10], ['a_birch', 13, 12], ['a_maple', 11.2, 6], ['a_lime', 9.52, 5], ['pr_deadtree', 10, 2]];
const SP = [['w_fir1', 9.31, 30], ['w_fir_b', 11.5, 22], ['w_fir3', 8.1, 16], ['w_pine1', 16.89, 14], ['w_pine2', 19.62, 10], ['w_birch', 12.4, 5], ['w_oak', 10.6, 3]];
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// крона на зимнем фото (sRGB 0…1, среднее 2 м): доля 0…1
export function crownK(r, g, b) {
  const lr = r ** 2.2, lg = g ** 2.2, lb = b ** 2.2, L = 0.3 * lr + 0.59 * lg + 0.11 * lb, gr = lg / Math.max(1e-3, 0.5 * (lr + lb));
  const s = (a, c, x) => { const t = Math.min(1, Math.max(0, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
  return (1 - s(0.06, 0.14, L)) * s(0.98, 1.1, gr);
}
// осеннее фото (Монт-д'Аре): кроны темнее и зеленее бурого вереска, и неровные (sd - разброс √L в окне ~6 м): гладкие луга не берёт
export function crownA(r, g, b, sd) {
  const lr = r ** 2.2, lg = g ** 2.2, lb = b ** 2.2, L = 0.3 * lr + 0.59 * lg + 0.11 * lb, gr = lg / Math.max(1e-3, 0.5 * (lr + lb));
  const s = (a, c, x) => { const t = Math.min(1, Math.max(0, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
  return (1 - s(0.035, 0.075, L)) * s(1.0, 1.15, gr) * s(0.05, 0.12, sd);
}

export function createNearTrees({ scene, AU, H, W, base, phone = false, R = phone ? 120 : 220, S = phone ? 8.5 : 6.5, HMAX = 60, block = null, LV = phone ? [20, 60] : [45, 110], snow = 0.7, autumn = false }) { // LV: уровень 0 ближе LV[0] м, 1 - до LV[1], дальше 2 (уровень 0 ~10 тыс. треугольников, 1 ~3 тыс., 2 ~0,4 тыс.)
  const F = W.orthoF, T0 = W.orthoT, tiles = new Map(), SPX = autumn ? SPA : SP, SET = autumn ? 'trees_a' : 'trees_w';
  let dirty = false;
  function tileData(dir, o, i, j, px) {
    const k = dir + i + '_' + j; let t = tiles.get(k); if (t) return t.d;
    tiles.set(k, t = { d: null });
    fetch(`${base}${dir}/${i}_${j}.${o.fmt || 'webp'}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then((b) => createImageBitmap(b, { resizeWidth: px, resizeHeight: px, resizeQuality: 'medium' }))
      .then((bm) => { const cv = new OffscreenCanvas(px, px), cx = cv.getContext('2d'); cx.drawImage(bm, 0, 0); bm.close(); t.d = { px, a: cx.getImageData(0, 0, px, px).data }; dirty = true; })
      .catch(() => { t.d = { px: 0 }; });
    return null;
  }
  function photoAt(x, z) { // среднее ~2 м; null - грузится, false - фото нет
    for (const [dir, o, px] of [['ortho-f', F, 256], ['ortho', T0, 512]]) {
      if (!o) continue; const fi = (x - o.x0) / o.tile, fj = (z - o.z0) / o.tile, i = Math.floor(fi), j = Math.floor(fj);
      if (o.box && (i < o.box[0] || j < o.box[1] || i >= o.box[2] || j >= o.box[3])) continue;
      const d = tileData(dir, o, i, j, px); if (!d) return null; if (!d.px) continue;
      const u = Math.min(d.px - 2, Math.floor((fi - i) * d.px)), v = Math.min(d.px - 2, Math.floor((fj - j) * d.px)), st = Math.max(1, Math.round(2 * d.px / o.tile)); let r = 0, g = 0, b = 0;
      for (let dv = 0; dv < st; dv++) for (let du = 0; du < st; du++) { const q = ((Math.min(d.px - 1, v + dv)) * d.px + Math.min(d.px - 1, u + du)) * 4; r += d.a[q]; g += d.a[q + 1]; b += d.a[q + 2]; }
      const nn = st * st * 255; if (!autumn) return [r / nn, g / nn, b / nn];
      let m1 = 0, m2 = 0, nq = 0; const w0 = Math.max(1, Math.round(3 * st)); // осень: разброс √L в окне ~3 клетки по 2 м
      for (let dv = -w0; dv <= w0; dv += Math.max(1, st >> 1)) for (let du = -w0; du <= w0; du += Math.max(1, st >> 1)) { const q = (Math.min(d.px - 1, Math.max(0, v + dv)) * d.px + Math.min(d.px - 1, Math.max(0, u + du))) * 4, l = Math.sqrt(0.3 * (d.a[q] / 255) ** 2.2 + 0.59 * (d.a[q + 1] / 255) ** 2.2 + 0.11 * (d.a[q + 2] / 255) ** 2.2); m1 += l; m2 += l * l; nq++; }
      m1 /= nq; return [r / nn, g / nn, b / nn, Math.sqrt(Math.max(0, m2 / nq - m1 * m1)) / Math.max(m1, 1e-3)];
    }
    return false;
  }
  const ws = SPX.reduce((s, e) => s + e[2], 0), pickSp = (t) => { t *= ws; for (let k = 0; k < SPX.length; k++) { t -= SPX[k][2]; if (t <= 0) return k; } return 0; };
  const cells = new Map(), EMPTY = [];
  function cellOf(i, j) { // [вид, x, y, z, поворот, масштаб] или пусто
    const ck = i * 65536 + j, e = cells.get(ck); if (e) return e.a;
    const rr = rnd(((i * 83492791) ^ (j * 2971215073)) >>> 0), x = (i + 0.15 + 0.7 * rr()) * S, z = (j + 0.15 + 0.7 * rr()) * S, ph = photoAt(x, z);
    if (ph === null) return EMPTY;
    const ent = { x, z, a: EMPTY }; cells.set(ck, ent);
    if (!ph || (autumn ? crownA(...ph) : crownK(...ph)) < rr() * 0.85 + 0.12 || (block && block(x, z))) return EMPTY;
    const k = pickSp(rr()), hgt = 9 + 10 * rr() + 4 * rr(); // высота в игре, м - как у карточек forest.js (8…24)
    return (ent.a = [k, x, H(x, z) - 0.25, z, rr() * 6.2832, hgt / SPX[k][1]]);
  }
  // наборы: вид × уровень × часть (кора / хвоя) - InstancedMesh
  const sets = SPX.map(() => [0, 1, 2].map(() => ({ meshes: [], n: 0, cap: 128, arr: new Float32Array(128 * 16), col: new Float32Array(128 * 3) })));
  let ready = false, lx = 1e9, lz = 1e9, lyaw = 1e9;
  setModelBase(assetsBase()); wantModel(SET);
  function attach() {
    const grp = anyModel(SET); if (!grp) return;
    grp.traverse((c) => {
      if (!c.isMesh) return; const m = /^([a-z]+_[a-z0-9_]+)@(\d)\|/.exec(c.name); if (!m) return;
      const k = SPX.findIndex((s) => s[0] === m[1]), l = +m[2]; if (k < 0 || l > 2) return;
      const card = !!c.material.alphaTest || c.material.transparent, mat = coverMat(AU, c.material.map, card, R, snow); mat.uniforms.uCvK.value = card ? 0.75 : 0.9;
      const st = sets[k][l], im = new THREE.InstancedMesh(c.geometry, mat, st.cap);
      im.instanceMatrix = new THREE.InstancedBufferAttribute(st.arr, 16).setUsage(THREE.DynamicDrawUsage); im.instanceColor = new THREE.InstancedBufferAttribute(st.col, 3).setUsage(THREE.DynamicDrawUsage);
      im.count = 0; im.visible = false; im.frustumCulled = false; im.name = 'neartree_' + m[1] + '@' + l; scene.add(im); st.meshes.push(im);
    });
    ready = true;
  }
  function update(cam) {
    if (!ready) { if (modelLoaded(SET)) attach(); if (!ready) return; }
    const p = cam.position, ph = p.y - H(p.x, p.z);
    if (ph > HMAX) { for (const L of sets) for (const st of L) for (const m of st.meshes) m.visible = false; lx = 1e9; return; }
    // за спиной камеры - не ставим (поворот больше ~8° - пересчёт)
    const e = cam.matrixWorld.elements, fdx = -e[8], fdy = -e[9], fdz = -e[10], hh = Math.hypot(fdx, fdz); let fx = 0, fz = 0, cosL = -2;
    if (Math.abs(fdy) < 0.8 && hh > 1e-3) { fx = fdx / hh; fz = fdz / hh; const hf = Math.atan(Math.tan((cam.fov || 60) * Math.PI / 360) * (cam.aspect || 1.8)); cosL = Math.cos(Math.min(Math.PI, hf + 0.4)); }
    const yaw = cosL > -2 ? Math.atan2(fx, fz) : 0, turned = Math.abs(Math.atan2(Math.sin(yaw - lyaw), Math.cos(yaw - lyaw))) > 0.14;
    if (!dirty && !turned && Math.abs(p.x - lx) < S && Math.abs(p.z - lz) < S) return; lx = p.x; lz = p.z; lyaw = yaw; dirty = false;
    for (const L of sets) for (const st of L) st.n = 0;
    const i0 = Math.floor((p.x - R) / S), i1 = Math.floor((p.x + R) / S), j0 = Math.floor((p.z - R) / S), j1 = Math.floor((p.z + R) / S), R2 = R * R;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = cellOf(i, j); if (!c.length) continue;
      const dx = c[1] - p.x, dz = c[3] - p.z, d2 = dx * dx + dz * dz; if (d2 > R2) continue;
      const d = Math.sqrt(d2); if (d < 7) continue; /* не в точке камеры (место ЗРК) */ if (cosL > -2 && d > 20 && dx * fx + dz * fz < cosL * d) continue;
      const l = d < LV[0] ? 0 : d < LV[1] ? 1 : 2, st = sets[c[0]][l];
      if (st.n >= st.cap) { st.cap *= 2; const a = new Float32Array(st.cap * 16), cl = new Float32Array(st.cap * 3); a.set(st.arr); cl.set(st.col); st.arr = a; st.col = cl; st.grow = true; }
      const q = st.n++, a = st.arr, s = c[5], cs = Math.cos(c[4]) * s, sn = Math.sin(c[4]) * s, b = q * 16;
      a[b] = cs; a[b + 1] = 0; a[b + 2] = -sn; a[b + 3] = 0; a[b + 4] = 0; a[b + 5] = s; a[b + 6] = 0; a[b + 7] = 0; a[b + 8] = sn; a[b + 9] = 0; a[b + 10] = cs; a[b + 11] = 0; a[b + 12] = c[1]; a[b + 13] = c[2]; a[b + 14] = c[3]; a[b + 15] = 1;
      const v = 0.9 + 0.2 * ((c[4] * 7.31) % 1); st.col[q * 3] = v; st.col[q * 3 + 1] = v; st.col[q * 3 + 2] = v;
    }
    if (cells.size > 4 * Math.PI * (R / S) ** 2) { const FF = (2 * R) ** 2; for (const [k, ce] of cells) if ((ce.x - p.x) ** 2 + (ce.z - p.z) ** 2 > FF) cells.delete(k); }
    for (const L of sets) for (const st of L) {
      if (!st.meshes.length) continue;
      if (st.grow) { st.grow = false; for (const m of st.meshes) { m.instanceMatrix = new THREE.InstancedBufferAttribute(st.arr, 16).setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(st.col, 3).setUsage(THREE.DynamicDrawUsage); } }
      else if (st.n) for (const m of st.meshes) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
      for (const m of st.meshes) { m.count = st.n; m.visible = st.n > 0; }
    }
  }
  return { update, R, get count() { return sets.reduce((s, L) => s + L.reduce((t, st) => t + st.n, 0), 0); }, get ready() { return ready; } };
}
