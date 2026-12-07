// «Речной узел»: периферия улиц вдоль настоящих дорог IGN - фонари с урнами, остановки, знаки, баки, автоматы, штакетник, техника в полях
// (tools/river/props.py → avia/world-avignon/props.bin, 16 байт на предмет: x, z float32; поворот uint16 = угол/2π·65536; модель uint8 - индекс в
// world.json river.props.keys; 3 байта запас). Каждая модель - одним набором «моделей вблизи» без процедурной замены (slot 0), как в
// city-render.js streetProps: G.addNear(имя, 0, имя, R·k, xz, матрицы). Поворот - вокруг Y (+X → (cos, −sin), +Z → (sin, cos)), масштаб 1.
// D - то, что отдаёт loadRiver() (D.pb - файл props.bin или null, D.W.river.props.keys), GH(x, z) - высота земли, R - дальность «вблизи» (P.propNear || P.bldNear).
/* global THREE */
const BIG = { v_wtower: 1, m_5g: 1, v_combine: 0.6, v_tractor: 0.5, pr_bstop: 0.45, pr_rstop: 0.45, v_picket: 0.3, sg_main: 0.3, sg_yield: 0.3 }; // дальность - доля R (как в streetProps)
export function riverProps(G, D, GH, R) {
  const pb = D && D.pb, info = D && D.W && D.W.river && D.W.river.props;
  if (!pb || !info || !R) return 0;
  const keys = info.keys, n = Math.min(info.n, Math.floor(pb.byteLength / 16));
  const f = new Float32Array(pb, 0, n * 4), u = new Uint16Array(pb, 0, n * 8), m = new Uint8Array(pb, 0, n * 16);
  const cnt = new Uint32Array(keys.length);
  for (let i = 0; i < n; i++) cnt[m[i * 16 + 10]]++;
  const xz = keys.map((_, k) => new Float32Array(cnt[k] * 2)), mats = keys.map((_, k) => new Float32Array(cnt[k] * 16)), at = new Uint32Array(keys.length);
  for (let i = 0; i < n; i++) {
    const k = m[i * 16 + 10], j = at[k]++, x = f[i * 4], z = f[i * 4 + 1], a = u[i * 8 + 4] / 65536 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = mats[k], o = j * 16;
    xz[k][j * 2] = x; xz[k][j * 2 + 1] = z;
    e[o] = c; e[o + 2] = -s; e[o + 5] = 1; e[o + 8] = s; e[o + 10] = c; e[o + 12] = x; e[o + 13] = GH(x, z); e[o + 14] = z; e[o + 15] = 1; // Ry(a), перенос (x, GH, z)
  }
  for (let k = 0; k < keys.length; k++) if (cnt[k]) G.addNear(keys[k], 0, keys[k], R * (keys[k] === 'p_lamp' ? 0.6 : BIG[keys[k]] || 0.33), xz[k], mats[k]);
  return n;
}
