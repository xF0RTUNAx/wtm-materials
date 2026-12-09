// «Авиа бой», «Прикрытие + Штурмовка + ПВО» (AVIA_DESIGN.md §2): наземная война без картинки - её считают одиночный бой (ground.js добавляет
// модели, взрывы и следы) и сервер онлайна (game-server/avia-rooms.js). У каждой стороны - свой бой основной игры (sim/strike.js createStrike):
// её ЗРК, постройки её базы и оружие противника, летящее по ним. Самолёты для ЗРК стороны - самолёты другой стороны.
//
// База - 4 объекта-сцены основной игры между своим аэродромом и фронтом; позиции ЗРК (~8 на сторону) - ровные сухие места своей
// половины (cover.bin: луг, поле, кустарник, песок), зона огня не заходит за середину карты (запас 10 %).
// Расстановка по паре аэродромов - заранее (tools/avia/war-plans.js → world-provence/war_plans.json): одна и та же у клиента и сервера.
/* global THREE */
import { createStrike, MODES, predictBomb } from '../sim/strike.js?v=20261209b';
import { AV_GLIDE, AV_CAP, avRange } from './ranges.js?v=20261209b';
import { siteParts, OBJ_HP } from '../city.js?v=20261209b';
import { SAM, AG } from '../arsenal.js?v=20261209b';
import { fwdOf, angleBetween, D2R } from '../../drone/sim/core.js?v=20261209b';
import { tr } from '../i18n.js?v=20261209b';

export const SIDES = ['east', 'west'];
export const other = (s) => (s === 'east' ? 'west' : 'east');
// объекты базы: сцены основной игры (город - «выгоревшие», к летнему Провансу ближе всего)
export const BASE_OBJS = [
  { key: 'radar', site: 'site_radar', name: 'РЛС', hp: OBJ_HP.M, value: 120, r: 320 },
  { key: 'ammo', site: 'site_ammo_city', name: 'Склад боеприпасов', hp: OBJ_HP.M, value: 150, r: 300 },
  { key: 'fuel', site: 'site_fuel_city', name: 'Склад горючего', hp: OBJ_HP.M, value: 150, r: 300 },
  { key: 'park', site: 'site_park_city', name: 'Парк техники', hp: OBJ_HP.M, value: 120, r: 300 },
];
// ЗРК по АР (AVIA_DESIGN.md §2): без пушек и ПЗРК; [с АР, ключ]. Дальние - с АР V, в наборе не больше одного
export const SAM_POOL = {
  east: [[1, 'strela1'], [1, 'strela10'], [1, 'osa'], [3, 'kub'], [3, 's125'], [4, 'tor'], [4, 'tunguska'], [4, 'buk'], [5, 's300'], [5, 'pantsir'], [6, 's400'], [6, 'bukm3'], [6, 'torm2']],
  west: [[1, 'chaparral'], [1, 'roland'], [1, 'rapier'], [3, 'hawk'], [4, 'nasams'], [5, 'patriot'], [5, 'hawk21'], [6, 'pac3'], [6, 'sampt']],
};
export const LONG_SAM = new Set(['s300', 's400', 'patriot', 'pac3', 'sampt']);
export const samsForAr = (side, ar) => SAM_POOL[side].filter(([a, k]) => a <= ar && SAM[k]).map(([, k]) => k);
// набор ЗРК бота / одиночного боя: n разных, дальний - не больше одного
export function pickSams(side, ar, n, rnd = Math.random) {
  const pool = samsForAr(side, ar).slice(), out = [];
  while (out.length < n && pool.length) { const i = Math.floor(rnd() * pool.length), k = pool.splice(i, 1)[0]; if (LONG_SAM.has(k) && out.some((q) => LONG_SAM.has(q))) continue; out.push(k); }
  return out;
}
// очки наземной войны (AVIA_DESIGN.md §2): ЗРК противника, перехват крылатой / дрона / планирующей бомбы, сбитие своим ЗРК - половина сбития его хозяину
export const WAR_PTS = { sam: 60, intercept: 40, ownSam: 50 };
// оружие, которое перехватывают истребители и ЗРК (Mark 2026-12-06): крылатые ракеты, ударные дроны, планирующие бомбы; обычные бомбы - нет
export const interceptable = (w) => !w.dead && (w.W.kind === 'cruise' || !!w.W.uav || (w.W.kind === 'gps' && !!w.W.glide));
// цели ЗРК - шире (Mark 2026-12-06: «да, но нужно ограничить тогда БК для ПВО»): ещё управляемые бомбы (GPS, лазер, ТВ) и ракеты «воздух - земля»
// с ПРР; обычные бомбы и НАР - нет. Боезапас ЗРК - пусковая и SAM_RESERVE полных перезарядок, дальше пусто (sim/strike.js u.reserve)
const SAM_MUN = new Set(['gps', 'lgb', 'tvb', 'agm', 'arm']);
export const samIntercept = (w) => interceptable(w) || (!w.dead && SAM_MUN.has(w.W.kind));
export const SAM_RESERVE = 2;
export const samReserve = (S) => Math.round((S.ammo || 0) * SAM_RESERVE);

// расстановка (без сцены): базы и позиции ЗРК по паре аэродромов airs. H(x, z) - высота земли, coverAt(x, z) - класс покрова (world.json cover)
export function planGround({ H, coverAt, airs, inPlay = () => true }) { // inPlay(x, z) - точка внутри зоны боя (W.play)
  const site = (s) => airs.find((a) => a.side === s);
  const A = site('east'), Bw = site('west'); if (!A || !Bw) return null;
  // середина карты - перпендикуляр к линии аэродромов посередине; расстояние до неё со своей стороны
  const mx = (A.x + Bw.x) / 2, mz = (A.z + Bw.z) / 2, D = Math.hypot(Bw.x - A.x, Bw.z - A.z), ux = (Bw.x - A.x) / D, uz = (Bw.z - A.z) / D;
  const toMid = (side, x, z) => { const s = (x - mx) * ux + (z - mz) * uz; return side === 'east' ? -s : s; }; // > 0 - своя половина
  const BAD = { 0: 80, 1: 80, 7: 80, 8: 80, 9: 80, 4: 20, 5: 20 }; // штраф точки: вода, болото, аэродром, застройка; лес и скалы - меньше (перепад высот важнее: сцена не висит над склоном)
  const nearAir = (x, z, r) => airs.some((a) => Math.hypot(x - a.x, z - a.z) < r);
  // ровное сухое место: перепад высот на площадке 2r × 2r и «плохой» покров - штраф; avoid - [x, z, r] занятые места
  function score(x, z, r) {
    let lo = 1e9, hi = -1e9, bad = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const px = x + i * r / 2, pz = z + j * r / 2, h = H(px, pz); lo = Math.min(lo, h); hi = Math.max(hi, h); bad += BAD[coverAt(px, pz)] || 0; }
    return (hi - lo) * 1.5 + bad + (lo < 1 ? 500 : 0);
  }
  function findSpot(cx, cz, R, r, avoid, side) {
    let best = null, bs = 1e9; const N = 10;
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
      const x = cx + i * R / N, z = cz + j * R / N; if (Math.hypot(x - cx, z - cz) > R || nearAir(x, z, 2500) || toMid(side, x, z) < 3000 || !inPlay(x, z)) continue;
      if (avoid.some(([ax, az, ar_]) => Math.hypot(x - ax, z - az) < ar_ + r)) continue;
      const s = score(x, z, r) + Math.hypot(x - cx, z - cz) / R * 15; if (s < bs) { bs = s; best = [x, z]; }
    }
    return best;
  }
  // ── базы и позиции ЗРК ──
  // Mark 2026-12-06: «разнести объекты на земле на заметное друг от друга расстояние, чтобы была необходимость играть по флангам, грамотно
  // выставлять ПВО». Объекты - по трём направлениям: левый фланг, правый фланг, центр (глубже и ближе к фронту); фланги - в стороны от линии
  // аэродромов на lat (9-18 км), у обеих сторон с одной стороны карты: фланг против фланга. ЗРК - позиции перед каждым объектом, за флангами и в центре
  const bases = {}, spots = {}, lat = Math.min(18000, Math.max(9000, D * 0.28)), px = -uz, pz = ux;
  const SLOT = { radar: [0.17, 0], ammo: [0.3, -1], fuel: [0.3, 1], park: [0.38, 0] }; // [доля пути к противнику, фланг -1 / 0 / 1]
  for (const side of SIDES) {
    const own = site(side), sg = side === 'east' ? 1 : -1, at = (f, l) => [own.x + ux * sg * D * f + px * l * lat, own.z + uz * sg * D * f + pz * l * lat], used = [];
    bases[side] = []; bases[side].anchor = at(0.28, 0);
    for (const b of BASE_OBJS) {
      const [f, l] = SLOT[b.key] || [0.3, 0], c = at(f, l), p = findSpot(c[0], c[1], 4500, b.r, used, side) || findSpot(c[0], c[1], 9000, b.r, used, side); if (!p) continue;
      used.push([p[0], p[1], b.r + 500]); bases[side].push({ ...b, x: p[0], z: p[1], fl: l });
    }
    spots[side] = [];
    const avoidS = used.map(([x, z, r]) => [x, z, r - 200]), put = (c, R = 3500) => { const p = findSpot(c[0], c[1], R, 150, avoidS, side); if (p) { avoidS.push([p[0], p[1], 1500]); spots[side].push({ x: p[0], z: p[1], mid: toMid(side, p[0], p[1]), unit: null }); } };
    for (const b of bases[side]) put([b.x + ux * sg * 2800, b.z + uz * sg * 2800], 2500); // перед объектом
    for (const [f, l] of [[0.2, -1], [0.2, 1], [0.1, 0], [0.45, 0]]) put(at(f, l)); // за флангами, глубоко в центре (дальние), впереди центра
  }
  return { bases, spots, mid: [mx, mz], u: [ux, uz], D, toMid };
}
// план из war_plans.json (числа без функций): toMid - снова функция; объекты базы - с полями BASE_OBJS по ключу
export function planFrom(J) {
  if (!J) return null;
  const [mx, mz] = J.mid, [ux, uz] = J.u, toMid = (side, x, z) => { const s = (x - mx) * ux + (z - mz) * uz; return side === 'east' ? -s : s; };
  const bases = {}, spots = {};
  for (const sd of SIDES) {
    bases[sd] = J.bases[sd].map(([key, x, z]) => ({ ...BASE_OBJS.find((b) => b.key === key), x, z })); bases[sd].anchor = J.anchor ? J.anchor[sd] : null;
    spots[sd] = J.spots[sd].map(([x, z]) => ({ x, z, mid: toMid(sd, x, z), unit: null }));
  }
  return { bases, spots, mid: J.mid, u: J.u, D: J.D, toMid, pads: J.pads || [] };
}
// план → числа для war_plans.json (pads - [x, z, r, R, h0]: площадки, выровненные flattenPlan, высота h0 в метрах)
export function planJSON(PL, pads) {
  const r1 = (v) => Math.round(v * 10) / 10;
  return { mid: PL.mid.map(r1), u: PL.u.map((v) => Math.round(v * 1e6) / 1e6), D: r1(PL.D), anchor: Object.fromEntries(SIDES.map((sd) => [sd, (PL.bases[sd].anchor || []).map(r1)])),
    bases: Object.fromEntries(SIDES.map((sd) => [sd, PL.bases[sd].map((b) => [b.key, r1(b.x), r1(b.z)])])), spots: Object.fromEntries(SIDES.map((sd) => [sd, PL.spots[sd].map((q) => [r1(q.x), r1(q.z)])])), pads };
}
const padList = (PL) => [...SIDES.flatMap((sd) => PL.bases[sd].map((b) => [b.x, b.z, b.r + 60])), ...SIDES.flatMap((sd) => PL.spots[sd].map((q) => [q.x, q.z, 90]))];

// выровнять землю под объектами базы и позициями ЗРК (как площадки аэродромов, до текстур земли): высота - средняя по площадке,
// переход 220 м; покров - луг (без леса и домов: flora.js и houses.js берут его из cover). hU16 - (h + 500) · 10, cU8 - классы (null - не трогать).
// Возвращает площадки [x, z, r, R, h0 (м)] - для сервера (warGround), у которого своя сетка высот не меняется
export function flattenPlan(PL, W, hU16, cU8) {
  const n = W.n, st = 2 * W.half / (n - 1), cell = (v) => Math.round((v + W.half) / st), out = [];
  for (const [x, z, r] of padList(PL)) {
    const R = r + 220, i0 = Math.max(0, cell(x - R)), i1 = Math.min(n - 1, cell(x + R)), j0 = Math.max(0, cell(z - R)), j1 = Math.min(n - 1, cell(z + R));
    let sum = 0, c = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = i * st - W.half - x, dz = j * st - W.half - z; if (Math.max(Math.abs(dx), Math.abs(dz)) <= r) { sum += hU16[j * n + i]; c++; } }
    if (!c) continue; const h0 = sum / c; out.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10, r, R, Math.round((h0 / 10 - 500) * 100) / 100]);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * st - W.half - x, dz = j * st - W.half - z, d = Math.max(Math.abs(dx), Math.abs(dz)), k = j * n + i; if (d > R) continue;
      const t0 = d <= r ? 1 : 1 - (d - r) / (R - r), t = t0 * t0 * (3 - 2 * t0);
      hU16[k] = Math.round(hU16[k] * (1 - t) + h0 * t); if (cU8 && d <= r + 40 && cU8[k] !== 8) cU8[k] = 3;
    }
  }
  return out;
}
// высота земли с выровненными площадками (сервер: сетку высот не трогаем - площадки поверх функции, переход тот же, что у flattenPlan)
export function warGround(H, pads) {
  if (!pads || !pads.length) return H;
  return (x, z) => {
    let h = H(x, z);
    for (const [px, pz, r, R, h0] of pads) {
      const d = Math.max(Math.abs(x - px), Math.abs(z - pz)); if (d > R) continue;
      const t0 = d <= r ? 1 : 1 - (d - r) / (R - r), t = t0 * t0 * (3 - 2 * t0); h = h * (1 - t) + h0 * t;
    }
    return h;
  };
}

// Бой наземной войны. crafts(side) - самолёты стороны (цели ЗРК другой стороны); damage(t, amount, by, from, unit) - урон самолёту
// (unit - ЗРК, чья ракета попала); sams { east: [ключ | { key, owner }], west } - ЗРК в начале боя; reserve - запасные (см. ниже);
// onEvent(kind, data) - 'objDead', 'bld', 'unitDead', 'unitAdd', 'unitGone', 'samLaunch', 'samEnd', 'wpnRelease', 'wpnEnd', 'boom', 'samMove', 'samSpare', 'samReady';
// vis - картинка (ground.js): хуки sim/strike.js fx и unitAdd / unitGone; без него - только расчёт (сервер)
export function createGroundCore({ H, coverAt = null, airs = null, plan = null, crafts, damage, sams = null, reserve = null, ar = 4, mode = 'arcade', rnd = Math.random, onEvent = () => {}, vis = null }) {
  const PL = plan || (coverAt && airs ? planGround({ H, coverAt, airs }) : null); if (!PL) return null;
  const V = vis || {}, call = (k, ...a) => { if (V[k]) V[k](...a); };
  const { bases, toMid } = PL, [mx, mz] = PL.mid, spots = Object.fromEntries(SIDES.map((sd) => [sd, PL.spots[sd].map((q) => ({ ...q, unit: null }))])); /* места - свои у каждого боя */
  // позиция под комплекс: зона огня не за серединой (+10 %); дальние - глубже, ближние - ближе к фронту
  function spotFor(side, key) {
    const R = (SAM[key].rmax || 10000) * 0.9, free = spots[side].filter((s) => !s.unit), ok = free.filter((s) => s.mid >= R);
    const L = ok.length ? ok : free; if (!L.length) return null;
    if (LONG_SAM.has(key)) return L.sort((a, b) => b.mid - a.mid)[0];
    // ближние и средние - туда, где больше объектов без прикрытия (флангов несколько: один комплекс всё не закроет), при равенстве - ближе к фронту
    const r = Math.min(R, 12000), units = def[side] ? def[side].units.filter((u) => !u.dead) : [], bare = bases[side].filter((o) => !units.some((u) => Math.hypot(u.pos.x - o.x, u.pos.z - o.z) < Math.min((u.S.rmax || 10000) * 0.9, 12000)));
    const cov = (s) => bare.filter((o) => Math.hypot(s.x - o.x, s.z - o.z) < r).length;
    return L.sort((a, b) => cov(b) - cov(a) || a.mid - b.mid)[0];
  }

  // ── город для sim/strike.js поверх рельефа «Авиа боя» ──
  const waterAt = (x, z) => { if (!coverAt) return false; const c = coverAt(x, z); return c === 0 || c === 1 || c === 7; };
  function los(ax, ay, az, bx, by, bz, ends = 0) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dz); if (L < 1) return true;
    const ns = Math.ceil(L / 120), skip = Math.ceil(ends / 120);
    for (let s = Math.max(1, skip); s < ns - skip; s++) { const t = s / ns; if (ay + dy * t < H(ax + dx * t, az + dz * t)) return false; }
    return true;
  }
  const cityOf = (objects) => ({ kind: 'avia', groundH: H, topAt: H, los, waterAt, objects });
  const def = {}; let oid = 1, uidN = 1, gseq = 1; /* номера ЗРК, ракет ЗРК и оружия - общие на обе стороны (у каждого боя sim/strike.js свои счётчики) */
  // второй ЗРК (AVIA_DESIGN.md раздел 2): встаёт на свободную позицию через SPARE_T после гибели первого; reserve { east: [...], west: [...] }:
  // ключ - запасной на любую гибель; { key, after, owner } - только после гибели ЗРК after (того же хозяина, если owner задан): набор 2+2+2 - второй ЗРК игрока - после его первого
  const SPARE_T = 20, spare = { east: [...((reserve && reserve.east) || [])], west: [...((reserve && reserve.west) || [])] }, queue = [];
  // цели ЗРК стороны: самолёты другой стороны и летящее в эту сторону оружие, которое перехватывают
  const aircraftFor = (side) => { const a = crafts(other(side)), D = def[side]; if (!D) return a; const m = D.wpns.filter(samIntercept); return m.length ? a.concat(m) : a; };
  for (const side of SIDES) {
    const objects = bases[side].map((b) => ({ id: oid++, key: b.key, name: tr(b.name), x: b.x, z: b.z, hp: b.hp, value: b.value, site: b.site, side, parts: siteParts(b.site, b.x, b.z, H) }));
    const fx = {
      samLaunch(m) { m.unit.shown = true; m.side = side; m.gid = gseq++; onEvent('samLaunch', { side, m }); call('samLaunch', m); },
      samTrail(m) { call('samTrail', m); },
      samStage(m) { call('samStage', m); },
      samEnd(m, hit) { onEvent('samEnd', { side, m, hit }); call('samEnd', m, hit); }, /* взрыв и его 'boom' даёт fx.explosion в sim/strike.js (samDetonate, перехват) - здесь второго нет */
      wpnRelease(w) { w.side = side; w.gid = gseq++; onEvent('wpnRelease', { side, w }); call('wpnRelease', w); },
      wpnTrail(w) { call('wpnTrail', w); },
      wpnEnd(w, res) { onEvent('wpnEnd', { side, w, res }); call('wpnEnd', w, res); },
      explosion(p, R, kind) { call('explosion', p, R, kind); onEvent('boom', { p, R, air: kind === 'air', kind }); },
      objectHit() {},
      objectDestroyed(o, by, owner) { call('objectDestroyed', o); onEvent('objDead', { side, o, owner }); },
      bldDestroyed(o, b) { call('bldDestroyed', o, b); onEvent('bld', { side, o, b }); },
      unitHit() {},
      unitDestroyed(u, by, owner) {
        const sp = spare[side], j = sp.findIndex((q) => typeof q === 'string' || (q.after === u.key && (!q.owner || q.owner === u.owner)));
        if (j >= 0) { const q = sp.splice(j, 1)[0]; queue.push({ side, key: typeof q === 'string' ? q : q.key, owner: typeof q === 'string' ? null : q.owner || null, t: SPARE_T }); }
        call('unitDestroyed', u); onEvent('unitDead', { side, u, owner });
      },
    };
    def[side] = createStrike({ glide: AV_GLIDE, city: cityOf(objects), mode: () => MODES[mode] || MODES.arcade, aircraft: () => aircraftFor(side), game: 'air',
      hurt: (a, dmg, by, from, unit) => damage(a, dmg, by, from, unit || null), laserSpot: (a) => (a.dead ? (a.laserSpot = null) : (a.laserUntil === undefined || a.laserUntil > now ? a.laserSpot : null) || null), /* сбит - подсвета нет: лазерные теряют пятно (Mark 2026-12-06: «Да, отключать») */ /* laserUntil - сервер онлайна: подсвет гаснет через 60 с после последнего пуска */ night: 0, rnd, fx });
  }
  // ЗРК: на свободную позицию (лицом к середине карты); owner - хозяин (игрок онлайна), id - номер с сервера (зеркало)
  // init - поля до события unitAdd (переезд: скрыт, без боезапаса, ждёт развёртывания - сервер шлёт unitAdd уже с ними)
  function place(side, key, s, owner = null, id = 0, init = null) {
    const yaw = Math.atan2(-(mx - s.x), -(mz - s.z));
    const u = def[side].addUnit(key, s.x, s.z, { yaw, id: id || uidN++ }); if (id >= uidN) uidN = id + 1; u.side = side; u.spot = s; u.owner = owner; s.unit = u;
    u.reserve = samReserve(u.S); /* запас на перезарядки (переезд - init.reserve) */
    if (init) Object.assign(u, init);
    call('unitAdd', u); onEvent('unitAdd', { side, u }); return u;
  }
  function deploy(side, key, owner = null) { const s = spotFor(side, key); return s ? place(side, key, s, owner) : null; }
  if (sams) for (const side of SIDES) for (const q of sams[side] || []) deploy(side, typeof q === 'string' ? q : q.key, typeof q === 'string' ? null : q.owner ?? null);

  // ── перестановка ЗРК (AVIA_DESIGN.md раздел 2, Mark 2026-12-06: «время от времени переставлять, но не так, чтобы подставить его резко под
  // вражеские самолёты»): раз в 3 мин (от начала прошлой); в пути 1 мин + 30 с на 5 км (на карте - «в пути», не стреляет и не уязвим),
  // затем 45 с развёртывания без стрельбы; нельзя на позицию, в зоне которой (по горизонту) сейчас вражеский самолёт; нельзя сниматься,
  // если 20 с назад вёл цель или по нему летит оружие. После переезда снова скрыт до первого пуска.
  const RELOC = { cd: 180, base: 60, per5k: 30, setup: 45, busy: 20 };
  let now = 0; const moving = { east: [], west: [] }; let mvId = 1;
  // причина отказа: строка (tr на месте) или, при raw, { msg, args } - шаблон и числа отдельно (сервер шлёт так, клиент переводит у себя)
  function relocWhy(side, u, s, raw = false) {
    const no = (msg, args) => (raw ? { msg, args } : tr(msg, args));
    if (!u || u.dead || u.side !== side) return no('Комплекс не найден');
    if (u.setupT > 0) return no('Комплекс ещё развёртывается');
    if (u.relocAt && now - u.relocAt < RELOC.cd) return no('Перестановка через {0} с', [Math.ceil(RELOC.cd - (now - u.relocAt))]);
    if (u.track || (u.trkAt && now - u.trkAt < RELOC.busy)) return no('Комплекс ведёт цель - сниматься нельзя');
    if (def[side].wpns.some((w) => !w.dead && (w.target === u || (w.aim && Math.hypot(w.aim.x - u.pos.x, w.aim.z - u.pos.z) < 300)))) return no('По комплексу летит оружие - сниматься нельзя');
    if (!s || s.unit || spots[side].indexOf(s) < 0) return no('Позиция занята');
    const R = SAM[u.key].rmax || 10000;
    if (s.mid < R * 0.9) return no('Зона огня зашла бы за середину карты');
    if (crafts(other(side)).some((a) => !a.dead && Math.hypot(a.pos.x - s.x, a.pos.z - s.z) < R)) return no('В зоне позиции - самолёт противника');
    return null;
  }
  function relocate(side, u, s, raw = false) {
    const why = relocWhy(side, u, s, raw); if (why) return why;
    const d = Math.hypot(s.x - u.pos.x, s.z - u.pos.z), T = RELOC.base + RELOC.per5k * d / 5000;
    u.spot.unit = null; s.unit = 'moving'; u.gone = true; def[side].removeUnit(u); call('unitGone', u); onEvent('unitGone', { side, u });
    // снялся пустым (идёт перезарядка reloadT) - на новой позиции перезаряжен из запаса: переезд дольше перезарядки, а sim/strike.js начинает её только после пуска;
    // запаса нет - приедет пустым
    let ammo = u.ammo, reserve = u.reserve ?? samReserve(u.S); if (ammo <= 0) { ammo = Math.min(u.S.ammo, reserve); reserve -= ammo; }
    const m = { id: mvId++, key: u.key, uid: u.id, owner: u.owner, hp: u.hp, ammo, reserve, shown: !!u.shown, from: { x: u.pos.x, z: u.pos.z }, to: s, T, t: 0, relocAt: now, name: tr(u.S.short || u.S.name) };
    moving[side].push(m); onEvent('samMove', { side, key: u.key, T, m }); return null;
  }
  function stepMoving(dt) {
    now += dt;
    for (let i = queue.length - 1; i >= 0; i--) { const q = queue[i]; if ((q.t -= dt) > 0) continue; queue.splice(i, 1); const u = deploy(q.side, q.key, q.owner); if (u) onEvent('samSpare', { side: q.side, u }); }
    for (const side of SIDES) {
      for (const u of def[side].units) { if (u.track) u.trkAt = now; if (u.setupT > 0 && (u.setupT -= dt) <= 0) { u.ammo = u.ammoKeep; u.setupT = 0; onEvent('samReady', { side, u }); } }
      const L = moving[side];
      for (let i = L.length - 1; i >= 0; i--) { const m = L[i]; if ((m.t += dt) < m.T) continue; L.splice(i, 1);
        place(side, m.key, m.to, m.owner, m.uid, { hp: m.hp, relocAt: m.relocAt, shown: false, ammoKeep: m.ammo, reserve: m.reserve, ammo: 0, setupT: RELOC.setup }); }
    }
  }
  const movingOf = (side) => moving[side].map((m) => { const k = Math.min(1, m.t / m.T); return { x: m.from.x + (m.to.x - m.from.x) * k, z: m.from.z + (m.to.z - m.from.z) * k, to: m.to, left: Math.ceil(m.T - m.t), name: m.name, key: m.key, owner: m.owner, id: m.id, shown: m.shown }; });

  function step(dt) { stepMoving(dt); for (const side of SIDES) def[side].step(dt); }
  // ── для игрока и ботов ──
  const sideOfCraft = (a) => a.side || (a.team === 0 ? 'east' : 'west');
  function release(a, key, opts) { const foe = other(sideOfCraft(a)); return def[foe].release(a, key, opts); } // оружие летит в бой стороны-цели
  // цели стороны side: живые объекты базы и комплексы; arm - только излучающие
  function targets(side, arm = false) {
    const out = [];
    if (!arm) for (const o of def[side].objects) if (!o.dead) out.push({ kind: 'obj', o, pos: new THREE.Vector3(o.x, H(o.x, o.z) + 4, o.z), name: o.name });
    for (const u of def[side].units) if (!u.dead && (!arm || u.emit)) out.push({ kind: 'sam', u, pos: u.pos, name: tr(u.S.short || u.S.name) });
    return out;
  }
  const city = { east: cityOf(def.east.objects), west: cityOf(def.west.objects) };
  const bombPoint = (a, W, out) => predictBomb(city[other(sideOfCraft(a))], W, a.pos, a.vel, null, out);
  // СПО: облучение самолёта a комплексами другой стороны; датчик пуска (ИК)
  const rwr = (a) => def[other(sideOfCraft(a))].rwr(a), mws = (a) => def[other(sideOfCraft(a))].mws(a);
  const baseDead = (side) => def[side].objects.length > 0 && def[side].objects.every((o) => o.dead); // база уничтожена - победа другой стороны
  const unitById = (id) => { for (const sd of SIDES) { const u = def[sd].units.find((q) => q.id === id); if (u) return u; } return null; };
  // хозяин сменился (онлайн: человек занял место бота в идущем бою): его ЗРК, переезды, запасной и очередь на развёртывание - новому
  function reown(from, to) {
    for (const sd of SIDES) { for (const u of def[sd].units) if (!u.dead && u.owner === from) u.owner = to; for (const m of moving[sd]) if (m.owner === from) m.owner = to;
      for (const q of spare[sd]) if (typeof q === 'object' && q.owner === from) q.owner = to; }
    for (const q of queue) if (q.owner === from) q.owner = to;
  }
  return { def, bases, spots, plan: PL, deploy, place, relocate, relocWhy, movingOf, step, tick: step, release, targets, bombPoint, rwr, mws, toMid, city, baseDead, unitById, reown, get now() { return now; } };
}

// штурмовик-бот (одиночный бой и сервер): к цели на высоте задачи; бомбы - по точке падения (CCIP), управляемое - с дальности 0,8 от предельной
// при цели под носом, крылатые - сразу с 60 км; всё сбросил - домой (battle.js: ракет нет - e.home). Зовёт battle.js ctx.mission 4 раза в секунду.
// e.mission { phase 'in' | 'out', ag [ключи AG], t (цель), cd, alt, outT }; ground(x, z) - высота земли.
// Раскрытые ЗРК противника (после их первого пуска - как у игрока; скрытых бот не знает): путь до цели режет зону - обход по касательной
// (если цель не внутри зоны); рядом дальний ЗРК (потолок выше 6 км) - подход на малой высоте за рельефом и «горка» перед сбросом, только
// ближние - выше их потолка. После последнего сброса - 20 с уход от цели (на малой, если рядом ЗРК), потом - как истребитель / домой
const MT = new THREE.Vector3(), MB = new THREE.Vector3(), MV = new THREE.Vector3();
const LOW = 280, POP = 1600; // м над землёй: подход на малой и высота сброса после «горки»
const samR = (u) => (SAM[u.key] && SAM[u.key].rmax) || 10000;
export function strikeMission(G, e, ground, rnd = Math.random) {
  const M = e.mission; if (!G || !M) return false;
  const foeS = (e.side || (e.team === 0 ? 'east' : 'west')) === 'east' ? 'west' : 'east';
  const known = (G.def && G.def[foeS] ? G.def[foeS].units : []).filter((u) => !u.dead && !u.gone && u.shown);
  if (M.phase === 'out') { // уход после сброса
    if (!(M.outT > 0) || !M.from) return false;
    M.outT -= 0.25; MT.copy(e.pos).sub(M.from); const hd = Math.hypot(MT.x, MT.z) || 1, g = ground(e.pos.x, e.pos.z);
    const low = known.some((u) => Math.hypot(u.pos.x - e.pos.x, u.pos.z - e.pos.z) < samR(u) * 1.4);
    e.want.set(MT.x / hd, Math.max(-0.25, Math.min(0.15, (g + (low ? LOW : M.alt) - e.pos.y) / 3000)), MT.z / hd); e.wantAB = true; e.lowFly = low; e.stt = false; e.state = 'egress';
    return true;
  }
  if (M.phase !== 'in') return false;
  const k = M.ag.find((x) => x); if (!k) { M.phase = 'out'; return false; }
  const W = AG[k], gone = (t) => !t || (t.u ? t.u.dead || t.u.gone : t.o.dead);
  const tg = (arm) => G.targets(foeS, arm).filter((t) => t.kind === 'obj' || t.u.shown); /* чужой ЗРК - целью после его первого пуска (как у игрока: сервер отказывает) */
  if (gone(M.t)) { let L = tg(W.kind === 'arm'); if (!L.length) L = tg(false); M.t = L.length ? L[Math.floor(rnd() * L.length)] : null; if (!M.t) { M.phase = 'out'; return false; } }
  const tp = M.t.pos; MT.copy(tp).sub(e.pos); const hd = Math.hypot(MT.x, MT.z) || 1, g = ground(e.pos.x, e.pos.z);
  // ── ЗРК на пути: обход, малая высота или выше потолка ──
  let wx = tp.x, wz = tp.z, low = false, over = 0; const cruise = W.kind === 'cruise', R = cruise ? 60000 : AV_CAP[k] ? avRange(k, W, Math.max(e.pos.y - tp.y, 400), e.speed || 250) * 0.85 : Math.min(W.rmax || 14000, 20000) * 0.8; /* управляемое - дальность с высоты сброса (avia/ranges.js), как у игрока */
  if (!cruise) for (const u of known) {
    if (M.t.u === u) continue;
    const Ru = samR(u), ux = u.pos.x - e.pos.x, uz = u.pos.z - e.pos.z, s = Math.max(0, Math.min(hd, (ux * MT.x + uz * MT.z) / hd)); // ближайшая к ЗРК точка пути
    const cx = e.pos.x + MT.x / hd * s - u.pos.x, cz = e.pos.z + MT.z / hd * s - u.pos.z, dc = Math.hypot(cx, cz), du = Math.hypot(ux, uz);
    const tIn = Math.hypot(tp.x - u.pos.x, tp.z - u.pos.z) < Ru, near = dc < Ru * 1.3 || du < Ru * 1.3;
    if (!near) continue;
    if ((SAM[u.key].hmax || 10000) > 6000) low = true; else over = Math.max(over, Math.min(7000, (SAM[u.key].hmax || 3000) + 700));
    if (!tIn && du > Ru * 0.9 && dc < Ru + 1500 && s > 0) { // путь режет зону - точка сбоку на касательной (с той стороны, где уже идём)
      const n = dc > 1 ? 1 / dc : 0, px = dc > 1 ? cx * n : -MT.z / hd, pz = dc > 1 ? cz * n : MT.x / hd;
      wx = u.pos.x + px * (Ru + 2500); wz = u.pos.z + pz * (Ru + 2500);
    }
  }
  if (wx !== tp.x || wz !== tp.z) { MV.set(wx - e.pos.x, 0, wz - e.pos.z); const l = Math.hypot(MV.x, MV.z) || 1; e.want.set(MV.x / l, 0, MV.z / l); }
  else e.want.set(MT.x / hd, 0, MT.z / hd);
  // «горка» на малой: бомбы - за 9 км, управляемое - за 4 км до дальности пуска; поднимаемся на высоту сброса
  const pop = low && !cruise && hd < (W.kind === 'bomb' ? 9000 : R + 4000);
  const alt = pop ? Math.max(g, tp.y) + POP : low ? g + LOW : Math.max(Math.max(g, tp.y) + M.alt, over ? g + over : 0);
  e.want.y = Math.max(-0.2, Math.min(pop ? 0.45 : 0.2, (alt - e.pos.y) / (pop ? 1500 : 4000))); e.want.normalize();
  e.wantAB = pop || low; e.lowFly = low && !pop; e.stt = false; e.state = 'strike';
  if ((M.cd -= 0.25) > 0) return true;
  let go = false, opts = {};
  if (W.kind === 'bomb') { const r = G.bombPoint(e, W, MB); go = r > 0 && Math.hypot(MB.x - tp.x, MB.z - tp.z) < 150; }
  else { fwdOf(e, MV); go = hd < R && (cruise || angleBetween(MV, MT) < 25 * D2R) && (!low || e.pos.y - g > 400); opts = { aim: tp.clone(), target: M.t.u || null }; if (W.kind === 'lgb' || W.kind === 'agm') e.laserSpot = tp.clone(); }
  if (go) { G.release(e, k, opts); M.ag[M.ag.indexOf(k)] = null; M.cd = W.kind === 'bomb' ? 0.25 : 1.5; if (!M.ag.some(Boolean)) { M.phase = 'out'; M.outT = 20; M.from = tp.clone(); } }
  return true;
}
// ракета ЗРК наземной войны, летящая в самолёт e (ближайшая), - для ухода ботов (battle.js ctx.threat): ext - вид ГСН ('ir' | 'rad'), extD - до неё, м
export function samThreat(G, e) {
  const D = G && G.def && G.def[(e.side || (e.team === 0 ? 'east' : 'west')) === 'east' ? 'west' : 'east']; if (!D) return null;
  let best = null, bd = 1e9;
  for (const m of D.sams) { if (m.dead || m.lost || m.decoy || m.target !== e) continue; const d = m.pos.distanceTo(e.pos); if (d < bd) { bd = d; best = m; } }
  if (best) { best.ext = best.S.type === 'ir' ? 'ir' : 'rad'; best.extD = bd; }
  return best;
}
