// «Авиа бой»: подвижные части самолёта.
// 1. Шасси по клипу уборки сборщика: models/<ключ>_gear.anim.json (tools/airdef-models/gear-anim.js) - для каждой части стоек и створок
//    сдвиг и поворот относительно позы в файле, n кадров по клипу (0 - выпущено, 1 - убрано). Игра прокручивает клип вперёд и назад
//    за его настоящее время. Нет таблицы (старые стойки одним мешем) - стойки просто прячутся на середине хода.
// 2. Рули и механизация по паспорту модели (models.js META): pivots - начало части на оси петли и ось (как у крыла B-1B),
//    surf: { <часть>: [вид, плюс°, минус°] }; закрылки - по c.flap (доля выпуска кнопкой), без него - по скорости при выпущенном шасси. Положительный угол поворота вокруг оси паспорта: у горизонтальных поверхностей
//    (элерон, флаперон, закрылок, носок, половина стабилизатора) - задняя (у носка - передняя) кромка вниз, у руля направления -
//    задняя кромка влево (по взгляду лётчика), у тормозного щитка - открыт. плюс / минус - предел в эту и обратную сторону, градусы.
//    Виды: ail - элерон, flaperon - флаперон (крен + взлёт / посадка), flap - закрылок, slat - носок крыла (по углу атаки),
//    stab - цельноповоротная половина стабилизатора (тангаж + дифференциально крен), rud - руль направления, brake - тормозной щиток.
//    Сторона (левая / правая) - по знаку x оси петли (правое крыло - x > 0).
/* global THREE */
import { modelAnim } from '../models.js?v=20261212a';

const D2R = Math.PI / 180, c01 = (x) => Math.max(0, Math.min(1, x)), c11 = (x) => Math.max(-1, Math.min(1, x));
// скорость хода: рули - гидроприводы ~60°/с, механизация ~15°/с, щиток ~30°/с
const RATE = { ail: 60, flaperon: 60, stab: 50, rud: 60, flap: 15, slat: 20, brake: 30, canard: 50, elevon: 60, sweep: 9, fence: 9, elev: 60, spoiler: 70, levcon: 25 }; // canard - ПГО, elev - руль высоты (Су-25), spoiler - интерцептор (плюс - поднят), levcon - отклоняемый наплыв (Су-57)

// gear - объект стоек (уже добавлен к модели в 0,0,0, позу ещё не меняли), key - ключ его модели
export function gearRig(gear, key) {
  const st = { k: 0, want: 0, dur: 6, parts: null, ready: false };
  if (!gear) return { set() {}, step() {}, get k() { return st.k; }, get down() { return st.k < 0.05; }, get up() { return st.k > 0.999; }, get dur() { return st.dur; } };
  gear.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(gear), ctr = box.getCenter(new THREE.Vector3());
  modelAnim(key).then((A) => {
    if (!A || !A.parts) return;
    const a = ctr.clone().sub(new THREE.Vector3((A.bb[0][0] + A.bb[1][0]) / 2, (A.bb[0][1] + A.bb[1][1]) / 2, (A.bb[0][2] + A.bb[1][2]) / 2)); // сдвиг осей исходника к осям игры (prepare.js центрует)
    const L = []; for (const [n, S] of Object.entries(A.parts)) { const o = gear.getObjectByName(n); if (o) L.push({ o, S }); }
    if (!L.length) return;
    st.parts = L; st.a = a; st.n = A.n; st.dur = A.dur || 6; st.ready = true;
    // растворение (Mark 2026-12-06, Су-7БМК: «шасси после складывания будут постепенно как будто испаряться, при выпуске - плавно появляться»):
    // A.fade = { parts: [имена], t: [начало, конец] } - доля клипа, на которой части тают; у таких самолётов стойка в нишу целиком не входит.
    // Материалы этих частей - свои копии (общие с самолётом не трогаем), прозрачность только во время хода, убрано - части скрыты.
    if (A.fade && A.fade.parts && A.fade.t) {
      const F = []; for (const n of A.fade.parts) { const o = gear.getObjectByName(n); if (o) o.traverse((m) => { if (m.isMesh && !F.some((f) => f.m === m)) F.push({ m, base: m.material, fm: null }); }); }
      if (F.length) st.fade = { F, t0: A.fade.t[0], t1: A.fade.t[1], a: 1 };
    }
    pose();
  });
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), ra = new THREE.Vector3();
  function pose() {
    if (!st.ready) { gear.visible = st.k < 0.5; return; }
    gear.visible = true; // створки ниш - в том же файле: убранное шасси закрыто ими, не прячем
    const f = st.k * (st.n - 1), i = Math.min(st.n - 2, Math.floor(f)), u = f - i;
    for (const { o, S } of st.parts) {
      const p = S[i], r = S[i + 1];
      q0.set(p[3], p[4], p[5], p[6]); q1.set(r[3], r[4], r[5], r[6]); q0.slerp(q1, u);
      ra.copy(st.a).applyQuaternion(q0); // часть: x' = R(x - a) + t + a (поворот и сдвиг из таблицы - в осях исходника)
      o.position.set(p[0] + (r[0] - p[0]) * u + st.a.x - ra.x, p[1] + (r[1] - p[1]) * u + st.a.y - ra.y, p[2] + (r[2] - p[2]) * u + st.a.z - ra.z);
      o.quaternion.copy(q0);
    }
    if (st.fade) {
      const fd = st.fade, x = c01((st.k - fd.t0) / Math.max(1e-3, fd.t1 - fd.t0)), al = 1 - x * x * (3 - 2 * x);
      if (Math.abs(al - fd.a) > 1e-4 || al === 0 || al === 1) {
        fd.a = al;
        for (const f of fd.F) {
          if (al >= 0.999) { f.m.material = f.base; f.m.visible = true; continue; }
          if (al <= 0.001) { f.m.visible = false; continue; }
          if (!f.fm) { const cl = (mt) => { const c = mt.clone(); c.onBeforeCompile = mt.onBeforeCompile; if (mt.customProgramCacheKey) c.customProgramCacheKey = mt.customProgramCacheKey; c.transparent = true; c.depthWrite = false; return c; }; f.fm = Array.isArray(f.base) ? f.base.map(cl) : cl(f.base); }
          for (const mt of Array.isArray(f.fm) ? f.fm : [f.fm]) mt.opacity = al * (Array.isArray(f.base) ? 1 : f.base.opacity ?? 1);
          f.m.material = f.fm; f.m.visible = true;
        }
      }
    }
  }
  return {
    set(down, instant = false) { st.want = down ? 0 : 1; if (instant) { st.k = st.want; pose(); } },
    step(dt) { if (st.k === st.want) return; const d = dt / st.dur; st.k = st.want > st.k ? Math.min(st.want, st.k + d) : Math.max(st.want, st.k - d); pose(); },
    get k() { return st.k; }, get down() { return st.k < 0.05; }, get up() { return st.k > 0.999; }, get dur() { return st.dur; }, get anim() { return st.ready; },
  };
}

// model - модель самолёта (planeModel(...).obj), meta - паспорт (planeMeta(name))
export function surfRig(model, meta) {
  const L = [], SF = (meta && meta.surf) || {}, PV = (meta && meta.pivots) || {};
  for (const [n, d] of Object.entries(SF)) {
    const o = model.getObjectByName(n), h = PV[n]; if (!o || !h || !RATE[d[0]]) continue;
    const kind = d[0] === 'stab' && /^canard/.test(n) ? 'canard' : d[0]; /* сборщик запада сдаёт ПГО видом stab - у ПГО тангаж обратный */
    L.push({ o, kind, dec: /^ail_u_/.test(n) ? -1 : /^ail_d_/.test(n) ? 1 : 0, plus: d[1] * D2R, minus: (d[2] ?? d[1]) * D2R, side: Math.sign(h[0][0]) || 1, ax: new THREE.Vector3(...h[1]).normalize(), a: 0, rate: RATE[d[0]] * D2R });
  }
  if (!L.some((q) => q.kind === 'stab' || q.kind === 'elev')) for (const q of L) if (q.kind === 'ail') q.kind = 'elevon'; /* бесхвостка (Rafale, Typhoon, Gripen, Mirage 2000): элевоны - и крен, и тангаж */
  const BG = (meta && meta.brakeGear) || 0;
  let flapK = 0, slatK = 0, brakeK = 0; const noBrake = !L.some((q) => q.kind === 'brake' || q.dec) && L.filter((q) => q.kind === 'rud').length >= 2; // без щитка (Су-35С) тормозят рули направления - расходятся наружу
  // c: { roll, pitch, yaw - -1…1 (крен вправо, нос вверх, нос вправо), kmh, aoaK - доля предельного угла атаки 0…1, gear - шасси выпущено, brake }
  function step(dt, c) {
    if (!L.length) return;
    const fl = c.flap != null ? c01(c.flap) : c.gear ? c01((480 - c.kmh) / 180) : 0; // c.flap - доля выпуска по кнопке (самолёт игрока, plane.js); у ботов - по скорости при шасси
    flapK += (fl - flapK) * Math.min(1, dt * 1.5);
    const sl = Math.max(flapK * 0.8, c01((c.aoaK - 0.2) / 0.6)); slatK += (sl - slatK) * Math.min(1, dt * 3); // носки - и по углу атаки в манёвре
    brakeK += ((c.brake ? 1 : 0) - brakeK) * Math.min(1, dt * 3);
    for (const s of L) {
      let d;
      switch (s.kind) {
        case 'ail': d = s.dec ? c11(-s.side * c.roll + s.dec * brakeK) : -s.side * c.roll; break; // A-10A: элерон расщеплён (ail_u / ail_d) - как тормоз половины расходятся вверх и вниз
        case 'flaperon': d = c11(-s.side * c.roll * 0.7 + flapK); break;
        case 'flap': d = flapK; break;
        case 'slat': d = slatK; break;
        case 'stab': d = c11(-c.pitch - s.side * c.roll * 0.35); break;
        case 'rud': d = c11(-c.yaw - (noBrake ? s.side * brakeK * 0.8 : 0)); break;
        case 'brake': d = BG && c.gear ? Math.max(brakeK, BG) : brakeK; break; // BG - F-111F: щиток - передняя створка ниши, при выпущенном шасси открыт
        case 'canard': d = c11(c.pitch * 0.8); break; // ПГО перед центром тяжести: нос вверх - задняя кромка вниз
        case 'elev': d = -c.pitch; break;
        case 'elevon': d = c11(-s.side * c.roll - c.pitch * 0.8); break; // нос вверх - задняя кромка вверх (минус), крен - как элерон
        case 'spoiler': d = Math.max(Math.max(0, s.side * c.roll), brakeK); break; // поднят на опускающемся крыле, оба - как тормоз
        case 'levcon': d = slatK; break;
        // крыло изменяемой стреловидности (МиГ-23 / 27, Су-17М4, Су-24М, F-111F): на малой скорости и с выпущенным шасси - вперёд, к ~950 км/ч - назад;
        // в файле сборщика консоли могут стоять разложенными (ход «плюс» - назад) или сложенными (ход «минус» - вперёд) - одна формула для обоих
        case 'sweep': { const k = c.gear ? 0 : c01(((c.kmh || 0) - 500) / 450); d = (s.plus > 0 ? k : 0) - (s.minus > 0 ? 1 - k : 0); break; }
        case 'fence': d = c.gear ? 0 : c01(((c.kmh || 0) - 500) / 450); break; // Ту-160: корневая часть закрылка встаёт гребнем, когда консоль уходит назад (тот же ход, что у sweep)
        default: d = 0;
      }
      const want = d >= 0 ? d * s.plus : d * s.minus, m = s.rate * dt;
      s.a += Math.max(-m, Math.min(m, want - s.a));
      s.o.quaternion.setFromAxisAngle(s.ax, s.a);
    }
  }
  return { step, get count() { return L.length; } };
}
