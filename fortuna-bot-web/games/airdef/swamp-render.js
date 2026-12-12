// «Туманная топь» на реальной земле (tools/swamp/PLAN.md): земля, вода, лес и дома - как у «Северного рубежа» (north-render.js: avia/terrain.js
// кольцами, аэрофото IGN кольцами ortho-ring.js, лес по снимку forest.js), мир - avia/world-arree (его же считает map-swamp.js). Осень - в файлах
// мира (tools/swamp/world.py: осенние снимки Sentinel-2, аэрофото в их тоне), здесь - осенний атлас леса tr_autumn2 (дуб, липа, клён, берёза
// в листве, сосна, сухое дерево), дома Прованса без снега, свет земли atmo.js по осенней погоде игры (autumn-render.js AUTUMN_KEYS: a_eve,
// a_dusk, a_fog) и туман над торфяником Йен-Элез - слои, что стелются в котловине ниже своей отметки (гуще в сумерках и в тумане).
/* global THREE */
import { worldTextures, createTerrain, setDetail, setWaves, setSat, setSatNear } from './avia/terrain.js?v=20261212a';
import { createOrthoRing } from './avia/ortho-ring.js?v=20261212a';
import { ATMO_PRESETS, atmoUniforms, setAtmo } from './avia/atmo.js?v=20261212a';
import { cloudUniforms } from './avia/clouds.js?v=20261212a';
import { createForest } from './avia/forest.js?v=20261212a';
import { createCover, groundWind } from './avia/cover.js?v=20261212a';
import { createNearTrees } from './avia/neartrees.js?v=20261212a';
import { createHouses } from './avia/houses.js?v=20261212a';
import { assetsBase } from './offline.js?v=20261212a';
import { createTalus } from './avia/talus.js?v=20261212a';
import { ktxInit, ktxLoad, ktxLoadUrl } from './ktx.js?v=20261212a';
import { GTILES_AV } from './ground-tiles-avia.js?v=20261212a';
import { cachedFetch } from './offline.js?v=20261212a';

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const num = (k, d) => (Q.has(k) ? +Q.get(k) : d);

// осенний атлас леса (tools/airdef-trees/bake2.js SETS.a, city-render.js TREE_IMP.autumn2): [радиус описанной сферы, центр по высоте, высота];
// породы: 0 дуб, 1 липа, 2 сосна, 3 клён, 4 берёза, 5 дуб высокий, 6 сухое дерево; хвойные - сосна, опушка - берёза
export const AUTUMN_FOREST = { sp: [[9.516, 5.18, 10.36], [7.405, 4.76, 9.52], [8.472, 6.355, 12.71], [9.836, 5.6, 11.2], [8.356, 6.5, 13], [9.96, 4.8, 9.6], [7.854, 5, 10]], conifer: [2, 2], edge: 4, tone: -1, albMax: 0.6 };

// осенняя погода игры → свет земли atmo.js: солнце - то же направление (у основной игры az от юга, у atmo - от севера)
export function swampAtmo(W, key) {
  const base = key === 'a_fog' ? ATMO_PRESETS.storm || ATMO_PRESETS.clear : key === 'a_dusk' ? ATMO_PRESETS.sunset || ATMO_PRESETS.clear : ATMO_PRESETS.clear;
  const p = { ...base, elev: Math.max(1.5, W.el), az: (540 - W.az) % 360 };
  if (key === 'a_eve') Object.assign(p, { mie: 18e-6, exp: 1.4, tint: [1.04, 0.98, 0.92] });   // осенний вечер: тёплая дымка
  if (key === 'a_fog') Object.assign(p, { ovc: 0.9, deck: num('dkh', (W.deck && W.deck.h) || 1800), deckK: num('fdk', 0.5), mie: num('fmie', 110) * 1e-6, tint: [0.96, 0.97, 1.0] }); // туман: пасмурно, молоко
  return p;
}

// туман над торфяником: горизонтальные слои над котловиной Йен-Элез (центр - озеро Сен-Мишель); слой виден только там, где земля ниже его
// отметки (толща = отметка - земля), рваными пятнами шума, к краю квадрата и у камеры гаснет. k - густота (W.lowFog: вечер 0,55, сумерки 0,85, туман 1)
function bogFog({ city, W, AU, k = 0.6 }) {
  const group = new THREE.Group(); group.name = 'bogFog'; if (!(k > 0)) return { group, update() {} };
  const CX = num('bfx', -1300), CZ = num('bfz', 600), R = num('bfr', 7000), NS = 160, L0 = num('bfy', 226);   // котловина и отметка нижнего слоя (зеркало озера 223 м)
  const geo = new THREE.PlaneGeometry(2 * R, 2 * R, NS, NS); geo.rotateX(-Math.PI / 2);
  const P = geo.attributes.position, G = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) G[i] = city.groundH(CX + P.getX(i), CZ + P.getZ(i));
  geo.setAttribute('aG', new THREE.BufferAttribute(G, 1));
  const fc = new THREE.Color(W.fog || 0xb0aaa4).convertSRGBToLinear();
  const layers = [[L0, 1.0, 0], [L0 + 7, 0.75, 1], [L0 + 16, 0.5, 2]];
  const mats = layers.map(([y, a, s]) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
    uniforms: { uY: { value: y }, uA: { value: a * k }, uS: { value: s }, uT: { value: 0 }, uC: { value: new THREE.Vector3(fc.r, fc.g, fc.b) }, uCam: { value: new THREE.Vector3() }, uR: { value: R }, uSunL: AU.uSunL, uAmb: AU.uAmb },
    vertexShader: `attribute float aG; uniform float uY; varying float vT; varying vec3 vW; varying vec2 vL;
void main() { vec3 p = position; p.y = 0.0; vec4 w = modelMatrix * vec4(p, 1.0); w.y = uY; vW = w.xyz; vL = position.xz; vT = uY - aG; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uA, uS, uT, uR; uniform vec3 uC, uCam, uSunL, uAmb; varying float vT; varying vec3 vW; varying vec2 vL;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n2(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
void main() {
  float th = smoothstep(0.0, 9.0, vT);                                   /* только над низиной: где земля выше слоя - нет */
  float ed = 1.0 - smoothstep(uR * 0.7, uR, max(abs(vL.x), abs(vL.y)));
  float dc = distance(vW, uCam), nearF = smoothstep(15.0, 160.0, dc) * (1.0 - smoothstep(9000.0, 16000.0, dc));
  float ab = abs(uCam.y - vW.y); float edgeOn = smoothstep(2.0, 40.0, ab) * 0.6 + 0.4;   /* с высоты слоя - не лист на взгляд с ребра */
  float a0 = uA * th * ed * nearF * edgeOn * 0.55; if (a0 < 0.003) discard;  /* до шума: над сушей и вдали - сразу (iPhone: 3 слоя × 8 выборок шума на пиксель) */
  vec2 q = vW.xz / 380.0 + vec2(uT * 0.004, uT * 0.0015) + uS * 7.3;
  float m = smoothstep(0.35, 0.75, fbm(q) * 0.7 + fbm(q * 3.1 - uT * 0.003) * 0.3);  /* рваные пятна - полосы тумана, а не ровная плёнка */
  float a = a0 * m; if (a < 0.003) discard;
  vec3 col = uC * (uSunL * 0.35 + uAmb * 0.9);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` }));
  for (const m of mats) { const mesh = new THREE.Mesh(geo, m); mesh.position.set(CX, 0, CZ); mesh.frustumCulled = false; mesh.renderOrder = 20; group.add(mesh); }
  return { group, update(camera, t) { for (const m of mats) { m.uniforms.uT.value = t || 0; m.uniforms.uCam.value.copy(camera.position); } } };
}

// scene, city (map-swamp.js), P (пресет), renderer, W (погода), key (её ключ), phone - сенсорное устройство
export function createSwampScene({ scene, city, P, renderer, W, key, phone }) {
  const D = city.world, WD = D.base, WJ = D.W;
  const AU = Object.assign(atmoUniforms(), cloudUniforms());
  const T = worldTextures(WJ, D.hU16, D.wU16, D.cU8);
  for (const t of [T.tH, T.tW, T.tC, T.tNrm, T.tCC]) t.onUpdate = () => { t.image = { width: t.image.width, height: t.image.height, data: null }; t.mipmaps = []; };
  const terr = createTerrain(WJ, T, { levels: num('lv', 9), G: num('G', 64), s0: num('s0', 16), atmo: AU, scan: num('wscan', 1) > 0, ringPar: num('rpar', 1) > 0 }); // вода основной игры (WS_MAIN), ?wscan=0 - прежняя
  const pr = swampAtmo(W, key), K = num('rk', num('rkm', 1) * (key === 'a_fog' ? 0.75 : key === 'a_dusk' ? 0.7 : 0.6) * pr.exp / 0.6 / (((P.post && P.post.exposure) || 1.1) * (W.exposure || 1))); // множитель - как у north (подбирается по кадрам)
  setAtmo(AU, { ...pr, sunI: pr.sunI * K });
  // небо: у осенних панорам (a_field, a_belf) снизу снята опушка - над реальной землёй она висела в небе; панорама начинается выше опушки,
  // ниже - градиент неба погоды (как у river/north: их панорамы - чистое небо). Свой меш неба city-render ищется по uniform skyH0; ?skyh0=
  { const H0 = { a_field: 0.3, a_belf: 0.07 }, f = W.hdri && W.hdri.f, h0 = num('skyh0', H0[f] || 0);
    if (h0 > 0) scene.traverse((o) => { const u = o.material && o.material.uniforms; if (u && u.skyH0 && u.skyTex) u.skyH0.value = Math.max(u.skyH0.value, h0); }); }
  // отражение неба в воде (uSkyZ / uSkyH / uSkyS) - оттенком неба погоды игры (horizon, zenith), яркость - как посчитала атмосфера: у «Авиа боя» при
  // низком зимнем солнце горизонт тёплый, и озеро в ясную погоду было бежевым на фоне голубого неба игры
  { const lum = (v) => v.x * 0.3 + v.y * 0.59 + v.z * 0.11, hue = (hex) => { const c = new THREE.Color(hex).convertSRGBToLinear(); return new THREE.Vector3(c.r, c.g, c.b); };
    const fit = (u, hex) => { if (hex === undefined) return; const h = hue(hex), k = lum(u.value) / Math.max(lum(h), 1e-6); u.value.copy(h.multiplyScalar(k)); };
    if (num('skyfit', 1) > 0) { fit(AU.uSkyZ, W.zenith); fit(AU.uSkyH, W.horizon); fit(AU.uSkyS, W.horizon); }
    // туман: даль сходится к цвету низа слоя (uOvcC) - он был тёмный, а небо игры у горизонта светлое: резкий край земли. Оттенок горизонта погоды,
    // яркость - слоя × fgk 9, дымка 110e-6 (подобрано по кадрам 2026-12-07: край земли растворяется в небе, было 1 и 40e-6 - тёмная земля до резкого горизонта)
    if (key === 'a_fog' && W.horizon !== undefined) { const h = hue(W.horizon); AU.uOvcC.value.copy(h.multiplyScalar(lum(AU.uOvcC.value) / Math.max(lum(h), 1e-6) * num('fgk', 9))); } }
  terr.uniforms.uDK.value = num('dk', phone ? 11 : 31);
  scene.add(terr.group);
  ktxInit(renderer);
  const an = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  ktxLoadUrl(WD + 'colour_4096.ktx2').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = an; setSat(terr, t); }).catch((e) => console.warn('топь: цвет со спутника не загрузился:', e.message));
  // ближний снимок зоны (13,7 м, осенний Sentinel-2): по нему forest.js ставит деревья в любом классе суши, и земля в зоне - по нему
  if (WJ.near) ktxLoadUrl(WD + 'colour_near_4096.ktx2').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = an; setSatNear(terr, t, WJ.near.half); }).catch((e) => console.warn('топь: ближний снимок не загрузился:', e.message));
  const ortho = WJ.orthoT && num('ort', phone ? 4 : 8) > 0 ? createOrthoRing(renderer, terr.uniforms, WJ.orthoT, WD + 'ortho/', { K: num('ort', phone ? 4 : 8), per: phone ? 1 : 4 }) : null;
  const orthoF = WJ.orthoF && num('ortf', phone ? 2 : 4) > 0 ? createOrthoRing(renderer, terr.uniforms, WJ.orthoF, WD + 'ortho-f/', { K: num('ortf', phone ? 2 : 4), fine: true, per: phone ? 1 : 4 }) : null;
  const lod = phone ? 'lo' : 'hi';
  if (!(terr.uniforms.uLite.value & 4)) Promise.all(['av_n_c', 'av_n_n', 'av_f_c', 'av_f_n'].map((f) => f === 'av_f_n' && terr.uniforms.uDK.value < 15.5 ? null : ktxLoad(`${f}_${lod}`).then((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = an; return t; })))
    .then(([C0, N0, C1, N1]) => setDetail(terr, { C0, N0, C1, N1, n: GTILES_AV.n, f: GTILES_AV.f })).catch((e) => console.warn('топь: детальные текстуры не загрузились:', e.message));
  ktxLoad('w_normals').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; setWaves(terr, t); }).catch((e) => console.warn('топь: волны не загрузились:', e.message));
  // постройки вокруг камеры для леса (как river-render.js): окно 2 км по 2 м, крона по аэрофото не встаёт в дом
  const bm = (() => {
    const B = city.B; if (!B || !B.n || !B.r) return null;
    const S = 1024, PX = 2, WIN = S * PX, BMG = 3, CS = 256, GH = 16640, GN = Math.ceil(2 * GH / CS), st = new Int32Array(GN * GN + 1);
    const cell = (v) => Math.min(GN - 1, Math.max(0, Math.floor((v + GH) / CS)));
    for (let i = 0; i < B.n; i++) st[cell(B.z[i]) * GN + cell(B.x[i]) + 1]++;
    for (let q = 0; q < GN * GN; q++) st[q + 1] += st[q];
    const fill = st.slice(0, GN * GN), list = new Int32Array(B.n); for (let i = 0; i < B.n; i++) list[fill[cell(B.z[i]) * GN + cell(B.x[i])]++] = i;
    const data = new Uint8Array(S * S), tex = new THREE.DataTexture(data, S, S, THREE.LuminanceFormat, THREE.UnsignedByteType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    const U = { value: new THREE.Vector4(0, 0, WIN, 0) }; let cx0 = 1e9, cz0 = 1e9;
    function draw(cx, cz) {
      data.fill(0); const x0 = cx - WIN / 2, z0 = cz - WIN / 2, R = 60;
      for (let gj = cell(z0 - R); gj <= cell(z0 + WIN + R); gj++) for (let gi = cell(x0 - R); gi <= cell(x0 + WIN + R); gi++) for (let p = st[gj * GN + gi], e = st[gj * GN + gi + 1]; p < e; p++) {
        const i = list[p], c = Math.cos(B.r[i]), sn = Math.sin(B.r[i]), hw = B.w[i] / 2 + BMG, hd = B.d[i] / 2 + BMG, ex = Math.abs(c) * hw + Math.abs(sn) * hd, ez = Math.abs(sn) * hw + Math.abs(c) * hd;
        const i0 = Math.max(0, Math.floor((B.x[i] - ex - x0) / PX)), i1 = Math.min(S - 1, Math.ceil((B.x[i] + ex - x0) / PX)), j0 = Math.max(0, Math.floor((B.z[i] - ez - z0) / PX)), j1 = Math.min(S - 1, Math.ceil((B.z[i] + ez - z0) / PX));
        for (let j = j0; j <= j1; j++) { const dz = z0 + (j + 0.5) * PX - B.z[i]; for (let k = i0; k <= i1; k++) { const dx = x0 + (k + 0.5) * PX - B.x[i]; if (Math.abs(dx * c + dz * sn) < hw && Math.abs(-dx * sn + dz * c) < hd) data[j * S + k] = 255; } }
      }
      tex.needsUpdate = true; U.value.set(x0, z0, WIN, 1);
    }
    return { tex, U, at(x, z) { const k = Math.floor((x - U.value.x) / PX), j = Math.floor((z - U.value.y) / PX); return U.value.w > 0.5 && k >= 0 && j >= 0 && k < S && j < S && data[j * S + k] > 0; }, update(p) { const cx = Math.round(p.x / 512) * 512, cz = Math.round(p.z / 512) * 512; if (cx !== cx0 || cz !== cz0) { cx0 = cx; cz0 = cz; draw(cx, cz); } } };
  })();
  // вид от ЗРК (Mark: «около пво не было мыло», как на севере): деревья вблизи - осенние 3D-модели (neartrees.js autumn: trees_a по кронам на осеннем фото),
  // карточки forest.js в этом радиусе не ставятся; ?ntr=0 - без них
  // насыпи бокажа (talus.js: вал, изгородь, тетарды по живым изгородям IGN); ?tl=0 - без них
  const windTick = groundWind(terr.uniforms, key); // ветер растительности - до леса, деревьев и покрова (берут uniform при создании)
  const TI = WJ.river && WJ.river.talus, talus = TI && TI.n && P.bldNear > 0 && num('tl', 1) > 0 ? createTalus({ scene, AU: terr.uniforms, H: city.groundH, I: TI, base: WD, fbase: assetsBase() + 'avia/flora-bz/', phone, lim: phone && (P.pvK || 1) < 1 ? { n: [20, 260, 1800].map((v) => Math.round(v * P.pvK * P.pvK)), d: [80, 400, 1400].map((v) => Math.round(v * P.pvK)) } : null }) : null; /* телефон, «Средний» (P.pvK 0,75): насыпи ближе и реже, как дома river-render.js - iPhone: насыпи ≈7 к/с */
  const holes = city.objects.filter((o) => o.site).map((o) => [o.x + (o.rx || 0), o.z + (o.rz || 0), o.w / 2 + 25, o.d / 2 + 25]);
  const nearT = P.trees > 0 && P.bldNear > 0 && num('ntr', 1) > 0 ? createNearTrees({ scene, AU: terr.uniforms, H: city.groundH, W: WJ, base: WD, phone, autumn: true, snow: 0,
    block: (x, z) => holes.some((h) => Math.abs(x - h[0]) < h[2] && Math.abs(z - h[1]) < h[3]) || (bm ? bm.at(x, z) : false) || (talus ? talus.near(x, z, 4.5) : false) }) : null; // на насыпи - свои тетарды
  // лес по снимку - осенний атлас (AUTUMN_FOREST: породы и роли - опции forest.js sp / conifer / edge)
  let forest = null;
  if (P.trees > 0 && num('forest', 1) > 0) {
    const sfx = phone ? '_lo' : '';
    Promise.all([ktxLoad(`tr_autumn2_a${sfx}`), ktxLoad(`tr_autumn2_n${sfx}`)]).then(([tA, tN]) => {
      for (const t of [tA, tN]) { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; }
      forest = createForest(terr.uniforms, tA, tN, { rings: [[13.5, 90, 1.0, 0], [38, phone ? 64 : 80, 1.95, 607]], trc: [num('trr', 1.2), num('trg', 1.15), num('trb', 1.1)], satTone: num('trs', 0.45), ...AUTUMN_FOREST,
        holes, bmask: bm, nearCut: nearT ? nearT.R : 0 });
      scene.add(forest.group);
    }).catch((e) => console.warn('топь: лес не загрузился:', e.message));
  }
  // туман над торфяником (bogFog): густота - по погоде (autumn-render.js lowFog), ?bf=0 - без тумана
  const fog = bogFog({ city, W, AU: terr.uniforms, k: num('bf', W.lowFog ?? (key === 'a_fog' ? 1 : key === 'a_dusk' ? 0.85 : 0.55)) });
  scene.add(fog.group);
  // дома: свои бретонские (сборщик «Бретань», avia/flora-bz: лонжеры, церкви, часовни, амбары, хлева, птичники; tools/swamp/houses.py → bz.bin)
  // и бонусом Прованса (высокие дома старых кварталов, pv.bin); ?pv=0 - без обоих, ?bz=0 - без бретонских
  const hs = [];
  const loadSet = (name, I, base, lim) => cachedFetch(WD + name + '.bin?b=' + I.v).then((r) => { if (!r.ok) throw new Error(name + '.bin ' + r.status); return r.arrayBuffer(); }).then((ab) => {
    const v = new DataView(ab), N = Math.floor(ab.byteLength / 16), H = city.groundH;
    return createHouses({ AU: terr.uniforms, W: WJ, cU8: D.cU8, H, sites: [], phone, lim, base, bright: num('pvk', 0.55), snow: 0, place: (add) => {
      for (let i = 0, o = 0; i < N; i++, o += 16) {
        const x = v.getFloat32(o, true), z = v.getFloat32(o + 4, true), r = v.getUint16(o + 8, true) / 65536 * Math.PI * 2, k = I.keys[v.getUint8(o + 10)], sx = v.getUint8(o + 11) / 100;
        const e = 3.5 * sx; // склон: низ по нижнему из центра и четырёх точек вокруг (цоколь 0,8 м уходит в землю)
        add(k, x, Math.min(H(x, z), H(x + e, z), H(x - e, z), H(x, z + e), H(x, z - e)) - 0.15, z, r, sx, v.getUint8(o + 12) / 100, v.getUint8(o + 13) / 100);
      }
    } });
  }).then((h) => { hs.push(h); scene.add(h.group); }).catch((e) => console.warn('топь: дома ' + name + ' не загрузились:', e.message));
  if (P.bldNear > 0 && num('pv', 1) > 0) {
    const RV = WJ.river || {};
    if (RV.bz && RV.bz.n && num('bz', 1) > 0) loadSet('bz', RV.bz, assetsBase() + 'avia/flora-bz/', phone ? { n: [8, 50, 200], d: [150, 700, 2000] } : { n: [160, 1200, 6000], d: [300, 1500, 4000] }); // паспорт: LOD0 до 300 м, LOD1 до 1,5 км, LOD2 до 5 км; телефон - бюджет iPhone 14
    if (RV.pv && RV.pv.n) loadSet('pv', RV.pv, undefined, phone ? { n: [10, 60, 150], d: [150, 500, 1100] } : { n: [80, 300, 332], d: [250, 900, 2400] });
  }
  // для city-render.js (коробки дали прячутся, докуда хватило бюджета моделей): оба набора - как один
  const houses = { get reach() { return hs.length ? Math.min(...hs.map((h) => h.reach)) : 0; }, setFade(T, Wd, p) { for (const h of hs) h.setFade(T, Wd, p); }, update(c, t) { for (const h of hs) h.update(c, t); }, get count() { return hs.reduce((a, h) => a + h.count, 0); } };
  // объёмный покров у камеры: осенние модели основной игры по фото (cover.js autumn: вереск, луг, подлесок, торф, камни); ?cover=0 - без него
  const cover = WJ.orthoF && P.bldNear > 0 && num('cover', 1) > 0 ? createCover({ scene, AU: terr.uniforms, H: city.groundH, W: WJ, wU16: D.wU16, base: WD, phone, autumn: true }) : null;
  return {
    terr, AU, ortho, orthoF, fog, cover, talus, get houses() { return hs.length ? houses : null; }, get forest() { return forest; },
    update(camera, t) {
      renderer.state?.buffers.stencil.setMask(0xff); // кольца земли пишут в трафарет свой бит (terrain.js)
      terr.update(camera, t || 0); windTick(t || 0); if (bm) bm.update(camera.position); if (forest) forest.update(camera, camera.position.y - city.groundH(camera.position.x, camera.position.z)); if (ortho) ortho.update(camera.position); if (orthoF) orthoF.update(camera.position); if (cover) cover.update(camera); if (nearT) nearT.update(camera); if (talus) talus.update(camera); houses.update(camera, t || 0); fog.update(camera, t || 0);
    },
  };
}
