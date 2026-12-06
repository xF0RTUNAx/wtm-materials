// Украинский словарь «русская строка → перевод» (i18n.js); части - как у английского (lang/en.js), порядок тот же. Нет строки - английская.
import training from './uk-training.js?v=20261206b';
import data from './uk-data.js?v=20261206b';
import guide from './uk-guide.js?v=20261206b';
import ui from './uk-ui.js?v=20261206b';
import battle from './uk-battle.js?v=20261206b';
export default { ...training, ...data, ...guide, ...ui, ...battle };
