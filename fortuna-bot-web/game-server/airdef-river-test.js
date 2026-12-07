// Автопроверка карты «Речной узел» на сервере «Воздушного превосходства» (без браузера, без сети; поддельное соединение):
//   deno run -A game-server/airdef-river-test.js
// Сервер (airdef-rooms.js) при старте грузит мир avia/world-avignon; проверяем сетку высот, постройки, объекты и что
// комната с map 'river' идёт именно на ней, а пока карта не загружена (или файлов нет) - на городе.
(0, eval)(Deno.readTextFileSync(new URL('../tools/drone-headless/three.min.js', import.meta.url).pathname));
const { createAdRooms, adMaps, riverReady } = await import('./airdef-rooms.js');
const results = []; const check = (n, ok) => { results.push([n, !!ok]); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

check('карта river загрузилась при старте', await riverReady && adMaps.river);
const R = adMaps.river;
const gh = R && R.groundH(0, 0);
check('groundH(0, 0) - число (' + (R ? gh.toFixed(1) : '?') + ' м)', R && Number.isFinite(gh));
check('постройки B.n > 200000 (' + (R && R.B.n) + ')', R && R.B.n > 200000);
check('объектов >= 6 (' + (R && R.objects.length) + ')', R && R.objects.length >= 6);
check('kind river', R && R.kind === 'river');

// поддельный клиент: сообщения серверу - через ws.onmessage, ответы собираем
const rooms = createAdRooms({ log: () => {}, auth: async (m) => ({ pid: String(m.pid || ''), name: m.name, owned: null, ad: null }) });
function client(name) {
  const c = { msgs: [], name };
  c.ws = { readyState: 1, send: (s) => c.msgs.push(JSON.parse(s)), close() {} };
  rooms.connect(c.ws);
  c.send = (m) => c.ws.onmessage({ data: JSON.stringify(m) });
  c.wait = async (t, f = () => true, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = c.msgs.find((q) => q.t === t && f(q)); if (m) return m; await sleep(30); } return null; };
  c.send({ t: 'hello', name, pid: 'river-' + name, maps: 1 });
  return c;
}
// бой в комнате с заданной картой: возвращает комнату и сообщение start
async function battle(name, map) {
  const c = client(name); await c.wait('welcome');
  c.send({ t: 'create', mode: 'arcade', size: 1, era: 2, sideAir: 'west', team: 'air', fill: true });
  const rm = await c.wait('room'); const r = rooms._rooms.get(rm.code);
  r.map = map; // как после rollMap: river в случайный выбор не входит, карту задаём сами
  c.send({ t: 'ready', on: true });
  const st = await c.wait('start');
  return { r, st };
}
const a = await battle('река', 'river');
check('комната map river: старт на river (' + (a.st && a.st.map) + ')', a.st && a.st.map === 'river' && a.r.map === 'river' && a.r.city === R);
check('в бою цели с карты river: ' + (a.st && a.st.targets.length) + ' шт.', a.st && a.st.targets.length === 3 && a.r.targets.every((o) => R.objects.some((q) => q.key === o.key)));

// river не загрузилась - комната с ним идёт на городе, сервер не падает
const keep = adMaps.river; delete adMaps.river;
const b = await battle('город', 'river');
adMaps.river = keep;
check('river не загружена: комната идёт на городе (' + (b.st && b.st.map) + ')', b.st && b.st.map === 'city' && b.r.map === 'city' && b.r.city === adMaps.city);

const bad = results.filter((r) => !r[1]);
console.log(bad.length ? 'ИТОГ: ПРОВАЛ ' + bad.length + ' из ' + results.length : 'ИТОГ: всё прошло (' + results.length + ')');
Deno.exit(bad.length ? 1 : 0);
