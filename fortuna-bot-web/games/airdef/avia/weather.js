// «Авиа бой»: гроза. Сплошной слой облаков (нижняя кромка uDeck: снизу тёмный и неровный, сверху освещён солнцем; в толще - серая мгла),
// дождь (струи вокруг камеры - с учётом её скорости, полосы ливня под мощными облаками поля clouds.js), молнии (разряд облако-земля с ветвями,
// вспышка подсвечивает низ слоя, облака и всё освещение). Включается погодой «Гроза» (atmo.js: uOvc > 0). Свет и даль - atmo.js.
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261212a';
import { CLOUD_GLSL } from './clouds.js?v=20261212a';

const DECK_TH = 700; // толщина слоя, м: внутри - мгла

// U - общие uniforms (atmo + облака + uCam); tNoise - шум земли (RGBA, плитка); ground(x, z) - высота земли; phone - меньше струй
export function createWeather(U0, tNoise, ground, { phone = false, storm = null } = {}) {
  const group = new THREE.Group(); group.visible = false;
  // ветер для растительности (лес, кусты; forest.js): x, y - направление по земле, z - сила 0…1 (ясно - бриз, гроза - сильный, порывами), w - время
  if (!U0.uWind) U0.uWind = { value: new THREE.Vector4(0.95, 0.31, 0.12, 0) };
  const U = { ...U0, tNoise: { value: tNoise }, uT: { value: 0 }, uFlashP: { value: new THREE.Vector3(0, -1e6, 0) }, uCamV: { value: new THREE.Vector3() }, uRain: { value: 0 } };
  // верх слоя - текстура грозовых туч сверху (Свои/Облака Авиа боя/грозовой_слой, 2026-12-02): плитка 20,48 км, альбедо + высота/покрытие/полость + нормаль, свет - игровой;
  // storm - папка avia/storm/ (на сайте R2); телефон - _1k и без тени от башен. Пока не загрузилась (или нет папки) - прежний шум.
  const DU = { tDeckA: { value: null }, tDeckD: { value: null }, tDeckN: { value: null }, uDeckTex: { value: 0 } };
  if (storm) {
    const L = new THREE.TextureLoader(), sf = phone ? '_1k' : '', aniso = 8; let n = 0;
    for (const [k, f] of [['tDeckA', 'deck_albedo'], ['tDeckD', 'deck_data'], ['tDeckN', 'deck_normal']]) L.load(storm + f + sf + '.webp?v=20261202a', (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true; DU[k].value = t; if (++n === 3) DU.uDeckTex.value = 1;
    }, undefined, (e) => console.warn('текстура грозового слоя не загрузилась:', f, e && e.message));
  }

  // ── слой: плоскость 120 × 120 км за камерой, вершины - по сетке (даль и солнце по вершинам) ──
  const deckGeo = new THREE.PlaneGeometry(330000, 330000, 66, 66).rotateX(-Math.PI / 2); /* до дальней плоскости камеры (160 км): сверху слой до горизонта, за краем - не земля (Mark: «чёрные полоски») */
  const deck = new THREE.Mesh(deckGeo, new THREE.ShaderMaterial({ uniforms: { ...U, ...DU }, defines: phone ? { LO: 1 } : {}, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `
uniform vec3 uCam; varying vec3 vP, vAT, vAL, vSunC;
${ATMO_GLSL}
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; atmoVert(wp.xyz, uCam, vAT, vAL); vSunC = sunAt(uDeck + 900.0); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
uniform sampler2D tNoise, tDeckA, tDeckD, tDeckN; uniform vec3 uCam, uFlashP; uniform float uT, uDeckTex; varying vec3 vP, vAT, vAL, vSunC;
${ATMO_GLSL}
/* верх по текстуре (паспорт сборщика облаков): wrap-свет мягкого облака, тень крупных башен по высоте (6 проб к солнцу, дальше - грубее мип), полость - свет неба в щели, провалы тёмные */
vec3 deckTop(vec2 p, float c) {
  vec2 uv = p / 20480.0;
  float vr = texture2D(tNoise, p / 75000.0 + 0.19).g; /* плитка не повторяется заметно вдали: яркость на 60-90 км */
  vec3 alb = pow(texture2D(tDeckA, uv).rgb, vec3(2.2)) * (0.85 + 0.3 * vr) * 0.38; /* верх не белый (Mark): альбедо ×0,38 к паспорту (свет слоя ярче, чем в пробе сборщика) */
  vec3 dd = texture2D(tDeckD, uv).rgb; float h = dd.r * 6000.0;
  vec3 tn = texture2D(tDeckN, uv).rgb * 2.0 - 1.0; vec3 n = normalize(vec3(tn.r * 0.6, tn.b, tn.g * 0.6)); /* нормаль мягче (0,6): под скользящим взглядом плоскость с полным рельефом выглядит «лунной» */
  float wrap = pow(clamp((dot(n, uSun) + 0.4) / 1.4, 0.0, 1.0), 1.2), sh = 1.0;
#ifndef LO
  vec2 hd = normalize(uSun.xz + 1e-5); float tanE = uSun.y / max(length(uSun.xz), 1e-3), d = 150.0;
  for (int i = 0; i < 6; i++) { float hs = texture2D(tDeckD, uv + hd * d / 20480.0, max(0.0, log2(d / 80.0))).r * 6000.0; sh *= 1.0 - 0.8 * clamp((hs - (h + d * tanE)) / (120.0 + 0.25 * d), 0.0, 1.0); d *= 1.85; }
#endif
  vec3 col = alb * (vSunC * wrap * (0.25 + 0.75 * sh) + uAmb * (0.55 + 0.45 * n.y) * (0.35 + 0.65 * dd.b));
  return mix(vec3(0.05, 0.055, 0.07) * (uAmb + vSunC * 0.05), col, dd.g);
}
void main() {
  vec2 p = vP.xz + vec2(uT * 6.0, uT * 2.0);
  float a = texture2D(tNoise, p / 9000.0).r, b = texture2D(tNoise, p / 2600.0 + 0.37).g, c = texture2D(tNoise, p / 700.0 + 0.71).b;
  float d = clamp(a * 0.55 + b * 0.3 + c * 0.15, 0.0, 1.0); /* густота: тёмные валы и светлее в разрывах */
  float dt = clamp(a * 0.72 + b * 0.22 + c * 0.06, 0.0, 1.0); /* верх: крупные купола (км) важнее мелочи - сверху не «вата» */
  bool below = uCam.y < vP.y;
  vec3 col = !below && uDeckTex > 0.5 ? deckTop(p, c) : below ? uOvcC * (0.5 + 0.75 * (1.0 - d)) * (0.85 + 0.3 * c)
                   : (vSunC * (0.2 + 0.45 * dt) * 0.6 + uAmb * (0.35 + 0.4 * dt)) * mix(0.62, 1.0, smoothstep(0.15, 0.9, dt)) * (0.92 + 0.16 * c) * 0.8 * vec3(0.92, 0.94, 1.0); /* верх грозовых туч (Mark 2026-12-01: «не должен быть таким белым»): серое поле, светлые только вершины валов, глубокие тени в ложбинах, холодный оттенок */
  col += uOvcC * uFlash * 9.0 * exp(-distance(vP.xz, uFlashP.xz) / 2500.0);
  gl_FragColor = vec4(col * vAT + vAL, uOvc * (0.9 + 0.1 * d));
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` }));
  deck.frustumCulled = false; group.add(deck);

  // ── мгла в толще слоя: экран серым (снизу - низ слоя, выше - светлее) ──
  // Mark: проход слоя - не «плоскость», а пара секунд в облаке: клочья мчатся навстречу (два слоя шума с наездом по скорости), у кромок - рваные просветы
  const FU = { uFog: { value: 0 }, uFogC: { value: new THREE.Vector3() }, uZ: { value: 0 }, uFlow: { value: new THREE.Vector2() }, uAsp: { value: 1 } };
  const fog = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { ...U, ...FU }, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vU; void main() { vU = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tNoise; uniform float uFog, uZ, uAsp; uniform vec2 uFlow; uniform vec3 uFogC; varying vec2 vU;
float wisp(vec2 q) { return texture2D(tNoise, q * 0.55).r * 0.55 + texture2D(tNoise, q * 1.4 + 0.31).g * 0.3 + texture2D(tNoise, q * 3.3 + 0.67).b * 0.15; }
void main() {
  vec2 q = vU * vec2(uAsp, 1.0); float n = 0.0, wsum = 0.0;
  for (int i = 0; i < 2; i++) { float s = fract(uZ + float(i) * 0.5), w = sin(s * 3.1416); /* наезд: клочья растут из центра к краям, два слоя со сдвигом фазы */
    n += wisp(q / mix(0.35, 2.2, s * s) + uFlow + float(i) * 0.37) * w; wsum += w; }
  n /= max(wsum, 1e-3);
  float a = smoothstep(1.0 - uFog * 1.25, 1.25 - uFog * 1.25 + 0.35, n + 0.25 * uFog); a = mix(a, 1.0, smoothstep(0.75, 1.0, uFog)) * min(1.0, uFog * 1.6);
  gl_FragColor = vec4(uFogC * (0.7 + 0.6 * n * n + 0.15 * n), a * 0.97);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` }));
  fog.frustumCulled = false; fog.renderOrder = 1000; group.add(fog);

  // ── струи дождя вокруг камеры: ящик 160 × 120 × 160 м, каждая струя - отрезок вдоль скорости капли относительно камеры ──
  const N = phone ? 2400 : 6000, seed = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) seed[i] = Math.random();
  const rg = new THREE.InstancedBufferGeometry(), rq = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  rg.index = rq.index; rg.setAttribute('position', rq.getAttribute('position')); rg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 3)); rg.instanceCount = N;
  const rain = new THREE.Mesh(rg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: `
uniform vec3 uCam, uCamV; uniform float uT, uRain; attribute vec3 aSeed; varying float vA, vX;
${ATMO_GLSL}
void main() {
  const vec3 B = vec3(160.0, 120.0, 160.0); float fs = 0.55 + 0.6 * aSeed.y; /* крупные капли ~11 м/с, мелкие ~5 */
  vec2 gu = vec2(1.8 + 1.1 * sin(uT * 0.7) + 0.5 * sin(uT * 2.3 + 1.0), 0.6 + 0.8 * sin(uT * 0.45 + 2.0)); /* порывы ветра: наклон струй 10-20° */
  vec3 vr = vec3(gu.x, -9.5 * fs, gu.y);
  vec3 q = aSeed * B + vec3(gu.x * uT, -9.5 * fs * uT, gu.y * uT); vec3 l = mod(q - uCam + B * 0.5, B) - B * 0.5; vec3 P = uCam + l;
  vec3 rel = vr - uCamV; float sp = length(rel); vec3 dir = rel / max(sp, 1e-3);
  float len = clamp(sp * 0.016, 0.35, 9.0), dist = length(l);
  vec3 side = normalize(cross(dir, P - uCam + vec3(1e-3))); float w = max(0.007, dist * 0.0008);
  vec3 wp = P + dir * len * (position.y - 0.5) + side * position.x * w;
  vX = position.x * 2.0; vA = uRain * 0.2 * smoothstep(1.0, 4.0, dist) * mix(1.0, 0.35, smoothstep(2.0, 40.0, sp)) /* быстрая смазанная капля бледнее */ * (1.0 - smoothstep(55.0, 80.0, dist)) * step(P.y, uDeck) * min(1.0, 3.0 / len + 0.35) * (0.35 + 0.95 * fract(aSeed.z * 7.31)); /* своя яркость у каждой */
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`, fragmentShader: `
uniform vec3 uAmb; uniform float uFlash; varying float vA, vX;
void main() { float a = vA * (1.0 - vX * vX); if (a < 0.003) discard; gl_FragColor = vec4(uAmb * 2.2 + vec3(0.03) + vec3(uFlash * 2.0), a * 1.1);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` }));
  rain.frustumCulled = false; rain.renderOrder = 300; rain.userData.fullRes = true; group.add(rain); /* тонкие струи - в полном разрешении (в половинном пропадают) */
  // ── пелена ливня вокруг камеры (Mark: дождь «статичной картинкой»): два цилиндра 45 и 120 м, по ним вниз бегут штрихи со скоростью капель,
  // снос ветром; при полёте быстрые струи проносятся мимо, а стена дождя видимо падает ──
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0);
  // слои 6, 18, 55 м (Mark: «как под зонтиком» - пелена была только дальше 45 м): ближе - тоньше, короче, быстрее; [R, высота, сила, штрихов на метр (клеток шума), длина штриха м, скорость м/с]
  for (const [R, Hh, k, F, L, V] of [[6, 24, 0.4, 40, 0.6, 11], [18, 60, 0.55, 14, 1.8, 12], [55, 170, 0.65, 4.5, 5, 13]]) {
    const cm = new THREE.Mesh(cyl, new THREE.ShaderMaterial({ uniforms: { ...U, uR: { value: R }, uHh: { value: Hh }, uK: { value: k }, uF: { value: F }, uL: { value: L }, uV: { value: V } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `
uniform vec3 uCam; uniform float uR, uHh; varying vec2 vC; varying float vY; varying vec3 vAT, vAL;
${ATMO_GLSL}
void main() { vec3 wp = uCam + vec3(position.x * uR, (position.y - 0.45) * uHh, position.z * uR); vC = vec2(atan(position.z, position.x) * uR, wp.y); vY = position.y;
  atmoVert(wp, uCam, vAT, vAL); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`, fragmentShader: `
uniform sampler2D tNoise; uniform float uT, uRain, uFlash, uK, uDeck, uF, uL, uV; uniform vec3 uAmb; varying vec2 vC; varying float vY; varying vec3 vAT, vAL;
void main() {
  /* струи - вытянутые по вертикали пятна шума: нерегулярные по ширине, длине и яркости; два слоя - 12 и 17 м/с (с учётом смаза); косит ветром */
  float sl = 0.2 + 0.08 * sin(uT * 0.4), x = vC.x + vC.y * sl;
  float ys = 0.03125 / uL; /* клетка шума (1/32) = длина штриха */
  float n1 = texture2D(tNoise, vec2(x * uF * 0.03125 * 0.9, vC.y * ys + uT * uV * ys)).r;
  float n2 = texture2D(tNoise, vec2(x * uF * 0.03125 * 1.7 + 0.37, vC.y * ys * 1.4 + uT * uV * 1.25 * ys * 1.4)).g;
  float st = smoothstep(0.62, 0.86, n1) * 0.75 + smoothstep(0.66, 0.9, n2) * 0.55;
  float wave = texture2D(tNoise, vec2(vC.x * 0.0035 + uT * 0.035, uT * 0.021 + uK)).b; /* волны ливня: то гуще, то реже */
  float a = st * (0.25 + 1.1 * smoothstep(0.25, 0.75, wave));
  a *= 0.2 * uK * uRain * smoothstep(0.0, 0.15, vY) * (1.0 - smoothstep(0.85, 1.0, vY)) * step(vC.y, uDeck);
  if (a < 0.003) discard;
  gl_FragColor = vec4((uAmb * 2.2 + vec3(uFlash * 1.5)) * vAT + vAL, a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` }));
    cm.frustumCulled = false; cm.renderOrder = 299; group.add(cm);
  }

  // ── брызги от капель на земле вокруг камеры (Mark: дождь «не взаимодействует с окружением»): кольца расходятся и гаснут за 0,4-0,8 с ──
  const NS = phone ? 160 : 360, ss = new Float32Array(NS * 3); for (let i = 0; i < NS * 3; i++) ss[i] = Math.random();
  const spg = new THREE.InstancedBufferGeometry(), spq = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); spg.index = spq.index; spg.setAttribute("position", spq.getAttribute("position")); spg.setAttribute("aS", new THREE.InstancedBufferAttribute(ss, 3)); spg.instanceCount = NS;
  const SPU = { uGY: { value: 0 }, uSpl: { value: 0 } };
  const splash = new THREE.Mesh(spg, new THREE.ShaderMaterial({ uniforms: { ...U, ...SPU }, transparent: true, depthWrite: false, vertexShader: `
uniform vec3 uCam; uniform float uT, uGY; attribute vec3 aS; varying vec2 vQ; varying float vPh;
float hh(float x) { return fract(sin(x * 78.233) * 43758.5453); }
void main() {
  float P = 0.4 + 0.4 * aS.z, k = uT / P + aS.x * 17.0, cyc = floor(k); vPh = fract(k);
  vec2 o = (vec2(hh(cyc + aS.y * 31.0), hh(cyc * 1.37 + aS.x * 11.0)) * 2.0 - 1.0) * 28.0; /* каждый раз - новое место в 28 м от камеры */
  float r = 0.06 + 0.32 * vPh; vQ = position.xz * 0.5;
  vec3 wp = vec3(uCam.x + o.x, uGY + 0.03, uCam.z + o.y) + vec3(position.x, 0.0, position.z) * r;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`, fragmentShader: `
uniform vec3 uAmb; uniform float uFlash, uSpl, uRain; varying vec2 vQ; varying float vPh;
void main() { float d = length(vQ) * 2.0; float ring = smoothstep(0.62, 0.86, d) * (1.0 - smoothstep(0.88, 1.0, d)) + (1.0 - smoothstep(0.0, 0.35, d)) * (1.0 - smoothstep(0.0, 0.25, vPh)) * 0.8; /* кольцо + всплеск в центре в начале */
  float a = ring * (1.0 - vPh) * (1.0 - vPh) * 0.55 * uSpl * uRain; if (a < 0.004) discard;
  gl_FragColor = vec4(uAmb * 2.4 + vec3(uFlash * 1.5), a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` }));
  splash.frustumCulled = false; splash.renderOrder = 298; group.add(splash);

  // ── полосы ливня под мощными облаками поля (кучево-мощные и кучево-дождевые: номера 7, 8, 11) ──
  const R = 8, NC = (R * 2 + 1) ** 2, cid = new Float32Array(NC * 2); let qn = 0;
  const cells = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) cells.push([i, j]);
  cells.sort((a, b) => (b[0] * b[0] + b[1] * b[1]) - (a[0] * a[0] + a[1] * a[1])); for (const [i, j] of cells) { cid[qn++] = i; cid[qn++] = j; }
  const sg = new THREE.InstancedBufferGeometry(), sq = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  sg.index = sq.index; sg.setAttribute('position', sq.getAttribute('position')); sg.setAttribute('aId', new THREE.InstancedBufferAttribute(cid, 2)); sg.instanceCount = NC;
  const SU = { ...U, uGC: { value: new THREE.Vector2() } };
  const shafts = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: SU, transparent: true, depthWrite: false, vertexShader: `
uniform vec3 uCam; uniform vec2 uGC; uniform float uRain; attribute vec2 aId; varying vec2 vUv; varying float vSeed, vA; varying vec3 vAT, vAL;
${ATMO_GLSL}
${CLOUD_GLSL}
void main() {
  vec2 cell = uGC + aId; vec4 c = cloudOf(cell); float k = cloudPick(cell).x;
  bool big = abs(k - 11.0) < 0.5 || ((abs(k - 7.0) < 0.5 || abs(k - 8.0) < 0.5) && fract(cell.x * 0.37 + cell.y * 0.71) < 0.4); /* ливень - под кучево-дождевыми и частью мощных кучевых */
  if (c.z <= 0.0 || uRain <= 0.0 || !big) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 base = vec3(c.x, 0.0, c.y); vec3 v = uCam - base; v.y = 0.0; vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), normalize(v + vec3(1e-3))));
  float W = c.z * (k > 10.5 ? 0.55 : 0.7), top = uCBase + 80.0, bot = -50.0;
  vec3 wp = base + rt * position.x * W + vec3(0.0, mix(bot, top, position.y), 0.0);
  vUv = vec2(position.x, position.y); vSeed = fract(dot(cell, vec2(0.37, 0.61)));
  vA = smoothstep(W * 0.4, W * 0.4 + 1500.0, length(v)); atmoVert(vec3(base.x, top * 0.5, base.z), uCam, vAT, vAL);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`, fragmentShader: `
uniform sampler2D tNoise; uniform float uT, uRain; varying vec2 vUv; varying float vSeed, vA; varying vec3 vAT, vAL;
${ATMO_GLSL}
void main() {
  float s = texture2D(tNoise, vec2(vUv.x * 2.2 + vSeed * 5.0, vUv.y * 0.18 + uT * 0.06)).r * 0.6 + texture2D(tNoise, vec2(vUv.x * 7.0 + vSeed, vUv.y * 0.5 + uT * 0.2)).g * 0.4;
  float a = (1.0 - vUv.x * vUv.x * 4.0) * smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.75, vUv.y) * smoothstep(0.4, 0.8, s) * 0.32 * vA * uRain;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uOvcC * 0.75 * vAT + vAL + vec3(uFlash * 0.6), a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` }));
  shafts.frustumCulled = false; shafts.renderOrder = 190; group.add(shafts);

  // ── молния: ломаная от кромки слоя к земле с 2-4 ветвями, лента лицом к камере (ядро + ореол), мерцает 3-4 импульсами ──
  const BU = { ...U, uBolt: { value: 0 } };
  const boltMat = (w, a) => new THREE.ShaderMaterial({ uniforms: { ...BU, uW: { value: w }, uA: { value: a } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `
uniform vec3 uCam; uniform float uW; attribute vec3 aA, aB; attribute float aS, aT, aWk; varying float vS;
void main() { vec3 P = mix(aA, aB, aT), d = aB - aA; vec3 side = normalize(cross(d, P - uCam)); vS = aS; gl_Position = projectionMatrix * viewMatrix * vec4(P + side * aS * uW * aWk, 1.0); }`,
    fragmentShader: `uniform float uBolt, uA; varying float vS; void main() { float a = (1.0 - vS * vS) * uBolt * uA; gl_FragColor = vec4(vec3(0.75, 0.82, 1.0) * 6.0 * a, a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
  const boltCore = new THREE.Mesh(new THREE.BufferGeometry(), boltMat(2.5, 1)), boltGlow = new THREE.Mesh(boltCore.geometry, boltMat(28, 0.25));
  for (const m of [boltCore, boltGlow]) { m.frustumCulled = false; m.renderOrder = 400; group.add(m); }
  function makeBolt(x, z, y0, y1) {
    const segs = []; const walk = (p, dir, len, n, wk, depth) => { let a = p.clone(); for (let i = 0; i < n; i++) {
      const b = a.clone().add(dir.clone().multiplyScalar(len / n)).add(new THREE.Vector3((Math.random() - 0.5) * len / n * 0.9, 0, (Math.random() - 0.5) * len / n * 0.9)); segs.push([a, b, wk]);
      if (depth < 2 && Math.random() < 0.07) walk(b.clone(), new THREE.Vector3((Math.random() - 0.5) * 1.2, -0.6, (Math.random() - 0.5) * 1.2).normalize(), len * (0.15 + Math.random() * 0.2), 10, wk * 0.45, depth + 1);
      a = b; } };
    walk(new THREE.Vector3(x, y0, z), new THREE.Vector3(0, -1, 0), y0 - y1, 38, 1, 0);
    const n = segs.length, A = new Float32Array(n * 4 * 3), Bv = new Float32Array(n * 4 * 3), S = new Float32Array(n * 4), T = new Float32Array(n * 4), Wk = new Float32Array(n * 4), I = [];
    segs.forEach(([a, b, wk], i) => { for (let k = 0; k < 4; k++) { const o = i * 4 + k; a.toArray(A, o * 3); b.toArray(Bv, o * 3); S[o] = k & 1 ? 1 : -1; T[o] = k < 2 ? 0 : 1; Wk[o] = wk; } const o = i * 4; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3)); g.setAttribute('aA', new THREE.BufferAttribute(A, 3)); g.setAttribute('aB', new THREE.BufferAttribute(Bv, 3));
    g.setAttribute('aS', new THREE.BufferAttribute(S, 1)); g.setAttribute('aT', new THREE.BufferAttribute(T, 1)); g.setAttribute('aWk', new THREE.BufferAttribute(Wk, 1)); g.setIndex(I);
    boltCore.geometry.dispose(); boltCore.geometry = boltGlow.geometry = g;
  }

  let on = false, t = 0, next = 3, flashT = -1, pulses = [], dist = 1e9; const camPrev = new THREE.Vector3(), ambBase = new THREE.Vector3(), tmp = new THREE.Vector3();
  function strike(cam, a0, d0) { // a0, d0 - направление (рад, от +x) и расстояние, м (проверка); иначе случайно
    const a = a0 ?? Math.random() * Math.PI * 2, d = d0 ?? 1500 + Math.random() * 9000, x = cam.position.x + Math.cos(a) * d, z = cam.position.z + Math.sin(a) * d;
    makeBolt(x, z, U.uDeck.value + 100, ground(x, z)); U.uFlashP.value.set(x, 0, z); dist = Math.hypot(x - cam.position.x, z - cam.position.z);
    if (api.onStrike) api.onStrike(dist); // гром - у хозяина (звук)
    flashT = 0; pulses = [0, 0.07 + Math.random() * 0.05, 0.18 + Math.random() * 0.08, 0.32 + Math.random() * 0.15].slice(0, 2 + Math.floor(Math.random() * 3));
    next = 2.5 + Math.random() * 7;
  }
  // каждый кадр: cam - камера, dt - с
  function update(cam, dt) {
    const want = U.uOvc.value > 0; if (want !== on) { on = want; group.visible = on; U.uRain.value = on ? 1 : 0; if (!on) { U.uFlash.value = 0; } }
    { const W = U0.uWind.value; W.w += dt; W.z += ((on ? 0.85 : 0.12) - W.z) * Math.min(1, dt * 0.25); const a = 0.32 + 0.25 * Math.sin(W.w * 0.013); W.x = Math.cos(a); W.y = Math.sin(a); } // ветер растительности: сила плавно меняется со сменой погоды, направление медленно гуляет (то же, что у косых струй дождя)
    if (!on) return;
    t += dt; U.uT.value = t; { const gy = ground(cam.position.x, cam.position.z); SPU.uGY.value = gy; SPU.uSpl.value = 1 - Math.min(1, Math.max(0, (cam.position.y - gy - 25) / 50)); splash.visible = SPU.uSpl.value > 0; } /* брызги - только у земли */ SU.uGC.value.set(Math.floor((cam.position.x - U.uCWind.value.x * U.uCT.value) / 2500), Math.floor((cam.position.z - U.uCWind.value.y * U.uCT.value) / 2500));
    U.uCamV.value.copy(cam.position).sub(camPrev).divideScalar(Math.max(dt, 1e-3)); if (U.uCamV.value.length() > 2000) U.uCamV.value.set(0, 0, 0); camPrev.copy(cam.position);
    deck.position.set(Math.round(cam.position.x / 2000) * 2000, U.uDeck.value, Math.round(cam.position.z / 2000) * 2000);
    const under = cam.position.y < U.uDeck.value; deck.renderOrder = under ? 150 : 250; deck.material.depthWrite = true; // слой почти непрозрачен: пишет глубину - башни облаков над ним закрыты снизу, под ним - сверху
    // мгла в толще слоя
    const inL = Math.min(1, Math.max(0, Math.min(cam.position.y - U.uDeck.value + 220, U.uDeck.value + DECK_TH - cam.position.y + 60) / 280)), fm = fog.material.uniforms;
    { const sp = U.uCamV.value.length(); FU.uZ.value = (FU.uZ.value + dt * Math.min(3, sp / 180)) % 1; FU.uFlow.value.x += dt * U.uCamV.value.y * 0.0004; FU.uAsp.value = innerWidth / innerHeight; } fm.uFog.value = inL * U.uOvc.value; const lift = Math.min(1, Math.max(0, (cam.position.y - U.uDeck.value) / DECK_TH)); fm.uFogC.value.copy(U.uOvcC.value).multiplyScalar(1 + lift * 1.6 + U.uFlash.value * 3); fog.visible = inL > 0.01;
    // молнии
    if (flashT < 0 && (next -= dt) <= 0) strike(cam);
    if (U.uFlash.value === 0) ambBase.copy(U.uAmb.value);
    if (flashT >= 0) {
      flashT += dt; let b = 0; for (const p of pulses) { const q = flashT - p; if (q >= 0 && q < 0.09) b = Math.max(b, 1 - q / 0.09); }
      const near = 1 / (1 + dist / 3500); U.uFlash.value = b * near; BU.uBolt.value = b; boltCore.visible = boltGlow.visible = b > 0.01;
      U.uAmb.value.copy(ambBase).multiplyScalar(1 + b * near * 2.2);
      if (flashT > pulses[pulses.length - 1] + 0.1) { flashT = -1; U.uFlash.value = 0; BU.uBolt.value = 0; U.uAmb.value.copy(ambBase); boltCore.visible = boltGlow.visible = false; }
    } else { boltCore.visible = boltGlow.visible = false; }
  }
  // болтанка для самолёта: 0…1 (сильнее под слоем и у облаков, в толще слоя - сильнее всего)
  // сила дождя на высоте y, 0…1 (звук по фонарю): под слоем - льёт, в толще - слабее, над ним - нет
  function rainAt(y) { if (!on) return 0; const d = U.uDeck.value; return y < d ? 1 : y < d + DECK_TH ? 0.5 : 0; }
  function turbAt(y) { if (!on) return 0; const d = U.uDeck.value; return y < d ? 0.55 + 0.25 * Math.min(1, y / d) : y < d + DECK_TH ? 1 : 0.2; }
  const api = { group, update, turbAt, rainAt, strike, onStrike: null };
  return api;
}
