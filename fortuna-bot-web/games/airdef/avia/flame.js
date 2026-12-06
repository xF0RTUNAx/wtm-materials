// «Авиа бой»: пламя сопел. С 2026-12-01 - запечённое в Blender (Cycles) сборщиком пламени (Свои/Пламя сопел, СОСТОЯНИЕ.md):
// таблица срезов струи по углу к оси (20 углов × 16 кадров мерцания × 3 режима: ab - полный форсаж, part - частичный, dry - максимал),
// столбец кадров среза сопла (кипение, карта розжига, искры). Атлас - ДАННЫЕ (яркость, температура, кольца, непрозрачность), цвет -
// палитра прежнего flame.js (Mark: «пламя по цвету на основе текущего, а взаимодействовать с миром каждый по своему»). Шейдер - avia/flame/flame.glsl.
// Струя - цилиндр-оболочка на каждое сопло, шейдер строит луч из камеры (верная перспектива и вид сзади). Связь с миром у каждого сопла своя:
// свет сцены (uLight, uDay), тяга и форсаж (uI, режимы), nr → масштаб, высота → длина (kLen), своя фаза мерцания.
// Атлас: ПК 4096² (4 выборки на пиксель), телефон 2048² (#define LO, 2 выборки). Не загрузился - прежнее процедурное пламя (ниже).
// «Авиа бой»: пламя сопел (Mark 2026-12-01: прежнее «смотрится нереалистично»). Струя - лента вдоль оси сопла, повёрнутая к камере (объём
// подделывается профилем поперёк), рисунок - в шейдере: на форсаже сине-белое ядро и оранжевая оболочка, скачки уплотнения («бриллианты»:
// 4-6 ярких узлов с шагом ~0,9 диаметра, гаснут к хвосту), длина и яркость - от режима, мерцание по времени. Без форсажа - лишь короткое
// тусклое свечение у среза (днём почти не видно). Днём на солнце пламя полупрозрачно, в сумерках и грозу - ярче (делится на свет сцены).
// Сзади - светящееся нутро сопла (диск на срезе, видно, когда смотришь в сопло).
/* global THREE */
import { ktxLoadUrl } from '../ktx.js?v=20261206b';

const VS = `
uniform vec3 uCam; uniform float uLen, uR; attribute float aSide; varying vec2 vQ; varying float vView;
void main() {
  /* лента: ось сопла +z модели; поворот вокруг оси к камере */
  vec3 o = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, ax = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
  vec3 toC = normalize(uCam - o), sd = normalize(cross(ax, toC) + vec3(1e-5));
  float u = position.y, w = uR * mix(1.0, 0.55, u) * (1.0 + 0.25 * sin(u * 3.1416));
  vec3 p = o + ax * (u * uLen) + sd * position.x * w * 1.25;
  vQ = vec2(position.x, u); vView = abs(dot(ax, toC));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FS = `
uniform float uT, uAB, uGrow, uThr, uLight, uSeed, uLen, uR; varying vec2 vQ; varying float vView;
float h1(float x) { return fract(sin(x * 127.1 + uSeed) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  /* по роликам Mark (форсаж МиГ-29 и J-8): струя полупрозрачная, у сопла оранжево-жёлтая, дальше лососево-розовая, без белого;
     поперёк всей струи - кольца скачков уплотнения; длина растёт при розжиге ~1 с */
  float u0 = vQ.y, u = vQ.y / max(uGrow, 0.001), r = abs(vQ.x); if (u > 1.0 && u0 > 0.2) discard; /* струя - только когда выдвинулась (uGrow); свечение без форсажа - у среза */
  float fl = 0.85 + 0.15 * n1(uT * 23.0 + u * 6.0) + 0.1 * n1(uT * 41.0);
  float shell = exp(-r * r * 2.4), core = exp(-r * r * 7.0), tail = 1.0 - smoothstep(0.45, 1.0, u), head = smoothstep(0.0, 0.03, u);
  float stp = 0.95 * 2.0 * uR / (uLen * max(uGrow, 0.05)), k = u / stp;
  float ring = pow(max(0.0, 1.0 - abs(fract(k) - 0.5) * 2.0), 3.0) * exp(-k * 0.18) * smoothstep(0.02, 0.08, u);
  vec3 cNear = vec3(1.0, 0.6, 0.22), cFar = vec3(1.0, 0.38, 0.42);
  vec3 c = mix(cNear, cFar, smoothstep(0.05, 0.45, u));
  vec3 ab = c * (shell * (0.3 + 0.7 * ring) * 1.6 + core * 0.45) * tail * head * fl;
  vec3 dry = vec3(1.0, 0.35, 0.1) * shell * (1.0 - smoothstep(0.0, 0.2, u0)) * 0.2 * uThr * fl;
  ab *= step(u, 1.0) * smoothstep(0.0, 0.15, uGrow);
  vec3 col = mix(dry, ab, uAB) / uLight;
  gl_FragColor = vec4(col, clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0));
}`;
// нутро сопла: диск на срезе, светится, когда смотришь сзади в сопло
const DVS = `uniform vec3 uCam; varying float vV; varying vec2 vP;
void main() { vec3 o = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, ax = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0)); vV = max(0.0, dot(ax, normalize(uCam - o))); vP = position.xy;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const DFS = `uniform float uAB, uThr, uLight, uT, uSeed, uFill, uDR; varying float vV; varying vec2 vP;
float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() { /* срез на форсаже - кипящий оранжево-жёлтый огонь (ролики Mark), по нижней кромке - яркие точки; без форсажа - тёмно-красное нутро */
  vec2 Q = vP / uDR; float r = length(Q); /* 0 - центр, 1 - край огня (радиус диска uDR) */
  float boil = vn(Q * 3.5 + vec2(uT * 1.7, -uT * 2.3)) * 0.6 + vn(Q * 9.0 - uT * 3.1) * 0.4;
  float rim = smoothstep(0.75, 0.95, r) * smoothstep(0.0, -0.4, Q.y / max(r, 1e-3)) * step(0.82, vn(vec2(atan(Q.y, Q.x) * 6.0, uT * 4.0)));
  float fk = clamp(uFill, 0.0, 1.0); /* пока заливается - тусклее и краснее, к полному - оранжево-жёлтый */
  /* цвета - замер по кадрам ролика Mark (sRGB): разгорание - оранжевый (0,91 0,51 0,31), полный - персиково-жёлтый (1,0 0,84 0,59),
     пятно жара сверху - почти белое (1,0 0,96 0,8); огонь в глубине сопла, у кромки темнее */
  float top = smoothstep(-0.2, 0.7, Q.y);
  vec3 hot = mix(vec3(0.95, 0.38, 0.14) * 1.7, mix(vec3(1.0, 0.45, 0.16), vec3(1.0, 0.68, 0.36), boil) * 1.45, fk * fk) * (0.7 + 0.4 * top)
           + vec3(1.0, 0.8, 0.55) * top * fk * 0.25 + vec3(1.0, 0.8, 0.5) * rim * 1.6; /* полный - насыщенно-оранжевый, светлее к верху (не белый: ролик) */
  /* розжиг (ролик Mark, 6 к/с): сначала ровное оранжевое кольцо по внутренней стенке, равномерно утолщается к центру; искры по нижней кромке */
  float front = 1.0 - uFill + 0.06 * (Q.y / max(r, 1e-3)) * (1.0 - uFill), fill = smoothstep(front - 0.12, front + 0.12, r); /* ровное кольцо по стенке, чуть раньше сверху (ролик) */
  vec3 c = mix(vec3(0.6, 0.16, 0.04) * 0.35 * uThr, hot, uAB * fill) * (1.0 - r * r * 0.6) * smoothstep(0.15, 0.6, vV) / uLight;
  gl_FragColor = vec4(c, clamp(max(c.r, c.g), 0.0, 1.0)); }`;

const QG = (() => { const g = new THREE.BufferGeometry(), P = [], I = [], N = 24; // лента: x -1…1 поперёк, y 0…1 вдоль
  for (let i = 0; i <= N; i++) { const y = i / N; P.push(-1, y, 0, 1, y, 0); if (i < N) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; })();

// яркость сцены для пламени: ≈ 1 ясным днём, меньше в сумерках и под грозой (U - uniforms атмосферы)
// h - высота, м (необязательно): над слоем грозы солнце открыто, как у неба atmo.js (deckSun) - иначе «юбка» над тучами серая (Mark 2026-12-04)
export function sceneLight(U, h) { const s = U.uSunL.value, a = U.uAmb.value, sun = Math.max(0, U.uSun.value.y) * s.y * (1 - U.uOvc.value * 0.97 * (h == null ? 1 : Math.min(1, Math.max(0, (U.uDeck.value + 250 - h) / 400)))); return Math.max(0.3, Math.min(1.3, (sun + a.y * 2.2) / 2.8)); }

// запасное (атлас не загрузился): прежнее процедурное пламя - лента к камере
function procFlames(root, nozzles, nr, U0, PF = P0) {
  const U = { uCam: U0.uCam, uDR: { value: nr * 0.84 }, uT: { value: 0 }, uAB: { value: 0 }, uGrow: { value: 0 }, uFill: { value: 0 }, uThr: { value: 0 }, uLight: { value: 1 }, uSeed: { value: Math.random() * 100 }, uLen: { value: nr * 14 }, uR: { value: nr } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const dmat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: DVS, fragmentShader: DFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const items = [];
  for (const n of nozzles || []) {
    const m = new THREE.Mesh(QG, mat); m.position.copy(n); m.frustumCulled = false; m.renderOrder = 270; m.userData.fx = true; root.add(m);
    const d = new THREE.Mesh(new THREE.CircleGeometry(nr * 0.84, 24), dmat); d.position.copy(n).add(new THREE.Vector3(0, 0, -0.06 * nr)); /* огонь чуть в глубине сопла, меньше среза - кромка остаётся тёмной (ролик) */ d.frustumCulled = false; d.renderOrder = 269; d.userData.fx = true; root.add(d);
    items.push(m, d);
  }
  let ab = 0, grow = 0, fill = 0, tI = 0;
  return {
    // thr 0…1, ab - форсаж, light - яркость сцены (≈ 1 днём, меньше в сумерках и грозу), dt - с
    update(dt, thr, abOn, light) {
      if (PF.noAB) abOn = false;
      /* розжиг (ролики Mark): нутро сопла разгорается за ~0,3 с, струя выдвигается назад за ~1 с; гаснет быстрее */
      /* розжиг по ролику Mark: 0-0,3 с темно; 0,3-1,5 с кольцо по стенке утолщается к центру (срез залит к ~1,5 с); только потом струя выдвигается за ~1,2 с.
         выключение - всё гаснет за ~0,5 с */
      tI = abOn ? tI + dt : Math.max(0, Math.min(tI, 1.6) - dt * 3.2);
      const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      ab = sm(0.25, 1.0, tI); fill = sm(0.3, 1.5, tI) * 1.15; grow = sm(1.45, 2.7, tI); U.uFill.value = fill;
      U.uT.value += dt; U.uAB.value = ab; U.uGrow.value = grow; U.uThr.value = thr; U.uLight.value = Math.max(0.35, light);
      U.uLen.value = nr * 18; for (const it of items) it.visible = !PF.noAB && (thr > 0.05 || ab > 0.02); /* без форсажа огня в сопле не видно (Mark 2026-12-03: Су-25, A-10) */
    },
    items, // меши (основная игра переносит их на слой огня: units-render attachFlames)
    dispose() { for (const it of items) it.parent && it.parent.remove(it); },
  };
}


// пламя по двигателю самолёта (2026-12-01, Mark: «новый огонь сопел для каждого самолёта»): len - длина струи на форсаже (×), gain - яркость,
// shock - кольца скачков уплотнения (+ ярче, − слабее), noAB - форсажа нет (сопло без огня и свечения). Палитра - общая (прежний flame.js).
const P0 = { len: 1, gain: 1, shock: 0 };
export const FLAME = {
  mig29: { len: 1, shock: 0.1 }, e_mig29k: { len: 1, shock: 0.1 },                                    // РД-33 / РД-33МК
  e_su27: { len: 1.1 }, su30: { len: 1.1 }, e_su33: { len: 1.1 }, e_su34: { len: 1.1, gain: 1.05 },   // АЛ-31Ф
  e_su35: { len: 1.15, gain: 1.05 }, e_su57: { len: 1.15, gain: 1.05 },                               // АЛ-41Ф1С
  e_mig31: { len: 1.4, gain: 1.15, shock: 0.15 },                                                     // Д-30Ф6 - самый большой факел
  e_mig21n: { len: 1.2, shock: 0.2 }, e_mig23: { len: 1.2, shock: 0.2 }, e_mig27: { len: 1.2, shock: 0.2 }, // Р-25-300 / Р-29
  e_su24: { len: 1.2, shock: 0.15 }, e_su17: { len: 1.2, shock: 0.15 },                               // АЛ-21Ф-3
  e_f15e: { len: 1, shock: 0.15 }, f16: { len: 1, shock: 0.15 }, e_f18c: { len: 0.95 }, f18: { len: 0.95 }, // F100 / F110 / F404 / F414
  e_f22: { len: 0.7, gain: 0.75, shock: -0.3 },                                                       // F119: плоское сопло гасит струю
  e_f35: { len: 1, gain: 0.9 },                                                                       // F135
  e_f4: { len: 1, shock: 0.35 },                                                                      // J79 - заметные «бриллианты»
  e_f111: { len: 1.3, shock: 0.4, gain: 1.1 },                                                        // TF30 - длинный факел с кольцами
  e_f5: { len: 0.8, gain: 0.9 }, e_f100: { len: 0.9 },                                                // J85 / J57
  e_typhoon: { len: 0.95 }, e_rafale: { len: 0.9 }, e_gripen: { len: 0.95 },                          // EJ200 / M88 / RM12
  e_mirage: { len: 1, shock: 0.1 }, e_mirage_f1: { len: 1 }, e_viggen: { len: 1.15, gain: 1.05 }, e_draken: { len: 1 }, // M53 / Atar 9K50 / RM8 / RM6C
  e_a10: { noAB: true }, e_su25: { noAB: true }, e_etendard: { noAB: true }, e_yak38: { noAB: true },  // без форсажа
};
export const flameOf = (key) => ({ ...P0, ...(FLAME[key] || {}) });

// ---------- запечённое пламя ----------
let TEX = null, LO = false, A = null, HG = null, JV, JF, FV, FF;
const smf = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// один раз до createFlames: base - папка avia/flame/ (на сайте - из R2: assetsBase()), phone - телефонный атлас и шейдер (#define LO)
export async function loadFlameAtlas(base, phone) {
  LO = !!phone; const n = phone ? 'flame_lo' : 'flame';
  const [src, pass] = await Promise.all([fetch(base + 'flame.glsl').then((r) => r.text()), fetch(base + 'flame.json').then((r) => r.json())]);
  const part = (a, b) => (b ? src.split(a)[1].split(b)[0] : src.split(a)[1]);
  const M = '// ================= ';
  JV = part(M + 'вершинный (струя)', M + 'фрагментный (струя)'); JF = part(M + 'фрагментный (струя)', M + 'вершинный (срез)');
  FV = part(M + 'вершинный (срез)', M + 'фрагментный (срез)'); FF = part(M + 'фрагментный (срез)');
  A = pass.atlas; const H = pass.hull;
  let t;
  try { t = await ktxLoadUrl(base + n + '.ktx2'); }
  catch (_) { /* KTX2 выключен или не загрузился - запасной WebP (без умножения на альфу и цветовых преобразований: это данные) */
    const bmp = await createImageBitmap(await (await fetch(base + n + '.webp')).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    t = new THREE.Texture(bmp); t.flipY = false; t.generateMipmaps = true; t.needsUpdate = true;
  }
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  HG = new THREE.CylinderGeometry(H.radius, H.radius, H.length, 32, 1, false); HG.rotateX(Math.PI / 2); HG.translate(0, 0, H.length / 2); HG.clearGroups(); /* одна часть вместо трёх (бок и крышки) - одним вызовом */
  TEX = t; return t;
}
const blk = (r) => { const b = A.jet[r]; return new THREE.Vector4(b.u0, b.v0, b.du, b.dv); };
const lrv = (r) => new THREE.Vector4(A.jet[r].L, A.jet[r].Rm, A.frames, 0);
let BLK = null;

// root - модель самолёта; nozzles - точки сопел (оси модели, срез; струя по +z модели), nr - радиус среза, м; U0 - униформы атмосферы
// key - ключ самолёта (профиль пламени FLAME)
export function createFlames(root, nozzles, nr, U0, key) {
  const PF = flameOf(key);
  if (!TEX) return procFlames(root, nozzles, nr, U0, PF);
  if (!BLK) BLK = { dry: [blk('dry'), lrv('dry')], part: [blk('part'), lrv('part')], ab: [blk('ab'), lrv('ab')] };
  const S = LO ? A.size_phone : A.size_pc, texel = new THREE.Vector2(1 / S, 1 / S), def = LO ? '#define LO\n' : '';
  const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const items = [], jets = [], faces = [], s = nr / 0.5;
  (nozzles || []).forEach((n, i) => {
    const U = { tFlame: { value: TEX }, uBlkA: { value: BLK.dry[0] }, uBlkB: { value: BLK.ab[0] }, uLRA: { value: BLK.dry[1] }, uLRB: { value: BLK.ab[1] }, uMix: { value: 0 },
      uFrame: { value: 0 }, uI: { value: 0 }, uGain: { value: 3.0 * PF.gain }, uShock: { value: PF.shock }, uLight: { value: 1 }, uDay: { value: 0.8 }, uTexel: { value: texel }, uPal: { value: new THREE.Vector2(1, 0) } };
    const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: JV, fragmentShader: def + JF, extensions: { derivatives: true, shaderTextureLOD: true }, ...blend });
    const h = new THREE.Mesh(HG, m); h.position.copy(n); h.scale.setScalar(s); h.frustumCulled = false; h.renderOrder = 270; h.userData.fx = true; root.add(h); /* fx - зоны повреждений (plane-zones.js) пламя не режут */
    const FU = { tFlame: { value: TEX }, uFace: { value: new THREE.Vector4(A.face.u0, A.face.v0, A.face.du, A.face.dv) }, uFrame: { value: 0 }, uAB: { value: 0 },
      uFill: { value: 0 }, uThr: { value: 0 }, uLight: { value: 1 }, uI: { value: 1 }, uSpark: { value: 0 }, uTexel: { value: texel } };
    const fm = new THREE.ShaderMaterial({ uniforms: FU, vertexShader: FV, fragmentShader: def + FF, ...blend });
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), fm); d.position.copy(n).add(new THREE.Vector3(0, 0, -0.06 * nr)); d.scale.setScalar(s); d.frustumCulled = false; d.renderOrder = 269; d.userData.fx = true; root.add(d);
    const ph = Math.random() * 16; /* своя фаза мерцания у каждого сопла (и у ботов - не в такт) */
    items.push(h, d); jets.push({ h, U, ph }); faces.push({ d, FU, ph: ph + 7.1 });
  });
  let tI = 0, fr = 0;
  return {
    // thr 0…1; abOn - форсаж; light - яркость сцены (sceneLight); o.alt - высота, м (длина струи: на высоте длиннее, разрежение);
    // o.abLevel 0…1 - частичный форсаж (по умолчанию полный)
    update(dt, thr, abOn, light, o = {}) {
      if (PF.noAB) abOn = false;
      const lvl = Math.max(0, Math.min(1, o.abLevel ?? 1)), kLen = 1 + 0.35 * Math.min(1, Math.max(0, (o.alt || 0) / 12000));
      /* розжиг по роликам Mark: 0-0,3 с темно; кольцо по стенке заливает срез к ~1,5 с; потом струя выдвигается (~1,2 с); гаснет быстрее */
      tI = abOn ? tI + dt : Math.max(0, Math.min(tI, 2.8) - dt * 3.2);
      const ab = smf(0.25, 1.0, tI), fill = smf(0.3, 1.5, tI), grow = smf(1.45, 2.7, tI);
      fr = (fr + dt * 15) % A.frames; /* 15 кадров/с, круг ~1 с */
      const L = Math.max(0.35, light), day = 0.8 * smf(0.45, 0.95, light); /* днём струя плотнее (читается на светлом), в сумерки и ночью - только свечение */
      for (const { h, U, ph } of jets) {
        if (grow < 0.02) { /* без форсажа - максимал: короткий конус, видно от ~55 % тяги */
          U.uBlkA.value = BLK.dry[0]; U.uLRA.value = BLK.dry[1]; U.uPal.value.set(1, 0); U.uMix.value = 0; U.uI.value = smf(0.55, 1.0, thr) * (1 - ab); h.scale.z = h.scale.x * kLen;
        } else { /* выдвижение: частичный → полный (смесь двух блоков) */
          U.uBlkA.value = BLK.part[0]; U.uLRA.value = BLK.part[1]; U.uBlkB.value = BLK.ab[0]; U.uLRB.value = BLK.ab[1]; U.uMix.value = smf(0.35, 1.0, grow) * lvl;
          U.uPal.value.set(0, 0); U.uI.value = Math.pow(grow, 0.6); h.scale.z = h.scale.x * Math.max(0.05, grow) * kLen * PF.len;
        }
        U.uFrame.value = (fr + ph) % A.frames; U.uLight.value = L; U.uDay.value = day;
        h.visible = !PF.noAB && U.uI.value > 0.01; /* без форсажа огня в сопле не видно (Mark 2026-12-03: Су-25, A-10) */
      }
      for (const { d, FU, ph } of faces) {
        FU.uFrame.value = (fr + ph) % 16; FU.uAB.value = ab; FU.uFill.value = fill; FU.uThr.value = thr; FU.uLight.value = L;
        FU.uSpark.value = smf(0.45, 0.8, tI) * (1 - smf(1.5, 2.3, tI)); d.visible = !PF.noAB && (thr > 0.05 || ab > 0.02);
      }
    },
    items,
    dispose() { for (const it of items) { it.parent && it.parent.remove(it); it.material.dispose(); if (it.geometry !== HG) it.geometry.dispose(); } },
  };
}
