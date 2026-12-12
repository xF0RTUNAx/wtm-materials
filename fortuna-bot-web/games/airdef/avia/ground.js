// «Авиа бой», режим «Прикрытие + Штурмовка + ПВО» (AVIA_DESIGN.md §2, Mark 2026-12-06): наземная война - картинка.
// Расчёт - ground-core.js (тот же у сервера онлайна); здесь - модели основной игры поверх него: сцены базы (целые / руины по постройкам city.js SITES),
// машины ЗРК, ракеты и оружие в полёте, готовые взрывы, воронки и пожары основной игры (units-render.js createFx).
// createGround - одиночный бой (свой расчёт); createGroundMirror - онлайн: расчёт на сервере, здесь - его события и снимки (avia-rooms.js «Наземная война»).
/* global THREE */
import { createGroundCore, SIDES, BASE_OBJS, other, interceptable } from './ground-core.js?v=20261212a';
import { predictBomb } from '../sim/strike.js?v=20261212a';
import { siteParts, siteBld, bldFromMask } from '../city.js?v=20261212a';
import { SAM, AG } from '../arsenal.js?v=20261212a';
import { LNCH } from '../launchers.js?v=20261212a';
import { wantModel, anyModel, unitModelGlb, wantUnit, wantWeapon, weaponMesh, unitMissileGlb, glideWings, spinVanes, weaponPending } from '../models.js?v=20261212a';
import { weaponGeo, samMissileMesh, narMesh, mountWpnFlame, flameOf, wpnNozzle } from '../units-render.js?v=20261212a';
import { mslView } from '../launchers.js?v=20261212a';
import { motorOf } from '../plume.js?v=20261212a';
import { tr } from '../i18n.js?v=20261212a';
export { SIDES, BASE_OBJS, SAM_POOL, LONG_SAM, samsForAr, pickSams, planGround, flattenPlan, planFrom, WAR_PTS, interceptable, strikeMission } from './ground-core.js?v=20261212a';

// ── вид: сцены базы, машины ЗРК, ракеты и оружие в полёте ──
function groundVis({ scene, FX, H, rnd = Math.random }) {
  const vis = { objs: new Map(), units: new Map(), msl: new Map(), wpn: new Map() };
  const wMat = new THREE.MeshStandardMaterial({ color: 0x8a8f86, roughness: 0.6, metalness: 0.3 });
  const deadMat = new THREE.MeshStandardMaterial({ color: 0x1b1a18, roughness: 1 });
  for (const b of BASE_OBJS) { wantModel(b.site); wantModel(b.site + '_lo'); }
  // оружие в полёте - как relMesh «Вылета» (main.js): НАР - своя модель одной ракеты (w_nar_<ключ>), остальное - модель оружия; пока модель грузится -
  // временная фигура (stub), её подменяет настоящая, как только загрузится; факел двигателя у среза сопла (units-render mountWpnFlame)
  function wpnMesh(w) {
    if (w.W.kind === 'rocket') { const own = anyModel('w_nar_' + w.key); if (!own) wantModel('w_nar_' + w.key); const g = own || narMesh(w.key, w.W, wMat); if (!own) g.userData.stub = 'nar'; mountWpnFlame(w, g, false); return g; }
    const g = weaponMesh(w.key, w.W, weaponGeo, wMat); if (weaponPending(w.key)) { g.userData.stub = true; wantWeapon(w.key); } mountWpnFlame(w, g, false); return g;
  }
  const TP = new THREE.Vector3(), MOTOR_K = { agm: 1, arm: 1, rocket: 1 };
  const hooks = {
    samLaunch(m) { const LN = m.ln, big = (m.M.mass || 100) > 400;
      if (LN && (LN.mode === 'cold' || LN.mode === 'tube')) FX.launchCold && FX.launchCold(m.pos, m.dir, big); else FX.launchHot && FX.launchHot(m.pos, m.dir, big, true);
      const gm = unitMissileGlb(m.unit.key); const g = samMissileMesh(m, gm, wMat); scene.add(g); vis.msl.set(m, g); },
    samTrail(m) { FX.samTrail(m); },
    samStage(m) { const g = vis.msl.get(m); if (g && g.userData.booster) g.userData.booster.visible = false; },
    samEnd(m) { const g = vis.msl.get(m); if (g) { if (g.userData.flame) g.userData.flame.set(0); scene.remove(g); vis.msl.delete(m); } FX.explosion(m.pos, Math.min(20, m.M.blast || 10), 'air'); },
    wpnRelease(w) { const g = wpnMesh(w); scene.add(g); vis.wpn.set(w, g); },
    wpnTrail(w) { if (w.W.kind !== 'bomb' && w.W.kind !== 'lgb' && w.W.kind !== 'gps' && w.W.kind !== 'tvb' && !(MOTOR_K[w.W.kind] && w.t >= (w.W.burn || 3))) FX.wpnTrail(w, w.nzL ? wpnNozzle(w, TP) : undefined); }, /* след - из среза сопла, как в «Вылете», и только пока горит двигатель (в онлайне тянулся до удара) */
    wpnEnd(w) { const g = vis.wpn.get(w); if (g) { if (g.userData.flame) g.userData.flame.set(0); scene.remove(g); vis.wpn.delete(w); } },
    explosion(p, R, kind) { FX.explosion(p, R, kind); if (kind !== 'air') FX.crater(p, R, kind, H(p.x, p.z), 0); },
    objectDestroyed(o) { FX.burn(new THREE.Vector3(o.x, H(o.x, o.z) + 5, o.z), 60); },
    bldDestroyed(o) { const v = vis.objs.get(o); if (v) v.dirty = true; const q = o.parts && o.parts[Math.floor(rnd() * o.parts.length)]; if (q) FX.burn(new THREE.Vector3(q.x, H(q.x, q.z) + 3, q.z), 25); },
    unitDestroyed(u) { FX.burn(u.pos, 12); const v = vis.units.get(u); if (v) v.g.traverse((c) => { if (c.isMesh) c.material = deadMat; }); },
    unitAdd(u) { wantUnit(u.key); },
    unitGone(u) { const v = vis.units.get(u); if (v) { scene.remove(v.g); vis.units.delete(u); } },
  };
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
  // ракеты ЗРК и оружие в полёте: модель плавно идёт за расчётом - по скорости и подтягивается к точке (снимки сервера в онлайне и шаг боя не дёргают её,
  // бинокль combat.js держится за модель), поворот - сглаженный; отстала больше чем на 30 м - сразу на место (Mark 2026-12-09: «камера дёргается»)
  const MB = new THREE.Matrix4(), O0 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function follow(g, w, dt, up = UP) {
    const u = g.userData; DIR.copy(w.dir || w.vel).normalize(); if (DIR.lengthSq() > 0.5) { DIR.negate(); Q.setFromRotationMatrix(MB.lookAt(DIR, O0, up)); } else Q.copy(u.q || g.quaternion); /* как lookAt «Вылета»: +Z - к хвосту, «верх» - up (крен) */
    if (!u.q || dt <= 0 || g.position.distanceToSquared(w.pos) > 900) { g.position.copy(w.pos); u.q = (u.q || new THREE.Quaternion()).copy(Q); }
    else { if (w.vel) g.position.addScaledVector(w.vel, dt); g.position.lerp(w.pos, 1 - Math.exp(-dt * 8)); u.q.slerp(Q, 1 - Math.exp(-dt * 10)); }
    g.quaternion.copy(u.q);
  }
  // крен крылатого оружия в повороте - как wingBank «Вылета» (main.js): крылатые, ложные цели, планирующие с крыльями; «верх» - по подъёмной силе
  // (вес + боковое ускорение), сглажено ~0,25 с, не больше ~70°; ракеты с крестовыми рулями и бомбы - без крена
  const BK_A = new THREE.Vector3(), BK_V = new THREE.Vector3(), BK_U = new THREE.Vector3();
  function bankUp(w) {
    if (w.bk === undefined) { const W = w.W || {}; w.bk = W.kind === 'cruise' || W.kind === 'decoy' || !!W.glide; }
    if (!w.bk || !w.vel) return UP;
    const tw = w.t || 0;
    if (!w.bkU) { w.bkU = new THREE.Vector3(0, 1, 0); w.bkV = w.vel.clone(); w.bkT = tw; }
    const ds = tw - w.bkT;
    if (ds > 1e-4 && !w.vel.equals(w.bkV)) {
      BK_A.subVectors(w.vel, w.bkV).divideScalar(ds); BK_A.y = 0; w.bkV.copy(w.vel); w.bkT = tw;
      BK_V.set(w.vel.x, 0, w.vel.z); const l2 = BK_V.lengthSq();
      if (l2 > 1) BK_A.addScaledVector(BK_V, -BK_A.dot(BK_V) / l2); else BK_A.set(0, 0, 0);
      if (BK_A.lengthSq() > 27 * 27) BK_A.setLength(27);
      BK_U.set(0, 9.81, 0).add(BK_A).normalize(); w.bkU.lerp(BK_U, Math.min(1, ds * 4)).normalize();
    } else if (ds > 0.5) { w.bkT = tw; w.bkU.lerp(UP, Math.min(1, ds * 4)).normalize(); }
    return w.bkU;
  }
  // факел ракеты ЗРК - как в «Вылете» (main.js syncWorld): стартовый, потом маршевый, гаснет по выгорании
  function samFlame(g, m) {
    const f = g.userData.flame; if (!f || !m.M) return; const M = m.M, tb = m.tb ?? 0;
    const on = tb >= 0 && (tb < (M.burn || 3) || (M.sustain && tb < (M.burn || 3) + M.sustain.t));
    if (tb >= (M.burn || 3) && !m.susM && m.unit) { m.susM = true; f.motor(motorOf(m.unit.key, 'sam', true)); }
    const V = mslView(m); f.set(on ? (tb < (M.burn || 3) && (V.L > 2.5 || g.userData.booster) ? 2 : 1) : 0, g.userData.booster && m.ln ? V.r * m.ln.stageR : V.r, m.pos.y);
  }
  let lastT = 0;
  function update(def) {
    const now = performance.now(), dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0; lastT = now;
    for (const side of SIDES) { for (const o of def[side].objects) objVis(o); for (const u of def[side].units) unitVis(u); }
    for (const [m, g] of vis.msl) { if (m.dead) { if (g.userData.flame) g.userData.flame.set(0); scene.remove(g); vis.msl.delete(m); continue; } follow(g, m, dt); samFlame(g, m); }
    for (let [w, g] of vis.wpn) { if (w.dead) { if (g.userData.flame) g.userData.flame.set(0); scene.remove(g); vis.wpn.delete(w); continue; }
      if (g.userData.stub && (w.stubT = (w.stubT || 0) - dt) <= 0) { w.stubT = 1; const g2 = wpnMesh(w); if (!g2.userData.stub) { if (g.userData.flame) g.userData.flame.set(0); g2.position.copy(g.position); g2.userData.q = g.userData.q; scene.remove(g); scene.add(g2); vis.wpn.set(w, g2); g = g2; } } /* модель пришла - подменить временную */
      follow(g, w, dt, bankUp(w)); if (g.userData.flame) flameOf(g, w); if (g.userData.wings) glideWings(g, dt, true); if (g.userData.vanes) spinVanes(g, dt); } /* УМПК и планирующие: крылья раскрываются после сброса, крыльчатки взрывателей крутятся - как в «Вылете» (main.js; Mark 2026-12-09) */
  }
  function dispose() { for (const M of [vis.objs, vis.units]) for (const v of M.values()) scene.remove(v.L || v.g); for (const M of [vis.msl, vis.wpn]) for (const g of M.values()) scene.remove(g); }
  return { hooks, update, dispose, vis };
}

// План выровнен под базы (flattenPlan - до текстур земли). crafts(side) - самолёты стороны (для ЗРК другой стороны);
// damage(t, amount, by, from, unit) - урон самолёту (бой «Авиа боя»); sams { east: [ключи], west: [...] } - ЗРК в начале боя;
// onEvent(kind, data) - события ground-core.js
export function createGround({ scene, FX, H, rnd = Math.random, ...o }) {
  const GV = groundVis({ scene, FX, H, rnd });
  const G = createGroundCore({ ...o, H, rnd, vis: GV.hooks }); if (!G) return null;
  return Object.assign(G, { tick(dt) { G.step(dt); GV.update(G.def); }, dispose: GV.dispose, visOf: (w) => GV.vis.wpn.get(w) || GV.vis.msl.get(w) || null }); /* visOf - модель в полёте (бинокль) */
}

// ═════════════ Онлайн: зеркало наземной войны сервера ═════════════
// Тот же вид и те же поля, что у createGround (combat.js не различает), но расчёта нет: комплексы, ракеты ЗРК и оружие - по событиям и снимкам сервера.
// plan - тот же, что у сервера (war_plans.json); craftOf(cid) - самолёт боя по номеру игрока (цель ракеты ЗРК); act - команды серверу:
// { reloc(uid, spot), ag(key, opts) }. Сообщения сервера - apply(msg) (типы - avia-rooms.js «Наземная война: что видит клиент»)
export function createGroundMirror({ scene, FX, H, plan, craftOf = () => null, act = {}, onEvent = () => {} }) {
  const PL = plan; if (!PL) return null;
  const GV = groundVis({ scene, FX, H });
  const spots = Object.fromEntries(SIDES.map((sd) => [sd, PL.spots[sd].map((q) => ({ ...q, unit: null }))]));
  let oid = 1; const def = {};
  for (const side of SIDES) {
    const objects = PL.bases[side].map((b) => { const o = { id: oid++, key: b.key, name: tr(b.name), x: b.x, z: b.z, hp: b.hp, hpMax: b.hp, value: b.value, site: b.site, side, dead: false, parts: siteParts(b.site, b.x, b.z, H) }; o.bld = siteBld(o, o.hp); return o; });
    def[side] = { units: [], objects, sams: [], wpns: [] };
  }
  const city = Object.fromEntries(SIDES.map((sd) => [sd, { kind: 'avia', groundH: H, topAt: H, los: () => true, waterAt: () => false, objects: def[sd].objects }]));
  const moving = { east: [], west: [] }; let rw = [];
  const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const unitById = (id) => { for (const sd of SIDES) { const u = def[sd].units.find((q) => q.id === id); if (u) return u; } return null; };
  const objById = (id) => { for (const sd of SIDES) { const o = def[sd].objects.find((q) => q.id === id); if (o) return o; } return null; };
  const spotNear = (side, x, z) => spots[side].find((s) => Math.hypot(s.x - x, s.z - z) < 5) || null;
  function addUnit(d) { // [id, сторона 0/1, ключ, x, z, курс, хозяин, флаги, боезапас, запас на перезарядки]
    const [id, si, key, x, z, yaw, owner, fl, ammo, reserve] = d, side = SIDES[si], S = SAM[key]; if (!S || unitById(id)) return;
    const u = { id, key, S, side, owner, pos: new THREE.Vector3(x, H(x, z) + 1.5, z), yaw, hp: S.hp, dead: !!(fl & 4), shown: !!(fl & 1), emit: !!(fl & 2), ammo: ammo ?? S.ammo, reserve: reserve ?? 0, reloadT: 0, lyaw: 0, lel: 0.35, setupT: fl & 8 ? 1 : 0 };
    const s = spotNear(side, x, z); if (s) { s.unit = u; u.spot = s; }
    def[side].units.push(u); GV.hooks.unitAdd(u); if (u.dead) GV.hooks.unitDestroyed(u);
    return u;
  }
  function dropSam(sm) { sm.dead = true; const g = GV.vis.msl.get(sm); if (g) { scene.remove(g); GV.vis.msl.delete(sm); } } /* ракета ЗРК исчезла без конца боевой части (взрыва нет) */
  function apply(m) {
    switch (m.t) {
      case 'gs': { // всё состояние (начало боя, вернулся в бой)
        for (const sd of SIDES) { for (const u of def[sd].units) GV.hooks.unitGone(u); def[sd].units.length = 0; for (const s of spots[sd]) s.unit = null;
          for (const sm of def[sd].sams) dropSam(sm); def[sd].sams.length = 0; for (const w of def[sd].wpns) { w.dead = true; GV.hooks.wpnEnd(w); } def[sd].wpns.length = 0; } /* летящее до этого состояния - убрать модели без взрывов (оружие в полёте при входе в бой не восстанавливается, видно новые gl / wl) */
        for (const d of m.U || []) addUnit(d);
        for (const [id, dead, mask] of m.O || []) { const o = objById(id); if (!o) continue; if (mask) bldFromMask(o, mask, null); o.dead = !!dead; const v = GV.vis.objs.get(o); if (v) v.dirty = true; }
        setMoving(m.MV); break; }
      case 'gu': { const u = addUnit(m.u); if (u && m.why) onEvent(m.why === 'spare' ? 'samSpare' : 'samReady', { side: u.side, u }); break; }
      case 'gn': for (const sd of SIDES) { for (const u of def[sd].units) if (u.owner === m.from) u.owner = m.to; for (const q of moving[sd]) if (q.owner === m.from) q.owner = m.to; } break; // место бота занял человек: его ЗРК - теперь этого игрока
      case 'gr': { const u = unitById(m.id); if (u) onEvent(m.k === 'spare' ? 'samSpare' : 'samReady', { side: u.side, u }); break; } // второй ЗРК развёрнут / развернулся после переезда
      case 'gx': { const u = unitById(m.id); if (!u || u.dead) break; u.dead = true; u.emit = false; GV.hooks.unitDestroyed(u); onEvent('unitDead', { side: u.side, u, owner: m.by }); break; }
      case 'gg': { const u = unitById(m.id); if (!u) break; const L = def[u.side].units; L.splice(L.indexOf(u), 1); if (u.spot) u.spot.unit = null; u.gone = true; GV.hooks.unitGone(u); break; }
      case 'go': { const o = objById(m.id); if (!o) break; const was = o.dead; bldFromMask(o, m.m || 0, { bldDestroyed: (oo, b) => GV.hooks.bldDestroyed(oo, b) }); if (m.d) o.dead = true;
        const v = GV.vis.objs.get(o); if (v) v.dirty = true; if (o.dead && !was) { GV.hooks.objectDestroyed(o); onEvent('objDead', { side: o.side, o, owner: m.by }); } break; }
      case 'gl': { const u = unitById(m.u); if (!u) break; u.shown = true; u.ammo = Math.max(0, u.ammo - 1);
        const sm = { id: m.id, unit: u, S: u.S, M: u.S.msl, ln: LNCH[u.key] || null, pos: V3(m.p), dir: V3(m.d), speed: m.v || 40, vel: new THREE.Vector3(), tb: m.tb ?? 0, dead: false, target: craftOf(m.tg), side: u.side };
        sm.vel.copy(sm.dir).multiplyScalar(sm.speed); def[u.side].sams.push(sm); GV.hooks.samLaunch(sm); break; }
      case 'ge': { for (const sd of SIDES) { const L = def[sd].sams, i = L.findIndex((q) => q.id === m.id); if (i < 0) continue; const sm = L[i]; L.splice(i, 1); sm.dead = true; if (m.p) sm.pos.fromArray(m.p); GV.hooks.samEnd(sm, !!m.hit); } break; }
      case 'wl': { const W = AG[m.k]; if (!W) break; const side = SIDES[m.s];
        const w = { id: m.id, key: m.k, W, pos: V3(m.p), dir: V3(m.d), vel: new THREE.Vector3(), speed: m.v || 0, dead: false, side, owner: m.o, rcs: W.rcs ?? 0.12, ir: W.kind === 'cruise' ? 0.35 : 0.15, t: 0 };
        w.vel.copy(w.dir).multiplyScalar(w.speed); def[side].wpns.push(w); GV.hooks.wpnRelease(w); break; }
      case 'we': { for (const sd of SIDES) { const L = def[sd].wpns, i = L.findIndex((q) => q.id === m.id); if (i < 0) continue; const w = L[i]; L.splice(i, 1); w.dead = true; if (m.i) w.intercepted = true; if (m.p) w.pos.fromArray(m.p); GV.hooks.wpnEnd(w); } break; }
      case 'gb': GV.hooks.explosion(V3(m.p), m.R, m.k || (m.a ? 'air' : 'ground')); onEvent('boom', { p: V3(m.p), R: m.R, air: !!m.a }); break;
      case 'gw': { // 2 раза в секунду: состояние комплексов и переезды; rw - СПО этого игрока
        for (const [id, ammo, fl, ly, le, rs] of m.U || []) { const u = unitById(id); if (!u) continue; u.ammo = ammo; if (rs !== undefined) u.reserve = rs; u.shown = !!(fl & 1); u.emit = !!(fl & 2); u.setupT = fl & 8 ? 1 : 0; u.lyaw = ly / 100; u.lel = le / 100; }
        setMoving(m.MV); rw = m.rw || []; break; }
    }
  }
  // переезды: [id, ключ, x, z, куда x, куда z, осталось с, хозяин]; раскрытый ЗРК противника - без цели и срока (null): куда встанет, не знаем -
  // «в пути» на месте, где он сейчас; встал - пропадает из переездов (на новой позиции снова скрыт до первого пуска)
  function setMoving(MV) {
    if (!MV) return;
    for (const sd of SIDES) { for (const s of spots[sd]) if (s.unit === 'moving') s.unit = null;
      moving[sd] = (MV[SIDES.indexOf(sd)] || []).map(([id, key, x, z, tx, tz, left, owner]) => { const to = tx === null || tx === undefined ? null : spotNear(sd, tx, tz); if (to && !to.unit) to.unit = 'moving';
        return { id, key, x, z, to: to || (tx === null || tx === undefined ? { x, z } : { x: tx, z: tz }), left: left ?? 0, owner, name: tr((SAM[key] && (SAM[key].short || SAM[key].name)) || key), at: performance.now() / 1000 }; }); }
  }
  // снимок (20 Гц): G - ракеты ЗРК [id, x, y, z, vx, vy, vz, цель], Wp - оружие [id, x, y, z, vx, vy, vz]
  function snap(G, Wp) {
    if (G) for (const [id, x, y, z, vx, vy, vz, tg] of G) for (const sd of SIDES) { const sm = def[sd].sams.find((q) => q.id === id); if (!sm) continue; sm.pos.set(x, y, z); sm.vel.set(vx, vy, vz); sm.speed = sm.vel.length(); if (sm.speed > 1) sm.dir.copy(sm.vel).divideScalar(sm.speed); sm.target = craftOf(tg); }
    if (Wp) for (const [id, x, y, z, vx, vy, vz] of Wp) for (const sd of SIDES) { const w = def[sd].wpns.find((q) => q.id === id); if (!w) continue; w.pos.set(x, y, z); w.vel.set(vx, vy, vz); w.speed = w.vel.length(); if (w.speed > 1) w.dir.copy(w.vel).divideScalar(w.speed); }
    // летящее, которого нет в снимке (пропущено ge / we, переподключение): убрать, если живёт не меньше 0,4 с (только что пущенное снимок мог не успеть)
    if (G) { const ids = new Set(G.map((q) => q[0])); for (const sd of SIDES) { const L = def[sd].sams; for (let i = L.length - 1; i >= 0; i--) if (!ids.has(L[i].id) && L[i].tb > 0.4) { dropSam(L[i]); L.splice(i, 1); } } }
    if (Wp) { const ids = new Set(Wp.map((q) => q[0])); for (const sd of SIDES) { const L = def[sd].wpns; for (let i = L.length - 1; i >= 0; i--) if (!ids.has(L[i].id) && L[i].t > 0.4) { const w = L[i]; L.splice(i, 1); w.dead = true; GV.hooks.wpnEnd(w); } } }
  }
  // между снимками - по скорости; следы и дым - как в одиночном бою
  function tick(dt) {
    for (const sd of SIDES) {
      for (const sm of def[sd].sams) { sm.pos.addScaledVector(sm.vel, dt); sm.tb += dt; GV.hooks.samTrail(sm); }
      for (const w of def[sd].wpns) { w.pos.addScaledVector(w.vel, dt); w.t += dt; if (w.speed > 1) GV.hooks.wpnTrail(w); }
    }
    GV.update(def);
  }
  const movingOf = (side) => moving[side].map((q) => ({ ...q, left: Math.max(0, Math.ceil(q.left - (performance.now() / 1000 - q.at))) }));
  function targets(side, arm = false) {
    const out = [];
    if (!arm) for (const o of def[side].objects) if (!o.dead) out.push({ kind: 'obj', o, pos: new THREE.Vector3(o.x, H(o.x, o.z) + 4, o.z), name: o.name });
    for (const u of def[side].units) if (!u.dead && (!arm || u.emit)) out.push({ kind: 'sam', u, pos: u.pos, name: tr(u.S.short || u.S.name) });
    return out;
  }
  const sideOfCraft = (a) => a.side || (a.team === 0 ? 'east' : 'west');
  const bombPoint = (a, W, out) => predictBomb(city[other(sideOfCraft(a))], W, a.pos, a.vel, null, out);
  // СПО - от сервера (rw: [номер ЗРК, 0 обзор / 1 захват / 2 пуск] и у нераскрытого - [.., пеленг от самолёта, код станции]); датчик пуска - ракеты ЗРК
  // по мне с работающим двигателем. Нераскрытый комплекс: места нет - точка по пеленгу в 20 км от самолёта (СПО показывает только направление)
  const RWS = ['search', 'track', 'launch'];
  const rwr = (a) => rw.map(([id, s, az, code]) => { const u = unitById(id);
    if (u || az === undefined || !a) return { u, state: RWS[s] || 'search' };
    return { u: { id, dead: false, hidden: true, pos: new THREE.Vector3(a.pos.x - Math.sin(az) * 20000, a.pos.y, a.pos.z - Math.cos(az) * 20000), S: { rwr: code || '' } }, state: RWS[s] || 'search' }; }).filter((q) => q.u && !q.u.dead);
  const mws = (a) => { const out = []; for (const sd of SIDES) for (const m of def[sd].sams) if (!m.dead && m.target === a && m.tb < (m.M.burn || 4) + 1.5) { const d = m.pos.distanceTo(a.pos); if (d < 9000) out.push({ m, d }); } return out; };
  const relocWhy = () => null;
  function relocate(side, u, s) { if (!u || !s) return tr('Позиция занята'); if (act.reloc) act.reloc(u.id, spots[side].indexOf(s)); return null; } /* решает сервер: отказ - deny, согласие - gg и gw */
  function release(a, key, opts) { if (act.ag) act.ag(key, opts || {}); return null; } /* сброс - команда серверу; оружие появится по wl */
  const baseDead = (side) => def[side].objects.every((o) => o.dead);
  return { def, bases: PL.bases, spots, plan: PL, mirror: true, apply, snap, tick, movingOf, targets, bombPoint, rwr, mws, relocWhy, relocate, release, baseDead, unitById, toMid: PL.toMid, interceptable, dispose: GV.dispose, visOf: (w) => GV.vis.wpn.get(w) || GV.vis.msl.get(w) || null };
}
