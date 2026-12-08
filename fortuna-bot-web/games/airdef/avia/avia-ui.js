// «Авиа бой»: интерфейс боя и управление в дизайне режима «Вылет» основной игры (airdef.html + air.js): «Табло» #wpn, СПО #rwr, #warn, #msg,
// кнопки пауза / звук, сенсорные кнопки (ручка, крестовина, газ ступенями или ползунком, пуск, ловушки), клавиши ПК. Разметка и CSS - в games/avia.html.
// Отличия от «Вылета»: нет бомб, контейнеров и целей на земле; есть шасси, тормоз, вылеты / время / очки, «призрак», перезарядка ×1, статус РЛС / ИК-ГСН.
// Смена наборов (Mark 2026-11-30): на земле и ~4 с после отрыва - взлётный (тормоз, форсаж), потом плавно боевой (пуск, ловушки, захват, оружие, камера); посадка - обратно.
// createAviaUI({ sens, snd, hasAb, onPause, onExit, onAgain, onFire, onLock, onWeapon(i), onCm(down), onCam, onBino, onHelp, onLeave, onSupport, tab, extra }) → { state, update, hud, rwr, over, setPaused, reset, setActive, feed, myName }
//   tab() - таблица боя (combat.js table), extra() - { bino: { can, on }, help (с до новой помощи), helpOff, leave } (Mark 2026-12-06: бинокль, помощь, «Покинуть технику»)
//   state() → { rx, ry, rz, thr (0…1, абсолютный), ab, brake, gear }: gear - одноразовый запрос (читается один раз); update(dt, { ground, gear }) - каждый кадр;
//   hud(data) - «Табло», строка сообщения и предупреждение (10 раз в секунду); rwr(list, mws) - СПО; over(info, h) - итоги боя; reset(air) - новый вылет.
import { ico } from '../icons.js?v=20261208a';
import { tr, L10N } from '../i18n.js?v=20261208a';
import { useLayoutSet, openLayoutEditor } from '../layout.js?v=20261208a';
import { endView } from './endview.js?v=20261208a'; // экран итогов боя - в стиле основной игры (endscr.js)
import { aviaAccount } from './net.js?v=20261208a';
import { drawRwrScope } from '../scopes.js?v=20261208a';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const $ = (id) => document.getElementById(id);
const TAKE_HOLD = 4; // сколько секунд после отрыва ещё взлётный набор
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const HELP_CD = 30; // «Нужна помощь» - не чаще (combat.js HELP_CD)

export function createAviaUI({ sens = {}, snd = null, hasAb = () => true, onPause, onExit, onAgain, onEnd, onFire, onLock, onWeapon, onCm, onCam, onMsg = null, onLookFrom = null, onBino = null, onHelp = null, onLeave = null, onSupport = null, tab = null, extra = null } = {}) {
  const S = Object.assign({ invert: false, pad: true, padRoll: 'hold', padPitch: 'hold', thrSteps: [40, 60, 80, 100], thrMode: 'btn', aim: true, stick: 1 }, sens); /* настройки основной игры (Настройки → «Самолёт»): чувствительность, инверсия, наведение камерой, крестовина */
  const Q = new URLSearchParams(location.search), IS_TOUCH = Q.get('touch') === '1' || matchMedia('(pointer: coarse)').matches, B = document.body;
  B.classList.toggle('coarse', IS_TOUCH); B.classList.toggle('nopad', S.pad === false); B.classList.toggle('thrSlider', IS_TOUCH && S.thrMode === 'slider');
  B.classList.add('sTake'); /* начало - на земле: взлётный набор */
  const fit = () => B.classList.toggle('short', innerHeight < 500); fit(); addEventListener('resize', fit);
  let active = true, paused = false, takeMode = true, tAir = 0, gearReq = false, brakeBtn = false, lastGear = true, flapReq = false, lastFlap = null;
  const inv = S.invert ? -1 : 1, click = () => { if (snd && snd.click) snd.click(); };
  const live = () => active && !paused;

  // ── значки кнопок ──
  const setIco = (id, n, t) => { const e = $(id); e.innerHTML = ico(n); e.title = t; e.setAttribute('aria-label', t); };
  setIco('pause', 'pause', tr('Пауза'));
  const muteIco = () => { const m = !!(snd && snd.muted); $('mute').innerHTML = ico(m ? 'soundOff' : 'soundOn'); $('mute').title = m ? tr('Звук выключен') : tr('Звук'); }; muteIco();
  $('mute').onclick = () => { if (!snd) return; snd.unlock(); snd.setMuted(!snd.muted); muteIco(); };
  $('pause').onclick = () => { if (onPause) onPause(); };
  for (const [id, n] of [['.pu', 'triU'], ['.pl', 'rollL'], ['.pr', 'rollR'], ['.pd', 'triD']]) $('tPad').querySelector(id).innerHTML = ico(n);
  setIco('tLock', 'target', tr('Захват')); /* без подписи (Mark 2026-12-01) */ $('tWpn').innerHTML = `${ico('rotCw')}<small>${tr('Оружие')}</small>`; $('tCam').innerHTML = ico('camera'); $('tCam').title = tr('Камера'); $('tLook').innerHTML = ico('lookAround'); /* без подписи (Mark 2026-12-02), значок крупнее */ $('tLook').title = tr('Обзор') + ' (L)';
  $('tFlare').innerHTML = ico('flares'); $('tFlare').title = tr('Ловушки'); setIco('tGear', 'wheel', L10N.gear); setIco('tAB', 'afterburn', tr('Форсаж')); setIco('tBrake', 'stop', tr('Тормоз')); setIco('tFlap', 'flaps', tr('Закрылки')); /* иконки вместо текста, как у кнопок «Вылета»; подпись - во всплывающей подсказке (L10N.gear: «Шасси» по словарю вышло бы «Chassis») */
  $('resumeBtn').textContent = tr('Продолжить'); $('pauseExit').textContent = tr('В ангар'); $('pauseEnd').textContent = tr('Завершить бой');
  // таблица боя, «Бинокль», «Нужна помощь» (Mark 2026-12-06): значки, на ПК - буква клавиши в углу; пауза - «Покинуть технику» и «Сообщить об ошибке»
  setIco('tabBtn', 'players', tr('Игроки') + ' (Tab)'); $('tBino').innerHTML = `${ico('bino')}<small class="key">N</small>`; $('tBino').title = tr('Бинокль') + ' (N)'; $('tHelp').innerHTML = `${ico('help')}<small class="key">H</small>`; $('tHelp').title = tr('Нужна помощь') + ' (H)';
  $('pauseSupport').textContent = tr('Сообщить об ошибке');
  $('pauseIcons').innerHTML = [['afterburn', tr('Форсаж')], ['stop', tr('Тормоз')], ['flaps', tr('Закрылки')], ['wheel', L10N.gear], ['target', tr('Захват')], ['flares', tr('Ловушки')], ['camera', tr('Камера')], ['fire', tr('Пуск')], ['bino', tr('Бинокль')], ['help', tr('Нужна помощь')], ['players', tr('Игроки')]]
    .map(([i, t]) => `<span>${ico(i)}${t}</span>`).join('') + `<span style="grid-column:1/-1">${tr('Тап по «Табло» слева вверху - смена ракет')}</span>`;
  $('pauseHelp').innerHTML = tr('<b>Стрелки</b> - тангаж и крен · <b>A / D</b> - крен · <b>W / S</b> - газ по ступеням · <b>Shift</b> - форсаж · <b>B</b> - тормоз · <b>G</b> - шасси') + ' · ' + tr('<b>Z</b> - закрылки') + '<br>'
    + tr('<b>Пробел / F</b> - пуск · <b>Q</b> - оружие · <b>R</b> - захват, следующая цель · <b>X / C</b> (держать) - ловушки · <b>V</b> - камера · <b>Esc / P</b> - пауза') + '<br>'
    + tr('<b>Tab</b> (держать) - таблица боя · <b>N</b> - бинокль · <b>H</b> - нужна помощь · <b>T</b> - ТВ'); $('tFire').innerHTML = `<span>${ico('fire')}<small></small><em></em></span>`;

  // ── газ: ступени (Настройки основной игры → «Газ», sens.thrSteps, %) с нулём впереди (на земле газ сбрасывают); форсаж - последняя ступень, только если он у самолёта есть.
  // Кнопка «Газ» листает ступени по кругу; W / S - соседние; Shift - форсаж вкл / выкл. Ползунок (thrMode 'slider'): газ по 1 %, thrFree - значение между ступенями, зона «Ф» сверху ──
  let STEPS = [0], AB_I = -1, thrI = 0, thrFree = null, thrSrc = null, thrAbSrc = null, slSid = null; const SL_AB = 0.14, SL_SNAP = 0.04, slEl = $('tThrS');
  const regN = () => (AB_I >= 0 ? AB_I : STEPS.length);
  const thrNear = (v) => { let b = 0; for (let i = 1; i < regN(); i++) if (Math.abs(STEPS[i] - v) < Math.abs(STEPS[b] - v)) b = i; return b; };
  const thrVal = () => thrFree ?? STEPS[thrI], abOn = () => AB_I >= 0 && thrI === AB_I && thrFree === null;
  function thrBuild(keep) { // собрать ступени; keep - сохранить текущий газ (самолёт сменил форсаж)
    const src = S.thrSteps, ab = !!hasAb(), reg = (Array.isArray(src) && src.length >= 2 ? src : [40, 60, 80, 100]).map((v) => clamp(+v / 100, 0, 1)).filter((v) => v > 0).sort((a, b) => a - b);
    const wasAB = keep && AB_I >= 0 && thrI === AB_I, was = keep ? thrFree ?? STEPS[thrI] : 0;
    STEPS = [0, ...reg]; AB_I = ab ? STEPS.length : -1; if (ab) STEPS.push(1); thrAbSrc = ab; thrFree = null;
    thrI = wasAB ? (ab ? AB_I : STEPS.length - 1) : thrNear(was); slBuild(); slDraw();
  }
  function setThr(i) { thrFree = null; thrI = clamp(i, 0, STEPS.length - 1); click(); slDraw(); }
  function thrStep() { setThr(thrI === STEPS.length - 1 ? 0 : thrI + 1); }
  function thrKey(d) { // W / S: соседняя ступень; с ползунка между ступенями - ближайшая в эту сторону
    if (thrFree === null) { setThr(thrI + d); return; }
    const v = thrFree; let j = -1;
    if (d > 0) j = STEPS.findIndex((x) => x > v + 1e-6); else for (let i = STEPS.length - 1; i >= 0; i--) if (STEPS[i] < v - 1e-6) { j = i; break; }
    setThr(j < 0 ? (d > 0 ? STEPS.length - 1 : 0) : j);
  }
  const abToggle = () => setThr(AB_I < 0 ? STEPS.length - 1 : thrI === AB_I ? AB_I - 1 : AB_I); // форсаж вкл / выкл (без форсажа - верхняя ступень)
  function slBuild() {
    const ab = AB_I >= 0, Y = (v) => v * (ab ? 1 - SL_AB : 1) * 100;
    slEl.innerHTML = `<i class="fill"></i>${ab ? `<i class="abz" style="height:${SL_AB * 100}%"><b>${tr('Ф')}</b></i>` : ''}`
      + STEPS.slice(1, regN()).map((v) => `<i class="dt" style="bottom:${Y(v)}%"></i><i class="dt r" style="bottom:${Y(v)}%"></i><i class="dl" style="bottom:${Y(v)}%">${Math.round(v * 100)}</i>`).join('') + '<i class="th"></i>';
    slEl._k = null; slEl._th = slEl.querySelector('.th'); slEl._fill = slEl.querySelector('.fill');
  }
  function slDraw() { // ручка и заливка по текущему газу
    if (!slEl._th) return;
    const ab = abOn(), v = thrVal(), k = `${ab}|${v}|${STEPS.length}`; if (slEl._k === k) return; slEl._k = k;
    const y = ab ? 1 - SL_AB / 2 : v * (AB_I >= 0 ? 1 - SL_AB : 1);
    slEl._th.style.bottom = (y * 100).toFixed(2) + '%'; slEl._th.textContent = ab ? tr('Ф') : Math.round(v * 100); slEl._th.classList.toggle('ab', ab);
    slEl._fill.style.height = (Math.min(y, 1 - (AB_I >= 0 ? SL_AB : 0)) * 100).toFixed(2) + '%';
  }
  const slAt = (e) => {
    const b = slEl.getBoundingClientRect(), k = 1 - (e.clientY - b.top) / b.height;
    if (AB_I >= 0 && k > 1 - SL_AB * 0.45) { if (thrI !== AB_I || thrFree !== null) { thrI = AB_I; thrFree = null; click(); } }
    else { const v = Math.round(clamp(k / (AB_I >= 0 ? 1 - SL_AB : 1), 0, 1) * 100) / 100; thrFree = v; thrI = thrNear(v); }
    slDraw();
  };
  slEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!live() || slSid !== null) return; slSid = e.pointerId; slEl.setPointerCapture(e.pointerId); slAt(e); });
  slEl.addEventListener('pointermove', (e) => { if (e.pointerId === slSid) slAt(e); });
  const slEnd = (e) => { if (e.pointerId !== slSid) return; slSid = null; if (thrFree !== null && Math.abs(STEPS[thrI] - thrFree) <= SL_SNAP + 1e-6) { thrFree = null; click(); slDraw(); } }; // у засечки - встаёт на ступень
  slEl.addEventListener('pointerup', slEnd); slEl.addEventListener('pointercancel', slEnd); slEl.addEventListener('lostpointercapture', slEnd);
  thrBuild(false);
  let thrKeyS = '';
  function thrBtn() { // кнопка газа: значок, подпись и ряд квадратиков по ступеням (закрашены не выше текущей; форсаж - золотой)
    const v = thrVal(), tt = abOn() ? tr('форсаж') : `${Math.round(v * 100)}%`, k = tt + '|' + thrI + '|' + STEPS.join(); if (k === thrKeyS) return; thrKeyS = k;
    const tb = $('tThr'); tb.innerHTML = `${ico('throttle')}<small>${tt}</small><span class="pips">${STEPS.map((x, i) => (i === 0 ? '' : `<i class="${i === AB_I ? 'ab' : ''}${i === AB_I ? (thrI === AB_I ? ' on' : '') : x <= v + 1e-6 ? ' on' : ''}" style="left:${i === AB_I ? 100 : (x * 82).toFixed(1)}%"></i>`)).join('')}</span>`;
    tb.title = tr('Газ'); tb.classList.toggle('ab', abOn()); $('tAB').classList.toggle('on', abOn());
  }

  // ── ручка (плавающая, слева; вверх - нос вверх) и крестовина (▲▼ тангаж, ⟲⟳ крен: по удержанию или с фиксацией, как в Настройках основной игры) ──
  const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 }, zone = $('stickZone'), knob = $('stickKnob');
  const place = () => { knob.style.left = (stick.x0 + stick.x * 70 - 28) + 'px'; knob.style.top = (stick.y0 + stick.y * 70 - 28) + 'px'; };
  // наведение камерой (Mark 2026-12-02, как «Вылет» на телефоне): палец в любом свободном месте ведёт взгляд, самолёт сам поворачивает за ним (stand.js aimSteer);
  // крестовина и клавиши - точная правка курса (пока нажаты - взгляд держится за носом). Обзор (кнопка «глаз» / L): палец водит камеру, самолёт держит курс.
  // aim / free - направление в мире (yaw - как у craft, pitch - вверх +)
  const aim = { yaw: 0, pitch: 0, id: null, x: 0, y: 0 }, free = { on: false, yaw: 0, pitch: 0, id: null, x: 0, y: 0 };
  const aimOn = () => IS_TOUCH && S.aim !== false; /* как «Вылет»: наведение камерой - на сенсорном экране (Настройки → «Самолёт»), на ПК мышь осматривает */
  const aimDrag = (dx, dy) => { const kk = 0.0042 * (S.stick || 1); aim.yaw -= dx * kk; aim.pitch = clamp(aim.pitch - dy * kk * inv, -1.2, 1.2); };
  const freeDrag = (dx, dy) => { const kk = 0.005 * (S.stick || 1); free.yaw -= dx * kk; free.pitch = clamp(free.pitch - dy * kk, -1.3, 1.3); };
  function freeLook(on, from) {
    if (on === free.on) return; free.on = on; free.id = null;
    if (on && from) { free.yaw = from.yaw; free.pitch = from.pitch; }
    $('tLook').classList.toggle('on', on); if (onMsg) onMsg(on ? tr('Обзор: ведите пальцем - камера осматривается, самолёт держит курс') : tr('Камера - снова за самолётом'));
  }
  zone.addEventListener('pointerdown', (e) => {
    if (!live()) return;
    if (free.on || aimOn()) { const o = free.on ? free : aim; if (o.id === null) { o.id = e.pointerId; o.x = e.clientX; o.y = e.clientY; zone.setPointerCapture(e.pointerId); } return; }
    if (stick.id !== null) return; stick.id = e.pointerId; stick.x0 = e.clientX; stick.y0 = e.clientY; stick.x = stick.y = 0; zone.setPointerCapture(e.pointerId); knob.style.display = 'block'; place(); });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId === free.id) { freeDrag(e.clientX - free.x, e.clientY - free.y); free.x = e.clientX; free.y = e.clientY; return; }
    if (e.pointerId === aim.id) { aimDrag(e.clientX - aim.x, e.clientY - aim.y); aim.x = e.clientX; aim.y = e.clientY; return; }
    if (e.pointerId !== stick.id) return; stick.x = clamp((e.clientX - stick.x0) / 70, -1, 1); stick.y = clamp((e.clientY - stick.y0) / 70, -1, 1); place(); });
  const stickEnd = (e) => { if (e.pointerId === free.id) free.id = null; if (e.pointerId === aim.id) aim.id = null; if (e.pointerId !== stick.id) return; stick.id = null; stick.x = stick.y = 0; knob.style.display = 'none'; };
  zone.addEventListener('pointerup', stickEnd); zone.addEventListener('pointercancel', stickEnd);
  const pad = { x: 0, y: 0 }, padHold = { x: null, y: null }, padLat = { x: 0, y: 0 }, padEl = $('tPad');
  const padArms = { u: padEl.querySelector('.pu'), d: padEl.querySelector('.pd'), l: padEl.querySelector('.pl'), r: padEl.querySelector('.pr') };
  const padShow = () => { padArms.r.classList.toggle('on', pad.x > 0); padArms.l.classList.toggle('on', pad.x < 0); padArms.u.classList.toggle('on', pad.y > 0); padArms.d.classList.toggle('on', pad.y < 0); };
  const padTap = (ax) => (ax === 'x' ? S.padRoll : S.padPitch) === 'tap';
  function padTick() { // итог по осям на этот кадр
    let ch = false;
    for (const ax of ['x', 'y']) { const h = padHold[ax]; let v; if (padTap(ax)) v = padLat[ax]; else { padLat[ax] = 0; v = h ? h.d : 0; } if (pad[ax] !== v) { pad[ax] = v; ch = true; } }
    if (ch) padShow();
  }
  function padReset() { pad.x = pad.y = 0; padLat.x = padLat.y = 0; padHold.x = padHold.y = null; padPt.clear(); padShow(); }
  // Mark 2026-12-06: «нельзя одновременно использовать несколько кнопок крена и тангажа» - каждый палец на кресте сам по себе: крен и тангаж
  // разными пальцами или одним по диагонали; палец можно вести по кресту (кнопка под ним меняется). padHold[ax] - последний палец по оси
  const padPt = new Map(); // pointerId → { x: -1|0|1, y: -1|0|1 }
  const padDir = (e) => { const b = padEl.getBoundingClientRect(), dx = (e.clientX - b.left) / b.width - 0.5, dy = (e.clientY - b.top) / b.height - 0.5, ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax < 0.17 && ay < 0.17) return null; const diag = Math.min(ax, ay) > Math.max(ax, ay) * 0.55; /* у диагонали (±30°) - обе оси */
    return { x: ax >= ay || diag ? (dx > 0 ? 1 : -1) : 0, y: ay > ax || diag ? (dy < 0 ? 1 : -1) : 0 }; };
  const padHoldSet = () => { for (const ax of ['x', 'y']) { padHold[ax] = null; for (const [id, d] of padPt) if (d[ax]) padHold[ax] = { id, d: d[ax] }; } };
  padEl.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation(); if (!live()) return;
    const d = padDir(e); if (!d) { padReset(); click(); return; } // тап в середину - всё выключить
    for (const ax of ['x', 'y']) if (d[ax] && padTap(ax)) padLat[ax] = padLat[ax] === d[ax] ? 0 : d[ax]; // с фиксацией: та же кнопка - выкл, противоположная - переключение
    if (!padTap('x') || !padTap('y')) { padPt.set(e.pointerId, { x: padTap('x') ? 0 : d.x, y: padTap('y') ? 0 : d.y }); padHoldSet(); try { padEl.setPointerCapture(e.pointerId); } catch (_) { /* палец уже ушёл */ } }
    padTick(); click();
  });
  padEl.addEventListener('pointermove', (e) => { if (!padPt.has(e.pointerId)) return; const d = padDir(e) || { x: 0, y: 0 }; padPt.set(e.pointerId, { x: padTap('x') ? 0 : d.x, y: padTap('y') ? 0 : d.y }); padHoldSet(); padTick(); });
  const padUp = (e) => { if (!padPt.delete(e.pointerId)) return; padHoldSet(); padTick(); };
  padEl.addEventListener('pointerup', padUp); padEl.addEventListener('pointercancel', padUp); padEl.addEventListener('lostpointercapture', padUp);

  // ── кнопки действий ──
  const tap = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (live()) fn(); });
  tap('tFire', () => { if (onFire) onFire(); }); tap('tLock', () => { if (onLock) onLock(); }); tap('tWpn', () => { if (onWeapon) onWeapon(-1); }); tap('tCam', () => { if (onCam) onCam(); });
  tap('tThr', thrStep); tap('tAB', abToggle); tap('tGear', () => { gearReq = true; click(); }); tap('tFlap', () => { flapReq = true; click(); }); tap('tLook', () => { freeLook(!free.on, onLookFrom ? onLookFrom() : null); click(); });
  const cmSrc = new Set(), cmSet = (src, on) => { const was = cmSrc.size > 0; if (on) cmSrc.add(src); else cmSrc.delete(src); if (onCm && (cmSrc.size > 0) !== was) onCm(cmSrc.size > 0); }; // ловушки: зажата - очередью (серия в combat.js)
  { const b = $('tFlare'); b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (live()) cmSet('btn', true); }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => cmSet('btn', false)); }
  { const b = $('tBrake'); b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (live()) { brakeBtn = true; b.classList.add('on'); } }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => { brakeBtn = false; b.classList.remove('on'); }); }
  $('wpn').addEventListener('pointerdown', (e) => { e.stopPropagation(); if (!live()) return; const r = e.target.closest('[data-w]'); if (onWeapon) onWeapon(r ? +r.dataset.w : -1); click(); }); // тап по строке оружия - выбрать его, мимо - следующее
  tap('tBino', () => { if (onBino) onBino(); click(); }); tap('tHelp', () => { if (onHelp) onHelp(); });
  $('tabBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (!active) return; tabShow(!tabOn); click(); });
  // «Покинуть технику»: первое нажатие - кнопка становится «Подтвердить» на 3 с, второе - самолёт уничтожен (как потеря); отдельного окна нет
  let leaveArm = 0; const lvEl = $('pauseLeave');
  const lvDraw = () => { const a = performance.now() < leaveArm; lvEl.classList.toggle('arm', a); lvEl.innerHTML = a ? `${ico('ok')}${tr('Подтвердить')}` : tr('Покинуть технику'); };
  lvEl.onclick = () => { click(); if (performance.now() < leaveArm) { leaveArm = 0; lvDraw(); if (onLeave) onLeave(); return; } leaveArm = performance.now() + 3000; lvDraw(); setTimeout(lvDraw, 3050); }; lvDraw();
  $('pauseSupport').onclick = () => { click(); if (onSupport) onSupport(); };
  $('resumeBtn').onclick = () => { if (onPause) onPause(); }; $('pauseExit').onclick = () => { if (onExit) onExit(); }; $('pauseEnd').onclick = () => { if (onEnd) onEnd(); }; /* «Завершить бой» - итоги сразу (как в «Вылете») */
  // своя раскладка кнопок (Mark 2026-12-02): места, размер и прозрачность - редактор из паузы (layout.js), хранится отдельно от «Вылета»
  useLayoutSet('fortuna_avia_layout', { avia: { name: tr('Авиа бой'), btns: { tBino: tr('Бинокль'), tHelp: tr('Нужна помощь'), tFire: tr('Пуск'), tThr: tr('Газ'), tThrS: tr('Ползунок газа'), tAB: tr('Форсаж'), tFlare: tr('Ловушки'), tLock: tr('Захват'), tCam: tr('Камера'), tLook: tr('Обзор'), tGear: L10N.gear, tFlap: tr('Закрылки'), tBrake: tr('Тормоз'), tPad: tr('Крестовина') } } });
  $('pauseLayout').textContent = tr('Расположение и размер кнопок…'); $('pauseLayout').onclick = () => { click(); openLayoutEditor(() => {}); };
  $('againBtn').onclick = () => { if (onAgain) onAgain(); }; $('endExit').onclick = () => { if (onExit) onExit(); };

  // ── клавиши ПК: стрелки - тангаж и крен, A / D - крен, W / S - газ ступенями, Shift - форсаж, B - тормоз (держать), G - шасси, Пробел / F - пуск, Q / Tab - оружие,
  // R - захват (следующая цель), X / C (держать) - ловушки, V - камера, Esc / P - пауза; Tab (держать) - таблица боя, N - бинокль, H - нужна помощь (Mark 2026-12-06) ──
  const keys = new Set(), k = (...c) => c.some((x) => keys.has(x));
  function onKey(e, down) {
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    const c = e.code;
    if (!down) { keys.delete(c); if (c === 'KeyX' || c === 'KeyC') cmSet(c, false); if (c === 'Tab') tabShow(false); return; }
    if (supOpen()) return; // окно «Поддержка» поверх паузы: Esc закрывает его (support-ui.js), клавиши боя - не нужны
    if (c === 'Escape' || c === 'KeyP') { if (!e.repeat && onPause) onPause(); return; }
    if (!live()) return;
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) e.preventDefault();
    if (e.repeat) return; keys.add(c);
    switch (c) {
      case 'Space': case 'KeyF': if (onFire) onFire(); break;
      case 'KeyQ': if (onWeapon) onWeapon(-1); break;
      case 'Tab': tabShow(true); break;
      case 'KeyN': if (onBino) onBino(); break;
      case 'KeyH': if (onHelp) onHelp(); break;
      case 'KeyR': if (onLock) onLock(); break;
      case 'KeyW': thrKey(1); break; case 'KeyS': thrKey(-1); break;
      case 'ShiftLeft': case 'ShiftRight': abToggle(); break;
      case 'KeyG': gearReq = true; break;
      case 'KeyZ': flapReq = true; break;
      case 'KeyX': case 'KeyC': cmSet(c, true); break;
      case 'KeyV': if (onCam) onCam(); break;
      case 'KeyL': freeLook(!free.on, onLookFrom ? onLookFrom() : null); break;
    }
  }
  addEventListener('keydown', (e) => onKey(e, true)); addEventListener('keyup', (e) => onKey(e, false));
  addEventListener('blur', () => { keys.clear(); cmSrc.clear(); if (onCm) onCm(false); brakeBtn = false; if (IS_TOUCH === false) tabShow(false); }); // окно потеряло фокус - keyup мог не прийти

  // ── лента справа (Mark 2026-12-06: «все сбития - в правую свободную сторону ... на небольшой срок кто что сбил и чем»): «кто [чем] кого», цвет -
  // по команде (своя - синий, противник - красный), до 6 строк, каждая гаснет за ~6 с. Место - под верхними кнопками (или окном «ТВ»), не ниже кнопок справа ──
  const MY = (() => { try { const a = aviaAccount(); return (a && (a.nick || a.login)) || ''; } catch (_) { return ''; } })();
  const feedEl = document.createElement('div'); feedEl.id = 'avFeed'; document.body.appendChild(feedEl);
  const FEED_T = 6000; let feedRows = [], feedAt = 0, feedMax = 6;
  function feed(f) {
    const nm = (t, team) => (t ? `<b class="t${team < 0 ? 'n' : team}${t === (MY || tr('Вы')) ? ' me' : ''}">${esc(t)}</b>` : '');
    const el = document.createElement('div'); el.className = 'fr' + (f.help ? ' hp' : '');
    if (f.hit) el.className += ' hit'; /* попадание без уничтожения: тусклее и на 2 с; уничтожение - значок цели */
    el.innerHTML = f.help ? `${ico('help')}<b>${esc(f.s)}</b>` : `${nm(f.a, f.at)}${f.w ? `<i>${esc(f.w)}</i>` : ''}${nm(f.v, f.vt)}${f.hit ? '' : ico('target')}${f.pts ? `<u>+${f.pts}</u>` : ''}`;
    feedEl.appendChild(el); feedRows.push({ el, t: performance.now(), a: 1, T: f.hit ? 2000 : FEED_T }); while (feedRows.length > feedMax) feedRows.shift().el.remove();
  }
  const rectOf = (id) => { const e = $(id), r = e && e.getBoundingClientRect(); return r && r.width > 0 ? r : null; };
  function feedPlace() { // верх - под кнопками справа сверху и окном «ТВ» (если оно на пути); низ - над кнопками и СПО справа: сколько строк влезает
    const W = innerWidth, pr = rectOf('pause'), right = pr ? Math.round(W - pr.right) : 10, xr = W - right, line = IS_TOUCH ? 17 : 20;
    let top = 0, maxW = Math.round(Math.min(IS_TOUCH ? 250 : 330, W * 0.36));
    for (const id of ['pause', 'mute', 'mapBtn', 'tabBtn']) { const r = rectOf(id); if (r && r.left > W * 0.5) top = Math.max(top, r.bottom); }
    const pod = rectOf('podBox'); if (pod && pod.right > xr - maxW && pod.top < top + 40) { const room = xr - pod.right - 8; if (room >= 130) maxW = room; else top = Math.max(top, pod.bottom); } /* «ТВ»: сбоку, если хватает места, иначе под ним */
    top = Math.round(top + 6); let bottom = innerHeight - 8;
    for (const e of document.querySelectorAll('.tb, #rwr, #svc')) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.bottom > top && r.right > xr - maxW && r.left < xr) bottom = Math.min(bottom, r.top - 6); }
    feedMax = Math.max(1, Math.min(6, Math.floor((bottom - top) / line)));
    feedEl.style.top = top + 'px'; feedEl.style.right = right + 'px'; feedEl.style.maxWidth = maxW + 'px';
    while (feedRows.length > feedMax) feedRows.shift().el.remove();
  }
  function feedTick() {
    const now = performance.now();
    for (let i = feedRows.length - 1; i >= 0; i--) if (now - feedRows[i].t > feedRows[i].T) { feedRows[i].el.remove(); feedRows.splice(i, 1); } /* у строки свой срок: попадание 2 с, сбитие 6 с */
    for (const r of feedRows) { const a = Math.round(Math.min(1, (r.T - (now - r.t)) / (r.T < FEED_T ? 400 : 800)) * 20) / 20; if (r.a !== a) { r.a = a; r.el.style.opacity = String(a); } }
    if (now - feedAt > 500) { feedAt = now; feedPlace(); }
  }
  // ── таблица боя (Mark 2026-12-06: «условный Таб боя ... даже в оффлайне»): держать Tab на ПК, кнопка «Игроки» на телефоне; две команды, свой ряд выделен ──
  const tabEl = document.createElement('div'); tabEl.id = 'avTab'; document.body.appendChild(tabEl);
  tabEl.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (IS_TOUCH) tabShow(false); });
  let tabOn = false, tabAt = 0;
  function tabShow(on) { on = !!on && !!tab; if (on === tabOn) return; tabOn = on; tabEl.classList.toggle('on', on); $('tabBtn').classList.toggle('on', on); if (on) tabDraw(); }
  function tabDraw() {
    tabAt = performance.now(); const T = tab && tab(); if (!T) { tabEl.innerHTML = ''; return; }
    const cols = [['k', 'jet', tr('Сбито')], ...(T.war ? [['obj', 'target', tr('Объекты базы')], ['sam', 'samLauncher', tr('ЗРК')], ['int', 'capCruise', tr('Перехваты')]] : []), ['d', 'close', tr('Потери')]];
    const head = `<div class="tr th"><span></span><span></span>${cols.map(([, i, t]) => `<span title="${t}">${ico(i)}</span>`).join('')}<span title="${tr('Очки')}">${ico('star')}</span></div>`;
    const team = (t) => `<div class="tm t${t}"><h4><b>${esc(T.sides[t])}</b><u>${T.score[t]}</u></h4>${head}${T.rows.filter((r) => r.team === t).sort((a, b) => b.score - a.score || b.k - a.k)
      .map((r) => `<div class="tr${r.me ? ' me' : ''}${r.out ? ' out' : ''}"><b>${esc(r.name)}</b><span class="pl">${esc(r.plane)}</span>${cols.map(([k]) => `<span>${r[k] || 0}</span>`).join('')}<span class="sc">${r.score}</span></div>`).join('')}</div>`;
    tabEl.style.setProperty('--nc', cols.length); tabEl.innerHTML = team(0) + team(1);
  }
  function supOpen() { const w = $('supWin'); return !!(w && w.classList.contains('on')); }
  // кнопки «Бинокль» (видна, пока летит своё оружие) и «Нужна помощь» (кольцо - отсчёт до новой помощи), «Покинуть технику» в паузе - по extra()
  let lvOk = true;
  function extraTick() {
    const x = extra && extra(); if (!x) return;
    const bb = $('tBino'), bs = x.bino || {}; if (bb._c !== !!bs.can) { bb._c = !!bs.can; bb.classList.toggle('show', bb._c); } if (bb._o !== !!bs.on) { bb._o = !!bs.on; bb.classList.toggle('on', bb._o); }
    const hb = $('tHelp'), hl = x.helpOff ? HELP_CD : x.help || 0, hk = `${!!x.helpOff}|${Math.round(hl * 4)}`;
    if (hb._k !== hk) { hb._k = hk; hb.classList.toggle('off', !!x.helpOff); hb.classList.toggle('cd', hl > 0); hb.style.setProperty('--hb', `${Math.round((1 - hl / HELP_CD) * 360)}deg`); }
    if (hb._h !== !!x.helpHide) { hb._h = !!x.helpHide; hb.style.visibility = hb._h ? 'hidden' : ''; } /* сбит / бой окончен - кнопки нет */
    lvOk = x.leave !== false;
  }
  if (onSupport === null) $('pauseSupport').style.display = 'none';

  // ── «Табло» (как air.js hudPart): каждая часть - свой блок, переписывается, только когда изменилась ──
  const hudEl = {}; $('wpn').textContent = '';
  function hudPart(key, html, cls = '') {
    let e = hudEl[key]; if (!e) { e = hudEl[key] = document.createElement('div'); $('wpn').appendChild(e); }
    if (e._c !== cls) { e._c = cls; e.className = cls; }
    if (e._h !== html) { e._h = html; e.innerHTML = html; e.style.display = html ? '' : 'none'; }
  }
  const mmss = (s) => `${Math.max(0, Math.floor(s / 60))}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;
  let msgOn = false, warnOn = false;
  let lastSort = 0, lastSortMax = 0;
  function hud(d) {
    lastSort = d.sorties; lastSortMax = d.sortiesMax || 0;
    feedTick(); extraTick(); if (tabOn && performance.now() - tabAt > 500) tabDraw(); /* лента, таблица, бинокль и помощь (Mark 2026-12-06) */
    hudPart('a', `<div class="c"><s>${tr('Скорость')}</s><b>${Math.round(d.v)}</b>${d.ab ? `<span class="ab">${tr('Ф')}</span>` : ''}</div><div class="c"><s>${tr('Высота')}</s><b>${Math.round(d.h)}</b></div><div class="c"><s>${tr('Газ')}</s><b>${Math.round(d.thrPct)}<small>%</small></b></div>`, 'g3');
    hudPart('b', `<div class="c"><s>${tr('Время')}</s><b>${mmss(d.time)}</b></div><div class="c"><s>${tr('Очки')}</s><b>${d.score}</b></div><div class="c"><s>${tr('Вылеты')}</s><b>${d.sorties}<small>/${d.sortiesMax || 3}</small></b></div>`, 'g3');
    hudPart('ws', d.weapons.map((w, i) => `<span class="w${w.sel ? ' sel' : ''}${w.count > 0 ? '' : ' out'}" data-w="${i}">${w.key ? `<img src="${w.img || `airdef/thumbs/aam_${w.key}.webp?v=20261201a`}" alt="" onerror="this.remove()">` : ''}<b>${w.name}</b>${!(w.count > 0) && d.rearmT > 0 ? `<span class="rs">${ico('rotCw', 'ii')}${Math.ceil(d.rearmT)}</span>` : ''}<u>${w.count}</u></span>`).join(''), 'ws');
    hudPart('st', d.st || '&nbsp;', 'st' + (d.hit ? ' hit' : ''));
    const cnt = [`<span>${ico('flares', 'ii')}${d.cm}</span>`, `<span>${tr('сбито {0}', [d.kills])}</span>`, `<span>${tr('потеряно {0}', [d.deaths])}</span>`];
    if (d.rearm) cnt.push(`<span class="dim">${d.rearm === 1 ? tr('перезарядка ×1') : `${tr('перезарядка')} ×${d.rearm}`}</span>`); /* «Аркада» - две перезарядки в воздухе */
    if (d.ghost > 0) cnt.push(`<span class="gh">${tr('«призрак» {0} с', [Math.ceil(d.ghost)])}</span>`);
    if (d.fuel !== undefined) cnt.push(`<span class="full"><b style="color:${d.fuel < 0.1 ? '#ff8f7a' : d.fuel < 0.25 ? '#fde68a' : '#e7f0ea'}">${tr('топливо {0} %', [Math.max(0, Math.round(d.fuel * 100))])}</b></span>`); /* топливо (combat.js fuelBurn): жёлтое - пора домой, красное - на исходе */
    if (d.hull < 100) cnt.push(`<span class="full"><b style="color:${d.hull < 35 ? '#ff8f7a' : '#fde68a'}">${tr('корпус')} ${Math.max(0, Math.round(d.hull))} %</b>${d.dmg ? ` <span class="dim">· ${d.dmg}</span>` : ''}</span>`);
    { /* кольцо ремонта / перезарядки по центру внизу (#svc): ремонт на площадке 30 с, перезарядка в воздухе 10 с */
      const el = $('svc'), rp = d.repair > 0, ra = !rp && d.rearmT > 0, on = rp || ra;
      if (el && (on || el.classList.contains('on'))) { el.classList.toggle('on', on); el.classList.toggle('air', ra);
        if (on) { const left = rp ? d.repair : d.rearmT, tot = rp ? (d.repairMax || 30) : 10, p = clamp(1 - left / tot, 0, 1), k = `${Math.ceil(left)}|${rp}`;
          el.querySelector('.pg').style.strokeDashoffset = String(169.6 * (1 - p));
          if (el._k !== k) { el._k = k; el.querySelector('b').textContent = Math.ceil(left); el.querySelector('em').textContent = rp ? tr('ремонт и пополнение') : tr('перезарядка'); } } } }
    hudPart('cm', cnt.join(''), 'cm');
    // кнопка «Пуск»: название и число ×N выбранного оружия, заливка по часовой - перезарядка единственной подвески (rearmT из 10 с)
    const sw = d.weapons.find((w) => w.sel), b = $('tFire'), n = sw ? sw.count : 0, rl = !n && d.rearmT > 0, p = rl ? clamp(1 - d.rearmT / 10, 0, 1) : n > 0 ? 1 : 0, fk = `${sw ? sw.name : ''}|${n}|${rl ? Math.ceil(d.rearmT) : ''}|${Math.round(p * 60)}`;
    if (b._k !== fk) { b._k = fk; const sp = b.firstChild; sp.querySelector('small').textContent = sw ? sw.name : ''; sp.querySelector('em').textContent = rl ? tr('×{0}с', [Math.ceil(d.rearmT)]) : `×${n}`; b.style.setProperty('--fb', `${Math.round(p * 360)}deg`); b.classList.toggle('dry', !n && !rl); }
    const m = $('msg'), mt = d.msg || ''; if (mt) { if (m.textContent !== mt) m.textContent = mt; if (!msgOn) { m.style.display = 'block'; msgOn = true; } } else if (msgOn) { m.style.display = 'none'; msgOn = false; }
    const w = $('warn'); if (d.warn) { w.textContent = d.warn; w.classList.toggle('amb', !d.warnRed); if (!warnOn) { w.style.display = 'block'; warnOn = true; } } else if (warnOn) { w.style.display = 'none'; warnOn = false; }
  }

  // ── СПО (как air.js drawRwr): список { b - азимут от носа, рад, + влево; state: 'search' | 'track' | 'launch'; code - метка }, ракеты mws: [{ b }] ──
  const rc = $('rwr'), rx2 = rc.getContext('2d');
  function rwr(list, mws, plane, side) {
    const S2 = rc.width, c = S2 / 2, t = performance.now() / 1000;
    if (plane && drawRwrScope(rx2, S2, plane, side, list, mws, t)) return; /* свой экран СПО у самолёта (scopes.js); пока картинки грузятся - прежний круг */
    rx2.clearRect(0, 0, S2, S2);
    rx2.fillStyle = 'rgba(0,18,8,.55)'; rx2.beginPath(); rx2.arc(c, c, c - 2, 0, 7); rx2.fill();
    rx2.strokeStyle = 'rgba(140,255,170,.45)'; rx2.lineWidth = 2; for (const r of [0.33, 0.66, 0.98]) { rx2.beginPath(); rx2.arc(c, c, (c - 4) * r, 0, 7); rx2.stroke(); }
    rx2.font = `700 ${Math.round(S2 * 0.09)}px "Golos Text", -apple-system, sans-serif`; rx2.textAlign = 'center'; rx2.textBaseline = 'middle';
    for (const e of list) {
      if (e.state === 'launch' && Math.floor(t * 6) % 2) continue;
      const rr = (c - 14) * (e.state === 'launch' ? 0.3 : e.state === 'track' ? 0.6 : 0.88), x = c - Math.sin(e.b) * rr, y = c - Math.cos(e.b) * rr, col = e.state === 'search' ? '#9fffb8' : '#ff4d4d';
      rx2.fillStyle = col; rx2.fillText(e.code || '?', x, y);
      if (e.state !== 'search') { rx2.strokeStyle = col; rx2.beginPath(); rx2.arc(x, y, S2 * 0.08, 0, 7); rx2.stroke(); }
    }
    for (const e of mws) { const x = c - Math.sin(e.b) * (c - 9), y = c - Math.cos(e.b) * (c - 9); rx2.fillStyle = '#ff2d2d'; rx2.beginPath(); rx2.arc(x, y, S2 * 0.045, 0, 7); rx2.fill(); }
    rx2.fillStyle = '#9fffb8'; rx2.beginPath(); rx2.moveTo(c, c - 8); rx2.lineTo(c + 6, c + 7); rx2.lineTo(c - 6, c + 7); rx2.closePath(); rx2.fill();
  }

  return {
    // ввод на этот кадр; запрос шасси читается один раз
    state() {
      let rx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0), ry = ((k('ArrowUp') ? 1 : 0) - (k('ArrowDown') ? 1 : 0)) * inv;
      padTick(); rx += pad.x; ry += pad.y * inv; if (stick.id !== null) { rx += stick.x; ry -= stick.y * inv; }
      const g = gearReq, f = flapReq; gearReq = flapReq = false;
      return { rx: clamp(rx, -1, 1), ry: clamp(ry, -1, 1), rz: 0, thr: thrVal(), ab: abOn(), brake: k('KeyB') || brakeBtn, gear: g, flap: f, manual: !!(rx || ry) };
    },
    aim, free, aimOn, aimDrag, freeDrag, freeLook,
    // каждый кадр: смена набора кнопок (info.ground - на колёсах), газ и шасси на кнопках
    update(dt, info) {
      if (thrAbSrc !== !!hasAb()) thrBuild(true);
      if (info.ground) tAir = 0; else tAir += dt;
      const take = !!info.ground || tAir < TAKE_HOLD; if (take !== takeMode) { takeMode = take; B.classList.toggle('sTake', take); }
      thrBtn(); slDraw(); if (info.gear !== lastGear) { lastGear = info.gear; $('tGear').classList.toggle('on', !!info.gear); $('tGear').title = info.gear ? tr('Шасси выпущены') : tr('Шасси убраны'); }
      if (!!info.flaps !== lastFlap) { lastFlap = !!info.flaps; $('tFlap').classList.toggle('on', lastFlap); $('tFlap').title = lastFlap ? tr('Закрылки выпущены') : tr('Закрылки убраны'); }
    },
    hud, rwr, click, feed, myName: MY, /* лента справа: combat.js feedOut; имя игрока - аккаунт */
    // итоги боя: info - { why, score, kills, deaths } или null (скрыть); h - не нужен, кнопки заданы при создании
    over(info) { if (info) tabShow(false); if (info && info.teams) endView.online(info.teams, { myId: 'me', team: info.teams.myTeam }); else endView.single(info && { sorties: lastSort, sortiesMax: lastSortMax, ...info }); }, // бой с ботами - итог сторон (combat.js teamsEnd), обучение и уроки - «Разбор» // вылеты - из последнего кадра «Табло» (combat.js отдаёт их в hud)
    setPaused(p, quiet = false) { paused = !!p; $('pauseScr').classList.toggle('on', paused && !quiet); if (paused) { extraTick(); leaveArm = 0; lvDraw(); lvEl.style.display = lvOk ? '' : 'none'; tabShow(false); /* «Покинуть технику» - только когда есть что покидать */ /* quiet - пауза без окна (карточка урока «Обучения» поверх) */ keys.clear(); cmSrc.clear(); if (onCm) onCm(false); brakeBtn = false; stick.id = null; stick.x = stick.y = 0; knob.style.display = 'none'; padReset(); } },
    get paused() { return paused; },
    setActive(v) { active = !!v; },
    // новый вылет (самолёт возвращён на полосу): газ на ноль, шасси выпущены, взлётный набор; air - старт в воздухе (урок «Обучения»): газ - ближайшая ступень к air (0…1), боевой набор
    reset(air = null) { freeLook(false); aim.id = null; thrBuild(false); thrI = air === null ? 0 : thrNear(air); thrFree = null; slDraw(); padReset(); gearReq = flapReq = false; lastFlap = null; tAir = air === null ? 0 : TAKE_HOLD; takeMode = air === null; B.classList.toggle('sTake', takeMode); lastGear = null; },
  };
}
