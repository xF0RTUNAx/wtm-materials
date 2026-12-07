// Окно вылета набора 2+2+2 («Прикрытие + Штурмовка + ПВО», AVIA_DESIGN.md раздел 2; макет v2 одобрен Mark 2026-12-06: «Да, встраивай»).
// Перед первым вылетом и после потери: внизу - карточки бортов как лента ангара (по ролям), над выбранной - подвески; сверху - таймер
// и силуэты вылетов; справа - плашка «НА ПОЛОСУ». Состояния - картинкой: «ВЫЛЕТАЛ», замок и полоски штурмовиков, лампа и боезапас ЗРК.
// Данные - combat.sortieInfo(), выбор - combat.sortiePick(role, i, v), вылет - combat.sortieGo(). Иконки - icons.js (game-icons.net, CC BY 3.0).
import { ico } from '../icons.js?v=20261206b';
import { tr, trIf } from '../i18n.js?v=20261206b';
import { SAM } from '../arsenal.js?v=20261206b';
import { avAnyPlane, avPlaneAr, avCount, AV_RANK_NAME } from './avia-data.js?v=20261206b';
import { COVER_KINDS, strikeLoads, sortieLoad } from './strike-data.js?v=20261206b';
import { loadTile, lotCss } from './lo-tile.js?v=20261206b';

const TV = '?v=20261202x';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createSortieUI({ combat, modern = false, onMap = null }) {
  lotCss(); const el = document.createElement('div'); el.id = 'sortie'; el.hidden = true; document.body.appendChild(el);
  let sig = '', timer = 0;
  const ROLE = { cover: tr('Прикрытие'), strike: tr('Штурмовка'), sam: tr('ПВО') }, RICO = { cover: 'jet', strike: 'capBomb', sam: 'samLauncher' };
  const wpns = (k, role, v) => { const L = sortieLoad(k, role, v, modern), out = [];
    for (const [a, n] of L.ag) out.push([`airdef/thumbs/wpn_${a}.webp${TV}`, n]);
    for (const [a, n] of avCount(L.aam)) out.push([`airdef/thumbs/aam_${a}.webp${TV}`, n]);
    return out.slice(0, 3); };
  const card = (I, role, i) => {
    const [k, v] = I.set[role][i], flown = I.flown.includes(role + i), on = I.cur && I.cur.role === role && I.cur.i === i && !flown;
    const lock = !flown && role === 'strike' && I.strikeAir >= I.strikeMax, p = avAnyPlane(k) || {};
    const cls = flown ? ' flown' : lock ? ' lock' : on ? ' on' : '';
    return `<button class="c2${cls}" data-r="${role}" data-i="${i}"><b>${lock ? ico('lock') : ''}${esc(trIf(p.name || k))}</b><span class="ar">${AV_RANK_NAME[avPlaneAr(k)] || ''}</span>`
      + `<img src="airdef/thumbs/air_${k}.webp${TV}" alt="" onerror="this.style.visibility='hidden'">`
      + `<div class="w">${wpns(k, role, v).map(([u, n]) => `<span><img src="${u}" alt="" onerror="this.style.visibility='hidden'"><u>${n}</u></span>`).join('')}</div>`
      + `${flown ? `<span class="stamp">${tr('ВЫЛЕТАЛ')}</span>` : ''}</button>`;
  };
  const samCard = (s) => {
    const nm = esc(trIf((SAM[s.key] && (SAM[s.key].short || SAM[s.key].name)) || s.key)), live = s.state === 'on' || s.state === 'empty';
    const n = s.state === 'on' || s.state === 'empty' ? `${s.ammo}/${s.max}<i>+${s.res || 0}</i>` : s.state === 'move' ? tr('марш') : s.state === 'res' ? tr('резерв') : '';
    return `<div class="c2 sam${s.state === 'res' ? ' res' : s.state === 'dead' ? ' flown' : s.state === 'empty' ? ' empty' : ''}"><b>${live ? '<span class="lamp"></span>' : ''}${nm}</b>`
      + `<img src="airdef/thumbs/pvo_${s.key}.webp${TV}" alt="" onerror="this.style.visibility='hidden'">${n ? `<span class="n">${n}</span>` : ''}`
      + `${s.state === 'dead' ? `<span class="stamp">${tr('ПОТЕРЯН')}</span>` : ''}${live || s.state === 'move' ? `<span class="mapb" data-map="1">${ico('map')}</span>` : ''}</div>`;
  };
  // подвески выбранного борта - крупные плитки (lo-tile.js): прикрытие - три вида, штурмовка - все ударные подвески самолёта
  const tiles = (I) => {
    const c = I.cur; if (!c || I.flown.includes(c.role + c.i)) return '';
    const [k, v] = I.set[c.role][c.i], vs = c.role === 'cover' ? COVER_KINDS : strikeLoads(k).map((_, j) => j);
    return vs.length > 1 ? `<div class="los">${vs.map((q) => { const ok = I.loOk(c.role, c.i, q); return loadTile(k, c.role, q, { on: q === v, lock: !ok, attrs: ok ? `data-lo="${q}"` : '', modern }); }).join('')}</div>` : '';
  };
  const bars = (I) => `<u>${Array.from({ length: I.strikeMax }, (_, i) => `<i class="${i < I.strikeAir ? '' : 'off'}"></i>`).join('')}</u>`;
  const clock = (w) => `${Math.floor(w / 60)}:${String(w % 60).padStart(2, '0')}`;

  function render() {
    const I = combat.sortieInfo();
    if (!I || !I.open || combat.over) { if (!el.hidden) { el.hidden = true; sig = ''; document.body.classList.remove('sortieOn'); } return; }
    const w = Math.ceil(I.wait), can = I.go();
    const s = JSON.stringify([I.set, I.flown, I.cur, w, I.strikeAir, I.strikeMax, I.left, I.sams, can]);
    if (s === sig) return; sig = s;
    const used = I.total - I.left;
    el.innerHTML = `<div class="shade"></div>
      <div class="clock">${w > 0 ? `<small>${tr('вылет через')}</small><b>${clock(w)}</b>` : ''}<div class="sorties">${Array.from({ length: I.total }, (_, i) => ico('jet', i < used ? 'off' : '')).join('')}</div></div>
      <div class="dock">${tiles(I)}<div class="row">
        ${['cover', 'strike'].map((r) => `<div class="grp"><div class="tab">${ico(RICO[r])}${ROLE[r]}${r === 'strike' ? bars(I) : ''}</div><div class="cards">${I.set[r].map((_, i) => card(I, r, i)).join('')}</div></div>`).join('')}
        <div class="grp"><div class="tab">${ico(RICO.sam)}${ROLE.sam}</div><div class="cards">${I.sams.map(samCard).join('')}</div></div>
      </div></div>
      <button class="go${can ? '' : ' off'}">${tr('НА ПОЛОСУ')}</button>`;
    el.hidden = false; document.body.classList.add('sortieOn'); /* телефон: панель оружия сверху слева прячется, пока выбор (avia.html) */
  }
  el.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-map],[data-lo],[data-r],.go'); if (!t) return; e.preventDefault();
    if (t.dataset.map) { if (onMap) onMap(); return; }
    const I = combat.sortieInfo(); if (!I) return;
    if (t.classList.contains('go')) combat.sortieGo();
    else if (t.dataset.lo !== undefined && I.cur) combat.sortiePick(I.cur.role, I.cur.i, I.cur.role === 'strike' ? +t.dataset.lo : t.dataset.lo);
    else if (t.dataset.r) combat.sortiePick(t.dataset.r, +t.dataset.i);
    sig = ''; render();
  });
  const tick = () => { render(); timer = setTimeout(tick, 250); }; tick();
  return { render, destroy() { clearTimeout(timer); el.remove(); } };
}
