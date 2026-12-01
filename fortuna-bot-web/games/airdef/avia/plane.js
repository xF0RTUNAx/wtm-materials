// «Авиа бой», стенд: самолёт игрока на полосе аэродрома. Модель - наша (models.js: самолёт + стойки шасси *_gear), лётная модель - игры
// (sim/flight.js + pilotStep из drone/sim/core.js: тяга, сопротивление, перегрузка, сваливание). Своё здесь - земля: разбег с тормозами и
// поворотом носовой стойки, подъём носа на скорости отрыва, отрыв, касание (мягкое - пробег, жёсткое - сначала), уборка и выпуск шасси.
// Свет модели - солнце и небо из atmo.js (направленный + полусферический свет three для материалов моделей игры).
/* global THREE */
import { tr } from '../i18n.js?v=20261130a';
import { setModelBase, wantModel, modelLoaded, anyModel, planeModel, planeMeta } from '../models.js?v=20261130a';
import { flightModel, SPECS, accel, nMax, vStall as vStallOf } from '../sim/flight.js?v=20261130a';
import { deckSun } from './atmo.js?v=20261201r3';
import { cloudShadowJS } from './clouds.js?v=20261201o3';
import { createFlames, sceneLight } from './flame.js?v=20261201p5';
import { makeCraft, pilotStep, fwdOf, clamp } from '../../drone/sim/core.js?v=20261130a';
import { gearRig, surfRig } from './rig.js?v=20261201f1';

const G = 9.81, KMH = 3.6;

// ── закрылки, тормозные щитки, шасси - механика, а не только вид (Mark 2026-12-01: «закрылки будут улучшать вираж, но самолёт будет быстрее
// тратить энергию») ──
// Закрылки (взлётно-манёвренное положение) +22 % к наибольшему коэффициенту подъёмной силы: ниже «угловой» скорости (где вираж ограничен
// крылом, а не прочностью) перегрузка и угловая скорость виража выше на ~22 %, сваливание и отрыв ~на 9 % раньше. Цена: вредное сопротивление
// +55 % (профиль закрылка) и, раз перегрузка больше, - индуктивное (растёт как квадрат подъёмной силы): энергия на вираже тратится заметно
// быстрее. Выше угловой скорости выигрыша нет - только сопротивление. Выпуск / уборка ~3 с; на скорости больше FLAP_V закрылки убираются сами
// (как у настоящих: предельная скорость выпущенных). Цифры - по типичным данным фронтовых истребителей (прирост Cy max 0,25-0,4 от
// закрылков + носков; ΔCx0 0,010-0,015), к масштабу игры.
// Тормозные щитки: вредное сопротивление +260 % (ΔCx0 ≈ 0,055, как у щитка Су-27 / F-15 на 50-60°: ~3 м/с² торможения на 600 км/ч), раскрытие ~1 с.
// Шасси выпущено: +60 % (ΔCx0 ≈ 0,013): лишний повод убрать его после отрыва.
const FLAP_CL = 0.22, FLAP_CD = 0.55, BRAKE_CD = 2.6, GEAR_CD = 0.6, FLAP_V = 650, FLAP_T = 3, BRAKE_T = 1;
// лётная модель «Авиа боя»: та же игровая (sim/flight.js), но с закрылками (craft.flapCl - доля к Cy max) и добавочным сопротивлением
// (craft.addCd - доля к Cx0); общая лётная модель игры (и сервера) не меняется
function aviaFM(key) {
  const b = flightModel(key), { s, f, mass } = b, cl = (a) => (a.clK ?? 1) * (1 + (a.flapCl || 0));
  return { ...b,
    nMax: (a, v) => nMax(s, v, a.pos.y, mass(a), cl(a)) * (a.ctrlK ?? 1),
    vStall: (a) => vStallOf(s, a.pos.y, mass(a), cl(a)),
    dv: (a, v) => accel(s, f, v, a.pos.y, mass(a), a.n || 1, a.thr ?? 0.85, !!a.ab && !a.noAB, a.pitch, 1, (a.dragK || 1) * (a.dmgDrag || 1) + (a.addCd || 0), a.thrK ?? 1) };
}

// name - модель (mig29, f16, e_su27…); start: { x, z, y, hdg } - начало полосы (мир, курс в градусах по часовой от севера); ground(x, z) - высота земли
export function createPlane(name, scene, AU, start, ground) {
  setModelBase(new URL('../', import.meta.url).href);
  const meta = planeMeta(name) || {}, gearKey = meta.avGear || meta.gearModel || `${name}_gear`;
  const avKey = meta.avModel || null; /* модель с вырезанными нишами шасси (Су-27СМ: e_su27_av) - створки в модели шасси */
  wantModel(name); wantModel(gearKey); if (avKey) wantModel(avKey);
  const ship = new THREE.Group(); ship.rotation.order = 'YXZ'; scene.add(ship);
  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(sun, sun.target, hemi);
  const craft = makeCraft({ gmax: 9, wCap: 0.95, agil: 6, vStall: 60, speed: 0, thr: 0 });
  craft.fm = aviaFM(SPECS[name] ? name : meta.side === 'west' ? 'f16' : 'mig29');
  let gT = 0, flames = null; const gP = [0, 1, 2, 3, 4, 5].map(() => Math.random() * 6.28);
  let model = null, gear = null, gearY = 2, gearDown = true, onGround = true, ab = false, brake = false, crashT = 0, msg = '';
  const vStall = () => craft.fm.vStall(craft), vRot = () => vStall() * 1.12;
  let flaps = false, flapT = 0, brakeT = 0; // закрылки: команда и доля выпуска; щитки: доля раскрытия
  let api = null, gr = gearRig(null), sr = null; // шасси по клипу уборки и рули с механизацией (rig.js)
  function crash(m) { if (crashT > 0) return; crashT = 3; msg = m; craft.speed = 0; } // сбит в бою (combat.js) - через 3 с заново на полосе
  function reset() {
    craft.pos.set(start.x, 0, start.z); craft.pos.y = ground(start.x, start.z) + gearY;
    craft.yaw = -start.hdg * Math.PI / 180; craft.pitch = 0; craft.roll = 0; craft.speed = 0; craft.thr = 0; craft.wp = craft.wr = craft.wz = 0; craft.q = null;
    onGround = true; gearDown = true; ab = false; crashT = 0; msg = ''; gr.set(true, true); flaps = false; flapT = brakeT = 0; craft.flapCl = craft.addCd = 0;
    if (api && api.onReset) api.onReset();
  }
  function build() {
    const pm = planeModel(meta.side || 'east', meta.cls || 'fighter', name); if (!pm) return false;
    if (avKey && modelLoaded(avKey)) { const o = anyModel(avKey); o.traverse((q) => { if (q.isMesh) q.castShadow = true; }); pm.obj = o; } /* та же модель, но с нишами: подвеска, сопла и паспорт - от основной */
    model = pm.obj; ship.add(model); api.model = model; api.stations = pm.stations || []; flames = createFlames(model, pm.nozzles, pm.nr || 0.45, AU); /* пламя сопел (flame.js) */ // точки подвески (оси модели) - ракеты на пилонах (combat.js)
    if (modelLoaded(gearKey)) { gear = anyModel(gearKey); gear.position.set(0, 0, 0); gr = gearRig(gear, gearKey); model.add(gear); } // таблицу клипа rig считает до того, как стойки встали в мир
    sr = surfRig(model, (avKey && modelLoaded(avKey) && planeMeta(avKey)) || meta); /* рули - у модели с нишами (отдельные части), у прежней их нет */
    const b = new THREE.Box3().setFromObject(gear || model); gearY = -b.min.y; // ось модели над землёй - по низу колёс
    reset(); return true;
  }
  const F = new THREE.Vector3(), Fw = new THREE.Vector3();
  // ctl: { rx, ry, rz - ручка и педали -1…1, thrUp, thrDn (РУД плавно) или thr (0…1, РУД задан целиком), ab, brake, gear } - с клавиатуры или экрана
  function step(dt, ctl) {
    if (!model) { if (modelLoaded(name) && ((modelLoaded(gearKey) && (!avKey || modelLoaded(avKey))) || performance.now() > 8000)) build(); return; }
    // свет модели - как у земли: солнце (цвет на высоте самолёта приближённо - у земли) и небо
    sun.position.copy(craft.pos).addScaledVector(AU.uSun.value, 1000); sun.target.position.copy(craft.pos);
    const sl = AU.uSunL.value, am = AU.uAmb.value; const ds = deckSun(AU, craft.pos.y) * (1 - cloudShadowJS(AU, craft.pos.x, craft.pos.y, craft.pos.z)); /* под слоем грозы и в тени облака - темнее */ sun.color.setRGB(sl.x * ds, sl.y * ds, sl.z * ds); sun.intensity = 1; hemi.color.setRGB(am.x, am.y, am.z); hemi.groundColor.setRGB(am.x * 0.35, am.y * 0.33, am.z * 0.28); hemi.intensity = 1.2;
    if (crashT > 0) { crashT -= dt; if (crashT <= 0) reset(); return; }
    if (typeof ctl.thr === 'number') craft.thr = clamp(ctl.thr, 0, 1); /* абсолютный РУД (интерфейс игры, avia-ui.js: ступени и ползунок) */ else craft.thr = clamp(craft.thr + ((ctl.thrUp ? 1 : 0) - (ctl.thrDn ? 1 : 0)) * 0.6 * dt, 0, 1);
    if (ctl.ab !== undefined) ab = ctl.ab; craft.ab = ab && craft.thr > 0.95; brake = !!ctl.brake;
    if (ctl.gear) { gearDown = !gearDown || onGround; gr.set(gearDown); }
    if (ctl.flap) { flaps = !flaps; msg = flaps ? 'закрылки выпущены' : 'закрылки убраны'; }
    if (flaps && craft.speed * KMH > FLAP_V) { flaps = false; msg = 'закрылки убраны: скорость'; } // предельная скорость выпущенных закрылков
    flapT += Math.max(-dt / FLAP_T, Math.min(dt / FLAP_T, (flaps ? 1 : 0) - flapT)); brakeT += Math.max(-dt / BRAKE_T, Math.min(dt / BRAKE_T, (brake && !onGround ? 1 : 0) - brakeT));
    craft.flapCl = FLAP_CL * flapT; craft.addCd = FLAP_CD * flapT + BRAKE_CD * brakeT + GEAR_CD * (1 - gr.k);
    const gH = ground(craft.pos.x, craft.pos.z);
    if (onGround) {
      // разбег / пробег: тяга и сопротивление - лётной модели при нулевом тангаже, плюс качение и тормоза; нос - носовой стойкой
      const fm = craft.fm; craft.n = 1; /* на колёсах подъёмная сила не нужна: без индуктивного сопротивления (n = 0) */
      let a = accel(fm.s, fm.f, Math.max(craft.speed, 0.1), craft.pos.y, fm.mass(craft), 0, craft.thr, craft.ab, 0, 1, 1 + (craft.addCd || 0)) - G * (0.02 + (brake ? 0.4 : 0)) * (craft.speed > 0.5 ? 1 : 0);
      if (craft.thr < 0.05 && craft.speed < 0.5) a = Math.max(0, a);
      craft.speed = Math.max(0, craft.speed + a * dt);
      craft.yaw -= clamp(ctl.rx + ctl.rz, -1, 1) * 0.6 * Math.min(1, 12 / Math.max(craft.speed, 12)) * Math.min(1, craft.speed / 3) * dt;
      // подъём носа: на скорости отрыва ручка на себя - тангаж до 12°; ниже - нос на стойке
      const want = craft.speed > vRot() ? clamp(ctl.ry, 0, 1) * 0.21 : 0;
      craft.pitch += (want - craft.pitch) * Math.min(1, 2.5 * dt); craft.roll += (0 - craft.roll) * Math.min(1, 5 * dt);
      fwdOf(craft, F); craft.pos.x += F.x * craft.speed * dt; craft.pos.z += F.z * craft.speed * dt;
      craft.pos.y = gH + gearY;
      // отрыв: скорость выше сваливания и нос поднят
      if (craft.speed > vStall() * 1.05 && craft.pitch > 0.09) { onGround = false; craft.q = null; craft.pos.y += 0.3; msg = tr('отрыв'); }
    } else {
      // болтанка (гроза, weather.js turbAt): порывы - сумма синусов со случайными фазами по крену, тангажу и вертикали
      const tb = ctl.turb || 0; gT += dt;
      const gx = tb * (Math.sin(gT * 1.9 + gP[0]) + 0.6 * Math.sin(gT * 4.3 + gP[1])), gy = tb * (Math.sin(gT * 1.3 + gP[2]) + 0.5 * Math.sin(gT * 3.7 + gP[3])), gz = tb * (Math.sin(gT * 0.9 + gP[4]) + 0.7 * Math.sin(gT * 2.6 + gP[5]));
      pilotStep(craft, ctl.rx + gx * 0.09, ctl.ry + gy * 0.07, dt, 0, 0.8, ctl.rz);
      craft.pos.y += gz * 2.2 * dt; // вертикальный порыв до ~4 м/с
      /* тормозные щитки - сопротивлением в лётной модели (craft.addCd), не вычитанием скорости */
      const agl = craft.pos.y - gearY - gH;
      if (agl <= 0) {
        const vy = craft.vel.y;
        if (gr.down && vy > -5 && craft.pitch > -0.12 && craft.pitch < 0.35 && Math.abs(craft.roll) < 0.25) { onGround = true; craft.pos.y = gH + gearY; craft.roll = 0; msg = tr('касание {0} м/с', [(-vy).toFixed(1)]); }
        else { crashT = 2.5; msg = gr.down ? tr('жёсткая посадка') : gearDown ? tr('шасси не успело выйти') : tr('посадка без шасси'); craft.speed = 0; }
      }
    }
    gr.step(dt);
    if (sr) { const v = Math.max(craft.speed, 1), vs = vStall(); sr.step(dt, { roll: clamp(ctl.rx, -1, 1), pitch: clamp(ctl.ry, -1, 1), yaw: -clamp(ctl.rz || 0, -1, 1), kmh: craft.speed * KMH, aoaK: onGround ? 0 : clamp((craft.n || 1) * (vs / v) * (vs / v), 0, 1), gear: gearDown, brake, flap: flapT }); } /* закрылки на виду - по кнопке (flapT), носки - ещё и по углу атаки */ // угол атаки - доля предельного: перегрузка × (сваливание / скорость)²
    ship.position.copy(craft.pos); ship.rotation.set(craft.pitch, craft.yaw, craft.roll);
    if (flames) flames.update(dt, crashT > 0 ? 0 : craft.thr, crashT <= 0 && craft.ab, sceneLight(AU));
  }
  // камера сзади-сверху, плавно; look - доп. поворот обзора (протяжка пальцем / мышью)
  const camPos = new THREE.Vector3(), camAt = new THREE.Vector3(), V = new THREE.Vector3();
  function camera(cam, dt, lookYaw = 0, lookPitch = 0, dist = 22) {
    fwdOf(craft, Fw); const yaw = craft.yaw + lookYaw, pitch = clamp(craft.pitch * 0.7 + lookPitch - 0.12, -1.3, 1.3);
    V.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist);
    const want = V.add(craft.pos), k = Math.min(1, 8 * dt); camPos.lerp(want, camPos.lengthSq() ? k : 1);
    camPos.y = Math.max(camPos.y, ground(camPos.x, camPos.z) + 1.5);
    camAt.copy(craft.pos).addScaledVector(Fw, 12); cam.position.copy(camPos); cam.lookAt(camAt); cam.updateMatrixWorld();
  }
  const info = () => ({ v: craft.speed * KMH, h: craft.pos.y - gearY, agl: craft.pos.y - gearY - ground(craft.pos.x, craft.pos.z), thr: craft.thr, ab: craft.ab, gear: gearDown, gearK: gr.k, flaps, flapK: flapT, brakeK: brakeT, ground: onGround,
    vs: vStall() * KMH, n: craft.n, msg, crash: crashT > 0, ready: !!model });
  // проверка посадки: в воздухе над полосой на высоте agl, скорость (км/ч), тангаж (рад), шасси выпущено
  function testAir(agl, kmh, pitch) { reset(); onGround = false; craft.pos.y += agl; craft.speed = kmh / KMH; craft.pitch = pitch; craft.q = null; craft.thr = 0.3; }
  api = { craft, ship, step, camera, info, reset, testAir, crash, get ready() { return !!model; } };
  return api;
}
