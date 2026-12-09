// Задания и расстановка ПВО: общие для вылета (ИИ-ПВО против игрока), фона меню и обучения.
import { CITY, KIND, riverX, siteKeep } from './city.js?v=20261209c';
import { SAM, DEFENSE, SAM_COST } from './arsenal.js?v=20261209c';
import { samClass } from './sim/online.js?v=20261209c';
// «Речной узел»: вода рядом - в радиусе r (4 точки и центр)
// «Речной узел»: дом рядом - по контурам IGN (buildingAt, повёрнутые коробки) в радиусе r: сетка высот city.bldAt тонкий дом пропускает - техника вставала в стену
const nearBld = (city, x, z, r) => buildingAt(city, x, z) >= 0 || buildingAt(city, x + r, z) >= 0 || buildingAt(city, x - r, z) >= 0 || buildingAt(city, x, z + r) >= 0 || buildingAt(city, x, z - r) >= 0 || buildingAt(city, x + r * 0.7, z + r * 0.7) >= 0 || buildingAt(city, x - r * 0.7, z - r * 0.7) >= 0 || buildingAt(city, x + r * 0.7, z - r * 0.7) >= 0 || buildingAt(city, x - r * 0.7, z + r * 0.7) >= 0;
const nearWet = (city, x, z, r) => city.waterAt(x, z) || city.waterAt(x + r, z) || city.waterAt(x - r, z) || city.waterAt(x, z + r) || city.waterAt(x, z - r);

// без резкого перегиба рельефа: земля нарисована сеткой треугольников (клетка 50-80 м), на гребне или в ложбине она расходится с точной
// высотой карты на метры (на «Северном рубеже» - до 33 м: машина висела в воздухе или стояла под землёй, ракеты - из воздуха). Центр против
// среднего по кресту ±40 м - оценка этого расхождения; сервер и клиент считают одинаково (без сетки)
function flatish(city, x, z) {
  const h = city.groundH, c = h(x, z);
  for (const r of [25, 50, 80]) { const m = (h(x + r, z) + h(x - r, z) + h(x, z + r) + h(x, z - r) + h(x + r, z + r) + h(x - r, z - r) + h(x + r, z - r) + h(x - r, z + r)) / 8; if (Math.abs(c - m) > 0.12 * r / 25) return false; }
  return true;
}
// свободное место на земле: без зданий рядом и не в реке (в горах - не на крутом склоне). strict - для авторасстановки (spotNear, уроки):
// ещё и без перегиба рельефа и дальше от реки; ручную расстановку (оборона, сервер) не ужесточаем - машину и так сажает на сетку земли seat()
export function freeGround(city, x, z, r = 9, strict = false) {
  for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (city.bldAt(x + dx, z + dz) > 0) return false;
  if (city.objects && siteKeep(city, x, z, r)) return false; // объект-сцена: не в водоём, не на рельсы и не в башню (city.js SITES keep)
  if (Math.abs(x) >= CITY.HALF - 1200 || Math.abs(z) >= CITY.HALF - 1200) return false;
  if (city.kind === 'winter') return city.slopeAt(x, z) <= 0.32 && (!strict || flatish(city, x, z)); // горы: не на крутом склоне (лёд - можно)
  if (city.kind === 'autumn') return city.slopeAt(x, z) <= 0.32 && !city.waterAt(x, z) && (!strict || flatish(city, x, z)); // холмы: не на круче и не в болото
  if (city.kind === 'river') return city.slopeAt(x, z) <= 0.32 && !nearWet(city, x, z, strict ? 50 : 15) && !nearBld(city, x, z, r) && (!strict || flatish(city, x, z)); // реальная земля: не у воды, не на круче
  return Math.abs(x - riverX(z)) > CITY.RIVER_W / 2 + (strict ? 50 : 15) && (!strict || flatish(city, x, z)); // берег спускается к воде до +35 м от уреза (city.js groundH), машине нужно ещё ~10 м: на откосе висела над рекой
}
// крыша, на которую можно поставить ПЗРК (не стеклянная башня, не частный дом, не выше 90 м)
export function roofOk(city, i) { const B = city.B; return B.h[i] >= 12 && B.h[i] <= 90 && B.y0[i] === 0 && B.k[i] !== KIND.GLASS && B.k[i] !== KIND.HOUSE; }
// «Речной узел»: 272 тыс. повёрнутых коробок (B.r) - перебор всех на каждый вызов не годится. Сетка 100 м (CSR: старт ячейки, индексы домов);
// дом попадает во все ячейки своего охватывающего прямоугольника. Строится один раз на карту; у старых карт (осевые, B.r нет) не нужна
const BIDX = new WeakMap(), BCELL = 100;
function bIndex(city) {
  const B = city.B; let ix = BIDX.get(B); if (ix) return ix;
  const H = city.GH || CITY.HALF, N = Math.ceil(2 * H / BCELL), st = new Int32Array(N * N + 1), n = B.n;
  const ext = (i) => { const c = Math.abs(Math.cos(B.r[i])), s = Math.abs(Math.sin(B.r[i])), hw = B.w[i] / 2, hd = B.d[i] / 2, ex = c * hw + s * hd, ez = s * hw + c * hd, cl = (v) => Math.min(N - 1, Math.max(0, v));
    return [cl(Math.floor((B.x[i] - ex + H) / BCELL)), cl(Math.floor((B.x[i] + ex + H) / BCELL)), cl(Math.floor((B.z[i] - ez + H) / BCELL)), cl(Math.floor((B.z[i] + ez + H) / BCELL))]; };
  const ok = (i) => Math.abs(B.x[i]) < H && Math.abs(B.z[i]) < H;
  for (let i = 0; i < n; i++) { if (!ok(i)) continue; const [i0, i1, j0, j1] = ext(i); for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) st[j * N + q + 1]++; }
  for (let q = 0; q < N * N; q++) st[q + 1] += st[q];
  const fill = st.slice(0, N * N), list = new Int32Array(st[N * N]);
  for (let i = 0; i < n; i++) { if (!ok(i)) continue; const [i0, i1, j0, j1] = ext(i); for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) list[fill[j * N + q]++] = i; }
  BIDX.set(B, ix = { H, N, st, list }); return ix;
}
export function buildingAt(city, x, z) {
  const B = city.B;
  if (B.r) { // повёрнутые коробки: ячейка сетки, внутри - проверка в осях дома
    const ix = bIndex(city), ci = Math.floor((x + ix.H) / BCELL), cj = Math.floor((z + ix.H) / BCELL);
    if (ci < 0 || cj < 0 || ci >= ix.N || cj >= ix.N) return -1;
    for (let p = ix.st[cj * ix.N + ci], e = ix.st[cj * ix.N + ci + 1]; p < e; p++) {
      const i = ix.list[p], dx = x - B.x[i], dz = z - B.z[i], c = Math.cos(B.r[i]), s = Math.sin(B.r[i]);
      if (Math.abs(dx * c + dz * s) < B.w[i] / 2 && Math.abs(-dx * s + dz * c) < B.d[i] / 2) return i;
    }
    return -1;
  }
  for (let i = 0; i < B.n; i++) if (Math.abs(x - B.x[i]) < B.w[i] / 2 && Math.abs(z - B.z[i]) < B.d[i] / 2) return i;
  return -1;
}
export function spotNear(city, rnd, cx, cz, r0, r1, roof) {
  if (roof && city.B.r) { // «Речной узел»: случайный дом из подходящих в кольце r0..r1 - через сетку (из 272 тыс. домов случайный индекс почти всегда далеко)
    const B = city.B, ix = bIndex(city);
    for (let tries = 0; tries < 400; tries++) {
      const a = rnd() * Math.PI * 2, d = r0 + rnd() * (r1 - r0), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, ci = Math.floor((x + ix.H) / BCELL), cj = Math.floor((z + ix.H) / BCELL);
      if (ci < 0 || cj < 0 || ci >= ix.N || cj >= ix.N) continue;
      for (let p = ix.st[cj * ix.N + ci], e = ix.st[cj * ix.N + ci + 1]; p < e; p++) {
        const i = ix.list[p], dd = Math.hypot(B.x[i] - cx, B.z[i] - cz);
        if (dd >= r0 && dd <= r1 && roofOk(city, i)) return [B.x[i], B.z[i], true];
      }
    }
  } else if (roof) {
    const B = city.B;
    for (let tries = 0; tries < 800; tries++) {
      const i = Math.floor(rnd() * B.n), d = Math.hypot(B.x[i] - cx, B.z[i] - cz);
      if (d < r0 || d > r1 || !roofOk(city, i)) continue;
      return [B.x[i], B.z[i], true];
    }
  }
  for (let k = 0; k < 300; k++) {
    const a = rnd() * Math.PI * 2, d = r0 + rnd() * (r1 - r0), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (freeGround(city, x, z, 9, true)) return [x, z, false];
  }
  // рядом не нашлось: дальше (до трёх радиусов), а если и там нет - лучшее из просмотренного: без домов и воды, с наименьшим перегибом
  // рельефа (раньше - точка (cx + r1, cz) без проверок: на круче «Северного рубежа» машина висела на 20-30 м или стояла в земле)
  let best = null, bs = 1e9;
  for (let k = 0; k < 600; k++) {
    const a = rnd() * Math.PI * 2, d = r0 + rnd() * (r1 * 3 - r0), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (freeGround(city, x, z, 9, true)) return [x, z, false];
    const sc = groundScore(city, x, z); if (sc < bs) { bs = sc; best = [x, z, false]; }
  }
  return best || [cx + r1, cz, false];
}
// чем хуже место для машины: дома и вода - нельзя, иначе перегиб рельефа и крутизна
function groundScore(city, x, z) {
  if (city.bldAt(x, z) > 0 || Math.abs(x) >= CITY.HALF - 1200 || Math.abs(z) >= CITY.HALF - 1200) return 1e9;
  if (city.kind === 'autumn' && city.waterAt(x, z)) return 1e9;
  if (city.kind === 'river' && (nearWet(city, x, z, 50) || nearBld(city, x, z, 12))) return 1e9;
  if ((!city.kind || city.kind === 'city') && Math.abs(x - riverX(z)) < CITY.RIVER_W / 2 + 50) return 1e9;
  const h = city.groundH, c = h(x, z); let e = 0;
  for (const r of [25, 50, 80]) e = Math.max(e, Math.abs(c - (h(x + r, z) + h(x - r, z) + h(x, z + r) + h(x, z - r)) / 4) / r);
  return e + (city.slopeAt ? city.slopeAt(x, z) * 0.1 : 0);
}
// цели: n объектов (мост - один случайный)
// цели - только военные объекты (мосты - часть города, не цель)
export function pickTargets(S, rnd, n = 3, pool = ['tpp', 'oil', 'tv', 'gov', 'port', 'air', 'stad']) {
  // цели города по ключам; на другой карте (зимняя долина - свои ключи) - любые объекты-цели
  let cand = pool.map((k) => S.objects.find((o) => o.key === k)).filter(Boolean);
  if (!cand.length) cand = S.objects.filter((o) => !o.noTarget);
  const out = [];
  while (out.length < Math.min(n, cand.length)) { const o = cand[Math.floor(rnd() * cand.length)]; if (!out.includes(o)) out.push(o); }
  return out;
}
// ИИ-ПВО по набору эпохи и стороны: дальние - кольцом вокруг центра, ближние и пушки - у целей, ПЗРК - на крышах
// o - поправки сложности (difficulty.js): ambush - доля засад, skill - прибавка к опыту расчётов; heli - против вертолёта (Mark 2026-10-22):
// только ближние (досягаемость ≤ 16 км: ПЗРК, пушки, «Оса» / «Тор» / Roland / Rapier…), дальних, средних и глушилок GPS нет; число - с дробной
// частью по жребию (при малом k иначе округлялось бы в ноль), но не меньше трёх комплексов на вылет
// Состав каждый бой немного другой (Mark 2026-10-27: «чтобы бои не были одинаковыми, но логично уместно»): примерно треть групп меняется на
// комплекс той же роли и стороны из наборов этой и прошлой эпохи (дальний - на дальний, ПЗРК - на ПЗРК, пушки - на пушки), в группах от двух
// машин - ±1; общая цена набора (SAM_COST) - в пределах ±15 % от исходного, чтобы сложность не прыгала. o.same - без изменений
const roleOf = (k) => { const S = SAM[k]; return S.type === 'jammer' ? 'jam' : S.type === 'guns' ? (S.antiMun ? 'cram' : 'guns') : S.type === 'ir' && S.hp <= 15 ? 'mp' : samClass(k); };
export function varyDefense(list, side, era, rnd, ok = () => true) {
  const cost = (l) => l.reduce((s, [k, n]) => s + (SAM_COST[k] || 100) * n, 0), c0 = cost(list);
  const pool = [...new Set([...(DEFENSE[side][era - 1] || []), ...DEFENSE[side][era]].map(([k]) => k))].filter((k) => SAM[k] && SAM[k].era <= era && ok(k));
  for (let t = 0; t < 12; t++) {
    const m = new Map();
    for (const [k, n] of list) {
      const alt = roleOf(k) !== 'jam' && rnd() < 0.35 ? pool.filter((q) => q !== k && roleOf(q) === roleOf(k)) : [], k2 = alt.length ? alt[Math.floor(rnd() * alt.length)] : k;
      const n2 = n >= 2 ? n + Math.floor(rnd() * 3) - 1 : n === 1 && ['near', 'guns', 'mp'].includes(roleOf(k)) && rnd() < 0.25 ? 2 : n;
      m.set(k2, (m.get(k2) || 0) + n2);
    }
    const out = [...m].filter(([, n]) => n > 0);
    if (c0 <= 0 || Math.abs(cost(out) / c0 - 1) <= 0.15) return out;
  }
  return list;
}
export function placeDefense(S, city, rnd, side, era, targets, k = 1, o = {}) {
  let ti = 0;
  const fit = ([key]) => (!o.heli || (SAM[key].rmax <= 16000 && SAM[key].type !== 'jammer')) && !(o.skip && o.skip.includes(key)); // skip - не ставить («Мульти-волна»: MULTI.samOff)
  const list0 = DEFENSE[side][era].filter(fit), list = o.same ? list0 : varyDefense(list0, side, era, rnd, (key) => fit([key]));
  const cnt = list.map(([, n0]) => (o.heli ? Math.floor(n0 * k + rnd()) : Math.round(n0 * k)));
  if (o.heli && list.length) for (let i = 0; cnt.reduce((s, c) => s + c, 0) < Math.min(3, list.reduce((s, [, n0]) => s + n0, 0)); i++) cnt[i % cnt.length]++;
  for (let j = 0; j < list.length; j++) for (let i = 0; i < cnt[j]; i++) {
    const key = list[j][0], Sx = SAM[key], tgt = targets[ti++ % targets.length];
    let xz;
    if (Sx.rmax >= 15000) { const a = rnd() * Math.PI * 2, r = 2500 + rnd() * 4000; const c0 = city.centre || { x: 500, z: -300 }; xz = spotNear(city, rnd, c0.x + Math.cos(a) * r, c0.z + Math.sin(a) * r, 0, 900, false); } // centre - середина обороны карты (город - Сити)
    else if (Sx.type === 'ir' && Sx.hp <= 15) xz = spotNear(city, rnd, tgt.x, tgt.z, 250, 1600, true);
    else xz = spotNear(city, rnd, tgt.x, tgt.z, 250, 1400, false);
    S.addUnit(key, xz[0], xz[1], { roof: xz[2], ambush: !!Sx.radar && Sx.type !== 'guns' && rnd() < (o.ambush ?? 0.3), skill: Math.min(1, Math.max(0.35, 0.5 + rnd() * 0.45 + (o.skill || 0))), yaw: rnd() * 6.28 });
  }
}

// ═════════════ Точки захода «Вылета» (офлайн) ═════════════
// Mark 2026-11-01 (вариант «А», страница https://claude.ai/artifact/KC9eNvjXNTquq7VefD2QJ4): вместо одной точки (14 км к югу, 3200 м, нос на север) -
// по 8 на карту: [x, z, высота, сторона]; высота: low - 300-600 м над землёй (рельеф прикрывает от РЛС), mid - 2-3,5 км, high - 5-6 км.
// Онлайн - как было (кольцо 14,5 км, airdef-rooms.js spawnAir)
export const ENTRIES = {
  city: [[-200, 13500, 'low', 's'], [9500, 9500, 'mid', 'se'], [13500, 0, 'high', 'e'], [9500, -9500, 'low', 'ne'],
    [-1060, -13500, 'low', 'n'], [-9500, -9500, 'high', 'nw'], [-13500, -5000, 'mid', 'w'], [-9500, 9500, 'low', 'sw']],
  winter: [[500, 14000, 'low', 's'], [11000, 12000, 'high', 'se'], [14500, 5500, 'low', 'e'], [12000, -11000, 'mid', 'ne'],
    [-1300, -14500, 'low', 'n'], [-11000, -11000, 'mid', 'nw'], [-14500, -1500, 'low', 'w'], [-11000, 11000, 'mid', 'sw']],
  // «Речной узел» (реальная земля): долины Роны с севера и юга и Дюранса с востока - низом, через холмы Вильнёва и Монтаньетты - средне и высоко
  river: [[-6500, 13500, 'low', 's'], [10500, 9500, 'low', 'se'], [14000, -2000, 'high', 'e'], [9500, -12500, 'mid', 'ne'],
    [2500, -14500, 'low', 'n'], [-10500, -11000, 'high', 'nw'], [-14000, -1000, 'mid', 'w'], [-11000, 9000, 'low', 'sw']],
  // «Северный рубеж» (реальная земля, Серр-Понсон): низом - долины Дюранса (восток, у озера), Гапа (запад, северо-запад) и плато на юге;
  // над хребтами - средне и высоко; все не ближе 3,5 км к целям (КП стоит у северного края - северная точка сдвинута на северо-запад)
  north: [[-2800, 13200, 'low', 's'], [7900, 12200, 'high', 'se'], [14300, -2600, 'low', 'e'], [11300, -7400, 'high', 'ne'],
    [-6000, -13000, 'mid', 'n'], [-10300, -8800, 'low', 'nw'], [-13300, 2100, 'low', 'w'], [-10900, 7900, 'mid', 'sw']],
  // «Туманная топь» на реальной земле: долины у края зоны (40-120 м), дальше 3,5 км от целей
  swamp: [[1300, 12500, 'low', 's'], [9300, 8400, 'mid', 'se'], [13500, -100, 'low', 'e'], [10300, -8800, 'low', 'ne'], [-600, -13600, 'mid', 'n'], [-10600, -8500, 'mid', 'nw'], [-13000, -1200, 'low', 'w'], [-8900, 8800, 'low', 'sw']],
};
// ключ точек захода карты: north - своя реальная земля (kind у неё 'river' - общий путь реальной земли)
export const entryKey = (city) => (city.north ? 'north' : city.swamp ? 'swamp' : city.kind);
// точка захода: не та, что в прошлый раз (last), разброс ±2 км вдоль края; не в зоне ближнего ПВО - дальше дальности каждого комплекса до 15 км
// («Тор», «Оса», «Панцирь», ПЗРК) на 3 км: средние и дальние (С-75, «Бук», Hawk…) от центра достают до края карты почти везде - их не считаем;
// не вышло ни у одной - та, что дальше всех от их зон; нос - на первую цель;
// высота «низко» - над землёй под точкой и не ниже гребней на 4 км вперёд + 150 м. null - у карты точек нет (осень - вертолёт со своей площадки)
// Mark 2026-12-07 («продумал оптимальные спавны … для онлайна и оффлайна?»): кроме ближних зон - укрытие рельефом. Комплекс «видит» точку,
// если она в его досягаемости (дальность пуска + 3 км) и луч от антенны (у ИК - от расчёта) до неё не упирается в рельеф и дома (city.los).
// Средняя и большая высота над открытой местностью - на виду у «Куба» и С-125 почти везде: такая точка понижается до «низко», если там укрыто.
// Выбор: сначала точки, которые не видит никто, среди них - вне ближних зон; иначе - меньше всего видящих, дальше от зон. avoid - занятые
// точки (онлайн: у каждого лётчика своя); last - прошлая (офлайн).
export function entryExposure(city, S, x, y, z) {
  let n = 0;
  for (const u of S.units) {
    if (u.dead || !u.S.rmax || u.S.rmax >= 30000) continue; const a = u.ant || u.pos; // дальние (С-300, Patriot, С-75 - от 30 км) из центра достают всю карту на любой высоте: на выбор точки не влияют
    if (Math.hypot(a.x - x, a.z - z) > u.S.rmax + 3000) continue;
    if (city.los(a.x, a.y, a.z, x, y, z, 40)) n++;
  }
  return n;
}
export function entrySpawn(city, S, targets, rnd, last = -1, avoid = null) {
  const L = ENTRIES[entryKey(city)]; if (!L) return null;
  const t0 = targets.find((o) => !o.dead) || { x: 0, z: 0 };
  const lowY = (x, z, yaw) => { const g = city.groundH(x, z); let ahead = g; for (let d = 500; d <= 4000; d += 500) ahead = Math.max(ahead, city.groundH(x - Math.sin(yaw) * d, z - Math.cos(yaw) * d)); return Math.max(g + 300 + rnd() * 300, ahead + 150); };
  const cand = L.map(([x, z, prof, dir], i) => {
    const r = Math.hypot(x, z) || 1, j = (rnd() * 2 - 1) * 2000, px = x - (z / r) * j, pz = z + (x / r) * j;
    let m = 1e9; for (const u of S.units) if (!u.dead && u.S.rmax < 30000) m = Math.min(m, Math.hypot(u.pos.x - px, u.pos.z - pz) - u.S.rmax - 3000); // запас до зон ближних и средних
    const yaw = Math.atan2(px - t0.x, pz - t0.z), g = city.groundH(px, pz);
    let ahead = g; for (let d = 500; d <= 4000; d += 500) ahead = Math.max(ahead, city.groundH(px - Math.sin(yaw) * d, pz - Math.cos(yaw) * d));
    let p2 = prof, y = prof === 'low' ? lowY(px, pz, yaw) : prof === 'mid' ? Math.max(2000 + rnd() * 1500, ahead + 800) : 5000 + rnd() * 1000, e = entryExposure(city, S, px, y, pz);
    if (e > 0 && prof !== 'low') { const yl = lowY(px, pz, yaw), el = entryExposure(city, S, px, yl, pz); if (el < e) { y = yl; e = el; p2 = 'low'; } }
    return { i, x: px, z: pz, y, yaw, prof: p2, dir, m, e };
  }).filter((c) => c.i !== last && !(avoid && avoid.has(c.i)));
  if (!cand.length) return null;
  const e0 = Math.min(...cand.map((c) => c.e)), best = cand.filter((c) => c.e === e0), ok = best.filter((c) => c.m > 0);
  const c = ok.length ? ok[Math.floor(rnd() * ok.length)] : best.sort((a, b) => b.m - a.m)[0];
  return { x: c.x, y: c.y, z: c.z, yaw: c.yaw, i: c.i, prof: c.prof, dir: c.dir, seen: c.e };
}
