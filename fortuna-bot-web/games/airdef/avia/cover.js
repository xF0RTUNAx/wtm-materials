// «Речной узел» на реальной земле, вид от ЗРК (Mark 2026-12-06: «в самой вблизи всё равно довольно мыльно, когда комплекс стоит на земле» → «да, делай»):
// объёмный покров у камеры - свои модели основной игры (models/gc.glb: трава, сухая трава, подстилка, камни; city-render.js groundCover).
// Что растёт - по аэрофото под клеткой (тот же разбор цвета, что photoPick в terrain.js): трава / под деревьями, стерня / пашня, гравий; асфальт,
// вода и крыши - пусто. Клетки 3 м в радиусе R (ПК 60 м, телефон 30 м), раскладка клетки считается один раз; пересчёт - сдвиг на 3 м или поворот.
//   const cover = createCover({ scene, H, W, wU16, base: WD, phone }); каждый кадр: cover.update(camera)
/* global THREE */
import { wantModel, modelLoaded, anyModel, setModelBase } from '../models.js?v=20261209d';
import { assetsBase, cachedFetch } from '../offline.js?v=20261209d';
import { ATMO_GLSL } from './atmo.js?v=20261209d';
import { CLOUD_GLSL } from './clouds.js?v=20261209d';

// материал: свет и дымка - как у земли и леса (atmo.js: солнце по высоте, небо, воздушная перспектива; тень облаков); у травинок нормаль - почти вверх
// (карточки иначе темнеют и светлеют пятнами), против солнца - просвет; край радиуса - тает штриховкой. uCvK - калибровка атласа под этот свет (?ck=)
export function coverMat(AU, map, card, R, snow = 0, wind = 0, crown = null) { // crown (neartrees.js): { c, r } - центр и полуоси кроны в осях модели (Vector3): объём кроны в свете, см. TREE // wind: 1 - клонится порывами по высоте над основанием (трава, деревья), 2 - только дрожь листвы (дуб на насыпи) // snow > 0 (neartrees.js, зима): снег на верхних сторонах лап - по нормали до изгиба и рисунку атласа
  const U = { ...AU, map: { value: map }, uR: { value: R }, uCvK: { value: +(new URLSearchParams(location.search).get('ck') || 0.62) }, uCC: { value: crown ? crown.c : new THREE.Vector3() }, uCRd: { value: crown ? crown.r : new THREE.Vector3(1, 1, 1) } };
  const TR = crown && !/[?&]crown=0/.test(location.search);
  return new THREE.ShaderMaterial({ uniforms: U, side: card ? THREE.DoubleSide : THREE.FrontSide, defines: { ...(card ? { CARD: 1 } : {}), ...(TR ? { TREE: 1 } : {}), ...(snow > 0 ? { SNOW: snow.toFixed(2) } : {}), ...(wind ? { WIND: wind } : {}), ...(/[?&]wcol=0/.test(location.search) ? { WSTILL: 1 } : {}) }, vertexShader: `
uniform vec3 uCam, uCC, uCRd; uniform float uR; uniform vec4 uWind; varying vec2 vUv; varying vec3 vN, vNo, vAT, vAL, vSunC, vCol, vW; varying float vGF, vIn, vHb, vGs;
${ATMO_GLSL}
${CLOUD_GLSL}
void main() {
  vUv = uv; vCol = instanceColor; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vGs = 0.55;
  #ifdef WIND
  { // ветер (uWind: x, y - направление, z - сила, w - время; карты с реальной землёй - river/north/swamp-render.js): порывы идут волнами (как forest.js),
    // дерево клонится тем больше, чем выше точка над основанием; трава - на долю своей высоты; листва и травинки ещё дрожат
    vec3 b = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float h = max(wp.y - b.y, 0.0); vec2 wd = uWind.xy;
    float gst = 0.55 + 0.45 * sin(dot(b.xz, wd) / 70.0 - uWind.w * 1.6) * (0.6 + 0.4 * sin(dot(b.xz, vec2(-wd.y, wd.x)) / 230.0 + uWind.w * 0.37));
    vGs = gst;
    #if WIND == 1
    float hs = h * h / (h + 2.0), bend = uWind.z * (0.03 + 0.07 * gst) * hs, sw = uWind.z * 0.4 * min(h, 1.5) * gst * (0.6 + 0.4 * sin(uWind.w * 2.1 + b.x * 0.5 + b.z * 0.4));
    float fl = uWind.z * 0.05 * hs * sin(uWind.w * 2.6 + b.x * 0.37 + b.z * 0.29);
    wp.xz += wd * (bend + sw) + vec2(-wd.y, wd.x) * fl; wp.y -= bend * 0.15 * min(1.0, h / 8.0);
    #endif
    #ifdef CARD
    wp.xyz += uWind.z * 0.25 * min(h, 0.4) * (0.5 + gst) * sin(uWind.w * vec3(6.1, 7.3, 5.2) + position.yzx * 2.1 + b.x * 0.7);
    #endif
  }
  #endif
  vW = wp.xyz; vHb = wp.y - (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y;
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vNo = vN; vIn = 1.0;
  #ifdef TREE
  // крона - один объём (так делают Blitz / Dagor): нормаль листа - к нормали эллипсоида кроны; глубина в кроне (0 - середина, 1 - край) затеняет небо и солнце
  { vec3 q = (position - uCC) / uCRd; vIn = clamp(length(q), 0.0, 1.0); vec3 sn = normalize(mat3(modelMatrix * instanceMatrix) * (q / uCRd));
    #ifdef CARD
    vN = normalize(mix(vN, sn, 0.8));
    #else
    vN = normalize(mix(vN, sn, 0.3));
    #endif
  }
  #elif defined(CARD)
  vN = normalize(mix(vN, vec3(0.0, 1.0, 0.0), 0.75));
  #endif
  vGF = 1.0 - smoothstep(uR * 0.7, uR, distance(wp.xz, uCam.xz));
  atmoVert(wp.xyz, uCam, vAT, vAL); vSunC = sunAt(wp.y) * (1.0 - cloudShadow(wp.xyz, uSun));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`, fragmentShader: `
uniform sampler2D map; uniform vec3 uSun, uAmb, uCam; uniform float uCvK; uniform vec4 uWind; varying vec2 vUv; varying vec3 vN, vNo, vAT, vAL, vSunC, vCol, vW; varying float vGF, vIn, vHb, vGs;
void main() {
  float hd = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (hd > vGF) discard;
  vec4 c = texture2D(map, vUv);
  #ifdef CARD
  if (c.a < 0.45) discard;
  #endif
  vec3 alb = pow(c.rgb, vec3(2.2)), n = normalize(gl_FrontFacing ? vN : -vN);
  #ifdef CARD
  alb = mix(vec3(dot(alb, vec3(0.3, 0.59, 0.11))), alb, 0.45); /* насыщенность атласа - вполовину: оттенок даёт фото (vCol), иначе сухая трава рыжая на бледной стерне */
  #endif
  alb *= vCol * uCvK;
  #if defined(TREE) && !defined(CARD)
  alb = mix(vec3(dot(alb, vec3(0.3, 0.59, 0.11))), alb, 0.6) * 0.82; /* кора: на солнце атлас сосны горел оранжевым - серо-бурая и темнее */
  #endif
  #if defined(CARD) && !defined(TREE)
  #if defined(WIND) && !defined(WSTILL)
  { float k = uWind.z * smoothstep(0.0, 0.35, vHb); alb *= 1.0 + 1.1 * k * (vGs - 0.55); alb = mix(alb, alb * vec3(1.12, 1.1, 0.92), clamp(k * max(vGs - 0.55, 0.0) * 2.5, 0.0, 1.0)); } /* порыв бежит по полю светлой волной: травинки ложатся изнанкой к небу (Ghost of Tsushima); ?wcol=0 - без */
  #endif
  alb *= mix(0.42, 1.0, smoothstep(0.0, 0.22, vHb)); /* трава: тёмный корень (в пучке до земли свет не доходит) - пучок врастает в землю, а не лежит на ней */
  #endif
  #ifdef SNOW
  { float up = (gl_FrontFacing ? vNo.y : -vNo.y), lum = dot(c.rgb, vec3(0.3, 0.59, 0.11));
    #ifdef CARD
    float sm = smoothstep(-0.15, 0.55, up) * smoothstep(0.08, 0.32, lum + 0.12 * fract(vW.x * 1.7 + vW.z * 2.3)) * SNOW; /* лапы сверху - под снегом, снизу и в глубине кроны - тёмная хвоя */
    #else
    float sm = smoothstep(0.55, 0.9, up) * SNOW * 0.8; /* кора: снег на верхних сторонах сучьев */
    #endif
    alb = mix(alb, vec3(0.62, 0.66, 0.72) * (0.8 + 0.4 * lum), sm); }
  #endif
  #ifdef CARD
  n = vN;
  #endif
  #ifdef TREE
  // свет кроны: обёрнутый к солнцу (лист пропускает свет - терминатор мягкий), небо гаснет к середине и низу кроны, солнце в глубине - пятнами;
  // против солнца край кроны светится насквозь (жёлто-зелёный просвет). Цена - несколько операций, без выборок (телефон - так же)
  float ndl = dot(n, uSun), ao = mix(0.4, 1.0, smoothstep(0.25, 0.95, vIn)), sky = ao * (0.62 + 0.38 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
  float spk = fract(sin(dot(floor(vW * 1.7), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float sh = mix(step(0.62, spk) * 0.8, 1.0, smoothstep(0.6, 0.95, vIn)); // в глубину кроны солнце доходит пятнами
  vec3 lt = uAmb * sky + vSunC * clamp((ndl + 0.3) / 1.3, 0.0, 1.0) * 0.95 * mix(0.25, 1.0, sh);
  #ifdef CARD
  { float bk = pow(max(dot(normalize(vW - uCam), uSun), 0.0), 3.0); lt += vSunC * vec3(1.15, 1.2, 0.7) * bk * smoothstep(0.55, 1.0, vIn) * (1.0 - max(ndl, 0.0)) * 0.7; }
  { float nv = abs(dot(n, normalize(uCam - vW))); lt += uAmb * 0.9 * pow(1.0 - nv, 4.0) * smoothstep(0.6, 1.0, vIn); } /* край кроны светлее от неба (Френель, Crysis / Frostbite): силуэт не войлочный; блика солнца на листве нет - он и даёт пластик */
  #endif
  #else
  vec3 lt = uAmb + vSunC * max(dot(n, uSun), 0.0) * 0.85;
  #endif
  #if defined(CARD) && !defined(TREE)
  lt += vSunC * pow(max(dot(normalize(vW - uCam), uSun), 0.0), 3.0) * 0.25; /* против солнца - просвет травинок */
  #endif
  gl_FragColor = vec4(alb * lt * vAT + vAL, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
}

const C = 3, HMAX = 45;
// наборы: [ключ, вес]; плотность - пучков на м² у камеры
const SET = { // плоских карточек подстилки (gc_lit_*) нет: на ярком поле они читались тёмными прямоугольниками (в основной игре со сканами их тоже нет)
  meadow: [['gc_gr_meadow', 25], ['gc_gr_meadow_b', 12], ['gc_gr_mixed', 18], ['gc_gr_mixed_b', 8], ['gc_gr_dry', 12], ['gc_gr_wormwood', 0.8], ['gc_tussock', 5], ['gc_boulder_s', 0.15]],
  under: [['gc_gr_mixed', 10], ['gc_fern_bracken', 1.5], ['gc_nettle', 1.2], ['gc_branch', 0.3], ['gc_tussock', 2], ['gc_gr_weed', 3]],
  stubble: [['gc_gr_dry', 16], ['gc_gr_weed', 3], ['gc_gr_mixed', 1.5], ['gc_tussock', 1], ['gc_pebbles', 1.5]],
  plough: [['gc_pebbles', 4], ['gc_gr_weed', 1], ['gc_gr_dry', 1.5]],
  gravel: [['gc_pebbles', 6], ['gc_gr_dry', 1.2], ['gc_gr_weed', 0.6]],
};
const DEN = { meadow: 4.5, under: 2.2, stubble: 3.5, plough: 0.8, gravel: 0.7 };
// зима (north, winter: true): свои зимние модели основной игры (city-render GC_SET w_*: стебли в инее, зонтики, можжевельник, ёлочки, валуны под снегом)
// по зимнему фото: чистый снег - редкие стебли пятнами, тонкий снег / проталины - гуще, под кронами - подрост и стебли, тёмное серое (скала, осыпь) - камни
const WSET = {
  w_field: [['gc_w_stems', 30], ['gc_w_umbels', 3], ['gc_w_boulder_s', 0.12], ['gc_w_boulder', 0.04]],
  w_thin: [['gc_w_stems', 24], ['gc_w_umbels', 5], ['gc_w_juniper', 1.2], ['gc_w_boulder_s', 0.3], ['gc_w_boulder', 0.08]],
  w_forest: [['gc_w_spruce', 1.2], ['gc_w_stems', 14], ['gc_w_juniper', 2], ['gc_w_boulder', 0.3], ['gc_w_boulder_s', 0.4]],
  w_slope: [['gc_w_boulder', 1], ['gc_w_boulder_s', 2.5], ['gc_w_stems', 3]],
};
const WDEN = { w_field: 1.1, w_thin: 1.8, w_forest: 1.4, w_slope: 0.5 };
export function surfWinter(r, g, b) {
  const L = 0.3 * r + 0.59 * g + 0.11 * b, mx = Math.max(r, g, b), sat = (mx - Math.min(r, g, b)) / Math.max(mx, 0.02);
  if (L > 0.72) return 'w_field';
  if (L < 0.4 && g >= r - 0.01) return 'w_forest';
  if (L < 0.5 && sat < 0.12) return 'w_slope';
  return 'w_thin';
}
// осень («Туманная топь», swamp-render.js: autumn) - осенние модели основной игры (city-render GC_SET a_*), без плоских gc_lit_*: по осеннему фото
// Монт-д'Аре - бурый вереск (ланды), зелёный луг, подлесок с листвой и папоротником под кронами, тёмный торф с осокой, светлые выходы кварцита
const ASET = {
  a_heath: [['gc_a_grass', 14], ['gc_gr_dry', 10], ['gc_bush_blue', 1], ['gc_a_lingon', 0.8], ['gc_a_fern', 2], ['gc_gr_sedge', 3], ['gc_bush_juniper', 0.3]], // без валунов: на буром фото они выходили рыжими комками
  a_meadow: [['gc_gr_meadow', 18], ['gc_gr_mixed', 12], ['gc_a_grass', 10], ['gc_gr_dry', 4], ['gc_a_leaves', 0.8]],
  a_under: [['gc_a_leaves', 15], ['gc_a_grass', 8], ['gc_a_pile', 3], ['gc_a_cones', 2], ['gc_a_lingon', 2], ['gc_a_fern', 4], ['gc_fern_bracken', 2], ['gc_fern_shield', 1], ['gc_bush_blue', 1.5], ['gc_a_mush', 0.5], ['gc_a_amanita', 0.2], ['gc_moss', 0.6], ['gc_stump', 0.12], ['gc_log', 0.08], ['gc_branch', 0.2]],
  a_bog: [['gc_gr_sedge', 20], ['gc_a_grass', 6], ['gc_reed', 2], ['gc_horsetail', 2], ['gc_moss', 1]],
  a_rock: [['gc_boulder', 1], ['gc_boulder_s', 2.5], ['gc_a_grass', 3], ['gc_gr_dry', 2], ['gc_moss', 0.6]],
};
const ADEN = { a_heath: 3.6, a_meadow: 4.2, a_under: 2.0, a_bog: 3.0, a_rock: 0.8 };
export function surfAutumn(r, g, b) { // sRGB ~2 м; пороги - по плиткам ortho у РЛС и у торфяника (вереск: g - r ≈ -0,05, L ≈ 0,25; луг g - r ≈ +0,03; лес L < 0,2)
  const L = 0.3 * r + 0.59 * g + 0.11 * b, mx = Math.max(r, g, b), sat = (mx - Math.min(r, g, b)) / Math.max(mx, 0.02);
  if (sat < 0.085) return L < 0.4 ? null : 'a_rock'; // асфальт - пусто, светлый серый камень - валуны
  if (g - r > 0.01) return L < 0.2 ? 'a_under' : 'a_meadow';
  if (g - r > -0.02 && L < 0.2) return 'a_under';
  if (L < 0.16) return 'a_bog';
  return L > 0.42 && sat < 0.2 ? 'a_rock' : 'a_heath';
}
const OBJ = /^gc_(w_boulder|boulder|rubble|stump|log|branch|moss|pebbles|tussock|a_mush|a_amanita|a_cones|a_pile)/, FLAT = /^gc_(lit_|pebbles|moss|branch)/;
const BRIGHT = { K: 1.75, D: 1.35 }; // как в основной игре (city-render GC_BRIGHT, лето): камни и дерево атласа - под сильное солнце пробы
const keep = (d, R) => d < 12 ? 1 : d < 30 ? 1 - 0.65 * (d - 12) / 18 : 0.35 - 0.27 * Math.min(1, (d - 30) / Math.max(1, R - 30));
const hsh = (i, j, s) => { let h = (i * 374761393 + j * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ветер растительности на картах с реальной землёй (river / north / swamp-render.js): общий uniform земли - лес (forest.js), ближние деревья и покров
// берут его из AU при создании, поэтому - до них. Направление - как ветер карты (main.js windV, дым сносит туда же), сила - по погоде. Вернёт tick(t)
export function groundWind(U, key = '') {
  if (!U.uWind) U.uWind = { value: new THREE.Vector4(0.96, 0.27, /rain|storm|overcast|snow/.test(key) ? 0.55 : /fog/.test(key) ? 0.12 : 0.3, 0) };
  return (t) => { const W = U.uWind.value; W.w = t; const a = 0.275 + 0.2 * Math.sin(t * 0.013); W.x = Math.cos(a); W.y = Math.sin(a); };
}

// тип поверхности по цвету фото (sRGB 0…1, усреднение ~2 м) - как photoPick в terrain.js
export function surfOf(r, g, b) {
  const L = 0.3 * r + 0.59 * g + 0.11 * b, mx = Math.max(r, g, b), sat = (mx - Math.min(r, g, b)) / Math.max(mx, 0.02);
  if (g - r > -0.005) return L < 0.165 ? 'under' : 'meadow';
  if (sat < 0.085) return L < 0.4 ? null : 'gravel'; // асфальт - пусто
  return L < 0.37 ? 'plough' : 'stubble';
}

export function createCover({ scene, AU, H, W, wU16, base, phone = false, R = phone ? 30 : 60, winter = false, autumn = false, dk = +(new URLSearchParams(location.search).get('cvd') || 1) }) { // dk - доля густоты (?cvd= - подбор на телефоне)
  const SETS = winter ? WSET : autumn ? ASET : SET, DENS = winter ? WDEN : autumn ? ADEN : DEN, surf = winter ? surfWinter : autumn ? surfAutumn : surfOf; // AU - uniforms земли (terr.uniforms: солнце, небо, облака, камера)
  const F = W.orthoF, T0 = W.orthoT;
  // фото под точкой: ближние плитки 0,25 м (уменьшены до 1 м), иначе плитки 2 м; загрузка по запросу, пока нет - null
  const tiles = new Map();
  function tileData(dir, o, i, j, px) {
    const k = dir + i + '_' + j; let t = tiles.get(k); if (t) return t.d;
    tiles.set(k, t = { d: null });
    cachedFetch(`${base}${dir}/${i}_${j}.${o.fmt || 'webp'}${o.v ? '?b=' + o.v : ''}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then((b) => createImageBitmap(b, { resizeWidth: px, resizeHeight: px, resizeQuality: 'medium' }))
      .then((bm) => { const cv = new OffscreenCanvas(px, px), cx = cv.getContext('2d'); cx.drawImage(bm, 0, 0); bm.close(); t.d = { px, a: cx.getImageData(0, 0, px, px).data }; dirty = true; })
      .catch(() => { t.d = { px: 0 }; });
    return null;
  }
  function photoAt(x, z) { // среднее 2 × 2 м
    for (const [dir, o, px] of [['ortho-f', F, 256], ['ortho', T0, 512]]) {
      if (!o) continue; const fi = (x - o.x0) / o.tile, fj = (z - o.z0) / o.tile, i = Math.floor(fi), j = Math.floor(fj);
      if (o.box && (i < o.box[0] || j < o.box[1] || i >= o.box[2] || j >= o.box[3])) continue;
      const d = tileData(dir, o, i, j, px); if (!d) return null; if (!d.px) continue;
      const u = Math.min(d.px - 2, Math.floor((fi - i) * d.px)), v = Math.min(d.px - 2, Math.floor((fj - j) * d.px)); let r = 0, g = 0, b = 0;
      const st = Math.max(1, Math.round(2 * d.px / o.tile)); // 2 м в пикселях плитки
      for (let dv = 0; dv < st; dv++) for (let du = 0; du < st; du++) { const q = ((Math.min(d.px - 1, v + dv)) * d.px + Math.min(d.px - 1, u + du)) * 4; r += d.a[q]; g += d.a[q + 1]; b += d.a[q + 2]; }
      const nn = st * st * 255; return [r / nn, g / nn, b / nn];
    }
    return false; // фото здесь нет - пусто
  }
  const n = W.n, stp = 2 * W.half / (n - 1);
  const wet = (x, z) => { const i = Math.round((x + W.half) / stp), j = Math.round((z + W.half) / stp); if (i < 0 || j < 0 || i >= n || j >= n) return false; const w = wU16[j * n + i]; return w > 0 && w / 10 - 500 > H(x, z) - 0.4; };

  const kinds = new Map(), KL = [];
  for (const L of Object.values(SETS)) for (const [k] of L) if (!kinds.has(k)) { const K = { key: k, id: KL.length, meshes: [], n: 0, cap: 256, h: 0.4 }; K.arr = new Float32Array(K.cap * 16); K.col = new Float32Array(K.cap * 3); kinds.set(k, K); KL.push(K); }
  const pick = (L, t) => { let s = 0; for (const e of L) s += e[1]; t *= s; for (const e of L) { t -= e[1]; if (t <= 0) return e[0]; } return L[L.length - 1][0]; };
  const cells = new Map(), EMPTY = new Float32Array(0);
  function cellOf(i, j) {
    const ck = i * 65536 + j, e = cells.get(ck); if (e) return e.a;
    const cx = (i + 0.5) * C, cz = (j + 0.5) * C, ph = photoAt(cx, cz); if (ph === null) return EMPTY; // фото ещё грузится - клетку посчитаем позже
    const ctx = !ph || wet(cx, cz) ? null : surf(...ph), ent = { x: cx, z: cz, a: EMPTY }; cells.set(ck, ent); if (!ctx) return EMPTY;
    const rr = rnd(((i * 73856093) ^ (j * 19349663)) >>> 0), out = [];
    const clump = 0.35 + 1.5 * Math.min(1, Math.max(0, (hsh(Math.floor(cx / 9), Math.floor(cz / 9), 7) - 0.3) / 0.4)); // куртинами
    const cnt = Math.round(DENS[ctx] * dk * clump * C * C * (0.55 + 0.9 * rr()));
    for (let q = 0; q < cnt; q++) {
      const k = pick(SETS[ctx], rr()), x = i * C + rr() * C, z = j * C + rr() * C; if (wet(x, z)) continue;
      const p2 = photoAt(x, z); if (p2 && surf(...p2) === null) continue; // край асфальта, крыши - без травы
      const obj = OBJ.test(k), flat = FLAT.test(k), sc = 0.6 + rr() * 0.8, sy = obj || flat ? 1 : 0.85 + rr() * 0.35;
      const y = H(x, z) + (flat && !obj ? 0.015 : obj ? -0.03 * sc : -0.01);
      // цвет: трава - к оттенку фото в этой точке (выгоревшее - суше, зелёное - зеленее), камни - только яркость
      const v = 0.92 + rr() * 0.16; let cr = v, cg = v, cb = v;
      if (!obj && p2 && !winter) { const s = p2[0] + p2[1] + p2[2] + 1e-3, tr = p2[0] / s * 3, tg = p2[1] / s * 3, tb = p2[2] / s * 3; cr *= 1 + (tr - 1) * 0.8; cg *= 1 + (tg - 1) * 0.8; cb *= 1 + (tb - 1) * 0.8; } /* оттенок - к фото (на выгоревшей стерне пучки атласа были рыжими); яркость своя - трава темнее голой земли */
      if (/boulder/.test(k) && winter) { cr *= 1.45; cg *= 1.45; cb *= 1.4; } /* зимние валуны атласа под этим светом выходили почти чёрными */
      if (/boulder|pebbles/.test(k) && !winter) { cr *= 1.7; cg *= 1.62; cb *= 1.5; }
      if (/under|forest/.test(ctx)) { cr *= 0.6; cg *= 0.62; cb *= 0.66; } /* под кронами - в тени: трава не светится (своей тени у покрова нет) */
      out.push(kinds.get(k).id, x, y, z, rr() * 6.2832, sc, sy, cr, cg, cb);
    }
    return (ent.a = out.length ? Float32Array.from(out) : EMPTY);
  }

  let lx = 1e9, lz = 1e9, lyaw = 1e9, ready = false, dirty = false;
  setModelBase(assetsBase()); wantModel('gc'); // как plane.js: на сайте - R2, локально - папка игры
  function attach() {
    const grp = anyModel('gc'); if (!grp) return;
    for (const K of KL) {
      const part = grp.getObjectByName(K.key); if (!part) continue;
      const box = new THREE.Box3().setFromObject(part); K.h = Math.max(0.05, box.max.y);
      K.im = new THREE.InstancedBufferAttribute(K.arr, 16).setUsage(THREE.DynamicDrawUsage); K.ic = new THREE.InstancedBufferAttribute(K.col, 3).setUsage(THREE.DynamicDrawUsage);
      part.traverse((c) => {
        if (!c.isMesh) return; const m0 = c.material, card = !!m0.alphaTest;
        const m = coverMat(AU, m0.map, card, R, 0, card ? 1 : 0); /* качается трава; камни и сучья - нет */ m.uniforms.uCvK.value *= BRIGHT[c.name.split('|gc_')[1] || ''] || 1;
        const im = new THREE.InstancedMesh(c.geometry, m, K.cap); im.instanceMatrix = K.im; im.instanceColor = K.ic; im.count = 0; im.visible = false; im.frustumCulled = false; im.name = 'cover_' + K.key;
        scene.add(im); K.meshes.push(im);
      });
    }
    ready = true;
  }
  function update(cam) {
    if (!ready) { if (modelLoaded('gc')) attach(); if (!ready) return; }
    const p = cam.position, ph = p.y - H(p.x, p.z);
    if (ph > HMAX) { for (const K of KL) for (const m of K.meshes) m.visible = false; lx = 1e9; return; }
    const e = cam.matrixWorld.elements, dx = -e[8], dy = -e[9], dz = -e[10], hh = Math.hypot(dx, dz); let fx = 0, fz = 0, cosL = -2;
    if (Math.abs(dy) < 0.75 && hh > 1e-3) { fx = dx / hh; fz = dz / hh; const hf = Math.atan(Math.tan((cam.fov || 60) * Math.PI / 360) * (cam.aspect || 1.8)); cosL = Math.cos(Math.min(Math.PI, hf + 0.35)); }
    const yaw = cosL > -2 ? Math.atan2(fx, fz) : 0, turned = Math.abs(Math.atan2(Math.sin(yaw - lyaw), Math.cos(yaw - lyaw))) > 0.14;
    if (!dirty && !turned && Math.abs(p.x - lx) < 3 && Math.abs(p.z - lz) < 3) return; lx = p.x; lz = p.z; lyaw = yaw; dirty = false;
    for (const K of KL) K.n = 0;
    const i0 = Math.floor((p.x - R) / C), i1 = Math.floor((p.x + R) / C), j0 = Math.floor((p.z - R) / C), j1 = Math.floor((p.z + R) / C), R2 = (R + C) ** 2, ph2 = ph * ph;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const ccx = (i + 0.5) * C - p.x, ccz = (j + 0.5) * C - p.z; if (ccx * ccx + ccz * ccz > R2) continue;
      const c = cellOf(i, j);
      for (let o = 0; o < c.length; o += 10) {
        const x = c[o + 1], z = c[o + 3], d = Math.sqrt((x - p.x) ** 2 + (z - p.z) ** 2 + ph2); if (d > R) continue;
        if (cosL > -2 && d > 8 && ((x - p.x) * fx + (z - p.z) * fz) < cosL * Math.hypot(x - p.x, z - p.z)) continue;
        const K = KL[c[o]], sc = c[o + 5], h = K.h * sc, kp = keep(d, R); if (d > 25 + 120 * h || (c[o + 4] * 9.13) % 1 > kp) continue;
        if (K.n >= K.cap) { K.cap *= 2; const a = new Float32Array(K.cap * 16), cl = new Float32Array(K.cap * 3); a.set(K.arr); cl.set(K.col); K.arr = a; K.col = cl; K.grow = true; }
        const nI = K.n++, a = K.arr, s = sc * Math.min(1.8, Math.pow(1 / Math.max(kp, 0.05), 0.25)), cs = Math.cos(c[o + 4]) * s, sn = Math.sin(c[o + 4]) * s, b = nI * 16;
        a[b] = cs; a[b + 1] = 0; a[b + 2] = -sn; a[b + 3] = 0; a[b + 4] = 0; a[b + 5] = s * c[o + 6]; a[b + 6] = 0; a[b + 7] = 0; a[b + 8] = sn; a[b + 9] = 0; a[b + 10] = cs; a[b + 11] = 0; a[b + 12] = x; a[b + 13] = c[o + 2]; a[b + 14] = z; a[b + 15] = 1;
        K.col[nI * 3] = c[o + 7]; K.col[nI * 3 + 1] = c[o + 8]; K.col[nI * 3 + 2] = c[o + 9];
      }
    }
    if (cells.size > 4 * Math.PI * (R / C) ** 2) { const FF = (2 * R) ** 2; for (const [k, ce] of cells) if ((ce.x - p.x) ** 2 + (ce.z - p.z) ** 2 > FF) cells.delete(k); }
    for (const K of KL) {
      if (!K.meshes.length) continue;
      if (K.grow) { K.grow = false; K.im = new THREE.InstancedBufferAttribute(K.arr, 16).setUsage(THREE.DynamicDrawUsage); K.ic = new THREE.InstancedBufferAttribute(K.col, 3).setUsage(THREE.DynamicDrawUsage); for (const m of K.meshes) { m.instanceMatrix = K.im; m.instanceColor = K.ic; } }
      else if (K.n) { K.im.updateRange.count = K.n * 16; K.im.needsUpdate = true; K.ic.updateRange.count = K.n * 3; K.ic.needsUpdate = true; }
      for (const m of K.meshes) { m.count = K.n; m.visible = K.n > 0; }
    }
  }
  return { update, get count() { return KL.reduce((s, K) => s + K.n, 0); }, get ready() { return ready; } };
}
