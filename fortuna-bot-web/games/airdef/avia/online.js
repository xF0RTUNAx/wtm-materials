// «Авиа бой» онлайн: правила, места старта на аэродромах, формат сетевых сообщений - общие для сервера (game-server/avia-rooms.js) и клиента.
// Чистый модуль: без DOM и THREE (числа и массивы), его импортируют Deno-сервер и игра. Решения Mark - AVIA_DESIGN.md §3 и §9,
// протокол - AVIA_DESIGN.md §9 «Протокол». Правила одиночного боя (combat.js RULES, MODE, fuelBurn) повторены здесь числами:
// combat.js - клиентский модуль со сценой, сервер его импортировать не может; меняются - менять в обоих местах.
import { AV_PLANE, avPlaneAr } from './avia-data.js?v=20261209d';
import { SPECS } from '../sim/flight.js?v=20261209d';

export const SNAP_HZ = 20;       // снимков в секунду от сервера и состояний от клиента
export const MATCH_T = 1200;     // бой до 20 минут (Mark 2026-12-01)
export const SORTIES = 3;        // вылетов на игрока - и в «Аркаде», и в «Про» (Mark 2026-12-01)
export const SET_N = 3;          // самолётов в звене игрока на бой: на каждый вылет - любой из них (AVIA_DESIGN.md §1)
export const REPAIR_T = 30;      // стоянка на своей площадке до ремонта, ракет и полного бака, с
export const RESPAWN_T = 20;     // сбит - новый вылет со своего аэродрома через, с (AVIA_DESIGN.md §3)
export const GHOST_T = 15;       // «призрак» после отрыва: нельзя захватывать и пускать, по нему - тоже
export const REARM_T = 10;       // перезарядка в воздухе - через столько после последней ракеты
export const COUNTDOWN_T = 5;    // отсчёт перед боем, с
export const RESULTS_T = 20;     // экран итогов, потом - снова лобби, с
export const SIZES = [1, 2, 3, 4, 5, 6]; // комнаты до 6 × 6
export const QUICK_BOTS_T = 60;  // быстрый поиск: один дольше минуты - бой сразу, остальные места - боты (Mark 2026-12-09, как в «Вылете» и «Обороне»)
export const QUICK_SIZE = 6;     // быстрый бой - 6 × 6, недостающих добивают боты (AVIA_DESIGN.md §2)
export const ONLINE_MODES = ['arcade', 'real'];
export const SIDES = ['east', 'west']; // команда 0 - восток, 1 - запад
export const ZONE = { R: 64000, CEIL: 18000, OUT_T: 30 }; // игровая зона - квадрат ±R от центра карты (world.json play), вне её дольше OUT_T - борт потерян
export const RULES = { kill: 100, hit: 20, saved: 20 };   // очки: сбитие, попадание, вернул подбитый самолёт на свою площадку
// «Аркада» / «Про» - как MODE в combat.js (урон по игроку, мастерство ботов, ловушки, перезарядки в воздухе, метки целей)
export const MODE = {
  arcade: { aiSkill: 0.8, dmgTaken: 0.75, gunHome: 0, cmK: 2.8, rearms: 2, marks: 'all' }, // cmK - только число ЛТЦ/диполей на вылет; Mark 2026-12-04: «в 2 раза больше» (было 1,4 / 1)
  real: { aiSkill: 1, dmgTaken: 1, gunHome: 0, cmK: 2, rearms: 1, marks: 'seen' },
};
export const cmOf = (cm, mode) => Math.round((cm || 0) * 2 * (MODE[mode] || MODE.arcade).cmK); // ловушек (и диполей) на вылет - как у игрока в combat.js

// погода боя и солнце (как PRESETS в weather.js: угол места и азимут, °; в грозу солнца не видно - ранние ИК-ГСН на него не уводятся)
export const WEATHERS = ['clear', 'sunset', 'storm'];
const SUN = { clear: [48, 150, 1], sunset: [2.5, 255, 1], storm: [38, 200, 0] };
export function sunFor(w) {
  const [el, az, vis] = SUN[w] || SUN.clear, e = el * Math.PI / 180, a = az * Math.PI / 180;
  return { dir: [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)], vis: !!vis }; // как atmo.js uSun
}

// топливо - как fuelBurn в combat.js: полный бак на максимале ~22 мин, на форсаже ~7 мин, запас самолёта ±20 %
export function fuelRF(key) { const s = SPECS[key] || SPECS.mig29, f = s.fuel / (s.empty + s.fuel); return Math.min(1.2, Math.max(0.85, f / 0.3)); }
export function fuelBurn(key, thr, ab) { const k = fuelRF(key); return (0.12 + 0.88 * thr * thr) / (22 * 60 * k) + (ab ? 1 / (7 * 60 * k) - 1 / (22 * 60 * k) : 0); }

// ── рельеф и аэродромы (world.json: n, half, airs; height.bin - (h+500)*10 u16) ──
// высота земли по сетке - та же формула, что heightFn в terrain.js (за краем карты - зеркально)
export function heightOf(W, hU16) {
  const n = W.n, st = 2 * W.half / (n - 1), at = (i, j) => hU16[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] / 10 - 500;
  const mir = (v) => { const L = 2 * W.half, q = ((v + W.half) % (2 * L) + 2 * L) % (2 * L); return (q > L ? 2 * L - q : q) - W.half; };
  return (x, z) => { x = mir(x); z = mir(z); const fx = (x + W.half) / st, fz = (z + W.half) / st, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
}
// площадка аэродрома повёрнута по реальной полосе (a): оси площадки lx - вдоль полос, lz - поперёк (как W2 в flora.js и loc в stand.js)
export const siteOf = (W, side) => (W.airs || []).find((a) => a.side === side) || null;
// пара аэродромов по АР (Mark 2026-12-05: «адаптируй карту для каждого АР»): у ранних самолётов дальность ракет и топливо меньше - аэродромы ближе.
// id - world.json airs (tools/avia/world-real.py: реальные полосы Прованса); [запад, восток], расстояние между ними - в комментарии
export const AIR_PAIRS = {
  1: ['lfma', 'lfmq'], // Экс-Ле-Милль - Ле-Кастелле, ~43 км
  2: ['lfml', 'lfmq'], // Марсель-Мариньян - Ле-Кастелле, ~50 км
  3: ['lfmy', 'lfmq'], // Салон-де-Прованс - Ле-Кастелле, ~67 км
  4: ['lfml', 'lftf'], // Мариньян - Кюэр-Пьеррефё, ~76 км
  5: ['lfmy', 'lftf'], // Салон - Кюэр, ~91 км
  6: ['lfmi', 'lftf'], // Истр - Кюэр, ~102 км
};
export const pairOfAr = (ar) => AIR_PAIRS[Math.min(6, Math.max(1, Math.round(ar) || 4))];
// мир боя: в airs - только два аэродрома пары (весь остальной код берёт аэродромы из W.airs по стороне); ids - [запад, восток] или АР.
// Старая карта (airs без id - стенд «world/») - как есть
export function airsFor(W, idsOrAr) {
  const all = W.airsAll || W.airs || []; if (!all.some((a) => a.id)) return all;
  const ids = Array.isArray(idsOrAr) ? idsOrAr : pairOfAr(idsOrAr), out = ids.map((id) => all.find((a) => a.id === id)).filter(Boolean);
  return out.length === 2 ? out : pairOfAr(4).map((id) => all.find((a) => a.id === id)).filter(Boolean);
}
export function worldFor(W, idsOrAr) { return { ...W, airsAll: W.airsAll || W.airs, airs: airsFor(W, idsOrAr) }; }
export function padLocal(s, x, z) { const ca = Math.cos(s.a || 0), sa = Math.sin(s.a || 0), dx = x - s.x, dz = z - s.z; return [dx * ca - dz * sa, dx * sa + dz * ca]; }
export function padWorld(s, lx, lz) { const ca = Math.cos(s.a || 0), sa = Math.sin(s.a || 0); return [s.x + lx * ca + lz * sa, s.z - lx * sa + lz * ca]; }
export function onPad(s, x, z) { const [lx, lz] = padLocal(s, x, z); return Math.abs(lx) < s.w / 2 && Math.abs(lz) < s.d / 2; }
export const padY = (s, lx, lz) => s.h + (s.gx || 0) * lx + (s.gz || 0) * lz; // наклонная плоскость площадки
// земля боя: рельеф, на площадках - их плоскость (как ground в stand.js), море - уровень 0. H нет (сервер ещё не прочёл height.bin) - только площадки
export function groundFn(W, H) {
  return (x, z) => {
    for (const s of W.airs || []) { const [lx, lz] = padLocal(s, x, z); if (Math.abs(lx) < s.w / 2 && Math.abs(lz) < s.d / 2) return Math.max(H ? H(x, z) : 0, padY(s, lx, lz) + 0.15); }
    return Math.max(H ? H(x, z) : 0, 0);
  };
}
// курс по компасу (°, по часовой от севера = -z) из точки a на точку b
const bearing = (ax, az, bx, bz) => (Math.atan2(bx - ax, -(bz - az)) * 180 / Math.PI + 360) % 360;
const angDiff = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
// места старта стороны: исполнительные старты обеих полос (place.runways[].lineup - пара точек поперёк полосы), направление взлёта - то,
// что ближе к курсу на аэродром противника; пары по полосам по очереди, следующая пара - на 150 м дальше вдоль полосы.
// place - av_air_place_{e,w}.json этого аэродрома. Возвращает n мест { x, y, z, hdg, yaw }: y - земля (клиент ставит самолёт на колёса сам),
// hdg - курс по компасу, °, yaw - как у самолёта игры (yaw = -hdg, нос по -z при 0)
export const SLOT_STEP = 150;
export function startSlots(W, place, side, n = SIZES[SIZES.length - 1]) {
  const s = siteOf(W, side), o = siteOf(W, side === 'east' ? 'west' : 'east'); if (!s || !place || !place.runways || !place.runways.length) return [];
  const toFoe = o ? bearing(s.x, s.z, o.x, o.z) : 0, aDeg = (s.a || 0) * 180 / Math.PI;
  const ends = place.runways.map((rw) => {
    const keys = Object.keys(rw.lineup || {}); let best = keys[0];
    for (const k of keys) if (angDiff(rw.heading[k] - aDeg, toFoe) < angDiff(rw.heading[best] - aDeg, toFoe)) best = k;
    return { key: best, pts: rw.lineup[best], hl: rw.heading[best] };
  });
  const out = [];
  for (let j = 0; j < n; j++) {
    const pair = Math.floor(j / 2), e = ends[pair % ends.length], k = Math.floor(pair / ends.length), h = e.hl * Math.PI / 180;
    const [lx0, lz0] = e.pts[j % 2], lx = lx0 + Math.sin(h) * SLOT_STEP * k, lz = lz0 - Math.cos(h) * SLOT_STEP * k; /* курс 90 в осях площадки - вдоль +lx */
    const [x, z] = padWorld(s, lx, lz), hdg = ((e.hl - aDeg) % 360 + 360) % 360;
    out.push({ x: Math.round(x * 10) / 10, y: Math.round(padY(s, lx, lz) * 100) / 100, z: Math.round(z * 10) / 10, hdg: Math.round(hdg * 100) / 100, yaw: -hdg * Math.PI / 180, rw: e.key });
  }
  return out;
}

// ── самолёты ──
// самолёт годится стороне: есть в справочнике режима и у него есть лётная модель (SPECS - её берёт ИИ сервера, если игрок пропал)
export const planeOk = (key, side) => !!(AV_PLANE[key] && AV_PLANE[key].side === side);
export const arOk = (key, ar) => ar === null || ar === undefined || Math.abs(avPlaneAr(key) - ar) <= 1; // подбор по АР ±1

// ── состояние самолёта в сети (массив чисел) ──
// [x, y, z, yaw, pitch, roll, скорость м/с, газ 0…1, флаги, топливо 0…1, корпус 0…100]; флаги: форсаж, шасси выпущено, на земле, тормоз, пожар
export const F_AB = 1, F_GEAR = 2, F_GROUND = 4, F_BRAKE = 8;
// пожар (Mark 2026-12-04, соперники видят огонь листом): горит левый (у однодвигательного - единственный) / правый двигатель, бак - из зон sim/damage.js
// хозяина самолёта; сервер флаги не разбирает (пропускает до 255) - обновлять его не нужно
export const F_FIRE_L = 16, F_FIRE_R = 32, F_FIRE_FUEL = 64;
const fireBits = (c) => { const D = c.dz; if (!c.fire || !D) return 0; if (c.fire === 2) return F_FIRE_FUEL; return (D.eng[0] < 0.3 ? F_FIRE_L : 0) | (D.eng.length > 1 && D.eng[1] < 0.3 ? F_FIRE_R : 0); };
// флаги соперника → зоны для вида пожара (avia/remote.js, plane-damage.js planeFire): twin - у модели сопла по обоим бортам
export function fireOfFlags(fl, twin, out = { dz: { eng: [1, 1], fuel: 1 }, fire: 0 }) {
  const L = !!(fl & F_FIRE_L), R = !!(fl & F_FIRE_R), F = !!(fl & F_FIRE_FUEL), D = out.dz;
  D.eng.length = twin ? 2 : 1; D.eng[0] = L ? 0.2 : 1; if (twin) D.eng[1] = R ? 0.2 : 1; D.fuel = F ? 0.2 : 1;
  out.fire = F ? 2 : L || R ? 1 : 0; return out;
}
export const ST_LEN = 11;
const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
// c - аппарат { pos {x,y,z}, yaw, pitch, roll, speed, thr, ab, gear, ground, brake, fuel, hp }
export function packState(c) {
  return [r1(c.pos.x), r1(c.pos.y), r1(c.pos.z), r3(c.yaw), r3(c.pitch), r3(c.roll), r1(c.speed), r3(c.thr ?? 1),
    (c.ab ? F_AB : 0) | (c.gear ? F_GEAR : 0) | (c.ground ? F_GROUND : 0) | (c.brake ? F_BRAKE : 0) | fireBits(c), r3(c.fuel ?? 1), r1(c.hp ?? 100)];
}
// разумность: числа конечные, в пределах карты и самолёта (скорость до 1200 м/с - выше не летает ни один самолёт игры)
export function validState(s) {
  return Array.isArray(s) && s.length === ST_LEN && s.every((v) => typeof v === 'number' && Number.isFinite(v))
    && Math.abs(s[0]) < 100000 && s[1] > -100 && s[1] < 30000 && Math.abs(s[2]) < 100000 && Math.abs(s[3]) < 1000 && Math.abs(s[4]) <= 1.6 && Math.abs(s[5]) < 7
    && s[6] >= 0 && s[6] < 1200 && s[7] >= 0 && s[7] <= 1 && s[8] >= 0 && s[8] < 256 && (s[8] | 0) === s[8] && s[9] >= 0 && s[9] <= 1 && s[10] >= 0 && s[10] <= 100;
}
// строка игрока в снимке: [id, флаги, корпус, ...состояние (ST_LEN), захват (id цели или 0)]; флаги: жив, ведёт ИИ сервера, «призрак»
export const PF_ALIVE = 1, PF_AI = 2, PF_GHOST = 4;

// ракета в снимке сервера (как в «Летке»): [id, x, y, z, dx, dy, dz, скорость, флаги, цель (id игрока или 0), сближение м/с или null]
export const MF_MOTOR = 1, MF_ACTIVE = 2, MF_LOST = 4;
export function packMissile(m, targetId) {
  const tb = m.t - m.M.drop, motor = tb >= 0 && (tb < m.M.burn || (m.M.sustain && tb < m.M.burn + m.M.sustain.t));
  return [m.id, r1(m.pos.x), r1(m.pos.y), r1(m.pos.z), r3(m.dir.x), r3(m.dir.y), r3(m.dir.z), Math.round(m.speed),
    (motor ? MF_MOTOR : 0) | (m.active ? MF_ACTIVE : 0) | (m.lost || m.decoy ? MF_LOST : 0), targetId, m.closing === undefined ? null : Math.round(m.closing)];
}

// короткий код комнаты: без похожих символов (0/O, 1/I/L)
const CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeCode(rnd = Math.random) { let s = ''; for (let i = 0; i < 4; i++) s += CODE_CH[(rnd() * CODE_CH.length) | 0]; return s; }
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
