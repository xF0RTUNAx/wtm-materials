// Испанский словарь «русская строка → перевод» (i18n.js); части - как у английского (lang/en.js), порядок тот же. Нет строки - английская.
import training from './es-training.js?v=20261209d';
import data from './es-data.js?v=20261209d';
import guide from './es-guide.js?v=20261209d';
import ui from './es-ui.js?v=20261209d';
import battle from './es-battle.js?v=20261209d';
export default { ...training, ...data, ...guide, ...ui, ...battle };
