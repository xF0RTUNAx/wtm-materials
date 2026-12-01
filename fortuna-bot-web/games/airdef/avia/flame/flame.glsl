// Пламя сопел «Авиа боя»: образец шейдера для flame.js (three r128). Проверен на стенде сборщика (_стенд/пламя.html) против кадров Cycles.
// Атлас flame (ПК 4096², телефон flame_lo 2048²) - ДАННЫЕ, linear (без sRGB), flipY = false. Раскладка и числа - ПАСПОРТ.json → atlas.
//
// СТРУЯ - оболочка-цилиндр в канонических осях: срез сопла в начале, струя по +Z (как ось ленты в flame.js), диаметр сопла 1 м.
//   Геометрия: цилиндр радиуса RM_HULL = 1,02 и длины 0…L_HULL = 8,6 (с крышками; ПАСПОРТ hull), side = FrontSide, depthWrite = false.
//   Нужны extensions: { derivatives: true, shaderTextureLOD: true } (для WebGL1; в WebGL2 это встроено).
//   Меш ставится в точку сопла модели без поворота, scale = (s, s, s·k): s = nr / 0,5 (nr - радиус среза из META), k - выдвижение струи (розжиг 0…1).
//   Для каждого пикселя шейдер строит луч из камеры в осях струи, находит угол θ к оси, точку сближения с осью (x поперёк, z0 вдоль)
//   и берёт 2 соседних среза таблицы (по θ); на ПК ещё 2 кадра мерцания (итого 4 выборки), на телефоне (#define LO) - 2.
//   Режимы: ab (полный форсаж), part (частичный), dry (максимал без форсажа) - разные блоки атласа; переход - смесь двух режимов (uMix).
//
// СРЕЗ СОПЛА - диск радиуса 0,5·s на срезе (чуть в глубине), как диск в flame.js: кипение (16 кадров), карта розжига и искры.
//
// ЦВЕТ - палитра текущего flame.js (Mark принял); из атласа - только данные (яркость, температура, кольца, непрозрачность, время розжига).
// СВЯЗЬ С МИРОМ - у каждого сопла своя (свои материалы или onBeforeRender): ПАСПОРТ.json → instance.
//   свет сцены     uLight (sceneLight: днём ≈ 1, сумерки/гроза меньше → ярче), uDay (непрозрачность тела днём);
//   тяга/форсаж    uI (яркость струи), режимы uBlkA/uBlkB + uMix + uPal, срез: uThr, uAB, uFill, uSpark;
//   сопло          nr → scale s = nr / 0,5 (оболочка и диск);
//   высота/скорость длина струи - масштаб оболочки по оси: scale.z = s·k, k = выдвижение · kLen (на высоте длиннее; шейдер сам пересчитывает луч);
//   мерцание       uFrame = время·15 + свой сдвиг фазы у каждого сопла (и у среза свой).

// ================= вершинный (струя)
varying vec3 vP, vO;            // точка оболочки и камера - в канонических осях струи
void main() {
  vP = position;
  vec3 c0 = modelMatrix[0].xyz, c1 = modelMatrix[1].xyz, c2 = modelMatrix[2].xyz, q = cameraPosition - modelMatrix[3].xyz;
  vO = vec3(dot(c0, q) / dot(c0, c0), dot(c1, q) / dot(c1, c1), dot(c2, q) / dot(c2, c2));   // оси меша взаимно перпендикулярны (поворот × масштаб по осям)
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}

// ================= фрагментный (струя)
uniform sampler2D tFlame;
uniform vec4 uBlkA, uBlkB;      // блоки двух режимов: (u0, v0, du, dv) - начало блока и размер среза в долях атласа (ПАСПОРТ atlas.jet.<режим>)
uniform vec4 uLRA, uLRB;        // (L, Rm, frames_baked, 0) режимов A и B
uniform float uMix;             // 0 - только A, 1 - только B (переход между режимами)
uniform float uFrame;           // кадр мерцания, дробный 0…16 (по кругу); у каждого сопла свой сдвиг
uniform float uI;               // яркость (розжиг, режим): 0…1
uniform float uGain;            // усиление интеграла до насыщения (≈ 2,2)
uniform float uShock;           // сила колец: 0 - как запечено; >0 - ярче, <0 - слабее
uniform float uLight;           // яркость сцены: ≈ 1 днём, меньше в сумерках/грозу (sceneLight во flame.js) - ночью пламя ярче
uniform float uDay;             // 0…1: сколько непрозрачности тела струи брать (днём - больше, чтобы струя читалась на светлом)
uniform vec2 uTexel;            // 1 / размер атласа, px
uniform vec2 uPal;              // палитра режимов A и B: 0 - форсажная (cNear → cFar), 1 - без форсажа (тусклое свечение flame.js)
varying vec3 vP, vO;
#ifdef LO
const float LODMAX = 1.0;
#else
const float LODMAX = 2.0;
#endif
const float NTH = 20.0, TPOW = 1.8, YM = 0.06, HPI = 1.5707963;   // ПАСПОРТ atlas: n_theta, theta_pow, y_margin

vec4 tapSlice(vec4 blk, vec2 LR, float k, float f, float x, float z0, float lod) {
  float th = HPI * pow(k / (NTH - 1.0), TPOW), s = sin(th), c = cos(th);
  float y0 = -LR.y * c - YM, y1 = LR.x * s + LR.y * c + YM;
  vec2 uv = vec2((x + LR.y) / (2.0 * LR.y), (y1 - z0 * s) / (y1 - y0));      // v: 0 - верх среза (конец струи), строка 0
  if (uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0) return vec4(0.0);
  vec2 h = 0.5 * uTexel / blk.zw;                                              // полтекселя внутрь - не тянуть соседа
  uv = blk.xy + (vec2(k, f) + clamp(uv, h, 1.0 - h)) * blk.zw;
  return texture2DLodEXT(tFlame, uv, lod);   // уровень - явно (lodOf): на стыке срезов uv скачет на целую ячейку, и сам GPU взял бы самый мелкий мип - тёмные штрихи
}
vec4 regime(vec4 blk, vec4 LR, float kf, float x, float z0, float lod) {
  float k0 = min(floor(kf), NTH - 2.0), w = kf - k0;
  float nf = LR.z, fr = mod(uFrame, nf), f0 = floor(fr);
#ifdef LO
  return mix(tapSlice(blk, LR.xy, k0, f0, x, z0, lod), tapSlice(blk, LR.xy, k0 + 1.0, f0, x, z0, lod), w);
#else
  float f1 = mod(f0 + 1.0, nf), wf = fr - f0;
  vec4 a = mix(tapSlice(blk, LR.xy, k0, f0, x, z0, lod), tapSlice(blk, LR.xy, k0 + 1.0, f0, x, z0, lod), w);
  vec4 b = mix(tapSlice(blk, LR.xy, k0, f1, x, z0, lod), tapSlice(blk, LR.xy, k0 + 1.0, f1, x, z0, lod), w);
  return mix(a, b, wf);
#endif
}
// мип-уровень по производным непрерывных координат луча (x, z0), в текселях среза; мипы общие на весь атлас, поэтому не выше LODMAX
float lodOf(vec4 blk, vec2 LR, float th, float x, float z0) {
  float s = sin(th), c = cos(th);
  vec2 sc = vec2(blk.z / uTexel.x / (2.0 * LR.y), blk.w / uTexel.y * s / (LR.x * s + 2.0 * LR.y * c + 2.0 * YM));
  vec2 gx = vec2(dFdx(x), dFdx(z0)) * sc, gy = vec2(dFdy(x), dFdy(z0)) * sc;
  return clamp(log2(max(max(length(gx), length(gy)), 1e-4)), 0.0, LODMAX);
}
// температура → цвет: ПАЛИТРА ТЕКУЩЕГО flame.js (замеры по кадрам роликов Mark, он их принял; главный чат 2026-12-01) - новых цветов нет.
// Струя: у сопла cNear (1,0 0,6 0,22), к хвосту cFar (1,0 0,38 0,42); без форсажа - тусклое свечение (1,0 0,35 0,1)·0,2.
// Температура из атласа (1 у сопла и у оси → 0 к хвосту) заменяет во flame.js долю длины u: там c = mix(cNear, cFar, smoothstep(0,05; 0,45; u)).
vec3 jetColor(float T, float pal) {
  vec3 ab = mix(vec3(1.0, 0.38, 0.42), vec3(1.0, 0.6, 0.22), smoothstep(0.3, 0.85, T));
  return mix(ab, vec3(1.0, 0.35, 0.1), pal);                   // без форсажа: цвет flame.js; тусклость уже в атласе (яркость режима dry - 0,2 от форсажа)
}
void main() {
  vec3 d = normalize(vP - vO);                                  // луч из камеры (канонические оси)
  float sxy = dot(d.xy, d.xy), sn = sqrt(sxy);
  float th = acos(clamp(abs(d.z), 0.0, 1.0));                   // угол линии к оси, 0…90° (вид спереди - зеркало вида сзади)
  vec2 rt = sn > 1e-5 ? vec2(d.y, -d.x) / sn : vec2(-1.0, 0.0);  // «вправо» кадра = cross(Z, к камере)
  float x = dot(vP.xy, rt);                                     // где луч проходит мимо оси - поперёк
  float z0 = clamp(vP.z - dot(vP.xy, d.xy) * d.z / max(sxy, 1e-8), -60.0, 60.0);   // … и вдоль (точка сближения)
  float kf = (NTH - 1.0) * pow(th / HPI, 1.0 / TPOW);
  float lod = lodOf(uBlkA, uLRA.xy, th, x, z0);                 // производные - вне ветвлений
  vec4 a = regime(uBlkA, uLRA, kf, x, z0, lod);
  if (uMix > 0.001) a = mix(a, regime(uBlkB, uLRB, kf, x, z0, lod), uMix);
  float R = a.r, E = R * R;                                     // ∫ε / emax
  float T = a.g / max(R, 1e-3), S = a.b / max(R, 1e-3);
  float I = E * uGain * max(0.0, 1.0 + uShock * (S - 0.3) * 2.0);
  float lum = (1.0 - exp(-I)) * uI;                             // насыщение: вдоль оси интеграл большой, но не «белая дыра»
  vec3 col = jetColor(T, mix(uPal.x, uPal.y, uMix)) * lum / max(uLight, 0.35);
  float al = a.a * uDay * uI;
  gl_FragColor = vec4(col, al);                                 // смешивание: CustomBlending ONE, ONE_MINUS_SRC_ALPHA (предумноженное)
}

// ================= вершинный (срез)
varying vec2 vQ; varying float vV;
void main() {
  vQ = position.xy;                                             // диск радиуса 0,5 в канонических осях (CircleGeometry(0.5)), scale s
  vec3 ax = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0)), o = modelMatrix[3].xyz;
  vV = max(0.0, dot(ax, normalize(cameraPosition - o)));        // 1 - смотрим в сопло сзади
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}

// ================= фрагментный (срез)
uniform sampler2D tFlame;
uniform vec4 uFace;             // (u0, v0, du, dv) - столбец кадров среза (ПАСПОРТ atlas.face): кадр f - ряд f
uniform float uFrame, uAB, uFill, uThr, uLight, uI, uSpark;
uniform vec2 uTexel;
varying vec2 vQ; varying float vV;
vec4 faceTap(float f, vec2 uv) {
  vec2 h = 0.5 * uTexel / uFace.zw;
  return texture2D(tFlame, uFace.xy + (vec2(0.0, f) + clamp(uv, h, 1.0 - h)) * uFace.zw);
}
void main() {
  vec2 uv = vec2(vQ.x, -vQ.y) + 0.5;                            // кадр: столбец 0 = −X модели, строка 0 = верх (+Y)
  float fr = mod(uFrame, 16.0), f0 = floor(fr);
#ifdef LO
  vec4 a = faceTap(f0, uv);
#else
  vec4 a = mix(faceTap(f0, uv), faceTap(mod(f0 + 1.0, 16.0), uv), fr - f0);
#endif
  float R = a.r, E = R * R, T = a.g / max(R, 1e-3), ign = a.b, spark = a.a;
  // розжиг (ролик Mark): ровное кольцо по стенке утолщается к центру (карта ign: 0 у стенки → ~0,9 в центре), пока заливается - тусклее и краснее
  float lit = smoothstep(ign - 0.07, ign + 0.07, uFill * 1.08);
  // ПАЛИТРА ТЕКУЩЕГО flame.js (DFS, строки 46-55; Mark принял): разгорание - оранжевый (0,95 0,38 0,14)·1,7; полный - от (1,0 0,45 0,16) к (1,0 0,68 0,36)
  // по «кипению» ·1,45, светлее к верху (не белый); без форсажа - нутро (0,6 0,16 0,04)·0,35. «Кипение» здесь - из запечённой температуры среза.
  vec2 Q = vQ / 0.43; float rr = length(Q), top = smoothstep(-0.2, 0.7, Q.y);     // 0,43 - радиус огня (ПАСПОРТ face.fire_radius)
  float boil = clamp((T - 0.45) / 0.45, 0.0, 1.0), fk = clamp(uFill, 0.0, 1.0);
  vec3 hot = mix(vec3(0.95, 0.38, 0.14) * 1.7, mix(vec3(1.0, 0.45, 0.16), vec3(1.0, 0.68, 0.36), boil) * 1.45, fk * fk) * (0.7 + 0.4 * top)
           + vec3(1.0, 0.8, 0.55) * top * fk * 0.25;
  hot *= 0.75 + 0.35 * E;                                       // яркость кипения - из атласа
  vec3 dry = vec3(0.6, 0.16, 0.04) * 0.35 * uThr;
  vec3 c = mix(dry, hot * lit, uAB) * (1.0 - min(rr * rr, 1.0) * 0.6) + vec3(1.0, 0.8, 0.5) * spark * uSpark * 1.6;
  c *= smoothstep(0.12, 0.55, vV) / max(uLight, 0.35);
  gl_FragColor = vec4(c, 0.0);                                  // чисто прибавляется (то же смешивание ONE, ONE_MINUS_SRC_ALPHA)
}
