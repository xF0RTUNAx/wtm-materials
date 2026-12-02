// Украинский словарь «русская строка → перевод» (i18n.js); части - как у английского (lang/en.js), порядок тот же. Нет строки - английская.
import training from './uk-training.js?v=20261202z';
import data from './uk-data.js?v=20261202z';
import guide from './uk-guide.js?v=20261202z';
import ui from './uk-ui.js?v=20261202z';
import battle from './uk-battle.js?v=20261202z';
export default { ...training, ...data, ...guide, ...ui, ...battle };
