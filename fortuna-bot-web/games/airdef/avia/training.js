// «Авиа бой»: обучение (вход - кнопка «Обучение» в меню режима, avia.html?train=1&plane=mig29&load=base&atmo=clear&mode=arcade). Короткий полёт с подсказками:
// игрок выполняет шаг - шаг засчитывается сам (газ, взлёт, шасси, набор высоты, разворот, захват РЛС, Р-27Р и Р-73 по учебным целям, защита от ракеты, возврат на аэродром).
// Всё на клиенте. Бой (combat.js, параметр train) сам ботов не ставит: учебные мишени ставит сценарий (combat.trainBot / trainShoot), события боя - combat.on(...).
// Панель шага - сверху по центру (на телефоне ниже СПО), чтобы не закрывать «Табло» и кнопки; пройденное обучение - localStorage fortuna_avia_train (галочка на кнопке в меню).
/* global THREE */
import { tr, LANG, L10N } from '../i18n.js?v=20261130a';
import { ico } from '../icons.js?v=20261130a';

export const TRAIN_KEY = 'fortuna_avia_train';
const DEC = LANG === 'en' ? '.' : ',';
const KM = (m) => tr('{0} км', [(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', DEC)]);
const wrapPI = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

const CSS = `#trn{position:fixed;z-index:14;top:var(--top,10px);left:max(304px,calc(50% - 215px));width:430px;max-width:calc(100vw - 304px - 110px);box-sizing:border-box;padding:6px 10px 8px;background:rgba(9,12,9,.88);border:1px solid rgba(120,132,104,.9);color:#fff;font:500 13px/1.38 'Golos Text',-apple-system,system-ui,sans-serif;pointer-events:auto;user-select:none;-webkit-user-select:none}
#trn.ok{border-color:#86efac}
#trn .tdots{display:flex;gap:3px;margin:0 0 5px}#trn .tdots i{flex:1;height:3px;background:rgba(233,230,220,.2)}#trn .tdots i.d{background:#86efac}#trn .tdots i.c{background:#e8b04a}
#trn .trow{display:flex;align-items:center;justify-content:space-between;gap:8px}
#trn .tn{font:500 10.5px 'Oswald',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#e8b04a}
#trn .tskip{border:1px solid rgba(233,230,220,.3);background:rgba(16,20,15,.6);color:#d5d8c8;font:600 11px 'Golos Text',sans-serif;padding:2px 9px;cursor:pointer}
#trn .ttl{display:block;font:500 17px/1.2 'Oswald',sans-serif;letter-spacing:.03em;margin:2px 0}
#trn .ttl .ii{width:1em;height:1em;vertical-align:-.15em;margin-right:5px;color:#86efac}
#trn .thn{color:#dfe3d3}#trn .thn b{color:#f3c96f;font-weight:700}
#trn .tlv{color:#a9d2ff;font-weight:600}
#trn .tfin{display:none;gap:8px;margin-top:8px}#trn.fin .tfin{display:flex}#trn.fin .tskip{display:none}
#trn .tbtn{flex:1;padding:7px 8px;border:0;cursor:pointer;background:#e8b04a;color:#17190f;font:500 14px 'Oswald',sans-serif;letter-spacing:.05em}
#trn .tbtn.alt{background:#1c2318;color:#e9e6dc;border:1px solid #3a4334;font:600 13px 'Golos Text',sans-serif;letter-spacing:0}
body.coarse #trn{top:calc(max(4px,var(--sa-t,0px)) + 96px);left:max(232px,calc(50% - 190px));width:380px;max-width:calc(100vw - 244px - var(--sa-r,0px));padding:4px 8px 5px;font-size:11.5px;line-height:1.3}
body.coarse #trn .ttl{font-size:14px}body.coarse #trn .tn{font-size:9.5px}body.coarse #trn .tbtn{padding:5px 6px;font-size:13px}
body.train.coarse #warn{top:52%}body.train.coarse #msg{top:60%}`; /* предупреждение и сообщения на телефоне - ниже панели шага */

// combat - createCombat (combat.js, train: true); plane - createPlane; ground(x, z) - высота земли; home - площадка своего аэродрома { x, z }; touch - сенсорные подсказки; onExit - выход в меню
export function createTraining({ combat, plane, ground, home = null, touch = false, onExit = null }) {
  const P = plane.craft, V = new THREE.Vector3(), V2 = new THREE.Vector3();
  const css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css); document.body.classList.add('train');
  const el = document.createElement('div'); el.id = 'trn';
  el.innerHTML = '<div class="tdots"></div><div class="trow"><span class="tn"></span><button class="tskip" tabindex="-1"></button></div><b class="ttl"></b><div class="thn"></div><div class="tlv"></div><div class="tfin"><button class="tbtn tgo" tabindex="-1"></button><button class="tbtn alt tagain" tabindex="-1"></button></div>';
  document.body.appendChild(el);
  const $q = (c) => el.querySelector(c), dotsEl = $q('.tdots'), nEl = $q('.tn'), skipEl = $q('.tskip'), ttlEl = $q('.ttl'), hnEl = $q('.thn'), lvEl = $q('.tlv'), goEl = $q('.tgo'), againEl = $q('.tagain');
  skipEl.textContent = tr('Пропустить'); goEl.textContent = tr('В меню'); againEl.textContent = tr('Ещё раз');
  // кнопки панели - по нажатию (не click): фокус на них не уходит, пробел и Enter боя их не нажимают
  const press = (b, f) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); f(); });

  const fwdOf = (o, out) => { const cp = Math.cos(o.pitch); return out.set(-Math.sin(o.yaw) * cp, Math.sin(o.pitch), -Math.cos(o.yaw) * cp); };
  const clock = (p) => { /* где точка p относительно носа, в часах (как СПО) */ const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), dx = p.x - P.pos.x, dz = p.z - P.pos.z, a = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz); return ((Math.round(a / (Math.PI / 6)) % 12) + 12) % 12 || 12; };
  const where = (p, d) => tr('{0}, на {1} ч', [KM(d), clock(p)]);
  const myMsl = () => combat.battle.missiles.some((m) => !m.dead && m.owner === P);
  const pcOr = (a, b) => (touch ? b : a);

  let idx = 0, okT = 0, flash = '', retake = false, finished = false, S = {}, tgt = null, killed = false, paintT = 0;

  // ── цели: впереди по носу на d метров (flat - по горизонту, выше игрока на 200 м), курс как у игрока ──
  function place(e, d, flat) {
    fwdOf(P, V); if (flat) { V.y = 0; if (V.lengthSq() < 0.01) V.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); V.normalize(); }
    e.pos.copy(P.pos).addScaledVector(V, d); e.pos.y = Math.max(e.pos.y + (flat ? 200 : 0), ground(e.pos.x, e.pos.z) + (flat ? 1200 : 700)); e.yaw = P.yaw;
  }
  function target(d, flat, speed) { const e = combat.trainBot(P.pos, P.yaw, speed, false); place(e, d, flat); tgt = e; killed = false; S.cd = 0; return e; }
  // цель ушла далеко или осталась позади - снова впереди (пока летит ракета игрока, не трогаем)
  function keep(d, flat) {
    const e = tgt; if (!e || e.dead) return; V.copy(e.pos).sub(P.pos); const dd = V.length(); fwdOf(P, V2);
    if ((V.dot(V2) < 0 && dd > 1500 || dd > 2 * d + 8000) && S.cd <= 0 && !myMsl()) { place(e, d, flat); S.cd = 4; combat.say(tr('Цель снова впереди'), 2.5); }
  }
  // боезапас нужного вида кончился и ракет в воздухе нет - пополнить
  function ammoKeep(kind) { if (!combat.ammo(kind) && !myMsl() && (S.am = (S.am || 0) + 1) > 30) { combat.refill(); combat.say(tr('Боезапас пополнен'), 2.5); S.am = 0; } }
  const wrongW = (kind) => combat.selected() !== kind;

  const STEPS = [
    { t: tr('Газ на максимум'), ok: (i) => i.thr >= 0.95,
      h: (i) => [pcOr(tr('Нажимайте <b>W</b>: газ растёт ступенями, нужно 100 %. Форсаж - <b>Shift</b>.'), tr('Нажимайте кнопку «Газ», пока не будет 100 % (или поднимите ползунок газа вверх).')), tr('Газ: {0} %', [Math.round(i.thr * 100)])] },
    { t: tr('Взлёт'), ok: (i) => !i.ground && i.agl > 30,
      h: (i) => [pcOr(tr('Разгоняйтесь по полосе. На 280-300 км/ч плавно возьмите ручку на себя: <b>стрелка вверх</b> - нос поднимется, самолёт оторвётся.'), tr('Разгоняйтесь по полосе. На 280-300 км/ч плавно сдвиньте ручку вверх (палец слева) или нажмите верхнюю стрелку крестовины: нос поднимется, самолёт оторвётся.')), tr('Скорость: {0} км/ч', [Math.round(i.v)])] },
    { t: L10N.gear, ok: (i) => !i.ground && !i.gear,
      h: () => [pcOr(tr('Уберите шасси: клавиша <b>G</b>.'), tr('Уберите шасси: кнопка «Шасси» (колесо).')), ''] },
    { t: tr('Набор высоты'), ok: (i) => i.agl >= 1500 && i.v >= 650,
      h: (i) => [tr('Наберите высоту 1500 м и скорость 650 км/ч: газ на максимум, нос на 10-15° выше горизонта.'), tr('Сейчас: {0} м · {1} км/ч', [Math.round(Math.max(0, i.agl)), Math.round(i.v)])] },
    { t: tr('Разворот'), enter: () => { S.yaw = P.yaw; S.acc = 0; }, tick: () => { const y = P.yaw; S.acc += wrapPI(y - S.yaw); S.yaw = y; }, ok: () => Math.abs(S.acc) >= Math.PI / 2,
      h: () => [pcOr(tr('Накреньте самолёт клавишей <b>A</b> или <b>D</b> и плавно возьмите ручку на себя (<b>стрелка вверх</b>): нужно повернуть на 90°.'), tr('Наклоните ручку влево или вправо и немного вверх (или жмите стрелки крестовины): нужно повернуть на 90°.')), tr('Поворот: {0}° из 90°', [Math.min(90, Math.round(Math.abs(S.acc) * 180 / Math.PI))])] },
    { t: tr('Радар'), enter: () => { combat.clearTrain(); target(15000, true, 100); }, tick: (i, dt) => { S.cd -= dt; keep(15000, true); }, ok: () => killed || (P.radar.lock && P.radar.lock === tgt),
      h: () => [pcOr(tr('Впереди летит цель. Наведите на неё нос и нажмите <b>R</b> - РЛС возьмёт её на сопровождение.'), tr('Впереди летит цель. Наведите на неё нос и нажмите «Захват» (значок прицела).')), tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
    { t: tr('Ракета средней дальности'), enter: () => { if (!killed) { if (!tgt || tgt.dead) { combat.clearTrain(); target(15000, true, 100); } if (!combat.ammo('radar')) combat.refill(); } }, tick: (i, dt) => { S.cd -= dt; keep(15000, true); ammoKeep('radar'); }, ok: () => killed,
      h: () => [pcOr(tr('Выберите <b>{0}</b> (<b>Q</b> или тап по строке в «Табло»). Когда в «Табло» появится «В ЗОНЕ» - пуск: <b>Пробел</b>. Держите цель на РЛС, пока ракета летит.', [combat.weaponName('radar')]), tr('Выберите <b>{0}</b> тапом по «Табло» слева вверху. Когда там «В ЗОНЕ» - нажмите «Пуск» и держите цель на РЛС, пока ракета летит.', [combat.weaponName('radar')])),
        wrongW('radar') ? tr('Сейчас выбрана не та ракета - смените оружие.') : !P.radar.lock ? tr('Захват потерян - наведите нос на цель и захватите её снова.') : tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
    { t: tr('Ближний бой'), enter: () => { combat.clearTrain(); if (!combat.ammo('ir')) combat.refill(); target(3000, false, Math.max(100, Math.min(220, P.speed * 0.75))); }, tick: (i, dt) => { S.cd -= dt; keep(3000, false); ammoKeep('ir'); }, ok: () => killed,
      h: () => [pcOr(tr('Выберите <b>{0}</b> (<b>Q</b> или тап по строке в «Табло»), наведите нос на цель. Услышав тон захвата («ГСН: ЗАХВАТ») - пуск: <b>Пробел</b>.', [combat.weaponName('ir')]), tr('Выберите <b>{0}</b> тапом по «Табло» слева вверху, наведите нос на цель. Услышав тон захвата («ГСН: ЗАХВАТ») - нажмите «Пуск».', [combat.weaponName('ir')])),
        wrongW('ir') ? tr('Сейчас выбрана не та ракета - смените оружие.') : tgt && !tgt.dead ? tr('Цель: {0}', [where(tgt.pos, tgt.pos.distanceTo(P.pos))]) : ''] },
    { t: tr('Защита'),
      enter: () => { combat.clearTrain(); P.flares = Math.max(P.flares, 16); P.chaff = Math.max(P.chaff, 16); S.ph = 0; S.w = 2.5; S.res = null; S.fl = 0; S.att = null;
        fwdOf(P, V); V.y = 0; V.normalize(); V2.set(-V.z, 0, V.x); const e = combat.trainBot(P.pos, P.yaw, Math.max(P.speed, 150), true); e.pos.copy(P.pos).addScaledVector(V, -5000).addScaledVector(V2, 1500); e.yaw = P.yaw; S.att = e; },
      tick: (i, dt) => { const e = S.att; if (!e || e.dead) return;
        if (S.ph === 0) { if ((S.w -= dt) > 0) return;
          V.copy(e.pos).sub(P.pos); const d = V.length(); if (d > 9000 || d < 1500) { fwdOf(P, V); V.y = 0; V.normalize(); V2.set(-V.z, 0, V.x); e.pos.copy(P.pos).addScaledVector(V, -5000).addScaledVector(V2, 1500); e.pos.y = P.pos.y; e.yaw = P.yaw; } // игрок развернулся - учебный бот снова сзади
          S.m = combat.trainShoot(e); S.ph = 1; }
        else if (!S.res && (S.fl += dt) > 45) S.res = 'miss'; },
      ok: () => !!S.res, done: () => (S.res === 'hit' ? tr('Попадание! В бою это стоило бы самолёта') : tr('Ракета ушла мимо - так держать!')),
      h: () => [S.ph === 0 ? tr('Сзади заходит противник. Следите за СПО и будьте готовы к манёвру.') : pcOr(tr('По вам пущена ракета! Бросайте ловушки (<b>X</b> или <b>C</b>, держите) и резко маневрируйте: уходите поперёк ракеты.'), tr('По вам пущена ракета! Держите кнопку «Ловушки» и резко маневрируйте: уходите поперёк ракеты.')), ''] },
    { t: tr('Возврат'), enter: () => { combat.clearTrain(); S.rep = false; }, ok: () => S.rep,
      h: () => [pcOr(tr('Топливо и ракеты пополняются на своём аэродроме: выпустите шасси (<b>G</b>), сядьте на полосу и остановитесь на площадке.'), tr('Топливо и ракеты пополняются на своём аэродроме: выпустите шасси (кнопка «Шасси»), сядьте на полосу и остановитесь на площадке.')),
        combat.repairT > 0 ? tr('Идёт ремонт и пополнение: {0} с', [Math.ceil(combat.repairT)]) : home ? tr('Аэродром: {0}', [where(home, Math.hypot(home.x - P.pos.x, home.z - P.pos.z))]) : ''] },
  ];

  // ── события боя ──
  combat.on('kill', (e) => { if (e === tgt) killed = true; });
  combat.on('hurt', (m) => { if (STEPS[idx] && S.m && m === S.m && !S.res) S.res = 'hit'; });
  combat.on('mslEnd', (m) => { if (S.m && m === S.m && !S.res) S.res = 'miss'; });
  combat.on('repaired', () => { if (idx === STEPS.length - 1) S.rep = true; });

  // ── панель ──
  const put = (e, k, v, prop = 'innerHTML') => { if (e['_' + k] !== v) { e['_' + k] = v; e[prop] = v; } };
  function paint(i) {
    put(dotsEl, 'd', STEPS.map((s, k) => `<i class="${k < idx || (k === idx && okT > 0) ? 'd' : k === idx ? 'c' : ''}"></i>`).join(''));
    if (finished) { put(nEl, 'n', ''); put(ttlEl, 't', `${ico('ok', 'ii')}${tr('Обучение пройдено')}`); put(hnEl, 'h', tr('Вы взлетели, набрали высоту, захватили цель, сбили её ракетами и ушли от удара. Теперь - в бой.')); put(lvEl, 'l', ''); return; }
    put(nEl, 'n', tr('Шаг {0} из {1}', [idx + 1, STEPS.length]));
    const s = STEPS[idx];
    if (retake) { put(ttlEl, 't', tr('Новый вылет')); put(hnEl, 'h', tr('Газ - на максимум, взлетите и уберите шасси: обучение продолжится с этого шага.')); put(lvEl, 'l', ''); return; }
    if (okT > 0) { put(ttlEl, 't', `${ico('ok', 'ii')}${tr('Готово')}`); put(hnEl, 'h', flash); put(lvEl, 'l', ''); return; }
    const [a, b] = s.h(i); put(ttlEl, 't', s.t); put(hnEl, 'h', a); put(lvEl, 'l', b);
  }
  const mark = () => { try { localStorage.setItem(TRAIN_KEY, '1'); } catch (_) { /* приватный режим - без отметки */ } };
  function enter() { S = { cd: 0 }; okT = 0; flash = ''; const s = STEPS[idx]; if (s.enter) s.enter(); }
  function next() { idx++; if (idx >= STEPS.length) { finished = true; combat.clearTrain(); mark(); el.classList.add('fin'); el.classList.remove('ok'); paint(plane.info()); return; } enter(); el.classList.remove('ok'); }
  function pass() { const s = STEPS[idx]; flash = s.done ? s.done() : ''; okT = 1.3; el.classList.add('ok'); }
  function restart() { combat.clearTrain(); tgt = null; killed = false; finished = false; retake = false; idx = 0; el.classList.remove('fin', 'ok'); enter(); plane.reset(); }
  press(skipEl, () => { if (finished) return; if (retake) { retake = false; enter(); return; } if (okT > 0) return; next(); });
  press(goEl, () => { if (onExit) onExit(); });
  press(againEl, restart);
  enter();

  return {
    // каждый кадр (пока бой не на паузе)
    update(dt) {
      const i = plane.info(); if (!i.ready) return;
      if (!finished) {
        if (retake) { if (!i.ground && i.agl > 30 && !i.gear) { retake = false; enter(); } }
        else if (okT > 0) { if ((okT -= dt) <= 0) next(); }
        else { const s = STEPS[idx]; if (s.tick) s.tick(i, dt); if (s.ok(i)) pass(); }
      }
      if ((paintT -= dt) <= 0 || finished) { paintT = 0.15; paint(i); }
    },
    // самолёт возвращён на полосу (гибель или «Ещё раз»): с шага «Шасси» - сначала новый взлёт, потом тот же шаг
    reset() { combat.clearTrain(); tgt = null; if (finished || idx < 2) return; retake = true; okT = 0; el.classList.remove('ok'); },
    get step() { return idx; }, get finished() { return finished; },
  };
}
