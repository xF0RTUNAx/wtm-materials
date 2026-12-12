// «Авиа бой», реальная местность (проба «Речного узла», Mark 2026-12-06): аэрофото IGN BD ORTHO на всю зону боя плитками (tools/avia/ortho-tiles.py:
// 1024 м, 512 пикс., world-<место>/ortho/<i>_<j>.webp) подгружается вокруг камеры в одну текстуру-«кольцо» K × K плиток (тороидально: плитка i
// всегда в ячейке i mod K - при сдвиге окна дописываются только новые ряды). Земля и лес читают кольцо по координате мира (повтор текстуры), а маска
// n × n (по плитке мира: 1 - плитка сейчас в кольце) говорит, где фото есть; где нет - снимок Sentinel-2, переход - на полплитки.
// Пришедшая плитка проявляется за FADE мс (Mark 2026-12-07: «текстуры вблизи появляются резко»): у дальнего кольца - рост маски, у ближнего - доля по ячейкам кольца в массиве uOrtFf (16 vec4 = 64 ячейки) (K ≤ 8; не текстурой - у земли на iPhone предел 16 текстур).
// ПК: K = 8 (8 км вокруг, 4096 пикс.), телефон: K = 4 (4 км, 2048 пикс.); ?ort=0 - выкл., ?ort=K - свой размер.
//   const ring = createOrthoRing(renderer, terr.uniforms, W.orthoT, WD + 'ortho/', { K }); каждый кадр до отрисовки: ring.update(camera.position)
// Ближний слой (вид от ЗРК): W.orthoF - плитки 256 м / 1024 пикс. (0,25 м) только в квадрате box; { fine: true } - без маски: «плитка на месте» -
// альфа самого кольца (освободившиеся ячейки стираются в 0), окно кольца - uOrtF = (размер, x, z западного-северного угла окна, вкл.), uOrtFo - ячейка угла окна в кольце, текстура tOrtF.
/* global THREE */
import { cachedFetch } from '../offline.js?v=20261212a'; // плитки - в постоянном кэше устройства (на сайте), ключ с версией мира o.v

export function createOrthoRing(renderer, U, o, base, { K = 8, par = 6, fine = false, per = 4 } = {}) {
  const T = o.tile, P = o.px, n = o.n, R = K * T, bx = o.box || [0, 0, n, n];
  const has = o.tiles ? new Set(o.tiles) : null;   // ближний слой из нескольких квадратов (world-serre: у каждой цели свой) - только эти плитки, без запросов мимо
  const rt = new THREE.WebGLRenderTarget(K * P, K * P, { depthBuffer: false, stencilBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mask = new Uint8Array(fine ? 1 : n * n), tM = new THREE.DataTexture(mask, fine ? 1 : n, fine ? 1 : n, THREE.RedFormat, THREE.UnsignedByteType);
  tM.magFilter = THREE.LinearFilter; tM.minFilter = THREE.LinearFilter; tM.needsUpdate = true;
  const FADE = 600, fd = new Map();   // проявление: индекс маски → доля 0…1
  const fm = fine ? new Float32Array(64) : null;
  const MK = fine ? fm : mask, mIdx = (i, j) => (fine ? (((j % K) + K) % K) * K + (((i % K) + K) % K) : j * n + i); let tPrev = 0;
  if (fine) { U.tOrtF.value = rt.texture; U.uOrtFf.value = fm; U.uOrtFk.value = K; U.uOrtF.value.set(R, 0, 0, 0); } else { U.tOrt.value = rt.texture; U.tOrtM.value = tM; U.uOrt.value.set(R, o.x0, o.z0, 1); U.uOrtN.value = n * T; }
  // копирование плитки в ячейку: ортокамера на квадрат кольца [0, 1]², плитка - квадрат 1/K; строка 0 картинки - север (меньший z) - внизу ячейки (v растёт с z)
  const cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1), scn = new THREE.Scene(), geo = new THREE.PlaneGeometry(1 / K, 1 / K).translate(0.5 / K, 0.5 / K, 0);
  const mat = (t) => new THREE.ShaderMaterial({ uniforms: { t: { value: t } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D t; varying vec2 vU; void main() { gl_FragColor = vec4(texture2D(t, vU).rgb, 1.0); }' });
  const clr = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }' });
  const mask0 = (i, j) => { if (fine || i >= 0 && j >= 0 && i < n && j < n) { const q = mIdx(i, j); MK[q] = 0; fd.delete(q); } };
  const pool = []; // материалы копирования - повторно (новый на каждую плитку - лишняя подготовка программы)
  const slot = new Map(), want = new Map(), ready = [];   // slot: ячейка → плитка «i_j»; want: плитка → загрузка
  let busy = 0, i0 = -1e9, j0 = -1e9, dirty = false, gone = false;
  const sk = (i, j) => `${((i % K) + K) % K},${((j % K) + K) % K}`;
  function load(i, j) {
    const key = `${i}_${j}`; busy++; want.set(key, 1);
    cachedFetch(`${base}${key}.${o.fmt || 'webp'}${o.v ? '?b=' + o.v : ''}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then((b) => createImageBitmap(b))
      .then((bm) => { if (gone) { bm.close(); return; } ready.push({ i, j, bm }); }).catch(() => { /* плитки нет (край, сеть) - остаётся снимок */ })
      .finally(() => { busy--; });
  }
  function blit() { const prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(scn, cam); renderer.setRenderTarget(prev); renderer.autoClear = ac; }
  function update(p) {
    if (gone) return;
    const ni = Math.round((p.x - o.x0) / T - K / 2), nj = Math.round((p.z - o.z0) / T - K / 2);
    if (ni !== i0 || nj !== j0) {
      i0 = ni; j0 = nj; const out = [];
      for (const [s, key] of slot) { const [i, j] = key.split('_').map(Number); if (i < i0 || i >= i0 + K || j < j0 || j >= j0 + K) { slot.delete(s); mask0(i, j); dirty = true; out.push(s); } }
      if (fine) { // альфа ушедших плиток - в 0 (иначе в окне на их месте мелькнёт чужая плитка, пока не придёт своя); окно - новое
        if (out.length) { for (const s of out) { const [a, b] = s.split(',').map(Number), m = new THREE.Mesh(geo, clr); m.position.set(a / K, b / K, 0); scn.add(m); } blit(); scn.clear(); }
        U.uOrtF.value.set(R, o.x0 + i0 * T, o.z0 + j0 * T, 1); U.uOrtFo.value.set((((i0 % K) + K) % K) / K, (((j0 % K) + K) % K) / K);
      }
      for (const key of [...want.keys()]) { const [i, j] = key.split('_').map(Number); if (i < i0 || i >= i0 + K || j < j0 || j >= j0 + K) want.delete(key); }
    }
    // новые плитки - ближние к камере первыми
    if (busy < par) {
      const ci = (p.x - o.x0) / T - 0.5, cj = (p.z - o.z0) / T - 0.5, L = [];
      for (let j = Math.max(bx[1], j0); j < Math.min(bx[3], j0 + K); j++) for (let i = Math.max(bx[0], i0); i < Math.min(bx[2], i0 + K); i++) { const key = `${i}_${j}`; if (has && !has.has(key)) continue; if (!want.has(key) && slot.get(sk(i, j)) !== key) L.push([(i - ci) ** 2 + (j - cj) ** 2, i, j]); }
      L.sort((a, b) => a[0] - b[0]); for (let q = 0; q < L.length && busy < par; q++) load(L[q][1], L[q][2]);
    }
    // готовые - в кольцо (до per за кадр, одной отрисовкой; мипы пересчитывает three после неё). Телефон - по одной: 4 плитки (ближние - 1024²) за кадр давали рывок до 11 мс (iPhone 14, 2026-12-12)
    if (ready.length) {
      const now = [], ms = [];
      while (ready.length && now.length < per) { const r = ready.shift(), key = `${r.i}_${r.j}`; if (!want.has(key)) { r.bm.close(); continue; } want.delete(key); now.push(r); }
      for (const r of now) {
        const t = new THREE.Texture(r.bm); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
        const mt = pool.pop() || mat(null); mt.uniforms.t.value = t; const m = new THREE.Mesh(geo, mt); m.position.set((((r.i % K) + K) % K) / K, (((r.j % K) + K) % K) / K, 0); scn.add(m); ms.push([m, t, r]);
        const s = sk(r.i, r.j), old = slot.get(s); if (old) { const [a, b] = old.split('_').map(Number); mask0(a, b); }
        slot.set(s, `${r.i}_${r.j}`); fd.set(mIdx(r.i, r.j), 0); dirty = true;
      }
      if (ms.length) {
        blit();
        for (const [m, t, r] of ms) { scn.remove(m); m.material.uniforms.t.value = null; pool.push(m.material); t.dispose(); r.bm.close(); }
      }
    }
    const tn = performance.now(), dt = Math.min(100, tn - (tPrev || tn)); tPrev = tn;
    if (fd.size) { for (const [q, v] of fd) { const w = Math.min(1, v + dt / FADE); MK[q] = fine ? w * w * (3 - 2 * w) : Math.round(255 * w * w * (3 - 2 * w)); if (w >= 1) fd.delete(q); else fd.set(q, w); } dirty = true; }
    if (dirty) { if (!fine) tM.needsUpdate = true; dirty = false; }
  }
  function dispose() { gone = true; for (const m of pool) m.dispose(); rt.dispose(); tM.dispose(); geo.dispose(); clr.dispose(); (fine ? U.uOrtF : U.uOrt).value.w = 0; for (const r of ready) r.bm.close(); ready.length = 0; }
  return { update, dispose, get loaded() { return slot.size; }, get pending() { return busy + ready.length; } };
}
