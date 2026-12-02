// Французский словарь «русская строка → перевод» (i18n.js); части - как у английского (lang/en.js), порядок тот же. Нет строки - английская.
import training from './fr-training.js?v=20261202x';
import data from './fr-data.js?v=20261202x';
import guide from './fr-guide.js?v=20261202x';
import ui from './fr-ui.js?v=20261202w4';
import battle from './fr-battle.js?v=20261202x';
export default { ...training, ...data, ...guide, ...ui, ...battle };
