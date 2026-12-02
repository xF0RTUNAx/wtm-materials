// Прокачка на клиенте: состояние игрока с сервера (функция airdef-progress), действия (исследовать / купить / цель), номер
// одиночного боя и его итог (airdef-solo), строки награды на экране итогов. Тратит и начисляет только сервер - здесь
// только запросы и показ. Без входа (нет аккаунта игры fortuna_airdef_acc; аккаунт сайта fortuna_web_player считается, только если у него уже есть прогресс игры -
// account.js legacySite) - как у новичка: в «Про» только стартовый набор, опыт не копится; «Аркада» и обучение открыты целиком (AIRDEF_PROGRESSION.md §5).
import { NODE, newProgress, owned, loadoutMissing, samOk, strikeOk, strikeId, RANK_NAME } from './progress.js?v=20261202z';
import { LOADOUTS } from './arsenal.js?v=20261202z';
import { ico } from './icons.js?v=20261202z';
import { tr, trIf, LANG, XL, LOCALE } from './i18n.js?v=20261202z';
import { activeAcc, isMock, siteNoProgress, withSess, refreshSession, mockPremState } from './account.js?v=20261202z';
import { DAILY, WEEKLY, mskDay, questApply, questClaim, questRoll, questSwap, questView } from './quests-data.js?v=20261202z';

const TEST = new URLSearchParams(location.search).get('pgtest'); // ?pgtest=1 - тестовый прогресс в памяти (без сервера)
export function account() { return activeAcc(); } // аккаунт игры, иначе «старый» аккаунт сайта с прогрессом (account.js)
const LOCAL = () => !!TEST || isMock((account() || {}).id); // ?pgtest=1 и заглушка рейтинга ?rmock=1 (аккаунт rmock-…): прогресс в памяти, без сервера
const n2 = (v) => Math.round(v).toLocaleString(LOCALE);
// сообщение «нельзя» - с сервера (функции Supabase) или из progress.js (причины покупки): на выбранном языке; фразы с подстановкой - по образцу
const WHY = [[/^Ранг (\S+) закрыт - нужен паритет в ранге (\S+)$/, (a) => tr('Ранг {0} закрыт - нужен паритет в ранге {1}', a)], [/^Сначала исследуйте (.+)$/, (a) => tr('Сначала исследуйте {0}', a)],
  [/^Не хватает опыта: (\d+)$/, (a) => tr('Не хватает опыта: {0}', a)], [/^Не хватает серебра: (\d+)$/, (a) => tr('Не хватает серебра: {0}', a)]];
export function trMsg(m) {
  if (!XL || typeof m !== 'string') return m;
  const s = trIf(m); if (s !== m) return s;
  for (const [re, f] of WHY) { const x = re.exec(m); if (x) return f(x.slice(1).map(trIf)); }
  const p = /^Паритет: сначала купите единицу ранга (\S+) за (\S+?)(?: - например, (.+))?$/.exec(m);
  if (p) return tr('Паритет: сначала купите единицу ранга {0} за {1}{2}', [p[1], trIf(p[2]), p[3] ? tr(' - например, {0}', [trIf(p[3])]) : '']);
  return m;
}
// строка награды из progress.js (battleReward): «Время в бою (N мин)» и «После N за день» - с числом
export function trLine(t) {
  if (!XL) return t;
  const a = /^Время в бою \((\d+) мин\)$/.exec(t); if (a) return tr('Время в бою ({0} мин)', [a[1]]);
  const b = /^После (\d+) за день$/.exec(t); if (b) return tr('После {0} за день', [b[1]]);
  return trIf(t);
}
export const XP = (v) => `${ico('xp')}${n2(v)}`, SV = (v) => `${ico('silver')}${n2(v)}`;

export function createProgress(C) {
  const G = { P: null, info: null, err: '', busy: false, run: null, guest: false, listeners: [], crystals: null, lq: {}, lshift: 0, premUntil: null, premLast: null };
  // задания в тестовом режиме: те же правила (quests-data.js), состояние в памяти; lshift - сдвиг дней для кнопок «следующий день» и «неделя»
  const lDay = () => mskDay(Date.now() + G.lshift * 864e5);
  const lPay = (pay) => { G.P.xp += pay.xp || 0; G.P.silver += pay.silver || 0; G.crystals = (G.crystals || 0) + (pay.gem || 0); };
  const lBoost = (L, P, c) => { for (const t of L) if (!t.st && P[t.id]) { const k = P[t.id].c; c[k] = Math.max(c[k] || 0, Math.ceil(P[t.id].of * 0.34)); } };
  const changed = () => { for (const f of G.listeners) try { f(); } catch (e) { console.warn('progress', e); } };
  // аккаунт игры - с ключом сессии (Mark 2026-11-17); 401 session - ключ обновить и один раз повторить
  async function call(fn, body0, retried) {
    const body = withSess(body0), sent = body && body.sess;
    try { return await call0(fn, body); } catch (e) {
      if (retried || e.status !== 401 || e.code !== 'session' || !(await refreshSession(sent))) throw e;
      return call(fn, body0, true);
    }
  }
  async function call0(fn, body) {
    if (typeof CONFIG === 'undefined' || !CONFIG.SUPABASE_URL) throw new Error(tr('Нет связи с сайтом'));
    const key = String(CONFIG.SUPABASE_ANON_KEY).replace(/[^\x21-\x7E]/g, '');
    const res = await fetch(CONFIG.SUPABASE_URL + '/functions/v1/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, apikey: key }, body: JSON.stringify(body), keepalive: true }); // keepalive - итог боя дойдёт, даже если страницу сразу перезагрузили (после потери графики)
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(d.need_game ? tr('Создайте аккаунт игры') : d.error || tr('Ошибка сервера')), { status: res.status, need_game: !!d.need_game, code: d.code || '' });
    return d;
  }
  // сервер: 403 need_game - у аккаунта сайта нет прогресса игры, играть можно только с аккаунтом игры. Клиент считал его «старым» - записать в кэш
  // «прогресса нет»: account.js оповестит, и игра обновится как гость (кнопки входа вместо сырой ошибки)
  const needGame = (e) => { if (!e || !e.need_game) return false; const a = account(); if (a && a.kind === 'site') siteNoProgress(); return true; };
  // премиум (Mark 2026-11-19): одно место на клиенте. until - ISO до конца срока, null - нет премиума; premLast - последний известный срок (и истёкший: по нему окно «Премиум закончился»).
  // Источники: prem из ответов airdef-progress (state / quests / quest / swap; gift === 1 - сейчас начислен +1 кристалл за вход) и premium_until кошелька магазина (shop-ui.js)
  const premOn = (u) => !!u && Date.parse(u) > Date.now();
  function setPrem(until, gift) {
    const was = G.premUntil, on = premOn(until) ? until : null;
    if (until && (!G.premLast || Date.parse(until) > Date.parse(G.premLast))) G.premLast = until;
    G.premUntil = on;
    if (on !== was) try { dispatchEvent(new CustomEvent('airdef-prem', { detail: { until: on } })); } catch (_) { /* без DOM (проверки) */ }
    if (gift === 1 && C.prem && C.prem.gift) C.prem.gift();
  }
  const fromState = (d) => { // prem.last - срок и после окончания (окно «Премиум закончился» после перезагрузки); crystals - после +1 за вход
    if (d && d.prem) setPrem(d.prem.until || d.prem.last || null, d.prem.gift);
    if (d && typeof d.crystals === 'number') G.crystals = d.crystals;
  };
  const set = (v) => { G.guest = false; G.P = { xp: v.xp, silver: v.silver, res: v.res || [], own: v.own || [], goal: v.goal || {} }; G.info = v; G.err = ''; changed(); };

  // ── тестовый режим (без сервера): правила те же, состояние - в памяти ──
  async function local(action, id, branch) {
    const M = await import('./progress.js?v=20261202z');
    if (!G.P) G.P = { ...newProgress(), xp: 20000, silver: 20000 };
    const r = action === 'research' ? M.research(G.P, id) : action === 'buy' ? M.buy(G.P, id) : (G.P.goal[branch] = id, { ok: true });
    if (!r.ok) throw new Error(r.why);
    changed(); return r;
  }

  const api = {
    get P() { return G.P; }, get info() { return G.info; }, get err() { return G.err; }, get busy() { return G.busy; }, get guest() { return G.guest; },
    account: () => (TEST ? { id: 'test', login: tr('тест') } : account()),
    on(f) { G.listeners.push(f); },
    // прогресс известен (с сервера или гостевой стартовый); пока не ответил - замков нет
    ready: () => !!G.P,
    async refresh() {
      if (LOCAL()) { const lid = (account() || {}).id || ''; if (!G.P || G.guest || G.lid !== lid) { G.P = null; G.lid = lid; await local('goal', null, 'air'); } G.guest = false; const m = mockPremState(); setPrem(m.until, m.gift); return G.P; }
      const acc = account(); if (!acc || acc.id !== G.qAcc) { G.crystals = null; G.qAcc = acc && acc.id; G.premLast = null; setPrem(null); } // кристаллы и премиум - свои у каждого аккаунта
      if (!acc) { G.P = newProgress(); G.guest = true; G.err = ''; changed(); return G.P; } // гость: стартовый набор
      try { const d = await call('airdef-progress', { player_id: acc.id, action: 'state' }); set(d.progress); fromState(d); }
      catch (e) { if (needGame(e) && !account()) return G.P; G.err = e.message; changed(); }
      return G.P;
    },
    // исследовать / купить / цель ветки (id: null - снять)
    async act(action, id, branch) {
      if (G.busy) return { ok: false, why: tr('Подождите…') };
      G.busy = true; changed();
      try {
        if (LOCAL()) { await local(action, id, branch); return { ok: true }; }
        const acc = account(); if (!acc) return { ok: false, why: tr('Войдите в аккаунт игры') };
        const d = await call('airdef-progress', { player_id: acc.id, action, id, branch }); set(d.progress); return { ok: true };
      } catch (e) { needGame(e); return { ok: false, why: e.message }; }
      finally { G.busy = false; changed(); }
    },

    // ── задания: вид приходит вместе с прогрессом (quests в ответах функций); тратит и начисляет только сервер ──
    // премиум: срок (ISO или null), активен ли, последний известный срок; setPrem - из кошелька магазина (premium_until, может быть прошлым)
    get premUntil() { return premOn(G.premUntil) ? G.premUntil : null; }, get premLast() { return G.premLast; }, get premOn() { return premOn(G.premUntil); }, setPrem: (u) => setPrem(u || null),
    get test() { return LOCAL(); }, // тестовый режим: на экране заданий есть кнопки «ДЕМО»
    get crystals() { return G.crystals; },
    get quests() { if (LOCAL()) return questView(G.lq, lDay()); const q = !G.guest && G.info && G.info.quests; return q || questView({}, mskDay()); },
    async questsRefresh() {
      if (LOCAL()) { if (!G.P) await local('goal', null, 'air'); if (G.crystals === null) { G.crystals = 46; G.lq = questRoll({}, lDay()).q; api.questTest('adv', 'd'); api.questTest('adv', 'd'); api.questTest('adv', 'w'); } const r = questRoll(G.lq, lDay()); G.lq = r.q; lPay(r.pay); changed(); return { ok: true }; }
      const acc = account(); if (!acc) return { ok: true };
      try { const d = await call('airdef-progress', { player_id: acc.id, action: 'quests' }); G.crystals = d.crystals ?? G.crystals; set(d.progress); fromState(d); return { ok: true }; }
      catch (e) { needGame(e); return { ok: false, why: trMsg(e.message) }; }
    },
    async questClaim(key) {
      if (LOCAL()) { const r = questClaim(G.lq, lDay(), key); if (!r.ok) return { ok: false, why: r.why }; G.lq = r.q; lPay(r.pay); changed(); return { ok: true }; }
      const acc = account(); if (!acc) return { ok: false, why: tr('Войдите в аккаунт игры') };
      try { const d = await call('airdef-progress', { player_id: acc.id, action: 'quest', key }); G.crystals = d.crystals ?? G.crystals; set(d.progress); fromState(d); return { ok: true }; }
      catch (e) { needGame(e); return { ok: false, why: trMsg(e.message) }; }
    },
    // «Заменить» невыполненное задание (key - 'd:id' | 'w:id'); замену выбирает сервер, в тестовом режиме - те же правила здесь
    async questSwap(key) {
      if (LOCAL()) { const r = questSwap(G.lq, lDay(), key, false, Math.random()); if (!r.ok) return { ok: false, why: trMsg(r.why) }; G.lq = r.q; lPay(r.pay); changed(); return { ok: true, from: r.from, to: r.to }; }
      const acc = account(); if (!acc) return { ok: false, why: tr('Войдите в аккаунт игры') };
      try { const d = await call('airdef-progress', { player_id: acc.id, action: 'swap', key }); G.crystals = d.crystals ?? G.crystals; set(d.progress); fromState(d); return { ok: true, from: d.from, to: d.to }; }
      catch (e) { needGame(e); return { ok: false, why: trMsg(e.message) }; }
    },
    // кнопки «ДЕМО» (только тестовый режим): бой, новый день, новая неделя, сначала
    questTest(cmd, tab) {
      if (!LOCAL()) return;
      if (cmd === 'adv') { const c = { online: 1 }; if (tab === 'd') lBoost(G.lq.d, DAILY, c); else lBoost(G.lq.w, WEEKLY, c); const r = questApply(G.lq, lDay(), c); G.lq = r.q; lPay(r.pay); }
      else { if (cmd === 'day') G.lshift += 1; else if (cmd === 'week') G.lshift += 7 - ((new Date(lDay() + 'T00:00:00Z').getUTCDay() + 6) % 7); else if (cmd === 'reset') { G.lq = {}; G.lshift = 0; } const r = questRoll(G.lq, lDay()); G.lq = r.q; lPay(r.pay); }
      changed();
    },

    // ── «Про»: что доступно ──
    loadoutMissing: (L) => (G.P ? loadoutMissing(G.P, L) : []),
    loadoutOk: (L) => !G.P || loadoutMissing(G.P, L).length === 0,
    samOk: (key) => !G.P || !NODE['pvo:' + key] || samOk(G.P, key),
    strikeOk: (item) => !G.P || !NODE[strikeId(item)] || strikeOk(G.P, item),
    // подпись «нужно: КАБ-500Л (Вооружение, II)»
    needText: (nodes) => tr('нужно: ') + nodes.map((n) => `${trIf(n.short)} (${{ air: tr('Авиация'), wpn: tr('Вооружение'), pvo: tr('ПВО'), strike: tr('Волна'), avia: tr('Авиа бой') }[n.branch]}${n.branch === 'strike' ? '' : ', ' + (n.branch === 'avia' ? tr('АР') + ' ' : '') + RANK_NAME[n.rank]})`).join(', '),

    // ── одиночный бой: номер перед боем, итог после ──
    async runStart(game, mode, era) {
      G.run = null;
      const acc = account(); if (!acc || LOCAL() || !['air', 'defense', 'multi'].includes(game)) return;
      const run = { game, mode, era, id: null, p: null };
      G.run = run;
      run.p = call('airdef-solo', { player_id: acc.id, action: 'start', game, mode, era }).then((d) => { run.id = d.run_id; }).catch((e) => { run.err = e.message; run.need = !!e.need_game; needGame(e); });
    },
    // итог боя: ev - что сделано, used - узлы, на которых играли. Показывает строки награды в итогах (#endNote)
    async runClaim(ev, used) {
      const run = G.run; G.run = null;
      if (C.diff && C.setup && ev) C.diff.result(C.setup.game === 'multi' && C.setup.mrole === 'atk' ? 'multi_atk' : C.setup.game, !!ev.win); // скрытая подстройка сложности
      const el = () => document.getElementById('endNote');
      // свой блок - между метками (повторный показ заменяет его, остальной текст итогов не трогаем)
      const show = (h) => { const e = el(); if (e) e.innerHTML = `<!--pg--><div class="pgRes">${h}</div><!--/pg-->` + String(e.innerHTML || '').replace(/<!--pg-->[\s\S]*?<!--\/pg-->/, ''); };
      const login = (k) => ` <button data-accopen="${k}">${tr('Войти или создать аккаунт')}</button>`; // открывает окно аккаунта (account-ui.js)
      if (!account() && !TEST) { show('<span class="dim">' + (run && run.need ? tr('Создайте аккаунт игры - без него опыт и серебро не копятся.') : tr('Опыт и серебро копятся, когда вы вошли в аккаунт игры.')) + '</span>' + login('reg')); return; }
      if (!run) return;
      show('<span class="dim">' + tr('Начисляем опыт…') + '</span>');
      try {
        await run.p; if (!run.id) throw new Error(run.err || tr('Бой не зарегистрирован'));
        const d = await call('airdef-solo', { player_id: account().id, action: 'claim', run_id: run.id, ev, used });
        set(d.progress);
        show(api.rewardHtml(d));
        if (C.endScr) C.endScr.reward(d); // «Разбор»: опыт и серебро справа вверху
      } catch (e) { needGame(e); show(e.need_game ? '<span class="dim">' + tr('Создайте аккаунт игры - без него опыт и серебро не копятся.') + '</span>' + login('reg') : '<span class="dim">' + tr('Опыт не начислен: {0}', [trMsg(e.message)]) + '</span>'); }
    },
    // строки «за что сколько» и множители (одиночный и онлайн - одинаково)
    rewardHtml(d) {
      if (!d || !d.xp) return '<span class="dim">' + tr('За этот бой опыта нет.') + '</span>';
      const lines = (d.lines || []).map(([t, v]) => `<span>${trLine(t)}</span><b>+${n2(v)}</b>`).join('');
      const mult = (d.mult || []).map(([t, k]) => `<span>${trLine(t)}</span><b>×${String(k).replace('.', LANG === 'en' ? '.' : ',')}</b>`).join('');
      const auto = (d.auto || []).map((id) => NODE[id] ? trIf(NODE[id].short) : id);
      return `<div class="pgSum"><span class="xp">${XP(d.xp)}</span><span class="sv">${SV(d.silver)}</span></div><div class="pgLines">${lines}${mult}</div>`
        + (d.real === false && d.real_asked ? '<div class="dim">' + tr('«Про» на некупленной технике - засчитано как «Аркада».') + '</div>' : '')
        + (auto.length ? '<div class="pgAuto">' + tr('Исследовано: <b>{0}</b> - купить в «Исследованиях».', [auto.join(', ')]) + '</div>' : '');
    },
    // узлы, на которых играли: самолёт и оружие подвески / комплексы / удары
    usedLoadout: (era, i) => { const L = LOADOUTS[era] && LOADOUTS[era][i]; return L ? [(L.heli ? 'heli:' : 'air:') + L.plane, ...L.items.map(([k]) => 'wpn:' + k)] : []; },
    usedSams: (keys) => [...new Set(keys)].map((k) => 'pvo:' + k).filter((id) => NODE[id]),
    usedStrikes: (items) => [...new Set(items)].map((k) => strikeId(k)).filter((id) => NODE[id]),
    owned: (id) => !!G.P && owned(G.P, id),
  };
  return api;
}
