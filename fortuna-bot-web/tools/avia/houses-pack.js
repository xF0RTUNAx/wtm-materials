// «Авиа бой»: упаковка домов Прованса (сборщик «Прованс - дома и растительность», дома/) для игры.
//   deno run -A tools/avia/houses-pack.js ["<папка дома>"]
// Из каждого <ключ>.glb (и _lod1 / _lod2) берётся целый дом (группа s0) и двор (yard) - одним мешем: позиции f32, нормали i8, UV f32
// (штукатурка повторяется по U), COLOR_0 u8 (множитель цвета: затенение у земли), часть u8 (1 штукатурка, 2 ставни - их игра перекрашивает
// по палитре экземпляра, 3 кровля - ×0,9-1,1, 0 - камень и мелочи как есть). Состояния s1 / s2 «Авиа бою» не нужны (по домам не стреляют).
// Атлас цвета (один на все дома) - KTX2 ETC1S: ПК 2048, телефон 1024. Пишет games/airdef/avia/flora/ph.bin, ph.json, house_c(_lo).ktx2.
// Другая поставка (Бретань, топь): deno run -A tools/avia/houses-pack.js "<…/Бретань/дома>" flora-bz - своя папка, ключи bz_*, палитра «побелка» пишется как «штукатурка»;
//   часть stone (гранит) - как есть (0). Атласа кита нет - пропускается.
import { readGlb, accessor } from '../airdef-models/glb.js';
const SRC = Deno.args[0] || `${Deno.env.get('HOME')}/Downloads/Воздушное превосходство/Модели/Свои/Прованс - дома и растительность/дома`;
const OUT = new URL(`../../games/airdef/avia/${Deno.args[1] || 'flora'}/`, import.meta.url).pathname; Deno.mkdirSync(OUT, { recursive: true });
let P; try { P = JSON.parse(Deno.readTextFileSync(`${SRC}/ПАСПОРТ.json`)); } catch (_) { P = JSON.parse(Deno.readTextFileSync(`${SRC}/../ПАСПОРТ.json`)); } // у Бретани паспорт на уровень выше
const run = (cmd, args) => { const r = new Deno.Command(cmd, { args, stdout: 'piped', stderr: 'piped' }).outputSync(); if (!r.success) throw new Error(cmd + ': ' + new TextDecoder().decode(r.stderr).slice(-400)); };
const PART = { wall: 1, shutter: 2, roof: 3 };
const chunks = []; let off = 0; const put = (ta) => { const b = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength); const o = off; chunks.push(b); off += b.byteLength; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); off += pad; } return o; };
const PAL = P.палитра_экземпляров; const index = { keys: {}, palette: PAL.штукатурка ? PAL : { штукатурка: PAL.побелка, ставни: PAL.ставни } };
for (const [dir, f] of ['модели', 'модели_кит'].flatMap((d) => { try { return [...Deno.readDirSync(`${SRC}/${d}`)].map((e) => [d, e.name]).filter(([, n]) => n.endsWith('.glb')).sort(); } catch (_) { return []; } })) { // модели_кит - мелочи (машины, ЛЭП, башни, сено): свой атлас с альфой
  const m = /^((?:pv|bz)_[a-z0-9_]+?)(?:_lod([12]))?\.glb$/.exec(f); if (!m) continue; const key = m[1], lod = +(m[2] || 0);
  const g = readGlb(Deno.readFileSync(`${SRC}/${dir}/${f}`)), J = g.json, kit = J.materials.some((m) => m.name === 'pv_kit');
  const pos = [], nrm = [], uv = [], col = [], part = [], idx = []; let base = 0;
  const grab = (ni, pid) => { const n = J.nodes[ni]; if (n.mesh === undefined) return;
    for (const pr of J.meshes[n.mesh].primitives) {
      const P0 = accessor(g, pr.attributes.POSITION).data, N0 = accessor(g, pr.attributes.NORMAL).data, U0 = accessor(g, pr.attributes.TEXCOORD_0).data, C0 = accessor(g, pr.attributes.COLOR_0), I0 = accessor(g, pr.indices).data, nv = P0.length / 3;
      for (let i = 0; i < nv; i++) { pos.push(P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]); nrm.push(...[0, 1, 2].map((c) => Math.round(Math.max(-1, Math.min(1, N0[i * 3 + c])) * 127)), 0); uv.push(U0[i * 2], U0[i * 2 + 1]);
        const c = C0.data; if (c instanceof Uint8Array) col.push(c[i * 4], c[i * 4 + 1], c[i * 4 + 2], 255); else col.push(...[0, 1, 2].map((k) => Math.round(Math.min(1, c[i * C0.n + k]) * 255)), 255); part.push(pid); }
      for (const v of I0) idx.push(base + v); base += nv;
    } };
  for (const r of J.nodes) if (r.children && (r.name === 's0' || r.name === 'yard')) for (const c of r.children) grab(c, PART[J.nodes[c].name] || 0);
  if (!base) continue;
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], pos[i + c]); mx[c] = Math.max(mx[c], pos[i + c]); }
  const ix = base > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx);
  const K = index.keys[key] || (index.keys[key] = { lods: [], mat: kit ? 'kit' : 'house' });
  K.lods[lod] = { nv: base, ni: ix.length, i32: ix instanceof Uint32Array, pos: put(Float32Array.from(pos)), nrm: put(Int8Array.from(nrm)), uv: put(Float32Array.from(uv)), col: put(Uint8Array.from(col)), part: put(Uint8Array.from(part)), idx: put(ix), mn, mx };
}
for (const [sfx, size, src, out] of [['', 2048, 'дом_цвет', 'house_c'], ['_lo', 1024, 'дом_цвет', 'house_c'], ['', 1024, 'кит_цвет', 'kit_c'], ['_lo', 512, 'кит_цвет', 'kit_c']]) {
  try { Deno.statSync(`${SRC}/атлас/${src}.png`); } catch (_) { continue; }
  const png = await Deno.makeTempFile({ suffix: '.png' });
  run('ffmpeg', ['-v', 'error', '-y', '-i', `${SRC}/атлас/${src}.png`, '-vf', `scale=${size}:${size}:flags=lanczos`, png]);
  run('basisu', ['-ktx2', '-mipmap', '-q', '210', '-comp_level', '2', png, '-output_file', `${OUT}${out}${sfx}.ktx2`]); Deno.removeSync(png);
}
const bin = new Uint8Array(off); let o = 0; for (const c of chunks) { bin.set(c, o); o += c.byteLength; }
Deno.writeFileSync(`${OUT}ph.bin`, bin); Deno.writeTextFileSync(`${OUT}ph.json`, JSON.stringify(index));
console.log(`✓ домов ${Object.keys(index.keys).length}: ${Object.keys(index.keys).join(' ')}; ph.bin ${(off / 1048576).toFixed(1)} МБ`);
