// Экран «Исследования» (AIRDEF_PROGRESSION.md §7, §11; макет tools/airdef-ui/progress-mock.html, вариант 1 - досье справа):
// ветки сверху, стороны слева (нейтрально), колонки - ранги I-IV, линии - от предыдущей единицы к следующей, карточка -
// модель, название, ранг, цена; строка паритета над колонкой. Тап - досье: игровые ТТХ, аналог другой стороны,
// «Исследовать» / «Сделать целью» / «Купить». Тратит сервер (progress-net.js → airdef-progress).
import { NODE, BRANCHES, SIDES, SIDE_NAME, RANKS, RANK_NAME, nodesOf, owned, researched, rankOpen, rankBlock, ranksOf, canBuy, canResearch, cardStats, pairOf, unitType, treeLayout, ranked } from './progress.js?v=20261209d';
import { SAM, AG, LOADOUTS } from './arsenal.js?v=20261209d';
import { AV_AAM, AV_PLANE, AV_RANK_NAME, avCount, avLoadOf } from './avia/avia-data.js?v=20261209d';
import { ico, capsHtml } from './icons.js?v=20261209d';
import { XP, SV, trMsg } from './progress-net.js?v=20261209d';
import { tr, trIf, LANG, XL, LOCALE, numLoc, L10N } from './i18n.js?v=20261209d';

// сцены категорий (рендеры сборщика, Mark 2026-11-04): файл ветка_сторона.jpg, у «Авиации» ещё вертолёты
const BG_SCENE = {}; for (const k of ['air.east', 'air.west', 'air.heli', 'wpn.east', 'wpn.west', 'pvo.east', 'pvo.west', 'strike.east', 'strike.west']) BG_SCENE[k] = `airdef/ui/research/${k.replace('.', '_')}.jpg`;
BG_SCENE['avia.east'] = BG_SCENE['air.east']; BG_SCENE['avia.west'] = BG_SCENE['air.west']; // «Авиа бой» - сцены «Авиации» (своих пока нет)

const CSS = `
#research { position: fixed; inset: 0; z-index: 40; display: none; background: #10140f; color: #e9e6dc; font: 13px 'Golos Text', -apple-system, sans-serif; overflow: hidden;
  --rt: calc(var(--sa-t, 0px) + var(--tg-t, 0px)); --hh: 58px; --cw: 184px; --ch: 82px; --gx: 26px; --gy: 14px; --line: #39422f; --line2: #2c3426; --ac: #e8b04a; --ac2: #f3c96f; --dim: #b3baa5; --dim2: #8f9884; --ok: #86c06c; --xp: #9fd3ff; }
#research.on { display: block; }
#research .ldh { display: block; font: 500 11px 'Golos Text'; color: var(--dim2); text-transform: uppercase; letter-spacing: .06em; margin-bottom: 6px; }
#research .lds { display: flex; flex-wrap: wrap; gap: 6px; } #research .ld { display: inline-flex; gap: 2px; padding: 3px 5px; background: rgba(233,230,220,.07); border: 1px solid rgba(233,230,220,.12); border-radius: 4px; }
#research .wi { position: relative; display: inline-flex; width: 52px; height: 30px; } #research .wi img { width: 100%; height: 100%; object-fit: contain; }
#research .wi i { position: absolute; right: 1px; bottom: 0; font: 600 10px 'JetBrains Mono', monospace; font-style: normal; color: #e9e6dc; text-shadow: 0 0 3px #000, 0 0 2px #000; }
#research .wi.off img { filter: grayscale(1) brightness(.55); opacity: .8; } #research .wi.off i { color: var(--dim2); } /* ракета «Авиа боя» ещё не куплена - приглушена, как закрытое оружие */
#research .ldh.av { margin-top: 12px; } #research .lds.av { flex-direction: column; gap: 4px; } #research .avr { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; } #research .avr em { flex: none; width: 78px; font: 500 11px 'Golos Text'; font-style: normal; color: var(--dim2); }
#research .ic { width: 1.15em; height: 1.15em; vertical-align: -0.17em; flex: none; }
#research .rbg { position: absolute; left: -3%; right: -3%; top: -6%; bottom: -6%; background: center / cover no-repeat; opacity: 0; transition: opacity .8s ease; will-change: transform; } #research .rbg.on { opacity: 1; } #research .rui { position: absolute; inset: 0; } /* запас сверх экрана - на сдвиг фона при прокрутке */
@media (max-height: 460px) { #research .rbg { top: -12%; bottom: -12%; } }
#research .top { position: absolute; left: 0; right: 0; top: var(--rt); height: var(--hh); display: flex; align-items: center; gap: 14px; padding: 0 18px; padding-left: max(18px, var(--sa-l, 0px)); background: linear-gradient(#0b0e0a, rgba(11,14,10,.86)); z-index: 5; }
#research::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: var(--rt); background: #0b0e0a; z-index: 5; }
#research .back { font: 500 22px 'Oswald'; color: #e9e6dc; border: 0; background: none; width: 34px; cursor: pointer; }
#research .top h1 { margin: 0; font: 500 19px 'Oswald'; letter-spacing: .02em; }
#research .btabs { display: flex; margin-left: 10px; } #research .btabs button { border: 1px solid transparent; background: none; color: var(--dim); padding: 7px 13px; font: 500 14px 'Golos Text'; cursor: pointer; }
#research .btabs button.on { color: #e9e6dc; border-color: #e9e6dc; } #research .btabs button i { font-style: normal; color: var(--dim2); font: 600 10.5px 'JetBrains Mono', monospace; margin-left: 5px; }
#research .cur { display: flex; gap: 18px; margin-left: auto; font: 600 16px 'JetBrains Mono', monospace; padding-right: var(--sa-r, 0px); } #research .cur span { display: flex; align-items: center; gap: 6px; } #research .cur .xp { color: var(--xp); }
#research .sides { position: absolute; left: 0; top: calc(var(--rt) + var(--hh)); bottom: 0; width: calc(122px + var(--sa-l, 0px)); /* вырез экрана слева - сверх ширины, а не за счёт подложки кнопок (Mark 2026-11-03: на телефоне «Восток» вылезал за подложку) */ padding: 22px 0 0 14px; padding-left: max(14px, var(--sa-l, 0px)); display: flex; flex-direction: column; gap: 10px; z-index: 4; }
#research .sides button { border: 0; background: rgba(16,20,15,.88); color: var(--dim); height: 74px; text-align: left; padding: 0 12px; font: 500 15px 'Oswald'; border-left: 3px solid transparent; cursor: pointer; }
#research .sides button small { display: block; font: 500 11px 'Golos Text'; color: var(--dim2); margin-top: 3px; } #research .sides button.on { background: rgba(233,230,220,.12); color: #e9e6dc; border-left-color: #e9e6dc; }
#research .note { position: absolute; left: 18px; bottom: 14px; width: 114px; font-size: 11px; color: var(--dim); line-height: 1.35; z-index: 4; text-shadow: 0 1px 3px #000; }
#research .note b { color: var(--ac2); font-weight: 600; }
#research .wrap { position: absolute; left: calc(128px + var(--sa-l, 0px)); top: calc(var(--rt) + var(--hh)); right: 290px; bottom: 0; overflow: auto; -webkit-overflow-scrolling: touch; }
#research .tree { position: relative; padding: 0 30px 40px 6px; }
#research .ranks { position: sticky; top: 0; z-index: 3; display: flex; gap: var(--gx); padding: 12px 0 10px 18px; background: linear-gradient(rgba(16,20,15,.95) 70%, rgba(16,20,15,0)); }
#research .rh { width: var(--cw); flex: none; } #research .rh b { font: 500 17px 'Oswald'; } #research .rh span { color: var(--dim); font-size: 12px; margin-left: 6px; }
#research .rh .par { font-size: 11.5px; color: var(--dim); margin-top: 2px; } #research .rh .par b { font: 600 11.5px 'Golos Text'; color: var(--ac2); } #research .rh .par.okk { color: var(--ok); }
#research svg.links { position: absolute; left: 0; top: 0; pointer-events: none; overflow: visible; } #research svg.links path { fill: none; stroke: #8d9585; stroke-width: 2; } #research svg.links path.lock { stroke: #69725f; }
#research .shade { position: absolute; top: 0; bottom: 0; background: repeating-linear-gradient(135deg, rgba(0,0,0,.18) 0 12px, rgba(0,0,0,.08) 12px 24px); pointer-events: none; }
#research .card { position: absolute; border-radius: 0; padding: 0; box-shadow: none; max-height: none; animation: none; width: var(--cw); height: var(--ch); background: linear-gradient(160deg, #39403a 0, #22271f 55%, #151a12 100%); border: 1px solid #0a0c09; cursor: pointer; overflow: hidden; }
#research .card img { position: absolute; left: -6px; top: 6px; width: 74%; height: 92%; object-fit: contain; object-position: left center; }
#research .card .nm { position: absolute; right: 7px; top: 4px; font: 500 13.5px 'Oswald'; text-shadow: 0 1px 3px #000; max-width: 62%; text-align: right; }
#research .card .caps.mini { position: absolute; right: 6px; top: 22px; gap: 2px; } #research .card .caps.mini > span { width: 16px; height: 16px; } #research .card .caps.mini .ic { width: 12px; height: 12px; }
#research .card .rk { position: absolute; right: 7px; bottom: 2px; font: 500 18px 'Oswald'; color: #d9d6cb; text-shadow: 0 1px 3px #000; }
#research .card .pr { position: absolute; left: 6px; bottom: 5px; display: flex; align-items: center; gap: 5px; font: 600 13.5px 'JetBrains Mono', monospace; text-shadow: 0 1px 3px #000; padding: 1px 6px 1px 3px; background: rgba(10,12,9,.62); }
#research .card .pr.xp { color: var(--xp); } #research .card .pr.sv { color: #eceae2; } #research .card .pr.no { color: var(--dim2); }
#research .card .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(0,0,0,.4); } #research .card .bar i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--xp); }
#research .card .tag { position: absolute; left: 6px; top: 5px; font: 600 9.5px 'JetBrains Mono', monospace; letter-spacing: .04em; padding: 1px 5px; background: rgba(10,12,9,.7); }
#research .card .tag.own { color: var(--ok); } #research .card .tag.start { color: var(--ac2); } #research .card .tag.goal { background: var(--xp); color: #0d1a24; } #research .card .tag.res { color: var(--xp); }
#research .card.own { background: linear-gradient(160deg, #4a5246 0, #2b3127 55%, #1a1f17 100%); }
#research .card.can { box-shadow: 0 0 0 2px var(--ac) inset; }
#research .card.lock img { filter: grayscale(1) brightness(.55); } #research .card.lock .nm, #research .card.lock .rk { color: #8d9585; } #research .card.lock { background: linear-gradient(160deg, #2a2f28 0, #191d16 100%); }
#research .card.sel { outline: 2px solid #e9e6dc; outline-offset: 2px; } #research .card.pair { outline: 2px dashed var(--ac2); outline-offset: 2px; }
#research .dos { position: absolute; top: calc(var(--rt) + var(--hh)); right: 0; bottom: 0; width: 290px; background: rgba(13,16,12,.96); border-left: 1px solid var(--line); display: flex; flex-direction: column; z-index: 4; padding-right: var(--sa-r, 0px); }
#research .dos .sc { flex: 1; overflow: auto; padding: 0 14px 10px; } #research .dos .hero { margin: 0 -14px 8px; height: 150px; background: radial-gradient(ellipse at 50% 80%, #39403a 0, #151a12 75%); display: flex; }
#research .dos .hero img { width: 100%; height: 100%; object-fit: contain; }
#research .mk { font: 600 12.5px 'Golos Text', sans-serif; letter-spacing: 0; color: var(--dim); }
#research .dos h3 { margin: 2px 0 0; font: 500 19px/1.15 'Oswald'; } #research .dos .ty { color: var(--dim); font-size: 12px; margin: 2px 0 8px; }
#research .st { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; font-size: 12.5px; } #research .st span { color: var(--dim2); } #research .st b { font-weight: 500; text-align: right; }
#research .dos p { color: #c9cebd; font-size: 12px; line-height: 1.5; margin: 8px 0; }
#research .an { display: flex; gap: 8px; align-items: center; border: 1px dashed var(--line); padding: 5px; margin-top: 8px; cursor: pointer; } #research .an img { width: 82px; aspect-ratio: 16/9; object-fit: contain; background: #1a1f17; }
#research .acts { padding: 10px 14px; border-top: 1px solid var(--line2); display: flex; flex-direction: column; gap: 6px; }
#research .rbtn { border: 0; background: var(--ac); color: #17190f; font: 500 14px 'Oswald'; letter-spacing: .05em; padding: 11px; width: 100%; display: flex; justify-content: center; align-items: center; gap: 6px; cursor: pointer; }
#research .rbtn.alt { background: none; border: 1px solid #4a5443; color: #e9e6dc; font: 500 13px 'Golos Text'; letter-spacing: 0; } #research .rbtn:disabled { background: #2c3426; color: var(--dim2); cursor: default; }
#research .why { font-size: 11.5px; color: var(--dim); text-align: center; } #research .why.err { color: #f0a08c; }
#research .guest { position: absolute; left: 50%; top: calc(var(--rt) + var(--hh) + 8px); transform: translateX(-50%); z-index: 6; background: rgba(13,16,12,.94); border: 1px solid var(--line); padding: 7px 14px; font-size: 12.5px; color: #e9e6dc; white-space: nowrap; }
#research .veil { display: none; }
#research .grp { position: absolute; left: 18px; font: 500 13px 'Oswald'; color: var(--dim); letter-spacing: .04em; } /* «Вертолёты»: подпись стороны над её линиями */
@media (max-height: 460px), (max-width: 720px) {
  #research { --cw: 196px; --ch: 80px; --gx: 40px; --gy: 12px; }
  #research { --hh: 46px; } #research .top { padding: 0 10px; padding-left: max(10px, var(--sa-l, 0px)); gap: 8px; } #research .top h1 { display: none; } #research .btabs { margin-left: 0; } #research .btabs button { padding: 5px 8px; font-size: 12.5px; } #research .btabs button i { display: none; } #research .cur { font-size: 13px; gap: 10px; }
  #research .sides { top: calc(var(--rt) + var(--hh)); width: calc(92px + var(--sa-l, 0px)); padding: 10px 0 0 8px; padding-left: max(8px, var(--sa-l, 0px)); } #research .sides button { height: 52px; font-size: 13px; padding: 0 8px; } #research .sides button small, #research .note { display: none; }
  #research .wrap { left: calc(96px + var(--sa-l, 0px)); top: calc(var(--rt) + var(--hh)); right: 0; } #research .dos { display: none; } #research.open .dos { display: flex; top: calc(var(--rt) + var(--hh)); width: min(320px, 70vw); }
  #research.open .veil { display: block; position: absolute; inset: calc(var(--rt) + var(--hh)) 0 0 0; background: rgba(0,0,0,.45); z-index: 3; }
  html:not([lang=ru]) #research .sides button { font-size: 12px; padding: 0 5px; } /* английские «Helicopters» и т. п. шире русских подписей */
  #research .card .nm { font-size: 12.5px; } #research .card .rk { font-size: 16px; } #research .card .pr { font-size: 12.5px; }
  #research .rh b { font-size: 14px; } #research .rh span { display: none; } #research .dos .hero { height: 110px; } #research .guest { font-size: 11.5px; }
}`;

const n2 = (v) => Math.round(v).toLocaleString(LOCALE);
// значения карточки из progress.js (cardStats): «480 км/ч», «1,5-30 км», «2,5 т», «есть» - единицы и запятая на выбранном языке
const trVal = (v) => (!XL ? v : LANG === 'en' ? numLoc(trIf(v).replace(/^none$/, 'no')) : numLoc(trIf(v)));
// миниатюры ракет «Авиа боя» (thumbs/aam_<ключ>) есть не у всех: без файла - серый силуэт ракеты, не битая картинка
const AAM_THUMB = new Set(['r60m', 'aim9p', 'r73', 'r77', 'r27r', 'r27er', 'r27et', 'r33', 'r37m', 'r74m', 'k74m2', 'aim7m', 'aim7f', 'aim9m', 'aim9l', 'aim9x', 'aim120a', 'aim120b', 'aim120c', 'aim120d', 'mica_em', 'mica_ir', 'iris_t', 'asraam', 'meteor', 'aim7e', 'aim9j', 'rb24j', 'rb74', 'aim9b', 'magic2', 'r13m', 'k77m', 'rb27', 'rb28', 'magic1', 's530f']);
const AAM_PH = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 60'><g fill='#6f7866'><path d='M8 27 Q8 30 8 33 L96 33 Q112 31 114 30 Q112 29 96 27 Z'/><path d='M96 27 L112 30 L96 33 Z' fill='#818a77'/><path d='M14 27 L24 14 L34 14 L30 27 Z'/><path d='M14 33 L24 46 L34 46 L30 33 Z'/><path d='M76 27 L82 19 L88 19 L86 27 Z'/><path d='M76 33 L82 41 L88 41 L86 33 Z'/></g></svg>").replace(/'/g, '%27');
const aamThumb = (k) => (AAM_THUMB.has(k) ? `airdef/thumbs/aam_${k}.webp?v=20261202x` : AAM_PH);
const thumb = (n) => (n.branch === 'avia' ? aamThumb(n.key) : `airdef/thumbs/${n.branch}_${n.key}.webp?v=20261202x`);
// подпись строки карточки; «Обзор» у ЗРК без РЛС - дальность обзора оптикой (Detection), а в словаре «Обзор» - кнопка камеры (View)
const statName = (k) => (XL && k === 'Обзор' ? L10N.detect : trIf(k));
const GOAL_TAG = L10N.goal; // по-русски та же «ЦЕЛЬ», что кнопка захвата цели (словарь - один ключ на оба), по-английски это разные слова
// подвески самолёта и вертолёта в досье - иконками вооружения (Mark 2026-11-27: «не текстом, а маленькими иконками упомянутого вооружения»):
// подвеска - ряд картинок оружия (thumbs/wpn_<ключ>) с числом, название - в подсказке
const wIco = (k, c) => `<span class="wi" title="${(trIf(AG[k]?.name || k) + (c > 1 ? ` ×${c}` : '')).replace(/"/g, '&quot;')}"><img src="airdef/thumbs/wpn_${k}.webp?v=20261202x" alt="" loading="lazy">${c > 1 ? `<i>×${c}</i>` : ''}</span>`;
const loadIcons = (n) => { const ls = RANKS.flatMap((e) => (LOADOUTS[e] || []).filter((L) => L.plane === n.key)); return ls.length ? `<span class="ldh">${tr('Подвески')}</span><span class="lds">${ls.map((L) => `<span class="ld" title="${trIf(L.name).replace(/"/g, '&quot;')}">${L.items.map(([k, c]) => wIco(k, c)).join('')}</span>`).join('')}</span>` : ''; };
// «Авиа бой» в досье самолёта: АР самолёта и подвески (без названий - Mark 2026-12-01) иконками ракет (aam_<ключ>); ещё не купленные ракеты приглушены
const aIco = (k, c, own) => `<span class="wi${own ? '' : ' off'}" title="${(trIf(AV_AAM[k]?.name || k) + (c > 1 ? ` ×${c}` : '')).replace(/"/g, '&quot;')}"><img src="${aamThumb(k)}" alt="" loading="lazy">${c > 1 ? `<i>×${c}</i>` : ''}${AV_AAM[k] ? `<b class="gk ${AV_AAM[k].kind}">${tr({ ir: 'ИК', sarh: 'ПАРЛ', arh: 'АРЛ' }[AV_AAM[k].kind] || 'ИК')}</b>` : ''}</span>`; /* тип ГСН (Mark 2026-12-03) */
const aviaBlock = (n, p) => {
  const pl = AV_PLANE[n.key]; if (!pl) return '';
  const row = (lab, load) => `<span class="avr"><em>${lab}</em>${avCount(load).map(([k, c]) => aIco(k, c, owned(p, 'avia:' + k))).join('')}</span>`;
  return `<span class="ldh av">${tr('Авиа бой')} · ${tr('АР {0}', [AV_RANK_NAME[pl.ar]])}</span><span class="lds av">${row('', avLoadOf(n.key)) + (pl.loadM ? row('', avLoadOf(n.key, true)) : '')}</span>`;
};
const guide = (n, p) => (n.branch === 'pvo' ? trIf(SAM[n.key]?.guide) : n.branch === 'heli' ? loadIcons(n) : n.branch === 'air' ? loadIcons(n) + aviaBlock(n, p) : trIf(AG[n.item || n.key]?.guide)) || '';

export function createResearch(C, PG) {
  const style = document.createElement('style'); style.textContent = CSS; if (document.head) document.head.appendChild(style); // (заглушка DOM стенда - без head/body)
  const root = document.createElement('div'); root.id = 'research'; if (document.body && document.body.appendChild) document.body.appendChild(root);
  const mk = (c) => { const e = document.createElement('div'); e.className = c; if (root.appendChild) root.appendChild(e); return e; }, bgs = [mk('rbg'), mk('rbg')], ui = mk('rui'); // фон - вне перерисовки, иначе переход обрывается
  const S = { B: 'air', side: 'east', sel: null, open: false, msg: '', msgErr: false };
  const P0 = { xp: 0, silver: 0, res: [], own: [], goal: {} };
  const P = () => PG.P || P0;
  const phone = () => innerHeight < 460 || innerWidth < 720;
  // «Вертолёты» - своя ветка прокачки, но на экране - внутри «Авиации», третьей кнопкой слева (обе стороны в одном дереве)
  const EB = () => (S.B === 'air' && S.side === 'heli' ? 'heli' : S.B), sideOf = () => (S.side === 'heli' ? null : S.side);

  function st(n) {
    const p = P();
    if (n.start) return { k: 'start' }; if (owned(p, n.id)) return { k: 'own' };
    if (researched(p, n.id)) { const c = canBuy(p, n.id); return { k: 'buy', can: c.ok, why: c.why }; }
    if (!rankOpen(p, n.branch, n.rank) || (n.parent && !researched(p, n.parent))) return { k: 'lock', why: canResearch(p, n.id).why || '' };
    const c = canResearch(p, n.id); return { k: 'res', can: c.ok, why: c.why };
  }
  function card(c, x, y) {
    const n = c.n, s = st(n), p = P(), sel = n.id === S.sel, pr = S.sel && pairOf(NODE[S.sel]);
    const tag = s.k === 'own' ? `<span class="tag own">${ico('ok', 'ii')}${tr('Куплен')}</span>` : s.k === 'start' ? `<span class="tag start">${ico('star', 'ii')}${tr('Старт')}</span>` : p.goal[n.branch] === n.id ? `<span class="tag goal">${GOAL_TAG}</span>` : s.k === 'buy' ? `<span class="tag res">${tr('Исследован')}</span>` : '';
    const price = s.k === 'buy' ? `<span class="pr ${s.can ? 'sv' : 'no'}">${SV(n.cost)}</span>` : s.k === 'res' ? `<span class="pr ${s.can ? 'xp' : 'no'}">${XP(n.cost)}</span>` : s.k === 'lock' ? `<span class="pr no">${ico('lock')}${n2(n.cost)}</span>` : '';
    const bar = s.k === 'res' && p.goal[n.branch] === n.id ? `<div class="bar"><i style="width:${Math.min(100, p.xp / n.cost * 100)}%"></i></div>` : '';
    return `<div class="card ${s.k === 'own' || s.k === 'start' ? 'own' : ''} ${s.can ? 'can' : ''} ${s.k === 'lock' ? 'lock' : ''} ${sel ? 'sel' : ''} ${pr && pr.id === n.id ? 'pair' : ''}" data-id="${n.id}" style="left:${x}px;top:${y}px">
      <img src="${thumb(n)}" alt="" loading="lazy">${tag}<span class="nm">${trIf(n.short)}</span>${n.branch === 'pvo' ? capsHtml(SAM[n.key], '', 'mini') : ''}${ranked(n.branch) ? `<span class="rk">${RANK_NAME[n.rank]}</span>` : ''}${price}${bar}</div>`;
  }
  function parity(r) {
    const p = P();
    if (r === 1) return `<div class="par okk">${tr('открыт')}</div>`;
    if (rankOpen(p, EB(), r)) return `<div class="par okk">${tr('паритет ранга {0} есть', [RANK_NAME[r - 1]])}</div>`;
    if (!rankOpen(p, EB(), r - 1)) return `<div class="par">${tr('сначала ранг {0}', [RANK_NAME[r - 1]])}</div>`;
    return `<div class="par">${tr('купить в ранге {0}: {1}', [RANK_NAME[r - 1], rankBlock(p, EB(), r).map((x) => `<b>${trIf(SIDE_NAME[x.side])} ${x.got}/${x.need}</b>`).join(', ')])}</div>`;
  }
  function tree() {
    const cs = getComputedStyle(root), px = (v) => parseFloat(cs.getPropertyValue(v)), ph = phone();
    const cw = px('--cw'), gx = px('--gx'), gy = px('--gy'), ch = px('--ch'), top = ph ? 76 : 72, RK = ranksOf(EB()); // ниже шапки рангов (строка паритета - до двух строк)
    // вертолёты: линии Востока, под ними - Запада, над каждой группой - подпись стороны
    const hl = EB() === 'heli', rk = ranked(EB()), LS = hl ? SIDES.map((sd) => [sd, treeLayout('heli', sd)]) : [[S.side, treeLayout(S.B, S.side, P())]], pos = {}, grp = [], L = { cells: [], links: [] };
    let y0 = rk ? top : 14, cols = Math.max(4, RK.length); // колонки - ранги ветки (у «Авиа боя» шесть АР)
    for (const [sd, l] of LS) {
      if (hl) { grp.push(`<div class="grp" style="top:${y0 + 2}px">${trIf(SIDE_NAME[sd])}</div>`); y0 += 22; }
      if (l.labels) for (const b of l.labels) grp.push(`<div class="grp" style="top:${y0 + b.row * (ch + gy + 22) + 2}px">${trIf(b.name)}</div>`); // «Удары»: подпись ветки над её рядом, как у вертолётов
      for (const c of l.cells) pos[c.n.id] = [c.col * (cw + gx) + 18, y0 + (l.labels ? c.row * (ch + gy + 22) + 22 : c.row * (ch + gy))];
      L.cells.push(...l.cells); L.links.push(...l.links); cols = Math.max(cols, l.cols || 4); y0 += l.labels ? l.rows * (ch + gy + 22) : l.rows * (ch + gy) + (hl ? 8 : 0);
    }
    const H = y0 + 20, W = cols * (cw + gx) + 18, p = P();
    const links = L.links.map(([a, b]) => { const [x1, y1] = pos[a], [x2, y2] = pos[b], xa = x1 + cw, ya = y1 + ch / 2, yb = y2 + ch / 2, xm = x2 - gx / 2;
      if (x2 <= x1) return `<path class="${st(NODE[b]).k === 'lock' ? 'lock' : ''}" d="M${x1} ${ya} H${x1 - 11} V${yb} H${x2}"/>`; // тот же ранг (Ил-28 → Ту-16 → Ту-22): скобкой слева от колонки
      return `<path class="${st(NODE[b]).k === 'lock' ? 'lock' : ''}" d="M${xa} ${ya} H${xm} V${yb} H${x2}"/>`; }).join('');
    const shade = RK.filter((r) => rk && !rankOpen(p, EB(), r)).map((r) => `<div class="shade" style="left:${(r - 1) * (cw + gx) + 18 - gx / 2}px;width:${cw + gx}px"></div>`).join('');
    return `<div class="tree" style="width:${W + 30}px;height:${H}px">${rk ? `<div class="ranks">${RK.map((r) => `<div class="rh"><b>${EB() === 'avia' ? tr('АР {0}', [RANK_NAME[r]]) : tr('Ранг {0}', [RANK_NAME[r]])}</b>${parity(r)}</div>`).join('')}</div>` : ''}
      ${shade}${grp.join('')}<svg class="links" width="${W}" height="${H}">${links}</svg>${L.cells.map((c) => card(c, ...pos[c.n.id])).join('')}</div>`;
  }
  function dossier() {
    if (!S.sel || !NODE[S.sel]) return '';
    const n = NODE[S.sel], s = st(n), p = pairOf(n), sp = p && st(p), goal = P().goal[n.branch] === n.id, busy = PG.busy, guest = PG.guest;
    const why = S.msg ? `<div class="why ${S.msgErr ? 'err' : ''}">${S.msg}</div>` : s.why ? `<div class="why">${trMsg(s.why)}</div>` : '';
    const act = guest && s.k !== 'own' && s.k !== 'start' ? `<div class="why">${tr('Войдите в аккаунт игры - опыт и серебро копятся только в нём.')}</div><button class="rbtn" data-acc="1">${tr('Войти или создать аккаунт')}</button>`
      : s.k === 'buy' ? `<button class="rbtn" data-act="buy" ${s.can && !busy ? '' : 'disabled'}>${tr('Купить')} ${SV(n.cost)}</button>${why}`
      : s.k === 'res' ? `<button class="rbtn" data-act="research" ${s.can && !busy ? '' : 'disabled'}>${tr('Исследовать')} ${XP(n.cost)}</button><button class="rbtn alt" data-act="goal" ${busy ? 'disabled' : ''}>${goal ? ico('ok', 'ii') + tr('Цель исследования (снять)') : tr('Сделать целью - опыт за бой пойдёт сюда')}</button>${why}`
      : s.k === 'lock' ? (n.parent && !researched(P(), n.parent) ? `<button class="rbtn alt" data-act="goal" ${busy ? 'disabled' : ''}>${goal ? ico('ok', 'ii') + tr('Цель (снять)') : tr('Сделать целью')}</button>` : '') + why
      : `<div class="why">${tr('Доступно в «Про».')}</div>`;
    const stats = `<div class="st">${cardStats(n).map(([k, v]) => `<span>${statName(k)}</span><b>${n.branch === 'avia' && k === 'Носители' ? v.split(', ').map(trVal).join(', ') : trVal(v)}</b>`).join('')}</div>`;
    const an = p ? `<div class="an" data-id="${p.id}" data-side="${p.side}"><img src="${thumb(p)}" alt=""><div><span class="mk">${tr('аналог · {0}', [trIf(SIDE_NAME[p.side])])}</span><div style="font:500 13px 'Oswald'">${trIf(p.short)}</div><div style="font-size:11px;color:var(--dim)">${sp.k === 'own' ? ico('ok', 'ii') + tr('Куплен') : sp.k === 'start' ? ico('star', 'ii') + tr('Стартовый') : sp.k === 'lock' ? ico('lock') + tr(' закрыт') : sp.k === 'buy' ? tr('исследован') : tr('не исследован')}</div></div></div>` : '';
    return `<div class="veil" data-close="1"></div><div class="dos"><div class="sc"><div class="hero"><img src="${thumb(n)}" alt=""></div>
      <span class="mk">${ranked(n.branch) ? tr(n.branch === 'avia' ? '{0} · АР {1}' : '{0} · ранг {1}', [trIf(SIDE_NAME[n.side]), RANK_NAME[n.rank]]) : `${trIf(SIDE_NAME[n.side])} · ${trIf(n.lineName)}`}</span><h3>${trIf(n.name)}</h3><div class="ty">${trIf(unitType(n))}${n.branch === 'pvo' ? capsHtml(SAM[n.key]) : ''}</div>
      ${stats}<p>${guide(n, P())}</p>${an}</div><div class="acts">${act}</div></div>`;
  }
  // фон категории (Mark 2026-11-04): у каждой ветки и стороны своя сцена, при смене - плавный переход двух слоёв; новая картинка показывается, когда загрузилась
  let bgKey = '', bgN = 0;
  function setBg() {
    const key = `${S.B}.${S.side}`; if (key === bgKey) return; bgKey = key; const url = BG_SCENE[key] || BG_SCENE['pvo.east'];
    const show = () => { if (bgKey !== key) return; bgN ^= 1; bgs[bgN].style.backgroundImage = `url(${url})`; bgs[bgN].classList.add('on'); bgs[bgN ^ 1].classList.remove('on'); };
    if (typeof Image === 'undefined') { show(); return; } const im = new Image(); im.onload = show; im.onerror = show; im.src = url;
  }
  // сдвиг фона при прокрутке (Mark 2026-11-04): от начала до конца списка фон проходит весь запас, но не быстрее 0,4 скорости списка; плавно догоняет прокрутку, двигается только transform
  const BG_MOTION = !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const par = { x: 0, y: 0, tx: 0, ty: 0, raf: 0 };
  function parApply() { const tr = `translate3d(${par.x.toFixed(1)}px, ${par.y.toFixed(1)}px, 0)`; bgs[0].style.transform = tr; bgs[1].style.transform = tr; }
  function parStep() {
    par.x += (par.tx - par.x) * 0.14; par.y += (par.ty - par.y) * 0.14; parApply();
    par.raf = Math.abs(par.tx - par.x) + Math.abs(par.ty - par.y) > 0.2 && root.classList.contains('on') ? requestAnimationFrame(parStep) : 0;
  }
  function parTarget(w) {
    if (!BG_MOTION || !w) return; const W = root.clientWidth, H = root.clientHeight, ry = w.scrollHeight - w.clientHeight, rx = w.scrollWidth - w.clientWidth;
    const ay = Math.min(H * (H <= 460 ? 0.24 : 0.12), ry * 0.4), ax = Math.min(W * 0.06, rx * 0.4); // запас слоя .rbg на весь ход
    par.ty = ry > 4 ? ay * (0.5 - w.scrollTop / ry) : 0; par.tx = rx > 4 ? ax * (0.5 - w.scrollLeft / rx) : 0; if (!par.raf) par.raf = requestAnimationFrame(parStep);
  }
  root.addEventListener('scroll', (e) => { if (e.target && e.target.classList && e.target.classList.contains('wrap')) parTarget(e.target); }, true); // список пересоздаётся при перерисовке, поэтому ловим на корне
  function draw() {
    if (!root.classList.contains('on')) return;
    const p = P(), scroll = root.querySelector('.wrap') ? [root.querySelector('.wrap').scrollLeft, root.querySelector('.wrap').scrollTop] : null;
    if (!phone() && !S.sel) S.sel = (nodesOf(EB(), sideOf(), 2)[0] || nodesOf(EB(), sideOf())[0]).id;
    root.classList.toggle('open', S.open);
    setBg(); ui.innerHTML = `<div class="top"><button class="back" data-close-all="1" aria-label="${tr('Назад')}">«</button><h1>${tr('Исследования')}</h1><div class="btabs">${BRANCHES.filter((b) => !b.sub).map((b) => `<button data-b="${b.id}" class="${b.id === S.B ? 'on' : ''}">${trIf(b.name)}${ranked(b.id) ? `<i>${ranksOf(b.id).filter((r) => rankOpen(p, b.id, r)).length}/${ranksOf(b.id).length}</i>` : ''}</button>`).join('')}</div>
      <div class="cur"><span class="xp" title="${tr('Опыт - исследовать')}">${XP(p.xp)}</span><span title="${tr('Серебро - покупать')}">${SV(p.silver)}</span></div></div>
      <div class="sides">${SIDES.map((s) => `<button data-s="${s}" class="${s === S.side ? 'on' : ''}">${trIf(SIDE_NAME[s])}<small>${tr('куплено {0} из {1}', [nodesOf(S.B, s).filter((n) => owned(p, n.id)).length, nodesOf(S.B, s).length])}</small></button>`).join('')}${S.B === 'air' ? `<button data-s="heli" class="${S.side === 'heli' ? 'on' : ''}">${tr('Вертолёты')}<small>${tr('куплено {0} из {1}', [nodesOf('heli').filter((n) => owned(p, n.id)).length, nodesOf('heli').length])}</small></button>` : ''}</div>
      <div class="note">${tr('Только для <b>«Про»</b>. Аркада и обучение - всё открыто.')}</div>
      ${PG.guest ? `<div class="guest">${tr('Вы не вошли: показан стартовый набор. Опыт и серебро копятся в аккаунте.')}</div>` : PG.err ? `<div class="guest">${tr('Нет связи с сайтом: {0}', [trMsg(PG.err)])}</div>` : ''}
      <div class="wrap">${tree()}</div>${S.open || !phone() ? dossier() : ''}`;
    if (scroll && !S.reset) { const w = root.querySelector('.wrap'); w.scrollLeft = scroll[0]; w.scrollTop = scroll[1]; } // выбор единицы, покупка - дерево стоит на месте
    parTarget(root.querySelector('.wrap'));
    const sc0 = S.dosScroll; if (sc0 != null && root.querySelector('.dos .sc')) root.querySelector('.dos .sc').scrollTop = sc0; S.reset = false; S.dosScroll = null;
  }
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-id],[data-b],[data-s],[data-close],[data-close-all],[data-act],[data-acc]'); if (!t) return;
    if (t.dataset.acc) { if (C.account) C.account.open('login'); return; } // гость: окно аккаунта поверх исследований
    if (t.dataset.closeAll) { api.close(); return; }
    if (t.dataset.close) { S.open = false; S.msg = ''; draw(); return; }
    if (t.dataset.act) {
      const n = NODE[S.sel]; if (!n) return;
      const goal = P().goal[n.branch] === n.id; const dsc = root.querySelector('.dos .sc'); S.dosScroll = dsc ? dsc.scrollTop : null;
      const r = await PG.act(t.dataset.act, t.dataset.act === 'goal' ? (goal ? null : n.id) : n.id, n.branch);
      S.msg = r.ok ? (t.dataset.act === 'buy' ? tr('Куплено: {0} - доступно в «Про»', [trIf(n.short)]) : t.dataset.act === 'research' ? tr('Исследовано: {0}', [trIf(n.short)]) : goal ? tr('Цель снята') : tr('Цель выбрана')) : trMsg(r.why);
      S.msgErr = !r.ok; if (r.ok && C.snd) C.snd.click && C.snd.click();
      draw(); return;
    }
    if (t.dataset.id) { if (t.dataset.side && t.dataset.side !== S.side && EB() !== 'heli') S.side = t.dataset.side; S.sel = t.dataset.id; S.open = true; S.msg = ''; draw(); return; }
    if (t.dataset.b || t.dataset.s) { S.reset = true; if (t.dataset.b) { S.B = t.dataset.b; if (S.side === 'heli' && S.B !== 'air') S.side = 'east'; } if (t.dataset.s) S.side = t.dataset.s; S.sel = null; S.open = false; S.msg = ''; draw(); }
  });
  PG.on(draw);
  addEventListener('resize', draw);
  const api = {
    // открыть экран (по желанию - сразу на узле: из замка подвески «нужно: …»)
    open(id) {
      root.classList.add('on'); document.body.classList.add('researchOn');
      if (id && NODE[id]) { const h = NODE[id].branch === 'heli'; S.B = h ? 'air' : NODE[id].branch; S.side = h ? 'heli' : NODE[id].side; S.sel = id; S.open = true; }
      S.msg = ''; draw(); PG.refresh();
    },
    close() { root.classList.remove('on'); document.body.classList.remove('researchOn'); S.open = false; if (C.menu) C.menu.render(); },
    isOpen: () => root.classList.contains('on'),
  };
  return api;
}
