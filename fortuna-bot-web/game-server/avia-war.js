// «Авиа бой» онлайн, режим «Прикрытие + Штурмовка + ПВО» (AVIA_DESIGN.md §2): набор 2+2+2 игрока, подвески вылета, упаковка наземной войны для клиента.
// Сам бой наземной войны - games/airdef/avia/ground-core.js (тот же, что в одиночном бою), его ведёт avia-rooms.js (раздел «Наземная война»).
import { AVIA_AC, loadReady } from '../games/airdef/avia/aam.js?v=20261208a';
import { avPlaneAr, AV_STRIKE } from '../games/airdef/avia/avia-data.js?v=20261208a';
import { COVER_KINDS, strikeLoads, sortieLoad, sortieIds, avRoles } from '../games/airdef/avia/strike-data.js?v=20261208a';
import { samsForAr, SIDES, LONG_SAM, planFrom } from '../games/airdef/avia/ground-core.js?v=20261208a';
import { WAR_PLANS } from '../games/airdef/avia/war-plans-data.js?v=20261208a';
import { AV_POD_R, AV_CAP, avRange } from '../games/airdef/avia/ranges.js?v=20261208a';
import { AG } from '../games/airdef/arsenal.js?v=20261208a';
import { SPECS } from '../games/airdef/sim/flight.js?v=20261208a';

export const WAR_SORTIES = 4;   // вылетов: каждый борт набора - один раз
export const WAR_RESPAWN_T = 10; // с после потери до нового вылета (как в одиночном бою)
const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

// план наземной войны пары аэродромов (ids - [запад, восток], как start.air)
export const warPlan = (ids) => planFrom(WAR_PLANS[ids.join('-')] || null);

// набор игрока из лобби: { cover: [[самолёт, 'int'|'sead'|'mixed'], ×2], strike: [[самолёт, № подвески], ×2], sam: [ЗРК, ЗРК] }.
// Свои стороны, АР ±1 от первого борта, роли и подвески - как у меню (strike-data.js), ЗРК - своей стороны и АР; deny(ids) - «Про»: что не куплено (текст) или null.
// Ошибка - null (тогда набор собирает сервер, как боту)
export function warSetOf(w, side, deny = () => null) {
  if (!w || typeof w !== 'object' || !Array.isArray(w.cover) || !Array.isArray(w.strike) || !Array.isArray(w.sam)) return null;
  const out = { cover: [], strike: [], sam: [] }, seen = new Set(), ids = []; /* seen - по самолёту без роли: один не может быть и прикрытием, и штурмовиком */
  for (const role of ['cover', 'strike']) for (const it of w[role].slice(0, 2)) {
    if (!Array.isArray(it)) return null;
    const k = String(it[0]), v = role === 'cover' ? String(it[1]) : it[1] | 0;
    if (!has(AVIA_AC, k) || AVIA_AC[k].side !== side || seen.has(k) || !avRoles(k).includes(role)) return null;
    if (role === 'cover' ? !COVER_KINDS.includes(v) || !loadReady(k) && !loadReady(k, true) : !(v >= 0 && v < strikeLoads(k).length)) return null;
    seen.add(k); out[role].push([k, v]); ids.push(...sortieIds(k, role, v));
  }
  if (out.cover.length !== 2 || out.strike.length !== 2) return null;
  const ar0 = avPlaneAr(out.cover[0][0]);
  if ([...out.cover, ...out.strike].some(([k]) => Math.abs(avPlaneAr(k) - ar0) > 1)) return null;
  const okS = samsForAr(side, ar0); /* ЗРК - по АР первого борта (как в меню, menu.js awFix) */
  for (const k of w.sam.slice(0, 2)) { const s = String(k); if (!okS.includes(s) || out.sam.includes(s)) return null; out.sam.push(s); ids.push('pvo:' + s); }
  if (out.sam.length !== 2 || out.sam.every((k) => LONG_SAM.has(k))) return null;
  if (deny(ids)) return null;
  return out;
}
// одна подвеска набора разрешена? (смена подвески в окне вылета; «Про» - куплено всё её оружие)
export function warLoOk(plane, role, v, deny = () => null) {
  if (role === 'cover' ? !COVER_KINDS.includes(v) : !(v >= 0 && v < strikeLoads(plane).length)) return false;
  return !deny(sortieIds(plane, role, v));
}
// набор, собранный сервером (бот или игрок без своего набора): истребители и штурмовики своей стороны с лётной моделью, АР ±1, ЗРК - два разных.
// deny(ids) - «Про»: что не куплено (текст) или null; такое в набор не берём. Из купленного не собрать - набор из того, что есть (не падает)
export function autoSet(side, ar, rnd = Math.random, deny = () => null) {
  let base = ar; // АР первого борта прикрытия (после его выбора): остальное и ЗРК - от него, как в warSetOf
  const near = (k) => Math.abs(avPlaneAr(k) - base) <= 1 && SPECS[k];
  const own = Object.keys(AVIA_AC).filter((k) => AVIA_AC[k].side === side && SPECS[k]);
  const shuf = (L) => { const c = L.slice(), o = []; while (c.length) o.push(c.splice(Math.floor(rnd() * c.length), 1)[0]); return o; };
  const noRocket = (l) => l.items.every(([a]) => AG[a].kind !== 'rocket');
  const used = new Set(); // один самолёт - одна роль (как warSetOf)
  // прикрытие: самолёт с готовой подвеской и разрешённым видом (случайный из int / mixed / sead)
  const covOf = (k) => (loadReady(k) || loadReady(k, true) ? shuf(COVER_KINDS).find((v) => !deny(sortieIds(k, 'cover', v))) || null : null);
  const cov = [], pushCov = (L, n = 2) => { for (const k of shuf(L)) { if (cov.length >= n) break; if (used.has(k)) continue; const v = covOf(k); if (v) { cov.push([k, v]); used.add(k); } } };
  pushCov(own.filter((k) => near(k) && avRoles(k).includes('cover')), 1); // первый борт по АР боя
  if (cov.length) base = avPlaneAr(cov[0][0]);
  pushCov(own.filter((k) => near(k) && avRoles(k).includes('cover')));
  pushCov(own.filter((k) => avRoles(k).includes('cover'))); // не хватило по АР - любой истребитель стороны
  for (const k of side === 'east' ? ['mig29', 'su27', 'su30'] : ['f16', 'f15', 'f18']) if (cov.length < 2 && !used.has(k) && AVIA_AC[k]) { cov.push([k, 'int']); used.add(k); }
  // штурмовики: сначала без НАР, потом любой ударный самолёт стороны (с НАР), потом из любого АР - чтобы всегда было два
  const stLo = (k, plain) => { const L = strikeLoads(k).map((l, j) => [l, j]).filter(([l, j]) => (!plain || noRocket(l)) && !deny(sortieIds(k, 'strike', j))); return L.length ? L[Math.floor(rnd() * L.length)][1] : null; };
  const stk = [], pushStk = (L, plain) => { for (const k of shuf(L)) { if (stk.length >= 2) break; if (used.has(k)) continue; const j = stLo(k, plain); if (j !== null) { stk.push([k, j]); used.add(k); } } };
  pushStk(own.filter((k) => near(k) && strikeLoads(k).length), true);
  pushStk(own.filter((k) => near(k) && strikeLoads(k).length), false);
  pushStk(own.filter((k) => strikeLoads(k).length), true);
  pushStk(own.filter((k) => strikeLoads(k).length), false);
  // ЗРК: два разных, дальний - не больше одного (как pickSams), только разрешённые
  const pool = shuf(samsForAr(side, base).filter((k) => !deny(['pvo:' + k]))), sam = [];
  for (const k of pool) { if (sam.length >= 2) break; if (LONG_SAM.has(k) && sam.some((q) => LONG_SAM.has(q))) continue; sam.push(k); }
  return { cover: cov, strike: stk, sam };
}
// подвеска вылета: ракеты «воздух-воздух» боя (ключи av_*) и ударное (по одному ключу AG на точку), без «воздух-воздух» у бомбардировщиков
export function warLoad(plane, role, v, modern = false) {
  const L = sortieLoad(plane, role, v, modern);
  return { load: L.aam.map((k) => 'av_' + k), ag: L.ag.flatMap(([k, n]) => Array(n).fill(k)) };
}
// задача штурмовика под ИИ (бот или человек без связи; ground-core.js strikeMission): ag - тот же массив, что подвеска игрока p.ag (не копия):
// сброшенное ИИ становится null и у игрока - вернувшийся (toHuman, you, start, ремонт) не сбросит его второй раз
export const botMission = (plane, ag) => ({ phase: 'in', ag, t: null, cd: 0, alt: AV_STRIKE[plane] ? 3500 : 1500 });

// ── упаковка для клиента (ground.js createGroundMirror) ──
const r1 = (v) => Math.round(v * 10) / 10;
export const unitFlags = (u) => (u.shown ? 1 : 0) | (u.emit ? 2 : 0) | (u.dead ? 4 : 0) | (u.setupT > 0 ? 8 : 0);
export const packUnit = (u) => [u.id, SIDES.indexOf(u.side), u.key, r1(u.pos.x), r1(u.pos.z), Math.round(u.yaw * 1000) / 1000, u.owner || 0, unitFlags(u), u.ammo, u.reserve ?? 0]; /* [9] - запас на перезарядки (Mark 2026-12-06: ограниченный БК) */
// Скрытность ЗРК (Mark 2026-12-06): комплекс противника виден после первого пуска (u.shown). view - сторона получателя: своей - всё своё,
// чужой - только раскрытые (без view - всё). Раскрытие - событием gu (avia-rooms.js warEvent), до него клиент противника комплекса не знает;
// foeSaw - противнику комплекс уже послан (раскрыт пуском или уничтожен скрытым: обломки видны)
const seen = (u, view) => !view || u.side === view || !!u.shown || !!u.foeSaw;
// переезды: [id, ключ, x, z, куда x, куда z, осталось с, хозяин]; противнику (раскрытый ЗРК в пути) - без цели и срока (null, null, null):
// на новой позиции комплекс снова скрыт до первого пуска, у противника он просто пропадает из переездов
export const packMoving = (G, view) => SIDES.map((sd) => G.movingOf(sd).filter((m) => !view || sd === view || m.shown).map((m) => (!view || sd === view
  ? [m.id, m.key, Math.round(m.x), Math.round(m.z), r1(m.to.x), r1(m.to.z), m.left, m.owner || 0] : [m.id, m.key, Math.round(m.x), Math.round(m.z), null, null, null, m.owner || 0])));
export const packUnitsLive = (G, view) => SIDES.flatMap((sd) => G.def[sd].units.filter((u) => !u.dead && seen(u, view)).map((u) => [u.id, u.ammo, unitFlags(u), Math.round((u.lyaw || 0) * 100), Math.round((u.lel || 0) * 100), u.reserve ?? 0]));
// СПО самолёта o (gw.rw): [номер ЗРК, 0 обзор / 1 захват / 2 пуск]; нераскрытый противнику комплекс - ещё пеленг от самолёта (азимут, рад; как
// bearing у клиента: atan2(-dx, -dz)) и код станции для СПО, без координат: предупреждение - как в одиночном бою, место комплекса не выдаём
const RS = { search: 0, track: 1, launch: 2 };
export const packRw = (G, o) => G.rwr(o).map(({ u, state }) => (u.shown || u.foeSaw ? [u.id, RS[state] || 0]
  : [u.id, RS[state] || 0, Math.round(Math.atan2(-(u.pos.x - o.pos.x), -(u.pos.z - o.pos.z)) * 1000) / 1000, u.S.rwr || '']));
export function packAll(G, bldMask, view) {
  return { t: 'gs', U: SIDES.flatMap((sd) => G.def[sd].units.filter((u) => seen(u, view)).map(packUnit)), O: SIDES.flatMap((sd) => G.def[sd].objects.map((o) => [o.id, o.dead ? 1 : 0, o.bld ? bldMask(o) : 0])), MV: packMoving(G, view) };
}
export const v3 = (p) => [r1(p.x), r1(p.y), r1(p.z)];
export const d3 = (d) => [Math.round(d.x * 1000) / 1000, Math.round(d.y * 1000) / 1000, Math.round(d.z * 1000) / 1000];

// ── прицельный контейнер «ТВ» на сервере (как у клиента: avia/combat.js POD_*, agRange, losOk) ──
// лазерным, ТВ-бомбам и ракетам «воздух-земля» нужен захват точки: 1-45 км (захват держится до 54 км), выше 400 м над землёй, точка видна
// по прямой (шаг 120 м по рельефу, последний шаг у цели не проверяем); всем управляемым - своя дальность с этой высоты и скорости
// (avia/ranges.js avRange: таблица полёта, Mark 2026-12-06). Запас +15 % и 500 м - на задержку сети и смену высоты за это время
export const POD_KINDS = new Set(['lgb', 'tvb', 'agm', 'gps', 'cruise']), POD_R = AV_POD_R, POD_H = 400;
// дальность пуска (м): key - ключ AG, h - высота над целью, v - скорость; без них - наибольшая (как прежде W.rmax)
export const agRange = (W, key, h = 1e9, v = 1e9) => (key && (AV_CAP[key] || W.kind === 'cruise') ? avRange(key, W, h, v) : W.rmax || (W.kind === 'gps' ? 28000 : W.kind === 'cruise' ? 120000 : 14000));
export function losOk(H, a, b) {
  const dx = b.x - a.x, dy = b.y + 2 - a.y, dz = b.z - a.z, L = Math.hypot(dx, dz); if (L < 1) return true;
  const n = Math.ceil(L / 120);
  for (let s = 1; s < n - 1; s++) { const t = s / n; if (a.y + dy * t < H(a.x + dx * t, a.z + dz * t)) return false; }
  return true;
}
// отказ сброса { msg, args } (клиент переводит tr(msg, args)) или null; from - место самолёта, aim - точка цели, H(x, z) - земля,
// key - ключ AG, v - скорость самолёта (м/с)
export function podWhy(W, from, aim, H, key, v) {
  if (!W || !POD_KINDS.has(W.kind)) return null;
  if (!aim) return { msg: 'ТВ: нет цели впереди' };
  const d = from.distanceTo(aim), dh = Math.hypot(aim.x - from.x, aim.z - from.z), R = agRange(W, key, from.y - aim.y, v), far = { msg: 'далеко - ближе {0} км', args: [Math.round(R / 1000)] };
  if (W.kind === 'gps' || W.kind === 'cruise') return dh > R * 1.15 + 500 ? far : null; /* дальность - по земле (так считает таблица), захват - по прямой */
  if (d > POD_R[1] * 1.2 + 500) return { msg: 'далеко - ближе {0} км', args: [POD_R[1] / 1000] };
  if (dh > R * 1.15 + 500) return far;
  if (d < POD_R[0] * 0.8) return { msg: 'слишком близко' };
  if (from.y - H(from.x, from.z) < POD_H - 50) return { msg: 'низко - выше {0} м', args: [POD_H] };
  if (!losOk(H, from, aim)) return { msg: 'закрыта рельефом' };
  return null;
}
