// «Авиа бой» онлайн: чужие самолёты - союзники и противники (люди и боты сервера) по снимкам (avia/net.js, интерполяция с задержкой ~100 мс).
// Телефон должен тянуть 11 чужих бортов (AVIA_DESIGN.md §9, замер 2026-12-01): у чужих нет зон повреждений и рулей, модель - по расстоянию до камеры:
// ближе NEAR - полная модель <ключ> (шасси - по флагу из состояния, если у модели есть стойки gearModel), дальше - упрощённая копия <ключ>_rl
// (~8 тыс. треугольников, без подвески и шасси), дальше FAR - модели нет, только метка (combat.js). Факел сопла - как у ботов одиночного боя
// (flame.js), подбитый близкий борт дымит по корпусу из снимка (FX.damageSmoke), горящий - пламя листом и чёрный след
// (planeFire, по битам пожара из состояния хозяина: online.js F_FIRE_*).
// Каждому игроку - постоянный «аппарат» (craft): его видят РЛС и ИК-ГСН своего самолёта (battle.js updateRadar, irCanSee), метки, СПО и карта.
/* global THREE */
import { planeModel, wantModel, modelLoaded, planeMeta, anyModel } from '../models.js?v=20261208a';
import { createFlames, sceneLight, flameOf } from './flame.js?v=20261208a';
import { createAero } from '../aero.js?v=20261208a';
import { AVIA_AC } from './aam.js?v=20261208a';
import { F_AB, F_GEAR, F_GROUND, PF_ALIVE, PF_GHOST, fireOfFlags } from './online.js?v=20261208a';
import { planeFire } from '../plane-damage.js?v=20261208a';

const NEAR = 300, FAR = 8000, HYS = 1.15; // м; HYS - запас, чтобы модель не мигала на границе
const SMOKE_D = 6000;                      // дым подбитого - ближе, м

// me() - свой аппарат (для СПО: кто держит меня в захвате); myId() - свой id; team() - своя команда
export function createRemotes({ scene, AU, FX, me, myId, team }) {
  const recs = new Map(), enemies = [], allies = [], samp = new Map();
  const info = new Map(); // id → { name, team, plane, bot } из комнаты
  function setRoom(room) { info.clear(); for (const p of room.players || []) info.set(p.id, p); for (const [id, r] of recs) if (!info.has(id)) drop(id); }
  function makeRec(id, p) {
    const ac = AVIA_AC[p.plane] || AVIA_AC.mig29;
    const c = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, speed: 0, thr: 0, ab: false, dead: true, team: p.team, cid: id, r: 8, hp: 100, ir: ac.ir,
      S: { name: ac.name, code: ac.code, rcs: ac.rcs, radarR: ac.radar.range, rank: p.name, short: ac.name }, cmFlare: 1e9, cmChaff: 1e9, stt: false, tgt: null, label: p.name, ghost: false, ground: false };
    const grp = new THREE.Group(); grp.rotation.order = 'YXZ'; grp.visible = false; scene.add(grp);
    const r = { id, key: p.plane, side: ac.side, c, grp, near: null, far: null, lod: -1 };
    wantModel(p.plane + '_rl'); recs.set(id, r); return r;
  }
  function freePart(r, k) { const m = r[k]; if (!m) return; r.grp.remove(m.obj); r[k] = null; }
  function drop(id) { const r = recs.get(id); if (!r) return; freePart(r, 'near'); freePart(r, 'far'); scene.remove(r.grp); r.c.dead = true; recs.delete(id); }
  // часть модели: полная (near) или дальняя копия (far); готова, когда файл пришёл
  function part(r, near) {
    const k = near ? 'near' : 'far'; if (r[k]) return r[k];
    const key = near ? r.key : r.key + '_rl', meta = planeMeta(r.key) || {};
    if (!modelLoaded(key)) { wantModel(key); return null; }
    const pm = planeModel(r.side, meta.cls || 'fighter', key); if (!pm || pm.name !== key) return null;
    const o = { obj: pm.obj, flames: createFlames(pm.obj, pm.nozzles, pm.nr || 0.45, AU, r.key), aero: createAero(pm.obj, { key: r.key + (near ? '' : '_far'), nozzles: pm.nozzles, nr: pm.nr || 0.45, dry: !!flameOf(r.key).noAB, ro: 255, cone: near }), fire: planeFire(pm.obj, { nozzles: pm.nozzles, nr: pm.nr }, FX), twin: new Set((pm.nozzles || []).map((v) => Math.sign(v.x || 0.0001))).size > 1, gear: null, gk: near ? meta.gearModel || (planeMeta(r.key + '_gear') ? r.key + '_gear' : null) : null, hide: [] };
    if (o.gk) wantModel(o.gk);
    for (const n of (near && meta.gearHide) || []) { const h = pm.obj.getObjectByName(n); if (h) o.hide.push(h); } // со стойками закрытые створки ниш прячутся (как в ангаре)
    o.obj.visible = false; r.grp.add(o.obj); r[k] = o; return o;
  }
  function gearOf(o, down) {
    if (!o.gk) return;
    if (!o.gear && down && modelLoaded(o.gk)) { o.gear = anyModel(o.gk); o.gear.position.set(0, 0, 0); o.obj.add(o.gear); }
    if (o.gear) o.gear.visible = down; for (const h of o.hide) h.visible = !(down && o.gear);
  }
  // каждый кадр: N - avia/net.js; cam - камера; wind - ветер для дыма
  function update(dt, N, cam, wind) {
    N.planes(samp); const mid = myId(), my = team(), P = me(), lt = sceneLight(AU);
    enemies.length = 0; allies.length = 0;
    for (const [id, o] of samp) {
      if (id === mid) continue;
      const p = info.get(id); if (!p) continue;
      let r = recs.get(id); if (r && r.key !== p.plane) { drop(id); r = null; } // другой самолёт на новый вылет
      if (!r) r = makeRec(id, p);
      const c = r.c, alive = o.seen && !!(o.pf & PF_ALIVE);
      c.team = p.team; c.label = p.name; c.S.rank = p.name; c.dead = !alive; c.hp = o.hp; c.ghost = !!(o.pf & PF_GHOST); c.ground = !!(o.fl & F_GROUND);
      c.pos.set(o.x, o.y, o.z); c.yaw = o.yaw; c.pitch = o.pitch; c.roll = o.roll; c.speed = o.speed; c.thr = o.thr; c.ab = !!(o.fl & F_AB);
      const cp = Math.cos(c.pitch); c.vel.set(-Math.sin(c.yaw) * cp, Math.sin(c.pitch), -Math.cos(c.yaw) * cp).multiplyScalar(c.speed);
      c.stt = alive && o.lock === mid; c.tgt = c.stt ? P : null; // СПО: «захват» - его РЛС держит меня
      (p.team === my ? allies : enemies).push(c);
      // модель по расстоянию: полная ближе NEAR, дальняя копия до FAR, дальше - ничего (метка)
      const d = alive ? c.pos.distanceTo(cam.position) : Infinity;
      let want = d < (r.lod === 0 ? NEAR * HYS : NEAR) ? 0 : d < (r.lod <= 1 ? FAR * HYS : FAR) ? 1 : 2;
      let n = want === 0 ? part(r, true) : null, f = want <= 1 ? part(r, false) : null;
      if (want === 0 && !n) { if (f) want = 1; } else if (want === 1 && !f) { n = part(r, true); if (n) want = 0; } // нужная часть ещё грузится - пока другая
      if (want === 0 && !n) want = f ? 1 : 2; if (want === 1 && !f) want = 2;
      r.lod = want; r.grp.visible = want < 2;
      if (r.near) r.near.obj.visible = want === 0; if (r.far) r.far.obj.visible = want === 1;
      if (want < 2) {
        r.grp.position.copy(c.pos); r.grp.rotation.set(c.pitch, c.yaw, c.roll);
        const pt = want === 0 ? r.near : r.far; if (want === 0) gearOf(pt, !!(o.fl & F_GEAR));
        pt.flames.update(dt, c.thr, c.ab, lt, { alt: c.pos.y }); if (pt.aero) pt.aero.update(dt, FX, { thr: c.thr, light: sceneLight(AU, c.pos.y), cam: cam.position });
        r.burn = alive ? fireOfFlags(o.fl, pt.twin, r.burn || undefined) : null; if (r.burn) r.burn.vel = c.vel; pt.fire.update(dt, r.burn, wind); // горит - пламя и след (planeFire)
      }
      if (alive && c.hp < 65 && d < SMOKE_D && FX && !(r.burn && r.burn.fire && want < 2)) FX.damageSmoke(c, dt, c.hp / 130, wind); // подбитый: клубы следа основной игры (сильнее подбит - темнее и гуще)
    }
    for (const [id, r] of recs) if (!samp.has(id) || !samp.get(id).seen) { r.grp.visible = false; r.c.dead = true; }
  }
  const get = (id) => { const r = recs.get(id); return r ? r.c : null; };
  // что сейчас видно от соперника (для разлома при гибели): группа-«корабль» и модель или null
  const shown = (id) => { const r = recs.get(id); if (!r || r.lod === 2) return null; const pt = r.lod === 0 ? r.near : r.far; return pt && pt.obj.visible ? { ship: r.grp, model: pt.obj } : null; };
  return { update, setRoom, get, drop, shown, enemies, allies, get count() { return recs.size; }, lodOf: (id) => (recs.get(id) || {}).lod };
}
