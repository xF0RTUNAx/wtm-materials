// «Авиа бой»: экраны итогов в стиле основной игры (Mark 2026-12-02: «результаты боя должны быть задизайнены в похожем стиле, как и другие режимы»).
// Разметка, классы и анимации - как в airdef/endscr.js («Разбор вылета» - одиночный бой, «Табло команд» - онлайн); сам endscr.js завязан на main.js
// (C.endFreeze, C.blog, рейтинг сезона), поэтому здесь свой короткий вариант, стили - games/avia.html (блок «итоги боя», #endScr).
//   endView.single(info) - одиночный бой: info = { why, score, kills, deaths, sorties, sortiesMax } (avia-ui.js over); null - скрыть
//   endView.online(m, { myId, team, keep }) - итоги онлайн-боя: m - сообщение сервера 'end' (win, why, score, players); keep - награда уже пришла (не стирать)
//   награда (опыт и серебро) приходит событием document 'avia-reward' ({ xp, silver, prem }) из avia-progress.js; место для строк награды и рейтинга - #endNote
import { tr, trIf, LOCALE } from '../i18n.js?v=20261208a';
import { ico } from '../icons.js?v=20261208a';
import { AV_PLANE } from './avia-data.js?v=20261208a';

const $ = (id) => document.getElementById(id);
const fmt = (v) => Math.round(v).toLocaleString(LOCALE);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const RM = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const numParts = (v) => { const s = String(v).replace(/[\s ]/g, ''), m = /^(\d+)(\D.*)?$/.exec(s); return m ? [+m[1], m[2] || ''] : null; };
const DELAY = 700; // дать доиграть взрыву потерянной машины

let gen = 0, timers = [], anims = [], kind = '', on = false, reward = null;
const view = () => $('endView'), root = () => $('endScr');
const later = (ms, f) => { const g = gen; timers.push(setTimeout(() => { if (g === gen) f(); }, RM() ? 0 : ms)); };
const anim = (el, kf, o) => { if (RM() || !el || !el.animate) return null; const a = el.animate(kf, { fill: 'both', easing: 'cubic-bezier(.2,.8,.2,1)', ...o }); anims.push(a); return a; };
// набор числа за ms (таймером: «Вылет» в основной игре так же)
function count(el, to, ms, pre = '', post = '') {
  if (!el) return; const g = gen;
  if (RM() || ms <= 0) { el.textContent = pre + fmt(to) + post; return; }
  const t0 = performance.now(); const step = () => { if (g !== gen) return; const k = Math.min(1, (performance.now() - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = pre + fmt(to * e) + post; if (k < 1) timers.push(setTimeout(step, 33)); }; step();
}
const all = (sel) => Array.from(view().querySelectorAll(sel));
const q = (sel) => view().querySelector(sel);

function reset(keepReward = false) {
  gen++; timers.forEach(clearTimeout); timers = []; anims.forEach((a) => { try { a.cancel(); } catch (_) { /* уже */ } }); anims = [];
  kind = ''; on = false; if (!keepReward) reward = null;
  document.body.classList.remove('endCine', 'endOn'); const r = root(); if (r) r.classList.remove('on', 'cine', 'ol', 'win', 'lose', 'neu');
}
// показать экран: html - содержимое #endView, play - анимации после появления
function open(k, win, html, play) {
  const r = root(), v = view(); if (!r || !v) return;
  kind = k; r.classList.add(k, win === true ? 'win' : win === false ? 'lose' : 'neu'); v.innerHTML = html;
  const nt = $('endNote');
  if (nt && typeof MutationObserver === 'function') { // место награды и рейтинга: плашка онлайна видна, когда в ней есть что показать
    const upd = () => { const p = nt.closest ? nt.closest('.rate') : null; if (p) p.classList.toggle('has', nt.textContent.trim() !== '' || !!reward); };
    new MutationObserver(upd).observe(nt, { childList: true, subtree: true, characterData: true }); upd();
  }
  const g = gen;
  setTimeout(() => {
    if (g !== gen) return; // за это время начали новый бой, вышли или пришли итоги онлайна
    r.classList.add('on'); document.body.classList.add('endOn'); if (k === 'cine') document.body.classList.add('endCine'); on = true;
    play(); paintReward();
  }, DELAY);
}

// ═════════════ награда: опыт и серебро ═════════════
function paintReward() {
  const d = reward; if (!d || !d.xp || !on) return;
  const w = kind === 'cine' ? q('.rwd') : q('.rw'); if (!w || w.dataset.done) return; w.dataset.done = '1';
  w.innerHTML = `<span class="xp">${ico('xp')}<b data-c="xp">0</b></span><span>${ico('silver')}<b data-c="sv">0</b></span>`; w.classList.add('on');
  const pr = Math.round(+d.prem || 0);
  if (pr > 0) w.insertAdjacentHTML(kind === 'cine' ? 'beforeend' : 'afterend', `<span class="pnot">${tr('премиум: +{0} серебра, +{1} опыта', [fmt(pr), fmt(pr)])}</span>`);
  const nt = $('endNote'), p = nt && nt.closest ? nt.closest('.rate') : null; if (p) p.classList.add('has');
  if (kind === 'cine') anim(w, [{ opacity: 0, transform: 'translateY(-1vmin)' }, { opacity: 1, transform: 'none' }], { duration: 300 });
  count(w.querySelector('[data-c="xp"]'), d.xp, 1200, '+'); count(w.querySelector('[data-c="sv"]'), d.silver || 0, 1200, '+');
}
if (typeof document !== 'undefined') document.addEventListener('avia-reward', (e) => { reward = e.detail || null; paintReward(); });

// ═════════════ «Разбор»: одиночный бой ═════════════
function single(info) {
  if (!info) { hide(); return; }
  if (kind === 'ol') return; // онлайн: таблицу сторон уже показал netui.js, это общий вызов over из combat.js
  reset();
  const why = String(info.why || ''), plates = [[info.score, tr('очки')], [info.kills, tr('сбито')], [info.deaths, tr('потеряно')]];
  if (info.sortiesMax) plates.push([`${Math.max(0, info.sorties | 0)}/${info.sortiesMax}`, tr('вылетов осталось')]);
  const pl = plates.map(([v, l]) => { const np = numParts(v); return `<div class="plate"><b${np ? ` data-n="${np[0]}" data-post="${esc(np[1])}"` : ''}>${esc(v)}</b><span>${esc(l)}</span></div>`; }).join('');
  open('cine', null, `<div class="bar t"></div><div class="bar b"></div><div class="rwd"></div>
    <div class="band">${tr('Бой окончен')}</div>
    <div class="sub"><div class="why">${esc(why.charAt(0).toUpperCase() + why.slice(1))}</div><div class="nt" id="endNote"></div></div>
    <div class="plates">${pl}</div>`, () => {
    anim(q('.bar.t'), [{ transform: 'translateY(-100%)' }, { transform: 'none' }], { duration: 500, delay: 100 });
    anim(q('.bar.b'), [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 500, delay: 100 });
    anim(q('.band'), [{ clipPath: 'polygon(0 0, 0 0, 0 100%, 0 100%)' }, { clipPath: 'polygon(0 0, 100% 0, 95% 100%, 0 100%)' }], { duration: 420, delay: 600, easing: 'cubic-bezier(.7,0,.2,1)' });
    anim(q('.sub'), [{ opacity: 0, transform: 'translateX(-2vmin)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 950 });
    all('.plate').forEach((p, i) => {
      anim(p, [{ opacity: 0, transform: 'translateX(3vmin)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 1100 + i * 140 });
      const b = p.querySelector('b'); if (b && b.dataset && b.dataset.n != null) later(1100 + i * 140, () => count(b, +b.dataset.n, 1200, '', b.dataset.post || ''));
    });
    anim($('endBtns'), [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 1500 });
  });
}

// ═════════════ «Табло команд»: онлайн ═════════════
function online(m, { myId = 0, team = 0, keep = false } = {}) {
  const keepNote = keep && $('endNote') ? $('endNote').innerHTML : '';
  reset(keep);
  const sc = m.score || [0, 0], win = m.win < 0 ? null : m.win === team, res = m.win < 0 ? tr('Ничья') : win ? tr('Победа') : tr('Поражение');
  const why = m.whyText || (m.why === 'wipe' ? tr('у стороны кончились вылеты') : tr('время вышло')), tot = (sc[0] + sc[1]) || 1;
  // наземная война (бой с ботами, Mark 2026-12-06: «нормальную боевую свободку»): по стороне - объекты базы целы / всего, ЗРК потеряно
  const gr = (t) => { const g = m.ground && m.ground[t]; return g ? `<div class="gnd">${ico('target')}<b class="num">${g.left}/${g.all}</b><span>${tr('объекты целы')}</span>${ico('close')}<b class="num">${g.sam}</b><span>${tr('потеряно ЗРК')}</span></div>` : ''; };
  const nm = (p) => (p.bot ? `<span class="bot">${tr('бот')}</span> ${esc(trIf(String(p.name).replace(/^Бот /, '')))}` : esc(p.name));
  const row = (p) => `<div class="pr${p.id === myId ? ' me' : ''}"><b>${nm(p)}</b><span>${esc(trIf((AV_PLANE[p.plane] || {}).name || p.planeName || ''))}</span><span class="num">${p.k}</span><span class="num">${p.d}</span><span class="num">${fmt(p.score)}</span></div>`;
  const side = (t) => `<div class="team ${t ? 'w' : 'e'}" data-team="${t}"><h4><span>${t ? tr('Запад') : tr('Восток')}</span><i>${tr('победа')}</i></h4>${gr(t)}
    <div class="pr hd"><span></span><span>${tr('Самолёт')}</span><span>${tr('сбито')}</span><span>${tr('потеряно')}</span><span>${tr('очки')}</span></div>${m.players.filter((p) => p.team === t).sort((a, b) => b.score - a.score).map(row).join('')}</div>`;
  open('ol', win, `<div class="verdict">${res}</div><div class="vwhy">${esc(why)}</div>
    <div class="vs"><span class="val l num" data-k="s0">0</span><i class="e" style="width:${(100 * sc[0] / tot).toFixed(1)}%"></i><i class="w" style="width:${(100 * sc[1] / tot).toFixed(1)}%"></i><span class="val r num" data-k="s1">0</span></div>
    <div class="teams">${side(0)}${side(1)}</div>
    <div class="rate"><span class="rw"></span><span class="txt" id="endNote">${keepNote}</span></div>`, () => {
    anim(q('.verdict'), [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: 100 });
    anim(q('.vwhy'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 400 });
    anim(q('.vs i.e'), [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 1000, delay: 500 }); anim(q('.vs i.w'), [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 1000, delay: 500 });
    later(500, () => { count(q('[data-k="s0"]'), sc[0], 1000); count(q('[data-k="s1"]'), sc[1], 1000); });
    later(1500, () => { const t = m.win >= 0 && q(`[data-team="${m.win}"]`); if (t) t.classList.add('won'); });
    all('.pr:not(.hd)').forEach((r, i) => anim(r, [{ opacity: 0, transform: 'translateX(-3vmin)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 900 + (i % 4) * 100 }));
    anim(q('.rate'), [{ opacity: 0, transform: 'translateY(2vmin)' }, { opacity: 1, transform: 'none' }], { duration: 350, delay: 1500 });
    anim($('endBtns'), [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 600 });
  });
}

function hide() { reset(); const v = view(); if (v) v.innerHTML = ''; }

export const endView = { single, online, hide, get kind() { return kind; } };
