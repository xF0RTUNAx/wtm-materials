// Производительность страницы игры на iPhone через веб-инспектор (Mark 2026-11-29: вылеты - WebContent убит iOS на 2-2,9 ГБ; «отслеживай все возможные данные»).
// 1) мост к инспектору: ios_webkit_debug_proxy -c null:9221,:9222-9322  (страницы - http://localhost:9222/json)
// 2) на iPhone: Safari → Дополнения → «Веб-инспектор»; игра открыта (Safari или веб-приложение)
// 3) deno run -A tools/airdef-headless/ios-memwatch.js [часть адреса=airdef] [файл=ios-perf-<время>.jsonl]
// Раз в секунду: память по категориям (Memory.trackingUpdate: javascript, jit, images, layers, page, other), процессор по потокам
// (CPUProfiler.trackingUpdate), сборки мусора (Heap.garbageCollected), давление памяти, ошибки консоли. Страница перезагрузилась или убита -
// отметка и переподключение к новой.
const want = Deno.args[0] || 'airdef', file = Deno.args[1] || `ios-perf-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jsonl`;
const out = await Deno.open(file, { create: true, append: true }); const enc = new TextEncoder();
const w = (o) => out.write(enc.encode(JSON.stringify({ t: Date.now(), ...o }) + '\n'));
const MB = (b) => Math.round(b / 1e6), hm = () => new Date().toTimeString().slice(0, 8);
let peak = 0, cpu = null, gc = { n: 0, ms: 0, full: 0 };
function onMsg(m) {
  const p = m.params;
  if (m.method === 'Memory.trackingUpdate') {
    const c = {}; for (const x of p.event.categories) c[x.type] = (c[x.type] || 0) + x.size; const tot = Object.values(c).reduce((a, b) => a + b, 0); peak = Math.max(peak, tot);
    w({ k: 'mem', tot, ...c });
    const th = cpu ? ` | ЦП ${Math.round(cpu.usage)}% (${cpu.threads.filter((x) => x.usage >= 3).sort((a, b) => b.usage - a.usage).slice(0, 4).map((x) => `${(x.name || x.type || '?').slice(0, 14)} ${Math.round(x.usage)}`).join(', ')})` : '';
    console.log(`${hm()} память ${MB(tot)} МБ (пик ${MB(peak)}): js ${MB(c.javascript || 0)} jit ${MB(c.jit || 0)} картинки ${MB(c.images || 0)} слои ${MB(c.layers || 0)} стр ${MB(c.page || 0)} прочее ${MB(c.other || 0)}${th}${gc.n ? ` | сборок ${gc.n} (${Math.round(gc.ms)} мс, полных ${gc.full})` : ''}`);
    gc = { n: 0, ms: 0, full: 0 };
  } else if (m.method === 'CPUProfiler.trackingUpdate') { cpu = p.event; w({ k: 'cpu', usage: p.event.usage, threads: (p.event.threads || []).map((x) => ({ n: x.name || x.type, u: Math.round(x.usage * 10) / 10 })) }); }
  else if (m.method === 'Heap.garbageCollected') { const x = p.collection; gc.n++; gc.ms += (x.endTime - x.startTime) * 1000; if (x.type === 'full') gc.full++; w({ k: 'gc', type: x.type, ms: (x.endTime - x.startTime) * 1000 }); }
  else if (m.method === 'Memory.memoryPressure') { w({ k: 'pressure', ...p }); console.log(`${hm()} !! давление памяти: ${JSON.stringify(p)}`); }
  else if (m.method === 'Console.messageAdded') { const x = p.message; if (x.level === 'error' || x.level === 'warning') { w({ k: 'console', level: x.level, text: x.text, url: x.url, line: x.line }); console.log(`${hm()} !! ${x.level}: ${String(x.text).slice(0, 220)}`); } }
}
async function connect() {
  let pg = null;
  for (;;) { try { const L = await (await fetch('http://localhost:9222/json')).json(); pg = L.find((x) => (x.url || '').includes(want)); } catch (_) { /* мост не готов */ } if (pg) break; await new Promise((r) => setTimeout(r, 2000)); }
  console.log(`${hm()} подключение: ${pg.title} ${pg.url}`); w({ k: 'connect', url: pg.url });
  const ws = new WebSocket(pg.webSocketDebuggerUrl); let id = 1, target = null;
  const send = (method, params = {}) => { const msg = JSON.stringify({ id: id++, method, params }); ws.send(target ? JSON.stringify({ id: id++, method: 'Target.sendMessageToTarget', params: { targetId: target, message: msg } }) : msg); };
  const enable = () => { send('Console.enable'); send('Heap.enable'); send('Memory.enable'); send('Memory.startTracking'); send('CPUProfiler.startTracking'); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Target.targetCreated') { if (!m.params.targetInfo.isProvisional) { target = m.params.targetInfo.targetId; enable(); } return; }
    if (m.method === 'Target.didCommitProvisionalTarget') { target = m.params.newTargetId; console.log(`${hm()} -- страница перезагружена (новая цель ${target})`); w({ k: 'reload' }); peak = 0; enable(); return; }
    if (m.method === 'Target.targetDestroyed' && m.params.targetId === target) { console.log(`${hm()} !! страница закрыта или убита (пик был ${MB(peak)} МБ)`); w({ k: 'destroyed', peak }); return; }
    if (m.method === 'Target.dispatchMessageFromTarget') { onMsg(JSON.parse(m.params.message)); return; }
    onMsg(m);
  };
  ws.onopen = () => setTimeout(() => { if (!target) enable(); }, 1500);
  await new Promise((r) => { ws.onclose = r; ws.onerror = r; });
  console.log(`${hm()} !! соединение с инспектором закрыто (пик ${MB(peak)} МБ) - жду страницу снова`); w({ k: 'closed', peak }); peak = 0;
}
for (;;) await connect();
