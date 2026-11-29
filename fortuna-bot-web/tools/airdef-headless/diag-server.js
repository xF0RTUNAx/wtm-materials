// Приёмник диагностики телефона (games/airdef/diag.js): игра с ?diag=<ip этого Мака>:8936 шлёт раз в секунду снимок.
// deno run -A tools/airdef-headless/diag-server.js [порт=8936] [файл=diag-<дата>.jsonl] - пишет каждую строку в файл, в консоль - коротко:
// время, сессия, экран, кадры/с, текстуры/буферы на видеокарте, события. Новая сессия после обрыва - отметка «СЕССИЯ … (прошлая оборвалась на …)».
const port = +(Deno.args[0] || 8936), file = Deno.args[1] || `diag-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jsonl`;
const out = await Deno.open(file, { create: true, append: true }); const enc = new TextEncoder();
const last = new Map(); let cur = '';
const hd = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const hm = () => new Date().toTimeString().slice(0, 8);
Deno.serve({ port, hostname: '0.0.0.0', onListen: () => console.log(`диагностика: :${port} → ${file}`) }, async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: hd });
  if (req.method !== 'POST') return new Response('ok', { headers: hd });
  let o; try { o = JSON.parse(await req.text()); } catch (_) { return new Response('bad', { status: 400, headers: hd }); }
  o.rx = Date.now(); await out.write(enc.encode(JSON.stringify(o) + '\n'));
  if (o.sid !== cur) { const p = last.get(cur); console.log(`\n${hm()} СЕССИЯ ${o.sid}${p ? ` (прошлая ${cur} оборвалась: ${p.scr || '?'}, t ${Math.round(p.t / 1000)} с, текстуры ${p.gpuTexMB}+${p.gpuCtexMB} МБ, буферы ${p.gpuBufMB} МБ)` : ''}`); cur = o.sid; }
  last.set(o.sid, o);
  if (o.k === 'boot') console.log(`${hm()} старт: ${o.ua.slice(0, 90)} dpr ${o.dpr} ${o.w}×${o.h} ${o.url}`);
  else {
    const e = (o.ev || []).map((x) => `${x.k}${x.d ? ':' + String(x.d).slice(0, 120) : ''}`).join(' | ');
    console.log(`${hm()} ${String(Math.round(o.t / 1000)).padStart(4)}с ${String(o.scr).padEnd(14)} ${String(o.fps).padStart(3)}к/с  тек ${o.gpuTexMB}+сж ${o.gpuCtexMB} буф ${o.gpuBufMB} МБ  geo ${o.geo} tx ${o.tx} prog ${o.prog} dc ${o.calls}${o.big && o.big.length ? '  крупные: ' + o.big.join(',') : ''}${e ? '  !! ' + e : ''}`);
  }
  return new Response('ok', { headers: hd });
});
