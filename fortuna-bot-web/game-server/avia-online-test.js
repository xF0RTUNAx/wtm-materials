// Автопроверка онлайна «Авиа боя» без браузера (адрес /av): поднимает сервер на свободном порту и играет клиентами-людьми.
//   deno run --allow-net --allow-read --allow-write --allow-env --allow-run game-server/avia-online-test.js
// Сервер - режим разработки (вход по нику), AV_FAST=1 (отсчёт 1 с, возрождение 2 с, ремонт 3 с, «призрак» 2 с, итоги 3 с) и AV_MATCH_T (бой 60 с).
// Проверяем: комната по коду и «Готов» (восток против запада, пустые места - боты), старт на своих аэродромах и места на полосах, взлёт
// по состояниям («призрак» после отрыва, пуск в нём - отказ), пуск ракеты по противнику → попадание (событие с уроном) → сбитие → очки,
// новый вылет со своего аэродрома (вылеты уменьшаются), «ремонт готов» вне площадки и раньше срока - отказ, на площадке - засчитан (+20 за
// подбитый), обрыв связи - самолёт ведёт ИИ, быстрый поиск (двое → комната 6 × 6 с ботами), вылеты кончились у стороны - победа другой,
// конец боя по времени. Этап 3: звено (три самолёта АР ±1, смена между вылетами только из звена), возвращение сбитого с resume (время до
// вылета), вход в комнату во время итогов. Итог - список OK / ОШИБКА.
import * as O from '../games/airdef/avia/online.js';
import { avLoadOf } from '../games/airdef/avia/avia-data.js';

const MATCH = 60;
const PORT = (() => { const l = Deno.listen({ port: 0, hostname: '127.0.0.1' }); const p = l.addr.port; l.close(); return p; })();
const LOG_DIR = Deno.makeTempDirSync({ prefix: 'avia-log-' });
const srv = new Deno.Command('deno', { args: ['run', '--allow-net', '--allow-read', '--allow-write', '--allow-env', new URL('./server.js', import.meta.url).pathname],
  env: { PORT: String(PORT), HOST: '127.0.0.1', AV_FAST: '1', AV_MATCH_T: String(MATCH), LOG_DIR }, stdout: 'piped', stderr: 'piped' }).spawn();
let srvLog = '';
for (const s of [srv.stdout, srv.stderr]) (async () => { const d = new TextDecoder(); for await (const ch of s) srvLog += d.decode(ch); })();

const results = [];
const check = (name, ok, info = '') => { results.push([name, !!ok, info]); console.log((ok ? 'OK      ' : 'ОШИБКА  ') + name + (info ? ' · ' + info : '')); return !!ok; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = JSON.parse(Deno.readTextFileSync(new URL('../games/airdef/avia/world-provence/world.json', import.meta.url)));
const PL = (f) => JSON.parse(Deno.readTextFileSync(new URL(`../games/airdef/avia/world-provence/av_air_place_${f}.json`, import.meta.url)));
// пара аэродромов зависит от АР комнаты: сервер шлёт её в start.air
let SLOTS = null, SITE = null;
const useAir = (ids) => { const Wp = O.worldFor(W, ids); SLOTS = { east: O.startSlots(Wp, PL('e'), 'east'), west: O.startSlots(Wp, PL('w'), 'west') }; SITE = { east: O.siteOf(Wp, 'east'), west: O.siteOf(Wp, 'west') }; };
useAir(O.pairOfAr(4));
const d2 = (a, b) => Math.hypot(a[0] - b.x, a[2] - b.z);

async function client(name, pid, resume = false) {
  for (let i = 0; i < 120; i++) {
    try {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/av`); const c = { ws, name, msgs: [], last: {} };
      await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
      ws.onmessage = (e) => { const m = JSON.parse(e.data); c.msgs.push(m); c.last[m.t] = m; if (c.on) c.on(m); };
      c.send = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
      c.mark = () => c.msgs.length;
      c.wait = async (f, ms = 10000, from = 0) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { for (let k = from; k < c.msgs.length; k++) if (f(c.msgs[k])) return c.msgs[k]; await sleep(25); } return null; };
      c.send({ t: 'hello', name, pid, ...(resume ? { resume: 1 } : {}) });
      return c;
    } catch (_) { await sleep(250); }
  }
  throw new Error('сервер не поднялся');
}
// лётчик теста: своё состояние, 20 раз в секунду - состояние серверу; fly - как двигать (разбег, набор, прямой полёт)
function pilot(c) {
  const p = { c, on: false, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, thr: 0, ab: false, gear: true, ground: true, brake: false, fuel: 1, hp: 100, acc: 0, climb: 0 };
  p.state = () => O.packState(p);
  p.place = (s) => { Object.assign(p, { pos: { x: s.x, y: s.y + 2, z: s.z }, yaw: s.yaw, pitch: 0, speed: 0, thr: 0, gear: true, ground: true, acc: 0, climb: 0 }); };
  p.timer = setInterval(() => {
    if (!p.on) return; const dt = 0.05;
    p.speed = Math.max(0, p.speed + p.acc * dt);
    if (p.ground && p.speed > 85) { p.ground = false; p.gear = false; p.pitch = 0.15; p.climb = 1; } // отрыв
    const cp = Math.cos(p.pitch);
    p.pos.x += -Math.sin(p.yaw) * cp * p.speed * dt; p.pos.z += -Math.cos(p.yaw) * cp * p.speed * dt; p.pos.y += Math.sin(p.pitch) * p.speed * dt;
    c.send({ t: 'st', s: p.state() });
  }, 50);
  return p;
}
const row = (snap, id) => snap && snap.P.find((q) => q[0] === id);
const ST = 3; // в строке снимка состояние начинается с 4-го числа: [id, флаги, корпус, ...состояние, захват]

// вылеты кончились у всей стороны - победа другой: комната 1 × 1 без ботов, запад трижды разбивается сам (клиент сообщает «self»)
async function wipeRoom(C, D) {
  await C.wait((m) => m.t === 'welcome'); const wD = await D.wait((m) => m.t === 'welcome');
  C.send({ t: 'create', mode: 'arcade', size: 1, side: 'east', plane: 'e_su27' });
  const r = await C.wait((m) => m.t === 'room'); C.send({ t: 'fill', on: false });
  D.send({ t: 'join', code: r.code, side: 'west', plane: 'e_f15e', modern: true });
  await D.wait((m) => m.t === 'room' && m.players.length === 2 && !m.players.some((q) => q.bot) && m.players.find((q) => q.id === wD.id).modern);
  C.send({ t: 'ready', on: true }); D.send({ t: 'ready', on: true });
  const st = await D.wait((m) => m.t === 'start');
  const kills = []; let back = null;
  for (let i = 0; i < 3; i++) {
    await sleep(i ? 2600 : 1300); const m0 = D.mark();
    D.send({ t: 'self', why: 'ground' }); D.send({ t: 'self', why: 'ground' }); // второй - уже по сбитому, не считается
    const k = await D.wait((m) => m.t === 'kill' && m.victim === wD.id, 3000, m0); if (k) kills.push(k);
    if (i === 0) { // сбитый перезагрузил страницу (смена самолёта звена): вернулся с resume - «you» со временем до вылета
      D.ws.close(); await sleep(200); D = await client('Вылеты2', 'pid-w2', true);
      const w = await D.wait((m) => m.t === 'welcome'), s2 = await D.wait((m) => m.t === 'start');
      back = { resumed: w && w.resumed, you: s2 && s2.resume && s2.resume.you };
    }
  }
  const end = await D.wait((m) => m.t === 'end', 5000);
  return { st, kills, end, idD: wD.id, back, D };
}

let A, B, Q1, Q2, pA, pB, C, D;
try {
  [A, B, Q1, Q2, C, D] = await Promise.all([client('Восток', 'pid-east'), client('Запад', 'pid-west'), client('Поиск1', 'pid-q1'), client('Поиск2', 'pid-q2'), client('Вылеты1', 'pid-w1'), client('Вылеты2', 'pid-w2')]);
  const wipe = wipeRoom(C, D);
  const wA = await A.wait((m) => m.t === 'welcome'), wB = await B.wait((m) => m.t === 'welcome');
  check('вход двух игроков', wA && wB);
  const idA = wA.id, idB = wB.id;
  const h = await (await fetch(`http://127.0.0.1:${PORT}/health`)).json();
  check('сервер: «Авиа бой» загружен, рельеф прочитан', h.avia && h.avia.map === 'ready', h.avia ? 'рельеф: ' + h.avia.map : 'нет avia в /health');

  // быстрый поиск - параллельно: двое с самолётами АР 4 (МиГ-29 и F-16) → «Бой найден» → подтвердили → комната 6 × 6
  await Q1.wait((m) => m.t === 'welcome'); await Q2.wait((m) => m.t === 'welcome');
  for (const Q of [Q1, Q2]) Q.on = (m) => { if (m.t === 'found') Q.send({ t: 'accept' }); }; // подтверждают сразу
  Q1.send({ t: 'queue', mode: 'arcade', plane: 'mig29' }); Q2.send({ t: 'queue', mode: 'arcade', plane: 'e_f18c' });

  // ── комната по коду: восток создаёт, запад входит, оба «Готов» ──
  A.send({ t: 'create', mode: 'real', size: 2, side: 'east', plane: 'mig29', set: [['mig29', 0], ['e_su27', 0], ['e_mig21n', 0]] });
  const room0 = await A.wait((m) => m.t === 'room');
  check('комната по коду создана', room0 && /^[A-Z2-9]{4}$/.test(room0.code), room0 && room0.code);
  const setA = room0 && room0.players.find((q) => q.id === idA).set;
  check('звено: самолёты АР ±1 от основного, остальное отброшено', JSON.stringify(setA) === JSON.stringify([['mig29', 0], ['e_su27', 0]]), JSON.stringify(setA));
  B.send({ t: 'join', code: room0.code, side: 'west', plane: 'f16', set: [['f16', 0], ['e_f18c', 0]] });
  const room1 = await B.wait((m) => m.t === 'room' && m.players.length === 2);
  check('второй вошёл по коду за запад', room1 && room1.players.find((q) => q.id === idB).side === 'west' && room1.players.find((q) => q.id === idA).side === 'east');
  B.send({ t: 'plane', key: 'mig29' });
  const dn = await B.wait((m) => m.t === 'deny' && m.what === 'plane');
  check('самолёт чужой стороны - отказ', !!dn, dn && dn.msg);
  const mA = A.mark(), mB = B.mark();
  A.send({ t: 'ready', on: true }); B.send({ t: 'ready', on: true });
  const sA = await A.wait((m) => m.t === 'start', 10000, mA), sB = await B.wait((m) => m.t === 'start', 10000, mB);
  check('оба «Готов» - старт боя', sA && sB);
  check('в старте - пара аэродромов по АР комнаты', sA && Array.isArray(sA.air) && sA.air.join() === O.pairOfAr(sA.ar).join() && sB && sB.air.join() === sA.air.join(), sA && `АР ${sA.ar}: ${sA.air}`);
  if (sA && sA.air) useAir(sA.air);
  const rStart = await A.wait((m) => m.t === 'room' && m.state !== 'lobby', 5000, mA);
  const bots = rStart ? rStart.players.filter((q) => q.bot) : [];
  check('пустые места заняли боты (2 × 2)', rStart && rStart.players.length === 4 && bots.length === 2 && bots.some((q) => q.side === 'east') && bots.some((q) => q.side === 'west'),
    rStart && rStart.players.map((q) => `${q.name}/${q.side}/${q.plane}`).join(', '));

  // ── старт на своих аэродромах: места на исполнительных старта, парами ──
  const seatA = sA.seat, seatB = sB.seat;
  check('восток стартует со своего аэродрома (место 1 на полосе)', seatA && Math.hypot(seatA.x - SLOTS.east[0].x, seatA.z - SLOTS.east[0].z) < 1 && O.onPad(SITE.east, seatA.x, seatA.z), seatA && `${seatA.rw}, курс ${seatA.hdg}°`);
  check('запад стартует со своего аэродрома (место 1 на полосе)', seatB && Math.hypot(seatB.x - SLOTS.west[0].x, seatB.z - SLOTS.west[0].z) < 1 && O.onPad(SITE.west, seatB.x, seatB.z), seatB && `${seatB.rw}, курс ${seatB.hdg}°`);
  const botE = bots.find((q) => q.side === 'east'), sBotE = botE && sA.seats[botE.id];
  check('ведомый восток - в паре рядом (≈20 м поперёк полосы)', sBotE && Math.abs(Math.hypot(sBotE[0] - seatA.x, sBotE[2] - seatA.z) - 20) < 1);
  check('места по 3 пары, следующая - на 150 м дальше вдоль полосы', Math.abs(Math.hypot(SLOTS.east[4].x - SLOTS.east[0].x, SLOTS.east[4].z - SLOTS.east[0].z) - 150) < 1 && SLOTS.east[2].rw !== SLOTS.east[0].rw);
  const dBases = Math.hypot(SITE.east.x - SITE.west.x, SITE.east.z - SITE.west.z);
  const brg = (Math.atan2(SITE.west.x - SITE.east.x, -(SITE.west.z - SITE.east.z)) * 180 / Math.PI + 360) % 360;
  check('аэродромы 40-110 км, взлёт - в сторону противника', dBases > 40000 && dBases < 110000 && Math.abs(((seatA.hdg - brg) % 360 + 540) % 360 - 180) < 45, `${Math.round(dBases / 1000)} км, курс ${seatA.hdg}° на ${Math.round(brg)}°`);

  // ── взлёт: разбег по полосе, отрыв, «призрак» ──
  pA = pilot(A); pB = pilot(B); pA.place(seatA); pB.place(seatB);
  await sleep(1300); // отсчёт
  pA.on = pB.on = true; pA.thr = pB.thr = 1; pA.ab = pB.ab = true; pA.acc = pB.acc = 25;
  let snap = null; const mRoll = A.mark();
  await sleep(1500);
  snap = A.last.snap; let ra = row(snap, idA);
  check('разбег: сервер видит самолёт на полосе (на земле, движется)', ra && (ra[ST + 8] & O.F_GROUND) && Math.hypot(ra[ST] - seatA.x, ra[ST + 2] - seatA.z) > 10, ra && `${Math.round(Math.hypot(ra[ST] - seatA.x, ra[ST + 2] - seatA.z))} м от места`);
  const air = await A.wait((m) => m.t === 'snap' && row(m, idA) && !(row(m, idA)[ST + 8] & O.F_GROUND), 8000, mRoll);
  ra = row(air, idA);
  check('отрыв: самолёт в воздухе, «призрак» включён', ra && (ra[1] & O.PF_GHOST), ra && `высота ${Math.round(ra[ST + 1])} м`);
  const botRows = air ? bots.map((b) => row(air, b.id)) : [];
  check('боты взлетели со своих аэродромов', botRows.length === 2 && botRows.every((q, i) => q && (q[1] & O.PF_ALIVE) && q[ST + 1] > 40 && d2(q.slice(ST), SITE[bots[i].side]) < 6000));
  // пуск в «призраке» - отказ
  const mG = A.mark(); A.send({ t: 'launch', key: 'av_r73', slot: 2, target: idB });
  const dg = await A.wait((m) => m.t === 'deny' && m.what === 'launch', 3000, mG);
  check('пуск в «призраке» - отказ', dg && dg.why === 'ghost', dg && dg.msg);
  // «ремонт готов» в воздухе - отказ
  const mR0 = B.mark(); B.send({ t: 'repair' });
  const dr0 = await B.wait((m) => m.t === 'deny' && m.what === 'repair', 3000, mR0);
  check('«ремонт готов» вне площадки - отказ', dr0 && dr0.why === 'pad', dr0 && dr0.msg);
  await sleep(2300); // «призрак» кончился (AV_FAST: 2 с)

  // ── бой: оба над центром карты, запад в 3 км впереди востока, оба на север; восток - захват и пуски, пока не собьёт ──
  Object.assign(pA, { pos: { x: 0, y: 6000, z: 20000 }, yaw: 0, pitch: 0, speed: 300, acc: 0, ab: false, thr: 0.9 });
  Object.assign(pB, { pos: { x: 0, y: 6000, z: 17000 }, yaw: 0, pitch: 0, speed: 240, acc: 0, ab: false, thr: 0.8 });
  B.on = (m) => { if (m.t === 'hurt') pB.hp = m.hp; };
  await sleep(600);
  const mF = A.mark(), mFB = B.mark();
  A.send({ t: 'lock', target: idB });
  const order = [2, 3, 0, 4, 5, 1], load = sA.load;
  check('подвеска МиГ-29 на старте - с сервера', Array.isArray(load) && load[0] === 'av_r27r' && load[2] === 'av_r73', load && load.join(','));
  let kill = null;
  for (const slot of order) {
    A.send({ t: 'launch', key: load[slot], slot, target: idB, s: pA.state() });
    for (let k = 0; k < 40 && !kill; k++) { await sleep(100); kill = B.msgs.slice(mFB).find((m) => m.t === 'kill' && m.victim === idB); }
    if (kill) break;
  }
  const ml = B.msgs.slice(mFB).find((m) => m.t === 'ml' && m.owner === idA);
  check('пуск принят: событие пуска у противника', ml && ml.target === idB, ml && ml.key);
  check('ракета в снимках сервера (цель - запад)', B.msgs.slice(mFB).some((m) => m.t === 'snap' && m.M.some((x) => x[9] === idB)));
  const hurts = B.msgs.slice(mFB).filter((m) => m.t === 'hurt');
  check('попадание: событие пострадавшему с уроном и точкой подрыва', hurts.length && hurts.every((m) => m.amount > 0 && Array.isArray(m.p) && m.from === idA), hurts.map((m) => m.amount).join(' + '));
  check('сбитие засчитано стрелку', kill && kill.killer === idA, kill && `${kill.by}, вылетов осталось ${kill.sorties}`);
  check('вылеты уменьшились (3 → 2)', kill && kill.sorties === 2 && !kill.out);
  // между вылетами - самолёт только из звена
  const mP = B.mark(); B.send({ t: 'plane', key: 'e_f15e' });
  const dnS = await B.wait((m) => m.t === 'deny' && m.what === 'plane', 2000, mP);
  check('сбит: самолёт не из звена - отказ', !!dnS, dnS && dnS.msg);
  B.send({ t: 'plane', key: 'e_f18c' });
  const scA = A.msgs.slice(mF).filter((m) => m.t === 'score'), hits = scA.filter((m) => m.why === 'hit').length;
  check('очки: попадание +20, сбитие +100', scA.some((m) => m.why === 'kill' && m.pts === 100) && hits > 0 && scA[scA.length - 1].score === 100 + 20 * hits, scA.length ? `${scA[scA.length - 1].score} (попаданий ${hits})` : 'нет');
  pB.on = false;

  // ── новый вылет запада со своего аэродрома ──
  const sp = await B.wait((m) => m.t === 'spawn' && m.id === idB, 6000, mFB);
  check('новый вылет - со своего аэродрома, на своём месте', sp && Math.hypot(sp.s[0] - SLOTS.west[0].x, sp.s[2] - SLOTS.west[0].z) < 1 && sp.sorties === 2 && !sp.air, sp && `вылетов ${sp.sorties}`);
  check('новый вылет - на выбранном самолёте звена', sp && sp.plane === 'e_f18c', sp && sp.plane);
  const rv = await B.wait((m) => m.t === 'room' && m.players.find((q) => q.id === idB && q.alive && q.sorties === 2), 3000, mFB);
  check('в комнате у запада 2 вылета', !!rv);

  // ── ремонт: стоит на своей площадке (подбит - корпус 60), раньше срока - отказ, после 3 с - засчитан ──
  pB.place(seatB); pB.hp = 60; pB.on = true;
  await sleep(500);
  const mR1 = B.mark(); B.send({ t: 'repair' });
  const dr1 = await B.wait((m) => m.t === 'deny' && m.what === 'repair', 3000, mR1);
  check('«ремонт готов» раньше срока - отказ', dr1 && dr1.why === 'early', dr1 && dr1.msg);
  await sleep(1800);
  const mR2 = B.mark(); B.send({ t: 'repair' });
  const rp = await B.wait((m) => m.t === 'repaired', 3000, mR2);
  check('«ремонт готов» на площадке засчитан: корпус, бак, ракеты', rp && rp.hp === 100 && rp.fuel === 1 && rp.load && rp.load.every(Boolean), rp && rp.load.join(','));
  const sv = B.msgs.slice(mR2).find((m) => m.t === 'score' && m.why === 'saved');
  check('вернул подбитый самолёт: +20', rp && rp.saved === 1 && sv && sv.pts === 20);
  pB.hp = 100;

  // ── «Нужна помощь» (Mark 2026-12-06): метка - только своей команде, не чаще раза в 30 с ──
  const mH = B.mark(), mHA = A.mark(); B.send({ t: 'help' }); await sleep(300); B.send({ t: 'help' });
  await sleep(700); const hB = B.msgs.slice(mH).filter((m) => m.t === 'help'), hA = A.msgs.slice(mHA).filter((m) => m.t === 'help');
  check('помощь: метка своей команде с местом, противнику - нет', hB.length >= 1 && hB[0].id === idB && Array.isArray(hB[0].p) && hB[0].p.length === 2 && !hA.length, hB[0] && JSON.stringify(hB[0].p));
  check('помощь: не чаще раза в 30 с (повтор через 0,3 с не прошёл)', hB.length === 1, `меток ${hB.length}`);
  // ── таблица боя: в комнате у каждого - сбития, потери, очки ──
  const rT = B.last.room, rTp = rT && rT.players.find((q) => q.id === idA);
  check('таблица боя: в комнате сбития, потери и очки игроков', rTp && rTp.k === 1 && typeof rTp.d === 'number' && rTp.score >= 100, rTp && `k ${rTp.k} d ${rTp.d} очки ${rTp.score}`);
  // ── «Покинуть технику»: потеря засчитана (вылет -1), сбития и очков противнику нет, новый вылет по правилам режима ──
  const mL = B.mark(), mLA = A.mark(); B.send({ t: 'abandon' });
  const kL = await B.wait((m) => m.t === 'kill' && m.victim === idB, 3000, mL);
  check('покинуть технику: потеря засчитана, вылетов 2 → 1, без стрелка', kL && !kL.killer && kL.by === 'ПОКИНУТ' && kL.sorties === 1 && !kL.out, kL && `${kL.by}, вылетов ${kL.sorties}`);
  check('покинуть технику: новый вылет будет (возрождение по правилам)', kL && kL.respawn > 0, kL && `через ${kL.respawn} с`);
  await sleep(400); check('покинуть технику: противнику очков нет', !A.msgs.slice(mLA).some((m) => m.t === 'score'));
  B.send({ t: 'abandon' }); await sleep(300); check('покинуть технику: второй раз по уже потерянному - не считается', B.msgs.slice(mL).filter((m) => m.t === 'kill' && m.victim === idB).length === 1);
  const spL = await B.wait((m) => m.t === 'spawn' && m.id === idB, 5000, mL); check('после «покинуть» - новый вылет', !!spL, spL && `вылетов ${spL.sorties}`);
  if (spL) { pB.place({ x: spL.s[0], y: spL.s[1], z: spL.s[2], yaw: spL.s[3] }); pB.on = true; }

  // ── обрыв связи востока: самолёт ведёт ИИ ──
  const mD = B.mark(); pA.on = false; clearInterval(pA.timer); A.ws.close();
  const rAI = await B.wait((m) => m.t === 'room' && m.players.find((q) => q.id === idA && q.ai && q.away), 5000, mD);
  check('обрыв связи: в комнате «нет связи, ведёт ИИ»', !!rAI);
  await sleep(300); const s1 = row(B.last.snap, idA); await sleep(1500); const s2 = row(B.last.snap, idA);
  check('самолёт без связи летит под ИИ (снимки)', s1 && s2 && (s2[1] & O.PF_AI) && (s2[1] & O.PF_ALIVE) && Math.hypot(s2[ST] - s1[ST], s2[ST + 2] - s1[ST + 2]) > 100, s1 && s2 && `${Math.round(Math.hypot(s2[ST] - s1[ST], s2[ST + 2] - s1[ST + 2]))} м за 1,5 с`);

  // ── быстрый поиск (шёл параллельно) ──
  const f1 = await Q1.wait((m) => m.t === 'found', 3000), f2 = await Q2.wait((m) => m.t === 'found', 3000);
  check('быстрый поиск: «Бой найден» обоим (АР 4 ±1)', f1 && f2 && f1.ar === 4, f1 && `АР ${f1.ar}`);
  const qs1 = await Q1.wait((m) => m.t === 'start', 6000), qr = await Q1.wait((m) => m.t === 'room' && m.quick && m.players.length === 12, 3000);
  check('быстрый поиск: комната 6 × 6, боты на пустых местах, бой начался', qs1 && qr && qr.players.filter((q) => q.bot).length === 10 && qr.players.filter((q) => q.side === 'east').length === 6,
    qr && qr.players.filter((q) => q.bot).map((q) => q.plane).join(','));
  // одиночка: «Отменить» - ответ «поиск остановлен»; снова в очередь - через минуту (AV_FAST: 4 с) бой с ботами без «Принять» (Mark 2026-12-09)
  const S = await client('Одиночка', 'pid-solo'); await S.wait((m) => m.t === 'welcome');
  S.send({ t: 'queue', mode: 'real', plane: 'f16' }); await S.wait((m) => m.t === 'queued', 3000);
  const mU = S.mark(); S.send({ t: 'unqueue' });
  check('отмена поиска: сервер отвечает «поиск остановлен»', !!await S.wait((m) => m.t === 'unqueued', 3000, mU));
  const mS = S.mark(); S.send({ t: 'queue', mode: 'real', plane: 'f16' });
  const sr = await S.wait((m) => m.t === 'room' && m.quick && m.players.length === 12, 9000, mS), ss = await S.wait((m) => m.t === 'start', 6000, mS);
  check('один в поиске дольше минуты - бой 6 × 6 с ботами, без «Принять»', sr && ss && sr.players.filter((q) => q.bot).length === 11 && !S.msgs.slice(mS).some((m) => m.t === 'found'),
    sr && `ботов ${sr.players.filter((q) => q.bot).length}`);
  S.ws.close();

  // ── вылеты кончились у стороны ──
  const wp = await wipe;
  check('подвеска «Современная» с сервера (F-15E: AIM-120C вместо AIM-7M)', wp.st && wp.st.load && wp.st.load.join() === avLoadOf('e_f15e', true).map((k) => 'av_' + k).join() && wp.st.load[0] === 'av_aim120c', wp.st && wp.st.load && wp.st.load.join(','));
  check('разбился сам: вылет потерян без сбития, повтор не считается', wp.kills.length === 3 && wp.kills.every((k) => !k.killer) && wp.kills.map((k) => k.sorties).join() === '2,1,0' && wp.kills[2].out === 1, wp.kills.map((k) => k.sorties).join(' → '));
  check('у стороны кончились вылеты - победа другой', wp.end && wp.end.why === 'wipe' && wp.end.win === 0, wp.end && `${wp.end.why}, победа ${['восток', 'запад'][wp.end.win] || 'ничья'}`);
  check('сбитый вернулся с resume: «you» - сбит, время до вылета', wp.back && wp.back.resumed && wp.back.you && wp.back.you.dead === 1 && wp.back.you.respawn >= 0 && wp.back.you.respawn <= 2, JSON.stringify(wp.back && wp.back.you));
  D = wp.D;

  // ── конец боя по времени ──
  const end = await B.wait((m) => m.t === 'end', (MATCH + 15) * 1000, mD);
  check('конец боя по времени, победа - по очкам', end && end.why === 'time' && end.win === (end.score[0] > end.score[1] ? 0 : end.score[0] < end.score[1] ? 1 : -1), end && `счёт ${end.score.join(':')}, победа ${['восток', 'запад'][end.win] || 'ничья'}`);
  const crash = B.msgs.filter((m) => m.t === 'kill' && bots.some((b) => b.id === m.victim));
  check('боты за весь бой не разбились (взлёт с аэродрома, рельеф)', !crash.length, crash.map((m) => m.by).join(','));
  const pe = end && end.players.find((q) => q.id === idA);
  check('в итогах - сбития, потери и очки игроков', pe && pe.k === 1 && pe.score >= 120 && end.players.find((q) => q.id === idB).d === 2); /* запад: сбит + «покинуть технику» */
  // во время итогов: вошедший по коду («В комнату» после боя) ждёт лобби в комнате
  const E = await client('Итоги', 'pid-e'); await E.wait((m) => m.t === 'welcome');
  E.send({ t: 'join', code: room0.code, side: 'east', plane: 'mig29' });
  const re = await E.wait((m) => m.t === 'room' && m.code === room0.code, 3000);
  check('вход по коду во время итогов - в комнате, ждёт лобби', re && re.state === 'end', re && re.state);
  const lobby = await B.wait((m) => m.t === 'room' && m.state === 'lobby' && m.code === room0.code, 8000, mD);
  check('после итогов - снова лобби', !!lobby && lobby.players.some((q) => q.name === 'Итоги'));
  E.ws.close();
} catch (e) {
  check('без исключений в тесте', false, String(e && e.stack || e));
} finally {
  for (const p of [pA, pB]) if (p) clearInterval(p.timer);
  for (const c of [A, B, Q1, Q2, C, D]) try { c && c.ws.close(); } catch (_) { /* уже */ }
  const errs = srvLog.split('\n').filter((l) => /ошибка в|Error|не загрузил/.test(l));
  check('сервер без ошибок в журнале', !errs.length, errs.slice(0, 3).join(' | '));
  try { srv.kill(); } catch (_) { /* уже */ }
  await srv.status;
  try { Deno.removeSync(LOG_DIR, { recursive: true }); } catch (_) { /* пусть */ }
  const bad = results.filter(([, ok]) => !ok);
  console.log('\n«Авиа бой», онлайн: ' + (bad.length ? `ОШИБОК ${bad.length} из ${results.length}` : `все ${results.length} проверок - OK`));
  for (const [n, ok, info] of results) console.log(`  ${ok ? 'OK     ' : 'ОШИБКА '} ${n}${!ok && info ? ' · ' + info : ''}`);
  Deno.exit(bad.length ? 1 : 0);
}
