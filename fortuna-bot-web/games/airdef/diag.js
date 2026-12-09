// Диагностика вылетов на телефоне (Mark 2026-11-29: «игра стала вылетать очень часто… подключить айфон к маку… фиксировать, что конкретно вызывает»).
// ?diag=<адрес приёмника, напр. 192.168.68.100:8936> - раз в секунду на Мак (tools/airdef-headless/diag-server.js): экран игры, кадры в секунду,
// объём текстур и буферов на видеокарте (по вызовам WebGL), счётчики three.js, ошибки, потеря контекста, скрытие страницы. Сессия - своё имя
// (после вылета страница начинает новую - на Маке видно, на чём оборвалась прошлая). Без ?diag модуль ничего не делает.
const BPP = { 6408: 4, 6407: 3, 6409: 1, 6406: 1, 6410: 2, 33326: 4, 34842: 8, 34836: 16, 32856: 4, 35907: 4, 33323: 2, 33325: 2, 6403: 1, 33321: 1, 35898: 4, 34843: 6, 34837: 12 };
let host = '', sid = '', seq = 0, t0 = 0, frames = 0, tex = 0, ctex = 0, buf = 0, nTex = 0, big = [];
const ev = [];
const note = (k, d) => { ev.push({ t: Math.round(performance.now() - t0), k, d }); if (ev.length > 60) ev.shift(); };
function send(o) {
  if (!host) return;
  try { fetch(`http://${host}/diag`, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(o) }).catch(() => {}); } catch (_) { /* нет сети */ }
}
// сразу после создания рендерера: перехват загрузок на видеокарту (до первой текстуры)
export function diagEarly(renderer, q) {
  host = q || ''; if (!host) return; t0 = performance.now(); sid = Math.random().toString(36).slice(2, 8);
  const gl = renderer.getContext();
  const ti = gl.texImage2D.bind(gl); gl.texImage2D = (...a) => { if (a[1] === 0) { let w = 0, h = 0; if (a.length >= 9) { w = a[3]; h = a[4]; } else { const s = a[5]; w = (s && (s.naturalWidth || s.videoWidth || s.width)) || 0; h = (s && (s.naturalHeight || s.videoHeight || s.height)) || 0; } const by = w * h * (BPP[a[2]] || 4); tex += by; nTex++; if (by > 4e6) big.push(`${w}x${h}`); } return ti(...a); };
  if (gl.texStorage2D) { const ts = gl.texStorage2D.bind(gl); gl.texStorage2D = (t, lv, f, w, h) => { const by = w * h * (BPP[f] || 4) * 1.33; tex += by; nTex++; if (by > 4e6) big.push(`${w}x${h}s`); return ts(t, lv, f, w, h); }; }
  const ct = gl.compressedTexImage2D.bind(gl); gl.compressedTexImage2D = (...a) => { const d = a[6]; ctex += d ? d.byteLength : 0; return ct(...a); };
  const bd = gl.bufferData.bind(gl); gl.bufferData = (t, d, u) => { buf += typeof d === 'number' ? d : d ? d.byteLength : 0; return bd(t, d, u); };
  const c = renderer.domElement;
  c.addEventListener('webglcontextlost', () => { note('contextlost'); tick(true); });
  c.addEventListener('webglcontextrestored', () => note('contextrestored'));
  addEventListener('error', (e) => { note('error', String((e && e.message) || e).slice(0, 300) + (e && e.filename ? ` @${String(e.filename).split('/').pop()}:${e.lineno}` : '')); tick(true); });
  // ошибки сборки шейдеров (three r128 пишет их в console.error при checkShaderErrors - main.js включает его с ?diag): на iPhone объект с несобранным шейдером просто не рисуется (Mark 2026-12-09: пропал самолёт)
  for (const lv of ['error', 'warn']) { const f = console[lv].bind(console); console[lv] = (...a) => { try { const s = a.map((x) => (typeof x === 'string' ? x : x && x.message ? x.message : String(x))).join(' '); note('c' + lv, s.replace(/\n\s*\d+:.*(?=\n)/g, '').slice(0, 1500)); } catch (_) { /* не мешаем игре */ } return f(...a); }; }
  addEventListener('unhandledrejection', (e) => { note('reject', String(e && e.reason && (e.reason.message || e.reason)).slice(0, 300)); });
  document.addEventListener('visibilitychange', () => { note('vis', document.visibilityState); tick(true); });
  addEventListener('pagehide', () => { note('pagehide'); tick(true); });
  const raf = () => { frames++; requestAnimationFrame(raf); }; requestAnimationFrame(raf);
  send({ sid, seq: seq++, k: 'boot', t: 0, ua: navigator.userAgent, dpr: devicePixelRatio, w: innerWidth, h: innerHeight, url: location.search, mem: navigator.deviceMemory || null });
}
let C = null, R = null, lastF = 0, lastT = 0;
function tick(now) {
  if (!host) return;
  const t = performance.now(), dt = (t - lastT) / 1000 || 1, fps = Math.round((frames - lastF) / dt); lastF = frames; lastT = t;
  const I = R && R.info, b = document.body.classList;
  const scr = C ? [C.state, b.contains('researchOn') ? 'research' : '', C.net && C.net.battle ? 'online' : '', C.paused ? 'pause' : ''].filter(Boolean).join('/') : '';
  send({ sid, seq: seq++, k: now ? 'now' : 'tick', t: Math.round(t - t0), scr, fps,
    gpuTexMB: Math.round(tex / 1e5) / 10, gpuCtexMB: Math.round(ctex / 1e5) / 10, gpuBufMB: Math.round(buf / 1e5) / 10, nTex,
    geo: I ? I.memory.geometries : 0, tx: I ? I.memory.textures : 0, prog: I && I.programs ? I.programs.length : 0, calls: I ? I.render.calls : 0, tris: I ? I.render.triangles : 0,
    jsMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, big: big.splice(0), ev: ev.splice(0) });
}
// когда игра собрана: раз в секунду - снимок
export function diagStart(c, renderer) { if (!host) return; C = c; R = renderer; lastT = performance.now(); setInterval(() => tick(false), 1000); }
export const diagNote = (k, d) => { if (host) note(k, d); };
