// Клип уборки шасси из glb сборщика → таблица движения частей для игры (games/airdef/models/<ключ>.anim.json).
//   deno run -A tools/airdef-models/gear-anim.js <исходный glb сборщика> <ключ модели в игре, напр. e_su27_gear> [--n 61] [--clip gear]
// В исходнике: стойки, колёса, подкосы, створки - узлы с анимацией (кадр 0 - выпущено, последний - убрано). Игра узлов не хранит:
// prepare.js сливает меши в координаты модели (по позе узлов в файле) и делит их на части по имени узла (groups: gearGroups).
// Поэтому для каждой части (самый глубокий узел с анимацией над мешем) пишем, куда она сдвинута и повёрнута относительно позы
// в файле: D(t) = W(t) · W(файл)^-1 в осях исходника, n кадров равномерно по клипу (перенос + кватернион). Сдвиг осей исходника
// к осям игры (prepare.js центрует модель) игра считает сама по габаритам: в файле - габариты исходника (bb).
import { readGlb, accessor, flatten, bbox } from './glb.js';

const A = Deno.args, opt = (k, d) => { const i = A.indexOf(k); return i >= 0 ? A[i + 1] : d; };
const pos = A.filter((a, i) => !a.startsWith('--') && !(i > 0 && A[i - 1].startsWith('--')));
const [SRC, KEY] = pos, N = +opt('--n', 61), CLIP = opt('--clip', 'gear');
if (!SRC || !KEY || !/^[a-z0-9_]+$/.test(KEY)) { console.log('использование: gear-anim.js <glb сборщика> <ключ, напр. e_su27_gear> [--n 61] [--clip gear]'); Deno.exit(1); }
const g = readGlb(Deno.readFileSync(SRC)), J = g.json;
if (!J.animations || !J.animations.length) { console.log('✕ в файле нет анимаций'); Deno.exit(1); }

// клип: анимация с именем clip; нет - все анимации файла вместе (Blender иногда выгружает действие каждого объекта отдельно)
let anims = J.animations.filter((a) => a.name === CLIP); if (!anims.length) anims = J.animations.filter((a) => new RegExp(CLIP, 'i').test(a.name || '')); if (!anims.length) anims = J.animations;
const ch = new Map(); let T1 = 0; // узел → { translation, rotation, scale: { t, v, n, interp } }
for (const an of anims) for (const c of an.channels) {
  const s = an.samplers[c.sampler], t = accessor(g, s.input).data, v = accessor(g, s.output);
  if (c.target.node === undefined || c.target.path === 'weights') continue;
  T1 = Math.max(T1, t[t.length - 1]);
  if (!ch.has(c.target.node)) ch.set(c.target.node, {});
  ch.get(c.target.node)[c.target.path] = { t, v: v.data, n: v.n, interp: s.interpolation || 'LINEAR' };
}
if (!(T1 > 0)) { console.log('✕ клип нулевой длины'); Deno.exit(1); }

// значение канала в момент t (LINEAR / STEP / CUBICSPLINE - у сплайна берём значения ключей, касательные пропускаем)
function sample(c, t) {
  const { t: T, v, n } = c, cs = c.interp === 'CUBICSPLINE', get = (k) => { const o = cs ? (k * 3 + 1) * n : k * n; return Array.from(v.subarray(o, o + n)); };
  if (t <= T[0]) return get(0); if (t >= T[T.length - 1]) return get(T.length - 1);
  let k = 0; while (T[k + 1] < t) k++;
  const a = get(k), b = get(k + 1); if (c.interp === 'STEP') return a;
  const f = (t - T[k]) / (T[k + 1] - T[k]);
  if (n === 4) { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b.forEach((_, i) => (b[i] = -b[i])); d = -d; } // кратчайшая дуга
    if (d > 0.9995) { const r = a.map((x, i) => x + (b[i] - x) * f), l = Math.hypot(...r); return r.map((x) => x / l); }
    const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - f) * th) / s, wb = Math.sin(f * th) / s; return a.map((x, i) => x * wa + b[i] * wb); }
  return a.map((x, i) => x + (b[i] - x) * f);
}
// матрицы 4×4 по столбцам, как в glb.js
const mat = (tr, q, sc) => { const [x, y, z, w] = q, [sx, sy, sz] = sc;
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tr[0], tr[1], tr[2], 1]; };
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const inv = (m) => { // аффинная: R^-1 = обратная 3×3 (масштаб допускается), t' = -R^-1 t
  const [a, b, c, , d, e, f, , g2, h, i] = m, det = a * (e * i - f * h) - d * (b * i - c * h) + g2 * (b * f - c * e);
  const r = [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g2 - d * i) / det, (a * i - c * g2) / det, (c * d - a * f) / det, (d * h - e * g2) / det, (b * g2 - a * h) / det, (a * e - b * d) / det];
  const t = [m[12], m[13], m[14]];
  return [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, -(r[0] * t[0] + r[3] * t[1] + r[6] * t[2]), -(r[1] * t[0] + r[4] * t[1] + r[7] * t[2]), -(r[2] * t[0] + r[5] * t[1] + r[8] * t[2]), 1]; };
const quatOf = (m) => { // из матрицы поворота (масштаб снят по столбцам)
  const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
  const m00 = m[0] / sx, m10 = m[1] / sx, m20 = m[2] / sx, m01 = m[4] / sy, m11 = m[5] / sy, m21 = m[6] / sy, m02 = m[8] / sz, m12 = m[9] / sz, m22 = m[10] / sz, tr = m00 + m11 + m22;
  let q; if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]; }
  return { q, sc: [sx, sy, sz] }; };

// мировые матрицы всех узлов: в позе файла (t = null) и в момент клипа t
const parent = []; J.nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
function world(t) {
  const W = []; const walk = (i, M) => { const n = J.nodes[i], c = t === null ? null : ch.get(i);
    let L; if (n.matrix && !c) L = n.matrix.slice();
    else L = mat(c && c.translation ? sample(c.translation, t) : n.translation || [0, 0, 0], c && c.rotation ? sample(c.rotation, t) : n.rotation || [0, 0, 0, 1], c && c.scale ? sample(c.scale, t) : n.scale || [1, 1, 1]);
    W[i] = mul(M, L); (n.children || []).forEach((k) => walk(k, W[i])); };
  J.scenes[J.scene || 0].nodes.forEach((r) => walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])); return W;
}
// части: самый глубокий узел с анимацией над каждым мешем (сам узел меша - тоже); меши без подвижного предка - неподвижный корпус
const name = (i) => J.nodes[i].name || `#${i}`, partOf = (i) => { for (let k = i; k !== undefined; k = parent[k]) if (ch.has(k)) return k; return null; };
const meshNodes = J.nodes.map((n, i) => (n.mesh !== undefined ? i : -1)).filter((i) => i >= 0), P = new Set(meshNodes.map(partOf).filter((k) => k !== null));
const names = [...P].map(name); if (new Set(names).size !== names.length) { console.log('✕ одинаковые имена подвижных узлов:', names.join(', ')); Deno.exit(1); }
for (const nm of names) if (!/^[A-Za-z0-9_.\-]+$/.test(nm)) { console.log(`✕ имя узла «${nm}»: только латиница, цифры, _ . -`); Deno.exit(1); }

const W0 = world(null), I0 = new Map([...P].map((k) => [k, inv(W0[k])])), parts = {}, r5 = (x) => Math.round(x * 1e5) / 1e5;
let scaleWarn = 0;
for (const k of P) parts[name(k)] = [];
for (let s = 0; s < N; s++) {
  const W = world(T1 * s / (N - 1));
  for (const k of P) { const D = mul(W[k], I0.get(k)), { q, sc } = quatOf(D); if (sc.some((v) => Math.abs(v - 1) > 0.01)) scaleWarn++;
    parts[name(k)].push([D[12], D[13], D[14], ...q].map(r5)); }
}
const all = flatten(g), bb = bbox(Float32Array.from(all.flatMap((m) => Array.from(m.P))));
const out = { clip: anims.map((a) => a.name).join('+'), dur: r5(T1), n: N, bb: [bb.mn.map(r5), bb.mx.map(r5)], parts };
const dst = new URL(`../../games/airdef/models/${KEY}.anim.json`, import.meta.url);
Deno.writeTextFileSync(dst, JSON.stringify(out) + '\n');
console.log(`✓ ${KEY}.anim.json: клип «${out.clip}» ${T1.toFixed(2)} с, ${N} кадров, частей ${names.length}: ${names.join(', ')}`);
if (scaleWarn) console.log(`! у ${scaleWarn} кадров частей масштаб ≠ 1 - в игре учитывается только сдвиг и поворот`);
console.log(`  prepare.js: у записи ${KEY} - groups: gearGroups('${KEY}') (части по этим узлам), затем пересобрать модель`);
