// «Авиа бой» онлайн - связь клиента с сервером (game-server/avia-rooms.js, адрес /av). Протокол - AVIA_DESIGN.md §9 «Протокол»,
// числа и упаковка - avia/online.js (общий с сервером). Здесь: соединение и вход (hello с билетом сайта), лобби (create / join, «Готов»,
// звено, боты, быстрый поиск), своё состояние 20 раз в секунду (st, packState), команды боя (lock, launch, cm, repair, self, back, plane)
// и приём снимков (snap) в буфер: чужие самолёты рисуются с задержкой DELAY между двумя снимками (интерполяция), ракеты - от последнего
// снимка вперёд по скорости. Обрыв в бою (keep) - переподключение с resume (место на сервере держится 60 с), не вышло - событие lost.
// События сервера (start, ml, mx, hurt, kill, spawn …) - через on(t, fn); лобби - avia/lobby.js (меню), бой - combat.js (net), сцена - stand.js.
/* global CONFIG */
import { packState, SNAP_HZ } from './online.js?v=20261206b';
import { activeAcc, ensureSession, authBody, refreshSession } from '../account.js?v=20261206b';

const PORT = 8787; // как у онлайна основной игры (airdef/net.js adServerUrl)
export function avServerUrl() {
  const h = location.hostname;
  if (/(^|\.)fortunawtm\.com$/.test(h)) return 'wss://game.fortunawtm.com/av';
  return `ws://${h || 'localhost'}:${PORT}/av`; // проверка: сервер на этом же компьютере (или по IP в сети)
}

// аккаунт для онлайна - как в основной игре (airdef/net.js account): ?mpname=… - проверка без сайта (pid test-…), иначе аккаунт игры (или сайта с прогрессом)
export function aviaAccount() {
  const t = new URLSearchParams(location.search).get('mpname');
  if (t) return { id: 'test-' + t, login: t };
  return activeAcc();
}
// билет сервера (функция сайта mp-ticket) - как fetchTicket в airdef/net.js: строка, null (нет билета / разработка) или 'need_game' (аккаунт сайта без прогресса игры)
export async function aviaTicket(acc) {
  try {
    if (typeof CONFIG === 'undefined' || !CONFIG.MP_TICKET_URL || !acc || String(acc.id).startsWith('test-') || String(acc.id).startsWith('rmock-')) return null;
    const key = String(CONFIG.SUPABASE_ANON_KEY).replace(/[^\x21-\x7E]/g, '');
    if (acc.kind === 'airdef') await ensureSession();
    const ask = () => { const b = { ...authBody(acc), game: 'airdef' }; return fetch(CONFIG.MP_TICKET_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, apikey: key }, body: JSON.stringify(b) }).then(async (r) => ({ r, d: await r.json().catch(() => ({})), sent: b.sess })); };
    let { r: res, d, sent } = await ask();
    if (res.status === 401 && d.code === 'session' && (await refreshSession(sent))) ({ r: res, d } = await ask());
    if (res.status === 403 && d.need_game) return 'need_game';
    return res.ok && d.ticket ? d.ticket : null;
  } catch (_) { return null; }
}

const DELAY = 0.1;   // чужие самолёты - на столько позади сервера (между двумя снимками, без рывков от неровной сети), с
const KEEP = 1.5;    // снимков в буфере - за столько секунд
const EXTRA = 0.3;   // снимки не пришли - досчёт вперёд по скорости не дальше, с
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const lerpA = (a, b, k) => a + wrapA(b - a) * k;

// name, pid - вход в режиме разработки (сервер без MP_SECRET); ticket - билет сайта: строка или функция (async), которую зовём при каждом
// подключении (билет живёт 10 минут); resume - вернуться в идущий бой (страница боя после меню, перезагрузка, обрыв);
// keep - страница боя: обрыв связи - переподключаться самим (с resume) до RE_MAX, не вышло - событие lost
const RE_MAX = 60000, OPEN_MS = 8000;
export function createAviaNet({ name, pid, ticket = null, resume = false, keep = false } = {}) {
  const N = { conn: 'off', me: null, room: null, start: null, err: '', T: 0, re: null, you: null };
  const L = {}; N.on = (t, f) => (L[t] = L[t] || []).push(f);
  const emit = (t, m) => { for (const f of L[t] || []) try { f(m); } catch (e) { console.warn('avia net', t, e); } };
  // события боя до того, как бой (combat.js) подписался на них (страница ещё грузит карту, а сервер уже прислал you / spawn / kill) - копим и отдаём в release()
  let held = null; const LIVE = new Set(['welcome', 'conn', 'close', 'start', 'room', 'err', 'noresume', 'search', 'queued', 'unqueued', 'found', 'accepted', 're', 'lost', 'needgame']);
  N.hold = () => { held = held || []; };
  N.release = () => { const q = held; held = null; if (q) for (const m of q) emit(m.t, m); };
  let ws = null, reTimer = 0;
  N.send = (m) => { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); } catch (_) { /* закрылась */ } };
  N.connect = (again = false) => new Promise((ok, bad) => {
    if (!again) { N.conn = 'connecting'; emit('conn', N.conn); }
    try { ws = new WebSocket(avServerUrl()); } catch (e) { ws = null; N.conn = 'error'; emit('conn', N.conn); bad(e); return; }
    const me = ws; let opened = false;
    const openT = setTimeout(() => { if (ws === me && !opened) try { me.close(); } catch (_) { /* уже */ } }, OPEN_MS); // туннель висит без ответа - не ждём вечно
    me.onopen = async () => {
      opened = true; clearTimeout(openT);
      const tk = typeof ticket === 'function' ? await ticket() : ticket; if (ws !== me) return;
      if (tk === 'need_game') { N.conn = 'needgame'; emit('conn', N.conn); emit('needgame', null); N.quit = true; try { me.close(); } catch (_) { /* уже */ } bad(new Error('need_game')); return; }
      N.send({ t: 'hello', ticket: tk, name, pid, ...(resume || again ? { resume: 1 } : {}) });
    };
    me.onerror = () => {};
    me.onclose = () => { clearTimeout(openT); if (ws !== me) return; ws = null;
      if (keep && N.me && !N.quit && !N.over) { dropped(); return; } // бой: переподключаемся сами
      N.conn = opened ? 'off' : 'error'; emit('conn', N.conn); emit('close', null); if (!opened) bad(new Error('сервер недоступен')); };
    me.onmessage = (e) => { if (ws !== me) return; let m; try { m = JSON.parse(e.data); } catch (_) { return; } handle(m); if (m.t === 'welcome') ok(m); };
  });
  N.close = () => { N.quit = true; clearTimeout(reTimer); try { ws && ws.close(); } catch (_) { /* уже */ } };
  N.drop = () => { try { ws && ws.close(); } catch (_) { /* уже */ } }; // обрыв без выхода (проверка переподключения)
  // ── обрыв в бою: попытки с resume раз в 2 с до RE_MAX; свёрнутая вкладка - ждём возвращения; вышло (welcome resumed) - re: null ──
  function dropped() {
    if (!N.re) { N.re = { t0: performance.now(), n: 0 }; N.conn = 'connecting'; emit('conn', N.conn); emit('re', N.re); }
    clearTimeout(reTimer); reTimer = setTimeout(retry, N.re.n ? 2000 : 500);
  }
  function retry() {
    if (!N.re || N.quit) return;
    if (performance.now() - N.re.t0 > RE_MAX) { giveUp('timeout'); return; }
    if (typeof document !== 'undefined' && document.hidden) { reTimer = setTimeout(retry, 1500); return; }
    N.re.n++; emit('re', N.re);
    N.connect(true).catch(() => { if (N.re && !N.quit && !ws) dropped(); });
  }
  function giveUp(why) { N.re = null; clearTimeout(reTimer); N.conn = 'off'; emit('conn', N.conn); emit('re', null); emit('lost', why); }
  if (keep && typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden && N.re && !ws) { clearTimeout(reTimer); retry(); } });
  // лобби: своя комната (mode arcade / real, size 1-6, side east / west, plane, modern, set - звено [[ключ, 0/1], …]) или по коду; «Готов»;
  // самолёт (в лобби - с новым звеном set; в бою между вылетами - любой из звена на следующий вылет)
  N.create = (o) => N.send({ t: 'create', ...o });
  N.join = (code, o = {}) => N.send({ t: 'join', code, ...o });
  N.ready = (on) => N.send({ t: 'ready', on: !!on });
  N.leave = () => N.send({ t: 'leave' });
  N.plane = (key, modern, set) => N.send({ t: 'plane', key, modern: !!modern, ...(set ? { set } : {}) });
  // создатель комнаты: бот в сторону (east / west), убрать бота, перевести участника, добивать ли пустые места ботами; быстрый поиск
  N.bot = (side) => N.send({ t: 'bot', side });
  N.kick = (id) => N.send({ t: 'kick', id });
  N.move = (id) => N.send({ t: 'move', id });
  N.fill = (on) => N.send({ t: 'fill', on: !!on });
  N.side = (side) => N.send({ t: 'side', side });
  N.queue = (o) => N.send({ t: 'queue', ...o });
  N.unqueue = () => N.send({ t: 'unqueue' });
  N.accept = () => N.send({ t: 'accept' });
  N.decline = () => N.send({ t: 'decline' });
  // бой: захват (id цели, 0 - сброс), пуск (ключ av_…, номер в подвеске, цель, состояние в момент нажатия), ловушки, «ремонт готов», потеря самолёта у себя, «поставил по you»
  N.lock = (target) => N.send({ t: 'lock', target: target || 0 });
  N.launch = (key, slot, target, c, lure) => N.send({ t: 'launch', key, slot, target: target || 0, s: c ? packState(c) : undefined, lure: lure || undefined }); // lure - ГСН на ловушке ('flare') или солнце ('sun')
  N.cm = (type) => N.send({ t: 'cm', type });
  N.repair = () => N.send({ t: 'repair' });
  N.self = (why) => N.send({ t: 'self', why });
  N.back = (n) => N.send({ t: 'back', n });
  // пауза: «Покинуть технику» - потеря без очков противнику; «Нужна помощь» - p [x, z], сервер не чаще раза в 30 с зовёт союзных ботов и шлёт метку союзникам (Mark 2026-12-06)
  N.abandon = () => N.send({ t: 'abandon' });
  N.help = (p) => N.send({ t: 'help', p });
  // «Прикрытие + Штурмовка + ПВО»: набор 2+2+2 в лобби, окно вылета (борт, подвеска, «На полосу»), ударное оружие (цель - ЗРК или точка), перестановка своего ЗРК
  N.wset = (wset) => N.send({ t: 'wset', wset });
  N.sortie = (role, i, v) => N.send({ t: 'sortie', role, i, ...(v !== undefined ? { v } : {}) });
  N.go = () => N.send({ t: 'go' });
  N.ag = (k, aim, tu, dir, c) => N.send({ t: 'ag', k, aim: aim || null, tu: tu || 0, dir: dir || null, s: c ? packState(c) : undefined });
  N.reloc = (id, spot) => N.send({ t: 'reloc', id, spot });
  // своё состояние - SNAP_HZ раз в секунду (вызывать каждый кадр; c - аппарат с pos, yaw, pitch, roll, speed, thr, ab, gear, ground, brake, fuel, hp)
  let stT = 0;
  N.tickState = (dt, c) => { stT -= dt; if (stT > 0) return; stT = Math.max(0, stT + 1 / SNAP_HZ); if (stT > 1 / SNAP_HZ) stT = 0; N.send({ t: 'st', s: packState(c) }); };

  // ═════════════ Снимки: буфер и часы сервера ═════════════
  // off - разница часов (наше время прихода - время боя сервера): берём наименьшую (снимок без задержки в сети), медленно отпускаем вверх
  const snaps = []; let off = null;
  const now = () => performance.now() / 1000;
  N.serverNow = () => (off === null ? N.T : now() - off);
  function onSnap(m) {
    const t = now(), d = t - m.T;
    if (off === null || d < off || m.T < N.T - 1) off = d; else off += (d - off) * 0.01;
    if (m.T < N.T - 1) snaps.length = 0; // время боя пошло заново (новый бой в той же комнате)
    const P = new Map(), M = new Map(); for (const r of m.P) P.set(r[0], r); for (const r of m.M) M.set(r[0], r);
    snaps.push({ T: m.T, P, M, S: m.S }); N.T = m.T; N.score = m.S;
    while (snaps.length > 2 && snaps[0].T < m.T - KEEP) snaps.shift();
    if (m.G || m.Wp) emit('gsnap', m); // наземная война: ракеты ЗРК и оружие в полёте (ground.js createGroundMirror.snap)
  }
  // строка игрока в снимке: [id, флаги, корпус, x, y, z, yaw, pitch, roll, скорость, газ, флаги состояния, топливо, корпус у клиента, захват]
  // planes(out) - Map id → { id, pf, hp, x, y, z, yaw, pitch, roll, speed, thr, fl, lock, fresh } на время «сервер - DELAY»; fresh - новый вылет (скачок - без сглаживания)
  const put = (o, id, ra, rb, k, ex) => {
    o.id = id; o.pf = rb[1]; o.hp = rb[2]; o.fl = rb[11]; o.lock = rb[14]; o.thr = ra[10] + (rb[10] - ra[10]) * k; o.speed = ra[9] + (rb[9] - ra[9]) * k;
    o.yaw = lerpA(ra[6], rb[6], k); o.pitch = ra[7] + (rb[7] - ra[7]) * k; o.roll = lerpA(ra[8], rb[8], k);
    o.x = ra[3] + (rb[3] - ra[3]) * k; o.y = ra[4] + (rb[4] - ra[4]) * k; o.z = ra[5] + (rb[5] - ra[5]) * k;
    if (ex > 0) { const cp = Math.cos(o.pitch) * o.speed * ex; o.x -= Math.sin(o.yaw) * cp; o.z -= Math.cos(o.yaw) * cp; o.y += Math.sin(o.pitch) * o.speed * ex; } // досчёт вперёд по скорости (снимки опаздывают)
  };
  N.planes = (out) => {
    if (!snaps.length) return out;
    const rt = N.serverNow() - DELAY; let a = snaps[0], b = a;
    for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].T <= rt) { a = snaps[i]; b = snaps[Math.min(i + 1, snaps.length - 1)]; break; }
    const span = b.T - a.T, k = span > 1e-6 ? Math.min(1, Math.max(0, (rt - a.T) / span)) : 0, ex = a === b ? Math.min(EXTRA, Math.max(0, rt - b.T)) : 0;
    for (const o of out.values()) o.seen = false;
    for (const [id, rb] of b.P) {
      let ra = a.P.get(id) || rb; const jump = Math.abs(ra[3] - rb[3]) + Math.abs(ra[5] - rb[5]) > 3000 || !(ra[1] & 1) !== !(rb[1] & 1); // новый вылет или ожил: без сглаживания
      if (jump) ra = rb;
      let o = out.get(id); if (!o) out.set(id, (o = {}));
      put(o, id, ra, rb, jump ? 1 : k, ex); o.seen = true;
    }
    return out;
  };
  // ракета id: последнее положение из снимков, досчитанное вперёд до «сейчас» сервера (out - { pos, dir } с x, y, z); нет - false
  N.missile = (id, out) => {
    for (let i = snaps.length - 1; i >= Math.max(0, snaps.length - 4); i--) {
      const r = snaps[i].M.get(id); if (!r) continue;
      const ex = Math.min(EXTRA, Math.max(0, N.serverNow() - snaps[i].T)) * r[7];
      out.pos.set(r[1] + r[4] * ex, r[2] + r[5] * ex, r[3] + r[6] * ex); out.dir.set(r[4], r[5], r[6]); out.speed = r[7]; out.fl = r[8]; out.target = r[9]; return true;
    }
    return false;
  };
  N.missiles = () => (snaps.length ? snaps[snaps.length - 1].M : new Map()); // ракеты последнего снимка (вошли в бой посреди - и те, о пуске которых не было ml)

  function handle(m) {
    switch (m.t) {
      case 'welcome': N.me = { id: m.id, name: m.name }; N.conn = 'on'; N.resumed = !!m.resumed; if (N.re) { N.re = null; clearTimeout(reTimer); emit('re', null); } emit('conn', N.conn); break;
      case 'noresume': if (N.re) { giveUp('noresume'); return; } break; // вернуться некуда (бой кончился, место отдано)
      case 'room': N.room = m; break;
      case 'start': N.start = m; snaps.length = 0; off = null; N.T = m.resume ? m.resume.t : 0; if (m.resume && m.resume.you) N.you = m.resume.you; break;
      case 'you': N.you = m; break;
      case 'snap': onSnap(m); return; // снимки - только в буфер (20 раз в секунду, без событий)
      case 'err': N.err = m.msg; if (m.need_game) { N.conn = 'needgame'; N.quit = true; emit('conn', N.conn); emit('needgame', m); } break;
      case 'end': N.end = m; N.over = true; break;
      case 'result': N.result = m; break;
    }
    if (held && !LIVE.has(m.t)) { held.push(m); return; }
    emit(m.t, m);
  }
  return N;
}
