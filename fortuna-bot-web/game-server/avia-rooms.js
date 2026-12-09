// «Авиа бой» онлайн - комнаты на адресе /av того же сервера, что «Летка» (/ws) и «Воздушное превосходство» (/ad).
// Правила - AVIA_DESIGN.md §3 и §9 (решения Mark 2026-12-01), числа и форматы - games/airdef/avia/online.js, протокол - AVIA_DESIGN.md §9 «Протокол».
//
// Бой считает сервер той же логикой, что одиночный бой режима (avia/combat.js): боевой движок «Летки» games/drone/sim/battle.js с ракетами
// av_* и РЛС самолётов из avia/aam.js, без пушек. Люди летают у себя (лётная модель, взлёт, посадка - у клиента) и шлют своё состояние
// SNAP_HZ раз в секунду; сервер двигает по нему «прокси» (его видят РЛС, ГСН и взрыватели ракет). Захват, пуск и ловушки - командами:
// сервер проверяет подвеску, перезарядку и захват и ведёт ракету сам. Попадание по человеку - событие ему с уроном (зоны повреждений считает
// клиент), корпус для сбития ведёт сервер (клиент может его только уменьшить - пожар, удар). Боты - ИИ battle.js на лётной модели своего
// самолёта (hilift.js aviaFM), стартуют со своего аэродрома. Игрок пропал (обрыв связи или молчит) - его самолёт ведёт ИИ (на земле - стоит),
// пока он не вернётся (обрыв - до RESUME_T, потом место освобождается).
//
// Комната: лобби (сторона, самолёт и подвеска, «Готов»; пустые места при старте занимают боты) → отсчёт → бой (до MATCH_T, по SORTIES вылетов,
// ремонт, ракеты и полный бак на своей площадке после REPAIR_T стоянки) → итоги → снова лобби. Быстрый поиск - очередь по режиму, подбор по АР ±1.
// Рельеф Прованса (height.bin) - из папки игры, нет - из хранилища R2 (и сохраняется рядом); пока не прочитан - бой ждёт.
/* global THREE */
import { MISSILES } from '../games/drone/missiles.js?v=20261209c';
import { AC, createBattle } from '../games/drone/sim/battle.js?v=20261209c';
import { makeCraft, fwdOf, irWhy, setGround, getGround } from '../games/drone/sim/core.js?v=20261209c';
import { AVIA_AC, loadReady } from '../games/airdef/avia/aam.js?v=20261209c';
import { aviaFM } from '../games/airdef/avia/hilift.js?v=20261209c';
import { avPlaneAr, avLoadOf, avPlaneFree } from '../games/airdef/avia/avia-data.js?v=20261209c';
import { SPECS } from '../games/airdef/sim/flight.js?v=20261209c';
import { hitZones } from '../games/airdef/sim/damage.js?v=20261209c';
import { tr, trIf } from '../games/airdef/i18n.js?v=20261209c';
import * as O from '../games/airdef/avia/online.js?v=20261209c';
import { createSAMs } from '../games/airdef/avia/sam.js?v=20261209c';
import { battleParts } from '../games/airdef/rating.js?v=20261209c';
import { adProgress, realDeny } from './airdef-own.js';
import { createGroundCore, warGround, SIDES as GS, WAR_PTS, interceptable, strikeMission, samThreat } from '../games/airdef/avia/ground-core.js?v=20261209c';
import { bldMask } from '../games/airdef/city.js?v=20261209c';
import { AG } from '../games/airdef/arsenal.js?v=20261209c';
import * as WR from './avia-war.js';

// ── карта: world.json и раскладки аэродромов - в git (папка игры есть на ноутбуке), height.bin - нет (≈ 19 МБ, в R2) ──
const WD = new URL('../games/airdef/avia/world-provence/', import.meta.url);
const W = JSON.parse(Deno.readTextFileSync(new URL('world.json', WD)));
const PLACE = { east: JSON.parse(Deno.readTextFileSync(new URL('av_air_place_e.json', WD))), west: JSON.parse(Deno.readTextFileSync(new URL('av_air_place_w.json', WD))) };
const H_URL = 'https://assets.fortunawtm.com/avia/world-provence/height.bin';
const WORLD = { R: W.play || O.ZONE.R, CEIL: O.ZONE.CEIL, cx: 0, cz: 0 };
// ИИ battle.js держится в круге R от центра (дальше - разворот к центру по горизонту, без набора высоты), а аэродромы стоят в углах квадрата
// зоны (~71-72 км от центра): с кругом 64 км бот после взлёта сразу шёл к центру горизонтально и врезался в рельеф. Круг ИИ - с запасом за аэродромы
// пара аэродромов боя по АР (online.js AIR_PAIRS, Mark 2026-12-05: «адаптируй карту для каждого АР»): места на полосах, ПВО аэродромов и круг ИИ - свои
// у каждой пары; комната берёт пару при старте боя (roomAr) и шлёт её клиенту в start.air
const AIRS = new Map();
function airOf(ar) {
  const ids = O.pairOfAr(ar), k = ids.join('-'); let a = AIRS.get(k); if (a) return a;
  const Wp = O.worldFor(W, ids);
  a = { ids: Wp.airs.map((s) => s.id || s.side), SLOTS: { east: O.startSlots(Wp, PLACE.east, 'east'), west: O.startSlots(Wp, PLACE.west, 'west') }, SITE: { east: O.siteOf(Wp, 'east'), west: O.siteOf(Wp, 'west') },
    AI_WORLD: { ...WORLD, R: Math.max(WORLD.R, ...Wp.airs.map((s) => Math.hypot(s.x - WORLD.cx, s.z - WORLD.cz) + 4000)) } };
  AIRS.set(k, a); return a;
}

const SUBSTEPS = 2;           // ракеты и ИИ считаем с шагом 1/(SNAP_HZ·SUBSTEPS) = 25 мс
const EXTRAP_MAX = 0.3;       // прокси игрока между его состояниями летит по прямой не дольше этого, с
const LAUNCH_CD = 0.4;        // перезарядка пусков
const IR_SLACK = 5;           // запас по углу для ИК-ГСН на сервере (позиции у клиента и сервера расходятся на задержку сети), °
const IR_RANGE_K = 1.15;      // и по дальности (×)
const IR_ASPECT_SLACK = 10;   // и по ракурсу для ранних «хвостовых» ГСН, °
const REPAIR_SLACK = 1.5;     // «ремонт готов» засчитываем на столько раньше REPAIR_T (задержка сети и разные часы), с
const LAST_HIT_T = 30;        // разбился или сгорел после попадания - сбитие тому, кто попал последним, если с попадания прошло не больше, с
const AFK_T = 2;              // нет состояний дольше - самолёт берёт ИИ (свёрнутая вкладка не рвёт связь, но молчит)
const RESUME_T = 60;          // оборвалась связь - ждём игрока столько, потом место освобождается
const AUTO_GO_T = 30;         // набор 2+2+2: игрок на связи, но самолёт вёл ИИ (свернул вкладку) - «На полосу» за него, если окно вылета ждёт дольше, с
const FOUND_T = 15;           // быстрый поиск: время на «Подтвердить»
const BOT_SKILL = 0.7;        // «умение» ботов (× aiSkill режима)
const RETARGET_T = 3;         // ИИ перепроверяет ближайшую цель раз в столько секунд
const MSG_MAX = 4096, MSG_RATE = 120, MSG_KILL = 600, ROOMS_MAX = 100;
const BOT_NAMES = ['Беркут', 'Кречет', 'Сапсан', 'Ястреб', 'Гроза', 'Буран', 'Вихрь', 'Шквал', 'Тайфун', 'Орлан', 'Филин', 'Гранит'];
const DEF_PLANE = { east: 'mig29', west: 'f16' };
const SELF_WHY = { ground: 'ЗЕМЛЯ', fuel: 'ТОПЛИВО', zone: 'ВНЕ ЗОНЫ', fire: 'ПОЖАР', crash: 'АВАРИЯ', leave: 'ПОКИНУТ' }; // клиент сообщает о потере самолёта сам; leave - «Покинуть технику» (abandon; клиент combat.js LEAVE_BY - не в ленту)
const HELP_CD = 30;           // «Нужна помощь»: не чаще раза в столько секунд (Mark 2026-12-06)
const clock = () => performance.now() / 1000;
const r1 = (v) => Math.round(v * 10) / 10;
const km1 = (v) => Math.round(v / 100) / 10;
const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const fmKey = (k) => (SPECS[k] ? k : AVIA_AC[k] && AVIA_AC[k].side === 'west' ? 'f16' : 'mig29'); // лётная модель ИИ: нет своих ТТХ - как у МиГ-29 / F-16 (как plane.js)
const loadOf = (k, modern) => ((modern && AVIA_AC[k].loadM) || AVIA_AC[k].load).slice();
const usedIds = (k, modern) => [...(avPlaneFree(k) ? [] : ['air:' + k]), ...[...new Set(avLoadOf(k, modern))].map((m) => 'avia:' + m)]; // как avia-progress.js

// opts: { matchT, fast } - fast (AV_FAST=1, автотест): короткие отсчёт, возрождение, ремонт, «призрак», итоги и ожидание поиска
export function createAviaRooms({ log = () => {}, auth, sign = async () => null, seal = async () => null, journal = () => {}, opts = {} }) {
  const F = !!opts.fast;
  const T = { match: opts.matchT || O.MATCH_T, respawn: F ? 2 : O.RESPAWN_T, warRespawn: F ? 3 : WR.WAR_RESPAWN_T, repair: F ? 3 : O.REPAIR_T, ghost: F ? 2 : O.GHOST_T, cd: F ? 1 : O.COUNTDOWN_T,
    results: F ? 3 : O.RESULTS_T, rearm: F ? 2 : O.REARM_T, quickWait: F ? 2 : 8, quickBots: F ? 4 : O.QUICK_BOTS_T, autoGo: F ? 5 : AUTO_GO_T };
  const J = (r, ev, d = {}) => journal('av_' + ev, r ? { room: r.code, mode: r.mode, st: r.state, t: r.state === 'play' ? r1(r.t) : undefined, ...d } : d);
  const nm = (o) => (o ? o.name || '?' : null);
  const rooms = new Map(), clients = new Set();
  const queues = { arcade: [], real: [], 'arcade-w': [], 'real-w': [] }; // быстрый поиск: [{ c, t, plane, modern, ar, team, war, wset }]; -w - «Прикрытие + Штурмовка + ПВО»
  const qKey = (mode, war) => mode + (war ? '-w' : '');
  let nextId = 1, qSent = '';

  // ── рельеф: свой файл, нет - скачать из R2 и сохранить рядом; не вышло - пока только площадки (и снова через 10 мин) ──
  let ground = O.groundFn(W, null), hState = 'loading';
  (async function loadHeights() {
    const file = new URL('height.bin', WD), size = W.n * W.n * 2;
    let u8 = null;
    try { u8 = await Deno.readFile(file); if (u8.length !== size) u8 = null; } catch (_) { /* файла нет - скачаем */ }
    if (!u8) {
      try {
        const res = await fetch(H_URL); if (!res.ok) throw new Error('HTTP ' + res.status);
        u8 = new Uint8Array(await res.arrayBuffer()); if (u8.length !== size) throw new Error('размер ' + u8.length);
        try { await Deno.writeFile(file, u8); log('«Авиа бой»: рельеф скачан и сохранён'); } catch (e) { log('«Авиа бой»: рельеф скачан, сохранить не вышло: ' + (e && e.message || e)); }
      } catch (e) {
        u8 = null; hState = 'flat'; log('«Авиа бой»: рельефа нет (' + (e && e.message || e) + ') - пока только площадки аэродромов, повтор через 10 мин');
        setTimeout(loadHeights, 600000); return;
      }
    }
    ground = O.groundFn(W, O.heightOf(W, new Uint16Array(u8.buffer, u8.byteOffset, u8.length / 2))); hState = 'ready';
  })();
  const groundAt = (x, z) => ground(x, z);

  const send = (c, msg) => { try { if (c.ws && c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); } catch (_) { /* сокет закрылся */ } };
  const broadcast = (r, msg, except = 0) => {
    const s = JSON.stringify(msg);
    for (const p of r.players.values()) if (p.ws && p.id !== except) try { if (p.ws.readyState === 1) p.ws.send(s); } catch (_) { /* закрылся */ }
  };
  const teamCount = (r, team) => { let n = 0; for (const p of r.players.values()) if (p.team === team) n++; return n; };
  const humans = (r) => [...r.players.values()].filter((p) => !p.bot);
  const sideOf = (p) => O.SIDES[p.team];
  // team - команда получателя: набор (set / wset - борта, подвески, ЗРК) видит только своя команда, противнику его не шлём (Mark 2026-12-06)
  const roomView = (r, team = null) => ({
    t: 'room', code: r.code, mode: r.mode, size: r.size, host: r.host, state: r.state, quick: r.quick ? 1 : 0, ar: r.ar ?? null, war: r.war ? 1 : 0,
    left: r.state === 'play' ? Math.max(0, Math.round(T.match - r.t)) : null, score: r.score,
    players: [...r.players.values()].map((p) => ({ id: p.id, name: p.name, team: p.team, side: sideOf(p), ready: p.ready ? 1 : 0, plane: p.plane, modern: p.modern ? 1 : 0,
      bot: p.bot ? 1 : 0, away: !p.bot && !p.ws ? 1 : 0, ai: p.ai && !p.bot ? 1 : 0, alive: p.alive ? 1 : 0, sorties: p.sorties, out: p.out ? 1 : 0, k: p.k, d: p.d, score: p.score, set: p.team === team ? p.set || null : null,
      ...(r.war ? { obj: p.avObj || 0, sam: p.avSam || 0, int: p.avInt || 0 } : {}), /* «Смешанные»: таблица боя (Tab) - объекты, ЗРК, перехваты */
      wset: r.war && !p.bot ? (p.team === team ? p.wset || null : null) : undefined, role: r.war ? (p.team === team ? p.role || null : null) : undefined })),
  });
  const pushRoom = (r) => {
    const S = {};
    for (const p of r.players.values()) if (p.ws) { const s = S[p.team] || (S[p.team] = JSON.stringify(roomView(r, p.team))); try { if (p.ws.readyState === 1) p.ws.send(s); } catch (_) { /* закрылся */ } }
  };
  const addScore = (r, p, pts, why, x) => { p.score += pts; r.score[p.team] += pts; send(p, { t: 'score', pts, why, score: p.score, ...(x || {}) }); }; // x - для ленты: v (номер поражённого), wk (оружие)
  // наземная война, скрытность ЗРК: сообщение только игрокам, для которых ok(сторона получателя)
  const sendIf = (r, ok, msg) => { const s = JSON.stringify(msg); for (const p of r.players.values()) if (p.ws && ok(sideOf(p))) try { if (p.ws.readyState === 1) p.ws.send(s); } catch (_) { /* закрылся */ } };

  // ═════════════ Самолёт игрока: выбор и проверка ═════════════
  // отказ (текст) или null: самолёт своей стороны, ракеты подвески уже есть в игре, АР комнаты (быстрый бой), «Про» - куплено в «Исследованиях»
  function planeDeny(c, r, team, key, modern) {
    if (!has(AVIA_AC, key) || !O.planeOk(key, O.SIDES[team])) return trIf('Этот самолёт - другой стороны');
    if (!loadReady(key, modern)) return trIf('Для этой подвески ещё нет ракет');
    if (r && !O.arOk(key, r.ar)) return trIf('Самолёт не подходит по АР этой комнаты');
    return realDeny(r ? r.mode : 'arcade', c, usedIds(key, modern));
  }
  const defPlane = (team) => DEF_PLANE[O.SIDES[team]];
  function setPlane(p, key, modern) { p.plane = key; p.modern = !!modern && loadReady(key, true); if (!loadReady(key, p.modern)) p.modern = !p.modern; }
  // звено игрока (AVIA_DESIGN.md §1: три самолёта на бой, на каждый вылет - любой из трёх): [[ключ, современная подвеска 0/1], …] до SET_N, своей стороны,
  // АР ±1 от основного (p.plane - всегда первый), каждый проходит planeDeny. Нет списка или пусто - только основной
  function setOf(c, r, team, list) {
    const out = [[c.plane, c.modern ? 1 : 0]], ar0 = avPlaneAr(c.plane);
    for (const it of Array.isArray(list) ? list.slice(0, 6) : []) {
      const key = String(Array.isArray(it) ? it[0] : it), modern = !!(Array.isArray(it) && it[1]);
      if (out.length >= O.SET_N || !has(AVIA_AC, key) || out.some((q) => q[0] === key) || Math.abs(avPlaneAr(key) - ar0) > 1 || planeDeny(c, r, team, key, modern)) continue;
      out.push([key, modern && loadReady(key, true) ? 1 : !loadReady(key) ? 1 : 0]);
    }
    return out;
  }
  const inSet = (p, key) => !p.set || p.set.some((q) => q[0] === key);
  // набор 2+2+2 «Прикрытие + Штурмовка + ПВО» (avia-war.js warSetOf): свой из меню; не подошёл (сторона, АР комнаты, «Про» - не куплено) - null,
  // тогда при старте набор соберёт сервер (как боту). Основной самолёт комнаты (p.plane, видно в лобби) - первый борт прикрытия
  function setWar(c, r, w) {
    let ws = WR.warSetOf(w, sideOf(c), (ids) => realDeny(r.mode, c, ids));
    if (ws && r.ar !== null && r.ar !== undefined && [...ws.cover, ...ws.strike].some(([k]) => Math.abs(avPlaneAr(k) - r.ar) > 1)) ws = null;
    c.wset = ws; if (ws) { setPlane(c, ws.cover[0][0], false); c.modern = false; } /* в войне - без «Современной» подвески (не проверена набором) */
    return !!ws;
  }
  // АР боя: быстрый бой - свой, своя комната - средний АР людей
  const roomAr = (r) => { const hs = humans(r).filter((p) => p.plane); return r.ar ?? (hs.length ? Math.round(hs.reduce((a, p) => a + avPlaneAr(p.plane), 0) / hs.length) : 4); };
  // бот: самолёт своей стороны с готовой подвеской и лётной моделью, АР не дальше ±1 от комнаты (быстрый бой) или от людей (своя комната), ближе - чаще
  function botPlane(r, team) {
    const ar = roomAr(r), side = O.SIDES[team];
    const c = Object.keys(AVIA_AC).filter((k) => AVIA_AC[k].side === side && SPECS[k] && (loadReady(k) || loadReady(k, true)) && Math.abs(avPlaneAr(k) - ar) <= 1);
    if (!c.length) return DEF_PLANE[side];
    const w = c.map((k) => (avPlaneAr(k) === ar ? 3 : 1)); let x = Math.random() * w.reduce((a, b) => a + b);
    for (let i = 0; i < c.length; i++) if ((x -= w[i]) < 0) return c[i];
    return c[0];
  }
  // характеристики для ИИ (поля AC в battle.js): лётные данные - из лётной модели самолёта (fm), РЛС, ЭПР, ИК-след, ловушки - из AVIA_AC
  function botSpec(r, key) {
    const ac = AVIA_AC[key];
    return { ...AC.fighter, name: ac.name, code: ac.code, rcs: ac.rcs, ir: ac.ir, cm: O.cmOf(ac.cm, r.mode), radarR: ac.radar.range, hp: 100, skill: BOT_SKILL };
  }

  // ═════════════ Участники комнаты ═════════════
  function reset(p, r, team) {
    Object.assign(p, { room: r, team, ready: !!p.bot, k: 0, d: 0, score: 0, hits: 0, saved: 0, gk: 0, avObj: 0, avSam: 0, avInt: 0, hp: 100, fuel: 1, alive: false, out: false, st: null, craft: null, ai: !!p.bot,
      sorties: O.SORTIES, lastSt: 0, youN: 0, awayT: 0, seat: 0, load: null, rearm: 0, rearmAt: 0, padSince: 0, outSince: 0, ghostUntil: 0, lastHit: 0, lastHitT: -99 });
    if (!p.plane || !O.planeOk(p.plane, O.SIDES[team])) { setPlane(p, p.bot ? botPlane(r, team) : defPlane(team), false); p.set = null; }
  }
  // wipe false - место бота занимает человек (join): без проверки «все выбыли» до того, как он встал в команду
  function leave(c, wipe = true) {
    const r = c.room; if (!r) return;
    r.players.delete(c.id); c.room = null;
    dropCraft(r, c);
    J(r, 'leave', { who: nm(c), bot: c.bot ? 1 : 0 });
    if (!humans(r).length) { rooms.delete(r.code); log(`«Авиа бой»: комната ${r.code} закрыта`); J(r, 'room_closed'); return; }
    if (r.host === c.id) { const h = humans(r).find((p) => p.ws) || humans(r)[0]; r.host = h.id; }
    if (r.state !== 'lobby') broadcast(r, { t: 'gone', id: c.id });
    pushRoom(r);
    if (r.state === 'play' && wipe) checkWipe(r);
  }
  // место в команде (лобби или идущий бой): нет свободного - занимаем место бота команды, где людей меньше
  function seatFor(r, prefer) {
    const order = prefer === 0 || prefer === 1 ? [prefer, 1 - prefer] : teamCount(r, 0) <= teamCount(r, 1) ? [0, 1] : [1, 0];
    for (const t of order) if (teamCount(r, t) < r.size) return { team: t };
    const humansIn = (t) => humans(r).filter((p) => p.team === t).length;
    for (const t of prefer === 0 || prefer === 1 ? order : [0, 1].sort((a, b) => humansIn(a) - humansIn(b))) {
      const bot = [...r.players.values()].find((p) => p.bot && p.team === t);
      if (bot) return { team: t, bot };
    }
    return null;
  }
  function join(c, r, prefer, plane, modern, set, wset = null) {
    if (c.room) leave(c);
    unqueue(c);
    const seat = seatFor(r, prefer); if (!seat) return false;
    const inherit = seat.bot && r.state !== 'lobby' ? { seat: seat.bot.seat, sorties: seat.bot.sorties, id: seat.bot.id } : null; // в идущем бою человек занимает место бота с его вылетами
    if (seat.bot) leave(seat.bot, !inherit);
    reset(c, r, seat.team);
    if (plane && !planeDeny(c, r, seat.team, plane, modern)) setPlane(c, plane, modern);
    if (!c.bot) c.set = setOf(c, r, seat.team, set);
    if (r.war && !c.bot) setWar(c, r, wset);
    J(r, 'join', { who: nm(c), bot: c.bot ? 1 : 0, team: seat.team });
    r.players.set(c.id, c);
    if (r.state === 'countdown' || r.state === 'play') { // вход в идущий бой: своё место на полосе, вылеты - бота или полные
      c.seat = inherit ? inherit.seat : freeSeat(r, c); c.sorties = inherit ? inherit.sorties : r.war ? WR.WAR_SORTIES : O.SORTIES;
      if (r.war) warJoin(r, c, inherit);
      if (inherit && r.G) { r.G.reown(inherit.id, c.id); broadcast(r, { t: 'gn', from: inherit.id, to: c.id }); } /* ЗРК бота (стоят, в пути, запасной) - теперь его */
      if (c.sorties > 0) spawn(r, c); else c.out = true;
      pushRoom(r);
      sendStart(r, c, { t: r.t, score: r.score });
      if (r.G) { send(c, WR.packAll(r.G, bldMask, sideOf(c))); sendSW(r, c); }
      if (r.state === 'play') checkWipe(r); /* бот ушёл без проверки - теперь, когда человек в команде */
    } else pushRoom(r);
    return true;
  }
  const freeSeat = (r, c) => { const used = new Set([...r.players.values()].filter((p) => p.team === c.team && p !== c).map((p) => p.seat)); for (let i = 0; i < O.QUICK_SIZE; i++) if (!used.has(i)) return i; return 0; };
  function addBot(r, team) {
    const used = new Set([...r.players.values()].map((p) => p.name));
    const name = 'Бот ' + (BOT_NAMES.find((n) => !used.has('Бот ' + n)) || r.players.size);
    const b = { id: nextId++, name, pid: '', bot: true, ws: null };
    reset(b, r, team);
    r.players.set(b.id, b);
    return b;
  }
  function createRoom(c, mode, size, team, plane, modern, quick = null, set = null, war = false, wset = null) {
    let code; do code = O.makeCode(); while (rooms.has(code));
    const r = { code, mode, size, host: c.id, state: 'lobby', players: new Map(), t: 0, cd: 0, endT: 0, score: [0, 0], weather: 'clear', battle: null, sides: [[], []], mid: 1,
      sunDir: new THREE.Vector3(), sunVis: true, quick: !!quick, ar: quick ? quick.ar : null, fill: true, waitMap: false, air: airOf(quick ? quick.ar : 4), war: !!war, G: null };
    rooms.set(code, r); log(`«Авиа бой»: комната ${code} ${mode}${r.war ? ' «Прикрытие + Штурмовка + ПВО»' : ''} ${size}×${size}, создал ${c.name}`);
    join(c, r, team, plane, modern, set, wset);
    return r;
  }
  // старт - все люди в лобби нажали «Готов»; пустые места - боты; рельеф ещё не прочитан - ждём (tick пробует снова)
  function maybeStart(r) {
    if (r.state !== 'lobby') return;
    const hs = humans(r);
    if (!hs.length || !hs.every((p) => p.ready && p.ws)) { r.waitMap = false; return; }
    if (hState === 'loading') { if (!r.waitMap) J(r, 'wait_map'); r.waitMap = true; return; }
    r.waitMap = false;
    if (r.fill) for (const t of [0, 1]) while (teamCount(r, t) < r.size) addBot(r, t);
    if (!teamCount(r, 0) || !teamCount(r, 1)) return;
    r.state = 'countdown'; r.cd = T.cd; r.t = 0; r.score = [0, 0]; r.startedAt = Date.now();
    r.weather = O.WEATHERS[(Math.random() * O.WEATHERS.length) | 0];
    const sun = O.sunFor(r.weather); r.sunDir.fromArray(sun.dir); r.sunVis = sun.vis;
    r.air = airOf(roomAr(r)); if (r.war) warSetup(r); r.battle = roomBattle(r); r.sides = [[], []]; r.mid = 1;
    r.sams = r.war ? null : createSAMs({ battle: r.battle, sites: r.air.SITE, teamOf: (sd) => O.SIDES.indexOf(sd), foes: (tm) => r.sides[1 - tm], ground: groundAt, /* ПВО аэродромов (sam.js, Mark 2026-12-03) */
      targetable: (t) => r.state === 'play' && !t.dead && !ghostOf(r, t) && !baseOf(r, t) });
    for (const t of [0, 1]) { // места на полосах: сначала люди, потом боты
      const team = [...r.players.values()].filter((p) => p.team === t).sort((a, b) => (a.bot ? 1 : 0) - (b.bot ? 1 : 0));
      team.forEach((p, i) => { p.seat = i; });
    }
    for (const p of r.players.values()) { Object.assign(p, { k: 0, d: 0, score: 0, hits: 0, saved: 0, gk: 0, avObj: 0, avSam: 0, avInt: 0, sorties: r.war ? WR.WAR_SORTIES : O.SORTIES, out: false, ai: !!p.bot }); if (r.war) warJoin(r, p, null); }
    if (r.war) r.G = warGroundOf(r); /* ЗРК игроков - по их наборам */
    for (const p of r.players.values()) spawn(r, p);
    for (const p of hs) { sendStart(r, p, null); if (r.G) { send(p, WR.packAll(r.G, bldMask, sideOf(p))); sendSW(r, p); } }
    pushRoom(r);
    log(`«Авиа бой»: комната ${r.code} бой ${[...r.players.values()].map((p) => p.name + '/' + sideOf(p) + '/' + p.plane).join(', ')}${hState === 'ready' ? '' : ' (без рельефа)'}`);
    J(r, 'start', { size: r.size, weather: r.weather, map: hState, players: [...r.players.values()].map((p) => ({ n: p.name, team: p.team, bot: p.bot ? 1 : 0, plane: p.plane, modern: p.modern ? 1 : 0 })) });
  }
  const seatOf = (r, p) => { const L = r.air.SLOTS[sideOf(p)]; return L[p.seat % L.length]; };
  // start: всем в начале боя; вошедшему в идущий бой или вернувшемуся - с resume (время, счёт, свой самолёт)
  function sendStart(r, p, resume) {
    const seats = {};
    for (const q of r.players.values()) { const s = seatOf(r, q); seats[q.id] = [s.x, s.y, s.z, r1(s.yaw * 1000) / 1000]; }
    const s = seatOf(r, p);
    send(p, { t: 'start', mode: r.mode, weather: r.weather, map: hState === 'ready' ? 'provence' : 'flat', cd: r.state === 'countdown' ? Math.max(0, r.cd) : resume ? 0 : T.cd, len: T.match,
      sorties: O.SORTIES, repairT: T.repair, ghostT: T.ghost, respawnT: T.respawn, seat: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, hdg: s.hdg, rw: s.rw }, seats, air: r.air.ids, ar: roomAr(r),
      load: p.load, flares: p.craft ? p.craft.flares ?? p.craft.cmFlare : 0, rearm: p.rearm, resume,
      ...(r.war ? { war: 1, wset: p.wset, ag: p.ag || [], agAll: p.role ? fullAg(r, p) : [], /* ag - что осталось (сброшенное - null), agAll - полная подвеска вылета той же длины */ role: p.role || 'cover', i: p.w && p.w.cur ? p.w.cur.i : 0, lo: p.lo ?? 'int', plane: p.plane, sorties: WR.WAR_SORTIES, respawnT: T.warRespawn } : {}) });
  }

  // ═════════════ Вылет: самолёт на полосе (человек) или только что взлетевший (ИИ) ═════════════
  function spawn(r, p) {
    if (r.war && p.w) warArm(r, p); /* «Прикрытие + Штурмовка + ПВО»: борт и подвеска набора на этот вылет */
    const ac = AVIA_AC[p.plane];
    Object.assign(p, { alive: true, hp: 100, fuel: 1, st: null, padSince: 0, outSince: 0, ghostUntil: 0, lastHit: 0, lastHitT: -99, lastHitSam: false, rearm: O.MODE[r.mode].rearms, rearmAt: 0, load: fullLoad(r, p), ag: fullAg(r, p) });
    const s = seatOf(r, p), cm = O.cmOf(ac.cm, r.mode);
    newCraft(r, p, s, cm);
    p.st = O.packState({ ...p.craft, gear: !p.ai, ground: !p.ai, fuel: p.fuel, hp: p.hp });
    return s;
  }
  // аппарат на один вылет (после сбития - новый: старые ракеты не наводятся на возродившегося). Человек - прокси по его состояниям; бот или
  // человек без связи - ИИ: на старте - сразу после отрыва над своей полосой, «призрак» и без пусков, пока он не кончится
  function newCraft(r, p, s, cm) {
    dropCraft(r, p);
    const ac = AVIA_AC[p.plane], pos = new THREE.Vector3(s.x, s.y, s.z);
    let o;
    if (p.bot || !p.ws) {
      p.ai = true;
      pos.y = groundAt(s.x, s.z) + 25;
      o = r.battle.spawnCraft('fighter', botSpec(r, p.plane), p.load.slice(), pos, s.yaw, null, null, p.team, p.plane);
      Object.assign(o, { mp: true, cid: p.id, thr: 1, fireT: -9, radar: null, fm: aviaFM(fmKey(p.plane)), fuel: 0.8, payload: 900 });
      if (r.war && p.role === 'strike' && p.ag && p.ag.length) o.mission = WR.botMission(p.plane, p.ag); /* штурмовик-бот: к базе и ЗРК противника (ground-core.js strikeMission); ag - тот же массив, что p.ag: сброшенное ИИ - null и у вернувшегося игрока */
      o.pitch = 0.12; o.speed = Math.max(95, o.fm.vStall(o) * 1.5); fwdOf(o, o.vel).multiplyScalar(o.speed);
      p.ghostUntil = r.t + T.ghost; o.mslCD = Math.max(o.mslCD, T.ghost + 2); o.sttCD = T.ghost;
    } else {
      p.ai = false; p.lastSt = clock();
      o = makeCraft({ human: true, cid: p.id, team: p.team, ir: ac.ir, r: 8, radarSpec: ac.radar, rcs: () => ac.rcs, flares: cm, chaff: cm, mslT: -9, stT: clock(), base: new THREE.Vector3(),
        radar: { contacts: new Map(), lock: null, lostT: 0, scanT: 0, t: 0 } });
      pos.y += 2; o.pos.copy(pos); o.base.copy(pos); o.yaw = s.yaw; o.speed = 0; o.thr = 0; o.vel.set(0, 0, 0);
    }
    o.side = sideOf(p); o.plane = p.plane; /* наземная война: чей самолёт (СПО, ЗРК, «стелс» при пуске) */
    p.craft = o; r.sides[p.team].push(o);
  }
  function dropCraft(r, p) {
    const o = p.craft; if (!o) return;
    o.dead = true; o.laserSpot = null; if (o.radar) o.radar.lock = null; /* сбит - подсвет пропал: лазерные в полёте падают без пятна */
    const side = r.sides[o.team], i = side ? side.indexOf(o) : -1; if (i >= 0) side.splice(i, 1);
    p.craft = null;
  }
  function placeCraft(o, s) {
    o.base.set(s[0], s[1], s[2]); o.pos.copy(o.base); o.yaw = s[3]; o.pitch = s[4]; o.roll = s[5]; o.speed = s[6]; o.thr = s[7]; o.ab = !!(s[8] & O.F_AB);
    fwdOf(o, o.vel).multiplyScalar(o.speed); o.stT = clock();
  }
  // самолёт человека берёт ИИ (тот же объект - ракеты, летящие в него, продолжают наводиться); на земле - стоит, пока игрок не вернётся
  function toAI(r, p) {
    p.ai = true;
    const o = p.craft; if (!o || o.dead || !o.human) { pushRoom(r); return; }
    Object.assign(o, r.battle.aiFields('fighter', botSpec(r, p.plane), p.load || [], o.team), { human: false, mp: true, cmFlare: o.flares, cmChaff: o.chaff, thr: 1, fireT: -9,
      fm: aviaFM(fmKey(p.plane)), fuel: p.fuel, payload: 900, parked: !p.st || !!(p.st[8] & O.F_GROUND) });
    if (o.parked) { o.speed = 0; o.vel.set(0, 0, 0); } else if (o.speed < 80) { o.speed = 80; fwdOf(o, o.vel).multiplyScalar(o.speed); }
    if (p.ghostUntil > r.t) { o.mslCD = Math.max(o.mslCD, p.ghostUntil - r.t + 2); o.sttCD = p.ghostUntil - r.t; }
    o.radar.lock = null; o.tgt = r.battle.pickTarget(o);
    log(`«Авиа бой»: комната ${r.code}: самолёт ${p.name} ведёт ИИ${o.parked ? ' (на земле)' : ''}`);
    J(r, 'to_ai', { who: nm(p), why: p.ws ? 'молчит' : 'нет связи', parked: o.parked ? 1 : 0 });
    pushRoom(r);
  }
  // и обратно человеку: подвеска и ловушки - сколько осталось у ИИ (ударное - p.ag, общий массив с задачей ИИ); задача штурмовика ИИ снята
  function toHuman(r, p) {
    p.ai = false; p.lastSt = clock();
    J(r, 'to_human', { who: nm(p) });
    const o = p.craft; if (!o || o.dead || o.human) { pushRoom(r); return; }
    p.load = o.msl.map((x) => (x ? x.key : null));
    Object.assign(o, { human: true, mp: false, parked: false, mission: null, flares: o.cmFlare, chaff: o.cmChaff, stt: false, tgt: null, mslT: -9, base: o.pos.clone(), stT: clock(),
      radar: { contacts: new Map(), lock: null, lostT: 0, scanT: 0, t: 0 } });
    pushRoom(r);
  }
  // «вот ваш самолёт сейчас» - вернувшемуся после ИИ; он ставит самолёт и отвечает back {n}
  function youOf(p) {
    const o = p.craft;
    if (!p.alive || !o) return { n: ++p.youN, dead: 1, sorties: p.sorties, out: p.out ? 1 : 0, plane: p.plane, respawn: p.out || !p.room || p.room.state !== 'play' ? null : r1(Math.max(0, p.respawnAt - p.room.t)) }; // сбит: вылет через respawn с (экран выбора самолёта)
    return { n: ++p.youN, s: O.packState({ ...o, gear: !!o.parked, ground: !!o.parked, fuel: p.fuel, hp: p.hp }), hp: r1(p.hp), fuel: p.fuel, sorties: p.sorties, plane: p.plane,
      load: o.human ? p.load : o.msl.map((x) => (x ? x.key : null)), ag: p.ag || [], flares: o.human ? o.flares : o.cmFlare, chaff: o.human ? o.chaff : o.cmChaff };
  }

  // ═════════════ Урон, потеря самолёта, вылеты ═════════════
  const ownerOf = (r, o) => (o ? r.players.get(o.cid) || null : null);
  const baseOf = (r, craft) => { const p = r.players.get(craft.cid); return !!p && !!p.onBase; }; // на земле своего аэродрома - ракеты не бьют, захват срывается
  const ghostOf = (r, craft) => { const p = r.players.get(craft.cid); return !!p && p.ghostUntil > r.t; };
  function damage(r, v, amount, killer, by, msl) {
    if (!v.alive || r.state !== 'play') return;
    v.hp = Math.max(0, v.hp - amount);
    if (killer && killer.team !== v.team) { v.lastHit = killer.id; v.lastHitT = r.t; v.lastHitSam = !!(msl && msl.sam); } /* sam - сбил ЗРК игрока: ему половина сбития */
    J(r, 'dmg', { victim: nm(v), killer: nm(killer), by, amount: r1(amount), hp: Math.round(v.hp) });
    if (!v.bot) send(v, { t: 'hurt', amount: r1(amount), by, from: killer ? killer.id : 0, p: msl ? [r1(msl.pos.x), r1(msl.pos.y), r1(msl.pos.z)] : null, hp: r1(v.hp) }); // зоны повреждений считает клиент (sim/damage.js hitZones по точке подрыва)
    broadcast(r, { t: 'hp', id: v.id, hp: r1(v.hp) });
    if (v.hp <= 0) lose(r, v, by, killer);
  }
  // самолёт потерян: сбит, разбился, сгорел, вне зоны, топливо. Сбитие - стрелку; сам разбился после попадания - последнему попавшему
  function lose(r, v, by, killer = null) {
    if (!v.alive || r.state !== 'play') return;
    v.alive = false; v.d++; v.sorties = Math.max(0, v.sorties - 1); v.rearmAt = 0;
    dropCraft(r, v);
    const k = killer && killer.team !== v.team ? killer : v.lastHit && r.t - v.lastHitT <= LAST_HIT_T ? r.players.get(v.lastHit) || null : null;
    if (k && k.team !== v.team) { if (v.lastHitSam && v.lastHit === k.id) addScore(r, k, WAR_PTS.ownSam, 'samkill'); else { k.k++; addScore(r, k, O.RULES.kill, 'kill'); } }
    if (v.sorties > 0) v.respawnAt = r.t + (r.war && !v.bot ? T.warRespawn : T.respawn); else v.out = true;
    if (r.war && v.w && !v.bot) { v.w.open = !v.out; sendSW(r, v); } /* набор: окно вылета - следующий борт по «На полосу» */
    broadcast(r, { t: 'kill', victim: v.id, killer: k ? k.id : 0, by, score: r.score, sorties: v.sorties, out: v.out ? 1 : 0, respawn: v.out ? null : r.war && !v.bot ? T.warRespawn : T.respawn });
    J(r, 'kill', { victim: nm(v), killer: nm(k), by, score: r.score, sorties: v.sorties });
    pushRoom(r);
    checkWipe(r);
  }
  // у стороны выбыли все (вылеты кончились или ушли) - победа другой стороны
  function checkWipe(r) {
    if (r.state !== 'play') return;
    const gone = [0, 1].map((t) => [...r.players.values()].filter((p) => p.team === t).every((p) => p.out && !p.alive));
    if (gone[0] || gone[1]) endMatch(r, gone[0] && gone[1] ? -1 : gone[0] ? 1 : 0, 'wipe');
  }

  // ═════════════ Бой комнаты: ракеты, ловушки, РЛС, ИИ (games/drone/sim/battle.js) ═════════════
  const sendTo = (r, id, msg) => { const p = r.players.get(id); if (p) send(p, msg); };
  function roomBattle(r) {
    return createBattle({
      mode: () => O.MODE[r.mode], noGuns: true, ground: r.gH || groundAt, world: r.air.AI_WORLD,
      opponents: (o) => (r.ghosts ? r.sides[1 - o.team].concat(r.ghosts[1 - o.team]) : r.sides[1 - o.team]), /* наземная война: и летящее оружие противника (перехват) */
      targetable: (t) => r.state === 'play' && !t.dead && (t.mun ? true : !ghostOf(r, t) && !baseOf(r, t)),
      mission: (e) => (r.G && r.state === 'play' ? strikeMission(r.G, e, r.gH || groundAt) : false), /* штурмовик-бот */
      tactics: true, threat: (e) => (r.G ? samThreat(r.G, e) : null), /* ИИ с тактикой (как одиночный бой), уход и от ракет ЗРК наземной войны */
      canAct: () => r.state === 'play',
      // урон (уже × dmgTaken режима) по человеку или ИИ; сбитие - хозяину ракеты. ИИ: повреждённый летит хуже (зоны - как у ботов combat.js)
      hurt: (t, amount, by, msl, src) => {
        if (t.mun) { munDown(r, t, msl); return; }
        const v = r.players.get(t.cid); if (!v || v.craft !== t) return;
        if (!t.human && t.fm) hitZones(t, amount, msl ? msl.pos : null);
        const samBy = msl && msl.sam && msl.unit && msl.unit.owner ? r.players.get(msl.unit.owner) || null : null; /* ракета ЗРК игрока (наземная война) */
        damage(r, v, amount, ownerOf(r, src) || ownerOf(r, msl && msl.owner) || samBy, by || 'ТАРАН', msl);
      },
      retarget: RETARGET_T,
      sunDir: r.sunDir, sunVis: () => r.sunVis,
      bullets: 1,
      fx: {
        launched(m, slot) {
          m.id = r.mid++;
          J(r, 'launch', { id: m.id, key: m.key, who: nm(ownerOf(r, m.owner)), target: nm(m.target && ownerOf(r, m.target)), km: m.target ? km1(m.target.pos.distanceTo(m.pos)) : null, ai: m.owner.human ? 0 : 1 });
          broadcast(r, { t: 'ml', id: m.id, key: m.key, owner: m.owner.cid, target: m.target && !m.target.dead ? m.target.cid : 0, slot: slot && slot.i !== undefined ? slot.i : -1,
            p: [r1(m.pos.x), r1(m.pos.y), r1(m.pos.z)] });
        },
        missileResult(m, hit) {
          J(r, 'missile_end', { id: m.id, key: m.key, who: nm(ownerOf(r, m.owner)), hit: hit ? 1 : 0, why: m.why || (hit ? '' : 'промах'), flown: km1(m.flown || 0), sec: r1(m.t) });
          broadcast(r, { t: 'mx', id: m.id, hit: hit ? 1 : 0, p: [r1(m.pos.x), r1(m.pos.y), r1(m.pos.z)] });
          const w = hit && !m.munHit && ownerOf(r, m.owner); if (w && r.state === 'play') { w.hits++; const vp = ownerOf(r, m.target); addScore(r, w, O.RULES.hit, 'hit', { v: vp && vp.id, wk: m.M && m.M.short }); } // попадание +20 (как в одиночном бою); перехват оружия - только +40 (munDown)
        },
        cmDrop(o, type) { broadcast(r, { t: 'cm', id: o.cid, type }, o.cid); },
        aiCM(o, type) { broadcast(r, { t: 'cm', id: o.cid, type }); },
        lockBroken(o) { sendTo(r, o.cid, { t: 'lockx', why: 'chaff' }); },
        radarLost(o) { sendTo(r, o.cid, { t: 'lockx', why: 'lost' }); },
        killed(e, by, msl) { if (e.mun) { munDown(r, e, msl); return; } const v = r.players.get(e.cid); if (v && v.craft === e && v.alive) lose(r, v, by); }, // ИИ врезался в землю; оружие сбито ракетой
      },
    });
  }
  function stepBattle(r, dt) {
    const B = r.battle; if (!B) return;
    const g0 = getGround(); setGround(r.gH || groundAt); // высота над землёй в ядре боя (core.js agl) - общая для всех игр сервера: на время шага - Прованс
    try {
      if (r.G) warGhosts(r);
      const h = dt / SUBSTEPS, t0 = clock() - dt;
      for (let k = 1; k <= SUBSTEPS; k++) {
        for (const side of r.sides) for (const o of side.slice()) {
          if (o.dead) continue;
          if (o.human) { o.pos.copy(o.base).addScaledVector(o.vel, Math.min(EXTRAP_MAX, Math.max(0, t0 + h * k - o.stT))); B.updateRadar(o, h); }
          else if (!o.parked) B.updateAI(o, h);
        }
        for (let i = B.missiles.length - 1; i >= 0; i--) { const m = B.missiles[i]; if (!m.dead) B.updateMissile(m, h); if (m.dead) B.missiles.splice(i, 1); }
        B.updateCMs(h);
      }
      if (r.sams) r.sams.tick(dt); /* ПВО аэродромов: пуски по чужим в зоне (ракеты - тем же движком) */
      if (r.G) r.G.step(dt); /* наземная война: ЗРК игроков, оружие по базам */
    } finally { setGround(g0); }
    for (const p of r.players.values()) if (p.ai && p.alive && p.craft && !p.craft.human) p.st = O.packState({ ...p.craft, gear: !!p.craft.parked, ground: !!p.craft.parked, fuel: p.fuel, hp: p.hp });
  }
  const lockOf = (p) => {
    const o = p.craft; if (!o || o.dead) return 0;
    if (o.human) return o.radar.lock ? o.radar.lock.cid : 0;
    return o.stt && o.tgt && !o.tgt.dead ? o.tgt.cid : 0;
  };
  // состояние человека: прокси, «призрак» после отрыва, стоянка на своей площадке (для «ремонт готов»), корпус (только вниз), граница зоны
  function applyState(r, c, s) {
    const prev = c.st; c.st = s; c.lastSt = clock(); c.fuel = s[9];
    if (c.craft && !c.craft.dead) placeCraft(c.craft, s);
    if (r.state !== 'play') return;
    if (prev && (prev[8] & O.F_GROUND) && !(s[8] & O.F_GROUND)) { c.ghostUntil = r.t + T.ghost; J(r, 'takeoff', { who: nm(c) });
      if (r.war && c.w && c.w.open && c.alive && !c.bot) { // взлёт без «На полосу»: окно закрываем как go - взлетевший борт набора вылетал (flown), в воздух штурмовиков он уже учтён
        const cur = c.w.cur, at = ['cover', 'strike'].flatMap((role) => [0, 1].map((i) => ({ role, i }))).find((q) => q.role === c.role && c.wset && c.wset[q.role][q.i] && c.wset[q.role][q.i][0] === c.plane && !c.w.flown.has(q.role + q.i));
        const f = at || cur; if (f) c.w.flown.add(f.role + f.i); c.w.open = false; sendSW(r, c); } }
    if (prev && Math.hypot(s[0] - prev[0], s[2] - prev[2]) > (Math.max(s[6], prev[6]) + 150) * Math.max(0.05, clock() - (c.stPrevT || 0)) + 300) c.jumps = (c.jumps || 0) + 1; // скачок дальше, чем мог пролететь, - в журнал (раз в 5 с)
    c.stPrevT = clock();
    c.onBase = !!(s[8] & O.F_GROUND) && O.onPad(r.air.SITE[sideOf(c)], s[0], s[2]); /* на земле своего аэродрома - не цель (Mark 2026-12-02) */
    const parked = c.onBase && s[6] < 1;
    if (parked) { if (!c.padSince) c.padSince = r.t; } else c.padSince = 0;
    if (s[10] < c.hp - 0.5) { c.hp = s[10]; broadcast(r, { t: 'hp', id: c.id, hp: r1(c.hp) }); if (c.hp <= 0) lose(r, c, 'ПОЖАР'); }
    const out = Math.abs(s[0] - WORLD.cx) > WORLD.R || Math.abs(s[2] - WORLD.cz) > WORLD.R;
    if (!out) c.outSince = 0; else if (!c.outSince) c.outSince = r.t; else if (r.t - c.outSince > O.ZONE.OUT_T + 3) lose(r, c, 'ВНЕ ЗОНЫ'); // клиент теряет борт сам через OUT_T; сервер - с запасом
  }


  // ═════════════ Наземная война («Прикрытие + Штурмовка + ПВО», AVIA_DESIGN.md §2) ═════════════
  // Расчёт - ground-core.js (как в одиночном бою): у каждой стороны база (4 объекта) и ЗРК игроков на готовых позициях (war-plans-data.js -
  // та же расстановка у клиента), оружие летит в бой стороны-цели. Набор игрока 2+2+2: 4 вылета, каждый борт - один раз, борт и подвеска - в окне
  // вылета (sortie / go), штурмовиков в воздухе у команды - не больше половины. Первый ЗРК игрока стоит с начала боя, второй - после гибели первого.
  // Победа - база противника уничтожена (все 4 объекта), иначе по очкам через MATCH_T.
  // Что видит клиент (ground.js createGroundMirror): gs - всё состояние; gu / gx / gg - ЗРК встал / уничтожен / снялся на переезд; gr - второй ЗРК развёрнут
  // или ЗРК развернулся после переезда; go - объект базы (постройки маской city.js bldMask); gl / ge - пуск и конец ракеты ЗРК; wl / we - оружие сброшено /
  // упало или перехвачено; gb - взрыв; gw (2 Гц, каждому своё) - боезапас и флаги ЗРК, переезды, СПО игрока; sw - окно вылета игрока;
  // в снимке snap - G (ракеты ЗРК) и Wp (оружие в полёте).
  function warSetup(r) {
    r.plan = WR.warPlan(r.air.ids);
    if (!r.plan) { r.war = false; r.warOff = true; log(`«Авиа бой»: комната ${r.code}: нет расстановки наземной войны для ${r.air.ids.join('-')} - обычный бой`); return; } /* только на этот бой: в итогах режим комнаты возвращается (endMatch) */
    r.gH = warGround(groundAt, r.plan.pads); r.ghosts = [[], []]; r.gm = new Map(); r.gwT = 0;
  }
  // участник в бою с набором: свой (лобби) или собранный сервером; окно вылета - у людей
  function warJoin(r, p, inherit) {
    const side = sideOf(p);
    if (!p.wset || p.wset.cover.some(([k]) => AVIA_AC[k].side !== side)) { const had = !!p.wset; p.wset = WR.autoSet(side, roomAr(r), Math.random, (ids) => realDeny(r.mode, p, ids)); /* «Про»: только купленное */ if (!p.bot && !had) send(p, { t: 'err', msg: trIf('Ваш набор не подошёл к этому бою - собран автоматически') }); }
    const first = p.wset.cover.findIndex(([k]) => k === p.plane);
    p.w = { flown: new Set(), cur: { role: 'cover', i: Math.max(0, first) }, open: !p.bot };
    if (inherit && inherit.sorties < WR.WAR_SORTIES) { let n = WR.WAR_SORTIES - inherit.sorties; for (const role of ['cover', 'strike']) for (let i = 0; i < 2 && n > 0; i++, n--) p.w.flown.add(role + i); p.w.cur = warFree(r, p) || p.w.cur; }
  }
  const strikeMax = (r, team) => Math.max(1, Math.floor(teamCount(r, team) / 2));
  // штурмовики команды в воздухе: вылетевшие и - бронь - человек на полосе с открытым окном и выбранным штурмовиком (его борт уже стоит, бот его место не займёт)
  const strikeAir = (r, team, except = null) => { let n = 0; for (const p of r.players.values()) if (p !== except && p.team === team && p.alive && (p.w && p.w.open ? !p.bot && p.w.cur && p.w.cur.role === 'strike' : p.role === 'strike')) n++; return n; };
  const slotFree = (r, p, role, i) => !!p.wset && !!p.wset[role][i] && !p.w.flown.has(role + i) && (role !== 'strike' || strikeAir(r, p.team, p) < strikeMax(r, p.team));
  const warFree = (r, p) => { for (const role of ['cover', 'strike']) for (const i of [0, 1]) if (slotFree(r, p, role, i)) return { role, i }; return null; };
  // борт на этот вылет: человек - выбранный в окне (cur), бот - штурмовик, если их в воздухе меньше половины команды (и через раз), иначе прикрытие
  function warArm(r, p) {
    const w = p.w; let c = w.cur;
    if (p.bot) { const st = [0, 1].filter((i) => slotFree(r, p, 'strike', i)), cv = [0, 1].filter((i) => slotFree(r, p, 'cover', i));
      c = st.length && (Math.random() < 0.6 || !cv.length) ? { role: 'strike', i: st[0] } : cv.length ? { role: 'cover', i: cv[0] } : st.length ? { role: 'strike', i: st[0] } : null;
      if (!c) { const any = ['cover', 'strike'].flatMap((role) => [0, 1].filter((i) => p.wset[role][i] && !w.flown.has(role + i)).map((i) => ({ role, i }))); c = any[0] || { role: 'cover', i: 0 }; }
      w.flown.add(c.role + c.i); w.cur = c; }
    const S = p.wset[c.role] && p.wset[c.role][c.i]; if (!S) return;
    p.role = c.role; p.lo = S[1]; p.plane = S[0]; p.modern = false; /* в войне подвеска - без «Современной» */
  }
  const fullLoad = (r, p) => (r.war && p.role ? WR.warLoad(p.plane, p.role, p.lo, p.modern).load : loadOf(p.plane, p.modern));
  const fullAg = (r, p) => (r.war && p.role ? WR.warLoad(p.plane, p.role, p.lo, p.modern).ag : []);
  // новый вылет - всем; подвеска, роль и место в наборе (ag, role, i, lo) - только своей команде (набор противник не видит, Mark 2026-12-06)
  function spawnNow(r, p) {
    const s = spawn(r, p), msg = { t: 'spawn', id: p.id, s: [s.x, s.y, s.z, s.yaw], plane: p.plane, modern: p.modern ? 1 : 0, sorties: p.sorties, air: p.ai ? 1 : 0 };
    if (!r.war) broadcast(r, { ...msg, load: p.load });
    else { const sd = sideOf(p); sendIf(r, (q) => q === sd, { ...msg, load: p.load, ag: p.ag, role: p.role, i: p.w && p.w.cur ? p.w.cur.i : 0, lo: p.lo }); sendIf(r, (q) => q !== sd, msg); }
    pushRoom(r); if (r.war && !p.bot) sendSW(r, p);
  }
  // окно вылета у игрока, за которого летает ИИ (свернул вкладку, пропала связь): выбор за него - текущий борт набора (или первый свободный), «На полосу»
  function warAutoGo(r, p) {
    const w = p.w; if (!w) { spawnNow(r, p); return; }
    const cur = w.cur && slotFree(r, p, w.cur.role, w.cur.i) ? w.cur : warFree(r, p); if (!cur) return; /* штурмовиков в воздухе предел - ждём */
    w.cur = cur; w.flown.add(cur.role + cur.i); w.open = false;
    spawnNow(r, p); J(r, 'sortie', { who: nm(p), role: cur.role, plane: p.plane, lo: p.lo, ai: 1 });
  }
  function sendSW(r, p) {
    const w = p.w; if (!w || p.bot || !r.war) return;
    if (w.open && (!w.cur || !slotFree(r, p, w.cur.role, w.cur.i))) { /* выбранный уже вылетал или штурмовиков предел - первый свободный; стоящий на полосе - с пересозданием борта, иначе «go» пометил бы не тот */
      const was = w.cur; w.cur = warFree(r, p) || w.cur;
      if (p.alive && !p.ai && p.craft && p.st && (p.st[8] & O.F_GROUND) && w.cur !== was && (r.state === 'play' || r.state === 'countdown')) { spawnNow(r, p); return; } }
    send(p, { t: 'sw', set: p.wset, flown: [...w.flown], cur: w.cur, open: w.open ? 1 : 0, wait: p.alive ? 0 : r1(Math.max(0, (p.respawnAt || 0) - r.t)), strikeAir: strikeAir(r, p.team, p), strikeMax: strikeMax(r, p.team), left: p.sorties, total: WR.WAR_SORTIES, out: p.out ? 1 : 0 });
  }
  function warGroundOf(r) {
    const sams = {}, reserve = {};
    for (const sd of GS) {
      const L = [...r.players.values()].filter((p) => sideOf(p) === sd && p.wset && p.wset.sam.length);
      sams[sd] = L.map((p) => ({ key: p.wset.sam[0], owner: p.id }));
      reserve[sd] = L.filter((p) => p.wset.sam[1]).map((p) => ({ key: p.wset.sam[1], after: p.wset.sam[0], owner: p.id }));
    }
    return createGroundCore({ H: r.gH, plan: r.plan, ar: roomAr(r), mode: r.mode, sams, reserve,
      crafts: (sd) => r.sides[GS.indexOf(sd)].filter((o) => !o.dead && !ghostOf(r, o) && !baseOf(r, o)),
      damage: (a, amt, by, from, unit) => { if (r.state === 'play' && r.battle && !a.dead) r.battle.damage(a, amt, by, { pos: from || a.pos, M: { short: by }, sam: true, unit }, null); },
      onEvent: (k, d) => { try { warEvent(r, k, d); } catch (e) { log(`«Авиа бой»: наземная война ${k}: ${e && e.stack || e}`); } } });
  }
  const teamOfSide = (sd) => GS.indexOf(sd);
  // скрытность ЗРК (Mark 2026-12-06): нераскрытый комплекс знает только своя сторона; противнику - gu при первом пуске (или обломки, если
  // уничтожен скрытым), дальше - всё, как своим. foeSaw - противнику уже послан (после переезда комплекс - новый объект, снова скрыт)
  const known = (u) => (sd) => sd === u.side || !!u.foeSaw;
  function revealFoe(r, u, alive = true) {
    if (u.foeSaw) return; u.foeSaw = true;
    const row = WR.packUnit(u); if (alive) row[7] &= ~4; /* уничтоженный скрытым: сначала живой, потом gx - у противника и обломки, и «уничтожен» */
    sendIf(r, (sd) => sd !== u.side, { t: 'gu', u: row });
  }
  function warEvent(r, k, d) {
    const V = WR.v3;
    switch (k) {
      case 'unitAdd': if (d.u.shown) d.u.foeSaw = true; sendIf(r, known(d.u), { t: 'gu', u: WR.packUnit(d.u) }); break;
      case 'unitGone': sendIf(r, known(d.u), { t: 'gg', id: d.u.id }); break;
      case 'samSpare': case 'samReady': sendIf(r, known(d.u), { t: 'gr', id: d.u.id, k: k === 'samSpare' ? 'spare' : 'ready' }); break;
      case 'unitDead': { const p = ownerOf(r, d.owner); revealFoe(r, d.u); broadcast(r, { t: 'gx', id: d.u.id, by: p ? p.id : 0 });
        if (p && p.team !== teamOfSide(d.side) && r.state === 'play') { p.gk = (p.gk || 0) + 1; p.avSam = (p.avSam || 0) + 1; addScore(r, p, WAR_PTS.sam, 'sam'); pushRoom(r); } /* pushRoom - таблица боя */
        J(r, 'sam_dead', { key: d.u.key, side: d.side, owner: nm(r.players.get(d.u.owner)), by: nm(p) }); break; }
      case 'bld': broadcast(r, { t: 'go', id: d.o.id, m: bldMask(d.o) }); break; /* постройки; гибель объекта - отдельным go с d и автором (objDead) */
      case 'objDead': { const p = ownerOf(r, d.owner); broadcast(r, { t: 'go', id: d.o.id, d: 1, m: bldMask(d.o), by: p ? p.id : 0 });
        if (p && p.team !== teamOfSide(d.side) && r.state === 'play') { p.gk = (p.gk || 0) + 1; p.avObj = (p.avObj || 0) + 1; addScore(r, p, d.o.value || 100, 'obj'); pushRoom(r); }
        J(r, 'obj_dead', { obj: d.o.key, side: d.side, by: nm(p) });
        if (r.G && r.G.baseDead(d.side) && r.state === 'play') endMatch(r, 1 - teamOfSide(d.side), 'base'); break; }
      case 'samLaunch': { const m = d.m; revealFoe(r, m.unit); broadcast(r, { t: 'gl', id: m.gid, u: m.unit.id, p: V(m.pos), d: WR.d3(m.dir), v: Math.round(m.speed), tb: r1(m.tb || 0), tg: m.target && m.target.cid > 0 ? m.target.cid : 0 }); break; }
      case 'samEnd': broadcast(r, { t: 'ge', id: d.m.gid, hit: d.hit ? 1 : 0, p: V(d.m.pos) }); break;
      case 'wpnRelease': { const w = d.w; broadcast(r, { t: 'wl', id: w.gid, s: teamOfSide(d.side), k: w.key, p: V(w.pos), d: WR.d3(w.dir), v: Math.round(w.speed), o: w.owner && w.owner.cid > 0 ? w.owner.cid : 0 }); break; }
      case 'wpnEnd': { broadcast(r, { t: 'we', id: d.w.gid, p: V(d.w.pos), i: d.res && d.res.intercepted ? 1 : 0 });
        const op = ownerOf(r, d.w.owner), R = d.res; /* лента стрелка (Mark 2026-12-06: «попадание юнита - сбоку 2 с»): задетые, но целые объекты и ЗРК */
        if (op && R) { const n = [...(R.objects || []).filter((o) => !o.dead).map((o) => o.name), ...(R.units || []).filter((u) => !u.dead).map((u) => u.S.short || u.S.name)].slice(0, 3); if (n.length) send(op, { t: 'ghit', wk: d.w.W.short, n }); }
        break; }
      case 'boom': broadcast(r, { t: 'gb', p: V(d.p), R: r1(d.R), a: d.air ? 1 : 0, k: d.kind || undefined }); break;
    }
  }
  // летящее оружие, которое перехватывают (крылатые, дроны, планирующие бомбы) - «цели» боя самолётов: тень с номером −gid (захват и пуск игрока)
  function warGhosts(r) {
    const M = r.gm, out = [[], []];
    for (const [w, g] of M) if (w.dead) { g.dead = true; M.delete(w); }
    for (const sd of GS) for (const w of r.G.def[sd].wpns) {
      if (!interceptable(w) || !w.gid) continue; let g = M.get(w);
      const team = 1 - teamOfSide(sd); /* летит в сторону sd - оружие другой стороны */
      if (!g) { const n = trIf(w.W.short || w.W.name); g = { mun: w, team, cid: -w.gid, pos: w.pos, vel: new THREE.Vector3(), S: { name: n, short: n, code: '', rcs: w.rcs }, rcs: w.rcs, ir: w.ir, r: 3, hp: 10, dead: false, yaw: 0, pitch: 0, roll: 0, ab: false, speed: 0 }; M.set(w, g); }
      g.vel.copy(w.dir).multiplyScalar(w.speed); g.speed = w.speed; g.yaw = Math.atan2(-w.dir.x, -w.dir.z); g.pitch = Math.asin(Math.max(-1, Math.min(1, w.dir.y)));
      out[team].push(g);
    }
    r.ghosts = out;
  }
  const ghostById = (r, gid) => { if (!r.gm) return null; for (const g of r.gm.values()) if (g.cid === -gid) return g; return null; };
  function munDown(r, g, msl) {
    const w = g.mun; g.dead = true; if (msl) msl.munHit = true; if (w.dead) return;
    w.dead = true; w.intercepted = true;
    broadcast(r, { t: 'we', id: w.gid, i: 1, p: WR.v3(w.pos) }); broadcast(r, { t: 'gb', p: WR.v3(w.pos), R: 8, a: 1 });
    const k = msl && ownerOf(r, msl.owner); if (k && k.team !== g.team && r.state === 'play') { k.gk = (k.gk || 0) + 1; k.avInt = (k.avInt || 0) + 1; addScore(r, k, WAR_PTS.intercept, 'intercept'); pushRoom(r); }
    J(r, 'intercept', { key: w.key, by: nm(k) });
  }
  // снимок: ракеты ЗРК и оружие в полёте; раз в 0,5 с - состояние ЗРК, переезды и СПО (каждому своё), окно вылета тем, у кого оно открыто
  function warSnap(r, msg, dt) {
    const G = [], Wp = [], vel = (d, v) => [r1(d.x * v), r1(d.y * v), r1(d.z * v)];
    for (const sd of GS) {
      for (const m of r.G.def[sd].sams) if (!m.dead && m.gid) G.push([m.gid, ...WR.v3(m.pos), ...vel(m.dir, m.speed), m.target && !m.target.dead && m.target.cid > 0 ? m.target.cid : 0]);
      for (const w of r.G.def[sd].wpns) if (!w.dead && w.gid) Wp.push([w.gid, ...WR.v3(w.pos), ...vel(w.dir, w.speed)]);
    }
    msg.G = G; msg.Wp = Wp;
    if ((r.gwT += dt) < 0.5) return; r.gwT = 0;
    const PK = Object.fromEntries(GS.map((sd) => [sd, { U: WR.packUnitsLive(r.G, sd), MV: WR.packMoving(r.G, sd) }])); /* своей стороне - всё своё, чужой - раскрытое */
    for (const p of humans(r)) {
      if (!p.ws) continue; const o = p.craft, pk = PK[sideOf(p)];
      send(p, { t: 'gw', U: pk.U, MV: pk.MV, rw: o && !o.dead && p.alive ? WR.packRw(r.G, o) : [] }); /* нераскрытый комплекс - только пеленг (avia-war.js packRw) */
      if (p.w && p.w.open) sendSW(r, p);
    }
  }

  // ═════════════ Быстрый поиск ═════════════
  // очередь по режиму; вокруг самого раннего - все с АР самолёта ±1 (до 6 на сторону). Двое и больше - через quickWait с (12 - сразу) «Бой найден»,
  // FOUND_T с на подтверждение. Все подтвердили - комната 6 × 6: стороны - по самолётам, пустые места - боты, все «Готов».
  function queue(c, m) {
    if (c.room || !O.ONLINE_MODES.includes(m.mode)) return;
    const key = String(m.plane || ''), side = has(AVIA_AC, key) ? AVIA_AC[key].side : null, team = O.SIDES.indexOf(side);
    if (team < 0) return send(c, { t: 'err', msg: trIf('Выберите самолёт') });
    const why = planeDeny(c, { mode: m.mode, ar: null }, team, key, !!m.modern); if (why) return send(c, { t: 'err', msg: why });
    unqueue(c);
    const qk = qKey(m.mode, m.war);
    queues[qk].push({ c, t: clock(), plane: key, modern: !!m.modern, ar: avPlaneAr(key), team, set: Array.isArray(m.set) ? m.set : null, war: !!m.war, wset: m.war && m.wset ? m.wset : null }); c.queued = qk;
    send(c, { t: 'queued', mode: m.mode, ar: avPlaneAr(key), war: m.war ? 1 : 0 });
    pushSearch();
  }
  function unqueue(c, why) {
    if (!c.queued) return;
    const q = queues[c.queued], i = q.findIndex((e) => e.c === c); if (i >= 0) q.splice(i, 1);
    const pm = c.match; c.queued = null; c.match = null;
    if (pm && !pm.done) failMatch(pm, c);
    if (why) send(c, { t: 'unqueued', why });
    pushSearch();
  }
  function failMatch(pm, culprit) { // кто-то не подтвердил - остальные подтвердившие остаются в очереди
    pm.done = true;
    for (const c of pm.members) {
      if (c === culprit) continue;
      c.match = null;
      if (!pm.accepted.has(c)) unqueue(c, trIf('Вы не подтвердили бой - поиск остановлен'));
      else send(c, { t: 'queued', mode: pm.mode, war: pm.war ? 1 : 0, again: 1 });
    }
  }
  function tickQueues() {
    const now = clock();
    for (const qk of Object.keys(queues)) {
      const q = queues[qk], free = q.filter((e) => !e.c.match), mode = qk.replace('-w', ''), war = qk.endsWith('-w');
      for (const a of free) {
        const cnt = [0, 0], sel = [];
        for (const e of free) if (Math.abs(e.ar - a.ar) <= 1 && cnt[e.team] < O.QUICK_SIZE) { cnt[e.team]++; sel.push(e); }
        if (sel.length < 2 && now - a.t >= T.quickBots) { startQuick({ mode, key: qk, war, ar: a.ar, members: [a.c], entries: [a], accepted: new Set([a.c]), until: now, done: false }); break; } /* ждёт один дольше минуты - бой с ботами сразу, без «Принять» (как в основной игре) */
        if (sel.length < 2 || !(sel.length >= 2 * O.QUICK_SIZE || now - sel[1].t >= T.quickWait)) continue;
        const pm = { mode, key: qk, war, ar: a.ar, members: sel.map((e) => e.c), entries: sel, accepted: new Set(), until: now + FOUND_T, done: false };
        for (const c of pm.members) { c.match = pm; send(c, { t: 'found', mode, war: war ? 1 : 0, n: sel.length, ar: a.ar, T: FOUND_T }); }
        break;
      }
      for (const e of q.slice()) { const pm = e.c.match; if (pm && !pm.done && now > pm.until) for (const c of pm.members) if (!pm.accepted.has(c)) { unqueue(c, trIf('Вы не подтвердили бой - поиск остановлен')); break; } }
    }
  }
  function accept(c) {
    const pm = c.match; if (!pm || pm.done) return;
    pm.accepted.add(c);
    for (const m of pm.members) send(m, { t: 'accepted', n: pm.accepted.size, of: pm.members.length });
    if (pm.accepted.size < pm.members.length) return;
    startQuick(pm);
  }
  function startQuick(pm) {
    pm.done = true;
    for (const m of pm.members) { const q = queues[pm.key], i = q.findIndex((e) => e.c === m); if (i >= 0) q.splice(i, 1); m.queued = null; m.match = null; }
    const [first, ...rest] = pm.entries;
    const r = createRoom(first.c, pm.mode, O.QUICK_SIZE, first.team, first.plane, first.modern, { ar: pm.ar }, first.set, pm.war, first.wset);
    for (const e of rest) join(e.c, r, e.team, e.plane, e.modern, e.set, e.wset);
    for (const p of r.players.values()) p.ready = true;
    pushSearch(); maybeStart(r);
  }
  const searching = () => ({ arcade: queues.arcade.length, real: queues.real.length, war: { arcade: queues['arcade-w'].length, real: queues['real-w'].length } });
  function pushSearch(force) {
    const s = JSON.stringify({ t: 'search', ...searching() }); if (s === qSent && !force) return; qSent = s;
    for (const c of clients) if (!c.room) try { if (c.ws.readyState === 1) c.ws.send(s); } catch (_) { /* закрылся */ }
  }

  // ═════════════ Сообщения клиента ═════════════
  const teamOf = (m) => (m.side === 'east' || m.side === 0 ? 0 : m.side === 'west' || m.side === 1 ? 1 : null);
  const handlers = {
    async hello(c, m) {
      const who = await auth(m);
      if (!who) { send(c, { t: 'err', msg: trIf('Не удалось подтвердить аккаунт - перезайдите на сайт') }); c.ws.close(); return; }
      if (who.needGame) return send(c, { t: 'err', msg: trIf('Создайте аккаунт игры - новым игрокам прогресс копится только на нём'), need_game: 1 }); // аккаунт сайта без прогресса игры (билет с ng) - как /ad
      c.name = who.name; c.pid = who.pid; c.authed = true; c.adP = adProgress(who.ad);
      const old = who.pid && findAway(who.pid, !!m.resume); // вернулся в идущий бой (обрыв связи): занимает свою прежнюю запись
      if (old) return resume(c, old);
      if (m.resume) send(c, { t: 'noresume' });
      send(c, { t: 'welcome', id: c.id, name: c.name });
      send(c, { t: 'search', ...searching() });
    },
    ping() {},
    create(c, m) {
      if (!O.ONLINE_MODES.includes(m.mode) || !O.SIZES.includes(m.size)) return;
      if (rooms.size >= ROOMS_MAX) return send(c, { t: 'err', msg: trIf('Сервер занят - попробуйте позже') });
      unqueue(c); createRoom(c, m.mode, m.size, teamOf(m), has(AVIA_AC, m.plane) ? m.plane : null, !!m.modern, null, m.set, !!m.war, m.wset || null);
    },
    join(c, m) {
      const r = rooms.get(O.cleanCode(m.code));
      if (!r) return send(c, { t: 'err', msg: trIf('Комнаты с таким кодом нет') });
      if (r.players.get(c.id)) return;
      if (!join(c, r, teamOf(m), has(AVIA_AC, m.plane) ? m.plane : null, !!m.modern, m.set, m.wset || null)) send(c, { t: 'err', msg: trIf('Комната заполнена') }); // и в итогах боя: вернулся из боя «В комнату» - ждёт лобби в ней
    },
    leave(c) { leave(c); },
    side(c, m) { // сторона в лобби: самолёт другой стороны меняется на основной этой
      const r = c.room, t = teamOf(m); if (!r || r.state !== 'lobby' || t === null || t === c.team) return;
      if (teamCount(r, t) >= r.size) return send(c, { t: 'err', msg: trIf('В этой команде нет мест') });
      c.team = t; c.ready = false; if (!O.planeOk(c.plane, O.SIDES[t])) { setPlane(c, defPlane(t), false); c.set = null; }
      if (r.war) c.wset = null; /* набор другой стороны - клиент пришлёт новый (wset) */
      pushRoom(r);
    },
    // набор 2+2+2 в лобби комнаты «Прикрытие + Штурмовка + ПВО» (avia-war.js warSetOf); не подошёл - отказ с причиной
    wset(c, m) {
      const r = c.room; if (!r || !r.war || (r.state !== 'lobby' && r.state !== 'end')) return;
      if (!setWar(c, r, m.wset)) { if (r.state === 'lobby') c.ready = false; send(c, { t: 'deny', what: 'wset', msg: trIf('Набор не подходит: сторона, АР или не куплено («Про»)') }); send(c, roomView(r, c.team)); return; } /* отказ - только deny и вид комнаты самому игроку: рассылка вызвала бы повтор набора клиентом */
      if (r.state === 'lobby') c.ready = false; pushRoom(r);
    },
    // окно вылета: борт набора и его подвеска (до «На полосу»); стоит на полосе - самолёт сразу другой (новый вылет с того же места)
    sortie(c, m) {
      const r = c.room; if (!r || !r.war || !c.w || !c.w.open || !c.wset || (r.state !== 'play' && r.state !== 'countdown')) return;
      const role = m.role === 'strike' ? 'strike' : 'cover', i = m.i | 0, S = c.wset[role] && c.wset[role][i];
      if (!S || !slotFree(r, c, role, i)) { if (S && !c.w.flown.has(role + i)) send(c, { t: 'deny', what: 'sortie', msg: trIf('Этот борт сейчас не может вылететь') }); return sendSW(r, c); } /* вылетал или штурмовиков в воздухе предел */
      if (m.v !== undefined && m.v !== null) { const v = role === 'cover' ? String(m.v) : m.v | 0;
        if (!WR.warLoOk(S[0], role, v, (ids) => realDeny(r.mode, c, ids))) { send(c, { t: 'deny', what: 'sortie', msg: trIf('Эта подвеска не куплена') }); return sendSW(r, c); }
        S[1] = v; }
      c.w.cur = { role, i }; if (!c.alive) c.ai = false; /* выбирает сам (вернулся во вкладку, пока ждал вылета) - «На полосу» за него не жмём (warAutoGo) */
      if (c.alive && !c.ai && (!c.st || (c.st[8] & O.F_GROUND))) spawnNow(r, c); else sendSW(r, c);
    },
    // «На полосу»: выбранный борт вылетает (стоит на полосе - отпускаем тормоза; сбит - новый вылет, когда прошло WAR_RESPAWN_T)
    go(c) {
      const r = c.room; if (!r || !r.war || !c.w || !c.w.open || c.out || (r.state !== 'play' && r.state !== 'countdown')) return;
      const cur = c.w.cur; if (!cur || !slotFree(r, c, cur.role, cur.i)) { send(c, { t: 'deny', what: 'sortie', msg: trIf('Этот борт сейчас не может вылететь') }); return sendSW(r, c); }
      if (!c.alive && (c.respawnAt || 0) - r.t > REPAIR_SLACK) return sendSW(r, c);
      if (c.alive) { // на полосе стоит не выбранный борт - сначала ставим выбранный (flown - именно то, что взлетает); в воздухе окно закрыть нельзя
        const S = c.wset[cur.role][cur.i];
        if (c.role !== cur.role || c.plane !== S[0] || c.lo !== S[1]) {
          if (c.ai || !c.craft || !c.st || !(c.st[8] & O.F_GROUND)) { send(c, { t: 'deny', what: 'sortie', msg: trIf('Борт можно сменить только на полосе') }); return sendSW(r, c); }
          spawnNow(r, c); } }
      c.w.flown.add(cur.role + cur.i); c.w.open = false;
      if (!c.alive) spawnNow(r, c); else sendSW(r, c);
      J(r, 'sortie', { who: nm(c), role: cur.role, plane: c.plane, lo: c.lo });
    },
    // ударное оружие игрока (наземная война): сервер проверяет подвеску и сбрасывает с места игрока; цель - ЗРК (номер) или точка
    ag(c, m) {
      const r = c.room; if (!r || !r.G || r.state !== 'play' || !c.alive || !c.craft || !c.craft.human) return;
      const key = String(m.k || ''), i = Array.isArray(c.ag) ? c.ag.indexOf(key) : -1, deny = (msg) => send(c, { t: 'deny', what: 'ag', k: key, msg });
      if (i < 0 || !AG[key]) return deny(trIf('Этого оружия нет на подвеске'));
      if (c.ghostUntil > r.t) return deny(trIf('«призрак» - пуск нельзя'));
      if (O.validState(m.s)) applyState(r, c, m.s); if (!c.alive || !c.craft) return;
      if (c.w && c.w.open) return deny(trIf('Сначала «На полосу»'));
      if (c.st && (c.st[8] & O.F_GROUND)) return deny(trIf('на земле пуск нельзя'));
      const num = (a) => Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(v)), o = c.craft;
      const aim = num(m.aim) ? new THREE.Vector3(m.aim[0], m.aim[1], m.aim[2]) : null, dir = num(m.dir) ? new THREE.Vector3(m.dir[0], m.dir[1], m.dir[2]).normalize() : null;
      const u = m.tu ? r.G.unitById(m.tu | 0) : null, target = u && !u.dead && u.side !== sideOf(c) ? u : null;
      if (target && !target.shown) return deny(trIf('ТВ: нет цели впереди')); /* чужой ЗРК - целью только после его первого пуска (скрытность) */
      // прицельный контейнер: захват точки (лазерные, ТВ, «воздух-земля») или своя дальность (по координатам, крылатые) - avia-war.js podWhy
      const pw = WR.podWhy(AG[key], o.pos, aim, r.gH || groundAt, key, o.speed || (o.vel && o.vel.length())); if (pw) return send(c, { t: 'deny', what: 'ag', k: key, msg: pw.msg, args: pw.args });
      // дальность сброса от самолёта: до дальности оружия + 20 % (бомбы без дальности - 30 км, баллистические - без предела, у них своя трасса)
      if (aim) { const W = AG[key], lim = W.rmax ? Math.max(W.rmax, WR.agRange(W, key)) * 1.2 : W.kind === 'bomb' ? 30000 : W.kind === 'tbm' ? 1e7 : 30000; if (aim.distanceTo(o.pos) > lim) return deny(trIf('Цель слишком далеко'));
        if (W.kind === 'lgb' || W.kind === 'agm') { o.laserSpot = aim.clone(); o.laserUntil = r.G.now + 60; } } /* подсвет - свой контейнер; прежняя точка не остаётся: новая на каждый пуск, через 60 с гаснет */
      c.ag[i] = null; /* как у клиента (agLoad): место на подвеске пустое - список той же длины (start.ag после перезагрузки, ремонт) */
      r.G.release(o, key, { aim, target, dir });
    },
    // перестановка своего ЗРК (карта): на свободную позицию своей половины; правила - ground-core.js relocWhy
    reloc(c, m) {
      const r = c.room; if (!r || !r.G || r.state !== 'play') return;
      const side = sideOf(c), u = r.G.unitById(m.id | 0), sp = r.G.spots[side][m.spot | 0];
      if (!u || u.owner !== c.id) return send(c, { t: 'deny', what: 'reloc', msg: trIf('Переставить можно только свой ЗРК') });
      const why = r.G.relocate(side, u, sp, true); if (why) return send(c, { t: 'deny', what: 'reloc', msg: why.msg, args: why.args }); /* шаблон и числа - перевод у клиента */
      J(r, 'reloc', { who: nm(c), key: u.key });
    },
    // самолёт и подвеска: в лобби (с ним - звено set) или между вылетами (сбит, вылеты ещё есть) - на следующий вылет любой из звена
    plane(c, m) {
      const r = c.room; if (!r) return;
      const lobby = r.state === 'lobby' || r.state === 'end';
      if (!(lobby || (!r.war && (r.state === 'play' || r.state === 'countdown') && !c.alive && c.sorties > 0))) return send(c, { t: 'deny', what: 'plane', msg: trIf('Самолёт меняется только между вылетами') }); /* набор 2+2+2 - окно вылета (sortie) */
      const why = planeDeny(c, r, c.team, m.key, !!m.modern); if (why) return send(c, { t: 'deny', what: 'plane', msg: why });
      if (!lobby && !inSet(c, m.key)) return send(c, { t: 'deny', what: 'plane', msg: trIf('Этого самолёта нет в вашем звене') });
      setPlane(c, m.key, !!m.modern);
      if (lobby) { c.set = setOf(c, r, c.team, m.set || c.set); if (r.state === 'lobby') c.ready = false; }
      pushRoom(r);
    },
    ready(c, m) { // «Готов» - только с самолётом, который можно взять (в «Про» - купленный)
      const r = c.room; if (!r || r.state !== 'lobby') return;
      const why = m.on && planeDeny(c, r, c.team, c.plane, c.modern); if (why) { c.ready = false; pushRoom(r); return send(c, { t: 'deny', what: 'plane', msg: why }); }
      c.ready = !!m.on; pushRoom(r); maybeStart(r);
    },
    // создатель комнаты: «+ бот» в команду, убрать бота, перевести участника в другую команду; fill - добивать ли пустые места ботами при старте
    bot(c, m) {
      const r = c.room, t = teamOf(m); if (!r || r.host !== c.id || r.state !== 'lobby' || t === null) return;
      if (teamCount(r, t) >= r.size) return send(c, { t: 'err', msg: trIf('В этой команде нет мест') });
      addBot(r, t); pushRoom(r);
    },
    kick(c, m) {
      const r = c.room, b = r && r.players.get(m.id); if (!b || !b.bot || r.host !== c.id || r.state !== 'lobby') return;
      leave(b);
    },
    move(c, m) {
      const r = c.room, p = r && r.players.get(m.id); if (!p || r.host !== c.id || r.state !== 'lobby') return;
      const to = 1 - p.team; if (teamCount(r, to) >= r.size) return send(c, { t: 'err', msg: trIf('В этой команде нет мест') });
      p.team = to; if (!O.planeOk(p.plane, O.SIDES[to])) { setPlane(p, p.bot ? botPlane(r, to) : defPlane(to), false); p.set = null; }
      if (!p.bot) p.ready = false; pushRoom(r);
    },
    fill(c, m) { const r = c.room; if (!r || r.host !== c.id || r.state !== 'lobby') return; r.fill = !!m.on; pushRoom(r); },
    queue(c, m) { queue(c, m); },
    unqueue(c) { unqueue(c, trIf('Поиск отменён')); }, /* ответ «unqueued» обязателен: без него у игрока висел экран поиска (Mark 2026-12-09: «не могу отменить подбор») */
    accept(c) { accept(c); },
    decline(c) { unqueue(c, trIf('Поиск отменён')); },
    st(c, m) {
      const r = c.room; if (!r || (r.state !== 'play' && r.state !== 'countdown') || !c.alive || !O.validState(m.s)) return;
      if (c.ai) { // самолётом правил ИИ, а игрок снова шлёт состояния - отдаём ему самолёт с того места, где он сейчас
        if (!c.youT || clock() - c.youT > 1) { c.youT = clock(); send(c, { t: 'you', ...youOf(c) }); }
        return;
      }
      applyState(r, c, m.s);
    },
    back(c, m) { // клиент поставил свой самолёт по «you» - дальше снова ведёт сам
      const r = c.room; if (!r || !c.ai || m.n !== c.youN) return;
      c.youT = 0; toHuman(r, c);
    },
    lock(c, m) { // захват РЛС игрока (или сброс: target 0); дальше его ведёт сервер той же логикой РЛС
      const r = c.room; if (!r || r.state !== 'play' || !c.alive || !c.craft || !c.craft.human) return;
      const radar = c.craft.radar;
      if (!m.target) { radar.lock = null; return; }
      if (c.ghostUntil > r.t) return send(c, { t: 'lockx', why: 'ghost' });
      if (m.target < 0) { const g = ghostById(r, -m.target); if (!g || g.dead || g.team === c.team) return send(c, { t: 'lockx', why: 'lost' }); radar.lock = g; radar.lostT = 0; return; } /* летящее оружие противника (перехват) */
      const v = r.players.get(m.target);
      if (!v || !v.alive || !v.craft || v.team === c.team || v.ghostUntil > r.t) return send(c, { t: 'lockx', why: 'lost' });
      radar.lock = v.craft; radar.lostT = 0;
    },
    launch(c, m) { // пуск: сервер проверяет подвеску, «призрак», перезарядку и захват, потом ракету ведёт сам
      const r = c.room; if (!r || r.state !== 'play' || !c.alive || !c.craft || !c.craft.human || !r.battle) return;
      const o = c.craft, key = m.key, slot = m.slot | 0, M_ = has(MISSILES, key) && key.startsWith('av_') ? MISSILES[key] : null;
      const deny = (msg, why) => { if (msg) J(r, 'deny', { who: nm(c), key, why, target: m.target ? nm(r.players.get(m.target)) : null }); send(c, { t: 'deny', what: 'launch', msg, slot, why }); };
      if (!M_ || !Array.isArray(c.load) || c.load[slot] !== key) return deny(trIf('РАКЕТЫ НЕТ НА ПОДВЕСКЕ'), 'load');
      if (c.ghostUntil > r.t) return deny(trIf('«призрак» - пуск нельзя'), 'ghost');
      const now = clock(); if (now - o.mslT < LAUNCH_CD) return deny('', 'cd');
      if (O.validState(m.s)) applyState(r, c, m.s); // точка пуска - где игрок был в момент нажатия
      if (!c.alive || !c.craft) return;
      if (r.war && c.w && c.w.open) return deny(trIf('Сначала «На полосу»'), 'window');
      if (c.st && (c.st[8] & O.F_GROUND)) return deny(trIf('на земле пуск нельзя'), 'ground');
      const g = m.target < 0 ? ghostById(r, -m.target) : null, v = m.target > 0 ? r.players.get(m.target) : null;
      const t = g ? (!g.dead && g.team !== c.team ? g : null) : v && v.alive && v.craft && v.team !== c.team && !(v.ghostUntil > r.t) ? v.craft : null;
      if (m.target && !t) return deny(trIf('ЦЕЛЬ ПОТЕРЯНА'), 'target');
      const lure = M_.kind === 'ir' && (m.lure === 'sun' || m.lure === 'flare') ? m.lure : null; // ГСН клиента ушла на солнце или ловушку (Mark 2026-12-03): ракета уйдёт впустую
      if (lure) { if (lure === 'flare' && !t) return deny(trIf('ГСН НЕ ВИДИТ ЦЕЛЬ'), 'none'); }
      else if (M_.kind === 'ir') {
        const w = t && irWhy(M_, t, o.pos, fwdOf(o, new THREE.Vector3()), Math.max(M_.ir.fov, M_.ir.slaved) + IR_SLACK, IR_RANGE_K, IR_ASPECT_SLACK);
        if (w) return deny(trIf('ГСН НЕ ВИДИТ ЦЕЛЬ'), w.why);
        if (!t && !M_.ir.loal) return deny(trIf('ГСН НЕ ВИДИТ ЦЕЛЬ'), 'none');
      } else {
        if (!t) return deny(trIf('нет захвата РЛС'), 'none');
        if (M_.kind === 'sarh' && o.radar.lock !== t) return deny(trIf('нет захвата РЛС'), 'lock');
        if (M_.kind === 'arh' && !(o.radar.lock === t || o.radar.contacts.has(t) || r.battle.radarSees(o, t) === true)) return deny(trIf('нет цели на радаре'), 'radar');
        if (t.pos.distanceTo(o.pos) < M_.rmin) return deny(trIf('слишком близко'), 'rmin');
      }
      c.load[slot] = null; o.mslT = now;
      const mm = r.battle.launchMissile(o, key, lure === 'sun' ? null : t, { i: slot });
      if (lure === 'sun') { mm.lost = true; mm.why = 'sun'; }
      else if (lure === 'flare') { const f = r.battle.cms.findLast((q) => q.type === 'flare' && q.owner === t && q.life > 0); if (f) { mm.decoy = f; mm.why = 'flare'; } else { mm.lost = true; mm.why = 'flare'; } } /* ловушки на сервере нет (рассинхрон) - ракета всё равно ушла мимо */
      if (!c.load.some(Boolean) && c.rearm > 0) c.rearmAt = r.t + T.rearm; // перезарядка в воздухе через 10 с после последней ракеты (как в одиночном бою)
    },
    cm(c, m) { // ЛТЦ / диполи: увод ракет и срыв захватов решает сервер, остальным - событие для картинки
      const r = c.room; if (!r || r.state !== 'play' || !c.alive || !c.craft || !c.craft.human || !r.battle || (m.type !== 'flare' && m.type !== 'chaff')) return;
      r.battle.dropCM(c.craft, m.type);
    },
    // «ремонт готов»: засчитываем, если по состояниям игрок простоял на своей площадке (на земле, без движения) не меньше REPAIR_T
    repair(c) {
      const r = c.room; if (!r || r.state !== 'play' || !c.alive || c.ai || !c.craft) return;
      const deny = (msg, why) => { send(c, { t: 'deny', what: 'repair', msg, why }); J(r, 'deny', { who: nm(c), cmd: 'repair', why }); };
      if (!c.padSince) return deny(trIf('Ремонт - только на своей площадке, на земле и без движения'), 'pad');
      const left = T.repair - REPAIR_SLACK - (r.t - c.padSince);
      if (left > 0) return deny(tr('Ремонт будет готов через {0} с', [Math.ceil(left)]), 'early');
      const saved = c.hp < 99 ? 1 : 0;
      Object.assign(c, { hp: 100, fuel: 1, load: fullLoad(r, c), ag: fullAg(r, c), rearm: O.MODE[r.mode].rearms, rearmAt: 0, padSince: r.t, lastHit: 0, lastHitT: -99 });
      const cm = O.cmOf(AVIA_AC[c.plane].cm, r.mode); c.craft.flares = c.craft.chaff = cm;
      if (saved) { c.saved++; addScore(r, c, O.RULES.saved, 'saved'); }
      send(c, { t: 'repaired', saved, hp: 100, fuel: 1, load: c.load, ag: c.ag, flares: cm, chaff: cm, rearm: c.rearm });
      broadcast(r, { t: 'hp', id: c.id, hp: 100 });
      J(r, 'repair', { who: nm(c), saved });
    },
    self(c, m) { // самолёт потерян у клиента: удар о землю, топливо, вне зоны, сгорел
      const r = c.room; if (!r || r.state !== 'play' || !c.alive || c.ai) return;
      lose(r, c, SELF_WHY[m.why === 'leave' ? 'crash' : m.why] || SELF_WHY.crash);
    },
    // «Покинуть технику» (пауза, Mark 2026-12-06): самолёт уничтожен, вылет засчитан, очков противнику нет (последний попавший не в счёт)
    abandon(c) {
      const r = c.room; if (!r || r.state !== 'play' || !c.alive || c.ai) return;
      J(r, 'abandon', { who: nm(c) }); /* подбитый не уходит от сбития: попадание за последние LAST_HIT_T с - сбитие стрелку (lose → как при аварии) */
      lose(r, c, SELF_WHY.leave);
    },
    // «Нужна помощь» (Mark 2026-12-06, как 'help' основной игры): не чаще раза в HELP_CD с; союзные боты комнаты летят к игроку (battle.callHelp), союзникам - метка
    help(c) {
      const r = c.room; if (!r || r.state !== 'play' || !c.alive || !c.craft) return;
      const now = clock(); if (now - (c.helpT ?? -1e9) < HELP_CD - 0.5) return; c.helpT = now;
      const p = c.craft.pos; if (r.battle && typeof r.battle.callHelp === 'function') r.battle.callHelp(c.team, p.x, p.z, HELP_CD);
      const msg = { t: 'help', id: c.id, name: c.name, p: [Math.round(p.x), Math.round(p.z)] };
      for (const q of r.players.values()) if (q.team === c.team) send(q, msg);
      J(r, 'help', { who: nm(c) });
    },
  };

  // ═════════════ Обрыв связи и возвращение ═════════════
  function findAway(pid, force) {
    for (const r of rooms.values()) for (const p of r.players.values()) if (!p.bot && p.pid === pid && (!p.ws || force) && r.state !== 'lobby') return p;
    return null;
  }
  function resume(c, p) {
    const r = p.room;
    if (p.ws && p.ws !== c.ws) { const old = p.ws; p.ws = null; try { old.close(); } catch (_) { /* уже закрыт */ } }
    clients.delete(c); clients.add(p);
    Object.assign(p, { ws: c.ws, name: c.name, authed: true, awayT: 0, adP: c.adP });
    send(p, { t: 'welcome', id: p.id, name: p.name, resumed: 1 });
    log(`«Авиа бой»: комната ${r.code}: ${p.name} вернулся`);
    J(r, 'resume', { who: nm(p) });
    pushRoom(r);
    if (r.state === 'countdown' || r.state === 'play') {
      if (r.war && !p.alive) p.ai = false; /* сбит, ждёт вылета: борт выбирает сам в окне вылета (иначе warAutoGo выпустил бы его за него) */
      else if (!p.ai) toAI(r, p); // пока клиент не поставил самолёт по «you» - ведёт ИИ
      sendStart(r, p, { t: r.t, score: r.score, you: youOf(p) });
      if (r.G) { send(p, WR.packAll(r.G, bldMask, sideOf(p))); sendSW(r, p); }
      p.youT = clock();
    } else if (r.state === 'end' && p.endMsg) { send(p, p.endMsg); if (p.resMsg) send(p, p.resMsg); } // бой кончился, пока его не было (перезагрузка страницы) - итог и награда
    return p;
  }
  function dropped(c) {
    clients.delete(c);
    unqueue(c);
    const r = c.room;
    if (r && (r.state === 'countdown' || r.state === 'play')) { // в бою место держим RESUME_T, самолёт ведёт ИИ
      c.ws = null; c.awayT = clock();
      J(r, 'disconnect', { who: nm(c) });
      toAI(r, c);
      return;
    }
    if (r && r.state === 'end') { c.ws = null; c.awayT = clock(); pushRoom(r); return; } // итоги: страница боя ушла в меню («В комнату») - место ждёт до лобби (там не вернувшихся убирает tick)
    leave(c);
  }

  // ═════════════ Итоги ═════════════
  // win: 0 - восток, 1 - запад, -1 - ничья; why: 'time' | 'wipe'
  function endMatch(r, win, why) {
    if (r.state !== 'play') return;
    r.state = 'end'; r.endT = T.results; r.battle = null; r.sams = null; r.G = null; r.ghosts = null; r.gm = null;
    if (r.warOff) { r.war = true; r.warOff = false; } /* бой шёл без наземной войны (нет расстановки для пары аэродромов) - комната снова «Смешанные» */
    for (const p of r.players.values()) { p.craft = null; p.alive = false; }
    r.sides = [[], []];
    const players = [...r.players.values()].map((p) => ({ id: p.id, name: p.name, team: p.team, plane: p.plane, k: p.k, d: p.d, hits: p.hits, saved: p.saved, score: p.score, sorties: p.sorties, bot: p.bot ? 1 : 0,
      ...(p.avObj || p.avSam || p.avInt ? { obj: p.avObj || 0, sam: p.avSam || 0, int: p.avInt || 0 } : {}) })); /* «Смешанные»: объекты базы, ЗРК, перехват - те же, что в ev награды */
    const endMsg = { t: 'end', win, why, score: r.score, players, code: r.code, quick: r.quick ? 1 : 0, mode: r.mode };
    for (const p of humans(r)) { p.endMsg = endMsg; p.resMsg = null; } // не на связи в этот момент - получит при возвращении (resume)
    broadcast(r, endMsg);
    pushRoom(r);
    sendResults(r, win).catch((e) => log(`«Авиа бой»: комната ${r.code}: итоги не отправлены: ${e && e.message}`));
    log(`«Авиа бой»: комната ${r.code} итог ${r.score.join(':')} (${why})`);
    J(r, 'end', { win, why, score: r.score, players });
  }
  // итог каждому человеку - подписанный сервером (MP_SECRET), его принимает функция сайта airdef-claim (g: 'avia'): w - 1 победа / 0 ничья / −1 поражение,
  // team 'air' (лётчик), ev - события для опыта и серебра (воздушные победы, минут в бою, победа, ни разу не сбит, лучший в команде - для заданий),
  // rt - части рейтинга (games/airdef/rating.js) только у быстрого боя «Про» (сезон - 8 боёв, sql/040: 1 лучший бой истребителей и 1 «Смешанных» - war 1;
  // своя комната рейтинга не даёт, как в основной игре), ope - соперники-люди, запечатанные (seal в server.js). Нет секрета - token null (разработка)
  async function sendResults(r, win) {
    const all = [...r.players.values()], hm = all.filter((p) => !p.bot).length * 2 > all.length ? 1 : 0, min = Math.round((Date.now() - (r.startedAt || Date.now())) / 6000) / 10;
    for (const p of all) {
      if (p.bot || !p.pid || String(p.pid).startsWith('test-')) continue;
      const w = win < 0 ? 0 : win === p.team ? 1 : -1, mates = all.filter((q) => q.team === p.team), opp = all.filter((q) => q.team !== p.team);
      // «Смешанные» (Mark 2026-12-06): объекты базы, ЗРК и перехваченное оружие другой стороны - avObj / sams / avInt (progress.js battleReward)
      const ev = { akills: p.k, win: w === 1, min, back: p.d === 0, top: p.score > 0 && mates.every((q) => q.score <= p.score) ? 1 : 0, avObj: p.avObj || 0, sams: p.avSam || 0, avInt: p.avInt || 0 };
      const rt = r.quick && r.mode === 'real' ? battleParts({ win: w === 1 ? 1 : w === 0 ? 0.5 : 0, score: p.score, kills: p.k, teamScores: mates.map((q) => q.score), oppHumans: opp.filter((q) => !q.bot).length, oppTotal: opp.length, mode: r.mode, era: 1, multi: true }) : null;
      const ope = await seal(opp.filter((q) => !q.bot && q.pid && !String(q.pid).startsWith('test-')).map((q) => q.pid));
      const token = await sign({ m: `${r.code}-${r.startedAt}`, p: p.pid, g: 'avia', mode: r.mode, ...(r.war ? { war: 1 } : {}), team: 'air', w, k: p.k, d: p.d, s: p.score, pl: p.plane, ar: avPlaneAr(p.plane), q: r.quick ? 1 : 0, hm, ev, ...(rt ? { rt } : {}), ope, exp: Math.floor(Date.now() / 1000) + 3600 });
      if (!token) continue;
      p.resMsg = { t: 'result', token, w, k: p.k, score: p.score, rated: rt ? 1 : 0 };
      if (p.ws) send(p, p.resMsg);
    }
  }

  function tick(dt) {
    const now = clock();
    for (const r of [...rooms.values()]) {
      for (const p of humans(r)) if (!p.ws && p.awayT && now - p.awayT > RESUME_T) { log(`«Авиа бой»: комната ${r.code}: ${p.name} не вернулся`); leave(p); }
      if (!rooms.has(r.code)) continue;
      if (r.state === 'lobby') { if (r.waitMap) maybeStart(r); continue; }
      if (r.state === 'countdown') {
        r.cd -= dt;
        if (r.cd <= 0) { r.state = 'play'; r.t = 0; for (const p of r.players.values()) { p.lastSt = now; if (p.ai && p.alive) p.ghostUntil = T.ghost; } pushRoom(r); }
      } else if (r.state === 'play') {
        r.t += dt;
        for (const p of r.players.values()) {
          if (!p.alive) {
            if (!p.out && p.respawnAt <= r.t) { if (!(r.war && !p.bot)) spawnNow(r, p); else if (!p.ws || (p.ai && r.t - p.respawnAt >= T.autoGo)) warAutoGo(r, p); } /* набор 2+2+2: человек - по «На полосу» (go); без связи - ИИ сразу, свернул вкладку (ai, окна не трогал) - через autoGo */
            continue;
          }
          if (!p.bot && !p.ai && now - p.lastSt > AFK_T) toAI(r, p); // молчит (свернул) - самолёт ведёт ИИ
          if (p.rearmAt && r.t >= p.rearmAt && !p.ai) { p.load = fullLoad(r, p); p.rearm--; p.rearmAt = 0; send(p, { t: 'rearm', load: p.load, left: p.rearm }); }
        }
        if (r.state !== 'play') continue;
        stepBattle(r, dt);
        if (r.state !== 'play') continue;
        const P = [], M = [];
        for (const p of r.players.values()) if (p.st) P.push([p.id, (p.alive ? O.PF_ALIVE : 0) | (p.ai ? O.PF_AI : 0) | (p.ghostUntil > r.t ? O.PF_GHOST : 0), Math.round(p.hp), ...p.st, lockOf(p)]);
        for (const m of r.battle.missiles) if (!m.dead) M.push(O.packMissile(m, m.target && !m.target.dead ? m.target.cid : 0));
        const snapMsg = { t: 'snap', T: Math.round(r.t * 1000) / 1000, S: r.score, P, M };
        if (r.G) warSnap(r, snapMsg, dt);
        broadcast(r, snapMsg);
        if ((r.logT = (r.logT || 0) + dt) >= 5) { // журнал: кто где и в каком состоянии
          r.logT = 0;
          J(r, 'state', { score: r.score, missiles: M.length, P: [...r.players.values()].map((p) => { const o = p.craft, row = { n: p.name, team: p.team, alive: p.alive ? 1 : 0, hp: Math.round(p.hp), ai: p.ai ? 1 : 0,
            bot: p.bot ? 1 : 0, net: p.bot ? null : p.ws ? 1 : 0, sorties: p.sorties, pos: o && !o.dead ? [Math.round(o.pos.x), Math.round(o.pos.y), Math.round(o.pos.z)] : null, v: o && !o.dead ? Math.round(o.speed) : null, jumps: p.jumps || 0 }; p.jumps = 0; return row; }) });
        }
        if (r.t >= T.match) endMatch(r, r.score[0] === r.score[1] ? -1 : r.score[0] > r.score[1] ? 0 : 1, 'time');
      } else if (r.state === 'end') {
        r.endT -= dt;
        if (r.endT <= 0) {
          r.state = 'lobby';
          for (const p of humans(r)) if (!p.ws) leave(p); // не вернувшиеся к концу боя - выбывают
          if (!rooms.has(r.code)) continue;
          for (const p of r.players.values()) { Object.assign(p, { ready: !!p.bot, alive: false, out: false, st: null, ai: !!p.bot, sorties: O.SORTIES, endMsg: null, resMsg: null, w: null, role: null });
            if (r.war) { if (p.bot) p.wset = null; if (p.wset) setPlane(p, p.wset.cover[0][0], p.modern); else if (!O.planeOk(p.plane, sideOf(p))) setPlane(p, p.bot ? botPlane(r, p.team) : defPlane(p.team), false); } } /* в лобби - снова основной самолёт набора */
          pushRoom(r);
        }
      }
    }
  }
  // ошибка шага не должна ронять процесс (в нём же бои /ad): пишем в журнал и идём дальше
  setInterval(() => { try { tick(1 / O.SNAP_HZ); } catch (e) { log(`«Авиа бой»: ошибка шага: ${e && e.stack || e}`); } }, 1000 / O.SNAP_HZ);
  setInterval(() => { try { tickQueues(); } catch (e) { log(`«Авиа бой»: ошибка очереди: ${e && e.stack || e}`); } }, 1000);

  return {
    connect(ws) {
      let c = { id: nextId++, ws, name: '?', room: null, authed: false };
      clients.add(c);
      let rateT = 0, rateN = 0;
      ws.onmessage = async (ev) => {
        const now = clock(); if (now - rateT >= 1) { rateT = now; rateN = 0; }
        if (++rateN > MSG_RATE) { if (rateN > MSG_KILL) try { ws.close(); } catch (_) { /* уже */ } return; }
        if (typeof ev.data !== 'string' || ev.data.length > MSG_MAX) return;
        let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
        if (!m || typeof m.t !== 'string' || !has(handlers, m.t)) return;
        if (!c.authed && m.t !== 'hello') return;
        if (c.ws !== ws) return; // запись уже заняла новая связь
        try { const p = await handlers[m.t](c, m); if (m.t === 'hello' && p && p.ws === ws) c = p; } catch (e) { log('«Авиа бой»: ошибка в ' + m.t + ': ' + (e && e.stack || e)); J(c.room, 'error', { in: m.t, who: nm(c), err: String(e && e.stack || e).slice(0, 1500) }); }
      };
      ws.onclose = () => { if (c.ws === ws) dropped(c); }; // иначе запись уже заняла новая связь (переподключение)
      ws.onerror = () => {};
    },
    stats() { return { online: clients.size, rooms: rooms.size, searching: searching(), map: hState }; },
  };
}
