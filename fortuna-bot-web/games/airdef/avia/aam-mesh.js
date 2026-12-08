// «Авиа бой»: модели ракет сборщиков (avia/aam/<model>.glb, на сайте - R2) и подвеска на пилоны - общие для боя (combat.js) и ангара (hangar.js)
/* global THREE */
import { assetsBase } from '../offline.js?v=20261208a';

// ── наши модели ракет: glb → группа (меши с узлами, PBR-текстуры из файла) ──
const AAMC = {};
export function aamModel(name) {
  if (!name) return Promise.resolve(null);
  return AAMC[name] || (AAMC[name] = fetch(assetsBase() + `avia/aam/${name}.glb`) /* ракеты: на сайте - из хранилища R2 */.then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(name)))).then(buildGlb).catch((e) => { console.warn('ракета без модели:', e.message); return null; }));
}
async function buildGlb(buf) {
  const dv = new DataView(buf), jl = dv.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 28 + jl;
  const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = (i) => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView], C = T[a.componentType], o = bin + (bv.byteOffset || 0) + (a.byteOffset || 0); return new C(buf.slice(o, o + a.count * NC[a.type] * C.BYTES_PER_ELEMENT)); };
  const imgs = await Promise.all((J.images || []).map((im) => { const bv = J.bufferViews[im.bufferView], o = bin + (bv.byteOffset || 0); return createImageBitmap(new Blob([buf.slice(o, o + bv.byteLength)], { type: im.mimeType })).catch(() => null); }));
  const tex = (ti, srgb) => { if (ti === undefined || !J.textures[ti] || !imgs[J.textures[ti].source]) return null; const t = new THREE.Texture(imgs[J.textures[ti].source]); t.flipY = false; if (srgb) t.encoding = THREE.sRGBEncoding; t.needsUpdate = true; return t; };
  const mats = (J.materials || []).map((m) => { const p = m.pbrMetallicRoughness || {}, orm = tex(p.metallicRoughnessTexture && p.metallicRoughnessTexture.index);
    return new THREE.MeshStandardMaterial({ map: tex(p.baseColorTexture && p.baseColorTexture.index, true), normalMap: tex(m.normalTexture && m.normalTexture.index), normalScale: new THREE.Vector2(1, -1), roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide }); });
  const node = (ni) => { const n = J.nodes[ni], o = new THREE.Group();
    if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale);
    if (n.mesh !== undefined) for (const p of J.meshes[n.mesh].primitives) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(acc(p.attributes.POSITION), 3));
      if (p.attributes.NORMAL !== undefined) g.setAttribute('normal', new THREE.BufferAttribute(acc(p.attributes.NORMAL), 3)); if (p.attributes.TEXCOORD_0 !== undefined) g.setAttribute('uv', new THREE.BufferAttribute(acc(p.attributes.TEXCOORD_0), 2));
      if (p.indices !== undefined) g.setIndex(new THREE.BufferAttribute(acc(p.indices), 1)); o.add(new THREE.Mesh(g, mats[p.material] || new THREE.MeshStandardMaterial())); }
    for (const c of n.children || []) o.add(node(c)); return o; };
  const root = new THREE.Group(); for (const ni of J.scenes[J.scene || 0].nodes) root.add(node(ni)); return mergeByMat(root);
}
// модель ракеты сборщика - десятки мешей (корпус, рули, кольца, швы): шесть ракет на подвеске давали ~100 вызовов отрисовки на самолёт (замер 2026-12-01).
// Ракета не двигает своих частей - склеиваю всё в один меш на материал (как было на вид, вызовов в 10-20 раз меньше; в онлайне - на каждом самолёте)
function mergeByMat(root) {
  root.updateMatrixWorld(true); const by = new Map();
  root.traverse((o) => { if (!o.isMesh) return; const g = o.geometry.clone().applyMatrix4(o.matrixWorld); (by.get(o.material) || by.set(o.material, []).get(o.material)).push(g); });
  const out = new THREE.Group();
  for (const [mat, gs] of by) {
    let nv = 0, ni = 0; const hasUV = gs.some((g) => g.attributes.uv); for (const g of gs) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), UV = hasUV ? new Float32Array(nv * 2) : null, I = new Uint32Array(ni); let v0 = 0, i0 = 0;
    for (const g of gs) { const n = g.attributes.position.count; P.set(g.attributes.position.array, v0 * 3); if (g.attributes.normal) N.set(g.attributes.normal.array, v0 * 3); if (UV && g.attributes.uv) UV.set(g.attributes.uv.array, v0 * 2);
      if (g.index) { const ix = g.index.array; for (let k = 0; k < ix.length; k++) I[i0 + k] = ix[k] + v0; i0 += ix.length; } else { for (let k = 0; k < n; k++) I[i0 + k] = v0 + k; i0 += n; } v0 += n; }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); if (UV) G.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); G.setIndex(new THREE.BufferAttribute(I, 1));
    out.add(new THREE.Mesh(G, mat));
  }
  return out;
}

// длина ракеты (specs «Длина / диаметр»: «2,83 м / 127 мм»), м - для пусковой балки под пилоном
export const mslLen = (M) => { const s = (M.specs || []).find(([k]) => /длина/i.test(k)), m = s && /([\d,]+)\s*м\s*\//.exec(s[1]); return m ? +m[1].replace(',', '.') : 3; };
export const railGeo = new THREE.BoxGeometry(0.07, 0.1, 1), railMat = new THREE.MeshStandardMaterial({ color: 0x3c4043, roughness: 0.7, metalness: 0.3 });
export const mslR = (M) => { if (M._r) return M._r; const s = (M.specs || []).find(([k]) => /диаметр/i.test(k)), mm = s && /\/\s*([\d,]+)\s*мм/.exec(s[1]); return (M._r = (mm ? +mm[1].replace(',', '.') / 2000 : 0.09) * 1.5); };

// подвеска (Mark 2026-12-02: «ракеты не висят на подвесах»): места - точки пилонов модели (stations, |x| > 1 - крыло), лёгкие тепловые - на внешние
// (Су-25, МиГ-29: Р-60М / Р-73 снаружи), остальные - от фюзеляжа; пары левый-правый - соседние после сортировки по |x|, затем x.
// Ракета - вплотную под пусковой балкой (АПУ / LAU), балка - от пилона до корпуса, она остаётся на пилоне после пуска.
// root - модель самолёта (оси модели, метры), keys - ключи каталога ракет, spec(k) - запись каталога (kind, mass, specs, model);
// noMesh - только места (ракеты в отсеках); onMesh(mt) - ракета пришла. Возвращает [{ st, key, rail, mesh }] по порядку keys.
export function hangAAM(root, stations, keys, spec, { noMesh = false, onMesh = null } = {}) {
  const st = (stations || []).filter((v) => Math.abs(v.x) > 1).sort((a, b) => Math.abs(a.x) - Math.abs(b.x) || a.x - b.x);
  const uniq = []; for (const v of st) if (!uniq.some((u) => u.distanceTo(v) < 0.3)) uniq.push(v);
  const light = (k) => spec(k).kind === 'ir' && (spec(k).mass || 90) < 120, idx = keys.map((k, i) => i), slot = new Array(keys.length).fill(null); let lo = 0, hi = uniq.length - 1;
  for (const i of idx.filter((i) => !light(keys[i]))) if (lo <= hi) slot[i] = uniq[lo++];
  const L = idx.filter((i) => light(keys[i])); for (let j = 0; j < L.length; j += 2) { if (lo > hi) break; const b = hi - 1 >= lo ? hi - 1 : hi; slot[L[j]] = uniq[b]; if (L[j + 1] !== undefined && hi !== b) slot[L[j + 1]] = uniq[hi]; hi = b - 1; }
  // сдвоенные балки (Mark 2026-12-03: ракет у младших рангов больше): лёгких тепловых больше, чем мест, - вторая на тот же пилон лёгкой,
  // бок о бок (АПУ-60-2 у Р-60М, LAU-105 у AIM-9): обе сдвигаются от оси пилона на 3,5 радиуса
  const twin = [...new Set(L.map((i) => slot[i]).filter(Boolean))]; let q = 0;
  for (const i of L) if (!slot[i] && q < twin.length) slot[i] = twin[q++];
  const mounts = keys.map((k, i) => ({ st: slot[i], key: k, rail: null, mesh: null, dx: 0 }));
  for (const mt of mounts) { if (!mt.st) continue; const same = mounts.filter((o) => o.st === mt.st); if (same.length < 2) continue; const r = mslR(spec(mt.key)) / 1.5, sx = Math.sign(mt.st.x) || 1; mt.dx = (same.indexOf(mt) ? 1 : -1) * sx * r * 3.5; } /* ≈ 0,21 м у Р-60М: оперение не задевает соседку */
  if (noMesh) return mounts;
  for (const mt of mounts) { if (!mt.st) continue; const M = spec(mt.key), r = mslR(M) / 1.5, len = mslLen(M), gap = 0.09;
    mt.rail = new THREE.Mesh(railGeo, railMat); mt.rail.scale.set(1, gap / 0.1, Math.min(2.2, len * 0.6)); mt.rail.position.copy(mt.st); mt.rail.position.x += mt.dx; mt.rail.position.y -= gap / 2; root.add(mt.rail);
    aamModel(M.model).then((t) => { if (!t || !mt.st) return; mt.mesh = t.clone(); mt.mesh.position.copy(mt.st); mt.mesh.position.x += mt.dx; mt.mesh.position.y -= gap + r; root.add(mt.mesh); if (onMesh) onMesh(mt); }); }
  return mounts;
}
