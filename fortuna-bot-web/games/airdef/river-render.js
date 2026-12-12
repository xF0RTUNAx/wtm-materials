// «Речной узел» на реальной земле (tools/river/PLAN.md): земля, вода, лес и покров у ЗРК - из «Авиа боя» (avia/terrain.js кольцами,
// аэрофото IGN кольцами ortho-ring.js 2 м и 0,25 м, лес по снимку forest.js, объёмный покров cover.js), мир - avia/world-avignon
// (тот же, по которому считает map-river.js). Небо, солнце, тени, туман моделей, облака и цветокоррекция - основной игры (city-render.js):
// свет земли (atmo.js) - по той же погоде, солнце с того же направления. buildCityScene зовёт createRiverScene вместо своей земли,
// реки и деревьев; updateCityScene - G.river.update(camera, t).
/* global THREE */
import { worldTextures, createTerrain, setDetail, setWaves, setSat } from './avia/terrain.js?v=20261212a';
import { createOrthoRing } from './avia/ortho-ring.js?v=20261212a';
import { ATMO_PRESETS, atmoUniforms, setAtmo } from './avia/atmo.js?v=20261212a';
import { cloudUniforms } from './avia/clouds.js?v=20261212a';
import { createForest } from './avia/forest.js?v=20261212a';
import { createNearTrees } from './avia/neartrees.js?v=20261212a';
import { createCover, groundWind } from './avia/cover.js?v=20261212a';
import { createHouses } from './avia/houses.js?v=20261212a';
import { ktxInit, ktxLoad, ktxLoadUrl } from './ktx.js?v=20261212a';
import { GTILES_AV } from './ground-tiles-avia.js?v=20261212a';
import { cachedFetch } from './offline.js?v=20261212a';

const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const num = (k, d) => (Q.has(k) ? +Q.get(k) : d);

// погода основной игры (drone/world.js WEATHERS) → свет земли atmo.js: солнце - то же направление (у основной игры az от юга, у atmo - от севера)
export function riverAtmo(W, key) {
  const base = key === 'sunset' ? ATMO_PRESETS.sunset : key === 'overcast' || key === 'rain' ? ATMO_PRESETS.storm || ATMO_PRESETS.clear : ATMO_PRESETS.clear;
  const p = { ...base, elev: Math.max(1.5, W.el), az: (540 - W.az) % 360 };
  if (base === ATMO_PRESETS.clear) p.aerK = 0.5; // Mark 2026-12-07: «земля глянцевая, отражает одинаково» - сверху всё затягивала бело-голубая дымка (1,3 у «Авиа боя»)
  if (key === 'morning' || key === 'evening') Object.assign(p, { mie: 15e-6, exp: 1.45 });
  if (key === 'sunset') Object.assign(p, { mie: 11e-6, aerK: 1.0, g: 0.76 }); // дымка к солнцу у «Авиа боя» (22e-6, 0,82) - на земле сплошной золотой «глянец», а дома (туман основной игры) стояли на нём тёмными (Mark 2026-12-07)
  if (key === 'overcast') Object.assign(p, { ovc: 0.88, deck: (W.deck && W.deck.h) || 3400, deckK: 0.55, tint: [0.95, 0.98, 1.04] });
  return p;
}

// scene, city (map-river.js), P (пресет), renderer, W (погода), key (её ключ), phone - сенсорное устройство
export function createRiverScene({ scene, city, P, renderer, W, key, phone }) {
  const D = city.world, WD = D.base, WJ = D.W, n = WJ.n;
  const AU = Object.assign(atmoUniforms(), cloudUniforms());
  const T = worldTextures(WJ, D.hU16, D.wU16, D.cU8);
  for (const t of [T.tH, T.tW, T.tC, T.tNrm, T.tCC]) t.onUpdate = () => { t.image = { width: t.image.width, height: t.image.height, data: null }; t.mipmaps = []; };
  const terr = createTerrain(WJ, T, { levels: num('lv', 9), G: num('G', 64), s0: num('s0', 16), atmo: AU, scan: num('wscan', 1) > 0, ringPar: num('rpar', 1) > 0 }) // новая вода - по умолчанию (Mark 2026-12-09), ?wscan=0 - прежняя;
  // яркость земли под экспозицию основной игры: у «Авиа боя» - ACES three.js (×exposure / 0,6) с экспозицией пресета (ATMO_PRESETS exp), у основной игры -
  // своя кривая без / 0,6 и экспозиция пресета графики. Свет земли и даль считаются в шейдере от яркости солнца (uSunI) - она и масштабируется (?rk= - подбор)
  const pr = riverAtmo(W, key); pr.aerK = num('aer', pr.aerK); pr.mie = num('mie', pr.mie); const K = num('rk', num('rkm', key === 'sunset' ? 0.75 : key === 'overcast' || key === 'rain' ? 1 : 0.45) * pr.exp / 0.6 / (((P.post && P.post.exposure) || 1.1) * (W.exposure || 1)));
  // ×0,45 ясным днём (×0,75 на закате): Mark 2026-12-12 «плоская, выгоревшая» - аэрофото было светлее референса WT Mobile (тёмная насыщенная земля); пасмурно - как было (?rkm= - подбор)
  setAtmo(AU, { ...pr, sunI: pr.sunI * K }); // ?aer= ?mie= - подбор дымки
  terr.uniforms.uDK.value = num('dk', phone ? 11 : 31);
  scene.add(terr.group);
  ktxInit(renderer);
  const an = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  ktxLoadUrl(WD + 'colour_4096.ktx2').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = an; setSat(terr, t); }).catch((e) => console.warn('река: цвет со спутника не загрузился:', e.message));
  const ortho = WJ.orthoT && num('ort', phone ? 4 : 8) > 0 ? createOrthoRing(renderer, terr.uniforms, WJ.orthoT, WD + 'ortho/', { K: num('ort', phone ? 4 : 8), per: phone ? 1 : 4 }) : null;
  const orthoF = WJ.orthoF && num('ortf', phone ? 2 : 4) > 0 ? createOrthoRing(renderer, terr.uniforms, WJ.orthoF, WD + 'ortho-f/', { K: num('ortf', phone ? 2 : 4), fine: true, per: phone ? 1 : 4 }) : null;
  const lod = phone ? 'lo' : 'hi';
  if (!(terr.uniforms.uLite.value & 4)) Promise.all(['av_n_c', 'av_n_n', 'av_f_c', 'av_f_n'].map((f) => f === 'av_f_n' && terr.uniforms.uDK.value < 15.5 ? null : ktxLoad(`${f}_${lod}`).then((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = an; return t; })))
    .then(([C0, N0, C1, N1]) => setDetail(terr, { C0, N0, C1, N1, n: GTILES_AV.n, f: GTILES_AV.f })).catch((e) => console.warn('река: детальные текстуры не загрузились:', e.message));
  ktxLoad('w_normals').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; setWaves(terr, t); }).catch((e) => console.warn('река: волны не загрузились:', e.message));
  // постройки вокруг камеры для леса (лес - по аэрофото: крона у стены нависала над крышей, карточка дерева торчала из дома): окно 2 км по 2 м,
  // дом с запасом BMG м; окно перерисовывается, когда камера уходит на 512 м (сетка 256 м - только дома рядом)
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
      data.fill(0); const x0 = cx - WIN / 2, z0 = cz - WIN / 2, R = 60; // R - половина самого длинного дома с запасом: дом из соседней клетки тоже попадает
      for (let gj = cell(z0 - R); gj <= cell(z0 + WIN + R); gj++) for (let gi = cell(x0 - R); gi <= cell(x0 + WIN + R); gi++) for (let p = st[gj * GN + gi], e = st[gj * GN + gi + 1]; p < e; p++) {
        const i = list[p], c = Math.cos(B.r[i]), sn = Math.sin(B.r[i]), hw = B.w[i] / 2 + BMG, hd = B.d[i] / 2 + BMG, ex = Math.abs(c) * hw + Math.abs(sn) * hd, ez = Math.abs(sn) * hw + Math.abs(c) * hd;
        const i0 = Math.max(0, Math.floor((B.x[i] - ex - x0) / PX)), i1 = Math.min(S - 1, Math.ceil((B.x[i] + ex - x0) / PX)), j0 = Math.max(0, Math.floor((B.z[i] - ez - z0) / PX)), j1 = Math.min(S - 1, Math.ceil((B.z[i] + ez - z0) / PX));
        for (let j = j0; j <= j1; j++) { const dz = z0 + (j + 0.5) * PX - B.z[i]; for (let k = i0; k <= i1; k++) { const dx = x0 + (k + 0.5) * PX - B.x[i]; if (Math.abs(dx * c + dz * sn) < hw && Math.abs(-dx * sn + dz * c) < hd) data[j * S + k] = 255; } }
      }
      tex.needsUpdate = true; U.value.set(x0, z0, WIN, 1);
    }
    return { tex, U, at(x, z) { const k = Math.floor((x - U.value.x) / PX), j = Math.floor((z - U.value.y) / PX); return U.value.w > 0.5 && k >= 0 && j >= 0 && k < S && j < S && data[j * S + k] > 0; }, update(p) { const cx = Math.round(p.x / 512) * 512, cz = Math.round(p.z / 512) * 512; if (cx !== cx0 || cz !== cz0) { cx0 = cx; cz0 = cz; draw(cx, cz); } } };
  })();
  // деревья вблизи - летние 3D-модели (вид от ЗРК, Mark: «деревья вблизи - кажется просто картинка»; neartrees.js summer: trees_c по кронам на снимке),
  // карточки forest.js в этом радиусе не ставятся; ?ntr=0 - без них
  const holes = city.objects.filter((o) => o.site).map((o) => [o.x + (o.rx || 0), o.z + (o.rz || 0), o.w / 2 + 25, o.d / 2 + 25]);
  const windTick = groundWind(terr.uniforms, key); // ветер растительности - до леса, деревьев и покрова (берут uniform при создании)
  const nearT = P.trees > 0 && P.bldNear > 0 && num('ntr', 1) > 0 && (WJ.orthoF || WJ.orthoT) ? createNearTrees({ scene, AU: terr.uniforms, H: city.groundH, W: WJ, base: WD, phone, summer: true, snow: 0,
    block: (x, z) => holes.some((h) => Math.abs(x - h[0]) < h[2] && Math.abs(z - h[1]) < h[3]) || (bm ? bm.at(x, z) : false) }) : null;
  let forest = null;
  if (P.trees > 0 && num('forest', 1) > 0) {
    const sfx = phone ? '_lo' : '';
    Promise.all([ktxLoad(`tr_city2_a${sfx}`), ktxLoad(`tr_city2_n${sfx}`)]).then(([tA, tN]) => {
      for (const t of [tA, tN]) { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; }
      forest = createForest(terr.uniforms, tA, tN, { rings: [[13.5, 90, 1.0, 0], [38, phone ? 64 : 80, 1.95, 607]], trc: WJ.orthoT ? [1.5, 1.4, 2.36] : [1, 1, 1],
        holes, bmask: bm, nearCut: nearT ? nearT.R : 0 }); // на площадках объектов деревьев нет
      scene.add(forest.group);
    }).catch((e) => console.warn('река: лес не загрузился:', e.message));
  }
  const cover = WJ.orthoF && P.bldNear > 0 && num('cover', 1) > 0 ? createCover({ scene, AU: terr.uniforms, H: city.groundH, W: WJ, wU16: D.wU16, base: WD, phone }) : null;
  // дома - city-render.js (свои модели «Речного узла» на контурах IGN); в старых кварталах, у храмов и в полях - дома Прованса «Авиа боя»
  // (tools/river/houses.py → pv.bin, раскладка по контурам): вблизи - модели (avia/houses.js, свой бюджет), их коробки игры прячутся в радиусе
  // reach (city-render.js: uMdl вида PV_SLOT), дальше - коробки в цвет штукатурки и черепицы
  let houses = null;
  const PV = WJ.river && WJ.river.pv;
  if (PV && PV.n && P.bldNear > 0 && num('pv', 1) > 0) {
    cachedFetch(WD + 'pv.bin?b=' + PV.v).then((r) => { if (!r.ok) throw new Error('pv.bin ' + r.status); return r.arrayBuffer(); }).then((ab) => {
      const v = new DataView(ab), N = Math.floor(ab.byteLength / 16), H = city.groundH;
      const pk = phone ? P.pvK || 1 : 1, lim = phone ? { n: [40, 500, 2500].map((v) => Math.round(v * pk * pk)), d: [150, 500, 1100].map((v) => Math.round(v * pk)) } : { n: [300, 2500, 9000], d: [250, 900, 2400] }; // телефон: по пресету (main.js P.pvK)
      return createHouses({ AU: terr.uniforms, W: WJ, cU8: D.cU8, H, sites: [], phone, lim, bright: num('pvk', 0.55), place: (add) => {
        for (let i = 0, o = 0; i < N; i++, o += 16) {
          const x = v.getFloat32(o, true), z = v.getFloat32(o + 4, true), r = v.getUint16(o + 8, true) / 65536 * Math.PI * 2, key = PV.keys[v.getUint8(o + 10)];
          add(key, x, z === z ? H(x, z) - 0.25 : 0, z, r, v.getUint8(o + 11) / 100, v.getUint8(o + 12) / 100, v.getUint8(o + 13) / 100);
        }
      } });
    }).then((h) => { houses = h; scene.add(h.group); }).catch((e) => console.warn('река: дома Прованса не загрузились:', e.message));
  }
  const R = {
    terr, AU, ortho, orthoF, cover, get houses() { return houses; }, get forest() { return forest; },
    update(camera, t) {
      renderer.state?.buffers.stencil.setMask(0xff); // кольца земли пишут в трафарет свой бит (terrain.js): без полной маски очистка снимает только последний
      terr.update(camera, t || 0); windTick(t || 0); if (bm) bm.update(camera.position); if (forest) forest.update(camera, camera.position.y - city.groundH(camera.position.x, camera.position.z)); if (ortho) ortho.update(camera.position); if (orthoF) orthoF.update(camera.position); if (cover) cover.update(camera); if (nearT) nearT.update(camera); if (houses) houses.update(camera, t || 0);
    },
  };
  return R;
}
