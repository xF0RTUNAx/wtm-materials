// «Авиа бой»: облака. Поле облаков - сетка клеток 2,5 км; в клетке по хешу и покрытию погоды (uCov) есть облако: один из 12 наших запечённых
// (Свои/Облака Авиа боя, ПАСПОРТ.json) - выбор по весам погоды (uCK.x - накопленный вес), поворот и масштаб по хешу. Одно и то же поле (CLOUD_GLSL)
// знают облака, земля и лес: земля кладёт тени облаков (точка, сдвинутая к солнцу до высоты облаков).
// Облако - импостор: квадрат лицом к камере, 4 соседних кадра полного октаэдра 8×8 (атласы cl_hum / cl_med / cl_big, по 4 облака), точка луча
// переносится на плоскость каждого кадра. В атласе не картинка, а данные: непрозрачность, толщина, нормаль клубов, пропускание к солнцу (SH L1) -
// свет считает шейдер (солнце и небо из atmo.js: «Ясно» и «Закат» без перепечки). Вблизи (внутри облака) квадрат растворяется.
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261201s5';

// 12 облаков (ПАСПОРТ.json): центр описанной сферы C (оси облака, основание y = 0), радиус R, ширина W и высота H (м), ширина перехода кадров
export const CLOUD_SET = [ // rev 2 (2026-12-01): естественное основание, объёмный свет
  ['humilis_1', 64.4, 102.6, 22.8, 602.9, 1007, 341, 0.3], ['humilis_2', -11.8, 141.9, -3.1, 498.6, 857, 365, 0.3],
  ['humilis_3', 10.0, 91.1, -1.7, 429.4, 751, 319, 0.3], ['humilis_4', -23.4, 257.6, -8.7, 757.6, 1266, 566, 0.3],
  ['mediocris_1', 11.3, 326.1, -46.7, 982.0, 1507, 959, 0.3], ['mediocris_2', 30.8, 394.7, -31.2, 1005.7, 1357, 1090, 0.3],
  ['mediocris_3', 42.5, 384.7, 45.8, 913.3, 1251, 1002, 0.3], ['congestus_1', 30.3, 1511.3, 319.7, 2366.6, 2609, 3144, 0.15],
  ['congestus_2', 202.3, 1787.8, 100.4, 2529.9, 2409, 3814, 0.15], ['stratocumulus_1', -77.9, 127.0, -107.1, 1456.2, 3112, 283, 0.15],
  ['stratocumulus_3', 141.9, 156.5, 11.1, 1546.0, 2686, 388, 0.15], ['cumulonimbus_1', 3822.0, 4527.6, -96.0, 12623.5, 7000, 10500, 0.08]];
export const CLOUD_ATLASES = ['cl_hum', 'cl_med', 'cl_big'];

// погода: покрытие (доля клеток с облаком), высота основания, веса 12 облаков (по порядку CLOUD_SET)
export const CLOUD_PRESETS = {
  clear: { cov: 0.34, base: 1600, wind: [7, 2.5], w: [3, 3, 3, 3, 3, 3, 3, 1.5, 1.5, 0, 0, 0] },
  sunset: { cov: 0.3, base: 1900, wind: [4, -1.5], w: [1, 1, 1, 0, 1, 0, 0, 0, 0, 4, 4, 0] },
  storm: { cov: 0.4, base: 1500, wind: [16, 6], w: [0, 0, 0, 0, 1, 1, 1, 2, 2, 0, 0, 0.6] } }; // гроза: башни растут из сплошного слоя (его кромка - atmo.js deck); под слоем - только ливень и молнии // гроза: мощные кучевые и кучево-дождевые под сплошным слоем

export function cloudUniforms() {
  return { uCov: { value: 0.3 }, uCBase: { value: 1600 }, uCTop: { value: 1000 }, uCT: { value: 0 }, uCWind: { value: new THREE.Vector2(6, 2) }, // uCT - время поля, с; uCWind - снос ветром, м/с

    uCK: { value: CLOUD_SET.map(() => new THREE.Vector4()) }, uCR: { value: CLOUD_SET.map((c) => new THREE.Vector4(c[1], c[2], c[3], c[4])) } };
}
// uCK[k]: x - накопленный вес, y - полуширина (м), z - ширина перехода кадров, w - высота (м)
export function setClouds(U, p) {
  U.uCov.value = p.cov; U.uCBase.value = p.base; if (p.wind) U.uCWind.value.set(p.wind[0], p.wind[1]); const w = p.w || CLOUD_SET.map(() => 1), sum = w.reduce((a, b) => a + b, 0) || 1; let acc = 0;
  CLOUD_SET.forEach((c, k) => { acc += w[k] / sum; U.uCK.value[k].set(w[k] > 0 ? acc : -1, c[5] * 0.5, c[7], c[6]); });
  U.uCTop.value = CLOUD_SET.reduce((m, c, k) => (w[k] > 0 ? Math.max(m, c[6]) : m), 300);
}

// поле облаков: cloudPick - номер облака клетки (0…11) и его масштаб; cloudOf - xy центр, z - полуширина (м), w - высота (0 - облака нет)
export const CLOUD_GLSL = `
uniform float uCov, uCBase, uCTop, uCT; uniform vec2 uCWind; uniform vec4 uCK[12];
vec4 chash(vec2 c) { vec4 p = fract(vec4(c.xyxy) * vec4(0.1031, 0.103, 0.0973, 0.1099)); p += dot(p, p.wzxy + 33.33); return fract((p.xxyz + p.yzzw) * p.zywx); }
const float CCELL = 2500.0;
/* жизнь облака клетки: цикл 4-7 мин (Mark: быстрее) - появляется (~0,5-1 мин), живёт, неравномерно растворяется (~1-1,5 мин), пауза; каждый цикл - новое облако
   (другие вид, место, поворот). x - номер цикла, y - жизнь 0…1, z - доля цикла; клетки - в осях поля, снесённого ветром (uCWind · uCT) */
vec4 cloudCycle(vec2 cell) { vec4 h0 = chash(cell + 11.3); float P = 240.0 + 180.0 * h0.x, t = uCT / P + h0.y, n = floor(t), f = t - n;
  return vec4(n, smoothstep(0.0, 0.14, f) * (1.0 - smoothstep(0.7, 0.93, f)), f, P); }
vec2 cloudPick(vec2 cell) {
  vec4 h = chash(cell * 1.31 + 7.1 + cloudCycle(cell).x * vec2(5.7, 3.1)); int k = 11;
  for (int i = 11; i >= 0; i--) { if (h.x < uCK[i].x) k = i; }
  return vec2(float(k), 0.8 + 0.4 * h.z);
}
vec4 cloudOf(vec2 cell) {
  vec4 cy = cloudCycle(cell), h = chash(cell + 3.7 + cy.x * vec2(17.3, 9.1)); if (h.x > uCov || cy.y <= 0.0) return vec4(0.0);
  vec2 ks = cloudPick(cell); vec4 K = uCK[int(ks.x)]; if (K.x < 0.0) return vec4(0.0);
  return vec4((cell + 0.3 + 0.4 * h.yz) * CCELL + uCWind * uCT, K.y * ks.y, K.w * ks.y);
}
float cloudCol(vec2 p) {
  vec2 b = floor((p - uCWind * uCT) / CCELL); float d = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 cl = b + vec2(i, j); vec4 c = cloudOf(cl); if (c.z > 0.0) d = max(d, cloudCycle(cl).y * (1.0 - smoothstep(0.35, 0.9, distance(p, c.xy) / c.z))); }
  return d;
}
/* тень облаков на точке P (мир): насколько закрыто солнце (0 - открыто, до 0,7) */
float cloudShadow(vec3 P, vec3 sun) { float k = (uCBase + min(uCTop, 600.0) * 0.4 - P.y) / max(sun.y, 0.08); if (k < 0.0) return 0.0; return 0.7 * cloudCol(P.xz + sun.xz * k); }
`;

// то же поле облаков на процессоре (CLOUD_GLSL): тень облаков для целых предметов - здания аэродрома, самолёт (одно число на предмет, не в каждой вершине)
const fr = (x) => x - Math.floor(x);
function chashJS(cx, cy) {
  const p0 = fr(cx * 0.1031), p1 = fr(cy * 0.103), p2 = fr(cx * 0.0973), p3 = fr(cy * 0.1099);
  const d = p0 * (p3 + 33.33) + p1 * (p2 + 33.33) + p2 * (p0 + 33.33) + p3 * (p1 + 33.33), a = p0 + d, b = p1 + d, c = p2 + d, e = p3 + d;
  return [fr((a + b) * c), fr((a + c) * e), fr((b + c) * b), fr((c + e) * a)];
}
function cycleJS(U, cx, cy) { const h0 = chashJS(cx + 11.3, cy + 11.3), P = 240 + 180 * h0[0], t = U.uCT.value / P + h0[1], n = Math.floor(t), f = t - n;
  const ss = (a, b, x) => { const q = Math.min(1, Math.max(0, (x - a) / (b - a))); return q * q * (3 - 2 * q); }; return [n, ss(0, 0.14, f) * (1 - ss(0.7, 0.93, f))]; }
function cloudOfJS(U, cx, cy) {
  const cy_ = cycleJS(U, cx, cy), h = chashJS(cx + 3.7 + cy_[0] * 17.3, cy + 3.7 + cy_[0] * 9.1); if (h[0] > U.uCov.value || cy_[1] <= 0) return null;
  const g = chashJS(cx * 1.31 + 7.1 + cy_[0] * 5.7, cy * 1.31 + 7.1 + cy_[0] * 3.1), CK = U.uCK.value; let k = 11; for (let i = 11; i >= 0; i--) if (g[0] < CK[i].x) k = i;
  if (CK[k].x < 0) return null; const sc = 0.8 + 0.4 * g[2], W = U.uCWind.value, t = U.uCT.value;
  return [(cx + 0.3 + 0.4 * h[1]) * 2500 + W.x * t, (cy + 0.3 + 0.4 * h[2]) * 2500 + W.y * t, CK[k].y * sc, cy_[1]];
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function cloudShadowJS(U, x, y, z) {
  const sun = U.uSun.value, k = (U.uCBase.value + Math.min(U.uCTop.value, 600) * 0.4 - y) / Math.max(sun.y, 0.08); if (k < 0) return 0;
  const W = U.uCWind.value, t = U.uCT.value, px = x + sun.x * k, pz = z + sun.z * k, bx = Math.floor((px - W.x * t) / 2500), bz = Math.floor((pz - W.y * t) / 2500); let d = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = cloudOfJS(U, bx + i, bz + j); if (c && c[2] > 0) d = Math.max(d, c[3] * (1 - smooth(0.35, 0.9, Math.hypot(px - c[0], pz - c[1]) / c[2]))); }
  return 0.7 * d;
}

export function createClouds(U0, { R = 10, tNoise = null } = {}) { // R - клеток от камеры в каждую сторону (25 км)
  const N = R * 2 + 1, cells = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cells.push([i - R, j - R]);
  cells.sort((a, b) => (b[0] * b[0] + b[1] * b[1]) - (a[0] * a[0] + a[1] * a[1])); // дальние - первыми (прозрачные: сзади вперёд)
  const id = new Float32Array(cells.length * 2); cells.forEach(([i, j], q) => { id[q * 2] = i; id[q * 2 + 1] = j; });
  const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index; g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('aId', new THREE.InstancedBufferAttribute(id, 2)); g.instanceCount = cells.length;
  const tex = () => ({ value: null });
  const U = { ...U0, tNoise: { value: tNoise }, uRF: { value: R * 2500 }, uGC: { value: new THREE.Vector2() }, tA0: tex(), tB0: tex(), tA1: tex(), tB1: tex(), tA2: tex(), tB2: tex(), uCDbg: { value: +(new URLSearchParams(location.search).get('cdbg') || 0) } };
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: `
uniform vec3 uCam; uniform vec2 uGC; uniform vec4 uCR[12]; uniform float uRF; attribute vec2 aId;
varying vec2 vU0, vU1, vU2, vU3, vG0, vG1, vF, vQ; varying vec3 vRt, vUp, vV, vSunL, vAT, vAL, vSunC; varying float vR, vAt, vBl, vFade, vWY, vLife, vSeed; varying vec4 vPh; varying float vSil;
float hg(float c, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
${ATMO_GLSL}
${CLOUD_GLSL}
float sgn(float x) { return x >= 0.0 ? 1.0 : -1.0; }
vec2 octEnc(vec3 d) { d /= abs(d.x) + abs(d.y) + abs(d.z); vec2 p = d.xz; if (d.y < 0.0) p = (1.0 - abs(p.yx)) * vec2(sgn(p.x), sgn(p.y)); return p * 0.5 + 0.5; }
vec3 octDec(vec2 uv) { vec2 p = uv * 2.0 - 1.0; float y = 1.0 - abs(p.x) - abs(p.y); if (y < 0.0) p = (1.0 - abs(p.yx)) * vec2(sgn(p.x), sgn(p.y)); return normalize(vec3(p.x, y, p.y)); }
void basis(vec3 V, out vec3 rt, out vec3 up) { up = vec3(0.0, 1.0, 0.0) - V * V.y; up = dot(up, up) < 1e-6 ? vec3(0.0, 0.0, -1.0) : normalize(up); rt = normalize(cross(up, V)); up = cross(V, rt); }
vec2 frameUv(vec2 g, vec3 camL, vec3 pL, float R) {
  vec3 D = octDec((g + 0.5) / 8.0), rt, up; basis(D, rt, up);
  vec3 d = pL - camL; float t = -dot(camL, D) / dot(d, D); vec3 h = camL + d * t;
  return vec2(dot(h, rt), dot(h, up)) / (2.0 * R) + 0.5;
}
void main() {
  vec2 cell = uGC + aId; vec4 c = cloudOf(cell);
  if (c.z <= 0.0 || (uOvc > 0.5 && uCam.y < uDeck - 50.0)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } /* гроза: из-под сплошного слоя башен не видно */
  vec4 cyc = cloudCycle(cell); vLife = cyc.y; vSeed = fract(cyc.x * 0.618 + cell.x * 0.37 + cell.y * 0.71);
  vec2 ks = cloudPick(cell); int k = int(ks.x); float S = ks.y * (0.86 + 0.14 * smoothstep(0.0, 0.3, cyc.z)), yaw = chash(cell * 2.3 + 1.9 + cyc.x).y * 6.2832; /* растёт, пока появляется */
  vec4 CR = uCR[k]; vAt = floor(ks.x / 4.0); float q = ks.x - vAt * 4.0; vBl = uCK[k].z;
  float cy = cos(yaw), sy = sin(yaw); vec3 ax = vec3(cy, 0.0, sy), az = vec3(-sy, 0.0, cy);
  vec3 base = vec3(c.x, uCBase, c.y), ctr = base + (ax * CR.x + vec3(0.0, CR.y, 0.0) + az * CR.z) * S; float R = CR.w * S;
  vec3 cw = uCam - ctr, camL = vec3(dot(cw, ax), cw.y, dot(cw, az)) / S;
  vec3 Vl = normalize(camL); vec2 g = octEnc(Vl) * 8.0 - 0.5;
  vG0 = clamp(floor(g), 0.0, 7.0); vG1 = min(vG0 + 1.0, 7.0); vF = clamp(g - vG0, 0.0, 1.0);
  vec3 rt, up; basis(Vl, rt, up); vRt = rt; vUp = up; vV = Vl;
  vSunL = vec3(dot(uSun, ax), uSun.y, dot(uSun, az));
  { float cth = -dot(normalize(vSunL), Vl); /* фазовые функции зависят только от угла солнце - взгляд: один раз на облако, не в каждом пикселе */
    vPh = vec4(0.7 * hg(cth, 0.6) + 0.3 * hg(cth, -0.25), 0.7 * hg(cth, 0.3) + 0.3 * hg(cth, -0.125), 0.7 * hg(cth, 0.15) + 0.3 * hg(cth, -0.0625), 0.7 * hg(cth, 0.075) + 0.3 * hg(cth, -0.03125)); vSil = hg(cth, 0.85); }
  vec3 pL = (rt * position.x + up * position.y) * 2.0 * CR.w;
  vU0 = frameUv(vG0, camL, pL, CR.w); vU1 = frameUv(vec2(vG1.x, vG0.y), camL, pL, CR.w);
  vU2 = frameUv(vec2(vG0.x, vG1.y), camL, pL, CR.w); vU3 = frameUv(vG1, camL, pL, CR.w);
  vQ = vec2(mod(q, 2.0), floor(q / 2.0)); vR = R;
  /* вблизи - растворяется: камера в облаке не видит стену-квадрат */
  float dc = length(cw); vFade = smoothstep(R * 0.85, R * 0.85 + max(600.0, R * 0.3), dc) * (1.0 - smoothstep(uRF * 0.62, uRF * 0.92, length(ctr.xz - uCam.xz))); /* и на дальнем краю поля - плавно из дымки (Mark: не появляться резко) */ /* внутри описанной сферы перенос луча на кадр ломается (осколки) - облако растворяется раньше */
  vec3 wq = ctr + (ax * pL.x + vec3(0.0, pL.y, 0.0) + az * pL.z) * S;
  atmoVert(ctr, uCam, vAT, vAL); vSunC = sunAt(wq.y); vWY = wq.y; /* по углам квадрата: под слоем грозы низ облака без солнца, башня над слоем - на солнце */
  gl_Position = projectionMatrix * viewMatrix * vec4(wq, 1.0);
}`,
    fragmentShader: `
uniform sampler2D tA0, tB0, tA1, tB1, tA2, tB2, tNoise; uniform vec3 uSun, uAmb; uniform float uOvc, uDeck, uCDbg; /* uCDbg - отладка цены (?cdbg=): 1 один кадр без смешивания, 2 только плотность без света */
varying vec2 vU0, vU1, vU2, vU3, vG0, vG1, vF, vQ; varying vec3 vRt, vUp, vV, vSunL, vAT, vAL, vSunC; varying float vR, vAt, vBl, vFade, vWY, vLife, vSeed; varying vec4 vPh; varying float vSil;
vec2 at(vec2 g, vec2 uv) { vec2 f = (g + vec2(uv.x, 1.0 - uv.y)) / 8.0; return (vQ + clamp(f, g / 8.0 + 0.001, (g + 1.0) / 8.0 - 0.001)) * 0.5; }
vec4 SA(vec2 u) { if (vAt < 0.5) return texture2D(tA0, u); if (vAt < 1.5) return texture2D(tA1, u); return texture2D(tA2, u); }
vec4 SB(vec2 u) { if (vAt < 0.5) return texture2D(tB0, u); if (vAt < 1.5) return texture2D(tB1, u); return texture2D(tB2, u); }
void main() {
  vec2 a0 = at(vG0, vU0), a1 = at(vec2(vG1.x, vG0.y), vU1), a2 = at(vec2(vG0.x, vG1.y), vU2), a3 = at(vG1, vU3);
  vec2 F = smoothstep(0.5 - vBl, 0.5 + vBl, vF);
  float w0 = (1.0 - F.x) * (1.0 - F.y), w1 = F.x * (1.0 - F.y), w2 = (1.0 - F.x) * F.y, w3 = F.x * F.y;
  vec4 A = uCDbg > 0.5 ? SA(a0) : SA(a0) * w0 + SA(a1) * w1 + SA(a2) * w2 + SA(a3) * w3;
  float al = A.a * vFade;
  /* появление и растворение: неравномерно - сначала тонкие края и клочья (толщина по лучу A.b), с рваными просветами по шуму */
  if (vLife < 0.999) { float e = 1.0 - vLife, nz = texture2D(tNoise, vU0 * 0.9 + vSeed * 7.0).r * 0.7 + texture2D(tNoise, vU0 * 2.2 + vSeed * 3.0).g * 0.3; /* крупные мягкие клочья, не рябь */
    float th = clamp(A.b / max(A.a, 0.05) * 1.6, 0.0, 1.0), rr = clamp(length(vU0 - 0.5) * 2.0, 0.0, 1.0), core = th * 0.55 + (1.0 - rr * rr) * 0.45; /* Mark: таять от краёв к ядру (и расти из ядра), шум - только рваная кромка */
    al *= smoothstep(e - 0.1, e + 0.1, core * 0.8 + nz * 0.2 + 0.02); }
  if (al < 0.004) discard;
  if (uCDbg > 1.5) { gl_FragColor = vec4(vec3(0.8) * vAT + vAL, al); return; }
  vec4 B = uCDbg > 0.5 ? SB(a0) : SB(a0) * w0 + SB(a1) * w1 + SB(a2) * w2 + SB(a3) * w3;
  float ia = 1.0 / max(A.a, 1e-3);
  vec2 nxy = clamp(A.rg * ia, 0.0, 1.0) * 2.0 - 1.0; vec3 n = vRt * nxy.x + vUp * nxy.y + vV * sqrt(max(0.0, 1.0 - dot(nxy, nxy)));
  float a = clamp(B.r * ia, 0.0, 1.0); vec3 b = (clamp(B.gba * ia, 0.0, 1.0) * 2.0 - 1.0) * 1.5;
  vec3 L = normalize(vSunL);
  /* хранимое пропускание T = exp(-0.002 L) - длина пути к солнцу внутри облака, дальше свой закон */
  float Lm = -log(clamp(a + dot(b, L), 1e-4, 1.0)) / 0.002;
  /* rev 2: объёмный свет - многократное рассеяние октавами (Wrenninge 2013), нормаль - лишь 25 % (иначе вид пенопласта) */
  float ms = vPh.x * exp(-0.02 * Lm) + 0.5 * vPh.y * exp(-0.009 * Lm) + 0.25 * vPh.z * exp(-0.00405 * Lm) + 0.125 * vPh.w * exp(-0.0018225 * Lm); /* фазы - из вершин (vPh) */
  float Tb = exp(-0.02 * Lm);
  float ao = 1.0 / (1.0 + (-log(clamp(a + 0.6667 * b.y, 1e-4, 1.0)) / 0.002) / 90.0);
  float gb = 1.0 / (1.0 + (-log(clamp(a - 0.6667 * b.y, 1e-4, 1.0)) / 0.002) / 90.0);
  float wrap = clamp((dot(n, L) + 0.35) / 1.35, 0.0, 1.0); wrap = 0.6 + 0.25 * (wrap - 0.6);
  float tau = A.b * 2.0 * vR * 0.04, silver = vSil * exp(-tau * 0.25) * sqrt(Tb) * 0.18;
  vec3 col = vSunC * (0.36 * ms * (0.45 + 0.55 * wrap) + silver)
           + uAmb * 1.1 * (0.08 + 0.92 * ao) * (0.75 + 0.0625 * n.y) + (uAmb * 0.25 + 0.12 * vSunC * max(L.y, 0.0)) * gb;
  col *= 1.0 - 0.5 * uOvc * clamp((uDeck - vWY) / 600.0, 0.0, 1.0); /* под слоем грозы облака темнее: свет сквозь толщу слоя */
  gl_FragColor = vec4(col * 0.92 * vAT + vAL, al);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 200; mesh.visible = false;
  function update(cam) { const W = U.uCWind.value, t = U.uCT.value; U.uGC.value.set(Math.floor((cam.position.x - W.x * t) / 2500), Math.floor((cam.position.z - W.y * t) / 2500)); } // клетки - в осях поля, снесённого ветром
  // атласы: [[tA, tB] × 3] в порядке CLOUD_ATLASES
  function setAtlases(t) { t.forEach(([a, b], i) => { U['tA' + i].value = a; U['tB' + i].value = b; }); mesh.visible = true; }
  return { mesh, update, setAtlases, uniforms: U };
}
