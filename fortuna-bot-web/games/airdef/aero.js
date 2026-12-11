// Аэродинамические следы самолёта (Mark 2026-12-03): «лёгкий дымный шлейф для самолётов без форсажа», «юбка при переходе за скорость звука»,
// «линии по краям крыльев на виражах». Общий модуль: «Авиа бой» (avia/combat.js, avia/remote.js) и основная игра (main.js, air.js).
//  • Шлейф (только у самолётов без форсажа - Су-25, A-10, Ту-16…): лёгкая серая лента дыма из каждого сопла (plume.js через fx.ribbon), гуще на большой тяге.
//  • «Юбка» - конденсационное облако (Прандтля - Глауэрта): в разрежении за скачками уплотнения давление и температура падают, влага
//    конденсируется в облако-колокол вокруг самолёта. Растёт к М ≈ 1, за звуком сжимается в тонкий колокол у хвоста и тает к М ≈ 1,1.
//  • Вихревые жгуты с законцовок: в ядре концевого вихря давление ниже - на перегрузке (от ~3 g) влага конденсируется в белые нити,
//    тянущиеся за концами крыла. Гуще у земли (влажнее), выше 10 км слабее.
// Скорость и перегрузка считаются здесь по положению модели в мире от кадра к кадру - одинаково для игрока, ботов и чужих самолётов онлайн.
/* global THREE */
const G = 9.81;
const GEO = new Map(); // ключ самолёта → { tips: [L, R], box } (в осях модели)
const P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), V = new THREE.Vector3(), A = new THREE.Vector3(), Q = new THREE.Vector3(), M4 = new THREE.Matrix4();
const smf = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// скорость звука на высоте h, м/с (до 11 км линейно, выше - постоянная)
const sound = (h) => 340.3 - 0.0041 * Math.max(0, Math.min(11000, h));
// законцовки: вершины модели крайние по размаху (|x| > 96 % полуразмаха) - их среднее с каждой стороны; ящик модели
function measure(model, key) {
  if (key && GEO.has(key)) return GEO.get(key);
  model.updateMatrixWorld(true);
  const inv = M4.copy(model.matrixWorld).invert(), box = new THREE.Box3(), pts = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || (o.userData && o.userData.fx)) return;
    const pos = o.geometry.attributes.position, m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), st = Math.max(1, Math.floor(pos.count / 20000));
    for (let i = 0; i < pos.count; i += st) { const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m); box.expandByPoint(p); pts.push(p); }
  });
  if (box.isEmpty()) box.set(new THREE.Vector3(-6, -1.5, -8), new THREE.Vector3(6, 1.5, 8));
  const half = Math.max(-box.min.x, box.max.x), tips = [-1, 1].map((s) => {
    const c = new THREE.Vector3(); let n = 0;
    for (const p of pts) if (p.x * s > half * 0.96) { c.add(p); n++; }
    return n ? c.divideScalar(n) : new THREE.Vector3(s * half, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2 + 1);
  });
  const g = { tips, box };
  if (key) GEO.set(key, g);
  return g;
}

// «юбка» (Mark 2026-12-03, эталон - запись ScreenRecording_12-03-2026 22-56-36_1.mov, разобрана покадрово): почти однородно-белое плотное
// облако - сзади диск шире размаха, сбоку линза-колокол; край мягкий, размытый, с округлыми буграми, и бугры живут каждый сам по себе - один
// раздувается, соседний опадает («рвано по площади»); самолёт уходит в облако плавно. Растёт к М ≈ 1, за звуком - тонкий колокол у хвоста, тает.
// Сделано, как там: крупные мягкие спрайты плотного дыма без внутренней светотени (стыки не видны), край каждого - бугристый и сам меняет форму,
// каждый пульсирует размером в своём неровном ритме. Пробовали и забраковали: кучевые клубы со своей светотенью («разрозненно»), объём («пластик»).
const NP = 110;
const CONE_VS = `#include <common>
  #include <logdepthbuf_pars_vertex>
  #include <fog_pars_vertex>
  attribute vec4 iA; attribute vec4 iB;   // iA: доля радиуса, место по толщине (-1…1), угол, случайное; iB: размер, темп пульса
  uniform float uK, uR, uZ0, uCy, uShell, uT, uS;
  varying vec2 vUv; varying float vA, vSeed, vY;
  void main() {
    float w = iA.w * 37.0;
    float ang = iA.z + 0.05 * sin(uT * 2.1 + w);
    float rad = uR * 0.8 * iA.x;
    // за звуком - заполненный колокол, выпуклый назад (середина дальше края), тоньше (как на эталоне), не кольцо
    float th = uR * mix(0.22, 0.1, uShell) * (1.0 - 0.6 * iA.x * iA.x), bell = uShell * 0.32 * uR * (1.0 - iA.x * iA.x);
    vec3 c = vec3(cos(ang) * rad, uCy + sin(ang) * rad, uZ0 + iA.y * th + bell) + uR * 0.015 * vec3(sin(uT * 2.3 + w), sin(uT * 2.1 + w * 1.3), 0.0);
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    // пульс размера: у каждого свой темп и неровный ритм (две несоизмеримые частоты) - край облака меняется «рвано», по участкам
    float pr = iB.y, pu = 0.5 + 0.32 * sin(uT * pr + w) + 0.18 * sin(uT * pr * 2.37 + w * 1.7);
    float s = uS * uR * iB.x * mix(1.0, 0.7, uShell) * (0.8 + 0.35 * pu);   // пульс мягкий (Mark: «плавнее»)
    // сплющить вдоль оси полёта, насколько она видна сбоку: сзади - диск, сбоку - тонкая линза (нос и фюзеляж видны, как на эталоне)
    vec2 ax = (modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xy / max(uS, 1e-4); float al = length(ax);
    vec2 e1 = al > 1e-3 ? ax / al : vec2(1.0, 0.0), e2 = vec2(-e1.y, e1.x);
    float sq = mix(1.0, 0.4, clamp(al, 0.0, 1.0));
    mv.xy += (e1 * dot(position.xy, e1) * sq + e2 * dot(position.xy, e2)) * s;
    vUv = uv; vSeed = iA.w; vY = sin(ang) * iA.x;
    vA = uK * smoothstep(1.5, 6.0, -mv.z);   // у самой камеры (вид из кабины) - не заслоняет
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
    vec4 mvPosition = mv; // fog_vertex (atmo.js: облачные тени) берёт mvPosition - без неё шейдер «юбки» не собирался
    #include <fog_vertex>
  }`;
const CONE_FS = `#include <common>
  #include <logdepthbuf_pars_fragment>
  #include <fog_pars_fragment>
  uniform float uL, uT;
  varying vec2 vUv; varying float vA, vSeed, vY;
  float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  void main() {
    #include <logdepthbuf_fragment>
    vec2 p = vUv * 2.0 - 1.0; float r = length(p);
    if (r > 1.0) discard;
    // бугристый край, бугры сами меняют форму (своё время у каждого спрайта)
    vec2 dir = p / max(r, 1e-4); float ts = uT * (0.35 + 0.3 * vSeed) + vSeed * 50.0;
    float lump = n3(vec3(dir * 1.7 + vSeed * 13.0, ts)) * 0.65 + n3(vec3(dir * 3.9 - vSeed * 7.0, ts * 1.6)) * 0.35;
    float edge = 0.62 + 0.32 * lump;
    float a = min(1.0, (1.0 - smoothstep(edge - 0.45, edge, r)) * 1.25) * vA;   // плотная середина, край широкий и мягкий (размытый, как на эталоне)
    if (a < 0.004) discard;
    vec3 col = vec3(0.97, 0.98, 1.0) * mix(0.9, 1.0, 0.5 + 0.5 * vY);  // почти однородный белый: чуть темнее книзу облака
    gl_FragColor = vec4(col * uL, min(0.97, a));
    #include <fog_fragment>
    #include <encodings_fragment>
  }`;
function makeCone(model, g) {
  const b = g.box, len = b.max.z - b.min.z, span = b.max.x - b.min.x;
  const pl = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', pl.attributes.position); geo.setAttribute('uv', pl.attributes.uv); geo.setIndex(pl.index);
  let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) - 1) / 2147483646;
  const iA = new Float32Array(NP * 4), iB = new Float32Array(NP * 4);
  for (let i = 0; i < NP; i++) {
    iA.set([Math.sqrt(rnd()), rnd() * 2 - 1, rnd() * 6.2832, rnd()], i * 4);
    iB.set([0.6 + 0.35 * rnd(), 0.7 + 1.3 * rnd(), 0, 0], i * 4);
  }
  geo.setAttribute('iA', new THREE.InstancedBufferAttribute(iA, 4)); geo.setAttribute('iB', new THREE.InstancedBufferAttribute(iB, 4)); geo.instanceCount = NP;
  const U = { uK: { value: 0 }, uR: { value: 1 }, uZ0: { value: 0 }, uCy: { value: (b.min.y + b.max.y) / 2 }, uShell: { value: 0 }, uT: { value: 0 }, uS: { value: 1 }, uL: { value: 1 }, ...THREE.UniformsLib.fog };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: CONE_VS, fragmentShader: CONE_FS, transparent: true, depthWrite: false, fog: true });
  const m = new THREE.Mesh(geo, mat); m.renderOrder = 6; m.frustumCulled = false; m.visible = false; m.userData.fx = true;
  model.add(m);
  const ws = new THREE.Vector3();
  // s - число Маха (или сила с форсом): размер, переход в тонкий колокол, место вдоль самолёта
  const shape = (s) => {
    U.uR.value = Math.max(span * 0.95, len * 0.45) * (0.5 + 0.6 * smf(0.96, 1.0, s)) * (1 - 0.32 * smf(1.0, 1.06, s));
    U.uShell.value = smf(0.995, 1.05, s);
    U.uZ0.value = b.min.z + len * (0.55 + 0.25 * U.uShell.value);
    U.uS.value = model.getWorldScale(ws).x;
  };
  return { m, U, shape };
}

// model - модель самолёта (Object3D, нос -z); key - ключ (кэш законцовок); nozzles - срезы сопел в осях модели; nr - радиус среза, м;
// dry - без форсажа (тогда есть дымный шлейф); cone - рисовать «юбку» (дозвуковым самолётам не нужна); ro - порядок отрисовки «юбки»
// шлейф без форсажа: множитель ширины и расплывания по самолёту (Mark 2026-12-09: «дым от двигателей Су-25 большеват»)
const DRY_K = { e_su25: 0.6 };
export function createAero(model, { key = '', nozzles = [], nr = 0.45, dry = false, cone = true, ro = 6 } = {}) {
  const g = measure(model, key);
  const C = cone ? makeCone(model, g) : null;
  if (C) C.m.renderOrder = ro; // «Авиа бой»: после облаков и грозового слоя (clouds 200, weather deck 150/250), иначе слой ложится поверх «юбки» и режет её (Mark 2026-12-04)
  const dk = DRY_K[String(key).replace(/_far$/, '')] ?? 1; /* размер шлейфа самолёта (DRY_K) */
  const exh = (nozzles || []).map(() => ({})), EXH = { a: 0, c: [0.6, 0.585, 0.6], w: 5.2 * dk, g: [2.2 * dk, 0], life: [2.6, 0], fl: [1, 0.8, 0.6], br: 0.3, len: [1, 1], ramp: 0.05, puff: true, rate: 60, core: 0.6 }; // puff - клубами, как в War Thunder Mobile (Mark 2026-12-11: «вот как должен выглядеть дым из сопел, где нет огня»), rate - клубов в секунду, core - плотность частой струи у сопла (вблизи камеры)
  const VX = { a: 0, c: [0.96, 0.97, 1.0], w: 1.0, g: [0.35, 0], life: [0.9, 0], fl: [1, 1, 1], br: 0.3, len: [1, 1], ramp: 0.02 };
  let msS = null, tipKeys = null, lp = null, lv = new THREE.Vector3(), gS = 1, t = 0, mach = 0;
  const api = {
    get mach() { return mach; }, get g() { return gS; },
    force: null, // стенды: { cone: 0…1, vx: 0…1 } - показать без разгона и виража
    // fx - эффекты (units-render createFx: ribbon); o: thr 0…1, light - яркость сцены, cam - позиция камеры (вдали следы не нужны), far - м
    update(dt, fx, o = {}) {
      if (!(dt > 0)) return;
      t += dt;
      model.getWorldPosition(P1);
      if (!lp) { lp = P1.clone(); return; }
      V.copy(P1).sub(lp).divideScalar(dt); lp.copy(P1);
      const sp = V.length();
      if (sp > 1500) { lv.copy(V); return; }                                    // перенос (возрождение, телепорт) - не считаем
      // перегрузка: ускорение поперёк скорости плюс поддержка против тяжести
      A.copy(V).sub(lv).divideScalar(dt); lv.copy(V); A.y += G;
      if (sp > 1) { Q.copy(V).divideScalar(sp); A.addScaledVector(Q, -A.dot(Q)); }
      gS += (Math.min(12, A.length() / G) - gS) * Math.min(1, dt * 4);
      mach = sp / sound(P1.y);
      const near = !o.cam || P1.distanceTo(o.cam) < (o.far || 4000), L = o.light ?? 1;
      // «юбка»
      if (C) {
        const fm = api.force && api.force.cone != null ? api.force.cone : null; // стенд: 0…1 - М 0,96…1,08 (0,5 - самый большой колокол)
        const ms0 = fm != null ? 0.96 + 0.12 * fm : mach;
        msS = msS == null ? ms0 : msS + (ms0 - msS) * Math.min(1, dt * 2.5); const ms = msS; // плавно: облако растёт и тает без рывков вслед за скоростью
        const k = smf(0.955, 0.985, ms) * (1 - smf(1.05, 1.11, ms)) * (0.75 + 0.25 * smf(2, 5, gS)) * (1 - 0.35 * smf(12000, 16000, P1.y));
        C.m.visible = near && k > 0.01;
        if (C.m.visible) { C.shape(ms); C.U.uK.value = Math.min(1, k * 1.15); C.U.uT.value = t; C.U.uL.value = Math.max(0.35, Math.min(1.2, L)); }
      }
      if (!fx || !fx.ribbon || !near) return;
      model.updateMatrixWorld();
      // шлейф без форсажа
      if (dry && exh.length) {
        EXH.a = 0.17 + 0.08 * Math.max(0, Math.min(1, o.thr ?? 0.8));
        nozzles.forEach((n, i) => { P0.copy(n).applyMatrix4(model.matrixWorld); exh[i].speed = sp; fx.ribbon(exh[i], P0.x, P0.y, P0.z, EXH, nr); });
      }
      // вихревые жгуты с законцовок
      const kv = api.force && api.force.vx != null ? api.force.vx : smf(3.0, 6.0, gS) * smf(80, 170, sp) * (1 - 0.6 * smf(8000, 12000, P1.y));
      if (kv > 0.03) {
        if (!tipKeys) tipKeys = [{}, {}];                                         // новый «пробег» - новые ленты (иначе лента протянется через паузу)
        VX.a = 0.5 * kv;
        g.tips.forEach((tp, i) => { P0.copy(tp).applyMatrix4(model.matrixWorld); fx.ribbon(tipKeys[i], P0.x, P0.y, P0.z, VX, 0.25 + 0.3 * kv); });
      } else tipKeys = null;
    },
    dispose() { if (C) { model.remove(C.m); C.m.geometry.dispose(); C.m.material.dispose(); } },
  };
  return api;
}
