// Дальности пуска ударного оружия в «Авиа бою» (Mark 2026-12-06: «кабы можно применять только вблизи ~15-25 км … пересмотри по всем юнитам»).
// Гоняет настоящий полёт оружия (sim/strike.js на плоской земле, параметры AV_GLIDE из avia/ranges.js) с разных высот и скоростей и пишет,
// докуда оно долетает, в таблицу REACH файла games/airdef/avia/ranges.js. Перезапускать после правки кинематики оружия в arsenal.js или AV_GLIDE:
//   deno run -A tools/avia/av-reach.js
const R = new URL('../../', import.meta.url).pathname;
(0, eval)(Deno.readTextFileSync(R + 'tools/drone-headless/three.min.js'));
const { createStrike, MODES } = await import(R + 'games/airdef/sim/strike.js');
const { AG } = await import(R + 'games/airdef/arsenal.js');
const { AV_GLIDE, AV_CAP, AV_H, AV_V } = await import(R + 'games/airdef/avia/ranges.js');

const city = { objects: [], topAt: () => 0, groundAt: () => 0, groundH: () => 0, los: () => true, inWater: () => false };
const fx = new Proxy({}, { get: () => () => {} });
// промах (м) по точке на земле в D м впереди: сброс или пуск в горизонте на высоте h со скоростью v
function miss(key, h, v, D) {
  const aim = new THREE.Vector3(0, 0, -D);
  const S = createStrike({ city, rnd: () => 0.5, mode: () => MODES.real, aircraft: () => [], laserSpot: () => aim, night: 0, hurt() {}, fx, glide: AV_GLIDE });
  const W = AG[key], target = W.kind === 'arm' ? { pos: aim, ant: aim.clone().setY(8), dead: false, S: { type: 'radar' }, emit: true } : null;
  const w = S.release({ pos: new THREE.Vector3(0, h, 0), vel: new THREE.Vector3(0, 0, -v), speed: v, yaw: 0, pitch: 0 }, key, { aim, target });
  for (let t = 0; t < 900 && !w.dead; t += 1 / 30) S.step(1 / 30);
  return Math.hypot(w.pos.x - aim.x, w.pos.z - aim.z);
}
const hits = (key, h, v, D) => miss(key, h, v, D) < Math.max(15, (AG[key].blast || 20) * 0.5);
// ближняя и дальняя граница попадания (км, с точностью 500 м; дальняя - не дальше предела AV_CAP × 1,3). С высоты по близкой цели
// оружие не успевает довернуть вниз - ближняя граница растёт с высотой
const NEARS = [1, 2, 3, 5, 8, 12, 16, 20, 25, 30, 40];
function reach(key, h, v) {
  const top = Math.round(AV_CAP[key] * 1.3 / 500); let lo = 0, near = 0;
  for (const d of NEARS) { if (d * 2 > top) break; if (hits(key, h, v, d * 1000)) { lo = d * 2; near = d; break; } }
  if (!lo) return [0, 0];
  let hi = top; if (hits(key, h, v, hi * 500)) return [near, hi / 2];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (hits(key, h, v, m * 500)) lo = m; else hi = m; }
  return [near, lo / 2];
}
const out = {}, nearT = {};
for (const key of Object.keys(AV_CAP)) {
  if (!AG[key]) { console.log('нет в arsenal.js:', key); continue; }
  const cells = AV_V.map((v) => AV_H.map((h) => reach(key, h, v)));
  out[key] = cells.map((r) => r.map((c) => c[1])); nearT[key] = cells.map((r) => r.map((c) => c[0]));
  console.log(key.padEnd(9), 'предел', String(AV_CAP[key] / 1000).padStart(3), 'км |', cells.map((r, i) => `${AV_V[i]} м/с: ${r.map((c) => c.join('-')).join(' ')}`).join(' | '));
}
const f = R + 'games/airdef/avia/ranges.js', src = Deno.readTextFileSync(f);
const tab = (o) => Object.entries(o).map(([k, rows]) => `  ${k}: [${rows.map((r) => '[' + r.join(', ') + ']').join(', ')}],`).join('\n');
const next = src.replace(/(\/\/ REACH:begin\n)[\s\S]*?(\/\/ REACH:end)/, `$1export const REACH = {\n${tab(out)}\n};\nexport const NEAR = {\n${tab(nearT)}\n};\n$2`);
if (next === src) console.log('ranges.js: таблица не изменилась'); else { Deno.writeTextFileSync(f, next); console.log('ranges.js: таблицы REACH и NEAR записаны'); }
