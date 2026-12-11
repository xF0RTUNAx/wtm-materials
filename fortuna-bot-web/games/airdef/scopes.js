// Экраны РЛС оператора ПВО и СПО самолёта (Mark 2026-12-08/09: «каждое СПО и радар привязаны к особенностям юнита, в том числе по
// дизайну»; «только сам радар - информативную часть»; «пререндерить заранее, чтобы было красиво, а не процедурно»).
// Дорогое - свечение люминофора, зерно, стекло, шкалы под дальность юнита, силуэт своего самолёта - запечено заранее
// (tools/airdef-ui/scopes-bake → ui/scopes/*.webp). Здесь - только живой слой: отметки, поворот готового луча, захват, номера, каналы.
// Пока картинки юнита не загрузились (или их нет - стенды без Image), drawSamScope / drawRwrScope возвращают false и вызывающий
// рисует прежний простой экран.
// Геометрия всех экранов - в единицах 512 (лицо запекается 512×512; U5 - один css-пиксель экрана 210 px на рабочем столе).

const VER = '?v=20261209d';
const BASE = typeof location !== 'undefined' ? new URL('./ui/scopes/', import.meta.url).href : '';
export const U5 = 512 / 210;
const TAU = Math.PI * 2;

// ── вид экрана каждой системы ПВО: семейство и его настройки (таблица - tools/airdef-ui/ПРИБОРЫ.md) ──
// crt - ламповый круг (люминофор, развёртка, засветки-дужки, строб); gun - малый круг + шкала дальности; strip - только шкала дальности;
// sector - сектор с номерами целей; digi - цифровой круг; map - цветная карта местности; therm - планшет + окно тепловизора;
// tone - планшет + тон ГСН (ПЗРК); tablet - планшет целеуказания (без РЛС).
export const SAM_LOOK = {
  s75: { fam: 'crt', col: '#8dffa6', deep: '#020a05', mid: '#0a1f12', step: 10000, clutter: 1 },
  s125: { fam: 'crt', col: '#9dffd0', deep: '#020b09', mid: '#0a201b', step: 5000, clutter: 0.6 },
  kub: { fam: 'crt', col: '#b4ff8a', deep: '#050a02', mid: '#141f0a', step: 10000, clutter: 0.8 },
  osa: { fam: 'crt', col: '#8dffb8', deep: '#020a07', mid: '#0a1f16', step: 5000, clutter: 0.5 },
  hawk: { fam: 'crt', side: 'west', col: '#ffb347', deep: '#0c0602', mid: '#21140a', step: 10000, clutter: 0.7 },
  roland: { fam: 'crt', side: 'west', col: '#ffc870', deep: '#0b0703', mid: '#1f160b', step: 5000, clutter: 0.3 },
  rapier: { fam: 'crt', side: 'west', col: '#ffd890', deep: '#0b0804', mid: '#1e180d', step: 5000, clutter: 0.3 },
  zsu234: { fam: 'gun', col: '#86ff9e', deep: '#020a05', mid: '#0a1d10', step: 2000, strip: 4000 },
  gepard: { fam: 'gun', col: '#ffd48a', deep: '#0b0803', mid: '#1f170b', step: 5000, strip: 4000 },
  skyguard: { fam: 'gun', col: '#ffb85a', deep: '#0c0702', mid: '#21140a', step: 5000, strip: 5000 },
  tunguska: { fam: 'gun', col: '#8dffc0', deep: '#020a07', mid: '#0a1d14', step: 5000, strip: 8000, ir: true },
  m163: { fam: 'strip', col: '#ffe9a8', strip: 3000 },
  phalanx: { fam: 'strip', col: '#cfe8ff', strip: 2000, digital: true },
  s300: { fam: 'sector', col: '#8dffb4', half: 1.05, num: 'east' },
  buk: { fam: 'sector', col: '#b0ff9a', half: 0.9, num: 'east' },
  patriot: { fam: 'sector', col: '#dfe8f0', half: 0.85, num: 'west', digital: true },
  tor: { fam: 'digi', col: '#9be7ff', step: 5000 },
  s400: { fam: 'map', side: 'east', step: 10000 },
  bukm3: { fam: 'map', side: 'east', step: 10000 },
  torm2: { fam: 'map', side: 'east', step: 5000 },
  pantsir: { fam: 'map', side: 'east', step: 5000, ir: true },
  pac3: { fam: 'map', side: 'west', step: 10000 },
  nasams: { fam: 'map', side: 'west', step: 10000 },
  sampt: { fam: 'map', side: 'west', step: 10000 },
  hawk21: { fam: 'map', side: 'west', step: 10000 },
  iris: { fam: 'map', side: 'west', step: 10000 },
  skynex: { fam: 'map', side: 'west', step: 2000 },
  strela1: { fam: 'therm', side: 'east' }, strela10: { fam: 'therm', side: 'east' }, avenger: { fam: 'therm', side: 'west' }, chaparral: { fam: 'therm', side: 'west' },
  strela2: { fam: 'tone', side: 'east' }, igla: { fam: 'tone', side: 'east' }, iglas: { fam: 'tone', side: 'east' }, verba: { fam: 'tone', side: 'east' },
  redeye: { fam: 'tone', side: 'west' }, stinger: { fam: 'tone', side: 'west' },
  zu23: { fam: 'tablet', side: 'east' }, gpsjam: { fam: 'tablet', side: 'east' }, gpsjamw: { fam: 'tablet', side: 'west' },
};
export const lookOf = (key) => SAM_LOOK[key] || { fam: 'tablet', side: 'east' };
// стекло - общее у одинаковых по форме экранов: ламповое выпуклое (crt, gun), плоское (digi, map, tablet, tone, therm), сектор - своё по ширине
export const glassKey = (L) => (L.fam === 'sector' ? `sector${Math.round(L.half * 100)}` : L.fam === 'crt' ? 'crt' : L.fam === 'gun' ? 'gun' : L.fam === 'strip' ? 'strip' : L.fam === 'tone' || L.fam === 'therm' ? 'small' : 'flat');

// дальность на экране (как прежний ppiRange в defense.js)
export const scopeRange = (S) => (S.radar ? Math.min(S.radar.range, Math.max(S.rmax * 1.6, 8000)) : S.optical || 7000);

// геометрия экрана в единицах 512: центр, радиус шкалы дальности (rr), сектор (half), шкала дальности (strip), окно тепловизора (ir)
export function geo(L) {
  const R = 256 - 3 * U5, irw = 200 * U5 * 0.34, irh = irw * 0.7;
  switch (L.fam) {
    case 'sector': { const cx = 256, cy = 512 - 16 * U5, Rs = Math.min(cy - 34 * U5, (256 - 8 * U5) / Math.sin(L.half)); return { cx, cy, rr: Rs, half: L.half }; }
    case 'gun': { const r = 186; return { cx: 200, cy: 256, R: r, rr: r - 6 * U5, strip: { x: 420, y0: 70, y1: 442 }, ir: L.ir ? { x: 512 - irw - 4, y: 512 - irh - 4, w: irw, h: irh } : null }; }
    case 'strip': return { cx: 256, cy: 256, R: 0, rr: 0, strip: { x: 236, y0: 44, y1: 468 } };
    case 'tone': return { cx: 256, cy: 214, R: 200, rr: 200 - 6 * U5, tone: { x: 96, y: 430, w: 320, h: 60 } };
    case 'therm': { const r = 200; return { cx: 256, cy: 214, R: r, rr: r - 6 * U5, ir: { x: 512 - irw - 2, y: 512 - irh - 2, w: irw, h: irh } }; }
    default: return { cx: 256, cy: 256, R, rr: R - 6 * U5, ir: L.ir ? { x: 512 - irw - 4, y: 512 - irh - 4, w: irw, h: irh } : null };
  }
}

// ── СПО: поколение по самолёту (ПРИБОРЫ.md; игровое распределение - старый самолёт знает меньше, новый больше) ──
const EARLY = ['e_mig17', 'e_mig19', 'e_mig21n', 'e_su7b', 'e_su17', 'e_yak38', 'e_il28', 'e_tu16', 'e_m4', 'e_tu22', 'e_hunter', 'e_f100', 'e_f5', 'e_draken', 'e_etendard', 'e_vulcan', 'e_buccaneer', 'h_uh1', 'h_mi8'];
const MODERN = ['su30', 'e_su34', 'e_su35', 'e_mig29k', 'e_su57', 'f18', 'e_gripen', 'e_rafale', 'e_typhoon', 'e_f35', 'e_f22', 'e_b2', 'h_ka52', 'h_mi28', 'h_ah64', 'h_rah66'];
export const rwrGen = (plane) => (EARLY.includes(plane) ? 'early' : MODERN.includes(plane) ? 'modern' : 'classic');
// коды излучателей - из arsenal.js (S.rwr); у западного самолёта кириллица переводится в латиницу
const LAT = { А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Е: 'E', Ж: 'ZH', З: 'Z', И: 'I', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R', С: 'S', Т: 'T', У: 'U', Ф: 'F', Х: 'H', Ц: 'C', Ч: 'CH', Ш: 'SH', Э: 'E', Ю: 'YU', Я: 'YA' };
export const rwrCode = (code, side) => (side === 'west' ? String(code || '?').replace(/[А-Я]/g, (c) => LAT[c] || c) : String(code || '?'));

// ── картинки: ленивая загрузка, null - ещё нет ──
const IMG = new Map();
// местность под экраном: края карты боя растворяются в фон экрана - без жёсткой рамки (Mark 2026-12-09: «что это зелёный квадрат?»)
const FEATHER = new WeakMap(), MAPT = { c: null };
function feather(img) {
  let c = FEATHER.get(img); if (c) return c;
  const n = img.width; c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.drawImage(img, 0, 0, n, n);
  const e = n * 0.14; x.globalCompositeOperation = 'destination-out';
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, 0, e, 0, 0, 0, e, n], [n, 0, n - e, 0, n - e, 0, e, n], [0, 0, 0, e, 0, 0, n, e], [0, n, 0, n - e, 0, n - e, n, e]]) {
    const gr = x.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(rx, ry, rw, rh);
  }
  FEATHER.set(img, c); return c;
}
export function scopeImg(name) {
  if (typeof Image === 'undefined' || !BASE) return null;
  let r = IMG.get(name);
  if (!r) { r = { ok: false, bad: false, im: new Image() }; r.im.decoding = 'async'; r.im.onload = () => { r.ok = true; }; r.im.onerror = () => { r.bad = true; }; r.im.src = `${BASE}${name}.webp${VER}`; IMG.set(name, r); }
  return r.ok ? r.im : null;
}
const all = (...n) => { const a = n.map(scopeImg); return a.every(Boolean) ? a : null; };
// перекрашенная копия (силуэт, спрайт) - один раз
const TINT = new Map();
function tinted(im, col) {
  const k = im.src + col; let c = TINT.get(k); if (c) return c;
  c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d');
  g.drawImage(im, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0); TINT.set(k, c); return c; // тени силуэта сохраняются
}

const P = (cx, cy, a, r) => [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
function rot(g, im, x, y, a, s) { g.save(); g.translate(x, y); g.rotate(a); g.drawImage(im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s); g.restore(); }
const grow = (g, base) => { const w = g.canvas && g.canvas.clientWidth; return w > 0 && w < base ? Math.min(1.7, (base / w) ** 0.75) : 1; }; /* экран на телефоне мельче: подписи растут, чтобы читались */
function txt(g, t, x, y, col, font, blur = 0, al = 'center') { g.font = font; g.textAlign = al; g.textBaseline = 'middle'; if (blur) { g.shadowColor = col; g.shadowBlur = blur; } g.fillStyle = col; g.fillText(t, x, y); g.shadowBlur = 0; }
function halo(g, t, x, y, col, font, al = 'center') { g.font = font; g.textAlign = al; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); }
function sym(g, x, y, kind, col, s, lw) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
  if (kind === 'air') { g.moveTo(x - 8 * s, y + 5 * s); g.lineTo(x, y - 7 * s); g.lineTo(x + 8 * s, y + 5 * s); }
  else if (kind === 'msl') { g.moveTo(x, y - 7 * s); g.lineTo(x + 7 * s, y); g.lineTo(x, y + 7 * s); g.lineTo(x - 7 * s, y); g.closePath(); }
  else if (kind === 'drn') g.rect(x - 6 * s, y - 6 * s, 12 * s, 12 * s); else { g.arc(x, y, 3.5 * s, 0, TAU); } g.stroke(); }
const bearing = (dx, dz) => Math.atan2(dx, -dz); // от севера по часовой; север - -z
// «Понятный» вид (проба 2026-12-09, Mark: «как ориентироваться в этих радарах?»): верх экрана - куда смотрит камера (как мини-карта в играх),
// конус взгляда, зона поражения, значки целей по типу и с курсом, рамки выбора. Север - буква на ободе, крутится вместе с картой.
let CLEAR = true; /* Mark 2026-12-09: «понятный» вид по умолчанию */ export function setScopeClear(v) { CLEAR = !!v; }
const ROT = new Set(['crt', 'gun', 'digi', 'map', 'tablet', 'therm', 'tone', 'sector']); /* сектор - тоже за камерой: налёт идёт со всех сторон */
export const scopeUp = (key, view) => (CLEAR && view && ROT.has(lookOf(key).fam) ? view.yaw : 0);
const toXY = (cx, cy, s, dx, dz, up) => { if (!up) return [cx + dx * s, cy + dz * s]; const c = Math.cos(up), n = Math.sin(up); return [cx + (dx * c + dz * n) * s, cy + (dz * c - dx * n) * s]; };
// значок цели носом вверх (локально), a - курс на экране; самолёт, ракета, дрон, неизвестная - пунктирный кружок
const ICO = { air: [[0, -9], [1.6, -3.5], [8.5, 1], [8.5, 3], [1.6, 1.2], [1.1, 5.5], [4, 7.5], [4, 8.6], [0, 7.6], [-4, 8.6], [-4, 7.5], [-1.1, 5.5], [-1.6, 1.2], [-8.5, 3], [-8.5, 1], [-1.6, -3.5]],
  msl: [[0, -9], [1.8, -5], [1.8, 5], [4, 8.5], [-4, 8.5], [-1.8, 5], [-1.8, -5]], drn: [[0, -7], [7, 5], [0, 2.5], [-7, 5]] };
function icon(g, x, y, kind, a, col, s) { g.save(); g.translate(x, y); g.rotate(a);
  if (ICO[kind]) { g.beginPath(); ICO[kind].forEach(([u, v], i) => (i ? g.lineTo(u * s, v * s) : g.moveTo(u * s, v * s))); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 2.2 * s; g.strokeStyle = 'rgba(0,0,0,.85)'; g.stroke(); g.fillStyle = col; g.fill(); }
  else { g.setLineDash([2 * s, 2 * s]); g.lineWidth = 1.6 * s; g.strokeStyle = col; g.beginPath(); g.arc(0, 0, 5.5 * s, 0, TAU); g.stroke(); g.setLineDash([]); }
  g.restore(); }
function brackets(g, x, y, r, col, lw) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + sx * r, y + sy * r * 0.45); g.lineTo(x + sx * r, y + sy * r); g.lineTo(x + sx * r * 0.45, y + sy * r); } g.stroke(); }

// ═════════ экран оператора ПВО ═════════
// D: { R - дальность шкалы, м; rmax; emit - РЛС излучает; t - время, с; marks: [{ dx, dz, kind: air|msl|drn|unk, st: track|desig|'', acq 0..1, ref }];
//      jams: [пеленг]; own: [[dx, dz]] - свои ракеты; view: { yaw, fov } (рад) или null; ch: { n, used }; seek 0..1, track - у ПЗРК и ОЭС;
//      map: { img, x0, z0, size, ux, uz } - карта местности (мир → картинка) для семейства map; side }
// Возвращает false, если запечённые картинки ещё не готовы.
function clearLayer(g, D, L, G, o) {
  const { cx, cy, rr, px, fs, up, sc, inside, sw, col } = o, raw = L.fam === 'crt' || L.fam === 'gun', hot = '#ffd84a', red = '#ff4f3f';
  const arcA = (a) => a - Math.PI / 2; // пеленг → угол холста
  // зона поражения: где ракета / снаряд достаёт - светлее, граница - сплошная
  if (D.rmax && D.rmax < D.R * 0.97) { const rz = rr * D.rmax / D.R; g.save(); g.beginPath(); if (G.half) { g.moveTo(cx, cy); g.arc(cx, cy, rz, arcA(-G.half), arcA(G.half)); g.closePath(); } else g.arc(cx, cy, rz, 0, TAU);
    g.fillStyle = 'rgba(140,255,170,.08)'; g.fill(); g.restore(); } /* граница зоны - запечённое пунктирное кольцо лица */
  // конус взгляда камеры
  if (D.view) { const a = D.view.yaw - up, f = D.view.fov / 2, gr = g.createRadialGradient(cx, cy, 0, cx, cy, rr); gr.addColorStop(0, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(255,255,255,.03)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, rr, arcA(a - f), arcA(a + f)); g.closePath(); g.fill(); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = px; g.stroke(); }
  // цели: значок по типу, нос - по курсу; вне зоны - бледнее; выбранная - жёлтые уголки и кольцо захвата, ведомая - красные уголки и линия от центра
  for (const m of D.marks) { const [x, y] = sc(m.dx, m.dz); if (!inside(x, y)) continue; const d = Math.hypot(m.dx, m.dz), inZ = !D.rmax || d <= D.rmax, a = (m.hd ?? bearing(-m.dx, -m.dz)) - up;
    if (raw && D.emit) { const ab = bearing(m.dx, m.dz) - up, ago = ((sw - ab) % TAU + TAU) % TAU / 2.1; g.globalCompositeOperation = 'lighter'; g.fillStyle = rgba(col, 0.35 * Math.exp(-ago * 0.9)); g.beginPath(); g.arc(x, y, 9 * px, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over'; }
    const c = m.kind === 'unk' ? '#d6dde4' : m.kind === 'drn' ? '#ffb04a' : red; g.globalAlpha = inZ ? 1 : 0.5; icon(g, x, y, m.kind, a, c, 0.85 * fs); g.globalAlpha = 1;
    if (m.st === 'track') { g.setLineDash([3 * px, 4 * px]); g.strokeStyle = 'rgba(255,120,100,.8)'; g.lineWidth = px; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); g.setLineDash([]); brackets(g, x, y, (12 + Math.sin(D.t * 8)) * fs, red, 2 * px); }
    else if (m.st) { brackets(g, x, y, 12 * fs, hot, 2 * px); if (m.acq < 1) { g.strokeStyle = hot; g.lineWidth = 2 * px; g.beginPath(); g.arc(x, y, 16 * fs, -Math.PI / 2, -Math.PI / 2 + TAU * m.acq); g.stroke(); } } }
  // свои ракеты - голубые
  for (const [dx, dz] of D.own || []) { const [x, y] = sc(dx, dz); if (!inside(x, y)) continue; g.fillStyle = '#5fe0ff'; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = px; g.beginPath(); g.arc(x, y, 2.6 * fs, 0, TAU); g.fill(); g.stroke(); }
  // мы - в центре
  g.fillStyle = '#ffffff'; g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 1.5 * px; g.beginPath(); g.arc(cx, cy, 3.2 * fs, 0, TAU); g.fill(); g.stroke();
}
export function drawSamScope(g, W, key, D) {
  const L = lookOf(key), G = geo(L), k = W / 512, px = W / 210, fam = L.fam; const fs = px * grow(g, 210);
  const face = scopeImg(`sam_${key}_face`), glass = scopeImg(`glass_${glassKey(L)}`); if (!face || !glass) return false;
  g.clearRect(0, 0, W, W);
  const cx = G.cx * k, cy = G.cy * k, rr = (G.rr || 0) * k, up = CLEAR && D.view && ROT.has(fam) ? D.view.yaw : 0, sc = (dx, dz) => toXY(cx, cy, rr / D.R, dx, dz, up);
  const inside = (x, y) => (G.half ? Math.hypot(x - cx, y - cy) <= rr && Math.abs(Math.atan2(x - cx, cy - y)) <= G.half : Math.hypot(x - cx, y - cy) <= rr + 2 * px);
  if (fam === 'map') { // карта под лицом: своя местность вокруг комплекса
    g.save(); g.beginPath(); g.arc(cx, cy, G.R * k, 0, TAU); g.clip(); g.fillStyle = '#0d1a17'; g.fillRect(0, 0, W, W);
    const M = D.map, MI = M && M.img ? feather(M.img) : null; if (MI) { const mpx = MI.width / M.size, Rw = D.R * G.R / G.rr, pw = G.R * k / Rw; /* местность рисуется в свой холст и гаснет по кругу вокруг комплекса (на радиусе половины карты): ни рамки карты, ни квадрата */ const T = MAPT.c || (MAPT.c = document.createElement('canvas')); if (T.width !== W) T.width = T.height = W; const t = T.getContext('2d'); t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, W, W); t.imageSmoothingQuality = 'high'; if (up) { t.translate(cx, cy); t.rotate(-up); t.translate(-cx, -cy); } const sx = (M.ux - M.x0 - Rw) * mpx, sy = (M.uz - M.z0 - Rw) * mpx, f = (2 * G.R * k) / (2 * Rw * mpx), x1 = Math.max(0, sx), y1 = Math.max(0, sy), x2 = Math.min(MI.width, sx + 2 * Rw * mpx), y2 = Math.min(MI.height, sy + 2 * Rw * mpx); /* за краем карты - пусто: исходник обрезаем сами (Safari не рисует, если окно выходит за картинку) */ if (x2 > x1 && y2 > y1) t.drawImage(MI, x1, y1, x2 - x1, y2 - y1, cx - G.R * k + (x1 - sx) * f, cy - G.R * k + (y1 - sy) * f, (x2 - x1) * f, (y2 - y1) * f); t.setTransform(1, 0, 0, 1, 0, 0); const ro = Math.min(G.R * k, 0.5 * M.size * pw), gr = t.createRadialGradient(cx, cy, ro * 0.55, cx, cy, ro); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); t.globalCompositeOperation = 'destination-in'; t.fillStyle = gr; t.fillRect(0, 0, W, W); t.globalCompositeOperation = 'source-over'; g.drawImage(T, 0, 0); }
    g.fillStyle = 'rgba(6,14,20,.42)'; g.fillRect(0, 0, W, W); g.restore();
  }
  g.drawImage(face, 0, 0, W, W);
  const sw = (D.t * 2.1) % TAU, raw = fam === 'crt' || fam === 'gun', col = L.col || (L.side === 'west' ? '#79c2ff' : '#7fd3ff');
  // север - буква на ободе живая (в «понятном» виде крутится за камерой; в запечённых лицах её нет)
  if (!G.half && fam !== 'strip') { const [x, y] = P(cx, cy, -up, rr - 9 * fs); halo(g, L.side === 'west' || L.num === 'west' ? 'N' : 'С', x, y, 'rgba(235,240,245,.85)', `700 ${9 * fs}px Oswald, sans-serif`); }
  if (CLEAR && fam !== 'strip') { clearLayer(g, D, L, G, { cx, cy, rr, k, px, fs, up, sc, inside, sw, col }); }
  // взгляд оператора (камера): две тонкие линии
  else if (D.view && fam !== 'strip') { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.4 * px; /* куда смотрит камера - должно читаться и на телефоне */ g.beginPath(); for (const s of [-1, 1]) { const [x, y] = P(cx, cy, D.view.yaw + s * D.view.fov / 2, G.half ? rr : rr); g.moveTo(cx, cy); g.lineTo(x, y); } g.stroke(); }
  // помехи: строб по пеленгу
  for (const b0 of D.jams || []) { const b = b0 - up; if (G.half && Math.abs(b) > G.half) continue; const [x, y] = P(cx, cy, b, rr); g.strokeStyle = rgba(col, 0.28); g.lineWidth = 5 * px; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); }
  if (CLEAR && fam !== 'strip') { /* отметки - в clearLayer */ } else if (raw) {
    const blip = scopeImg(`sam_${key}_blip`), strobe = scopeImg(`sam_${key}_strobe`), sweep = scopeImg(`sam_${key}_sweep`);
    g.globalCompositeOperation = 'lighter';
    for (const m of D.marks) { const [x, y] = sc(m.dx, m.dz); if (!inside(x, y)) continue; const a = bearing(m.dx, m.dz), ago = ((sw - a) % TAU + TAU) % TAU / 2.1, f = D.emit ? Math.exp(-ago * 0.9) : 0.55;
      g.globalAlpha = 0.28 + 0.72 * f; if (blip) rot(g, blip, x, y, a, k * (m.kind === 'unk' ? 0.45 : 0.6 + 0.4 * Math.hypot(x - cx, y - cy) / rr)); g.globalAlpha = 1;
      if (m.kind === 'msl' || m.kind === 'drn') sym(g, x + 9 * px, y - 9 * px, m.kind, rgba(col, 0.85), 0.55 * px, 1.2 * px);
      if (m.st && strobe) { g.globalAlpha = m.st === 'track' ? 1 : 0.55 + 0.45 * Math.abs(Math.sin(D.t * 5)); rot(g, strobe, x, y, a, k * 0.55); g.globalAlpha = 1; }
      if (m.st === 'desig' && m.acq < 1) { g.strokeStyle = rgba(col, 0.9); g.lineWidth = 2 * px; g.beginPath(); g.arc(x, y, 13 * px, -Math.PI / 2, -Math.PI / 2 + TAU * m.acq); g.stroke(); } }
    if (D.emit && sweep && fam !== 'strip') rot(g, sweep, cx, cy, sw - up, W / 512 * (fam === 'gun' ? G.R / 253 : 1));
    g.globalCompositeOperation = 'source-over';
  } else if (fam !== 'strip') {
    const hot = L.side === 'west' ? '#ffb84a' : '#ffd24a';
    for (const m of D.marks) { const [x, y] = sc(m.dx, m.dz); if (!inside(x, y)) continue; const tr = m.st === 'track', c = tr ? '#ff5a4a' : m.st ? hot : fam === 'map' ? (m.kind === 'air' ? '#ff6a5a' : m.kind === 'drn' ? '#ffd04a' : '#ff9a4a') : col;
      g.shadowColor = fam === 'map' || fam === 'tablet' || fam === 'tone' || fam === 'therm' ? 'rgba(0,0,0,.9)' : c; g.shadowBlur = 4 * px; sym(g, x, y, m.kind, c, 0.8 * px, 1.6 * px); g.shadowBlur = 0;
      if (fam === 'sector' || fam === 'digi') { /* номера трасс у отметок убраны (Mark 2026-12-09: без лишних цифр) */
        if (fam === 'sector') { const [vx, vy] = P(x, y, bearing(m.dx, m.dz) + Math.PI, 10 * px); g.strokeStyle = c; g.lineWidth = px; g.beginPath(); g.moveTo(x, y); g.lineTo(vx, vy); g.stroke(); } }
      if (m.st) { const box = fam === 'sector' ? scopeImg(`sam_${key}_box`) : null; if (box) { const w = box.width * k; g.drawImage(box, x - w / 2, y - w / 2, w, w); } else { g.strokeStyle = tr ? '#fff' : c; g.lineWidth = 1.4 * px; g.beginPath(); g.arc(x, y, 10 * px, 0, TAU); g.stroke(); } }
      if (tr && (fam === 'map' || fam === 'digi')) { g.setLineDash([3 * px, 4 * px]); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = px; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); g.setLineDash([]); }
      if (m.st === 'desig' && m.acq < 1) { g.strokeStyle = hot; g.lineWidth = 2 * px; g.beginPath(); g.arc(x, y, 13 * px, -Math.PI / 2, -Math.PI / 2 + TAU * m.acq); g.stroke(); } }
  }
  // свои ракеты
  if (!CLEAR) for (const [dx, dz] of D.own || []) { const [x, y] = sc(dx, dz); if (!inside(x, y)) continue; g.fillStyle = '#fff'; g.fillRect(x - 1.5 * px, y - 1.5 * px, 3 * px, 3 * px); }
  // шкала дальности (пушки): отметка дальности цели, которую ведём или выбрали
  if (G.strip) { const S = G.strip, m = D.marks.find((q) => q.st === 'track') || D.marks.find((q) => q.st === 'desig'); if (m) { const d = Math.hypot(m.dx, m.dz), y = (S.y1 - (S.y1 - S.y0) * Math.min(1, d / L.strip)) * k, x = S.x * k, c = m.st === 'track' ? '#ff9d3a' : '#ffd64a';
      g.fillStyle = c; g.beginPath(); g.moveTo(x - 4 * px, y); g.lineTo(x - 10 * px, y - 4 * px); g.lineTo(x - 10 * px, y + 4 * px); g.closePath(); g.fill(); if (fam === 'strip') halo(g, String(Math.round(d / 10) * 10), x + 44 * px, y, c, `700 ${9 * fs}px JB, monospace`, 'left'); } }
  // окно тепловизора (Панцирь, Тунгуска, Стрела-10, Avenger…): пятно цели, когда ГСН / ОЭС на ней
  if (G.ir && !D.irLive) { /* в игре тепловизор - отдельное окно #irw при захвате (defense.js); здесь - запечённая картинка (галерея, стенды) */ const ir = scopeImg(`ir_${L.side === 'west' ? 'w' : 'e'}`), x = G.ir.x * k, y = G.ir.y * k, w = G.ir.w * k, h = G.ir.h * k; if (ir) g.drawImage(ir, x, y, w, h); else { g.fillStyle = '#2a2a2a'; g.fillRect(x, y, w, h); }
    const on = D.track || D.seek > 0.05 || D.marks.some((q) => q.st === 'track'); if (on) { const j = D.track ? 0 : (1 - (D.seek || 0)) * 6 * px; g.fillStyle = '#f2f2f2'; g.shadowColor = '#fff'; g.shadowBlur = 6 * px; g.beginPath(); g.ellipse(x + w / 2 + Math.sin(D.t * 7) * j, y + h / 2 + Math.cos(D.t * 5) * j, 8 * px, 2.2 * px, -0.12, 0, TAU); g.fill(); g.shadowBlur = 0; }
    g.strokeStyle = rgba(col, 0.8); g.lineWidth = px; g.strokeRect(x, y, w, h); }
  // тон ГСН (ПЗРК): полосы громкости и «захват»
  if (G.tone) { const T = G.tone, x0 = T.x * k, y0 = T.y * k, w = T.w * k, h = T.h * k, n = 12, lit = Math.round((D.track ? 1 : D.seek || 0) * n);
    for (let i = 0; i < n; i++) { const c = i < 6 ? '#7dff6a' : i < 10 ? '#ffd24a' : '#ff5a3a', bh = h * (0.3 + 0.7 * i / (n - 1)), bx = x0 + i * w / n; g.fillStyle = i < lit ? c : rgba(c, 0.13); g.fillRect(bx, y0 + h - bh, w / n * 0.7, bh); }
    if (D.track) { g.fillStyle = '#ffd24a'; g.shadowColor = '#ffd24a'; g.shadowBlur = 8 * px; g.beginPath(); g.arc(x0 + w + 8 * px, y0 + 4 * px, 4 * px, 0, TAU); g.fill(); g.shadowBlur = 0; } }
  // каналы: занятые - цветом
  if (D.ch && D.ch.n > 1) { const n = D.ch.n, bw = 7 * px, x0 = G.half ? cx + 20 * px : 8 * px, y0 = G.half ? cy - 4 * px : 6 * px;
    for (let i = 0; i < n; i++) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x0 + i * (bw + 3 * px) - px, y0 - px, bw + 2 * px, 5 * px); g.fillStyle = i < D.ch.used ? (L.side === 'west' || L.num === 'west' ? '#ffb84a' : '#ffd24a') : 'rgba(220,230,240,.28)'; g.fillRect(x0 + i * (bw + 3 * px), y0, bw, 3 * px); } }
  g.drawImage(glass, 0, 0, W, W);
  return true;
}
// касание экрана: отметка, ближайшая к точке (x, y в пикселях холста W), или null
export function pickSamScope(W, key, R, marks, x, y, maxPx, view = null) {
  const G = geo(lookOf(key)), k = W / 512, cx = G.cx * k, cy = G.cy * k, s = (G.rr || G.R || 200) * k / R, up = scopeUp(key, view); let best = null, bd = maxPx;
  if (lookOf(key).fam === 'strip') return null; /* у полосы отметок нет */
  for (const m of marks) { const [mx, my] = toXY(cx, cy, s, m.dx, m.dz, up), d = Math.hypot(mx - x, my - y); if (G.half && Math.abs(Math.atan2(mx - cx, cy - my)) > G.half) continue; /* вне сектора - не видна */ if (d < bd) { bd = d; best = m; } }
  return best;
}

// ═════════ СПО самолёта ═════════
// list: [{ b - пеленг от носа, рад, + влево; state: search|track|launch; code }], mws: [{ b }] - ракеты; plane - ключ самолёта; side - сторона самолёта
// метки угроз не налезают друг на друга: важные (пуск, захват) ставятся первыми на свой пеленг, остальные сдвигаются по своему кольцу (gap - ширина метки)
function spread(list, rOf, gap, c) {
  const out = new Map(), put = [], pri = { launch: 0, track: 1, search: 2 };
  for (const e of [...list].sort((a, b) => (pri[a.state] ?? 2) - (pri[b.state] ?? 2))) {
    // места нет на своём кольце - соседние кольца, потом туда, где до соседей дальше всего (метки крупные: на телефоне подписи растут)
    const r0 = rOf(e); let best = { a: -e.b, r: r0 }, bm = -1;
    found: for (const r of [r0, r0 * 0.8, Math.min(r0 * 1.18, rOf({ ...e, state: 'search' }))]) { const d = gap / r / 3;
      for (let k = 0; k < 31; k++) { const a = -e.b + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * d, x = c + Math.sin(a) * r, y = c - Math.cos(a) * r; let m = 1e9; for (const [px, py] of put) m = Math.min(m, Math.hypot(px - x, py - y)); if (m >= gap) { best = { a, r }; break found; } if (m > bm * 1.15) { bm = m; best = { a, r }; } } }
    out.set(e, best); put.push([c + Math.sin(best.a) * best.r, c - Math.cos(best.a) * best.r]);
  }
  return out;
}
export function drawRwrScope(g, W, plane, side, list, mws, t) {
  { const out = []; for (const e of list) { const q = out.find((o) => o.code === e.code && o.state === e.state && Math.abs(Math.atan2(Math.sin(o.b - e.b), Math.cos(o.b - e.b))) < 0.6); if (q) q.n++; else out.push({ ...e, n: 1 }); } list = out; }
  const lab = (e) => rwrCode(e.code, side) + (e.n > 1 ? '×' + e.n : ''); // одинаковые угрозы с одной стороны - одна метка с числом (Mark 2026-12-12: семь «ОСА» ромбами в кучу)
  const gen = rwrGen(plane), sd = side === 'west' ? 'w' : 'e', nm = gen === 'early' ? 'rwr_early' : `rwr_${gen}_${sd}`;
  const im = all(`${nm}_face`, `${nm}_glass`); if (!im) return false; const sil = scopeImg(`sil_${plane}`);
  const [face, glass] = im, c = W / 2, R = c - 3 * W / 512, px = W / 150, ang = (b) => -b; const fs = px * grow(g, 150); // экран: вверх - нос, по часовой
  g.clearRect(0, 0, W, W); g.drawImage(face, 0, 0, W, W);
  if (gen === 'early') { // четыре лампы четвертей - только сторона
    if (sil) { const s = W * 0.4; g.drawImage(tinted(sil, '#cfd3cc'), c - s / 2, c - s / 2, s, s); }
    const lamp = scopeImg('rwr_early_lamp'), on = [0, 0, 0, 0], q = (b) => ((Math.round((ang(b) - Math.PI / 4) / (Math.PI / 2)) % 4) + 4) % 4;
    for (const e of list) on[q(e.b)] = Math.max(on[q(e.b)], e.state === 'launch' ? 3 : e.state === 'track' ? 2 : 1);
    for (const m of mws) on[q(m.b)] = 3;
    if (lamp) { g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 4; i++) { if (!on[i]) continue; const blink = on[i] === 3 ? (Math.floor(t * 8) % 2 ? 0.25 : 1) : on[i] === 2 ? 0.75 + 0.25 * Math.sin(t * 12) : 0.55; g.globalAlpha = blink; rot(g, lamp, c, c, Math.PI / 4 + i * Math.PI / 2, W / 512); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  } else if (gen === 'classic') { // круг с кодами: дальше от центра - поиск, ближе - захват, у центра - пуск
    const C = side === 'west' ? '#9dffb2' : '#b6ffc4', red = '#ff6a5a';
    const silo = scopeImg(`silo_${plane}`); if (sil && silo) { const s = W * 0.24; g.globalAlpha = 0.16; g.drawImage(tinted(sil, C), c - s / 2, c - s / 2, s, s); g.globalAlpha = 0.9; g.drawImage(tinted(silo, C), c - s / 2, c - s / 2, s, s); g.globalAlpha = 1; }
    // рамка захвата и кружок пуска - по ширине подписи, подпись не уходит за край (Mark 2026-12-12: «ромбики и треугольники перекрывают названия ПВО»: на телефоне подписи крупнее, рамки были постоянного размера)
    const fz = (side === 'west' ? 13 : 12) * fs, font = `700 ${fz}px ${side === 'west' ? 'JB, monospace' : 'Oswald, sans-serif'}`; g.font = font; const TW = new Map(list.map((e) => [e, g.measureText(lab(e)).width]));
    g.globalCompositeOperation = 'lighter'; const lock = scopeImg(`rwr_classic_${sd}_lock`), rOf = (e) => Math.min(R * (e.state === 'launch' ? 0.3 : e.state === 'track' ? 0.58 : 0.8), R - TW.get(e) / 2 * (sd === 'w' && e.state === 'track' ? 1.6 : 1) - 7 * px), A = spread(list, rOf, Math.max(24 * fs, ...TW.values()) * (sd === 'w' ? 1.45 : 1) + fz * 0.8, c); /* ромб шире прямоугольника */
    for (const e of list) { if (e.state === 'launch' && Math.floor(t * 6) % 2) continue; const o = A.get(e), [x, y] = P(c, c, o.a, o.r), col = e.state === 'search' ? C : red, tw = TW.get(e);
      txt(g, lab(e), x, y, col, font, 5 * px);
      if (e.state === 'track' && lock) { const w0 = lock.width * W / 512; /* линия ромба - ±0,29 картинки, прямоугольника - 0,64 × 0,40 */
        if (sd === 'w') { const w = (tw / 2 + 2 * px) * 1.6 / 0.29, h = Math.max(fz * 0.42 + 2 * px, 0) * 2.7 / 0.29; g.drawImage(lock, x - w / 2, y - h / 2, w, h); } /* ромб - сплюснутый по подписи: полуоси 1,6 ширины и 2,7 высоты текста */
        else { const w = Math.max(w0, (tw + 9 * px) / 0.64), h = Math.max(w0, (fz * 1.1 + 6 * px) / 0.4); g.drawImage(lock, x - w / 2, y - h / 2, w, h); } }
      else if (e.state === 'launch') { g.strokeStyle = red; g.lineWidth = 1.6 * px; g.beginPath(); g.arc(x, y, Math.max(14 * px, tw / 2 + 5 * px), 0, TAU); g.stroke(); } }
    for (const m of mws) { if (Math.floor(t * 8) % 2) continue; const [x, y] = P(c, c, ang(m.b), R * 0.93); g.fillStyle = red; g.beginPath(); g.arc(x, y, 4 * px, 0, TAU); g.fill(); }
    g.globalCompositeOperation = 'source-over';
  } else { // современное: угрозы зонами вокруг своего самолёта, линия пуска
    const C = side === 'west' ? '#9ee6ff' : '#9effd8';
    if (sil) { const s = W * 0.2; g.drawImage(tinted(sil, C), c - s / 2, c - s / 2, s, s); }
    const font = `600 ${9 * fs}px Oswald, sans-serif`; g.font = font; const TW = new Map(list.map((e) => [e, g.measureText(lab(e)).width])); // зона - не меньше подписи, подпись - внутри экрана
    const rOf = (e) => Math.min(R * (e.state === 'launch' ? 0.34 : e.state === 'track' ? 0.55 : 0.74), R * 0.86 - TW.get(e) / 2 - 6 * px), A = spread(list, rOf, Math.max(22 * fs, ...TW.values()) + 8 * px, c);
    for (const e of list) { const o = A.get(e), [x, y] = P(c, c, o.a, o.r), col = e.state === 'search' ? '#ffd04a' : '#ff4a3a', z = Math.max((e.state === 'search' ? 13 : 17) * px, TW.get(e) / 2 + 3 * px);
      g.fillStyle = rgba(col, e.state === 'launch' ? 0.22 + 0.12 * Math.sin(t * 10) : 0.14); g.beginPath(); g.arc(x, y, z, 0, TAU); g.fill(); g.strokeStyle = rgba(col, 0.9); g.lineWidth = 1.3 * px; g.stroke();
      halo(g, lab(e), x, y, col, font);
      if (e.state === 'launch') { g.setLineDash([4 * px, 3 * px]); g.strokeStyle = col; g.lineWidth = 1.2 * px; g.beginPath(); g.moveTo(x, y); g.lineTo(c, c); g.stroke(); g.setLineDash([]); } }
    for (const m of mws) { const [x, y] = P(c, c, ang(m.b), R * 0.94); g.fillStyle = '#ff3a3a'; g.beginPath(); g.moveTo(...P(x, y, ang(m.b) + Math.PI, 7 * px)); g.lineTo(...P(x, y, ang(m.b) + Math.PI - 2.5, 6 * px)); g.lineTo(...P(x, y, ang(m.b) + Math.PI + 2.5, 6 * px)); g.closePath(); g.fill(); }
  }
  g.drawImage(glass, 0, 0, W, W);
  return true;
}
// заранее начать загрузку картинок экрана (выбор юнита / вылет)
export const hasIr = (key) => { const L = lookOf(key); return !!(L.ir || L.fam === 'therm'); }; // есть тепловизор - окно #irw при захвате (defense.js)
// рамка окна тепловизора поверх модели цели: прицел, уголки; ведём - уголки сплошные красные
export function drawIrFrame(g, w, h, track, dir = null) { const px = w / 168, cx = w / 2, cy = h / 2, ln = 10 * px; g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 4 * px; g.strokeRect(1, 1, w - 2, h - 2); g.strokeStyle = 'rgba(220,228,230,.85)'; g.lineWidth = 1.5 * px; g.strokeRect(1, 1, w - 2, h - 2);
  g.strokeStyle = 'rgba(240,244,244,.7)'; g.lineWidth = 1.2 * px; g.beginPath(); /* прицел - штрихи от краёв к центру, модель цели не закрывают */ g.moveTo(cx, 3 * px); g.lineTo(cx, 3 * px + ln); g.moveTo(cx, h - 3 * px); g.lineTo(cx, h - 3 * px - ln); g.moveTo(3 * px, cy); g.lineTo(3 * px + ln, cy); g.moveTo(w - 3 * px, cy); g.lineTo(w - 3 * px - ln, cy); g.stroke();
  const col = track ? '#ff5a4a' : '#ffd84a'; if (dir == null) brackets(g, cx, cy, h * 0.44, col, 2 * px); /* цель за кадром - вместо уголков одна стрелка того же цвета */
  if (dir != null) { /* цель вне экрана - стрелка у края окна, куда повернуть камеру */ const s = Math.sin(dir), c = -Math.cos(dir), k = Math.min((w / 2 - 15 * px) / Math.max(1e-3, Math.abs(s)), (h / 2 - 15 * px) / Math.max(1e-3, Math.abs(c))), x = cx + s * k, y = cy + c * k, a = 12 * px;
    g.save(); g.translate(x, y); g.rotate(dir); g.globalAlpha = 0.65 + 0.35 * Math.sin(performance.now() / 160); g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 2 * px; g.beginPath(); g.moveTo(0, -a); g.lineTo(a * 0.48, a * 0.7); g.lineTo(0, a * 0.42); g.lineTo(-a * 0.48, a * 0.7); g.closePath(); /* узкий наконечник - направление читается и по диагонали */ g.stroke(); g.fill(); g.restore(); } }
export function preloadSam(key) { const L = lookOf(key); scopeImg(`glass_${glassKey(L)}`); for (const s of ['face', 'blip', 'strobe', 'sweep', 'box']) if (s === 'face' || (['crt', 'gun'].includes(L.fam) && s !== 'box') || (L.fam === 'sector' && s === 'box')) scopeImg(`sam_${key}_${s}`); if (L.ir || L.fam === 'therm') scopeImg(`ir_${L.side === 'west' ? 'w' : 'e'}`); }
export function preloadRwr(plane, side) { const gen = rwrGen(plane), sd = side === 'west' ? 'w' : 'e', nm = gen === 'early' ? 'rwr_early' : `rwr_${gen}_${sd}`; scopeImg(`${nm}_face`); scopeImg(`${nm}_glass`); scopeImg(`sil_${plane}`); if (gen === 'classic') scopeImg(`silo_${plane}`); if (gen === 'early') scopeImg('rwr_early_lamp'); if (gen === 'classic') scopeImg(`rwr_classic_${sd}_lock`); }
