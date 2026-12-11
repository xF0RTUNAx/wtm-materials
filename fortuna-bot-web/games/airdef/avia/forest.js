// «Авиа бой»: лес на видеокарте. Сетка клеток вокруг камеры (два кольца: рядом - каждые 9 м, дальше - реже и крупнее); в каждой клетке
// вершинный шейдер сам решает по карте покрытия (класс «лес»; в болоте - редко), есть ли дерево, порода и высота - по хешу клетки,
// в горах выше 900 м - больше хвойных. Дерево - квадрат лицом к камере с кадром из атласа наших деревьев (tex/tr_city2_*: 8 пород,
// каждая снята с 6×6 направлений полусферы - «полу-октаэдр», как treeImpMat в city-render.js), 4 соседних кадра смешиваются.
// Дальше ~2 км деревьев нет - лес остаётся цветом земли. Без процессора: при полёте меняется только центр сетки.
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261209d';
import { CLOUD_GLSL } from './clouds.js?v=20261209d';

// породы атласа city2: [радиус описанной сферы, центр по высоте, высота модели] (city-render.js TREE_IMP.city2.sp)
const SP = [[9.49, 5.18, 10.36], [7.396, 4.76, 9.52], [8.472, 6.355, 12.71], [5.621, 3.56, 7.12], [8.385, 6.5, 13], [9.84, 5.6, 11.2], [9.35, 8.5, 17], [6.875, 5.5, 11]];
const CONIFER = [2, 6]; // сосна, ель - их больше в горах

// rings: [шаг клетки м, клеток по стороне, множитель высоты, внутренний радиус (м, там деревья даёт кольцо ближе)]
const FDBG = typeof location !== 'undefined' ? +(new URLSearchParams(location.search).get('fdbg') || 0) : 0; // отладка цены леса (стенд)
// пороги «здесь кроны» по снимку (treeK): яркость (линейная) и зелень G / ((R + B) / 2); ?tk=L0,L1,G0,G1 - подбор на стенде
const TK = (new URLSearchParams(location.search).get('tk') || '0.04,0.065,1.15,1.4').split(',').map(Number);
const TKD = { TK_L0: TK[0].toFixed(4), TK_L1: TK[1].toFixed(4), TK_G0: TK[2].toFixed(4), TK_G1: TK[3].toFixed(4) };
// облегчённые кроны (main.js: телефон ниже «Ультра», Mark 2026-12-07 «стабильные 60 кадров на среднем и высоком при 100%»): вблизи - один ближайший
// кадр снимка и без карты нормалей, как вдали (8 выборок → 1; лес стоил ~3 мс кадра iPhone). ?fq=0/1 перекрывает
const FQ = { value: 0 }; let FQ0 = 0; export function setForestLite(v) { FQ.value = FQ0 = +(typeof location !== 'undefined' && new URLSearchParams(location.search).get('fq') || v); } // упрощённые кроны - только с высоты (update agl): с земли (оборона, вид от ЗРК) деревья вблизи полные
export function createForest(terrU, tA, tN, { rings = [[13.5, 90, 1.0, 0], [38, 80, 1.95, 607]], crowns = null, trc = [1, 1, 1], holes = [], bmask = null, sp = SP, conifer = CONIFER, edge = 3, tone = 4, albMax = 0.3, satTone = 0.9, satMax = 1.5, snowUnder = 0, snowEnv = 0, tgrid = null, nearCut = 0, tk = null, shadow = null } = {}) { // карточки: рядом до 600 м, дальше реже и крупнее до 1,5 км (кроны-«камни» и полог в земле Mark отверг) // карточки - до ~400 м, дальше до 1,5 км - объёмные кроны (замер iPhone: карточки до 1,5 км над лесом - 76 %)
  const group = new THREE.Group(), mats = [], ringM = [];
  // tgrid = [s0, G, levels] - сетка колец рельефа (terrain.js createTerrain): основание дерева - по высоте, как её рисует кольцо в этой точке
  // (шаг кольца и сглаживание по мипу), а не по точной: на 1-1,5 км кольцо 64 м по мипу 1 - на гребнях 12 % деревьев висели выше 3 м (до 35 м,
  // замер по world-serre 2026-12-08, Mark: «часть деревьев висит в воздухе»); на склоне - к нижней точке под кроной. Без tgrid - прежнее
  // атлас пород (sp - таблица, по умолчанию city2; north-render.js - зимний winter2): conifer [a, b] - хвойные гор (b при r.w > 0,5), edge - порода опушки,
  // tone - порода с поправкой тона листвы (−1 - без), albMax - предел альбедо атласа, satTone - сила оттенка кроны по снимку; без опций текст шейдера - прежний
  const NSP = (sp.length - 0.001).toFixed(3), C0 = conifer[0], C1 = conifer[1];
  // карточка - восьмиугольник по контуру кроны (углы квадрата в кадрах атласа пустые): пустых пикселей с отбросом ~20 % меньше
  const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.15, -0.5, 0, 0.15, -0.5, 0, 0.5, -0.12, 0, 0.5, 0.22, 0, 0.22, 0.5, 0, -0.22, 0.5, 0, -0.5, 0.22, 0, -0.5, -0.12, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7, 0, 7, 8, 0, 8, 1]);
  // дальнее кольцо (600 м - 1,5 км): карточки мелкие, дорого не закрашивание, а вершины (шейдер идёт на каждую вершину каждой клетки, в том числе пустой) -
  // там простой квад: 4 вершины вместо 9 (замер iPhone 2026-12-01: лес в полёте ~2 мс)
  const quad4 = new THREE.BufferGeometry(); quad4.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); quad4.setIndex([0, 1, 2, 0, 2, 3]);
  const TRC = { value: new THREE.Vector3(...(new URLSearchParams(location.search).get('trc') ? new URLSearchParams(location.search).get('trc').split(',').map(Number) : trc)) }; // поправка цвета крон (stand.js: под аэрофото - по замеру сверху, кроны против фото кроны под ними; ?trc=r,g,b)
  for (const [S, N, hk, rIn] of (FDBG === 3 ? rings.slice(0, 1) : rings)) {
    const qg = rIn > 0 ? quad4 : quad, g = new THREE.InstancedBufferGeometry(); g.index = qg.index; g.setAttribute('position', qg.getAttribute('position'));
    // клетки - от камеры наружу (сетка всегда вокруг камеры): ближние деревья рисуются первыми, закрытые ими дальние отсекаются по глубине
    // до расчёта цвета (у карточек с отбросом прозрачного видеокарта iPhone не отбрасывает скрытое сама)
    const cells = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cells.push([i - N / 2, j - N / 2]);
    cells.sort((a, b) => (a[0] * a[0] + a[1] * a[1]) - (b[0] * b[0] + b[1] * b[1]));
    const id = new Float32Array(N * N * 2); cells.forEach(([i, j], k) => { id[k * 2] = i; id[k * 2 + 1] = j; });
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(id, 2)); g.instanceCount = N * N;
    const U = { ...terrU, tA: { value: tA }, tN: { value: tN }, uTrC: TRC, uSp: { value: Array.from({ length: 8 }, (_, k) => sp[k] || sp[0]).map(([R, cy, H]) => new THREE.Vector4(R / H, cy / H, 0, 0)) },
      uHole: { value: Array.from({ length: 16 }, (_, k) => new THREE.Vector4(...(holes[k] || [0, 0, 0, 0]))) }, uHoleN: { value: Math.min(16, holes.length) },
      tBm: { value: bmask ? bmask.tex : null }, uBm: bmask ? bmask.U : { value: new THREE.Vector4() }, // bmask - постройки вокруг камеры (river-render.js): дерево не в доме и не у самой стены
      ...(nearCut ? { uNearR: { value: nearCut } } : {}),
      ...(tgrid ? { uTS0: { value: tgrid[0] }, uTG: { value: tgrid[1] }, uTL: { value: tgrid[2] || 9 } } : {}),
      uGC: { value: new THREE.Vector2() }, uStep: { value: S }, uHk: { value: hk }, uRin: { value: rIn }, uRout: { value: S * N / 2 }, uInv: { value: rIn > 0 ? 1 : 0 }, uFQ: FQ };
    const m = new THREE.ShaderMaterial({ uniforms: U, defines: { FDBG, ...(tk ? { TK_L0: tk[0].toFixed(4), TK_L1: tk[1].toFixed(4), TK_G0: tk[2].toFixed(4), TK_G1: tk[3].toFixed(4) } : TKD) }, vertexShader: `
uniform sampler2D tH, tC, tNoise, tSat, tSatN, tOrt, tOrtM, tOrtF; uniform vec4 uHole[16]; uniform int uHoleN; uniform sampler2D tBm; uniform vec4 uBm; uniform float uHalf, uN, uStep, uHk, uRin, uRout, uSat, uSatN, uOrtN; uniform vec4 uOrt, uOrtF; uniform vec2 uOrtFo; uniform vec2 uGC; uniform vec4 uSp[8]; uniform vec3 uCam; uniform vec4 uWind;
attribute vec2 aCell; varying vec2 vUv, vG0, vG1, vF; varying float vSp, vFade, vTone, vVy, vBack; varying vec3 vAT, vAL, vSunC, vSatK;${snowEnv > 0 ? ' varying float vSnw;' : ''}
${ATMO_GLSL}
${CLOUD_GLSL}
vec2 wuv(vec2 p) { return (p + uHalf) / (2.0 * uHalf) * (uN - 1.0) / uN + 0.5 / uN; }
vec4 h4(vec2 c) { vec4 p = fract(vec4(c.xyxy) * vec4(0.1031, 0.103, 0.0973, 0.1099)); p += dot(p, p.wzxy + 33.33); return fract((p.xxyz + p.yzzw) * p.zywx); }
// реальная местность: цвет снимка в точке (ближний 10 м в зоне боя, иначе общий), линейный
vec3 satAt(vec2 b) { if (uOrtF.w > 0.5) { vec2 q = b - uOrtF.yz; if (min(q.x, q.y) > 8.0 && max(q.x, q.y) < uOrtF.x - 8.0) { vec4 f = textureLod(tOrtF, q / uOrtF.x + uOrtFo, 2.0); if (f.a > 0.5) return pow(f.rgb, vec3(2.2)); } } /* ближний слой 0,25 м (уровень 1 м/пикс.): деревья - там, где они на фото */ if (uOrt.w > 0.5 && textureLod(tOrtM, (b - uOrt.yz) / uOrtN, 0.0).r > 0.5) return pow(textureLod(tOrt, (b - uOrt.yz) / uOrt.x, 0.0).rgb, vec3(2.2)); /* аэрофото (кольцо плиток ortho-ring.js) - отдельные деревья и живые изгороди */
  if (uSatN > 0.5 && max(abs(b.x), abs(b.y)) < uSatN * 0.97) return pow(textureLod(tSatN, b / (2.0 * uSatN) + 0.5, 0.0).rgb, vec3(2.2));
  vec2 sq = (b + uHalf) / (2.0 * uHalf); sq = 1.0 - abs(mod(sq, 2.0) - 1.0); return pow(textureLod(tSat, sq, 0.0).rgb, vec3(2.2)); }
// «здесь кроны» по снимку: тёмная и зелёная точка (летом кроны темнее полей, лугов и крыш, зеленее теней в городе) - лесополосы, сады, рощи, парки
// встают там, где они есть на самом деле, а не пятнами по классу клетки 31 м
${nearCut ? 'uniform float uNearR;' : ''}
${tgrid ? `uniform float uTS0, uTG, uTL;
float drawnH(vec2 b, float R) { /* высота земли под деревом, как её рисует кольцо terrain.js (ringXZ, мип по шагу) */
  float s = uTS0, dd = 0.0; vec2 cen = vec2(0.0);
  for (int l = 0; l < 12; l++) { cen = floor(uCam.xz / (2.0 * s) + 0.5) * 2.0 * s; dd = max(abs(b.x - cen.x), abs(b.y - cen.y)) / (s * uTG * 0.5); if (dd <= 1.0 || float(l) >= uTL - 1.0) break; s *= 2.0; }
  float lod = max(0.0, log2(s * (1.0 + smoothstep(0.62, 0.94, dd)) * (uN - 1.0) / (2.0 * uHalf)));
  vec2 g = (b - cen) / s, g0 = floor(g), f = g - g0;
  float h = mix(mix(textureLod(tH, wuv(cen + g0 * s), lod).r, textureLod(tH, wuv(cen + (g0 + vec2(1.0, 0.0)) * s), lod).r, f.x),
                mix(textureLod(tH, wuv(cen + (g0 + vec2(0.0, 1.0)) * s), lod).r, textureLod(tH, wuv(cen + (g0 + vec2(1.0)) * s), lod).r, f.x), f.y);
  float he = textureLod(tH, wuv(b), 0.0).r, r = R * 0.45, hm = min(min(textureLod(tH, wuv(b + vec2(r, 0.0)), 0.0).r, textureLod(tH, wuv(b - vec2(r, 0.0)), 0.0).r), min(textureLod(tH, wuv(b + vec2(0.0, r)), 0.0).r, textureLod(tH, wuv(b - vec2(0.0, r)), 0.0).r));
  return h - max(0.0, he - hm) * 0.8; /* склон: карточка опущена к нижнему краю кроны - не висит над склоном */
}` : ''}
float treeK(vec3 s) { float L = dot(s, vec3(0.3, 0.59, 0.11)), g = s.g / max(1e-3, 0.5 * (s.r + s.b)); return (1.0 - smoothstep(TK_L0, TK_L1, L)) * smoothstep(TK_G0, TK_G1, g); }
void main() {
  vec2 cell = uGC + aCell * uStep; vec4 r = h4(cell + 17.0);
  vec2 base = cell + (r.xy - 0.5) * uStep * 0.9; // дерево - в случайном месте клетки
  // дешёвые проверки - первыми (вершинный шейдер идёт 9 раз на каждую клетку, в том числе пустую): вне кольца → вне кадра → не лес;
  // только потом шум структуры, опушка и атмосфера
  float d = distance(base, uCam.xz);
  float fin = uRin > 0.0 ? smoothstep(uRin * 0.95, uRin * 0.99, d) : 1.0, fout = 1.0 - smoothstep(uRout * 0.95, uRout * 0.99, d); // полоса ~4 % радиуса у края кольца (было 15 %: деревья в ней стояли «дырявыми», Mark 2026-12-07): дерево не растёт, а проявляется точками (фрагментный шейдер; как дома, houses.js)
  vFade = fin * fout;${nearCut ? ' vFade *= smoothstep(uNearR * 0.7, uNearR, d); /* ближе - 3D-деревья neartrees.js (тот же растворяющийся край) */' : ''}
  if (vFade < 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float gy = textureLod(tH, wuv(base), 0.0).r;
  { vec4 cc = projectionMatrix * viewMatrix * vec4(base.x, gy + 10.0 * uHk, base.y, 1.0); float m = 30.0 * uHk * projectionMatrix[1][1]; // сфера дерева ~30 м
    if (cc.w < -30.0 * uHk || abs(cc.x) > cc.w + m || cc.y > cc.w + m || cc.y < -cc.w - m) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } }
  float c = textureLod(tC, wuv(base), 0.0).r * 255.0;
  bool on = (c > 3.5 && c < 4.5) || (c > 6.5 && c < 7.5 && r.z > 0.82); // лес; в болоте - редко
  vec3 sc = uSat > 0.5 ? satAt(base) : vec3(0.0); float tk = treeK(sc);
  if (uSatN > 0.5) on = c > 1.5 && (c < 7.5 || c > 8.5) && tk > r.z * 0.9 + 0.05; /* мир с ближним слоем снимка (проба «Речного узла»): по снимку, в любом классе суши, кроме аэродрома; Прованс (снимок 47 м) - пока по классам */
  if (!on) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  for (int k = 0; k < 16; k++) { if (k >= uHoleN) break; vec4 q = uHole[k]; if (abs(base.x - q.x) < q.z && abs(base.y - q.y) < q.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } } /* вырезы (площадки объектов основной игры) */
  if (uBm.w > 0.5) { vec2 bq = (base - uBm.xy) / uBm.z; if (bq.x > 0.0 && bq.y > 0.0 && bq.x < 1.0 && bq.y < 1.0 && textureLod(tBm, bq, 0.0).r > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } } /* постройки: крона по аэрофото нависала над крышей - карточка дерева торчала из дома */
  // структура леса (шум с ячейками 150 / 110 / 60 м): поляны и редины, куртины одной породы, группы старых высоких деревьев
  vec4 nA = textureLod(tNoise, base / 4800.0, 0.0);
  float dens = nA.r; if (uSatN < 0.5 && (dens < 0.28 || (dens < 0.42 && r.z < (0.42 - dens) * 5.0))) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } /* у снимка редины и поляны уже свои */
  vec4 nB = textureLod(tNoise, base / 3520.0, 0.0), nC = textureLod(tNoise, base / 1920.0, 0.0);
  // опушка: рядом (25 м) не лес - деревья ниже, больше кустов
  float ed = 0.0; for (int k = 0; k < 4; k++) { vec2 o = vec2(k == 0 ? 25.0 : k == 1 ? -25.0 : 0.0, k == 2 ? 25.0 : k == 3 ? -25.0 : 0.0); float cc = textureLod(tC, wuv(base + o), 0.0).r * 255.0; ed = max(ed, 1.0 - step(3.5, cc) * (1.0 - step(4.5, cc))); } if (uSatN > 0.5) ed = step(tk, 0.6); /* по снимку: слабая «крона» - край, одиночка, куст */
  int s = int(floor(fract(nB.g * 3.7 + r.w * 0.3) * ${NSP})); // порода - куртинами, с примесью
  if (gy > 900.0 && r.z < smoothstep(900.0, 1500.0, gy) * 0.85) s = r.w > 0.5 ? ${C1} : ${C0}; // в горах - хвойные
  if (ed > 0.5 && r.w < 0.45) s = ${edge}; // на опушке - кусты
  vSp = float(s); vec4 P = uSp[s];
  float H = (8.0 + 12.0 * nC.b + 4.0 * fract(r.z * 7.13)) * uHk * (ed > 0.5 ? 0.65 : 1.0); /* масштаб у края кольца не меняется (Mark 2026-12-07: «деревья словно прорастают»): край кольца - растворение по экранному шуму, ближнее и дальнее кольца дополняют друг друга (uInv) */ ${tgrid ? 'gy = drawnH(base, P.x * H);' : ''} vec3 ctr = vec3(base.x, gy + P.y * H, base.y); float R = P.x * H;
  vec3 V = normalize(uCam - ctr), Vl = normalize(vec3(V.x, max(V.y, 0.0) + 1e-3, V.z));
  vec2 pp = Vl.xz / (abs(Vl.x) + Vl.y + abs(Vl.z)), o = vec2(pp.x + pp.y, pp.x - pp.y); // полу-октаэдр → кадр атласа (как при запекании)
  vec2 gg = (o * 0.5 + 0.5) * 6.0 - 0.5; vG0 = clamp(floor(gg), 0.0, 5.0); vG1 = min(vG0 + 1.0, 5.0); vF = clamp(gg - vG0, 0.0, 1.0);
  vec3 up = vec3(0.0, 1.0, 0.0) - Vl * Vl.y; up = dot(up, up) < 1e-6 ? vec3(0.0, 0.0, -1.0) : normalize(up);
  vec3 rt = normalize(cross(up, Vl)); up = cross(Vl, rt);
  { /* sc - снимок в точке (выше) */ /* реальная местность: оттенок кроны - по цвету леса на снимке в этой точке (выгоревший Прованс - оливковый, сосняк - тёмный) */
    vSatK = mix(vec3(1.0), clamp(pow(sc / vec3(0.08, 0.105, 0.05), vec3(0.85)), vec3(0.35), vec3(${satMax === 1.5 ? '1.5' : satMax.toFixed(2)})), uSat * ${satTone === 0.9 ? '0.9' : satTone.toFixed(2)}); }${snowEnv > 0 ? `
  { /* зима (north): ель в снегу - если вокруг на снимке снег (одиночки, редины, опушки), зелёная - в сплошном лесу (снимок в 8 точках за 32 м) */
    float sl = 0.0, fk = 0.0; for (int k = 0; k < 8; k++) { float an = float(k) * 0.7854 + r.x * 0.5; vec3 q = satAt(base + vec2(cos(an), sin(an)) * 28.0); sl += dot(q, vec3(0.3, 0.59, 0.11)); fk += treeK(q); }
    vSnw = max(smoothstep(0.1, 0.3, sl * 0.125), 1.0 - smoothstep(0.55, 0.9, fk * 0.125)) * ${snowEnv.toFixed(2)}${snowUnder > 0 ? ` * (1.0 - ${snowUnder.toFixed(2)} * tk)` : ''}; } /* snowUnder (north): под самой елью на снимке лес - снега на лапах меньше, ель в тон лесу на земле */ /* вокруг снег или лес редкий (земля под ним в игре белая) - в снегу; сплошной полог - зелёная */` : ''}
  vUv = position.xy + 0.5; vTone = r.y; vVy = Vl.y; vBack = pow(max(dot(-V, uSun), 0.0), 4.0); // против солнца - просвечивание листвы
  vec3 wp = ctr + (rt * position.x + up * position.y) * 2.0 * R;
  { // ветер (weather.js uWind): верх кроны клонится по ветру, низ стоит; порывы идут по лесу волнами (фронт ~70 м, ~9 м/с) с медленной
    // поперечной модуляцией, плюс мелкое дрожание кроны; хвойные жёстче. Гроза - до ~1,5 м у 15-метрового дерева, ясно - едва заметно
    vec2 wd = uWind.xy; float h01 = clamp(position.y + 0.5, 0.0, 1.0), k2 = h01 * h01;
    float gst = 0.55 + 0.45 * sin(dot(base, wd) / 70.0 - uWind.w * 1.6 + r.x * 1.5) * (0.6 + 0.4 * sin(dot(base, vec2(-wd.y, wd.x)) / 230.0 + uWind.w * 0.37));
    float stiff = (abs(vSp - ${C0}.0) < 0.5 || abs(vSp - ${C1}.0) < 0.5) ? 0.55 : 1.0;
    float bend = uWind.z * stiff * (0.035 + 0.075 * gst) * H, fl = uWind.z * 0.012 * H * sin(uWind.w * (2.6 + r.y) + r.x * 30.0);
    wp.xz += (wd * bend + vec2(-wd.y, wd.x) * fl * 0.6) * k2; wp.y -= bend * 0.25 * k2 * h01; }
  atmoVert(wp, uCam, vAT, vAL); vSunC = sunAt(wp.y) * (1.0 - cloudShadow(ctr, uSun));
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`,
      fragmentShader: `
uniform sampler2D tA, tN; uniform vec3 uSun, uAmb, uTrC; uniform float uInv, uRin, uFQ; varying vec2 vUv, vG0, vG1, vF; varying float vSp, vFade, vTone, vVy, vBack; varying vec3 vAT, vAL, vSunC, vSatK;${snowEnv > 0 ? ' varying float vSnw;' : ''}
vec2 at(vec2 c) { float s = floor(vSp + 0.5); vec2 o = vec2(mod(s, 4.0), floor(s / 4.0)) * 6.0; vec2 q = (o + c + clamp(vUv, 0.01, 0.99)) / vec2(24.0, 12.0); return vec2(q.x, 1.0 - q.y); }
void main() {
  float hd = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vFade < 1.0 && (uInv > 0.5 ? hd < 1.0 - vFade : hd >= vFade)) discard;
  vec2 ts = vec2(3072.0, 1536.0), a0 = at(vG0); float lk = clamp(log2(max(max(length(dFdx(a0 * ts)), length(dFdy(a0 * ts))), 1.0)) / 4.0, 0.0, 1.0);
  vec4 A, Nn;
  if (lk > 0.35 || uFQ > 0.5) { // вдали - один ближайший кадр и без карты нормалей (разницу не видно, а выборок в 8 раз меньше)
    vec2 an = at(vG0 + step(0.5, vF)); A = texture2D(tA, an); Nn = vec4(0.5, 1.0, 0.5, 0.75) * A.a;
  } else {
    vec2 a1 = at(vec2(vG1.x, vG0.y)), a2 = at(vec2(vG0.x, vG1.y)), a3 = at(vG1);
    float w0 = (1.0 - vF.x) * (1.0 - vF.y), w1 = vF.x * (1.0 - vF.y), w2 = (1.0 - vF.x) * vF.y, w3 = vF.x * vF.y;
    A = texture2D(tA, a0) * w0 + texture2D(tA, a1) * w1 + texture2D(tA, a2) * w2 + texture2D(tA, a3) * w3;
    Nn = texture2D(tN, a0) * w0 + texture2D(tN, a1) * w1 + texture2D(tN, a2) * w2 + texture2D(tN, a3) * w3;
  }
  #if FDBG != 1
  if (A.a < mix(0.3, 0.1, lk)) discard; // порог покрытия ниже на мелких мипах - кроны вдали не «облезают»
  #endif
  #if FDBG == 2
  gl_FragColor = vec4(0.05, 0.08, 0.03, 1.0); return;
  #endif
  vec3 alb = min(pow(A.rgb / max(A.a, 0.05), vec3(2.2)), vec3(${albMax === 0.3 ? '0.3' : albMax.toFixed(2)}));${snowEnv > 0 ? `
  float sm = 0.0, sTx = 1.0; { float sl0 = dot(alb, vec3(0.3, 0.59, 0.11)), sat0 = max(alb.r, max(alb.g, alb.b)) - min(alb.r, min(alb.g, alb.b)); /* снег на ветвях атласа (светлое и серое) - у зелёной ели хвоя */
    float sa = smoothstep(0.1, 0.35, sl0) * (1.0 - smoothstep(0.06, 0.16, sat0 / max(sl0, 0.05) * 0.3)); alb = mix(alb, alb * vec3(0.075, 0.105, 0.075), sa * (1.0 - vSnw));
    float ny = Nn.g / max(A.a, 0.05) * 2.0 - 1.0; float con = (abs(vSp - ${conifer[0]}.0) < 0.5 || abs(vSp - ${conifer[1]}.0) < 0.5) ? 1.0 : 0.0; /* ель, сосна - шапки на лапах; голые лиственные - лишь иней атласа (белыми кляксами не светятся) */
    sm = mix(sa * 0.15, max(sa * 0.35, max(smoothstep(0.3, 0.75, ny), 0.5) * smoothstep(0.04, 0.14, sl0) * 0.45), con) * vSnw * mix(0.8, 1.0, lk) * 0.6; /* × 0,6 (Mark 2026-12-07 с iPhone): с высоты кроны в снегу светились пятнами светлее леса на фото */
    sTx = clamp(sl0 / 0.17, 0.5, 1.15) * mix(0.82, 1.0, smoothstep(0.2, 0.7, ny)); /* снег с рисунком атласа и тенью под лапами - вблизи не ровная серая заливка */ /* лапы под снегом, между ними - тёмная хвоя */ } /* ель среди снега: снег атласа + шапки на верхних лапах (ниже - белым после калибровки) */` : ''}${tone >= 0 ? `
  if (abs(vSp - ${tone}.0) < 0.5) alb *= vec3(0.6, 0.72, 0.62); // поправка тона листвы - как в игре (city-render.js treeImpMat, LEAF_TONE)` : ''}
  { float ll = dot(alb, vec3(0.3, 0.59, 0.11)); alb = mix(vec3(ll) * ${snowEnv > 0 ? 'vec3(0.96, 0.99, 1.04)' : 'vec3(1.0, 1.0, 0.82)'}, alb, 0.74) / (1.0 + 5.5 * ll); } /* зима: иней атласа - холодный, не к жёлтому (Mark 2026-12-07 с iPhone: «цвет выбивается» - бежевые пятна) */
  alb *= (0.8 + 0.4 * vTone) * vec3(0.42, 0.47, 0.38) * vSatK * uTrC; // калибровка атласа под наш свет; vSatK - тон по снимку (реальная местность)${snowEnv > 0 ? `
  if (abs(vSp - ${conifer[0]}.0) > 0.5 && abs(vSp - ${conifer[1]}.0) > 0.5) alb *= vec3(0.45, 0.42, 0.39); /* голые лиственные зимой - серо-бурые ветви, темнее инея атласа (были светлыми пятнами над тёмным лесом фото) */
  alb = mix(alb, vec3(0.5, 0.53, 0.58) * sTx, sm); // снег на ветвях - белый, без сжатия яркости атласа` : ''}
  vec3 nl = normalize(Nn.rgb / max(A.a, 0.05) * 2.0 - 1.0); float ao = clamp(Nn.a / max(A.a, 0.05), 0.0, 1.0);
  vec3 n = normalize(mix(nl, vec3(0.0, 1.0, 0.0), 0.3 + lk * 0.4));
  float sh = mix(1.0, mix(0.5, 1.0, smoothstep(0.1, 0.7, vUv.y)), 1.0 - vVy); // сбоку низ кроны - в тени соседей и своей
  vec3 lt = (uAmb * ao * 1.1 + vSunC * max(dot(n, uSun) * 0.8 + 0.2, 0.0) * mix(0.55, 1.0, ao) * 0.85) * sh;
  lt += vSunC * vBack * (1.0 - ao * 0.6) * 0.35; // солнце сквозь листву (против света, ярче по краю кроны)
  gl_FragColor = vec4(alb * lt * vAT + vAL, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 50 + mats.length; group.add(mesh); mats.push(m); ringM.push(mesh); // ближнее кольцо - раньше дальнего
    // тени деревьев на земле (Mark 2026-12-11: «здесь и тени, и взаимодействие с окружением»; до этого тени были только у деревьев аэродромов): та же карточка, но
    // «увиденная» со стороны солнца (кадр атласа по направлению солнца) и положенная лучом на рельеф - на земле силуэт кроны. Трафарет (бит 8) - тени рощи и домов не
    // темнеют дважды. shadow - клеток по стороне у каждого кольца (чётное: клетки те же, что у деревьев), 0 - без теней
    const sn = shadow && shadow[ringM.length - 1]; if (!sn) continue;
    const sg = new THREE.InstancedBufferGeometry(); sg.index = quad4.index; sg.setAttribute('position', quad4.getAttribute('position')); const sc = cells.filter(([i, j]) => Math.abs(i + 0.5) < sn / 2 && Math.abs(j + 0.5) < sn / 2), sid = new Float32Array(sc.length * 2); sc.forEach(([i, j], k) => { sid[k * 2] = i; sid[k * 2 + 1] = j; });
    sg.setAttribute('aCell', new THREE.InstancedBufferAttribute(sid, 2)); sg.instanceCount = sc.length; const rs = S * sn / 2, P0 = 'vec3 V = normalize(uCam - ctr)', P1 = '  atmoVert(wp, uCam, vAT, vAL); vSunC = sunAt(wp.y) * (1.0 - cloudShadow(ctr, uSun));';
    if (!m.vertexShader.includes(P0) || !m.vertexShader.includes(P1)) throw new Error('forest: тени');
    const sm = new THREE.ShaderMaterial({ uniforms: U, defines: m.defines, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60,
      stencilWrite: true, stencilRef: 8, stencilFuncMask: 8, stencilWriteMask: 8, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
      vertexShader: m.vertexShader.replace('varying float vSp,', 'varying float vAl; varying float vSp,').replace('if (vFade < 0.02)', 'vAl = smoothstep(0.03, 0.2, uSun.y); if (vFade < 0.02 || vAl < 0.02)').replace(P0, 'vec3 V = normalize(vec3(uSun.x, max(uSun.y, 0.2), uSun.z))').replace(P1, `
  vec3 Ls = normalize(vec3(uSun.x, max(uSun.y, 0.2), uSun.z)); wp.xz -= Ls.xz / Ls.y * max(wp.y - gy, 0.0); wp.y = textureLod(tH, wuv(wp.xz), 0.0).r + 0.25;
  vAl *= (1.0 - smoothstep(${(rs * 0.8).toFixed(1)}, ${(rs * 0.97).toFixed(1)}, d)) * (1.0 - cloudShadow(ctr, uSun));
  float dc = distance(uCam, wp); wp += (uCam - wp) / max(dc, 1.0) * min(0.5 + 0.012 * dc, 6.0); /* к камере: сетка земли вдали упрощена - тень не тонет (houses.js) */`),
      fragmentShader: `
uniform sampler2D tA; uniform float uOvc; varying vec2 vUv, vG0, vF; varying float vSp, vAl;
void main() { float s = floor(vSp + 0.5); vec2 o = vec2(mod(s, 4.0), floor(s / 4.0)) * 6.0, q = (o + vG0 + step(0.5, vF) + clamp(vUv, 0.01, 0.99)) / vec2(24.0, 12.0);
  float a = texture2D(tA, vec2(q.x, 1.0 - q.y)).a; if (a < 0.25) discard; gl_FragColor = vec4(0.035, 0.045, 0.04, 0.55 * vAl * (1.0 - 0.85 * uOvc)); }` });
    const sh = new THREE.Mesh(sg, sm); sh.frustumCulled = false; sh.renderOrder = 0.3; group.add(sh); ringM.shadow = (ringM.shadow || []).concat(sh);
  }
  // ── объёмные кроны (400 м … 1,5 км): 24 треугольника без прозрачности - видеокарта iPhone отбрасывает закрытое до расчёта цвета
  // (карточки с отбросом прозрачного - не может). Лиственные - округлые, хвойные - конусом; порода, высота, поляны, куртины - как у карточек.
  // Проявляются и гаснут ростом (масштаб 0 → 1), без отброса пикселей; на стыке с карточками те растворяются.
  if (crowns) {
    const [S, N] = crowns, rIn = rings[rings.length - 1][0] * rings[rings.length - 1][1] / 2, cg = new THREE.InstancedBufferGeometry();
    const P = [[0, 1, 0]], NR = []; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; P.push([Math.cos(a) * 0.78, 0.72, Math.sin(a) * 0.78]); }
    for (let k = 0; k < 6; k++) { const a = (k + 0.5) * Math.PI / 3; P.push([Math.cos(a), 0.3, Math.sin(a)]); } P.push([0, 0, 0]);
    const I = []; for (let k = 0; k < 6; k++) { const a = 1 + k, b = 1 + (k + 1) % 6, c = 7 + k, d = 7 + (k + 1) % 6; I.push(0, b, a, a, b, c, b, d, c, c, d, 13); }
    for (const q of P) { const v = [q[0], (q[1] - 0.45) * 1.4, q[2]], l = Math.hypot(...v) || 1; NR.push(v[0] / l, v[1] / l, v[2] / l); }
    cg.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(NR, 3)); cg.setIndex(I);
    const cells = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cells.push([i - N / 2, j - N / 2]);
    cells.sort((a, b) => (a[0] * a[0] + a[1] * a[1]) - (b[0] * b[0] + b[1] * b[1]));
    const id = new Float32Array(N * N * 2); cells.forEach(([i, j], k) => { id[k * 2] = i; id[k * 2 + 1] = j; });
    cg.setAttribute('aCell', new THREE.InstancedBufferAttribute(id, 2)); cg.instanceCount = N * N;
    const U = { ...terrU, uGC: { value: new THREE.Vector2() }, uStep: { value: S }, uRin: { value: rIn }, uRout: { value: S * N / 2 } };
    const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: `
uniform sampler2D tH, tC, tNoise; uniform float uHalf, uN, uStep, uRin, uRout; uniform vec2 uGC; uniform vec3 uCam;
attribute vec2 aCell; varying vec3 vN, vW, vAT, vAL, vSunC; varying float vY, vTone, vCon, vBack;
${ATMO_GLSL}
vec2 wuv(vec2 p) { return (p + uHalf) / (2.0 * uHalf) * (uN - 1.0) / uN + 0.5 / uN; }
vec4 h4(vec2 c) { vec4 p = fract(vec4(c.xyxy) * vec4(0.1031, 0.103, 0.0973, 0.1099)); p += dot(p, p.wzxy + 33.33); return fract((p.xxyz + p.yzzw) * p.zywx); }
void main() {
  vec2 cell = uGC + aCell * uStep; vec4 r = h4(cell + 29.0);
  vec2 base = cell + (r.xy - 0.5) * uStep * 0.9;
  float c = textureLod(tC, wuv(base), 0.0).r * 255.0, d = distance(base, uCam.xz);
  bool on = (c > 3.5 && c < 4.5) || (c > 6.5 && c < 7.5 && r.z > 0.82);
  vec4 nA = textureLod(tNoise, base / 4800.0, 0.0), nB = textureLod(tNoise, base / 3520.0, 0.0), nC = textureLod(tNoise, base / 1920.0, 0.0);
  float dens = nA.r; if (dens < 0.28 || (dens < 0.42 && r.z < (0.42 - dens) * 5.0)) on = false;
  float grow = smoothstep(uRin * 0.8, uRin * 0.98, d) * (1.0 - smoothstep(uRout * 0.8, uRout * 0.98, d)); // рост у краёв кольца
  if (!on || grow < 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float gy = textureLod(tH, wuv(base), 0.0).r;
  int s = int(floor(fract(nB.g * 3.7 + r.w * 0.3) * ${NSP})); if (gy > 900.0 && r.z < smoothstep(900.0, 1500.0, gy) * 0.85) s = r.w > 0.5 ? ${C1} : ${C0};
  float con = (s == ${C0} || s == ${C1}) ? 1.0 : 0.0; vCon = con; vTone = r.y;
  float H = (8.0 + 12.0 * nC.b + 4.0 * fract(r.z * 7.13)) * 1.15 * grow;
  float rad = H * mix(0.74, 0.4, con), y0 = gy + H * mix(0.3, 0.12, con), hh = H * mix(0.72, 0.9, con); // крупнее живого дерева: вдали крона - группа деревьев, полог смыкается
  vec3 lp = position; lp.xz *= 0.78 + 0.44 * fract(sin(dot(position.xz + r.zw * 7.0, vec2(12.99, 78.23))) * 43758.55); /* неровный край кроны */ if (con > 0.5) lp.xz *= max(0.05, 1.08 - lp.y); // хвойная - конус
  float an = r.x * 6.2832, ca = cos(an), sa = sin(an); lp.xz = mat2(ca, -sa, sa, ca) * lp.xz * (0.85 + 0.3 * r.y);
  vec3 wp = vec3(base.x + lp.x * rad, y0 + lp.y * hh, base.y + lp.z * rad);
  vec3 nn = normal; nn.xz = mat2(ca, -sa, sa, ca) * nn.xz; vN = normalize(vec3(nn.x / rad, nn.y / hh, nn.z / rad) * vec3(1.0, 1.0, 1.0)); vW = wp; vY = position.y;
  vBack = pow(max(dot(normalize(wp - uCam), uSun), 0.0), 4.0);
  atmoVert(wp, uCam, vAT, vAL); vSunC = sunAt(wp.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`,
      fragmentShader: `
uniform sampler2D tNoise; uniform vec3 uSun, uAmb; varying vec3 vN, vW, vAT, vAL, vSunC; varying float vY, vTone, vCon, vBack;
void main() {
  vec3 n = normalize(vN);
  // листва комками: шум по месту (ячейки ~2 и 0,7 м) - неровная освещённость кроны, как у карточек
  float cl = texture2D(tNoise, vW.xz / 64.0 + vW.y / 48.0).r * 0.6 + texture2D(tNoise, vW.xz / 22.0 - vW.y / 17.0).g * 0.4;
  float c2 = texture2D(tNoise, vW.xz / 9.0 + vW.y / 7.0).b; // мелкие комки листвы
  n = normalize(mix(normalize(n + vec3(cl - 0.5, 0.0, c2 - 0.5) * 1.1), vec3(0.0, 1.0, 0.0), 0.3)); // как у карточек: свет по комкам, без гладкости «камня»
  vec3 alb = mix(vec3(0.085, 0.12, 0.045), vec3(0.045, 0.07, 0.04), vCon) * (0.75 + 0.5 * vTone) * (0.55 + 0.6 * cl + 0.3 * c2);
  float ao = mix(0.6, 1.0, smoothstep(0.0, 0.85, vY)) * (0.65 + 0.35 * c2); // низ кроны и провалы между комками - в тени
  vec3 lt = uAmb * ao * (0.7 + 0.3 * n.y) * 1.1 + vSunC * max(dot(n, uSun) * 0.8 + 0.2, 0.0) * ao * 0.85 + vSunC * vBack * (1.0 - ao * 0.5) * 0.3;
  gl_FragColor = vec4(alb * lt * vAT + vAL, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
    const mesh = new THREE.Mesh(cg, m); mesh.frustumCulled = false; mesh.renderOrder = 50 + mats.length; group.add(mesh); mats.push(m);
  }
  // кадр: центр сетки каждого кольца - камера, привязанная к шагу клетки (деревья стоят на месте)
  function update(cam, agl) { if (agl !== undefined) FQ.value = FQ0 > 0 && agl > 250 ? FQ0 : 0; for (const m of mats) { const S = m.uniforms.uStep.value; m.uniforms.uGC.value.set(Math.round(cam.position.x / S) * S, Math.round(cam.position.z / S) * S); } }
  // на земле аэродрома лес за полосой деревьев периметра не виден (Mark 2026-12-01: «деревья периметром - перекрывали остальной вид»):
  // карточки колец не рисуются, дальние кроны остаются
  function setGround(on) { for (const m of ringM.concat(ringM.shadow || [])) m.visible = !on; }
  return { group, update, mats, setGround };
}
