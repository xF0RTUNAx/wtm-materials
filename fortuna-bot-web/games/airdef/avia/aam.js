// «Авиа бой»: ракеты «воздух–воздух» и бортовые РЛС для боевого движка (drone/sim/battle.js). Ключи av_* дописываются в каталог
// MISSILES «Летки» (сам «Летка» их не знает). Кинематика - та же модель (двигатель, сопротивление, перегрузка, время жизни, ГСН),
// числа подобраны так, чтобы дальности относились как у настоящих ракет (≈ 0,5–0,6 от реальных - масштаб скоростей игры 0,8 и
// карта 192 км; стенд: dlz на высотах 1/6/10 км). model - наша модель (Свои/…, avia/aam/<model>.glb).
// Дальность пуска «в лоб» на 6 км: Р-73 20, AIM-9M 17, MICA 31, Р-27Р/Т 29, AIM-7M 34, Р-77-1 42, AIM-120B 44, AIM-120C 47, Р-27ЭР/ЭТ 48 км.
import { MISSILES } from '../../drone/missiles.js?v=20261212a';
import { D2R } from '../../drone/sim/core.js?v=20261212a';
import { trIf } from '../i18n.js?v=20261212a';
import { AV_PLANE, AV_AAM, AV_STRIKE, avLoadOf } from './avia-data.js?v=20261212a';

const from = (k, o) => ({ ...MISSILES[k], ...o });
export const AAM = {
  // Р-60М (свой сборщик, 2026-12-01; Су-25, Су-24М, Су-17М4, МиГ-27К, Як-38М, МиГ-21бис - АР 1-3): лёгкая и вёрткая, малая дальность, ракурс сбоку-сзади
  av_r60m: from('r60m', { name: trIf('Р-60М'), short: trIf('Р-60М'), model: 'r60m' }),
  av_r73: from('r73', { name: trIf('Р-73'), short: trIf('Р-73'), model: 'r73' }),
  av_aim9m: from('aim9l', { name: 'AIM-9M Sidewinder', short: 'AIM-9M', acc: 170, burn: 2.8, ir: { range: 8500, fov: 12, slaved: 27, aspect: 180, irccm: 0.6, loal: false, sun: false }, model: 'aim9m' }),
  av_r27r: from('r27r', { name: trIf('Р-27Р'), short: trIf('Р-27Р'), model: 'r27r' }),
  av_r27t: from('r27t', { name: trIf('Р-27Т'), short: trIf('Р-27Т'), model: 'r27t' }),
  av_r27er: from('r27er', { name: trIf('Р-27ЭР'), short: trIf('Р-27ЭР'), burn: 10, kd: 0.92, model: 'r27er' }),
  av_r27et: from('r27t', { name: trIf('Р-27ЭТ'), short: trIf('Р-27ЭТ'), burn: 10, kd: 0.92, mass: 343, ir: { range: 17000, fov: 15, slaved: 25, aspect: 180, irccm: 0.55, loal: false, sun: false }, model: 'r27et' }),
  // F-4 (АР 3): AIM-7F и AIM-9L снаружи те же, что AIM-7M / AIM-9M (свои модели), отличаются начинкой: у 7F хуже помехозащищённость, у 9L - ГСН слабее против ловушек
  av_aim7f: from('aim7m', { name: 'AIM-7F Sparrow', short: 'AIM-7F', burn: 5, kd: 1.0, eccm: 0.45, model: 'aim7m' }),
  av_aim9l: from('aim9l', { name: 'AIM-9L Sidewinder', short: 'AIM-9L', acc: 165, burn: 2.8, ir: { range: 8000, fov: 12, slaved: 27, aspect: 180, irccm: 0.45, loal: false, sun: false }, model: 'aim9m' }),
  // AIM-9P (свой сборщик, 2026-12-01; F-5E, F-111F - АР 1-2): между 9B и 9L - дальше и манёвреннее 9B, ГСН с захватом сбоку-сзади (не всеракурсная, как 9L), солнце мешает
  // снаружи почти копии готовых (Mark 2026-12-01: «те, что визуально не отличаются - готовые модели»): AIM-7E - модель AIM-7F (обе - aim7m), AIM-9J и Rb 24J
  // (шведская AIM-9J) - модель AIM-9P (9P - доработка 9J), Rb 74 (шведская AIM-9L) - модель AIM-9L; характеристики - свои
  av_aim7e: from('aim7e', { name: 'AIM-7E Sparrow', short: 'AIM-7E', model: 'aim7m' }),
  av_aim9j: from('aim9l', { name: 'AIM-9J Sidewinder', short: 'AIM-9J', acc: 150, burn: 2.4, kd: 2.1, g: 20, life: 20, ir: { range: 5500, fov: 8, slaved: 12, aspect: 90, irccm: 0.2, loal: false, sun: true }, model: 'aim9p' }),
  av_rb24j: from('aim9l', { name: 'Rb 24J', short: 'Rb 24J', acc: 150, burn: 2.4, kd: 2.1, g: 20, life: 20, ir: { range: 5500, fov: 8, slaved: 12, aspect: 90, irccm: 0.2, loal: false, sun: true }, model: 'aim9p' }),
  av_rb74: from('aim9l', { name: 'Rb 74', short: 'Rb 74', acc: 165, burn: 2.8, ir: { range: 8000, fov: 12, slaved: 27, aspect: 180, irccm: 0.45, loal: false, sun: false }, model: 'aim9m' }),
  av_aim9p: from('aim9l', { name: 'AIM-9P Sidewinder', short: 'AIM-9P', acc: 160, burn: 2.6, kd: 2.0, g: 22, life: 22, ir: { range: 6000, fov: 8, slaved: 12, aspect: 90, irccm: 0.25, loal: false, sun: true }, model: 'aim9p' }),
  // AIM-9B (свой сборщик, 2026-12-02; F-100D - АР 1): первая Sidewinder - неохлаждаемая ГСН, только сзади, солнце и ловушки уводят (каталог «Летки»)
  av_aim9b: from('aim9b', { name: 'AIM-9B Sidewinder', short: 'AIM-9B', model: 'aim9b' }),
  // R.550 Magic 2 (свой сборщик, 2026-12-02; Mirage 2000D - АР 3): всеракурсная охлаждаемая ГСН, вёрткая (рули-«утка»), класс AIM-9L; корпус 157 мм - след толще
  av_magic2: from('aim9l', { name: 'R.550 Magic 2', short: 'Magic 2', mass: 89, acc: 180, burn: 2.6, kd: 1.8, g: 35, life: 24, ir: { range: 8000, fov: 14, slaved: 30, aspect: 180, irccm: 0.5, loal: false, sun: false },
    hist: ['Французская ракета ближнего боя фирмы Matra. Первая Magic появилась в 1970-х как замена Sidewinder на Mirage, вторая версия (с середины 1980-х) получила охлаждаемую всеракурсную ГСН.',
      'Magic 2 стояла на Mirage F1, Mirage 2000 и Super Étendard и много лет оставалась основной ракетой ближнего боя ВВС Франции, пока её не сменила MICA ИК.'],
    guide: 'Тепловая ГСН, охлаждаемая и всеракурсная: видит цель и в лоб. Очень вёрткая - рули спереди. Слабое место - тепловые ловушки.',
    specs: [['Страна', 'Франция'], ['Длина / диаметр', '2,75 м / 157 мм'], ['Масса', '≈ 89 кг'], ['Боевая часть', '≈ 12,5 кг'], ['Дальность', '≈ 15–20 км'], ['ГСН', 'ИК, охлаждаемая, всеракурсная']], model: 'magic2' }),
  // Р-13М (свой сборщик, 2026-12-02; МиГ-21бис, МиГ-23БН - АР 2): К-13 с охлаждаемой ГСН - дальше и зорче Р-3С, но всё ещё сзади-сбоку и боится солнца (класс AIM-9P)
  av_r13m: from('r3s', { name: trIf('Р-13М'), short: trIf('Р-13М'), mass: 90, acc: 160, burn: 2.6, kd: 2.0, g: 18, life: 22, ir: { range: 6000, fov: 6, slaved: 8, aspect: 90, irccm: 0.2, loal: false, sun: true },
    specs: [['Страна', 'СССР'], ['Длина / диаметр', '2,80 м / 127 мм'], ['Масса', '≈ 90 кг'], ['ГСН', 'ИК, охлаждаемая, задняя и боковая полусфера']], model: 'r13m' }),
  // Р-77М (К-77М, свой сборщик, 2026-12-02; Су-57 - АР 6, в отсеках): Р-77 с двухрежимным двигателем и ГСН с АФАР - дальше и упорнее Р-77-1, класс AIM-120D
  av_k77m: from('r77', { name: trIf('Р-77М'), short: trIf('Р-77М'), mass: 190, burn: 9.5, kd: 0.85, g: 40, life: 70, pitbull: 12000, eccm: 0.85,
    specs: [['Страна', 'Россия'], ['Длина / диаметр', '3,5 м / 200 мм'], ['Масса', '≈ 190 кг'], ['ГСН', 'активная радиолокационная (АФАР)']], model: 'k77m' }),
  // Rb 27 и Rb 28 (шведские Falcon HM-55S / HM-58, свой сборщик, 2026-12-02; Draken J 35F - АР 2): Rb 27 - полуактивная радиолокационная, короче и слабее AIM-7E;
  // Rb 28 - тепловая, неохлаждаемая, только сзади (класс AIM-9B)
  av_rb27: from('aim7e', { name: 'Rb 27 Falcon', short: 'Rb 27', mass: 119, acc: 115, burn: 2.6, kd: 1.5, g: 14, life: 26, rmin: 1200, eccm: 0.25,
    specs: [['Страна', 'Швеция (США)'], ['Длина / диаметр', '2,07 м / 250 мм'], ['Масса', '≈ 119 кг'], ['ГСН', 'полуактивная радиолокационная']], model: 'rb27' }),
  av_rb28: from('firestreak', { name: 'Rb 28 Falcon', short: 'Rb 28', mass: 61, acc: 140, burn: 1.9, kd: 2.2, g: 12, life: 18, rmin: 500, ir: { range: 4500, fov: 4, slaved: 6, aspect: 35, irccm: 0.1, loal: false, sun: true },
    specs: [['Страна', 'Швеция (США)'], ['Длина / диаметр', '2,02 м / 163 мм'], ['Масса', '≈ 61 кг'], ['ГСН', 'ИК, только задняя полусфера']], model: 'rb28' }),
  // R.550 Magic 1 и Super 530F (свой сборщик, 2026-12-02; Super Étendard - АР 1, Mirage F1 - АР 2): Magic 1 - тепловая, сзади-сбоку, очень вёрткая (рули-«утка»), класс AIM-9J;
  // Super 530F - полуактивная радиолокационная, быстрая и манёвренная, класс AIM-7F
  av_magic1: from('aim9l', { name: 'R.550 Magic 1', short: 'Magic 1', mass: 89, acc: 160, burn: 2.4, kd: 2.0, g: 30, life: 20, ir: { range: 5500, fov: 8, slaved: 14, aspect: 100, irccm: 0.2, loal: false, sun: true },
    specs: [['Страна', 'Франция'], ['Длина / диаметр', '2,72 м / 157 мм'], ['Масса', '≈ 89 кг'], ['ГСН', 'ИК, задняя и боковая полусфера']], model: 'magic1' }),
  av_s530f: from('aim7m', { name: 'Super 530F', short: 'S530F', mass: 245, acc: 125, burn: 5, kd: 1.05, g: 30, life: 38, eccm: 0.4,
    specs: [['Страна', 'Франция'], ['Длина / диаметр', '3,54 м / 263 мм'], ['Масса', '≈ 245 кг'], ['ГСН', 'полуактивная радиолокационная']], model: 's530f' }),
  av_aim7m: from('aim7m', { name: 'AIM-7M Sparrow', short: 'AIM-7M', burn: 5.5, kd: 0.98, model: 'aim7m' }),
  av_r77: from('r77', { name: trIf('Р-77-1'), short: trIf('Р-77-1'), burn: 7, kd: 0.95, model: 'r77' }),
  av_aim120b: from('aim120c', { name: 'AIM-120B AMRAAM', short: 'AIM-120B', burn: 7, kd: 0.9, g: 34, model: 'aim120b' }),
  av_aim120a: from('aim120c', { name: 'AIM-120A AMRAAM', short: 'AIM-120A', burn: 6.5, kd: 0.92, g: 32, model: 'aim120b' }), // снаружи как B (у A другая только начинка)
  av_aim120c: from('aim120c', { name: 'AIM-120C AMRAAM', short: 'AIM-120C', burn: 7.5, kd: 0.88, model: 'aim120c' }),
  av_mica_em: from('mica_em', { name: trIf('MICA ЭМ'), short: trIf('MICA ЭМ'), model: 'mica_em' }),
  av_mica_ir: from('mica_ir', { name: trIf('MICA ИК'), short: trIf('MICA ИК'), model: 'mica_ir' }),
  // новые (2026-12-01, свои модели сборщиков): Р-74М - Р-73 с новой ГСН (угол целеуказания 60°, дальность ~40 км против 30, лучше
  // помехозащищённость); К-74М2 - она же для отсеков Су-57 (подрезанные рули, захват после пуска); AIM-9X - матричная ГСН, вектор тяги;
  // AIM-120D - двухимпульсный двигатель длиннее работает (дальность ~+50 % к C), модель - та же, что у C (снаружи не отличается)
  av_r74m: from('r73', { name: trIf('Р-74М'), short: trIf('Р-74М'), burn: 4.2, kd: 1.4, ir: { range: 11500, fov: 60, slaved: 60, aspect: 180, irccm: 0.75, loal: false, sun: false }, model: 'r74m' }),
  av_k74m2: from('r73', { name: trIf('К-74М2'), short: trIf('К-74М2'), burn: 4.4, kd: 1.3, g: 45, ir: { range: 12000, fov: 75, slaved: 75, aspect: 180, irccm: 0.8, loal: true, sun: false }, model: 'k74m2' }),
  av_aim9x: from('aim9x', { name: 'AIM-9X Sidewinder', short: 'AIM-9X', model: 'aim9x' }),
  av_aim120d: from('aim120c', { name: 'AIM-120D AMRAAM', short: 'AIM-120D', burn: 9.5, kd: 0.84, eccm: 0.82, model: 'aim120c' }),
  // большой дальности - МиГ-31БМ (Р-33С - АР 5, Р-37М - АР 6)
  av_r37m: from('r33', { name: trIf('Р-37М'), short: trIf('Р-37М'), kind: 'arh', burn: 12, kd: 0.7, g: 25, life: 90, pitbull: 12000, eccm: 0.75, model: 'r37m' }),
  av_r33: from('r33', { name: trIf('Р-33С'), short: trIf('Р-33С'), model: 'r33' }),
  // IRIS-T (свой сборщик, 2026-12-01): тепловизионная ГСН, вектор тяги; носители - Typhoon, Gripen, Tornado, F-16 ряда стран (в бою режима пока не у кого): в каталоге
  // Meteor (свой сборщик, 2026-12-01): ракетно-прямоточный - тяга почти весь полёт, огромная зона невозможного ухода; носители АР 6 - Typhoon, Rafale, Gripen (кинематика - каталог «Летки»)
  av_meteor: from('meteor', { name: 'Meteor', short: 'Meteor', model: 'meteor' }),
  av_iris_t: from('iris_t', { name: 'IRIS-T', short: 'IRIS-T', model: 'irist' }),
  // ASRAAM (AIM-132, свой сборщик): двигатель 166 мм - быстрее и дальше AIM-9X (≈ 25-50 км), матричная ГСН, захват после пуска; носители - Typhoon, F-35, Tornado (в бою режима пока некому)
  av_asraam: from('aim9x', { name: 'ASRAAM', short: 'ASRAAM', acc: 215, burn: 4.2, kd: 1.25, g: 50, mass: 88, ir: { range: 12500, fov: 90, slaved: 90, aspect: 180, irccm: 0.85, loal: true, sun: false }, model: 'asraam' }),
};
Object.assign(MISSILES, AAM);

// самолёты боя: подвеска (AVIA_DESIGN.md, раздел 4; load - базовая, loadM - современная: Р-74М / AIM-9X / AIM-120D, выбор в меню), РЛС (дальность обнаружения цели с ЭПР 5 м², обзор по азимуту и углу места, м и рад) - в том же
// масштабе, что и ракеты; ЭПР (м²) и ИК-заметность (1 - средний истребитель); ловушки (пар: ИК + диполи)
export const AVIA_AC = {
  mig29: { name: trIf('МиГ-29'), code: '29', side: 'east', load: ['av_r27r', 'av_r27r', 'av_r73', 'av_r73', 'av_r73', 'av_r73'], loadM: ['av_r77', 'av_r77', 'av_r74m', 'av_r74m', 'av_r74m', 'av_r74m'], radar: { range: 42000, az: 67 * D2R, el: 60 * D2R, burn: 18000 }, rcs: 5, ir: 1.1, cm: 30 },
  f16: { name: 'F-16D', code: '16', side: 'west', load: ['av_aim7m', 'av_aim7m', 'av_aim9m', 'av_aim9m', 'av_aim9m', 'av_aim9m'], loadM: ['av_aim120c', 'av_aim120c', 'av_aim9x', 'av_aim9x', 'av_aim9x', 'av_aim9x'], radar: { range: 46000, az: 60 * D2R, el: 60 * D2R, burn: 18000 }, rcs: 1.2, ir: 0.9, cm: 30 },
  e_su27: { name: trIf('Су-27СМ'), code: '27', side: 'east', load: ['av_r27er', 'av_r27er', 'av_r77', 'av_r77', 'av_r73', 'av_r73', 'av_r73', 'av_r73'], loadM: ['av_r27er', 'av_r27er', 'av_r77', 'av_r77', 'av_r74m', 'av_r74m', 'av_r74m', 'av_r74m'], radar: { range: 54000, az: 60 * D2R, el: 55 * D2R, burn: 20000 }, rcs: 12, ir: 1.3, cm: 48 },
  // АР 4-5 (AVIA_DESIGN.md): Су-30СМ - Р-77-1 ×4 + Р-27ЭТ ×2 + Р-73 ×2; МиГ-29К - Р-77-1 ×4 + Р-73 ×2; Су-33 - Р-27ЭР/ЭТ ×4 + Р-73 ×4
  su30: { name: trIf('Су-30СМ'), code: '30', side: 'east', load: ['av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r27et', 'av_r27et', 'av_r73', 'av_r73'], loadM: ['av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r27et', 'av_r27et', 'av_r74m', 'av_r74m'], radar: { range: 58000, az: 60 * D2R, el: 55 * D2R, burn: 20000 }, rcs: 12, ir: 1.3, cm: 48 },
  e_mig29k: { name: trIf('МиГ-29К'), code: '29K', side: 'east', load: ['av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r73', 'av_r73'], loadM: ['av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r74m', 'av_r74m'], radar: { range: 50000, az: 60 * D2R, el: 60 * D2R, burn: 18000 }, rcs: 5, ir: 1.1, cm: 30 },
  e_su33: { name: trIf('Су-33'), code: '33', side: 'east', load: ['av_r27er', 'av_r27er', 'av_r27et', 'av_r27et', 'av_r73', 'av_r73', 'av_r73', 'av_r73'], loadM: ['av_r27er', 'av_r27er', 'av_r27et', 'av_r27et', 'av_r74m', 'av_r74m', 'av_r74m', 'av_r74m'], radar: { range: 52000, az: 60 * D2R, el: 55 * D2R, burn: 20000 }, rcs: 12, ir: 1.3, cm: 48 },
  // Су-35С (АР 6, AVIA_DESIGN.md): Р-77-1 ×6 + Р-74М ×2; РЛС «Ирбис-Э» - самая дальняя у востока
  e_su35: { name: trIf('Су-35С'), code: '35', side: 'east', load: ['av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r74m', 'av_r74m'], loadM: ['av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r77', 'av_r74m', 'av_r74m'], radar: { range: 62000, az: 60 * D2R, el: 60 * D2R, burn: 22000 }, rcs: 10, ir: 1.3, cm: 48 },
  e_f15e: { name: 'F-15E', code: '15', side: 'west', load: ['av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim9m', 'av_aim9m', 'av_aim9m', 'av_aim9m'], loadM: ['av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim9x', 'av_aim9x', 'av_aim9x', 'av_aim9x'], radar: { range: 56000, az: 60 * D2R, el: 60 * D2R, burn: 20000 }, rcs: 10, ir: 1.3, cm: 48 },
  // запад АР 4-6 (AVIA_DESIGN.md, сборщик запада - шасси и рули 2026-12-01). «Современная» у Typhoon / Rafale / Gripen - АР 6 с Meteor.
  // F-22A / F-35A - ракеты во внутренних отсеках (снаружи не видны, отсеки пока не открываются); ЭПР - малозаметные; без щитка - тормозят рулями направления
  e_f22: { name: 'F-22A', code: '22', side: 'west', load: ['av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim9x', 'av_aim9x'], loadM: ['av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim9x', 'av_aim9x'], radar: { range: 60000, az: 60 * D2R, el: 60 * D2R, burn: 24000 }, rcs: 0.05, ir: 0.6, cm: 24 },
  e_f35: { name: 'F-35A', code: '35A', side: 'west', load: ['av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c'], loadM: ['av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim120d'], radar: { range: 55000, az: 60 * D2R, el: 60 * D2R, burn: 22000 }, rcs: 0.08, ir: 0.75, cm: 24 },
  f18: { name: 'F/A-18E', code: '18E', side: 'west', load: ['av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim9x', 'av_aim9x'], loadM: ['av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim120d', 'av_aim9x', 'av_aim9x'], radar: { range: 54000, az: 60 * D2R, el: 60 * D2R, burn: 19440 }, rcs: 1.0, ir: 1.0, cm: 30 },
  e_f18c: { name: 'F/A-18C', code: '18C', side: 'west', load: ['av_aim7m', 'av_aim7m', 'av_aim120a', 'av_aim120a', 'av_aim9m', 'av_aim9m'], loadM: ['av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim9x', 'av_aim9x'], radar: { range: 46000, az: 60 * D2R, el: 60 * D2R, burn: 16560 }, rcs: 1.5, ir: 0.95, cm: 30 },
  e_gripen: { name: 'JAS 39 Gripen', code: '39', side: 'west', load: ['av_aim120b', 'av_aim120b', 'av_aim120b', 'av_aim120b', 'av_iris_t', 'av_iris_t'], loadM: ['av_meteor', 'av_meteor', 'av_aim120b', 'av_aim120b', 'av_iris_t', 'av_iris_t'], radar: { range: 44000, az: 60 * D2R, el: 60 * D2R, burn: 15840 }, rcs: 0.6, ir: 0.7, cm: 30 },
  e_rafale: { name: 'Rafale', code: 'RF', side: 'west', load: ['av_mica_em', 'av_mica_em', 'av_mica_em', 'av_mica_em', 'av_mica_ir', 'av_mica_ir'], loadM: ['av_meteor', 'av_meteor', 'av_mica_em', 'av_mica_em', 'av_mica_ir', 'av_mica_ir'], radar: { range: 50000, az: 60 * D2R, el: 60 * D2R, burn: 18000 }, rcs: 0.8, ir: 0.85, cm: 34 },
  e_typhoon: { name: 'Typhoon', code: 'EF', side: 'west', load: ['av_aim120b', 'av_aim120b', 'av_aim120b', 'av_aim120b', 'av_asraam', 'av_asraam'], loadM: ['av_meteor', 'av_meteor', 'av_meteor', 'av_meteor', 'av_iris_t', 'av_iris_t'], radar: { range: 52000, az: 60 * D2R, el: 60 * D2R, burn: 18720 }, rcs: 0.8, ir: 0.9, cm: 30 },
  // A-10A (АР 1, «лёгкая» лига): AIM-9M ×2 для самообороны; РЛС нет - цель только глазами и ГСН ракеты (дальность «обнаружения» короткая); двигатели над фюзеляжем, сопла прикрыты оперением - ИК-след слабый
  e_a10: { name: 'A-10A', code: 'A10', side: 'west', load: ['av_aim9m', 'av_aim9m'], loadM: ['av_aim9m', 'av_aim9m'], radar: { range: 10000, az: 45 * D2R, el: 40 * D2R, burn: 6000 }, rcs: 9, ir: 0.6, cm: 40 },
  // F-4E (АР 3, AVIA_DESIGN.md): AIM-7F ×4 + AIM-9L ×4; «Современная» - поздние AIM-7M / AIM-9M; дымные J79 - заметный ИК-след
  e_f4: { name: 'F-4E', code: 'F4', side: 'west', load: ['av_aim7f', 'av_aim7f', 'av_aim7f', 'av_aim7f', 'av_aim9l', 'av_aim9l', 'av_aim9l', 'av_aim9l'], loadM: ['av_aim7m', 'av_aim7m', 'av_aim7m', 'av_aim7m', 'av_aim9m', 'av_aim9m', 'av_aim9m', 'av_aim9m'], radar: { range: 40000, az: 60 * D2R, el: 60 * D2R, burn: 14000 }, rcs: 6, ir: 1.3, cm: 24 },
  // Су-34 (АР 4): Р-27ЭР ×2 + Р-73 ×2 - ударный, бой на самооборону; «Современная» - Р-74М. МиГ-31БМ: АР 5 - Р-33С ×4 + Р-73 ×2, АР 6 («Современная») - Р-37М ×4 + Р-73 ×2;
  // РЛС «Заслон-М» - самая дальняя в режиме, но перехватчик тяжёлый и большой (ЭПР, ИК-след)
  e_su34: { name: trIf('Су-34'), code: '34', side: 'east', load: ['av_r27er', 'av_r27er', 'av_r73', 'av_r73'], loadM: ['av_r27er', 'av_r27er', 'av_r74m', 'av_r74m'], radar: { range: 48000, az: 60 * D2R, el: 55 * D2R, burn: 18000 }, rcs: 15, ir: 1.4, cm: 34 },
  e_mig31: { name: trIf('МиГ-31БМ'), code: '31', side: 'east', load: ['av_r33', 'av_r33', 'av_r33', 'av_r33', 'av_r73', 'av_r73'], loadM: ['av_r37m', 'av_r37m', 'av_r37m', 'av_r37m', 'av_r73', 'av_r73'], radar: { range: 80000, az: 70 * D2R, el: 60 * D2R, burn: 30000 }, rcs: 15, ir: 1.6, cm: 24 },
  // ждут своих ракет или шасси (AVIA_DESIGN.md, АР 1-3 и Су-57): РЛС, ЭПР, ИК-след, ловушки - заранее, подвески - из avia-data.js
  e_su25: { code: '25', radar: { range: 10000, az: 45 * D2R, el: 40 * D2R, burn: 6000 }, rcs: 10, ir: 0.9, cm: 64 }, // РЛС нет - цель глазами и ГСН
  e_yak38: { code: '38', radar: { range: 9000, az: 45 * D2R, el: 40 * D2R, burn: 6000 }, rcs: 9, ir: 1.2, cm: 16 },
  e_mig27: { code: '27K', radar: { range: 12000, az: 45 * D2R, el: 40 * D2R, burn: 6000 }, rcs: 9, ir: 1.2, cm: 32 },
  e_su17: { code: '17', radar: { range: 12000, az: 45 * D2R, el: 40 * D2R, burn: 6000 }, rcs: 9, ir: 1.3, cm: 24 },
  e_su24: { code: '24', radar: { range: 16000, az: 45 * D2R, el: 40 * D2R, burn: 8000 }, rcs: 12, ir: 1.3, cm: 24 },
  e_mig21n: { code: '21', radar: { range: 22000, az: 50 * D2R, el: 45 * D2R, burn: 9000 }, rcs: 4, ir: 1.1, cm: 16 }, // «Сапфир-21»
  e_mig23: { code: '23', radar: { range: 12000, az: 45 * D2R, el: 40 * D2R, burn: 6000 }, rcs: 8, ir: 1.2, cm: 24 },
  e_su57: { code: '57', radar: { range: 64000, az: 60 * D2R, el: 60 * D2R, burn: 24000 }, rcs: 0.1, ir: 0.8, cm: 30 }, // Н036 «Белка», малозаметный - ракеты в отсеках
  e_f100: { code: '100', radar: { range: 10000, az: 45 * D2R, el: 40 * D2R, burn: 6000 }, rcs: 8, ir: 1.2, cm: 0 },
  e_etendard: { code: 'SE', radar: { range: 24000, az: 50 * D2R, el: 45 * D2R, burn: 9000 }, rcs: 6, ir: 1.0, cm: 18 }, // «Агав»
  e_f111: { code: '111', radar: { range: 26000, az: 50 * D2R, el: 45 * D2R, burn: 10000 }, rcs: 14, ir: 1.4, cm: 40 },
  e_f5: { code: 'F5', radar: { range: 16000, az: 45 * D2R, el: 40 * D2R, burn: 7000 }, rcs: 3, ir: 0.9, cm: 30 }, // APQ-159
  e_draken: { code: 'J35', radar: { range: 24000, az: 50 * D2R, el: 45 * D2R, burn: 9000 }, rcs: 5, ir: 1.1, cm: 18 },
  e_mirage_f1: { code: 'F1', radar: { range: 28000, az: 55 * D2R, el: 45 * D2R, burn: 11000 }, rcs: 5, ir: 1.1, cm: 18 }, // «Сирано IV»
  e_viggen: { code: 'JA37', radar: { range: 36000, az: 55 * D2R, el: 50 * D2R, burn: 14000 }, rcs: 7, ir: 1.2, cm: 24 },
  e_mirage: { code: '2000', radar: { range: 36000, az: 60 * D2R, el: 55 * D2R, burn: 14000 }, rcs: 3, ir: 1.0, cm: 30 }, // RDY
};

// подвески и имена - из справочника режима (avia-data.js): одна раскладка для меню, боя, «Исследований» и сервера
for (const [k, P] of Object.entries(AV_PLANE)) {
  const a = AVIA_AC[k] || (AVIA_AC[k] = { code: k, radar: { range: 20000, az: 50 * D2R, el: 45 * D2R, burn: 8000 }, rcs: 6, ir: 1, cm: 24 });
  a.side = P.side; a.name = trIf(P.name); a.load = avLoadOf(k).map((x) => 'av_' + x); a.loadM = avLoadOf(k, true).map((x) => 'av_' + x);
}
// штурмовики без «воздух-воздух» (AV_STRIKE, «Прикрытие + Штурмовка + ПВО»): РЛС - прицельная, воздушные цели видит близко; ЭПР и ИК-след - по размеру,
// малозаметные F-117A и B-2A - как F-35A; ловушки - по типу (у Ту-95МС, B-52H - много, у старых - нет)
const RD = (range) => ({ range, az: 45 * D2R, el: 40 * D2R, burn: Math.round(range * 0.4) });
const STRIKE_AC = {
  e_su7b: { code: '7Б', radar: RD(6000), rcs: 6, ir: 1.3, cm: 0 }, e_il28: { code: '28', radar: RD(8000), rcs: 14, ir: 1.2, cm: 0 },
  e_tu22: { code: '22', radar: RD(14000), rcs: 25, ir: 1.6, cm: 24 }, e_tu22m2: { code: '22М2', radar: RD(16000), rcs: 25, ir: 1.6, cm: 48 },
  e_mig25: { code: '25БМ', radar: RD(12000), rcs: 15, ir: 1.8, cm: 24 }, e_t4: { code: '100', radar: RD(16000), rcs: 20, ir: 1.7, cm: 32 },
  e_tu22m3: { code: '22М3', radar: RD(18000), rcs: 25, ir: 1.6, cm: 64 }, e_tu95: { code: '95', radar: RD(16000), rcs: 100, ir: 1.4, cm: 96 },
  e_tu160: { code: '160', radar: RD(20000), rcs: 15, ir: 1.8, cm: 96 },
  e_hunter: { code: 'HN', radar: RD(6000), rcs: 6, ir: 1.0, cm: 0 }, e_vulcan: { code: 'V', radar: RD(12000), rcs: 30, ir: 1.3, cm: 32 },
  e_f117: { code: '117', radar: RD(6000), rcs: 0.05, ir: 0.6, cm: 16 }, e_b52: { code: 'B52', radar: RD(16000), rcs: 100, ir: 1.5, cm: 96 },
  e_b1b: { code: 'B1', radar: RD(18000), rcs: 10, ir: 1.7, cm: 96 }, e_b2: { code: 'B2', radar: RD(16000), rcs: 0.1, ir: 0.7, cm: 48 },
};
for (const [k, P] of Object.entries(AV_STRIKE)) { const a = AVIA_AC[k] = { ...(STRIKE_AC[k] || { code: k, radar: RD(10000), rcs: 10, ir: 1.2, cm: 24 }) }; a.side = P.side; a.name = trIf(P.name); a.load = []; a.loadM = []; }
// ракета готова к бою - есть своя модель и запись в каталоге AAM; подвеска - если готовы все её ракеты
export const aamReady = (k) => !!AAM['av_' + k];
export const loadReady = (plane, modern = false) => { const l = avLoadOf(plane, modern); return l.length > 0 && l.every(aamReady); };
export { AV_PLANE, AV_AAM };
