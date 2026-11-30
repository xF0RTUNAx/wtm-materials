// «Авиа бой»: лес на видеокарте. Сетка клеток вокруг камеры (два кольца: рядом - каждые 9 м, дальше - реже и крупнее); в каждой клетке
// вершинный шейдер сам решает по карте покрытия (класс «лес»; в болоте - редко), есть ли дерево, порода и высота - по хешу клетки,
// в горах выше 900 м - больше хвойных. Дерево - квадрат лицом к камере с кадром из атласа наших деревьев (tex/tr_city2_*: 8 пород,
// каждая снята с 6×6 направлений полусферы - «полу-октаэдр», как treeImpMat в city-render.js), 4 соседних кадра смешиваются.
// Дальше ~2 км деревьев нет - лес остаётся цветом земли. Без процессора: при полёте меняется только центр сетки.
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261130s26';

// породы атласа city2: [радиус описанной сферы, центр по высоте, высота модели] (city-render.js TREE_IMP.city2.sp)
const SP = [[9.49, 5.18, 10.36], [7.396, 4.76, 9.52], [8.472, 6.355, 12.71], [5.621, 3.56, 7.12], [8.385, 6.5, 13], [9.84, 5.6, 11.2], [9.35, 8.5, 17], [6.875, 5.5, 11]];
const CONIFER = [2, 6]; // сосна, ель - их больше в горах

// rings: [шаг клетки м, клеток по стороне, множитель высоты, внутренний радиус (м, там деревья даёт кольцо ближе)]
export function createForest(terrU, tA, tN, { rings = [[12, 120, 1.0, 0], [30, 100, 1.8, 720]] } = {}) { // рядом до ~720 м, дальше до 1,5 км (замер iPhone: прежние 9 м / 2 км - +15 % видеокарты)
  const group = new THREE.Group(), mats = [];
  const quad = new THREE.PlaneGeometry(1, 1);
  for (const [S, N, hk, rIn] of rings) {
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.getAttribute('position'));
    const id = new Float32Array(N * N * 2); for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++) { id[q++] = i - N / 2; id[q++] = j - N / 2; }
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(id, 2)); g.instanceCount = N * N;
    const U = { ...terrU, tA: { value: tA }, tN: { value: tN }, uSp: { value: SP.map(([R, cy, H]) => new THREE.Vector4(R / H, cy / H, 0, 0)) },
      uGC: { value: new THREE.Vector2() }, uStep: { value: S }, uHk: { value: hk }, uRin: { value: rIn }, uRout: { value: S * N / 2 }, uInv: { value: rIn > 0 ? 1 : 0 } };
    const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: `
uniform sampler2D tH, tC, tNoise; uniform float uHalf, uN, uStep, uHk, uRin, uRout; uniform vec2 uGC; uniform vec4 uSp[8]; uniform vec3 uCam;
attribute vec2 aCell; varying vec2 vUv, vG0, vG1, vF; varying float vSp, vFade, vTone, vVy, vBack; varying vec3 vAT, vAL, vSunC;
${ATMO_GLSL}
vec2 wuv(vec2 p) { return (p + uHalf) / (2.0 * uHalf) * (uN - 1.0) / uN + 0.5 / uN; }
vec4 h4(vec2 c) { vec4 p = fract(vec4(c.xyxy) * vec4(0.1031, 0.103, 0.0973, 0.1099)); p += dot(p, p.wzxy + 33.33); return fract((p.xxyz + p.yzzw) * p.zywx); }
void main() {
  vec2 cell = uGC + aCell * uStep; vec4 r = h4(cell + 17.0);
  vec2 base = cell + (r.xy - 0.5) * uStep * 0.9; // дерево - в случайном месте клетки
  float c = textureLod(tC, wuv(base), 0.0).r * 255.0, d = distance(base, uCam.xz);
  bool on = (c > 3.5 && c < 4.5) || (c > 6.5 && c < 7.5 && r.z > 0.82); // лес; в болоте - редко
  // структура леса (шум с ячейками 150 / 110 / 60 м): поляны и редины, куртины одной породы, группы старых высоких деревьев
  vec4 nA = textureLod(tNoise, base / 4800.0, 0.0), nB = textureLod(tNoise, base / 3520.0, 0.0), nC = textureLod(tNoise, base / 1920.0, 0.0);
  float dens = nA.r; if (dens < 0.28 || (dens < 0.42 && r.z < (0.42 - dens) * 5.0)) on = false;
  // опушка: рядом (25 м) не лес - деревья ниже, больше кустов
  float ed = 0.0; for (int k = 0; k < 4; k++) { vec2 o = vec2(k == 0 ? 25.0 : k == 1 ? -25.0 : 0.0, k == 2 ? 25.0 : k == 3 ? -25.0 : 0.0); float cc = textureLod(tC, wuv(base + o), 0.0).r * 255.0; ed = max(ed, 1.0 - step(3.5, cc) * (1.0 - step(4.5, cc))); }
  // кольца: ближнее гаснет у своего края (0,8…0,98 радиуса), дальнее проявляется ровно там же (uRin - радиус ближнего) - растворение
  // по пикселям взаимно дополняющее (uInv), полосы на стыке нет
  float fin = uRin > 0.0 ? smoothstep(uRin * 0.8, uRin * 0.98, d) : 1.0, fout = 1.0 - smoothstep(uRout * 0.8, uRout * 0.98, d);
  vFade = fin * fout;
  if (!on || vFade < 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float gy = textureLod(tH, wuv(base), 0.0).r;
  int s = int(floor(fract(nB.g * 3.7 + r.w * 0.3) * 7.999)); // порода - куртинами, с примесью
  if (gy > 900.0 && r.z < smoothstep(900.0, 1500.0, gy) * 0.85) s = r.w > 0.5 ? 6 : 2; // в горах - хвойные
  if (ed > 0.5 && r.w < 0.45) s = 3; // на опушке - кусты
  vSp = float(s); vec4 P = uSp[s];
  float H = (8.0 + 12.0 * nC.b + 4.0 * fract(r.z * 7.13)) * uHk * (ed > 0.5 ? 0.65 : 1.0); vec3 ctr = vec3(base.x, gy + P.y * H, base.y); float R = P.x * H;
  vec3 V = normalize(uCam - ctr), Vl = normalize(vec3(V.x, max(V.y, 0.0) + 1e-3, V.z));
  vec2 pp = Vl.xz / (abs(Vl.x) + Vl.y + abs(Vl.z)), o = vec2(pp.x + pp.y, pp.x - pp.y); // полу-октаэдр → кадр атласа (как при запекании)
  vec2 gg = (o * 0.5 + 0.5) * 6.0 - 0.5; vG0 = clamp(floor(gg), 0.0, 5.0); vG1 = min(vG0 + 1.0, 5.0); vF = clamp(gg - vG0, 0.0, 1.0);
  vec3 up = vec3(0.0, 1.0, 0.0) - Vl * Vl.y; up = dot(up, up) < 1e-6 ? vec3(0.0, 0.0, -1.0) : normalize(up);
  vec3 rt = normalize(cross(up, Vl)); up = cross(Vl, rt);
  vUv = position.xy + 0.5; vTone = r.y; vVy = Vl.y; vBack = pow(max(dot(-V, uSun), 0.0), 4.0); // против солнца - просвечивание листвы
  vec3 wp = ctr + (rt * position.x + up * position.y) * 2.0 * R;
  atmoVert(wp, uCam, vAT, vAL); vSunC = sunAt(wp.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`,
      fragmentShader: `
uniform sampler2D tA, tN; uniform vec3 uSun, uAmb; uniform float uInv, uRin; varying vec2 vUv, vG0, vG1, vF; varying float vSp, vFade, vTone, vVy, vBack; varying vec3 vAT, vAL, vSunC;
vec2 at(vec2 c) { float s = floor(vSp + 0.5); vec2 o = vec2(mod(s, 4.0), floor(s / 4.0)) * 6.0; vec2 q = (o + c + clamp(vUv, 0.01, 0.99)) / vec2(24.0, 12.0); return vec2(q.x, 1.0 - q.y); }
void main() {
  float hd = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vFade < 1.0 && (uInv > 0.5 ? hd < 1.0 - vFade : hd >= vFade)) discard;
  vec2 ts = vec2(3072.0, 1536.0), a0 = at(vG0); float lk = clamp(log2(max(max(length(dFdx(a0 * ts)), length(dFdy(a0 * ts))), 1.0)) / 4.0, 0.0, 1.0);
  vec4 A, Nn;
  if (lk > 0.35) { // вдали - один ближайший кадр и без карты нормалей (разницу не видно, а выборок в 8 раз меньше)
    vec2 an = at(vG0 + step(0.5, vF)); A = texture2D(tA, an); Nn = vec4(0.5, 1.0, 0.5, 0.75) * A.a;
  } else {
    vec2 a1 = at(vec2(vG1.x, vG0.y)), a2 = at(vec2(vG0.x, vG1.y)), a3 = at(vG1);
    float w0 = (1.0 - vF.x) * (1.0 - vF.y), w1 = vF.x * (1.0 - vF.y), w2 = (1.0 - vF.x) * vF.y, w3 = vF.x * vF.y;
    A = texture2D(tA, a0) * w0 + texture2D(tA, a1) * w1 + texture2D(tA, a2) * w2 + texture2D(tA, a3) * w3;
    Nn = texture2D(tN, a0) * w0 + texture2D(tN, a1) * w1 + texture2D(tN, a2) * w2 + texture2D(tN, a3) * w3;
  }
  if (A.a < mix(0.3, 0.1, lk)) discard; // порог покрытия ниже на мелких мипах - кроны вдали не «облезают»
  vec3 alb = min(pow(A.rgb / max(A.a, 0.05), vec3(2.2)), vec3(0.3));
  if (abs(vSp - 4.0) < 0.5) alb *= vec3(0.6, 0.72, 0.62); // поправка тона листвы - как в игре (city-render.js treeImpMat, LEAF_TONE)
  { float ll = dot(alb, vec3(0.3, 0.59, 0.11)); alb = mix(vec3(ll) * vec3(1.0, 1.0, 0.82), alb, 0.74) / (1.0 + 5.5 * ll); }
  alb *= (0.8 + 0.4 * vTone) * vec3(0.42, 0.47, 0.38); // калибровка атласа под наш свет
  vec3 nl = normalize(Nn.rgb / max(A.a, 0.05) * 2.0 - 1.0); float ao = clamp(Nn.a / max(A.a, 0.05), 0.0, 1.0);
  vec3 n = normalize(mix(nl, vec3(0.0, 1.0, 0.0), 0.3 + lk * 0.4));
  float sh = mix(1.0, mix(0.5, 1.0, smoothstep(0.1, 0.7, vUv.y)), 1.0 - vVy); // сбоку низ кроны - в тени соседей и своей
  vec3 lt = (uAmb * ao * 1.1 + vSunC * max(dot(n, uSun) * 0.8 + 0.2, 0.0) * mix(0.55, 1.0, ao) * 0.85) * sh;
  lt += vSunC * vBack * (1.0 - ao * 0.6) * 0.35; // солнце сквозь листву (против света, ярче по краю кроны)
  gl_FragColor = vec4(alb * lt * vAT + vAL, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 50; group.add(mesh); mats.push(m);
  }
  // кадр: центр сетки каждого кольца - камера, привязанная к шагу клетки (деревья стоят на месте)
  function update(cam) { for (const m of mats) { const S = m.uniforms.uStep.value; m.uniforms.uGC.value.set(Math.round(cam.position.x / S) * S, Math.round(cam.position.z / S) * S); } }
  return { group, update, mats };
}
