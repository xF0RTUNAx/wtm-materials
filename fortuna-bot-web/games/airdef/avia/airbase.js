// «Авиа бой»: аэродром (свой, Свои/Аэродром Авиа боя - ВСТРАИВАНИЕ.md, ПАСПОРТ.json). Файлы - в avia/airbase/ (на стенде - ссылка на папку сборщика).
// Сторона 'e' - восток (советский), 'w' - запад (НАТО). Оси: x вдоль полос, z поперёк (север -z), начало - центр площадки, высота площадки - из world.json.
// Лоды по расстоянию камеры до центра площадки: ближе 2,6 км - LOD0 модулей + декали + арматура огней (ближе 1,6 км); до 9 км - LOD1 модулей
// и покрытия без декалей; дальше - LOD2: коробки + вид сверху (av_air_far_<s>.glb). Модули - экземпляры (InstancedMesh на модуль и лод).
// Покрытия - шестиугольная стохастическая раскладка тайлов (av_air_cover.glsl сборщика) + маска площадки; свет и даль - как у земли (atmo.js),
// тени облаков - тем же полем (clouds.js). Подвижные части пока в покое (створки, ворота, антенна).
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261201s8';
import { CLOUD_GLSL, cloudShadowJS } from './clouds.js?v=20261201s8';
import { ktxLoadUrl } from '../ktx.js?v=20261130a';
import { assetsBase } from '../offline.js?v=20261130a';

const ABX = +(new URLSearchParams(location.search).get('abx') || 0);
const KTX_V = '20261201c'; // версия сжатых текстур (tools/avia/airbase-ktx.js): поднять после пересборки - иначе телефон берёт старые из кэша
const NEAR = 2600, NEAR_PH = 1200, MID = 9000, LIGHTS = 900, DECALS = 1100, FAR = 60000; // арматура огней и декали (прозрачные слои) - только вблизи
const LIGHT_KEY = { edge: 'l_edge', thr: 'l_thr', end: 'l_end', twy: 'l_twy', app5: 'l_app5', appH: 'l_app', papi: 'papi' };

// glb: json + доступ к массивам и картинкам
function glb(buf) {
  const dv = new DataView(buf), jl = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 28 + jl;
  const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = (i) => { const a = json.accessors[i], bv = json.bufferViews[a.bufferView], C = T[a.componentType], n = NC[a.type];
    return new C(buf.slice(bin + (bv.byteOffset || 0) + (a.byteOffset || 0), bin + (bv.byteOffset || 0) + (a.byteOffset || 0) + a.count * n * C.BYTES_PER_ELEMENT)); };
  return { json, acc };
}
// матрица узла (TRS или matrix)
function nodeMat(n) {
  const m = new THREE.Matrix4(); if (n.matrix) return m.fromArray(n.matrix);
  return m.compose(new THREE.Vector3(...(n.translation || [0, 0, 0])), new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(n.scale || [1, 1, 1])));
}
// примитивы поддерева узла с матрицами относительно корня; skip(name) - не заходить
function collect(G, ni, M, out, skip) {
  const n = G.json.nodes[ni]; if (skip && skip(n.name || '')) return; const m = M.clone().multiply(nodeMat(n));
  if (n.mesh !== undefined) for (const p of G.json.meshes[n.mesh].primitives) out.push({ p, m });
  for (const c of n.children || []) collect(G, c, m, out, skip);
}
// слить примитивы в одну геометрию (позиция и нормаль - в осях корня); uv2 - если есть TEXCOORD_1
function merge(G, list) {
  let nv = 0, ni = 0; const parts = list.map(({ p, m }) => { const pos = G.acc(p.attributes.POSITION), idx = G.acc(p.indices); nv += pos.length / 3; ni += idx.length; return { p, m, pos, idx }; });
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), UV = new Float32Array(nv * 2), UV1 = new Float32Array(nv * 2), I = new Uint32Array(ni), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let o = 0, oi = 0, has1 = false;
  for (const { p, m, pos, idx } of parts) {
    const nor = G.acc(p.attributes.NORMAL), uv = p.attributes.TEXCOORD_0 !== undefined ? G.acc(p.attributes.TEXCOORD_0) : null, uv1 = p.attributes.TEXCOORD_1 !== undefined ? G.acc(p.attributes.TEXCOORD_1) : null, k = pos.length / 3;
    nm.getNormalMatrix(m);
    for (let i = 0; i < k; i++) {
      v.fromArray(pos, i * 3).applyMatrix4(m).toArray(P, (o + i) * 3); v.fromArray(nor, i * 3).applyMatrix3(nm).normalize().toArray(N, (o + i) * 3);
      if (uv) { UV[(o + i) * 2] = uv[i * 2]; UV[(o + i) * 2 + 1] = uv[i * 2 + 1]; }
      if (uv1) { has1 = true; UV1[(o + i) * 2] = uv1[i * 2]; UV1[(o + i) * 2 + 1] = uv1[i * 2 + 1]; }
    }
    for (let i = 0; i < idx.length; i++) I[oi + i] = idx[i] + o; o += k; oi += idx.length;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); if (has1) g.setAttribute('uv2', new THREE.BufferAttribute(UV1, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
  return g;
}

function tex(url, { data = false, aniso = 4, maxSize = 0 } = {}) {
  return new Promise((res, rej) => {
    const im = new Image(); im.decoding = 'async';
    im.onload = () => {
      let src = im; if (maxSize && im.width > maxSize) { const c = document.createElement('canvas'), k = maxSize / im.width; c.width = maxSize; c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); src = c; }
      const t = new THREE.Texture(src); t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso;
      t.needsUpdate = true; t.onUpdate = () => { t.image = { width: src.width, height: src.height }; }; res(t);
    };
    im.onerror = () => rej(new Error(url)); im.src = url;
  });
}

// общее для всех шейдеров аэродрома: свет солнца с тенью облаков, небо, даль
const LIGHT_V = `
uniform vec3 uCam; varying vec3 vAT, vAL, vSunC, vWP;
${ATMO_GLSL}
${CLOUD_GLSL}
void lightV(vec3 wp) { vWP = wp; atmoVert(wp, uCam, vAT, vAL); vSunC = sunAt(wp.y) * (1.0 - cloudShadow(wp, uSun)); }
/* модули: тень облаков - одно число на экземпляр (aSh, считает процессор: clouds.js cloudShadowJS) - не 3×3 клетки поля в каждой вершине */
void lightI(vec3 wp, float sh) { vWP = wp; atmoVert(wp, uCam, vAT, vAL); vSunC = sunAt(wp.y) * (1.0 - sh); }`;
const LIGHT_F = `
uniform vec3 uSun, uAmb, uCam, uSkyZ, uSkyH, uOvcC; uniform float uOvc, uFlash; varying vec3 vAT, vAL, vSunC, vWP;
vec3 sRGB(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
/* свет: солнце + небо; блеск - отражение неба (дёшево, как у воды: зенит / горизонт) по Френелю, гладкое (мокрое, лужи) - зеркальнее */
vec3 shade(vec3 alb, vec3 N, float ao, float rough) {
  vec3 V = normalize(uCam - vWP), Hh = normalize(V + uSun); float dif = max(dot(N, uSun), 0.0), NV = max(dot(N, V), 0.0);
  float gl = (1.0 - rough) * (1.0 - rough), F = (0.04 + 0.96 * pow(1.0 - NV, 5.0)) * gl;
  vec3 R = reflect(-V, N), env = mix(uSkyH, uSkyZ, clamp(R.y, 0.0, 1.0)) + uOvcC * uFlash * 3.0 * uOvc;
  float sp = pow(max(dot(N, Hh), 0.0), mix(512.0, 6.0, rough)) * gl * 2.0 * dif;
  return alb * (vSunC * dif + uAmb * (0.55 + 0.45 * N.y) * ao) * (1.0 - F) + env * F * ao + vSunC * sp;
}
vec4 outC(vec3 c, float a) { return vec4(c * vAT + vAL, a); }`;
// касательный базис по производным (у мешей нет тангенсов); в glTF зелёный канал нормали - «вверх по картинке» (-v)
const TBN = `
vec3 perturb(vec3 N, vec3 p, vec2 uv, vec3 m) {
  vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  vec3 dp2p = cross(dp2, N), dp1p = cross(N, dp1); vec3 T = dp2p * du1.x + dp1p * du2.x, B = dp2p * du1.y + dp1p * du2.y;
  float s = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12); return normalize(T * s * m.x - B * s * m.y + N * m.z);
}`;

function modMat(U, atlas) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, tC: { value: atlas.c }, tN: { value: atlas.n }, tO: { value: atlas.o } }, vertexShader: `
attribute float aSh; varying vec2 vUv; varying vec3 vN;
${LIGHT_V}
void main() {
  mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
  M = M * instanceMatrix;
  #endif
  vec4 wp = M * vec4(position, 1.0); vN = normalize(mat3(M) * normal); vUv = uv;
  lightI(wp.xyz, aSh);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`, fragmentShader: `
uniform sampler2D tC, tN, tO; varying vec2 vUv; varying vec3 vN;
${LIGHT_F}
${TBN}
void main() {
  vec4 c = texture2D(tC, vUv); vec3 orm = texture2D(tO, vUv).rgb, m = texture2D(tN, vUv).rgb * 2.0 - 1.0;
  vec3 N = normalize(vN); N = gl_FrontFacing ? N : -N; N = perturb(N, vWP, vUv, m);
  gl_FragColor = outC(shade(sRGB(c.rgb), N, orm.r, orm.g), 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
}
// забор: та же, но с вырезом по альфе атласа (сетка запада)
function fenceMat(U, atlas) { const m = modMat(U, atlas); m.fragmentShader = m.fragmentShader.replace('vec4 c = texture2D(tC, vUv);', 'vec4 c = texture2D(tC, vUv); if (c.a < 0.5) discard;'); return m; }

// покрытие: шейдер сборщика (игра/av_air_cover.glsl: стохастическая раскладка, серия износа по маске, намокание и лужи) + свет стенда
function coverMat(U, T, ex, phone, AVG, Wx) {
  const cells = ex.cells || [ex.cell], c5 = [0, 1, 2, 3, 4].map((i) => cells[Math.min(i, cells.length - 1)]), q = ex.q || [0, 0];
  return new THREE.ShaderMaterial({ defines: { AV_HEX: phone ? 0 : 1 }, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, side: THREE.DoubleSide,
    uniforms: { ...U, ...Wx, tilesColor: { value: T.tc }, tilesNrm: { value: T.tn }, siteMask: { value: T.mask }, wearMask: { value: T.wear }, cvCells: { value: c5 }, cvN: { value: cells.length },
      cvQuant: { value: new THREE.Vector2(q[0], q[1]) }, cvWear: { value: ex.wear || 0 }, cvRate: { value: ex.rate || 1.7320508 }, cvPorosity: { value: ex.porosity ?? 0.6 } }, vertexShader: `
attribute vec2 uv2; varying vec2 vUv0, vUv1;
${LIGHT_V}
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vUv0 = uv; vUv1 = uv2; lightV(wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
varying vec2 vUv0, vUv1;
${LIGHT_F}
${AVG}
void main() {
  vec3 c, n; float r; avCover(vUv0, vUv1, c, n, r); c *= 0.84; /* бетон чуть темнее: был светлее всего вокруг (Mark: «дёшево») */
  /* покрытие плоское: u - вдоль +x, v - к югу (+z); зелёный - «вверх по картинке» (-z) */
  gl_FragColor = outC(shade(c, normalize(vec3(n.x, n.z, -n.y)), 1.0, r), 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
}
// декали (резина, масло, выбоины, заплаты, кайма у грунта; разметка - paint): шейдер сборщика avDecal
function decalMat(U, D, paint, AVG, Wx, T, ex = {}, phone = false) {
  const cells = ex.cells || [0], c5 = [0, 1, 2, 3, 4].map((i) => cells[Math.min(i, cells.length - 1)]), q = ex.q || [0, 0]; /* ред. 3: плита под декалью - те же униформы, что у покрытия этого вида */
  return new THREE.ShaderMaterial({ defines: { AV_HEX: phone ? 0 : 1, AV_PAINT: paint ? 1 : 0 }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 - (paint ? 4 : 0), side: THREE.DoubleSide,
    uniforms: { ...U, ...Wx, decColor: { value: D.c }, decNrm: { value: D.n }, wearMask: { value: D.wear }, tilesColor: { value: T.tc }, tilesNrm: { value: T.tn }, siteMask: { value: T.mask },
      cvCells: { value: c5 }, cvN: { value: cells.length }, cvQuant: { value: new THREE.Vector2(q[0], q[1]) }, cvWear: { value: ex.wear || 0 }, cvRate: { value: ex.rate || 1.7320508 },
      cvPorosity: { value: ex.porosity ?? 0.6 }, cvT: { value: ex.cells ? ex.T : 0 } }, vertexShader: `
attribute vec2 uv2; varying vec2 vUv0, vUv1;
${LIGHT_V}
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vUv0 = uv; vUv1 = uv2; lightV(wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
varying vec2 vUv0, vUv1;
${LIGHT_F}
${AVG}
void main() {
  vec4 ca; vec3 n; float r; avDecal(vUv0, vUv1, AV_PAINT == 1, ca, n, r); if (ca.a < 0.01) discard; if (AV_PAINT == 1) ca.rgb *= 0.86;
  gl_FragColor = outC(shade(ca.rgb, normalize(vec3(n.x, n.z, -n.y)), 1.0, r), ca.a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
}

// вид сверху (LOD2): картинка с альфой
function topMat(U, t, order) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 - order * 4, side: THREE.DoubleSide,
    uniforms: { ...U, tD: { value: t } }, vertexShader: `
varying vec2 vUv;
${LIGHT_V}
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vUv = uv; lightV(wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
uniform sampler2D tD; varying vec2 vUv;
${LIGHT_F}
void main() { vec4 c = texture2D(tD, vUv); if (c.a < 0.01) discard; gl_FragColor = outC(shade(sRGB(c.rgb), vec3(0.0, 1.0, 0.0), 1.0, 0.85), c.a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
}

function farMat(U, t) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, uniforms: { ...U, tT: { value: t } }, vertexShader: `
varying vec2 vUv; varying vec3 vN;
${LIGHT_V}
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vUv = uv; vN = normalize(mat3(modelMatrix) * normal); lightV(wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
uniform sampler2D tT; varying vec2 vUv; varying vec3 vN;
${LIGHT_F}
void main() { vec4 c = texture2D(tT, vUv); if (c.a < 0.5) discard; vec3 N = normalize(vN); N = gl_FrontFacing ? N : -N; gl_FragColor = outC(shade(sRGB(c.rgb), N, 1.0, 0.9), 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
}

// side: 'e' / 'w'; site: { x, z, h } (world.json airs); U - общие uniforms земли (atmo + облака + uCam); phone - лёгкие текстуры
export async function createAirbase(side, site, U, { base = assetsBase() + 'avia/airbase/', kbase = assetsBase() + 'avia/airbase-ktx/', /* на сайте - из хранилища R2 (в git файлов нет), локально - из папки */ phone = false, aniso = 8, nearD = phone ? NEAR_PH : NEAR } = {}) {
  const t0 = performance.now(); const sz = phone ? 1024 : 2048, f = (n) => base + n, bin = (n) => fetch(f(n)).then((r) => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.arrayBuffer(); });
  // текстуры: сначала KTX2 (tools/avia/airbase-ktx.js → avia/airbase-ktx/), нет - PNG/JPEG сборщика
  const kx = (name, file, opts = {}) => ktxLoadUrl(`${kbase}${name}.ktx2?v=${KTX_V}`).then((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = opts.aniso ?? aniso; return t; })
    .catch(() => tex(f(file), opts));
  const [mb, gb, fb, place, atlas, tc, tn, mask, dc, AVG0, wear, dn] = await Promise.all([
    bin(`av_air_mods_${side}.glb`), bin(`av_air_ground_${side}.glb`), bin(`av_air_far_${side}.glb`), fetch(f(`av_air_place_${side}.json`)).then((r) => r.json()),
    Promise.all(['color', 'normal', 'orm'].map((k) => kx(`av_air_${side}_${k}_${sz}`, `av_air_${side}_${k}_${sz}.${k === 'color' ? 'jpg' : 'png'}`))).then(([c, n, o]) => ({ c, n, o })),
    kx(`av_air_tiles_color_${sz}`, `av_air_tiles_color_${sz}.png`), kx(`av_air_tiles_nrm_${sz}`, `av_air_tiles_nrm_${sz}.png`), kx(`av_air_mask_${side}`, `av_air_mask_${side}.png`, { aniso: 2 }),
    kx(`av_air_decals_${sz}`, `av_air_decals_${sz}.png`), fetch(f('av_air_cover.glsl?v=' + KTX_V)).then((r) => r.text()), kx(`av_air_wear_${side}`, `av_air_wear_${side}.png`, { aniso: 2 }), kx(`av_air_decals_nrm_${sz}`, `av_air_decals_nrm_${sz}.png`)]);
  // шейдер сборщика: цвет тайлов и декалей в атласах - sRGB (three r128 в своих шейдерах не переводит) - переводим в линейный здесь
  const AVG = AVG0.replace('color = C.rgb * k;', 'color = sRGB(C.rgb) * k;').replace('vec3 c = colorA.rgb;', 'vec3 c = sRGB(colorA.rgb);');
  if (AVG === AVG0) console.warn('аэродром: av_air_cover.glsl изменился - проверить перевод sRGB');
  const Wx = { avRain: { value: 0 }, avPuddle: { value: 0 } }; // погода покрытий: плёнка воды и лужи (гроза - atmo.js uOvc)
  const t1 = performance.now();
  const top = await kx(`av_air_${side}_top_${phone ? 2048 : 4096}`, `av_air_${side}_top_4096.png`, { maxSize: phone ? 2048 : 4096, aniso: 4 });
  const root = new THREE.Group(); root.position.set(site.x, site.h, site.z); root.rotation.set(-Math.atan(site.gz || 0), site.a || 0, Math.atan(site.gx || 0), 'YXZ'); root.updateMatrixWorld(); /* и наклон площадки (gx, gz - уклон вдоль местных осей) */ /* a - разворот по реальной полосе (world-real.py) */
  const sa = Math.sin(site.a || 0), ca = Math.cos(site.a || 0), toW = (x, z) => [site.x + x * ca + z * sa, site.z - x * sa + z * ca]; /* местные оси площадки → мир */
  const near = new THREE.Group(), mid = new THREE.Group(), far = new THREE.Group(), lights = new THREE.Group(), decals = new THREE.Group(), cover = new THREE.Group();
  root.add(near, mid, far, cover); near.add(lights, decals);

  // модули: узел av_air_<ключ>_<s> → <ключ>_<s>_lod0 (+ подвижные части) и <ключ>_<s>_l1
  const G = glb(mb), byKey = {}, mm = modMat(U, atlas), fm = fenceMat(U, atlas), I = new THREE.Matrix4();
  for (const ni of G.json.scenes[G.json.scene || 0].nodes) {
    const n = G.json.nodes[ni], mt = /^av_air_(.+)_[ew]$/.exec(n.name || ''); if (!mt) continue; const key = mt[1], l0 = [], l1 = [];
    collect(G, ni, I, l0, (s) => /_l1$/.test(s)); collect(G, ni, I, l1, (s) => !/^av_air_/.test(s) && !/_l1$/.test(s));
    byKey[key] = { l0: l0.length ? merge(G, l0) : null, l1: l1.length ? merge(G, l1) : null };
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1);
  const shades = []; // экземпляры с тенью облаков: [атрибут aSh, точки мира]
  const inst = (geo, list, grp, mat, noSh = false) => { /* noSh - без тени облаков (трава, конусы, ограда: тысячи экземпляров, тень на них не заметна) */ if (!geo || !list.length) return; const g2 = geo.clone(), im = new THREE.InstancedMesh(g2, mat, list.length);
    list.forEach(([x, z, hdg, veh], i) => { Q.setFromAxisAngle(Y, -(hdg - (veh ? 90 : 180)) * Math.PI / 180); im.setMatrixAt(i, M.compose(P.set(x, 0, z), Q, S1)); });
    const sh = new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1); g2.setAttribute('aSh', sh);
    if (!noSh) shades.push([sh, list.map(([x, z]) => { const [wx, wz] = toW(x, z); return [wx, site.h + 5, wz]; })]);
    im.frustumCulled = false; grp.add(im); };
  const placeBy = {}; for (const p of place.place) (placeBy[p.key] = placeBy[p.key] || []).push([p.x, p.z, p.hdg, /^v_/.test(p.key)]);
  const VEG = /^(tuft|cone)/, vegCells = []; /* ред. 3: трава и конусы - кусками 400 × 400 м, только вблизи камеры (VEG_D), в среднем слое их нет */
  for (const [k, list] of Object.entries(placeBy)) { const g = byKey[k]; if (!g) { console.warn('аэродром: нет модуля', k); continue; }
    if (VEG.test(k)) { const cells = {}; for (const p of list) { const ck = Math.floor(p[0] / 400) + ',' + Math.floor(p[1] / 400); (cells[ck] = cells[ck] || []).push(p); }
      for (const [ck, cl] of Object.entries(cells)) { const [i, j] = ck.split(',').map(Number); inst(g.l0, cl, near, mm, true); const im = near.children[near.children.length - 1]; im.name = k; vegCells.push([im, i * 400, j * 400]); } continue; }
    inst(g.l0, list, near, mm); near.children[near.children.length - 1].name = k; inst(g.l1 || g.l0, list, mid, mm); mid.children[mid.children.length - 1].name = k; } /* имена - для замеров (?abx) */
  const VEG_D = phone ? 250 : 500;
  for (const [kind, list] of Object.entries(place.lights || {})) { const g = byKey[LIGHT_KEY[kind]]; if (g) inst(g.l0, list.map(([x, z, h]) => [x, z, h || 0, false]), lights, mm); }
  if (place.fence && byKey.fence) inst(byKey.fence.l0, place.fence, near, fm, true); if (place.fence && byKey.fence) near.children[near.children.length - 1].name = 'fence';

  // покрытия + декали
  const GG = glb(gb), T = { tc, tn, mask, wear }, D = { c: dc, n: dn, wear };
  for (const n of GG.json.nodes) {
    if (n.mesh === undefined) continue; const prims = GG.json.meshes[n.mesh].primitives, m0 = nodeMat(n);
    for (const p of prims) {
      const mat = GG.json.materials[p.material] || {}, ex = mat.extras || {}, geo = merge(GG, [{ p, m: m0 }]);
      if (/decals_low/.test(n.name)) { const me = new THREE.Mesh(geo, decalMat(U, D, false, AVG, Wx, T, ex, phone)); me.renderOrder = 1; decals.add(me); }
      else if (/decals_paint/.test(n.name)) { const me = new THREE.Mesh(geo, decalMat(U, D, true, AVG, Wx, T, ex, phone)); me.renderOrder = 2; decals.add(me); }
      else { const me = new THREE.Mesh(geo, coverMat(U, T, ex, phone, AVG, Wx)); cover.add(me); }
    }
  }
  root.position.y += 0.15; // покрытие над ровной землёй площадки (ВСТРАИВАНИЕ.md)
  // дальний: коробки + вид сверху
  const FG = glb(fb); for (const n of FG.json.nodes) if (n.mesh !== undefined) { const me = new THREE.Mesh(merge(FG, FG.json.meshes[n.mesh].primitives.map((p) => ({ p, m: nodeMat(n) }))), farMat(U, top)); me.frustumCulled = false; far.add(me); }
  { // вид сверху на 8 × 4 км (альфа - где покрытия и постройки): плоскостью на площадке, только в LOD2; север (-z) - верх картинки
    const g = new THREE.PlaneGeometry(8000, 4000).rotateX(-Math.PI / 2), uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const me = new THREE.Mesh(g, topMat(U, top, 0)); me.renderOrder = 1; me.frustumCulled = false; far.add(me);
  }
  // свечение огней (Mark 2026-12-01: «мигающие огни в закат или грозу»): точки в местах арматуры, цвет по типу (края - белые, торец - зелёный,
  // конец - красный, рулёжки - синие), «бегущий огонь» подхода (вспышка бежит к торцу дважды в секунду), импульсные огни торца (раз в секунду),
  // PAPI - белый выше глиссады 3°, красный ниже. Яркость - от света сцены: днём не видно, в сумерки, грозу и под тучами - видно издалека
  const glow = (() => {
    const LC = { edge: [1, 0.93, 0.78], thr: [0.35, 1, 0.45], end: [1, 0.22, 0.16], twy: [0.3, 0.55, 1], app5: [1, 0.95, 0.85], appH: [1, 1, 1], papi: [1, 1, 1] };
    const KIND = { app5: 1, appH: 2, papi: 3 }, pos = [], col = [], kd = [], sq = [], RW = place.runways || [];
    for (const [kind, list] of Object.entries(place.lights || {})) {
      const near0 = (x, z) => RW.reduce((b, r) => (Math.abs(z - r.z) < Math.abs(z - b.z) ? r : b), RW[0] || { z: 0, x0: 0, x1: 0 });
      list.forEach(([x, z], i) => { const r = near0(x, z), thrX = Math.abs(x - r.x0) < Math.abs(x - r.x1) ? r.x0 : r.x1; pos.push(x, 0.5, z); col.push(...(LC[kind] || LC.edge)); kd.push(KIND[kind] || 0);
        sq.push(kind === 'app5' ? Math.abs(x - thrX) / 30 : kind === 'papi' ? Math.round(Math.abs(z - r.z) / 9) % 4 : 0); }); // подход - номер от торца; PAPI - номер от оси полосы
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(kd, 1)); g.setAttribute('aSeq', new THREE.Float32BufferAttribute(sq, 1));
    const GU = { uT: { value: 0 }, uK: { value: 0 }, uCamL: { value: new THREE.Vector3() }, uPx: { value: 1 } };
    const m = new THREE.ShaderMaterial({ uniforms: GU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `
uniform float uT, uK, uPx; uniform vec3 uCamL; attribute vec3 aCol; attribute float aKind, aSeq; varying vec3 vC; varying float vI;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z, I = 1.0; vec3 c = aCol;
  if (aKind > 0.5 && aKind < 1.5) { float ph = fract(uT * 2.0 + aSeq / 34.0); I = 0.25 + 3.0 * step(ph, 0.07); } /* «бегущий огонь»: вспышка бежит от дальнего к торцу */
  else if (aKind > 1.5 && aKind < 2.5) { I = 3.0 * step(fract(uT), 0.06); } /* импульсные огни торца */
  else if (aKind > 2.5) { vec3 v = uCamL - position; float ang = degrees(atan(v.y, length(v.xz))); c = ang > 2.5 + aSeq * 0.33 ? vec3(1.0, 0.95, 0.9) : vec3(1.0, 0.15, 0.1); } /* PAPI по углу глиссады */
  vC = c; vI = I * uK; gl_PointSize = clamp(2600.0 / max(d, 1.0), 2.0, 16.0) * uPx * (aKind > 0.5 && aKind < 2.5 ? 1.25 : 1.0);
  gl_Position = projectionMatrix * mv;
}`, fragmentShader: `
varying vec3 vC; varying float vI;
void main() { vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0; if (r > 1.0) discard; gl_FragColor = vec4(vC * vI * (exp(-r * 3.5) + 0.25 * (1.0 - r)), 1.0); }` });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 300; root.add(pts); return { pts, GU };
  })();
  for (const o of [...near.children, ...mid.children, ...cover.children, ...decals.children, ...lights.children]) o.frustumCulled = false;

  const t2 = performance.now(); console.log('аэродром', side, 'загрузка', Math.round(t1 - t0), 'мс, сборка', Math.round(t2 - t1), 'мс');
  let lod = -1, tPrev = performance.now(), shT = 0, shI = 0, shJ = 0, first = true; const C = new THREE.Vector3();
  function update(cam) {
    // дождь: плёнка воды - быстро (≈ 20 с), лужи копятся медленно (≈ 3 мин) и сохнут ещё медленнее
    const now = performance.now(), dt = Math.min(0.2, (now - tPrev) / 1000); tPrev = now; const rain = U.uOvc.value > 0 ? 1 : 0;
    if (first) { first = false; Wx.avRain.value = Wx.avPuddle.value = rain; } /* бой, начатый в дождь, - сразу мокрый (лужи не копятся 3 минуты на глазах) */
    Wx.avRain.value += (rain - Wx.avRain.value) * Math.min(1, dt / (rain ? 20 : 60)); Wx.avPuddle.value += (rain - Wx.avPuddle.value) * Math.min(1, dt / (rain ? 180 : 600));
    C.set(site.x, site.h, site.z); const ex = cam.position.x - site.x, ez = cam.position.z - site.z, dx = Math.max(0, Math.abs(ex * ca - ez * sa) - 3500), dz = Math.max(0, Math.abs(ex * sa + ez * ca) - 1600);
    const d = Math.hypot(dx, dz, cam.position.y - site.h); // до прямоугольника площадки
    const l = d < nearD ? 0 : d < MID ? 1 : d < FAR ? 2 : 3; /* телефон: подробные модели только до 1,2 км (замер iPhone: аэродром стоил ~3 мс с 2 км) */
    if (l !== lod) { lod = l; near.visible = l === 0; mid.visible = l === 1; cover.visible = l <= 1; far.visible = l === 2; root.visible = l < 3; }
    if (l === 0) { lights.visible = d < LIGHTS && !(phone && U.uSun.value.y > 0.25 && U.uOvc.value < 0.5); decals.visible = d < DECALS; /* телефон ясным днём - без арматуры огней (~62 тыс. тр., замер iPhone ~2 мс; днём её почти не видно) */
      const lx = ex * ca - ez * sa, lz = ex * sa + ez * ca, hy = cam.position.y - site.h; /* камера в осях площадки */
      for (const [im, x0, z0] of vegCells) im.visible = Math.hypot(Math.max(0, x0 - lx, lx - x0 - 400), Math.max(0, z0 - lz, lz - z0 - 400), hy) < VEG_D; }
    { const sy = U.uSun.value.y, k = Math.max(1 - Math.min(1, Math.max(0, (sy - 0.04) / 0.3)), Math.min(1, U.uOvc.value * 1.2)); glow.GU.uK.value = k; glow.pts.visible = k > 0.03; /* свечение огней - в сумерки, грозу, под тучами */
      if (k > 0.03) { glow.GU.uT.value = now / 1000; glow.GU.uCamL.value.copy(cam.position); root.worldToLocal(glow.GU.uCamL.value); glow.GU.uPx.value = Math.min(2, window.devicePixelRatio || 1); } }
    if (ABX) { if (ABX & 1) cover.visible = false; if (ABX & 2) mid.visible = false; if (ABX & 4) far.visible = false; if (ABX & 8) near.visible = false; if (ABX & 16) { lights.visible = decals.visible = false; } } /* ?abx= - отладка цены частей аэродрома: 1 покров, 2 средний, 4 дальний, 8 ближний, 16 огни и разметка, 32 без пересчёта теней облаков */
    if (!(ABX & 32) && l <= 1 && (shI % Math.max(1, shades.length) !== 0 || shJ !== 0 || now - shT > 2000)) { /* тень облаков на объектах: проход раз в 2 с, по 300 точек за кадр (облака плывут медленно; каждый кадр - лишние ~1,5 мс на телефоне) */
      if (shI % Math.max(1, shades.length) === 0 && shJ === 0) { shT = now; shI = 0; }
      let budget = 300, guard = shades.length * 2 + 2;
      while (budget > 0 && guard-- > 0) { const [a, pts] = shades[shI % shades.length]; const n = Math.min(budget, pts.length - shJ);
        for (let i = shJ; i < shJ + n; i++) { const p = pts[i]; a.array[i] = cloudShadowJS(U, p[0], p[1], p[2]); } a.needsUpdate = true; budget -= n; shJ += n;
        if (shJ >= pts.length) { shJ = 0; shI++; if (shI % shades.length === 0) break; } } }
  }
  const tris = { lod0: 0 }; near.traverse((o) => { if (o.isMesh) tris.lod0 += o.geometry.index.count / 3 * (o.count || 1); });
  return { group: root, update, tris, place, wet: Wx, near, mid, far, cover, decals, lights };
}
