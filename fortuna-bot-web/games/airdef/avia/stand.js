// Стенд земли «Авиа бой»: мир из tools/avia/world-bake.js (avia/world/*), земля кольцами (terrain.js), свободный полёт и облёт для замера.
// ПК: мышь - обзор (зажать), WASD - полёт, R/F - вверх/вниз, Shift - быстрее, колесо - скорость. Телефон: облёт сам, касание с протяжкой - обзор.
// Параметры: ?auto=1 облёт, ?pr=1.5 плотность пикселей, ?aa=0 без MSAA, ?lv=9 колец, ?G=64 клеток, ?s0=16 шаг, ?spd=250 м/с.
/* global THREE */
import { worldTextures, createTerrain, heightFn, setDetail, setWaves } from './terrain.js?v=20261201a5';
import { ktxInit, ktxLoad } from '../ktx.js?v=20261130a';
import { ATMO_GLSL, ATMO_PRESETS, atmoUniforms, setAtmo } from './atmo.js?v=20261130s54';
import { CLOUD_PRESETS, CLOUD_ATLASES, cloudUniforms, setClouds, createClouds } from './clouds.js?v=20261201c1';
import { createForest } from './forest.js?v=20261201c1';
import { createAirbase } from './airbase.js?v=20261201a6';
import { GTILES_S } from '../ground-tiles-scan.js?v=20261130a';
import { GTILES_SEASON } from '../ground-tiles-season.js?v=20261130a';

const Q = new URLSearchParams(location.search), num = (k, d) => (Q.has(k) ? +Q.get(k) : d);
const TOUCH = matchMedia('(pointer: coarse)').matches;
const hud = document.getElementById('hud');

async function load(url, onp) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const len = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onp(got, len); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out.buffer;
}

const t0 = performance.now();
const W = await (await fetch('world/world.json')).json();
const prog = { h: 0, w: 0, c: 0 }, total = W.n * W.n * 5;
const show = () => { hud.textContent = `загрузка мира… ${Math.round((prog.h + prog.w + prog.c) / total * 100)} %`; };
const [hb, wb, cb] = await Promise.all([
  load('world/height.bin', (g) => { prog.h = g; show(); }), load('world/water.bin', (g) => { prog.w = g; show(); }), load('world/cover.bin', (g) => { prog.c = g; show(); })]);
const tLoad = performance.now() - t0;
// файлы с заголовком? world-bake пишет ровно n² значений (возможен небольшой заголовок - берём хвост)
const hU16 = new Uint16Array(hb, hb.byteLength - W.n * W.n * 2), wU16 = new Uint16Array(wb, wb.byteLength - W.n * W.n * 2), cU8 = new Uint8Array(cb, cb.byteLength - W.n * W.n);

const renderer = new THREE.WebGLRenderer({ antialias: num('aa', 1) > 0, stencil: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(num('pr', Math.min(devicePixelRatio, 2)));
renderer.setSize(innerWidth, innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 3, 160000);
// атмосфера (atmo.js): одно небо для неба, света и дали; ?atmo=sunset - закат
const AU = Object.assign(atmoUniforms(), cloudUniforms()); const CLOUDS = num('clouds', 1) > 0; let atmoKey = ATMO_PRESETS[Q.get('atmo')] ? Q.get('atmo') : 'clear';
const applyAtmo = () => { const p = ATMO_PRESETS[atmoKey]; setAtmo(AU, p); setClouds(AU, CLOUDS ? CLOUD_PRESETS[atmoKey] : { cov: 0, base: 1600 }); renderer.toneMappingExposure = p.exp; document.getElementById('bAtmo').textContent = p.name; };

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
const terr = createTerrain(W, T, { levels: num('lv', 9), G: num('G', 64), s0: num('s0', 16), atmo: AU });
applyAtmo();
document.getElementById('bAtmo').onclick = () => { const k = Object.keys(ATMO_PRESETS); atmoKey = k[(k.indexOf(atmoKey) + 1) % k.length]; applyAtmo(); };
scene.add(terr.group);
// детальные текстуры: наши атласы земли по сканам (лето + зима: скалы, снег); телефон - 'lo', ПК - 'hi'; ?det=0 - без них
let tDet = 0;
if (num('det', 1) > 0) {
  ktxInit(renderer); const lod = TOUCH ? 'lo' : 'hi', t1 = performance.now();
  Promise.all(['sgt_c', 'sgt_n', 'sgw_c', 'sgw_n'].map((f) => ktxLoad(`${f}_${lod}`).then((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; })))
    .then(([C0, N0, C1, N1]) => { setDetail(terr, { C0, N0, C1, N1, means0: GTILES_S.gt.map((t) => t.mean), means1: GTILES_SEASON.w.map((t) => t.mean) }); tDet = performance.now() - t1; })
    .catch((e) => console.warn('детальные текстуры не загрузились:', e.message));
}
const H = heightFn(W, hU16);
// облака (clouds.js): наши запечённые импосторы (атласы cl_*; телефон - '_lo'), поле общее с землёй (тени); ?clouds=0 - без облаков и теней
const clouds = CLOUDS ? createClouds(AU) : null;
if (clouds) {
  scene.add(clouds.mesh); ktxInit(renderer); const sfx = TOUCH ? '_lo' : '';
  Promise.all(CLOUD_ATLASES.map((a) => Promise.all([ktxLoad(`${a}_a${sfx}`), ktxLoad(`${a}_b${sfx}`)]))).then((t) => {
    for (const p of t) for (const x of p) { x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter; x.wrapS = x.wrapT = THREE.ClampToEdgeWrapping; }
    clouds.setAtlases(t);
  }).catch((e) => console.warn('облака не загрузились:', e.message));
}
// аэродромы (airbase.js, Свои/Аэродром Авиа боя): восток и запад на выровненных площадках; ?air=0 - без них
const airbases = [];
if (num('air', 1) > 0) for (const a of W.airs) createAirbase(a.side === 'east' ? 'e' : 'w', a, terr.uniforms, { phone: TOUCH, aniso: Math.min(8, renderer.capabilities.getMaxAnisotropy()) })
  .then((ab) => { scene.add(ab.group); airbases.push(ab); console.log('аэродром', a.side, 'LOD0 тр.', Math.round(ab.tris.lod0)); }).catch((e) => console.warn('аэродром не загрузился:', e.message));
// волны воды: карта нормалей игры (tex/w_normals, three.js MIT)
ktxInit(renderer); ktxLoad('w_normals').then((t) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; setWaves(terr, t); }).catch((e) => console.warn('волны не загрузились:', e.message));
// лес (forest.js): атлас наших деревьев (8 пород × 36 видов); телефон - '_lo'; ?forest=0 - без него
let forest = null;
if (num('forest', 1) > 0) {
  ktxInit(renderer); const sfx = TOUCH ? '_lo' : '';
  Promise.all([ktxLoad(`tr_city2_a${sfx}`), ktxLoad(`tr_city2_n${sfx}`)]).then(([tA, tN]) => {
    for (const t of [tA, tN]) { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; }
    forest = createForest(terr.uniforms, tA, tN); scene.add(forest.group);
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
renderer.domElement.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY };
  if (auto) { lookYaw -= dx * 0.004; lookPitch = Math.max(-1.2, Math.min(1.2, lookPitch - dy * 0.004)); } else { yaw -= dx * 0.004; pitch = Math.max(-1.5, Math.min(1.5, pitch - dy * 0.004)); } });
addEventListener('pointerup', () => { drag = null; });
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// счётчик кадров: медиана, худшие 5 %, минимум за последние 5 с; window.__fps() - для замера через инспектор
const ft = []; let last = performance.now(), frames = 0, hudT = 0;
const stats = () => { const now = performance.now(), a = ft.filter((f) => f.t > now - 5000).map((f) => f.d).sort((x, y) => x - y); if (!a.length) return null;
  const q = (p) => a[Math.min(a.length - 1, Math.floor(a.length * p))]; return { med: +(1000 / q(0.5)).toFixed(1), p5: +(1000 / q(0.95)).toFixed(1), min: +(1000 / a[a.length - 1]).toFixed(1), n: a.length }; };
window.__fps = stats;
const GT = num('gt', 0) > 0, GTPX = new Uint8Array(4), gts = []; let tR = 0;
window.__gt = () => { const a = gts.slice().sort((x, y) => x - y); return a.length ? { med: +a[a.length >> 1].toFixed(2), p90: +a[Math.floor(a.length * 0.9)].toFixed(2), n: a.length } : null; };
window.__stand = { airbases, W, renderer, camera, terr, H, AU, get forest() { return forest; }, atmo: (k) => { atmoKey = k; applyAtmo(); }, get pos() { return pos; }, setAuto: (v) => { auto = v; }, view: (x, y, z, yw, pt) => { auto = false; pos.set(x, y, z); yaw = yw; pitch = pt; }, info: () => ({ load: Math.round(tLoad), build: Math.round(tBuild), ...renderer.info.render, mem: renderer.info.memory }) };

const fwd = new THREE.Vector3(), right = new THREE.Vector3(), tmp = new THREE.Vector3(), tan = new THREE.Vector3();
let tBuild = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); ft.push({ t: now, d: now - last }); if (ft.length > 900) ft.splice(0, ft.length - 900); last = now; frames++;
  if (auto) {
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
  camera.position.copy(pos); camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.updateMatrixWorld(); tR = performance.now();
  sky.position.copy(pos); sky.material.uniforms.uCamY.value = pos.y; terr.update(camera, now / 1000); if (forest) forest.update(camera); if (clouds) clouds.update(camera); for (const ab of airbases) ab.update(camera);
  renderer.render(scene, camera);
  // ?gt=1 - время кадра на видеокарте: ждём конца отрисовки (чтение 1 пикселя) - мс, не зависят от частоты видеокарты (в отличие от % загрузки)
  if (GT) { const t0 = performance.now(); renderer.getContext().readPixels(0, 0, 1, 1, renderer.getContext().RGBA, renderer.getContext().UNSIGNED_BYTE, GTPX); gts.push(performance.now() - t0 + (t0 - tR)); if (gts.length > 300) gts.shift(); }
  if (!tBuild) tBuild = performance.now() - tT;
  if (now - hudT > 400) {
    hudT = now; const s = stats() || {}, ri = renderer.info.render, gnd = H(pos.x, pos.z), cv = renderer.domElement;
    hud.textContent = `кадры ${s.med ?? '-'} · худшие 5 % ${s.p5 ?? '-'} · мин ${s.min ?? '-'}\n` +
      `треуг. ${(ri.triangles / 1000).toFixed(0)} тыс · вызовов ${ri.calls} · ${cv.width}×${cv.height} (×${renderer.getPixelRatio()})\n` +
      `высота ${pos.y.toFixed(0)} м · над землёй ${(pos.y - Math.max(gnd, 0)).toFixed(0)} м · ${spd.toFixed(0)} м/с ${auto ? '· облёт' : ''}\n` +
      `x ${(pos.x / 1000).toFixed(1)} z ${(pos.z / 1000).toFixed(1)} км · загрузка ${(tLoad / 1000).toFixed(1)} с, сборка ${(tBuild / 1000).toFixed(1)} с`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
