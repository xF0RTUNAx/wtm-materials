// Украинский словарь «русская строка → перевод» (i18n.js); части - как у английского (lang/en.js), порядок тот же. Нет строки - английская.
import training from './uk-training.js?v=20261202x';
import data from './uk-data.js?v=20261202x';
import guide from './uk-guide.js?v=20261202x';
import ui from './uk-ui.js?v=20261202w4';
import battle from './uk-battle.js?v=20261202x';
export default { ...training, ...data, ...guide, ...ui, ...battle };
