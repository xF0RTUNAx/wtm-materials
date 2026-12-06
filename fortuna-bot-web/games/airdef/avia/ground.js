// «Авиа бой», режим «Прикрытие + Штурмовка + ПВО» (AVIA_DESIGN.md §2, Mark 2026-12-06): наземная война.
// У каждой стороны - свой бой основной игры (sim/strike.js createStrike): её ЗРК, постройки её базы и оружие противника, летящее
// по ним. Самолёты для ЗРК стороны - самолёты другой стороны; урон самолётам - через бой «Авиа боя» (damage). Так в «Авиа бой»
// приходят все комплексы основной игры (РЛС, засада, ПРР, перехват боеприпасов), бомбы, ПРР, лазерные и спутниковые, разрушение
// построек по частям (city.js SITES) и готовые взрывы, воронки и пожары основной игры (units-render.js createFx).
//
// База - 4 объекта-сцены основной игры между своим аэродромом и фронтом; позиции ЗРК (~8 на сторону) - ровные сухие места своей
// половины (cover.bin: луг, поле, кустарник, песок), зона огня не заходит за середину карты (запас 10 %).
/* global THREE */
import { createStrike, MODES, predictBomb } from '../sim/strike.js?v=20261204c';
import { siteParts, OBJ_HP } from '../city.js?v=20261204c';
import { SAM } from '../arsenal.js?v=20261204c';
import { LNCH } from '../launchers.js?v=20261204c';
import { wantModel, anyModel, unitModelGlb, wantUnit, wantWeapon, weaponMesh, unitMissileGlb } from '../models.js?v=20261204c';
import { weaponGeo, samMissileMesh } from '../units-render.js?v=20261204c';
import { tr } from '../i18n.js?v=20261204c';

export const SIDES = ['east', 'west'];
const other = (s) => (s === 'east' ? 'west' : 'east');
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

// расстановка (без сцены; та же у клиента и сервера): базы и позиции ЗРК по паре аэродромов airs.
// H(x, z) - высота земли, coverAt(x, z) - класс покрова (world.json cover)
export function planGround({ H, coverAt, airs }) {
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
      const x = cx + i * R / N, z = cz + j * R / N; if (Math.hypot(x - cx, z - cz) > R || nearAir(x, z, 2500) || toMid(side, x, z) < 3000) continue;
      if (avoid.some(([ax, az, ar_]) => Math.hypot(x - ax, z - az) < ar_ + r)) continue;
      const s = score(x, z, r) + Math.hypot(x - cx, z - cz) / R * 15; if (s < bs) { bs = s; best = [x, z]; }
    }
    return best;
  }
  // ── базы и позиции ЗРК ──
  const bases = {}, spots = {};
  for (const side of SIDES) {
    const own = site(side), sg = side === 'east' ? 1 : -1, cx = own.x + ux * sg * D * 0.3, cz = own.z + uz * sg * D * 0.3, used = [];
    bases[side] = [];
    // место под всю базу (~2,4 × 2,4 км) - ровное в полосе 0,15…0,45 пути к противнику; объекты - вокруг него
    const anc = findSpot(cx, cz, Math.max(12000, D * 0.22), 1200, [], side) || [cx, cz]; bases[side].anchor = anc;
    for (const b of BASE_OBJS) {
      const p = findSpot(anc[0], anc[1], 3500, b.r, used, side); if (!p) continue;
      used.push([p[0], p[1], b.r + 500]); bases[side].push({ ...b, x: p[0], z: p[1] });
    }
    // позиции ЗРК: доли пути к середине × сдвиг поперёк
    spots[side] = [];
    const px = -uz, pz = ux, avoidS = used.map(([x, z, r]) => [x, z, r - 200]);
    for (const f of [0.1, 0.2, 0.3, 0.4]) for (const l of [-0.16, 0.16]) {
      const c = [own.x + ux * sg * D * f + px * l * D, own.z + uz * sg * D * f + pz * l * D], p = findSpot(c[0], c[1], 4500, 150, avoidS, side);
      if (p) { avoidS.push([p[0], p[1], 1500]); spots[side].push({ x: p[0], z: p[1], mid: toMid(side, p[0], p[1]), unit: null }); }
    }
  }
  return { bases, spots, mid: [mx, mz], u: [ux, uz], D, toMid };
}

// выровнять землю под объектами базы и позициями ЗРК (как площадки аэродромов, до текстур земли): высота - средняя по площадке,
// переход 220 м; покров - луг (без леса и домов: flora.js и houses.js берут его из cover). hU16 - (h + 500) · 10, cU8 - классы
export function flattenPlan(PL, W, hU16, cU8) {
  const n = W.n, st = 2 * W.half / (n - 1), cell = (v) => Math.round((v + W.half) / st);
  const pads = [...SIDES.flatMap((sd) => PL.bases[sd].map((b) => [b.x, b.z, b.r + 60])), ...SIDES.flatMap((sd) => PL.spots[sd].map((q) => [q.x, q.z, 90]))];
  for (const [x, z, r] of pads) {
    const R = r + 220, i0 = Math.max(0, cell(x - R)), i1 = Math.min(n - 1, cell(x + R)), j0 = Math.max(0, cell(z - R)), j1 = Math.min(n - 1, cell(z + R));
    let sum = 0, c = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = i * st - W.half - x, dz = j * st - W.half - z; if (Math.max(Math.abs(dx), Math.abs(dz)) <= r) { sum += hU16[j * n + i]; c++; } }
    if (!c) continue; const h0 = sum / c;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * st - W.half - x, dz = j * st - W.half - z, d = Math.max(Math.abs(dx), Math.abs(dz)), k = j * n + i; if (d > R) continue;
      const t0 = d <= r ? 1 : 1 - (d - r) / (R - r), t = t0 * t0 * (3 - 2 * t0);
      hU16[k] = Math.round(hU16[k] * (1 - t) + h0 * t); if (d <= r + 40 && cU8[k] !== 8) cU8[k] = 3;
    }
  }
}

// План выровнен под базы (flattenPlan - до текстур земли). crafts(side) - самолёты стороны (для ЗРК другой стороны);
// damage(t, amount, by, from) - урон самолёту (бой «Авиа боя»); sams { east: [ключи], west: [...] } - ЗРК в начале боя;
// onEvent(kind, data) - 'objDead', 'unitDead', 'samLaunch', 'wpnEnd', 'boom'
export function createGround({ scene, FX, H, coverAt, airs, plan = null, crafts, damage, sams = null, reserve = null, ar = 4, mode = 'arcade', rnd = Math.random, onEvent = () => {} }) {
  const PL = plan || planGround({ H, coverAt, airs }); if (!PL) return null;
  const { bases, toMid } = PL, [mx, mz] = PL.mid, spots = Object.fromEntries(SIDES.map((sd) => [sd, PL.spots[sd].map((q) => ({ ...q, unit: null }))])); /* места - свои у каждого боя */
  // позиция под комплекс: зона огня не за серединой (+10 %); дальние - глубже, ближние - ближе к фронту
  function spotFor(side, key) {
    const R = (SAM[key].rmax || 10000) * 0.9, free = spots[side].filter((s) => !s.unit), ok = free.filter((s) => s.mid >= R);
    const L = ok.length ? ok : free; if (!L.length) return null;
    return L.sort((a, b) => (LONG_SAM.has(key) ? b.mid - a.mid : a.mid - b.mid))[0];
  }

  // ── город для sim/strike.js поверх рельефа «Авиа боя» ──
  const waterAt = (x, z) => { const c = coverAt(x, z); return c === 0 || c === 1 || c === 7; };
  function los(ax, ay, az, bx, by, bz, ends = 0) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dz); if (L < 1) return true;
    const ns = Math.ceil(L / 120), skip = Math.ceil(ends / 120);
    for (let s = Math.max(1, skip); s < ns - skip; s++) { const t = s / ns; if (ay + dy * t < H(ax + dx * t, az + dz * t)) return false; }
    return true;
  }
  const cityOf = (objects) => ({ kind: 'avia', groundH: H, topAt: H, los, waterAt, objects });
  const vis = { objs: new Map(), units: new Map(), msl: new Map(), wpn: new Map() };
  const wMat = new THREE.MeshStandardMaterial({ color: 0x8a8f86, roughness: 0.6, metalness: 0.3 });
  const deadMat = new THREE.MeshStandardMaterial({ color: 0x1b1a18, roughness: 1 });
  const def = {}; let oid = 1;
  // второй ЗРК (AVIA_DESIGN.md раздел 2): встаёт на свободную позицию через SPARE_T после гибели первого; reserve { east: [ключи], west: [...] }
  // ключ - запасной на любую гибель; { key, after } - только после гибели ЗРК after (набор 2+2+2: второй ЗРК игрока - после его первого)
  const SPARE_T = 20, spare = { east: [...((reserve && reserve.east) || [])], west: [...((reserve && reserve.west) || [])] }, queue = [];
  // цели ЗРК стороны: самолёты другой стороны и летящее в эту сторону оружие, которое перехватывают (крылатые, дроны, планирующие бомбы; Mark 2026-12-06)
  const interceptable = (w) => !w.dead && (w.W.kind === 'cruise' || w.W.uav || (w.W.kind === 'gps' && w.W.glide));
  const aircraftFor = (side) => { const a = crafts(other(side)), D = def[side]; if (!D) return a; const m = D.wpns.filter(interceptable); return m.length ? a.concat(m) : a; };
  for (const side of SIDES) {
    const objects = bases[side].map((b) => ({ id: oid++, key: b.key, name: tr(b.name), x: b.x, z: b.z, hp: b.hp, value: b.value, site: b.site, side, parts: siteParts(b.site, b.x, b.z, H) }));
    const fx = {
      samLaunch(m) { m.unit.shown = true; onEvent('samLaunch', { side, m }); const LN = m.ln, big = (m.M.mass || 100) > 400;
        if (LN && (LN.mode === 'cold' || LN.mode === 'tube')) FX.launchCold && FX.launchCold(m.pos, m.dir, big); else FX.launchHot && FX.launchHot(m.pos, m.dir, big, true);
        const gm = unitMissileGlb(m.unit.key); const g = samMissileMesh(m, gm, wMat); scene.add(g); vis.msl.set(m, g); },
      samTrail(m) { FX.samTrail(m); },
      samStage(m) { const g = vis.msl.get(m); if (g && g.userData.booster) g.userData.booster.visible = false; },
      samEnd(m, hit) { const g = vis.msl.get(m); if (g) { scene.remove(g); vis.msl.delete(m); } FX.explosion(m.pos, Math.min(20, m.M.blast || 10), 'air'); onEvent('boom', { p: m.pos, R: 8, air: true }); },
      wpnRelease(w) { wantWeapon(w.key); const g = weaponMesh(w.key, w.W, weaponGeo, wMat); scene.add(g); vis.wpn.set(w, g); },
      wpnTrail(w) { if (w.W.kind !== 'bomb' && w.W.kind !== 'lgb' && w.W.kind !== 'gps' && w.W.kind !== 'tvb') FX.wpnTrail(w); },
      wpnEnd(w, res) { const g = vis.wpn.get(w); if (g) { scene.remove(g); vis.wpn.delete(w); } onEvent('wpnEnd', { side, w, res }); },
      explosion(p, R, kind) { FX.explosion(p, R, kind); if (kind !== 'air') FX.crater(p, R, kind, H(p.x, p.z), 0); onEvent('boom', { p, R, air: kind === 'air' }); },
      objectHit() {},
      objectDestroyed(o, by, owner) { FX.burn(new THREE.Vector3(o.x, H(o.x, o.z) + 5, o.z), 60); onEvent('objDead', { side, o, owner }); },
      bldDestroyed(o) { const v = vis.objs.get(o); if (v) v.dirty = true; const q = o.parts && o.parts[Math.floor(rnd() * o.parts.length)]; if (q) FX.burn(new THREE.Vector3(q.x, H(q.x, q.z) + 3, q.z), 25); },
      unitHit() {},
      unitDestroyed(u, by, owner) { const sp = spare[side], j = sp.findIndex((q) => typeof q === 'string' || q.after === u.key); if (j >= 0) { const q = sp.splice(j, 1)[0]; queue.push({ side, key: typeof q === 'string' ? q : q.key, t: SPARE_T }); } FX.burn(u.pos, 12); const v = vis.units.get(u); if (v) v.g.traverse((c) => { if (c.isMesh) c.material = deadMat; }); onEvent('unitDead', { side, u, owner }); },
    };
    def[side] = createStrike({ city: cityOf(objects), mode: () => MODES[mode] || MODES.arcade, aircraft: () => aircraftFor(side), game: 'air',
      hurt: (a, dmg, by, from) => damage(a, dmg, by, from), laserSpot: (a) => a.laserSpot || null, night: 0, rnd, fx });
  }
  // ЗРК в начале боя
  function deploy(side, key) {
    const s = spotFor(side, key); if (!s) return null; wantUnit(key);
    const yaw = Math.atan2(-(mx - s.x), -(mz - s.z)); // к середине карты
    const u = def[side].addUnit(key, s.x, s.z, { yaw }); u.side = side; u.spot = s; s.unit = u; return u;
  }
  if (sams) for (const side of SIDES) for (const k of sams[side] || []) deploy(side, k);

  // ── перестановка ЗРК (AVIA_DESIGN.md раздел 2, Mark 2026-12-06: «время от времени переставлять, но не так, чтобы подставить его резко под
  // вражеские самолёты»): раз в 3 мин (от начала прошлой); в пути 1 мин + 30 с на 5 км (на карте - «в пути», не стреляет и не уязвим),
  // затем 45 с развёртывания без стрельбы; нельзя на позицию, в зоне которой (по горизонту) сейчас вражеский самолёт; нельзя сниматься,
  // если 20 с назад вёл цель или по нему летит оружие. После переезда снова скрыт до первого пуска.
  const RELOC = { cd: 180, base: 60, per5k: 30, setup: 45, busy: 20 };
  let now = 0; const moving = { east: [], west: [] };
  function relocWhy(side, u, s) {
    if (!u || u.dead || u.side !== side) return tr('Комплекс не найден');
    if (u.setupT > 0) return tr('Комплекс ещё развёртывается');
    if (u.relocAt && now - u.relocAt < RELOC.cd) return tr('Перестановка через {0} с', [Math.ceil(RELOC.cd - (now - u.relocAt))]);
    if (u.track || (u.trkAt && now - u.trkAt < RELOC.busy)) return tr('Комплекс ведёт цель - сниматься нельзя');
    if (def[side].wpns.some((w) => !w.dead && (w.target === u || (w.aim && Math.hypot(w.aim.x - u.pos.x, w.aim.z - u.pos.z) < 300)))) return tr('По комплексу летит оружие - сниматься нельзя');
    if (!s || s.unit || spots[side].indexOf(s) < 0) return tr('Позиция занята');
    const R = SAM[u.key].rmax || 10000;
    if (s.mid < R * 0.9) return tr('Зона огня зашла бы за середину карты');
    if (crafts(other(side)).some((a) => !a.dead && Math.hypot(a.pos.x - s.x, a.pos.z - s.z) < R)) return tr('В зоне позиции - самолёт противника');
    return null;
  }
  function relocate(side, u, s) {
    const why = relocWhy(side, u, s); if (why) return why;
    const d = Math.hypot(s.x - u.pos.x, s.z - u.pos.z), T = RELOC.base + RELOC.per5k * d / 5000;
    u.spot.unit = null; s.unit = 'moving'; u.gone = true; def[side].removeUnit(u);
    const v = vis.units.get(u); if (v) { scene.remove(v.L || v.g); vis.units.delete(u); }
    moving[side].push({ key: u.key, hp: u.hp, ammo: u.ammo, from: { x: u.pos.x, z: u.pos.z }, to: s, T, t: 0, relocAt: now, name: tr(u.S.short || u.S.name) });
    onEvent('samMove', { side, key: u.key, T }); return null;
  }
  function stepMoving(dt) {
    now += dt;
    for (let i = queue.length - 1; i >= 0; i--) { const q = queue[i]; if ((q.t -= dt) > 0) continue; queue.splice(i, 1); const u = deploy(q.side, q.key); if (u) onEvent('samSpare', { side: q.side, u }); }
    for (const side of SIDES) {
      for (const u of def[side].units) { if (u.track) u.trkAt = now; if (u.setupT > 0 && (u.setupT -= dt) <= 0) { u.ammo = u.ammoKeep; u.setupT = 0; onEvent('samReady', { side, u }); } }
      const L = moving[side];
      for (let i = L.length - 1; i >= 0; i--) { const m = L[i]; if ((m.t += dt) < m.T) continue; L.splice(i, 1);
        const s = m.to, yaw = Math.atan2(-(mx - s.x), -(mz - s.z)), u = def[side].addUnit(m.key, s.x, s.z, { yaw });
        u.side = side; u.spot = s; s.unit = u; u.hp = m.hp; u.relocAt = m.relocAt; u.shown = false; u.ammoKeep = m.ammo; u.ammo = 0; u.setupT = RELOC.setup; }
    }
  }
  const movingOf = (side) => moving[side].map((m) => { const k = Math.min(1, m.t / m.T); return { x: m.from.x + (m.to.x - m.from.x) * k, z: m.from.z + (m.to.z - m.from.z) * k, to: m.to, left: Math.ceil(m.T - m.t), name: m.name, key: m.key }; });
  for (const b of BASE_OBJS) { wantModel(b.site); wantModel(b.site + '_lo'); }

  // ── вид: сцены базы (целые / руины по постройкам), машины ЗРК, ракеты и оружие в полёте ──
  function siteLook(o, root) { // части b_<постройка> и b_<постройка>_ruin
    for (const c of root.children) { const n = c.name.replace(/\.\d+$/, ''), r = /^b_(.+)_ruin$/.exec(n), b = !r && /^b_(.+)$/.exec(n), B = o.bld && o.bld[(r || b || [])[1]]; if (!B) continue; c.visible = r ? B.dead : !B.dead; }
  }
  function objVis(o) {
    let v = vis.objs.get(o);
    if (!v) { const hi = anyModel(o.site); if (!hi) return; const lo = anyModel(o.site + '_lo'), L = new THREE.LOD(); L.addLevel(hi, 0); if (lo) L.addLevel(lo, 2500);
      L.position.set(o.x, H(o.x, o.z), o.z); scene.add(L); v = { L, hi, lo, dirty: true }; vis.objs.set(o, v); }
    if (v.dirty) { v.dirty = false; siteLook(o, v.hi); if (v.lo) siteLook(o, v.lo); }
  }
  function unitVis(u) {
    let v = vis.units.get(u); const LN = LNCH[u.key], Ld = LN && LN.L[0];
    if (!v) { const gm = unitModelGlb(u.key); if (!gm) return; const g = new THREE.Group(), tg = new THREE.Group(), cg = new THREE.Group(), ms = [];
      if (gm.body) g.add(gm.body); if (gm.turret) tg.add(gm.turret); if (gm.cradle) cg.add(gm.cradle);
      if (gm.missile && Ld) for (const sp of Ld.slots) { const q = gm.missile.clone(); q.position.fromArray(sp); cg.add(q); ms.push(q); }
      if (Ld) { tg.position.fromArray(Ld.tp); cg.position.fromArray(Ld.cp); } tg.add(cg); g.add(tg); g.position.set(u.pos.x, H(u.pos.x, u.pos.z), u.pos.z); g.rotation.y = u.yaw; scene.add(g);
      v = { g, tg, cg, ms }; vis.units.set(u, v); if (u.dead) g.traverse((c) => { if (c.isMesh) c.material = deadMat; }); }
    if (u.dead) return;
    v.tg.rotation.y = u.lyaw || 0; v.cg.rotation.x = u.lel || 0;
    const used = u.S.ammo - u.ammo; v.ms.forEach((q, i) => { q.visible = u.reloadT > 0 ? false : i >= used; });
  }
  const Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, -1), DIR = new THREE.Vector3();
  function place(g, p, d) { g.position.copy(p); DIR.copy(d).normalize(); if (DIR.lengthSq() > 0.5) g.quaternion.copy(Q.setFromUnitVectors(Z, DIR)); }

  function tick(dt, camPos) {
    stepMoving(dt);
    for (const side of SIDES) def[side].step(dt);
    for (const side of SIDES) { for (const o of def[side].objects) objVis(o); for (const u of def[side].units) unitVis(u); }
    for (const [m, g] of vis.msl) { if (m.dead) { scene.remove(g); vis.msl.delete(m); continue; } place(g, m.pos, m.dir); }
    for (const [w, g] of vis.wpn) { if (w.dead) { scene.remove(g); vis.wpn.delete(w); continue; } place(g, w.pos, w.dir || w.vel); }
  }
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
  return { def, bases, spots, deploy, relocate, relocWhy, movingOf, tick, release, targets, bombPoint, rwr, mws, toMid, dispose() {
    for (const M of [vis.objs, vis.units]) for (const v of M.values()) scene.remove(v.L || v.g); for (const M of [vis.msl, vis.wpn]) for (const g of M.values()) scene.remove(g); } };
}
