// «Авиа бой»: обучение - короткие уроки по образцу учебника основных режимов (airdef/training.js). Список уроков - avia/lessons.js (его же
// показывает меню основной игры, вкладка «Обучение» → ветка «Авиа бой»); вход - avia.html?lesson=<id>&plane=mig29&load=base&atmo=clear&mode=arcade.
// Урок: карточка «Как это работает в игре» + «Типичные ошибки» (игра на паузе) → шаги с подсказками в панели сверху по центру (на телефоне
// ниже СПО: не закрывает «Табло» и кнопки), кнопка «?» в панели - пауза и снова карточка → «Урок пройден» (следующий урок, в меню, ещё раз).
// Проиграть нельзя: ракеты по игроку урона не наносят, учебное повреждение без гибели, подвеска пополняется, топливо не ниже 30 %, время боя
// и вылеты не идут, опыта нет (combat.js, train). Гибель (земля, жёсткая посадка, граница зоны) - урок с первого шага, без карточки.
// Учебные боты: мишени и нападающий летят прямо (combat.trainBot / trainShoot / trainLock / trainFlares), противники с ИИ боя - combat.trainFoes.
// Пройденный урок - localStorage fortuna_airdef_stats.lessons[id] = 1 (как menu.js lessonDone): в меню у урока галочка.
/* global THREE */
import { tr, LANG, L10N } from '../i18n.js?v=20261212a';
import { ico, iconize } from '../icons.js?v=20261212a';
import { dmgBrief } from '../sim/damage.js?v=20261212a';
import { AVIA_LESSONS, aviaLessonQuery } from './lessons.js?v=20261212a';

const STATS = 'fortuna_airdef_stats';
const DEC = LANG === 'en' ? '.' : ',';
const KM = (m) => tr('{0} км', [(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', DEC)]);
const K = (k) => `<b>${k}</b>`;
const wrapPI = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const li = (a) => a.map((t) => `<li>${t}</li>`).join('');
// карточка урока - как card() основного учебника
// карточка урока (Mark 2026-12-06: «более понятным, не таким перегруженным, с выделением основной задачи»): задача урока крупно, шаги плашками,
// три главных пункта; остальное и типичные ошибки - под «Подробнее»
const card = (title, how, errs) => ({ title, how, errs });

const CSS = `#trn{position:fixed;z-index:21;top:var(--top,10px);left:max(304px,calc(50% - 215px));width:430px;max-width:calc(100vw - 304px - 110px);box-sizing:border-box;padding:6px 10px 8px;background:rgba(9,12,9,.88);border:1px solid rgba(120,132,104,.9);color:#fff;font:500 13px/1.38 'Golos Text',-apple-system,system-ui,sans-serif;pointer-events:none;user-select:none;-webkit-user-select:none}
#trn.ok{border-color:#86efac}
body.podOn #trn{max-width:calc(100vw - 304px - min(30vw,380px) - max(14px,var(--sa-r,0px)) - 10px)}body.coarse.podOn #trn{max-width:calc(100vw - 304px - min(24vw,210px) - max(10px,var(--sa-r,0px)) - 146px)}
#trn .tdots{display:flex;gap:3px;margin:0 0 5px}#trn .tdots i{flex:1;height:3px;background:rgba(233,230,220,.2)}#trn .tdots i.d{background:#86efac}#trn .tdots i.c{background:#e8b04a}
#trn .trow{display:flex;align-items:center;justify-content:space-between;gap:8px}
#trn .tn{font:500 10.5px 'Oswald',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#e8b04a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#trn .thelp{pointer-events:auto;flex:none;width:26px;height:22px;padding:0;border:1px solid #e8b04a;background:rgba(232,176,74,.22);color:#f3c96f;font:600 14px/1 'Oswald',sans-serif;cursor:pointer}
#trn .ttl{display:block;font:500 18px/1.2 'Oswald',sans-serif;letter-spacing:.03em;margin:3px 0 3px;padding-left:8px;border-left:3px solid #e8b04a;color:#fff}#trn.ok .ttl{border-left-color:#86efac}
#trn .ttl .ii{width:1em;height:1em;vertical-align:-.15em;margin-right:5px;color:#86efac}
#trn .thn{color:#c9cdbd;font-size:12.5px}#trn .thn b{color:#f3c96f;font-weight:700}
#trn .tlv{color:#a9d2ff;font-weight:600}
body.coarse #trn{top:calc(max(4px,var(--sa-t,0px)) + 96px);left:max(232px,calc(50% - 190px));width:380px;max-width:calc(100vw - 244px - var(--sa-r,0px));padding:4px 8px 5px;font-size:11.5px;line-height:1.3}
body.coarse #trn .ttl{font-size:14px}body.coarse #trn .tn{font-size:9.5px}body.coarse #trn .thelp{width:24px;height:20px;font-size:13px}
body.train.coarse #warn{top:52%}body.train.coarse #msg{top:60%}
#lesson .card{position:relative}
#lessonBody{max-height:calc(100vh - 170px);max-height:calc(100dvh - 170px);overflow-y:auto;overscroll-behavior:contain}body.coarse #lessonBody{max-height:calc(100vh - 130px);max-height:calc(100dvh - 130px)}
#lessonBody{text-align:left;font-size:13px;line-height:1.55}
#lessonBody .lgoal{border-left:3px solid #e8b04a;background:rgba(232,176,74,.12);padding:7px 10px 8px;margin:2px 0 8px}
#lessonBody .lgoal i{display:block;font:500 10.5px 'Oswald',sans-serif;font-style:normal;letter-spacing:.14em;text-transform:uppercase;color:#e8b04a}
#lessonBody .lgoal b{display:block;font:500 18px/1.25 'Oswald',sans-serif;letter-spacing:.02em;color:#fff}
#lessonBody ol.lsteps{display:flex;flex-wrap:wrap;gap:4px;list-style:none;padding:0;margin:0 0 9px;counter-reset:s}
#lessonBody ol.lsteps li{counter-increment:s;margin:0;padding:2px 8px 2px 3px;border:1px solid rgba(120,132,104,.7);font-size:12px;line-height:18px;color:#dfe3d3;display:flex;gap:5px;align-items:center}
#lessonBody ol.lsteps li::before{content:counter(s);display:inline-grid;place-items:center;width:16px;height:16px;background:rgba(233,230,220,.14);font:600 11px 'Oswald',sans-serif}
#lessonBody ol.lsteps li.d{border-color:rgba(134,239,172,.7);color:#86efac}#lessonBody ol.lsteps li.d::before{background:rgba(134,239,172,.25)}
#lessonBody ol.lsteps li.c{border-color:#e8b04a;color:#fff}#lessonBody ol.lsteps li.c::before{background:#e8b04a;color:#17190f}
#lessonBody details{margin:2px 0 6px}#lessonBody summary{cursor:pointer;font:500 12px 'Oswald',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#e8b04a;list-style:none}#lessonBody summary::before{content:'+ '}#lessonBody details[open] summary::before{content:'− '}
#lessonBody .dim{color:#9aa08f;font-size:12px}
#lessonBody h4{margin:10px 0 3px;font:500 12.5px 'Oswald',sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#e8b04a}
#lessonBody p{margin:0 0 6px}#lessonBody ul{margin:0 0 6px;padding-left:20px}#lessonBody li{margin-bottom:4px}#lessonBody b{color:#f3c96f;font-weight:600}
#lesson .lbtns{position:sticky;bottom:-1px;display:flex;gap:8px;flex-wrap:wrap;padding:10px 0 2px;background:inherit}
#lesson .lbtns .btn{flex:1 1 140px;margin:0}#lesson .lbtns .btn[hidden]{display:none}
body.coarse #lesson .card{padding:12px 14px 10px}body.coarse #lesson h1{font-size:19px}body.coarse #lessonBody{font-size:12px;line-height:1.42}body.coarse #lessonBody h4{margin-top:6px}
body.coarse #lesson .lbtns .btn{padding:9px 10px;flex-basis:110px}`; /* карточка - классы окон avia.html (.screen, .card, .btn), текст - как #lessonBody airdef.html */

// combat - createCombat (combat.js, train: true); plane - createPlane; ground(x, z) - высота земли; home - площадка своего аэродрома { x, z, w, d, a };
// runway - старт на полосе { x, z, hdg }; touch - сенсорные подписи; sens - настройки управления основной игры; lesson - id урока (avia/lessons.js);
// hold(on) - пауза без окна паузы (карточка); view() → { look, cam } - обзор камерой; onExit - выход в меню
export function createTraining({ combat, plane, ground, home = null, runway, touch = false, sens = {}, lesson = null, onExit = null, hold = () => {}, view = () => ({ look: 0, cam: 0 }), map = () => null }) {
  const P = plane.craft, V = new THREE.Vector3(), V2 = new THREE.Vector3();
  const css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css); document.body.classList.add('train');
  const el = document.createElement('div'); el.id = 'trn';
  el.innerHTML = '<div class="tdots"></div><div class="trow"><span class="tn"></span><button class="thelp" tabindex="-1">?</button></div><b class="ttl"></b><div class="thn"></div><div class="tlv"></div>';
  document.body.appendChild(el);
  const $q = (c) => el.querySelector(c), dotsEl = $q('.tdots'), nEl = $q('.tn'), helpEl = $q('.thelp'), ttlEl = $q('.ttl'), hnEl = $q('.thn'), lvEl = $q('.tlv');
  helpEl.title = tr('Урок: задание и подсказки');
  // окно урока: карточка перед уроком, по «?» и «Урок пройден» (классы окон avia.html)
  const scr = document.createElement('div'); scr.className = 'screen'; scr.id = 'lesson';
  scr.innerHTML = '<div class="card"><h1 id="lessonTitle"></h1><div class="sub" id="lessonSub"></div><div id="lessonBody"></div><div class="lbtns"><button class="btn" id="lessonGo"></button><button class="btn alt" id="lessonAgain"></button><button class="btn alt" id="lessonMenu"></button></div></div>';
  document.body.appendChild(scr);
  const $s = (id) => scr.querySelector('#' + id), goEl = $s('lessonGo'), againEl = $s('lessonAgain'), menuEl = $s('lessonMenu');
  { const pe = document.getElementById('pauseEnd'); if (pe) pe.style.display = 'none'; } /* «Завершить бой» - не в уроке */
  // кнопки панели - по нажатию (не click): фокус на них не уходит, пробел и Enter боя их не нажимают
  const press = (b, f) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); f(); });
  const tapB = (b, f) => b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); f(); });

  const fwdOf = (o, out) => { const cp = Math.cos(o.pitch); return out.set(-Math.sin(o.yaw) * cp, Math.sin(o.pitch), -Math.cos(o.yaw) * cp); };
  const clock = (p) => { /* где точка p относительно носа, в часах (как СПО) */ const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), dx = p.x - P.pos.x, dz = p.z - P.pos.z, a = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz); return ((Math.round(a / (Math.PI / 6)) % 12) + 12) % 12 || 12; };
  const where = (p, d) => tr('{0}, на {1} ч', [KM(d), clock(p)]);
  const myMsl = () => combat.battle.missiles.some((m) => !m.dead && m.owner === P);
  const lastMsl = () => { const ms = combat.battle.missiles; for (let i = ms.length - 1; i >= 0; i--) if (ms[i].owner === P) return ms[i]; return null; };
  const pc = (a, b) => (touch ? b : a);
  const thrName = () => (sens.thrMode === 'slider' ? tr('ползунок газа') : tr('кнопка «Газ»'));
  const rwrAt = () => (touch ? tr('круг вверху по центру') : tr('круг справа внизу'));
  const deg = (r) => Math.round(Math.abs(r) * 180 / Math.PI);

  // ── места старта: на полосе; в воздухе - от своего аэродрома к центру карты (там просторно); на заходе - по оси полосы перед её началом ──
  const yaw0 = -runway.hdg * Math.PI / 180, RF = { x: -Math.sin(yaw0), z: -Math.cos(yaw0) };
  function airStart(alt, kmh, thr = 0.8) {
    const hx = home ? home.x : runway.x, hz = home ? home.z : runway.z, L = Math.hypot(hx, hz) || 1, dx = -hx / L, dz = -hz / L, x = hx + dx * 9000, z = hz + dz * 9000;
    let hi = 0; for (let k = -2; k <= 20; k++) hi = Math.max(hi, ground(x + dx * k * 1000, z + dz * k * 1000));
    return { x, z, hdg: -Math.atan2(-dx, -dz) * 180 / Math.PI, air: 300, y: hi + alt, kmh, thr };
  }
  // заход - с той стороны полосы, где ниже рельеф под глиссадой ~3,5° (у восточного аэродрома с курса взлёта - холмы: заход с другого конца)
  let thr0 = runway;
  function approach(dist, agl, kmh, thr) {
    const gR = ground(runway.x, runway.z), side = (sx, sz, fx, fz, hdg) => { let ex = 0; for (let d = 500; d <= dist; d += 500) ex = Math.max(ex, ground(sx - fx * d, sz - fz * d) - gR - d * 0.06); return { sx, sz, fx, fz, hdg, ex }; };
    const a = side(runway.x, runway.z, RF.x, RF.z, runway.hdg), b = side(runway.x + RF.x * 2800, runway.z + RF.z * 2800, -RF.x, -RF.z, runway.hdg + 180), o = b.ex < a.ex ? b : a;
    thr0 = { x: o.sx, z: o.sz };
    return { x: o.sx - o.fx * dist, z: o.sz - o.fz * dist, hdg: o.hdg, air: agl * 0.5, y: gR + agl, kmh, thr };
  }
  // «Смешанные»: в воздухе на d метров перед целью противника (s.foe: 'obj' - объект базы, 'sam' - его ЗРК), со стороны своего аэродрома, носом на неё
  const G = combat.ground, foeS = P.side === 'west' ? 'east' : 'west';
  function foeStart(s) {
    const L = s.foe === 'sam' ? G.def[foeS].units.filter((u) => !u.dead).map((u) => u.pos) : G.def[foeS].objects.filter((o) => !o.dead).map((o) => ({ x: o.x, z: o.z }));
    const hx = home ? home.x : runway.x, hz = home ? home.z : runway.z, t = L.sort((a, b) => Math.hypot(a.x - hx, a.z - hz) - Math.hypot(b.x - hx, b.z - hz))[0];
    if (!t) return airStart(s.alt || 2500, s.kmh || 750, s.thr);
    const dl = Math.hypot(hx - t.x, hz - t.z) || 1, dx = (hx - t.x) / dl, dz = (hz - t.z) / dl, x = t.x + dx * s.d, z = t.z + dz * s.d;
    let hi = 0; for (let k = 0; k <= Math.ceil(s.d / 1000); k++) hi = Math.max(hi, ground(x - dx * k * 1000, z - dz * k * 1000));
    return { x, z, hdg: -Math.atan2(dx, dz) * 180 / Math.PI, air: 300, y: hi + (s.alt || 2500), kmh: s.kmh || 750, thr: s.thr ?? 0.8 };
  }
  const startOf = (s) => (s === 'runway' ? runway : s === 'approach' ? approach(6000, 450, 420, 0.6) : s === 'damage' ? approach(12000, 700, 560, 0.8) : s.foe && G ? foeStart(s) : airStart(s.alt || 2500, s.kmh || 700, s.thr));
  const onPad = () => { if (!home) return true; const ca = Math.cos(home.a || 0), sa = Math.sin(home.a || 0), dx = P.pos.x - home.x, dz = P.pos.z - home.z; return Math.abs(dx * ca - dz * sa) < home.w / 2 && Math.abs(dx * sa + dz * ca) < home.d / 2; }; /* на своём аэродроме (как combat.js) */
  const offPad = (i) => i.ground && !onPad() ? tr('Вы сели не на аэродроме - взлетите и сядьте на полосу.') : '';
  const rwDist = () => Math.hypot(thr0.x - P.pos.x, thr0.z - P.pos.z); /* до начала полосы захода */

  let idx = 0, okT = 0, flash = '', finished = false, S = {}, D = {}, tgt = null, killed = false, paintT = 0, carding = false, pending = true, loading = false, lostT = 0;

  // ── цели: впереди по носу на d метров (flat - по горизонту, выше игрока на 200 м); ho - навстречу ──
  function place(e, d, flat, ho) {
    fwdOf(P, V); if (flat) { V.y = 0; if (V.lengthSq() < 0.01) V.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); V.normalize(); }
    e.pos.copy(P.pos).addScaledVector(V, d); e.pos.y = Math.max(e.pos.y + (flat ? 200 : 0), ground(e.pos.x, e.pos.z) + (flat ? 1200 : 700)); e.yaw = P.yaw + (ho ? Math.PI : 0);
  }
  function target(d, flat, speed, ho = false) { const e = combat.trainBot(P.pos, P.yaw, speed, false); place(e, d, flat, ho); tgt = e; killed = false; S.cd = 0; S.ho = ho; return e; }
  // цель ушла далеко или осталась позади - снова впереди (пока летит ракета игрока, не трогаем)
  function keep(d, flat) {
    const e = tgt; if (!e || e.dead) return; V.copy(e.pos).sub(P.pos); const dd = V.length(); fwdOf(P, V2);
    if ((V.dot(V2) < 0 && dd > 1500 || dd > 2 * d + 8000) && S.cd <= 0 && !myMsl()) { place(e, d, flat, S.ho); S.cd = 4; combat.say(tr('Цель снова впереди'), 2.5); }
  }
  // боезапас нужного вида кончился и ракет в воздухе нет - пополнить
  function ammoKeep(kind) { if (!combat.ammo(kind) && !myMsl() && (S.am = (S.am || 0) + 1) > 30) { combat.refill(); combat.say(tr('Боезапас пополнен'), 2.5); S.am = 0; } }
  const wrongW = (kind) => combat.selected() !== kind;
  const RN = () => combat.weaponName('radar'), IRN = () => combat.weaponName('ir');
  // нападающий - на d метров сзади и на 1,5 км сбоку, курсом игрока (развернулся игрок или улетел - снова сзади)
  function behind(e, d = 5000) { fwdOf(P, V); V.y = 0; if (V.lengthSq() < 0.01) V.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); V.normalize(); V2.set(-V.z, 0, V.x); e.pos.copy(P.pos).addScaledVector(V, -d).addScaledVector(V2, 1500); e.pos.y = Math.max(P.pos.y, ground(e.pos.x, e.pos.z) + 900); e.yaw = P.yaw; }
  // нападающий пускает учебную ракету (kind 'radar' | 'ir'); итог - S.res: 'hit' | 'miss'
  function shoot(kind) { const e = S.att; if (!e || e.dead) return; V.copy(e.pos).sub(P.pos); const d = V.length(); if (d > 9000 || d < 1500) behind(e); S.m = combat.trainShoot(e, kind); S.res = null; S.fl = 0; }
  const shotRes = (dt) => { if (S.m && !S.res && (S.fl += dt) > 45) S.res = 'miss'; };
  const resTxt = () => (S.res === 'hit' ? tr('Попадание! В бою это стоило бы самолёта') : tr('Ракета ушла мимо - так держать!'));

  // ═════════════ Уроки ═════════════
  // start: 'runway' | 'approach' | 'damage' | { alt, kmh, thr } (в воздухе); intro() - карточка; steps: [{ t, enter, tick(i, dt), ok(i), h(i) → [подсказка, живая строка], done() → строка «Готово» }]; res() - итог
  const LS = {
    av_ctl: { start: { alt: 2000, kmh: 650, thr: 0.8 },
      intro: () => card(tr('Управление'), [
        pc(tr('Газ - ступенями: {0} - выше, {1} - ниже. Форсаж - {2} (включить и выключить).', [K('W'), K('S'), K('Shift')]),
          sens.thrMode === 'slider' ? tr('Газ - ползунок справа: тяните вверх, «Ф» наверху - форсаж.') : tr('Газ - кнопка «Газ»: каждое нажатие - ступень выше, после форсажа - снова ноль. На взлёте есть и отдельная кнопка «Форсаж».')),
        pc(tr('Ручка - стрелки: {0} - нос вверх, {1} - вниз, {2} / {3} - крен (ещё {4} / {5}).', [K('↑'), K('↓'), K('←'), K('→'), K('A'), K('D')]),
          tr('Ручка - палец на левой половине экрана: вверх - нос вверх, в стороны - крен. Крестовина слева - то же кнопками.')),
        tr('Самолёт поворачивает креном: накрените его на 60-80° и тяните ручку на себя. Без крена ручка только задирает нос.'),
        pc(tr('Обзор - тяните мышью по экрану: отпустили - камера вернётся за хвост. {0} - камера дальше или ближе.', [K('V')]), tr('Обзор - ведите пальцем по правой половине экрана. «Кам.» - камера дальше или ближе.')),
        tr('Скорость, высота и газ - вверху «Табло» слева.')],
        [tr('Весь полёт на форсаже - топливо уходит втрое быстрее, а горячее сопло тепловые ракеты видят издалека.'), tr('Тянуть ручку без крена - самолёт задирает нос и теряет скорость, а не поворачивает.'), tr('Слишком резко на малой скорости - сваливание: отпустите ручку и дайте газ.')]),
      steps: [
        { t: tr('Газ 100 %'), ok: (i) => i.thr >= 0.99,
          h: (i) => [pc(tr('Нажимайте {0}: газ растёт ступенями до 100 %.', [K('W')]), tr('Газ до 100 %: {0}.', [thrName()])), tr('Газ: {0} %', [Math.round(i.thr * 100)])] },
        { t: tr('Форсаж'), tick: (i, dt) => { if (i.ab) S.ab = (S.ab || 0) + dt; }, ok: () => S.ab > 2,
          h: (i) => [pc(tr('Включите форсаж: {0}. Скорость растёт быстрее, топливо тает втрое быстрее.', [K('Shift')]), tr('Включите форсаж: {0} - до «Ф». Скорость растёт быстрее, топливо тает втрое быстрее.', [thrName()])), tr('Скорость: {0} км/ч', [Math.round(i.v)])] },
        { t: tr('Без форсажа'), ok: (i) => !i.ab,
          h: (i) => [pc(tr('Выключите форсаж: снова {0}.', [K('Shift')]), sens.thrMode === 'slider' ? tr('Выключите форсаж: опустите ползунок ниже «Ф».') : tr('Выключите форсаж: нажмите «Газ» - после форсажа он станет 0, затем снова до 80-100 %.')), tr('Газ: {0} %', [Math.round(i.thr * 100)])] },
        { t: tr('Крен'), ok: () => Math.abs(P.roll) > 1.0,
          h: () => [pc(tr('Накреньте самолёт до 60°: {0} или {1}.', [K('A'), K('D')]), tr('Накреньте самолёт до 60°: ручку влево или вправо.')), tr('Крен: {0}°', [deg(P.roll)])] },
        { t: tr('Тангаж'), ok: () => P.pitch > 0.26,
          h: () => [pc(tr('Выровняйте крен и поднимите нос на 15° над горизонтом: {0}.', [K('↑')]), tr('Выровняйте крен и поднимите нос на 15° над горизонтом: ручку вверх.')), tr('Тангаж: {0}°', [Math.round(P.pitch * 180 / Math.PI)])] },
        { t: tr('Разворот креном'), enter: () => { S.yaw = P.yaw; S.acc = 0; }, tick: () => { const y = P.yaw; S.acc += wrapPI(y - S.yaw); S.yaw = y; }, ok: () => Math.abs(S.acc) >= Math.PI / 2,
          h: () => [pc(tr('Накреньте самолёт на 60-80° ({0} или {1}) и тяните на себя ({2}): поверните на 90°.', [K('A'), K('D'), K('↑')]), tr('Накреньте самолёт на 60-80° и тяните ручку вверх: поверните на 90°.')), tr('Поворот: {0}° из 90°', [Math.min(90, Math.round(Math.abs(S.acc) * 180 / Math.PI))])] },
        { t: tr('Обзор камерой'), enter: () => { S.cam = view().cam; }, ok: () => view().look > 0.8 || view().cam !== S.cam,
          h: () => [pc(tr('Осмотритесь: тяните мышью по экрану (или {0} - другая камера).', [K('V')]), tr('Осмотритесь: ведите пальцем по правой половине экрана (или «Кам.»).')), ''] },
      ],
      res: () => tr('Газ, форсаж, крен, тангаж и обзор - всё, что нужно в воздухе.') },

    av_take: { start: 'runway',
      intro: () => { const vr = Math.round(plane.info().vs * 1.12 / 10) * 10, vf = Math.round(((P.fm && P.fm.hl && P.fm.hl.v) || 560) / 10) * 10;
        return card(tr('Взлёт'), [
          tr('Перед разбегом - закрылки на взлёт: {0}. С ними самолёт отрывается раньше; выше {1} км/ч они убираются сами.', [pc(K('Z'), tr('кнопка «Закрылки»')), vf]),
          tr('Держите тормоз ({0}), выведите газ на 100 % или форсаж и отпустите тормоз - начнётся разбег.', [pc(K('B'), tr('кнопка «Тормоз»'))]),
          tr('На скорости отрыва (у МиГ-29 около {0} км/ч) плавно возьмите ручку на себя ({1}): нос поднимется, самолёт оторвётся.', [vr, pc(K('↑'), tr('ручку вверх'))]),
          tr('После отрыва уберите шасси ({0}), затем закрылки: так самолёт быстрее разгоняется. Кнопки боя появятся сами через несколько секунд.', [pc(K('G'), tr('кнопка «Шасси»'))])],
          [tr('Тянуть ручку раньше скорости отрыва - нос не поднимется.'), tr('Забыть шасси и закрылки - сопротивление большое, скорость не растёт.'), tr('Резко задрать нос сразу после отрыва - сваливание у земли.')]); },
      steps: [
        { t: tr('Закрылки на взлёт'), ok: (i) => i.flaps, h: () => [pc(tr('Выпустите закрылки: {0}.', [K('Z')]), tr('Выпустите закрылки: кнопка «Закрылки».')), ''] },
        { t: tr('Тормоз и газ'), tick: (i) => { if (i.brake) S.brk = true; }, ok: (i) => i.thr >= 0.99 && S.brk,
          h: (i) => [pc(tr('Держите тормоз ({0}) и выведите газ на 100 % ({1}) или форсаж ({2}).', [K('B'), K('W'), K('Shift')]), tr('Держите «Тормоз» и выведите газ на 100 % или форсаж ({0}).', [thrName()])), tr('Газ: {0} % · тормоз: {1}', [Math.round(i.thr * 100), i.brake ? tr('держите') : tr('отпущен')])] },
        { t: tr('Разбег и отрыв'), ok: (i) => !i.ground && i.agl > 20,
          h: (i) => [pc(tr('Отпустите тормоз. На {0} км/ч плавно возьмите ручку на себя: {1}.', [Math.round(i.vs * 1.12), K('↑')]), tr('Отпустите тормоз. На {0} км/ч плавно сдвиньте ручку вверх (или ▲ крестовины).', [Math.round(i.vs * 1.12)])), tr('Скорость: {0} км/ч', [Math.round(i.v)])] },
        { t: L10N.gear, ok: (i) => !i.ground && !i.gear, h: () => [pc(tr('Уберите шасси: клавиша <b>G</b>.'), tr('Уберите шасси: кнопка «Шасси» (колесо).')), ''] },
        { t: tr('Закрылки'), ok: (i) => !i.ground && !i.flaps, h: () => [pc(tr('Уберите закрылки: {0}.', [K('Z')]), tr('Уберите закрылки: кнопка «Закрылки».')), ''] },
        { t: tr('Набор высоты'), ok: (i) => i.agl >= 600 && i.v >= 550,
          h: (i) => [tr('Наберите 600 м и 550 км/ч: нос на 10-15° выше горизонта.'), tr('Сейчас: {0} м · {1} км/ч', [Math.round(Math.max(0, i.agl)), Math.round(i.v)])] },
      ],
      res: () => tr('Взлёт - с закрылками, на скорости отрыва; шасси и закрылки - сразу после отрыва.') },

    av_land: { start: 'approach',
      intro: () => card(tr('Посадка, ремонт и топливо'), [
        tr('В «Табло» - строка «топливо %». Полного бака хватает минут на двадцать на максимале, на форсаже топливо уходит втрое быстрее. Кончилось - двигатели глохнут.'),
        tr('Свой аэродром - ремонт, ракеты и полный бак. Заход - по оси полосы: газ 40-60 %, шасси ({0}) и закрылки ({1}), снижение плавное, около 5 м/с.', [pc(K('G'), tr('«Шасси»')), pc(K('Z'), tr('«Закрылки»'))]),
        tr('Сели - тормоз ({0}) до остановки на аэродроме: 30 с - ремонт, ракеты, ловушки и полный бак. В воздухе тормоз - это тормозные щитки.', [pc(K('B'), tr('«Тормоз»'))]),
        tr('Перезарядка в воздухе: через 10 с после последней ракеты подвески снова полные - одна за вылет в «Про», две в «Аркаде». Посадка возвращает и её.'),
        tr('В бою вылет начинается с полосы; в этом уроке вы - в воздухе, в 6 км от полосы по её оси.')],
        [tr('Касание с большим снижением или креном - жёсткая посадка.'), tr('Шасси выпущено у самой земли - не успело выйти.'), tr('Забыть о топливе в долгом бою: строка покраснела - до аэродрома можно не дотянуть.')]),
      steps: [
        { t: tr('Топливо'), ok: () => S.tt > 6, tick: (i, dt) => { S.tt = (S.tt || 0) + dt; },
          h: () => [tr('Строка «топливо» в «Табло» слева - ваш запас. Жёлтая - пора на аэродром, красная - на исходе.'), tr('Топливо: {0} %', [Math.round(P.fuel * 100)])] },
        { t: tr('Газ на заход'), ok: (i) => i.thr <= 0.61 && !i.ab,
          h: (i) => [pc(tr('Сбросьте газ до 40-60 %: {0}.', [K('S')]), tr('Сбросьте газ до 40-60 %: {0}.', [thrName()])), tr('Газ: {0} %', [Math.round(i.thr * 100)])] },
        { t: L10N.gear, ok: (i) => i.gear, h: () => [pc(tr('Выпустите шасси: {0}.', [K('G')]), tr('Выпустите шасси: кнопка «Шасси».')), ''] },
        { t: tr('Закрылки'), ok: (i) => i.flaps,
          h: (i) => [pc(tr('Выпустите закрылки: {0} (скорость ниже {1} км/ч).', [K('Z'), Math.round((P.fm && P.fm.hl && P.fm.hl.v) || 560)]), tr('Выпустите закрылки: кнопка «Закрылки» (скорость ниже {0} км/ч).', [Math.round((P.fm && P.fm.hl && P.fm.hl.v) || 560)])), tr('Скорость: {0} км/ч', [Math.round(i.v)])] },
        { t: tr('Посадка'), ok: (i) => i.ground && onPad(),
          h: (i) => [tr('Держите нос на начало полосы и снижайтесь плавно, около 5 м/с; перед касанием чуть приподнимите нос.'), offPad(i) || tr('До полосы: {0} · {1} м · {2} км/ч', [KM(rwDist()), Math.round(Math.max(0, i.agl)), Math.round(i.v)])] },
        { t: tr('Остановка'), ok: () => combat.repairT > 0,
          h: (i) => [pc(tr('Тормоз - {0}, держите до остановки.', [K('B')]), tr('Держите «Тормоз» до остановки.')), tr('Скорость: {0} км/ч', [Math.round(i.v)])] },
        { t: tr('Ремонт'), ok: () => S.rep,
          h: () => [tr('Стойте на месте: идёт ремонт, пополнение ракет и топлива.'), combat.repairT > 0 ? tr('Идёт ремонт и пополнение: {0} с', [Math.ceil(combat.repairT)]) : tr('Остановитесь на аэродроме.')] },
      ],
      res: () => tr('Посадка на свой аэродром - полный бак, ракеты и ремонт за 30 с.') },

    av_radar: { start: { alt: 3000, kmh: 750 },
      intro: () => card(tr('Радар и «Табло»'), [
        tr('РЛС сама ищет цели впереди (обзор): видимая цель - зелёный квадрат с названием, дальностью и высотой.'),
        tr('Захват - {0}: квадрат становится красным ромбом, в «Табло» - «РЛС: захват» и дальность. Ещё раз - следующая цель.', [pc(K('R'), tr('кнопка «Захват» (прицел)'))]),
        tr('«Табло» слева вверху: скорость, высота и газ; время, очки и вылеты; ракеты по видам. Выбор ракеты - {0}.', [pc(tr('{0} или щелчок по её строке', [K('Q')]), tr('тап по её строке'))]),
        tr('С захватом у радиолокационной ракеты в «Табло» - зона пуска: «ДАЛЕКО» - не долетит, «В ЗОНЕ» - пускать, «НАВЕРНЯКА» - не уйти и манёвром.')],
        [tr('Искать цель сбоку - РЛС видит только впереди, примерно ±60° от носа.'), tr('Цель идёт поперёк низко над землёй - РЛС теряет её в доплеровском провале.'), tr('Пуск при «ДАЛЕКО» - ракета не долетит.')]),
      steps: [
        { t: tr('Обзор'), enter: () => { combat.clearTrain(); target(34000, true, 120, true); }, tick: (i, dt) => { S.cd -= dt; keep(34000, true); if (tgt && P.radar.contacts.has(tgt)) S.seen = (S.seen || 0) + dt; }, ok: () => killed || S.seen > 2.5,
          h: () => [tr('Впереди - учебная цель. Зелёный квадрат - её видит ваша РЛС: название, дальность и высота.'), tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
        { t: tr('Захват'), tick: (i, dt) => { S.cd -= dt; keep(34000, true); }, ok: () => killed || (P.radar.lock && P.radar.lock === tgt),
          h: () => [pc(tr('Наведите нос на квадрат и нажмите {0}: РЛС возьмёт цель на сопровождение.', [K('R')]), tr('Наведите нос на квадрат и нажмите «Захват» (прицел).')), tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
        { t: tr('Выбор ракеты'), tick: (i, dt) => { S.cd -= dt; keep(34000, true); }, ok: () => !wrongW('ir'),
          h: () => [pc(tr('Выберите тепловую {0}: {1} или щелчок по её строке в «Табло».', [K(IRN()), K('Q')]), tr('Выберите тепловую {0}: тап по её строке в «Табло» слева вверху.', [K(IRN())])), ''] },
        { t: tr('Снова радиолокационная'), tick: (i, dt) => { S.cd -= dt; keep(34000, true); }, ok: () => !wrongW('radar'),
          h: () => [pc(tr('Верните {0}: {1} или щелчок по строке.', [K(RN()), K('Q')]), tr('Верните {0}: тап по её строке.', [K(RN())])), ''] },
        { t: tr('Зона пуска'), tick: (i, dt) => { S.cd -= dt; keep(34000, true); }, ok: () => killed || (P.radar.lock === tgt && (combat.zone === 'in' || combat.zone === 'sure')),
          h: () => [tr('Держите захват и сближайтесь: в «Табло» после дальности - «ДАЛЕКО», затем «В ЗОНЕ». Пускать пока не нужно.'),
            !P.radar.lock ? tr('Захват потерян - наведите нос на цель и захватите её снова.') : combat.zone === 'far' ? tr('Пока «ДАЛЕКО» - сближайтесь') : tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
      ],
      res: () => tr('Обзор, захват, выбор ракеты и зона пуска - дальше пуск.') },

    av_mrm: { start: { alt: 3000, kmh: 750 },
      intro: () => card(tr('Ракета средней дальности'), [
        tr('Радиолокационная ракета летит на цель, которую держит ваша РЛС: сначала захват ({0}), потом пуск ({1}) при «В ЗОНЕ».', [pc(K('R'), tr('«Захват»')), pc(K(tr('Пробел')), tr('«Пуск»'))]),
        tr('<b>Полуактивная</b> (Р-27Р, AIM-7) видит цель только в подсвете вашей РЛС: держите захват до попадания, нос - в сторону цели.'),
        tr('<b>Активная</b> (Р-77, AIM-120) на подлёте включает свою головку: после этого можно отворачивать, а у противника на СПО - «ПУСК».'),
        tr('Цель уходит поперёк («бим») и бросает диполи - захват может сорваться. Надёжнее, когда цель идёт на вас или от вас.')],
        [tr('Отвернуть после пуска полуактивной - ракета теряет цель.'), tr('Пуск при «ДАЛЕКО» - ракета не долетит.'), tr('Две ракеты сразу по одной цели - вторая пригодится для следующей.')]),
      steps: [
        { t: tr('Захват'), enter: () => { combat.clearTrain(); target(15000, true, 100); if (!combat.ammo('radar')) combat.refill(); }, tick: (i, dt) => { S.cd -= dt; keep(15000, true); }, ok: () => killed || (P.radar.lock && P.radar.lock === tgt),
          h: () => [pc(tr('Впереди - цель. Наведите на неё нос и нажмите {0}.', [K('R')]), tr('Впереди - цель. Наведите на неё нос и нажмите «Захват» (прицел).')), tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
        { t: tr('Пуск'), enter: () => { S.fired = false; }, tick: (i, dt) => { S.cd -= dt; keep(15000, true); ammoKeep('radar'); }, ok: () => killed || S.fired,
          h: () => [pc(tr('Выберите {0} ({1}), дождитесь «В ЗОНЕ» в «Табло» и пускайте: {2}.', [K(RN()), K('Q'), K(tr('Пробел'))]), tr('Выберите {0} тапом по «Табло», дождитесь «В ЗОНЕ» и нажмите «Пуск».', [K(RN())])),
            wrongW('radar') ? tr('Сейчас выбрана не та ракета - смените оружие.') : !P.radar.lock ? tr('Захват потерян - наведите нос на цель и захватите её снова.') : combat.zone === 'far' ? tr('Пока «ДАЛЕКО» - сближайтесь') : tr('В ЗОНЕ - пуск!')] },
        { t: tr('Подсвет до попадания'), tick: (i, dt) => { S.cd -= dt; if (!myMsl() && !killed && (S.nm = (S.nm || 0) + dt) > 1.2) { S.nm = 0; combat.say(tr('Мимо - пустите ещё'), 2.5); go(1); } }, ok: () => killed,
          h: () => [tr('Ракета летит: держите захват и нос в сторону цели, пока не попадёт.'), P.radar.lock === tgt ? tr('Захват есть · цель {0}', [tgt && !tgt.dead ? where(tgt.pos, tgt.pos.distanceTo(P.pos)) : '']) : tr('Захват потерян - наведите нос на цель и захватите её снова.')] },
      ],
      res: () => tr('Захват, пуск в зоне, подсвет до попадания. Активной ракете подсвет нужен только до включения её головки.') },

    av_ir: { start: { alt: 3000, kmh: 700 },
      intro: () => card(tr('Тепловая ракета'), [
        tr('Тепловая ракета наводится на тепло двигателей сама: РЛС ей не нужна.'),
        tr('Выберите её ({0}) и наведите нос на цель: тон «рычит» - головка видит цель; высокий тон и «ГСН: ЗАХВАТ» - пускайте ({1}).', [pc(K('Q'), tr('тап по строке «Табло»')), pc(K(tr('Пробел')), tr('«Пуск»'))]),
        tr('Лучше всего - в хвост: сопла горячие, и ракета догоняет. Ранние головки в лоб цель не видят.'),
        tr('Цель отстреливает ловушки - ракета может уйти на них. Пустите ещё раз, когда ловушки отгорят.')],
        [tr('Пуск без тона захвата - пуска не будет, подсказка скажет почему.'), tr('Пуск сразу после ловушек цели - головка уйдёт на них.'), tr('Цель на фоне солнца - ранние головки уводит на солнце.')]),
      steps: [
        { t: tr('Выбор ракеты'), enter: () => { combat.clearTrain(); if (!combat.ammo('ir')) combat.refill(); target(3000, false, Math.max(120, Math.min(200, P.speed * 0.7))); }, tick: (i, dt) => { S.cd -= dt; keep(3000, false); }, ok: () => !wrongW('ir') || killed,
          h: () => [pc(tr('Выберите {0}: {1} или щелчок по её строке в «Табло».', [K(IRN()), K('Q')]), tr('Выберите {0}: тап по её строке в «Табло» слева вверху.', [K(IRN())])), tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
        { t: tr('Тон захвата'), tick: (i, dt) => { S.cd -= dt; keep(3000, false); ammoKeep('ir'); }, ok: () => killed || D.m1 || (combat.seeker.locked && combat.seeker.target === tgt),
          h: () => [tr('Наведите нос на цель: тон головки станет высоким, в «Табло» - «ГСН: ЗАХВАТ».'), wrongW('ir') ? tr('Сейчас выбрана не та ракета - смените оружие.') : tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
        { t: tr('Пуск'), tick: (i, dt) => { S.cd -= dt; keep(3000, false); ammoKeep('ir'); }, ok: () => killed || D.m1,
          h: () => [pc(tr('Захват есть - пуск: {0}.', [K(tr('Пробел'))]), tr('Захват есть - нажмите «Пуск».')), combat.seeker.locked ? tr('ГСН: ЗАХВАТ') : tr('Наведите нос на цель')] },
        { t: tr('Ловушки цели'), tick: (i, dt) => { S.cd -= dt; keep(3000, false); ammoKeep('ir');
          if (D.m1 && !D.flared && !D.m1.dead && tgt && !tgt.dead && D.m1.pos.distanceTo(tgt.pos) < 1500) { D.flared = true; combat.trainFlares(tgt, D.m1); } }, ok: () => killed, /* первая ракета - на ловушки наверняка (combat.trainFlares), вторая - без них */
          h: () => [D.flared ? tr('Цель отстрелила ловушки - ракета ушла на них. Подождите пару секунд и пустите ещё: {0}.', [pc(K(tr('Пробел')), tr('«Пуск»'))]) : tr('Ракета летит. Смотрите на цель…'), tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
      ],
      res: () => tr('Тон захвата, пуск в хвост и повтор после ловушек цели.') },

    av_rwr: { start: { alt: 3000, kmh: 750 },
      intro: () => card(tr('Облучение, ловушки и манёвр'), [
        tr('Индикатор облучения (СПО) - {0}: метка показывает, откуда облучают. Зелёная - вас видит РЛС (обзор), красная в кружке - захват, мигает у центра - пуск по вам.', [rwrAt()]),
        tr('Красная точка на краю круга - датчик пуска: ракета ближе 7 км. Тепловую ракету видно только так - РЛС ей не нужна.'),
        tr('Ловушки - {0}: тепловые и диполи разом. Их мало - бросайте, когда ракета летит.', [pc(tr('{0} или {1}, держать', [K('X'), K('C')]), tr('кнопка «Ловушки», держать'))]),
        tr('Манёвр: поставьте противника на 3 или 9 часов («бим», поперёк его луча) - РЛС и полуактивная ракета теряют вас. От тепловой - резкий отворот с ловушками.')],
        [tr('Лететь прямо от ракеты - она догонит.'), tr('Ловушки заранее, когда ракеты нет - к пуску их не останется.'), tr('Форсаж, когда сзади тепловая ракета - горячее сопло видно лучше.')]),
      steps: [
        { t: tr('Облучение'), enter: () => { combat.clearTrain(); P.flares = Math.max(P.flares, 16); P.chaff = Math.max(P.chaff, 16); const e = combat.trainBot(P.pos, P.yaw, Math.max(P.speed, 180), true); behind(e, 6000); S.att = e; D.att = e; },
          tick: (i, dt) => { S.tt = (S.tt || 0) + dt; if (S.att && !S.att.dead && combat.battle.aiSees(S.att, P)) S.seen = true; }, ok: () => S.tt > 5 && S.seen,
          h: () => [tr('Сзади - противник: его РЛС видит вас. На индикаторе облучения ({0}) - зелёная метка.', [rwrAt()]), S.seen ? '' : tr('Летите прямо - он догоняет')] },
        { t: tr('Захват'), enter: () => { S.att = D.att; if (S.att && !S.att.dead) combat.trainLock(S.att, true); }, tick: (i, dt) => { S.tt = (S.tt || 0) + dt; }, ok: () => S.tt > 4,
          h: () => [tr('Метка стала красной в кружке - вас захватили: противник готов стрелять. Самолёт в уроке неуязвим.'), S.att && S.att.stt ? '' : tr('Захват сорван - вы ушли из его луча')] },
        { t: tr('Радиолокационная ракета'), enter: () => { S.att = D.att; S.w = 1; }, tick: (i, dt) => { if (!S.m) { if ((S.w -= dt) <= 0) shoot('radar'); return; } shotRes(dt); },
          ok: () => !!S.res, done: () => { if (S.res === 'miss') D.miss = (D.miss || 0) + 1; return resTxt(); },
          h: () => [!S.m ? tr('Сейчас будет пуск…') : pc(tr('Пуск! Держите ловушки ({0} или {1}) и поставьте противника на 3 или 9 часов: резкий разворот поперёк.', [K('X'), K('C')]), tr('Пуск! Держите «Ловушки» и поставьте противника на 3 или 9 часов: резкий разворот поперёк.')),
            S.att && !S.att.dead ? tr('Противник: {0}', [where(S.att.pos, S.att.pos.distanceTo(P.pos))]) : ''] },
        { t: tr('Тепловая ракета'), enter: () => { S.att = D.att; S.w = 3; }, tick: (i, dt) => { if (!S.m) { if ((S.w -= dt) <= 0) shoot('ir'); return; } shotRes(dt); },
          ok: () => !!S.res, done: () => { if (S.res === 'miss') D.miss = (D.miss || 0) + 1; return resTxt(); },
          h: () => [!S.m ? tr('Противник снова сзади. Следите за краем круга.') : pc(tr('Тепловая ракета: на СПО метки пуска нет - только красная точка датчика на краю круга. Ловушки ({0}) сразу и резкий отворот.', [K('X')]), tr('Тепловая ракета: на СПО метки пуска нет - только красная точка датчика на краю круга. «Ловушки» сразу и резкий отворот.')), ''] },
      ],
      res: () => tr('Ракет мимо: {0} из 2. СПО и датчик пуска предупреждают, ловушки и «бим» спасают.', [D.miss || 0]) },

    av_dmg: { start: 'damage',
      intro: () => card(tr('Повреждения'), [
        tr('Осколки ракеты бьют по зонам: крылья (меньше подъёмной силы, тянет в крен), хвост (хуже управление), двигатели (меньше тяги, без форсажа), баки (течь топлива).'),
        tr('Что повреждено - в «Табло» под топливом: корпус в % и зоны. Сильный удар отрывает консоль крыла или половину хвоста.'),
        tr('Пожар - огонь и дым из зоны: он медленно съедает корпус. Без хвоста самолёт неуправляем.'),
        tr('Повреждены - уходите на свой аэродром: посадка и 30 с на месте - полный ремонт, а в бою за сохранённый борт +20 очков.')],
        [tr('Продолжать бой с пожаром - корпус кончится сам.'), tr('Повреждённое крыло тянет в крен - держите ручку в обратную сторону.'), tr('Садиться без шасси и закрылков - жёсткая посадка.')]),
      steps: [
        { t: tr('Попадание'), enter: () => { S.w = 2.5; }, tick: (i, dt) => { if (!S.hit && (S.w -= dt) <= 0) { S.hit = true; combat.trainHurt(35); } if (S.hit) S.tt = (S.tt || 0) + dt; }, ok: () => S.tt > 8,
          h: () => [!S.hit ? tr('Летите к своему аэродрому. Сейчас в вас попадёт учебная ракета - по-настоящему самолёт не погибнет.') : tr('Попадание! В «Табло» - корпус и повреждения. Двигатель горит: корпус тает, форсажа нет.'),
            S.hit ? tr('Корпус {0} %{1}', [Math.max(0, Math.round(P.hp)), P.dz ? ' · ' + dmgBrief(P) : '']) : ''] },
        { t: tr('На свой аэродром'), ok: (i) => i.ground && onPad(),
          h: (i) => [pc(tr('Садитесь: газ 40-60 %, шасси ({0}), закрылки ({1}), полоса - прямо по курсу.', [K('G'), K('Z')]), tr('Садитесь: газ 40-60 %, «Шасси», «Закрылки», полоса - прямо по курсу.')),
            offPad(i) || tr('До полосы: {0} · {1} м · {2} км/ч', [KM(rwDist()), Math.round(Math.max(0, i.agl)), Math.round(i.v)])] },
        { t: tr('Ремонт'), ok: () => S.rep,
          h: () => [pc(tr('Тормоз ({0}) до остановки - и 30 с на месте.', [K('B')]), tr('«Тормоз» до остановки - и 30 с на месте.')), combat.repairT > 0 ? tr('Идёт ремонт и пополнение: {0} с', [Math.ceil(combat.repairT)]) : tr('Остановитесь на аэродроме.')] },
      ],
      res: () => tr('Борт сохранён: в бою это +20 очков и самолёт снова целый.') },

    av_rules: { start: { alt: 3000, kmh: 800 },
      intro: () => card(tr('Правила боя'), [
        tr('У вас 3 вылета, бой - до 20 минут. Победа - у противника кончились вылеты; по времени - у кого больше очков: сбитие 100, попадание 20, повреждённый борт вернули на аэродром - +20.'),
        tr('Граница зоны боя: вылетели - 10 с, чтобы вернуться, иначе борт потерян. 15 с после отрыва - «призрак»: сквозь всех, но захват и пуск нельзя (по вам тоже).'),
        tr('«Аркада»: урон по вам меньше, ловушек больше, две перезарядки в воздухе, метки всех целей. «Про»: полный урон, одна перезарядка, метки - только того, что видит РЛС.'),
        tr('Рейтинг - только в онлайн-боях «Про». Своя ракета может сбить своего - штраф 200 очков.'),
        tr('Сейчас - практика: один противник с настоящим ИИ, он тоже стреляет. Сбейте его.')],
        [tr('Погоня за границу зоны - через 10 с борт потерян.'), tr('Все ракеты сразу - перезарядка в воздухе только через 10 с после последней.')]),
      steps: [
        { t: tr('«Табло»'), tick: (i, dt) => { S.tt = (S.tt || 0) + dt; }, ok: () => S.tt > 6,
          h: () => [tr('Во второй строке «Табло» - время боя, очки и вылеты. В уроке они стоят: время не идёт, вылеты не тратятся.'), ''] },
        { t: tr('Бой с ботом'), enter: () => { combat.clearTrain(); D.foes = combat.trainFoes(1, 22000); }, tick: () => { ammoKeep('radar'); ammoKeep('ir'); }, ok: () => D.foes && D.foes.every((e) => e.dead),
          h: () => { const e = D.foes && D.foes.find((q) => !q.dead); return [pc(tr('Противник впереди: захват ({0}), пуск в зоне, ловушки ({1}) от его ракет.', [K('R'), K('X')]), tr('Противник впереди: «Захват», пуск в зоне, «Ловушки» от его ракет.')), e ? tr('Противник: {0}', [where(e.pos, e.pos.distanceTo(P.pos))]) : '']; } },
      ],
      res: () => tr('Вы знаете правила - пора в настоящий бой.') },

    av_final: { start: 'runway',
      intro: () => card(tr('Контрольный бой'), [
        tr('Всё вместе: взлёт, набор высоты и бой с парой противников.'),
        tr('Противники - ведущий и ведомый с настоящим ИИ - появятся, когда вы наберёте 1000 м.'),
        tr('Радиолокационные - издалека по захвату, тепловые - вблизи и в хвост; от их ракет - ловушки и манёвр.'),
        tr('Урок пройден, когда оба противника сбиты.')],
        [tr('В лоб на пару - пока бьёте ведущего, ведомый заходит сбоку.'), tr('Без скорости в ближнем бою - энергия важнее манёвра.')]),
      steps: [
        { t: tr('Взлёт'), ok: (i) => !i.ground && i.agl > 20,
          h: (i) => [pc(tr('Закрылки ({0}), газ 100 % ({1}), на {2} км/ч - ручку на себя.', [K('Z'), K('W'), Math.round(i.vs * 1.12)]), tr('«Закрылки», газ 100 %, на {0} км/ч - ручку вверх.', [Math.round(i.vs * 1.12)])), tr('Скорость: {0} км/ч', [Math.round(i.v)])] },
        { t: tr('Набор высоты'), ok: (i) => i.agl >= 1000 && !i.gear,
          h: (i) => [tr('Уберите шасси и закрылки, наберите 1000 м.'), tr('Сейчас: {0} м · {1} км/ч', [Math.round(Math.max(0, i.agl)), Math.round(i.v)])] },
        { t: tr('Бой с парой'), enter: () => { combat.clearTrain(); D.foes = combat.trainFoes(2, 30000); }, tick: () => { ammoKeep('radar'); ammoKeep('ir'); }, ok: () => D.foes && D.foes.every((e) => e.dead),
          h: () => { const al = (D.foes || []).filter((q) => !q.dead), e = al.sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0];
            return [tr('Пара противников впереди. Захват, пуск в зоне, ловушки и манёвр от их ракет.'), tr('Сбито: {0} из 2{1}', [2 - al.length, e ? ' · ' + tr('ближайший: {0}', [where(e.pos, e.pos.distanceTo(P.pos))]) : ''])]; } },
      ],
      res: () => tr('Контрольный бой пройден: вы готовы к «Авиа бою».') },

    // ═══ «Смешанные»: наземная война (страница урока - с ?war=1, avia/lessons.js q) ═══
    av_sortie: { start: 'runway',
      intro: () => card(tr('Окно вылета'), [
        tr('В «Смешанных» у вас набор из четырёх бортов: два прикрытия (истребители) и два штурмовика, плюс два своих ЗРК на земле.'),
        tr('Каждый борт вылетает один раз. Перед первым вылетом и после каждой потери - окно вылета: выбираете борт и его подвеску.'),
        tr('Штурмовиков в воздухе - не больше половины команды: если места заняты, карточка под замком.'),
        tr('Задача стороны - уничтожить базу противника (склады, РЛС, парк техники) или выбить у него все вылеты.')],
        [tr('Сразу штурмовиком без прикрытия - истребители противника встретят его первыми.'), tr('Подвеска «против ЗРК» без цели-РЛС - противорадиолокационным ракетам нужен излучающий ЗРК.')]),
      steps: [
        { t: tr('Штурмовик'), ok: () => { const I = combat.sortieInfo(); return !!I && !!I.cur && I.cur.role === 'strike'; },
          h: () => [tr('Внизу - карточки бортов по ролям. Выберите штурмовик.'), ''] },
        { t: tr('Подвеска'), enter: () => { const I = combat.sortieInfo(); S.v0 = I && I.cur ? I.set[I.cur.role][I.cur.i][1] : null; S.c0 = I && I.cur ? I.cur.i : -1; },
          ok: () => { const I = combat.sortieInfo(); return !!I && !!I.cur && I.cur.role === 'strike' && (I.cur.i !== S.c0 || I.set.strike[I.cur.i][1] !== S.v0); },
          h: () => [tr('Над карточкой - подвески этого борта: выберите другую. Значки - что на пилонах.'), ''] },
        { t: tr('«НА ПОЛОСУ»'), ok: () => { const I = combat.sortieInfo(); return !!I && !I.open; },
          h: () => [tr('Борт и подвеска выбраны - справа «НА ПОЛОСУ». Окно закроется, самолёт на полосе.'), ''] },
        { t: tr('Взлёт'), ok: (i) => !i.ground && i.agl > 20,
          h: (i) => [pc(tr('Закрылки ({0}), газ 100 % ({1}), на {2} км/ч - ручку на себя.', [K('Z'), K('W'), Math.round(i.vs * 1.12)]), tr('«Закрылки», газ 100 %, на {0} км/ч - ручку вверх.', [Math.round(i.vs * 1.12)])), tr('Скорость: {0} км/ч', [Math.round(i.v)])] },
      ],
      res: () => tr('Этот борт уже вылетал: после его потери в окне - следующий. Вылеты кончились у стороны - она проиграла.') },

    av_strike: { start: { foe: 'obj', d: 16000, alt: 2200, kmh: 750 },
      intro: () => card(tr('Удар по земле: ТВ и бомбы'), [
        tr('Управляемое ударное (ТВ- и лазерные бомбы, ракеты «воздух-земля», по координатам, крылатые) наводит прицельный контейнер: окно «ТВ» справа вверху открыто, пока выбрано такое оружие.'),
        pc(tr('Контейнер сам берёт ближайшую цель впереди. {0} - следующая цель. Тап или колесо по окну - увеличение.', [K('R')]), tr('Контейнер сам берёт ближайшую цель впереди. «Захват» - следующая цель. Тап по окну - увеличение.')),
        tr('Захват - через секунду, если цель видна: не дальше 45 км и не ближе 1 км, вы выше 400 м, цель не за корпусом и не за рельефом. Желтое перекрестие - захват есть, пуск.'),
        tr('Обычная бомба - без контейнера: на земле круг точки падения. Ведите самолёт так, чтобы круг лёг на цель, и сбрасывайте.'),
        tr('Противорадиолокационная ракета - по излучающему ЗРК впереди, без контейнера. Объект базы обычно выдерживает несколько попаданий.')],
        [tr('Пуск без захвата - лазерная и ТВ-оружие не сойдут с пилона.'), tr('Пикировать ниже 400 м - контейнер теряет цель, а ЗРК видят вас лучше.'), tr('Бомба с большой высоты и далеко - круга точки падения нет: снижайтесь и подходите ближе.')]),
      steps: [
        { t: tr('Ударное оружие'), ok: () => combat.pod.show,
          h: () => [pc(tr('Выберите Х-29Т: {0} или клик по строке оружия в «Табло».', [K('Q')]), tr('Выберите Х-29Т: тап по строке оружия в «Табло».')), ''] },
        { t: tr('Окно ТВ: захват'), ok: () => !!combat.pod.lock && combat.pod.show,
          h: () => [tr('Справа вверху - окно «ТВ»: контейнер взял ближайшую цель. Летите на неё - захват через секунду.'), podLine()] },
        { t: tr('Смена цели'), enter: () => { D.sw = 0; }, ok: () => D.sw > 0 && !!combat.pod.lock,
          h: () => [pc(tr('{0} - следующая цель контейнера. Выберите другую и дождитесь захвата.', [K('R')]), tr('«Захват» - следующая цель контейнера. Выберите другую и дождитесь захвата.')), podLine()] },
        { t: tr('Пуск по захвату'), enter: () => { D.hitG = 0; }, ok: () => D.hitG > 0,
          h: () => [pc(tr('Захват есть - пуск ({0}). Ракета идёт в захваченную точку.', [K('Space')]), tr('Захват есть - «Пуск». Ракета идёт в захваченную точку.')), combat.agFlying() ? tr('Ракета в полёте…') : podLine()] },
        { t: tr('Бомба'), enter: () => { D.hitB = 0; D.missB = 0; }, ok: () => D.hitB > 0,
          h: () => [pc(tr('Выберите ФАБ-500 ({0}): круг точки падения на земле. Положите его на объект и сбросьте ({1}).', [K('Q'), K('Space')]), tr('Выберите ФАБ-500: круг точки падения на земле. Положите его на объект и «Пуск».')), D.missB ? tr('Мимо: {0} · снижайтесь до 1-2 км и подходите ближе', [D.missB]) : ''] },
      ],
      res: () => tr('ТВ, захват и бомбы освоены. В бою объект выдерживает несколько попаданий - бейте по одному до конца.') },

    av_pvo: { start: { foe: 'sam', d: 42000, alt: 3500, kmh: 750 },
      intro: () => card(tr('ПВО: свои и чужие'), [
        tr('Свои ЗРК стоят у базы. Карта (кнопка вверху или M) показывает их зоны; там же их можно переставить.'),
        tr('Перестановка: нажмите на свой ЗРК, затем на свободную позицию. Переезд - минута и больше, ещё 45 с развёртывания: в это время ЗРК не стреляет. Снова - через 3 минуты.'),
        tr('Нельзя: позиция в зоне вражеского самолёта, ЗРК ведёт цель или по нему летит оружие.'),
        tr('ЗРК противника скрыт, пока не выстрелит: тогда он появляется на экране и на карте. Облучение его РЛС - на СПО.'),
        tr('От ракеты ЗРК: диполи и ловушки, разворот поперёк ракеты, вниз - за рельеф.')],
        [tr('Перестановка под самый фронт - зона огня не должна заходить за середину карты.'), tr('Лететь прямо на ЗРК противника на средней высоте - именно там он сильнее всего.')]),
      steps: [
        { t: tr('Карта'), ok: () => { const m = map(); return !!m && m.on; },
          h: () => [pc(tr('Откройте карту: {0} или кнопка вверху справа.', [K('M')]), tr('Откройте карту: кнопка вверху справа.')), ''] },
        { t: tr('Перестановка ЗРК'), enter: () => { D.mv = 0; }, ok: () => D.mv > 0,
          h: () => [tr('На карте - ваш ЗРК (синий, с зоной). Нажмите на него, затем на свободную позицию. Закройте карту, когда он двинется.'), ''] },
        { t: tr('Облучение'), enter: () => { D.rw = 0; }, tick: (i, dt) => { D.rw = G && G.rwr(P).length ? D.rw + dt : 0; }, ok: () => D.rw > 1.5,
          h: () => [tr('Летите прямо: впереди ЗРК противника. Его РЛС увидит вас - на СПО появится облучение.'), ''] },
        { t: tr('Ракета ЗРК'), enter: () => { D.sr = null; }, ok: () => !!D.sr,
          h: () => [pc(tr('Ждите пуска. Ракета ЗРК - диполи ({0}), разворот поперёк, вниз.', [K('X')]), tr('Ждите пуска. Ракета ЗРК - «Ловушки», разворот поперёк, вниз.')), ''],
          done: () => (D.sr === 'hit' ? tr('Попадание: в бою это был бы потерянный борт.') : tr('Ракета ЗРК ушла мимо.')) },
      ],
      res: () => tr('Свои ЗРК прикрывают базу, чужие - видно по СПО и после первого пуска.') },

    av_mixed: { start: { foe: 'obj', d: 22000, alt: 3000, kmh: 780 },
      intro: () => card(tr('Смешанный бой'), [
        tr('Всё вместе: вы - штурмовик, впереди база противника под его ЗРК, рядом пара истребителей с настоящим ИИ.'),
        tr('Задача - два попадания по объектам базы: Х-29Т или КАБ-500Кр через окно «ТВ».')],
        [tr('Долго кружить над базой - ЗРК и истребители успевают зайти.'), tr('Пуск без захвата - оружие не сойдёт с пилона.')]),
      steps: [
        { t: tr('Цель в ТВ'), enter: () => { combat.clearTrain(); D.foes = combat.trainFoes(2, 25000); }, ok: () => !!combat.pod.lock,
          h: () => [tr('Выберите ударное и возьмите объект базы в окне «ТВ».'), podLine()] },
        { t: tr('Удар'), enter: () => { D.hitG = 0; }, ok: () => D.hitG >= 2,
          h: () => [tr('Пуск по захвату. Истребители противника рядом - не задерживайтесь над базой.'), tr('Попаданий: {0} из 2', [D.hitG])] },
      ],
      res: () => tr('Смешанный бой пройден: прикрытие, штурмовка и ПВО - в одном бою.') },
  };
  // строка состояния контейнера «ТВ» для подсказки
  const podLine = () => { const q = combat.pod; return !q.show ? tr('выберите управляемое ударное') : q.lock ? tr('ТВ: ЗАХВАТ · {0}', [q.tgt ? q.tgt.name : '']) : q.why || (q.tgt ? tr('ТВ: {0} · захват…', [q.tgt.name]) : tr('ТВ: целей впереди нет')); };

  let L = null, meta = null, li0 = 0;
  const STEPS = () => L.steps;

  // ── события боя ──
  combat.on('kill', (e) => { if (e === tgt) killed = true; });
  combat.on('hurt', (m) => { if (S.m && m === S.m && !S.res) S.res = 'hit'; });
  combat.on('mslEnd', (m) => { if (S.m && m === S.m && !S.res) S.res = 'miss'; });
  combat.on('repaired', () => { S.rep = true; });
  combat.on('fire', () => { const m = lastMsl(); S.fired = true; if (meta && meta.id === 'av_ir' && !D.m1) D.m1 = m; }); /* первая тепловая урока - её уведут ловушки цели */
  combat.on('lost', () => { lostT = 4; });
  combat.on('podTarget', () => { D.sw = (D.sw || 0) + 1; });
  combat.on('gw', (k, d) => { // наземная война («Смешанные»)
    if (k === 'samMove' && d.side === P.side) D.mv = (D.mv || 0) + 1;
    if (k === 'samEnd' && d.m && d.m.target === P && !D.sr) D.sr = d.hit ? 'hit' : 'miss';
    if (k === 'wpnEnd' && d.w && d.w.owner === P) { const hit = !!d.res && ((d.res.objects && d.res.objects.length) || (d.res.units && d.res.units.length));
      if (d.w.W.kind === 'bomb') { if (hit) D.hitB = (D.hitB || 0) + 1; else D.missB = (D.missB || 0) + 1; } else if (hit) D.hitG = (D.hitG || 0) + 1; }
  });

  // ── панель шага ──
  const put = (e, k, v, prop = 'innerHTML') => { if (e['_' + k] !== v) { e['_' + k] = v; e[prop] = prop === 'innerHTML' ? iconize(v) : v; } }; /* названия кнопок в «…» - со значком кнопки (icons.js iconize) */
  function paint(i) {
    put(dotsEl, 'd', STEPS().map((s, k) => `<i class="${k < idx || finished || (k === idx && okT > 0) ? 'd' : k === idx ? 'c' : ''}"></i>`).join(''));
    put(nEl, 'n', `${meta.name} · ${tr('Шаг {0} из {1}', [Math.min(idx + 1, STEPS().length), STEPS().length])}`, 'textContent');
    if (finished) { put(ttlEl, 't', `${ico('ok', 'ii')}${tr('Урок пройден')}`); put(hnEl, 'h', L.res()); put(lvEl, 'l', ''); return; }
    if (lostT > 0) { put(ttlEl, 't', tr('Новый заход')); put(hnEl, 'h', tr('Самолёт потерян - урок начнётся с первого шага.')); put(lvEl, 'l', ''); return; }
    if (okT > 0) { put(ttlEl, 't', `${ico('ok', 'ii')}${tr('Готово')}`); put(hnEl, 'h', flash); put(lvEl, 'l', ''); return; }
    const s = STEPS()[idx], [a, b] = s.h(i); put(ttlEl, 't', s.t); put(hnEl, 'h', a); put(lvEl, 'l', b);
  }
  function markDone(id) { try { const st = JSON.parse(localStorage.getItem(STATS) || '{}') || {}; st.lessons = st.lessons || {}; st.lessons[id] = 1; localStorage.setItem(STATS, JSON.stringify(st)); } catch (_) { /* приватный режим - без отметки */ } }
  function enter() { S = { cd: 0 }; okT = 0; flash = ''; const s = STEPS()[idx]; if (s && s.enter) s.enter(); }
  function go(k) { idx = k; enter(); el.classList.remove('ok'); }
  function next() { idx++; if (idx >= STEPS().length) { finish(); return; } enter(); el.classList.remove('ok'); }
  function pass() { const s = STEPS()[idx]; flash = s.done ? s.done() : ''; okT = 1.3; el.classList.add('ok'); }
  function finish() { finished = true; idx = STEPS().length - 1; el.classList.remove('ok'); markDone(meta.id); paint(plane.info()); showCard('done'); }

  // задача урока - одной строкой, крупно (Mark 2026-12-06: «с выделением основной задачи этапа»)
  const GOAL = { av_ctl: tr('Газ, крен и разворот креном'), av_take: tr('Взлететь и убрать шасси и закрылки'), av_land: tr('Сесть на свой аэродром и отремонтироваться'),
    av_radar: tr('Захватить цель радаром и выйти в зону пуска'), av_mrm: tr('Сбить цель ракетой средней дальности'), av_ir: tr('Сбить цель тепловой ракетой'),
    av_rwr: tr('Уйти от ракеты: ловушки и манёвр'), av_dmg: tr('С повреждениями дойти до аэродрома и отремонтироваться'), av_rules: tr('Сбить противника с настоящим ИИ'),
    av_final: tr('Взлететь и сбить пару противников'), av_sortie: tr('Выбрать штурмовик и подвеску и взлететь'), av_strike: tr('Поразить базу через окно «ТВ» и бомбой'),
    av_pvo: tr('Переставить свой ЗРК и уйти от ракеты чужого'), av_mixed: tr('Дважды поразить базу противника') };
  // тело карточки: задача, шаги плашками (на «?» - текущий выделен, пройденные зелёные), три главных пункта, остальное - под «Подробнее»
  function cardBody(c, mode) {
    const st = STEPS().map((q, k) => `<li class="${mode === 'help' && k < idx ? 'd' : mode === 'help' && k === idx ? 'c' : ''}">${q.t}</li>`).join('');
    const more = c.how.slice(3), errs = c.errs || [];
    return `<div class="lgoal"><i>${tr('Задача')}</i><b>${GOAL[meta.id] || c.title}</b></div><ol class="lsteps">${st}</ol><ul>${li(c.how.slice(0, 3))}</ul>`
      + (more.length || errs.length ? `<details><summary>${tr('Подробнее и ошибки')}</summary>${more.length ? `<ul>${li(more)}</ul>` : ''}${errs.length ? `<h4>${tr('Типичные ошибки')}</h4><ul>${li(errs)}</ul>` : ''}</details>` : '')
      + `<p class="dim">${tr('Самолёт неуязвим, оружие пополняется. «?» - снова эта карточка.')}</p>`;
  }
  // ── окно урока: 'intro' - перед уроком, 'help' - по «?», 'done' - урок пройден ──
  let cardMode = '';
  function showCard(mode) {
    cardMode = mode; carding = true; hold(true);
    const n = AVIA_LESSONS.length, nx = AVIA_LESSONS[li0 + 1], c = L.intro();
    $s('lessonSub').textContent = tr('Урок {0} из {1}{2}', [li0 + 1, n, ' · ' + meta.sec]);
    if (mode === 'done') {
      $s('lessonTitle').textContent = tr('Урок пройден: {0}', [meta.name]);
      $s('lessonBody').innerHTML = iconize(`<p>${L.res()} ${nx ? tr('Следующий урок - <b>{0}</b>: {1}.', [nx.name, nx.desc]) : tr('Это был последний урок «Авиа боя». Теперь - в настоящий бой.')}</p>`);
      goEl.textContent = nx ? tr('Следующий урок') : tr('В меню'); againEl.textContent = tr('Ещё раз'); menuEl.textContent = tr('В меню'); againEl.hidden = false; menuEl.hidden = !nx;
    } else {
      $s('lessonTitle').textContent = c.title; $s('lessonBody').innerHTML = iconize(cardBody(c, mode));
      goEl.textContent = mode === 'intro' ? tr('Начать') : tr('Продолжить'); againEl.textContent = tr('Начать урок заново'); menuEl.textContent = tr('В меню'); againEl.hidden = mode === 'intro'; menuEl.hidden = false;
    }
    scr.classList.add('on'); scr.querySelector('.card').scrollTop = 0;
  }
  function hideCard() { scr.classList.remove('on'); carding = false; cardMode = ''; hold(false); }
  tapB(goEl, () => { if (cardMode === 'done') { if (AVIA_LESSONS[li0 + 1]) load(li0 + 1); else if (onExit) onExit(); return; } const first = cardMode === 'intro'; hideCard(); if (first) enter(); });
  tapB(againEl, () => load(li0));
  tapB(menuEl, () => { if (onExit) onExit(); });
  press(helpEl, () => { if (!carding && plane.ready) showCard('help'); });

  // ── урок: место старта, панель с первого шага, карточка (сразу, если самолёт уже загружен; иначе - как только загрузится) ──
  function load(k) {
    const nx = AVIA_LESSONS[Math.max(0, Math.min(AVIA_LESSONS.length - 1, k))];
    if (meta && (nx.war || meta.war)) { location.replace(new URL(aviaLessonQuery(nx.id), location.href).href); return; } /* «Смешанные»: другой самолёт, набор, наземная война - страница заново */
    li0 = Math.max(0, Math.min(AVIA_LESSONS.length - 1, k)); meta = AVIA_LESSONS[li0]; L = LS[meta.id];
    combat.clearTrain(); for (const m of combat.battle.missiles) if (m.owner === P) m.dead = true;
    tgt = null; killed = false; finished = false; idx = 0; okT = 0; lostT = 0; D = {}; S = { cd: 0 }; el.classList.remove('ok');
    plane.setStart(startOf(L.start));
    try { history.replaceState(null, '', aviaLessonQuery(meta.id)); } catch (_) { /* адрес не меняется - не страшно */ }
    if (plane.ready) { loading = true; plane.reset(); loading = false; paint(plane.info()); showCard('intro'); pending = false; } else { if (carding) hideCard(); pending = true; }
    paintT = 0;
  }
  load(Math.max(0, AVIA_LESSONS.findIndex((l) => l.id === lesson)));

  return {
    // каждый кадр (пока бой не на паузе)
    update(dt) {
      const i = plane.info(); if (!i.ready) return;
      if (pending) { pending = false; paint(i); showCard('intro'); return; }
      if (P.fuel < 0.3) P.fuel = 0.3; /* урок: топливо не кончается */
      if (!finished) {
        if (i.crash) lostT = Math.max(lostT, 0.5); /* жёсткая посадка, земля */
        if (lostT > 0) { if ((lostT -= dt) <= 0) lostT = 0; }
        else if (okT > 0) { if ((okT -= dt) <= 0) next(); }
        else { const s = STEPS()[idx]; if (s.tick) s.tick(i, dt); if (!finished && STEPS()[idx] === s && s.ok(i)) pass(); }
        if (combat.aamMax > 0 && !combat.ammo('radar') && !combat.ammo('ir') && !myMsl() && (D.amT = (D.amT || 0) + dt) > 2) { D.amT = 0; combat.refill(); combat.say(tr('Боезапас пополнен'), 2.5); } /* подвеска пуста - пополнить */
        if (meta.war && G && !combat.hold && !combat.agLeft() && !combat.agFlying() && (D.agT = (D.agT || 0) + dt) > 2) { D.agT = 0; combat.refill(true); combat.say(tr('Ударное оружие пополнено'), 2.5); } /* «Смешанные»: ударное кончилось */
      }
      if ((paintT -= dt) <= 0) { paintT = 0.15; paint(i); }
    },
    // самолёт возвращён на место старта (гибель): урок - с первого шага, без карточки
    reset() { if (loading || pending || combat.hold) return; /* окно вылета: выбор борта меняет самолёт - это не гибель */ combat.clearTrain(); tgt = null; killed = false; if (finished) return; D = {}; idx = 0; okT = 0; lostT = 1.5; el.classList.remove('ok'); enter(); },
    skip() { if (!finished && !carding) { okT = 0; next(); } }, /* проверки: следующий шаг */
    get dbg() { return { pad: onPad(), flared: !!D.flared, m1: D.m1 ? { why: D.m1.why || null, dead: D.m1.dead, hit: !!D.m1.hit } : null, miss: D.miss || 0 }; }, /* проверки: ловушки цели, промахи */
    get step() { return idx; }, get finished() { return finished; }, get carding() { return carding; }, get lesson() { return meta.id; }, load: (id) => load(AVIA_LESSONS.findIndex((l) => l.id === id)),
  };
}
