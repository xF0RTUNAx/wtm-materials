// СГЕНЕРИРОВАНО tools/airdef-headless/sync-shared.js из games/airdef - не править здесь
// «Авиа бой»: справочник режима - самолёты (АР, подвески) и ракеты «воздух-воздух» (АР, тип ГСН). Один источник для меню (menu.js), боя (aam.js AVIA_AC),
// «Исследований» (progress.js - ветка «Авиа бой», research.js) и сервера (supabase/functions/_shared - копия через tools/airdef-headless/sync-shared.js).
// ЧИСТЫЙ модуль: без импортов (его читают Deno и игровой сервер). Названия - по-русски, перевод - в интерфейсе (trIf).
// Раскладка - AVIA_DESIGN.md, разделы 4-5 (Mark 2026-11-30), решения Mark 2026-12-01: самолёты общие с основной игрой (air:<ключ> в «Авиации»),
// ракеты открываются в «Исследованиях» → «Авиа бой» по АР I-VI; в «Про» сразу открыт АР I обеих сторон (самолёты АР I и их ракеты).
//
// АР ракеты - младший АР самолёта, на подвеске которого она есть в раскладке; АР самолёта - из таблицы раздела 4 (поле ar).
// parent - предыдущая ракета линейки (семейство: Sidewinder, Sparrow → AMRAAM, Magic / MICA, Р-73 и т. д.) - её нужно исследовать раньше.
// kind: 'ir' - тепловая ГСН, 'sarh' - полуактивная (нужен захват до попадания), 'arh' - активная (на конечном участке сама).
export const AV_RANKS = [1, 2, 3, 4, 5, 6];
export const AV_RANK_NAME = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI' };

export const AV_AAM = {
  // восток
  r60m: { side: 'east', ar: 1, kind: 'ir', name: 'Р-60М', short: 'Р-60М' },
  r13m: { side: 'east', ar: 2, kind: 'ir', parent: 'r60m', name: 'Р-13М', short: 'Р-13М' },
  r73: { side: 'east', ar: 4, kind: 'ir', parent: 'r13m', name: 'Р-73', short: 'Р-73' },
  r27r: { side: 'east', ar: 4, kind: 'sarh', name: 'Р-27Р', short: 'Р-27Р' },
  r27er: { side: 'east', ar: 4, kind: 'sarh', parent: 'r27r', name: 'Р-27ЭР', short: 'Р-27ЭР' },
  r27et: { side: 'east', ar: 4, kind: 'ir', parent: 'r27r', name: 'Р-27ЭТ', short: 'Р-27ЭТ' },
  r77: { side: 'east', ar: 5, kind: 'arh', parent: 'r27er', name: 'Р-77-1', short: 'Р-77-1' },
  r33: { side: 'east', ar: 5, kind: 'sarh', parent: 'r27r', name: 'Р-33С', short: 'Р-33С' },
  r74m: { side: 'east', ar: 6, kind: 'ir', parent: 'r73', name: 'Р-74М', short: 'Р-74М' },
  k74m2: { side: 'east', ar: 6, kind: 'ir', parent: 'r74m', name: 'К-74М2', short: 'К-74М2' },
  k77m: { side: 'east', ar: 6, kind: 'arh', parent: 'r77', name: 'Р-77М', short: 'Р-77М' }, /* К-77М (изделие 180) - на вооружении Р-77М (Mark 2026-12-02) */
  r37m: { side: 'east', ar: 6, kind: 'arh', parent: 'r33', name: 'Р-37М', short: 'Р-37М' },
  // запад
  aim9m: { side: 'west', ar: 1, kind: 'ir', name: 'AIM-9M Sidewinder', short: 'AIM-9M' },
  aim9b: { side: 'west', ar: 1, kind: 'ir', name: 'AIM-9B Sidewinder', short: 'AIM-9B' },
  aim9p: { side: 'west', ar: 1, kind: 'ir', name: 'AIM-9P Sidewinder', short: 'AIM-9P' },
  magic1: { side: 'west', ar: 1, kind: 'ir', name: 'R.550 Magic 1', short: 'Magic 1' },
  aim7e: { side: 'west', ar: 2, kind: 'sarh', name: 'AIM-7E Sparrow', short: 'AIM-7E' },
  aim9j: { side: 'west', ar: 2, kind: 'ir', parent: 'aim9b', name: 'AIM-9J Sidewinder', short: 'AIM-9J' },
  rb27: { side: 'west', ar: 2, kind: 'sarh', name: 'Rb 27 Falcon', short: 'Rb 27' },
  rb28: { side: 'west', ar: 2, kind: 'ir', parent: 'rb27', name: 'Rb 28 Falcon', short: 'Rb 28' },
  s530f: { side: 'west', ar: 2, kind: 'sarh', parent: 'magic1', name: 'Super 530F', short: 'S530F' },
  aim7f: { side: 'west', ar: 3, kind: 'sarh', parent: 'aim7e', name: 'AIM-7F Sparrow', short: 'AIM-7F' },
  aim9l: { side: 'west', ar: 3, kind: 'ir', parent: 'aim9j', name: 'AIM-9L Sidewinder', short: 'AIM-9L' },
  rb74: { side: 'west', ar: 3, kind: 'ir', parent: 'aim9j', name: 'Rb 74', short: 'Rb 74' },
  rb24j: { side: 'west', ar: 3, kind: 'ir', parent: 'aim9j', name: 'Rb 24J', short: 'Rb 24J' },
  magic2: { side: 'west', ar: 3, kind: 'ir', parent: 'magic1', name: 'R.550 Magic 2', short: 'Magic 2' },
  mica_ir: { side: 'west', ar: 3, kind: 'ir', parent: 'magic1', name: 'MICA ИК', short: 'MICA ИК' },
  aim7m: { side: 'west', ar: 4, kind: 'sarh', parent: 'aim7f', name: 'AIM-7M Sparrow', short: 'AIM-7M' },
  aim120a: { side: 'west', ar: 4, kind: 'arh', parent: 'aim7f', name: 'AIM-120A AMRAAM', short: 'AIM-120A' },
  aim120b: { side: 'west', ar: 5, kind: 'arh', parent: 'aim120a', name: 'AIM-120B AMRAAM', short: 'AIM-120B' },
  aim120c: { side: 'west', ar: 5, kind: 'arh', parent: 'aim120b', name: 'AIM-120C AMRAAM', short: 'AIM-120C' },
  aim9x: { side: 'west', ar: 5, kind: 'ir', parent: 'aim9l', name: 'AIM-9X Sidewinder', short: 'AIM-9X' },
  iris_t: { side: 'west', ar: 5, kind: 'ir', parent: 'aim9l', name: 'IRIS-T', short: 'IRIS-T' },
  asraam: { side: 'west', ar: 5, kind: 'ir', parent: 'aim9l', name: 'ASRAAM', short: 'ASRAAM' },
  mica_em: { side: 'west', ar: 5, kind: 'arh', parent: 's530f', name: 'MICA ЭМ', short: 'MICA ЭМ' },
  aim120d: { side: 'west', ar: 6, kind: 'arh', parent: 'aim120c', name: 'AIM-120D AMRAAM', short: 'AIM-120D' },
  meteor: { side: 'west', ar: 6, kind: 'arh', parent: 'mica_em', name: 'Meteor', short: 'Meteor' },
};

// аналог у другой стороны (подсказка паритета «что купить за другую сторону», как PAIR в progress.js)
export const AV_PAIR = {
  r60m: 'aim9m', r13m: 'aim9j', r73: 'aim9l', r27r: 'aim7m', r27er: 'aim120a', r27et: 'aim9x', r77: 'aim120c', r33: 'aim120b', r74m: 'aim9x', k74m2: 'asraam', k77m: 'meteor', r37m: 'aim120d',
  aim9m: 'r60m', aim9b: 'r60m', aim9p: 'r60m', magic1: 'r60m', aim7e: 'r27r', aim9j: 'r13m', rb27: 'r27r', rb28: 'r13m', s530f: 'r27r', aim7f: 'r27r', aim9l: 'r73', rb74: 'r73', rb24j: 'r13m',
  magic2: 'r73', mica_ir: 'r73', aim7m: 'r27r', aim120a: 'r27er', aim120b: 'r77', aim120c: 'r77', aim9x: 'r74m', iris_t: 'r74m', asraam: 'r74m', mica_em: 'r77', aim120d: 'k77m', meteor: 'k77m',
};

// подвески: [ключ ракеты, число]; АР I-II - по 4-6 ракет (Mark 2026-12-03: «от них легко уходить, и они быстро заканчиваются»; лишние - на сдвоенных балках, aam-mesh.js); load - базовая, loadM - «Современная» (если нет - та же). Порядок - как вешается: от фюзеляжа к законцовкам.
const L = (...p) => p.flatMap(([k, n]) => Array(n).fill(k));
export const AV_PLANE = {
  // восток
  e_su25: { side: 'east', ar: 1, name: 'Су-25', load: L(['r60m', 4]) },
  e_yak38: { side: 'east', ar: 1, name: 'Як-38М', load: L(['r60m', 4]) },
  e_mig27: { side: 'east', ar: 1, name: 'МиГ-27К', load: L(['r60m', 4]) },
  e_su17: { side: 'east', ar: 1, name: 'Су-17М4', load: L(['r60m', 4]) },
  e_su24: { side: 'east', ar: 1, name: 'Су-24М', load: L(['r60m', 4]) },
  e_mig21n: { side: 'east', ar: 2, name: 'МиГ-21бис', load: L(['r13m', 2], ['r60m', 4]), loadM: L(['r60m', 6]) },
  e_mig23: { side: 'east', ar: 2, name: 'МиГ-23БН', load: L(['r13m', 2], ['r60m', 4]) },
  mig29: { side: 'east', ar: 4, name: 'МиГ-29', load: L(['r27r', 2], ['r73', 4]), loadM: L(['r77', 2], ['r74m', 4]) },
  e_su33: { side: 'east', ar: 4, name: 'Су-33', load: L(['r27er', 2], ['r27et', 2], ['r73', 4]), loadM: L(['r27er', 2], ['r27et', 2], ['r74m', 4]) },
  e_su34: { side: 'east', ar: 4, name: 'Су-34', load: L(['r27er', 2], ['r73', 2]), loadM: L(['r27er', 2], ['r74m', 2]) },
  e_su27: { side: 'east', ar: 5, name: 'Су-27СМ', load: L(['r27er', 2], ['r77', 2], ['r73', 4]), loadM: L(['r27er', 2], ['r77', 2], ['r74m', 4]) },
  su30: { side: 'east', ar: 5, name: 'Су-30СМ', load: L(['r77', 4], ['r27et', 2], ['r73', 2]), loadM: L(['r77', 4], ['r27et', 2], ['r74m', 2]) },
  e_mig29k: { side: 'east', ar: 5, name: 'МиГ-29К', load: L(['r77', 4], ['r73', 2]), loadM: L(['r77', 4], ['r74m', 2]) },
  e_mig31: { side: 'east', ar: 5, name: 'МиГ-31БМ', load: L(['r33', 4], ['r73', 2]), loadM: L(['r37m', 4], ['r73', 2]) },
  e_su35: { side: 'east', ar: 6, name: 'Су-35С', load: L(['r77', 6], ['r74m', 2]) },
  e_su57: { side: 'east', ar: 6, name: 'Су-57', load: L(['k77m', 4], ['k74m2', 2]) },
  // запад
  e_a10: { side: 'west', ar: 1, name: 'A-10A', load: L(['aim9m', 4]) },
  e_f100: { side: 'west', ar: 1, name: 'F-100D', load: L(['aim9b', 4]) },
  e_etendard: { side: 'west', ar: 1, name: 'Super Étendard', load: L(['magic1', 4]) },
  e_f111: { side: 'west', ar: 1, name: 'F-111F', load: L(['aim9p', 4]) },
  e_f5: { side: 'west', ar: 2, name: 'F-5E', load: L(['aim9p', 4]) },
  e_draken: { side: 'west', ar: 2, name: 'Draken J 35F', load: L(['rb27', 2], ['rb28', 2]) },
  e_mirage_f1: { side: 'west', ar: 2, name: 'Mirage F1', load: L(['s530f', 2], ['magic1', 2]) },
  e_f4: { side: 'west', ar: 2, name: 'F-4E', load: L(['aim7e', 4], ['aim9j', 4]), loadM: L(['aim7f', 4], ['aim9l', 4]) },
  e_viggen: { side: 'west', ar: 3, name: 'Viggen', load: L(['rb74', 2], ['rb24j', 2]) },
  e_mirage: { side: 'west', ar: 3, name: 'Mirage 2000D', load: L(['mica_ir', 2], ['magic2', 2]) },
  f16: { side: 'west', ar: 4, name: 'F-16D', load: L(['aim7m', 2], ['aim9m', 4]), loadM: L(['aim120c', 2], ['aim9x', 4]) },
  e_f18c: { side: 'west', ar: 4, name: 'F/A-18C', load: L(['aim7m', 2], ['aim120a', 2], ['aim9m', 2]), loadM: L(['aim120c', 4], ['aim9x', 2]) },
  e_f15e: { side: 'west', ar: 4, name: 'F-15E', load: L(['aim7m', 4], ['aim9m', 4]), loadM: L(['aim120c', 4], ['aim9m', 4]) }, // АР 4 и АР 5 (AVIA_DESIGN.md)
  f18: { side: 'west', ar: 5, name: 'F/A-18E', load: L(['aim120c', 6], ['aim9x', 2]), loadM: L(['aim120d', 6], ['aim9x', 2]) },
  e_gripen: { side: 'west', ar: 5, name: 'JAS 39 Gripen', load: L(['aim120b', 4], ['iris_t', 2]), loadM: L(['meteor', 2], ['aim120b', 2], ['iris_t', 2]) },
  e_rafale: { side: 'west', ar: 5, name: 'Rafale', load: L(['mica_em', 4], ['mica_ir', 2]), loadM: L(['meteor', 2], ['mica_em', 2], ['mica_ir', 2]) },
  e_typhoon: { side: 'west', ar: 5, name: 'Typhoon', load: L(['aim120b', 4], ['asraam', 2]), loadM: L(['meteor', 4], ['iris_t', 2]) },
  e_f35: { side: 'west', ar: 6, name: 'F-35A', load: L(['aim120c', 4]), loadM: L(['aim120d', 4]) },
  e_f22: { side: 'west', ar: 6, name: 'F-22A', load: L(['aim120c', 6], ['aim9x', 2]), loadM: L(['aim120d', 6], ['aim9x', 2]) },
};

// «Прикрытие + Штурмовка + ПВО» (AVIA_DESIGN.md раздел 2, Mark 2026-12-06: «добавь заодно остальные самолёты штурмовки»): ударные без своих
// «воздух-воздух» - только в штурмовку (самооборона - прикрытие и ловушки). Подвески - из основной игры (strike-data.js, LOADOUTS). АР - по силе удара
// и живучести: дальние бомбардировщики с крылатыми ракетами - выше. Самолёты AV_PLANE с ударными подвесками основной игры - и прикрытие, и штурмовка.
export const AV_STRIKE = {
  e_su7b: { side: 'east', ar: 1, name: 'Су-7БМК' },
  e_il28: { side: 'east', ar: 1, name: 'Ил-28' },
  e_tu22: { side: 'east', ar: 2, name: 'Ту-22' },
  e_tu22m2: { side: 'east', ar: 3, name: 'Ту-22М2' },
  e_mig25: { side: 'east', ar: 3, name: 'МиГ-25БМ' },
  e_t4: { side: 'east', ar: 4, name: 'Т-4 «Сотка»' },
  e_tu22m3: { side: 'east', ar: 4, name: 'Ту-22М3' },
  e_tu95: { side: 'east', ar: 5, name: 'Ту-95МС' },
  e_tu160: { side: 'east', ar: 6, name: 'Ту-160' },
  e_hunter: { side: 'west', ar: 1, name: 'Hunter FGA.9' },
  e_vulcan: { side: 'west', ar: 2, name: 'Vulcan B.2' },
  e_f117: { side: 'west', ar: 4, name: 'F-117A' },
  e_b52: { side: 'west', ar: 4, name: 'B-52H' },
  e_b1b: { side: 'west', ar: 5, name: 'B-1B' },
  e_b2: { side: 'west', ar: 6, name: 'B-2A' },
};
export const avAnyPlane = (plane) => AV_PLANE[plane] || AV_STRIKE[plane] || null;

// АР подвески и самолёта; число ракет подвески по типам [[ключ, n], …] (для плиток меню и «Исследований»)
export const avLoadOf = (plane, modern = false) => { const p = AV_PLANE[plane]; return p ? (modern && p.loadM) || p.load : []; };
export const avLoadAr = (load) => load.reduce((m, k) => Math.max(m, (AV_AAM[k] || { ar: 6 }).ar), 1);
export const avPlaneAr = (plane) => (avAnyPlane(plane) || { ar: 1 }).ar; // АР самолёта - по раскладке AVIA_DESIGN.md (базовая подвеска)
export const avCount = (load) => { const m = new Map(); for (const k of load) m.set(k, (m.get(k) || 0) + 1); return [...m]; };
// «Про»: самолёт открыт, если куплен в «Авиации» основной игры (air:<ключ>) или он АР I (стартовый набор режима); подвеска - если открыты все её ракеты (avia:<ключ>)
export const avPlaneFree = (plane) => avPlaneAr(plane) === 1;
