// «Авиа бой» онлайн - лобби в меню режима (AVIA_DESIGN.md §9, этап 3), в стиле ангара, по образцу онлайна основной игры (online.js):
// кнопка «Онлайн» рядом с «В бой» открывает экран в правой панели - звено из трёх самолётов на бой (АР ±1 от первого, подвески готовы,
// в «Про» - купленные; лента ангара выбирает самолёт для выбранного места звена), быстрый поиск «Аркада» / «Про» (поиск → «Бой найден» →
// «Принять», экран подбора mm.js), «Своя комната» (размер 1-6 на сторону) и вход по коду. В комнате - две стороны с игроками и ботами, у
// создателя - «бот», «убрать», «перевести», «заполнить ботами»; «Готов» - большой кнопкой. Сервер начал бой (start) - переход на страницу
// боя avia.html?room=<код>: она входит в комнату тем же аккаунтом с resume (место держит сервер), без второго лобби. После боя «В комнату» -
// меню с ?avroom=<код>: снова в лобби этой комнаты. Связь и протокол - avia/net.js, сервер - game-server/avia-rooms.js.
import { tr, trIf, L10N } from '../i18n.js?v=20261212a';
import { createAviaNet, aviaAccount, aviaTicket } from './net.js?v=20261212a';
import * as O from './online.js?v=20261212a';
import { AV_PLANE, AV_RANK_NAME, avPlaneAr } from './avia-data.js?v=20261212a';
import { MODES } from '../sim/strike.js?v=20261212a';
import { ico } from '../icons.js?v=20261212a';
import { createMM } from '../mm.js?v=20261212a';
import { siteAcc } from '../account.js?v=20261212a';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BOT = '<svg class="ic" viewBox="0 0 24 24"><path fill="currentColor" d="M11 2h2v3h4a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h4zM8.5 10a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM8 15v2h8v-2zM1 10h2v5H1zm20 0h2v5h-2z"/></svg>';
const thumb = (k) => `airdef/thumbs/air_${k}.webp?v=20261202x`;

// h - помощники меню (menu.js renderAvia): render(), stars { east, west }, ok(k, kind) - самолёт готов (модель, шасси, ракеты) и в «Про» куплен
// вместе с подвеской kind ('base' | 'modern'), kinds(k) - подвески самолёта по порядку; wset() - набор 2+2+2 меню («Прикрытие + Штурмовка + ПВО»:
// { cover, strike, sam }, выбор - вкладками меню menu.js awPanel)
export function createAviaLobby(C, h) {
  const { setup, ls, snd } = C;
  const save = () => C.saveSetup();
  const L = { on: false, sub: null, slot: 0, size: +(ls.get('fortuna_av_size') || 2) || 2, fill: ls.get('fortuna_av_fill') !== '0', code: '', N: null, queued: null, found: null, sent: '', want: null };
  const Q = new URLSearchParams(location.search), inv = Q.get('avroom');
  const me = () => (L.N && L.N.room && L.N.me ? L.N.room.players.find((p) => p.id === L.N.me.id) : null);
  const room = () => (L.N && L.N.me ? L.N.room : null);
  const rerender = () => { if (C.state === 'menu' && setup.game === 'avia') h.render(); };

  // ═════════════ Звено: три самолёта на бой ═════════════
  // setup.avSet - [[ключ, 'base' | 'modern'], …] (SET_N мест); место 0 - основной самолёт (по нему подбор и сторона), остальные - АР ±1 от него
  const sideOf = (k) => (AV_PLANE[k] || {}).side;
  const fits = (k, i, set) => { if (!AV_PLANE[k] || sideOf(k) !== setup.avSide) return false; if (i > 0 && set[0] && Math.abs(avPlaneAr(k) - avPlaneAr(set[0][0])) > 1) return false; return !set.some((q, j) => j !== i && q && q[0] === k); };
  const kindOf = (k, kd) => (h.ok(k, kd) ? kd : h.kinds(k).find((x) => h.ok(k, x)) || null);
  // место i может занять k (для ленты ангара: не свои АР или уже в звене - закрыто)
  L.allowed = (k) => !L.on || L.slot === 0 || fits(k, L.slot, setup.avSet || []);
  // выбранное место звена - то, что сейчас выбрано лентой ангара и карточкой подвески; не подходит или пусто - ближайший по АР готовый самолёт
  // стороны (место 0 - ближайший к прежнему); потом лента и карточки показывают выбранное место
  function fix() {
    const set = (Array.isArray(setup.avSet) ? setup.avSet : []).slice(0, O.SET_N).map((q) => (Array.isArray(q) ? [q[0], q[1]] : null));
    while (set.length < O.SET_N) set.push(null);
    const ar = avPlaneAr(setup.avPlane || 'mig29'); set[L.slot] = [setup.avPlane, setup.avLoad || 'base'];
    for (let i = 0; i < O.SET_N; i++) {
      const q = set[i]; if (q && fits(q[0], i, set) && kindOf(q[0], q[1])) { q[1] = kindOf(q[0], q[1]); continue; }
      set[i] = null; const ar0 = i && set[0] ? avPlaneAr(set[0][0]) : ar;
      const c = Object.keys(AV_PLANE).filter((k) => fits(k, i, set) && kindOf(k, 'base')).sort((a, b) => Math.abs(avPlaneAr(a) - ar0) - Math.abs(avPlaneAr(b) - ar0) || avPlaneAr(b) - avPlaneAr(a));
      if (c.length) set[i] = [c[0], kindOf(c[0], 'base')];
    }
    setup.avSet = set.filter(Boolean); if (!setup.avSet.length) setup.avSet = [[setup.avPlane, setup.avLoad || 'base']];
    L.slot = Math.min(L.slot, setup.avSet.length - 1); [setup.avPlane, setup.avLoad] = setup.avSet[L.slot];
  }
  const wire = () => (setup.avSet || []).map(([k, kd]) => [k, kd === 'modern' ? 1 : 0]);
  // «Прикрытие + Штурмовка + ПВО» (AVIA_DESIGN.md §2): в комнате - как решил её создатель, до комнаты - переключатель режима (setup.avMode)
  L.war = () => { const r = room(); return r ? !!r.war : setup.avMode === 'war'; };
  const wset = () => { const w = h.wset(); return { cover: w.cover, strike: w.strike, sam: w.sam }; };
  // перерисовка меню в онлайне (menu.js renderAvia, до разметки): выбор ленты и подвески - в выбранное место звена; в комнате звено и сторона - серверу
  L.post = () => { if (!L.on) return; fix(); save(); sync(); };
  L.pickSlot = (i) => { const q = (setup.avSet || [])[i]; if (!q) return; L.slot = i; setup.avPlane = q[0]; setup.avLoad = q[1]; save(); };
  function sync() { // комната в лобби: сторона и звено - серверу, если поменялись
    const r = room(), p = me(); if (!r || !p || (r.state !== 'lobby' && r.state !== 'end')) return;
    const side = O.SIDES[p.team];
    if (side !== setup.avSide && L.want !== setup.avSide) { L.want = setup.avSide; L.sentW = ''; L.N.side(setup.avSide); return; } // ответ - room; там отправим звено
    // набор 2+2+2: уходит серверу, только если полный и отличается от последнего отправленного (отказ - deny с причиной, повтора нет, пока набор тот же)
    if (r.war) { const W = wset(), full = W.cover.length === 2 && W.strike.length === 2 && W.sam.length === 2 && [...W.cover, ...W.strike].every((q) => q && q[0]) && W.sam.every(Boolean), w = JSON.stringify(W);
      if (!full || w === L.sentW) return; L.sentW = w; L.N.wset(W); return; }
    const w = JSON.stringify(wire()); if (w === L.sent && p.plane === setup.avSet[0][0]) return;
    L.sent = w; L.N.plane(setup.avSet[0][0], setup.avSet[0][1] === 'modern', wire());
  }

  // ═════════════ Связь ═════════════
  function connect() {
    if (L.N && (L.N.conn === 'on' || L.N.conn === 'connecting')) return;
    const acc = aviaAccount();
    if (!acc) { L.N = { conn: 'noacc' }; rerender(); return; }
    const n = createAviaNet({ name: acc.nick || acc.login, pid: String(acc.id), ticket: () => aviaTicket(acc) }); L.N = n;
    n.on('conn', rerender);
    n.on('welcome', () => { if (inv && !L.joined && !n.resumed) { L.joined = true; n.join(O.cleanCode(inv), joinOpts()); } rerender(); }); // resumed - сервер сам вернул в комнату (итоги ещё идут)
    n.on('room', (r) => {
      if (r.quick && L.queued && !L.found) L.found = { n: 1, acc: true, got: 1, of: 1, T: 0, t0: L.queued.t0 }; /* бой с ботами после минуты ожидания - без «Бой найден»: экран поиска показывает взлёт, как после «Принять» */
      L.queued = null; L.sub = null; const p = me(); if (!p) return; // в комнате - экран комнаты (после выхода - главный экран онлайна, не «по коду»)
      if (!r.quick) { mmHide(); L.found = null; }
      if (L.fillOff && r.host === n.me.id) { L.fillOff = false; n.fill(false); } // своя комната без ботов
      const side = O.SIDES[p.team]; L.want = null;
      if (L.rc !== r.code || L.rt !== p.team) { L.rc = r.code; L.rt = p.team; L.sentW = ''; } // другая комната или сторона: сервер набор сбросил - пошлём заново
      if (side !== setup.avSide) { const q = (setup.avSet || []).find((x) => sideOf(x[0]) === side); setup.avSide = side; setup.avPlane = q ? q[0] : null; L.slot = 0; } // создатель перевёл или мест на стороне не было
      if (p.plane !== ((setup.avSet || [])[0] || [])[0] || !p.set) L.sent = '';
      if (setup.game === 'avia' && setup.avPlane) { fix(); sync(); }
      rerender();
    });
    n.on('err', (m) => { if (m.msg) C.say(esc(trIf(m.msg)), 3); rerender(); });
    n.on('deny', (m) => { if (m.msg) C.say(esc(trIf(m.msg)), 3); });
    n.on('needgame', rerender);
    n.on('close', () => { L.queued = null; L.found = null; mmHide(); rerender(); });
    n.on('queued', (m) => { L.queued = { mode: m.mode, t0: (L.queued && L.queued.t0) || performance.now(), ar: m.ar }; if (m.again) L.found = null; mmShow(); rerender(); });
    n.on('unqueued', (m) => { L.queued = null; L.found = null; mmHide(); if (m.why) C.say(esc(trIf(m.why)), 3); rerender(); });
    n.on('found', (m) => { L.found = { n: m.n, T: m.T, t0: performance.now(), acc: false, got: 0, of: m.n }; snd.click(); mmShow(); });
    n.on('accepted', (m) => { if (L.found) { L.found.got = m.n; L.found.of = m.of; } mmShow(); });
    n.on('start', (m) => toBattle(m));
    n.connect().catch(() => rerender());
    rerender();
  }
  const joinOpts = () => { if (L.war()) { const w = wset(); return { side: setup.avSide, plane: w.cover[0][0], war: 1, wset: w }; } /* комната или поиск «Прикрытие + Штурмовка + ПВО» */
    return { side: setup.avSide, plane: setup.avSet[0][0], modern: setup.avSet[0][1] === 'modern', set: wire() }; };
  // бой начался: страница боя (avia.html?room=…) - вход с resume; погода и режим - от сервера
  function toBattle(m) {
    const r = room(), p = me(); if (!r || !p) return;
    const u = new URL('avia.html', location.href);
    u.searchParams.set('room', r.code); u.searchParams.set('plane', p.plane); u.searchParams.set('load', p.modern ? 'modern' : 'base'); u.searchParams.set('mode', r.mode); u.searchParams.set('atmo', m.weather || 'clear');
    if (Q.get('mpname')) u.searchParams.set('mpname', Q.get('mpname'));
    save(); try { sessionStorage.setItem('fortuna_av_room', r.code); } catch (_) { /* нет хранилища */ }
    C.doors.run(() => { C.doors.carry('go'); if (L.N) L.N.close(); location.replace(u.href); });
  }

  // ═════════════ Поиск: экран подбора основной игры (mm.js) с «Принять» ═════════════
  let mm = null;
  function mmShow() {
    if (!L.queued && !L.found) return; mm = mm || createMM(C, () => { if (room()) L.N.leave(); else if (L.found && !L.found.acc) L.N.decline(); else L.N.unqueue(); L.queued = null; L.found = null; mmHide(); rerender(); }); /* отмена - сразу: сервер до 20261209d ответа не присылал */
    const f = L.found, left = f ? Math.max(0, Math.ceil(f.T - (performance.now() - f.t0) / 1000)) : 0;
    const info = room() ? tr('Бой найден - взлёт…') : !f ? tr('Ждём соперников · АР {0} ±1', [AV_RANK_NAME[(L.queued && L.queued.ar) || avPlaneAr(setup.avSet[0][0])]])
      : f.acc ? tr('Бой найден · подтвердили <b>{0}</b> из {1}', [f.got, f.of]) : `${tr('Бой найден · игроков: <b>{0}</b>', [f.n])}<br><button class="avAcc" data-avacc="1">${tr('Принять')} · ${left}</button>`;
    mm.show({ t0: (L.queued || f).t0, mode: `${tr('Авиа бой')} · ${trIf(MODES[(L.queued && L.queued.mode) || setup.diff].name)}`, info });
  }
  const mmHide = () => { if (mm) mm.hide(); };
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-avacc]') && L.found && !L.found.acc) { snd.click(); L.found.acc = true; L.N.accept(); mmShow(); } });
  setInterval(() => { if (L.queued || L.found) mmShow(); }, 1000);

  // ═════════════ Панель ═════════════
  const seg = (id, cur, items) => `<div class="seg" data-avseg="${id}">${items.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const head = (t, back) => `<div class="rhead"><button class="rback" data-ava="${back}">‹</button><b>${t}</b></div>`;
  const sideSeg = () => `<div class="seg" data-seg="avSide">${['east', 'west'].map((v) => `<button data-v="${v}" class="${setup.avSide === v ? 'on' : ''}" title="${v === 'east' ? tr('Восток') : tr('Запад')}">${h.stars[v]}</button>`).join('')}</div>`;
  const kindSeg = () => seg('kind', L.war() ? 'war' : 'fight', [['fight', tr('Истребители')], ['war', tr('Смешанные')]]);
  function setHtml() {
    if (L.war()) return `<div class="rlbl avSetH">${tr('Сторона')}${sideSeg()}</div>`; /* набор 2+2+2 - вкладками ниже (menu.js awPanel) */
    return `<div class="rlbl avSetH">${tr('Звено на бой')}<div class="seg" data-seg="avSide">${['east', 'west'].map((v) => `<button data-v="${v}" class="${setup.avSide === v ? 'on' : ''}" title="${v === 'east' ? tr('Восток') : tr('Запад')}">${h.stars[v]}</button>`).join('')}</div></div><div class="avSet">${(setup.avSet || []).map(([k, kd], i) => `<button class="avSl${i === L.slot ? ' on' : ''}" data-avsl="${i}"><img src="${thumb(k)}" alt="" onerror="this.style.visibility='hidden'"><b>${esc(trIf(AV_PLANE[k].name))}</b><i>${tr('АР')} ${AV_RANK_NAME[avPlaneAr(k)]}${kd === 'modern' ? ' · ' + tr('совр.') : ''}</i></button>`).join('')}</div>`;
  }
  // HTML правой панели (вместо одиночных настроек режима); cards - карточки подвесок самолёта выбранного места (menu.js)
  L.panel = (cards) => {
    const n = L.N, top = head(tr('Онлайн'), 'close');
    if (!n || n.conn !== 'on') {
      if (!n) setTimeout(connect, 0); // связь - после этой отрисовки (connect перерисовывает меню сам)
      const acc = n && (n.conn === 'noacc' || n.conn === 'needgame');
      const t = n && n.conn === 'noacc' ? tr('Войдите в аккаунт игры - онлайн только с ним.') : n && n.conn === 'needgame' ? tr('Создайте аккаунт игры - онлайн только с ним.') : n && (n.conn === 'error' || n.conn === 'off') ? tr('Сервер «Авиа боя» недоступен') : tr('Подключаемся к серверу…');
      return `${top}<p class="hint guide">${t}</p>${acc ? `<button class="btn alt" data-ava="acc">${tr('Войти или создать аккаунт')}</button>` : n && (n.conn === 'error' || n.conn === 'off') ? `<button class="btn alt" data-ava="retry">${tr('Проверить сейчас')}</button>` : ''}`;
    }
    const r = room();
    if (r) return lobby(r, cards);
    if (L.sub === 'room') return `${head(tr('Своя комната'), 'sub')}<div class="rplate"><div class="rlbl">${tr('Игроков на сторону')}</div><div class="seg rgrid avSz" data-avseg="size">${O.SIZES.map((v) => `<button data-v="${v}" class="${v === L.size ? 'on' : ''}"><b>${v}×${v}</b></button>`).join('')}</div></div>
      <div class="rbox">${seg('mode', setup.diff, O.ONLINE_MODES.map((k) => [k, trIf(MODES[k].name)]))}<div class="seg rsw" data-avseg="fill"><button data-v="${L.fill ? 0 : 1}" class="${L.fill ? 'on' : ''}">${tr('боты')}<i></i></button></div></div>${setHtml()}`;
    if (L.sub === 'code') return `${head(tr('По коду'), 'sub')}<div class="rplate"><div class="rlbl">${tr('Код комнаты')}</div><div class="prow"><input id="avCode" maxlength="4" placeholder="${tr('Код')}" value="${esc(L.code)}" style="text-transform:uppercase;width:110px"></div></div>${setHtml()}`;
    return `${top}<div class="rbox">${kindSeg()}</div>${setHtml()}${cards}<div class="oq"><div class="cat-h">${tr('Быстрый бой')} <span class="dim">${tr('· 6 на 6, рейтинг - в «Про»')}</span></div>${seg('mode', setup.diff, O.ONLINE_MODES.map((k) => [k, trIf(MODES[k].name)]))}</div>
      <div class="ofoot"><button class="btn alt" data-ava="sub" data-t="room">${ico('players')} ${tr('Своя комната')}</button><button class="btn alt" data-ava="sub" data-t="code">${ico('key')} ${tr('По коду')}</button></div>`;
  };
  function lobby(r, cards) {
    const p = me(), host = r.host === (L.N.me && L.N.me.id), end = r.state === 'end';
    const seat = (q) => `<div class="rseat${q.id === (p && p.id) ? ' me' : ''}${q.ready ? ' ready' : ''}">${host && !end && p && q.id !== p.id ? `<button class="rmove" data-avmove="${q.id}" title="${tr('перевести')}">⇄</button>` : ''}<span class="rava pl${q.bot ? ' bot' : ''}"><img src="${thumb(q.plane)}" alt="" onerror="this.style.visibility='hidden'"></span><i class="rlamp${q.ready ? ' on' : ''}"></i><em>${q.bot ? BOT : ''}${esc(q.bot ? trIf(String(q.name).replace(/^Бот /, '')) : q.name)}</em><small>${esc(trIf((AV_PLANE[q.plane] || {}).name || ''))}</small>${host && q.bot ? `<button class="rkick" data-avkick="${q.id}" title="${tr('убрать')}">×</button>` : ''}</div>`;
    const team = (t) => { const side = O.SIDES[t], ps = r.players.filter((q) => q.team === t), free = Math.max(0, r.size - ps.length), mine = p && p.team === t;
      const empty = end ? '' : host ? `<button class="rseat empty" data-avbot="${side}"><span class="rava">+</span><em>${tr('бот')}</em></button>` : !mine ? `<button class="rseat empty" data-avside="${side}"><span class="rava">↔</span><em>${tr('сюда')}</em></button>` : '';
      return `<div class="rteam t-${side}${mine ? ' on' : ''}"><div class="hd"><span class="avSt">${h.stars[side]}</span><b>${side === 'east' ? tr('Восток') : tr('Запад')}</b><i>${ps.length}/${r.size}</i></div><div class="rseats">${ps.map(seat).join('')}${free ? empty : ''}</div></div>`; };
    const sum = `${trIf(MODES[r.mode].name)}${r.war ? ' · ' + tr('Смешанные') : ''} · ${r.size}×${r.size}${r.quick ? ' · ' + tr('быстрый бой') : ''}${r.ar ? ` · ${tr('АР')} ${AV_RANK_NAME[r.ar]} ±1` : ''}`;
    return `<div class="rcode avCode"><span class="rlabel">${esc(r.code)}</span><button class="rbtn" data-ava="copy">${ico('send')} ${tr('Скопировать')}</button><button class="rbtn" data-ava="leave">${tr('Выйти')}</button></div>
      <div class="rsum">${sum}</div>${[0, 1].sort((a, b) => (a === (p && p.team) ? -1 : b === (p && p.team) ? 1 : a - b)).map(team).join('')}
      ${host && !end ? `<div class="rbox"><span class="avFill">${tr('Пустые места при старте')}</span><div class="seg rsw" data-avseg="rfill"><button data-v="${r.fill === false ? 1 : 0}" class="${r.fill === false ? '' : 'on'}">${tr('заполнить ботами')}<i></i></button></div></div>` : ''}
      ${end ? `<p class="hint guide">${tr('Итоги боя - лобби через несколько секунд.')}</p>` : ''}${setHtml()}${cards}`;
  }
  // кнопка внизу (вместо «В бой»)
  L.primaryText = () => {
    const n = L.N;
    if (!n || n.conn === 'noacc' || n.conn === 'needgame') return n ? tr('Войти') : tr('Онлайн');
    if (n.conn !== 'on') return tr('Онлайн');
    const r = room(); if (r) { const p = me(); return r.state === 'end' ? tr('Ждём лобби') : p && p.ready ? tr('Не готов') : tr('Готов'); }
    if (L.sub === 'room') return tr('Создать');
    if (L.sub === 'code') return L10N.join;
    return L.queued ? tr('Отменить поиск') : tr('Найти бой');
  };
  L.primary = () => {
    const n = L.N;
    if (!n || n.conn === 'noacc' || n.conn === 'needgame') { if (n && C.account) C.account.open(siteAcc() ? 'reg' : 'login'); else connect(); return; }
    if (n.conn !== 'on') { L.N = null; connect(); return; }
    const r = room(); if (r) { if (r.state === 'lobby') { const p = me(); n.ready(!(p && p.ready)); } return; }
    if (L.sub === 'room') { L.sub = null; n.create({ mode: setup.diff === 'real' ? 'real' : 'arcade', size: L.size, ...joinOpts() }); if (!L.fill) L.fillOff = true; return; }
    if (L.sub === 'code') { const el = document.getElementById('avCode'), v = O.cleanCode(el ? el.value : L.code); L.code = v; if (v.length === 4) n.join(v, joinOpts()); else C.say(tr('Код - 4 знака'), 2); return; }
    if (L.queued) n.unqueue(); else n.queue({ mode: setup.diff === 'real' ? 'real' : 'arcade', ...joinOpts() });
  };
  // нажатия в панели; true - наше
  L.click = (e) => {
    const sg = e.target.closest('[data-avseg] [data-v]');
    if (sg) {
      const k = sg.parentNode.dataset.avseg, v = sg.dataset.v; snd.click();
      if (k === 'size') { L.size = +v; ls.set('fortuna_av_size', v); } else if (k === 'fill') { L.fill = v === '1'; ls.set('fortuna_av_fill', L.fill ? '1' : '0'); } else if (k === 'mode') setup.diff = v; else if (k === 'kind') setup.avMode = v === 'war' ? 'war' : 'fight'; else if (k === 'rfill') L.N.fill(v === '1');
      save(); h.render(); return true;
    }
    const sl = e.target.closest('[data-avsl]'); if (sl) { snd.click(); L.pickSlot(+sl.dataset.avsl); h.render(); return true; }
    const bt = e.target.closest('[data-avbot]'); if (bt) { snd.click(); L.N.bot(bt.dataset.avbot); return true; }
    const kk = e.target.closest('[data-avkick]'); if (kk) { snd.click(); L.N.kick(+kk.dataset.avkick); return true; }
    const mv = e.target.closest('[data-avmove]'); if (mv) { snd.click(); L.N.move(+mv.dataset.avmove); return true; }
    const sd = e.target.closest('[data-avside]'); if (sd) { snd.click(); setup.avSide = sd.dataset.avside; setup.avPlane = null; L.slot = 0; h.render(); return true; }
    const a = e.target.closest('[data-ava]'); if (!a) return false;
    snd.click();
    switch (a.dataset.ava) {
      case 'close': L.close(); break;
      case 'sub': L.sub = L.sub === a.dataset.t ? null : a.dataset.t; break;
      case 'retry': L.N = null; connect(); break;
      case 'acc': if (C.account) C.account.open(siteAcc() ? 'reg' : 'login'); break;
      case 'leave': L.N.leave(); L.N.room = null; L.sent = ''; L.sentW = ''; L.rc = null; break;
      case 'copy': { const code = room() && room().code; try { navigator.clipboard.writeText(code).then(() => C.say(tr('Код {0} скопирован', [code]), 2), () => C.say(tr('Код комнаты: {0}', [code]), 3)); } catch (_) { C.say(tr('Код комнаты: {0}', [code]), 3); } break; }
    }
    h.render(); return true;
  };
  L.open = () => { L.on = true; L.sub = null; L.slot = 0; fix(); save(); connect(); };
  L.close = () => { const n = L.N; if (n && n.conn === 'on') { if (room()) n.leave(); if (L.queued) n.unqueue(); n.close(); } L.N = null; L.on = false; L.queued = null; L.found = null; L.sent = ''; L.sentW = ''; L.rc = null; mmHide(); };
  // ушли из режима «Авиа бой» в меню - из комнаты и поиска выходим
  L.touch = () => { if (setup.game !== 'avia' && L.on) L.close(); };
  if (inv) { setup.game = 'avia'; L.on = true; } // ?avroom= - вернулись из боя «В комнату»: экран онлайна, вход в комнату по коду (или сервер сам вернёт в неё)
  return L;
}
