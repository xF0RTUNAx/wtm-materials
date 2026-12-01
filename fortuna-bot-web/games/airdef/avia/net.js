// «Авиа бой» онлайн - связь клиента с сервером (game-server/avia-rooms.js, адрес /av). Протокол - AVIA_DESIGN.md §9 «Протокол»,
// числа и упаковка - avia/online.js (общий с сервером). Здесь: соединение и вход (hello), комната по коду (create / join), «Готов»,
// своё состояние 20 раз в секунду (st, packState), команды боя (lock, launch, cm, repair, self, back) и приём снимков (snap) в буфер:
// чужие самолёты рисуются с задержкой DELAY между двумя снимками (интерполяция), ракеты - от последнего снимка вперёд по скорости.
// События сервера (start, ml, mx, hurt, kill, spawn …) - через on(t, fn); сам бой ведёт combat.js (net), сцену и комнату - stand.js.
import { packState, SNAP_HZ } from './online.js?v=20261201a';

const PORT = 8787; // как у онлайна основной игры (airdef/net.js adServerUrl)
export function avServerUrl() {
  const h = location.hostname;
  if (/(^|\.)fortunawtm\.com$/.test(h)) return 'wss://game.fortunawtm.com/av';
  return `ws://${h || 'localhost'}:${PORT}/av`; // проверка: сервер на этом же компьютере (или по IP в сети)
}

const DELAY = 0.1;   // чужие самолёты - на столько позади сервера (между двумя снимками, без рывков от неровной сети), с
const KEEP = 1.5;    // снимков в буфере - за столько секунд
const EXTRA = 0.3;   // снимки не пришли - досчёт вперёд по скорости не дальше, с
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const lerpA = (a, b, k) => a + wrapA(b - a) * k;

// name, pid - вход в режиме разработки (сервер без MP_SECRET); ticket - билет сайта (лобби, этап 3)
export function createAviaNet({ name, pid, ticket = null } = {}) {
  const N = { conn: 'off', me: null, room: null, start: null, err: '', T: 0 };
  const L = {}; N.on = (t, f) => (L[t] = L[t] || []).push(f);
  const emit = (t, m) => { for (const f of L[t] || []) try { f(m); } catch (e) { console.warn('avia net', t, e); } };
  let ws = null;
  N.send = (m) => { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); } catch (_) { /* закрылась */ } };
  N.connect = () => new Promise((ok, bad) => {
    N.conn = 'connecting'; emit('conn', N.conn);
    try { ws = new WebSocket(avServerUrl()); } catch (e) { N.conn = 'error'; emit('conn', N.conn); bad(e); return; }
    const me = ws; let opened = false;
    me.onopen = () => { opened = true; N.send({ t: 'hello', ticket, name, pid }); };
    me.onerror = () => { if (!opened) { N.conn = 'error'; emit('conn', N.conn); bad(new Error('сервер недоступен')); } };
    me.onclose = () => { if (ws !== me) return; N.conn = opened ? 'off' : 'error'; emit('conn', N.conn); emit('close', null); };
    me.onmessage = (e) => { if (ws !== me) return; let m; try { m = JSON.parse(e.data); } catch (_) { return; } handle(m); if (m.t === 'welcome') ok(m); };
  });
  N.close = () => { try { ws && ws.close(); } catch (_) { /* уже */ } };
  // лобби: своя комната (mode arcade / real, size 1-6, side east / west) или по коду; «Готов»; самолёт на следующий вылет
  N.create = (o) => N.send({ t: 'create', ...o });
  N.join = (code, o = {}) => N.send({ t: 'join', code, ...o });
  N.ready = (on) => N.send({ t: 'ready', on: !!on });
  N.leave = () => N.send({ t: 'leave' });
  N.plane = (key, modern) => N.send({ t: 'plane', key, modern: !!modern });
  // бой: захват (id цели, 0 - сброс), пуск (ключ av_…, номер в подвеске, цель, состояние в момент нажатия), ловушки, «ремонт готов», потеря самолёта у себя, «поставил по you»
  N.lock = (target) => N.send({ t: 'lock', target: target || 0 });
  N.launch = (key, slot, target, c) => N.send({ t: 'launch', key, slot, target: target || 0, s: c ? packState(c) : undefined });
  N.cm = (type) => N.send({ t: 'cm', type });
  N.repair = () => N.send({ t: 'repair' });
  N.self = (why) => N.send({ t: 'self', why });
  N.back = (n) => N.send({ t: 'back', n });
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
      case 'welcome': N.me = { id: m.id, name: m.name }; N.conn = 'on'; emit('conn', N.conn); break;
      case 'room': N.room = m; break;
      case 'start': N.start = m; snaps.length = 0; off = null; N.T = m.resume ? m.resume.t : 0; break;
      case 'snap': onSnap(m); return; // снимки - только в буфер (20 раз в секунду, без событий)
      case 'err': N.err = m.msg; break;
      case 'end': N.end = m; break;
    }
    emit(m.t, m);
  }
  return N;
}
