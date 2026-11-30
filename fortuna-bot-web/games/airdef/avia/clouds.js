// «Авиа бой»: облака. Поле облаков - сетка клеток 2,5 км; в клетке по хешу и покрытию погоды (uCov) есть кучевое облако со своим центром,
// радиусом и высотой. Одно и то же поле (CLOUD_GLSL) знают облака и земля: земля по нему кладёт тени облаков (точка, сдвинутая к солнцу до
// высоты облаков). Облако - 12 клубов: квадраты лицом к камере со «сферой» внутри (нормаль из места на квадрате), край размыт шумом;
// свет - солнце на высоте облака (на закате - тёплое), снизу серее, против солнца - серебряная кромка; даль - как у земли.
// Вблизи (< ~350 м) клуб растворяется - пролёт сквозь облако не заливает экран. Прототип на шейдерах; запечённые облака - позже (AVIA_DESIGN.md).
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261130s54';

export const CLOUD_PRESETS = { clear: { cov: 0.34, base: 1600, top: 1300 }, sunset: { cov: 0.22, base: 1900, top: 1000 } };

export function cloudUniforms() { return { uCov: { value: 0.3 }, uCBase: { value: 1600 }, uCTop: { value: 1200 } }; }
export function setClouds(U, p) { U.uCov.value = p.cov; U.uCBase.value = p.base; U.uCTop.value = p.top; }

// поле облаков: плотность «колонны» облака в точке xz (0…1) - максимум по клеткам 3×3; c - центр, R - радиус, h - высота башни
export const CLOUD_GLSL = `
uniform float uCov, uCBase, uCTop;
vec4 chash(vec2 c) { vec4 p = fract(vec4(c.xyxy) * vec4(0.1031, 0.103, 0.0973, 0.1099)); p += dot(p, p.wzxy + 33.33); return fract((p.xxyz + p.yzzw) * p.zywx); }
const float CCELL = 2500.0;
// облако клетки: xy - центр, z - радиус, w - высота башни (0 - облака нет)
vec4 cloudOf(vec2 cell) { vec4 h = chash(cell + 3.7); if (h.x > uCov) return vec4(0.0); return vec4((cell + 0.2 + 0.6 * h.yz) * CCELL, 450.0 + 650.0 * h.w, uCTop * (0.45 + 0.55 * fract(h.w * 7.3))); }
float cloudCol(vec2 p) {
  vec2 b = floor(p / CCELL); float d = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec4 c = cloudOf(b + vec2(i, j)); if (c.z > 0.0) d = max(d, 1.0 - smoothstep(0.45, 1.0, distance(p, c.xy) / c.z)); }
  return d;
}
// тень облаков на точке P (мир): насколько закрыто солнце (0 - открыто, до 0,7)
float cloudShadow(vec3 P, vec3 sun) { float k = (uCBase + uCTop * 0.3 - P.y) / max(sun.y, 0.08); if (k < 0.0) return 0.0; return 0.7 * cloudCol(P.xz + sun.xz * k); }
`;

export function createClouds(U0, tNoise, { R = 10 } = {}) { // R - клеток от камеры в каждую сторону (25 км)
  const N = R * 2 + 1, PUFFS = 12, cells = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cells.push([i - R, j - R]);
  cells.sort((a, b) => (b[0] * b[0] + b[1] * b[1]) - (a[0] * a[0] + a[1] * a[1])); // дальние - первыми (прозрачные: сзади вперёд)
  const id = new Float32Array(cells.length * PUFFS * 3); let q = 0;
  for (const [i, j] of cells) for (let k = PUFFS - 1; k >= 0; k--) { id[q++] = i; id[q++] = j; id[q++] = k; } // внутри облака - верхние клубы раньше
  const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index; g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('aId', new THREE.InstancedBufferAttribute(id, 3)); g.instanceCount = cells.length * PUFFS;
  const U = { ...U0, tNoise: { value: tNoise }, uGC: { value: new THREE.Vector2() } };
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: `
uniform vec3 uCam; uniform vec2 uGC; attribute vec3 aId; varying vec2 vUv; varying float vA, vY, vSeed; varying vec3 vAT, vAL, vSunC, vR, vU, vF;
${ATMO_GLSL}
${CLOUD_GLSL}
void main() {
  vec2 cell = uGC + aId.xy; vec4 c = cloudOf(cell);
  if (c.z <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 h = chash(cell * 1.7 + aId.z * 13.1); float k = aId.z / 11.0;
  // клуб: основание - широким плоским слоем, выше - уже и меньше (башня кучевого облака)
  float up = pow(k, 1.8), rr = c.z * (0.2 + 0.8 * (1.0 - up) * h.x), an = h.y * 6.2832;
  vec3 ctr = vec3(c.x + cos(an) * rr, uCBase + c.w * up * 0.45 + 60.0, c.y + sin(an) * rr);
  float S = c.z * (0.55 - 0.3 * up) * (0.75 + 0.5 * h.z) * (1.0 + 0.4 * (1.0 - k));
  vSeed = h.w; vY = up;
  vec3 V = normalize(uCam - ctr); vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), V)); vec3 uu = cross(V, rt);
  vR = rt; vU = uu; vF = V; vUv = position.xy * 2.0;
  float dc = distance(uCam, ctr); vA = smoothstep(S * 0.55, S * 0.55 + 350.0, dc); // вблизи - растворяется
  vec3 wp = ctr + (rt * position.x * 1.35 + uu * position.y * 0.8) * S * 2.0; // клуб кучевого - шире, чем выше
  atmoVert(ctr, uCam, vAT, vAL); vSunC = sunAt(ctr.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`,
    fragmentShader: `
uniform sampler2D tNoise; uniform vec3 uSun, uAmb, uCam; varying vec2 vUv; varying float vA, vY, vSeed; varying vec3 vAT, vAL, vSunC, vR, vU, vF;
void main() {
  float n = texture2D(tNoise, vUv * 0.35 + vSeed * 7.0).r * 0.6 + texture2D(tNoise, vUv * 0.9 + vSeed * 3.0).g * 0.4;
  float d = length(vUv) + (n - 0.5) * 0.55; // край клуба - рваный
  float a = (1.0 - smoothstep(0.55, 1.0, d)) * vA;
  if (a < 0.01) discard;
  vec2 q = clamp(vUv, -1.0, 1.0); vec3 nn = normalize(vR * q.x + vU * q.y + vF * sqrt(max(0.0, 1.0 - dot(q, q)))); // «сфера» внутри квадрата
  float sl = max(dot(nn, uSun), 0.0), back = pow(max(dot(-vF, uSun), 0.0), 6.0);
  float base = mix(0.55, 1.0, smoothstep(-0.6, 0.6, q.y * 0.5 + vY)); // низ облака - серее
  vec3 col = vec3(0.92) * (vSunC * (0.35 + 0.65 * sl) * 0.42 * base + uAmb * (0.7 + 0.3 * nn.y) * 1.1) + vSunC * back * (1.0 - a) * 0.9; // серебряная кромка против солнца
  gl_FragColor = vec4(col * vAT + vAL, a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 200;
  function update(cam) { U.uGC.value.set(Math.floor(cam.position.x / 2500), Math.floor(cam.position.z / 2500)); }
  return { mesh, update, uniforms: U };
}
