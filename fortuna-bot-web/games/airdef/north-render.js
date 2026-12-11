// «Северный рубеж» на реальной земле (tools/north/PLAN.md): земля, вода, лес и дома - как у «Речного узла» (river-render.js: avia/terrain.js
// кольцами, аэрофото IGN кольцами ortho-ring.js, лес по снимку forest.js), мир - avia/world-serre (его же считает map-north.js). Зима - в файлах
// мира (tools/north/snow.py: снег на снимках и аэрофото, класс покрытия 6 «снег»), здесь - только зимние источники: атлас леса tr_winter2 (ели,
// сосны, берёзы в снегу), снег на крышах домов Прованса, без летнего объёмного покрова (трава у ЗРК). Небо, солнце, тени, облака, цветокоррекция -
// основной игры (city-render.js); свет земли atmo.js - по зимней погоде игры (winter-render.js WINTER_KEYS: w_clear, w_frost, w_snow).
/* global THREE */
import { worldTextures, createTerrain, setDetail, setWaves, setSat, setSatNear } from './avia/terrain.js?v=20261209d';
import { createOrthoRing } from './avia/ortho-ring.js?v=20261209d';
import { ATMO_PRESETS, atmoUniforms, setAtmo } from './avia/atmo.js?v=20261209d';
import { cloudUniforms } from './avia/clouds.js?v=20261209d';
import { createForest } from './avia/forest.js?v=20261209d';
import { createHouses } from './avia/houses.js?v=20261209d';
import { createCover, groundWind } from './avia/cover.js?v=20261209d';
import { createNearTrees } from './avia/neartrees.js?v=20261209d';
import { ktxInit, ktxLoad, ktxLoadUrl } from './ktx.js?v=20261209d';
import { GTILES_AV } from './ground-tiles-avia.js?v=20261209d';
import { cachedFetch } from './offline.js?v=20261209d';

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const num = (k, d) => (Q.has(k) ? +Q.get(k) : d);

// зимний атлас леса (tools/airdef-trees/bake2.js SETS.w, city-render.js TREE_IMP.winter2): [радиус описанной сферы, центр по высоте, высота];
// породы: 0 ель, 1 ель низкая, 2 сосна, 3 сосна высокая, 4 берёза, 5 дуб; в горах - ель и сосна, на опушке - берёза; снег на ветвях светлый (albMax 0,85, как treeImpMat)
export const WINTER_FOREST = { sp: [[6.068, 4.655, 9.31], [5.576, 4.05, 8.1], [10.61, 8.445, 16.89], [11.805, 9.81, 19.62], [7.908, 6.2, 12.4], [8.773, 5.3, 10.6]], conifer: [0, 2], edge: 4, tone: -1, albMax: 0.85 };

// зимняя погода игры → свет земли atmo.js: солнце - то же направление (у основной игры az от юга, у atmo - от севера)
export function northAtmo(W, key) {
  const base = key === 'w_snow' ? ATMO_PRESETS.storm || ATMO_PRESETS.clear : ATMO_PRESETS.clear;
  const p = { ...base, elev: Math.max(1.5, W.el), az: (540 - W.az) % 360 };
  if (key === 'w_frost') Object.assign(p, { mie: 22e-6, exp: 1.35, tint: [0.96, 0.98, 1.04] });   // морозная дымка
  if (key === 'w_snow') Object.assign(p, { ovc: 0.92, deck: num('dkh', (W.deck && W.deck.h) || 2600), deckK: 0.5, tint: [0.94, 0.98, 1.05] }); // снегопад: сплошная облачность
  return p;
}

// scene, city (map-north.js), P (пресет), renderer, W (погода), key (её ключ), phone - сенсорное устройство
export function createNorthScene({ scene, city, P, renderer, W, key, phone }) {
  const D = city.world, WD = D.base, WJ = D.W;
  const AU = Object.assign(atmoUniforms(), cloudUniforms());
  const T = worldTextures(WJ, D.hU16, D.wU16, D.cU8);
  for (const t of [T.tH, T.tW, T.tC, T.tNrm, T.tCC]) t.onUpdate = () => { t.image = { width: t.image.width, height: t.image.height, data: null }; t.mipmaps = []; };
  const terr = createTerrain(WJ, T, { levels: num('lv', 9), G: num('G', 64), s0: num('s0', 16), atmo: AU, scan: num('wscan', 1) > 0, ringPar: num('rpar', 1) > 0 }) // новая вода основной игры - сразу (Mark 2026-12-08: «пусть в зимнюю карту сразу встраивается новая вода»), ?wscan=0 - прежняя; зимой - холодное дно и забереги (terrain.js uSnw) // было: только ?wscan=1 (на телефоне глянец на суше, Mark 2026-12-07);
  const pr = northAtmo(W, key), K = num('rk', num('rkm', 1) * (key === 'w_frost' ? 0.36 : key === 'w_snow' ? 0.75 : 0.56) * pr.exp / 0.6 / (((P.post && P.post.exposure) || 1.1) * (W.exposure || 1))); // множитель river подобран под летнюю землю (альбедо 0,1-0,2), снег у него - в пересвет (0,92 против 0,78 у зимней карты); по погодам - по замеру кадров против карты winter
  setAtmo(AU, { ...pr, sunI: pr.sunI * K });
  // отражение неба в воде (uSkyZ / uSkyH / uSkyS) - оттенком неба погоды игры (horizon, zenith), яркость - как посчитала атмосфера: у «Авиа боя» при
  // низком зимнем солнце горизонт тёплый, и озеро в ясную погоду было бежевым на фоне голубого неба игры
  { const lum = (v) => v.x * 0.3 + v.y * 0.59 + v.z * 0.11, hue = (hex) => { const c = new THREE.Color(hex).convertSRGBToLinear(); return new THREE.Vector3(c.r, c.g, c.b); };
    const fit = (u, hex) => { if (hex === undefined) return; const h = hue(hex), k = lum(u.value) / Math.max(lum(h), 1e-6); u.value.copy(h.multiplyScalar(k)); };
    if (num('skyfit', 1) > 0) { fit(AU.uSkyZ, W.zenith); fit(AU.uSkyH, W.horizon); fit(AU.uSkyS, W.horizon); } }
  terr.uniforms.uDK.value = num('dk', phone ? 11 : 31);
  // снег земли - своим цветом (terrain.js uSnw; ?snc=r,g,b): снимок давал пересвет и тёплый оттенок, зимняя карта - 0,8 / 0,83 / 0,88
  { const sc = (Q.get('snc') || '0.77,0.82,0.9').split(',').map(Number); terr.uniforms.uSnw.value.set(sc[0], sc[1], sc[2], num('snw', 1)); }
  terr.uniforms.uTkG.value = num('tkg', 1); // лес вблизи - тем же цветом снимка, что вдали (Mark 2026-12-08: «дальняя зелёная, а вблизи снежная - почему нельзя оставить такую же зелёную?»); ?tkg=0 - снег под деревьями, как было
  scene.add(terr.group);
  ktxInit(renderer);
  const an = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  ktxLoadUrl(WD + 'colour_4096.ktx2').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = an; setSat(terr, t); }).catch((e) => console.warn('север: цвет со спутника не загрузился:', e.message));
  // ближний снимок зоны (13,7 м; tools/north/snow.py - зимний): по нему forest.js ставит деревья в любом классе суши (лес в cover.bin - класс 6
  // «снег»: плитка класса 4 у terrain.js - летняя трава под деревьями), и земля в зоне - по нему
  if (WJ.near) ktxLoadUrl(WD + 'colour_near_4096.ktx2').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = an; setSatNear(terr, t, WJ.near.half); }).catch((e) => console.warn('север: ближний снимок не загрузился:', e.message));
  const ortho = WJ.orthoT && num('ort', phone ? 4 : 8) > 0 ? createOrthoRing(renderer, terr.uniforms, WJ.orthoT, WD + 'ortho/', { K: num('ort', phone ? 4 : 8), per: phone ? 1 : 4 }) : null;
  const orthoF = WJ.orthoF && num('ortf', phone ? 2 : 4) > 0 ? createOrthoRing(renderer, terr.uniforms, WJ.orthoF, WD + 'ortho-f/', { K: num('ortf', phone ? 2 : 4), fine: true, per: phone ? 1 : 4 }) : null;
  const lod = phone ? 'lo' : 'hi';
  if (!(terr.uniforms.uLite.value & 4)) Promise.all(['av_n_c', 'av_n_n', 'av_f_c', 'av_f_n'].map((f) => f === 'av_f_n' && terr.uniforms.uDK.value < 15.5 ? null : ktxLoad(`${f}_${lod}`).then((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = an; return t; })))
    .then(([C0, N0, C1, N1]) => setDetail(terr, { C0, N0, C1, N1, n: GTILES_AV.n, f: GTILES_AV.f })).catch((e) => console.warn('север: детальные текстуры не загрузились:', e.message));
  ktxLoad('w_normals').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; setWaves(terr, t); }).catch((e) => console.warn('север: волны не загрузились:', e.message));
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
  // лес по снимку - зимний атлас (WINTER_FOREST: породы и роли - опции forest.js sp / conifer / edge)
  // деревья вблизи - 3D-модели (вид от ЗРК; neartrees.js), карточки forest.js в этом радиусе не ставятся
  const holes = city.objects.filter((o) => o.site).map((o) => [o.x + (o.rx || 0), o.z + (o.rz || 0), o.w / 2 + 25, o.d / 2 + 25]);
  const windTick = groundWind(terr.uniforms, key); // ветер растительности - до леса, деревьев и покрова (берут uniform при создании)
  const nearT = P.trees > 0 && P.bldNear > 0 && num('ntr', 1) > 0 ? createNearTrees({ scene, AU: terr.uniforms, H: city.groundH, W: WJ, base: WD, phone,
    block: (x, z) => holes.some((h) => Math.abs(x - h[0]) < h[2] && Math.abs(z - h[1]) < h[3]) || (bm ? bm.at(x, z) : false) }) : null;
  let forest = null;
  if (P.trees > 0 && num('forest', 1) > 0) {
    const sfx = phone ? '_lo' : '';
    Promise.all([ktxLoad(`tr_winter2_a${sfx}`), ktxLoad(`tr_winter2_n${sfx}`)]).then(([tA, tN]) => {
      for (const t of [tA, tN]) { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; }
      forest = createForest(terr.uniforms, tA, tN, { rings: [[13.5, 90, 1.0, 0], [38, phone ? 64 : 80, 1.95, 607]], trc: [num('trr', 1.3), num('trg', 1.3), num('trb', 1.45)], satTone: num('trs', 0.85), snowEnv: num('tsn', 1), ...WINTER_FOREST, edge: num('ted', 1), satMax: num('tsm', 1), snowUnder: num('tsu', 0.9), /* Mark 2026-12-08 с iPhone: «деревья сильно выделяются по цветовой палитре» - тон кроны по снимку сильнее и не светлее его (satMax), на опушке низкая ель вместо голой берёзы (бежевые пятна), снег на лапах - если под самой елью на снимке не лес */ tgrid: num('tgr', 1) > 0 ? [num('s0', 16), num('G', 64), num('lv', 9)] : null, /* основание - по нарисованной земле (не висит) */ /* snowEnv: ели в снегу среди снега, зелёные - среди леса (Mark) */ // зимний атлас: без синей поправки летнего (river 2,36) - ели лиловели; оттенок по снимку слабее - на снегу кроны белели
        holes, bmask: bm, nearCut: nearT ? nearT.R : 0, tk: Q.has('tk') ? null : [0.05, 0.12, 0.95, 1.05] }); // зимние кроны на фото - тёмные на снегу, без летней зелени (treeK лета находил ~9 % леса)
      scene.add(forest.group);
    }).catch((e) => console.warn('север: лес не загрузился:', e.message));
  }
  // дома Прованса «Авиа боя» в старых кварталах и деревнях (tools/north/houses.py → pv.bin, как у river) - со снегом на крышах (опция snow)
  let houses = null;
  const PV = WJ.river && WJ.river.pv;
  if (PV && PV.n && P.bldNear > 0 && num('pv', 1) > 0) {
    cachedFetch(WD + 'pv.bin?b=' + PV.v).then((r) => { if (!r.ok) throw new Error('pv.bin ' + r.status); return r.arrayBuffer(); }).then((ab) => {
      const v = new DataView(ab), N = Math.floor(ab.byteLength / 16), H = city.groundH;
      const lim = phone ? { n: [40, 500, 2500], d: [150, 500, 1100] } : { n: [300, 2500, 9000], d: [250, 900, 2400] };
      return createHouses({ AU: terr.uniforms, W: WJ, cU8: D.cU8, H, sites: [], phone, lim, bright: num('pvk', 0.55), snow: num('pvs', 1), place: (add) => {
        for (let i = 0, o = 0; i < N; i++, o += 16) {
          const x = v.getFloat32(o, true), z = v.getFloat32(o + 4, true), r = v.getUint16(o + 8, true) / 65536 * Math.PI * 2, k = PV.keys[v.getUint8(o + 10)];
          add(k, x, z === z ? H(x, z) - 0.25 : 0, z, r, v.getUint8(o + 11) / 100, v.getUint8(o + 12) / 100, v.getUint8(o + 13) / 100);
        }
      } });
    }).then((h) => { houses = h; scene.add(h.group); }).catch((e) => console.warn('север: дома Прованса не загрузились:', e.message));
  }
  // объёмный покров у камеры (вид от ЗРК, Mark 2026-12-07: «около пво не было мыло»): зимние модели основной игры по зимнему фото - cover.js winter
  const cover = WJ.orthoF && P.bldNear > 0 && num('cover', 1) > 0 ? createCover({ scene, AU: terr.uniforms, H: city.groundH, W: WJ, wU16: D.wU16, base: WD, phone, winter: true }) : null;
  return {
    terr, AU, ortho, orthoF, cover, get houses() { return houses; }, get forest() { return forest; },
    update(camera, t) {
      renderer.state?.buffers.stencil.setMask(0xff); // кольца земли пишут в трафарет свой бит (terrain.js)
      terr.update(camera, t || 0); windTick(t || 0); if (bm) bm.update(camera.position); if (forest) forest.update(camera, camera.position.y - city.groundH(camera.position.x, camera.position.z)); if (ortho) ortho.update(camera.position); if (orthoF) orthoF.update(camera.position); if (cover) cover.update(camera); if (nearT) nearT.update(camera); if (houses) houses.update(camera, t || 0);
    },
  };
}
