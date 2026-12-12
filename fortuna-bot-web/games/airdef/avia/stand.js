// Стенд земли «Авиа бой»: мир из tools/avia/world-bake.js (avia/world/*), земля кольцами (terrain.js), свободный полёт и облёт для замера.
// ПК: мышь - обзор (зажать), WASD - полёт, R/F - вверх/вниз, Shift - быстрее, колесо - скорость. Телефон: облёт сам, касание с протяжкой - обзор.
// Параметры: ?auto=1 облёт, ?pr=1.5 плотность пикселей, ?aa=0 без MSAA, ?lv=9 колец, ?G=64 клеток, ?s0=16 шаг, ?spd=250 м/с.
/* global THREE */
import { worldTextures, createTerrain, heightFn, setDetail, setWaves, setSat, setSatNear } from './terrain.js?v=20261212a';
import { createOrthoRing } from './ortho-ring.js?v=20261212a';
import { ktxInit, ktxLoad, ktxLoadUrl } from '../ktx.js?v=20261212a';
import { ATMO_GLSL, ATMO_PRESETS, atmoUniforms, setAtmo } from './atmo.js?v=20261212a';
import { setPaintSky } from '../paint.js?v=20261212a';
import { CLOUD_PRESETS, CLOUD_ATLASES, cloudUniforms, setClouds, createClouds } from './clouds.js?v=20261212a';
import { createForest } from './forest.js?v=20261212a';
import { createCover } from './cover.js?v=20261212a';
import { createFlora } from './flora.js?v=20261212a';
import { createHouses } from './houses.js?v=20261212a';
import { createAirbase } from './airbase.js?v=20261212a';
import { createPlane } from './plane.js?v=20261212a';
import { loadFlameAtlas } from './flame.js?v=20261212a';
import { createAviaRun } from './avia-progress.js?v=20261212a';
import { createWeather } from './weather.js?v=20261212a';
import { createCombat } from './combat.js?v=20261212a';
import { createAviaNet, aviaAccount, aviaTicket } from './net.js?v=20261212a';
import { createNetUI } from './netui.js?v=20261212a';
import { createTraining } from './training.js?v=20261212a';
import { createAviaUI } from './avia-ui.js?v=20261212a';
import { tr, trDom } from '../i18n.js?v=20261212a';
import { assetsBase } from '../offline.js?v=20261212a';
import { createSound } from '../sound.js?v=20261212a';
import { GTILES_S } from '../ground-tiles-scan.js?v=20261212a';
import { GTILES_SEASON } from '../ground-tiles-season.js?v=20261212a';
import { GTILES_AV } from '../ground-tiles-avia.js?v=20261212a';
import { createAviaMap } from './avmap.js?v=20261212a';
import { AV_PLANE, avAnyPlane, avPlaneAr } from './avia-data.js?v=20261212a';
import { airsFor } from './online.js?v=20261212a';
import { pickSams, samsForAr, planGround, flattenPlan, planFrom } from './ground.js?v=20261212a';
import { WAR_PLANS } from './war-plans-data.js?v=20261212a';
import { createSortieUI } from './sortie.js?v=20261212a';
import { createPodView } from './pod.js?v=20261212a';
import { createPlaneShadow } from './plane-shadow.js?v=20261212a';
import { avRoles, sortieLoad, sortieIds } from './strike-data.js?v=20261212a';
import { ico } from '../icons.js?v=20261212a';

const Q = new URLSearchParams(location.search), num = (k, d) => (Q.has(k) ? +Q.get(k) : d);
const TOUCH = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('touch') === '1'; /* ?touch=1 - телефонные лимиты на ПК (замеры) */
// пресеты графики - как в основной игре (main.js PRESETS: Низкий / Средний / Высокий / Ультра); ?gfx=low|medium|high|ultra; по умолчанию телефон - «Высокий», ПК - «Ультра»
// pr - плотность пикселей, aa - сглаживание, dk - детали земли (uDK: 1 вблизи, 2 с высоты, 4 антиповтор, 8/16 нормали), fr - дальнее кольцо леса (×19 м), cr - поле облаков (×2,5 км), abN - подробный аэродром до, м
const GFX = { low: { psh: 0, fsh: null, pr: 1.25, aa: 0, dk: 2, fr: 44, cr: 6, abN: 600, fl: 0 }, medium: { psh: 1024, fsh: [44, 0], pr: 1.5, aa: 0, dk: 3, fr: 64, cr: 8, abN: 900, fl: 0.5 }, high: { psh: 1024, fsh: [60, 0], pr: 2, aa: 0, dk: 11, fr: 80, cr: 10, abN: 1200, fl: 1 }, ultra: { psh: 2048, fsh: [90, 80], pr: 2, aa: 1, dk: 31, fr: 80, cr: 10, abN: 2600, fl: 1.6 } }; /* psh - карта теней самолёта (plane-shadow.js), fsh - тени леса: клеток по стороне у ближнего и дальнего кольца (forest.js) */ /* fl - растительность Прованса у аэродромов (flora.js): доля лимита экземпляров, 0 - выкл */
let gfxLS = null; try { gfxLS = window.AVIA_GAME ? localStorage.getItem('fortuna_airdef_gfx') : null; } catch (_) { /* нет хранилища */ }
const GQ = GFX[new URLSearchParams(location.search).get('gfx')] || GFX[gfxLS] || (TOUCH ? GFX.high : GFX.ultra); /* игра: пресет из Настроек основной игры (Кастомный - как по умолчанию) */
const hud = document.getElementById('hud');

async function load(url, onp) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const len = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onp(got, len); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out.buffer;
}

const t0 = performance.now();
const GAME = !!window.AVIA_GAME; let doors = null; const leaveToMenu = () => { const go = () => { if (doors) doors.carry('menu'); location.replace(new URL('airdef.html', location.href).href); }; if (doors) doors.run(go); else go(); }; /* игра (games/avia.html): Прованс, пресет из Настроек, створки, выход в ангар; стенд - avia/stand.html */
if (GAME) { document.title = tr('Авиа бой'); trDom(document.body); } /* язык - как в основной игре (i18n.js, localStorage): название окна и статичный HTML avia.html; подписи, созданные кодом, идут через tr сами */
const TRAIN = GAME && (Q.has('lesson') || Q.get('train') === '1'); /* ?lesson=<id> - урок «Обучения» (training.js, avia/lessons.js; ?train=1 - первый урок): без ботов боя, времени и опыта */
// онлайн (AVIA_DESIGN.md §9): ?room=<код> - бой комнаты из лобби меню (avia/lobby.js): место уже на сервере, вход тем же аккаунтом с resume;
// ?net=<код> | new - только для проверок разработчика (своя комната или вход по коду без лобби, «Готов» - сам). Связь - сразу, до загрузки карты:
// сервер держит место 60 с, а карта на телефоне грузится дольше
const LW = TRAIN && num('war', 0) > 0; /* урок раздела «Смешанные» (avia/lessons.js war): наземная война, ЗРК, ударное и окно вылета - как в бою */
const ROOM = GAME && !TRAIN && Q.has('room'), NET = GAME && !TRAIN && (ROOM || Q.has('net')); let net = null, netFail = false;
const netReady = NET ? (ROOM ? netResume() : netLobby()) : null;
const WQ = new URLSearchParams(location.search).get('world') || (GAME ? 'provence' : ''), WD = WQ === 'provence' ? assetsBase() + 'avia/world-provence/' : /^[a-z]+$/.test(WQ) ? new URL('world-' + WQ + '/', import.meta.url).href : new URL('world/', import.meta.url).href; /* ?world=avignon - проба «Речного узла» на реальной земле (локальная папка world-avignon, tools/avia/world-real.py AV_PLACE=avignon) */ /* Прованс - на сайте из хранилища R2 (в git только world.json), локально - из папки */ /* от модуля, не от страницы: игра лежит в games/, стенд - в games/airdef/avia/ */ /* ?world=provence - реальная местность (tools/avia/world-real.py) */
const W = await (await fetch(WD + 'world.json?v=20261212a')).json(); const WB = W.bv ? '?b=' + W.bv : ''; /* файлы мира - с версией: R2 отдаёт их с кэшем на сутки, телефон держал прежний height.bin (аэродромы «проваливались»); bv - tools/avia/world-ver.py */
const prog = { h: 0, w: 0, c: 0 }, total = W.n * W.n * 5;
const show = () => { hud.textContent = `загрузка мира… ${Math.round((prog.h + prog.w + prog.c) / total * 100)} %`; };
const [hb, wb, cb] = await Promise.all([
  load(WD + 'height.bin' + WB, (g) => { prog.h = g; show(); }), load(WD + 'water.bin' + WB, (g) => { prog.w = g; show(); }), load(WD + 'cover.bin' + WB, (g) => { prog.c = g; show(); })]);
const tLoad = performance.now() - t0;
// файлы с заголовком? world-bake пишет ровно n² значений (возможен небольшой заголовок - берём хвост)
const hU16 = new Uint16Array(hb, hb.byteLength - W.n * W.n * 2), wU16 = new Uint16Array(wb, wb.byteLength - W.n * W.n * 2), cU8 = new Uint8Array(cb, cb.byteLength - W.n * W.n);
// пара аэродромов боя по АР (online.js AIR_PAIRS, Mark 2026-12-05: «адаптируй карту для каждого АР»): онлайн - от сервера (start.air), одиночный бой
// и уроки - по АР самолёта. Дальше весь код берёт аэродромы из W.airs. Класс 8 «аэродром» - только площадкам пары (на карте у всех шести площадок свой покров)
const ST0 = NET ? (await netReady).start : null; /* онлайн: start сервера (пара аэродромов, режим «Прикрытие + Штурмовка + ПВО») */
{ const arOf = () => (Q.has('ar') ? +Q.get('ar') : avPlaneAr(Q.get('plane') || 'mig29')); /* ?ar=1..6 - пара для проверки (стенд) */ W.airs = airsFor(W, (ST0 && ST0.air) || arOf());
  const n = W.n, st = 2 * W.half / (n - 1);
  for (const a of W.airs) { const ca = Math.cos(a.a || 0), sa = Math.sin(a.a || 0), r = Math.hypot(a.w, a.d) / 2, i0 = Math.max(0, Math.floor((a.x - r + W.half) / st)), i1 = Math.min(n - 1, Math.ceil((a.x + r + W.half) / st)),
      j0 = Math.max(0, Math.floor((a.z - r + W.half) / st)), j1 = Math.min(n - 1, Math.ceil((a.z + r + W.half) / st));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = i * st - W.half - a.x, dz = j * st - W.half - a.z; if (Math.abs(dx * ca - dz * sa) <= a.w / 2 && Math.abs(dx * sa + dz * ca) <= a.d / 2) cU8[j * n + i] = 8; } } }
// «Прикрытие + Штурмовка + ПВО» (?war=1): базы и позиции ЗРК по паре аэродромов; земля под ними выровнена, покров - луг (ground.js flattenPlan) - до текстур
const coverAt = (x, z) => { const st = 2 * W.half / (W.n - 1); return cU8[Math.min(W.n - 1, Math.max(0, Math.round((z + W.half) / st))) * W.n + Math.min(W.n - 1, Math.max(0, Math.round((x + W.half) / st)))]; };
// онлайн - расстановка пары из war-plans-data.js (та же, что у сервера: tools/avia/war-plans.js); одиночный бой - считается здесь
const warPlan = TRAIN && !LW ? null : ST0 ? (ST0.war ? planFrom(WAR_PLANS[(ST0.air || []).join('-')] || null) : null) : num('war', 0) > 0 ? planGround({ H: heightFn(W, hU16), coverAt, airs: W.airs, inPlay: (x, z) => Math.hypot(x - (W.cx || 0), z - (W.cz || 0)) < (W.play || 64000) - 3000 }) : null;
if (warPlan) flattenPlan(warPlan, W, hU16, cU8);

const renderer = new THREE.WebGLRenderer({ antialias: num('aa', GQ.aa) > 0, /* Mark 2026-11-30: на телефоне ×2 без сглаживания (сглаживание стоило 6 мс кадра) */ stencil: true, powerPreference: 'high-performance' });
renderer.localClippingEnabled = true; /* обломки сбитого самолёта режутся плоскостями (wreck.js) */
renderer.setPixelRatio(num('pr', Math.min(devicePixelRatio, GQ.pr)));
renderer.setSize(innerWidth, innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 3, 160000);
// атмосфера (atmo.js): одно небо для неба, света и дали; ?atmo=sunset - закат
const AU = Object.assign(atmoUniforms(), cloudUniforms()); const CLOUDS = num('clouds', 1) > 0; let atmoKey = ATMO_PRESETS[Q.get('atmo')] ? Q.get('atmo') : 'clear';
// отражение на краске самолётов и техники (paint.js): небо этой атмосферы сверху, земля снизу. Раньше его здесь никто не задавал - в отражении был чёрный,
// обшивка выглядела матовым пластиком (Mark 2026-12-11: «пластиково»). Панорамы облаков нет - только цвета неба; ?psky=0 - как было
const PGND = { value: new THREE.Vector3() }; if (num('psky', 1) > 0) setPaintSky({ skyTex: { value: null }, skyOn: { value: 0 }, skyU: { value: 0 }, skyK: { value: 1 }, zenith: AU.uSkyZ, horizon: AU.uSkyH, ground: PGND, sunDir: AU.uSun });
const paintGround = () => { const s = AU.uSunL.value, a = AU.uAmb.value, k = Math.max(0, AU.uSun.value.y) * (1 - 0.9 * AU.uOvc.value); PGND.value.set((s.x * k + a.x) * 0.11, (s.y * k + a.y) * 0.115, (s.z * k + a.z) * 0.095); }; // альбедо земли с высоты ≈ 0,11, чуть зеленее
const applyAtmo = () => { const p = ATMO_PRESETS[atmoKey]; setAtmo(AU, p); paintGround(); setClouds(AU, CLOUDS ? CLOUD_PRESETS[atmoKey] : { cov: 0, base: 1600 }); renderer.toneMappingExposure = p.exp; document.getElementById('bAtmo').textContent = p.name; };

// небо: купол вокруг камеры, рисуется первым, без глубины; диск солнца поверх рассеянного света
const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { ...AU, uCamY: { value: 0 } },
  vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uCamY; varying vec3 vD;
${ATMO_GLSL}
void main() { vec3 d = normalize(vD);
  vec3 c = skyRad(d, uCamY) + sunAt(uCamY) * smoothstep(0.99992, 0.99997, dot(d, uSun)) * 14.0 * step(0.0, d.y + 0.02);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` }));
sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

const tT = performance.now();
const T = worldTextures(W, hU16, wU16, cU8);
for (const t of [T.tH, T.tW, T.tC, T.tNrm, T.tCC]) t.onUpdate = () => { t.image = { width: t.image.width, height: t.image.height, data: null }; t.mipmaps = []; }; // после загрузки в видеокарту копия в памяти не нужна
const terr = createTerrain(W, T, { levels: num('lv', 9), G: num('G', 64), s0: num('s0', 16), atmo: AU, ringPar: num('rpar', 1) > 0 }); // ringPar: кольца не прячут ближний гребень (ошибка трафарета, найдена на «Северном рубеже» 2026-12-07); ?rpar=0 - как было
applyAtmo();
document.getElementById('bAtmo').onclick = () => { const k = Object.keys(ATMO_PRESETS); atmoKey = k[(k.indexOf(atmoKey) + 1) % k.length]; applyAtmo(); };
scene.add(terr.group); terr.uniforms.uDK.value = num('dk', GQ.dk);
let orthoRing = null, orthoFine = null, cover = null;
if (!WD.endsWith('/world/')) { ktxInit(renderer); ktxLoadUrl(WD + `colour_${num('sat', 4096)}.ktx2`).then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = num('an', 8); setSat(terr, t); }).catch((e) => console.warn('цвет со спутника не загрузился:', e.message)); if (W.orthoT && num('ort', TOUCH ? 4 : 8) > 0) orthoRing = createOrthoRing(renderer, terr.uniforms, W.orthoT, WD + 'ortho/', { K: num('ort', TOUCH ? 4 : 8) }); /* аэрофото IGN на всю зону - плитками вокруг камеры */ if (W.orthoF && num('ortf', TOUCH ? 2 : 4) > 0) orthoFine = createOrthoRing(renderer, terr.uniforms, W.orthoF, WD + 'ortho-f/', { K: num('ortf', TOUCH ? 2 : 4), fine: true }); /* ближний слой 0,25 м (вид от ЗРК): ПК 4 × 256 м = 1 км, 4096 пикс. (~90 МБ видеопамяти с мипами); телефон 512 м, 2048 пикс. (~22 МБ) */ if (W.near && num('near', 1) > 0) ktxLoadUrl(WD + `colour_near_${W.near.S}.ktx2`).then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = num('an', 8); setSatNear(terr, t, W.near.half); }).catch((e) => console.warn('ближний цвет не загрузился:', e.message)); } /* реальная местность: цвет со спутника (KTX2, строка 0 - север) */
// детальные текстуры: атласы «Авиа: лето» по CC0-сканам (av_n - вблизи, av_f - с высоты, 16 классов); телефон - 'lo', ПК - 'hi'; ?det=0 - без них
let tDet = 0;
if (num('det', 1) > 0) {
  ktxInit(renderer); const lod = TOUCH ? 'lo' : 'hi', t1 = performance.now();
  Promise.all(['av_n_c', 'av_n_n', 'av_f_c', 'av_f_n'].map((f) => ktxLoad(`${f}_${lod}`).then((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = Math.min(num('an', 8), renderer.capabilities.getMaxAnisotropy()); return t; /* ?an= - отладка цены анизотропии */ })))
    .then(([C0, N0, C1, N1]) => { setDetail(terr, { C0, N0, C1, N1, n: GTILES_AV.n, f: GTILES_AV.f }); tDet = performance.now() - t1; })
    .catch((e) => console.warn('детальные текстуры не загрузились:', e.message));
}
const H = heightFn(W, hU16); if (W.orthoF && num('cover', 1) > 0) cover = createCover({ scene, AU: terr.uniforms, H, W, wU16, base: WD, phone: TOUCH }); /* объёмный покров у камеры по аэрофото (трава, стерня, камни) - вид от ЗРК; ?cover=0 - выкл. */
// облака (clouds.js): наши запечённые импосторы (атласы cl_*; телефон - '_lo'), поле общее с землёй (тени); ?clouds=0 - без облаков и теней
const clouds = CLOUDS ? createClouds(terr.uniforms, { tNoise: T.tNoise, R: num('cr', GQ.cr) }) : null; // uniforms земли: в них и камера (uCam) - даль, растворение вблизи и на краю поля
if (clouds) {
  scene.add(clouds.mesh); ktxInit(renderer); const sfx = TOUCH ? '_lo' : '';
  Promise.all(CLOUD_ATLASES.map((a) => Promise.all([ktxLoad(`${a}_a${sfx}`), ktxLoad(`${a}_b${sfx}`)]))).then((t) => {
    for (const p of t) for (const x of p) { x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter; x.wrapS = x.wrapT = THREE.ClampToEdgeWrapping; }
    clouds.setAtlases(t);
  }).catch((e) => console.warn('облака не загрузились:', e.message));
}
// гроза (weather.js): сплошной слой, дождь, молнии - включается погодой «Гроза»
const inPadAny = (x, z) => W.airs.some((a) => Math.abs(x - a.x) < a.w / 2 && Math.abs(z - a.z) < a.d / 2);
const weather = createWeather(terr.uniforms, T.tNoise, (x, z) => Math.max(H(x, z), 0), { phone: TOUCH, storm: assetsBase() + 'avia/storm/' }); scene.add(weather.group); weather.onStrike = (d) => (snd.thunder ? snd.thunder(d) : snd.explosion(d, 1.6)); /* гром - запись (sound.js thunder) */ // гром: раскат с задержкой по расстоянию
// аэродромы (airbase.js, Свои/Аэродром Авиа боя): восток и запад на выровненных площадках; ?air=0 - без них
/* пламя сопел - запечённый атлас (avia/flame/, на сайте - R2); не загрузится - прежнее процедурное */
const flameReady = (ktxInit(renderer), loadFlameAtlas(assetsBase() + 'avia/flame/', TOUCH)).catch((e) => console.warn('пламя сопел (атлас) не загрузилось:', e.message));
const airbases = []; ktxInit(renderer);
if (num('air', 1) > 0) for (const a of W.airs) createAirbase(a.side === 'east' ? 'e' : 'w', a, terr.uniforms, { phone: TOUCH, nearD: GQ.abN, aniso: Math.min(8, renderer.capabilities.getMaxAnisotropy()) })
  .then((ab) => { scene.add(ab.group); airbases.push(ab); console.log('аэродром', a.side, 'LOD0 тр.', Math.round(ab.tris.lod0)); }).catch((e) => console.warn('аэродром не загрузился:', e.message));
// волны воды: карта нормалей игры (tex/w_normals, three.js MIT)
ktxInit(renderer); ktxLoad('w_normals').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; setWaves(terr, t); }).catch((e) => console.warn('волны не загрузились:', e.message));
// лес (forest.js): атлас наших деревьев (8 пород × 36 видов); телефон - '_lo'; ?forest=0 - без него
let forest = null, flora = null, houses = null;
if (num('forest', 1) > 0) {
  ktxInit(renderer); const sfx = TOUCH ? '_lo' : '';
  Promise.all([ktxLoad(`tr_city2_a${sfx}`), ktxLoad(`tr_city2_n${sfx}`)]).then(([tA, tN]) => {
    for (const t of [tA, tN]) { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; }
    forest = createForest(terr.uniforms, tA, tN, { rings: [[13.5, 90, 1.0, 0], [38, GQ.fr, 1.95, 607]], shadow: num('fsh', 1) > 0 ? GQ.fsh : null, trc: W.orthoT ? [1.5, 1.4, 2.36] : [1, 1, 1] }); /* мир с аэрофото IGN: кроны были темнее и желтее фото (замер сверху над Бартеласом и садами, 6 итераций) */ scene.add(forest.group);
    if (!WD.endsWith('/world/') && num('flora', 1) > 0) { const fk = num('fl', GQ.fl); createHouses({ AU: terr.uniforms, W, cU8, H, sites: W.airs, phone: TOUCH, k: num('houses', 1) > 0 ? fk : 0 }).catch((e) => { console.warn('дома не загрузились:', e.message); return null; })
      .then((h) => { if (h) { houses = h; scene.add(h.group); } return createFlora({ AU: terr.uniforms, W, cU8, H, sites: W.airs, phone: TOUCH, k: fk, extra: h && h.trees, occ: h && h.occ }); }).then((f) => { flora = f; scene.add(f.group); }).catch((e) => console.warn('растительность не загрузилась:', e.message)); } /* Прованс: свои дома (деревни, масы, виллы) и растительность у аэродромов */ /* Прованс: свои кипарисы, оливы, пинии, гарига у аэродромов; ?flora=0 - без них, ?fl= - доля лимита */
  }).catch((e) => console.warn('лес не загрузился:', e.message));
}

// облёт: замкнутый маршрут по самым разным местам карты (аэродромы, озёра, горы, плотина, плато, острова, дельта)
const A = W.airs, way = [[A[0].x, A[0].z], [-40000, -24000], [-8000, -38000], [6000, -30000], [16000, -6000], [0, 8000], [24000, 6000], [42000, 4000], [A[1].x, A[1].z], [28000, -46000],
  [52000, 20000], [31000, 57000], [10000, 63000], [-3000, 58500], [-26000, 62000], [-40000, 50000]].map(([x, z]) => new THREE.Vector3(x, 0, z));
const path = new THREE.CatmullRomCurve3(way, true, 'centripetal'), pathLen = path.getLength();

let auto = Q.has('auto') ? Q.get('auto') !== '0' : TOUCH, waterOn = num('water', 1) > 0, spd = num('spd', 250);
for (const m of terr.water) m.visible = waterOn;
const pos = new THREE.Vector3(A[0].x - 3000, 0, A[0].z + 2000); pos.y = H(pos.x, pos.z) + 600;
let yaw = -0.9, pitch = -0.12, autoS = 0, autoY = pos.y, lookYaw = 0, lookPitch = 0;
if (Q.has('view')) { const [x, y, z, yw, pt] = Q.get('view').split(',').map(Number); pos.set(x, H(x, z) + y, z); yaw = yw; pitch = pt; auto = false; } // ?view=x,высота над землёй,z,курс,тангаж - неподвижная камера для замера
document.getElementById('bAuto').onclick = () => { auto = !auto; lookYaw = lookPitch = 0; };
document.getElementById('bWater').onclick = () => { waterOn = !waterOn; for (const m of terr.water) m.visible = waterOn; };

const keys = new Set(); addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('wheel', (e) => { spd = Math.min(3000, Math.max(20, spd * (e.deltaY > 0 ? 0.85 : 1.18))); }, { passive: true });
let drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointermove', (e) => { if (!drag || paused) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY };
  if (flying && ui && (ui.free.on || ui.aimOn())) { if (ui.free.on) ui.freeDrag(dx, dy); else ui.aimDrag(dx, dy); return; } /* наведение камерой и обзор - протяжкой в любом месте (ПК - мышью с зажатой кнопкой) */
  if (auto || flying) { lookYaw -= dx * 0.004; lookPitch = Math.max(-1.2, Math.min(1.2, lookPitch - dy * 0.004)); } else { yaw -= dx * 0.004; pitch = Math.max(-1.5, Math.min(1.5, pitch - dy * 0.004)); } });
addEventListener('pointerup', () => { drag = null; });
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// счётчик кадров: медиана, худшие 5 %, минимум за последние 5 с; window.__fps() - для замера через инспектор
const ft = []; let last = performance.now(), frames = 0, hudT = 0;
const stats = () => { const now = performance.now(), a = ft.filter((f) => f.t > now - 5000).map((f) => f.d).sort((x, y) => x - y); if (!a.length) return null;
  const q = (p) => a[Math.min(a.length - 1, Math.floor(a.length * p))]; return { med: +(1000 / q(0.5)).toFixed(1), p5: +(1000 / q(0.95)).toFixed(1), min: +(1000 / a[a.length - 1]).toFixed(1), n: a.length }; };
window.__fps = stats;
// камера на земле аэродрома (ниже 12 м, выход - выше 18 м) внутри ограды: лес, дома и поля за периметром не рисуются (?gm=0 - рисовать всё)
let gndSite = null; const GM = num('gm', 1) > 0;
// разбег: из режима «земля аэродрома» выходим ещё на полосе, на скорости (Mark 2026-12-12: «во время взлёта у аэродрома деревья появляются рывками»):
// лес, дома и растения за оградой включаются, пока их закрывает ряд деревьев периметра, а не в момент отрыва на 12-18 м; обратно - после пробега
const nearAir = (p) => { for (const s of W.airs || []) { const ca = Math.cos(s.a || 0), sa = Math.sin(s.a || 0), dx = p.x - s.x, dz = p.z - s.z; if (Math.abs(dx * ca - dz * sa) < s.w / 2 + 1500 && Math.abs(dx * sa + dz * ca) < s.d / 2 + 1500 && p.y - H(p.x, p.z) < 350) return true; } return false; }; // взлёт и посадка: растений у аэродрома - как на его земле (без рывка смены лимитов)
function gndOf(p) { if (!GM) return null; const v = plane && plane.craft ? plane.craft.speed : 0; if (v > (gndSite ? 30 : 20)) return null; for (const s of W.airs || []) { const ca = Math.cos(s.a || 0), sa = Math.sin(s.a || 0), dx = p.x - s.x, dz = p.z - s.z; if (Math.abs(dx * ca - dz * sa) < s.w / 2 && Math.abs(dx * sa + dz * ca) < s.d / 2 && p.y - H(p.x, p.z) < (gndSite ? 18 : 12)) return s; } return null; }
const GT = num('gt', 0) > 0, GTPX = new Uint8Array(4), gts = []; let tR = 0;
window.__gt = () => { const a = gts.slice().sort((x, y) => x - y); return a.length ? { med: +a[a.length >> 1].toFixed(2), p90: +a[Math.floor(a.length * 0.9)].toFixed(2), n: a.length } : null; };
window.__stand = { get cover() { return cover; }, get ortho() { return orthoRing; }, get orthoF() { return orthoFine; }, get net() { return net; }, get ui() { return ui; }, look: (y, p) => { lookYaw = y; lookPitch = p; }, get snd() { return snd; }, get combat() { return combat; }, get training() { return training; }, get podView() { return podView; }, weather, scene, tick: (ms) => frame(ms), get plane() { return plane; }, startPlane, airbases, W, renderer, camera, terr, H, AU, get forest() { return forest; }, atmo: (k) => { atmoKey = k; applyAtmo(); }, get pos() { return pos; }, setAuto: (v) => { auto = v; }, view: (x, y, z, yw, pt) => { auto = false; pos.set(x, y, z); yaw = yw; pitch = pt; }, info: () => ({ load: Math.round(tLoad), build: Math.round(tBuild), ...renderer.info.render, mem: renderer.info.memory }) };

// самолёт (plane.js): ?plane=mig29 (по умолчанию) / f16 / e_su27 …; кнопка «самолёт». Старт - начало северной полосы своего аэродрома, курс 90°.
// ПК: W/S - нос вверх / вниз, A/D - крен, Q/E - педали, Shift/Ctrl - РУД, Tab - форсаж, B - тормоз, G - шасси, Backspace - заново; мышь - обзор.
// Телефон: ручка слева (вверх - нос вверх), РУД справа, кнопки форсаж / тормоз / шасси; протяжка по экрану - обзор.
let avMap = null; /* карта (avmap.js): кнопка «Карта» сверху справа, клавиша M */
let plane = null, flying = false, combat = null, training = null;
// звук игры (sound.js: двигатель, объёмные голоса самолётов и ракет - HRTF, взрывы с задержкой по скорости звука, СПО); включается первым касанием
const snd = createSound(); const sndOn = () => snd.unlock(); addEventListener('pointerdown', sndOn); addEventListener('keydown', sndOn);
// игра (GAME): интерфейс боя и управление в дизайне «Вылета» основной игры (avia-ui.js; разметка и CSS - games/avia.html). Настройки управления - те же, что в основной игре (localStorage fortuna_airdef_sens)
// ── наведение камерой (Mark 2026-12-02: «самолёт управлялся, куда ведёт камера, а крен и тангаж - точечная настройка курса»; как aimSteer в air.js основной игры):
// большой угол до взгляда - крен в его сторону и ручка на себя, малый - руль направления и тангаж с выравниванием крыльев. Возвращает [крен, тангаж, руль]
const AQ = new THREE.Quaternion(), AE = new THREE.Euler(0, 0, 0, 'YXZ'), AD = new THREE.Vector3(), AR = new THREE.Vector3(), AUv = new THREE.Vector3(), AF = new THREE.Vector3(), AO = [0, 0, 0];
function aimSync(c) { if (!ui) return; ui.aim.yaw = c.yaw; ui.aim.pitch = Math.max(-1.2, Math.min(1.2, c.pitch)); }
function aimSteer(c) {
  const a = ui.aim, q = c.q || AQ.setFromEuler(AE.set(c.pitch, c.yaw, c.roll || 0, 'YXZ'));
  AD.set(-Math.sin(a.yaw) * Math.cos(a.pitch), Math.sin(a.pitch), -Math.cos(a.yaw) * Math.cos(a.pitch));
  AR.set(1, 0, 0).applyQuaternion(q); AUv.set(0, 1, 0).applyQuaternion(q); AF.set(0, 0, -1).applyQuaternion(q);
  const lx = AD.dot(AR), ly = AD.dot(AUv), lz = AD.dot(AF), ang = Math.acos(Math.max(-1, Math.min(1, lz))), cl = (v) => Math.max(-1, Math.min(1, v));
  const big = Math.max(0, Math.min(1, (ang - 0.06) / 0.3)), err = Math.atan2(lx, ly);
  AO[0] = cl(big * err * 2 + (1 - big) * cl(AR.y * 3 + lx * 4)); AO[1] = cl(big * Math.max(-0.3, Math.min(1, Math.cos(err) * Math.min(1, ang * 2.2))) + (1 - big) * ly * 9); AO[2] = (1 - big) * cl(-lx * 9);
  return AO;
}
// кольцо взгляда: куда ведёт палец (точка в 2 км по взгляду); на земле, в обзоре и без наведения - спрятано
const AP = new THREE.Vector3(); let aimRingOn = false;
function aimRingDraw(pi) {
  const el = document.getElementById('aimRing'); if (!el) return;
  const on = !!(ui && ui.aimOn() && !ui.free.on && !pi.ground && !pi.crash && flying && !(combat && combat.binoOn())); /* в «Бинокле» - спрятано, после - снова (Mark 2026-12-09) */
  if (on) { const a = ui.aim, c = plane.craft; AP.set(-Math.sin(a.yaw) * Math.cos(a.pitch), Math.sin(a.pitch), -Math.cos(a.yaw) * Math.cos(a.pitch)).multiplyScalar(2000).add(c.pos).project(camera);
    if (AP.z < 1) { el.style.left = ((AP.x + 1) / 2 * innerWidth).toFixed(1) + 'px'; el.style.top = ((1 - AP.y) / 2 * innerHeight).toFixed(1) + 'px'; } }
  if (on !== aimRingOn) { aimRingOn = on; el.style.display = on ? 'block' : 'none'; }
}
let planeSh = null, paused = false, camMode = 0, avRun = null, avClaimed = false; const CAM_D = [1.35, 2.4, 0.75]; /* камера (V): обычная, дальняя, ближняя - в длинах самолёта (plane.js camera) */
let ui = null, sens = {};
// «Сообщить об ошибке» из паузы: окно «Поддержка» основной игры (support-ui.js) с кадром боя; модуль - по первому нажатию
let support = null;
function openSupport() {
  import('../support-ui.js?v=20261212a').then(({ createSupport }) => {
    if (!support) support = createSupport({ renderer, scene, camera, snd, state: 'avia', MAP: (W && W.name) || 'provence', setup: { game: 'avia', side: (avAnyPlane(planeName) || {}).side || '' },
      netc: net ? { get room() { return net.room; }, battle: { mode: 'avia-' + ((net.start && net.start.mode) || '') } } : null });
    support.open({ battle: true });
  }).catch((e) => console.warn('поддержка:', e.message));
}
if (GAME) {
  try { sens = JSON.parse(localStorage.getItem('fortuna_airdef_sens') || '{}'); } catch (_) { /* нет хранилища */ }
  const togglePause = () => { if (!flying || (combat && combat.over) || (training && training.carding)) return; paused = !paused; ui.setPaused(paused); }; /* онлайн: окно паузы есть, а бой и самолёт не стоят (управление - нейтрально) */ /* карточка урока открыта - пауза уже стоит */
  ui = createAviaUI({ sens, snd, onMsg: (t) => { if (combat) combat.say(t, 1.6); }, onLookFrom: () => { camera.getWorldDirection(SV); return { yaw: Math.atan2(-SV.x, -SV.z), pitch: Math.asin(Math.max(-1, Math.min(1, SV.y))) }; }, hasAb: () => !(plane && plane.craft.fm && !(plane.craft.fm.s.ab > 0)), onPause: togglePause, onExit: () => { if (net) { net.leave(); net.close(); } leaveToMenu(); },
    onAgain: () => { if (ROOM) { toRoom(); return; } if (net) { const u = new URL(location.href); u.searchParams.set('net', net.room ? net.room.code : 'new'); location.replace(u.href); return; } /* онлайн: «В комнату» - лобби комнаты в меню; ?net - снова в ту же комнату */ if (combat) combat.restart(); if (avRun) { avRun.start(); avClaimed = false; } }, onEnd: () => { if (paused) togglePause(); if (ROOM) document.getElementById('againBtn').style.display = 'none'; /* онлайн: вышли из боя сами - в комнату не возвращаемся */ if (combat) combat.finish(tr('Бой завершён досрочно')); },
    onFire: () => { if (combat) combat.fire(); }, onLock: () => { if (combat) combat.lock(); }, onWeapon: (i) => { if (combat) combat.selectWeapon(i); }, onCm: (d) => { if (combat) combat.cmHold(d); }, onCam: () => { camMode = (camMode + 1) % CAM_D.length; },
    // Mark 2026-12-06: «Бинокль» (за последним своим оружием), «Нужна помощь», таблица боя (Tab), «Покинуть технику» и «Сообщить об ошибке» из паузы
    onBino: () => { if (combat) combat.binoToggle(); }, onHelp: () => { if (combat) combat.askHelp(); }, tab: () => (combat ? combat.table() : null),
    extra: () => (combat ? { bino: combat.binoState(), help: combat.helpLeft(), helpOff: TRAIN, helpHide: !combat.canLeave(), leave: combat.canLeave() } : null),
    onLeave: () => { if (!combat || !combat.canLeave()) return; if (paused) togglePause(); combat.abandon(); }, onSupport: openSupport });
  if (ROOM) document.getElementById('againBtn').textContent = tr('В комнату'); /* итоги онлайн-боя: «В комнату» - лобби этой комнаты в меню */
}
const sndCands = [], SV = new THREE.Vector3(), SF = new THREE.Vector3();
let planeName = Q.get('plane') || 'mig29'; /* онлайн - самолёт из комнаты сервера */
// набор 2+2+2 из меню (?war=1&set=прикрытие|штурмовка|ЗРК, напр. e_su35:int,e_mig31:sead|e_su34:0,e_tu22m3:0|torm2,bukm3): 4 вылета, борт - в окне вылета (sortie.js)
function parseSet(q) {
  const [c = '', s = '', m = ''] = q.split('|'), pr = (t, isNum) => t.split(',').filter(Boolean).map((x) => { const [k, v] = x.split(':'); return [k, isNum ? Math.max(0, +v || 0) : ['int', 'sead', 'mixed'].includes(v) ? v : 'mixed']; }).filter(([k]) => avAnyPlane(k)).slice(0, 2);
  return { cover: pr(c, false), strike: pr(s, true), sam: m.split(',').filter(Boolean).slice(0, 2) };
}
const SETQ = (() => {
  const q = Q.get('set'); if (!q || !warPlan || (TRAIN && !LW) || NET) return null; /* онлайн - набор сервера (start.wset) */
  const set = parseSet(q);
  const lk = (Q.get('lok') || '').split('|').map((t) => t.split(',').map((x) => (x === '' ? -1 : +x | 0))); /* «Про» из меню: маски разрешённых подвесок мест (нет - все) */
  if (Q.get('lok')) set.lok = { cover: lk[0] || [], strike: lk[1] || [] };
  return set.cover.length || set.strike.length ? set : null;
})();
if (SETQ && ![...SETQ.cover, ...SETQ.strike].some(([k]) => k === planeName)) planeName = (SETQ.cover[0] || SETQ.strike[0])[0];
let sortieUI = null, podView = null, podWarm = false; /* окно «ТВ» (pod.js) - в бою с наземной войной */
// набор: на чём играли - все слетавшие борта с подвесками (в «Про» всё должно быть куплено, иначе бой засчитан как «Аркада»)
const setUsed = () => { const I = combat && combat.sortieInfo(); if (!I) return []; const out = new Set();
  for (const f of I.flown) { const role = f.startsWith('cover') ? 'cover' : 'strike', [k, v] = I.set[role][+f.slice(role.length)]; for (const id of sortieIds(k, role, v, Q.get('load') === 'modern')) out.add(id); }
  for (const q of I.set.sam) out.add('pvo:' + q); /* свои ЗРК тоже воевали */
  return [...out]; };
// «Прикрытие + Штурмовка + ПВО» (ground.js; ?war=1 - стенд): покров для мест базы и ЗРК, ЗРК сторон - игрок и союзники / противники, по одному на каждого
function warCfg(side) {
  if (!warPlan) return null;
  if (net && net.start && net.start.war) { const S = net.start; return { coverAt, plan: warPlan, ar: S.ar || 4, role: S.role, aam: [], ag: [], set: S.wset, sams: {}, reserve: {} }; } /* онлайн: набор, подвеска и ЗРК - сервера (combat.js NW) */
  const ar = Q.has('ar') ? +Q.get('ar') : avPlaneAr(planeName), foe = side === 'east' ? 'west' : 'east', nMe = 1 + num('allies', TOUCH ? 2 : 3), nFoe = LW ? num('fs', 2) : num('bots', TOUCH ? 3 : 4); /* урок: ЗРК противника - ?fs= (0 - без них) */
  // вылет: ?role=strike&lo=<номер ударной подвески> | ?role=cover&lo=int|sead|mixed (без role - штурмовик, если самолёт только ударный, иначе «Смешанная»)
  const roles = avRoles(planeName), role = SETQ ? (SETQ.cover.some(([k]) => k === planeName) && Q.get('role') !== 'strike' ? 'cover' : 'strike') : Q.get('role') || (roles.includes('cover') ? 'cover' : 'strike');
  const slot = SETQ && SETQ[role].find(([k]) => k === planeName), L = sortieLoad(planeName, role, slot ? slot[1] : Q.get('lo') || (role === 'cover' ? 'mixed' : 0), Q.get('load') === 'modern');
  if (SETQ) { /* набор: первый ЗРК игрока стоит с начала боя, второй - только после его гибели; остальные места стороны - союзники */
    const mine = SETQ.sam.filter((k) => samsForAr(side, 6).includes(k)), more = (n) => pickSams(side, ar, n + mine.length).filter((k) => !mine.includes(k)).slice(0, n), k = Math.min(4, nMe) - 1;
    SETQ.sam = mine;
    return { coverAt, plan: warPlan, ar, role, aam: L.aam, ag: L.ag, set: SETQ, sams: { [side]: [...mine.slice(0, 1), ...more(k)], [foe]: pickSams(foe, ar, Math.min(4, nFoe)) },
      reserve: { [side]: [...(mine[1] ? [{ key: mine[1], after: mine[0] }] : []), ...more(k)], [foe]: pickSams(foe, ar, Math.min(4, nFoe)) } };
  }
  return { coverAt, plan: warPlan, ar, role, aam: L.aam, ag: L.ag, sams: { [side]: pickSams(side, ar, Math.min(4, nMe)), [foe]: pickSams(foe, ar, Math.min(4, nFoe)) }, reserve: { [side]: pickSams(side, ar, Math.min(4, nMe)), [foe]: pickSams(foe, ar, Math.min(4, nFoe)) } }; /* reserve - второй ЗРК каждого после гибели первого */
}
function startPlane() {
  if (!plane) {
    const ST = net && net.start, side = ST ? ((net.room.players.find((p) => p.id === net.me.id) || {}).team === 1 ? 'west' : 'east') : ((avAnyPlane(planeName) || {}).side || 'east'), site = W.airs.find((a) => a.side === side) || W.airs[0];
    const sa = Math.sin(site.a || 0), ca = Math.cos(site.a || 0), loc = (x, z) => [(x - site.x) * ca - (z - site.z) * sa, (x - site.x) * sa + (z - site.z) * ca]; /* площадка повёрнута по реальной полосе */
    /* старт без сервера (бой с ботами, уроки): конец левой полосы, с которого взлёт ближе к курсу на аэродром противника (как startSlots в online.js; Mark 2026-12-04: «старт в противоположную сторону, к краю карты»); */
    /* полосы площадки - вдоль её оси lx (курс 90 - к +lx, 270 - к -lx), левая на lz = -600, исполнительный старт в 40 м от торца */
    const RW0 = (() => { const foe = W.airs.find((a) => a.side !== side), tx = foe ? foe.x : W.cx || 0, tz = foe ? foe.z : W.cz || 0, aD = (site.a || 0) * 180 / Math.PI;
      const toFoe = Math.atan2(tx - site.x, -(tz - site.z)) * 180 / Math.PI, dA = (h) => Math.abs((((h - aD - toFoe) % 360) + 540) % 360 - 180);
      const e = dA(90) <= dA(270) ? 1 : -1, lx = -1460 * e, lz = -600;
      return { x: site.x + lx * ca + lz * sa, z: site.z - lx * sa + lz * ca, hdg: ((e > 0 ? 90 : 270) - aD + 360) % 360 }; })();
    const inPad = (x, z) => { const [lx, lz] = loc(x, z); return Math.abs(lx) < site.w / 2 && Math.abs(lz) < site.d / 2; };
    const padH = (x, z) => { const [lx, lz] = loc(x, z); return site.h + (site.gx || 0) * lx + (site.gz || 0) * lz; }; /* наклонная плоскость площадки */
    const ground = (x, z) => (inPad(x, z) ? Math.max(H(x, z), padH(x, z) + 0.15) : Math.max(H(x, z), 0));
    plane = createPlane(planeName, scene, terr.uniforms, ST ? { x: ST.seat.x, z: ST.seat.z, hdg: ST.seat.hdg } : RW0, ground); /* онлайн: своё место на полосе - от сервера */
    planeSh = createPlaneShadow({ renderer, scene, AU: terr.uniforms, sun: plane.sun, ground, size: num('psh', GQ.psh) }); /* тень самолёта на нём самом и на земле */
    plane.surface = (x, z) => { /* под колёсами: 'pad' - площадка любого аэродрома, 'water' - море, 'field' - всё прочее (plane.js: разбег за полосой) */
      for (const a of W.airs || []) { const s2 = Math.sin(a.a || 0), c2 = Math.cos(a.a || 0), dx = x - a.x, dz = z - a.z; if (Math.abs(dx * c2 - dz * s2) < a.w / 2 && Math.abs(dx * s2 + dz * c2) < a.d / 2) return 'pad'; }
      return H(x, z) < 0 ? 'water' : 'field'; };
    if (ST || SETQ) plane.hold = true; /* онлайн: сбит - обломки до нового вылета от сервера; набор 2+2+2 - до «На полосу» в окне вылета */
    // бой против ботов (combat.js): ?bots=0 - без боя, ?bots=N - сколько ботов
    if (!avMap) { avMap = createAviaMap({ airs: W.airs || [], side: (avAnyPlane(planeName) || {}).side || 'east', R: W.play || 64000, base: new URL('./', import.meta.url).href, pro: ST ? ST.mode === 'real' : Q.get('mode') === 'real' });
      if (warPlan) avMap.setPick((x, z, tol) => combat && combat.mapPick && combat.mapPick(x, z, Math.max(2500, tol)));
      const mb = document.getElementById('mapBtn'); if (mb) { mb.innerHTML = ico('map'); mb.title = tr('Карта') + ' (M)'; mb.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); avMap.toggle(); }); } }
    if (ST || num('bots', 2) > 0) combat = createCombat({ scene, camera, AU: terr.uniforms, plane, name: planeName, ground, world: { R: W.play || 64000, CEIL: 18000 }, phone: TOUCH, bots: num('bots', TOUCH ? 3 : 4), allyBots: TRAIN ? 0 : num('allies', TOUCH ? 2 : 3), snd, /* Mark 2026-12-05: «добавь союзных и вражеских ботов» - было 2 противника без союзников; на телефоне меньше (кадр) */ home: site, foeHome: W.airs.find((a) => a.side !== side) || null, sites: { east: W.airs.find((a) => a.side === 'east'), west: W.airs.find((a) => a.side === 'west') }, war: warCfg(side), onExit: GAME ? leaveToMenu : null, ui, loadKind: Q.get('load') === 'modern' ? 'modern' : 'base', diff: (ST ? ST.mode : Q.get('mode')) === 'real' ? 'real' : 'arcade', train: TRAIN, net: ST ? net : null }); /* «Аркада» / «Про» из меню (онлайн - комнаты) */
    if (combat && TRAIN) { /* урок: карточка на паузе без окна паузы (hold), старт урока - на полосе или в воздухе (plane.setStart), обзор камерой - view */
      training = createTraining({ combat, plane, ground, home: site, runway: RW0, touch: TOUCH, sens, lesson: Q.get('lesson'), onExit: leaveToMenu,
        hold: (on) => { paused = on; if (ui) ui.setPaused(on, true); }, view: () => ({ look: Math.hypot(lookYaw, lookPitch), cam: camMode }), map: () => avMap });
      const pt = plane.onReset; plane.onReset = () => { if (pt) pt(); training.reset(); }; }
    if (combat && warPlan && combat.pod && !podView) podView = createPodView({ renderer, scene, hide: () => { const s = plane.ship, v = s.visible; s.visible = false; return () => { s.visible = v; }; }, click: () => { if (snd && snd.click) snd.click(); } });
    if (combat && (SETQ || (ST && ST.war)) && combat.sortieInfo && !sortieUI) sortieUI = createSortieUI({ combat, modern: Q.get('load') === 'modern', onMap: () => { if (avMap) avMap.toggle(); } }); /* окно вылета: первый борт и после каждой потери */
    if (combat && ST) { createNetUI({ net, war: !!ST.war, plane: () => planeName, onPlane: replane, onMenu: () => { net.leave(); net.close(); leaveToMenu(); } }); net.release(); } /* онлайн: окна между вылетами и итоги (netui.js); события, пришедшие до боя, - сейчас */
    if (combat && GAME && !TRAIN && !ST) { avRun = createAviaRun({ plane: planeName, modern: Q.get('load') === 'modern', mode: Q.get('mode') === 'real' ? 'real' : 'arcade', usedOf: SETQ ? setUsed : null }); avRun.start(); avClaimed = false; } /* опыт и серебро за бой (как «Вылет») */
    if (ui) { const pr = plane.onReset; plane.onReset = () => { if (pr) pr(); ui.reset(plane.info().ground ? null : plane.craft.thr); aimSync(plane.craft); }; } /* новый вылет - газ на ноль, шасси и взлётный набор кнопок (старт урока в воздухе - газ как у самолёта, боевой набор) */
  }
  if (combat) combat.setActive(true);
  if (ui) ui.setActive(true);
  flying = true; auto = false; lookYaw = lookPitch = 0; document.body.classList.add('fly'); document.getElementById('bPlane').textContent = 'свободно';
}
document.getElementById('bPlane').onclick = () => { if (flying) { flying = false; if (ui) ui.setActive(false); if (combat) combat.setActive(false); document.body.classList.remove('fly'); document.getElementById('bPlane').textContent = 'самолёт'; pos.copy(camera.position); } else startPlane(); };
const ctl = { rx: 0, ry: 0, rz: 0, thrUp: false, thrDn: false, ab: undefined, brake: false, gear: false }; let thrTouch = null, abOn = false, gearReq = false, brkHold = false, stickV = [0, 0], thrBar = null;
if (!GAME) { /* стенд: временные ручка, РУД и кнопки; в игре - интерфейс avia-ui.js */
  const stickEl = document.getElementById('stick'), knob = stickEl.querySelector('i'); let stickId = null;
  stickEl.addEventListener('pointerdown', (e) => { stickId = e.pointerId; stickEl.setPointerCapture(e.pointerId); e.stopPropagation(); });
  stickEl.addEventListener('pointermove', (e) => { if (e.pointerId !== stickId) return; const r = stickEl.getBoundingClientRect(), R = r.width / 2;
    let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stickV = [x, y]; knob.style.transform = `translate(${x * R * 0.7}px, ${y * R * 0.7}px)`; });
  const stickUp = (e) => { if (e.pointerId !== stickId) return; stickId = null; stickV = [0, 0]; knob.style.transform = ''; };
  stickEl.addEventListener('pointerup', stickUp); stickEl.addEventListener('pointercancel', stickUp);
  const thrEl = document.getElementById('thr'); thrBar = thrEl.querySelector('b');
  const thrSet = (e) => { const r = thrEl.getBoundingClientRect(); thrTouch = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)); };
  thrEl.addEventListener('pointerdown', (e) => { thrEl.setPointerCapture(e.pointerId); thrSet(e); e.stopPropagation(); }); thrEl.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') thrSet(e); });
  document.getElementById('bAB').onclick = () => { abOn = !abOn; document.getElementById('bAB').classList.toggle('on', abOn); };
  const bBrk = document.getElementById('bBrk'); bBrk.onpointerdown = () => { brkHold = true; bBrk.classList.add('on'); }; bBrk.onpointerup = bBrk.onpointerleave = () => { brkHold = false; bBrk.classList.remove('on'); };
  document.getElementById('bGear').onclick = () => { gearReq = true; }; document.getElementById('bReset').onclick = () => { if (plane) plane.reset(); };
  addEventListener('keydown', (e) => { if (!flying) return; if (e.code === 'Tab') { e.preventDefault(); abOn = !abOn; } if (e.code === 'KeyG') gearReq = true; if (e.code === 'KeyM' && avMap) avMap.toggle(); if (e.code === 'Backspace' && plane) plane.reset(); });
}
// онлайн из меню (?room=КОД): вход тем же аккаунтом с resume - сервер возвращает в комнату (start с resume и «you»: где самолёт сейчас). Нет аккаунта,
// аккаунт сайта без прогресса, сервер недоступен или бой уже кончился - окно с причиной и кнопкой «В ангар» (створки открываются - netFail)
function netMsg(t) {
  netFail = true; const box = document.createElement('div'); box.id = 'avMsg'; box.className = 'screen on';
  box.innerHTML = `<div class="card"><h1>${tr('Авиа бой')}</h1><div class="sub">${t}</div><button class="btn alt">${tr('В ангар')}</button></div>`;
  box.querySelector('button').onclick = () => { if (net) net.close(); leaveToMenu(); }; document.body.appendChild(box);
}
function netResume() {
  const acc = aviaAccount();
  if (!acc) { netMsg(tr('Войдите в аккаунт игры - онлайн только с ним.')); return new Promise(() => {}); }
  const N = net = createAviaNet({ name: acc.nick || acc.login, pid: String(acc.id), ticket: () => aviaTicket(acc), resume: true, keep: true });
  N.hold(); // события боя - в очередь, пока бой (combat.js) не создан
  return new Promise((ok) => {
    N.on('start', () => ok(N));
    N.on('noresume', () => { if (!N.start) { N.close(); netMsg(tr('Этот бой уже закончился.')); } });
    N.on('needgame', () => netMsg(tr('Создайте аккаунт игры - онлайн только с ним.')));
    N.connect().catch(() => { if (N.conn !== 'needgame') netMsg(tr('Сервер «Авиа боя» недоступен')); });
  });
}
// ?net= (разработчик): вход по нику, своя комната (new) или по коду, сторона - по самолёту, «Готов» - сам, когда в комнате ?humans= людей (2)
function netLobby() {
  let pid = null; try { pid = sessionStorage.getItem('fortuna_avia_pid'); if (!pid) { pid = 'av-' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('fortuna_avia_pid', pid); } } catch (_) { pid = 'av-' + Math.random().toString(36).slice(2, 10); } /* своя вкладка - свой игрок */
  const N = net = createAviaNet({ name: Q.get('mpname') || `${tr('Пилот')} ${pid.slice(-3).toUpperCase()}`, pid, keep: true });
  N.hold();
  const code = String(Q.get('net') || 'new').toUpperCase(), plane0 = Q.get('plane') || 'mig29', side = (AV_PLANE[plane0] || {}).side || 'east', modern = Q.get('load') === 'modern';
  let auto = false;
  N.on('err', (m) => console.warn('«Авиа бой» онлайн:', m.msg));
  N.on('room', (m) => {
    if (m.state !== 'lobby' || N.start) return;
    const mine = m.players.find((p) => p.id === N.me.id); if (!mine) return;
    if (!auto && m.players.filter((p) => !p.bot).length >= num('humans', 2) && !mine.ready) { auto = true; N.ready(true); }
  });
  const wo = num('war', 0) > 0 && Q.get('set') ? { war: 1, wset: parseSet(Q.get('set')) } : {}; /* ?war=1&set=… - комната «Прикрытие + Штурмовка + ПВО» с этим набором */
  N.connect().then(() => { if (code === 'NEW') N.create({ mode: Q.get('mode') === 'real' ? 'real' : 'arcade', size: Math.min(6, Math.max(1, num('size', 2))), side, plane: plane0, modern, ...wo }); else N.join(code, { side, plane: plane0, modern, ...wo }); },
    () => console.warn('«Авиа бой»: сервер недоступен'));
  return new Promise((ok) => { N.on('start', () => ok(N)); });
}
// между вылетами выбран другой самолёт звена (сервер принял, netui.js): страница боя - заново с ним, место и бой ждут на сервере (resume)
function replane(key, modern) {
  const u = new URL(location.href); u.searchParams.set('plane', key); u.searchParams.set('load', modern ? 'modern' : 'base');
  const go = () => { if (doors) doors.carry('go'); if (net) net.close(); location.replace(u.href); }; if (doors) doors.run(go); else go();
}
// итоги онлайн-боя «В комнату»: в меню, в лобби этой комнаты (menu.js → avia/lobby.js по ?avroom=)
function toRoom() {
  const u = new URL('airdef.html', location.href), code = (net && net.room && net.room.code) || Q.get('room'); u.searchParams.set('avroom', code); if (Q.get('mpname')) u.searchParams.set('mpname', Q.get('mpname'));
  const go = () => { if (doors) doors.carry('menu'); if (net) net.close(); location.replace(u.href); }; if (doors) doors.run(go); else go();
}
if (NET) netReady.then(async () => { /* кадр и створки идут, пока ждём комнату (створки закрыты, пока нет самолёта) */
  const mine = net.room && net.room.players.find((p) => p.id === net.me.id); if (mine) planeName = mine.plane; if (ATMO_PRESETS[net.start.weather]) { atmoKey = net.start.weather; applyAtmo(); }
  await flameReady; startPlane(); });
else if (Q.has('plane')) { await flameReady; startPlane(); }
// игра: страница начинается с закрытых створок (меню закрыло их и перешло сюда) - расходятся, когда самолёт загружен
if (GAME) import('../doors.js?v=20261212a').then(({ createDoors }) => { doors = createDoors(); doors.gate = () => !!(plane && plane.ready) || netFail; doors.release(true); }).catch((e) => console.warn('створки:', e.message));

const fwd = new THREE.Vector3(), right = new THREE.Vector3(), tmp = new THREE.Vector3(), tan = new THREE.Vector3();
let tBuild = 0;
// ── полупрозрачные эффекты (облака, дым, взрывы, пламя, дождь) - в буфере половинного разрешения (Mark 2026-11-30: «снизить разрешение для
// отдельных объектов, чтобы не шакалить всю картинку»): земля, самолёты и интерфейс - в полном. В буфере сначала глубина того, что их
// закрывает (земля, самолёты), потом сами эффекты; затем буфер накладывается на кадр (цвет уже с тоном и sRGB, альфа - покрытие). ?lofx=0 - как раньше
const LOFX = num('lofx', 0) > 0; /* замер iPhone 14: без сглаживания облака стоят ~1 мс, а второй проход (глубина рельефа) дороже - выключен, включать для тяжёлых сцен (?lofx=1) */
const rtLo = LOFX ? new THREE.WebGLRenderTarget(2, 2, { depthBuffer: true, stencilBuffer: true }) : null;
if (rtLo) { rtLo.texture.encoding = THREE.sRGBEncoding; rtLo.texture.generateMipmaps = false; rtLo.texture.minFilter = rtLo.texture.magFilter = THREE.LinearFilter; }
const compS = new THREE.Scene(), compC = new THREE.Camera(), V2lo = new THREE.Vector2();
{ const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { t: { value: rtLo && rtLo.texture } }, toneMapped: false, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vU; void main() { vU = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D t; varying vec2 vU; void main() { gl_FragColor = texture2D(t, vU); }' })); q.frustumCulled = false; compS.add(q); }
const OCC = [], OCCM = new Set(); let wetInit = -1;
function drawLoFx() {
  // разметка: полупрозрачное - слой 1 (эффекты), непрозрачное вне леса, аэродромов, неба и воды - ещё и слой 2 (закрывает эффекты)
  const skip = new Set([sky, forest && forest.group, ...airbases.map((a) => a.group)].filter(Boolean)); OCC.length = 0; OCCM.clear();
  (function walk(o) { if (skip.has(o) || !o.visible) return;
    if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material && !Array.isArray(o.material)) {
      const m = o.material;
      if (m.transparent && !o.userData.fullRes) o.layers.set(1);
      else if (!(m.fragmentShader && m.fragmentShader.includes('wave('))) { o.layers.set(0); o.layers.enable(2); OCCM.add(m); }
    }
    for (const c of o.children) walk(c); })(scene);
  const db = renderer.getDrawingBufferSize(V2lo), w = Math.max(1, db.x >> 1), h = Math.max(1, db.y >> 1); if (rtLo.width !== w || rtLo.height !== h) rtLo.setSize(w, h);
  renderer.state.buffers.stencil.setMask(0xff); camera.layers.set(0); renderer.render(scene, camera); // кадр без эффектов
  const ac = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  renderer.setRenderTarget(rtLo); renderer.setClearColor(0x000000, 0); renderer.state.buffers.stencil.setMask(0xff); renderer.clear(true, true, true); renderer.autoClear = false;
  for (const m of OCCM) m.colorWrite = false; camera.layers.set(2); renderer.render(scene, camera); for (const m of OCCM) m.colorWrite = true; // глубина того, что закрывает эффекты
  camera.layers.set(1); renderer.render(scene, camera); // эффекты
  renderer.setRenderTarget(null); renderer.render(compS, compC); // наложение
  renderer.autoClear = ac; renderer.setClearColor(cc, ca); camera.layers.set(0);
}
// плавающее разрешение (телефон): 2 с подряд кадр длиннее ~19 мс - плотность пикселей на шаг ниже (×2 → ×1,75 → ×1,5); 8 с ровно - обратно
const PR0 = renderer.getPixelRatio(), DYNR = TOUCH && num('dynr', 1) > 0 && !Q.has('pr') && !Q.has('view'); let last0 = performance.now(), drAcc = 0, drN = 0, drT = 0, drSlow = 0, drFast = 0;
function dynRes(d, now) {
  if (d <= 0 || d > 250) return; drAcc += d; drN++; if (now - drT < 1000) return;
  const avg = drAcc / drN; drAcc = drN = 0; drT = now; const pr = renderer.getPixelRatio();
  drSlow = avg > 19 ? drSlow + 1 : 0; drFast = avg < 17.2 ? drFast + 1 : 0;
  if (drSlow >= 2 && pr > Math.min(1.5, PR0)) { renderer.setPixelRatio(Math.max(Math.min(1.5, PR0), pr - 0.25)); renderer.setSize(innerWidth, innerHeight); drSlow = 0; }
  else if (drFast >= 8 && pr < PR0) { renderer.setPixelRatio(Math.min(PR0, pr + 0.25)); renderer.setSize(innerWidth, innerHeight); drFast = 0; }
}
function frame(now) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); ft.push({ t: now, d: now - last }); if (ft.length > 900) ft.splice(0, ft.length - 900); last = now; frames++;
  if (DYNR) dynRes(now - last0, now); last0 = now;
  if (flying && plane) {
    const k = (c) => keys.has(c), pi0 = plane.info();
    if (ui) { // игра: управление и кнопки - из интерфейса (avia-ui.js); пауза - самолёт и бой стоят, кадр рисуется
      if (paused && NET) { ctl.rx = ctl.ry = ctl.rz = 0; ctl.gear = ctl.flap = false; } /* онлайн на паузе: самолёт летит дальше без ручки */
      if (!paused) { const u = ui.state(); ctl.rx = u.rx; ctl.ry = u.ry; ctl.rz = u.rz;
        if (ui.aimOn()) { const c = plane.craft; if (pi0.ground || pi0.crash || (combat && combat.hold)) aimSync(c); else if (!u.manual) { const o = aimSteer(c); ctl.rx = o[0]; ctl.ry = o[1]; ctl.rz = o[2]; } } /* наведение камерой: на земле взгляд - за носом; ручной крен и тангаж (кнопки, клавиши) камеру не трогают (Mark 2026-12-06) - отпустил, самолёт снова идёт за взглядом */ ctl.thr = u.thr; ctl.ab = u.ab; ctl.brake = u.brake; ctl.gear = u.gear; ctl.flap = u.flap; ctl.turb = weather.turbAt(plane.craft.pos.y); ui.update(dt, pi0); }
    } else {
    ctl.rx = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0) + stickV[0]; ctl.ry = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0) - stickV[1]; /* Mark: вверх - нос вверх, вниз - вниз (без «авиационной» обратной ручки) */ ctl.rz = (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0);
    ctl.thrUp = k('ShiftLeft') || k('ShiftRight'); ctl.thrDn = k('ControlLeft') || k('ControlRight'); ctl.brake = k('KeyB') || brkHold; ctl.ab = abOn; ctl.gear = gearReq; gearReq = false; ctl.turb = weather.turbAt(plane.craft.pos.y);
    if (thrTouch !== null) { plane.craft.thr = thrTouch; } thrBar.style.height = `${Math.round(plane.craft.thr * 100)}%`; }
    const run = !paused || NET; if (combat && combat.hold) { ctl.thr = 0; ctl.ab = false; ctl.brake = true; } /* онлайн: отсчёт до боя - на тормозах */
    if (run) plane.step(dt, ctl); const camP = () => plane.camera(camera, run ? dt : 0, lookYaw, lookPitch, CAM_D[camMode], ui && ui.free.on ? ui.free : ui && ui.aimOn() && !pi0.ground ? ui.aim : null), dead = !!combat && combat.deathCam(camera, run ? dt : 0), bino = !dead && !!combat && combat.binoOn(); if (!dead && !bino) camP();
    if (combat && run) { combat.update(dt);
      /* «Бинокль» - после шага боя: камера держится за ракету, где она в этом кадре. Раньше ставилась до шага и отставала на кадр - при неровных кадрах (8 / 17 мс) ракета на 400 м/с прыгала на 3-4 м (Mark 2026-12-11: «дёргано») */ combat.fxScale(renderer.getPixelRatio() * innerHeight / (2 * Math.tan(camera.fov * Math.PI / 360))); if (training) training.update(dt); }
    if (bino && !combat.binoCam(camera, run ? dt : 0)) camP();
    if (planeSh) { const bf = combat && combat.binoOn() ? combat.binoObj() : null; planeSh.update(dt, bf || (plane.ready ? plane.ship : null), bf ? bf.position : plane.ship.position, !bf); } aimRingDraw(pi0); pos.copy(camera.position); if (avRun && !avClaimed && combat && combat.over) { avClaimed = true; avRun.claim(combat.over, document.getElementById('endNote')); }
    { const c = plane.craft, pi = plane.info(); camera.getWorldDirection(SV); SF.set(-Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), -Math.cos(c.yaw) * Math.cos(c.pitch));
      snd.frame(dt, { on: pi.ready && !pi.crash && run, rpmTarget: c.ab ? 1 : 0.45 + 0.55 * c.thr, ab: c.ab, speed: c.speed, mach: c.speed / 330, sup: c.speed > 340, n: c.n || 1, rear: Math.min(1, Math.max(0, (SF.dot(SV) + 1) / 2)), tprop: false, agl: pi.agl, rain: weather.rainAt ? weather.rainAt(c.pos ? c.pos.y : camera.position.y) : AU.uOvc.value > 0 ? 1 : 0 }); /* дождь - под слоем грозы (запись по фонарю, sound.js) */
      sndCands.length = 0; if (combat && run) combat.voices(sndCands); snd.spatial(dt, camera, c.vel, sndCands, true); }
    if (!drag) { lookYaw *= 1 - Math.min(1, dt * 2); lookPitch *= 1 - Math.min(1, dt * 2); }
  } else if (auto) {
    snd.frame(dt, { on: false });
    autoS = (autoS + spd * dt) % pathLen; const u = autoS / pathLen; path.getPointAt(u, tmp); path.getTangentAt(u, tan);
    // высота: на 450 м выше самого высокого места в ближайших 3 км по курсу, плавно
    let hi = H(tmp.x, tmp.z); for (let k = 1; k <= 6; k++) { path.getPointAt((u + k * 500 / pathLen) % 1, fwd); hi = Math.max(hi, H(fwd.x, fwd.z)); }
    autoY += (Math.max(hi, 0) + 450 - autoY) * Math.min(1, dt * 0.8); pos.set(tmp.x, autoY, tmp.z);
    yaw = Math.atan2(-tan.x, -tan.z) + lookYaw; pitch = -0.16 + lookPitch;
  } else {
    const k = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4 : 1) * spd * dt;
    fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    if (keys.has('KeyW')) pos.addScaledVector(fwd, k); if (keys.has('KeyS')) pos.addScaledVector(fwd, -k);
    if (keys.has('KeyD')) pos.addScaledVector(right, k); if (keys.has('KeyA')) pos.addScaledVector(right, -k);
    if (keys.has('KeyR') || keys.has('Space')) pos.y += k; if (keys.has('KeyF') || keys.has('KeyC')) pos.y -= k;
    pos.y = Math.max(pos.y, Math.max(H(pos.x, pos.z), 0) + 4);
  }
  if (!(flying && plane)) { camera.position.copy(pos); camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.updateMatrixWorld(); } tR = performance.now();
  AU.uCT.value = now / 1000 + num('ct', 0); // время поля облаков (жизнь и снос ветром); ?ct=секунды - сдвиг для проверки
  sky.position.copy(pos); sky.material.uniforms.uCamY.value = pos.y; terr.update(camera, now / 1000); if (orthoRing) orthoRing.update(camera.position); if (orthoFine) orthoFine.update(camera.position); if (cover) cover.update(camera); if (avMap && avMap.on) avMap.draw(dt, { me: plane && plane.craft, foes: combat ? combat.enemies : [], allies: combat ? combat.allies : [], helps: combat && combat.helps ? combat.helps() : [], sams: combat && combat.samInfo ? combat.samInfo() : [], war: combat && combat.warMap ? combat.warMap() : null, samMsl: combat && combat.samMissiles ? combat.samMissiles() : [] }); const gs = gndOf(camera.position); if (gs !== gndSite) { gndSite = gs; if (forest && forest.setGround) forest.setGround(!!gs); } if (forest) forest.update(camera); if (flora) flora.update(camera, now / 1000, gs, !gs && nearAir(camera.position)); if (houses) houses.update(camera, now / 1000, gs); if (clouds) clouds.update(camera); for (const ab of airbases) ab.update(camera); weather.update(camera, paused ? 0 : dt); { const r = AU.uOvc.value > 0 ? 1 : 0; const UW = terr.uniforms.uWet; if (wetInit < 0) { wetInit = r; UW.value = r; } UW.value += (r - UW.value) * Math.min(1, dt / (r ? 25 : 90)); } /* земля мокнет за ~25 с, сохнет за ~1,5 мин; бой, начатый в дождь, - сразу мокрый */
  if (LOFX) drawLoFx(); else {
  renderer.state.buffers.stencil.setMask(0xff); // кольца земли пишут в трафарет свой бит: без полной маски очистка перед кадром снимает только последний бит - следующий кадр земли не видно
  renderer.render(scene, camera); }
  if (podView && combat) { if (!podWarm && plane && plane.ready) { podWarm = true; podView.warm(); } podView.update(combat.pod); podView.render(combat.pod); } /* окно «ТВ» - поверх кадра */
  // ?gt=1 - время кадра на видеокарте: ждём конца отрисовки (чтение 1 пикселя) - мс, не зависят от частоты видеокарты (в отличие от % загрузки)
  if (GT) { const t0 = performance.now(); renderer.getContext().readPixels(0, 0, 1, 1, renderer.getContext().RGBA, renderer.getContext().UNSIGNED_BYTE, GTPX); gts.push(performance.now() - t0 + (t0 - tR)); if (gts.length > 300) gts.shift(); }
  if (!tBuild) tBuild = performance.now() - tT;
  if (num('hud', 1) > 0 && now - hudT > 400) {
    hudT = now; const s = stats() || {}, ri = renderer.info.render, gnd = H(pos.x, pos.z), cv = renderer.domElement;
    const pi = flying && plane ? plane.info() : null;
    hud.textContent = (pi ? (pi.ready ? `${pi.v.toFixed(0)} км/ч · высота ${pi.h.toFixed(0)} м (над землёй ${pi.agl.toFixed(0)}) · РУД ${Math.round(pi.thr * 100)} %${pi.ab ? ' + форсаж' : ''}\n` +
      `сваливание ${pi.vs.toFixed(0)} км/ч · перегрузка ${(pi.n || 1).toFixed(1)} · шасси ${pi.gear ? 'выпущено' : 'убрано'}${pi.ground ? ' · на земле' : ''}${pi.msg ? ' · ' + pi.msg : ''}\n` : 'самолёт загружается…\n') : '') + `кадры ${s.med ?? '-'} · худшие 5 % ${s.p5 ?? '-'} · мин ${s.min ?? '-'}\n` +
      `треуг. ${(ri.triangles / 1000).toFixed(0)} тыс · вызовов ${ri.calls} · ${cv.width}×${cv.height} (×${renderer.getPixelRatio()})\n` +
      `высота ${pos.y.toFixed(0)} м · над землёй ${(pos.y - Math.max(gnd, 0)).toFixed(0)} м · ${spd.toFixed(0)} м/с ${auto ? '· облёт' : ''}\n` +
      `x ${(pos.x / 1000).toFixed(1)} z ${(pos.z / 1000).toFixed(1)} км · загрузка ${(tLoad / 1000).toFixed(1)} с, сборка ${(tBuild / 1000).toFixed(1)} с`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
