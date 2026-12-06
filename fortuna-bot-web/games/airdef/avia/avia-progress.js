// «Авиа бой»: опыт и серебро за бой (Mark 2026-12-01: «как у других» - одиночный бой даёт опыт и серебро, «Про» больше; в рейтинг - только онлайн).
// Тот же путь, что у «Вылета» (progress-net.js runStart / runClaim): номер боя на сервере перед боем (airdef-solo start, game 'avia', era - АР самолёта),
// итог после (claim): ev.akills - воздушные победы, ev.back - ни разу не сбит, «Смешанные» - avObj / sams / avInt (объекты базы, ЗРК, перехват); used - на чём играли (в «Про» всё должно быть куплено, иначе - как «Аркада»).
// Самолёт АР I - стартовый набор режима (avia-data.js avPlaneFree): в used не идёт. Без аккаунта игры - строка «войдите», как в основной игре.
/* global CONFIG */
import { activeAcc, callFn, authBody, siteNoProgress } from '../account.js?v=20261206a';
import { ico } from '../icons.js?v=20261206a';
import { tr, trIf, LOCALE } from '../i18n.js?v=20261206a';
import { avPlaneAr, avLoadOf, avPlaneFree } from './avia-data.js?v=20261206a';

const n2 = (v) => Math.round(v).toLocaleString(LOCALE);
// опыт и серебро - экрану итогов (endview.js): счётчики сверху «Разбора» и в плашке онлайна
const sendReward = (d) => { try { document.dispatchEvent(new CustomEvent('avia-reward', { detail: { xp: d.xp, silver: d.silver, prem: d.prem || 0 } })); } catch (_) { /* без страницы (проверки) */ } };
// usedOf - свой список узлов (набор 2+2+2: все слетавшие борта с их подвесками, stand.js), иначе - самолёт и его ракеты
export function createAviaRun({ plane, modern = false, mode = 'arcade', usedOf = null }) {
  let run = null;
  const used = () => (usedOf ? usedOf() : [...(avPlaneFree(plane) ? [] : ['air:' + plane]), ...[...new Set(avLoadOf(plane, modern))].map((m) => 'avia:' + m)]);
  return {
    start() {
      run = null; const acc = activeAcc(); if (!acc) return;
      const r = { id: null, err: null, need: false }; run = r;
      r.p = callFn('airdef-solo', { player_id: acc.id, action: 'start', game: 'avia', mode, era: avPlaneAr(plane) }).then((d) => { r.id = d.run_id; }).catch((e) => { r.err = e.message; r.need = !!e.need_game; });
    },
    // итог: el - место в окне итогов (#endNote)
    async claim(o, el) {
      const show = (h) => { if (el) el.innerHTML = h; }, r = run; run = null;
      if (!activeAcc()) { show(`<span class="dim">${tr('Опыт и серебро копятся, когда вы вошли в аккаунт игры.')}</span>`); return; }
      if (!r) return;
      show(`<span class="dim">${tr('Начисляем опыт…')}</span>`);
      try {
        await r.p; if (!r.id) throw new Error(r.need ? tr('Создайте аккаунт игры') : r.err || tr('Бой не зарегистрирован'));
        const d = await callFn('airdef-solo', { player_id: activeAcc().id, action: 'claim', run_id: r.id, ev: { akills: o.kills | 0, back: !o.deaths, win: false, avObj: o.avObj | 0, sams: o.sams | 0, avInt: o.avInt | 0 }, used: used() });
        if (!d || !d.xp) { show(`<span class="dim">${tr('За этот бой опыта нет.')}</span>`); return; }
        const tl = (t) => { const m = /^Время в бою \((\d+) мин\)$/.exec(t); return m ? tr('Время в бою ({0} мин)', [m[1]]) : trIf(t); };
        const lines = (d.lines || []).map(([t, v]) => `<span>${tl(t)}</span><b>+${n2(v)}</b>`).join('') + (d.mult || []).map(([t, k]) => `<span>${trIf(t)}</span><b>×${String(k).replace('.', ',')}</b>`).join('');
        sendReward(d);
        show(`<div class="pgSum"><b>+${n2(d.xp)}</b> ${tr('опыта')} · <b>+${n2(d.silver)}</b> ${tr('серебра')}</div><div class="pgLines">${lines}</div>`
          + (d.real === false && d.real_asked ? `<div class="dim">${tr('«Про» на некупленной технике - засчитано как «Аркада».')}</div>` : ''));
      } catch (e) { show(`<span class="dim">${tr('Опыт не начислен: {0}', [e.message])}</span>`); }
    },
  };
}

// онлайн-бой (avia/netui.js): подписанный итог сервера (game-server/avia-rooms.js, g: 'avia') → функция сайта airdef-claim, как онлайн основной
// игры (online.js claimOnline): опыт и серебро за бой, в быстром бою «Про» - очки рейтинга (rated). el - #endNote окна итогов
export async function claimAvia(token, el, rated = false) {
  const show = (h) => { if (el) el.innerHTML = h; };
  const acc = activeAcc(); if (!acc || typeof CONFIG === 'undefined' || !CONFIG.SUPABASE_URL || String(acc.id).startsWith('rmock-')) { if (!acc) show(`<span class="dim">${tr('Опыт и серебро копятся, когда вы вошли в аккаунт игры.')}</span>`); return; }
  show(`<span class="dim">${tr('Начисляем опыт…')}</span>`);
  try {
    const key = String(CONFIG.SUPABASE_ANON_KEY).replace(/[^\x21-\x7E]/g, '');
    const res = await fetch(CONFIG.SUPABASE_URL + '/functions/v1/airdef-claim', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, apikey: key }, body: JSON.stringify({ ...authBody(acc), token }) }); // keepalive - дойдёт, даже если сразу ушли в меню
    const d = await res.json().catch(() => ({}));
    if (res.status === 403 && d.need_game) { if (acc.kind === 'site') siteNoProgress(); show(`<span class="dim">${tr('Создайте аккаунт игры - бой не засчитан')}</span>`); return; }
    if (!res.ok) { show(`<span class="dim">${tr('Опыт не начислен: {0}', [trIf(d.error || tr('Ошибка сервера'))])}</span>`); return; }
    const pr = d.progress, tl = (t) => { const m = /^Время в бою \((\d+) мин\)$/.exec(t); return m ? tr('Время в бою ({0} мин)', [m[1]]) : trIf(t); };
    const lines = pr ? (pr.lines || []).map(([t, v]) => `<span>${tl(t)}</span><b>+${n2(v)}</b>`).join('') + (pr.mult || []).map(([t, k]) => `<span>${trIf(t)}</span><b>×${String(k).replace('.', ',')}</b>`).join('') : '';
    const rt = d.rating && typeof d.rating.points === 'number' ? (acc.kind === 'airdef' ? (d.rating.parts && d.rating.parts.idle ? tr('Рейтинг: 0 - без действий в бою') : tr('Рейтинг: <b>+{0}</b>', [n2(d.rating.points)])) : d.rating.points > 0 ? tr('Очки рейтинга: <b>{0}</b> - засчитаются, когда перенесёте прогресс в аккаунт игры', [n2(d.rating.points)]) : '')
      : rated && d.offseason ? tr('Межсезонье: бой в рейтинг не идёт') : '';
    if (pr && pr.xp) sendReward(pr);
    show((pr && pr.xp ? `<div class="pgSum"><b>+${n2(pr.xp)}</b> ${tr('опыта')} · <b>+${n2(pr.silver)}</b> ${tr('серебра')}</div><div class="pgLines">${lines}</div>` : `<span class="dim">${tr('Результат засчитан')}</span>`)
      + (rt ? `<div class="avRat">${ico('rating', 'ii')} ${rt}</div>` : ''));
  } catch (e) { show(`<span class="dim">${tr('Опыт не начислен: {0}', [e.message])}</span>`); }
}
