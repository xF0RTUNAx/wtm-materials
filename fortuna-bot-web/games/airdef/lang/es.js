// Испанский словарь «русская строка → перевод» (i18n.js); части - как у английского (lang/en.js), порядок тот же. Нет строки - английская.
import training from './es-training.js?v=20261206b';
import data from './es-data.js?v=20261206b';
import guide from './es-guide.js?v=20261206b';
import ui from './es-ui.js?v=20261206b';
import battle from './es-battle.js?v=20261206b';
export default { ...training, ...data, ...guide, ...ui, ...battle };
