// «Авиа бой»: карта (Mark 2026-12-01: «возможность просматривать карту»). Кнопка «Карта» сверху справа (рядом со звуком и паузой) или клавиша M.
// Основа - снимок рельефа Прованса (avia/map_provence.webp: квадрат зоны боя ±64 км, север сверху - из world-provence/preview.png).
// На карте: оба аэродрома без названий (Mark 2026-12-01: свой - синий, вражеский - красный), своё ПВО с зоной, свой самолёт с курсом, союзники, противники - в «Аркаде» все, в «Про» - только замеченные
// (в контактах РЛС или ближе 8 км, как метки боя), граница зоны, масштаб, расстояние и курс до своего аэродрома. Рисуется 10 раз в секунду, пока открыта.
import { tr } from '../i18n.js?v=20261212a';

const font = (px) => `600 ${px}px "Golos Text", -apple-system, Segoe UI, sans-serif`;

export function createAviaMap({ airs = [], side = 'east', R = 64000, base, pro = false }) {
  const c = document.createElement('canvas'); c.id = 'avMap'; document.body.appendChild(c); const x = c.getContext('2d');
  const img = new Image(); img.src = base + 'map_provence.webp?v=20261205a';
  let on = false, t = 0, pick = null, kk = 0;
  // наземная война: нажатие по карте - выбор своего ЗРК и позиции (combat.mapPick); карта тогда ловит касания
  c.addEventListener('pointerdown', (e) => { if (!pick || !kk) return; e.preventDefault(); e.stopPropagation(); const r = c.getBoundingClientRect(), s = c.width / r.width;
    pick((e.clientX - r.left) * s / kk - R, (e.clientY - r.top) * s / kk - R, 14 * s / kk); t = 0; });
  function setPick(f) { pick = f; c.style.pointerEvents = f ? 'auto' : ''; }
  function toggle(v) { on = v === undefined ? !on : !!v; c.style.display = on ? 'block' : 'none'; t = 0; }
  const label = (s, px, pz, col, dy = -12) => { if (x.textAlign === 'center') { const hw = x.measureText(s).width / 2 + 4; px = Math.min(Math.max(px, hw), c.width - hw); } /* у края - подпись не обрезается */ x.fillStyle = col; x.strokeStyle = 'rgba(0,0,0,.75)'; x.lineWidth = 3; x.strokeText(s, px, pz + dy); x.fillText(s, px, pz + dy); };
  function arrow(px, pz, yaw, col, r) { x.save(); x.translate(px, pz); x.rotate(-yaw); x.fillStyle = col; x.strokeStyle = 'rgba(0,0,0,.7)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, -r); x.lineTo(r * 0.65, r * 0.75); x.lineTo(0, r * 0.35); x.lineTo(-r * 0.65, r * 0.75); x.closePath(); x.fill(); x.stroke(); x.restore(); }

  // me - свой самолёт { pos, yaw, radar }, foes / allies - { pos, yaw, dead, S: { short, name, code } }
  function draw(dt, { me, foes = [], allies = [], sams = [], samMsl = [], war = null, helps = [] }) {
    if (!on || !me) return; t -= dt; if (t > 0) return; t = 0.1;
    const dpr = Math.min(2, window.devicePixelRatio || 1), css = Math.max(200, Math.min(innerWidth, innerHeight) - 40), S = Math.round(css * dpr);
    if (c.width !== S) { c.width = c.height = S; c.style.width = c.style.height = css + 'px'; }
    const k = (kk = S / (2 * R)), P2 = (px, pz) => [(px + R) * k, (pz + R) * k], fs = Math.round(11 * dpr);
    x.clearRect(0, 0, S, S); if (img.complete && img.naturalWidth) x.drawImage(img, 0, 0, S, S); else { x.fillStyle = '#1d2a1d'; x.fillRect(0, 0, S, S); }
    x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(0, 0, S, S);
    x.font = font(fs); x.textAlign = 'center';
    // граница зоны боя - край карты
    x.strokeStyle = 'rgba(248,113,113,.85)'; x.lineWidth = 2 * dpr; x.setLineDash([8 * dpr, 6 * dpr]); x.strokeRect(dpr, dpr, S - 2 * dpr, S - 2 * dpr); x.setLineDash([]);
    // аэродромы: полосы - две черты вдоль оси площадки, свой - зелёный
    let home = null;
    for (const a of airs) {
      const [px, pz] = P2(a.x, a.z), own = a.side === side, col = own ? '#60a5fa' : '#f87171', ca = Math.cos(a.a || 0), sa = Math.sin(a.a || 0);
      if (own) home = a;
      x.strokeStyle = col; x.lineWidth = 3 * dpr; x.beginPath();
      for (const zz of [-600, 600]) { const p0 = P2(a.x - 1500 * ca + zz * sa, a.z + 1500 * sa + zz * ca), p1 = P2(a.x + 1500 * ca + zz * sa, a.z - 1500 * sa + zz * ca); x.moveTo(p0[0], p0[1]); x.lineTo(p1[0], p1[1]); }
      x.stroke(); x.beginPath(); x.arc(px, pz, 9 * dpr, 0, 7); x.lineWidth = 1.5 * dpr; x.stroke();
    }
    // наземная война: базы (квадрат; разрушенный - крест), свои позиции ЗРК (свободная - кружок), комплексы в пути (ромб и линия к позиции), выбранный ЗРК
    if (war) {
      for (const b of war.bases) { const [px, pz] = P2(b.x, b.z), r = 5 * dpr, col = b.foe ? '#f87171' : '#60a5fa'; x.lineWidth = 1.5 * dpr; x.strokeStyle = 'rgba(0,0,0,.7)';
        x.fillStyle = b.dead ? 'rgba(60,60,60,.85)' : col; x.fillRect(px - r, pz - r, 2 * r, 2 * r); x.strokeRect(px - r, pz - r, 2 * r, 2 * r);
        if (b.dead) { x.strokeStyle = col; x.beginPath(); x.moveTo(px - r, pz - r); x.lineTo(px + r, pz + r); x.moveTo(px + r, pz - r); x.lineTo(px - r, pz + r); x.stroke(); } }
      for (const q of war.spots) if (q.free) { const [px, pz] = P2(q.x, q.z); /* выбран комплекс: можно - зелёное кольцо, нельзя - серое пунктиром + знак причины (самолёт противника - красный треугольник, середина карты - черта) */
        x.strokeStyle = q.ok ? 'rgba(134,239,172,.95)' : q.why ? 'rgba(148,163,184,.55)' : 'rgba(191,219,254,.9)'; x.lineWidth = (q.ok ? 2.2 : 1.5) * dpr; if (!q.ok) x.setLineDash([3 * dpr, 3 * dpr]); x.beginPath(); x.arc(px, pz, (q.ok ? 8 : 7) * dpr, 0, 7); x.stroke(); x.setLineDash([]);
        if (q.kind === 'foe') { const r = 3.2 * dpr; x.fillStyle = '#f87171'; x.beginPath(); x.moveTo(px, pz - r); x.lineTo(px + r, pz + r * 0.8); x.lineTo(px - r, pz + r * 0.8); x.closePath(); x.fill(); }
        else if (q.kind === 'mid') { x.strokeStyle = 'rgba(148,163,184,.9)'; x.lineWidth = 2 * dpr; x.beginPath(); x.moveTo(px - 4 * dpr, pz); x.lineTo(px + 4 * dpr, pz); x.stroke(); }
        else if (q.kind === 'busy') { x.fillStyle = 'rgba(148,163,184,.9)'; x.beginPath(); x.arc(px, pz, 1.8 * dpr, 0, 7); x.fill(); } }
      for (const m of war.moving) { const [px, pz] = P2(m.x, m.z), [tx, tz] = P2(m.to.x, m.to.z); x.strokeStyle = 'rgba(147,197,253,.8)'; x.lineWidth = 1.5 * dpr; x.setLineDash([4 * dpr, 4 * dpr]); x.beginPath(); x.moveTo(px, pz); x.lineTo(tx, tz); x.stroke(); x.setLineDash([]);
        const r = 5 * dpr; x.fillStyle = '#93c5fd'; x.beginPath(); x.moveTo(px, pz - r); x.lineTo(px + r, pz); x.lineTo(px, pz + r); x.lineTo(px - r, pz); x.closePath(); x.fill(); label(tr('{0} · в пути {1} с', [m.name, m.left]), px, pz, '#bfdbfe', -10 * dpr); }
      if (war.sel) { const [px, pz] = P2(war.sel.x, war.sel.z); x.strokeStyle = war.sel.bad ? '#fca5a5' : '#fde68a'; x.lineWidth = 2.5 * dpr; x.beginPath(); x.arc(px, pz, 11 * dpr, 0, 7); x.stroke(); }
    }
    // ПВО аэродромов: своё (Mark 2026-12-05) - голубое; чужое - красное, после его первого пуска (Mark 2026-12-06); зона по горизонту - пунктир
    for (const u of sams) {
      const [px, pz] = P2(u.x, u.z); x.strokeStyle = u.foe ? 'rgba(252,165,165,.55)' : 'rgba(147,197,253,.55)'; x.lineWidth = 1.5 * dpr; x.setLineDash([5 * dpr, 4 * dpr]); x.beginPath(); x.arc(px, pz, u.r * k, 0, 7); x.stroke(); x.setLineDash([]);
      const r = 6 * dpr; x.fillStyle = u.foe ? 'rgba(248,113,113,.85)' : 'rgba(96,165,250,.85)'; x.strokeStyle = 'rgba(0,0,0,.7)'; x.beginPath(); x.moveTo(px, pz - r); x.lineTo(px + r, pz + r * 0.8); x.lineTo(px - r, pz + r * 0.8); x.closePath(); x.fill(); x.stroke();
      label(u.name, px, pz, u.foe ? '#fecaca' : '#bfdbfe', 18 * dpr);
    }
    // ракеты ЗРК в полёте (Mark 2026-12-06): точка и хвост по курсу; чужая - красная, своя - голубая
    for (const m of samMsl) { const [px, pz] = P2(m.x, m.z), h = Math.hypot(m.dx, m.dz) || 1, c = m.foe ? '#f87171' : '#60a5fa';
      x.strokeStyle = c; x.lineWidth = 2 * dpr; x.beginPath(); x.moveTo(px, pz); x.lineTo(px - m.dx / h * 9 * dpr, pz - m.dz / h * 9 * dpr); x.stroke();
      x.fillStyle = c; x.beginPath(); x.arc(px, pz, 2.5 * dpr, 0, 7); x.fill(); }
    // противники: «Аркада» - все, «Про» - замеченные
    const seen = (e) => !pro || (me.radar && me.radar.contacts && me.radar.contacts.has && me.radar.contacts.has(e)) || e.pos.distanceTo(me.pos) < 8000;
    for (const e of foes) { if (e.dead || !seen(e)) continue; const [px, pz] = P2(e.pos.x, e.pos.z); arrow(px, pz, e.yaw, '#f87171', 7 * dpr); label((e.S && (e.S.short || e.S.name)) || '', px, pz, '#fecaca', -11 * dpr); }
    for (const a of allies) { if (a.dead) continue; const [px, pz] = P2(a.pos.x, a.pos.z); arrow(px, pz, a.yaw, '#60a5fa', 7 * dpr); const al = a.label || (a.S && (a.S.short || a.S.name)); if (al) label(al, px, pz, '#bfdbfe', -11 * dpr); }
    // «Нужна помощь» союзника (combat.helps(): последние 8 с) - пульсирующее золотое кольцо и имя
    const pulse = (performance.now() / 600) % 1;
    for (const h of helps) { if (!Number.isFinite(h.x) || !Number.isFinite(h.z)) continue; const [px, pz] = P2(h.x, h.z);
      x.strokeStyle = `rgba(251,191,36,${1 - pulse})`; x.lineWidth = 2.5 * dpr; x.beginPath(); x.arc(px, pz, (8 + 14 * pulse) * dpr, 0, 7); x.stroke();
      x.strokeStyle = '#fbbf24'; x.lineWidth = 2 * dpr; x.beginPath(); x.arc(px, pz, 6 * dpr, 0, 7); x.stroke(); if (h.name) label(h.name, px, pz, '#fde68a', -12 * dpr); }
    // свой самолёт и курс (3 км вперёд)
    const [mx, mz] = P2(me.pos.x, me.pos.z); x.strokeStyle = 'rgba(125,211,252,.8)'; x.lineWidth = 1.5 * dpr; x.beginPath(); x.moveTo(mx, mz); x.lineTo(mx - Math.sin(me.yaw) * 3000 * k * 3, mz - Math.cos(me.yaw) * 3000 * k * 3); x.stroke();
    arrow(mx, mz, me.yaw, '#7dd3fc', 9 * dpr);
    // масштаб 20 км и до своего аэродрома
    x.textAlign = 'left'; const L = 20000 * k, y0 = S - 14 * dpr; x.strokeStyle = '#fff'; x.lineWidth = 2 * dpr; x.beginPath(); x.moveTo(12 * dpr, y0); x.lineTo(12 * dpr + L, y0); x.stroke();
    label(tr('{0} км', [20]), 12 * dpr, y0, '#fff', -6 * dpr);
    if (home) {
      const dx = home.x - me.pos.x, dz = home.z - me.pos.z, d = Math.hypot(dx, dz), hdg = Math.round(((Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360);
      x.textAlign = 'center'; label(tr('Свой аэродром: {0} км, курс {1}°', [Math.round(d / 1000), hdg]), S / 2, 22 * dpr, '#bfdbfe', 0);
    }
    if (war && war.hint) { x.textAlign = 'center'; label(war.hint, S / 2, S - 34 * dpr, war.hintBad ? '#fca5a5' : '#fde68a', 0); }
  }
  return { toggle, draw, setPick, get on() { return on; } };
}
