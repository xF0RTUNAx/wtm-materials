// «Авиа бой» онлайн - окна страницы боя (games/avia.html) поверх combat.js: обрыв связи («Связь потеряна, переподключаемся…»), выбор самолёта
// между вылетами (сбит - один из трёх самолётов звена на следующий вылет, таймер до вылета; AVIA_DESIGN.md §1 и §3), итоги онлайн-боя в окне
// одиночного (#endScr: победа / поражение, счёт сторон, таблица игроков) и награда за бой (подписанный итог сервера → airdef-claim, avia-progress.js).
// Связь - avia/net.js, сам бой - combat.js; самолёт сменился - страница боя перезагружается с ним (stand.js onPlane), место ждёт на сервере (resume).
import { tr, trIf } from '../i18n.js?v=20261202x';
import { AV_PLANE, AV_AAM, AV_RANK_NAME, avPlaneAr, avLoadOf, avCount } from './avia-data.js?v=20261201a';
import { claimAvia } from './avia-progress.js?v=20261202w4';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (id) => document.getElementById(id);
// net - avia/net.js; plane() - ключ самолёта на этой странице; onPlane(key, modern) - сменить самолёт (перезагрузка страницы); onMenu() - в ангар
export function createNetUI({ net, plane, onPlane, onMenu }) {
  const myId = () => (net.me ? net.me.id : 0), mine = () => (net.room ? net.room.players.find((p) => p.id === myId()) : null);
  // ── обрыв связи: полоса сверху, пока net.js пробует вернуться (resume) ──
  const bar = document.createElement('div'); bar.id = 'avNet'; document.body.appendChild(bar);
  net.on('re', (re) => { bar.classList.toggle('on', !!re); if (re) bar.innerHTML = `<b>${tr('Связь потеряна, переподключаемся…')}</b>${re.n > 1 ? `<span>${tr('попытка {0}', [re.n])}</span>` : ''}`; });

  // ── между вылетами: сбит - выбор самолёта звена и время до вылета; вылеты кончились - ждём итога ──
  const pick = document.createElement('div'); pick.id = 'avPick'; pick.className = 'screen'; document.body.appendChild(pick);
  let dead = false, out = false, at = 0, busy = null, tick = 0;
  const setOf = () => { const p = mine(), s = p && Array.isArray(p.set) && p.set.length ? p.set : [[plane(), p && p.modern ? 1 : 0]]; return s.filter(([k]) => AV_PLANE[k]); };
  function draw() {
    if (!dead) { pick.classList.remove('on'); return; }
    const left = Math.max(0, Math.ceil(at - performance.now() / 1000)), p = mine(), cur = p ? p.plane : plane(), sorties = p ? p.sorties : 0;
    if (out) {
      pick.innerHTML = `<div class="card"><h1>${tr('Вылеты кончились')}</h1><div class="sub">${tr('Бой идёт - итоги после его конца')}</div><button class="btn alt" data-a="menu">${tr('В ангар')}</button></div>`;
    } else {
      const card = ([k, m]) => { const l = avLoadOf(k, !!m), on = k === cur;
        return `<button class="avc${on ? ' on' : ''}${busy === k ? ' busy' : ''}" data-k="${k}" data-m="${m ? 1 : 0}"><img src="airdef/thumbs/air_${k}.webp?v=20261202x" alt="" onerror="this.style.visibility='hidden'"><b>${esc(trIf(AV_PLANE[k].name))}</b><i>${tr('АР')} ${AV_RANK_NAME[avPlaneAr(k)]}</i><em>${avCount(l).map(([a, n]) => `${esc(trIf(AV_AAM[a].short))} ×${n}`).join(' · ')}</em></button>`; };
      pick.innerHTML = `<div class="card"><h1>${left > 0 ? tr('Вылет через {0} с', [left]) : tr('Вылет…')}</h1><div class="sub">${tr('Вылетов осталось: {0}', [sorties])} · ${tr('выберите самолёт')}</div><div class="avcs">${setOf().map(card).join('')}</div></div>`;
    }
    pick.classList.add('on');
  }
  pick.addEventListener('click', (e) => {
    if (e.target.closest('[data-a="menu"]')) { onMenu(); return; }
    const b = e.target.closest('[data-k]'); if (!b || busy) return;
    const k = b.dataset.k, m = b.dataset.m === '1', p = mine();
    if (p && p.plane === k && !!p.modern === m) return;
    busy = k; net.plane(k, m); draw();
  });
  // сервер принял смену (комната: мой самолёт другой) - страница боя перезагружается с ним; отказ - причина в сообщении боя
  net.on('room', () => { const p = mine(); if (!p) return; if (dead && p.plane !== plane()) { busy = null; onPlane(p.plane, !!p.modern); } else if (dead) draw(); });
  net.on('deny', (m) => { if (m.what === 'plane') { busy = null; draw(); } });
  const down = (respawn, isOut) => { dead = true; out = !!isOut; at = performance.now() / 1000 + (respawn || 0); clearInterval(tick); tick = setInterval(draw, 250); draw(); };
  const up = () => { dead = false; busy = null; clearInterval(tick); draw(); };
  net.on('kill', (m) => { if (m.victim === myId()) down(m.respawn, m.out); });
  net.on('spawn', (m) => { if (m.id === myId()) up(); });
  net.on('you', (m) => { if (m.dead) down(m.respawn, m.out); else up(); });
  net.on('start', (m) => { const y = m.resume && m.resume.you; if (y && y.dead) down(y.respawn, y.out); }); // вернулись после обрыва
  if (net.you && net.you.dead) down(net.you.respawn, net.you.out); // страница открылась (из меню или после смены самолёта), а самолёт сбит

  // ── итоги: окно одиночного боя (#endScr) - результат стороны, счёт, таблица; награда - по подписанному итогу ──
  let claimed = false;
  net.on('end', (m) => {
    up(); const me = m.players.find((q) => q.id === myId()) || {}, team = me.team ?? (mine() || {}).team ?? 0;
    const res = m.win < 0 ? tr('Ничья') : m.win === team ? tr('Победа') : tr('Поражение'), sc = m.score || [0, 0];
    $('endH').textContent = res; $('endScr').classList.toggle('win', m.win === team); $('endScr').classList.toggle('lose', m.win >= 0 && m.win !== team);
    $('endWhy').textContent = m.why === 'wipe' ? tr('у стороны кончились вылеты') : tr('время вышло');
    const row = (q) => `<tr class="${q.id === myId() ? 'me' : ''}"><td>${q.bot ? `<span class="dim">${tr('бот')}</span> ${esc(trIf(String(q.name).replace(/^Бот /, '')))}` : esc(q.name)}</td><td class="pl">${esc(trIf((AV_PLANE[q.plane] || {}).name || ''))}</td><td>${q.k}</td><td>${q.d}</td><td><b>${q.score}</b></td></tr>`;
    const side = (t) => `<div class="avSide s${t}${t === team ? ' mine' : ''}"><div class="hd"><b>${t ? tr('Запад') : tr('Восток')}</b><span>${sc[t]}</span></div><table><thead><tr><th>${tr('Игрок')}</th><th class="pl">${tr('Самолёт')}</th><th>${tr('сбито')}</th><th>${tr('потеряно')}</th><th>${tr('очки')}</th></tr></thead><tbody>${m.players.filter((q) => q.team === t).sort((a, b) => b.score - a.score).map(row).join('')}</tbody></table></div>`;
    $('endTbl').innerHTML = side(team) + side(1 - team);
    if (!claimed) $('endNote').innerHTML = ''; // опыт, серебро и рейтинг - когда придёт подписанный итог (сервер без секрета - его нет)
    if (net.result) take(net.result);
  });
  function take(r) { if (claimed || !r || !r.token) return; claimed = true; claimAvia(r.token, $('endNote'), !!r.rated); }
  net.on('result', take);
  return { get dead() { return dead; } };
}
