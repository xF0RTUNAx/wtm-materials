// «Авиа бой»: упаковка растительности Прованса (сборщик «Прованс - дома и растительность», формат «Деревья ред. 2») для игры.
//   deno run -A tools/avia/flora-pack.js ["<папка растения/чистовые>"]
// В glb сборщика у каждого уровня свои копии картинок (5-8 МБ на файл) - игре это не годится. Здесь:
//  - геометрия всех ключей и уровней (LOD0/1/2) - один файл games/airdef/avia/flora/pv.bin: позиции f32, нормали i8, UV u16 (0…1),
//    COLOR_0 u8 RGBA (R гибкость, G фаза ветки, B дрожь, A затенение), индексы u16/u32; оглавление - pv.json;
//  - картинки цвета (листва - с альфой, кора) - общие по отпечатку байтов: KTX2 ETC1S, ПК 2048 (кора 1024), телефон 1024 (кора 512);
//    нормали и ORM игре не нужны (лес видно с 20 м и дальше; свет - по нормали вершин), их не берём.
import { readGlb, accessor } from '../airdef-models/glb.js';
const SRC = Deno.args[0] || `${Deno.env.get('HOME')}/Downloads/Воздушное превосходство/Модели/Свои/Прованс - дома и растительность/растения/чистовые`;
const OUT = new URL('../../games/airdef/avia/flora/', import.meta.url).pathname; Deno.mkdirSync(OUT, { recursive: true });
const P = JSON.parse(Deno.readTextFileSync(`${SRC}/ПАСПОРТ.json`)), FILES = Object.keys(P.файлы).filter((f) => !/сломанные\//.test(f)); // сломанные и обгоревшие - «Авиа бою» не нужны (по земле не стреляют)
const run = (cmd, args) => { const r = new Deno.Command(cmd, { args, stdout: 'piped', stderr: 'piped' }).outputSync(); if (!r.success) throw new Error(cmd + ': ' + new TextDecoder().decode(r.stderr).slice(-400)); };
const hashOf = (u8) => { let h = 0x811c9dc5; for (let i = 0; i < u8.length; i += 7) h = Math.imul(h ^ u8[i], 0x01000193); return (h >>> 0).toString(36) + '_' + u8.length.toString(36); };
const chunks = []; let off = 0; const put = (ta) => { const b = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength); const o = off; chunks.push(b); off += b.byteLength; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); off += pad; } return o; };
const imgs = new Map(); // отпечаток → { name, kind: leaf|bark, bytes }
const index = { keys: {} };
for (const f of FILES) {
  const m = /([a-z0-9_]+?)(?:_lod([12]))?\.glb$/.exec(f); const key = m[1], lod = +(m[2] || 0);
  const g = readGlb(Deno.readFileSync(`${SRC}/${f}`)), J = g.json;
  const parts = [];
  for (const mesh of J.meshes) for (const pr of mesh.primitives) {
    const mat = J.materials[pr.material], leaf = /^leaf_/.test(mat.name) || mat.alphaMode === 'MASK';
    const pos = accessor(g, pr.attributes.POSITION).data, nrm = accessor(g, pr.attributes.NORMAL).data, uv = accessor(g, pr.attributes.TEXCOORD_0).data;
    const colA = accessor(g, pr.attributes.COLOR_0), idx = accessor(g, pr.indices).data, nv = pos.length / 3;
    const n8 = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) n8[i * 4 + c] = Math.round(Math.max(-1, Math.min(1, nrm[i * 3 + c])) * 127);
    let uvT; if (leaf) { uvT = new Uint16Array(nv * 2); for (let i = 0; i < nv * 2; i++) uvT[i] = Math.round(Math.max(0, Math.min(1, uv[i])) * 65535); } else uvT = Float32Array.from(uv); // листва - в атласе 0…1 (u16), кора тайлится (до ×17) - f32
    let c8; if (colA.data instanceof Uint8Array) c8 = colA.data; else { c8 = new Uint8Array(nv * 4); for (let i = 0; i < nv * 4; i++) c8[i] = Math.round(Math.max(0, Math.min(1, colA.data[i])) * 255); } // COLOR_0 float или u8 (у Blender - u16 норм.: accessor отдаёт как есть)
    if (colA.data instanceof Uint16Array) { c8 = new Uint8Array(nv * 4); for (let i = 0; i < nv * 4; i++) c8[i] = colA.data[i] >> 8; }
    const ix = nv > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx);
    const ti = mat.pbrMetallicRoughness.baseColorTexture.index, im = J.images[J.textures[ti].source], bv = J.bufferViews[im.bufferView];
    const bytes = g.bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength), h = hashOf(bytes);
    if (!imgs.has(h)) imgs.set(h, { name: `${leaf ? 'leaf' : 'bark'}_${imgs.size}`, kind: leaf ? 'leaf' : 'bark', bytes, ext: im.mimeType === 'image/png' ? 'png' : 'jpg' });
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], pos[i + c]); mx[c] = Math.max(mx[c], pos[i + c]); }
    parts.push({ leaf, tex: imgs.get(h).name, nv, ni: ix.length, i32: ix instanceof Uint32Array, pos: put(Float32Array.from(pos)), nrm: put(n8), uv: put(uvT), uvF: !leaf, col: put(c8), idx: put(ix), mn, mx });
  }
  const k = index.keys[key] || (index.keys[key] = { lods: [] }); k.lods[lod] = parts;
  const info = P.файлы[f]; if (lod === 0) { k.size = info.size_xyz; k.tris = info.tris; k.bottom = info.низ_y ?? -0.5; }
}
// картинки: KTX2 ETC1S (с альфой у листвы), ПК и телефон
for (const im of imgs.values()) {
  const tmp = await Deno.makeTempFile({ suffix: '.' + im.ext }); Deno.writeFileSync(tmp, im.bytes);
  for (const [sfx, size] of [['', im.kind === 'leaf' ? 2048 : 1024], ['_lo', im.kind === 'leaf' ? 1024 : 512]]) {
    const png = await Deno.makeTempFile({ suffix: '.png' });
    run('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-vf', `scale=${size}:${size}:flags=lanczos`, png]);
    run('basisu', ['-ktx2', '-mipmap', '-q', '200', '-comp_level', '2', ...(im.kind === 'leaf' ? [] : []), png, '-output_file', `${OUT}${im.name}${sfx}.ktx2`]);
    Deno.removeSync(png);
  }
  Deno.removeSync(tmp);
}
index.textures = [...imgs.values()].map((i) => ({ name: i.name, kind: i.kind }));
index.alphaMips = JSON.parse(Deno.readTextFileSync(`${SRC}/атласы/мипы_альфы.json`));
const bin = new Uint8Array(off); let o = 0; for (const c of chunks) { bin.set(c, o); o += c.byteLength; }
Deno.writeFileSync(`${OUT}pv.bin`, bin); Deno.writeTextFileSync(`${OUT}pv.json`, JSON.stringify(index));
console.log(`✓ ключей ${Object.keys(index.keys).length}, картинок ${imgs.size}, pv.bin ${(off / 1048576).toFixed(1)} МБ`);
