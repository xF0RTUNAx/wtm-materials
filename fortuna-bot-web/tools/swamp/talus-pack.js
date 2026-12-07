// «Туманная топь»: упаковка насыпи бокажа (сборщик «Бретань», растения/glb/bz_talus*.glb) для игры (avia/talus.js).
//   deno run -A tools/swamp/talus-pack.js ["<…/Бретань/растения>"]
// Ключи bz_talus и bz_talus_b, уровни LOD0/1/2 (состояния _s2 топи не нужны: по насыпям не стреляют). Каждая часть (материал) - отдельный меш:
// позиции f32, нормали i8, UV f32, индексы u16. Картинки цвета (glb ссылаются на ../текстуры/*.png) - KTX2 ETC1S: ПК 1024 (листва 2048 → 1024),
// телефон 512; нормали и ORM не берём (насыпь видно с 20 м и дальше; свет - по нормали вершин, как у покрова cover.js).
// Пишет games/airdef/avia/flora-bz/tl.bin, tl.json, tl_<картинка>(_lo).ktx2.
import { readGlb, accessor } from '../airdef-models/glb.js';
const SRC = Deno.args[0] || `${Deno.env.get('HOME')}/Downloads/Воздушное превосходство/Модели/Свои/Бретань/растения`;
const OUT = new URL('../../games/airdef/avia/flora-bz/', import.meta.url).pathname; Deno.mkdirSync(OUT, { recursive: true });
const run = (cmd, args) => { const r = new Deno.Command(cmd, { args, stdout: 'piped', stderr: 'piped' }).outputSync(); if (!r.success) throw new Error(cmd + ': ' + new TextDecoder().decode(r.stderr).slice(-400)); };
const chunks = []; let off = 0; const put = (ta) => { const b = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength); const o = off; chunks.push(b); off += b.byteLength; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); off += pad; } return o; };
const TEX = { 'земля_цвет': 'earth', 'дуб_кора_цвет': 'bark', 'лещина_осень_цвет': 'hazel', 'падуб_цвет': 'holm', 'ясень_дуб_осень_цвет': 'oak' };
const index = { keys: {} }, used = new Set();
for (const key of ['bz_talus', 'bz_talus_b']) for (const lod of [0, 1, 2]) {
  const g = readGlb(Deno.readFileSync(`${SRC}/glb/${key}${lod ? '_lod' + lod : ''}.glb`)), J = g.json, parts = [];
  for (const mesh of J.meshes) for (const pr of mesh.primitives) {
    const mat = J.materials[pr.material], ti = mat.pbrMetallicRoughness.baseColorTexture.index, uri = decodeURIComponent(J.images[J.textures[ti].source].uri);
    const tname = TEX[/([^/]+)\.png$/.exec(uri)[1]]; if (!tname) throw new Error('картинка ' + uri); used.add(tname);
    const P0 = accessor(g, pr.attributes.POSITION).data, N0 = accessor(g, pr.attributes.NORMAL).data, U0 = accessor(g, pr.attributes.TEXCOORD_0).data, I0 = accessor(g, pr.indices).data, nv = P0.length / 3;
    const n8 = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) n8[i * 4 + c] = Math.round(Math.max(-1, Math.min(1, N0[i * 3 + c])) * 127);
    let y1 = -1e9; for (let i = 1; i < P0.length; i += 3) y1 = Math.max(y1, P0[i]);
    parts.push({ tex: tname, leaf: mat.alphaMode === 'MASK', nv, ni: I0.length, pos: put(Float32Array.from(P0)), nrm: put(n8), uv: put(Float32Array.from(U0)), idx: put(Uint16Array.from(I0)), y1 });
  }
  (index.keys[key] || (index.keys[key] = []))[lod] = parts;
}
for (const [src, name] of Object.entries(TEX)) {
  if (!used.has(name)) continue;
  for (const [sfx, size] of [['', 1024], ['_lo', 512]]) {
    const png = await Deno.makeTempFile({ suffix: '.png' });
    run('ffmpeg', ['-v', 'error', '-y', '-i', `${SRC}/текстуры/${src}.png`, '-vf', `scale=${size}:${size}:flags=lanczos`, png]);
    run('basisu', ['-ktx2', '-mipmap', '-q', '210', '-comp_level', '2', png, '-output_file', `${OUT}tl_${name}${sfx}.ktx2`]); Deno.removeSync(png);
  }
}
const bin = new Uint8Array(off); let o = 0; for (const c of chunks) { bin.set(c, o); o += c.byteLength; }
Deno.writeFileSync(`${OUT}tl.bin`, bin); Deno.writeTextFileSync(`${OUT}tl.json`, JSON.stringify(index));
console.log(`✓ насыпь: ${Object.keys(index.keys).join(' ')}, картинок ${used.size}; tl.bin ${(off / 1024).toFixed(0)} КБ`);
