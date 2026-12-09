// Лента справа: попадания и уничтожения в бою (Mark 2026-12-06: «во всех режимах - попадание юнита или его уничтожение - можно показывать
// 2 секунды сбоку, как это сейчас происходит с уничтожением самолётов»). Вид - как лента «Авиа боя» (avia/avia-ui.js feed, #avFeed):
// «кто [чем] кого», свои - синим, противник - красным, игрок - золотом. Строка держится 2 с и гаснет за 0,4 с; уничтожение - ярче и с
// крестиком, попадание - тусклее. Повторы по той же цели тем же оружием склеиваются (gap): попадание не чаще раза в gap, уничтожение
// заменяет строку попадания. Место - справа под верхними кнопками, ниже - пока не упрётся в кнопки и панели справа (сколько строк влезет).
// Онлайн основной игры сюда не пишет: там своя лента сбитий на холсте (online.js extraHud).
import { ico } from './icons.js?v=20261209c';

const LIFE = 2, FADE = 0.4, MAXN = 6;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// f: { a - кто, at - его команда (0 свои, 1 противник), am - это игрок (золотом), w - чем (короткое имя), v - кого, vt, vm, kind: 'hit' | 'kill',
//   key - склейка повторов, gap - с, не чаще (по key) }
export function createSideFeed({ touch = false } = {}) {
  const el = document.createElement('div'); el.id = 'sdFeed'; document.body.appendChild(el);
  let rows = [], t = 0, max = MAXN, placeAt = -1, shown = false;
  const last = new Map(); // key → { t, row } - когда было и какая строка ещё на экране
  const nm = (s, team, me) => (s ? `<b class="t${me ? 'm' : team ? 1 : 0}">${esc(s)}</b>` : '');
  function draw(r, f) {
    r.el.className = 'sf ' + f.kind + ' s' + (f.at ? 1 : 0);
    r.el.innerHTML = `${nm(f.a, f.at, f.am)}${f.w ? `<i>${esc(f.w)}</i>` : f.a ? '<s></s>' : ''}${nm(f.v, f.vt, f.vm)}${f.kind === 'kill' ? ico('close') : ''}`;
  }
  function push(f) {
    if (!f || !f.v) return;
    const k = f.key, q = k ? last.get(k) : null;
    if (q && t - q.t < (f.gap ?? 1)) { // повтор: уничтожение заменяет висящее попадание, остальное - не чаще gap
      if (f.kind !== 'kill' || q.kind === 'kill') return;
      if (q.row && rows.includes(q.row)) { draw(q.row, f); q.row.t = t; q.row.a = -1; q.kind = 'kill'; q.t = t; return; }
    } else if (q && q.kind === f.kind && q.row && rows.includes(q.row)) { q.row.t = q.t = t; q.row.a = -1; return; } // та же строка ещё видна - продлить, не повторять
    const r = { el: document.createElement('div'), t, a: -1 }; draw(r, f);
    el.appendChild(r.el); rows.push(r); while (rows.length > max) rows.shift().el.remove();
    if (k) { last.set(k, { t, row: r, kind: f.kind }); if (last.size > 300) last.delete(last.keys().next().value); }
  }
  const rectOf = (id) => { const e = document.getElementById(id), r = e && e.getBoundingClientRect(); return r && r.width > 0 && r.height > 0 ? r : null; };
  // место: верх - под кнопками справа сверху; панель справа (оборона, урок, окно «ТВ») - лента слева от неё, если хватает места, иначе под ней;
  // низ - над первой кнопкой или прибором в этой полосе. Строк - сколько влезает (не больше 6)
  function place() {
    const W = innerWidth, H = innerHeight, pr = rectOf('pause'), line = touch ? 17 : 20;
    let xr = W - (pr ? Math.round(W - pr.right) : 10), maxW = Math.round(Math.min(touch ? 250 : 330, W * 0.36)), top = 0;
    for (const id of ['pause', 'mute', 'exit', 'lsnBtn', 'plBtn']) { const r = rectOf(id); if (r && r.left > W * 0.5) top = Math.max(top, r.bottom); }
    top += 6;
    for (const id of ['dside', 'opBtns', 'lsnPanel', 'plPanel', 'podBox']) { // слева от панели (столбец кнопок оператора - тоже) - если там не уже 140 px и под ней мало места (или слева почти полная ширина)
      const r = rectOf(id); if (!r || r.right < xr - maxW || r.left > xr || r.bottom < top || r.top > top + line * 3) continue;
      const side = Math.round(r.left - 8 - W * 0.32), under = Math.floor((H - 14 - r.bottom) / line);
      if (side >= 140 && (under < 3 || side >= maxW * 0.8)) { xr = Math.round(r.left - 8); maxW = Math.min(maxW, side); } else top = Math.max(top, r.bottom + 6);
    }
    for (const id of ['dtop', 'opInfo']) { const r = rectOf(id); if (r && r.right > xr - maxW && r.left < xr && r.bottom > top && r.top < top + line) top = r.bottom + 6; } // табло обороны и надпись оператора слева сверху
    let bottom = H - 8;
    for (const e of document.querySelectorAll ? document.querySelectorAll('#touch .tb, #tMoreRow .tb, #opBtns .tb, #rwr, #ppi, #wBar, #dshelf, #rwrAck, #podBox') : []) { // без querySelectorAll - стенд ui-test.js
      const r = e.getBoundingClientRect(); if (r.width > 0 && r.bottom > top && r.right > xr - maxW && r.left < xr) bottom = Math.min(bottom, r.top - 6);
    }
    max = Math.max(0, Math.min(MAXN, Math.floor((bottom - top) / line)));
    el.style.top = Math.round(top) + 'px'; el.style.right = Math.round(W - xr) + 'px'; el.style.maxWidth = maxW + 'px';
    while (rows.length > max) rows.shift().el.remove();
  }
  // dt - время боя (на паузе 0: строки не уходят); on - показывать (бой идёт, не пауза, не итоги, не онлайн)
  function tick(dt, on) {
    if (on !== shown) { shown = on; el.style.display = on ? '' : 'none'; if (on) placeAt = -1; }
    t += dt;
    if (rows.some((r) => t - r.t > LIFE + FADE)) rows = rows.filter((r) => (t - r.t > LIFE + FADE ? (r.el.remove(), false) : true)); // продлённая строка может стоять выше старших
    if (!on) return;
    for (const r of rows) { const a = Math.round(Math.min(1, (LIFE + FADE - (t - r.t)) / FADE) * 20) / 20; if (r.a !== a) { r.a = a; r.el.style.opacity = String(a); } }
    const now = performance.now(); if (now - placeAt > 500) { placeAt = now; place(); }
  }
  function clear() { for (const r of rows) r.el.remove(); rows = []; last.clear(); }
  return { push, tick, clear, el };
}
