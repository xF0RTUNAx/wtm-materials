// Замер цены частей графики прямо на iPhone (Mark 2026-11-29: «проблема в нагрузке именно на ГПУ»). Игра открыта с ?diag=<Мак>:8936, идёт бой
// (лучше «Оборона», камера неподвижна). Нужны: ios_webkit_debug_proxy (:9222), diag-server.js (diag-*.jsonl), запись видеокарты (ios-gpu.jsonl).
// deno run -A tools/airdef-headless/ios-bench.js <папка с jsonl> [секунд на вариант=12] [кругов=2]
// По очереди: база → вариант → база…; на каждый - медиана кадров/с (отчёт игры) и загрузки видеокарты, %, без первых 4 с.
const dir = Deno.args[0] || '.', SEC = +(Deno.args[1] || 12), ROUNDS = +(Deno.args[2] || 2);
const V = [
  ['база', '1', '1'],
  ['разрешение ×0,75', 'C.pipe.setScale(0.75)', 'C.pipe.setScale(1)'],
  ['разрешение ×0,5', 'C.pipe.setScale(0.5)', 'C.pipe.setScale(1)'],
  ['разрешение ×0,67 (предел автоподстройки)', 'C.pipe.setScale(0.67)', 'C.pipe.setScale(1)'],
  ['без MSAA', 'window.__ms = C.pipe.target.samples; C.pipe.target.samples = 0; C.pipe.target.dispose()', 'C.pipe.target.samples = window.__ms; C.pipe.target.dispose()'],
  ['тени не обновлять', '__r.shadowMap.autoUpdate = false', '__r.shadowMap.autoUpdate = true'],
  ['без теней', '__r.shadowMap.enabled = false; __scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); })', '__r.shadowMap.enabled = true; __scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); })'],
  ['без облаков и дыма (FX)', 'window.__fxu = C.pipe.cfg.fxU; C.pipe.cfg.fxU = null', 'C.pipe.cfg.fxU = window.__fxu'],
  ['без инстансов (деревья, дома, предметы)', 'window.__ih = []; __scene.traverse((o) => { if (o.isInstancedMesh && o.visible) { o.visible = false; __ih.push(o); } })', '__ih.forEach((o) => { o.visible = true; })'],
];
// набор 2 (4-й аргумент set2): постоянная стоимость кадра - постобработка, интерфейс поверх игры, пустая сцена
const V2 = [
  ['база', '1', '1'],
  ['пустая сцена (только постобработка и интерфейс)', '__scene.visible = false', '__scene.visible = true'],
  ['без апскейла (FSR/CAS)', 'window.__up = C.pipe.cfg.upscaler; C.pipe.cfg.upscaler = "off"', 'C.pipe.cfg.upscaler = window.__up'],
  ['без интерфейса поверх (HUD, HTML)', 'const st = document.createElement("style"); st.id = "__nohud"; st.textContent = "body *:not(canvas#c){visibility:hidden!important} canvas#c{visibility:visible!important}"; document.head.appendChild(st)', 'document.getElementById("__nohud").remove()'],
  ['без дрожания воздуха', 'window.__hz = C.pipe.cfg.hazeLayer; C.pipe.cfg.hazeLayer = 0', 'C.pipe.cfg.hazeLayer = window.__hz'],
  ['пустая сцена + без интерфейса', '__scene.visible = false; const st = document.createElement("style"); st.id = "__nohud"; st.textContent = "body *:not(canvas#c){visibility:hidden!important} canvas#c{visibility:visible!important}"; document.head.appendChild(st)', '__scene.visible = true; document.getElementById("__nohud").remove()'],
];
if (Deno.args[3] === 'set2') V.splice(0, V.length, ...V2);
const V3 = [
  ['база', '1', '1'],
  ['без земли', 'C.G.ground.visible = false', 'C.G.ground.visible = true'],
  ['без инстансов (деревья, дома, предметы)', 'window.__ih = []; __scene.traverse((o) => { if (o.isInstancedMesh && o.visible) { o.visible = false; __ih.push(o); } })', '__ih.forEach((o) => { o.visible = true; })'],
  ['без земли и инстансов', 'C.G.ground.visible = false; window.__ih = []; __scene.traverse((o) => { if (o.isInstancedMesh && o.visible) { o.visible = false; __ih.push(o); } })', 'C.G.ground.visible = true; __ih.forEach((o) => { o.visible = true; })'],
  ['без дрожания воздуха', 'window.__hz = C.pipe.cfg.hazeLayer; C.pipe.cfg.hazeLayer = null', 'C.pipe.cfg.hazeLayer = window.__hz'],
];
if (Deno.args[3] === 'set3') V.splice(0, V.length, ...V3);
const V4 = [
  ['база', '1', '1'],
  ['земля: без ближних плиток (uGOn 0)', 'const U = C.G.ground.material.userData.bakeU; window.__g = U.uGOn.value; U.uGOn.value = 0', 'const U = C.G.ground.material.userData.bakeU; U.uGOn.value = window.__g'],
  ['земля: без атласов (uTexOn 0)', 'const U = C.G.ground.material.userData.bakeU; window.__t = U.uTexOn.value; U.uTexOn.value = 0', 'const U = C.G.ground.material.userData.bakeU; U.uTexOn.value = window.__t'],
  ['земля: без плиток и атласов', 'const U = C.G.ground.material.userData.bakeU; window.__g = U.uGOn.value; window.__t = U.uTexOn.value; U.uGOn.value = 0; U.uTexOn.value = 0', 'const U = C.G.ground.material.userData.bakeU; U.uGOn.value = window.__g; U.uTexOn.value = window.__t'],
  ['без ближних наборов моделей (set)', 'window.__ih = []; __scene.traverse((o) => { if (o.isInstancedMesh && o.visible && (o.userData && o.userData.set)) { o.visible = false; __ih.push(o); } })', '__ih.forEach((o) => { o.visible = true; })'],
  ['без плиточных моделей (Phong)', 'window.__ih = []; __scene.traverse((o) => { if (o.isInstancedMesh && o.visible && (o.userData && o.userData.drawK !== undefined && !o.material.isShaderMaterial)) { o.visible = false; __ih.push(o); } })', '__ih.forEach((o) => { o.visible = true; })'],
  ['без плиточных шейдерных (подставные)', 'window.__ih = []; __scene.traverse((o) => { if (o.isInstancedMesh && o.visible && (o.userData && o.userData.drawK !== undefined && o.material.isShaderMaterial)) { o.visible = false; __ih.push(o); } })', '__ih.forEach((o) => { o.visible = true; })'],
  ['без прочих инстансов', 'window.__ih = []; __scene.traverse((o) => { if (o.isInstancedMesh && o.visible && (!(o.userData && (o.userData.set || o.userData.drawK !== undefined)))) { o.visible = false; __ih.push(o); } })', '__ih.forEach((o) => { o.visible = true; })'],
];
if (Deno.args[3] === 'set4') V.splice(0, V.length, ...V4);
// набор 5 (2026-11-29, после земли «по форме»): что держит кадры - дома вблизи, деревья вблизи, трава и покров, прочие наборы
const hide = (f) => `window.__ih = []; __scene.traverse((o) => { if (o.isMesh && o.visible && (${f})) { o.__lm = o.layers.mask; o.layers.mask = 0; __ih.push(o); } })`, show = '__ih.forEach((o) => { o.layers.mask = o.__lm; })';
const V5 = [
  ['база', '1', '1'],
  ['без домов вблизи (наборы, кроме деревьев)', hide("o.isInstancedMesh && o.userData && o.userData.set && !/tr2_|^tr_|trees/.test(o.userData.set)"), show],
  ['без деревьев вблизи', hide("o.isInstancedMesh && o.userData && o.userData.set && /tr2_|^tr_|trees/.test(o.userData.set)"), show],
  ['без травы и покрова (gc)', hide("o.isInstancedMesh && o.userData && o.userData.gc"), show],
  ['без прочих инстансов', hide("o.isInstancedMesh && !(o.userData && (o.userData.set || o.userData.gc || o.userData.drawK !== undefined))"), show],
  ['без земли', 'C.G.ground.visible = false', 'C.G.ground.visible = true'],
  ['без теней (обновление)', '__r.shadowMap.autoUpdate = false', '__r.shadowMap.autoUpdate = true'],
];
if (Deno.args[3] === 'set5') V.splice(0, V.length, ...V5);
// набор 6: что в домах вблизи дорого - подробные модули, упрощённые, шейдер
const isH = "o.isInstancedMesh && o.userData && o.userData.set && !/tr2_|^tr_|trees/.test(o.userData.set)";
const V6 = [
  ['база', '1', '1'],
  ['без подробных модулей (не lod1)', hide(isH + " && !/_lod1/.test(o.userData.set)"), show],
  ['без упрощённых модулей (lod1)', hide(isH + " && /_lod1/.test(o.userData.set)"), show],
  ['дома вблизи - простой материал', `window.__mm = []; __scene.traverse((o) => { if (${isH}) { __mm.push([o, o.material]); o.material = window.__simpleM || (window.__simpleM = new THREE.MeshLambertMaterial({ color: 0x888888 })); } })`, '__mm.forEach(([o, m]) => { o.material = m; })'],
  ['дома вблизи без теней (отбрасывают)', `window.__cs = []; __scene.traverse((o) => { if (${isH} && o.castShadow) { __cs.push(o); o.castShadow = false; } })`, '__cs.forEach((o) => { o.castShadow = true; })'],
];
if (Deno.args[3] === 'set6') V.splice(0, V.length, ...V6);
const pg = (await (await fetch('http://localhost:9222/json')).json()).find((x) => (x.url || '').includes('diag='));
if (!pg) { console.log('нет страницы игры с ?diag'); Deno.exit(1); }
const ws = new WebSocket(pg.webSocketDebuggerUrl); let target = null, id = 1; const wait = new Map();
await new Promise((r) => { ws.onopen = r; });
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.method === 'Target.targetCreated' && !m.params.targetInfo.isProvisional) target = m.params.targetInfo.targetId;
  if (m.method === 'Target.dispatchMessageFromTarget') { const x = JSON.parse(m.params.message); if (wait.has(x.id)) { wait.get(x.id)(x); wait.delete(x.id); } } };
while (!target) await new Promise((r) => setTimeout(r, 200));
const ev = (expr) => new Promise((r) => { const i = id++; wait.set(i, r); ws.send(JSON.stringify({ id: id++, method: 'Target.sendMessageToTarget', params: { targetId: target, message: JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: `(() => { const C = window.__a; ${expr}; return 'ok'; })()` } }) } })); setTimeout(() => r({ timeout: true }), 5000); });
const st = await ev("if (!C || C.state !== 'play') throw new Error('не в бою: ' + (C && C.state))"); if (st.result && st.result.wasThrown) { console.log('нужен бой:', JSON.stringify(st.result.result.description || st.result)); Deno.exit(1); }
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)); const win = [];
// автоподстройка разрешения игры (dynRes) на время замера выключена, база - при ×1; в конце - как было
const s0 = await ev("window.__s0 = __dyn().scale; __perf.dynOff = true; C.pipe.setScale(1); __dyn().scale = 1; C.probeOn = true; window.__wasP = C.paused; if (!C.paused) C.togglePause()"); // бой на паузе, кадр рисуется каждый раз (probeOn) - сцена неподвижна

const sc = await new Promise((r) => { const i = id++; wait.set(i, r); ws.send(JSON.stringify({ id: id++, method: 'Target.sendMessageToTarget', params: { targetId: target, message: JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: 'window.__s0' } }) } })); });
console.log('автоподстройка держала разрешение ×' + (sc.result && sc.result.result && sc.result.result.value)); await sleep(4);
for (let r = 0; r < ROUNDS; r++) for (const [name, on, off] of V) {
  const a = await ev(on); if (a.result && a.result.wasThrown) console.log(`!! ${name}: ${a.result.result.description}`);
  const t0 = Date.now(); await sleep(SEC); win.push({ name, t0: t0 + 4000, t1: Date.now() }); await ev(off); console.log(`${name} - готово`); await sleep(3);
}
await ev('__perf.dynOff = false; C.pipe.setScale(window.__s0); __dyn().scale = window.__s0; C.probeOn = false; if (C.paused && !window.__wasP) C.togglePause()');
const rd = (f) => { try { return Deno.readTextFileSync(`${dir}/${f}`).split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
const diagF = [...Deno.readDirSync(dir)].filter((e) => /^diag-.*\.jsonl$/.test(e.name)).map((e) => e.name).sort().pop();
const D = rd(diagF).filter((o) => o.k === 'tick'), G = rd('ios-gpu.jsonl');
const med = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const res = {}; for (const w of win) { const r = res[w.name] || (res[w.name] = { fps: [], gpu: [] }); r.fps.push(...D.filter((o) => o.rx >= w.t0 && o.rx <= w.t1).map((o) => o.fps)); r.gpu.push(...G.filter((o) => o.t >= w.t0 && o.t <= w.t1).map((o) => o['Device Utilization %'])); }
const b = res['база']; console.log(`\nвариант                                   кадров/с   видеокарта %`);
for (const [name] of V) { const r = res[name]; console.log(`${name.padEnd(42)} ${String(med(r.fps)).padStart(5)} ${name === 'база' ? '      ' : `(${med(r.fps) - med(b.fps) >= 0 ? '+' : ''}${med(r.fps) - med(b.fps)})`}  ${String(med(r.gpu)).padStart(5)} ${name === 'база' ? '' : `(${med(r.gpu) - med(b.gpu) >= 0 ? '+' : ''}${med(r.gpu) - med(b.gpu)})`}`); }
Deno.writeTextFileSync(`${dir}/ios-bench-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, JSON.stringify({ win, res }, null, 1));
Deno.exit(0);
