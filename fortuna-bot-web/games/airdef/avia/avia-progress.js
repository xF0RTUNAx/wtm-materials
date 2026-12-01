// «Авиа бой»: опыт и серебро за бой (Mark 2026-12-01: «как у других» - одиночный бой даёт опыт и серебро, «Про» больше; в рейтинг - только онлайн).
// Тот же путь, что у «Вылета» (progress-net.js runStart / runClaim): номер боя на сервере перед боем (airdef-solo start, game 'avia', era - АР самолёта),
// итог после (claim): ev.akills - воздушные победы, ev.back - ни разу не сбит; used - на чём играли (в «Про» всё должно быть куплено, иначе - как «Аркада»).
// Самолёт АР I - стартовый набор режима (avia-data.js avPlaneFree): в used не идёт. Без аккаунта игры - строка «войдите», как в основной игре.
import { activeAcc, callFn } from '../account.js?v=20261130a';
import { tr, trIf, LOCALE } from '../i18n.js?v=20261130a';
import { avPlaneAr, avLoadOf, avPlaneFree } from './avia-data.js?v=20261201a';

const n2 = (v) => Math.round(v).toLocaleString(LOCALE);
export function createAviaRun({ plane, modern = false, mode = 'arcade' }) {
  let run = null;
  const used = () => [...(avPlaneFree(plane) ? [] : ['air:' + plane]), ...[...new Set(avLoadOf(plane, modern))].map((m) => 'avia:' + m)];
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
        const d = await callFn('airdef-solo', { player_id: activeAcc().id, action: 'claim', run_id: r.id, ev: { akills: o.kills | 0, back: !o.deaths, win: false }, used: used() });
        if (!d || !d.xp) { show(`<span class="dim">${tr('За этот бой опыта нет.')}</span>`); return; }
        const tl = (t) => { const m = /^Время в бою \((\d+) мин\)$/.exec(t); return m ? tr('Время в бою ({0} мин)', [m[1]]) : trIf(t); };
        const lines = (d.lines || []).map(([t, v]) => `<span>${tl(t)}</span><b>+${n2(v)}</b>`).join('') + (d.mult || []).map(([t, k]) => `<span>${trIf(t)}</span><b>×${String(k).replace('.', ',')}</b>`).join('');
        show(`<div class="pgSum"><b>+${n2(d.xp)}</b> ${tr('опыта')} · <b>+${n2(d.silver)}</b> ${tr('серебра')}</div><div class="pgLines">${lines}</div>`
          + (d.real === false && d.real_asked ? `<div class="dim">${tr('«Про» на некупленной технике - засчитано как «Аркада».')}</div>` : ''));
      } catch (e) { show(`<span class="dim">${tr('Опыт не начислен: {0}', [e.message])}</span>`); }
    },
  };
}
