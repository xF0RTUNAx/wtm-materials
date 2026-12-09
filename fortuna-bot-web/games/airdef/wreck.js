// Гибель самолёта игрока (Mark 2026-12-03: «пусть самолёт разрушается и взрывается, а камера показывает немного издали и сбоку»).
// Модель разламывается на три части отсечением (клиппинг по плоскостям в осях модели): одна консоль крыла, хвост и остальное.
// Взрыв в момент гибели, части кувыркаются и падают каждая по-своему, основная горит и дымит (FX.damageSmoke), у земли - второй взрыв.
// Камера смерти: сбоку-сзади на отдалении, плавно следит за основной частью. Общий модуль: «Авиа бой» (avia/combat.js) и основная игра (air.js).
/* global THREE */
const G = 9.81;
const UP = new THREE.Vector3(), OM = new THREE.Vector3(), R0 = new THREE.Vector3(), DIR = new THREE.Vector3(), SIDE = new THREE.Vector3(), WANT = new THREE.Vector3(), Q = new THREE.Quaternion(), AX = new THREE.Vector3();

// model - модель самолёта (Object3D в его группе-«корабле»); ship - группа с положением и поворотом самолёта в мире; vel - скорость, м/с;
// ground(x, z) - высота земли; fx - эффекты основной игры (explosion, damageSmoke); renderer - для включения отсечения; onGround - разбился о землю (обломки подбросит)
// boom: false - без взрыва в момент гибели (его уже дал вызывающий: чужие самолёты, Mark 2026-12-04: «разлом во всех пунктах»)
// вертолёт (heli): корпус, хвостовая балка с рулевым винтом (срез поперёк балки) и несущий винт (части rotor / rotor2 - отдельным куском, отлетает вверх-вбок);
// корпус без рулевого винта крутит вокруг вертикали. Габариты - без несущего винта (диск шире корпуса)
const ROT = /^rotor2?$/;
const inRotor = (o, root) => { for (let q = o; q && q !== root; q = q.parent) if (ROT.test(q.name || '')) return true; return false; };
export function createWreck({ scene, model, ship, vel, ground, fx, renderer, wind = null, onGround = false, boom = true, heli = false }) {
  if (renderer) renderer.localClippingEnabled = true;
  ship.updateMatrixWorld(true);
  // габариты в осях «корабля» (нос -z, хвост +z, вправо +x); пламя сопел и прочие эффекты (userData.fx) не считаем
  const inv = new THREE.Matrix4().copy(ship.matrixWorld).invert(), box = new THREE.Box3(), bb = new THREE.Box3();
  const rbox = new THREE.Box3();
  model.traverse((o) => { if (o.isMesh && !o.userData.fx && o.geometry && o.visible) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); if (heli && inRotor(o, model)) rbox.union(bb); else box.union(bb); } });
  if (box.isEmpty()) box.set(new THREE.Vector3(-6, -1.5, -8), new THREE.Vector3(6, 1.5, 8));
  const len = box.max.z - box.min.z, span = box.max.x - box.min.x;
  const tz = box.max.z - len * 0.28, r = Math.max(0.6, span * 0.14), s = Math.random() < 0.5 ? -1 : 1; // срез хвоста, корень отрываемой консоли, сторона
  const P = (x, y, z, c) => new THREE.Plane(new THREE.Vector3(x, y, z), c); // оставляем, где n·p + c ≥ 0
  const cy = (box.min.y + box.max.y) / 2;
  const hz = box.max.z - len * 0.42, hc = rbox.isEmpty() ? new THREE.Vector3(0, box.max.y, box.min.z + len * 0.35) : rbox.getCenter(new THREE.Vector3());
  const defs = heli ? [
    { name: 'main', planes: [P(0, 0, -1, hz)], c: new THREE.Vector3(0, cy, (box.min.z + hz) / 2), drag: 0.25, spin: 3, lift: 6 },
    { name: 'tail', planes: [P(0, 0, 1, -hz)], c: new THREE.Vector3(0, cy, (hz + box.max.z) / 2), drag: 0.4, spin: 3.5, lift: 8 },
    ...(rbox.isEmpty() ? [] : [{ name: 'rotor', planes: [], c: hc, drag: 0.9, spin: 6, lift: 20 }]),
  ] : [
    { name: 'main', planes: [P(-s, 0, 0, r), P(0, 0, -1, tz)], c: new THREE.Vector3(-s * span * 0.08, cy, (box.min.z + tz) / 2), drag: 0.3, spin: 2.4, lift: 16 },
    { name: 'wing', planes: [P(s, 0, 0, -r), P(0, 0, -1, tz)], c: new THREE.Vector3(s * (r + span / 2) / 2, cy, (box.min.z + tz) / 2 + len * 0.1), drag: 0.7, spin: 5, lift: 22 },
    { name: 'tail', planes: [P(0, 0, 1, -tz)], c: new THREE.Vector3(0, cy, (tz + box.max.z) / 2), drag: 0.4, spin: 3.5, lift: 12 },
  ];
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.getWorldQuaternion(new THREE.Quaternion()));
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(ship.getWorldQuaternion(new THREE.Quaternion()));
  const v0 = (vel && vel.lengthSq() > 1 ? vel.clone() : fwd.clone().multiplyScalar(onGround ? 0 : 120));
  const pieces = [], mats = [];
  for (const d of defs) {
    const g = new THREE.Group(), inner = new THREE.Group(), cl = model.clone(true);
    inner.position.copy(d.c).negate(); inner.add(cl); g.add(inner);
    g.position.copy(d.c).applyMatrix4(ship.matrixWorld); g.quaternion.copy(ship.getWorldQuaternion(new THREE.Quaternion()));
    const world = d.planes.map(() => new THREE.Plane());
    cl.traverse((o) => {
      if (o.userData && o.userData.fx) { o.visible = false; return; }
      if (!o.isMesh) return;
      if (heli && (d.name === 'rotor') !== inRotor(o, cl)) { o.visible = false; return; } // кусок «винт» - только несущий винт, остальные - без него
      const cm = (m) => { const n = m.clone(); n.clippingPlanes = world; n.clipShadows = true; mats.push(n); return n; };
      o.material = Array.isArray(o.material) ? o.material.map(cm) : cm(o.material);
    });
    scene.add(g);
    // разлёт: консоль - вбок и вверх, хвост - назад, основная - как летела; на земле - подбросить всё
    const v = v0.clone();
    if (d.name === 'wing') v.addScaledVector(right, s * (14 + Math.random() * 8)).y += 6 + Math.random() * 6;
    if (d.name === 'tail') v.addScaledVector(fwd, -(10 + Math.random() * 8)).y += 4 + Math.random() * 5;
    if (d.name === 'rotor') v.addScaledVector(right, (Math.random() - 0.5) * 30).y += 14 + Math.random() * 8;
    if (onGround) v.y += 10 + Math.random() * 10;
    // вращение: основная - бочкой вокруг продольной оси и клевок, части - кувырком
    const w = heli && d.name === 'main' ? new THREE.Vector3(0, (Math.random() < 0.5 ? -1 : 1) * d.spin, 0).addScaledVector(fwd, (Math.random() - 0.5) * 0.8) // без рулевого винта - волчком
      : heli && d.name === 'rotor' ? new THREE.Vector3(0, 9, 0).addScaledVector(right, (Math.random() - 0.5) * 3)
      : d.name === 'main' ? fwd.clone().multiplyScalar(d.spin * (Math.random() < 0.5 ? -1 : 1)).addScaledVector(right, -0.5)
      : new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(d.spin * (0.7 + Math.random() * 0.6));
    // очаги дыма - точки на изломе (в осях части): крутятся вместе с ней, след вьётся (Mark 2026-12-03: «след словно приклеен»)
    const at = (x, z) => new THREE.Vector3(x, cy, z).sub(d.c);
    const src = (heli ? (d.name === 'main' ? [at(0, hz), at(0, box.min.z + len * 0.4)] : d.name === 'tail' ? [at(0, hz)] : []) : d.name === 'main' ? [at(s * r, (box.min.z + tz) / 2), at(0, tz)] : d.name === 'wing' ? [at(s * r, (box.min.z + tz) / 2 + len * 0.1)] : [at(0, tz)])
      .map((L) => ({ L, pos: new THREE.Vector3(), vel: new THREE.Vector3(), lp: null, ph: Math.random() * 10 }));
    pieces.push({ ...d, g, inner, world, v, w, src, alive: true, pos: g.position, vel: v, r: d.name === 'main' ? Math.max(4, len * 0.35) : 3, dead: false });
  }
  const main = pieces[0];
  if (fx && boom) fx.explosion(main.pos.clone(), 30, 'plane');
  // камера: сбоку от направления полёта, сзади и выше; сторона - та, где нет рельефа выше
  DIR.copy(v0).setY(0); if (DIR.lengthSq() < 1) DIR.copy(fwd).setY(0); DIR.normalize();
  SIDE.set(-DIR.z, 0, DIR.x); if (Math.random() < 0.5) SIDE.negate();
  const dist = Math.max(60, len * 4.5), camPos = new THREE.Vector3(), look = main.pos.clone(); let camInit = false, t = 0;
  const W0 = new THREE.Vector3(), pyres = [], PYRE_T = 25;
  const FD = new THREE.Vector3(), FSZ = (heli ? 1.7 : 3.2) * Math.min(1.6, Math.max(0.8, len / 17)); // пожар обломков (firefx.js): размер - по длине самолёта, как у пожара двигателя (plane-damage.js), втрое крупнее (Mark 2026-12-09: «масштабировать побольше на обломок», «ещё сильнее»)
  function update(dt) {
    t += dt;
    for (const p of pieces) {
      if (!p.alive) continue;
      p.v.y -= G * dt; p.v.multiplyScalar(Math.exp(-p.drag * dt));
      // подъёмная сила кувыркающегося обломка: «верх» части поперёк скорости - он крутится, и траектория идёт спиралью, а не по прямой
      UP.set(0, 1, 0).applyQuaternion(p.g.quaternion); const vl = p.v.length();
      if (vl > 20) { UP.addScaledVector(p.v, -UP.dot(p.v) / (vl * vl)); p.v.addScaledVector(UP, p.lift * Math.min(1, vl / 150) * dt); }
      p.g.position.addScaledVector(p.v, dt);
      const a = p.w.length(); if (a > 1e-4) { Q.setFromAxisAngle(AX.copy(p.w).divideScalar(a), a * dt); p.g.quaternion.premultiply(Q); }
      p.g.updateMatrixWorld(true);
      for (let i = 0; i < p.planes.length; i++) p.world[i].copy(p.planes[i]).applyMatrix4(p.inner.matrixWorld);
      if (fx && fx.wreckTrail) for (const q of p.src) { // своё: густой чёрный шлейф с огнём из очагов на изломе (части - тоньше, гаснут)
        q.pos.copy(q.L).applyMatrix4(p.g.matrixWorld); OM.copy(p.w).cross(R0.copy(q.pos).sub(p.g.position)); q.vel.copy(p.v).add(OM);
        if (!q.lp) q.lp = q.pos.clone();
        const kq = (p.name === 'main' ? 1 / p.src.length + 0.35 : Math.max(0, 0.45 - t * 0.05)) * (0.75 + 0.25 * Math.sin(t * 7 + q.ph)) * (heli ? 0.4 : 1);
        fx.wreckTrail(q, dt, wind || W0, kq);
        if (fx.zoneFlame && kq > 0.05) { /* пламя на изломе - наш пожар из Blender (firefx.js), как у горящего двигателя (Mark 2026-12-09: «можем использовать нами созданный пожар?»): язык сносит потоком назад по скорости очага */
          const sp = q.vel.length(); if (sp > 1) FD.copy(q.vel).multiplyScalar(-1 / sp); else FD.set(0, 1, 0);
          const k1 = Math.min(1, kq * 1.15); fx.zoneFlame(q, q.pos, FD, FSZ * (0.9 + 0.45 * k1), FSZ * (0.6 + 0.6 * Math.min(1, sp / 220)) * (0.8 + 0.5 * k1), Math.min(1, 0.35 + k1), 0, q.ph, 0, 0.35 * FSZ); } /* ks = 0: без серой копоти листа (на солнце она светлая и мешалась с чёрным шлейфом - Mark 2026-12-09), дым обломков - только чёрный шлейф wreckTrail */ // вертолёт медленный - дым копится шаром, тоньше
        q.lp.copy(q.pos);
      }
      else if (fx && fx.damageSmoke) fx.damageSmoke(p, dt, 0.05, wind || W0);
      const gy = ground(p.g.position.x, p.g.position.z);
      if (p.g.position.y < gy + 1.5 || t > 14) { // удар о землю: взрыв, часть исчезает в огне
        p.alive = false; p.dead = true; p.g.visible = false;
        if (t <= 14) pyres.push({ pos: new THREE.Vector3(p.g.position.x, gy, p.g.position.z), t: 0, k: p.name === 'main' ? (heli ? 0.5 : 1) : 0.4 });
        if (fx && t <= 14) fx.explosion(new THREE.Vector3(p.g.position.x, gy + 1, p.g.position.z), p.name === 'main' ? (heli ? 12 : 30) : 5, p.name === 'main' ? 'plane' : 'air');
      }
    }
    if (main.alive) look.lerp(main.pos, 1 - Math.exp(-8 * dt));
    for (const y of pyres) { y.t += dt; if (fx && fx.wreckPyre && y.t < PYRE_T) fx.wreckPyre(y.pos, dt, wind || W0, y.k * (1 - y.t / PYRE_T)); } // место падения горит и дымит
  }
  // камера смерти: true - камера поставлена (обычная камера в этот кадр не нужна)
  function camera(cam, dt) {
    WANT.copy(look).addScaledVector(SIDE, dist).addScaledVector(DIR, -dist * 0.55); WANT.y += dist * 0.3;
    WANT.y = Math.max(WANT.y, ground(WANT.x, WANT.z) + 8);
    if (!camInit) { camPos.copy(cam.position); camInit = true; }
    camPos.lerp(WANT, 1 - Math.exp(-2.2 * dt));
    cam.position.copy(camPos); cam.lookAt(look); cam.updateMatrixWorld();
    return true;
  }
  // dispose - убрать части (новый вылет); пожар на земле догорает: update() можно звать дальше, пока finished не станет true
  function dispose() { for (const p of pieces) scene.remove(p.g); for (const m of mats) m.dispose(); pieces.length = 0; }
  return { update, camera, dispose, get done() { return pieces.every((p) => !p.alive); }, get finished() { return !pieces.length && pyres.every((y) => y.t >= PYRE_T); }, get pos() { return look; } };
}
