// «Авиа бой», «Прикрытие + Штурмовка + ПВО»: расстановка баз и позиций ЗРК для каждой пары аэродромов (online.js AIR_PAIRS) - заранее,
// чтобы у клиента и сервера онлайна она была одна и та же (сервер не держит cover.bin). Считает то же, что stand.js: высоты height.bin,
// покров cover.bin с классом 8 «аэродром» только у площадок пары, ground-core.js planGround; площадки flattenPlan - с высотой h0 (для сервера).
//   deno run -A tools/avia/war-plans.js     (в fortuna-bot-web) → games/airdef/avia/war-plans-data.js (модуль в git: карта на сайте - в R2, а расстановка нужна и серверу)
import * as THREE from 'npm:three@0.128.0';
globalThis.THREE = THREE;
const { AIR_PAIRS, airsFor, heightOf } = await import('../../games/airdef/avia/online.js');
const { planGround, flattenPlan, planJSON } = await import('../../games/airdef/avia/ground-core.js');

const WD = new URL('../../games/airdef/avia/world-provence/', import.meta.url);
const W = JSON.parse(await Deno.readTextFile(new URL('world.json', WD)));
const tail = (u8, bytes) => u8.subarray(u8.length - bytes);
const hb = tail(await Deno.readFile(new URL('height.bin', WD)), W.n * W.n * 2), cb = tail(await Deno.readFile(new URL('cover.bin', WD)), W.n * W.n);
const hU16 = new Uint16Array(hb.buffer.slice(hb.byteOffset, hb.byteOffset + hb.length)), cU0 = new Uint8Array(cb);
const H = heightOf(W, hU16), n = W.n, st = 2 * W.half / (n - 1);
const out = {};
for (const ids of new Map(Object.values(AIR_PAIRS).map((p) => [p.join('-'), p])).values()) {
  const airs = airsFor(W, ids), cU8 = cU0.slice();
  for (const a of airs) { const ca = Math.cos(a.a || 0), sa = Math.sin(a.a || 0), r = Math.hypot(a.w, a.d) / 2, i0 = Math.max(0, Math.floor((a.x - r + W.half) / st)), i1 = Math.min(n - 1, Math.ceil((a.x + r + W.half) / st)),
      j0 = Math.max(0, Math.floor((a.z - r + W.half) / st)), j1 = Math.min(n - 1, Math.ceil((a.z + r + W.half) / st));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = i * st - W.half - a.x, dz = j * st - W.half - a.z; if (Math.abs(dx * ca - dz * sa) <= a.w / 2 && Math.abs(dx * sa + dz * ca) <= a.d / 2) cU8[j * n + i] = 8; } }
  const coverAt = (x, z) => cU8[Math.min(n - 1, Math.max(0, Math.round((z + W.half) / st))) * n + Math.min(n - 1, Math.max(0, Math.round((x + W.half) / st)))];
  const PL = planGround({ H, coverAt, airs, inPlay: (x, z) => Math.hypot(x - (W.cx || 0), z - (W.cz || 0)) < (W.play || 64000) - 3000 }); /* как stand.js */ if (!PL) { console.log(ids.join('-'), '- нет пары'); continue; }
  const pads = flattenPlan(PL, W, hU16.slice(), null);
  out[ids.join('-')] = planJSON(PL, pads);
  console.log(ids.join('-'), 'база', PL.bases.east.length, '+', PL.bases.west.length, 'позиций ЗРК', PL.spots.east.length, '+', PL.spots.west.length);
}
await Deno.writeTextFile(new URL('../../games/airdef/avia/war-plans-data.js', import.meta.url), '// расстановка баз и позиций ЗРК по парам аэродромов - пишет tools/avia/war-plans.js (руками не править)\nexport const WAR_PLANS = ' + JSON.stringify(out) + ';\n');
console.log('записано war-plans-data.js');
