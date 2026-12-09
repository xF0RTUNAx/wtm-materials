// Пожар повреждённого самолёта (Mark 2026-12-03: «пожар из Blender у нужной зоны самолёта при повреждении двигателя или бака»).
// Лист tools/airdef-fx/fire/fire.py → pack.py → fx/fire2.webp (слабые - fire2_lo.webp): 16 кадров петли, клетка 1 : 3, пробоина - у верхнего края
// (0,7 м из 9 м), поток - вниз. RGB - пламя (сложение, sRGB), A - густой чёрный дым за пламенем (обычная альфа).
// Квадрат на экране: ось - проекция направления потока (назад от скорости), ширина 3 м и длина 9 м × масштаб. Когда поток идёт на камеру /
// от неё (вид сзади или спереди), длина сжимается до 30 % - видно ядро и клубок пламени, а не пропадает в линию.
// Два набора с общей геометрией: пламя - слой огня (сложение, поверх дыма), дым - слой дыма (половина разрешения, мягкий край о глубину кадра).
// Пул - на кадр: plane-damage.js кладёт (put) горящие зоны каждый кадр, update рисует; «Время ×4» зовёт update несколько раз - без новых не стирать,
// а шаги боя до отрисовки кладут ту же зону несколько раз - по ключу (зона самолёта) она одна.
// Вид сзади (Mark 2026-12-04: «сзади искусственно, огонь не перекрывает сопло - словно приклеено»): лист вдоль потока сплющен, поэтому
// поверх сопла - круглый очаг (третий набор, ball): тот же лист, развёрнутый по кругу (радиус - вниз по потоку, угол - поперёк с колыханием),
// радиус 2,4 сопла, вынесен к камере; сбоку его нет, сзади лист пламени притушен - переход плавный по тому, насколько поток виден сбоку.
/* global THREE */
import { FOG_LIN, FOG_U, FXU, SOFT_GLSL } from '../drone/world.js?v=20261209d';

const url = (f) => new URL(`./fx/${f}`, import.meta.url).href;
const WEB = typeof document !== 'undefined' && !!document.createElementNS && typeof Image !== 'undefined'; // стенды Deno - без картинок
const SRC = 1 - 0.7 / 9; // пробоина в клетке (доля высоты снизу)
const VS = `#include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec3 iPos, iDir, iSize; attribute vec4 iF;
  uniform float fogDensity;
  varying vec2 vUv; varying vec4 vF; varying float vFog, vM, vB, vOc;
  void main() {
    vUv = vec2(uv.x, uv.y * 1.3); vF = iF; vOc = smoothstep(0.05, 0.6, dot(normalize(iDir), normalize(cameraPosition - iPos))); /* дым идёт по потоку: камера ниже по потоку - шлейф между ней и очагом */ vM = max(1.0, 2.4 * iSize.z / (0.35 * iSize.x)); // квадрат выше листа на 30 % (2,7 м против потока): увеличенный очаг у пробоины не срезается кромкой   // iSize.z - радиус сопла (м): очаг у пробоины не уже 2,4 радиуса
    vec4 mv0 = viewMatrix * vec4(iPos, 1.0); float d = max(-mv0.z, 0.1);
    mv0.xyz += normalize(-mv0.xyz) * min(iF.w, d * 0.5);                // к камере на радиус сопла (корпуса): огонь охватывает сопло, а не прячется в нём
    vec2 a2 = (viewMatrix * vec4(iDir, 0.0)).xy; float pl = length(a2);
    vec2 fw = pl > 1e-4 ? a2 / pl : vec2(0.0, -1.0), sd = vec2(-fw.y, fw.x); vB = 1.0 - smoothstep(0.25, 0.75, pl);
    float L = 9.0 * iSize.y * max(pl, 0.3);                              // длина на экране: поток на камеру - короче
    vec2 q = sd * position.x * 3.0 * iSize.x + fw * (${SRC.toFixed(4)} - vUv.y) * L;
    gl_Position = projectionMatrix * vec4(mv0.xyz + vec3(q, 0.0), 1.0);
    vFog = 1.0 - exp(-fogDensity * fogDensity * d * d);
    #include <logdepthbuf_vertex>
  }`;
// кадр петли: f0/f1 и смесь - по времени и своей фазе (у каждой зоны свой рисунок)
const CELL = `uniform float uT;
  vec4 fireTex(sampler2D m, vec2 uv) { uv = clamp(uv, 0.0, 1.0); float fr = mod(uT * 22.0 + vF.x * 16.0, 16.0), f0 = floor(fr), f1 = mod(f0 + 1.0, 16.0);
    vec2 c0 = (vec2(mod(f0, 4.0), 3.0 - floor(f0 / 4.0)) + uv) / 4.0, c1 = (vec2(mod(f1, 4.0), 3.0 - floor(f1 / 4.0)) + uv) / 4.0;
    return mix(texture2D(m, c0), texture2D(m, c1), fr - f0); }`;
const FS_FLAME = `#include <common>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D map; uniform float gain; uniform sampler2D tFx; uniform vec2 fxSize; uniform float fxK, tFxOn;
  varying vec2 vUv; varying vec4 vF; varying float vFog, vM, vB, vOc;
  ${CELL}
  void main() {
    #include <logdepthbuf_fragment>
    vec3 c = pow(fireTex(map, vUv).rgb, vec3(2.2));
    // горит двигатель - сопло в огне целиком (Mark 2026-12-04): у пробоины - копия начала пламени, увеличенная в vM раз (до 2,4 радиуса сопла);
    // берётся только первый метр листа - дальше язык и дым прежней ширины
    // у самой пробоины лист почти пуст (язык набирает силу за 0,3-0,4 м) - копия берётся с 0,4 м: у очага сразу развитый огонь во всю ширину,
    // против потока гаснет за ≈ 0,3 радиуса сопла × vM, по потоку - сливается с языком листа
    if (vM > 1.01) { vec2 S = vec2(0.5, ${SRC.toFixed(4)}), u2 = S + vec2(0.0, -0.4 / 9.0) + (vUv - S) / vM; float dn = (S.y - u2.y) * 9.0, du = (S.y - vUv.y) * 9.0 / vM;
      c = max(c, pow(fireTex(map, u2).rgb, vec3(2.2)) * (1.0 - smoothstep(0.7, 1.5, dn)) * smoothstep(-0.3, 0.0, du)); }
    c *= vF.y * (1.0 - 0.75 * vB);                                          // сзади - круглый очаг (ball), лист притушен
    c *= 1.0 - 0.9 * tFxOn * vOc * texture2D(tFx, gl_FragCoord.xy * fxK / fxSize).a; // дым перед очагом (уже нарисованный в этом кадре, post.js tFx) гасит пламя: огонь не поверх дыма (Mark 2026-12-09)
    if (max(c.r, max(c.g, c.b)) < 0.004) discard;
    gl_FragColor = vec4(c * gain * (1.0 - vFog), 1.0);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`;
const FS_SMOKE = `#include <common>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D map; uniform vec3 fogColor, uLight;
  varying vec2 vUv; varying vec4 vF; varying float vFog, vM, vB, vOc;
  ${SOFT_GLSL}
  ${CELL}
  void main() {
    #include <logdepthbuf_fragment>
    float a = fireTex(map, vUv).a * vF.z * (1.0 - 0.4 * vB) * fxSoft(2.0);
    if (a < 0.004) discard;
    vec3 c = vec3(0.075, 0.07, 0.065) * (uLight * 1.4 + 0.15);              // копоть керосина: чёрная, чуть подсвечена небом и солнцем
    gl_FragColor = vec4(mix(c, fogColor, vFog), clamp(a, 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`;

// рваный край очага сзади: радиус меняется по углу (три гармоники, медленно бегут) - не круг и не «солнышко»
const RAG = `vec2 q = vUv * 2.0 - 1.0; float rho = length(q), th = atan(q.y, q.x);
    float rm = 0.72 + 0.16 * sin(th * 2.0 + vF.x * 9.0 + uT * 0.9) + 0.1 * sin(th * 5.0 - uT * 2.3 + vF.x * 4.0) + 0.06 * sin(th * 9.0 + uT * 4.1), rr = rho / rm;`;
// круглый очаг сзади: квадрат к камере у пробоины, радиус 2,4 сопла (сбоку - ноль: квадрат схлопнут)
const VS_BALL = `#include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec3 iPos, iDir, iSize; attribute vec4 iF;
  uniform float fogDensity, uT, uK;
  varying vec2 vUv; varying vec4 vF; varying float vFog, vB, vOc;
  void main() {
    vUv = uv; vF = iF; vOc = smoothstep(0.05, 0.6, dot(normalize(iDir), normalize(cameraPosition - iPos))); /* дым идёт по потоку: камера ниже по потоку - шлейф между ней и очагом */
    vec4 mv0 = viewMatrix * vec4(iPos, 1.0); float d = max(-mv0.z, 0.1);
    mv0.xyz += normalize(-mv0.xyz) * min(iF.w * 1.1 + iSize.z * 2.6, d * 0.5); // + сдвиг очага двигателя вперёд от среза (plane-damage.js): сопло не закрывает очаг
    float pl = length((viewMatrix * vec4(iDir, 0.0)).xy); vB = 1.0 - smoothstep(0.25, 0.75, pl);
    float R = iSize.z * 2.4 * uK * (0.6 + 0.4 * vB) * step(0.01, vB), an = iF.x * 6.283 + uT * 0.4;
    vec2 q = position.xy * 2.0 * R; q = vec2(cos(an) * q.x - sin(an) * q.y, sin(an) * q.x + cos(an) * q.y);
    gl_Position = projectionMatrix * vec4(mv0.xyz + vec3(q, 0.0), 1.0);
    vFog = 1.0 - exp(-fogDensity * fogDensity * d * d);
    #include <logdepthbuf_vertex>
  }`;
// лист по кругу: радиус ρ - вниз по потоку (ρ² · 2,2 м: середина - самое горячее у пробоины), угол - поперёк языка с колыханием (языки во все стороны)
const FS_BALL = `#include <common>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D map; uniform float gain; uniform sampler2D tFx; uniform vec2 fxSize; uniform float fxK, tFxOn;
  varying vec2 vUv; varying vec4 vF; varying float vFog, vB, vOc;
  ${CELL}
  void main() {
    #include <logdepthbuf_fragment>
    ${RAG}
    float j = (0.04 * sin(th * 3.0 + vF.x * 6.283 + uT * 1.7) + 0.025 * sin(th * 7.0 - uT * 2.9 + vF.x * 17.0)) * rr; // в пределах языка: без «лучей звёздочки»
    vec3 c = pow(fireTex(map, clamp(vec2(0.5 + j, ${SRC.toFixed(4)} - rr * rr * 2.2 / 9.0), 0.0, 1.0)).rgb, vec3(2.2));
    c *= vF.y * vB * (1.0 - smoothstep(0.75, 1.0, rr)) * (0.8 + 0.2 * sin(uT * 13.0 + vF.x * 40.0));   // край рваный, яркость дрожит
    c *= 1.0 - 0.9 * tFxOn * vOc * texture2D(tFx, gl_FragCoord.xy * fxK / fxSize).a; // дым перед очагом (уже нарисованный в этом кадре, post.js tFx) гасит пламя: огонь не поверх дыма (Mark 2026-12-09)
    if (max(c.r, max(c.g, c.b)) < 0.004) discard;
    gl_FragColor = vec4(c * gain * (1.0 - vFog), 1.0);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`;

// копоть вокруг очага сзади (слой дыма): дым листа по кругу дальше по потоку - огонь сидит в чёрном дыму, а не висит диском
const FS_BALL_SMOKE = `#include <common>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D map; uniform vec3 fogColor, uLight;
  varying vec2 vUv; varying vec4 vF; varying float vFog, vB, vOc;
  ${SOFT_GLSL}
  ${CELL}
  void main() {
    #include <logdepthbuf_fragment>
    ${RAG}
    float j = (0.15 * sin(th * 4.0 - vF.x * 5.0 + uT * 1.1) + 0.1 * sin(th * 6.0 + uT * 1.9)) * rr;
    float a = fireTex(map, clamp(vec2(0.5 + j, ${SRC.toFixed(4)} - (0.8 + rr * rr * 4.5) / 9.0), 0.0, 1.0)).a;
    a *= vF.z * vB * 0.9 * (1.0 - smoothstep(0.7, 1.0, rr)) * fxSoft(2.0);
    if (a < 0.004) discard;
    vec3 c = vec3(0.075, 0.07, 0.065) * (uLight * 1.4 + 0.15);
    gl_FragColor = vec4(mix(c, fogColor, vFog), clamp(a, 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`;

export function createFireFx(scene, P) {
  const MAX = 24;
  const tex = WEB ? new THREE.TextureLoader().load(url(P.fxLo || P.halfFx ? 'fire2_lo.webp' : 'fire2.webp'), () => { api.ready = true; }) : new THREE.Texture();
  const geo = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('position', pl.attributes.position); geo.setAttribute('uv', pl.attributes.uv); geo.setIndex(pl.index);
  const A = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const aPos = A(3), aDir = A(3), aSize = A(3), aF = A(4);
  geo.setAttribute('iPos', aPos); geo.setAttribute('iDir', aDir); geo.setAttribute('iSize', aSize); geo.setAttribute('iF', aF); geo.instanceCount = 0;
  const uT = { value: 0 };
  const mk = (fs, blend, uniforms, ro, vs = VS) => {
    const mat = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: blend, side: THREE.DoubleSide, extensions: { fragDepth: true },
      uniforms: { map: { value: tex }, fogDensity: FOG_U, uT, ...uniforms } });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = ro; mesh.visible = false; scene.add(mesh); return mesh;
  };
  const smoke = mk(FS_SMOKE, THREE.NormalBlending, { ...FXU, fogColor: { value: FOG_LIN }, uLight: { value: new THREE.Vector3(1, 1, 1) } }, 3);
  const OCU = { tFx: FXU.tFx, tFxOn: FXU.tFxOn, fxSize: FXU.fxSize, fxK: FXU.fxK };
  const flame = mk(FS_FLAME, THREE.AdditiveBlending, { gain: { value: 1.15 }, ...OCU }, 5), ball = mk(FS_BALL, THREE.AdditiveBlending, { gain: { value: 1.0 }, uK: { value: 1 }, ...OCU }, 5, VS_BALL),
    ballS = mk(FS_BALL_SMOKE, THREE.NormalBlending, { ...FXU, fogColor: { value: FOG_LIN }, uLight: smoke.material.uniforms.uLight, uK: { value: 1.7 } }, 3, VS_BALL);
  let n = 0, fresh = false, idle = 0; const keys = [];
  const api = {
    ready: !WEB, mats: [smoke.material, flame.material, ball.material, ballS.material],
    setLayers(fxL, addL) { smoke.layers.set(fxL); ballS.layers.set(fxL); flame.layers.set(addL); ball.layers.set(addL); },
    // очаг на этот кадр: key - зона самолёта (повтор за кадр - на её же место), p - пробоина (мир), d - куда сносит поток (единичный, мир), w - ширина ×, len - длина ×, kf / ks - яркость пламени / густота дыма, seed - фаза рисунка,
    // push - на сколько вынести к камере (радиус сопла или фюзеляжа), r - радиус сопла (очаг у пробоины и круглый очаг сзади - по нему)
    put(key, p, d, w, len, kf, ks, seed, push = 0, r = 0.3) {
      if (!fresh) { n = 0; fresh = true; }
      let i = keys.indexOf(key); if (i < 0 || i >= n) { if (n >= MAX) return; i = n++; keys[i] = key; }
      aPos.setXYZ(i, p.x, p.y, p.z); aDir.setXYZ(i, d.x, d.y, d.z); aSize.setXYZ(i, w, len, r); aF.setXYZW(i, seed, kf, ks, push);
    },
    clear() { n = 0; fresh = false; keys.length = 0; geo.instanceCount = 0; smoke.visible = flame.visible = ball.visible = ballS.visible = false; },
    update(dt, light) {
      uT.value = (uT.value + dt) % 1000;
      if (light) smoke.material.uniforms.uLight.value.copy(light);
      if (fresh) {
        fresh = false; idle = 0; geo.instanceCount = n; smoke.visible = flame.visible = ball.visible = ballS.visible = n > 0 && api.ready;
        if (n) aPos.needsUpdate = aDir.needsUpdate = aSize.needsUpdate = aF.needsUpdate = true;
      } else if ((idle += dt) > 0.15 && geo.instanceCount) api.clear(); // самолёт пропал или потушен
    },
  };
  return api;
}
