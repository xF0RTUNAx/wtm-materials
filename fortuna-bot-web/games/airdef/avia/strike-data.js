// «Прикрытие + Штурмовка + ПВО» (AVIA_DESIGN.md раздел 2, решения Mark 2026-12-06): подвески штурмовки и прикрытия.
// Ударное оружие - каталог основной игры (arsenal.js AG: модели, ТТХ, полёт в sim/strike.js); подвески штурмовиков - её же LOADOUTS (все эпохи).
// Прикрытие (Mark: «Подвески прикрытия - давай ещё добавим смешанные»):
//   'int'   - «Перехват»: только «воздух-воздух» (подвеска «Авиа боя»);
//   'sead'  - «Подавление ПВО»: 2 ПРР + «воздух-воздух» без двух ракет самого многочисленного типа;
//   'mixed' - «Смешанная»: ПРР + 2 ударных + «воздух-воздух» так же без двух.
// Ключи «воздух-воздух» - как в avia-data.js (без av_), ударные - ключи AG.
import { AG, LOADOUTS } from '../arsenal.js?v=20261206a';
import { AV_PLANE, AV_STRIKE, avLoadOf, avPlaneAr, avPlaneFree } from './avia-data.js?v=20261206a';

// оружие, которое игрок сбрасывает и пускает сам (без РЭБ-контейнеров и ложных целей)
const AG_OK = new Set(['bomb', 'lgb', 'tvb', 'agm', 'gps', 'arm', 'cruise', 'rocket']);
export const agOk = (k) => !!AG[k] && AG_OK.has(AG[k].kind);
// ПРР и ударное «Смешанной» по стороне и АР (индекс - АР)
const ARM_BY = { east: [null, 'kh28', 'kh28', 'kh58', 'kh58', 'kh31p', 'kh31p'], west: [null, 'agm45', 'agm45', 'agm88', 'agm88', 'agm88', 'aargm'] };
const MIX_AG = { east: [null, 'fab500', 'fab500', 'kh25ml', 'kab500kr', 'kab500kr', 'kab500s'], west: [null, 'mk82', 'mk82', 'agm65b', 'gbu12', 'gbu31', 'gbu31'] };
export const COVER_KINDS = ['int', 'sead', 'mixed'];
export const COVER_NAME = { int: 'Перехват', sead: 'Подавление ПВО', mixed: 'Смешанная' };

const sideOf = (p) => (AV_PLANE[p] || AV_STRIKE[p] || {}).side || 'east';
// ударные подвески самолёта из основной игры: [{ name, items: [[ключ AG, n]], pod }]
const cache = new Map();
export function strikeLoads(plane) {
  if (cache.has(plane)) return cache.get(plane);
  const out = [], seen = new Set();
  for (const L of Object.values(LOADOUTS)) for (const l of L) {
    if (l.plane !== plane) continue;
    const items = l.items.filter(([k, n]) => n > 0 && agOk(k)), sig = items.map(([k, n]) => k + n).join();
    if (items.length && !seen.has(sig)) { seen.add(sig); out.push({ name: l.name, items, pod: !!l.pod }); }
  }
  cache.set(plane, out); return out;
}
// роли самолёта: 'cover' - есть подвеска «воздух-воздух» режима, 'strike' - есть ударные подвески
export const avRoles = (plane) => [AV_PLANE[plane] && 'cover', strikeLoads(plane).length && 'strike'].filter(Boolean);
// самооборона штурмовика: две последние (ближние) ракеты его подвески «Авиа боя»; у бомбардировщиков - нет
export const strikeAam = (plane, modern = false) => avLoadOf(plane, modern).slice(-2);
// под ПРР и ударное - две точки подвески: снимаются две ракеты самого многочисленного типа (у Су-35С - Р-77-1, ближние ИК остаются)
const trim2 = (l) => { if (l.length <= 2) return l; const n = {}; for (const k of l) n[k] = (n[k] || 0) + 1; const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0]; let cut = 2; return l.filter((k) => !(k === top && cut-- > 0)); };
// подвеска на вылет: { aam: [ключи «воздух-воздух»], ag: [[ключ AG, n]], name }
// role 'strike': v - номер ударной подвески; role 'cover': v - 'int' | 'sead' | 'mixed'
export function sortieLoad(plane, role, v, modern = false) {
  if (role === 'strike') { const L = strikeLoads(plane), l = L[Math.max(0, Math.min(L.length - 1, +v || 0))]; return l ? { aam: strikeAam(plane, modern), ag: l.items, name: l.name } : { aam: strikeAam(plane, modern), ag: [], name: '' }; }
  const aam = avLoadOf(plane, modern), sd = sideOf(plane), ar = avPlaneAr(plane);
  if (v === 'sead') return { aam: trim2(aam), ag: [[ARM_BY[sd][ar], 2]], name: COVER_NAME.sead };
  if (v === 'mixed') return { aam: trim2(aam), ag: [[ARM_BY[sd][ar], 1], [MIX_AG[sd][ar], 2]], name: COVER_NAME.mixed };
  return { aam, ag: [], name: COVER_NAME.int };
}
// узлы прогресса вылета (used в итоге боя, проверка «Про» в меню): самолёт (кроме стартовых АР I), ракеты «Авиа боя», ударное оружие основной игры
export function sortieIds(plane, role, v, modern = false) {
  const L = sortieLoad(plane, role, v, modern);
  return [...new Set([...(avPlaneFree(plane) ? [] : ['air:' + plane]), ...L.aam.map((m) => 'avia:' + m), ...L.ag.map(([a]) => 'wpn:' + a)])];
}
