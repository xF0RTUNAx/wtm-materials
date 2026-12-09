// Стрельба малокалиберных зениток (своё, Blender: Эффекты/Стрельба, ПАСПОРТ.json, 2026-12-08): вспышка у дульного тормоза (вид сбоку и с торца),
// трассер (голова + полоса послесвечения), дым у среза. Калибр съёмки - 30 мм; другие калибры - множитель размеров (CAL).
// Вспышка и трассер - предумноженная альфа (One / OneMinusSrcAlpha), дым - обычная альфа; рисуются после непрозрачного: дым → трассеры → вспышки.
/* global THREE */
import { ktxOn, ktxLoadUrl } from './ktx.js?v=20261209a';

// установки: срезы стволов в осях машины (нос −Z, стволы в покое горизонтальны; из узлов TG_muz_* / PS_muz_* и по геометрии стволов),
// k - калибр / 30 мм, fl - вид вспышки: A - дульный тормоз (боковые языки), B - пламегаситель
const MUZ = {
  tunguska: { p: [[-0.75, 2.7, -2.765], [0.75, 2.7, -2.765], [-0.85, 2.7, -2.765], [0.85, 2.7, -2.765]], k: 1, fl: 'A' },
  pantsir: { p: [[-0.77, 3.64, -1.7], [0.77, 3.64, -1.7], [-0.77, 3.48, -1.7], [0.77, 3.48, -1.7]], k: 1, fl: 'A' }, // башня в бою повёрнута на 180° (prepare.js pose)
  zsu234: { p: [[-0.196, 1.788, -3.025], [0.133, 2.108, -2.708], [0.196, 1.788, -3.025], [-0.133, 2.108, -2.708]], k: 0.77, fl: 'A' },
  zu23: { p: [[-0.11, 0.88, -2.3], [0.11, 0.88, -2.3]], k: 0.77, fl: 'B' },
  gepard: { p: [[-0.858, 2.316, -3.82], [0.858, 2.316, -3.82]], k: 1.17, fl: 'A' },
  skyguard: { p: [[-0.13, 1.36, -4.33], [0.13, 1.36, -4.33]], k: 1.17, fl: 'A' },
  m163: { p: [[0, 2.264, -2.016]], k: 0.67, fl: 'B' }, // блок из шести стволов крутится - срез на его оси
  phalanx: { p: [[0, 3.17, -1.95]], k: 0.67, fl: 'B' }, // M61 20 мм (своя модель на грузовике, дуло блока стволов из паспорта)
  skynex: { p: [[0, 2.1, -3.4]], k: 1.17, fl: 'A' }, // револьверная 35 мм (процедурная модель: ствол 3,6 м от цапф)
};
// нет своей записи - один срез на 2 м впереди цапф люльки
export const gunMuzzles = (key) => MUZ[key] || { p: null, k: 0.77, fl: 'A' };

// свет: kA - доля закрытия фона, s - сила (вспышка / трассер); дым - оттенок (свет сцены - из units-render)
const TONE = {
  day: { kA: 0.55, sF: 1.15, sT: 1.25, smoke: [0.62, 0.6, 0.57] },
  evening: { kA: 0.55, sF: 1.15, sT: 1.25, smoke: [0.5, 0.47, 0.44] },
  night: { kA: 0.25, sF: 1.3, sT: 1.5, smoke: [0.4, 0.38, 0.36] },
};
const SMOKE_T = [0, 0.0417, 0.0833, 0.125, 0.1667, 0.2083, 0.25, 0.2917, 0.3333, 0.375, 0.4167, 0.4583, 0.5, 0.5417, 0.5833, 0.6667];
const SMOKE_V = [{ s: 2.943, a: [0.303, 0.5239] }, { s: 3.008, a: [0.2979, 0.5] }, { s: 3.04, a: [0.2955, 0.5139] }];
const HOLD = 1.6, FLASH_DT = 0.0167;

const FOG = `uniform vec3 uFog; uniform float uFogD; float fogK(vec3 p) { float d = length(p - cameraPosition) * uFogD; return 1.0 - exp(-d * d); }`;
// вспышка сбоку: осевой билборд вдоль ствола (срез - в u = 0,225), с торца - обычный билборд; доля бокового вида по углу к камере
const VS_FLASH = `attribute vec4 iP, iA, iV; varying vec2 vUv; varying float vW, vF; ${FOG}
void main() {
  vec3 A = normalize(iA.xyz), E = normalize(cameraPosition - iP.xyz);
  float side = 1.0 - smoothstep(0.6, 0.95, abs(dot(A, E))), age = iA.w, fr = min(2.0, floor(age / ${FLASH_DT}));
  float u = position.x + 0.5, v = position.y + 0.5;
  vUv = vec2((fr + u) / 3.0, 1.0 - (iV.x + 1.0 - v) / 6.0); vF = fogK(iP.xyz);
#ifdef SIDE
  vec3 Wd = cross(A, E); float wl = length(Wd); Wd = wl > 1e-4 ? Wd / wl : vec3(0.0, 1.0, 0.0);
  vec3 p = iP.xyz + A * (u - 0.225) * 2.0 * iP.w + Wd * (v - 0.5) * iV.y * iP.w;
  vW = side * iV.w; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
#else
  float c = cos(iV.z), s = sin(iV.z); vec2 q = mat2(c, s, -s, c) * position.xy * 1.4 * iP.w;
  vec4 vp = viewMatrix * vec4(iP.xyz, 1.0); vp.xy += q;
  vW = (1.0 - side) * iV.w; gl_Position = projectionMatrix * vp;
#endif
  if (age >= 0.05 || vW < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
// трассер: голова - билборд не мельче 32 px при высоте экрана 1080, полоса - вдоль скорости, длина |v| × 0,025 с (не длиннее пройденного), не уже 8 px
const VS_TR = `attribute vec4 iP, iA, iV; varying vec2 vUv; varying float vW, vF; uniform float uTime; ${FOG}
void main() {
  float u = position.x + 0.5, v = position.y + 0.5, age = iA.w;
  vec4 vp = viewMatrix * vec4(iP.xyz, 1.0); float px = 2.0 * max(1.0, -vp.z) / (1080.0 * projectionMatrix[1][1]); // метров на «пиксель» экрана высотой 1080
  vW = smoothstep(0.012, 0.032, age) * iV.z; vF = fogK(iP.xyz);
#ifdef HEAD
  float fr = mod(floor(uTime * 30.0 + iV.y), 4.0); vUv = vec2((fr + u) / 4.0, v);
  vp.xy += position.xy * max(iP.w, 32.0 * px); gl_Position = projectionMatrix * vp;
#else
  vec3 D = normalize(iA.xyz), E = normalize(cameraPosition - iP.xyz), Wd = cross(D, E); float wl = length(Wd); Wd = wl > 1e-4 ? Wd / wl : vec3(0.0, 1.0, 0.0);
  float L = min(iV.x * 0.025, iV.x * age) / 0.94, w = max(0.32 * iP.w, 8.0 * px);
  vec3 p = iP.xyz + D * (v - 0.94) * L + Wd * (u - 0.5) * w; vUv = vec2(u, v);
  vW *= smoothstep(0.12, 0.35, wl); // вдоль взгляда полоса - во весь экран тёмным пятном: остаётся голова
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
#endif
  if (vW < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FS_ADD = `uniform sampler2D map; uniform float uK, uS; varying vec2 vUv; varying float vW, vF;
void main() { vec4 t = texture2D(map, vUv); float k = vW * (1.0 - vF); gl_FragColor = vec4(pow(t.rgb, vec3(2.2)) * uS * k, t.a * uK * k); }`;
// дым: билборд, u клетки - вдоль ствола на экране (± случайный поворот), верх клетки - вверх; привязка - срез дула; кадры смешиваются
const VS_SMOKE = `attribute vec4 iP, iA, iV, iC; varying vec2 vUv0, vUv1; varying float vA, vX, vF; ${FOG}
vec2 cellUv(float c, float u, float vt) { float col = mod(c, 8.0), row = floor(c / 8.0); return vec2((col + u) / 8.0, 1.0 - (row + vt) / 6.0); }
void main() {
  float u = position.x + 0.5, vt = 0.5 - position.y;
  vec2 D = (viewMatrix * vec4(iA.xyz, 0.0)).xy; float dl = length(D); D = dl > 0.15 ? D / dl : vec2(1.0, 0.0);
  float c = cos(iA.w), s = sin(iA.w); D = vec2(c * D.x - s * D.y, s * D.x + c * D.y);
  vec2 U = vec2(-D.y, D.x); if (U.y < 0.0) U = -U; // верх клетки - вверх: при стволе влево клетка отражается
  vec2 o = (D * (u - iC.x) + U * (iC.y - vt)) * iP.w;
  vec4 vp = viewMatrix * vec4(iP.xyz, 1.0); vp.xy += o; gl_Position = projectionMatrix * vp;
  float f0 = floor(iV.x), f1 = min(f0 + 1.0, 15.0); vX = iV.x - f0;
  vUv0 = cellUv(iV.y * 16.0 + f0, u, vt); vUv1 = cellUv(iV.y * 16.0 + f1, u, vt); vA = iV.z; vF = fogK(iP.xyz);
}`;
const FS_SMOKE = `uniform sampler2D map; uniform vec3 uTint, uLight, uFog; varying vec2 vUv0, vUv1; varying float vA, vX, vF;
void main() { vec4 t = mix(texture2D(map, vUv0), texture2D(map, vUv1), vX); vec3 c = pow(t.rgb, vec3(2.2)) * uTint * uLight;
  gl_FragColor = vec4(mix(c, uFog, vF), t.a * vA); }`;

export function createGunFx(scene, { lo = false, maxTr = 600, maxSmoke = 320, maxFlash = 64 } = {}) {
  const web = typeof document !== 'undefined' && !!document.createElementNS;
  const fx = (n) => new URL(`./fx/${n}${lo ? '_lo' : ''}`, import.meta.url).href;
  const sheet = (n) => { // KTX2 (сырые значения) или WebP; шейдер сам переводит sRGB
    const U = { value: new THREE.Texture() }; if (!web) return U;
    const webp = () => { U.value = new THREE.TextureLoader().load(fx(n) + '.webp?v=20261209a'); };
    if (ktxOn()) ktxLoadUrl(fx(n) + '.ktx2?v=20261209a').then((t) => { U.value = t; }).catch(webp); else webp();
    return U;
  };
  const fogU = { uFog: { value: new THREE.Color() }, uFogD: { value: 0 } }, tone = { ...TONE.day };
  const mk = (n, attrs) => {
    const geo = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('position', pl.attributes.position); geo.setIndex(pl.index);
    const A = {}; for (const a of attrs) { A[a] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(a, A[a]); }
    geo.instanceCount = 0; return { geo, A };
  };
  const add = (geo, vs, fs, uni, defines, ro, premul) => {
    const mat = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { ...uni, ...fogU }, defines, transparent: true, depthWrite: false,
      ...(premul ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } : {}) });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = ro; scene.add(m); return m;
  };
  const kU = { value: tone.kA }, sFU = { value: tone.sF }, sTU = { value: tone.sT }, timeU = { value: 0 };
  // вспышки: по одной на ствол (слот), новый выстрел сменяет прежнюю
  const FL = mk(maxFlash, ['iP', 'iA', 'iV']), flashes = [];
  add(FL.geo, VS_FLASH, FS_ADD, { map: sheet('gun_flash_side'), uK: kU, uS: sFU }, { SIDE: 1 }, 1.15, true);
  add(FL.geo, VS_FLASH, FS_ADD, { map: sheet('gun_flash_end'), uK: kU, uS: sFU }, {}, 1.16, true);
  // трассеры: голова и полоса - общие данные
  const TR = mk(maxTr, ['iP', 'iA', 'iV']), tracers = [];
  add(TR.geo, VS_TR, FS_ADD, { map: sheet('tracer_streak'), uK: kU, uS: sTU, uTime: timeU }, {}, 1.1, true);
  add(TR.geo, VS_TR, FS_ADD, { map: sheet('tracer_head'), uK: kU, uS: sTU, uTime: timeU }, { HEAD: 1 }, 1.11, true);
  // дым
  const SM = mk(maxSmoke, ['iP', 'iA', 'iV', 'iC']), puffs = [];
  const tintU = { value: new THREE.Vector3(...tone.smoke) }, lightU = { value: new THREE.Vector3(1, 1, 1) };
  add(SM.geo, VS_SMOKE, FS_SMOKE, { map: sheet('gun_smoke'), uTint: tintU, uLight: lightU }, {}, 1.05, false);
  const rnd = Math.random, CP = new THREE.Vector3();
  let time = 0;
  return {
    // свет боя: night, evening / morning, остальное - день
    setTone(key) { const t = TONE[key === 'night' ? 'night' : /evening|morning|dusk|dawn/.test(key || '') ? 'evening' : 'day']; Object.assign(tone, t); kU.value = t.kA; sFU.value = t.sF; sTU.value = t.sT; tintU.value.set(...t.smoke); },
    // выстрел ствола: p - срез, d - ось ствола (мир, единичная), k - калибр / 30, fl - 'A' | 'B'; slot - вспышка ствола ({} - хозяин держит),
    // tracer / smoke - этот снаряд трассирующий / от него клуб дыма; v - начальная скорость, м/с
    shot(p, d, k, fl, slot, tracer, smoke, v, near) {
      if (near && slot) { // вспышка - только вблизи (дальше 1,5 км её не видно)
        if (!slot.f) { if (flashes.length >= maxFlash) flashes.shift(); slot.f = { p: new THREE.Vector3(), d: new THREE.Vector3() }; flashes.push(slot.f); slot.f.slot = slot; }
        const f = slot.f; f.p.copy(p); f.d.copy(d); f.age = 0; f.k = k; f.row = fl === 'B' ? 4 + (rnd() < 0.5 ? 0 : 1) : Math.floor(rnd() * 4); f.flip = rnd() < 0.5 ? -1 : 1; f.roll = rnd() * 6.283;
      }
      if (tracer) {
        if (tracers.length >= maxTr) tracers.shift();
        const s = 0.0025; // разброс ~2,5 мрад
        const t = { p: p.clone(), vel: new THREE.Vector3(d.x + (rnd() - 0.5) * s, d.y + (rnd() - 0.5) * s, d.z + (rnd() - 0.5) * s).normalize().multiplyScalar(v), v0: v, age: 0, k, ph: Math.floor(rnd() * 4) };
        tracers.push(t);
      }
      if (smoke && near) {
        if (puffs.length >= maxSmoke) puffs.shift();
        const vi = Math.floor(rnd() * 3);
        puffs.push({ p0: p.clone(), d: d.clone(), p: p.clone(), age: 0, vi, rate: 0.8 + rnd() * 0.45, s: SMOKE_V[vi].s * k * (0.8 + rnd() * 0.4), rot: (rnd() - 0.5) * 1.2 });
      }
    },
    // трасса без модели (далёкий или ещё не собранный комплекс): от точки к цели
    loose(p, d, k, v) { this.shot(p, d, k, 'A', null, true, false, v, false); },
    // освободить вспышку ствола (машина разобрана)
    drop(slot) { if (slot && slot.f) { const i = flashes.indexOf(slot.f); if (i >= 0) flashes.splice(i, 1); slot.f = null; } },
    count: () => ({ flashes: flashes.length, tracers: tracers.length, puffs: puffs.length }),
    update(dt, cam, light, fog, wind) {
      time += dt; timeU.value = time % 1000;
      if (fog) { fogU.uFog.value.copy(fog.color); fogU.uFogD.value = fog.density || 0; }
      if (light) lightU.value.copy(light);
      // вспышки
      let n = 0;
      for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i]; f.age += dt; if (f.age >= 0.05) { if (f.slot) f.slot.f = null; flashes.splice(i, 1); } }
      for (const f of flashes) { FL.A.iP.setXYZW(n, f.p.x, f.p.y, f.p.z, f.k); FL.A.iA.setXYZW(n, f.d.x, f.d.y, f.d.z, f.age); FL.A.iV.setXYZW(n, f.row, f.flip, f.roll, 1); n++; }
      FL.geo.instanceCount = n; if (n) for (const a in FL.A) FL.A[a].needsUpdate = true;
      // трассеры: v(t) = v0 (1 - 0,12 t) + g t; трассер горит 4 с, последние 0,3 с гаснет
      n = 0;
      for (let i = tracers.length - 1; i >= 0; i--) {
        const t = tracers[i]; t.age += dt; if (t.age >= 4) { tracers.splice(i, 1); continue; }
        const sp = t.vel.length(), k = Math.max(0.2, 1 - 0.12 * dt * t.v0 / Math.max(1, sp)); t.vel.multiplyScalar(k); t.vel.y -= 9.8 * dt; t.p.addScaledVector(t.vel, dt);
      }
      for (const t of tracers) { const sp = t.vel.length(); TR.A.iP.setXYZW(n, t.p.x, t.p.y, t.p.z, t.k); TR.A.iA.setXYZW(n, t.vel.x / sp, t.vel.y / sp, t.vel.z / sp, t.age); TR.A.iV.setXYZW(n, sp, t.ph, Math.min(1, (4 - t.age) / 0.3), 0); n++; }
      TR.geo.instanceCount = n; if (n) for (const a in TR.A) TR.A[a].needsUpdate = true;
      // дым: отлёт вперёд по стволу, с 0,15 с - снос ветром и лёгкий подъём; после съёмки - hold 1,6 с (растёт до ×1,8 и тает)
      const last = SMOKE_T[15];
      for (let i = puffs.length - 1; i >= 0; i--) {
        const q = puffs[i]; q.age += dt; const ts = q.age * q.rate; if (ts >= last + HOLD) { puffs.splice(i, 1); continue; }
        const w = Math.max(0, q.age - 0.15); q.p.copy(q.p0).addScaledVector(q.d, 0.6 * (1 - Math.exp(-4 * q.age)));
        if (wind) { q.p.x += wind.x * w; q.p.z += wind.z * w; } q.p.y += 0.35 * w;
      }
      if (cam && puffs.length > 1) { CP.copy(cam.position); for (const q of puffs) q.cd = q.p.distanceToSquared(CP); puffs.sort((a, b) => b.cd - a.cd); } // дальние раньше
      n = 0;
      for (const q of puffs) {
        const ts = q.age * q.rate; let f, a = 0.85, g = 1 + 0.35 * q.age;
        if (ts >= last) { const h = (ts - last) / HOLD; f = 15; a = 0.85 * Math.pow(1 - h, 1.4) * (1 - 0.35 * Math.min(1, 3 * h)); g *= 1 + 0.8 * h; }
        else { let j = 0; while (j < 14 && SMOKE_T[j + 1] <= ts) j++; f = j + (ts - SMOKE_T[j]) / (SMOKE_T[j + 1] - SMOKE_T[j]); }
        const V = SMOKE_V[q.vi];
        SM.A.iP.setXYZW(n, q.p.x, q.p.y, q.p.z, q.s * g); SM.A.iA.setXYZW(n, q.d.x, q.d.y, q.d.z, q.rot); SM.A.iV.setXYZW(n, f, q.vi, a, 0); SM.A.iC.setXYZW(n, V.a[0], V.a[1], 0, 0); n++;
      }
      SM.geo.instanceCount = n; if (n) for (const a in SM.A) SM.A[a].needsUpdate = true;
    },
    clear() { for (const f of flashes) if (f.slot) f.slot.f = null; flashes.length = tracers.length = puffs.length = 0; FL.geo.instanceCount = TR.geo.instanceCount = SM.geo.instanceCount = 0; },
  };
}
