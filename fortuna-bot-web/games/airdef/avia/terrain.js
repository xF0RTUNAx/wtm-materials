// «Авиа бой»: земля кольцами вокруг камеры (CDLOD / геометрические клипмапы, AVIA_DESIGN.md раздел 7).
// L колец по G×G клеток, шаг ячейки удваивается от кольца к кольцу (s0 под камерой … s0·2^(L-1) у горизонта): ~60 тыс. треугольников на всю карту.
// Высоты - в вершинном шейдере из текстуры карты высот (half float, линейная выборка); у внешнего края кольца нечётные вершины плавно сдвигаются
// к сетке следующего кольца - щелей нет. Нормаль и цвет - в каждом пикселе по карте высот и карте покрытия (освещение не зависит от густоты сетки).
// Вода (море, озёра, водохранилище, реки) - те же кольца вторым проходом: вершина на уровне воды из карты воды, где воды нет - отброс.
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261209d';
import { CLOUD_GLSL } from './clouds.js?v=20261209d';

// float32 → float16 (биты), для текстур половинной точности
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
export function toHalf(v) {
  F32[0] = v; const x = U32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 127 + 15, m = x & 0x7fffff;
  if (e <= 0) return s; if (e >= 31) return s | 0x7c00; return s | (e << 10) | (m >>> 13);
}

// текстуры мира: высота (м) и уровень воды (м, -1000 - нет) - R16F; покрытие - R8 (класс)
export function worldTextures(W, hU16, wU16, cU8) {
  const n = W.n, h = new Uint16Array(n * n), w = new Uint16Array(n * n);
  // уровень воды продлён на 3 клетки под сушу (уровнем соседней воды): между клетками нет провала к -1000, линию берега даёт сам рельеф
  let lv = new Float32Array(n * n); for (let q = 0; q < n * n; q++) lv[q] = wU16[q] ? wU16[q] / 10 - 500 : -1000;
  let nx = new Float32Array(n * n); /* два буфера по очереди: прежде 12 копий по 38 МБ ждали сборщика мусора - пик памяти при загрузке карты на iPhone */
  for (let it = 0; it < 12; it++) { nx.set(lv); /* 3 клетки - всегда; дальше (до ~750 м: крупные клетки дальних колец) - только под сушу не ниже уровня: вода не зальёт долину ниже плотины */
    for (let j = 1; j < n - 1; j++) for (let i = 1, q = j * n + 1; i < n - 1; i++, q++) if (lv[q] < -500) { const m = Math.max(lv[q - 1], lv[q + 1], lv[q - n], lv[q + n]); if (m > -500 && (it < 3 || hU16[q] / 10 - 500 >= m - 0.3)) nx[q] = m; }
    const t0 = lv; lv = nx; nx = t0; }
  nx = null;
  for (let q = 0; q < n * n; q++) { h[q] = toHalf(hU16[q] / 10 - 500); w[q] = toHalf(lv[q]); }
  // нормали - заранее (RG8: x и z, y восстанавливается): в пикселе одна выборка вместо четырёх
  const nr = new Uint8Array(n * n * 2), st = 2 * W.half / (n - 1), H = (i, j) => hU16[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] / 10;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = H(i - 1, j) - H(i + 1, j), dz = H(i, j - 1) - H(i, j + 1), l = Math.hypot(dx, 2 * st, dz), q = (j * n + i) * 2;
    nr[q] = Math.round((dx / l * 0.5 + 0.5) * 255); nr[q + 1] = Math.round((dz / l * 0.5 + 0.5) * 255);
  }
  // цвет покрытия вдали - картой (половина разрешения, RGBA8) с уменьшенными копиями: дальние пиксели берут усреднённый цвет, а не
  // случайную клетку классов - границы леса и полей у горизонта не рябят при полёте
  const n2 = (n + 1) >> 1, cc = new Uint8Array(n2 * n2 * 4), PAL = coverPalette();
  for (let j = 0; j < n2; j++) for (let i = 0; i < n2; i++) {
    let r = 0, g = 0, b = 0, k = 0;
    for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) { const x = Math.min(n - 1, i * 2 + di), y = Math.min(n - 1, j * 2 + dj), c = PAL[Math.min(8, cU8[y * n + x])]; r += c[0]; g += c[1]; b += c[2]; k++; }
    const q = (j * n2 + i) * 4; cc[q] = r / k * 255; cc[q + 1] = g / k * 255; cc[q + 2] = b / k * 255; cc[q + 3] = 255;
  }
  const tex = (data, type, fmt, filt) => { const t = new THREE.DataTexture(data, n, n, fmt, type); t.magFilter = t.minFilter = filt; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  // уменьшенные копии считаем сами (у half float видеокарта iPhone их строить не обязана): дальние кольца берут высоты, сглаженные под свой шаг, -
  // горы вдали не «дышат», когда кольцо сдвигается за самолётом; нормали и цвет вдали - без ряби
  const tH = tex(h, THREE.HalfFloatType, THREE.RedFormat, THREE.LinearFilter); tH.mipmaps = mips(h, n, 1, 'h'); tH.minFilter = THREE.LinearMipmapLinearFilter;
  const tNrm = Object.assign(tex(nr, THREE.UnsignedByteType, THREE.RGFormat, THREE.LinearFilter), { internalFormat: 'RG8' }); tNrm.mipmaps = mips(nr, n, 2, 'b'); tNrm.minFilter = THREE.LinearMipmapLinearFilter; // r128 сам RG8 не выбирает
  const tCC = new THREE.DataTexture(cc, n2, n2, THREE.RGBAFormat, THREE.UnsignedByteType); tCC.wrapS = tCC.wrapT = THREE.ClampToEdgeWrapping; tCC.mipmaps = mips(cc, n2, 4, 'b');
  tCC.minFilter = THREE.LinearMipmapLinearFilter; tCC.magFilter = THREE.LinearFilter; tCC.generateMipmaps = false; tCC.needsUpdate = true;
  return { tH, tW: tex(w, THREE.HalfFloatType, THREE.RedFormat, THREE.LinearFilter), tC: tex(cU8, THREE.UnsignedByteType, THREE.RedFormat, THREE.NearestFilter), tNrm, tCC, tNoise: noiseTex(), tCan: canopyTex() };
}

// средний цвет класса покрытия (как coverCol в шейдере при шуме 0,5) - для карты дальнего цвета
function coverPalette() {
  const m = (a, b, t = 0.5) => a.map((v, i) => v + (b[i] - v) * t);
  return [m([0.42, 0.38, 0.3], [0.34, 0.32, 0.27]), m([0.42, 0.38, 0.3], [0.34, 0.32, 0.27]), m([0.62, 0.57, 0.44], [0.52, 0.5, 0.42]), m([0.42, 0.48, 0.24], [0.55, 0.52, 0.3]),
    m([0.16, 0.24, 0.12], [0.22, 0.3, 0.15]), m([0.27, 0.25, 0.22], [0.38, 0.35, 0.31]), [0.86, 0.88, 0.92], m([0.3, 0.34, 0.2], [0.2, 0.26, 0.2]), m([0.4, 0.46, 0.23], [0.5, 0.5, 0.29])]; // аэродром - стриженая трава (покрытия рисует airbase.js)
}
// уменьшенные копии (среднее 2×2) для DataTexture: kind 'h' - half float (одна компонента), 'b' - байты (ch компонент); уровень 0 - сама картинка
function mips(data, n, ch, kind) {
  const out = [{ data, width: n, height: n }]; let src = kind === 'h' ? Float32Array.from(data, fromHalf) : data, w = n;
  while (w > 1) {
    const w2 = Math.max(1, w >> 1), dst = kind === 'h' ? new Float32Array(w2 * w2) : new Uint8Array(w2 * w2 * ch);
    for (let j = 0; j < w2; j++) for (let i = 0; i < w2; i++) for (let c = 0; c < ch; c++) {
      const x0 = Math.min(w - 1, i * 2), x1 = Math.min(w - 1, i * 2 + 1), y0 = Math.min(w - 1, j * 2), y1 = Math.min(w - 1, j * 2 + 1);
      dst[(j * w2 + i) * ch + c] = (src[(y0 * w + x0) * ch + c] + src[(y0 * w + x1) * ch + c] + src[(y1 * w + x0) * ch + c] + src[(y1 * w + x1) * ch + c]) / 4;
    }
    out.push({ data: kind === 'h' ? Uint16Array.from(dst, toHalf) : dst, width: w2, height: w2 }); src = dst; w = w2;
  }
  return out;
}
function fromHalf(b) { const s = b & 0x8000 ? -1 : 1, e = (b >> 10) & 31, m = b & 1023; return e === 0 ? s * m * 2 ** -24 : e === 31 ? s * Infinity : s * (1 + m / 1024) * 2 ** (e - 15); }

// полог леса сверху (256², бесшовная, плитка 256 м): купола крон 32×32 на плитку (ячейка 8 м), радиус и место - случайные;
// R - высота купола (0 - просвет между кронами), G - тон кроны (порода, возраст). Земля рисует по ней лес дальше живых деревьев
function canopyTex() {
  const S = 256, C = 32, k = S / C, out = new Uint8Array(S * S * 4); let seed = 777;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pts = []; for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) pts.push([(i + 0.15 + 0.7 * rnd()) * k, (j + 0.15 + 0.7 * rnd()) * k, (0.5 + 0.35 * rnd()) * k, rnd()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let h = 0, t = 0; const ci = Math.floor(x / k), cj = Math.floor(y / k);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const I = (ci + di + C) % C, J = (cj + dj + C) % C, [px, py, r, tone] = pts[J * C + I];
      let dx = x + 0.5 - px, dy = y + 0.5 - py; dx -= Math.round(dx / S) * S; dy -= Math.round(dy / S) * S;
      const q = 1 - (dx * dx + dy * dy) / (r * r); if (q > 0) { const v = Math.sqrt(q) * (0.75 + 0.25 * tone); if (v > h) { h = v; t = tone; } }
    }
    const o = (y * S + x) * 4; out[o] = Math.round(h * 255); out[o + 1] = Math.round(t * 255); out[o + 2] = 0; out[o + 3] = 255;
  }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// шум для земли - готовой текстурой (256², 4 независимых канала, бесшовный, 32 ячейки на плитку): в пикселе выборка вместо ~50 синусов
function noiseTex() {
  const S = 256, C = 32, k = S / C, out = new Uint8Array(S * S * 4); let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let ch = 0; ch < 4; ch++) {
    const g = new Float32Array(C * C).map(rnd), sm = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const gx = x / k, gy = y / k, i = Math.floor(gx), j = Math.floor(gy), u = sm(gx - i), v = sm(gy - j), I = (i + 1) % C, J = (j + 1) % C;
      const a = g[j * C + i], b = g[j * C + I], c = g[J * C + i], d = g[J * C + I];
      out[(y * S + x) * 4 + ch] = Math.round(((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v) * 255);
    }
  }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// сетка кольца: квадрат G×G клеток с вырезом посередине (у нулевого кольца выреза нет); координаты - в клетках от центра.
// Центры соседних колец привязаны к разным сеткам и расходятся до одной крупной клетки: вырез на клетку меньше мелкого кольца,
// общую полосу рисует только мелкое (трафарет: кольца идут от мелкого к крупному, первое нарисованное в пикселе побеждает).
function ringGeo(G, hole) {
  const pos = [], idx = [], h = G / 2, vi = new Map(), v = (i, j) => { const k = i * 4096 + j; let r = vi.get(k); if (r === undefined) { r = pos.length / 3; pos.push(i, 0, j); vi.set(k, r); } return r; };
  for (let j = -h; j < h; j++) for (let i = -h; i < h; i++) {
    if (hole && i >= -h / 2 + 1 && i < h / 2 - 1 && j >= -h / 2 + 1 && j < h / 2 - 1) continue;
    const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1);
    idx.push(a, c, d, a, d, b); // диагонали в одну сторону: при схлопывании нечётных вершин клетки 2×2 дают ровно треугольники следующего кольца (чередование давало складки - сквозь щель была видна долина)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7); return g; // отсечение - по кольцу целиком не нужно (кольцо вокруг камеры всегда в кадре)
}

const COMMON = (W) => `
uniform sampler2D tH, tW, tC, tNrm, tCC, tNoise, tCan; uniform vec2 uCenter; uniform float uS, uG, uHalf, uN;
vec2 wuv(vec2 p) { vec2 q = (p + uHalf) / (2.0 * uHalf); q = 1.0 - abs(mod(q, 2.0) - 1.0); return q * (uN - 1.0) / uN + 0.5 / uN; } /* мир → текстура (центры текселей - узлы сетки); за краем карты - зеркальное продолжение, а не растянутые полосы */
float hAt(vec2 p) { return textureLod(tH, wuv(p), 0.0).r; }
float wAt(vec2 p) { return textureLod(tW, wuv(p), 0.0).r; }
// вершина кольца: клетка (i, j) → мир, с плавным сдвигом к сетке следующего кольца у внешнего края
uniform vec3 uFine; // центр и половина стороны более мелкого кольца (у нулевого - половина 0)
vec2 ringXZ(vec3 position, out float morph) {
  vec2 g = position.xz, p = uCenter + g * uS;
  float d = max(abs(g.x), abs(g.y)) / (uG * 0.5); morph = smoothstep(0.62, 0.94, d);
  vec2 odd = mod(g, 2.0); p -= odd * uS * morph;
  // вершина под мелким кольцом - на его границу: полоса перекрытия схлопывается в линию (иначе крупная поверхность торчала «плавником» над гребнем)
  vec2 q = p - uFine.xy, e = uFine.z - abs(q);
  if (e.x > 0.0 && e.y > 0.0) { if (e.x < e.y) p.x = uFine.x + sign(q.x) * uFine.z; else p.y = uFine.y + sign(q.y) * uFine.z; }
  return p;
}`;

// детальные текстуры: атлас «Авиа» (tex/av_n_* вблизи, av_f_* с высоты), 4×4 клетки, клетка = класс плитки (0 луг … 14 скала, 15 снег); на north снег - клетка 15 (bake.py: открытая земля и лес → класс 6, ниже uSnw). Прежний текст: детальные текстуры: наши атласы земли по сканам (4×4 клетки, как в игре: tex/sgt_* лето, tex/sgw_* зима - там скалы и снег).
// Плитки по классам покрытия: [атлас 0 - лето / 1 - зима, номер клетки]; средние цвета (для «цвет относительно среднего») ставит setDetail
export const DET_TILES = [...Array(16).keys()]; // «Авиа: лето»: клетка = класс плитки (0 луг … 15 снег), av_n - вблизи, av_f - с высоты
const DUMMY = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; };
export function setWaves(terr, t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; terr.uniforms.tWN.value = t; }
// цвет со спутника (world-real.py: sRGB-альбедо на весь квадрат, строка 0 - север): заменяет палитру классов
export function setSat(terr, t) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; terr.uniforms.tSat.value = t; terr.uniforms.uSat.value = 1; }
// ближний цвет (world-real.py near): зона боя ±half из снимков 10 м поверх общего (23 м); у края зоны плавно уходит в общий. Лес (forest.js) по нему же ставит деревья
// аэрофото на всю зону - кольцо плиток вокруг камеры (ortho-ring.js): uOrt = (размер кольца, м; x0, z0 сетки плиток; вкл.), tOrtM - маска плиток n × n на uOrtN м
export function setSatNear(terr, t, half) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; terr.uniforms.tSatN.value = t; terr.uniforms.uSatN.value = half; }
// Cn/Nn - атлас «вблизи», Cf/Nf - «с высоты»; n, f - паспорт клеток { T, mean } (ground-tiles-avia.js)
export function setDetail(terr, { C0, N0, C1, N1, n, f }) {
  const U = terr.uniforms; U.tDC0.value = C0; U.tDN0.value = N0; U.tDC1.value = C1; U.tDN1.value = N1;
  n.forEach((q, i) => { U.uDM.value[i].set(...q.mean); U.uDMf.value[i].set(...f[i].mean); U.uTn.value[i] = q.T || 8; U.uTf.value[i] = f[i].T || 240; U.uGn.value[i] = Math.min(1.25, q.g || 1); U.uGf.value[i] = Math.min(1.25, f[i].g || 1); U.uKn.value[i] = q.k || 1; U.uKf.value[i] = f[i].k || 1; }); /* g, k - выравнивание плиток: общий контраст рисунка и пестрота цвета (сканы разные) */ U.uDet.value = 1;
}

// бит трафарета: пиксель, уже занятый более мелким кольцом, крупное не трогает
function stencil(m, bit) { m.stencilWrite = true; m.stencilRef = bit; m.stencilFuncMask = bit; m.stencilWriteMask = bit; m.stencilFunc = THREE.NotEqualStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp; }

// вода основной игры (city-render.js, SCAN): рябь пятнами по ветру, четыре октавы волн по пиксельной дальности, френель с поправкой на шероховатость,
// небо с облаками-пятнами в отражении, отражение берегов по высоте земли вдоль луча, мутная толща с просвечивающим дном, блик солнца.
// Реки здесь нет в формуле (riverX) - ветер один на всю карту, глубина - уровень воды минус дно, берег - по береговой карте (альфа цвета со спутника)
const WS_OCT = [[2.7, 0.055, 0.55], [7.3, 0.05, 0.4], [19.0, 0.045, 0.3], [61.0, 0.03, 0.2]], WS_ROT = [[0.94, 0.34, -0.34, 0.94], [0.77, -0.64, 0.64, 0.77], [0.99, 0.12, -0.12, 0.99], [0.6, 0.8, -0.8, 0.6]];
const WS_MAIN = `
float wsPx; // метров на пиксель
float vn(vec2 x, float k) { return textureLod(tNoise, x * (k / 32.0), max(0.0, log2(wsPx * k * 8.0))).r; } /* шум с ячейкой 1/k м (в текстуре 8 текселей на ячейку), размыт по следу пикселя */
float vs(vec2 x, float k) { return textureLod(tNoise, x * (k / 32.0), 0.0).r; } /* то же для небесных координат (след не нужен) */
void main() {
  float wet = vP.y - hAt(vP.xz); if (wet < 0.05 || vDry > 0.7) discard;
  if (uSnw.w < 0.5) { float wl = wAt(vP.xz); if (wl < -500.0 || wl - hAt(vP.xz) < 0.05) discard; } /* уровень - по карте воды в самом пикселе: на дальних кольцах треугольник между мокрой и сухой вершиной поднимал уровень по склону берега - тёмная глянцевая полоса на суше (Mark 2026-12-07/09, телефон); прежняя вода там красилась цветом снимка и была не видна. Зима (north) - забереги льдом, как было */
  vec2 q = vP.xz, gx = dFdx(q), gy = dFdy(q); wsPx = max(length(gx), length(gy)); float sea = 1.0 - step(1.5, abs(vP.y)), t = uTime;
  vec4 sw = vec4(0.0, 0.0, 0.0, 1.0); if (uSat > 0.5) { vec2 sq = (q + uHalf) / (2.0 * uHalf); sq = 1.0 - abs(mod(sq, 2.0) - 1.0); sw = textureGrad(tSat, sq, gx / (2.0 * uHalf), gy / (2.0 * uHalf)); if (textureLod(tSat, sq, 0.0).a < 0.4875) discard; }
  float sd = uSat > 0.5 ? (sw.a - 0.5) * 240.0 : wet * 10.0; /* до берега, м (по береговой карте; без неё - по глубине) */
  // ветер (мистраль вдоль долины): оси вдоль и поперёк
  vec2 fd = normalize(vec2(0.3, 0.95)), fp = vec2(fd.y, -fd.x), fq = vec2(dot(q, fp), dot(q, fd)), fgx = vec2(dot(gx, fp), dot(gx, fd)), fgy = vec2(dot(gy, fp), dot(gy, fd));
  // ветер пятнами: рябь то сильнее, то почти зеркальные полосы вдоль ветра
  float gust = smoothstep(0.25, 0.75, vn(vec2(fq.x, fq.y - t * 4.2) + vec2(0.0, 40.0), 1.0 / 120.0) * 0.6 + vn(fq + 3100.0, 1.0 / 620.0) * 0.4), amp = (0.45 + 0.75 * gust) * (1.0 + 1.1 * sea) * (1.0 + 0.7 * uOvc); /* море - крупнее; шторм (сплошной слой) - ветер сильнее */
  vec2 sl = vec2(0.0); float var = 0.0;
  ${WS_OCT.map(([T, A, v], k) => `{ float f = 1.0 - smoothstep(${(T * 0.04).toFixed(3)}, ${(T * 0.22).toFixed(3)}, wsPx), A = ${A.toFixed(3)} * amp; var += A * A * (1.0 - f * f) * 0.5; if (f > 0.0) { mat2 R = mat2(${WS_ROT[k].join(', ')}); vec2 w = textureGrad(tWN, R * fq / ${T.toFixed(1)} + vec2(${(0.004 * (k % 2 ? -1 : 1)).toFixed(4)}, ${(-v / T).toFixed(5)}) * t, R * fgx / ${T.toFixed(1)}, R * fgy / ${T.toFixed(1)}).rg * 2.0 - 1.0, w2 = textureGrad(tWN, R * fq.yx / ${(T * 1.37).toFixed(2)} + vec2(${(v * 0.6 / T).toFixed(5)}, 0.003) * t, R * fgx.yx / ${(T * 1.37).toFixed(2)}, R * fgy.yx / ${(T * 1.37).toFixed(2)}).rg * 2.0 - 1.0; sl += (w + w2 * 0.7) * A * f; } }`).join('\n  ')}
  vec2 sv = fp * sl.x + fd * sl.y; vec3 nW = normalize(vec3(sv.x, 1.0, sv.y)), Vw = normalize(uCam - vP), Rf = reflect(-Vw, nW); Rf.y = abs(Rf.y) + 0.004; Rf = normalize(Rf); float sg = sqrt(var + 0.0006);
  float cv = max(dot(nW, Vw), 0.0), fres = 0.02 + 0.98 * pow(1.0 - cv, 5.0 * exp(-2.69 * sg)) / (1.0 + 22.7 * pow(sg, 1.5)); fres = max(fres, 0.03 + 0.1 * uOvc); /* под шторм вода не чернеет: шероховатая гладь всё равно отдаёт часть света неба */
  // небо в отражении: горизонт светлее, зенит темнее (цвета - из атмосферы), облака мягкими пятнами
  float ss = dot(normalize(Rf.xz + 1e-4), normalize(uSun.xz + 1e-4)) * 0.5 + 0.5, hl = dot(uSkyH, vec3(0.3, 0.59, 0.11));
  vec3 sky = mix(mix(uSkyH, uSkyS, ss * ss), uSkyZ, pow(min(Rf.y + sg * 0.6, 1.0), 0.5)); float cl = smoothstep(0.42, 0.78, vs(Rf.xz / (Rf.y + 0.14), 1.1) * 0.65 + vs(Rf.xz / (Rf.y + 0.14), 3.1) * 0.35);
  sky = mix(sky, vec3(hl) * 1.05, cl * 0.45); sky = mix(vec3(dot(sky, vec3(0.3, 0.59, 0.11))) * vec3(0.97, 1.0, 1.02), sky, 0.5) * 0.85; /* яркость неба здесь выше, чем у основной игры, - отражение чуть тише */
  if (Rf.y < 0.3) { /* берега и деревья в отражении: пологий луч упирается в землю (с кроной) в паре сотен метров - там отражается тёмный берег, а не небо */
    vec2 dr = normalize(Rf.xz + 1e-4); float sl2 = Rf.y / max(length(Rf.xz), 0.05), blk = 0.0;
    for (int k = 0; k < 3; k++) { float D = k == 0 ? 70.0 : (k == 1 ? 170.0 : 380.0), cr = vP.y + sl2 * D, hh = hAt(q + dr * D) + 4.0 + 8.0 * vn(q + dr * D, 1.0 / 40.0), sof = 3.0 + D * (0.012 + sg * 0.9); blk = max(blk, smoothstep(-sof, sof, hh - cr)); }
    vec3 bc = vec3(0.1, 0.105, 0.07) * hl; sky = mix(sky, bc, blk * (1.0 - smoothstep(0.18, 0.3, Rf.y)) * 0.8); }
  // толща: мутная, тёплая (у Роны - зеленовато-бурая от наносов); у берега и на мелководье просвечивает дно
  vec3 lt = vSunC * max(uSun.y, 0.0) + uAmb, tint = uSat > 0.5 ? pow(sw.rgb, vec3(2.2)) : vec3(0.05);
  float dep = 0.35 * wet + 0.03 * clamp(sd, 0.0, 70.0), vis = exp(-dep * 1.1), pt = vn(fq, 1.0 / 90.0) * 0.6 + vn(fq * vec2(1.0, 4.0), 1.0 / 30.0) * 0.4;
  vec3 body = mix(mix(vec3(0.012, 0.0165, 0.0095), vec3(0.021, 0.0235, 0.013), pt), mix(vec3(0.007, 0.0185, 0.0215), vec3(0.011, 0.024, 0.026), pt), sea); body *= mix(vec3(1.0), tint / max(dot(tint, vec3(0.3, 0.59, 0.11)), 0.01), 0.4) * lt; /* цвет воды со снимка - только оттенок: яркость как у воды основной игры */
  vec3 bed = vec3(0.1, 0.083, 0.058) * lt * (0.7 + 0.6 * vn(q + sl * 6.0, 1.0 / 1.1)); if (uSnw.w > 0.5) bed = vec3(dot(bed, vec3(0.3, 0.59, 0.11))) * vec3(0.8, 0.95, 1.12); /* зима (north): дно холодное, без тёплого песка */
  if (uSnw.w > 0.5) body = vec3(dot(body, vec3(0.3, 0.59, 0.11))) * vec3(0.8, 1.05, 1.3) * 1.7; /* зима (north): толща холодная, серо-синяя и чуть светлее - не чёрная и не зелёная */
  body = mix(body * (1.0 + 0.5 * exp(-dep * 0.35)), bed, vis);
  vec3 dif = body * (1.0 - fres), ref = sky * fres;
  // у самой кромки вода - цвета мокрого песка под ней, без отражения неба: никакой голубой каёмки у берега
  float edge = 1.0 - smoothstep(0.0, 8.0 + 5.0 * vn(q, 1.0 / 20.0), min(sd, wet * 14.0));
  if (uSnw.w > 0.5) { /* зима (north): у берега - забереги, лёд под снегом рваной кромкой вместо мокрого песка */
    float ice = 1.0 - smoothstep(0.0, 1.0, (min(sd, wet * 25.0) - 3.0 - 9.0 * vn(q, 1.0 / 35.0) - 4.0 * vn(q, 1.0 / 7.0)) / 2.0);
    vec3 sn = uSnw.rgb * pow(uSnw.rgb, vec3(1.2)), ic = mix(sn, sn * vec3(0.62, 0.72, 0.84), smoothstep(0.35, 0.8, vn(q, 1.0 / 14.0)) * 0.8) * lt * (0.85 + 0.15 * vn(q, 1.0 / 3.0)); edge = max(edge, ice); /* лёд: снег с серо-голубыми пятнами голого льда */
    dif = mix(dif, ic, edge); } else
  dif = mix(dif, vec3(0.085, 0.075, 0.055) * lt, edge);
  ref *= 1.0 - edge;
  // солнце в воде: блик дробится рябью
  vec3 hv = normalize(Vw + uSun); float nh = max(dot(nW, hv), 0.0), nn = clamp(2.0 / (var * 2.0 + 0.0009), 40.0, 1400.0), fs = 0.02 + 0.98 * pow(1.0 - max(dot(hv, Vw), 0.0), 5.0);
  float wSun = fs * (nn + 8.0) / 25.1 * pow(nh, nn) * step(0.0, uSun.y) * (1.0 - edge);
  vec3 col = dif + ref + vSunC * wSun * (uSnw.w > 0.5 ? 0.6 : 1.6); /* зима (north): блик тише - вода не глянцевая */
  gl_FragColor = vec4(col * vAT + vAL, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

// облегчённая земля (main.js: телефон, пресеты ниже «Ультра» - Mark 2026-12-07 «стабильные 60 кадров на среднем и высоком при 100% разрешении»):
// биты uLite (см. LB в шейдере); ?tlite= перекрывает
let TL0 = 0; export function setTerrainLite(b) { TL0 = b; }
export function createTerrain(W, T, { levels = 9, G = 64, s0 = 16, atmo, ringPar = false, scan = !(typeof location !== 'undefined' && /[?&]wscan=0/.test(location.search)) /* новая вода - по умолчанию (Mark 2026-12-09: «на телефонах нет красивой воды»; глянец на суше 2026-12-07 убран проверкой уровня в пикселе), ?wscan=0 - прежняя */ } = {}) { // atmo - atmoUniforms() (atmo.js): общие с небом и самолётами; scan - вода основной игры (WS_MAIN; Mark 2026-12-06 - по умолчанию и в «Авиа бое»), ?wscan=0 / scan: false - прежняя
  const group = new THREE.Group(), meshes = [], water = [], uniforms = [];
  const U = { tH: { value: T.tH }, tW: { value: T.tW }, tC: { value: T.tC }, tNrm: { value: T.tNrm }, tCC: { value: T.tCC }, tSat: { value: DUMMY() }, uSat: { value: 0 }, tSatN: { value: DUMMY() }, uSatN: { value: 0 }, tOrt: { value: DUMMY() }, uOrt: { value: new THREE.Vector4(0, 0, 0, 0) }, tOrtM: { value: DUMMY() }, uOrtN: { value: 1 }, tOrtF: { value: DUMMY() }, uOrtFf: { value: new Float32Array(64).fill(1) }, uOrtFk: { value: 1 }, uLite: { value: +(new URLSearchParams(location.search).get('tlite') ?? TL0) }, uSnw: { value: new THREE.Vector4(0, 0, 0, 0) }, uTkG: { value: 0 }, uFD: { value: +(new URLSearchParams(location.search).get('fd') || 0.25) }, uND: { value: new THREE.Vector2(...(new URLSearchParams(location.search).get('nd') || '40,160').split(',').map(Number)) }, uOrtF: { value: new THREE.Vector4(0, 0, 0, 0) }, uOrtFo: { value: new THREE.Vector2() }, uWet: { value: 0 }, uDK: { value: +(new URLSearchParams(location.search).get('dk') || (matchMedia('(pointer: coarse)').matches ? 11 : 31)) }, /* телефон: без антиповтора и без нормалей дальнего масштаба */ tNoise: { value: T.tNoise }, tCan: { value: T.tCan }, tWN: { value: DUMMY() }, uHalf: { value: W.half }, uN: { value: W.n }, uG: { value: G }, ...atmo, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 },
    tDC0: { value: DUMMY() }, tDN0: { value: DUMMY() }, tDC1: { value: DUMMY() }, tDN1: { value: DUMMY() }, uDet: { value: 0 }, uTD: { value: +(new URLSearchParams(location.search).get('tdet') ?? 1) }, uDM: { value: DET_TILES.map(() => new THREE.Vector3(0.1, 0.1, 0.1)) }, uDMf: { value: DET_TILES.map(() => new THREE.Vector3(0.1, 0.1, 0.1)) }, uTn: { value: DET_TILES.map(() => 8) }, uTf: { value: DET_TILES.map(() => 240) }, uGn: { value: DET_TILES.map(() => 1) }, uGf: { value: DET_TILES.map(() => 1) }, uKn: { value: DET_TILES.map(() => 1) }, uKf: { value: DET_TILES.map(() => 1) } };
  const geos = [ringGeo(G, false), ringGeo(G, true)];
  for (let l = 0; l < levels; l++) {
    const u = { ...U, uCenter: { value: new THREE.Vector2() }, uS: { value: s0 * 2 ** l }, uFine: { value: new THREE.Vector3() } }; uniforms.push(u);
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: `${COMMON(W)}
uniform vec3 uCam; varying vec3 vP; varying float vMorph; varying vec3 vAT, vAL, vSunC;
${ATMO_GLSL}
${CLOUD_GLSL}
void main() { float mo; vec2 p = ringXZ(position, mo); vMorph = mo; vP = vec3(p.x, textureLod(tH, wuv(p), max(0.0, log2(uS * (1.0 + mo) * (uN - 1.0) / (2.0 * uHalf)))).r, p.y); /* высота, сглаженная под шаг кольца (у края - под шаг следующего) */ atmoVert(vP, uCam, vAT, vAL); vSunC = sunAt(vP.y) * (1.0 - cloudShadow(vP, uSun)); /* тени облаков - по вершинам (облака крупные, края мягкие) */ gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
      fragmentShader: `${COMMON(W)}
uniform vec3 uCam; varying vec3 vP; varying float vMorph; varying vec3 vAT, vAL, vSunC;
${ATMO_GLSL}
uniform float uTkG; /* north: 1 - под живыми деревьями земля цветом снимка (как вдали), 0 - снег */ uniform vec4 uSnw; /* зимний снимок (north-render.js): rgb - цвет снега, w - вкл. */
uniform sampler2D tDC0, tDN0, tDC1, tDN1, tSat, tSatN, tOrt, tOrtM, tOrtF; uniform vec4 uOrtFf[16]; uniform float uOrtFk; uniform float uDet, uSat, uDK, uWet, uSatN, uOrtN, uLite, uTD;
#define LB(b) (mod(floor(uLite / b), 2.0) > 0.5) /* uLite (?tlite=): части земли выключаются для замера на телефоне - 1 Катмулл-Ром снимка, 2 клетки классов, 4 фактура, 16 проверка воды, 32 фото 0,25 м, 64 аэрофото участка, 128 шум для классов и фактуры (на реальной земле цвет - снимок) */
 uniform vec4 uOrt, uOrtF; uniform vec2 uOrtFo; uniform float uFD; uniform vec2 uND; /* uWet - земля мокрая от дождя (0…1, stand.js); uDK биты: 1 вблизи, 2 с высоты, 4 антиповтор, 8 нормали вблизи, 16 нормали с высоты */ /* uDK - отладка цены деталей (?dk=): 1 вблизи, 2 с высоты, 4 антиповтор, 8 нормали */ uniform vec3 uDM[16], uDMf[16]; uniform float uTn[16], uTf[16], uGn[16], uGf[16], uKn[16], uKf[16];
// клетка атласа: плитка - 7/8 клетки, поля по 1/16 (как city-render.js atUV); след выборки не больше половины поля - соседняя клетка не просвечивает
// выборка Катмулла-Рома (5 линейных выборок): вблизи, где тексель снимка крупнее пикселя, - резче линейной (границы полей и лесополос не «мыло»)
vec3 crS(sampler2D t, vec2 uv, float n) {
  vec2 sp = uv * n, tp = floor(sp - 0.5) + 0.5, f = sp - tp;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, c12 = (tp + w2 / w12) / n, c0 = (tp - 1.0) / n, c3 = (tp + 2.0) / n;
  vec3 r = textureLod(t, vec2(c12.x, c0.y), 0.0).rgb * w12.x * w0.y + textureLod(t, vec2(c0.x, c12.y), 0.0).rgb * w0.x * w12.y + textureLod(t, c12, 0.0).rgb * w12.x * w12.y
    + textureLod(t, vec2(c3.x, c12.y), 0.0).rgb * w3.x * w12.y + textureLod(t, vec2(c12.x, c3.y), 0.0).rgb * w12.x * w3.y;
  return max(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), vec3(0.0));
}
vec2 atUV(float s, vec2 p, float T) { return (vec2(mod(s, 4.0), floor(s * 0.25 + 0.01)) + 0.0625 + fract(p / T) * 0.875) * 0.25; }
vec2 gc(vec2 g) { float l = length(g); return l > 0.0078 ? g * (0.0078 / l) : g; }
// плитка id в трёх масштабах (9, 55, 330 м): каждый включается, только когда виден без ряби (след выборки мал), и гасится вдали; мельче - сильнее.
// r - цвет относительно среднего плитки (оттенок и яркость поверх цвета класса), nd - наклон нормали из карты нормалей
void det(int id, vec2 p, vec2 gx, vec2 gy, float dw, out vec3 r, out vec2 nd) {
  r = vec3(1.0); nd = vec2(0.0); float fine = 0.0; float s = float(id);
  for (int k = 0; k < 3; k++) {
    float T = k == 0 ? uTn[id] : (k == 1 ? uTf[id] : uTf[id] * 5.3), q = 0.21875 / T;
    vec2 pp = k == 2 ? mat2(0.6, -0.8, 0.8, 0.6) * p : p; vec2 g1 = (k == 2 ? mat2(0.6, -0.8, 0.8, 0.6) * gx : gx) * q, g2 = (k == 2 ? mat2(0.6, -0.8, 0.8, 0.6) * gy : gy) * q;
    float nk = 1.0 - smoothstep(0.0018, 0.0078, max(length(g1), length(g2)));
    float w = dw * nk * (k == 0 ? 1.0 : (k == 1 ? 0.9 : 0.45)) * (1.0 - 0.5 * fine); fine = max(fine, nk);
    if (w < 0.01 || mod(floor(uDK / (k == 0 ? 1.0 : k == 1 ? 2.0 : 4.0)), 2.0) < 0.5) continue;
    vec3 m = max(k == 0 ? uDM[id] : uDMf[id], vec3(0.004));
    vec2 uv = atUV(s, pp + vec2(37.0, 91.0) * float(k) * T, T); vec4 c; vec2 nn = vec2(0.5);
    bool wn0 = mod(floor(uDK / 8.0), 2.0) > 0.5, wn1 = uDK >= 15.5; if (k == 0) { c = textureGrad(tDC0, uv, gc(g1), gc(g2)); if (wn0) nn = textureGrad(tDN0, uv, gc(g1), gc(g2)).rg; }
    else { c = textureGrad(tDC1, uv, gc(g1), gc(g2)); if (k == 1 && wn1) nn = textureGrad(tDN1, uv, gc(g1), gc(g2)).rg; }
    if (k == 2) nn = vec2(0.5);
    float ct = k == 0 ? 1.0 : (k == 1 ? 0.85 : 0.5);
    vec3 rr = c.rgb * c.rgb / m; float L = (rr.r + rr.g + rr.b) / 3.0; /* сканы разные: рисунок яркости - к общему контрасту (g), цветовой разброс - приглушён у пёстрых (k) */
    rr = max(1.0 + (L - 1.0) * (k == 0 ? uGn[id] : uGf[id]), 0.05) * (1.0 + (rr / max(L, 1e-3) - 1.0) * (k == 0 ? uKn[id] : uKf[id]));
    r *= mix(vec3(1.0), pow(clamp(rr, 0.3, 2.2), vec3(ct)), w); nd += (nn * 2.0 - 1.0) * w * 0.8 * ct;
  }
}
// зима (north): плитка на склоне - с трёх сторон (сверху и сбоку по x и z), вес по нормали: на крутизне фактура не тянется полосами вдоль склона
void detN(int id, vec2 p, vec3 P, vec3 N, vec2 gx, vec2 gy, vec3 g3x, vec3 g3y, float dw, out vec3 r, out vec2 nd) {
  vec3 w = pow(abs(N), vec3(6.0)); w *= step(0.02, w / (w.x + w.y + w.z)); w /= max(w.x + w.y + w.z, 1e-4);
  r = vec3(0.0); nd = vec2(0.0); vec3 rr; vec2 nn;
  if (w.y > 0.0) { det(id, p, gx, gy, dw, rr, nn); r += rr * w.y; nd += nn * w.y; }
  if (w.x > 0.0) { det(id, P.zy + vec2(17.0, 0.0), g3x.zy, g3y.zy, dw, rr, nn); r += rr * w.x; nd += vec2(0.0, nn.x) * w.x; }
  if (w.z > 0.0) { det(id, P.xy + vec2(0.0, 29.0), g3x.xy, g3y.xy, dw, rr, nn); r += rr * w.z; nd += vec2(nn.x, 0.0) * w.z; }
}
// класс покрытия → плитка (поля: трава / сухая трава / пашня лоскутами)
// класс покрытия → две плитки и доля второй: смена плитки внутри класса - плавной полосой по шуму, без шва
void detPick(float c, float fl, float so, float fs, float fs2, out int a, out int b, out float t) {
  a = 0; b = 0; t = 0.0;
  if (c > 8.5) { /* реальная местность: 9 застройка, 10 кустарник (гарига), 11 поле */
    if (c < 9.5) { a = 10; b = 10; }
    else if (c < 10.5) { float t1 = smoothstep(0.55, 0.61, fs); if (t1 < 0.5) { a = 7; b = 14; t = t1; } else { a = 14; b = 7; t = 1.0 - t1; } }
    else { float t1 = fs < 0.5 ? smoothstep(0.42, 0.5, fs) : smoothstep(0.5, 0.58, fs); int lo = fs < 0.5 ? 1 : 3, hi = fs < 0.5 ? 3 : 4; if (t1 < 0.5) { a = lo; b = hi; t = t1; } else { a = hi; b = lo; t = 1.0 - t1; } } /* две плитки - только на узких границах (дважды читать атласы дорого) */
    return; }
  if (uSat > 0.5 && c > 2.5 && c < 3.5) { a = 0; b = 0; return; } /* луг - одна плитка, без придуманных полей (цвет и пятна даёт снимок) */
  if (c < 1.5) { a = 11; b = 10; t = smoothstep(0.57, 0.67, fs); }
  else if (c < 2.5) { a = 9; b = 9; }
  else if (c < 3.5) {
    int fi = fs < 0.52 ? 1 : 3, fj = fs < 0.52 ? 3 : 4; float ft = fs < 0.52 ? smoothstep(0.38, 0.46, fs) : smoothstep(0.58, 0.66, fs);
    float tf = smoothstep(0.47, 0.53, fl), ts = smoothstep(0.68, 0.76, so);
    if (tf > 0.01 && tf < 0.99) { a = 0; b = fi; t = tf; } /* край поля */
    else if (tf >= 0.99) { a = fi; b = fj; t = ft; } /* внутри поля - смена культуры */
    if (ts > 0.01) { a = t < 0.5 ? a : b; b = 2; t = ts; } /* пашня по пятнам - поверх */
  }
  else if (c < 4.5) { a = 5; b = 6; t = smoothstep(0.5, 0.6, fs2); }
  else if (c < 5.5) { a = 14; b = 14; }
  else if (c < 6.5) { a = 15; b = 15; }
  else if (c < 7.5) { a = 8; b = 8; }
}
// фото 0,25 м (вид от ЗРК): тип поверхности по цвету фото (sRGB, размыто до 2 м) → плитки: трава / подлесок, пашня / стерня, гравий / асфальт.
// Цвет даёт само фото, плитка - фактуру; ту же разметку повторяет cover.js (объёмный покров)
void photoPick(vec3 c, out int a, out int b, out float t) {
  float L = dot(c, vec3(0.3, 0.59, 0.11)), mx = max(c.r, max(c.g, c.b)), sat = (mx - min(c.r, min(c.g, c.b))) / max(mx, 0.02);
  float gr = smoothstep(-0.02, 0.01, c.g - c.r), ne = 1.0 - smoothstep(0.06, 0.11, sat); /* пороги - по замеру фото у Бартеласа (цвет подогнан под Sentinel - приглушённый) */
  if (gr > 0.5) { a = 0; b = 7; t = 1.0 - smoothstep(0.13, 0.2, L); } /* зелень: луг, в тени и под деревьями - подлесок */
  else if (ne > 0.5) { a = 14; b = 10; t = smoothstep(0.33, 0.48, L); } /* серое: тёмное - асфальт (плотная скала), светлое - гравий */
  else { a = 2; b = 3; t = smoothstep(0.3, 0.44, L); } /* бежевое и бурое: тёмное - пашня, светлое - стерня и сухая трава */
}
// шум: ячейка в метрах → координата текстуры шума (32 ячейки на плитку)
vec4 nz(vec2 p, float cell) { return texture(tNoise, p / (cell * 32.0)); }
vec3 coverCol(float c, float n, float fld) {
  if (c < 1.5) return mix(vec3(0.42, 0.38, 0.3), vec3(0.34, 0.32, 0.27), n); // дно и мокрый берег (цвет воды даёт сама вода)
  if (c < 2.5) return mix(vec3(0.62, 0.57, 0.44), vec3(0.52, 0.5, 0.42), n);
  if (c < 3.5) return mix(vec3(0.42, 0.48, 0.24), vec3(0.55, 0.52, 0.3), fld) * (0.85 + 0.3 * n); // поля - лоскутами
  if (c < 4.5) return mix(vec3(0.16, 0.24, 0.12), vec3(0.22, 0.3, 0.15), n);
  if (c < 5.5) return mix(vec3(0.27, 0.25, 0.22), vec3(0.38, 0.35, 0.31), n);
  if (c < 6.5) return vec3(0.86, 0.88, 0.92) * (0.93 + 0.07 * n);
  if (c < 7.5) return mix(vec3(0.3, 0.34, 0.2), vec3(0.2, 0.26, 0.2), n);
  return mix(vec3(0.42, 0.48, 0.24), vec3(0.55, 0.52, 0.3), fld * 0.6) * (0.85 + 0.3 * n); /* аэродром - трава как у полей вокруг (без прямоугольника), покрытия рисует airbase.js */
}
void main() {
  vec2 p = vP.xz;
  // под водой (глубже 3 м) землю закрывает вода, а дно на мелководье она рисует сама: здесь - сразу простой цвет, без деталей
  // (вода с отбросом по кромке не даёт видеокарте iPhone отбросить закрытое дно заранее - иначе море считалось дважды)
  vec2 sqL = (p + uHalf) / (2.0 * uHalf); sqL = 1.0 - abs(mod(sqL, 2.0) - 1.0); bool landMask = LB(16.0) || uSat > 0.5 && textureLod(tSat, sqL, 0.0).a < 0.4875; /* береговая карта: здесь суша - не «глубина», даже если рельеф ниже воды */
  if (!landMask && textureLod(tW, wuv(p), 0.0).r - hAt(p) > 3.0) { /* по точной высоте, как вода решает «суша/вода» (сглаженная высота дальних колец у берега ниже - давала тёмные треугольники) */ vec2 sq0 = (p + uHalf) / (2.0 * uHalf); sq0 = 1.0 - abs(mod(sq0, 2.0) - 1.0); vec3 vv = normalize(uCam - vP); float frd = 0.02 + 0.98 * pow(1.0 - max(vv.y, 0.0), 5.0); vec3 ltd = vSunC * max(uSun.y, 0.0) + uAmb; vec3 dc = mix(uSat > 0.5 ? pow(textureLod(tSat, sq0, 2.0).rgb, vec3(2.2)) * ltd * 0.85 : (vec3(0.011, 0.09, 0.068) + vec3(0.002, 0.004, 0.006)) * ltd, mix(mix(uSkyH, uSkyS, (dot(normalize(-vv.xz + 1e-4), normalize(uSun.xz + 1e-4)) * 0.5 + 0.5) * (dot(normalize(-vv.xz + 1e-4), normalize(uSun.xz + 1e-4)) * 0.5 + 0.5)), uSkyZ, pow(max(vv.y, 0.0), 0.5)), max(frd, 0.09)); /* небо в отражении - как у воды (ровная гладь: отражённый луч - по углу взгляда, сторона солнца); прежнее «среднее небо» темнее горизонта - вдали над морем были тёмные чёрточки */ /* как вода: со снимка */ gl_FragColor = vec4(dc * vAT + vAL, 1.0); /* тон и sRGB - как у остального кадра: без них выход раньше времени давал тёмные чёрточки у кромки и горизонта */
    #include <tonemapping_fragment>
    #include <encodings_fragment>
    return; } /* щель у кромки воды на дальних кольцах (сетка воды там не дотягивает): как сама вода издали - толща + отражение неба по углу */ /* глубже 3 м - цвет глубокой воды (там, где край воды вдали не закрыл пиксель) */
  vec2 tn = texture(tNrm, wuv(p)).rg * 2.0 - 1.0; vec3 nrm = vec3(tn.x, sqrt(max(0.0, 1.0 - dot(tn, tn))), tn.y);
  vec2 gx = dFdx(p), gy = dFdy(p); vec3 g3x = dFdx(vP), g3y = dFdy(vP); // производные - до любых ветвлений
  // вдали (клетка карты меньше ~1,5 пикселя) - цвет из карты дальнего цвета с уменьшенными копиями: без ряби границ; вблизи - 4 клетки классов
  float kFar = smoothstep(0.8, 1.8, max(length(gx), length(gy)) * (uN - 1.0) / (2.0 * uHalf));
  vec4 A = nz(p, 90.0), B = LB(128.0) ? vec4(0.5) : nz(p, 23.0); float n11 = LB(128.0) ? 0.5 : nz(p, 11.0).r, soR = LB(128.0) ? 0.5 : nz(p, 410.0).g; vec3 farC = uSat > 0.5 ? vec3(0.0) : texture(tCC, wuv(p)).rgb; /* реальная земля: цвет - снимок, выборка не нужна (ветвь по uniform - производные целы) */ vec2 sq = (p + uHalf) / (2.0 * uHalf); sq = 1.0 - abs(mod(sq, 2.0) - 1.0); vec4 satA = texture(tSat, sq); vec3 sat = satA.rgb; { vec2 sqN = p / (2.0 * max(uSatN, 1.0)) + 0.5; vec3 satN = texture(tSatN, sqN).rgb; float kN = step(0.5, uSatN) * (1.0 - smoothstep(0.9, 0.985, max(abs(sqN.x - 0.5), abs(sqN.y - 0.5)) * 2.0)); float nT = float(textureSize(tSatN, 0).x), pxT = max(length(dFdx(p)), length(dFdy(p))) * nT / (2.0 * max(uSatN, 1.0)), kCR = (1.0 - smoothstep(0.35, 0.8, pxT)) * step(0.01, kN); if (kCR > 0.0 && !LB(1.0)) satN = mix(satN, crS(tSatN, sqN, nT), kCR); sat = mix(sat, satN, kN); }
  float kOrt = 0.0; if (uOrt.w > 0.5 && !LB(64.0)) { vec2 qo = (p - uOrt.yz) / uOrt.x; kOrt = smoothstep(0.35, 0.95, texture(tOrtM, (p - uOrt.yz) / uOrtN).r); if (kOrt > 0.0) sat = mix(sat, texture(tOrt, qo).rgb, kOrt); } /* аэрофото участка */ float kF = 0.0; vec3 oFb = vec3(0.0); if (!LB(32.0)) { vec2 qf = p - uOrtF.yz; vec4 oF = texture(tOrtF, qf / max(uOrtF.x, 1.0) + uOrtFo); oFb = LB(4.0) ? vec3(0.0) : textureLod(tOrtF, qf / max(uOrtF.x, 1.0) + uOrtFo, 3.0).rgb; /* нужен только плиткам вблизи - на облегчённой земле их нет */ /* 2 м/пикс. - тип поверхности для плиток вблизи (photoPick) */ /* кольцо тороидальное: плитка i - в ячейке i mod K, uOrtFo - ячейка угла окна */ if (uOrtF.w > 0.5) { vec2 e = min(qf, uOrtF.x - qf); kF = smoothstep(0.35, 0.95, oF.a) * smoothstep(0.0, 24.0, min(e.x, e.y)); { vec2 fu = fract(qf / uOrtF.x + uOrtFo); int ci = int(floor(fu.y * uOrtFk)) * int(uOrtFk + 0.5) + int(floor(fu.x * uOrtFk)); ci = clamp(ci, 0, 63); kF *= uOrtFf[ci / 4][ci - (ci / 4) * 4]; } /* uOrtFf - проявление пришедшей плитки по ячейкам кольца (ortho-ring.js) */ sat = mix(sat, oF.rgb, kF); kOrt = max(kOrt, kF); } } /* ближний слой 0,25 м (вид от ЗРК): альфа кольца - плитка на месте, край окна - плавно */ /* ближний цвет 10 м в зоне боя */ float sdw = (satA.a - 0.5) * 240.0; /* альфа - расстояние до берега по WorldCover 10 м (м, вода +) */ float dens = uSat > 0.5 ? 0.5 : texture(tNoise, p / 4800.0).r; // все неявные выборки - до ветвлений
  vec4 F310 = LB(128.0) ? vec4(0.5) : nz(p, 310.0); float n = A.r * 0.6 + B.g * 0.4, fld = step(0.5, F310.b), fs = F310.a, fs2 = LB(128.0) ? 0.5 : nz(p, 530.0).r;
  vec3 col; float c, dw = 1.0, airM = 0.0;
  if (kFar < 0.999 && !(LB(2.0) && uSat > 0.5)) {
    // покрытие: 4 соседние клетки, смешанные с неровной кромкой (шум сдвигает границу) - без квадратов 62 м
    vec2 tc = wuv(p) * uN - 0.5, b = (floor(tc) + 0.5) / uN, f = fract(tc), o = vec2(1.0 / uN, 0.0);
    float wob = (A.a - 0.5) * 0.9 + (n11 - 0.5) * 0.35;
    f = smoothstep(0.22, 0.78, clamp(f + wob, 0.0, 1.0));
    float c00 = textureLod(tC, b, 0.0).r * 255.0, c10 = textureLod(tC, b + o.xy, 0.0).r * 255.0, c01 = textureLod(tC, b + o.yx, 0.0).r * 255.0, c11 = textureLod(tC, b + o.xx, 0.0).r * 255.0;
    col = uSat > 0.5 ? vec3(0.0) /* реальная земля: цвет даст снимок ниже - классы нужны только для c, dw, airM (iPhone: −1…2 к/с) */ : mix(mix(coverCol(c00, n, fld), coverCol(c10, n, fld), f.x), mix(coverCol(c01, n, fld), coverCol(c11, n, fld), f.x), f.y);
    c = mix(mix(c00, c10, step(0.5, f.x)), mix(c01, c11, step(0.5, f.x)), step(0.5, f.y));
    { vec4 am = step(7.5, vec4(c00, c10, c01, c11)) * step(vec4(c00, c10, c01, c11), vec4(8.5)); airM = mix(mix(am.x, am.y, f.x), mix(am.z, am.w, f.x), f.y); } /* площадка аэродрома - плавной маской */
    // у границы разных классов фактура гаснет (цвет смешан плавно, а плитка сменилась бы скачком)
    if (c00 != c10 || c00 != c01 || c00 != c11) dw = smoothstep(0.08, 0.42, min(abs(f.x - 0.5), abs(f.y - 0.5)));
    if (kFar > 0.001) col = mix(col, farC * (0.9 + 0.2 * n), kFar);
  } else { col = farC * (0.9 + 0.2 * n); c = textureLod(tC, wuv(p), 0.0).r * 255.0; }
  if (uSat > 0.5) col = airM > 0.0 ? mix(sat, mix(textureLod(tSat, sq, 3.5).rgb, vec3(0.47, 0.45, 0.31), 0.45) * (0.82 + 0.36 * n) * (0.92 + 0.16 * n11), airM * 0.85) : sat; /* вне аэродрома - без лишней выборки */ /* на аэродроме - стриженая трава в тон местности, а не снимок (на нём проступала настоящая база) */ /* реальная местность: цвет со спутника (поля, леса, города - как есть), классы - только для плиток вблизи */
  vec3 tdN = vec3(0.0); if (uSat > 0.5 && uTD > 0.0) { /* реальная земля вдали (Mark 2026-12-11: «пластиково», земля на 1-3 км размазана): снимок 47 м/пикс. растянут - фактура из того же шума,
    что уже прочитан выше (90 / 23 / 11 м, на телефоне - только 90 м): пятна яркости и мелкий рельеф в свете солнца. Гаснет там, где есть аэрофото (оно чёткое само), и на воде; ?tdet=0 - выкл. */
    float kd = uTD * (1.0 - 0.75 * kOrt) * (1.0 - kF) * (1.0 - 0.6 * uSnw.w) * mix(0.45, 1.0, kFar), dN = (A.r - 0.5) * 0.55 + (B.g - 0.5) * 0.4 + (n11 - 0.5) * 0.3;
    col *= 1.0 + dN * 0.34 * kd; col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 1.0 + (A.g - 0.5) * 0.22 * kd); /* яркость ±15 %, насыщенность пятнами - поле, луг, кустарник */
    tdN = vec3(A.b - 0.5 + (B.r - 0.5) * 0.7, 0.0, A.a - 0.5 + (B.b - 0.5) * 0.7) * 0.5 * kd; }
  float nL = 1.0, tkN = 0.0; if (uSnw.w > 0.5) { /* зимний снимок (?map=north, tools/north/snow.py): снег - своим цветом, как у зимней карты (на снимке он светлее и теплее). Вблизи доля снега - по снимку 2 м, размытому до ~8 м, с порогом по шуму трёх масштабов: проталины, кусты и камни - мягкими рваными пятнами, а не квадратами пикселей (у фото 0,25 м - как есть). Под живыми деревьями (forest.js, до ~1,4 км) кроны снимка (тот же признак, что у treeK) - снег: кроны дают сами деревья */
    vec3 cB = col; if (kOrt > 0.0) cB = mix(cB, texture(tOrt, (p - uOrt.yz) / uOrt.x, 2.0).rgb, kOrt * (1.0 - kF));
    float L = dot(col, vec3(0.3, 0.59, 0.11)), s0 = smoothstep(0.42, 0.82, L), sB = smoothstep(0.42, 0.82, dot(cB, vec3(0.3, 0.59, 0.11))), dC = distance(vP, uCam);
    float nr = (1.0 - smoothstep(300.0, 1400.0, dC)) * (1.0 - kF), e = (nz(p, 1.3).r - 0.5) * 0.5 + (nz(p, 5.0).g - 0.5) * 0.5 + (nz(p, 17.0).b - 0.5) * 0.4;
    float s = s0; /* доля снега - по снимку как есть (Mark: «неестественно» - пороги по шуму рисовали пятна с серой каймой) */
    vec3 bru = mix(vec3(0.22, 0.22, 0.2), vec3(0.34, 0.33, 0.3), nz(p, 4.0).g); /* под снегом снимка, где порог открыл землю: кусты, камни */
    vec3 g = mix(col, bru, s0);
    vec3 cl = pow(col, vec3(2.2)), cb = pow(cB, vec3(2.2)); float gT = cl.g / max(1e-3, 0.5 * (cl.r + cl.b)), gB = cb.g / max(1e-3, 0.5 * (cb.r + cb.b));
    float tk = max((1.0 - smoothstep(0.07, 0.13, dot(cl, vec3(0.3, 0.59, 0.11)))) * smoothstep(1.04, 1.15, gT), (1.0 - smoothstep(0.12, 0.3, dot(cb, vec3(0.3, 0.59, 0.11)))) * smoothstep(1.0, 1.08, gB)); /* крона - и в размытом снимке (кроны с крапинами снега) */
    tk *= (1.0 - smoothstep(1100.0, 1450.0, dC)) * step(sdw, -2.0);
    vec3 snC = uSnw.rgb * (0.94 + 0.12 * n) * mix(1.0, clamp(L / 0.8, 0.62, 1.08), 0.85); /* снег со светотенью снимка: межи, колеи, тени домов и деревьев, рельеф - не ровная заливка */
    tkN = tk; nL = min(L, dot(cB, vec3(0.3, 0.59, 0.11)) + 0.08); col = mix(mix(g, snC, s), mix(snC * mix(0.82, 0.92, nz(p, 3.0).r), col, uTkG), tk);
    { float shd = (1.0 - smoothstep(0.28, 0.55, L)) * smoothstep(0.98, 1.12, cl.b / max(cl.r, 1e-3)) * (1.0 - tk) * (1.0 - smoothstep(250.0, 700.0, dC)); col = mix(col, snC * mix(0.68, 0.78, nz(p, 6.0).g), shd * 0.85); nL = mix(nL, 0.75, shd); } } /* тени деревьев, запечённые в аэрофото (синеватые, на снегу): вблизи - мягкая тень снега, а не тёмное пятно (3D-деревья вблизи стоят по-своему) */
  float sl = 1.0 - nrm.y, wr = smoothstep(0.35, 0.6, sl) * step(0.5, c) * (1.0 - step(5.5, c) * step(c, 6.5)) * step(c, 8.5);
  if (uSat < 0.5) col = mix(col, vec3(0.36, 0.33, 0.29) * (0.85 + 0.3 * B.b), wr); // крутые склоны - скалой
  float fcls = step(3.5, c) * (1.0 - step(4.5, c)), clr = fcls * (1.0 - smoothstep(0.25, 0.31, dens + (n11 - 0.5) * 0.06)) * (1.0 - uSat); // поляны в лесу - тот же шум, что у живых деревьев (forest.js), край неровный
  col = mix(col, mix(vec3(0.36, 0.42, 0.21), vec3(0.3, 0.36, 0.2), n) * (0.85 + 0.3 * n11), clr);
  col = pow(col, vec3(2.2)); // палитра задана в цветах экрана, свет считается линейно
  { // лес дальше живых деревьев (forest.js, ~2 км): рисунок крон из шума - пятна размером с крону (7 и 3 м), гаснет, когда ячейка мельче пикселя
    float fw = (1.0 - step(4.5, c)) * step(3.5, c) * (1.0 - uSat), cv = 1.0 - smoothstep(1.5, 4.0, max(length(gx), length(gy)) / 3.0);
    fw *= 1.0 - 0.45 * (1.0 - smoothstep(1250.0, 1500.0, distance(vP, uCam))); /* под живыми деревьями (forest.js, до 1,5 км) земля в тени крон */ col *= mix(1.0, 0.7, step(3.5, c) * (1.0 - step(4.5, c)) * (1.0 - smoothstep(1250.0, 1500.0, distance(vP, uCam))) * (1.0 - uSat)); /* со спутника лес уже тёмный - без затемнения по клеткам */
    fw *= 1.0 - clr;
    if (fw * cv > 0.01) { /* полог: купола крон (tCan), свет и тень - разница высоты купола к солнцу (сдвиг ~2 м): объём без геометрии */
      float kc = 1.0 / 256.0; vec2 so = normalize(uSun.xz + vec2(1e-4)) * 2.0;
      vec2 ch = textureGrad(tCan, p * kc, gx * kc, gy * kc).rg; float cs = textureGrad(tCan, (p + so) * kc, gx * kc, gy * kc).r;
      float lit = clamp(0.85 + (ch.x - cs) * 2.2 / max(uSun.y + 0.25, 0.3), 0.35, 1.45); /* сторона к солнцу светлее, от солнца и просветы - в тени */
      col *= mix(1.0, mix(0.75, (0.35 + 0.8 * ch.x) * (0.8 + 0.4 * ch.y) * lit, 0.45), fw * cv); } /* за 1,5 км - приглушённо: только намёк на кроны */
  }
  if (uDet > 0.5 && kFar < 0.999 && !LB(4.0)) { // детальные текстуры (класс + скала на крутизне); вдали их уже не видно
    vec3 r; vec2 nd;
    if (uSnw.w > 0.5) { /* зима (north): вблизи - снег, где снимок светлый, и скала / осыпь, где тёмный (на крутизне - охотнее); плитки с трёх сторон, рельеф нормалей сильнее */
      detN(15, p, vP, nrm, gx, gy, g3x, g3y, dw, r, nd); float sl0 = 1.0 - nrm.y, rk = (1.0 - smoothstep(0.4, 0.66, nL)) * (0.45 + 0.55 * smoothstep(0.15, 0.4, sl0)) * (1.0 - tkN);
      if (rk > 0.01) { vec3 r2; vec2 n2; detN(sl0 > 0.25 ? 14 : 10, p, vP, nrm, gx, gy, g3x, g3y, 1.0, r2, n2); r = mix(r, r2, rk); nd = mix(nd, n2, rk); } nd *= 1.5; }
    else if (wr < 0.99) { int ia, ib; float tb; detPick(c, F310.b, soR, fs, fs2, ia, ib, tb); if (kF > 0.5) photoPick(oFb, ia, ib, tb); det(ia, p, gx, gy, dw, r, nd); if (tb > 0.01 && ib != ia) { vec3 rb; vec2 nb; det(ib, p, gx, gy, dw, rb, nb); r = mix(r, rb, tb); nd = mix(nd, nb, tb); } } else { r = vec3(1.0); nd = vec2(0.0); }
    if (wr > 0.01 && uSnw.w < 0.5) { vec3 r2; vec2 n2; det(12, p, gx, gy, 1.0, r2, n2); r = mix(r, r2, wr); nd = mix(nd, n2, wr); }
    if (uSatN > 0.5) r = mix(vec3(1.0), mix(vec3(dot(r, vec3(0.3, 0.59, 0.11))), r, 0.2), 1.0 - (mix(0.6, 0.2, uSnw.w) * kOrt + uFD * kF) * smoothstep(uND.x, uND.y, distance(vP, uCam))); /* uFD - доля фактуры плитки, которую гасит фото 0,25 м (?fd=); uND - у камеры (до uND.x м) фактура в полную силу, к uND.y - как дальше (?nd=): фото у ног размыто при любом разрешении, чёткость даёт фактура */ /* реальная местность: плитка даёт фактуру (яркость), оттенок - снимок (у гальки и скал свой цвет давал розовые точки и белёсые разводы) */
    col *= mix(r, vec3(1.0), kFar); nrm = normalize(nrm + vec3(nd.x, 0.0, nd.y) * (1.0 - kFar));
  }
  float pud = 0.0; vec3 vv = vec3(0.0);
  if (uWet > 0.01 && kFar < 0.999) { /* дождь: грунт и трава темнеют (вода в порах), на ровном и в низинах - лужи с отражением неба */
    float soak = uWet * (1.0 - step(0.5, c)) * 0.0 + uWet * step(0.5, c) * (1.0 - step(5.5, c) * step(c, 6.5));
    col *= mix(1.0, 0.58, soak * (1.0 - wr * 0.5));
    float pn = n11 * 0.65 + B.g * 0.35; pud = uWet * smoothstep(0.72, 0.78, pn + (nrm.y - 0.99) * 8.0 - B.b * 0.15) * step(0.5, c) * (1.0 - step(3.5, c) * step(c, 4.5) * 0.7) * (1.0 - kFar);
    col *= 1.0 - 0.45 * pud; nrm = normalize(mix(nrm, vec3(0.0, 1.0, 0.0), pud)); vv = normalize(uCam - vP);
  }
  nrm = normalize(nrm + tdN * (1.0 - kFar * 0.3));
  float wsh = uSat * smoothstep(-6.0, 6.0, sdw); if (wsh > 0.001) { nrm = normalize(mix(nrm, vec3(0.0, 1.0, 0.0), wsh)); vv = normalize(uCam - vP); } /* по береговой карте здесь вода, а рельеф чуть выше уровня - выглядит как вода (цвет снимка + отражение неба) */
  float dif = max(dot(nrm, uSun), 0.0), sky = 0.6 + 0.4 * nrm.y; // свет неба: склон видит меньше неба
  vec3 lit = col * (vSunC * dif + uAmb * sky);
  if (pud > 0.001) { float fr = 0.02 + 0.98 * pow(1.0 - max(dot(vv, vec3(0.0, 1.0, 0.0)), 0.0), 5.0); lit += mix(uSkyH, uSkyZ, 0.3) * fr * pud * 0.7 + vec3(uFlash) * fr * pud * 0.5; } /* лужа: отражение неба по углу взгляда, вспышка молнии */ // солнце на высоте точки: на закате вершины в зареве, долины в тени красноты
  if (wsh > 0.001 && uSnw.w > 0.5) lit = mix(lit, mix(pow(uSnw.rgb, vec3(2.2)), pow(uSnw.rgb, vec3(2.2)) * vec3(0.62, 0.72, 0.84), smoothstep(0.35, 0.8, nz(p, 14.0).g) * 0.8) * (vSunC * max(uSun.y, 0.0) + uAmb) * (0.85 + 0.15 * n), wsh); /* зима (north): по береговой карте вода, а рельеф выше уровня - забереги (лёд под снегом, как у воды), не тёмная глянцевая полоса */
  else if (wsh > 0.001) { float frw = max(0.09, 0.02 + 0.98 * pow(1.0 - max(vv.y, 0.0), 5.0)); vec3 ltw = vSunC * max(uSun.y, 0.0) + uAmb; lit = mix(lit, mix(col * ltw * 0.85, mix(uSkyH, uSkyZ, 0.35), frw), wsh); } /* по береговой карте - вода: как поверхность воды (цвет снимка + отражение неба) */
  gl_FragColor = vec4(lit * vAT + vAL, 1.0); // даль - по вершинам (atmoVert)
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
    if (ringPar) { const own = l % 2 ? 16 : 1, prev = l % 2 ? 1 : 16; stencil(m, own); m.stencilRef = own | prev; m.stencilFuncMask = prev; } else stencil(m, 1); /* ringPar (north): кольцо не рисует там, где уже нарисовало более мелкое (бит соседнего), а внутри себя - по глубине. С одним битом на все кольца дальний треугольник кольца, нарисованный раньше, запрещал ближний гребень того же кольца: с земли (ПВО) за гребнем «висели» площадки, дома и лес, глядя на север и запад */
    const mesh = new THREE.Mesh(geos[l ? 1 : 0], m); mesh.frustumCulled = false; mesh.renderOrder = l; group.add(mesh); meshes.push(mesh);
    const wm = new THREE.ShaderMaterial({ uniforms: u, transparent: false, vertexShader: `${COMMON(W)}
uniform vec3 uCam; varying vec3 vP; varying float vWet, vDry; varying vec3 vAT, vAL, vSunC;
${ATMO_GLSL}
${CLOUD_GLSL}
void main() { float mo; vec2 p = ringXZ(position, mo); float w = wAt(p), h = hAt(p); vWet = w - h; vDry = w > -500.0 ? 0.0 : 1.0; vP = vec3(p.x, w > -500.0 ? w : h - 2.0, p.y); /* сухо - чуть под землёй: край треугольника воды плавно уходит под берег (на 200 м вниз - большой треугольник проваливался косо, в дыре было видно тёмное) */ atmoVert(vP, uCam, vAT, vAL); vSunC = sunAt(vP.y) * (1.0 - cloudShadow(vP, uSun)); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
      fragmentShader: `${COMMON(W)}
uniform vec3 uCam; uniform sampler2D tWN, tSat; uniform float uTime, uSat; uniform vec4 uSnw; varying vec3 vP; varying float vWet, vDry; varying vec3 vAT, vAL, vSunC;
${ATMO_GLSL}
// волны: карта нормалей (tex/w_normals, three.js MIT) в трёх масштабах, бегут в разные стороны; гаснут, когда мельче пикселя (без мерцания)
vec2 wave(vec2 p, float T, float ang, vec2 dir, float t, vec2 gx, vec2 gy) {
  mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)); vec2 u = R * p / T + dir * t; // каждый слой под своим углом - повторы не складываются в сетку
  vec2 n = textureGrad(tWN, u, R * gx / T, R * gy / T).rg * 2.0 - 1.0;
  return transpose(R) * n * (1.0 - smoothstep(0.12, 0.45, max(length(gx), length(gy)) / T)); // мельче ~1/5 плитки на пиксель - гаснет
}
${scan ? WS_MAIN : `void main() {
  float wet = vP.y - hAt(vP.xz); if (wet < 0.05 || vDry > 0.7) discard; /* ближе к сухому углу - не вода (иначе низины между сухими углами «заливало») */ // кромка - по карте высот в каждом пикселе (уровень плоский из вершины), не по углам крупных клеток
  vec2 p = vP.xz, gx = dFdx(p), gy = dFdy(p); float sea = 1.0 - step(1.5, abs(vP.y));
  vec4 sw = vec4(0.0, 0.0, 0.0, 1.0); if (uSat > 0.5) { vec2 sq = (p + uHalf) / (2.0 * uHalf); sq = 1.0 - abs(mod(sq, 2.0) - 1.0); sw = textureGrad(tSat, sq, gx / (2.0 * uHalf), gy / (2.0 * uHalf)); if (textureLod(tSat, sq, 0.0).a < 0.4875) discard; } /* кромка - по той же точной карте, что у земли (landMask): по размытой копии вдали вода отступала от берега, а земля там рисовала мелкое дно - тёмные чёрточки у горизонта */ /* береговая карта: на сушу дальше 3 м от кромки вода не заходит */ // море - уровень 0: волна крупнее, озёра и водохранилище - тише
  vec2 nw = wave(p, mix(9.0, 14.0, sea), 0.41, vec2(0.021, 0.013), uTime, gx, gy) * 0.55 + wave(p, mix(31.0, 52.0, sea), 1.93, vec2(-0.011, 0.016), uTime, gx, gy) * 0.35
          + wave(p, mix(110.0, 210.0, sea), -0.87, vec2(0.006, -0.004), uTime, gx, gy) * 0.3 + wave(p, mix(420.0, 900.0, sea), 2.71, vec2(-0.002, 0.003), uTime, gx, gy) * 0.2;
  vec3 n = normalize(vec3(nw.x, 1.0 / mix(0.55, 0.95, sea), nw.y)); // сила ряби: море - сильнее
  vec3 v = normalize(uCam - vP); float nv = max(dot(n, v), 0.0), fr = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  // отражение: цвета неба из атмосферы (зенит, горизонт со стороны солнца и от него - setAtmo), без дорогого расчёта неба в пикселе
  float ss = dot(normalize(r.xz + 1e-4), normalize(uSun.xz + 1e-4)) * 0.5 + 0.5;
  vec3 sky = mix(mix(uSkyH, uSkyS, ss * ss), uSkyZ, pow(r.y, 0.5));
  // солнце в воде: блик дробится волнами в дорожку (на закате - золотая, свет солнца у воды)
  vec3 sunC = vSunC; float sp = pow(max(dot(r, uSun), 0.0), 900.0) * 30.0 + pow(max(dot(r, uSun), 0.0), 60.0) * 0.6;
  // толща воды: красное гаснет первым (у берега - бирюза над песчаным дном, на глубине - синева); дно - песок под светом, путь вниз и вверх
  vec3 lt = sunC * max(uSun.y, 0.0) + uAmb, Tw = exp(-wet * vec3(0.45, 0.075, 0.045) * 2.0);
  vec3 bed = vec3(0.17, 0.14, 0.09) * lt, deep = vec3(0.002, 0.012, 0.022) * lt;
  vec3 body = bed * Tw + deep * (1.0 - Tw);
  if (uSat > 0.5) body = pow(sw.rgb, vec3(2.2)) * lt * 0.85; /* реальная местность: цвет воды - со снимка (Берр, солёные пруды Камарга, бирюза Сент-Круа), сверху - отражение неба и блики */
  vec3 col = mix(body, sky, fr) + sunC * sp;
  // пена у берега (до ~1,5 м глубины, у моря - шире), рвётся по ряби
  float fm = (uSat > 0.5 ? (1.0 - smoothstep(0.0, mix(2.5, 5.0, sea), (sw.a - 0.5) * 240.0)) * 0.6 * sea * (1.0 - smoothstep(0.6, 2.5, max(length(gx), length(gy)))) : 1.0 - smoothstep(0.1, mix(0.8, 1.6, sea), wet)) /* пена - по береговой карте: ровной полосой вдоль кромки; только у моря (на реках и озёрах прибоя нет) и только вблизи - издали полоса уже пикселя и рисовалась резкой белой обводкой по всему берегу (Mark 2026-12-06) */ * smoothstep(0.45, 0.75, texture(tWN, p / 6.0 + vec2(0.03, 0.05) * uTime).b * 0.6 + nw.x * 0.4 + 0.3);
  col = mix(col, vec3(0.75, 0.78, 0.8) * lt, fm * 0.85);
  gl_FragColor = vec4(col * vAT + vAL, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`}` });
    stencil(wm, 2); const wmesh = new THREE.Mesh(geos[l ? 1 : 0], wm); wmesh.frustumCulled = false; wmesh.renderOrder = 100 + l; group.add(wmesh); water.push(wmesh);
  }
  const tris = levels ? (G * G * 2) + (levels - 1) * (G * G - (G / 2 - 2) * (G / 2 - 2)) * 2 : 0;
  // кадр: центр каждого кольца - камера, привязанная к сетке удвоенного шага этого кольца (вершины не «плывут»)
  function update(cam, t = 0) {
    for (let l = 0; l < levels; l++) {
      const s2 = s0 * 2 ** l * 2, u = uniforms[l]; u.uCenter.value.set(Math.round(cam.position.x / s2) * s2, Math.round(cam.position.z / s2) * s2); u.uCam.value.copy(cam.position); u.uTime.value = t;
      if (l) { const f = uniforms[l - 1]; u.uFine.value.set(f.uCenter.value.x, f.uCenter.value.y, G / 2 * f.uS.value); }
    }
  }
  return { group, update, tris, uniforms: U, meshes, water }; // tris - земля; вода - столько же вершин, пиксели почти все отброшены
}

// высота земли на процессоре (по тем же данным; для камеры, столкновений, расстановки)
export function heightFn(W, hU16) {
  const n = W.n, st = 2 * W.half / (n - 1), at = (i, j) => hU16[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] / 10 - 500;
  const mir = (v) => { const L = 2 * W.half, q = ((v + W.half) % (2 * L) + 2 * L) % (2 * L); return (q > L ? 2 * L - q : q) - W.half; }; /* за краем карты - зеркально, как wuv в шейдере */
  return (x, z) => { x = mir(x); z = mir(z); const fx = (x + W.half) / st, fz = (z + W.half) / st, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
}
