// «Авиа бой»: земля кольцами вокруг камеры (CDLOD / геометрические клипмапы, AVIA_DESIGN.md раздел 7).
// L колец по G×G клеток, шаг ячейки удваивается от кольца к кольцу (s0 под камерой … s0·2^(L-1) у горизонта): ~60 тыс. треугольников на всю карту.
// Высоты - в вершинном шейдере из текстуры карты высот (half float, линейная выборка); у внешнего края кольца нечётные вершины плавно сдвигаются
// к сетке следующего кольца - щелей нет. Нормаль и цвет - в каждом пикселе по карте высот и карте покрытия (освещение не зависит от густоты сетки).
// Вода (море, озёра, водохранилище, реки) - те же кольца вторым проходом: вершина на уровне воды из карты воды, где воды нет - отброс.
/* global THREE */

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
  for (let it = 0; it < 3; it++) { const nx = lv.slice();
    for (let j = 1; j < n - 1; j++) for (let i = 1, q = j * n + 1; i < n - 1; i++, q++) if (lv[q] < -500) { const m = Math.max(lv[q - 1], lv[q + 1], lv[q - n], lv[q + n]); if (m > -500) nx[q] = m; }
    lv = nx; }
  for (let q = 0; q < n * n; q++) { h[q] = toHalf(hU16[q] / 10 - 500); w[q] = toHalf(lv[q]); }
  // нормали - заранее (RG8: x и z, y восстанавливается): в пикселе одна выборка вместо четырёх
  const nr = new Uint8Array(n * n * 2), st = 2 * W.half / (n - 1), H = (i, j) => hU16[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] / 10;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = H(i - 1, j) - H(i + 1, j), dz = H(i, j - 1) - H(i, j + 1), l = Math.hypot(dx, 2 * st, dz), q = (j * n + i) * 2;
    nr[q] = Math.round((dx / l * 0.5 + 0.5) * 255); nr[q + 1] = Math.round((dz / l * 0.5 + 0.5) * 255);
  }
  const tex = (data, type, fmt, filt) => { const t = new THREE.DataTexture(data, n, n, fmt, type); t.magFilter = t.minFilter = filt; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  return { tH: tex(h, THREE.HalfFloatType, THREE.RedFormat, THREE.LinearFilter), tW: tex(w, THREE.HalfFloatType, THREE.RedFormat, THREE.LinearFilter), tC: tex(cU8, THREE.UnsignedByteType, THREE.RedFormat, THREE.NearestFilter),
    tNrm: Object.assign(tex(nr, THREE.UnsignedByteType, THREE.RGFormat, THREE.LinearFilter), { internalFormat: 'RG8' }), tNoise: noiseTex() }; // r128 сам RG8 не выбирает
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
    if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7); return g; // отсечение - по кольцу целиком не нужно (кольцо вокруг камеры всегда в кадре)
}

const COMMON = (W) => `
uniform sampler2D tH, tW, tC, tNrm, tNoise; uniform vec2 uCenter; uniform float uS, uG, uHalf, uN;
vec2 wuv(vec2 p) { return (p + uHalf) / (2.0 * uHalf) * (uN - 1.0) / uN + 0.5 / uN; } // мир → текстура (центры текселей - узлы сетки)
float hAt(vec2 p) { return textureLod(tH, wuv(p), 0.0).r; }
float wAt(vec2 p) { return textureLod(tW, wuv(p), 0.0).r; }
// вершина кольца: клетка (i, j) → мир, с плавным сдвигом к сетке следующего кольца у внешнего края
vec2 ringXZ(vec3 position, out float morph) {
  vec2 g = position.xz, p = uCenter + g * uS;
  float d = max(abs(g.x), abs(g.y)) / (uG * 0.5); morph = smoothstep(0.72, 0.94, d);
  vec2 odd = mod(g, 2.0); p -= odd * uS * morph; return p;
}`;

// бит трафарета: пиксель, уже занятый более мелким кольцом, крупное не трогает
function stencil(m, bit) { m.stencilWrite = true; m.stencilRef = bit; m.stencilFuncMask = bit; m.stencilWriteMask = bit; m.stencilFunc = THREE.NotEqualStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp; }

export function createTerrain(W, T, { levels = 9, G = 64, s0 = 16, fog = new THREE.Color(0xb8c6d4), sunDir = new THREE.Vector3(0.4, 0.6, 0.3).normalize() } = {}) {
  const group = new THREE.Group(), meshes = [], water = [], uniforms = [];
  const U = { tH: { value: T.tH }, tW: { value: T.tW }, tC: { value: T.tC }, tNrm: { value: T.tNrm }, tNoise: { value: T.tNoise }, uHalf: { value: W.half }, uN: { value: W.n }, uG: { value: G }, uSun: { value: sunDir }, uFog: { value: fog }, uFogD: { value: 1 / 42000 }, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 } };
  const geos = [ringGeo(G, false), ringGeo(G, true)];
  for (let l = 0; l < levels; l++) {
    const u = { ...U, uCenter: { value: new THREE.Vector2() }, uS: { value: s0 * 2 ** l } }; uniforms.push(u);
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: `${COMMON(W)}
varying vec3 vP; varying float vMorph;
void main() { float mo; vec2 p = ringXZ(position, mo); vMorph = mo; vP = vec3(p.x, hAt(p), p.y); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
      fragmentShader: `${COMMON(W)}
uniform vec3 uSun, uFog, uCam; uniform float uFogD; varying vec3 vP; varying float vMorph;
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
  return vec3(0.33, 0.33, 0.34);
}
void main() {
  vec2 p = vP.xz;
  vec2 tn = texture(tNrm, wuv(p)).rg * 2.0 - 1.0; vec3 nrm = vec3(tn.x, sqrt(max(0.0, 1.0 - dot(tn, tn))), tn.y);
  vec4 A = nz(p, 90.0), B = nz(p, 23.0), Cn = nz(p, 11.0);
  float n = A.r * 0.6 + B.g * 0.4, fld = step(0.5, nz(p, 310.0).b);
  // покрытие: 4 соседние клетки, смешанные с неровной кромкой (шум сдвигает границу) - без квадратов 62 м
  vec2 tc = wuv(p) * uN - 0.5, b = (floor(tc) + 0.5) / uN, f = fract(tc), o = vec2(1.0 / uN, 0.0);
  float wob = (A.a - 0.5) * 0.9 + (Cn.r - 0.5) * 0.35;
  f = smoothstep(0.22, 0.78, clamp(f + wob, 0.0, 1.0));
  float c00 = textureLod(tC, b, 0.0).r * 255.0, c10 = textureLod(tC, b + o.xy, 0.0).r * 255.0, c01 = textureLod(tC, b + o.yx, 0.0).r * 255.0, c11 = textureLod(tC, b + o.xx, 0.0).r * 255.0;
  vec3 col = mix(mix(coverCol(c00, n, fld), coverCol(c10, n, fld), f.x), mix(coverCol(c01, n, fld), coverCol(c11, n, fld), f.x), f.y);
  float c = mix(mix(c00, c10, step(0.5, f.x)), mix(c01, c11, step(0.5, f.x)), step(0.5, f.y));
  float sl = 1.0 - nrm.y; col = mix(col, vec3(0.36, 0.33, 0.29) * (0.85 + 0.3 * B.b), smoothstep(0.35, 0.6, sl) * step(0.5, c) * (1.0 - step(5.5, c) * step(c, 6.5))); // крутые склоны - скалой
  col = pow(col, vec3(2.2)); // палитра задана в цветах экрана, свет считается линейно
  float dif = max(dot(nrm, uSun), 0.0), sky = 0.45 + 0.25 * nrm.y;
  vec3 lit = col * (vec3(1.0, 0.95, 0.86) * dif * 2.4 + vec3(0.5, 0.62, 0.82) * sky * 0.9);
  float d = distance(uCam, vP); float fg = 1.0 - exp(-pow(d * uFogD, 1.6));
  gl_FragColor = vec4(mix(lit, uFog, fg), 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
    stencil(m, 1); const mesh = new THREE.Mesh(geos[l ? 1 : 0], m); mesh.frustumCulled = false; mesh.renderOrder = l; group.add(mesh); meshes.push(mesh);
    const wm = new THREE.ShaderMaterial({ uniforms: u, transparent: false, vertexShader: `${COMMON(W)}
varying vec3 vP; varying float vWet;
void main() { float mo; vec2 p = ringXZ(position, mo); float w = wAt(p), h = hAt(p); vWet = w - h; vP = vec3(p.x, w > -500.0 ? w : h - 200.0, p.y); /* сухо - глубоко под землёй: пиксели отсекает глубина до шейдера */ gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
      fragmentShader: `${COMMON(W)}
uniform vec3 uSun, uFog, uCam; uniform float uFogD; varying vec3 vP; varying float vWet;
void main() {
  float wet = vP.y - hAt(vP.xz); if (wet < 0.05) discard; // кромка - по карте высот в каждом пикселе (уровень плоский из вершины), не по углам крупных клеток
  vec3 v = normalize(uCam - vP); float fr = 0.02 + 0.98 * pow(1.0 - max(v.y, 0.0), 5.0);
  vec3 deep = mix(vec3(0.03, 0.12, 0.17), vec3(0.06, 0.2, 0.22), smoothstep(8.0, 0.5, wet)), sky = vec3(0.6, 0.72, 0.86);
  vec3 r = reflect(-v, vec3(0.0, 1.0, 0.0)); float sp = pow(max(dot(r, uSun), 0.0), 220.0) * 3.0;
  vec3 col = mix(deep, sky, fr) + sp;
  float d = distance(uCam, vP); float f = 1.0 - exp(-pow(d * uFogD, 1.6));
  gl_FragColor = vec4(mix(col, uFog, f), 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
    stencil(wm, 2); const wmesh = new THREE.Mesh(geos[l ? 1 : 0], wm); wmesh.frustumCulled = false; wmesh.renderOrder = 100 + l; group.add(wmesh); water.push(wmesh);
  }
  const tris = levels ? (G * G * 2) + (levels - 1) * (G * G - (G / 2 - 2) * (G / 2 - 2)) * 2 : 0;
  // кадр: центр каждого кольца - камера, привязанная к сетке удвоенного шага этого кольца (вершины не «плывут»)
  function update(cam, t = 0) {
    for (let l = 0; l < levels; l++) { const s2 = s0 * 2 ** l * 2, u = uniforms[l]; u.uCenter.value.set(Math.round(cam.position.x / s2) * s2, Math.round(cam.position.z / s2) * s2); u.uCam.value.copy(cam.position); u.uTime.value = t; }
  }
  return { group, update, tris, uniforms: U, meshes, water }; // tris - земля; вода - столько же вершин, пиксели почти все отброшены
}

// высота земли на процессоре (по тем же данным; для камеры, столкновений, расстановки)
export function heightFn(W, hU16) {
  const n = W.n, st = 2 * W.half / (n - 1), at = (i, j) => hU16[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] / 10 - 500;
  return (x, z) => { const fx = (x + W.half) / st, fz = (z + W.half) / st, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
}
