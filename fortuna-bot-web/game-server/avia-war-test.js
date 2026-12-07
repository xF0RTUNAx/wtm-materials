// Автопроверка онлайна «Авиа боя», режим «Прикрытие + Штурмовка + ПВО» (AVIA_DESIGN.md §2, §9), без браузера.
//   deno run --allow-net --allow-read --allow-write --allow-env --allow-run game-server/avia-war-test.js
// Сервер - режим разработки, AV_FAST=1 (отсчёт 1 с, «призрак» 2 с, новый вылет 3 с). Проверяем: комната с набором 2+2+2 (чужой набор - отказ),
// старт с war и набором, полное состояние наземной войны (ЗРК игроков, 4 + 4 объекта баз), окно вылета, выбор штурмовика → самолёт с ударной
// подвеской, «На полосу» → окно закрыто, сброс над базой противника → wl / we и урон объекту, перестановка ЗРК (чужой - отказ), потеря →
// окно с ожиданием → новый вылет, быстрый поиск войны, сервер без ошибок. 2026-12-06: скрытность ЗРК (противнику - только раскрытые), прицельный
// контейнер на сервере (podWhy, сброс по нераскрытому ЗРК - отказ), сброшенное - null (список подвески той же длины после перезагрузки страницы),
// вход на место бота - его ЗРК новому хозяину, за игрока без связи «На полосу» жмёт ИИ, счётчики итога (объекты, ЗРК, перехват) = очкам.
// После ревью: подвеска штурмовика под ИИ - тот же массив, что у игрока; нераскрытый ЗРК - не цель ботов; переезд пустого ЗРК - с полным
// боекомплектом; противнику переезд без цели и после него комплекс скрыт; СПО от нераскрытого - пеленг без координат; вход на место
// последнего бота команды не кончает бой; сбитый, вернувшийся перезагрузкой, выбирает борт сам. Итог - список OK / ОШИБКА.
import * as THREE from 'npm:three@0.128.0';
globalThis.THREE = THREE;
const O = await import('../games/airdef/avia/online.js');
const WR = await import('./avia-war.js');
const { WAR_PLANS } = await import('../games/airdef/avia/war-plans-data.js');
const { avPlaneAr } = await import('../games/airdef/avia/avia-data.js');
const { samsForAr, LONG_SAM, createGroundCore, strikeMission, samIntercept, interceptable, samReserve, SAM_RESERVE } = await import('../games/airdef/avia/ground-core.js');
const { AG, SAM } = await import('../games/airdef/arsenal.js');

const PORT = (() => { const l = Deno.listen({ port: 0, hostname: '127.0.0.1' }); const p = l.addr.port; l.close(); return p; })();
const LOG_DIR = Deno.makeTempDirSync({ prefix: 'avia-war-log-' });
const srv = new Deno.Command('deno', { args: ['run', '--allow-net', '--allow-read', '--allow-write', '--allow-env', new URL('./server.js', import.meta.url).pathname],
  env: { PORT: String(PORT), HOST: '127.0.0.1', AV_FAST: '1', AV_MATCH_T: '120', LOG_DIR }, stdout: 'piped', stderr: 'piped' }).spawn();
let srvLog = '';
for (const s of [srv.stdout, srv.stderr]) (async () => { const d = new TextDecoder(); for await (const ch of s) srvLog += d.decode(ch); })();

const results = [];
const check = (name, ok, info = '') => { results.push([name, !!ok, info]); console.log((ok ? 'OK      ' : 'ОШИБКА  ') + name + (info ? ' · ' + info : '')); return !!ok; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

async function client(name, pid, extra = {}) {
  for (let i = 0; i < 120; i++) {
    try {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/av`); const c = { ws, name, msgs: [], last: {} };
      await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
      ws.onmessage = (e) => { const m = JSON.parse(e.data); c.msgs.push(m); c.last[m.t] = m; if (c.on) c.on(m); };
      c.send = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
      c.mark = () => c.msgs.length;
      c.wait = async (f, ms = 10000, from = 0) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { for (let k = from; k < c.msgs.length; k++) if (f(c.msgs[k])) return c.msgs[k]; await sleep(25); } return null; };
      c.send({ t: 'hello', name, pid, ...extra });
      return c;
    } catch (_) { await sleep(250); }
  }
  throw new Error('сервер не поднялся');
}
// состояние лётчика: место, скорость, на земле или в воздухе - 20 раз в секунду серверу
function pilot(c) {
  const p = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, thr: 1, ab: false, gear: true, ground: true, brake: false, fuel: 1, hp: 100, on: false };
  p.state = () => O.packState(p);
  p.timer = setInterval(() => { if (p.on) c.send({ t: 'st', s: p.state() }); }, 50);
  return p;
}

let A, B, Q1, Q2, pB, C, pC, J, D, E, pD;
try {
  // ── прицельный контейнер (чистая проверка avia-war.js podWhy - как у клиента combat.js): 1-45 км, выше 400 м, точка видна; всем - дальность с высоты (avia/ranges.js) ──
  {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), flat = () => 0, hill = (x) => (x > 2000 && x < 2600 ? 900 : 0), lgb = AG.gbu12;
    const gps = Object.values(AG).find((w) => w.kind === 'gps'), why = (W, a, b, H = flat) => (WR.podWhy(W, a, b, H, Object.keys(AG).find((k) => AG[k] === W), 250) || {}).msg || null;
    check('контейнер: лазерная бомба с 5 км и 1 км высоты - можно', why(lgb, V(0, 1000, 0), V(5000, 0, 0)) === null);
    check('контейнер: прямо над целью (700 м) - «слишком близко»', why(lgb, V(0, 700, 0), V(0, 0, 0)) === 'слишком близко');
    check('контейнер: 300 м над землёй - «низко»', why(lgb, V(0, 300, 0), V(5000, 0, 0)) === 'низко - выше {0} м');
    check('контейнер: дальше 54 км - «далеко»', why(lgb, V(0, 9000, 0), V(56000, 0, 0)) === 'далеко - ближе {0} км');
    check('дальность с высоты: GBU-12 с 1,5 км на 16 км - «далеко», с 9 км - можно', why(lgb, V(0, 1500, 0), V(16000, 0, 0)) === 'далеко - ближе {0} км' && why(lgb, V(0, 9000, 0), V(16000, 0, 0)) === null);
    check('контейнер: точка за холмом - «закрыта рельефом»', why(lgb, V(0, 600, 0), V(5000, 0, 0), hill) === 'закрыта рельефом');
    check('контейнер: по координатам - только дальность (низко можно, дальше своей - нет)', gps && why(gps, V(0, 100, 0), V(5000, 0, 0)) === null && why(gps, V(0, 3000, 0), V(WR.agRange(gps, Object.keys(AG).find((k) => AG[k] === gps)) * 1.2 + 1000, 0, 0)) !== null, gps && gps.short);
    check('контейнер: бомбы и НАР не проверяются', WR.podWhy(AG.mk82, V(0, 50, 0), V(0, 0, 0), flat) === null);
  }
  // ── задача штурмовика под ИИ (чистая проверка strikeMission): тот же массив, что подвеска игрока; нераскрытый ЗРК - не цель ──
  {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), k = Object.keys(AG).find((q) => AG[q].kind === 'agm' && AG[q].rmax > 8000), ag = [k, k], rel = [];
    const e = { side: 'west', team: 1, pos: V(0, 1000, 0), yaw: 0, pitch: 0, want: V(0, 0, -1), mission: WR.botMission('f16', ag) };
    const hid = { kind: 'sam', u: { shown: false, dead: false }, pos: V(0, 0, -6000) }, obj = { kind: 'obj', o: { dead: false }, pos: V(0, 0, -6000) };
    const fake = (L) => ({ targets: (sd, arm) => L.filter((t) => !arm || t.kind === 'sam'), bombPoint: () => 0, release: (a, kk, o) => rel.push([kk, o]) });
    strikeMission(fake([hid]), e, () => 0);
    check('бот: нераскрытый ЗРК - не цель (нет других - домой, без сброса)', e.mission.phase === 'out' && !rel.length, `${e.mission.phase}, сбросов ${rel.length}`);
    e.mission = WR.botMission('f16', ag); strikeMission(fake([hid, obj]), e, () => 0);
    check('бот: целью - объект базы; сброшенное ИИ - null в подвеске игрока (один массив)', e.mission.ag === ag && rel.length === 1 && ag[0] === null && ag[1] === k && e.mission.t === obj, JSON.stringify(ag));
  }
  // ── перестановка и скрытность (чистая проверка ground-core.js + упаковки avia-war.js) ──
  {
    const ids = Object.keys(WAR_PLANS)[0].split('-'), PL = WR.warPlan(ids), cr = { east: [], west: [] };
    const kE = samsForAr('east', 4).find((q) => !LONG_SAM.has(q) && SAM[q].radar), kW = samsForAr('west', 4).find((q) => !LONG_SAM.has(q) && SAM[q].radar);
    const G = createGroundCore({ H: () => 50, plan: PL, crafts: (sd) => cr[sd], damage: () => {}, sams: { east: [kE], west: [kW] } });
    const u = G.def.east.units[0], R = SAM[u.key].rmax || 10000, sp = G.spots.east.find((q) => !q.unit && q.mid >= R * 0.9);
    u.ammo = 0; u.reloadT = 5; u.shown = true; /* расстрелял всё (идёт перезарядка) и раскрыт пуском */
    const why = sp ? G.relocate('east', u, sp) : 'нет позиции';
    const mvF = WR.packMoving(G, 'west')[0][0], mvO = WR.packMoving(G, 'east')[0][0];
    check('переезд раскрытого: противнику - без цели и срока, своим - с ними', !why && mvF && mvF[4] === null && mvF[5] === null && mvF[6] === null && mvO && mvO[4] !== null && mvO[6] > 0, why || JSON.stringify({ foe: mvF, own: mvO }));
    let nu = null; for (let t = 0; t < 900 && !(nu && nu.setupT <= 0); t += 0.5) { G.step(0.5); nu = G.def.east.units.find((q) => q.id === u.id && !q.dead) || null; }
    check('снялся пустым - развернулся с полным боекомплектом', nu && nu.setupT <= 0 && nu.ammo === SAM[u.key].ammo, nu ? `${nu.key}: ${nu.ammo} / ${SAM[u.key].ammo}` : 'не развернулся');
    // ограниченный БК (Mark 2026-12-06): перезарядка после переезда - из запаса; запас кончился - пусковая пустая, перезарядки нет
    check('БК: переезд пустым взял пусковую из запаса', nu && nu.reserve === samReserve(SAM[u.key]) - SAM[u.key].ammo, nu ? `запас ${nu.reserve}` : '');
    if (nu) {
      const S0 = SAM[nu.key]; nu.reserve = 1; nu.ammo = 0; nu.reloadT = 0.5; G.step(1);
      check('БК: перезарядка не больше запаса', nu.ammo === 1 && nu.reserve === 0, `${nu.ammo} + ${nu.reserve}`);
      check('БК: в упаковке для клиента - запас', WR.packUnit(nu)[9] === 0 && WR.packUnitsLive(G, 'east').find((q) => q[0] === nu.id)[5] === 0);
      check('БК: у нового ЗРК запас = пусковая × ' + SAM_RESERVE, G.def.west.units[0].reserve === Math.round(SAM[G.def.west.units[0].key].ammo * SAM_RESERVE) && S0.ammo > 0);
    }
    { const mk = (kind, extra = {}) => ({ dead: false, W: { kind, ...extra } });
      check('ЗРК бьют управляемое и ПРР, обычные бомбы и НАР - нет', ['gps', 'lgb', 'tvb', 'agm', 'arm', 'cruise'].every((k) => samIntercept(mk(k))) && !samIntercept(mk('bomb')) && !samIntercept(mk('rocket')) && samIntercept(mk('bomb', { uav: true })));
      check('истребители перехватывают как раньше (без КАБ и ПРР)', !interceptable(mk('lgb')) && !interceptable(mk('arm')) && interceptable(mk('gps', { glide: true }))); }
    check('после переезда снова скрыт от противника', nu && !WR.packUnitsLive(G, 'west').some((q) => q[0] === nu.id) && WR.packUnitsLive(G, 'east').some((q) => q[0] === nu.id));
    // СПО: нераскрытый ЗРК запада облучает самолёт востока - только пеленг (азимут от самолёта) и код, без координат
    const w = G.def.west.units[0], a = { side: 'east', team: 0, pos: new THREE.Vector3(w.pos.x + 3000, 1500, w.pos.z), dead: false }; w.emit = true;
    const rw = WR.packRw(G, a), row = rw.find((q) => q[0] === w.id), az = Math.atan2(-(w.pos.x - a.pos.x), -(w.pos.z - a.pos.z));
    check('СПО от нераскрытого: пеленг без координат', row && row.length === 4 && Math.abs(row[2] - az) < 0.002 && typeof row[3] === 'string', JSON.stringify(rw));
    w.foeSaw = true; const row2 = WR.packRw(G, a).find((q) => q[0] === w.id);
    check('СПО от раскрытого: только номер и состояние', row2 && row2.length === 2, JSON.stringify(row2));
  }
  [A, B, Q1, Q2] = await Promise.all([client('ВойнаВосток', 'pid-we'), client('ВойнаЗапад', 'pid-ww'), client('ВойнаПоиск1', 'pid-wq1'), client('ВойнаПоиск2', 'pid-wq2')]);
  const wA = await A.wait((m) => m.t === 'welcome'), wB = await B.wait((m) => m.t === 'welcome');
  check('вход двух игроков', wA && wB);
  const idA = wA.id, idB = wB.id;
  const setE = WR.autoSet('east', 4, rnd), setW = WR.autoSet('west', 4, rnd);

  // быстрый поиск войны - параллельно (свои клиенты)
  await Q1.wait((m) => m.t === 'welcome'); await Q2.wait((m) => m.t === 'welcome');
  for (const Q of [Q1, Q2]) Q.on = (m) => { if (m.t === 'found') Q.send({ t: 'accept' }); };
  const qE = WR.autoSet('east', 4, rnd), qW = WR.autoSet('west', 4, rnd);
  Q1.send({ t: 'queue', mode: 'arcade', plane: qE.cover[0][0], war: 1, wset: qE }); Q2.send({ t: 'queue', mode: 'arcade', plane: qW.cover[0][0], war: 1, wset: qW });

  // ── комната по коду: восток создаёт с набором, запад входит ──
  A.send({ t: 'create', mode: 'arcade', size: 1, side: 'east', plane: setE.cover[0][0], war: 1, wset: setE });
  const room0 = await A.wait((m) => m.t === 'room');
  check('комната войны создана, набор принят', room0 && room0.war && JSON.stringify(room0.players.find((q) => q.id === idA).wset) === JSON.stringify(setE), room0 && JSON.stringify(room0.players.find((q) => q.id === idA).wset));
  A.send({ t: 'fill', on: false });
  B.send({ t: 'join', code: room0.code, side: 'west', plane: setW.cover[0][0], wset: setW });
  await B.wait((m) => m.t === 'room' && m.players.length === 2);
  const mD = B.mark(); B.send({ t: 'wset', wset: setE }); // набор чужой стороны
  const dn = await B.wait((m) => m.t === 'deny' && m.what === 'wset', 3000, mD);
  check('набор чужой стороны - отказ', !!dn, dn && dn.msg);
  await sleep(2000); // плохой набор: один отказ и никакого потока room (раньше: wset → deny → room → снова wset)
  const nRoom = B.msgs.slice(mD).filter((m) => m.t === 'room').length, nDeny = B.msgs.slice(mD).filter((m) => m.t === 'deny' && m.what === 'wset').length;
  check('плохой набор: один отказ, не больше 2 room за 2 с', nDeny === 1 && nRoom <= 2, `deny ${nDeny}, room ${nRoom}`);
  const mOk = B.mark(); B.send({ t: 'wset', wset: setW });
  const rB = await B.wait((m) => m.t === 'room' && JSON.stringify((m.players.find((q) => q.id === idB) || {}).wset) === JSON.stringify(setW), 3000, mOk);
  check('свой набор в лобби принят', !!rB);

  // ── правила набора: АР-ограничение ЗРК, один самолёт - одна роль ──
  const set1 = WR.autoSet('east', 1, rnd), ar1 = avPlaneAr(set1.cover[0][0]);
  const s400 = samsForAr('east', 8).find((k) => k === 's400'), okS1 = samsForAr('east', ar1).find((k) => !LONG_SAM.has(k));
  const badSam = { ...set1, sam: [s400, okS1] }, dup = { ...setE, strike: [[setE.cover[0][0], 0], setE.strike[1]] };
  check('набор АР I: свой набор валиден, с s400 - нет (чистая проверка)', WR.warSetOf(set1, 'east') && !samsForAr('east', ar1).includes('s400') && !WR.warSetOf(badSam, 'east'), `АР ${ar1}, ЗРК ${set1.sam.join('+')}`);
  check('один самолёт в прикрытии и штурмовике - отказ (чистая проверка)', WR.warSetOf(setE, 'east') && !WR.warSetOf(dup, 'east'));
  const mS1 = A.mark(); A.send({ t: 'wset', wset: badSam });
  const dS1 = await A.wait((m) => m.t === 'deny' && m.what === 'wset', 3000, mS1);
  check('сервер: набор АР I с s400 - отказ', !!dS1, dS1 && dS1.msg);
  const mS2 = A.mark(); A.send({ t: 'wset', wset: dup });
  const dS2 = await A.wait((m) => m.t === 'deny' && m.what === 'wset', 3000, mS2);
  check('сервер: один самолёт в cover и strike - отказ', !!dS2, dS2 && dS2.msg);
  const mS3 = A.mark(); A.send({ t: 'wset', wset: setE });
  const rS3 = await A.wait((m) => m.t === 'room' && JSON.stringify((m.players.find((q) => q.id === idA) || {}).wset) === JSON.stringify(setE), 3000, mS3);
  check('после отказов свой набор принимается снова', !!rS3);

  const mA = A.mark(), mB = B.mark();
  A.send({ t: 'ready', on: true }); B.send({ t: 'ready', on: true });
  const sA = await A.wait((m) => m.t === 'start', 10000, mA), sB = await B.wait((m) => m.t === 'start', 10000, mB);
  check('старт войны: war, набор, роль прикрытия, 4 вылета', sA && sA.war && sB && sB.war && sB.role === 'cover' && sB.sorties === 4 && JSON.stringify(sB.wset) === JSON.stringify(setW), sB && `${sB.plane} ${sB.role} ${sB.lo}`);
  const pair = sA.air.join('-'), PJ = WAR_PLANS[pair];
  check('для пары аэродромов есть расстановка', !!PJ, pair);
  const gs = await B.wait((m) => m.t === 'gs', 5000, mB), gsA = await A.wait((m) => m.t === 'gs', 5000, mA);
  const unitsOf = (g, owner) => g ? g.U.filter((u) => u[6] === owner) : [];
  check('полное состояние: свой ЗРК и 4 + 4 объекта баз; ЗРК противника до пуска не виден', gs && gsA && unitsOf(gs, idB).length === 1 && unitsOf(gs, idA).length === 0 && unitsOf(gsA, idA).length === 1 && unitsOf(gsA, idB).length === 0 && gs.O.length === 8,
    gs && gsA && `западу: ${gs.U.map((u) => u[2] + '/' + u[6]).join(', ')}; востоку: ${gsA.U.map((u) => u[2] + '/' + u[6]).join(', ')}; объектов ${gs.O.length}`);
  check('ЗРК - первые из наборов', gs && gsA && unitsOf(gsA, idA)[0][2] === setE.sam[0] && unitsOf(gs, idB)[0][2] === setW.sam[0]);
  const sw0 = await B.wait((m) => m.t === 'sw' && m.open, 5000, mB);
  check('окно вылета открыто', sw0 && sw0.total === 4 && sw0.flown.length === 0, sw0 && JSON.stringify({ cur: sw0.cur, strikeMax: sw0.strikeMax }));

  // ── выбор штурмовика: стоит на полосе - самолёт сразу другой ──
  pB = pilot(B); Object.assign(pB.pos, { x: sB.seat.x, y: sB.seat.y + 2, z: sB.seat.z }); pB.yaw = sB.seat.yaw; pB.on = true;
  await sleep(1300);
  const mS = B.mark(); B.send({ t: 'sortie', role: 'strike', i: 0 });
  const sp = await B.wait((m) => m.t === 'spawn' && m.id === idB, 4000, mS);
  check('штурмовик выбран: новый самолёт на полосе с ударной подвеской', sp && sp.role === 'strike' && sp.plane === setW.strike[0][0] && sp.ag.length > 0, sp && `${sp.plane}: ${sp.ag.join(', ')}`);
  const mAg = B.mark(); B.send({ t: 'ag', k: sp.ag[0], aim: [0, 0, 0], dir: [0, -1, 0], s: pB.state() });
  const dAg = await B.wait((m) => m.t === 'deny' && m.what === 'ag', 2000, mAg);
  check('сброс при открытом окне вылета - отказ', !!dAg, dAg && dAg.msg);
  const mG = B.mark(); B.send({ t: 'go' });
  const swG = await B.wait((m) => m.t === 'sw' && !m.open, 3000, mG);
  check('«На полосу»: окно закрыто, борт отмечен (flown = взлетевшая роль)', swG && swG.flown.length === 1 && swG.flown[0] === 'strike0' && sp.role === 'strike', swG && JSON.stringify(swG.flown));

  // ── сброс над базой востока ──
  const obj = PJ.bases.east[0], [ox, oz] = [obj[1], obj[2]];
  const pad = PJ.pads.reduce((b, q) => (Math.hypot(q[0] - ox, q[1] - oz) < Math.hypot(b[0] - ox, b[1] - oz) ? q : b), PJ.pads[0]);
  const h0 = pad[4];
  Object.assign(pB.pos, { x: ox, y: h0 + 700, z: oz }); Object.assign(pB, { ground: false, gear: false, speed: 3, pitch: 0 });
  await sleep(2600); // «призрак» после отрыва
  const uA0 = unitsOf(gsA, idA)[0], mH = B.mark();
  B.send({ t: 'ag', k: sp.ag[0], aim: [uA0[3], h0, uA0[4]], tu: uA0[0], dir: [0, -1, 0], s: pB.state() });
  const dH = await B.wait((m) => m.t === 'deny' && m.what === 'ag', 2000, mH);
  check('сброс по нераскрытому ЗРК противника - отказ', !!dH, dH && dH.msg);
  const mW = B.mark();
  for (const k of sp.ag) B.send({ t: 'ag', k, aim: [ox, h0, oz], dir: [0, -1, 0], s: pB.state() }); /* всё, что есть: объект базы - скорее до уничтожения (счётчик итога) */
  const wl = await B.wait((m) => m.t === 'wl', 3000, mW);
  const dnAg = B.msgs.slice(mW).find((m) => m.t === 'deny' && m.what === 'ag');
  check('сброс: оружие в полёте у всех (wl)', wl && wl.o === idB, wl ? `${wl.k} №${wl.id}` : dnAg && dnAg.msg);
  const snapW = await A.wait((m) => m.t === 'snap' && m.Wp && m.Wp.length > 0, 3000, A.mark());
  check('снимок несёт оружие в полёте (Wp)', !!snapW, snapW && JSON.stringify(snapW.Wp[0]));
  const we = await B.wait((m) => m.t === 'we' && wl && m.id === wl.id, 30000, mW);
  check('оружие упало (we)', !!we, we && `перехвачено ${we.i}`);
  const hitO = B.msgs.slice(mW).find((m) => m.t === 'go'), hitE = B.msgs.slice(mW).find((m) => m.t === 'gb');
  check('объект базы востока повреждён или взрыв у цели', hitO || (hitE && Math.hypot(hitE.p[0] - ox, hitE.p[2] - oz) < 300), hitO ? JSON.stringify(hitO) : hitE ? `взрыв в ${Math.round(Math.hypot(hitE.p[0] - ox, hitE.p[2] - oz))} м` : 'нет');

  // ── перезагрузка страницы в полёте: start.ag - той же длины, что вся подвеска (agAll), сброшенное - null ──
  await sleep(500);
  const B2 = await client('ВойнаЗапад', 'pid-ww', { resume: 1 });
  B2.on = (m) => { if (m.t === 'you' && !m.dead) B2.send({ t: 'back', n: m.n }); }; /* ставим самолёт, где его держал ИИ, и ведём снова */
  const sR = await B2.wait((m) => m.t === 'start' && m.resume, 6000);
  check('перезагрузка в полёте: ag и agAll одной длины, сброшенное - null', sR && Array.isArray(sR.ag) && sR.ag.length === sp.ag.length && sR.agAll.length === sp.ag.length && sR.ag.some((x) => x === null) && sR.agAll.every(Boolean),
    sR && `ag ${JSON.stringify(sR.ag)}, agAll ${sR.agAll && sR.agAll.length}`);
  const bMsgs = B.msgs; clearInterval(pB.timer); const pB2 = pilot(B2); Object.assign(pB2, { pos: { ...pB.pos }, yaw: pB.yaw, ground: false, gear: false, speed: 3, on: true }); pB = pB2; B = B2;
  await B.wait((m) => m.t === 'you', 5000); await sleep(500); /* back отправлен - самолёт снова у игрока */

  // ── перестановка ЗРК ──
  const uA = unitsOf(gsA, idA)[0], uB = unitsOf(gs, idB)[0];
  const mR = A.mark(); A.send({ t: 'reloc', id: uB[0], spot: 0 });
  const dR = await A.wait((m) => m.t === 'deny' && m.what === 'reloc', 3000, mR);
  check('чужой ЗРК переставить нельзя', !!dR, dR && dR.msg);
  const used = new Set(gsA.U.filter((u) => u[1] === 0).map((u) => Math.round(u[3]) + ',' + Math.round(u[4])));
  const spot = PJ.spots.east.findIndex(([x, z]) => !used.has(Math.round(x) + ',' + Math.round(z)) && Math.hypot(x - uA[3], z - uA[4]) > 50);
  const mR2 = A.mark(); A.send({ t: 'reloc', id: uA[0], spot });
  const mv = await A.wait((m) => (m.t === 'gw' && m.MV[0].some((q) => q[0] === uA[0])) || (m.t === 'deny' && m.what === 'reloc'), 4000, mR2);
  check('свой ЗРК: переезд начат (или понятная причина отказа)', mv && (mv.t === 'gw' || mv.msg), mv && (mv.t === 'gw' ? 'на марше' : 'отказ: ' + mv.msg));

  // ── потеря → окно с ожиданием → новый вылет ──
  const mK = B.mark(); B.send({ t: 'self', why: 'ground' });
  const kill = await B.wait((m) => m.t === 'kill' && m.victim === idB, 15000, mK - 400 > 0 ? mK - 400 : 0);
  const swD = await B.wait((m) => m.t === 'sw' && m.open && m.wait > 0, 3000, mK);
  check('потеря: окно вылета с ожиданием', kill && swD, swD && `ждать ${swD.wait} с, вылетов ${swD.left}`);
  pB.on = false;
  const mN = B.mark(); B.send({ t: 'sortie', role: 'cover', i: 1 }); B.send({ t: 'go' });
  const early = await B.wait((m) => m.t === 'spawn' && m.id === idB, 800, mN);
  check('раньше срока - не вылетает', !early);
  await sleep(3300); const mN2 = B.mark(); B.send({ t: 'go' });
  const sp2 = await B.wait((m) => m.t === 'spawn' && m.id === idB, 4000, mN2);
  check('после ожидания - новый вылет вторым истребителем', sp2 && sp2.role === 'cover' && sp2.plane === setW.cover[1][0], sp2 && `${sp2.plane}, вылетов ${sp2.sorties}`);
  // ── «Покинуть технику» (Mark 2026-12-06): потеря без стрелка и без очков противнику, окно вылета открыто - вылет засчитан ──
  await sleep(300); const mLv = B.mark(), mLvA = A.mark(); B.send({ t: 'abandon' });
  const kLv = await B.wait((m) => m.t === 'kill' && m.victim === idB, 3000, mLv), swLv = await B.wait((m) => m.t === 'sw' && m.open, 3000, mLv);
  check('покинуть технику: потеря без стрелка, вылет засчитан, окно вылета открыто', kLv && !kLv.killer && kLv.by === 'ПОКИНУТ' && kLv.sorties === sp2.sorties - 1 && swLv, kLv && `${kLv.by}, вылетов ${kLv.sorties}, окно ${swLv ? 'открыто' : 'нет'}`);
  check('покинуть технику: противнику очков нет', !A.msgs.slice(mLvA).some((m) => m.t === 'score' && m.why === 'kill'));
  // ── таблица боя (Tab): в комнате «Смешанных» у игроков - объекты, ЗРК и перехваты (вместе со сбитиями, потерями и очками) ──
  const rTb = B.last.room, pTb = rTb && rTb.players.find((q) => q.id === idB);
  check('таблица боя: в комнате объекты, ЗРК, перехваты, сбития, потери, очки', pTb && ['obj', 'sam', 'int', 'k', 'd', 'score'].every((k) => typeof pTb[k] === 'number') && pTb.d >= 2, pTb && `obj ${pTb.obj} sam ${pTb.sam} int ${pTb.int} d ${pTb.d}`);

  // ── счётчики итога (ev: avObj / sams / avInt) = очкам за объекты, ЗРК и перехват; восток ушёл - конец боя ──
  const mE = B.mark(); A.send({ t: 'leave' });
  const end = await B.wait((m) => m.t === 'end', 5000, mE), rowB = end && end.players.find((q) => q.id === idB);
  const pts = (why) => [...bMsgs, ...B.msgs].filter((m) => m.t === 'score' && m.why === why).length;
  check('итог: счётчики объектов, ЗРК и перехвата = событиям очков', rowB && (rowB.obj || 0) === pts('obj') && (rowB.sam || 0) === pts('sam') && (rowB.int || 0) === pts('intercept'),
    rowB && `объекты ${rowB.obj}/${pts('obj')}, ЗРК ${rowB.sam}/${pts('sam')}, перехват ${rowB.int}/${pts('intercept')}`);

  // ── игрок без связи после потери: «На полосу» за него жмёт ИИ (журнал: sortie ai 1) ──
  C = await client('ВойнаИИ', 'pid-wc'); const wC = await C.wait((m) => m.t === 'welcome');
  const sC = WR.autoSet('east', 4, rnd); C.send({ t: 'create', mode: 'arcade', size: 1, side: 'east', plane: sC.cover[0][0], war: 1, wset: sC });
  await C.wait((m) => m.t === 'room'); C.send({ t: 'ready', on: true });
  const stC = await C.wait((m) => m.t === 'start', 10000);
  pC = pilot(C); if (stC) { Object.assign(pC.pos, { x: stC.seat.x, y: stC.seat.y + 2, z: stC.seat.z }); pC.yaw = stC.seat.yaw; } pC.on = true;
  await sleep(1500); const mC = C.mark(); C.send({ t: 'self', why: 'ground' });
  const kC = await C.wait((m) => m.t === 'kill' && wC && m.victim === wC.id, 4000, mC);
  pC.on = false; clearInterval(pC.timer); C.ws.close();
  await sleep(5000);
  const jl = [...Deno.readDirSync(LOG_DIR)].filter((f) => f.name.endsWith('.jsonl')).flatMap((f) => Deno.readTextFileSync(LOG_DIR + '/' + f.name).split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const auto = jl.find((e) => e.ev === 'av_sortie' && e.who === 'ВойнаИИ' && e.ai === 1);
  check('без связи после потери: новый вылет за игрока (ИИ)', kC && auto, auto ? `${auto.role} ${auto.plane}` : kC ? 'нет вылета' : 'нет потери');

  // ── вход в идущий бой на место последнего бота команды: бой продолжается (раньше - сразу «wipe») ──
  D = await client('ВойнаВозврат', 'pid-wd'); const wD = await D.wait((m) => m.t === 'welcome');
  const sD = WR.autoSet('east', 4, rnd); D.send({ t: 'create', mode: 'arcade', size: 1, side: 'east', plane: sD.cover[0][0], war: 1, wset: sD });
  const rD = await D.wait((m) => m.t === 'room'); D.send({ t: 'ready', on: true });
  const stD = await D.wait((m) => m.t === 'start', 10000);
  pD = pilot(D); if (stD) { Object.assign(pD.pos, { x: stD.seat.x, y: stD.seat.y + 2, z: stD.seat.z }); pD.yaw = stD.seat.yaw; } pD.on = true; /* шлёт состояния - самолёт не уходит ИИ */
  D.on = (m) => { if (m.t === 'you' && !m.dead) D.send({ t: 'back', n: m.n }); };
  await D.wait((m) => m.t === 'room' && m.state === 'play', 5000);
  E = await client('ВойнаНаМесто', 'pid-wx'); await E.wait((m) => m.t === 'welcome');
  const mE0 = D.mark(), sEw = WR.autoSet('west', 4, rnd); E.send({ t: 'join', code: rD.code, side: 'west', plane: sEw.cover[0][0], wset: sEw });
  const stE = await E.wait((m) => m.t === 'start', 5000), endE = await D.wait((m) => m.t === 'end', 2000, mE0);
  check('вход на место последнего бота команды: бой идёт', stE && !endE, endE ? `конец: ${endE.why}` : stE ? 'start' : 'нет start');
  // ── сбит и перезагрузил страницу: борт выбирает сам (ИИ не жмёт «На полосу» за него) ──
  await sleep(1500); const mDk = D.mark(); D.send({ t: 'self', why: 'ground' });
  const kD = await D.wait((m) => m.t === 'kill' && wD && m.victim === wD.id, 4000, mDk);
  pD.on = false; clearInterval(pD.timer); D.ws.close(); await sleep(300);
  const D2 = await client('ВойнаВозврат', 'pid-wd', { resume: 1 }); D = D2;
  const sR2 = await D.wait((m) => m.t === 'start' && m.resume, 6000);
  const autoD = await D.wait((m) => m.t === 'spawn' && wD && m.id === wD.id, 9500);
  check('сбит, вернулся перезагрузкой: вылета за него нет (окно ждёт)', kD && sR2 && sR2.resume.you && sR2.resume.you.dead && !autoD, autoD ? 'ИИ выпустил борт' : !kD ? 'нет потери' : !sR2 ? 'нет start' : '');
  const mDg = D.mark(); D.send({ t: 'go' });
  const spD = await D.wait((m) => m.t === 'spawn' && wD && m.id === wD.id, 4000, mDg);
  check('… и вылетает по своему «На полосу»; противнику spawn без набора', spD && spD.role && Array.isArray(spD.ag), spD && `${spD.role} ${spD.plane}`);
  const spF = await E.wait((m) => m.t === 'spawn' && wD && m.id === wD.id, 2000);
  check('spawn противника: без ag / role / lo / load', spF && spF.ag === undefined && spF.role === undefined && spF.lo === undefined && spF.load === undefined, spF ? Object.keys(spF).join(',') : 'нет spawn');

  // ── быстрый поиск ──
  const qs1 = await Q1.wait((m) => m.t === 'start', 20000), qs2 = await Q2.wait((m) => m.t === 'start', 20000);
  check('быстрый поиск войны: комната с war у обоих', qs1 && qs1.war && qs2 && qs2.war, qs1 && `${qs1.plane} / ${qs2 && qs2.plane}`);
  const qg = await Q1.wait((m) => m.t === 'gs', 5000);
  check('быстрый поиск: ЗРК своих 6 участников, чужие скрыты', qg && qg.U.length === 6 && qg.U.every((u) => u[1] === 0), qg && `ЗРК ${qg.U.length}`);
  // ── вход в идущий бой на место бота: ЗРК бота - новому игроку (gn всем, в gs - его) ──
  const code = Q1.msgs.filter((m) => m.t === 'room').pop().code, mQ = Q1.mark();
  J = await client('ВойнаВход', 'pid-wj'); const wJ = await J.wait((m) => m.t === 'welcome');
  J.send({ t: 'join', code, side: 'east', plane: qE.cover[0][0], wset: qE });
  const gJ = await J.wait((m) => m.t === 'gs', 6000), gn = await Q1.wait((m) => m.t === 'gn' && wJ && m.to === wJ.id, 4000, mQ);
  check('вход на место бота: его ЗРК - новому игроку', gJ && wJ && gJ.U.some((u) => u[6] === wJ.id) && gn, gJ && `ЗРК игрока ${gJ.U.filter((u) => wJ && u[6] === wJ.id).map((u) => u[2]).join(', ')}, gn ${gn ? 'есть' : 'нет'}`);
  await sleep(4000);
  const bW = Q1.msgs.filter((m) => m.t === 'wl').length;
  check('боты-штурмовики (сведения)', true, `сбросов за ~5 с: ${bW}`);
} catch (e) {
  check('тест без исключений', false, e && e.stack || String(e));
} finally {
  if (pB) clearInterval(pB.timer); if (pC) clearInterval(pC.timer); if (pD) clearInterval(pD.timer);
  for (const c of [A, B, Q1, Q2, C, J, D, E]) try { c && c.ws.close(); } catch (_) { /* */ }
  await sleep(300);
  const errs = srvLog.split('\n').filter((l) => /Error|наземная война|TypeError|ReferenceError/.test(l));
  check('сервер без ошибок', errs.length === 0, errs.slice(0, 5).join(' | '));
  try { srv.kill(); } catch (_) { /* */ }
  const bad = results.filter((r) => !r[1]).length;
  console.log(`\nитог: ${results.length - bad} OK, ${bad} ошибок`);
  Deno.exit(bad ? 1 : 0);
}
