// Плитка подвески набора 2+2+2 (Mark 2026-12-06: «у каждой подвески - крупные иконки юнитов этой подвески, подписаны снизу, в углу - тип подвески»).
// Общая для окна вылета (avia/sortie.js, avia.html) и меню «Авиа боя» (menu.js, airdef.html); стили .lot - в обеих страницах.
// Тип: прикрытие - «Перехват / Подавление ПВО / Смешанная»; штурмовка - по виду ударного оружия (крылатые > управляемые бомбы > ракеты > НАР > бомбы).
import { tr, trIf } from '../i18n.js?v=20261209d';
import { ico } from '../icons.js?v=20261209d';
import { AG } from '../arsenal.js?v=20261209d';
import { AV_AAM, avCount } from './avia-data.js?v=20261209d';
import { sortieLoad } from './strike-data.js?v=20261209d';

const TV = '?v=20261202x';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function loadType(role, v, ag) {
  if (role === 'cover') return v === 'sead' ? tr('Подавление ПВО') : v === 'mixed' ? tr('Смешанная') : tr('Перехват');
  const K = new Set(ag.map(([k]) => AG[k] && AG[k].kind));
  if (K.has('cruise')) return tr('Крылатые ракеты');
  if (K.size && [...K].every((k) => k === 'arm')) return tr('Подавление ПВО');
  if (K.has('lgb') || K.has('tvb') || K.has('gps')) return tr('Точный удар');
  if (K.has('agm') || K.has('arm')) return tr('Ракеты');
  if (K.has('rocket')) return K.has('bomb') ? tr('НАР и бомбы') : tr('НАР');
  return tr('Бомбы');
}
// оружие подвески крупно: ударное, у прикрытия ещё и ракеты «воздух-воздух» (у штурмовика они одинаковые во всех подвесках - на карточке борта)
export function loadUnits(plane, role, v, modern = false) {
  const L = sortieLoad(plane, role, v, modern), out = L.ag.map(([k, n]) => ({ img: `airdef/thumbs/wpn_${k}.webp${TV}`, name: trIf((AG[k] && (AG[k].short || AG[k].name)) || k), n }));
  if (role === 'cover') for (const [k, n] of avCount(L.aam)) out.push({ img: `airdef/thumbs/aam_${k}.webp${TV}`, name: trIf((AV_AAM[k] && (AV_AAM[k].short || AV_AAM[k].name)) || k), n });
  return { type: loadType(role, v, L.ag), units: out };
}
// attrs - data-атрибуты кнопки (выбор подвески у страницы свой)
export function loadTile(plane, role, v, { on = false, lock = false, attrs = '', modern = false } = {}) { /* lock - «Про»: оружие не куплено (замок, серые картинки) */
  const { type, units } = loadUnits(plane, role, v, modern);
  return `<button class="lot${on ? ' on' : ''}${lock ? ' lock' : ''}" ${attrs}><em>${lock ? ico('lock') : ''}${esc(type)}</em><span class="u">${units.map((u) => `<span><img src="${u.img}" alt="" onerror="this.style.visibility='hidden'"><i>${esc(u.name)} <u>×${u.n}</u></i></span>`).join('')}</span></button>`;
}
// стили плитки (вставляются страницей один раз): тёмная плашка ленты ангара, тип - золотом в левом верхнем углу, оружие - крупно с подписью снизу
export const LOT_CSS = `
.lot{position:relative;flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:5px 8px 5px;background:rgba(14,17,15,.88);border:1px solid #333d2c;color:#ece8dc;font-family:'Oswald',sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent;text-align:left}
.lot.on{border-color:#e8b04a;background:rgba(40,36,20,.94);box-shadow:inset 0 -3px 0 #e8b04a}
.lot>em{font:600 10.5px/1 'Oswald',sans-serif;font-style:normal;letter-spacing:.14em;text-transform:uppercase;color:#f3c96f;text-shadow:0 1px 2px #000;white-space:nowrap}
.lot .u{display:flex;gap:8px;align-items:flex-end}
.lot .u>span{display:flex;flex-direction:column;align-items:center;min-width:64px}
.lot .u img{width:78px;height:36px;object-fit:contain;filter:drop-shadow(0 1px 2px rgba(0,0,0,.7))}
.lot .u i{font:500 12px/1.1 'Oswald',sans-serif;font-style:normal;color:#e8e2cf;white-space:nowrap;margin-top:2px}
.lot .u u{font-weight:600;text-decoration:none;color:#f3c96f}
.lot.lock .u{filter:grayscale(1) brightness(.5)}.lot>em .ic{width:1em;height:1em;vertical-align:-.12em;margin-right:3px;fill:currentColor}
.lot:not(.on) .u img{filter:drop-shadow(0 1px 2px rgba(0,0,0,.7)) saturate(.7) brightness(.85)}
@media (max-height:500px),(max-width:1100px){
.lot{padding:3px 5px;gap:2px}.lot>em{font-size:8.5px;letter-spacing:.1em}.lot .u{gap:5px}.lot .u>span{min-width:46px}
.lot .u img{width:54px;height:25px}.lot .u i{font-size:9px}}`;
export function lotCss() { if (typeof document === 'undefined' || document.getElementById('lotCss')) return; const s = document.createElement('style'); s.id = 'lotCss'; s.textContent = LOT_CSS; document.head.appendChild(s); }
