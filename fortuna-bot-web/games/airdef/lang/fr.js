// Французский словарь «русская строка → перевод» (i18n.js); части - как у английского (lang/en.js), порядок тот же. Нет строки - английская.
import training from './fr-training.js?v=20261204b';
import data from './fr-data.js?v=20261204b';
import guide from './fr-guide.js?v=20261204b';
import ui from './fr-ui.js?v=20261204b';
import battle from './fr-battle.js?v=20261204b';
export default { ...training, ...data, ...guide, ...ui, ...battle };
