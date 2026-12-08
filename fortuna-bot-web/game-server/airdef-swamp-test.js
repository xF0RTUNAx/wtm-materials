// Автопроверка карты «Туманная топь» (реальная земля, Монт-д'Аре; копия airdef-north-test.js) на сервере «Воздушного превосходства» (без браузера, без сети):
//   deno run -A game-server/airdef-swamp-test.js
// Сервер (airdef-rooms.js) при старте грузит мир avia/world-arree; проверяем сетку высот, постройки, объекты, что комната с map 'swamp'
// идёт именно на ней, лётчик появляется в точке захода swamp (mission.js ENTRIES.swamp), а пока карта не загружена - бой на городе.
Deno.env.set('AD_FAST', '1'); // короткие фазы: волна (и появление лётчика) через секунды
(0, eval)(Deno.readTextFileSync(new URL('../tools/drone-headless/three.min.js', import.meta.url).pathname));
const { createAdRooms, adMaps, swampReady } = await import('./airdef-rooms.js');
const { ENTRIES } = await import('../games/airdef/mission.js?v=20261208a');
const results = []; const check = (n, ok) => { results.push([n, !!ok]); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

check('карта swamp загрузилась при старте', await swampReady && adMaps.swamp);
const R = adMaps.swamp;
const gh = R && R.groundH(0, 0);
check('groundH(0, 0) - число (' + (R ? gh.toFixed(1) : '?') + ' м)', R && Number.isFinite(gh));
check('постройки B.n > 40000 (' + (R && R.B.n) + ')', R && R.B.n > 40000);
check('объектов >= 7 (' + (R && R.objects.length) + ')', R && R.objects.length >= 7);
check('kind river + swamp (общий путь реальной земли)', R && R.kind === 'river' && R.swamp === true);
check('цели - сцены осени на местах Mark (a_radar, a_vil, a_farm): ' + (R && R.objects.map((o) => o.key).join(' ')), R && ['a_radar', 'a_vil', 'a_farm'].every((k) => R.objects.some((o) => o.key === k)));

// поддельный клиент: сообщения серверу - через ws.onmessage, ответы собираем
const rooms = createAdRooms({ log: () => {}, auth: async (m) => ({ pid: String(m.pid || ''), name: m.name, owned: null, ad: null }) });
function client(name) {
  const c = { msgs: [], name };
  c.ws = { readyState: 1, send: (s) => c.msgs.push(JSON.parse(s)), close() {} };
  rooms.connect(c.ws);
  c.send = (m) => c.ws.onmessage({ data: JSON.stringify(m) });
  c.wait = async (t, f = () => true, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = c.msgs.find((q) => q.t === t && f(q)); if (m) return m; await sleep(30); } return null; };
  c.send({ t: 'hello', name, pid: 'swamp-' + name, maps: 1 });
  return c;
}
// бой в комнате с заданной картой: возвращает комнату и сообщение start
async function battle(name, map) {
  const c = client(name); await c.wait('welcome');
  c.send({ t: 'create', mode: 'arcade', size: 1, era: 2, sideAir: 'west', team: 'air', fill: true });
  const rm = await c.wait('room'); const r = rooms._rooms.get(rm.code);
  r.map = map; // как после rollMap: карту задаём сами
  c.send({ t: 'ready', on: true });
  const st = await c.wait('start');
  return { r, st };
}
const a = await battle('топь', 'swamp');
check('комната map swamp: старт на swamp (' + (a.st && a.st.map) + ')', a.st && a.st.map === 'swamp' && a.r.map === 'swamp' && a.r.city === R);
check('в бою цели с карты swamp: ' + (a.st && a.st.targets.length) + ' шт.', a.st && a.st.targets.length === 3 && a.r.targets.every((o) => R.objects.some((q) => q.key === o.key)));
// лётчик - в одной из точек захода swamp (разброс ±2 км вдоль края), не в точке river
const me = [...a.r.players.values()].find((p) => p.ws && !p.bot);
for (let i = 0; i < 200 && !(me && me.craft); i++) await sleep(100);
const pos = me && me.craft.pos, near = (L) => pos && L.some(([x, z]) => Math.hypot(pos.x - x, pos.z - z) < 4500);
check('лётчик в точке захода swamp (' + (pos ? Math.round(pos.x) + ', ' + Math.round(pos.z) + ', ' + Math.round(pos.y) + ' м' : 'нет самолёта') + ')', near(ENTRIES.swamp) && pos.y > R.groundH(pos.x, pos.z) + 100);

// swamp не загрузилась - комната с ней идёт на городе, сервер не падает
const keep = adMaps.swamp; delete adMaps.swamp;
const b = await battle('город', 'swamp');
adMaps.swamp = keep;
check('swamp не загружена: комната идёт на городе (' + (b.st && b.st.map) + ')', b.st && b.st.map === 'city' && b.r.map === 'city' && b.r.city === adMaps.city);

const bad = results.filter((r) => !r[1]);
console.log(bad.length ? 'ИТОГ: ПРОВАЛ ' + bad.length + ' из ' + results.length : 'ИТОГ: всё прошло (' + results.length + ')');
Deno.exit(bad.length ? 1 : 0);
