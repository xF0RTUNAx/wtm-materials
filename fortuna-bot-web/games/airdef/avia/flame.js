// «Авиа бой»: пламя сопел (Mark 2026-12-01: прежнее «смотрится нереалистично»). Струя - лента вдоль оси сопла, повёрнутая к камере (объём
// подделывается профилем поперёк), рисунок - в шейдере: на форсаже сине-белое ядро и оранжевая оболочка, скачки уплотнения («бриллианты»:
// 4-6 ярких узлов с шагом ~0,9 диаметра, гаснут к хвосту), длина и яркость - от режима, мерцание по времени. Без форсажа - лишь короткое
// тусклое свечение у среза (днём почти не видно). Днём на солнце пламя полупрозрачно, в сумерках и грозу - ярче (делится на свет сцены).
// Сзади - светящееся нутро сопла (диск на срезе, видно, когда смотришь в сопло).
/* global THREE */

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
uniform float uT, uAB, uThr, uLight, uSeed, uLen, uR; varying vec2 vQ; varying float vView;
float h1(float x) { return fract(sin(x * 127.1 + uSeed) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float u = vQ.y, r = abs(vQ.x);
  float fl = 0.85 + 0.15 * n1(uT * 23.0 + u * 6.0) + 0.1 * n1(uT * 41.0);
  /* поперечный профиль: ядро уже оболочки; вдоль - тает к хвосту */
  float core = exp(-r * r * 9.0), shell = exp(-r * r * 2.6), tail = 1.0 - smoothstep(0.55, 1.0, u), head = smoothstep(0.0, 0.04, u);
  /* скачки уплотнения: узлы с шагом ~0,9 диаметра сопла, слабеют к хвосту */
  float step = 0.9 * 2.0 * uR / uLen, k = u / step, dia = pow(max(0.0, 1.0 - abs(fract(k) - 0.5) * 2.0), 6.0) * exp(-k * 0.35) * smoothstep(0.02, 0.1, u);
  vec3 cOuter = vec3(1.0, 0.42, 0.12), cCore = vec3(0.55, 0.7, 1.0), cDia = vec3(1.0, 0.85, 0.7);
  vec3 ab = (cOuter * shell * 0.8 + cCore * core * 0.5 + cDia * dia * core * 1.6) * tail * head * fl; /* днём - оранжевая оболочка, ядро слабее (не белит) */
  /* без форсажа: короткое тусклое свечение у среза */
  vec3 dry = vec3(1.0, 0.35, 0.1) * shell * (1.0 - smoothstep(0.0, 0.25, u)) * 0.25 * uThr * fl;
  vec3 col = mix(dry, ab, uAB) / uLight;
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  gl_FragColor = vec4(col, a);
}`;
// нутро сопла: диск на срезе, светится, когда смотришь сзади в сопло
const DVS = `uniform vec3 uCam; varying float vV; varying vec2 vP;
void main() { vec3 o = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, ax = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0)); vV = max(0.0, dot(ax, normalize(uCam - o))); vP = position.xy;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
const DFS = `uniform float uAB, uThr, uLight; varying float vV; varying vec2 vP;
void main() { float r = length(vP) * 2.0; vec3 c = mix(vec3(0.9, 0.3, 0.08) * 0.35 * uThr, vec3(1.0, 0.7, 0.35) * 1.4, uAB) * (1.0 - r * r) * smoothstep(0.2, 0.7, vV) / uLight; gl_FragColor = vec4(c, clamp(max(c.r, c.g), 0.0, 1.0)); }`;

const QG = (() => { const g = new THREE.BufferGeometry(), P = [], I = [], N = 24; // лента: x -1…1 поперёк, y 0…1 вдоль
  for (let i = 0; i <= N; i++) { const y = i / N; P.push(-1, y, 0, 1, y, 0); if (i < N) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; })();

// яркость сцены для пламени: ≈ 1 ясным днём, меньше в сумерках и под грозой (U - uniforms атмосферы)
export function sceneLight(U) { const s = U.uSunL.value, a = U.uAmb.value, sun = Math.max(0, U.uSun.value.y) * s.y * (1 - U.uOvc.value * 0.97); return Math.max(0.3, Math.min(1.3, (sun + a.y * 2.2) / 2.8)); }

// root - модель самолёта; nozzles - точки сопел (оси модели, срез), nr - радиус среза, м
export function createFlames(root, nozzles, nr, U0) {
  const U = { uCam: U0.uCam, uT: { value: 0 }, uAB: { value: 0 }, uThr: { value: 0 }, uLight: { value: 1 }, uSeed: { value: Math.random() * 100 }, uLen: { value: nr * 14 }, uR: { value: nr } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const dmat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: DVS, fragmentShader: DFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const items = [];
  for (const n of nozzles || []) {
    const m = new THREE.Mesh(QG, mat); m.position.copy(n); m.frustumCulled = false; m.renderOrder = 270; root.add(m);
    const d = new THREE.Mesh(new THREE.CircleGeometry(nr * 0.95, 20), dmat); d.position.copy(n).add(new THREE.Vector3(0, 0, -0.05)); d.frustumCulled = false; d.renderOrder = 269; root.add(d);
    items.push(m, d);
  }
  let ab = 0;
  return {
    // thr 0…1, ab - форсаж, light - яркость сцены (≈ 1 днём, меньше в сумерках и грозу), dt - с
    update(dt, thr, abOn, light) {
      ab += ((abOn ? 1 : 0) - ab) * Math.min(1, dt * 4); U.uT.value += dt; U.uAB.value = ab; U.uThr.value = thr; U.uLight.value = Math.max(0.35, light);
      U.uLen.value = nr * (6 + 10 * ab + 2 * thr); for (const it of items) it.visible = thr > 0.05 || ab > 0.02;
    },
    dispose() { for (const it of items) it.parent && it.parent.remove(it); },
  };
}
