// «Авиа бой»: ракеты «воздух–воздух» и бортовые РЛС для боевого движка (drone/sim/battle.js). Ключи av_* дописываются в каталог
// MISSILES «Летки» (сам «Летка» их не знает). Кинематика - та же модель (двигатель, сопротивление, перегрузка, время жизни, ГСН),
// числа подобраны так, чтобы дальности относились как у настоящих ракет (≈ 0,5–0,6 от реальных - масштаб скоростей игры 0,8 и
// карта 192 км; стенд: dlz на высотах 1/6/10 км). model - наша модель (Свои/…, avia/aam/<model>.glb).
// Дальность пуска «в лоб» на 6 км: Р-73 20, AIM-9M 17, MICA 31, Р-27Р/Т 29, AIM-7M 34, Р-77-1 42, AIM-120B 44, AIM-120C 47, Р-27ЭР/ЭТ 48 км.
import { MISSILES } from '../../drone/missiles.js?v=20260930m';
import { D2R } from '../../drone/sim/core.js?v=20260930m';
import { trIf } from '../i18n.js?v=20261130a';

const from = (k, o) => ({ ...MISSILES[k], ...o });
export const AAM = {
  av_r73: from('r73', { name: trIf('Р-73'), short: trIf('Р-73'), model: 'r73' }),
  av_aim9m: from('aim9l', { name: 'AIM-9M Sidewinder', short: 'AIM-9M', acc: 170, burn: 2.8, ir: { range: 8500, fov: 12, slaved: 27, aspect: 180, irccm: 0.6, loal: false, sun: false }, model: 'aim9m' }),
  av_r27r: from('r27r', { name: trIf('Р-27Р'), short: trIf('Р-27Р'), model: 'r27r' }),
  av_r27t: from('r27t', { name: trIf('Р-27Т'), short: trIf('Р-27Т'), model: 'r27t' }),
  av_r27er: from('r27er', { name: trIf('Р-27ЭР'), short: trIf('Р-27ЭР'), burn: 10, kd: 0.92, model: 'r27er' }),
  av_r27et: from('r27t', { name: trIf('Р-27ЭТ'), short: trIf('Р-27ЭТ'), burn: 10, kd: 0.92, mass: 343, ir: { range: 17000, fov: 15, slaved: 25, aspect: 180, irccm: 0.55, loal: false, sun: false }, model: 'r27et' }),
  av_aim7m: from('aim7m', { name: 'AIM-7M Sparrow', short: 'AIM-7M', burn: 5.5, kd: 0.98, model: 'aim7m' }),
  av_r77: from('r77', { name: trIf('Р-77-1'), short: trIf('Р-77-1'), burn: 7, kd: 0.95, model: 'r77' }),
  av_aim120b: from('aim120c', { name: 'AIM-120B AMRAAM', short: 'AIM-120B', burn: 7, kd: 0.9, g: 34, model: 'aim120b' }),
  av_aim120c: from('aim120c', { name: 'AIM-120C AMRAAM', short: 'AIM-120C', burn: 7.5, kd: 0.88, model: 'aim120c' }),
  av_mica_em: from('mica_em', { name: trIf('MICA ЭМ'), short: trIf('MICA ЭМ'), model: 'mica_em' }),
  av_mica_ir: from('mica_ir', { name: trIf('MICA ИК'), short: trIf('MICA ИК'), model: 'mica_ir' }),
};
Object.assign(MISSILES, AAM);

// самолёты боя: подвеска (AVIA_DESIGN.md, раздел 4), РЛС (дальность обнаружения цели с ЭПР 5 м², обзор по азимуту и углу места, м и рад) - в том же
// масштабе, что и ракеты; ЭПР (м²) и ИК-заметность (1 - средний истребитель); ловушки (пар: ИК + диполи)
export const AVIA_AC = {
  mig29: { name: trIf('МиГ-29'), code: '29', side: 'east', load: ['av_r27r', 'av_r27r', 'av_r73', 'av_r73', 'av_r73', 'av_r73'], radar: { range: 42000, az: 67 * D2R, el: 60 * D2R, burn: 18000 }, rcs: 5, ir: 1.1, cm: 30 },
  f16: { name: 'F-16D', code: '16', side: 'west', load: ['av_aim7m', 'av_aim7m', 'av_aim9m', 'av_aim9m', 'av_aim9m', 'av_aim9m'], radar: { range: 46000, az: 60 * D2R, el: 60 * D2R, burn: 18000 }, rcs: 1.2, ir: 0.9, cm: 30 },
  e_su27: { name: trIf('Су-27СМ'), code: '27', side: 'east', load: ['av_r27er', 'av_r27er', 'av_r77', 'av_r77', 'av_r73', 'av_r73', 'av_r73', 'av_r73'], radar: { range: 54000, az: 60 * D2R, el: 55 * D2R, burn: 20000 }, rcs: 12, ir: 1.3, cm: 48 },
  e_f15e: { name: 'F-15E', code: '15', side: 'west', load: ['av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim120c', 'av_aim9m', 'av_aim9m', 'av_aim9m', 'av_aim9m'], radar: { range: 56000, az: 60 * D2R, el: 60 * D2R, burn: 20000 }, rcs: 10, ir: 1.3, cm: 48 },
};
