// Аэродром «Авиа боя»: текстуры сборщика (PNG/JPEG, Свои/Аэродром Авиа боя/игра) → KTX2 (Basis Universal) для стенда и игры.
// В памяти видеокарты в 4–8 раз меньше и читаются быстрее (провалы кадра у аэродрома на iPhone). Цвет модулей - ETC1S наибольшего качества,
// всё с альфой-данными (тайлы: высота, декали, маски, вид сверху) и нормали / ORM - UASTC. Значения - как в исходнике (без sRGB-пометки):
// шейдеры airbase.js сами переводят цвет. Пишет games/airdef/avia/airbase-ktx/<имя>.ktx2 (вид сверху - ещё _2048 для телефона).
//   deno run -A tools/avia/airbase-ktx.js [папка игра сборщика] [начала имён…]   (нужны basisu и ffmpeg)
const SRC = (Deno.args[0] && !Deno.args[0].startsWith('av_') ? Deno.args[0] : `${Deno.env.get('HOME')}/Downloads/Воздушное превосходство/Модели/Свои/Аэродром Авиа боя/игра`).replace(/\/$/, '') + '/';
const ONLY = Deno.args.filter((a) => a.startsWith('av_')), want = (n) => !ONLY.length || ONLY.some((p) => n.startsWith(p));
const OUT = new URL('../../games/airdef/avia/airbase-ktx/', import.meta.url).pathname; Deno.mkdirSync(OUT, { recursive: true });
const sh = (cmd, args) => { const r = new Deno.Command('nice', { args: ['-n', '10', cmd, ...args], stdout: 'piped', stderr: 'piped' }).outputSync(); if (!r.success) throw new Error(cmd + ': ' + new TextDecoder().decode(r.stderr).slice(-400)); };
const png = (src, scale) => { const t = Deno.makeTempFileSync({ suffix: '.png' }); sh('ffmpeg', ['-v', 'error', '-y', '-i', src, ...(scale ? ['-vf', `scale=${scale}:-1:flags=lanczos`] : []), t]); return t; };
const ETC1S = (src, out) => sh('basisu', ['-ktx2', '-mipmap', '-q', '255', '-comp_level', '3', '-linear', src, '-output_file', out]);
const UASTC = (src, out, normal) => sh('basisu', ['-ktx2', '-uastc', '-uastc_level', '1', '-uastc_rdo_l', '1.0', '-ktx2_zstandard_level', '18', '-mipmap', '-linear', ...(normal ? ['-normal_map'] : []), src, '-output_file', out]);
const jobs = [];
for (const s of ['e', 'w']) for (const z of [2048, 1024]) {
  jobs.push([`av_air_${s}_color_${z}.jpg`, 'etc'], [`av_air_${s}_normal_${z}.png`, 'nrm'], [`av_air_${s}_orm_${z}.png`, 'u']);
}
for (const z of [2048, 1024]) jobs.push([`av_air_tiles_color_${z}.png`, 'u'], [`av_air_tiles_nrm_${z}.png`, 'u'], [`av_air_decals_${z}.png`, 'u'], [`av_air_decals_nrm_${z}.png`, 'u']);
for (const s of ['e', 'w']) jobs.push([`av_air_mask_${s}.png`, 'u'], [`av_air_wear_${s}.png`, 'u'], [`av_air_${s}_top_4096.png`, 'u'], [`av_air_${s}_top_4096.png`, 'u', 2048]);
const t0 = performance.now(); let n = 0;
for (const [f, kind, scale] of jobs) {
  if (!want(f)) continue;
  const name = f.replace(/\.(png|jpg)$/, '').replace('_4096', scale ? `_${scale}` : '_4096'), out = `${OUT}${name}.ktx2`;
  const tmp = png(SRC + f, scale); const t = performance.now();
  if (kind === 'etc') ETC1S(tmp, out); else UASTC(tmp, out, kind === 'nrm');
  Deno.removeSync(tmp); n++;
  console.log(`${name}.ktx2  ${(Deno.statSync(out).size / 1048576).toFixed(1)} МБ  ${((performance.now() - t) / 1000).toFixed(0)} с`);
}
console.log(`готово: ${n} файлов, ${((performance.now() - t0) / 1000).toFixed(0)} с → ${OUT}`);
