// Бой «Симулятора Летки»: ракеты, ловушки, пушка, урон, РЛС и ИИ — для любого числа аппаратов в любых командах.
// Без сцены, DOM и звука: всё видимое и слышимое делает хозяин боя через хуки ctx.fx (клиент — эффекты и HUD,
// онлайн-сервер — ничего или события по сети). Хуки вызываются ровно там, где раньше стоял код эффектов, поэтому
// порядок вызовов Math.random в одиночной игре не изменился (см. tools/drone-headless: контрольная сумма боя).
//
// ctx: {
//   mode()            — параметры режима (MODES.arcade / real / training),
//   opponents(owner)  — массив противников аппарата (живых и сбитых — мёртвых пропускаем сами),
//   targetable(t)     — можно ли сейчас бить по t (у клиента игрок после конца вылета — нельзя),
//   canAct(owner)     — может ли игрок сейчас ставить помехи (у клиента — только во время боя),
//   hurt(t, amount, by, msl) — урон по аппарату игрока (у него корпус, неуязвимость, конец вылета — это логика хозяина;
//                       by — чем, msl — ракета: онлайн-сервер по ней находит, кому засчитать сбитие),
//   remoteCM(owner)   — необязательно: true — ловушки owner только показываем (онлайн: увод ракет и срыв захвата решает сервер),
//   retarget          — необязательно: раз в столько секунд ИИ заново выбирает ближайшую цель (онлайн; в одиночной игре — только когда цель сбита),
//   sunDir, sunVis()  — направление на солнце и видно ли его (ранние ИК-ГСН уводятся на солнце),
//   fx: { ... }       — хуки, все необязательные (список — в NOOP_FX ниже),
//   tactics           — необязательно: ИИ «Авиа боя» (ниже, «ИИ: тактика»): свой навык у каждого бота, уход от ракет по типу ГСН, энергия,
//                       рельеф впереди, пуски по вероятности попадания, прикрытие своих и охота на штурмовиков; без него («Летка») - как было,
//   threat(e)         — необязательно (с tactics): ракета ЗРК наземной войны, летящая в e (ground-core.js samThreat), - бот уходит и от неё,
// }
// Аппарат игрока (живой человек): human = true, radar = { contacts: Map, lock, lostT, scanT, t }, flares/chaff, rcs().
// Аппарат ИИ: S (характеристики из AC), tgt (цель), stt (РЛС сопровождает tgt), cmFlare/cmChaff, msl (подвеска).
// Онлайн-аппарат (mp = true: бот или самолёт игрока под ИИ на сервере): урон по нему тоже уходит в ctx.hurt — корпус ведёт хозяин боя.
/* global THREE */
import { MISSILES } from '../missiles.js?v=20261212a';
import { WORLD, terrainH } from '../terrain-core.js?v=20261212a';
import { clamp, D2R, G0, rhoAt, makeCraft, fwdOf, localAngles, angleBetween, agl, flyStep, steerTo,
  seekerHeat, offTailDeg, irCanSee, isNotched, dlz, closingOf, turnToward, segHitsSphere } from './core.js?v=20261212a';

const rnd = Math.random;

// РЛС «Изделия»: дальность по цели с ЭПР refRcs, обзор ±az/±el, дальность «прожига» помех
export const RADAR = { range: 36000, refRcs: 5, az: 60 * D2R, el: 35 * D2R, burn: 16000 };

// Самолёты противника: класс (лётные данные — игровые) и у каждой подвески — свой реальный самолёт (models[i] → AC_MODEL:
// название и код на СПО; модель рисует клиент). Подвески: [внутр. L, внутр. R, внешн. L, внешн. R] (у босса — 6 точек).
export const AC = {
  fighter: { name: 'Истребитель', code: '21', hp: 100, rcs: 3, ir: 1.0, gmax: 8, wCap: 0.5, milAcc: 12, abAcc: 25, cd0: 1.44e-4, skill: 0.45, radarR: 28000, r: 9, pts: 1000, cm: 12,
    loadouts: [['r3s', 'r3s', 'r60m', 'r60m'], ['r60m', 'r60m', 'r60m', 'r60m'], ['r27r', 'r27r', 'r73', 'r73'], ['aim120c', 'aim120c', 'aim9l', 'aim9l'], ['aim120c', 'aim120c', 'iris_t', 'iris_t']],
    models: ['e_mig21', 'e_mig21', 'mig29', 'f16', 'e_gripen'] }, // МиГ-21бис; МиГ-29 (Р-27Р, Р-73); F-16 (AMRAAM, AIM-9L); Gripen (AMRAAM, IRIS-T)
  interceptor: { name: 'Перехватчик', code: '31', hp: 130, rcs: 6, ir: 1.3, gmax: 6.5, wCap: 0.4, milAcc: 14, abAcc: 30, cd0: 1.3e-4, skill: 0.55, radarR: 36000, r: 12, pts: 1200, cm: 16,
    loadouts: [['r33', 'r33', 'r60m', 'r60m'], ['r33', 'r33', 'r73', 'r73'], ['r33', 'r33', 'r77', 'r77'], ['r27er', 'r27er', 'r73', 'r73'], ['aim7m', 'aim7m', 'aim9l', 'aim9l']],
    models: ['e_mig31', 'e_mig31', 'e_mig31', 'su30', 'f18'] }, // МиГ-31 (Р-33; БМ — Р-73 / Р-77); Су-30 (Р-27ЭР); F/A-18 (Sparrow, AIM-9L)
  ace: { name: 'Малозаметный', code: '57', hp: 110, rcs: 1.2, ir: 0.9, gmax: 9, wCap: 0.55, milAcc: 14, abAcc: 28, cd0: 1.35e-4, skill: 0.85, radarR: 34000, r: 10, pts: 2500, cm: 24,
    loadouts: [['r77', 'r77', 'r73', 'r73'], ['r77', 'r77', 'r77', 'r77'], ['aim120c', 'aim120c', 'aim9x', 'aim9x'], ['aim120c', 'aim120c', 'aim120c', 'aim120c']],
    models: ['e_su57', 'e_su57', 'e_f22', 'e_f35'] }, // все — во внутренних отсеках: Су-57 (Р-77, Р-73), F-22 (AMRAAM, AIM-9X), F-35A (AMRAAM)
  boss: { name: 'Ту-22М3', code: 'ТУ', hp: 450, rcs: 25, ir: 1.8, gmax: 3, wCap: 0.18, milAcc: 8, abAcc: 10, cd0: 1.6e-4, skill: 0.6, radarR: 45000, r: 26, pts: 6000, cm: 60, jam: true,
    loadouts: [[null, null, null, null, null, null]], models: ['e_tu22m3'], tailGun: true }, // ракет «воздух–воздух» нет: РЭБ, ловушки и кормовая ГШ-23 с радиоприцелом
};

// реальный самолёт подвески: название и код на СПО
export const AC_MODEL = { e_mig21: ['МиГ-21', '21'], mig29: ['МиГ-29', '29'], f16: ['F-16', '16'], e_gripen: ['Gripen', '39'], e_mig31: ['МиГ-31', '31'], su30: ['Су-30', '30'],
  f18: ['F/A-18', '18'], e_su57: ['Су-57', '57'], e_f22: ['F-22', '22'], e_f35: ['F-35', '35'], e_tu22m3: ['Ту-22М3', 'ТУ'] };

// ЭПР аппарата: у игрока растёт с внешней подвеской (функция), у ИИ — из характеристик
export function rcsOf(t) { return typeof t.rcs === 'function' ? t.rcs() : t.S.rcs; }
export function detectR(e) { return RADAR.range * Math.min(1.4, Math.pow(rcsOf(e) / RADAR.refRcs, 0.25)); }

const NOOP_FX = {
  launchPos(owner, key, slot, out) { out.copy(owner.pos); }, // откуда стартует ракета (у клиента — с пилона)
  launched() {}, motor() {}, trail() {}, pitbull() {}, detonated() {}, missileResult() {},
  cmEmpty() {}, cmDrop() {}, aiCM() {}, lockBroken() {}, cm() {},
  hit() {}, killed() {}, shot() {}, bulletHit() {}, bulletOff() {},
  spawned() {}, aiVisual() {}, radarLost() {},
};

export function createBattle(ctx) {
  const fx = { ...NOOP_FX, ...(ctx.fx || {}) };
  // земля и арена: по умолчанию - «Летки»; другой хозяин боя («Авиа бой») даёт свои: ctx.ground(x, z), ctx.world { R, CEIL, cx, cz }
  const groundAt = ctx.ground || terrainH, W_ = ctx.world || WORLD, WCX = W_.cx || 0, WCZ = W_.cz || 0;
  const targetable = ctx.targetable || (() => true);
  const canAct = ctx.canAct || (() => true);
  const missiles = [], cms = [], bullets = [];
  const SM = !!ctx.tactics; let clockT = 0; /* время боя: идёт в updateCMs (его зовут раз за шаг и клиент, и сервер) */
  for (let i = 0; i < (ctx.bullets || 180); i++) bullets.push({ on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, owner: null, target: null, prev: new THREE.Vector3() });
  const T1 = new THREE.Vector3(), T2 = new THREE.Vector3(), T3 = new THREE.Vector3(), TG = new THREE.Vector3();

  // ═════════════ РЛС игрока ═════════════
  function radarSees(o, e) {
    const rel = T1.copy(e.pos).sub(o.pos), d = rel.length();
    const [az, el] = localAngles(o, rel);
    const RS = o.radarSpec || RADAR; // своя РЛС у самолёта игрока («Авиа бой»: aam.js AVIA_AC), иначе - «Изделия»
    if (Math.abs(az) > RS.az || Math.abs(el) > RS.el) return false;
    if (e.jam && d > RS.burn) return 'jam';
    if (d > (o.radarSpec ? RS.range * Math.min(1.4, Math.pow(rcsOf(e) / RADAR.refRcs, 0.25)) : detectR(e))) return false;
    if (isNotched(o.pos, e)) return 'notch';
    return true;
  }
  function updateRadar(o, dt) {
    const radar = o.radar;
    radar.t += dt; radar.scanT -= dt;
    if (radar.scanT <= 0) {
      radar.scanT = 0.25;
      for (const e of ctx.opponents(o)) {
        if (e.dead) continue;
        const s = radarSees(o, e);
        if (s === true || s === 'jam') {
          const [az] = localAngles(o, T1.copy(e.pos).sub(o.pos));
          radar.contacts.set(e, { t: radar.t, az, r: e.pos.distanceTo(o.pos), alt: e.pos.y, jam: s === 'jam' });
        }
      }
      for (const [e, c] of radar.contacts) if (e.dead || radar.t - c.t > 2) radar.contacts.delete(e);
    }
    const L = radar.lock;
    if (L) {
      if (L.dead) radar.lock = null;
      else if (radarSees(o, L) === true) radar.lostT = 0;
      else { radar.lostT += dt; if (radar.lostT > 0.8) { radar.lock = null; fx.radarLost(o); } }
    }
  }
  // радиокоррекция: РЛС игрока (сопровождение или свежая отметка обзора) «видит» цель
  function radarDatalink(o, t) { const r = o.radar, c = r.contacts.get(t); return r.lock === t || (c && !c.jam && r.t - c.t < 0.6); }
  // РЛС аппарата o сопровождает t (подсвет для ПАРЛ, СПО цели слышит захват)
  function lockedOn(o, t) { return o.human ? o.radar.lock === t : (!o.dead && o.stt && o.tgt === t); }

  // ═════════════ Ракеты ═════════════
  // slot — точка подвески (клиент берёт с неё модель ракеты и положение пилона); null — старт из центра аппарата
  function launchMissile(owner, key, target, slot) {
    const M_ = MISSILES[key];
    const pos = new THREE.Vector3();
    fx.launchPos(owner, key, slot, pos);
    const dir = fwdOf(owner, new THREE.Vector3());
    const m = { key, M: M_, owner, target, pos, dir, speed: owner.speed, t: 0, flown: 0, active: false, lost: false, decoy: null, dead: false,
      lastKnown: target ? target.pos.clone() : owner.pos.clone().addScaledVector(dir, 5000), lastVel: target ? target.vel.clone() : new THREE.Vector3(), notchT: 0, trailT: 0, hit: false, seenBy: new Set() };
    missiles.push(m);
    fx.launched(m, slot);
    return m;
  }
  function missileDatalink(m, T) {
    if (T.jam) return true; // наведение на источник помех
    return m.owner.human ? radarDatalink(m.owner, T) : lockedOn(m.owner, T);
  }
  function updateMissile(m, dt) {
    const M_ = m.M; m.t += dt;
    const tb = m.t - M_.drop;
    if (tb < 0) { // сброс с пилона
      m.pos.addScaledVector(m.dir, m.speed * dt); m.pos.y -= 14 * m.t * dt * 4; return;
    }
    const acc = tb < M_.burn ? M_.acc : (M_.sustain && tb < M_.burn + M_.sustain.t ? M_.sustain.acc : 0);
    const motor = acc > 0;
    fx.motor(m, motor, tb);
    // ── наведение ──
    const T = m.target, alive = T && !T.dead && targetable(T);
    let aim = null, avel = null;
    if (m.decoy) { aim = m.decoy.pos; avel = m.decoy.vel; if (m.decoy.life <= 0) { m.decoy = null; m.lost = true; m.why = m.why || 'decoy'; } }
    else if (!m.lost) {
      if (M_.kind === 'ir') {
        if (!T && M_.ir.loal && tb > 0.4) { // захват после пуска
          let best = null, bd = 1e9;
          for (const e of ctx.opponents(m.owner)) { if (e.dead || !irCanSee(M_, e, m.pos, m.dir, 35)) continue; const d = e.pos.distanceTo(m.pos); if (d < bd) { bd = d; best = e; } }
          if (best) m.target = best;
        } else if (alive) {
          TG.copy(T.pos).sub(m.pos);
          const gimbal = M_.ir.fov >= 45 ? 80 : 40;
          if (angleBetween(m.dir, TG) > gimbal * D2R || (M_.ir.aspect < 180 && offTailDeg(T, m.pos) > M_.ir.aspect + 15)) { m.lost = true; m.why = 'gimbal'; }
          else if (M_.ir.sun && ctx.sunVis() && angleBetween(m.dir, ctx.sunDir) < 10 * D2R) { m.lost = true; m.why = 'sun'; } // ранняя ГСН «увелась» на солнце
          else { aim = T.pos; avel = T.vel; }
        }
      } else if (M_.kind === 'sarh') {
        const illuminated = alive && lockedOn(m.owner, T);
        if (illuminated) {
          if (isNotched(m.pos, T)) { m.notchT += dt; if (m.notchT > 0.4 + 1.2 * M_.eccm) { m.lost = true; m.why = 'notch'; } } else m.notchT = Math.max(0, m.notchT - dt);
          aim = T.pos; avel = T.vel;
        }
      } else {
        if (!m.active) {
          if (alive && missileDatalink(m, T)) { m.lastKnown.copy(T.pos); m.lastVel.copy(T.vel); }
          else m.lastKnown.addScaledVector(m.lastVel, dt);
          aim = m.lastKnown; avel = m.lastVel;
          if (m.pos.distanceTo(m.lastKnown) < M_.pitbull) { m.active = true; fx.pitbull(m); }
        }
        if (m.active && alive) {
          TG.copy(T.pos).sub(m.pos); const d = TG.length();
          if (d > M_.pitbull * 1.7 || angleBetween(m.dir, TG) > 60 * D2R) { m.lost = true; m.why = 'gimbal'; }
          else {
            if (isNotched(m.pos, T)) { m.notchT += dt; if (m.notchT > 0.4 + 1.2 * M_.eccm) { m.lost = true; m.why = 'notch'; } } else m.notchT = Math.max(0, m.notchT - dt);
            aim = T.pos; avel = T.vel;
          }
        }
      }
    }
    let lat = 0;
    if (aim) {
      const d = m.pos.distanceTo(aim), tgo = d / Math.max(200, m.speed);
      TG.copy(aim).addScaledVector(avel, tgo * 0.95).sub(m.pos).normalize();
      const gEff = M_.g * G0 * Math.pow(clamp(m.speed / M_.vmin, 0.3, 1), 2);
      lat = turnToward(m.dir, TG, gEff / Math.max(150, m.speed) * dt) / dt * m.speed;
    }
    const rho = rhoAt(m.pos.y);
    m.speed += (acc - M_.kd * 1e-4 * rho * m.speed * m.speed - 0.1 * lat - G0 * m.dir.y) * dt;
    const step = m.speed * dt; m.flown += step;
    m.pos.addScaledVector(m.dir, step);
    // скорость сближения с целью: после выгорания ракета, которая не догоняет, «сдыхает» (исчерпала энергию)
    if (T && !T.dead) {
      const dNow = m.pos.distanceTo(T.pos);
      if (m.dPrev !== undefined) m.closing = (m.dPrev - dNow) / dt;
      m.dPrev = dNow;
      if (!motor && m.closing !== undefined && m.closing < 15) { m.slowT = (m.slowT || 0) + dt; if (m.slowT > 2.5 && !m.lost) { m.lost = true; m.spent = true; m.why = 'energy'; } }
      else m.slowT = 0;
    }
    if (m.spent && (m.spentT = (m.spentT || 0) + dt) > 1.5) { detonate(m, false); return; }
    // след
    m.trailT -= dt;
    if (motor && m.trailT <= 0) { m.trailT = 0.025; fx.trail(m, tb); }
    // неконтактный взрыватель: сближение внутри кадра
    if (m.flown > M_.rmin * 0.6) {
      for (const e of ctx.opponents(m.owner)) {
        if (e.dead) continue;
        const px = e.pos.x - m.pos.x, py = e.pos.y - m.pos.y, pz = e.pos.z - m.pos.z;
        if (px * px + py * py + pz * pz > 600 * 600) continue;
        const vx = e.vel.x - m.dir.x * m.speed, vy = e.vel.y - m.dir.y * m.speed, vz = e.vel.z - m.dir.z * m.speed;
        const qx = px - vx * dt, qy = py - vy * dt, qz = pz - vz * dt; // положение в начале кадра
        const vv = vx * vx + vy * vy + vz * vz || 1e-6;
        const ts = clamp(-(qx * vx + qy * vy + qz * vz) / vv, 0, dt);
        const rx = qx + vx * ts, ry = qy + vy * ts, rz = qz + vz * ts, dmin = Math.hypot(rx, ry, rz);
        if (dmin < e.r * 0.4 + M_.blast * 0.7) { m.pos.set(e.pos.x - rx, e.pos.y - ry, e.pos.z - rz); detonate(m, true); return; }
      }
      if (m.decoy && m.pos.distanceTo(m.decoy.pos) < 20) { detonate(m, false); return; }
    }
    if (m.pos.y < groundAt(m.pos.x, m.pos.z) || (!motor && m.speed < Math.max(220, M_.vmin * 0.75)) || m.t > M_.life) detonate(m, false);
  }
  function detonate(m, dealDamage) {
    if (m.dead) return;
    m.dead = true;
    fx.detonated(m, dealDamage);
    if (!dealDamage) { fx.missileResult(m, false); return; }
    let hitAny = false;
    for (const e of ctx.opponents(m.owner)) {
      if (e.dead) continue;
      const d = Math.max(0, e.pos.distanceTo(m.pos) - e.r * 0.4);
      if (d < m.M.blast) { damage(e, m.M.dmg * Math.pow(1 - d / m.M.blast, 0.6), m.M.short, m); hitAny = true; if (e.human) m.hitPlayer = true; }
    }
    fx.missileResult(m, hitAny);
  }

  // ═════════════ Контрмеры: ЛТЦ и дипольные отражатели ═════════════
  const CM_ROLL = 1.5; // с между бросками увода одной ракеты
  function dropCM(owner, type) {
    if (owner.human) {
      if (!canAct(owner)) return;
      if (type === 'flare' ? owner.flares <= 0 : owner.chaff <= 0) { fx.cmEmpty(owner, type); return; }
      if (type === 'flare') owner.flares -= 2; else owner.chaff -= 2;
      fx.cmDrop(owner, type);
    } else {
      if (type === 'flare' ? owner.cmFlare <= 0 : owner.cmChaff <= 0) return;
      if (type === 'flare') owner.cmFlare -= 2; else owner.cmChaff -= 2;
      fx.aiCM(owner, type);
    }
    const last = spawnCMs(owner, type);
    if (ctx.remoteCM && ctx.remoteCM(owner)) return;
    // ракеты, наведённые на owner, могут переключиться на ловушку / отражатели; бросок увода - не чаще раза в CM_ROLL с на ракету (Mark 2026-12-03: частые пачки не множат шанс)
    for (const m of missiles) {
      if (m.dead || m.target !== owner || m.decoy || m.lost || m.pos.distanceTo(owner.pos) > 7000) continue;
      const ir = type === 'flare' && m.M.kind === 'ir', rad = type === 'chaff' && m.M.kind !== 'ir' && (m.M.kind === 'sarh' || m.active);
      if (!ir && !rad) continue;
      if (m.cmRoll != null && m.t - m.cmRoll < CM_ROLL) continue;
      m.cmRoll = m.t;
      if (ir) {
        const heat = seekerHeat(owner, m.pos);
        if (rnd() < clamp((1 - m.M.ir.irccm) * 1.7 / (1.7 + heat), 0, 0.92)) { m.decoy = last; m.why = 'flare'; }
      } else {
        if (rnd() < (1 - m.M.eccm) * (isNotched(m.pos, owner) ? 0.85 : 0.22)) { m.decoy = last; m.why = 'chaff'; }
      }
    }
    if (type === 'chaff') { // срыв сопровождения РЛС противников
      for (const o of ctx.opponents(owner)) {
        if (o.human) {
          if (o.radar.lock === owner && rnd() < (isNotched(o.pos, owner) ? 0.8 : 0.15)) { o.radar.lock = null; fx.lockBroken(o); }
        } else if (o.stt && o.tgt === owner && !o.dead && rnd() < (isNotched(o.pos, owner) ? 0.8 : 0.2) * (1 - 0.3 * o.skill)) { o.stt = false; o.sttCD = 2; }
      }
    }
  }
  // пара ловушек из-под owner (только сами ловушки — без счётчиков и увода ракет); возвращает последнюю
  function spawnCMs(owner, type) {
    let last = null;
    for (let k = 0; k < 2; k++) {
      const c = { type, owner, pos: owner.pos.clone(), vel: owner.vel.clone().multiplyScalar(0.8).add(new THREE.Vector3((rnd() - 0.5) * 30, -20 - rnd() * 15, (rnd() - 0.5) * 30)), life: type === 'flare' ? 4 : 3.5, pk: k === 1 }; // pk - последняя в пачке (по ней бросок увода до пуска)
      cms.push(c); last = c;
    }
    while (cms.length > 160) cms.shift();
    return last;
  }
  // ЛТЦ до пуска (Mark 2026-12-03): ИК-ГСН, которая держит цель t, может перескочить на свежую ловушку (моложе 1,5 с) рядом с целью (строб LURE_GATE).
  // Бросок - один раз на пачку и ГСН (who), шанс - как увод летящей ракеты. Вернёт ловушку, на которой ГСН (пока горит), или null.
  const LURE_GATE = 5 * D2R, LV1 = new THREE.Vector3(), LV2 = new THREE.Vector3();
  function lureFlare(M_, t, from, who) {
    if (!t || !M_ || M_.kind !== 'ir') return null;
    let p = -1;
    for (let i = cms.length - 1; i >= 0; i--) {
      const c = cms[i]; if (c.type !== 'flare' || c.owner !== t || !c.pk || c.life <= 0) continue;
      const r = c.lure || (c.lure = new Map());
      if (!r.has(who)) {
        if (c.life < 2.5 || angleBetween(LV1.copy(c.pos).sub(from), LV2.copy(t.pos).sub(from)) > LURE_GATE) continue;
        if (p < 0) p = clamp((1 - M_.ir.irccm) * 1.7 / (1.7 + seekerHeat(t, from)), 0, 0.92);
        r.set(who, rnd() < p);
      }
      if (r.get(who)) return c;
    }
    return null;
  }
  // диполи при захвате РЛС (Mark 2026-12-03): свежая пачка (моложе 1,2 с) цели t может «забрать» захват - шанс 35 %, в провале 80 %; бросок один раз на пачку и РЛС
  function chaffSpoils(t, from, who) {
    for (let i = cms.length - 1; i >= 0; i--) {
      const c = cms[i]; if (c.type !== 'chaff' || c.owner !== t || !c.pk || c.life < 2.3) continue;
      const r = c.lure || (c.lure = new Map());
      if (!r.has(who)) r.set(who, rnd() < (isNotched(from, t) ? 0.8 : 0.35));
      if (r.get(who)) return c;
    }
    return null;
  }
  function updateCMs(dt) {
    clockT += dt;
    for (let i = cms.length - 1; i >= 0; i--) {
      const c = cms[i]; c.life -= dt;
      c.vel.multiplyScalar(Math.max(0, 1 - (c.type === 'flare' ? 0.9 : 2.5) * dt)); c.vel.y -= (c.type === 'flare' ? 8 : 2) * dt;
      c.pos.addScaledVector(c.vel, dt);
      fx.cm(c);
      if (c.life <= 0) cms.splice(i, 1);
    }
  }

  // ═════════════ Урон и сбитие ═════════════
  // by — чем (для ленты сбитых), msl — ракета (дальний пуск даёт бонус очков), src — кто стрелял (пушка)
  function damage(e, amount, by, msl, src) {
    if (e.dead) return;
    if (e.human || e.mp) { ctx.hurt(e, amount * ctx.mode().dmgTaken, by, msl, src); return; }
    e.hp -= amount;
    fx.hit(e, amount, by);
    if (e.hp <= 0) kill(e, by, msl);
  }
  function kill(e, by, msl) { e.dead = true; fx.killed(e, by, msl); }

  // ═════════════ Пушка ═════════════
  // dir — направление ствола (по умолчанию — нос; кормовая установка — своё), off — вынос дульного среза от центра, spread — рассеивание
  function fireBullet(owner, target, dmg, dir = null, off = 9, spread = 6) {
    const b = bullets.find((x) => !x.on); if (!b) return;
    if (dir) T3.copy(dir); else fwdOf(owner, T3);
    b.on = true; b.life = 1.6; b.owner = owner; b.target = target; b.dmg = dmg;
    b.pos.copy(owner.pos).addScaledVector(T3, off); b.pos.y -= 0.4;
    b.prev.copy(b.pos);
    b.vel.copy(T3).multiplyScalar(1050).add(owner.vel);
    T1.set((rnd() - 0.5) * spread, (rnd() - 0.5) * spread, (rnd() - 0.5) * spread); b.vel.add(T1); // рассеивание
    fx.shot(b);
  }
  function updateBullets(dt) {
    const gunHome = ctx.mode().gunHome;
    for (const b of bullets) {
      if (!b.on) continue;
      b.life -= dt; b.prev.copy(b.pos);
      if (gunHome > 0 && b.target && !b.target.dead && b.owner.human) { // лёгкое «доведение» — прощает мелкие ошибки прицеливания
        T1.copy(b.target.pos).sub(b.pos).normalize().multiplyScalar(b.vel.length());
        b.vel.lerp(T1, Math.min(1, gunHome * dt));
      }
      b.vel.y -= G0 * dt;
      b.pos.addScaledVector(b.vel, dt);
      let hit = false;
      for (const e of ctx.opponents(b.owner)) {
        if (e.dead) continue;
        if (segHitsSphere(b.prev, b.pos, e.pos, e.r + 2)) { fx.bulletHit(b, e); if (b.dmg) damage(e, b.dmg, 'ПУШКА', undefined, b.owner); hit = true; break; } // dmg 0 — только трассер
      }
      const p = b.pos;
      if (!hit && p.y < groundAt(p.x, p.z)) hit = true;
      if (hit || b.life <= 0) { b.on = false; fx.bulletOff(b); }
    }
  }

  // ═════════════ ИИ ═════════════
  // ближайший живой противник
  function pickTarget(e) {
    let best = null, bd = Infinity;
    for (const o of ctx.opponents(e)) { if (o.dead) continue; const d = o.pos.distanceToSquared(e.pos); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  function spawnAI(type, pos, yaw, leader, off, team = 1) {
    const S = AC[type], i = (rnd() * S.loadouts.length) | 0, lo = S.loadouts[i], model = S.models && S.models[i], nm = model && AC_MODEL[model];
    return spawnCraft(type, nm ? { ...S, name: nm[0], code: nm[1] } : S, lo, pos, yaw, leader, off, team, model);
  }
  // аппарат ИИ с характеристиками S (как в AC) и подвеской lo (ключи ракет, null — пусто)
  function spawnCraft(type, S, lo, pos, yaw, leader, off, team = 1, model = null) {
    const e = makeCraft({ ...aiFields(type, S, lo, team), leader, off }); e.model = model;
    e.pos.copy(pos); e.yaw = yaw; e.speed = type === 'boss' ? 220 : 260;
    fwdOf(e, e.vel).multiplyScalar(e.speed);
    if (SM) e.nest = pos.clone(); /* «свой угол» карты - откуда взлетел (угроза ему - повод перехватить) */
    e.tgt = pickTarget(e);
    fx.spawned(e);
    return e;
  }
  // поля «мозгов» ИИ — ими же онлайн-сервер отдаёт боту самолёт игрока (Object.assign поверх аппарата)
  function aiFields(type, S, lo, team) {
    const mode = ctx.mode();
    const f = { type, team, S, msl: lo.map((k) => (k ? { key: k } : null)), hp: S.hp, gmax: S.gmax, wCap: S.wCap, agil: 2 + S.skill * mode.aiSkill * 2.5, milAcc: S.milAcc, abAcc: S.abAcc, cd0: S.cd0,
      ir: S.ir, r: S.r, jam: !!S.jam, cmFlare: S.cm, cmChaff: S.cm, skill: S.skill * mode.aiSkill,
      state: 'ingress', thinkT: rnd() * 0.3, stt: false, sttLostT: 0, sttCD: 0, mslCD: 6 + rnd() * 6, cmT: 0, crank: rnd() < 0.5 ? 1 : -1, reactT: 0, threat: null,
      gunT: 0, want: new THREE.Vector3(0, 0, -1), wantAB: false };
    // тактика: у каждого свой навык (±0,18 от навыка самолёта), манера - дальний бой (держит дистанцию, пускает и отворачивает) или ближний
    // (идёт на сближение); без ракет с РЛ ГСН - только ближний
    if (SM) { f.skill = clamp(f.skill + (rnd() - 0.5) * 0.36, 0.08, 1); f.agil = 2 + f.skill * 2.5; f.style = rnd() < 0.5 && lo.some((k) => k && MISSILES[k] && MISSILES[k].kind !== 'ir') ? 'bvr' : 'wvr'; f.ease = 1; f.rtT = rnd() * 2; }
    return f;
  }
  const AS_A = new THREE.Vector3(), AS_B = new THREE.Vector3(), AI_TOP = new THREE.Vector3();
  function aiSees(e, t) { // РЛС ИИ видит цель t?
    const rel = AS_A.copy(t.pos).sub(e.pos), d = rel.length();
    fwdOf(e, AS_B);
    if (angleBetween(AS_B, rel) > 60 * D2R) return false;
    if (d > e.S.radarR * Math.pow(rcsOf(t) / 5, 0.25)) return false;
    return !isNotched(e.pos, t);
  }
  function aiLaunch(e, key) {
    const i = e.msl.findIndex((x) => x && x.key === key); if (i < 0) return;
    const slot = e.msl[i]; e.msl[i] = null;
    return launchMissile(e, key, e.tgt, slot);
  }
  function aiThink(e) {
    if (SM) { e.ease = 1; e.lowFly = false; if ((e.rtT = (e.rtT || 0) - 0.25) <= 0 || !e.tgt || e.tgt.dead) { e.rtT = 1.6 + rnd(); const t = pickSmart(e); if (t !== e.tgt) { e.tgt = t; e.stt = false; } } } /* тактика: цель - по угрозе своим, раз в ~2 с */
    else if (ctx.retarget && (e.rtT = (e.rtT || 0) - 0.25) <= 0 && e.tgt && !e.tgt.dead) { e.rtT = ctx.retarget; const t = pickTarget(e); if (t !== e.tgt) { e.tgt = t; e.stt = false; } }
    if (!e.tgt || e.tgt.dead) { const t = pickTarget(e); if (t !== e.tgt) { e.tgt = t; e.stt = false; } }
    const p = e.tgt;
    if (!p) { if (e.mission && ctx.mission && ctx.mission(e)) { safety(e); return; } fwdOf(e, e.want); e.want.y = 0; e.wantAB = false; safety(e); return; } // противников нет — патруль (бот со своей задачей - по ней)
    const toP = AI_TOP.copy(p.pos).sub(e.pos), d = toP.length();
    const sees = aiSees(e, p);
    // ── угрозы: ракеты противника, летящие в e (что «знает» его СПО / что видно глазами) ──
    let threat = null, tD = 1e9;
    for (const m of missiles) {
      if (m.dead || m.target !== e || m.owner.team === e.team || m.lost || m.decoy) continue;
      const md = m.pos.distanceTo(e.pos);
      let known = m.seenBy.has(e);
      if (!known) {
        if (m.M.kind === 'arh' && m.active) known = true;                              // СПО слышит активную ГСН
        else if (m.M.kind !== 'ir' && lockedOn(m.owner, e) && m.t < 6) known = true;   // пуск при захвате
        else if (m.M.kind === 'sarh' && lockedOn(m.owner, e)) known = true;            // подсвет
        else if (md < 4000 && rnd() < e.skill * 0.35) known = true;                    // увидел дымный след
        if (known) m.seenBy.add(e);
      }
      if (known && md < tD) { threat = m; tD = md; }
    }
    if (SM && ctx.threat) { const x = ctx.threat(e); if (x && x.extD < tD && (x.ext !== 'ir' || x.extD < 3500)) { threat = x; tD = x.extD; } } // ракета ЗРК: РЛ - СПО слышит пуск, ИК - видна вблизи
    if (threat && tD < (SM ? (thrKind(threat) === 'ir' ? 6000 : 20000) : threat.M.kind === 'ir' ? 5000 : 15000)) {
      if (e.threat !== threat) { e.threat = threat; e.reactT = SM ? Math.pow(1 - e.skill, 1.5) * 2.2 * (0.4 + rnd()) : (1 - e.skill) * 1.4; if (SM) e.defMode = defModeOf(e, threat, tD); }
      e.reactT -= 0.25;
      if (e.reactT <= 0 && (!SM || tD < (thrKind(threat) === 'ir' ? 5000 : e.defMode === 'drag' ? 20000 : 15000))) e.state = 'defend';
    } else { e.threat = null; if (e.state === 'defend') e.state = 'engage'; }
    if (SM && e.state === 'defend') { defendSmart(e, e.threat, tD); safety(e); return; }
    // ── оборона: выход на траверз (в доплеровский провал), снижение, контрмеры ──
    if (e.state === 'defend') {
      const m = e.threat;
      T2.copy(e.pos).sub(m.pos); T2.y = 0; T2.normalize();
      const perp = T3.set(-T2.z, 0, T2.x); fwdOf(e, TG);
      if (perp.dot(TG) < 0) perp.negate();
      e.want.copy(perp); e.want.y = agl(e) > 1500 ? -0.3 : 0.05;
      e.wantAB = m.M.kind !== 'ir';
      if (tD < 1800) { e.want.addScaledVector(T2, -0.4).normalize(); } // в последний момент — резкий доворот на ракету
      if (e.cmT <= 0) {
        if (m.M.kind === 'ir' && tD < 3500) { dropCM(e, 'flare'); e.cmT = 0.7 - e.skill * 0.3; }
        else if (m.M.kind !== 'ir' && tD < 7000) { dropCM(e, 'chaff'); e.cmT = 0.9 - e.skill * 0.3; }
      }
      safety(e); return;
    }
    // ── своя задача бота («Авиа бой», штурмовка: ctx.mission задаёт курс e.want, пока ведёт бот к цели и домой); true - курс задан, бой - только оборона выше
    if (e.mission && ctx.mission && ctx.mission(e)) { safety(e); return; }
    // ── домой (поле e.home - «Авиа бой», одиночный бой): ракет нет и своих в воздухе нет - на свой аэродром (там combat.js его снимает: сел, перезаряжается) ──
    if (e.home && !e.msl.some(Boolean) && !missiles.some((m) => !m.dead && m.owner === e)) {
      e.state = 'rtb'; e.stt = false; T3.copy(e.home).sub(e.pos); const hd = Math.hypot(T3.x, T3.z) || 1;
      e.want.set(T3.x / hd, clamp((e.home.y - e.pos.y) / 5000, -0.25, 0.25), T3.z / hd).normalize(); e.wantAB = false; safety(e); return;
    }
    // ── сопровождение ──
    const hasR = e.msl.some((x) => x && MISSILES[x.key].kind !== 'ir');
    const hasIR = e.msl.some((x) => x && MISSILES[x.key].kind === 'ir');
    let guiding = 0; for (const m of missiles) if (!m.dead && m.owner === e && !m.lost && (m.M.kind === 'sarh' || (m.M.kind === 'arh' && !m.active))) guiding++;
    const radarKey = hasR ? e.msl.find((x) => x && MISSILES[x.key].kind !== 'ir').key : null;
    const rK = radarKey && dlz(MISSILES[radarKey], e.pos.y, e.speed, closingOf(p, e.pos));
    const launchR = rK ? rK.rne + (rK.rmax - rK.rne) * (0.55 - 0.35 * e.skill) : 0;
    const sttR = SM && rK ? rK.rmax * 0.9 : launchR * 1.25; /* тактика: захват раньше - пуск решает вероятность попадания (ниже) */
    if (sees && e.sttCD <= 0 && (guiding || (hasR && d < sttR))) { if (!e.stt) { e.stt = true; e.sttLostT = 0; } }
    else if (!guiding && !(hasR && d < sttR)) e.stt = false;
    // ── пуски ──
    fwdOf(e, T2);
    const off = angleBetween(T2, toP);
    const maxInFlight = e.type === 'boss' ? 2 : 1;
    // вторая ракета залпа (Mark 2026-12-03: «боты пускают по две ракеты»): через ~0,5 с после первой, той же, если цель та же и ещё в поле
    if (e.salvo) {
      const s2 = e.salvo; s2.t -= 0.25;
      if (s2.t <= 0) {
        e.salvo = null; const M2 = MISSILES[s2.key];
        if (p === s2.tgt && !p.dead && d > M2.rmin && (M2.kind === 'ir' ? irCanSee(M2, p, e.pos, T2, Math.min(M2.ir.fov, 30)) : e.stt && off < 30 * D2R)) {
          const fl = M2.kind === 'ir' ? lureFlare(M2, p, e.pos, e) : null, m2 = aiLaunch(e, s2.key); if (m2 && fl) { m2.decoy = fl; m2.why = 'flare'; }
        }
      }
    }
    const salvo = (key) => { if (e.msl.some((x) => x && x.key === key)) e.salvo = { key, tgt: p, t: 0.5 }; };
    if (SM) aiFire(e, p, d, off, T2, radarKey, rK, hasIR, guiding, maxInFlight);
    else if (e.mslCD <= 0 && radarKey && e.stt && guiding < maxInFlight && d < launchR && d > MISSILES[radarKey].rmin && off < 25 * D2R) {
      aiLaunch(e, radarKey); salvo(radarKey); e.mslCD = 9 + (1 - e.skill) * 7; e.state = 'crank';
    } else if (e.mslCD <= 0 && hasIR && d < 10000) {
      const irKey = e.msl.find((x) => x && MISSILES[x.key].kind === 'ir').key, M_ = MISSILES[irKey];
      if (d > M_.rmin && irCanSee(M_, p, e.pos, T2, Math.min(M_.ir.fov, 30)) && d < dlz(M_, e.pos.y, e.speed, closingOf(p, e.pos)).rmax * 0.8) {
        const fl = lureFlare(M_, p, e.pos, e), m = aiLaunch(e, irKey); if (m && fl) { m.decoy = fl; m.why = 'flare'; } /* ГСН бота перескочила на ловушку - ракета уходит за ней */ if (m) salvo(irKey); e.mslCD = 6 + (1 - e.skill) * 5;
      }
    }
    // ── манёвр ──
    const lead = TG.copy(p.pos).addScaledVector(p.vel, Math.min(6, d / 900));
    if (e.type === 'boss') {
      // Ту-22М3 держит дистанцию, эскорт прикрывает
      if (d < 14000) { e.want.copy(e.pos).sub(p.pos).normalize(); e.want.y = 0; } else { e.want.copy(toP).normalize(); e.want.y = (7000 - e.pos.y) / 4000; }
      e.wantAB = false;
    } else if (e.leader && !e.leader.dead && d > 18000) {
      e.want.copy(e.leader.pos).add(e.off).sub(e.pos); if (e.want.lengthSq() < 1) e.want.copy(fwdOf(e.leader, T3)); e.want.normalize(); e.wantAB = e.pos.distanceTo(e.leader.pos) > 800;
    } else if (SM && !e.mission && helpGo(e, p)) { // зов «помогите» (callHelp): к игроку, пока рядом с ним нет нашей цели
    } else if (e.state === 'crank' && guiding) {
      // держим цель у края зоны обзора РЛС (~50°), чтобы медленнее сближаться и не терять захват
      const a = Math.atan2(toP.x, toP.z) + e.crank * 50 * D2R;
      e.want.set(Math.sin(a), (p.pos.y - e.pos.y) / Math.max(3000, d), Math.cos(a)).normalize(); e.wantAB = false;
    } else if (d > 6000) {
      e.state = 'engage';
      e.want.copy(lead).sub(e.pos);
      // клещи (поле e.flank ±1 - «Авиа бой»): пара заходит с двух сторон - точка сбоку от цели, ближе - меньше; e.altOff - свой эшелон (по умолчанию +800 м)
      if (e.flank && d > 8000) { const s = e.flank * Math.min(9000, (d - 8000) * 0.45); T1.set(-e.want.z, 0, e.want.x).normalize(); e.want.addScaledVector(T1, s); }
      e.want.y += e.altOff ?? 800; e.want.normalize(); e.wantAB = d < 20000 && e.speed < 300;
      if (SM) engageSmart(e, p, d, toP, guiding, !!radarKey);
    } else {
      e.state = 'dogfight';
      e.want.copy(lead).sub(e.pos).normalize(); e.wantAB = e.speed < 290;
      if (SM) dogfightSmart(e, p, d);
    }
    safety(e);
  }
  // земля и граница арены важнее всего остального
  function safety(e) {
    if (SM) { safetySmart(e); return; }
    const ahead = T3.copy(e.pos).addScaledVector(e.vel, 5);
    const clearance = ahead.y - groundAt(ahead.x, ahead.z);
    if (clearance < 600 || agl(e) < 400) { e.want.y = Math.max(e.want.y, clearance < 250 ? 0.9 : 0.45); e.want.normalize(); }
    const r = Math.hypot(e.pos.x - WCX, e.pos.z - WCZ);
    if (r > W_.R + 800) { e.want.set(WCX - e.pos.x, 0, WCZ - e.pos.z).normalize(); }
    if (e.pos.y > W_.CEIL - 1500) e.want.y = Math.min(e.want.y, -0.2);
  }
  // ═════════════ ИИ: тактика («Авиа бой», ctx.tactics) ═════════════
  // Считается в aiThink (4 раза в секунду); рельеф - 3 точки впереди на раздумье (5 - если надо отворачивать). Навык e.skill 0..1 - свой у
  // каждого бота: как быстро замечает ракету и как уходит, бережёт ли скорость в вираже, насколько ждёт хорошего пуска.
  const thrKind = (m) => m.ext || (m.M.kind === 'ir' ? 'ir' : 'rad'); // ракета боя или ЗРК (m.ext - ground-core.js samThreat)
  const hd2 = (a, x, z) => Math.hypot(a.pos.x - x, a.pos.z - z);
  // кого атакует o: цель РЛС человека, у ИИ - цель в захвате или в ближнем бою
  const victimOf = (o) => (o.mun ? null : o.human ? (o.radar ? o.radar.lock : null) : o.tgt && !o.tgt.dead && (o.stt || o.state === 'dogfight') ? o.tgt : null);
  // своя команда e - противники любого его противника (без летящего оружия)
  function friendsOf(e) { for (const o of ctx.opponents(e)) if (!o.dead && !o.mun) return ctx.opponents(o); return []; }
  // зов «помогите» (кнопка игрока - combat.js / avia-rooms.js): sec секунд союзные боты команды team в 40 км идут к точке (x, z) и бьют в первую
  // очередь тех, кто атакует этого игрока (ближайший к точке человек команды - за ним точка и следует) или рядом с точкой; от ракет уходят как всегда
  const helps = [null, null];
  function callHelp(team, x, z, sec = 25) {
    let who = null, bd = 8000;
    for (const o of ctx.opponents({ team: 1 - team })) if (!o.dead && o.human && hd2(o, x, z) < bd) { bd = hd2(o, x, z); who = o; }
    helps[team] = { x, z, who, until: clockT + sec };
  }
  function helpOf(e) {
    const H = helps[e.team]; if (!H || H.until <= clockT) return null;
    if (H.who && !H.who.dead) { H.x = H.who.pos.x; H.z = H.who.pos.z; }
    return hd2(e, H.x, H.z) < 40000 ? H : null;
  }
  // цель: ближе - лучше (1 очко на км); выше - кто атакует меня, игрока или штурмовика своей команды, штурмовик противника, кто у нашего
  // аэродрома, зов игрока; ниже - тот, на кого уже идут свои (команда не наваливается на одного)
  function pickSmart(e) {
    const fr = friendsOf(e), H = helpOf(e), nest = e.home || e.nest, shot = new Map();
    for (const m of missiles) if (!m.dead && !m.lost && m.target) shot.set(m.owner, m.target);
    let best = null, bs = -Infinity;
    for (const o of ctx.opponents(e)) {
      if (o.dead) continue;
      const v = shot.get(o) || victimOf(o); let s = -o.pos.distanceTo(e.pos) / 1000;
      if (!targetable(o)) s -= 30;
      if (o.mun) s -= 6;
      if (v === e) s += 10;
      else if (v && v.team === e.team && !v.mun) s += v.human ? 22 : v.mission ? 18 : 8;
      if (o.mission && o.mission.phase === 'in') s += 14;
      if (nest && hd2(o, nest.x, nest.z) < 25000) s += 8;
      if (H) { if (H.who && v === H.who) s += 40; else if (hd2(o, H.x, H.z) < 12000) s += 28; }
      if (!(v && v.team === e.team)) { let n = 0; for (const f of fr) if (f !== e && !f.dead && !f.human && f.tgt === o) n++; s -= 9 * n; }
      if (o === e.tgt) s += 5;
      if (s > bs) { bs = s; best = o; }
    }
    return best;
  }
  // как уходить от ракеты (решается раз на ракету): тепловая - резкий разворот с ловушками, новичок - удирает на форсаже (ей это на руку);
  // радиолокационная - опытный издалека «тянет» её хвостом (тратит её энергию), ближе - траверз со снижением (провал), новичок - удирает
  function defModeOf(e, m, tD) {
    const k = e.skill, r = rnd();
    e.defErr = (1 - k) * (1 - k) * (0.05 + rnd() * 0.45) * (rnd() < 0.5 ? -1 : 1); // ошибка выхода на траверз, рад: у новичка до ~20° - мимо провала
    if (thrKind(m) === 'ir') return k < 0.35 && r < 0.5 ? 'away' : 'break';
    if (k < 0.35 && r < 0.45) return 'away';
    return k > 0.5 && tD > 12000 && !m.active && r < 0.4 + k * 0.5 ? 'drag' : 'beam';
  }
  function defendSmart(e, m, tD) {
    const ir = thrKind(m) === 'ir', a = e.pos.y - groundAt(e.pos.x, e.pos.z), lo = 350 + (1 - e.skill) * 450; // ниже lo над землёй не снижается
    T2.copy(e.pos).sub(m.pos); T2.y = 0; T2.normalize(); // от ракеты ко мне
    const perp = T3.set(-T2.z, 0, T2.x); fwdOf(e, TG); if (perp.dot(TG) < 0) perp.negate();
    if (e.defMode === 'drag' && (tD < 11000 || m.active)) e.defMode = 'beam';
    const mode = e.defMode;
    if (ir) {
      if (mode === 'away') { e.want.copy(T2); e.wantAB = true; }
      else { e.want.copy(perp).addScaledVector(T2, tD < 2500 ? -0.6 : -0.25).normalize(); e.wantAB = false; } // поперёк и на ракету: быстрее растёт угол визирования
      e.want.y = a > lo + 600 ? -0.15 : 0.05;
      if (e.cmT <= 0 && tD < (mode === 'away' ? 2000 : 3800)) { dropCM(e, 'flare'); e.cmT = 0.45 + (1 - e.skill) * 0.5; }
    } else if (mode === 'drag' || mode === 'away') {
      e.want.copy(T2); e.want.y = a > lo + 1500 ? -0.12 : 0; e.wantAB = true;
      if (e.cmT <= 0 && tD < 4000) { dropCM(e, 'chaff'); e.cmT = 1; }
    } else {
      const c = Math.cos(e.defErr || 0), sn = Math.sin(e.defErr || 0); e.want.set(perp.x * c - perp.z * sn, 0, perp.x * sn + perp.z * c); e.want.y = a > lo + 800 ? -0.35 : a > lo ? -0.12 : 0.05; e.wantAB = true; // ракета сверху, цель на фоне земли - провал
      if (tD < 1500 && e.skill > 0.4) e.want.addScaledVector(T2, -0.4).normalize(); // в последний момент - доворот на ракету
      if (e.cmT <= 0 && tD < 7000) { dropCM(e, 'chaff'); e.cmT = 0.9 - e.skill * 0.3; }
    }
  }
  // вероятность попадания ракеты с РЛ ГСН (0..1): дальность между «неизбежной» rne и предельной rmax, ракурс (траверз - провал и уводы), скорость цели, цель уже уходит
  function pkRadar(e, p, K, d) {
    const rf = d <= K.rne ? 1 : clamp(1 - (d - K.rne) / Math.max(1, K.rmax - K.rne), 0, 1);
    T1.copy(e.pos).sub(p.pos); const sp = p.vel.length() || 1, rad = p.vel.dot(T1) / (T1.length() || 1) / sp; // 1 - летит на нас, −1 - от нас, 0 - траверз
    return Math.pow(rf, 0.8) * (rad > 0 ? 0.55 + 0.45 * rad : 0.55 - 0.35 * rad) * (1 - clamp((sp - 300) / 700, 0, 0.3)) * (p.state === 'defend' ? 0.75 : 1);
  }
  // пуск по вероятности попадания: порог выше у опытного и для последней ракеты с РЛ ГСН (если нет тепловых - ракета на ближний бой);
  // ниже - если цель атакует своего или держит меня в захвате. По цели, в которую летит ракета своего, не пускаем. Залп - при сомнительном пуске и
  // если после него останется ракета
  function aiFire(e, p, d, off, fwd, radarKey, rK, hasIR, guiding, maxInFlight) {
    if (e.mslCD > 0) return;
    for (const m of missiles) if (!m.dead && !m.lost && !m.decoy && m.target === p && m.owner !== e && m.owner.team === e.team) return;
    const v = victimOf(p), urgent = (v && v !== e && v.team === e.team ? 0.1 : 0) + (lockedOn(p, e) ? 0.12 : 0), left = e.msl.filter(Boolean).length;
    if (radarKey && e.stt && guiding < maxInFlight && d > MISSILES[radarKey].rmin && off < 25 * D2R) {
      const pk = pkRadar(e, p, rK, d), nR = e.msl.filter((x) => x && MISSILES[x.key].kind !== 'ir').length;
      if (pk >= 0.4 + 0.22 * e.skill + (nR === 1 && !hasIR ? 0.2 : 0) - urgent) {
        aiLaunch(e, radarKey); if (pk < 0.8 && left >= 3 && e.msl.some((x) => x && x.key === radarKey)) e.salvo = { key: radarKey, tgt: p, t: 0.5 };
        e.mslCD = 9 + (1 - e.skill) * 7; e.state = 'crank'; return;
      }
    }
    if (hasIR && d < 12000) {
      const irKey = e.msl.find((x) => x && MISSILES[x.key].kind === 'ir').key, M_ = MISSILES[irKey];
      if (d > M_.rmin * 1.2 && irCanSee(M_, p, e.pos, fwd, Math.min(M_.ir.fov, 30))) {
        const R = dlz(M_, e.pos.y, e.speed, closingOf(p, e.pos)).rmax, rf = d < R * 0.4 ? 1 : clamp(1 - (d - R * 0.4) / (R * 0.45), 0, 1);
        const pk = rf * (offTailDeg(p, e.pos) < 70 ? 1 : 0.75) * (p.state === 'defend' ? 0.8 : 1);
        if (pk >= 0.38 + 0.25 * e.skill - urgent) {
          const fl = lureFlare(M_, p, e.pos, e), m = aiLaunch(e, irKey); if (m && fl) { m.decoy = fl; m.why = 'flare'; }
          if (m && pk < 0.8 && left >= 3 && e.msl.some((x) => x && x.key === irKey)) e.salvo = { key: irKey, tgt: p, t: 0.5 };
          e.mslCD = 6 + (1 - e.skill) * 5;
        }
      }
    }
  }
  // сближение: мало скорости - не лезть вверх, форсаж; «дальник» во время перезарядки не идёт на цель, которая идёт на него, - отворот на 60°
  function engageSmart(e, p, d, toP, guiding, hasR) {
    const vs = e.fm ? e.fm.vStall(e) : e.vStall;
    if (e.speed < vs * 2) { e.want.y = Math.min(e.want.y, 0.04); e.wantAB = true; }
    if (e.style === 'bvr' && hasR && !guiding && e.mslCD > 1 && d < 16000 && closingOf(p, e.pos) > 80) {
      const a = Math.atan2(toP.x, toP.z) + e.crank * 60 * D2R; e.want.set(Math.sin(a), e.want.y * 0.5, Math.cos(a)).normalize(); e.state = 'hold';
    }
  }
  // ближний бой: энергия - разгрузка и нос вниз на малой скорости, погоня с отставанием на средней (вираж шире), запас скорости - в высоту.
  // Новичок тянет ручку до упора и теряет скорость
  function dogfightSmart(e, p) {
    if (e.skill < 0.35) return;
    const vs = e.fm ? e.fm.vStall(e) : e.vStall, r = e.speed / vs, a = e.pos.y - groundAt(e.pos.x, e.pos.z);
    if (r < 1.5) { e.want.copy(p.pos).sub(e.pos).normalize(); e.want.y = Math.min(e.want.y, a > 1500 ? -0.3 : 0.02); e.ease = 0.45; e.wantAB = true; }
    else if (r < 2.1) { e.want.copy(p.pos).addScaledVector(p.vel, -0.8).sub(e.pos).normalize(); e.ease = 0.75; e.wantAB = true; }
    else if (r > 2.8 && p.pos.y > e.pos.y - 300 && e.want.y < 0.35) e.want.y += 0.12;
  }
  // зов «помогите»: к игроку, пока наша цель не у него и мы сами не рядом
  function helpGo(e, p) {
    const H = helpOf(e); if (!H || hd2(p, H.x, H.z) < 15000 || hd2(e, H.x, H.z) < 8000) return false;
    e.want.set(H.x - e.pos.x, 0, H.z - e.pos.z).normalize(); e.want.y = clamp(((H.who ? H.who.pos.y : e.pos.y) - e.pos.y) / 6000, -0.15, 0.15); e.wantAB = true; e.state = 'help'; return true;
  }
  // рельеф впереди (через 2,5 / 6 / 11 с): нужный наклон траектории с запасом clr над землёй (у штурмовика на малой высоте - меньше);
  // круче не набрать - отворот на ту сторону (±50°), где земля ниже. Затем граница арены и потолок
  const SF = [2.5, 6, 11];
  function safetySmart(e) {
    const sp = Math.max(120, e.speed), hv = Math.hypot(e.vel.x, e.vel.z) || 1, clr = e.lowFly ? 110 + sp * 0.45 : 200 + sp * 0.9 + (1 - e.skill) * 150;
    e.want.normalize();
    let need = -1;
    for (const t of SF) need = Math.max(need, (groundAt(e.pos.x + e.vel.x * t, e.pos.z + e.vel.z * t) + clr - e.pos.y) / (hv * t));
    if (e.pos.y - groundAt(e.pos.x, e.pos.z) < clr * 0.5) need = Math.max(need, 0.6);
    if (need > e.want.y - 0.02) {
      let hx = e.want.x, hz = e.want.z, hl = Math.hypot(hx, hz);
      if (hl < 0.2) { hx = e.vel.x; hz = e.vel.z; hl = hv; }
      hx /= hl; hz /= hl;
      if (need > 0.5) {
        const vx = e.vel.x / hv, vz = e.vel.z / hv, c = Math.cos(0.9), s = Math.sin(0.9), L = hv * 6;
        const lx = vx * c - vz * s, lz = vx * s + vz * c, rx = vx * c + vz * s, rz = -vx * s + vz * c;
        if (groundAt(e.pos.x + lx * L, e.pos.z + lz * L) < groundAt(e.pos.x + rx * L, e.pos.z + rz * L)) { hx = lx; hz = lz; } else { hx = rx; hz = rz; }
      }
      const y = Math.min(0.92, need + 0.08), k = Math.sqrt(1 - y * y); e.want.set(hx * k, y, hz * k); e.ease = 1;
    }
    const r = Math.hypot(e.pos.x - WCX, e.pos.z - WCZ);
    if (r > W_.R + 800) { const y = e.want.y; e.want.set(WCX - e.pos.x, 0, WCZ - e.pos.z).normalize(); e.want.y = Math.max(0, y); }
    if (e.pos.y > W_.CEIL - 1500) e.want.y = Math.min(e.want.y, -0.2);
  }
  function updateAI(e, dt) {
    e.thinkT -= dt; e.mslCD -= dt; e.cmT -= dt; e.sttCD -= dt; e.gunT -= dt;
    if (e.stt) { if (!e.tgt || !aiSees(e, e.tgt)) { e.sttLostT += dt; if (e.sttLostT > 0.8) { e.stt = false; e.sttCD = 1.5; } } else e.sttLostT = 0; }
    if (e.thinkT <= 0) { e.thinkT = 0.25; aiThink(e); }
    let [rx, ry] = steerTo(e, e.want, 2.2 + e.skill);
    if (SM && e.ease < 1) { rx *= e.ease; ry *= e.ease; } // тактика: вираж не до упора - бережёт скорость
    e.ab = e.wantAB; e.thr = 1;
    flyStep(e, rx, ry, dt);
    if (agl(e) < 5) { e.hp = 0; kill(e, 'ЗЕМЛЯ'); return; } // загнали в землю — засчитывается
    const t = e.tgt;
    if (t) {
      // пушка на малой дистанции
      const d = e.pos.distanceTo(t.pos), ok = targetable(t) && !t.dead;
      if (d < 1300 && e.gunT <= 0 && ok && !e.S.tailGun && !ctx.noGuns) { // ctx.noGuns - бой без пушек («Авиа бой»)
        fwdOf(e, T2); T1.copy(t.pos).addScaledVector(t.vel, d / 1100).sub(e.pos);
        if (angleBetween(T2, T1) < 2.5 * D2R) { fireBullet(e, t, 4); e.gunT = 0.09; }
      }
      // кормовая установка (Ту-22М3): радиоприцел сам наводит ствол в задней полусфере ±40° на 1,5 км, точность хуже лобовой пушки
      if (e.S.tailGun && d < 1500 && e.gunT <= 0 && ok) {
        fwdOf(e, T2); T1.copy(t.pos).addScaledVector(t.vel, d / 1100).sub(e.pos).normalize();
        if (T2.dot(T1) < -Math.cos(40 * D2R)) { fireBullet(e, t, 3, T1, e.r, 16); e.gunT = 0.07; }
      }
      // столкновение
      if (d < e.r + t.r && ok) { if (t.human) ctx.hurt(t, 50); else damage(t, 50, 'ТАРАН'); damage(e, 80, 'ТАРАН'); }
    }
    fx.aiVisual(e);
  }

  return { missiles, cms, bullets, lureFlare, chaffSpoils, radarSees, updateRadar, radarDatalink, lockedOn, launchMissile, updateMissile, detonate,
    dropCM, spawnCMs, updateCMs, damage, kill, fireBullet, updateBullets, pickTarget, spawnAI, spawnCraft, aiFields, aiSees, aiLaunch, updateAI, callHelp };
}
