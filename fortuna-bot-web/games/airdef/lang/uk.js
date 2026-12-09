// Украинский словарь «русская строка → перевод» (i18n.js); части - как у английского (lang/en.js), порядок тот же. Нет строки - английская.
import training from './uk-training.js?v=20261209c';
import data from './uk-data.js?v=20261209c';
import guide from './uk-guide.js?v=20261209c';
import ui from './uk-ui.js?v=20261209c';
import battle from './uk-battle.js?v=20261209c';
export default { ...training, ...data, ...guide, ...ui, ...battle };
