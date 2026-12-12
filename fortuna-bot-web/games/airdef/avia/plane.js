// «Авиа бой», стенд: самолёт игрока на полосе аэродрома. Модель - наша (models.js: самолёт + стойки шасси *_gear), лётная модель - игры
// (sim/flight.js + pilotStep из drone/sim/core.js: тяга, сопротивление, перегрузка, сваливание). Своё здесь - земля: разбег с тормозами и
// поворотом носовой стойки, подъём носа на скорости отрыва, отрыв, касание (мягкое - пробег, жёсткое - сначала), уборка и выпуск шасси.
// Свет модели - солнце и небо из atmo.js (направленный + полусферический свет three для материалов моделей игры).
/* global THREE */
import { tr } from '../i18n.js?v=20261212a';
import { assetsBase } from '../offline.js?v=20261212a';
import { setModelBase, wantModel, modelLoaded, anyModel, planeModel, planeMeta } from '../models.js?v=20261212a';
import { SPECS, accel } from '../sim/flight.js?v=20261212a';
import { aviaFM, hlStep } from './hilift.js?v=20261212a';
import { deckSun } from './atmo.js?v=20261212a';
import { cloudShadowJS } from './clouds.js?v=20261212a';
import { createFlames, sceneLight } from './flame.js?v=20261212a';
import { makeCraft, pilotStep, fwdOf, clamp } from '../../drone/sim/core.js?v=20261212a';
import { gearRig, surfRig } from './rig.js?v=20261212a';

const G = 9.81, KMH = 3.6;

// закрылки, щитки, шасси - механика лётной модели, цифры у каждого самолёта свои (hilift.js)

// name - модель (mig29, f16, e_su27…); start: { x, z, y, hdg } - начало полосы (мир, курс в градусах по часовой от севера); ground(x, z) - высота земли
export function createPlane(name, scene, AU, start0, ground) {
  let start = start0; // место старта; setStart - другое (урок «Обучения»: в воздухе, на заходе)
  setModelBase(assetsBase()); /* на сайте - R2 (assets.fortunawtm.com), на GitHub Pages моделей нет; локально - папка игры */
  let meta = planeMeta(name) || {}, gearKey = meta.avGear || meta.gearModel || `${name}_gear`;
  let avKey = meta.avModel || null; /* модель с вырезанными нишами шасси (Су-27СМ: e_su27_av) - створки в модели шасси */
  wantModel(name); wantModel(gearKey); if (avKey) wantModel(avKey);
  const ship = new THREE.Group(); ship.rotation.order = 'YXZ'; scene.add(ship);
  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(sun, sun.target, hemi);
  const craft = makeCraft({ gmax: 9, wCap: 0.95, agil: 6, vStall: 60, speed: 0, thr: 0 });
  craft.fm = aviaFM(SPECS[name] ? name : meta.side === 'west' ? 'f16' : 'mig29');
  let gT = 0, flames = null, swapT = 0; const gP = [0, 1, 2, 3, 4, 5].map(() => Math.random() * 6.28);
  let model = null, gear = null, gearY = 2, gearDown = true, onGround = true, ab = false, brake = false, crashT = 0, msg = '';
  const vStall = () => craft.fm.vStall(craft), vRot = () => vStall() * 1.12;
  let flapHold = false, flaps = false; // закрылки: команда (доля выпуска - craft.flapT, щитки - craft.brakeT; hilift.js)
  let api = null, gr = gearRig(null), sr = null; // шасси по клипу уборки и рули с механизацией (rig.js)
  function crash(m) { if (crashT > 0) return; crashT = craft.pos.y - ground(craft.pos.x, craft.pos.z) > 40 ? 5.5 : 3.5; msg = m; craft.speed = 0; } /* в воздухе дольше: обломки падают (wreck.js) */ // сбит в бою (combat.js) - через 3 с заново на полосе
  function reset() { camInit = false; /* камера - сразу на место */
    craft.pos.set(start.x, 0, start.z); craft.pos.y = ground(start.x, start.z) + gearY;
    craft.yaw = -start.hdg * Math.PI / 180; craft.pitch = 0; craft.roll = 0; craft.speed = 0; craft.thr = 0; craft.wp = craft.wr = craft.wz = 0; craft.q = null;
    onGround = true; gearDown = true; ab = false; crashT = 0; msg = ''; gr.set(true, true); flaps = false; craft.flapT = craft.brakeT = craft.flapCl = craft.addCd = 0;
    if (start.air) { /* старт в воздухе (уроки «Обучения», training.js): шасси убраны, start.air - метров над землёй (не ниже start.y), скорость и газ */
      onGround = false; gearDown = false; gr.set(false, true); craft.pos.y = Math.max(craft.pos.y + start.air, start.y || 0); craft.speed = (start.kmh || 600) / KMH; craft.thr = start.thr ?? 0.8; }
    if (api && api.onReset) api.onReset();
  }
  function build() {
    const pm = planeModel(meta.side || 'east', meta.cls || 'fighter', name); if (!pm) return false;
    if (avKey && modelLoaded(avKey)) { const o = anyModel(avKey); o.traverse((q) => { if (q.isMesh) q.castShadow = true; }); pm.obj = o; } /* та же модель, но с нишами: подвеска, сопла и паспорт - от основной */
    model = pm.obj; ship.add(model); api.model = model; api.stations = pm.stations || []; api.nozzles = pm.nozzles || []; api.nr = pm.nr || 0.45; flames = createFlames(model, pm.nozzles, pm.nr || 0.45, AU, name); /* пламя сопел (flame.js) */ // точки подвески (оси модели) - ракеты на пилонах (combat.js)
    if (modelLoaded(gearKey)) { gear = anyModel(gearKey); gear.position.set(0, 0, 0); gr = gearRig(gear, gearKey); model.add(gear); } // таблицу клипа rig считает до того, как стойки встали в мир
    sr = surfRig(model, (avKey && modelLoaded(avKey) && planeMeta(avKey)) || meta); /* рули - у модели с нишами (отдельные части), у прежней их нет */
    const b = new THREE.Box3().setFromObject(gear || model); gearY = -b.min.y; // ось модели над землёй - по низу колёс
    reset(); return true;
  }
  const F = new THREE.Vector3(), Fw = new THREE.Vector3();
  // ctl: { rx, ry, rz - ручка и педали -1…1, thrUp, thrDn (РУД плавно) или thr (0…1, РУД задан целиком), ab, brake, gear } - с клавиатуры или экрана
  function step(dt, ctl) {
    if (!model) { if (modelLoaded(name) && ((modelLoaded(gearKey) && (!avKey || modelLoaded(avKey))) || performance.now() - swapT > 8000)) build(); return; }
    // свет модели - как у земли: солнце (цвет на высоте самолёта приближённо - у земли) и небо
    if (!sun.castShadow) { sun.position.copy(craft.pos).addScaledVector(AU.uSun.value, 1000); sun.target.position.copy(craft.pos); } /* с тенями место солнца ставит plane-shadow.js */
    const sl = AU.uSunL.value, am = AU.uAmb.value; const ds = deckSun(AU, craft.pos.y) * (1 - cloudShadowJS(AU, craft.pos.x, craft.pos.y, craft.pos.z)); /* под слоем грозы и в тени облака - темнее */ sun.color.setRGB(sl.x * ds, sl.y * ds, sl.z * ds); sun.intensity = 1; hemi.color.setRGB(am.x, am.y, am.z); hemi.groundColor.setRGB(am.x * 0.35, am.y * 0.33, am.z * 0.28); hemi.intensity = 1.2;
    if (crashT > 0) { if (!api.hold) { crashT -= dt; if (crashT <= 0) reset(); } return; } /* hold - онлайн: обломки лежат до нового вылета от сервера (spawn → reset) */
    if (typeof ctl.thr === 'number') craft.thr = clamp(ctl.thr, 0, 1); /* абсолютный РУД (интерфейс игры, avia-ui.js: ступени и ползунок) */ else craft.thr = clamp(craft.thr + ((ctl.thrUp ? 1 : 0) - (ctl.thrDn ? 1 : 0)) * 0.6 * dt, 0, 1);
    if (ctl.ab !== undefined) ab = ctl.ab; craft.ab = ab && craft.thr > 0.95 && !meta.dry; /* A-10A, Су-25, Super Étendard - без форсажа */ brake = !!ctl.brake;
    if (craft.fuel !== undefined && craft.fuel <= 0) { craft.thr = 0; craft.ab = false; } /* топливо кончилось (combat.js) - двигатели не тянут */
    if (ctl.gear) { gearDown = !gearDown || onGround; gr.set(gearDown); }
    if (ctl.flap) { flaps = !flaps; msg = flaps ? 'закрылки выпущены' : 'закрылки убраны'; }
    flapHold = hlStep(craft, dt, flaps, brake && !onGround, gr.k, craft.speed * KMH); /* выше их скорости закрылки не выходят (команда держится - выйдут, когда скорость упадёт; Mark 2026-12-02: «кнопка закрылок не работает» - раньше команда тут же сбрасывалась) */ // предельная скорость выпущенных закрылков - своя у каждого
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
      // разбег не бесконечен (Mark 2026-12-04: «не взлететь и продолжать набирать скорость - летит на высоте 0-1 м»): колёса держат до 3,6 скорости
      // отрыва (не меньше 900 км/ч; Mark 2026-12-04: «порог в два раза выше для всех»), за площадкой аэродрома (api.surface - stand.js) - поле: на скорости выше 90 км/ч стойки ломаются; вода; подъём склона
      // (Mark 2026-12-04: «на 352 км/ч современная сушка разваливается» - было 360, а Су с полной загрузкой отрывают и на 330-350); за 50 км/ч - подсказка
      { const kmh = craft.speed * KMH, lim = Math.max(900, vRot() * KMH * 3.6), warn = tr('шасси на пределе - ручку на себя');
        if (kmh > lim - 50 && !crashT) msg = warn; else if (msg === warn) msg = '';
        const sf = api.surface ? api.surface(craft.pos.x, craft.pos.z) : 'pad', g2 = ground(craft.pos.x, craft.pos.z), run = craft.speed * dt;
        if (sf === 'water' && kmh > 20) crash(tr('выкатился в воду'));
        else if (sf !== 'pad' && kmh > 90) crash(tr('выкатился за полосу'));
        else if (kmh > lim) crash(tr('шасси разрушено на разбеге'));
        else if (kmh > 60 && run > 0.01 && (g2 - gH) / run > 0.15) crash(tr('удар о препятствие')); }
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
    if (sr) { const v = Math.max(craft.speed, 1), vs = vStall(); sr.step(dt, { roll: clamp(ctl.rx, -1, 1), pitch: clamp(ctl.ry, -1, 1), yaw: -clamp(ctl.rz || 0, -1, 1), kmh: craft.speed * KMH, aoaK: onGround ? 0 : clamp((craft.n || 1) * (vs / v) * (vs / v), 0, 1), gear: gearDown, brake, flap: craft.flapT }); } /* закрылки на виду - по кнопке (flapT), носки - ещё и по углу атаки */ // угол атаки - доля предельного: перегрузка × (сваливание / скорость)²
    ship.position.copy(craft.pos); ship.rotation.set(craft.pitch, craft.yaw, craft.roll);
    if (flames) flames.update(dt, crashT > 0 ? 0 : craft.thr, crashT <= 0 && craft.ab, sceneLight(AU), { alt: craft.pos.y });
  }
  // камера сзади-сверху (Mark 2026-12-01: «ближе к самолёту», «дёргается в полёте»). Раньше сглаживалось ПОЛОЖЕНИЕ камеры (lerp к точке позади):
  // на 300 м/с отставание - десятки метров и прыгает при неровном шаге кадров - казалось, что дёргается самолёт. Теперь камера всегда ровно
  // на своём расстоянии от самолёта, плавно (по времени, не по кадрам) догоняет только НАПРАВЛЕНИЕ взгляда; расстояние - от длины самолёта.
  const camDir = new THREE.Vector3(), camFw = new THREE.Vector3(), camPos = new THREE.Vector3(), camAt = new THREE.Vector3(), V = new THREE.Vector3(); let camInit = false, camL = 0;
  function camera(cam, dt, lookYaw = 0, lookPitch = 0, k = 1, abs = null) { /* abs { yaw, pitch } - камера по направлению в мире (наведение камерой, обзор), горизонт ровный */
    if (!camL && model) { const b = new THREE.Box3(), bb = new THREE.Box3(); model.updateMatrixWorld(true); model.traverse((o) => { if (o.isMesh && !o.userData.fx && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); b.union(bb); } }); const sz = b.getSize(V); camL = Math.max(10, Math.min(30, Math.max(sz.x, sz.z))); } /* габарит без пламени и эффектов */
    const dist = (camL || 18) * k;
    fwdOf(craft, Fw); if (abs) Fw.set(-Math.sin(abs.yaw) * Math.cos(abs.pitch), Math.sin(abs.pitch), -Math.cos(abs.yaw) * Math.cos(abs.pitch));
    const yaw = abs ? abs.yaw : craft.yaw + lookYaw, pitch = abs ? clamp(abs.pitch - 0.12, -1.3, 1.3) : clamp(craft.pitch * 0.7 + lookPitch - 0.12, -1.3, 1.3);
    V.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const a = camInit ? 1 - Math.exp(-7 * dt) : 1, af = camInit ? 1 - Math.exp(-12 * dt) : 1; camInit = true;
    camDir.lerp(V, a).normalize(); camFw.lerp(Fw, af).normalize();
    camPos.copy(craft.pos).addScaledVector(camDir, dist); camPos.y = Math.max(camPos.y, ground(camPos.x, camPos.z) + 1.5);
    camAt.copy(craft.pos).addScaledVector(camFw, dist * 0.55); cam.position.copy(camPos); cam.lookAt(camAt); cam.updateMatrixWorld();
  }
  const info = () => ({ v: craft.speed * KMH, h: craft.pos.y - gearY, agl: craft.pos.y - gearY - ground(craft.pos.x, craft.pos.z), thr: craft.thr, ab: craft.ab, gear: gearDown, gearK: gr.k, flaps, flapK: craft.flapT || 0, flapHold, flapV: ((craft.fm && craft.fm.hl) || { v: 560 }).v, brakeK: craft.brakeT || 0, brake, ground: onGround,
    vs: vStall() * KMH, n: craft.n, msg, crash: crashT > 0, ready: !!model });
  // проверка посадки: в воздухе над полосой на высоте agl, скорость (км/ч), тангаж (рад), шасси выпущено
  function testAir(agl, kmh, pitch) { reset(); onGround = false; craft.pos.y += agl; craft.speed = kmh / KMH; craft.pitch = pitch; craft.q = null; craft.thr = 0.3; }
  // онлайн: самолётом правил ИИ сервера (обрыв связи, свёрнутая вкладка) - поставить его, где он сейчас (сообщение you: s - [x, y, z, yaw, pitch, roll, скорость, газ, флаги]; флаги: 2 шасси, 4 на земле)
  function place(s) { craft.pos.set(s[0], s[1], s[2]); craft.yaw = s[3]; craft.pitch = s[4]; craft.roll = s[5]; craft.speed = s[6]; craft.thr = s[7]; craft.q = null; craft.wp = craft.wr = craft.wz = 0; crashT = 0; msg = '';
    onGround = !!(s[8] & 4); gearDown = !!(s[8] & 2) || onGround; gr.set(gearDown, true); fwdOf(craft, craft.vel).multiplyScalar(craft.speed); if (onGround) craft.pos.y = ground(s[0], s[2]) + gearY; }
  // другой самолёт на тот же аппарат (craft - тот же объект: на него ссылаются бой, боты и ЗРК): «Прикрытие + Штурмовка + ПВО» - новый вылет
  // на другом борту набора без перезагрузки боя. Старая модель (с пламенем, стойками и подвеской) уходит, новая строится в step, когда загрузится, - и reset на полосу
  function swap(k) {
    if (model) { ship.remove(model); model = null; } gear = null; flames = null; sr = null; gr = gearRig(null); api.model = null; api.stations = []; api.nozzles = [];
    name = k; meta = planeMeta(k) || {}; gearKey = meta.avGear || meta.gearModel || `${k}_gear`; avKey = meta.avModel || null; api.name = k;
    wantModel(k); wantModel(gearKey); if (avKey) wantModel(avKey);
    craft.fm = aviaFM(SPECS[k] ? k : meta.side === 'west' ? 'f16' : 'mig29'); crashT = 0; msg = ''; camL = 0; camInit = false; swapT = performance.now();
  }
  api = { craft, ship, sun, ground, step, camera, info, reset, testAir, crash, place, swap, name, hold: false, setStart(s) { start = s; }, get ready() { return !!model; } };
  return api;
}
