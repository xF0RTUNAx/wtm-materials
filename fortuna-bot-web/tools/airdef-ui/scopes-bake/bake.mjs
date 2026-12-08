// Запекание экранов РЛС и СПО: открывает bake.html в безголовом Chrome и пишет картинки в games/airdef/ui/scopes/.
// deno run -A tools/airdef-ui/scopes-bake/bake.mjs [порт, 8935] [only: sam_s75,rwr,...] - нужен сервер статики из корня wtm-materials
import puppeteer from 'npm:puppeteer-core@22.15.0';
const port = Deno.args[0] || '8935', only = Deno.args[1] || '', dir = new URL('../../../games/airdef/ui/scopes/', import.meta.url).pathname;
await Deno.mkdir(dir, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000 });
try {
  const p = await b.newPage(); p.on('console', (m) => m.type() === 'error' && console.log('страница:', m.text()));
  await p.goto(`http://localhost:${port}/fortuna-bot-web/tools/airdef-ui/scopes-bake/bake.html${only ? '?only=' + only : ''}`);
  await p.waitForFunction('window.DONE || window.ERR', { timeout: 900000 });
  const err = await p.evaluate('window.ERR'); if (err) throw new Error(err);
  const out = await p.evaluate('window.OUT'); let tot = 0;
  for (const [k, v] of Object.entries(out)) { const bin = Uint8Array.from(atob(v.split(',')[1]), (c) => c.charCodeAt(0)); await Deno.writeFile(dir + k + '.webp', bin); tot += bin.length; console.log(k.padEnd(16), (bin.length / 1024).toFixed(1), 'КБ'); }
  console.log('всего', (tot / 1024).toFixed(0), 'КБ');
} finally { await b.close(); }
