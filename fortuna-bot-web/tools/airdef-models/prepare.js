// Подготовка скачанных моделей (Sketchfab, glb) для «Воздушного превосходства»:
//   deno run -A tools/airdef-models/prepare.js su30 [--views]      (или: all)
// Что делает: собирает все меши в общих осях (с поворотами узлов), убирает лишние части по правилу (шасси, створки,
// подвеска модели — по связным частям меша, координаты как в parts.js), переводит в метры, разворачивает носом в −Z
// (как модели игры), ставит центр, оставляет POSITION / NORMAL / TEXCOORD_0, склеивает примитивы по материалам,
// текстуры цвета ужимает в JPEG (sips); остальные карты выбрасывает — в игре материалы Phong.
// Пишет games/airdef/models/<имя>.glb, печатает размеры. --views — виды готовой модели (PPM во временной папке).
import { readGlb, flatten, components, bbox, accessor } from './glb.js';
import { render, writePpm } from './raster.js';
import { MeshoptSimplifier } from 'npm:meshoptimizer@0.21.0';
// шасси с клипом уборки (gear-anim.js): части - по подвижным узлам из games/airdef/models/<ключ>.anim.json, меш - к самому глубокому из них в своём пути; остальное - корпус
// рули и механизация самолёта «Авиа боя» (ПАСПОРТ_рули.json сборщика в own/<база>-build): части - по узлам поверхностей, остальное - корпус
const surfGroups = (base) => { const S = new Set(Object.keys(JSON.parse(Deno.readTextFileSync(new URL(`./own/${base}-build/ПАСПОРТ_рули.json`, import.meta.url))).surf)); return (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) if (S.has(s[i])) return s[i]; return 'body'; }; };
const gearGroups = (key) => { let P = null; return (c) => { if (!P) { try { P = new Set(Object.keys(JSON.parse(Deno.readTextFileSync(new URL(`../../games/airdef/models/${key}.anim.json`, import.meta.url))).parts)); } catch (_) { P = new Set(); } } const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) if (P.has(s[i])) return s[i]; return 'body'; }; };

// исходники моделей — ~/Downloads/Воздушное превосходство/Модели (Mark 2026-10-21: порядок в загрузках); свежескачанные, ещё не
// разложенные, ищутся прямо в ~/Downloads под тем же именем
const HOME = Deno.env.get('HOME'), DL = `${HOME}/Downloads/Воздушное превосходство/Модели`;
const srcOf = (p) => { try { Deno.statSync(p); return p; } catch { const q = p.replace(DL, `${HOME}/Downloads`); try { Deno.statSync(q); return q; } catch { return p; } } };
// перекраска: синие пиксели (синий заметно больше красного и зелёного) → оливковый той же яркости, остальное как было
const BLUE = 'gt(b(X,Y),r(X,Y)+25)*gt(b(X,Y),g(X,Y)+10)', LUM = '(0.3*r(X,Y)+0.59*g(X,Y)+0.11*b(X,Y))';
const OLIVE = `format=gbrp,geq=r='if(${BLUE},min(255,${LUM}*1.35),r(X,Y))':g='if(${BLUE},min(255,${LUM}*1.4),g(X,Y))':b='if(${BLUE},${LUM}*0.9,b(X,Y))'`;
const LS = (c) => { if (Deno.env.get('LS') && Math.max(...c.size) > Number(Deno.env.get('LSMIN') ?? 0.4)) console.log('  часть', c.mat, 'ц', c.ctr.map((v) => v.toFixed(2)).join(' '), 'р', c.size.map((v) => v.toFixed(2)).join(' ')); return 'body'; }; // LS=1 … --groups: список частей
// снять шасси и подвески автора: у оси (|dx| < dW) — части с центром ниже yF, дальше — свисающие ниже yW (по низу части);
// не больше smax; keep(c, d) — оставить (подфюзеляжные кили и т. п.). ax — x оси самолёта (до центровки)
const strip = (ax, yF, dW, yW, smax = 6.5, keep) => (c) => { const d = Math.abs(c.ctr[0] - ax), lo = c.ctr[1] - c.size[1] / 2;
  return Math.max(...c.size) < smax && (d < dW ? c.ctr[1] < yF : lo < yW) && !(keep && keep(c, d)) ? null : LS(c); };
// «Искандер» dofash_76: ракета на поднятой направляющей (ось в плоскости x–y исходника: от центра хвостовой заглушки (2,535; 3,05) к носу (0,77; 5,75), длина 3,2256 ед.);
// ISK_FLAT кладёт её вдоль −Z (нос вперёд) без крена, ISK_KZ — масштаб под 7,2 м («Кинжал»), ISK_CUT — граница головной части (~2 м) в осях правил
const ISK_N = [-1.765 / 3.2256, 2.70 / 3.2256], ISK_KZ = 7.2 / 3.2256;
const ISK_HY = 3.05 * 1.96, ISK_HZ = 2.535 * 1.96, ISK_UP = Math.atan2(-ISK_N[0], ISK_N[1]); // шарнир подъёма (хвост ракеты на направляющей, оси игры до центровки) и угол до вертикали (33,2°)
const ISK_FLAT = (x, y, z) => [-z, x * ISK_N[1] - y * ISK_N[0], -(x * ISK_N[0] + y * ISK_N[1])], ISK_CUT = -(0.77 * ISK_N[0] + 5.75 * ISK_N[1]) * ISK_KZ + 2.25;
const FAB_TOP = Number(Deno.env.get('FAB_TOP') ?? -2.03); // верх корпуса ФАБ-500 в осях игры без центровки (см. --groups)
// nose — куда смотрит нос модели в её осях; center — [y оси фюзеляжа] в её единицах (иначе середина габаритов)
// remove(c, i) — c: часть меша { min, max, ctr, size, tris, mat }, i — номер по размеру в своём примитиве
// ось модели наклонена: x = bx·z, y = by·z (нос в −Z) — поворот, чтобы ось легла на Z
const tiltFix = (bx, by) => { const a = Math.atan(bx), b = Math.atan(by * Math.cos(a)), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); return (x, y, z) => { const x1 = x * ca - z * sa, z1 = x * sa + z * ca; return [x1, y * cb - z1 * sb, y * sb + z1 * cb]; }; };
// атлас ракет модели HIMARS: надписи автора модели на корпусе ракеты — закрашены (в игре их быть не должно)
const NO_TAG = 'drawbox=x=iw*0.325:y=ih*0.41:w=iw*0.375:h=ih*0.09:color=0x141414:t=fill,drawbox=x=iw*0.355:y=ih*0.515:w=iw*0.09:h=ih*0.41:color=0x141414:t=fill';
// камуфляж без текстур (cfg.camo: { scheme, skip: /имена материалов без камуфляжа/ }): краска «#camo», в файле — основной цвет
// схемы; сам узор (схема и размер пятен — META.camo в games/airdef/models.js) рисует шейдер игры. Гусеницы, шины, стёкла,
// стволы — свои цвета (skip или группа «часть#краска»)
const CAMO_BASE = { nato: [0.095, 0.118, 0.056], soviet: [0.092, 0.125, 0.046], uk: [0.088, 0.11, 0.055], fr: [0.2, 0.23, 0.27] }; // линейные (как в models.js CAMO)
const F35_GEAR = (c) => { const ax = Math.abs(c.ctr[0]), y = c.ctr[1], z = c.ctr[2];
  return (ax > 1.6 && ax < 2.8 && z > 4.4 && z < 6.2 && y < 3.3 && Math.max(...c.size) < 2.5) || (ax < 0.6 && z > -2.5 && z < -0.5 && y < 2.4); };
const CONFIG = {
  su30: { src: new URL('./own/su30.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Су-30СМ: своя модель (Свои/Су-30СМ, hawk21-builder, 2026-11-18; прежняя - andertan); стойки и створки ниш - только в файле стоек
  su30_av: { src: new URL('./own/su30_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('su30') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  su30_gear: { src: new URL('./own/su30_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Су-30СМ для ангара (метки по 1 мм - тот же центр)
  su30_gear_av: { src: new URL('./own/su30_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('su30_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/su30_gear_av.anim.json)
  f18: { src: new URL('./own/f18.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // F/A-18E: своя модель (Blender, own/f18-build)
  f18_av: { src: new URL('./own/f18_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('f18') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  f18_gear: { src: new URL('./own/f18_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки F/A-18E для ангара: две метки по 1 мм дают тот же центр, что у самолёта, не удалять
  f18_gear_av: { src: new URL('./own/f18_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('f18_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/f18_gear_av.anim.json)
  f16: { src: new URL('./own/f16.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // F-16D: своя модель (Blender, own/f16-build)
  f16_av: { src: new URL('./own/f16_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('f16') }, // «Авиа бой» (2026-12-01): самолёт с нишами шасси - только самолёт игрока; рули и механизация - отдельные части (ПАСПОРТ_рули.json)
  f16_gear: { src: new URL('./own/f16_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки F-16D для ангара: метки центра не удалять
  f16_gear_av: { src: new URL('./own/f16_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('f16_gear_av') }, // «Авиа бой» (2026-12-01): стойки и створки с клипом уборки (models/f16_gear_av.anim.json)
  // оружие из моделей самолётов: pick — коробка [x0,y0,z0, x1,y1,z1] в осях модели, берутся части с центром внутри;
  // модель ставится центром габаритов в начало координат
  w_umpk: { src: new URL('./own/umpk.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => (c.size[0] > 0.9 && c.size[1] < 0.06 ? (c.size[0] > 2 ? 'wingA' : 'wingB') : 'body') }, // ФАБ-500 с УМПК: своя модель (Blender, own/umpk.glb); крылья-доски (размах 2,5 и ≈ 1 м) — свои части wingA / wingB: на подвеске сложены вдоль модуля, после сброса раскрываются (models.js, META wings: 'fold')
  // ── четвёртая партия (2026-10-19), без упрощения: ФАБ-100 и ОФАБ-250 — 4ikalka (мм / свои единицы, без текстур — оливковые),
  // ФАБ-250 — CATholic (текстура автора), ФАБ-1000 — United4192, GBU-24 и GBU-57 — Rhine_Lab_Muelsyse (US Weapon Pack)
  w_fab100: { src: new URL('./own/fab100.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // ФАБ-100: своя модель (Blender, own/fab100.glb)
  w_ofab250: { src: new URL('./own/w_ofab250.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // ОФАБ-250-270: своя модель (Blender, own/w_ofab250.glb)
  w_fab250: { src: new URL('./own/fab250.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // ФАБ-250: своя модель (Blender, own/fab250.glb)
  w_fab1000: { src: new URL('./own/fab1000.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // ФАБ-1000: своя модель (Blender, own/fab1000.glb)
  w_gbu24: { src: new URL('./own/gbu24.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, axisX: 0, axisZ: 0, centerY: 0 /* начало как в файле: оси шарниров из паспорта */, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(wing\d)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // GBU-24 Paveway III: своя модель (Blender, own/gbu24.glb)
  w_gbu57: { src: new URL('./own/gbu57.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // GBU-57: своя модель (Blender, own/gbu57.glb)
  w_fab500: { src: new URL('./own/fab500.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // ФАБ-500М-62: своя модель (Blender, own/fab500.glb)
  w_fab500_old: { src: `${DL}/fab-500_m62.glb`, scale: 17.6, nose: '+x', tex: () => 512, target: 8000, simpErr: 0.15, minPart: 0.15, pickMesh: /./, rulesIn: 'game', perTri: true, groups: (c) => (c.min[1] > FAB_TOP ? null : 'body') }, // без УМПК: всё выше корпуса долой
  w_kh31p: { src: new URL('./own/kh31p.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // Х-31П: своя модель (Blender, own/kh31p.glb)
  w_kh59m: { src: new URL('./own/kh59m.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // Х-59М: своя модель (Blender, own/kh59m.glb)
  w_kh25ml: { src: new URL('./own/kh25ml.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // Х-25МЛ: своя модель (Blender, own/kh25ml.glb)
  w_kh58: { src: new URL('./own/kh58.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0 /* начало как в файле: оси из паспорта */, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // Х-58У: своя модель (Свои/Х-58У, s300-builder, 2026-11-23; прежняя - Narni_Tchereskov); крыло и рули неподвижны
  w_mk82: { src: new URL('./own/mk82.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // Mk 82: своя модель (Blender, own/mk82.glb)
  // ── ещё оружие (2026-10-08)
  w_jassm: { src: new URL('./own/jassm.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0 /* сложенный киль несимметричен: без этого корпус сдвигался на 0,107 м от осей паспорта */, tex: () => 1024, nTex: () => 1024, pickMesh: /./, own: true , groups: (c) => (/(^|\/)wing1/.test(c.path) ? 'wing1' : /(^|\/)wing2/.test(c.path) ? 'wing2' : /(^|\/)fin/.test(c.path) ? 'fin' : 'body') }, // AGM-158 JASSM: своя модель (Blender, own/jassm.glb)
  w_agm88: { src: new URL('./own/agm88.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // AGM-88 HARM: своя модель (Blender, own/agm88.glb)
  w_agm65b: { src: new URL('./own/agm65b.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // AGM-65B Maverick: своя модель (Blender, own/agm65b.glb)
  w_mald: { src: new URL('./own/mald.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => (/(^|\/)wing1/.test(c.path) ? 'wing1' : /(^|\/)wing2/.test(c.path) ? 'wing2' : 'body') }, // ADM-160 MALD: своя модель (Blender, own/mald.glb)
  w_decoy_e: { src: new URL('./own/decoy_e.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true , groups: (c) => (/(^|\/)wing1/.test(c.path) ? 'wing1' : /(^|\/)wing2/.test(c.path) ? 'wing2' : 'body') }, // Ложная цель (имитатор): своя модель (Blender, own/decoy_e.glb)
  w_pod: { src: new URL('./own/w_pod.glb', import.meta.url).pathname, scale: 1, nose: '-z', own: true, tex: () => 2048, nTex: () => 2048, pickMesh: /./, axisX: 0, axisZ: 0, centerY: 0 }, // прицельный контейнер запада AN/AAQ-28 LITENING: своя модель (Свои/LITENING, pod-builder, 2026-11-24; прежняя - Vlad.Mojaev); оси паспорта, без упрощения
  w_pod_e: { src: new URL('./own/w_pod_e.glb', import.meta.url).pathname, scale: 1, nose: '-z', own: true, tex: () => 2048, nTex: () => 2048, pickMesh: /./, axisX: 0, axisZ: 0, centerY: 0 }, // прицельный контейнер востока Т220: своя модель (Свои/Т220, 2026-11-24)
  w_gbu39: { src: new URL('./own/gbu39.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(wing[12]s?)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // GBU-39/B SDB: своя модель (Blender, own/gbu39.glb); крылья и подкосы - свои части (integrate-own стирает groups - вернуть после подмены)
  w_gbu31: { src: new URL('./own/gbu31.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // GBU-31 JDAM: своя модель (Blender, own/gbu31.glb)
  // трубы ПЗРК — перекрашены по фото настоящих и с запечённым затенением (Свои/ПЗРК_трубы/paint.py, исходники авторов те же, CC BY):
  // Stinger развёрнут (nose '-x'): у настоящего ложа с прицелом спереди, раструб сзади; коробка прицела перенесена на левую сторону трубы
  // ПЗРК (Mark 2026-11-24): свои пусковые, ракеты и стрелок (s300-builder; Свои/ПЗРК <название>, Свои/Стрелок ПЗРК/<ключ>). Стрелок - тело
  // MakeHuman (CC0) + своё снаряжение, ткани ambientCG (CC0); у каждого ПЗРК свой файл: turret - тело на башне, th0…5 - головы, ca0…5 - руки
  // по позам угла места 0…75° через 15° (оси качающейся части - hinge = cp из оси.json). Второго номера и ящика больше нет. Труба - начало
  // на середине оси, нос −Z; крышки торцов (cap_f, cap_r) в игре не нужны: снимают перед пуском / разрушаются при пуске
  ...Object.fromEntries(Object.entries({ igla: [0.106, 1.5057, 0.1213], iglas: [0.106, 1.5057, 0.1213], verba: [0.106, 1.5057, 0.1213], strela2: [0.106, 1.5057, 0.1213], stinger: [0.106, 1.5052, 0.1213], redeye: [0.106, 1.5027, 0.1213] }).flatMap(([k, cp]) => [
    ['crew_' + k, { src: new URL(`./own/manpads/crew_${k}.glb`, import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 1024, pickMesh: /./,
      axisX: 0, ground: 0, axisZ: 0, tpFix: [0, 0, 0], hinge: cp, pack0: 0, groups: (c) => { const m = /(^|\/)(body|turret|th\d+|ca\d+)(\.\d+)?(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }],
    ['mp_' + k, { src: new URL(`./own/manpads/mp_${k}.glb`, import.meta.url).pathname, scale: 1, nose: '-z', own: true, axisX: 0, axisZ: 0, centerY: 0, tex: () => 1024, nTex: () => 512, pickMesh: /^(?!.*cap_)/ }],
    ['msl_' + k, { src: new URL(`./own/manpads/msl_${k}.glb`, import.meta.url).pathname, scale: 1, nose: '-z', own: true, tex: () => 512, nTex: () => 512, pickMesh: /./ }],
  ])),
  // ракеты «воздух–воздух» для «Симулятора Летки» (на пилонах самолётов и в полёте вместо процедурных)
  aam_r73: { src: `${DL}/russian_weapon_pack.glb`, scale: 1, nose: '+x', tex: () => 512, pickMesh: /ru_r-73/ }, // Р-73
  aam_r77: { src: `${DL}/russian_weapon_pack.glb`, scale: 1, nose: '+x', tex: () => 512, pickMesh: /ru_r-77\// }, // Р-77 (не Р-77М)
  aam_r27: { src: `${DL}/russian_weapon_pack.glb`, scale: 1, nose: '+x', tex: () => 512, pickMesh: /ru_r-27r/ }, // Р-27Р (и для Т/ЭР)
  aam_r33: { src: `${DL}/russian_weapon_pack.glb`, scale: 1, nose: '+x', tex: () => 512, pickMesh: /ru_r-33/ }, // Р-33
  aam_aim9: { src: `${DL}/300_followers_-_free_aircraft_missile_set.glb`, scale: 1, nose: '-x', tex: () => 256, pickMesh: /AIM-9 Sidewinder/ }, // AIM-9 (B/L/X, Р-3С)
  aam_aim54: { src: `${DL}/300_followers_-_free_aircraft_missile_set.glb`, scale: 1, nose: '-x', tex: () => 256, pickMesh: /AIM-54 Phoenix/ }, // AIM-54
  // ── машины (generic passenger car pack — 10 штук на круглом подиуме): каждая — своим куском, повёрнута вдоль оси, нос в −Z
  c_compact: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [-5.8, -0.5, 3.9, -2.5, 3, 7.5], axes: (x, y, z) => [x * 0.8084 - z * -0.5886, y, x * -0.5886 + z * 0.8084] },
  c_coupe: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [-8.5, -0.5, 0.4, -3.7, 3, 3.5], axes: (x, y, z) => [x * 0.3045 - z * -0.9525, y, x * -0.9525 + z * 0.3045] },
  c_hatch: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [-5.8, -0.5, -7.6, -2.1, 3, -3.3], axes: (x, y, z) => [x * -0.8097 - z * -0.5868, y, x * -0.5868 + z * -0.8097] },
  c_van: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [-8.9, -0.5, -3.8, -3.7, 3, -0.4], axes: (x, y, z) => [x * -0.3162 - z * -0.9487, y, x * -0.9487 + z * -0.3162] },
  c_offroad: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [3.8, -0.5, 0.3, 8.4, 3, 3.6], axes: (x, y, z) => [x * 0.3045 - z * 0.9525, y, x * 0.9525 + z * 0.3045] },
  c_pickup: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [-1.3, -0.5, -9.4, 1.3, 3, -3.6], axes: (x, y, z) => [x * -1.0000 - z * 0.0000, y, x * 0.0000 + z * -1.0000] },
  c_sedan: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [-1.3, -0.5, 4.2, 1.3, 3, 9.2], axes: (x, y, z) => [x * 1.0000 - z * 0.0000, y, x * 0.0000 + z * 1.0000] },
  c_sport: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [2.1, -0.5, -7.7, 6.0, 3, -3.3], axes: (x, y, z) => [x * -0.8052 - z * 0.5929, y, x * 0.5929 + z * -0.8052] },
  c_suv: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [3.3, -0.5, -3.7, 8.5, 3, -0.2], axes: (x, y, z) => [x * -0.3138 - z * 0.9495, y, x * 0.9495 + z * -0.3138] },
  c_wagon: { src: `${DL}/generic_passenger_car_pack.glb`, scale: 1, unit: true, tex: () => 256, pick: [1.8, -0.5, 2.8, 5.8, 3, 7.5], axes: (x, y, z) => [x * 0.8047 - z * 0.5937, y, x * 0.5937 + z * 0.8047] },
  c_police: { src: `${DL}/low_poly_car.glb`, scale: 1, nose: '-x', unit: true, tex: () => 512, pickMesh: /./ }, // полицейская
  // ── Gripen, F-22, F-35A (2026-10-12): нос в −Z, метры; без своих ракет, шасси и открытых створок
  e_gripen: { src: new URL('./own/gripen.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // JAS 39 Gripen C: своя модель (Blender, own/gripen-build, 2026-11-12)
  e_gripen_av: { src: new URL('./own/gripen_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('gripen') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_gripen_gear: { src: new URL('./own/gripen_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Gripen для ангара
  e_gripen_gear_av: { src: new URL('./own/gripen_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_gripen_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_gripen_gear_av.anim.json)
  e_f22: { src: new URL('./own/f22.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_(?:cf|ca|s)_[lr]|arm_s_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // F-22A: своя модель (own/f22-build); створки и рычаги - свои части (bay.js)
  e_f22_av: { src: new URL('./own/f22_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_(?:cf|ca|s)_[lr]|arm_s_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('f22') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_f22_gear: { src: new URL('./own/f22_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки F-22A для ангара: метки центра не удалять
  e_f22_gear_av: { src: new URL('./own/f22_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_f22_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_f22_gear_av.anim.json)
  e_f35: { src: new URL('./own/f35.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_(?:in|out)_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // створки отсеков - свои части (models.js META.bay, bay.js)
  e_f35_av: { src: new URL('./own/f35_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_(?:in|out)_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('f35') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
 // // F-35A: своя модель (Blender, own/f35-build)
  e_f35_gear: { src: new URL('./own/f35_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки F-35A для ангара: две метки по 1 мм дают тот же центр, что у самолёта, не удалять
  e_f35_gear_av: { src: new URL('./own/f35_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_f35_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_f35_gear_av.anim.json)
  e_mig21: { src: `${DL}/mig-21_chibi.glb`, scale: 0.07, rulesIn: 'game', tex: () => 512, opaque: /mig21/, // «чиби»: стоял на подставке с креном ~10° — выравниваем
    axes: (x, y, z) => { const c = Math.cos(-0.174), s = Math.sin(-0.174); return [-x * c - y * s, -x * s + y * c, -z]; },
    groups: (c) => (c.size[2] > 14 || c.mat !== 2 ? null : c.ctr[1] < 0.98 && Math.max(...c.size) < 4.9 ? null : LS(c)) }, // длина 14,5 м // подставка, шасси и бак
  e_mig31: { src: new URL('./own/e_mig31.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // МиГ-31БМ: своя модель (Свои/МиГ-31БМ, hawk21-builder, 2026-11-24; прежняя - mamont nikita); створки ниш door_* - свои части (gearHide)
  e_mig31_av: { src: new URL('./own/e_mig31_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('e_mig31') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_mig31_gear: { src: new URL('./own/e_mig31_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего МиГ-31БМ для ангара
  e_mig31_gear_av: { src: new URL('./own/e_mig31_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_mig31_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_mig31_gear_av.anim.json)
  e_su57: { src: new URL('./own/e_su57.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr]|baydoor_b[fr]_[lr]|pylon_[io]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Су-57: своя модель (Свои/Су-57 своя, hawk21-builder, 2026-11-24; прежняя - andertan); створки ниш door_* (gearHide), створки отсеков baydoor_*, съёмные пилоны pylon_* - свои части
  e_su57_av: { src: new URL('./own/e_su57_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr]|baydoor_b[fr]_[lr]|pylon_[io]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('e_su57') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_su57_gear: { src: new URL('./own/e_su57_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Су-57 для ангара
  e_su57_gear_av: { src: new URL('./own/e_su57_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_su57_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_su57_gear_av.anim.json)
  e_tu22m3: { src: new URL('./own/tu22m3.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr]|door_[nm]_[lr]|wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Ту-22М3: своя модель (Свои/Ту-22М3, 2026-11-15); створки отсека bay_*, створки ниш door_* (gearHide), консоли wing_* со своими детьми (sweep)
  e_tu22m3_av: { src: new URL('./own/tu22m3_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr]|door_[nm]_[lr]|wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('tu22m3') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_tu22m3_gear: { src: new URL('./own/tu22m3_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Ту-22М3 для ангара (метки по 1 мм - тот же центр)
  e_tu22m3_gear_av: { src: new URL('./own/tu22m3_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_tu22m3_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_tu22m3_gear_av.anim.json)
  // ── «Воздушное превосходство»: свой самолёт у каждой подвески (2026-10-12)
  e_su24: { src: new URL('./own/su24.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { if (/(^|\/)pyl_w_[lr](\/|\||$)/.test(c.path)) return null; const m = /(^|\/)(door_[nm]_[lr]|wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Су-24М: своя модель (Blender, own/su24-build, 2026-11-13); окраска ВКС, консоли в файле сложены 69° (вперёд - sweep в models.js), створки - свои части (gearHide); поворотные пилоны консолей pyl_w_* сняты: точками не служат, а при раскладке консоли встали бы поперёк потока
  e_su24_av: { src: new URL('./own/su24_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { if (/(^|\/)pyl_w_[lr](\/|\||$)/.test(c.path)) return null; const m = /(^|\/)(door_[nm]_[lr]|wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('su24') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_su24_gear: { src: new URL('./own/su24_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Су-24М для ангара (метки по 1 мм - тот же центр)
  e_su24_gear_av: { src: new URL('./own/su24_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_su24_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_su24_gear_av.anim.json)
  // ── новые самолёты 2026-10-19 (manilov.ap, CC BY; как прежний Су-24 — лежат повёрнутыми в XZ: fwd — нос по оси симметрии, tools: sym.js) ──
  e_tornado: { src: `${DL}/tornado.glb`, scale: 16.72 / 16.5, fwd: [-0.7339, 0.6793], rulesIn: 'game', tex: () => 512, centerX: true, /* ливрея автора — как есть (Mark 2026-10-19) */ // ось — x 4,16: без баков и контейнеров под крылом (пилоны — оставить)
    groups: (c) => (Math.abs(c.ctr[0] - 4.16) > 2.5 && c.ctr[1] < 1.9 ? null : 'body') },
  e_f111: { src: new URL('./own/f111.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => (/(^|\/)brake(\/|\||$)/.test(c.path) ? 'brake' : 'body') }, // F-111F: своя модель (Blender, own/f111-build, 2026-11-12); крыло в файле на 26° (подвеска на поворотных пилонах), люлька «Пэйв Тэк» выпущена; щиток brake - своя часть (в ангаре со стойками открыт на 35°, META.ground)
  e_f111_av: { src: new URL('./own/f111_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => (/(^|\/)brake(\/|\||$)/.test(c.path) ? 'brake' : 'body'), groups: surfGroups('f111') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_f111_gear: { src: new URL('./own/f111_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки и створки ниш своего F-111F для ангара (метки по 1 мм - тот же центр)
  e_f111_gear_av: { src: new URL('./own/f111_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_f111_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_f111_gear_av.anim.json)
  e_mig23: { src: new URL('./own/mig23.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr]|ventral)(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // МиГ-23БН: своя модель (Blender, own/mig23-build, 2026-11-13); крылья разложены 16°, бака снизу нет (Mark); створки и гребень - свои части (в ангаре со стойками их прячет gearHide)
  e_mig23_av: { src: new URL('./own/mig23_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr]|ventral)(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('mig23') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_mig23_gear: { src: new URL('./own/mig23_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего МиГ-23БН для ангара (метки по 1 мм - тот же центр)
  e_mig23_gear_av: { src: new URL('./own/mig23_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_mig23_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_mig23_gear_av.anim.json)
  e_mig27: { src: new URL('./own/mig27.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr]|ventral)(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // МиГ-27К: своя модель (Свои/МиГ-27К, ревизия 2 с коротким носом, 2026-11-13), створки и гребень - свои части (gearHide)
  e_mig27_av: { src: new URL('./own/mig27_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr]|ventral)(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('mig27') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_mig27_gear: { src: new URL('./own/mig27_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего МиГ-27К для ангара (метки по 1 мм - тот же центр)
  e_mig27_gear_av: { src: new URL('./own/mig27_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_mig27_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_mig27_gear_av.anim.json)
  e_tu22m2: { src: new URL('./own/tu22m2.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr]|door_[nm]_[lr]|wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Ту-22М2: своя модель (Свои/Ту-22М2, 2026-11-14); створки отсека bay_*, створки ниш door_* (gearHide), консоли wing_* со своими детьми (sweep)
  e_tu22m2_av: { src: new URL('./own/tu22m2_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr]|door_[nm]_[lr]|wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('tu22m2') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_tu22m2_gear: { src: new URL('./own/tu22m2_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Ту-22М2 для ангара (метки по 1 мм - тот же центр)
  e_tu22m2_gear_av: { src: new URL('./own/tu22m2_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_tu22m2_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_tu22m2_gear_av.anim.json)
  e_a10: { src: new URL('./own/a10.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(stow_m_[lr]|gun)(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // A-10A: своя модель (Blender, own/a10-build, 2026-11-12); колёса в обтекателях stow_m_* - свои части (в ангаре со стойками скрыты, META.gearHide), блок стволов gun - своя часть
  e_a10_av: { src: new URL('./own/a10_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(stow_m_[lr]|gun)(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('a10') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_a10_gear: { src: new URL('./own/a10_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего A-10A для ангара (метки по 1 мм - тот же центр)
  e_a10_gear_av: { src: new URL('./own/a10_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_a10_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_a10_gear_av.anim.json)
  e_f15e: { src: new URL('./own/f15e.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // F-15E: своя модель (Blender, own/f15e-build), первый свой самолёт; карта блеска: R затенение, G шероховатость, B металл
  e_f15e_av: { src: new URL('./own/f15e_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('f15e') }, // «Авиа бой» (2026-12-01): самолёт с нишами шасси - только самолёт игрока; рули и механизация - отдельные части (ПАСПОРТ_рули.json)
  e_f15e_gear: { src: new URL('./own/f15e_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки F-15E для ангара: две метки по 1 мм дают тот же центр, что у самолёта, не удалять
  e_f15e_gear_av: { src: new URL('./own/f15e_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_f15e_gear_av') }, // «Авиа бой» (2026-12-01): стойки и створки с клипом уборки (models/e_f15e_gear_av.anim.json)
  // ── третья партия 2026-10-19 (manilov.ap, CC BY): fwd — по оси симметрии (sym.js; у F-117 и B-2 нет киля-подсказки — нос проверен по виду сбоку); без упрощения;
  // шасси и подвески автора — долой (strip): x оси, низ фюзеляжа и крыла — по LS=1 --groups и видам --views ──
  e_mig21n: { src: new URL('./own/mig21.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // МиГ-21бис: своя модель (Blender, own/mig21-build, 2026-11-12); трёхцветный камуфляж, бака под фюзеляжем нет (Mark); оранжевая и серебристая окраски - в Свои/МиГ-21бис/окраски для магазина
  e_mig21n_av: { src: new URL('./own/mig21_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('mig21') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_mig21n_gear: { src: new URL('./own/mig21_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего МиГ-21бис для ангара (метки по 1 мм - тот же центр)
  e_mig21n_gear_av: { src: new URL('./own/mig21_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_mig21n_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_mig21n_gear_av.anim.json)
  e_mig25: { src: new URL('./own/mig25.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // МиГ-25БМ: своя модель (Свои/МиГ-25БМ, 2026-11-14), створки ниш door_* - для gearHide
  e_mig25_av: { src: new URL('./own/mig25_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('mig25') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_mig25_gear: { src: new URL('./own/mig25_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки для ангара (метки по 1 мм - тот же центр)
  e_mig25_gear_av: { src: new URL('./own/mig25_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_mig25_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_mig25_gear_av.anim.json)
  e_su7b: { src: new URL('./own/su7.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Су-7БМК: своя модель (Blender, own/su7-build, 2026-11-13); оливковая, баков нет (Mark), 6 точек; металлическая окраска - в Свои/Су-7БМК/окраски/silver
  e_su7b_av: { src: new URL('./own/su7_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('su7') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_su7b_gear: { src: new URL('./own/su7_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Су-7БМК для ангара (метки по 1 мм - тот же центр)
  e_su7b_gear_av: { src: new URL('./own/su7_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_su7b_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_su7b_gear_av.anim.json)
  e_tu16: { src: `${DL}/tu16.glb`, scale: 0.94283, fwd: [-0.9304, -0.3665], rulesIn: 'game', tex: () => 512, centerX: true, groups: LS },
  e_f100: { src: new URL('./own/f100.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // F-100D: своя модель (Blender, own/f100-build, 2026-11-10)
  e_f100_av: { src: new URL('./own/f100_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('f100') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_f100_gear: { src: new URL('./own/f100_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки F-100D для ангара: две метки по 1 мм не удалять
  e_f100_gear_av: { src: new URL('./own/f100_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_f100_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_f100_gear_av.anim.json)
  e_f5: { src: new URL('./own/f5.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // F-5E Tiger II: своя модель (Blender, own/f5-build, 2026-11-12); подфюзеляжного бака нет (Mark)
  e_f5_av: { src: new URL('./own/f5_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('f5') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_f5_gear: { src: new URL('./own/f5_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего F-5E для ангара
  e_f5_gear_av: { src: new URL('./own/f5_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_f5_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_f5_gear_av.anim.json)
  e_f117: { src: new URL('./own/f117.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // F-117A: своя модель (own/f117-build); створки - свои части (bay.js)
  e_f117_av: { src: new URL('./own/f117_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('f117') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_f117_gear: { src: new URL('./own/f117_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки F-117A для ангара: метки центра не удалять
  e_f117_gear_av: { src: new URL('./own/f117_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_f117_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_f117_gear_av.anim.json)
  e_jaguar: { src: `${DL}/jaguar.glb`, scale: 1.03125, fwd: [-0.8090, 0.5878], rulesIn: 'game', tex: () => 512, centerX: true, groups: (c) => ((c.ctr[1] < 1.6 || c.ctr[1] - c.size[1] / 2 < 1.45) && Math.max(...c.size) < 1.4 && c.ctr[2] < 2.2 ? null : LS(c)) /* подфюзеляжные кили (z 3) — оставить */ },
  e_buccaneer: { src: `${DL}/buccaneer.glb`, scale: 0.99897, fwd: [-0.7320, 0.6813], rulesIn: 'game', tex: () => 512, centerX: true, groups: strip(-0.14, -1.15, 1.0, -1.0, 2.0) },
  e_harrier: { src: `${DL}/harrier.glb`, scale: 1.01656, fwd: [-0.7400, 0.6726], rulesIn: 'game', tex: () => 512, centerX: true, groups: strip(0, 1.3, 1.3, 1.6, 3.5) /* баки под крылом и стойки на концах крыла (обтекатели — оставить) */ },
  e_mirage: { src: new URL('./own/mirage2000d.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Mirage 2000D: своя модель (Blender, own/mirage2000d-build)
  e_mirage_av: { src: new URL('./own/mirage2000d_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('mirage2000d') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_mirage_gear: { src: new URL('./own/mirage2000d_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки Mirage 2000D для ангара: две метки по 1 мм дают тот же центр, что у самолёта, не удалять
  e_mirage_gear_av: { src: new URL('./own/mirage2000d_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_mirage_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_mirage_gear_av.anim.json)
  e_rafale: { src: new URL('./own/rafale.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, credit: 'из неё - часть носа корпуса; остальная модель своя', orig: { title: 'Dassault Rafale', author: 'CloudHub', source: 'https://sketchfab.com/3d-models/dassault-rafale-fce1a5076caf4710917c14624b4d7d22', license: 'CC-BY-4.0' } }, // Rafale C: своя модель (Blender, own/rafale-build, 2026-11-09); перёд корпуса - из «Dassault Rafale» CloudHub (CC BY 4.0, титры credits.js вручную)
  e_rafale_av: { src: new URL('./own/rafale_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, credit: 'из неё - часть носа корпуса; остальная модель своя', orig: { title: 'Dassault Rafale', author: 'CloudHub', source: 'https://sketchfab.com/3d-models/dassault-rafale-fce1a5076caf4710917c14624b4d7d22', license: 'CC-BY-4.0' }, groups: surfGroups('rafale') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_rafale_gear: { src: new URL('./own/rafale_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки Rafale для ангара: две метки по 1 мм не удалять
  e_rafale_gear_av: { src: new URL('./own/rafale_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_rafale_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_rafale_gear_av.anim.json)
  e_b2: { src: new URL('./own/b2.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr]_[io])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // B-2A: своя модель (Blender, own/b2-build, 2026-11-10); створки отсеков - свои части (bay.js)
  e_b2_av: { src: new URL('./own/b2_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr]_[io])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('b2') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_b2_gear: { src: new URL('./own/b2_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки B-2A для ангара: две метки по 1 мм не удалять
  e_b2_gear_av: { src: new URL('./own/b2_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_b2_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_b2_gear_av.anim.json)
  // ── четвёртая партия 2026-10-19 (CC BY; без упрощения): manilov.ap — fwd по оси симметрии (sym.js), остальные — по осям автора ──
  e_yak38: { src: new URL('./own/yak38.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Як-38М: своя модель (Свои/Як-38М, 2026-11-14), створки ниш door_* - для gearHide
  e_yak38_av: { src: new URL('./own/yak38_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(door_[nm]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('yak38') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_yak38_gear: { src: new URL('./own/yak38_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки для ангара (метки по 1 мм - тот же центр)
  e_yak38_gear_av: { src: new URL('./own/yak38_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_yak38_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_yak38_gear_av.anim.json)
  e_il28: { src: new URL('./own/il28.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Ил-28: своя модель (Blender, own/il28-build, 2026-11-13); металл, створки отсека bay_l/bay_r
  e_il28_av: { src: new URL('./own/il28_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('il28') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_il28_gear: { src: new URL('./own/il28_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Ил-28 для ангара (метки по 1 мм - тот же центр)
  e_il28_gear_av: { src: new URL('./own/il28_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_il28_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_il28_gear_av.anim.json)
  e_tu22: { src: new URL('./own/tu22.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Ту-22: своя модель (Blender, own/tu22-build, 2026-11-13); старый алюминий, створки отсека bay_l/bay_r
  e_tu22_av: { src: new URL('./own/tu22_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('tu22') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_tu22_gear: { src: new URL('./own/tu22_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Ту-22 для ангара (метки по 1 мм - тот же центр)
  e_tu22_gear_av: { src: new URL('./own/tu22_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_tu22_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_tu22_gear_av.anim.json)
  e_tu95: { src: new URL('./own/tu95.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(prop[0-3]_[01]|rudder|elev_[lr]|ail[12]_[lr]|flap[123]_[lr]|bay_[lr]|drum|turret|hatch_[fr]|door_n_[lr]|door_m_[lr][io])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Ту-95МС: своя модель (Свои/Ту-95МС, ревизия 2, 2026-11-15); винты prop* (крутит игра), рули и закрылки, створки отсека bay_*, барабан drum, турель turret (пушки и триммеры - дочерние), люки hatch_*, створки ниш door_* (gearHide)
  e_tu95_av: { src: new URL('./own/tu95_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(prop[0-3]_[01]|rudder|elev_[lr]|ail[12]_[lr]|flap[123]_[lr]|bay_[lr]|drum|turret|hatch_[fr]|door_n_[lr]|door_m_[lr][io])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('tu95') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_tu95_gear: { src: new URL('./own/tu95_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Ту-95МС для ангара (метки по 1 мм - тот же центр)
  e_tu95_gear_av: { src: new URL('./own/tu95_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_tu95_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_tu95_gear_av.anim.json)
  e_hunter: { src: new URL('./own/hunter.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Hunter FGA.9: своя модель (Blender, own/hunter-build, 2026-11-09)
  e_hunter_av: { src: new URL('./own/hunter_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('hunter') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_hunter_gear: { src: new URL('./own/hunter_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки Hunter для ангара: две метки по 1 мм не удалять
  e_hunter_gear_av: { src: new URL('./own/hunter_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_hunter_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_hunter_gear_av.anim.json)
  // ── пятая партия 2026-10-21 (CC BY 4.0): manilov.ap — Vulcan, Draken, Viggen (fwd по оси симметрии: симметрия облака вершин, нос — у конца с зондом, хвост — у киля);
  // United4192 — бомба 1000 lb. Без упрощения, текстуры 1024; шасси и подвески автора — долой
  e_vulcan: { src: new URL('./own/vulcan.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr])(_ribs)?(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Vulcan B.2: своя модель (Blender, own/vulcan-build, 2026-11-10); створки отсека с рёбрами - свои части (bay.js)
  e_vulcan_av: { src: new URL('./own/vulcan_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr])(_ribs)?(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('vulcan') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_vulcan_gear: { src: new URL('./own/vulcan_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки и створки ниш Vulcan для ангара: две метки по 1 мм не удалять
  e_vulcan_gear_av: { src: new URL('./own/vulcan_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_vulcan_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_vulcan_gear_av.anim.json)
  e_draken: { src: new URL('./own/draken.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, centerY: 0.54 /* центр по высоте - как с баками (паспорт: сдвиг 0,54), иначе точки и стойки съедут */, groups: (c) => (/(^|\/)tank_[lr](\/|\||$)/.test(c.path) ? null : 'body') }, // Saab 35 Draken (J 35F): своя модель (Blender, own/draken-build, 2026-11-12), натуральный металл; подфюзеляжные баки с пилонами убраны (Mark 2026-11-12: «можно же снять баки под низом в игре?»)
  e_draken_av: { src: new URL('./own/draken_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, centerY: 0.54 /* центр по высоте - как с баками (паспорт: сдвиг 0,54), иначе точки и стойки съедут */, groups: (c) => (/(^|\/)tank_[lr](\/|\||$)/.test(c.path) ? null : 'body'), groups: surfGroups('draken') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_draken_gear: { src: new URL('./own/draken_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Draken для ангара
  e_draken_gear_av: { src: new URL('./own/draken_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_draken_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_draken_gear_av.anim.json)
  e_viggen: { src: new URL('./own/viggen.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Saab Viggen: своя модель (Blender, own/viggen-build)
  e_viggen_av: { src: new URL('./own/viggen_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('viggen') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_viggen_gear: { src: new URL('./own/viggen_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки Viggen для ангара: две метки по 1 мм дают тот же центр, что у самолёта, не удалять
  e_viggen_gear_av: { src: new URL('./own/viggen_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_viggen_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_viggen_gear_av.anim.json)
  // собственные модели (Blender, Mark и Claude 2026-10-21) — исходники в tools/airdef-models/own (.blend и .glb), нос в −Z, метры
  w_nar_hydra: { src: new URL('./own/hydra70.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 256, nTex: () => 256, pickMesh: /./, own: true }, // НАР Hydra 70 в полёте: Mk 66 + M151, 1,45 м, Ø 70 мм
  w_kh29t: { src: new URL('./own/kh29t.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // Х-29Т: своя модель (Blender, own/kh29t.glb)
  w_nar_s8: { src: new URL('./own/s8.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 256, nTex: () => 256, pickMesh: /./, own: true }, // НАР С-8КОМ в полёте: своя модель (Blender по чертежу и фото Wikimedia S-8_KOM_80_mm_rocket.jpg), 1,57 м, Ø 80 / 82 мм, 6 лопастей раскрыты, размах 384 мм
  w_kh59mk2: { src: new URL('./own/kh59mk2.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = c.path.match(/(^|\/)(wing|fin\d)(\/|$)/); return m ? m[2] : 'body'; } }, // Х-59МК2: своя модель (Blender, own/kh59mk2.glb)
  w_aargm: { src: new URL('./own/aargm.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // AARGM-ER: своя модель (Blender, own/aargm.glb)
  w_agm45: { src: new URL('./own/agm45.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // AGM-45 Shrike: своя модель (Blender, own/agm45.glb)
  w_kh28: { src: new URL('./own/kh28.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 1024, pickMesh: /./, own: true }, // Х-28: своя модель (Blender, own/kh28.glb)
  w_kab500s: { src: new URL('./own/kab500s.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 1024, pickMesh: /./, own: true }, // КАБ-500С: своя модель (Blender, own/kab500s.glb)
  w_kab500kr: { src: new URL('./own/kab500kr.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // КАБ-500Кр: своя модель (Blender, own/kab500kr.glb)
  w_kab500l: { src: new URL('./own/kab500l.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // КАБ-500Л: своя модель (Blender, own/kab500l.glb)
  w_lance: { src: new URL('./own/msl_lance.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // MGM-52 Lance (ракета): своя модель (Blender, own/msl_lance.glb)
  w_arrw: { src: new URL('./own/arrw.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // ARRW (AGM-183A): своя модель (Blender, own/arrw.glb)
  // PrSM: модель сборщика 4,24 м (по фото), настоящая — 3,96 м (×0,935); толще настоящей (0,50 против 0,43 м) — исправит сборщик во второй ревизии
  w_prsm: { src: new URL('./own/prsm.glb', import.meta.url).pathname, scale: 0.935, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // PrSM: своя модель (Blender, own/prsm.glb)
  w_kh55: { src: new URL('./own/kh55.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // Х-55: своя модель (Blender, own/kh55.glb)
  w_ecm_e: { src: new URL('./own/sorbtsiya.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // Станция помех «Сорбция»: своя модель (Blender, own/sorbtsiya.glb)
  w_ecm_w: { src: new URL('./own/alq131.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // Станция помех AN/ALQ-131: своя модель (Blender, own/alq131.glb); пока только значок
  w_bomb1000: { src: new URL('./own/bomb1000.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => (/(^|\/)vane_nose/.test(c.path) ? 'vane' : /(^|\/)vane_tail/.test(c.path) ? 'vane2' : 'body') }, // AN-M65A1: своя модель (Blender, own/bomb1000.glb); крыльчатки взрывателей — части vane / vane2 (крутит игра после сброса; integrate-own пишет запись без groups — вернуть)
  // ── шестая партия 2026-10-21 (CC BY 4.0, Восток): andertan — Су-33, manilov.ap — М-4, МиГ-17 и Т-4, Tom Zimmermann — МиГ-19; без упрощения, текстуры 1024 ──
  e_su33: { src: new URL('./own/su33.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Су-33: своя модель (Свои/Су-33, hawk21-builder, 2026-11-18; прежняя - andertan); консоли разложены, стойки - только в файле стоек
  e_su33_av: { src: new URL('./own/su33_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('su33') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_su33_gear: { src: new URL('./own/su33_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Су-33 для ангара (метки по 1 мм - тот же центр)
  e_su33_gear_av: { src: new URL('./own/su33_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_su33_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_su33_gear_av.anim.json)
  e_m4: { src: `${DL}/65059c25184c48c5b6a1b9ac27d34db6.glb`, scale: 0.95, fwd: [-0.7009, 0.7133], rulesIn: 'game', tex: () => 1024, centerX: true, // ось — x 1,32 (с масштабом): без шасси (тележки, стойки, створки ниш — по оси; стойки и колёса на концах крыла; обтекатели концов — оставить)
    groups: (c) => { const d = Math.abs(c.ctr[0] - 1.32), m = Math.max(...c.size); return m < 2.5 && ((d < 1.3 && c.ctr[1] < -0.65 && c.ctr[2] > -9 && c.ctr[2] < 11) || (d > 20 && c.ctr[1] < -1.6)) || (d < 1.3 && c.ctr[1] < -1.5 && m < 6 && Math.abs(c.ctr[2]) > 6 && Math.abs(c.ctr[2]) < 12) ? null : LS(c); },
    addBoxes: [{ c: [0, -5.04, 7.6], s: [1.8, 0.1, 5.1] }, { c: [0, -5.04, -8.9], s: [1.8, 0.1, 4.8] }].map((b) => ({ ...b, paint: 'well' })) /* ниши шасси в брюхе (чёрные провалы) закрыты заглушками */, colors: { '#well$': [0.5, 0.53, 0.48] } },
  e_mig19: { src: `${DL}/mikoyan-gurevich_mig-19.glb`, scale: 0.4514, nose: '-z', rulesIn: 'game', tex: () => 1024, centerX: true, dropMat: /^aams$/, groups: LS },
  e_mig17: { src: `${DL}/mig17.glb`, scale: 1.01, fwd: [-0.7314, 0.6820], rulesIn: 'game', tex: () => 1024, centerX: true, dropMat: /^cmj/, // МиГ-17 — manilov.ap; пилот (cmj*) долой; ось — x −1,0: без шасси (материалы 4, 5, 24–26: стойки, колёса, створки) и подкрыльевых баков (20–22; пушки в носу — оставить)
    groups: (c) => ([4, 5, 24, 25, 26].includes(c.mat) || ([20, 21, 22].includes(c.mat) && Math.abs(c.ctr[0] + 1.0) > 1.4) ? null : LS(c)),
    addBoxes: [{ c: [1.5, -0.88, -1.9], s: [1.4, 0.08, 1.0], mirror: true, paint: 'well' }] /* ниши основных стоек в крыле (после шасси — чёрные провалы): заглушки в цвет низа крыла */, colors: { '#well$': [0.42, 0.45, 0.42] } },
  e_mig29k: { src: new URL('./own/e_mig29k.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // МиГ-29К: своя модель (Свои/МиГ-29К, hawk21-builder, 2026-11-23; прежняя - KoreanNavy); складывание консолей - в паспорте, в игре не подключено
  e_mig29k_av: { src: new URL('./own/e_mig29k_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('e_mig29k') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_mig29k_gear: { src: new URL('./own/e_mig29k_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего МиГ-29К для ангара
  e_mig29k_gear_av: { src: new URL('./own/e_mig29k_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_mig29k_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_mig29k_gear_av.anim.json)
  e_t4: { src: new URL('./own/t4.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(nose|bay_[lr]|door_[nm]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Т-4 «Сотка»: своя модель (Свои/Т-4, 2026-11-14); нос с кабиной nose (в ангаре опущен), створки отсека bay_*, створки ниш door_* (gearHide)
  e_t4_av: { src: new URL('./own/t4_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(nose|bay_[lr]|door_[nm]_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('t4') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_t4_gear: { src: new URL('./own/t4_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своей Т-4 для ангара (метки по 1 мм - тот же центр)
  e_t4_gear_av: { src: new URL('./own/t4_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_t4_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_t4_gear_av.anim.json)
  e_su27: { src: new URL('./own/su27.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Су-27СМ: своя модель (Свои/Су-27СМ, hawk21-builder, 2026-11-19; прежняя - andertan)
  e_su27_av: { src: new URL('./own/su27_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('su27') }, // «Авиа бой» (2026-12-01): самолёт с нишами шасси - только самолёт игрока; рули и механизация - отдельные части (ПАСПОРТ_рули.json)
  e_su27_gear: { src: new URL('./own/su27_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Су-27СМ для ангара
  e_su27_gear_av: { src: new URL('./own/su27_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_su27_gear_av') }, // «Авиа бой» (2026-12-01): стойки и створки с клипом уборки (models/e_su27_gear_av.anim.json)
  e_su35: { src: new URL('./own/su35.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Су-35С: своя модель (Свои/Су-35С, hawk21-builder, 2026-11-20; прежняя - andertan)
  e_su35_av: { src: new URL('./own/su35_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('su35') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_su35_gear: { src: new URL('./own/su35_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Су-35С для ангара
  e_su35_gear_av: { src: new URL('./own/su35_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_su35_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_su35_gear_av.anim.json)
  e_etendard: { src: new URL('./own/etendard.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Super Étendard: своя модель (Blender, own/etendard-build)
  e_etendard_av: { src: new URL('./own/etendard_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('etendard') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_etendard_gear: { src: new URL('./own/etendard_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки Super Étendard для ангара: две метки по 1 мм дают тот же центр, что у самолёта, не удалять
  e_etendard_gear_av: { src: new URL('./own/etendard_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_etendard_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_etendard_gear_av.anim.json)
  e_mirage_f1: { src: new URL('./own/mirage_f1.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Mirage F1: своя модель (Blender, own/mirage_f1-build, 2026-11-09)
  e_mirage_f1_av: { src: new URL('./own/mirage_f1_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('mirage_f1') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_mirage_f1_gear: { src: new URL('./own/mirage_f1_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки Mirage F1 для ангара
  e_mirage_f1_gear_av: { src: new URL('./own/mirage_f1_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_mirage_f1_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_mirage_f1_gear_av.anim.json)
  e_f18c: { src: new URL('./own/f18c.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // F/A-18C: своя модель (Blender, own/f18c-build)
  e_f18c_av: { src: new URL('./own/f18c_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('f18c') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_f18c_gear: { src: new URL('./own/f18c_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки F/A-18C для ангара: две метки по 1 мм дают тот же центр, что у самолёта, не удалять
  e_f18c_gear_av: { src: new URL('./own/f18c_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_f18c_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_f18c_gear_av.anim.json)
  e_su24_old: { src: `${DL}/russian_su-24.glb`, scale: 0.0543, nose: '-z', rulesIn: 'game', tex: () => 512, // (42manako — не использовать: из мода BF2)
    groups: (c) => (c.ctr[1] < -0.4 && Math.abs(c.ctr[0]) < 2.2 && Math.max(...c.size) < 1.9 && !(c.size[2] > 1.5 && c.size[1] < 0.3) && ((c.ctr[2] > 1.6 && c.ctr[2] < 4.7) || (c.ctr[2] > -5.7 && c.ctr[2] < -3.2)) ? null : LS(c)) }, // шасси и створки (пилоны под фюзеляжем — оставить)
  e_su25: { src: new URL('./own/su25.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Су-25: своя модель (Свои/Су-25, 2026-11-13; пиксель без флагов и кокард - Mark), без шасси - стойки отдельным файлом
  e_su25_av: { src: new URL('./own/su25_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('su25') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_su25_gear: { src: new URL('./own/su25_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки и открытые створки своего Су-25 для ангара
  e_su25_gear_av: { src: new URL('./own/su25_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_su25_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_su25_gear_av.anim.json)
  e_su34: { src: new URL('./own/su34.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Су-34: своя модель (Свои/Су-34, 2026-11-15); стойки и створки ниш - только в файле стоек (в самолёте их нет)
  e_su34_av: { src: new URL('./own/su34_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('su34') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_su34_gear: { src: new URL('./own/su34_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Су-34 для ангара (метки по 1 мм - тот же центр)
  e_su34_gear_av: { src: new URL('./own/su34_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_su34_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_su34_gear_av.anim.json)
  e_su17: { src: new URL('./own/su17.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Су-17М4: своя модель (Blender, own/su17-build, 2026-11-13); серая, консоли в файле сложены 63° (вперёд - sweep в models.js)
  e_su17_av: { src: new URL('./own/su17_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('su17') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_su17_gear: { src: new URL('./own/su17_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Су-17М4 для ангара (метки по 1 мм - тот же центр)
  e_su17_gear_av: { src: new URL('./own/su17_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_su17_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_su17_gear_av.anim.json)
  e_f4: { src: new URL('./own/f4.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // F-4 Phantom II: своя модель (Blender, own/f4-build, 2026-11-10)
  e_f4_av: { src: new URL('./own/f4_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('f4') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_f4_gear: { src: new URL('./own/f4_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки F-4 для ангара: две метки по 1 мм не удалять
  e_f4_gear_av: { src: new URL('./own/f4_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_f4_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_f4_gear_av.anim.json)
  // ── «Мульти-волна» (2026-10-13): крылатые ракеты, дроны, носители, пусковые оперативно-тактических ракет
  w_tomahawk: { src: new URL('./own/tlam.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0 /* начало как в файле: оси из паспорта */, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(wing\d|fin\d|intake)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // BGM-109 Tomahawk: своя модель (Blender, own/tlam.glb); крыло, рули и заборник - свои части (integrate-own стирает groups - вернуть)
  // Х-101 — HappyBattleSheep, Thingiverse (CC BY): STL в мм, Z вверх; stl2glb.js → Downloads/stl-glb/kh101.glb
  // GBU-10 — PhilCiborowski, Thingiverse (CC BY; 1/72, мм): снизу «пенёк» для печати — долой
  w_gbu10: { src: new URL('./own/gbu10.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // GBU-10 Paveway: своя модель (Blender, own/gbu10.glb)
  // станция помех ELTA 8222 — Original_linny, Thingiverse (CC BY; 1/48, мм): и для запада, и пока вместо «Сорбции» (Mark 2026-10-19)
  w_kh101: { src: new URL('./own/kh101.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => (/(^|\/)wing1/.test(c.path) ? 'wing1' : /(^|\/)wing2/.test(c.path) ? 'wing2' : 'body') }, // Х-101: своя модель (Blender, own/kh101.glb)
  w_kh555: { src: new URL('./own/kh555.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // Х-555: своя модель (Blender, own/kh555.glb)
  w_kalibr: { src: new URL('./own/w_kalibr.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // 3М14 «Калибр»: своя модель (Blender, own/w_kalibr.glb)
  w_agm86: { src: new URL('./own/agm86.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, axisX: 0, axisZ: 0, centerY: 0 /* начало как в файле: оси шарниров из паспорта */, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(wing_[lr]|fin|stab_[lr]|intake)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // AGM-86 ALCM: своя модель (Blender, own/agm86.glb)
  w_storm: { src: new URL('./own/storm.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0 /* начало как в файле: оси из паспорта */, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(wing_[lr]|intake)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Storm Shadow / SCALP EG: своя модель (Свои/Storm Shadow своя, s300-builder, 2026-11-23; прежняя - Viktor_); крылья и крышка заборника - свои части
  d_shahed: { src: new URL('./own/d_shahed.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => (/(^|\/)prop(\/|$)/.test(c.path) ? 'prop' : 'body') }, // Дрон ударный (восток): своя модель (Blender, own/d_shahed.glb)
  d_uav: { src: new URL('./own/d_uav.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => (/(^|\/)prop(\/|$)/.test(c.path) ? 'prop' : 'body') }, // Дрон ударный LUCAS (запад): своя модель (Blender, own/d_uav.glb)
  e_tu160: { src: new URL('./own/tu160.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay[12]_[lr]|drum[12]|wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // Ту-160: своя модель (Свои/Ту-160, 2026-11-20; прежняя - KOG_THORNS); створки двух отсеков, барабаны МКУ, консоли - отдельными частями
  e_tu160_av: { src: new URL('./own/tu160_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay[12]_[lr]|drum[12]|wing_[lr])(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('tu160') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_tu160_gear: { src: new URL('./own/tu160_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего Ту-160 для ангара
  e_tu160_gear_av: { src: new URL('./own/tu160_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_tu160_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_tu160_gear_av.anim.json)
  e_b1b: { src: new URL('./own/b1b.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay[123]_[lr]|wing_[lr])(_ribs)?(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // B-1B: своя модель (Blender, own/b1b-build, 2026-11-12); створки трёх отсеков и консоли крыла с механизацией - свои части (bay.js, стреловидность - META.pivots / sweep)
  e_b1b_av: { src: new URL('./own/b1b_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay[123]_[lr]|wing_[lr])(_ribs)?(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('b1b') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_b1b_gear: { src: new URL('./own/b1b_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки и створки ниш своего B-1B для ангара (метки по 1 мм - тот же центр)
  e_b1b_gear_av: { src: new URL('./own/b1b_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_b1b_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_b1b_gear_av.anim.json)
  e_b52: { src: new URL('./own/b52.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr]|wing_[lr])(_ribs)?(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } }, // B-52H: своя модель (Blender, own/b52-build, 2026-11-12); створки отсека и крылья (опускаются на опоры в ангаре - META.pivots / ground)
  e_b52_av: { src: new URL('./own/b52_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: (c) => { const m = /(^|\/)(bay_[lr]|wing_[lr])(_ribs)?(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; }, groups: surfGroups('b52') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_b52_gear: { src: new URL('./own/b52_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки и створки ниш своего B-52H для ангара
  e_b52_gear_av: { src: new URL('./own/b52_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_b52_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_b52_gear_av.anim.json)
  e_typhoon: { src: new URL('./own/typhoon.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // Eurofighter Typhoon: своя модель (Blender, own/typhoon-build)
  e_typhoon_av: { src: new URL('./own/typhoon_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('typhoon') }, // «Авиа бой»: самолёт игрока с нишами шасси и рулями
  e_typhoon_gear: { src: new URL('./own/typhoon_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки Typhoon для ангара: две метки по 1 мм дают тот же центр, что у самолёта, не удалять
  e_typhoon_gear_av: { src: new URL('./own/typhoon_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('e_typhoon_gear_av') }, // «Авиа бой»: стойки и створки с клипом уборки (models/e_typhoon_gear_av.anim.json)
  w_slam: { src: new URL('./own/slam.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0 /* начало как в файле: оси из паспорта */, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // AGM-84E SLAM: своя модель (Свои/AGM-84E SLAM, s300-builder, 2026-11-23; прежняя - Harpoon FeriseCAT); крыло и рули неподвижны
  w_jsow: { src: new URL('./own/jsow.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0 /* начало как в файле: оси шарниров из паспорта */, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(wing_r|wing_l)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // AGM-154 JSOW: своя модель (Blender, own/jsow.glb)
  w_jsow_old: { src: `${DL}/300_followers_-_free_aircraft_missile_set.glb`, scale: 1, nose: '-x', tex: () => 256, pickMesh: /AGM-154 JSOW/, groups: (c) => (c.size[1] < 0.05 && c.ctr[1] > 2.9 ? (c.ctr[2] > 0 ? 'wingA' : 'wingB') : 'body') }, // AGM-154 JSOW — 4,1 м; крылья в модели сложены — раскрываются после сброса
  // «Кинжал» (до 2026-10-25 — ракета 9М723 с пусковой «Искандера», dofash_76, перекрашенная в светло-серый)
  w_kinzhal: { src: new URL('./own/kinzhal.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // Х-47М2 «Кинжал»: своя модель (Blender, own/kinzhal.glb)
  // ложная цель «Искандера» — отделяемая головная часть той же ракеты (обычного цвета ракеты, без перекраски)
  w_tbmdec: { src: new URL('./own/tbmdec_own.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // ложная цель «Искандера» - головная часть своей 9М723 (Свои/Искандер-М, 2026-11-18)
  // 9П78 «Искандер» — dofash_76 (CC BY 4.0; прежняя — 42manako, перезалив 3D Warehouse): 13,0 м (у автора 6,64 ед.), нос машины — к −Z; на поднятой направляющей одна ракета
  // (у автора), вторая — её копия рядом (на настоящей 9П78 их две; пуск — по одной, tbm и tbm2 прячутся по очереди); ракета выходит из закрытого кузова
  // 9П78-1 «Искандер-М» - своя модель (сборщик: Свои/Искандер-М, ревизия 1, 2026-11-18) в боевом положении: стрелы подняты, крышки открыты, опоры на
  // грунте; ракеты 9М723 (tbm - правая, уходит первой; tbm2) - отдельные части, пуск из центра вдоль оси (sim/combined.js RAIL). Метры, нос −Z, 13,0 м
  // 9П78-1 «Искандер-К» - своя модель (сборщик: Свои/Искандер-К, ревизия 1, 2026-11-18): та же машина, что l_iskander, на стрелах - два контейнера 3М14
  // (tpk_r, tpk_l) вертикально, крышки откинуты; ракета выходит из верхнего торца [±0.58, 9.49, 7.072] (sim/combined.js RAIL.l_iskander_k). Метры, нос −Z
  l_iskander_k: { src: new URL('./own/l_iskander_k.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./ },
  l_iskander: { src: new URL('./own/l_iskander.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    groups: (c) => (/(^|\/)tbm2(\/|$)/.test(c.path) ? 'tbm2' : /(^|\/)tbm(\/|$)/.test(c.path) ? 'tbm' : 'body') },
  // M752 (пусковая MGM-52 Lance) — своя модель (сборщик: Свои/M752, ревизия 2, 2026-10-25; ракета — w_lance, Свои/MGM-52). Походное положение; подвижные части —
  // свои группы (ось петли задаёт игра, sim/combined.js POD.l_lance): pod — стрела с сёдлами (erect_*), rampA — задняя плита-трап (ramp_in, ramp_hw), rampB — наружная
  // плита (ramp_out, сложена на rampA). Ракету на стрелу ставит игра (main.js, копия w_lance). Метры, нос −Z, 6,5 м, 40 тыс. треугольников
  l_lance: { src: new URL('./own/l_lance.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    groups: (c) => (/(^|\/)erect_/.test(c.path) ? 'pod' : /(^|\/)ramp_out/.test(c.path) ? 'rampB' : /(^|\/)ramp_/.test(c.path) ? 'rampA' : 'body') },
  // 9П129 «Точка-У» — своя модель (сборщик: Свои/Точка-У, ракета 9М79 — Свои/9М79, пакет — Свои/Точка-У_пакет; 2026-10-24) вместо 42manako («Not my model»):
  // в игре — боевое положение, кадр клипа «Raise» пакета (Свои/Точка-У_игра/combat_export.py): створки открыты, люлька и ракета вертикально, лепестки раскрыты.
  // Метры, нос −Z, 10,9 м, 68 тыс. треугольников; ракета (tbm_*) — часть tbm: стоит до пуска, при пуске прячется, летит её копия (evPart), 6,95 м — как у сборщика
  l_tochka: { src: `${DL}/Свои/Точка-У_игра/tochka_combat.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    groups: (c) => (/(^|\/)tbm_/.test(c.path) ? 'tbm' : 'body') },
  // 9П117 с ракетой Р-17 («Скад») - своя (сборщик, Свои/Р-17 Скад, 2026-12-08) вместо AlexDang: боевое положение (стрела 90°, стол на грунте, опоры выдвинуты),
  // 13,35 м; ракета - узел tbm (начало - срез сопла): стоит до пуска, при пуске прячется, летит её копия
  l_scud: { src: `${DL}/Свои/Р-17 Скад/l_scud.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    groups: (c) => (/(^|\/)tbm(\/|$)/.test(c.path) ? 'tbm' : 'body') },
  // M142 HIMARS - своя модель (сборщик himars-builder: Свои/HIMARS, 2026-11-10; ракета - w_atacms, Свои/ATACMS). Походное положение. Подвижные части - свои группы
  // (оси задаёт игра, sim/combined.js POD.l_himars и main.js): turn - поворотная платформа, turnCl / turnCr - корпуса цилиндров подъёма; pod - качающаяся клетка со стрелой,
  // podRl / podRr - штоки, podA - контейнер ATACMS (одна труба), podG - контейнер на шесть труб, podLA, podLG0…podLG5 - крышки труб (передняя и задняя вместе: при пуске прячутся)
  l_himars: { src: new URL('./own/l_himars.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    groups: (c) => { const p = c.path, E = '(\\/|\\||$)', m = (re) => new RegExp('(^|\\/)' + re + E).exec(p); let q;
      if ((q = m('lid_[fr](A|G\\d)'))) return 'podL' + q[2]; if (m('pod_atacms')) return 'podA'; if (m('pod_gmlrs')) return 'podG';
      if ((q = m('cyl_rod_([lr])'))) return 'podR' + q[2]; if ((q = m('cyl_body_([lr])'))) return 'turnC' + q[2]; if (m('pod')) return Math.abs(c.ctr[1] - 1.92) < 0.03 && Math.abs(c.ctr[2] + 0.91) < 0.03 && c.size[1] < 0.2 && c.size[2] < 0.2 ? 'podG' /* средняя перекладина дульной рамы (с торцевыми накладками; координаты исходника): стоит между рядами шести труб, а трубу ATACMS пересекает - показывается только с шестиствольным контейнером (Mark 2026-11-11) */ : 'pod'; if (m('turn')) return 'turn'; return 'body'; } },
  // ATACMS - своя модель (Свои/ATACMS, 2026-11-10): начало как в файле (середина длины на оси), рули fin1…fin4 - свои части: в трубе сложены, после пуска раскрываются (models.js META.w_atacms.hinge)
  w_atacms: { src: new URL('./own/atacms.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(fin\d)(\/|\||$)/.exec(c.path); return m ? m[2] : 'body'; } },
  // ── карта «Летки»: ЛЭП, ветряк, порт, маяк, поезда; танкеры (2026-10-11)
  // пролёт моста — VectorMan: квадратный настил ~7,5 м (асфальт, тротуары, перила, балка) и опора — отдельной частью pier
  // (в игре её тянут до дна); модель повёрнута на 45° — fwd по перилам
  br_seg: { src: `${DL}/modular_road_bridge.glb`, scale: 0.0024, fwd: [1, -1], rulesIn: 'game', tex: () => 512, groups: (c) => (c.mat === 1 && c.max[1] < 4.6 && c.size[1] > 2 ? 'pier' : c.mat === 1 && c.max[1] < 5.6 ? 'cap' : c.mat === 4 ? (c.ctr[0] < 0 ? 'railL' : 'railR') : LS(c)) }, // cap — ригель опоры (только там, где колонны); перила — по сторонам (у широкого моста внутренние долой)
  br_truss: { src: `${DL}/mcclintic_marshall_products_co._tender_b.glb`, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 256, perTri: true, groups: (c) => (Math.abs(c.ctr[2]) > (c.ctr[1] < 0 ? 128 : 123) || c.size[2] > 40 ? null : 'body') }, // ферменный мост — statelibrarynsw: только ферма с концевыми опорами (|z| ≤ 122 м), подходы долой
  m_pylon: { src: `${DL}/high_voltage_transmission_line_tower_tileable.glb`, scale: 3.2, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: (c) => (c.size[2] > 20 || c.ctr[2] < -60 ? null : 'body') }, // только опора: провода (крепления — 3 фазы x −7 / 0 / +7, y 23,1) рисует игра, изоляторы соседней опоры — долой // опора с пролётом проводов (стыкуются через 144 м)
  m_wind: { src: `${DL}/wind_turbine_demo.glb`, scale: 18, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: (c) => (c.ctr[2] < 0.3 ? 'rotor' : 'body') }, // ротор — своя группа (крутится) // ветряк ~100 м
  m_ship: { src: `${DL}/low_poly_cargo_ship.glb`, scale: 150 / 4200, nose: '+z', rulesIn: 'game', unit: true, tex: () => 1024, groups: () => 'body' }, // сухогруз 150 м
  m_cont: { src: `${DL}/sea_container_-_low_poly.glb`, scale: 6.06 / 2.83, nose: '-z', rulesIn: 'game', unit: true, tex: () => 256, target: 400, groups: () => 'body' }, // 20-футовый контейнер (для палуб и порта)
  m_crane: { src: `${DL}/port_crane_sokol.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, target: 9000, groups: (c) => (c.mat === 2 ? null : 'body') }, // портальный кран «Сокол» (без площадки)
  m_light: { src: `${DL}/lighthouse-2.glb`, scale: 0.75, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // маяк ~42 м
  m_loco: { src: `${DL}/train__locomotive_low-poly_locomotive.glb`, scale: 1, nose: '+z', rulesIn: 'game', unit: true, tex: () => 256, target: 6000, groups: () => 'body' }, // тепловоз
  m_loco2: { src: `${DL}/train__locomotive_sd40-2.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 256, target: 6000, groups: () => 'body' }, // тепловоз SD40-2
  t_il78: { src: `${DL}/il78.glb`, scale: 1, nose: '-z', rulesIn: 'game', glass: /^Sphere01/, tex: () => 1024, target: 14000, groups: (c) => (Math.abs(c.ctr[0]) < 6 && c.max[1] < -1 && Math.max(...c.size) < 3 ? null : 'body') }, // без шасси // Ил-78 — танкер «Летки» (восток)
  t_kc10: { src: `${DL}/mcdonnell_douglas_kc-10_extender.glb`, scale: 55.35 / 226.4, nose: '-x', rulesIn: 'game', tex: () => 512, target: 40000, perTri: true, groups: (c) => (c.ctr[1] < 2.8 && Math.abs(c.ctr[0] - 4.5) < 7 ? null : 'body') }, // KC-10 — Spark_Customs (CC BY), без шасси (по треугольникам: колёса срослись с сеткой; ось у автора — x 4,5); западный танкер про запас (KC-135 из MS Flight Simulator — удалён)
  // ── ракеты «воздух–воздух» из новых наборов (2026-10-11)
  aam_aim7: { src: `${DL}/us_weapon_pack.glb`, scale: 1, nose: '-z', tex: () => 256, pickMesh: /us_aim-7\// }, // AIM-7 (E и M)
  aam_aim9x: { src: `${DL}/us_weapon_pack.glb`, scale: 1, nose: '-z', tex: () => 256, pickMesh: /us_aim-9x/ }, // AIM-9X
  aam_r60: { src: `${DL}/simple_gameready_weapons_for_fighter_jet_games.glb`, scale: 2.09 / 4.53, nose: '+z', tex: () => 256, pickMesh: /R-60_6/ }, // Р-60М (в наборе ×2,2)
  // Aster 30 для SAMP/T — по модели IRIS-T (Raptor9): увеличена до 4,9 м; голубые и сиреневые детали — в серые тона Aster
  // Aster 30 - своя ракета (сборщик С-300, Свои/SAMP-T/Aster30, 2026-11-18) вместо IRIS-T Raptor9: 4,9 м, нос −Z, начало посередине длины; летит одним куском
  msl_aster: { src: `${DL}/Свои/SAMP-T/Aster30/msl_aster.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./ },
  aam_iris: { src: `${DL}/low_poly_german_iris-t_aam.glb`, scale: 2.936 / 924.74, nose: '-x', tex: () => 256, pickMesh: /./ }, // IRIS-T
  aam_mica: { src: `${DL}/low_poly_missiles_and_torpedos.glb`, scale: 1, nose: '+z', tex: () => 256, pickMesh: /VL MICA/ }, // MICA (EM и IR — один корпус)
  msl_aim120: { src: `${DL}/boeing_fa-18ef_super_hornet.glb`, scale: 1, nose: '+x', tex: () => 256, pick: [-6, -0.5, 4.5, -1, -0.02, 4.9] }, // AIM-120 с F/A-18 — для NASAMS
  msl_amraam: { src: new URL('./own/msl_aim120.glb', import.meta.url).pathname, scale: 1, nose: '-z', own: true, tex: () => 512, nTex: () => 512, pickMesh: /./ }, // AIM-120A — своя (сборщик, Свои/AIM-120, 2026-10-24): 3,863 м, Ø 0,188, ракета NASAMS. Своё имя: msl_aim120 (вырезка из F/A-18) грузит «Летка» (games/drone/glb.js) — её не трогаем
  w_gbu12: { src: new URL('./own/gbu12.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 512, nTex: () => 512, pickMesh: /./, own: true }, // GBU-12 Paveway II: своя модель (Blender, own/gbu12.glb)
  mig29: { src: new URL('./own/mig29.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // МиГ-29СМТ: своя модель (Свои/МиГ-29, 2026-11-20; прежняя - Uxman)
  mig29_av: { src: new URL('./own/mig29_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: surfGroups('mig29') }, // «Авиа бой» (2026-12-01): самолёт с нишами шасси - только самолёт игрока; рули и механизация - отдельные части (ПАСПОРТ_рули.json)
  mig29_gear: { src: new URL('./own/mig29_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true }, // стойки своего МиГ-29 для ангара
  mig29_gear_av: { src: new URL('./own/mig29_gear_av.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 2048, nTex: () => 2048, pickMesh: /./, own: true, centerX: true, groups: gearGroups('mig29_gear_av') }, // «Авиа бой» (2026-12-01): стойки и створки с клипом уборки (models/mig29_gear_av.anim.json)
  // правила частей — в осях игры (без центровки): along/across — положение центра части вдоль и поперёк оси пакета
  // «Тор-М1» — своя БМ 9А331, ревизия 2 (сборщик С-300, Свои/Тор-М1, 2026-11-03; Mark: «модель Тор-М1 (ревизия 2) готова»), натуральный размер
  // (корпус 7,6 м; ревизия 1 — 8,86 м — Свои/Тор-М1/rev1 и own/tor.glb). Устроена как «Тор-М2» (torm2Part): стакан radar и антенна radar_fold → rfold,
  // dish_track → dish, lid0…7 → крышки в порядке пуска (TORM1_LIDS: левый и правый модуль по очереди — как слоты launchers.js), шторки sh0/sh1.
  // Атласы H / T — цвет 2048 / нормали 1024, R — вдвое меньше; дальняя — tor_lo сборщика (66 тыс.)
  tor: { src: `${DL}/Свои/Тор-М1/tor.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'T1_R' ? 1024 : 2048),
    nTex: (m) => (m.name === 'T1_R' ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, tpFix: [0, 1.95, 0.25], groups: (c) => torm2Part(c, true, TORM1_LIDS) },
  msl_tor: { src: new URL('./own/msl_tor.glb', import.meta.url).pathname, scale: 1, nose: '-z', own: true, tex: () => 512, nTex: () => 512, pickMesh: /./ }, // ракета 9М331 — своя (сборщик, Свои/9М331), корпус 2,9 м
  // «Тор-М2» — своя БМ 9А331М (сборщик, Свои/Тор-М2, 2026-11-03; Mark: «модель Тор-М2 готова»), натуральный размер (корпус 7,6 м). Оси сборщика без
  // центровки; части — torm2Part: turret/* — башня (ось tp (0; 1,95; 0,5)), radar — стакан антенны обнаружения (крутится), radar_fold → rfold —
  // сама антенна: в файле сложена, поднимается на −96° вокруг X на шарнире 0,22 м над осью стакана (main.js radarFold); dish_track → dish —
  // антенна сопровождения (tdish); lid0…15 — крышки 16 ячеек (петля по переднему краю, launchers.js TORM2.lids); shutter0/1 → sh0/sh1 —
  // броне-шторки окон кабины (в бою открыты — main.js). Дальняя — torm2_lo сборщика (60 тыс.): антенна сопровождения и крышки — в башне
  torm2: { src: `${DL}/Свои/Тор-М2/torm2.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'TM_R' ? 1024 : 2048),
    nTex: (m) => (m.name === 'TM_R' ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, tpFix: [0, 1.95, 0.5], groups: (c) => torm2Part(c, true) },
  // ракета 9М338К — своя (сборщик, Свои/9М338К): 2,85 м, Ø 0,175, нос −Z; рули раскрыты (в ячейке не видна)
  msl_torm2: { src: `${DL}/Свои/9М338К/msl_torm2.glb`, scale: 1, nose: '-z', own: true, tex: () => 512, pickMesh: /./ },
  // «Панцирь-С1» - своя модель, ревизия 2 (сборщик builder-buk, Свои/Панцирь-С1, ПАСПОРТ.json, 2026-12-08; Mark: «тунгуска и панцирь готовы»; раньше - SanderWolf).
  // В файле поход (башня 0 - пакеты назад, антенна обнаружения сложена над кабиной, опоры подняты); pose ставит боевое: башня 180° (пакеты и пушки вперёд),
  // антенна поднята на 78°, опоры вниз на 0,34 м. Части - pantsirPart: PS_pack_* - cradle (цапфы (±1,17; 3,56; 1,9) после разворота), PS_gun_* - cradle2
  // (цапфы (±0,77; 3,56; 1,2)), стволы PS_brl_* - bru (откат), PS_trk - dish (РЛС сопровождения), PS_srch_spin - radar (крутится), остальное башни - turret
  pantsir: { src: `${DL}/Свои/Панцирь-С1/pantsir.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 3.56, 1.9], tpFix: [0, 2.76, 1.55], pack0: 0, groups: (c) => pantsirPart(c, true),
    pose: { PS_turn: { r: ['y', 180] }, PS_srch_fold: { r: ['x', 78] }, PS_jack_FL: { t: [0, -0.34, 0] }, PS_jack_FR: { t: [0, -0.34, 0] }, PS_jack_RL: { t: [0, -0.34, 0] }, PS_jack_RR: { t: [0, -0.34, 0] } } },
  // С-300 и С-400 — своя пусковая 5П85 на МАЗ-543 (сборщик, Свои/С-300, 2026-10-28; Mark: «с-300 готова», «и для с-400 используй всё то же самое»)
  // вместо скана Chenzoss. Метры, нос −Z, земля y = 0, оси сборщика без центровки (axisX / axisZ / ground 0 — числа ПАСПОРТ.json те же, что в игре);
  // части — по именам узлов (s300Part): body_* — шасси, кабины, кузов; pack_* — пакет на шарнире PACK_PIVOT (0; 1,264; 5,694): в модели лежит
  // (угол места 0, устья вперёд), игра поднимает его на 90° (u.lel); lid_c<ряд><столбец> → lid0…3 (c11, c12, c21, c22) — крышки, в осях пакета;
  // jack_0…3 → jack0…3 — штоки домкратов; cyl_barrel / cyl_rod1 / cyl_rod2 → cyl0…2 — гидроцилиндр подъёма (main.js erectView). Контейнеры полые:
  // ракеты 9М83 — своя модель msl_9m83. Дальняя копия — s300_lo.glb сборщика (без протектора, ступиц, рамы: 61 тыс.), крышки в пакете
  s300: { src: `${DL}/Свои/С-300/s300.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 1.264, 5.694], tpFix: [0, 1.264, 5.694], pack0: 0, tube: [0.8, 1.1], groups: (c) => s300Part(c, true),
    alpha: { '^S3_glassF$': 0.85, '^S3_lensF$': 0.9 } }, // стёкла кабин и фар — стекло с бликом, как у С-400 (Mark 2026-11-02; в файле сборщика непрозрачные — в игре были чёрные)
  // объект «РЛС на вершине» (w_radar зимой, a_radar осенью) — своя сцена сборщика (Свои/РЛС на вершине, 2026-10-28): оси игры (x — восток,
  // −z — север, y = 0 — площадка), начало — центр объекта; части — узлы b_<постройка> (целая) и b_<постройка>_ruin (разрушенная, на том же
  // месте), deco_site / deco_props — неразрушаемое (props — только вблизи); пустышки place:* — без мешей (места — city.js SITES)
  site_radar: { src: `${DL}/Свои/РЛС на вершине/radar_site.glb`, scale: 1, nose: '-z', rulesIn: 'game', own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, axisZ: 0, centerY: 0, groups: (c) => c.path.split('/').pop().replace(/\.\d+$/, '') },
  // объект «Вертолётная площадка „Ведьмина поляна“» (a_heli, осень) — своя сцена сборщика (Свои/Вертолётная площадка, 2026-10-28), устроена как site_radar;
  // плиты стоянок — свой материал tile_pads (бесшовная текстура, повтор 6 м); deco_site / deco_camp — только вблизи
  site_heli: { src: `${DL}/Свои/Вертолётная площадка/heli_site.glb`, scale: 1, nose: '-z', rulesIn: 'game', own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, axisZ: 0, centerY: 0, groups: (c) => c.path.split('/').pop().replace(/\.\d+$/, '') },
  // объект «Склад боеприпасов» (город, tpp) — своя сцена сборщика (Свои/Склад боеприпасов, 2026-10-28), устроена как site_radar; бесшовные
  // tile_conc (плиты дорог, повтор 4 м) и tile_mesh (рабица, альфа-тест, повтор 1 м) — в своём размере, не растягивать до атласа;
  // в дневном городе плиты выходили белыми — цвет × 0,84; стёкла и вода A_glassF (почти чёрные, в Blender — с отражением) — тёмная вода, не дыра
  site_ammo_city: { src: `${DL}/Свои/Склад боеприпасов/ammo_city.glb`, scale: 1, nose: '-z', rulesIn: 'game', own: true, tex: (m) => ({ tile_conc: 1024, tile_mesh: 512 })[m.name] || 2048,
    colors: { '^tile_conc$': [0.84, 0.84, 0.82], '^A_glassF$': [0.08, 0.1, 0.11] },
    nTex: () => 1024, pickMesh: /./, axisX: 0, axisZ: 0, centerY: 0, groups: (c) => c.path.split('/').pop().replace(/\.\d+$/, '') },
  // ракета 9М83 — своя (сборщик, Свои/9М83): 6,9 м, Ø 0,672, нос −Z; рули M83_fin0…3 → fin0…3 (в контейнере сложены, раскрываются после выхода — main.js)
  msl_9m83: { src: `${DL}/Свои/9М83/msl_9m83.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    groups: (c) => { const f = c.path.match(/(^|\/)M83_fin(\d)/); return f ? 'fin' + f[2] : 'body'; } },
  // ракета 5В55Р — своя (сборщик, Свои/5В55Р, 2026-11-02): 6,9 м, Ø 0,488, нос −Z; рули V55_fin0…3 → fin0…3, как у 9М83. С-300 (ПС/ПМУ) — 5В55Р
  // по таблице Mark; 9М83 (ракета С-300В) остаётся у С-400
  msl_5v55: { src: `${DL}/Свои/5В55Р/msl_5v55.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    groups: (c) => { const f = c.path.match(/(^|\/)V55_fin(\d)/); return f ? 'fin' + f[2] : 'body'; } },
  // ракета PAC-2 (MIM-104) у Patriot — своя (сборщик, Свои/PAC-2, 2026-11-02): 5,3 м, Ø 0,41, нос −Z; рули P2_fin0…3 → fin0…3 (не складываются:
  // в квадратном канале контейнера крылья и рули «×» уходят в углы), неподвижные крылья P2_wings — в корпусе
  msl_pac2: { src: `${DL}/Свои/PAC-2/msl_pac2.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    groups: (c) => { const f = c.path.match(/(^|\/)P2_fin(\d)/); return f ? 'fin' + f[2] : 'body'; } },
  // «Стрела-1» (9П31 на БРДМ-2) — основной чат по просьбе Mark 2026-10-24 (Свои/Стрела-1: build.py, bake.py, deliver.py): основа — БРДМ-2 zhek
  // (CC BY 4.0, масштаб до 5,75 м, пулемётная башенка снята), пусковая и ракета 9М31 — свои (окраска запечена в атлас 1024, нормали — Bevel).
  // Метры, нос −Z, земля y = 0; части — по первому слову имени объекта: body_*, turret_* (основание, окно оператора, стойка), cradle_* (ось и
  // четыре решётчатых контейнера), missile*_* (ракеты в контейнерах; образец — одна, места остальных — слоты). Ось башни — центр погона на крыше,
  // ось качания — на 1,04 м выше крыши (build.py TRUN); пакет в модели — угол места 0 (pack0). absorb 0 — поперечины контейнеров к ракетам не липнут,
  // instR 0,12 — ракеты в 0,31 м друг от друга, а стабилизаторы соседей — в 0,16 м (при 0,2 соседние ракеты склеивались парами). Титры — автор основы (файл выгружен из Blender, asset.extras в нём нет — orig).
  strela1: { src: `${DL}/Свои/Стрела-1/strela1.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, /* нормали 512: у основы их 4 карты — файл легче на ~3 МБ */
    tpFix: [0, 1.98, 0.308], hinge: [0, 3.02, 0.308], pack0: 0, absorb: 0, instR: 0.12, credit: 'пусковая 9П31 и ракета 9М31 — свои',
    orig: { title: 'BRDM 2 armored reconnaissance vehicle', author: 'zhek', source: 'https://sketchfab.com/3d-models/brdm-2-armored-reconnaissance-vehicle-065dc054914f40fdbfb25ad62d6696b7', license: 'CC-BY-4.0' },
    groups: (c) => (/(^|\/)missile/.test(c.path) ? 'missile' : /(^|\/)cradle/.test(c.path) ? 'cradle' : /(^|\/)turret/.test(c.path) ? 'turret' : 'body') },
  msl_strela1: { src: new URL('./own/msl_strela1.glb', import.meta.url).pathname, scale: 1, nose: '-z', own: true, tex: () => 512, nTex: () => 512, pickMesh: /./ }, // ракета 9М31 — своя, 1,8 м
  // Roland 2 (FlaRakPz на Marder) - свой (сборщик hawk21-builder, Свои/Roland 2, 2026-11-25; Mark: «модель Roland готова»; раньше - low-poly ScurvyWoof): трёхцветка НАТО,
  // сети и ветки запечены. Части - rolandPart: turret_ / tnet_ / sight_ - башня, cradle_ / tube_ - балки с контейнерами на одном валу, lid0 / lid1 - крышки левого и правого
  // контейнера (рвутся при пуске), dish - тарелка сопровождения, radar - антенна обзора. Ракеты в контейнерах (round_*) не видны - не берём
  roland: { src: `${DL}/Свои/Roland 2/roland.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (/^RL_(R|net)$/.test(m.name) ? 1024 : 2048), nTex: (m) => (/^RL_(R|net)$/.test(m.name) ? 512 : 1024), pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.985, 0.9594], tpFix: [0, 1.939, 1.0394], pack0: 0, groups: (c) => rolandPart(c, true) },
  msl_roland: { src: `${DL}/Свои/Roland 2/msl_roland.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./ }, // ракета Roland - своя, 2,4 м, крылья раскрыты
  // 2К22 «Тунгуска» - своя модель, ревизия 2 (сборщик builder-pantsir, Свои/Тунгуска-2К22, ПАСПОРТ.json, 2026-12-08; Mark: «тунгуска и панцирь готовы»; раньше - SIpriv).
  // В файле поход; pose поднимает мачту РЛС обнаружения на 0,4 м. Части - tunguskaPart: TG_pack_* - cradle (цапфы (±1,22; 2,4; 0,4)), TG_gun_* - cradle2
  // (цапфы (±0,8; 2,7; −0,4)), стволы TG_brl_* - bru (откат), TG_trk - dish (РЛС сопровождения), TG_srch_spin - radar (крутится), остальное башни - turret
  tunguska: { src: `${DL}/Свои/Тунгуска-2К22/tunguska.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.4, 0.4], tpFix: [0, 1.86, -0.91], pack0: 0, groups: (c) => tunguskaPart(c, true), pose: { TG_srch_mast: { t: [0, 0.4, 0] } } },
  // ракеты «Тунгуски» и «Панциря» - свои (Свои/9М311, Свои/57Э6, 2026-12-08): ускоритель с переходником (узел M3_boost / E6_boost) - booster,
  // отделяется в полёте; маршевая с рулями и крыльями - missile; начало - середина длины, нос −Z
  msl_9m311: { src: `${DL}/Свои/9М311/msl_9m311.glb`, scale: 1, nose: '-z', own: true, tex: () => 512, nTex: () => 256, pickMesh: /./, groups: (c) => (/(^|\/)M3_boost/.test(c.path) ? 'booster' : 'missile') },
  msl_57e6: { src: `${DL}/Свои/57Э6/msl_57e6.glb`, scale: 1, nose: '-z', own: true, tex: () => 512, nTex: () => 256, pickMesh: /./, groups: (c) => (/(^|\/)E6_boost/.test(c.path) ? 'booster' : 'missile') },
  // SAMP/T — Chenzoss: скан, вся машина — одна сетка; пакет из 8 контейнеров Aster лежит по-походному — делим по треугольникам,
  // в игре он поднимается вертикально (u.lel = 90°) вокруг оси у кормы
  // SAMP/T - своя пусковая на Renault Kerax 8×8 (сборщик С-300, Свои/SAMP-T, ревизия 1, 2026-11-18; Mark: «модель SAMP/T готова») вместо скана Chenzoss.
  // Игровой файл sampt_game.glb - в ПОХОДЕ (Mark: «реализовать… механику выключения и включения радара»): РЛС включили - балки опор
  // разворачиваются, лапы и пятка опускаются, пакет 8 ТПК поднимается до вертикали телескопическим цилиндром, мачта выдвигается (launchers.js
  // SAMPT, main.js erectView). Оси сборщика без центровки (axisX / axisZ / ground 0): числа ПАСПОРТ.json game_erect = оси игры. Части - samptPart.
  // Сетка 74,6 тыс. треугольников без упрощения (правило Mark)
  sampt: { src: `${DL}/Свои/SAMP-T/sampt_game.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.55, 3.8], tpFix: [0, 2.55, 3.8], pack0: 0, groups: (c) => samptPart(c, true) },
  // Skyguard 35 мм (Oerlikon GDF) - своя (сборщик hawk21-builder, Свои/Skyguard 35 мм (Oerlikon GDF), 2026-11-25; Mark: «Модель Skyguard готова»; раньше - lm9241221).
  // Окраска и сети запечены (SG_net - вырез по альфе). Части - skyguardPart: turret_ / tnet_ - башня, cradle_ - люлька, barrel_l / barrel_r - откатные стволы (вблизи)
  skyguard: { src: `${DL}/Свои/Skyguard 35 мм (Oerlikon GDF)/skyguard.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (/^SG_(R|net)$/.test(m.name) ? 1024 : 2048), nTex: (m) => (/^SG_(R|net)$/.test(m.name) ? 512 : 1024), pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 1.36, -0.19], tpFix: [0, 0.66, 0], pack0: 0, groups: (c) => skyguardPart(c, true) },
  // Tracked Rapier — свой (сборщик, Свои/Rapier, 2026-11-03; Mark: «модель Rapier готова»; раньше — stealth86). Части — rapierPart: turret_* — башня пусковой (ось (0; 1,12; 2,3)),
  // radar_drum — барабан РЛС (крутится сам), cradle_* — балки с тарелкой и щитками на валу (0; 1,9; 2,3); маск-сети net_* — вырез по альфе (MASK), прибор наведения tracker — неподвижен
  rapier: { src: `${DL}/Свои/Rapier/rapier.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'RPR_R' || m.name === 'RPR_net' ? 1024 : 2048),
    nTex: (m) => (m.name === 'RPR_R' ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, hinge: [0, 1.9, 2.3], tpFix: [0, 1.12, 2.3], pack0: 0, groups: (c) => rapierPart(c),
    /* окраска сборщика (в среднем #3e3b31) — как есть: с осветлением олива на миниатюре выцветала в бежевый */ },
  // ракета Rapier — своя (Свои/Rapier/msl_rapier.glb): 2,24 м, нос −Z, без текстур (цвета материалов)
  msl_rapier: { src: `${DL}/Свои/Rapier/msl_rapier.glb`, scale: 1, nose: '-z', own: true, tex: () => 512, pickMesh: /./ },
  // ЗИФ-122 «Оса-М» на береговой позиции — KoreanNavy (CC BY 4.0; прежняя модель «Оса-АКМ» Jeyhun1985 — с признаками рипа): двухбалочная корабельная пусковая на тумбе с диском (диск — бетонная площадка-основание),
  // две ракеты 4К33 висят под балками (длина по модели ≈ 2,64 → 3,16 м, как msl.L; масштаб 1,2). Лежит носом в +X, балки подняты на ≈10° (pack0 — угол ракет и балок, 10,2°); ось качания — цапфа (x 0, y 1,815 в единицах автора)
  // 9К33М3 «Оса-АКМ» - своя (сборщик s300-builder, Свои/9К33М3 Оса-АКМ, ПАСПОРТ.json, 2026-11-27; Mark: «обе модели готовы») вместо береговой ЗИФ-122 (KoreanNavy):
  // body_ - шасси БАЗ-5937, turret_ и mast_ - башня (ось (0; 2,04; 0)) с мачтой, radar_ - антенна обнаружения (крутится), trk_ - станция сопровождения (dish, качается
  // по углу места цели), pack_ - два пакета ТПК на шарнире (0; 3,15; 1,3), lid_N - крышки ТПК (lid + номер слота по порядку пуска), ecyl_ / erod_ → cyl0 / cyl1 -
  // гидроцилиндры подъёма (левый и правый на одной высоте - один подъёмник). Ракет в модели нет - 9М33М3 (msl_osa) летит из ТПК
  osa: { src: `${DL}/Свои/9К33М3 Оса-АКМ/osa.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (/_R$/.test(m.name) ? 1024 : 2048), nTex: (m) => (/_R$/.test(m.name) ? 512 : 1024), pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 3.15, 1.3], tpFix: [0, 2.04, 0], pack0: 0, groups: (c) => osaPart(c, true) },
  // ракета 9М33М3 - своя: 3,16 м, Ø 0,21, нос −Z, один двухрежимный двигатель, рули и концы крыльев - отдельными узлами (в игре неподвижны, летит раскрытой)
  msl_osa: { src: `${DL}/Свои/9К33М3 Оса-АКМ/ракета/msl_osa.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./ },
  // PAC-3 — своя пусковая (CONFIG.pac3 ниже, у Patriot); M901 Muhamad Mirza Arrafi (была у Patriot, потом у PAC-3) больше не нужна — 2026-11-02
  // ── комплексы с ракетами на направляющих: ракета модели — образец для слотов и полёта (missile), stage — доля маршевой ступени
  // С-75М3 «Волхов» - своя (сборщик hawk21-builder, Свои/С-75 (СМ-90) + 5Я23, 2026-11-27; Mark: «Модель С-75 готова»; раньше - manyakasia). Метры, нос −Z,
  // земля y = 0; части - s75Part: turret_ / defl_ - платформа с кузовом и газоотражателем (щит в игре неподвижен: ход 3°), cradle_ - балка на шарнире
  // (0; 1,7; 1,75), lift_cyl / lift_mid / lift_rod → cyl0…2 - подъёмник (launchers.js s75.lift). Ракеты в модели нет - своя 5Я23 (msl_s75)
  s75: { src: `${DL}/Свои/С-75 (СМ-90) + 5Я23/s75.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 1.7, 1.75], tpFix: [0, 0.52, 0], pack0: 0, groups: (c) => s75Part(c) },
  // ракета 5Я23 - своя: ускоритель v7_booster - часть booster (отделяется в полёте), остальное - missile; начало - середина ракеты
  msl_s75: { src: `${DL}/Свои/С-75 (СМ-90) + 5Я23/ракета/msl_s75.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, groups: (c) => (/(^|\/)v7_booster/.test(c.path) ? 'booster' : 'missile') },
  // С-125 «Нева-М» - своя (сборщик s300-builder, Свои/С-125 (5П73) + 5В27, 2026-11-27; Mark: «внедряй обе модели»; раньше - teanid). Части - s125Part:
  // base_ - основание, turret_ - поворотная часть, cradle_ - пакет четырёх направляющих на шарнире (0; 0,792; −0,72) (ревизия 2, 2026-11-27: пусковая под ракету 1:1), bal_cyl / bal_rod → cyl0, cyl1 -
  // уравновешивающий цилиндр (launchers.js s125.lift). Ракет в модели нет - своя 5В27 (msl_s125)
  s125: { src: `${DL}/Свои/С-125 (5П73) + 5В27/s125.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 0.792, -0.72], tpFix: [0, 0.432, 0], pack0: 0, groups: (c) => s125Part(c) },
  // ракета 5В27 - своя: ускоритель с переходником v27_boost - booster, маршевая и рули - missile
  msl_s125: { src: `${DL}/Свои/С-125 (5П73) + 5В27/ракета/msl_s125.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, groups: (c) => (/(^|\/)v27_boost/.test(c.path) ? 'booster' : 'missile') },

  // 2П25 «Куб» - своя (сборщик s300-builder, Свои/2К12 Куб (2П25) + 3М9, 2026-11-26; Mark: «куб готов»; раньше - UltraKill). Метры, нос −Z, земля y = 0, оси без
  // центровки; части - kubPart: turret_ - башня (ось tp (0; 1,8256; −0,25)), cradle_ / sector_ - пакет трёх направляющих на шарнире (0; 2,1225; 0,5766),
  // lift_cyl / lift_mid / lift_rod → cyl0…2 - подъёмник (launchers.js kub.lift). Ракет в модели нет - своя 3М9 (msl_kub), игра ставит её в слоты
  kub: { src: `${DL}/Свои/2К12 Куб (2П25) + 3М9/kub.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (/_R$/.test(m.name) ? 1024 : 2048),
    nTex: (m) => (/_R$/.test(m.name) ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.1225, 0.5766], tpFix: [0, 1.8256, -0.25], pack0: 0,
    groups: (c) => kubPart(c) },
  // ракета 3М9 - своя (Свои/2К12 Куб (2П25) + 3М9/ракета): 5,8 м, Ø 0,335, нос −Z, срез сопла z 2,9175; рули отдельными узлами (в игре неподвижны)
  msl_kub: { src: `${DL}/Свои/2К12 Куб (2П25) + 3М9/ракета/msl_kub.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./ },
  // MIM-23 Hawk - своя (Свои/MIM-23 Hawk (M192 + MIM-23B), ПАСПОРТ.json, 2026-11-27) вместо Dominik Biały: body_ и wheel_ - прицеп на опорах, turret_ - поворотная
  // часть (ось (0; 0,96; 0)), cradle_ - три балки на шарнире (0; 2,0; −0,1), lift_cyl / lift_mid / lift_rod → cyl0…2 - подъёмник (launchers.js hawk.lift). Ракет в модели нет -
  // своя MIM-23B (msl_hawk) в слотах
  hawk: { src: `${DL}/Свои/MIM-23 Hawk (M192 + MIM-23B)/hawk.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.0, -0.1], tpFix: [0, 0.96, 0], pack0: 0, groups: (c) => kubPart(c) },
  // ракета MIM-23B - своя: 5,08 м, нос −Z, один двигатель (ступеней нет), рули отдельными узлами (в игре неподвижны)
  msl_hawk: { src: `${DL}/Свои/MIM-23 Hawk (M192 + MIM-23B)/ракета/msl_hawk.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./ },
  m163: { src: new URL('./own/m163.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'VD_R' ? 1024 : 2048), nTex: (m) => (m.name === 'VD_R' ? 512 : 1024), pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.2443, -0.1381], tpFix: [0, 1.8449, 0.2071], pack0: 0, groups: (c) => m163Part(c, true) },
  m163_old: { src: `${DL}/m163_vads.glb`, scale: 0.393, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, hinge: [0, 3.44, -1.29],
    groups: (c) => {
      if (c.min[1] < 2.85 || c.ctr[2] > 0.15 || c.ctr[2] < -3.3) return 'body';
      return c.min[1] > 3.25 && c.ctr[2] < -1.35 ? 'cradle' : 'turret';
    } },
  // ЗСУ-23-4М «Шилка» — своя модель (сборщик s300-builder, Свои/ЗСУ-23-4 Шилка, 2026-11-25; прежняя — voron335): 225 тыс., окраска, ORM и нормали запечены.
  // Две люльки 2А7 на своих цапфах с одним углом: нижняя — cradle (hinge), верхняя — cradle2; тяга clink, пары стволов brl / bru (откат); антенна radar (азимут), зеркало dish
  zsu234: { src: new URL('./own/zsu234.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'SH_R' ? 1024 : 2048), nTex: (m) => (m.name === 'SH_R' ? 512 : 1024), pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 1.7878, -1.094], tpFix: [0, 1.5419, -0.1481], pack0: 0, groups: (c) => zsu234Part(c, true) },
  // «Стрела-10» (9А35 на МТ-ЛБ) — своя (сборщик, Свои/Стрела-10, 2026-11-03; Mark: «модель Стрела-10 готова»; раньше — low-poly ScurvyWoof).
  // Части — strela10Part: turret_* — башня (ось (0; 1,4; 0,3)), cradle_* — пакет на шарнире (0; 2,12; 0,4), lid0…3 — крышки контейнеров (рвутся при пуске)
  strela10: { src: `${DL}/Свои/Стрела-10/strela10.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'S10_R' ? 1024 : 2048),
    nTex: (m) => (m.name === 'S10_R' ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.12, 0.4], tpFix: [0, 1.4, 0.3], pack0: 0, groups: (c) => strela10Part(c, true),
    texVf: (src) => (src % 2 ? 'eq=gamma=1.8' : null) /* Mark: «миниатюра очень черная — надо естественного цвета»: окраска сборщика в среднем #262621, на фото ref_01 тот же борт ≈ #666f73 — цвет (картинки 1, 3, 5) светлее, нормали (0, 2, 4) как есть */ },
  // AN/TWQ-1 Avenger — свой (сборщик, Свои/Avenger, 2026-11-03; Mark: «модель Avenger готова»; раньше — KillCaptureDestroy). Части — strela10Part (те же имена):
  // turret_main — башня (ось (0; 0,95; 1,3)), cradle_* — оба пакета с пулемётом и датчиками на одном валу (0; 2,3; 1,61), lid0…7 — красные крышки труб (рвутся при пуске)
  avenger: { src: `${DL}/Свои/Avenger/avenger.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'AVG_R' ? 1024 : 2048),
    nTex: (m) => (m.name === 'AVG_R' ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.2992, 1.6081], tpFix: [0, 0.9521, 1.2991], pack0: 0, groups: (c) => strela10Part(c, true),
    texVf: (src) => (src % 2 ? 'eq=gamma=1.5' : null) /* краска сборщика в среднем #2b2922, на фото короб ≈ #454837, борт ≈ #696666 — цвет (картинки 1, 3, 5) светлее, нормали как есть (урок «Стрелы-10») */ },
  // MIM-72 Chaparral — своя пусковая M54 на M730 (сборщик объектов, Свои/Chaparral, 2026-11-03; Mark: «модель Chaparral готова») вместо STL TankLord;
  // окраска — песочная. Метры, нос −Z, земля y = 0, оси сборщика без центровки; части — chapPart: turret_main и turret_* — станция M54 (ось tp (0; 1,36; 0,904)),
  // cradle_beam_l / cradle_beam_r (+ cradle_hw) — балки на одной оси качания (0; 2,915; 1,054), в файле горизонтально (pack0). Ракет в модели нет —
  // MIM-72 своя (msl_chaparral), игра ставит её в слоты (launchers.js railMsl). Атласы H / T — цвет 2048 / нормали 1024, R — вдвое меньше; дальняя — сборщика
  chaparral: { src: `${DL}/Свои/Chaparral/chaparral.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'CH_R' ? 1024 : 2048),
    nTex: (m) => (m.name === 'CH_R' ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.9151, 1.0539], tpFix: [0, 1.36, 0.9039], pack0: 0, groups: (c) => bukPart(c) },
  // ракета MIM-72 — своя (Свои/MIM-72): 2,9 м, Ø 0,132, нос −Z, рули и стабилизаторы «×» неподвижны
  msl_chaparral: { src: `${DL}/Свои/MIM-72/msl_chaparral.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./ },
  // Hawk XXI — своя пусковая на прицепе M192 с восемью AIM-120 (сборщик, Свои/Hawk XXI, 2026-11-03; Mark: «модель Hawk XXI готова»; раньше стоял на
  // модели hawk — она остаётся MIM-23 Hawk). Части — bukPart: turret_* — поворотная часть (ось (0; 1,22; 0)), cradle_* — обе балки, вал цапф и сектор
  // на оси качания (0; 2; 0), в файле горизонтально; привода-цилиндра нет. Ракеты — наша msl_amraam (railMsl); атласы H / T — 2048 / 1024
  hawk21: { src: `${DL}/Свои/Hawk XXI/hawk21.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.0, 0], tpFix: [0, 1.22, 0], pack0: 0, groups: (c) => bukPart(c) },
  // ревизия 2 (сборщик объектов, Свои/Гепард_rev2, 2026-11-02; Mark: «модель Гепард готова»): заново по чертежам и фото, 151 тыс., гусеницы звеньями,
  // запечённый трёхцветный камуфляж бундесвера (шейдерный узор в models.js снят); оси сборщика без центровки: погон tp (0; 1,589; 0,05), качание пушек
  // (0; 2,316; 0,431), антенна сопровождения dish_track — своя часть «dish» на шарнире (0; 2,24; −1,8) (launchers.js tdish, как у «Тора»).
  // Атласы H (корпус), T (башня) — цвет 2048 / нормали 1024, R (ходовая) — 1024 / 512. Ревизия 1 — own/gepard.glb (ниже не используется)
  gepard: { src: `${DL}/Свои/Гепард_rev2/gepard.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'GP_R' ? 1024 : 2048),
    nTex: (m) => (m.name === 'GP_R' ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.316, 0.4309], tpFix: [0, 1.589, 0.05], pack0: 0,
    // части — по именам объектов: cradle_* — пушки, radar_* — антенна обзора, dish_track — антенна сопровождения, turret_* — башня, остальное — корпус
    groups: (c) => gepardPart(c, true) },
  // NASAMS — своя пусковая (сборщик, Свои/NASAMS, 2026-10-24; Mark 2026-10-25: «внедряй насамс, его ракету и всё, что с этим связано») вместо
  // Muhamad Mirza Arrafi («сделано ИИ»). Метры, нос −Z, земля y = 0; части — по первому слову имени (nasamsPart): body_* — рама, опоры, пьедестал,
  // ящики; turret_* — погон и вилка; cradle_*, missile_c* (шесть контейнеров 4,5 × 0,68 × 0,64 м — сами ракеты игра ставит из msl_aim120) — блок
  // под постоянным углом 23,9° (pack0); lid_c11…c23 — передние крышки (lid0…5: нижний ряд слева направо, потом верхний), в осях башни — игра
  // откидывает их к пуску (launchers.js NASAMS_LIDS). Ось погона (0; 1,39; 0) и шарнир блока (0; 1,57; 0,42) — из build.py; модель центруется
  // по раме (сдвиг по z 0,172) — tpFix уже после центровки. Мачта антенны в бою поднята (картинка 2 Mark; сложенная мешает крышке c21):
  // труба с куполом, хомуты и кабель (mast) поворачиваются на 66,1° вокруг заднего шарнира — вертикально (raise); кронштейны остаются на блоке.
  nasams: { src: new URL('./own/nasams.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, ground: 0, tpFix: [0, 1.39, 0.172], hinge: [0, 1.57, 0.42], pack0: 23.9 * Math.PI / 180, tube: [0.55, 0.75],
    raise: { group: 'mast', to: 'turret', hinge: [-1.12, 2.6627, 0.7999], angle: -66.1 * Math.PI / 180 }, groups: (c) => nasamsPart(c, true) },
  // станция РЭБ (запад) — AN/MPQ-64 Sentinel, своя (основной чат по просьбе Mark, Свои/Sentinel): «Хамви» karmy2k (CC BY 4.0) с кузовом M1097 и коробом
  // генератора, прицеп с антенной — свои. Антенна с поворотным столом (radar_*) крутится вокруг оси стола; башни нет — в осях модели (articulate не трогает).
  ew_w: { src: `${DL}/Свои/Sentinel/sentinel.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    credit: 'кузов, прицеп и антенна AN/MPQ-64 — свои',
    orig: { title: 'Humvee Transport', author: 'karmy2k', source: 'https://sketchfab.com/3d-models/humvee-transport-48336bc41caf4fa1bdf147823a774111', license: 'CC-BY-4.0' },
    groups: (c) => (/(^|\/)radar_/.test(c.path) ? 'radar' : 'body') },
  // станция РЭБ (восток) — РЛС П-18 «Терек», своя (основной чат по просьбе Mark, Свои/П-18): «Урал-4320» Brout (CC BY 4.0) без тента, с будкой; мачта,
  // поворотная балка с 16 антеннами «волновой канал» — свои. Поворотная часть (radar_*) крутится вокруг оси мачты (шахта внутри мачты — самая низкая её часть).
  ew_e: { src: `${DL}/Свои/П-18/p18.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    credit: 'будка, мачта и антенна П-18 — свои',
    orig: { title: 'Ural 4320', author: 'Brout', source: 'https://sketchfab.com/3d-models/ural-4320-f953c51a5dbc4a15949f4dcc0905c4e8', license: 'CC-BY-4.0' },
    groups: (c) => (/(^|\/)radar_/.test(c.path) ? 'radar' : 'body') },
  // ── постройки для военных объектов (целей): земля y = 0, центр по габаритам
  obj_tanks: { src: `${DL}/large_industrial_storage_tanks.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // резервуар и газгольдеры
  obj_rtank: { src: `${DL}/rusty_airbase_fuel_tank.glb`, scale: 5, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' },
  obj_jhangar: { src: `${DL}/j_type_hanger.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' },
  obj_factory: { src: `${DL}/factory_low-poly.glb`, scale: 0.01, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' },
  // дома города вблизи (вместо коробок): длинной стороной вдоль Z, основание y = 0
  bld_p5: { src: `${DL}/soviet_panelki__voxel_style_apartment_buildings.glb`, scale: 1.24, nose: '-z', rulesIn: 'game', unit: true, tex: () => 128, pickMesh: /Apartment\/Apartment_(?!Just)/, groups: () => 'body' }, // пятиэтажка
  bld_p9: { src: `${DL}/soviet_panel_house_built_in_the_1970s.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // длинная девятиэтажка
  bld_b12: { src: `${DL}/low_poly_-_soviet__apartment_building_8k.glb`, scale: 26, nose: '-z', rulesIn: 'game', unit: true, tex: () => 1024, groups: () => 'body' }, // многоэтажка
  bld_st: { src: `${DL}/old_soviet_apartment_building.glb`, scale: 13, nose: '-x', rulesIn: 'game', unit: true, tex: () => 1024, groups: () => 'body' }, // сталинка (фотоскан: упрощение рвёт развёртку)
  bld_t9: { src: `${DL}/9_storey_residential_building_updated.glb`, scale: 0.01, nose: '-z', rulesIn: 'game', unit: true, tex: () => 1024, groups: () => 'body' }, // точечная девятиэтажка (фото-текстуры)
  bld_a16: { src: `${DL}/apartment_building_house_gameready.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // 16-этажная «пластина» (упрощение рвёт развёртку)
  g_fortune: { src: `${DL}/fortune_tower.glb`, scale: 14, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // стеклянная башня
  g_amel: { src: `${DL}/amelinco_office_building.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // стеклянный офис со стилобатом
  o_tall: { src: `${DL}/high_rise_office_building.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // офисный корпус в 10 этажей (упрощение рвёт развёртку)
  // аэродромы: вышка КДП, топливозаправщик (надписи закрашены, жёлтый → оливковый), огни приближения (без фото-задника)
  af_atc: { src: `${DL}/air_traffic_control_tower.glb`, scale: 0.4, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // вышка ~36 м
  af_fuel: { src: `${DL}/airport_fuel_truck.glb`, scale: 0.022, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512,
    texVf: 'drawbox=x=78:y=830:w=228:h=100:color=0xFEDC00:t=fill,drawbox=x=490:y=470:w=22:h=140:color=0xFEDC00:t=fill,hue=s=0.4,colorchannelmixer=rr=0.46:gg=0.5:bb=0.4', groups: () => 'body' }, // ~9,5 м
  af_appr: { src: `${DL}/approach_lighting_system__runway_lights.glb`, scale: 0.018, nose: '-z', rulesIn: 'game', unit: true, tex: () => 256, groups: (c) => (c.mat === 0 || c.mat === 4 || c.tris > 3000 ? null : 'body') }, // огни приближения: стойка с планкой (без задника, лестницы и решётчатых мостков — упрощение рвёт)
  // улицы и село: остановки (городская, старая сельская), знаки «Главная дорога» / «Уступи дорогу», сарай, водонапорная башня,
  // комбайн СК-5 «Нива», трактор, заборы, вышки сотовой связи
  pr_bstop: { src: new URL('./own/periphery/pr_bstop.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_rstop: { src: new URL('./own/periphery/pr_rstop.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  sg_main: { src: new URL('./own/periphery/sg_main.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  sg_yield: { src: new URL('./own/periphery/sg_yield.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  v_barn: { src: `${DL}/low_poly_barn.glb`, scale: 5, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' },
  v_wtower: { src: `${DL}/weathered_water_tower.glb`, scale: 10, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' },
  v_combine: { src: `${DL}/sk-5_niva.glb`, scale: 0.8, nose: '+z', rulesIn: 'game', unit: true, tex: () => 512, target: 5000, groups: () => 'body' },
  v_tractor: { src: `${DL}/tractor_low_poly.glb`, scale: 0.25, nose: '-z', rulesIn: 'game', unit: true, tex: () => 256, groups: () => 'body' },
  v_fence: { src: new URL('./own/periphery/v_fence.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  v_picket: { src: new URL('./own/periphery/v_picket.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  m_5g: { src: `${DL}/5g_telecommunications_mast.glb`, scale: 1.6, nose: '-z', rulesIn: 'game', unit: true, tex: () => 256, groups: () => 'body' },
  // частный сектор (вместо коробок со скатной крышей) и офис средней высоты
  h_brick: { src: `${DL}/low-poly_brick_house.glb`, scale: 2.4, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // кирпичный дом
  h_house: { src: `${DL}/house.glb`, scale: 0.08, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: (c) => (c.size[0] > 16 || c.size[2] > 16 ? null : 'body') }, // одноэтажный дом (без участка земли)
  // маленькие дома (2026-10-27, Mark: «промежуточные версии — максимально похожи на оригинал, но легче»; стенд tools/airdef-models/house-compare.js):
  // упрощаются только тяжёлые и «простые» части (simpKeep — остальные как у автора), края открытых листов закреплены (lockBorder), ошибка ≤ 0,5–1 %
  // размера — было: черепица h_log рвалась в дыры (simplify 0,35 по всей модели), у h_mobile темнел задний фасад
  h_log: { src: `${DL}/cottage.glb`, scale: 0.12, nose: '-z', rulesIn: 'game', unit: true, tex: () => 256, simplify: 0.3, simpErr: 0.01, lockBorder: true, simpKeep: /^(?!(Palos_Barandilla|Lateral_|Pomo))/, groups: () => 'body' }, // бревенчатый дом: 14 728 → 8 962 тр., видов 37–68 дБ (перила, боковые стены, ручки; крыша, фасад с окнами, пол веранды — как у автора)
  h_khata: { src: `${DL}/thatched_rural_houses.glb`, scale: 6, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, simplify: 0.4, simpErr: 0.005, lockBorder: true, simpKeep: /^(?!(01___Default|material|04___Default))/ /* 3 052 → 1 948 тр., 39–50 дБ */, pick: [-13.5, -0.5, -9, -3.2, 7, 6], groups: () => 'body' }, // хата под соломой (левая из двух; правая — амбар)
  o_block: { src: `${DL}/large_low_poly_building.glb`, scale: 0.01, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // офисный корпус
  h_shanty: { src: `${DL}/shanty__mansion__wooden.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, groups: () => 'body' }, // деревянный дом с верандой
  h_mobile: { src: `${DL}/lp_americans_house_mobile.glb`, scale: 1.25, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, simplify: 0.5, simpErr: 0.005, lockBorder: true, simpKeep: /^(?!(MHousWood$|MHouseWoodFloor$))/, groups: () => 'body' }, // дом-фургон: 6 066 → 4 482 тр., 35–50 дБ (стены и пол; окна, двери, декали — как у автора)
  // деревья вблизи (листья — вырезка по альфе) и фонарь
  tr_oak: { src: new URL('./own/periphery/tr_oak.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  tr_lime: { src: new URL('./own/periphery/tr_lime.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  tr_pine: { src: new URL('./own/periphery/tr_pine.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  tr_bush: { src: new URL('./own/periphery/tr_bush.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  // зимний лес вблизи - свои ели и сосны (Свои/Периферия, 2026-11-08)
  w_fir1: { src: new URL('./own/periphery/w_fir1.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  w_fir3: { src: new URL('./own/periphery/w_fir3.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  w_pine1: { src: new URL('./own/periphery/w_pine1.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  w_pine2: { src: new URL('./own/periphery/w_pine2.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  // свои деревья (noOrm - карта металличности не нужна), мелочь, контейнеры, кран и ричстакер (Свои/Периферия) и цеха (Свои/Цеха и склады) - Mark 2026-11-08: «периферия готова и цеха и склады готовы»; общие атласы - видеокарта держит одну копию (TEXC), 1024: вес загрузки
  tr_oak_b: { src: new URL('./own/periphery/tr_oak_b.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  tr_lime_b: { src: new URL('./own/periphery/tr_lime_b.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  tr_pine_b: { src: new URL('./own/periphery/tr_pine_b.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  tr_bush_b: { src: new URL('./own/periphery/tr_bush_b.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  w_fir_b: { src: new URL('./own/periphery/w_fir_b.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  c20: { src: new URL('./own/periphery/c20.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  c20ot: { src: new URL('./own/periphery/c20ot.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  c20tank: { src: new URL('./own/periphery/c20tank.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  c40: { src: new URL('./own/periphery/c40.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  c40hc: { src: new URL('./own/periphery/c40hc.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  c40r: { src: new URL('./own/periphery/c40r.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  c_rtg: { src: new URL('./own/periphery/c_rtg.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  c_reach: { src: new URL('./own/periphery/c_reach.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  wh_annex: { src: new URL('./own/industrial/wh_annex.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Цеха и склады, 2026-11-08)
  wh_arch: { src: new URL('./own/industrial/wh_arch.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Цеха и склады, 2026-11-08)
  wh_lantern: { src: new URL('./own/industrial/wh_lantern.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Цеха и склады, 2026-11-08)
  wh_panel: { src: new URL('./own/industrial/wh_panel.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Цеха и склады, 2026-11-08)
  wh_ramp: { src: new URL('./own/industrial/wh_ramp.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Цеха и склады, 2026-11-08)
  wh_saw: { src: new URL('./own/industrial/wh_saw.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Цеха и склады, 2026-11-08)
  wh_shed: { src: new URL('./own/industrial/wh_shed.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Цеха и склады, 2026-11-08)
  p_lamp: { src: new URL('./own/periphery/p_lamp.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  // уличные мелочи - свои (Свои/Периферия, 2026-11-08)
  pr_vend: { src: new URL('./own/periphery/pr_vend.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_booth: { src: new URL('./own/periphery/pr_booth.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_bin: { src: new URL('./own/periphery/pr_bin.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_vend2: { src: new URL('./own/periphery/pr_vend2.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_wbins: { src: new URL('./own/periphery/pr_wbins.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  // ── зенитные комплексы: unit — земля в y = 0, центр по корпусу; groups — корпус / башня (азимут) / пакет (угол места);
  // hinge — ось качания пакета в осях модели; simplify — доля треугольников после упрощения (meshoptimizer)
  // 9К37М1 «Бук-М1» — своя СОУ 9А310М1 на ГМ-569 (сборщик, Свои/Бук-М1, 2026-11-03; Mark: «модель Бук-М1 готова») вместо колёсного «Бука» azlan.
  // Метры, нос −Z, земля y = 0, оси сборщика без центровки; части — bukPart: turret_* — башня с РЛС 9С35 (ось tp (0; 2,064; 0,85)), cradle_* — пакет
  // на шарнире (0; 3,16; 5,05), в файле лежит (угол места 0, pack0); cyl_barrel / cyl_rod1 / cyl_rod2 → cyl0…2 — гидроцилиндр подъёма на башне
  // (launchers.js buk.lift, main.js как у Patriot). Ракет в модели нет — 9М38М1 своя (msl_buk), игра ставит её в слоты. Окраска — побелка потёртая (4а).
  // Атласы H (корпус), T (башня, пакет) — цвет 2048 / нормали 1024, R (ходовая) — вдвое меньше; дальняя — buk_lo сборщика (69 тыс.)
  buk: { src: `${DL}/Свои/Бук-М1/buk.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (m.name === 'BK_R' ? 1024 : 2048),
    nTex: (m) => (m.name === 'BK_R' ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, hinge: [0, 3.16, 5.05], tpFix: [0, 2.064, 0.85], pack0: 0,
    groups: (c) => bukPart(c) },
  // ракета 9М38М1 — своя (сборщик, Свои/9М38М1): 6,2 м, Ø 0,4, нос −Z, крылья и рули «×» неподвижны; на пусковой — 4 в слотах (main.js railMsl)
  msl_buk: { src: `${DL}/Свои/9М38М1/msl_buk.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./ },
  // ЗУ-23-2 — LuckySkink9661 (CC BY; 2026-10-19), в боевом положении (колёса подняты); без упрощения (256 тыс.); правила — в осях автора
  // (стволы — в +x, платформа y 0,26–0,38): верхний станок с сиденьями крутится, качающаяся часть — спарка с магазинами на цапфах y 1,05
  // ЗУ-23-2 - своя (Свои/ЗУ-23-2, ПАСПОРТ.json, 2026-11-27) вместо LuckySkink9661: body_ и wheel_ - нижний станок, turret_ - верхний (ось (0; 0,42; 0)),
  // cradle_ - люлька (цапфы (0; 0,88; −0,25)), barrel_l / barrel_r - стволы (вблизи свои части - откат, вдали - в люльке), sight_head - визирный блок ЗАП-23
  // (вблизи - dish: качается по углу места, launchers.js tdish gun), sight_link - тяга, на верхнем станке
  zu23: { src: `${DL}/Свои/ЗУ-23-2/zu23.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 0.88, -0.25], tpFix: [0, 0.42, 0], pack0: 0, groups: (c) => zu23Part(c, true) },
  // Phalanx C-RAM (LPWS) на грузовике 8×8 - своя модель (сборщик А, Свои/Phalanx, ПАСПОРТ.json, 2026-12-08) вместо тумбы DenisGLabrecque. Метры, кабина −Z,
  // без центровки; в файле поход - стволы назад: pose поворачивает башню на 180° (как у «Панциря»), домкраты опущены на 0,53 м. Части - phalanxPart:
  // barrels - блок стволов (крутится, spin), eo_head - оптика на боку обтекателя (качается за стволами, tdish gun), cradle_frame - люлька, turret_main - башня
  phalanx: { src: `${DL}/Свои/Phalanx/phalanx.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 2048, nTex: () => 1024, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 3.17, -0.5], tpFix: [0, 1.7, 0], pack0: 0, groups: (c) => phalanxPart(c, true),
    pose: { turret_main: { r: ['y', 180] }, jack_rl: { t: [0, -0.53, 0] }, jack_rr: { t: [0, -0.53, 0] }, jack_fl: { t: [0, -0.53, 0] }, jack_fr: { t: [0, -0.53, 0] } } },
  // 9К317М «Бук-М3» - своя СОУ 9А317М (сборщик, Свои/Бук-М3, 2026-12-08) вместо Valera121: 10,3 м, нос −Z, земля y = 0, в файле поход (углы 0).
  // Части - bukm3Part: turret_main и его дети (РЛС, ОЭС, мачта) - башня (ось tp (0; 1,974; −0,6)), cradle_frame с ТПК и крышками - пакет на шарнире
  // (0; 2,88; 3,05), cyl_barrel / cyl_rod1 / cyl_rod2 → cyl0…2 - гидроцилиндр на башне (launchers.js bukm3.lift, как у «Бука-М1»). Мачта - поднята (бой).
  // Ракеты в ТПК не видны (крышки закрыты) - 9М317М своя (msl_bukm3) летит из трубы
  bukm3: { src: `${DL}/Свои/Бук-М3/bukm3.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
    axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.88, 3.05], tpFix: [0, 1.974, -0.6], pack0: 0, pose: { mast: { t: [0, 1.1, 0] } }, groups: (c) => bukm3Part(c) },
  // ракета 9М317М - своя (сборщик, Свои/9М317М): 5,2 м, Ø 0,33, нос −Z; дальняя - msl_bukm3_lo сборщика
  msl_bukm3: { src: `${DL}/Свои/9М317М/msl_bukm3.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./ },
  // ── вертолёты и вертолётное оружие (2026-10-20): лопасти — свои части rotor / rotor2 (несущий; вертикальная ось) и trotor (рулевой; поперечная ось), крутит models.js ──
  h_mi24: { src: new URL('./own/mi24.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor2?|trotor)$/, hubs: { rotor: [0.0, 4.55, 0.41], trotor: [-0.66, 4.55, 10.62] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor(_b\d+)?$/.test(s[i]) || s[i] === 'swash') return 'rotor'; if (/^trotor(_b\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // Ми-24В: своя модель (Blender, own/mi24.glb), сборщик вертолётов востока 2026-12-07; лопасти rotor_b* и автомат перекоса крутятся с втулкой, кромки повреждений scar_/cut_ - пока не в игре; шасси mi24_gear.glb + клип - в own/, в игру не подключено
  h_mi28: { src: new URL('./own/mi28.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor2?|trotor)$/, hubs: { rotor: [0.0, 3.62, -0.0], trotor: [0.68, 3.8, 10.73] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor2(_b\d+)?$/.test(s[i])) return 'rotor2'; if (/^rotor(_b\d+)?$/.test(s[i])) return 'rotor'; if (s[i] === 'swash') return 'rotor'; if (/^trotor(_b\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // Ми-28Н: своя модель (Blender, own/mi28.glb), сборщик вертолётов востока 2026-12-07; лопасти и автомат перекоса крутятся с втулкой, РЛС над втулкой в корпусе (неподвижна), X-рулевой винт; шасси неубирающееся
  h_ah64: { src: new URL('./own/ah64.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor|trotor)$/, hubs: { rotor: [0.0, 3.7322, -0.0], trotor: [-0.4124, 2.9693, 9.444] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor(_blade\d+)?$/.test(s[i]) || s[i] === 'swash') return 'rotor'; if (/^trotor(_blade\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // AH-64D Apache Longbow: своя модель (Blender, own/ah64.glb), сборщик вертолётов 2026-12-07
  h_uh1: { src: new URL('./own/uh1.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor|trotor)$/, hubs: { rotor: [0.0, 3.5, -0.0], trotor: [-0.3, 3.45, 8.95] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor(_blade\d+)?$/.test(s[i]) || s[i] === 'swash') return 'rotor'; if (/^trotor(_blade\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // UH-1H Iroquois: своя модель (Blender, own/uh1.glb), сборщик вертолётов 2026-12-07
  h_ah1: { src: new URL('./own/ah1.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor|trotor)$/, hubs: { rotor: [0.0, 3.76, -0.0], trotor: [0.46, 2.82, 8.75] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor(_blade\d+)?$/.test(s[i]) || s[i] === 'swash') return 'rotor'; if (/^trotor(_blade\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // AH-1W SuperCobra: своя модель (Blender, own/ah1.glb), сборщик вертолётов 2026-12-07
  h_ka52: { src: new URL('./own/ka52.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor2?|trotor)$/, hubs: { rotor: [0.0, 4.68, -0.0], rotor2: [0.0, 3.33, -0.0] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor2(_b\d+)?$/.test(s[i])) return 'rotor2'; if (/^rotor(_b\d+)?$/.test(s[i])) return 'rotor'; if (s[i] === 'swash') return 'rotor2'; if (/^trotor(_b\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // Ка-52: своя модель (Blender, own/ka52.glb), сборщик вертолётов востока 2026-12-07; соосные винты rotor / rotor2 (лопасти по группам), автомат перекоса с нижним; шасси ka52_gear.glb + клип - в own/, в игру не подключено
  // ── 2026-10-21, четыре вертолёта manilov.ap (CC BY 4.0): Ка-50, Ми-8МТВ, UH-60, RAH-66; без упрощения, оружие автора убрано (своё — из игры) ──
  h_ka50: { src: new URL('./own/ka50.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor2?|trotor)$/, hubs: { rotor: [0.0, 4.42, -0.0], rotor2: [0.0, 3.21, -0.0] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor2(_b\d+)?$/.test(s[i])) return 'rotor2'; if (/^rotor(_b\d+)?$/.test(s[i])) return 'rotor'; if (s[i] === 'swash') return 'rotor2'; if (/^trotor(_b\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // Ка-50: своя модель (Blender, own/ka50.glb), сборщик вертолётов востока 2026-12-07; соосные винты rotor / rotor2 (лопасти по группам), одноместная кабина, окно «Шквала»; шасси ka50_gear.glb + клип - в own/, в игру не подключено
  // стойки вертолётов для ангара (сборщик востока: <ключ>_gear.glb в осях файла вертолёта); shift - тот же сдвиг, что печатает prepare.js для самого вертолёта (корпус без винтов), иначе стойки съедут
  h_mi24_gear: { src: new URL('./own/mi24_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, shift: [0, 2.613, 2.25] },
  h_ka50_gear: { src: new URL('./own/ka50_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, shift: [0, 2.353, 1.01] },
  h_ka52_gear: { src: new URL('./own/ka52_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, shift: [0, 2.11, 1.275] },
  h_rah66_gear: { src: new URL('./own/rah66_gear.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, shift: [0, 1.931, 1.484] }, // стойки RAH-66 (сборщик запада): сдвиг - как у h_rah66 rev 2 в полётной позе
  h_uh60: { src: new URL('./own/uh60.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor|trotor)$/, hubs: { rotor: [0.0, 3.62, -0.0], trotor: [0.46, 3.55, 9.95] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor(_blade\d+)?$/.test(s[i]) || s[i] === 'swash') return 'rotor'; if (/^trotor(_blade\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // UH-60 Black Hawk: своя модель (Blender, own/uh60.glb), сборщик вертолётов 2026-12-07
  h_mi8: { src: new URL('./own/mi8.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor2?|trotor)$/, hubs: { rotor: [0.0, 4.76, -0.11], trotor: [-0.74, 4.94, 12.85] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor2(_b\d+)?$/.test(s[i])) return 'rotor2'; if (/^rotor(_b\d+)?$/.test(s[i])) return 'rotor'; if (s[i] === 'swash') return 'rotor'; if (/^trotor(_b\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // Ми-8МТВ: своя модель (Blender, own/mi8.glb), сборщик вертолётов востока 2026-12-07; 5 лопастей и автомат перекоса крутятся с втулкой, рулевой слева; шасси неубирающееся
  h_rah66: { src: new URL('./own/rah66.glb', import.meta.url).pathname, scale: 1, nose: '-z', rulesIn: 'game', tex: () => 2048, nTex: () => 1024, pickMesh: /./, own: true, axisX: 0, centerBody: /^(rotor|trotor)$/, hubs: { rotor: [0.0, 3.2, -0.0], trotor: [0.0, 1.53, 6.54] }, groups: (c) => { const s = (c.path || '').split('/'); for (let i = s.length - 1; i >= 0; i--) { if (/^(scar|cut)_/.test(s[i])) return null; if (/^rotor(_blade\d+)?$/.test(s[i]) || s[i] === 'swash') return 'rotor'; if (/^trotor(_blade\d+)?$/.test(s[i])) return 'trotor'; } return 'body'; } }, // RAH-66 Comanche: своя модель (Blender, own/rah66.glb), сборщик вертолётов 2026-12-07
  // ── вертолётное оружие (2026-10-20); центр габаритов в начале координат, нос в −Z, подвес — сверху ──
  w_shturm: { src: new URL('./own/atgm/tpk114.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0 /* начало - как в файле: шарниры и срез из паспорта */, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(cap|wing\d|fin\d)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // контейнер 9М114 «Штурм»: своя модель (Свои/9М114, 2026-11-08); крышка cap - своя часть
  w_ataka: { src: new URL('./own/atgm/w_ataka.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0 /* начало - как в файле: шарниры и срез из паспорта */, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(cap|wing\d|fin\d)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // контейнер 9М120 «Атака»: своя модель (Свои/9М120, 2026-11-08)
  w_fly_shturm: { src: new URL('./own/atgm/msl114.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0 /* начало - как в файле: шарниры и срез из паспорта */, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(cap|wing\d|fin\d)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // ракета 9М114 в полёте: крылья wing1…4 и рули fin1, fin2 - на шарнирах (models.js hinge)
  w_fly_ataka: { src: new URL('./own/atgm/w_fly_ataka.glb', import.meta.url).pathname, scale: 1, nose: '-z', axisX: 0, axisZ: 0, centerY: 0 /* начало - как в файле: шарниры и срез из паспорта */, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(cap|wing\d|fin\d)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } }, // ракета 9М120 в полёте: крылья wing1…4 и рули fin1…4 на шарнирах
  w_b8: { src: new URL('./own/b8.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: (c) => { const m = /(^|\/)(cone|heli)(\/|$)/.exec(c.path); return m ? m[2] : 'body'; } /* cone - обтекатель Б-8М1 с носами ракет в нём, heli - носы у срезов труб вертолётного Б-8В20 (pylonMesh heli); integrate-own стирает groups - вернуть */ }, // Б-8: своя модель (Blender, own/b8.glb)
  w_lau61: { src: new URL('./own/lau61.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // LAU-61: своя модель (Blender, own/lau61.glb)
  w_hellfire: { src: new URL('./own/agm114.glb', import.meta.url).pathname, scale: 1, nose: '-z', tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true }, // AGM-114 Hellfire: своя модель (Blender, own/agm114.glb)
  aam_stinger: { src: `${DL}/fim-92_stinger_low-poly.glb`, scale: 1.1875, nose: '+z', tex: () => 256, pickMesh: /./, dropMat: /^FIM-92_Stinger_1_Material/ }, // ракета FIM-92 Stinger (без трубы) — GoldbergR
  // ── Хеллоуин, осенняя карта «Туманная топь» (2026-10-20): постройки-цели obj_*, реквизит pr_* / c_vaz (все CC BY 4.0, Sketchfab); unit — земля y = 0, центр по корпусу.
  // skin — скинированные лопасти мельницы; ground — высота «земли» модели (м, после масштаба), если ниже подошвы уходит корень или основание
  obj_mill: { src: `${DL}/windmill.glb`, scale: 0.0079, nose: '-z', rulesIn: 'game', unit: true, tex: () => 512, skin: true, pickMesh: /Cylinder011|Object_7$/, hubs: { sail: [0.022, 10.45, 4.26] }, // мельница — Tim0 (у автора две; взята первая), крылья на костях — свои части sail (вращение вокруг оси Z через ступицу hubs)
    groups: (c) => (/Object_7$/.test(c.path) ? 'sail' : 'body') },
  pr_hay: { src: new URL('./own/periphery/pr_hay.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_well: { src: new URL('./own/periphery/pr_well.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_pumpkin: { src: new URL('./own/periphery/pr_pumpkin.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_grave1: { src: new URL('./own/periphery/pr_grave1.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_grave2: { src: new URL('./own/periphery/pr_grave2.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_grave3: { src: new URL('./own/periphery/pr_grave3.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_grave4: { src: new URL('./own/periphery/pr_grave4.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_fence: { src: new URL('./own/periphery/pr_fence.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_fpost: { src: new URL('./own/periphery/pr_fpost.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, tex: () => 512, nTex: () => 256, /* мелочь мала на экране: вес загрузки */ pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_deadtree: { src: new URL('./own/periphery/pr_deadtree.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  pr_oldtree: { src: new URL('./own/periphery/pr_oldtree.glb', import.meta.url).pathname, scale: 1, nose: '-z', unit: true, noOrm: true, cutout: true, tex: () => 1024, nTex: () => 512, pickMesh: /./, own: true, groups: () => 'body' }, // своя модель (Свои/Периферия, 2026-11-08)
  c_vaz: { src: `${DL}/vaz-2104_free.glb`, scale: 4.1 / 278.7, nose: '+z', rulesIn: 'game', unit: true, tex: () => 512, pickMesh: /./, groups: () => 'body' }, // ВАЗ-2104 — sMoKi (SevKa)
};
// NASAMS: части по первому слову имени узла; крышки lid_c<ряд><колонка> → lid0…5 (вблизи; в дальней копии — закрытые, в башне);
// мачта mast_boom: три кронштейна на левой стенке блока (рамка у стенки x > −1,045 м, меньше 0,2 м) — блок, остальное — mast (поднимается, raise)
function nasamsPart(c, near) {
  const p = c.path, L = p.match(/(^|\/)lid_c([12])([123])/);
  if (L) return near ? 'lid' + ((+L[2] - 1) * 3 + (+L[3] - 1)) : 'turret';
  if (/(^|\/)mast_boom/.test(p)) return c.max[0] > -1.045 && c.size[1] < 0.2 && c.size[2] < 0.2 ? 'cradle' : 'mast';
  if (/(^|\/)(cradle|missile)_/.test(p)) return 'cradle';
  return /(^|\/)turret_/.test(p) ? 'turret' : 'body';
}
// С-300: части по первому слову имени узла; крышки lid_c<ряд><столбец> → lid0…3 (вблизи; в дальней копии — закрытые, в пакете)
// SAMP/T (game_erect сборщика): pack_* → cradle; lid_0…7 → lid0…7 (рвутся при пуске, на пакете); cyl_barrel / cyl_rod1…3 → cyl0…3 (4 ступени, доли
// выдвижения - launchers.js rodFrac); arm_0…3 → arm0…3 (балки опор), их дети jack_0…3 → jack0…3; heel_legs → heel, heel_plate → heelp; mast_0…2 → mast0…2
function samptPart(c, near) {
  const p = c.path, L = p.match(/(^|\/)lid_(\d)/); if (L) return near ? 'lid' + L[2] : 'cradle';
  const J = p.match(/(^|\/)jack_(\d)/); if (J) return 'jack' + J[2];
  const A = p.match(/(^|\/)arm_(\d)/); if (A) return 'arm' + A[2];
  const Y = [...p.matchAll(/(?:^|\/)cyl_(barrel|rod1|rod2|rod3)/g)].pop(); if (Y) return 'cyl' + ['barrel', 'rod1', 'rod2', 'rod3'].indexOf(Y[1]);
  if (/(^|\/)heel_plate/.test(p)) return 'heelp'; if (/(^|\/)heel_legs/.test(p)) return 'heel';
  const M = p.match(/(^|\/)mast_(\d)/); if (M) return 'mast' + M[2];
  return /(^|\/)pack_/.test(p) ? 'cradle' : 'body';
}
function s300Part(c, near) {
  const p = c.path, L = p.match(/(^|\/)lid_c([12])([12])/);
  if (L) return near ? 'lid' + ((+L[2] - 1) * 2 + (+L[3] - 1)) : 'cradle';
  const J = p.match(/(^|\/)jack_(\d)/); if (J) return 'jack' + J[2];
  const Y = [...p.matchAll(/(?:^|\/)cyl_(barrel|rod1|rod2)/g)].pop(); if (Y) return 'cyl' + ['barrel', 'rod1', 'rod2'].indexOf(Y[1]); // штоки — дети корпуса цилиндра: по последнему узлу пути
  return /(^|\/)pack_/.test(p) ? 'cradle' : 'body';
}
// Patriot: как С-300; гидроцилиндр подъёма cyl_* → cyl0…2, подкос cyl_strut_* → cyl3…5 (штоки — дети корпусов: по последнему узлу пути), мачта mast_s2…4 → mast0…2;
// ревизия 2 (поворот): turn_* — поворотная плита, шланги, основание мачты → turret (цилиндры и мачта — свои части, main.js вешает их на башню).
// PAC-3 — та же схема; крышки ячеек lid_c<ряд><столбец><ячейка> → lid((контейнер) · 4 + ячейка − 1) — порядок слотов launchers.js PAC3_SLOTS;
// опоры jack_i с дочерней стойкой jack_i_leg — одна часть jack<i>
function patriotPart(c, near) {
  const p = c.path, L = p.match(/(^|\/)lid_c([12])([12])([1-4])?/);
  if (L) return near ? 'lid' + (L[4] ? ((+L[2] - 1) * 2 + (+L[3] - 1)) * 4 + (+L[4] - 1) : (+L[2] - 1) * 2 + (+L[3] - 1)) : 'cradle';
  const J = p.match(/(^|\/)jack_(\d)/); if (J) return 'jack' + J[2];
  const M = p.match(/(^|\/)mast_s(\d)/); if (M) return 'mast' + (+M[2] - 2);
  const Y = [...p.matchAll(/(?:^|\/)cyl_(strut_)?(barrel|rod1|rod2)/g)].pop(); if (Y) return 'cyl' + ((Y[1] ? 3 : 0) + ['barrel', 'rod1', 'rod2'].indexOf(Y[2]));
  return /(^|\/)pack_/.test(p) ? 'cradle' : /(^|\/)turn_/.test(p) ? 'turret' : 'body';
}
// Гепард ревизии 2: антенна сопровождения dish_track — своя часть «dish» (вблизи; вдали — в башне), до проверки «turret»
function gepardPart(c, near) {
  const p = c.path;
  if (/(^|\/)dish/.test(p)) return near ? 'dish' : 'turret';
  return /(^|\/)cradle/.test(p) ? 'cradle' : /(^|\/)radar/.test(p) ? 'radar' : /(^|\/)turret/.test(p) ? 'turret' : 'body';
}
// Phalanx: блок стволов - barrels, оптика eo_head - dish вблизи (вдали качается с люлькой)
function phalanxPart(c, near) {
  const p = c.path;
  if (/(^|\/)barrels/.test(p)) return 'barrels';
  if (/(^|\/)eo_head/.test(p)) return near ? 'dish' : 'cradle';
  return /(^|\/)cradle_frame/.test(p) ? 'cradle' : /(^|\/)turret_main/.test(p) ? 'turret' : 'body';
}
// M163: стволы — своя часть barrels, тарелка дальномера — dish (вблизи; вдали — в башне)
function m163Part(c, near) {
  const p = c.path;
  if (/(^|\/)dish/.test(p)) return near ? 'dish' : 'turret';
  return /(^|\/)barrels/.test(p) ? 'barrels' : /(^|\/)cradle/.test(p) ? 'cradle' : /(^|\/)turret/.test(p) ? 'turret' : 'body';
}
// Roland 2: вдали крышки - с контейнерами, тарелка - в башне
function rolandPart(c, near) {
  const p = c.path; if (/(^|\/)round_/.test(p)) return null;
  const L = p.match(/(^|\/)lid_[fr]_(l|r)/); if (L) return near ? (L[2] === 'l' ? 'lid0' : 'lid1') : 'cradle';
  if (/(^|\/)(cradle|tube)_/.test(p)) return 'cradle';
  if (/(^|\/)dish_/.test(p)) return near ? 'dish' : 'turret';
  return /(^|\/)(radar|rfold)_/.test(p) ? 'radar' : /(^|\/)(turret|tnet|sight)_/.test(p) ? 'turret' : 'body';
}
// Skyguard 35 мм: вдали стволы - в люльке
function zu23Part(c, near) {
  const p = c.path, B = p.match(/(^|\/)barrel_(l|r)/); if (B) return near ? (B[2] === 'l' ? 'brl' : 'bru') : 'cradle';
  if (/(^|\/)sight_head/.test(p)) return near ? 'dish' : 'turret';
  return /(^|\/)cradle_/.test(p) ? 'cradle' : /(^|\/)(turret_|sight_link)/.test(p) ? 'turret' : 'body';
}
function skyguardPart(c, near) {
  const p = c.path, B = p.match(/(^|\/)barrel_(l|r)/); if (B) return near ? (B[2] === 'l' ? 'brl' : 'bru') : 'cradle';
  return /(^|\/)cradle/.test(p) ? 'cradle' : /(^|\/)(turret|tnet)_/.test(p) ? 'turret' : 'body';
}
// «Куб»: подъёмник пакета - три звена (как цилиндр «Бука»), сектор - с пакетом
function s75Part(c) {
  const p = c.path, L = p.match(/(^|\/)lift_(cyl|mid|rod)/); if (L) return 'cyl' + ['cyl', 'mid', 'rod'].indexOf(L[2]);
  return /(^|\/)cradle_/.test(p) ? 'cradle' : /(^|\/)(turret_|defl_)/.test(p) ? 'turret' : 'body';
}
function s125Part(c) {
  const p = c.path, L = p.match(/(^|\/)bal_(cyl|rod)/); if (L) return 'cyl' + ['cyl', 'rod'].indexOf(L[2]);
  return /(^|\/)cradle_/.test(p) ? 'cradle' : /(^|\/)turret_/.test(p) ? 'turret' : 'body';
}
// «Оса-АКМ»: крышки lid_N - вблизи свои части в порядке пуска (lid + слот: правый наружный, левый наружный, правый средний…), вдали - в пакете
const OSA_LID = [1, 3, 5, 4, 2, 0];
function osaPart(c, near) {
  const p = c.path, L = p.match(/(^|\/)lid_(\d)/); if (L) return near ? 'lid' + OSA_LID[+L[2]] : 'cradle';
  if (/(^|\/)ecyl_/.test(p)) return 'cyl0'; if (/(^|\/)erod_/.test(p)) return 'cyl1';
  if (/(^|\/)trk_/.test(p)) return near ? 'dish' : 'turret';
  return /(^|\/)radar_/.test(p) ? 'radar' : /(^|\/)pack_/.test(p) ? 'cradle' : /(^|\/)(turret|mast)_/.test(p) ? 'turret' : 'body';
}
function kubPart(c) {
  const p = c.path, L = p.match(/(^|\/)lift_(cyl|mid|rod)/); if (L) return 'cyl' + ['cyl', 'mid', 'rod'].indexOf(L[2]);
  return /(^|\/)(cradle|sector)_/.test(p) ? 'cradle' : /(^|\/)turret_/.test(p) ? 'turret' : 'body';
}
// «Шилка»: вдали тяга и стволы — в своих люльках, зеркало — в антенне
function zsu234Part(c, near) {
  const p = c.path, B = p.match(/(^|\/)barrel_(\d)/); if (B) return +B[2] < 2 ? (near ? 'brl' : 'cradle') : near ? 'bru' : 'cradle2';
  if (/(^|\/)clink/.test(p)) return near ? 'clink' : 'cradle';
  if (/(^|\/)cradle2/.test(p)) return 'cradle2';
  if (/(^|\/)cradle/.test(p)) return 'cradle';
  if (/(^|\/)dish/.test(p)) return near ? 'dish' : 'radar';
  return /(^|\/)(radar|rmast|rstrut)/.test(p) ? 'radar' : /(^|\/)turret/.test(p) ? 'turret' : 'body';
}
// «Тунгуска» и «Панцирь» (ревизия 2): пакеты - cradle, пушки - вторая люлька cradle2 на своих цапфах (как у «Шилки»), стволы - bru (откат, вдали - в пушке),
// РЛС сопровождения - dish (вдали - башня), антенна обнаружения - radar
function gunSamPart(c, near, P) {
  const p = c.path, h = (n) => new RegExp(`(^|/)${P}_${n}`).test(p);
  if (h('brl_')) return near ? 'bru' : 'cradle2'; if (h('gun_')) return 'cradle2'; if (h('pack_')) return 'cradle';
  if (h('trk')) return near ? 'dish' : 'turret'; if (h('srch_spin')) return 'radar';
  return h('turn') ? 'turret' : 'body';
}
const tunguskaPart = (c, near) => gunSamPart(c, near, 'TG'), pantsirPart = (c, near) => gunSamPart(c, near, 'PS');
// «Бук-М1», Chaparral, Hawk XXI: пакет и цилиндр — дети башни (turret_main/cradle_*, turret_main/cyl_*): сначала они, потом башня; штоки — по последнему узлу пути
// «Бук-М3»: цилиндр - свои части; всё под cradle_frame (ТПК, крышки) - пакет; под turret_main - башня
function bukm3Part(c) {
  const p = c.path, Y = [...p.matchAll(/(?:^|\/)cyl_(barrel|rod1|rod2)/g)].pop(); if (Y) return 'cyl' + ['barrel', 'rod1', 'rod2'].indexOf(Y[1]);
  return /(^|\/)(cradle_frame|tpk_|lid_)/.test(p) ? 'cradle' : /(^|\/)(turret_|eo_head|mast)/.test(p) ? 'turret' : 'body';
}
function bukPart(c) {
  const p = c.path, Y = [...p.matchAll(/(?:^|\/)cyl_(barrel|rod1|rod2)/g)].pop(); if (Y) return 'cyl' + ['barrel', 'rod1', 'rod2'].indexOf(Y[1]);
  return /(^|\/)cradle_/.test(p) ? 'cradle' : /(^|\/)turret_/.test(p) ? 'turret' : 'body';
}
// Tracked Rapier: барабан РЛС — своя часть radar (до проверки turret_: он ребёнок башни), балки со щитками и тарелкой — cradle, сети и трекер — корпус
function rapierPart(c) {
  const p = c.path;
  return /(^|\/)radar_/.test(p) ? 'radar' : /(^|\/)cradle_|(^|\/)shield_/.test(p) ? 'cradle' : /(^|\/)turret_/.test(p) ? 'turret' : 'body';
}
// «Стрела-10»: крышки lid0…3 (дети пакета, номер — порядок пуска) — вблизи свои части (как у Patriot: в осях башни, в игре — сдвиг на −cp), вдали — в пакете
function strela10Part(c, near) {
  const p = c.path, L = p.match(/(^|\/)lid(\d)/);
  if (L) return near ? 'lid' + L[2] : 'cradle';
  return /(^|\/)cradle_/.test(p) ? 'cradle' : /(^|\/)turret_/.test(p) ? 'turret' : 'body';
}
// «Тор-М2» и «Тор-М1» (ревизия 2): антенна обнаружения — стакан radar и сама антенна radar_fold (ребёнок стакана: сначала она); вдали тарелка и крышки — в башне
// «Тор-М1» (ревизия 2): крышки lid0…3 — левый модуль сзади вперёд, lid4…7 — правый; в игре — в порядке пуска (левый, правый, …)
const TORM1_LIDS = [0, 4, 1, 5, 2, 6, 3, 7];
function torm2Part(c, near, lidOrder) {
  const p = c.path, S = p.match(/(^|\/)shutter(\d)/); if (S) return 'sh' + S[2];
  if (/(^|\/)radar_fold/.test(p)) return 'rfold';
  if (/(^|\/)radar/.test(p)) return 'radar';
  if (/(^|\/)dish_track/.test(p)) return near ? 'dish' : 'turret';
  const L = p.match(/(^|\/)lid(\d+)/); if (L) return near ? 'lid' + (lidOrder ? lidOrder.indexOf(+L[2]) : L[2]) : 'turret';
  return /(^|\/)turret/.test(p) ? 'turret' : 'body';
}
// ПВО: дальние копии (_lo) — main.js рисует их дальше 400 м (THREE.LOD по частям: корпус, башня, пакет)
const SAM_LO = ['osa', 's125', 'gepard', 'ew_e', 'pantsir', 'sampt', 'tunguska'];
for (const k of SAM_LO) CONFIG[k + '_lo'] = { ...CONFIG[k], target: k === 'pantsir' ? 15000 : 20000, simpErr: 0.05, tex: () => 256, nTex: null };
CONFIG.bukm3_lo = { ...CONFIG.bukm3, src: `${DL}/Свои/Бук-М3/bukm3_lo.glb`, tex: () => 512, nTex: null }; // «Бук-М3»: дальняя сборщика
CONFIG.msl_bukm3_lo = { ...CONFIG.msl_bukm3, src: `${DL}/Свои/9М317М/msl_bukm3_lo.glb`, tex: () => 256, nTex: null };
// Гепард ревизии 2: дальняя копия сборщика (gepard_lo.glb, без мелочи), цвет 512, без нормалей; антенна сопровождения — в башне (вдали не качается).
// На телефоне она видна и вблизи (грузится только _lo) — ходовая (материал GP_R: гусеницы, катки — 2/3 из 48,8 тыс.) упрощена до доли 0,2 с ошибкой
// не больше 0,6 % размера, башня и корпус (GP_T, GP_H) — как у сборщика: 22,9 тыс.; стенд в режиме телефона — кадры совпадают с исходной копией до
// пикселя (отличие — только угол крутящейся антенны обзора; Mark 2026-11-02: «облегчи, но так, чтобы не было визуальных артефактов»)
CONFIG.gepard_lo = { ...CONFIG.gepard, src: `${DL}/Свои/Гепард_rev2/gepard_lo.glb`, tex: () => 512, nTex: null, groups: (c) => gepardPart(c, false),
  simplify: 0.2, simpErr: 0.006, simpKeep: /^GP_(T|H|glassF)$/ };
// M163: дальняя копия сборщика (50 тыс.), ходовая упрощена, как у Гепарда; тарелка - в башне
CONFIG.roland_lo = { ...CONFIG.roland, src: `${DL}/Свои/Roland 2/roland_lo.glb`, tex: () => 512, nTex: null, groups: (c) => rolandPart(c, false), simplify: 0.45, simpErr: 0.006, simpKeep: /^RL_(T|H|G|net|glassF)$/ };
CONFIG.skyguard_lo = { ...CONFIG.skyguard, src: `${DL}/Свои/Skyguard 35 мм (Oerlikon GDF)/skyguard_lo.glb`, tex: () => 512, nTex: null, groups: (c) => skyguardPart(c, false), simplify: 0.45, simpErr: 0.006, simpKeep: /^SG_(T|H|G|net|glassF)$/ };
CONFIG.msl_roland_lo = { ...CONFIG.msl_roland, target: 900, simpErr: 0.01, tex: () => 256, nTex: null };
CONFIG.zsu234_lo = { ...CONFIG.zsu234, src: new URL('./own/zsu234_lo.glb', import.meta.url).pathname, tex: () => 512, nTex: null, groups: (c) => zsu234Part(c, false), simplify: 0.4, simpErr: 0.006, simpKeep: /^SH_(T|H|glassF)$/ };
CONFIG.phalanx_lo = { ...CONFIG.phalanx, src: `${DL}/Свои/Phalanx/phalanx_lo.glb`, tex: () => 512, nTex: null, groups: (c) => phalanxPart(c, false) }; // дальняя - сборщика
CONFIG.m163_lo = { ...CONFIG.m163, src: new URL('./own/m163_lo.glb', import.meta.url).pathname, tex: () => 512, nTex: null, groups: (c) => m163Part(c, false), simplify: 0.4, simpErr: 0.006, simpKeep: /^VD_(T|H|glassF)$/ };
// «Стрела-1» (основа 130 тыс., почти всё — колёса): дальняя копия — 15 тыс., цвет 512, без нормалей
CONFIG.strela1_lo = { ...CONFIG.strela1, target: 15000, simpErr: 0.05, tex: () => 512, nTex: null };
// Sentinel (67 тыс., почти всё — «Хамви» основы): дальняя копия — 15 тыс., цвет 512, без нормалей
CONFIG.ew_w_lo = { ...CONFIG.ew_w, target: 15000, simpErr: 0.05, tex: () => 512, nTex: null };
CONFIG.nasams_lo = { ...CONFIG.nasams, target: 12000, simpErr: 0.05, tex: () => 512, nTex: null, groups: (c) => nasamsPart(c, false) }; // NASAMS: дальняя — 12 тыс., крышки закрыты
CONFIG.tor_lo = { ...CONFIG.tor, src: `${DL}/Свои/Тор-М1/tor_lo.glb`, tex: () => 512, nTex: null, groups: (c) => torm2Part(c, false) }; // «Тор-М1»: дальняя сборщика (66 тыс.)
CONFIG.torm2_lo = { ...CONFIG.torm2, src: `${DL}/Свои/Тор-М2/torm2_lo.glb`, tex: () => 512, nTex: null, groups: (c) => torm2Part(c, false) }; // «Тор-М2»: дальняя сборщика (60 тыс.)
CONFIG.buk_lo = { ...CONFIG.buk, src: `${DL}/Свои/Бук-М1/buk_lo.glb`, tex: () => 512, nTex: null }; // «Бук-М1»: дальняя сборщика (69 тыс.)
// 9М38М1 на пусковой издали (дальше 400 м, как buk_lo; Mark 2026-11-03: «облегченные модели ракет бука для дальнего плана»): 8,9 тыс. → ≈ 1,2 тыс., цвет 256, без нормалей
CONFIG.s75_lo = { ...CONFIG.s75, src: `${DL}/Свои/С-75 (СМ-90) + 5Я23/s75_lo.glb`, tex: () => 512, nTex: null }; // С-75: дальняя сборщика (11,5 тыс.)
CONFIG.msl_s75_lo = { ...CONFIG.msl_s75, src: `${DL}/Свои/С-75 (СМ-90) + 5Я23/ракета/msl_s75_lo.glb`, tex: () => 256, nTex: null };
CONFIG.zu23_lo = { ...CONFIG.zu23, src: `${DL}/Свои/ЗУ-23-2/zu23_lo.glb`, tex: () => 512, nTex: null, groups: (c) => zu23Part(c, false) }; // ЗУ-23-2: дальняя сборщика
CONFIG.pk_zu23 = { ...CONFIG.zu23_lo, tex: () => 256 }; // стоянки объектов-сцен: дальняя сборщика целиком (bld)
CONFIG.s125_lo = { ...CONFIG.s125, src: `${DL}/Свои/С-125 (5П73) + 5В27/s125_lo.glb`, tex: () => 512, nTex: null }; // С-125: дальняя сборщика (10 тыс.)
CONFIG.msl_s125_lo = { ...CONFIG.msl_s125, src: `${DL}/Свои/С-125 (5П73) + 5В27/ракета/msl_s125_lo.glb`, tex: () => 256, nTex: null };
CONFIG.tunguska_lo = { ...CONFIG.tunguska, src: `${DL}/Свои/Тунгуска-2К22/tunguska_lo.glb`, tex: () => 512, nTex: null, groups: (c) => tunguskaPart(c, false) }; // дальняя сборщика (12 тыс.)
CONFIG.pantsir_lo = { ...CONFIG.pantsir, src: `${DL}/Свои/Панцирь-С1/pantsir_lo.glb`, tex: () => 512, nTex: null, groups: (c) => pantsirPart(c, false) }; // дальняя сборщика (14 тыс.)
CONFIG.kub_lo = { ...CONFIG.kub, src: `${DL}/Свои/2К12 Куб (2П25) + 3М9/kub_lo.glb`, tex: () => 512, nTex: null }; // «Куб»: дальняя сборщика (46 тыс.)
CONFIG.osa_lo = { ...CONFIG.osa, src: `${DL}/Свои/9К33М3 Оса-АКМ/osa_lo.glb`, tex: () => 512, nTex: null, groups: (c) => osaPart(c, false) }; // «Оса»: дальняя сборщика
CONFIG.msl_osa_lo = { ...CONFIG.msl_osa, src: `${DL}/Свои/9К33М3 Оса-АКМ/ракета/msl_osa_lo.glb`, tex: () => 256, nTex: null };
CONFIG.hawk_lo = { ...CONFIG.hawk, src: `${DL}/Свои/MIM-23 Hawk (M192 + MIM-23B)/hawk_lo.glb`, tex: () => 512, nTex: null }; // Hawk: дальняя сборщика
CONFIG.msl_hawk_lo = { ...CONFIG.msl_hawk, src: `${DL}/Свои/MIM-23 Hawk (M192 + MIM-23B)/ракета/msl_hawk_lo.glb`, tex: () => 256, nTex: null };
CONFIG.msl_kub_lo = { ...CONFIG.msl_kub, src: `${DL}/Свои/2К12 Куб (2П25) + 3М9/ракета/msl_kub_lo.glb`, target: 1500, simpErr: 0.01, tex: () => 256, nTex: null }; // 3М9 на пусковой издали
CONFIG.msl_buk_lo = { ...CONFIG.msl_buk, target: 1200, simpErr: 0.01, tex: () => 256, nTex: null };
CONFIG.chaparral_lo = { ...CONFIG.chaparral, src: `${DL}/Свои/Chaparral/chaparral_lo.glb`, tex: () => 512, nTex: null }; // Chaparral: дальняя сборщика
CONFIG.hawk21_lo = { ...CONFIG.hawk21, src: `${DL}/Свои/Hawk XXI/hawk21_lo.glb`, tex: () => 512, nTex: null }; // Hawk XXI: дальняя сборщика (15 тыс.)
CONFIG.strela10_lo = { ...CONFIG.strela10, src: `${DL}/Свои/Стрела-10/strela10_lo.glb`, tex: () => 512, nTex: null, groups: (c) => strela10Part(c, false) }; // «Стрела-10»: дальняя сборщика (60 тыс.)
CONFIG.avenger_lo = { ...CONFIG.avenger, src: `${DL}/Свои/Avenger/avenger_lo.glb`, tex: () => 512, nTex: null, groups: (c) => strela10Part(c, false) }; // Avenger: дальняя сборщика
CONFIG.rapier_lo = { ...CONFIG.rapier, src: `${DL}/Свои/Rapier/rapier_lo.glb`, tex: () => 512, nTex: null }; // Tracked Rapier: дальняя сборщика
CONFIG.msl_rapier_lo = { ...CONFIG.msl_rapier, target: 600, simpErr: 0.01 };
// ракеты на направляющих издали (как msl_buk_lo): MIM-72 Chaparral и AIM-120 Hawk XXI
CONFIG.msl_chaparral_lo = { ...CONFIG.msl_chaparral, target: 900, simpErr: 0.01, tex: () => 256, nTex: null };
CONFIG.msl_amraam_lo = { ...CONFIG.msl_amraam, target: 900, simpErr: 0.01, tex: () => 256, nTex: null };
// С-300 (своя): дальняя копия — облегчённая сборщиком (61 тыс.), цвет 512, без нормалей; домкраты и цилиндр — свои части (двигаются и вдали)
CONFIG.s300_lo = { ...CONFIG.s300, src: `${DL}/Свои/С-300/s300_lo.glb`, tex: () => 512, nTex: null, groups: (c) => s300Part(c, false) };
// С-400 — копия нашей С-300 (сборщик объектов, Свои/С-400, 2026-11-02; Mark: «с-400 готов»): те же узлы и шарниры (ПАСПОРТ.json), + запаска в корзине
// за кабинами (body_spare*), фары; окраска почти чёрная зелень; стёкла кабин и фар — BLEND. Ракета — 9М83 (models.js samMissile). Дальняя — s400_lo (76 тыс.)
CONFIG.s400 = { ...CONFIG.s300, src: `${DL}/Свои/С-400/s400.glb`, alpha: null }; // стёкла у сборщика уже BLEND
CONFIG.s400_lo = { ...CONFIG.s300_lo, src: `${DL}/Свои/С-400/s400_lo.glb`, alpha: null };
// Patriot — своя пусковая на MAN 8×8 (сборщик, Свои/Patriot, 2026-11-02; Mark: «пак-2 готов»): метры, нос −Z, земля y = 0, оси сборщика как есть;
// пакет на шарнире PACK_PIVOT (0; 2,6; 5,4) лежит, игра поднимает его на 38° (launchers.js PATRIOT); части — patriotPart: как у С-300 + подкос
// cyl_strut_* → cyl3…5 и секции мачты mast_s2…s4 → mast0…2 (в файле опущены); крышки lid_c<ряд><столбец> — рвущиеся (срываются при пуске).
// Атласы A, B — цвет 2048 / нормали 1024, C (мелочь) и W (колёса) — вдвое меньше; стекло кабины у сборщика непрозрачное — стеклом, как у С-300.
// Ревизия 2 (Mark: «модель Patriot (поворот) готова»): поворотная плита TURN_PIVOT (0; 2,125; 4,4) — ось башни tp, шарнир пакета — cp от неё (0; 0,475; 1)
CONFIG.patriot = { src: `${DL}/Свои/Patriot/patriot.glb`, scale: 1, nose: '-z', rulesIn: 'game', unit: true, own: true, tex: (m) => (/^PT_[CW]$/.test(m.name) ? 1024 : 2048),
  nTex: (m) => (/^PT_[CW]$/.test(m.name) ? 512 : 1024), pickMesh: /./, axisX: 0, axisZ: 0, ground: 0, hinge: [0, 2.6, 5.4], tpFix: [0, 2.125, 4.4], pack0: 0, tube: [0.85, 1.15],
  groups: (c) => patriotPart(c, true), alpha: { '^PT_glassF$': 0.85 } };
CONFIG.patriot_lo = { ...CONFIG.patriot, src: `${DL}/Свои/Patriot/patriot_lo.glb`, tex: () => 512, nTex: null, groups: (c) => patriotPart(c, false) }; // дальняя сборщика (82 тыс.)
// PAC-3 — своя пусковая (сборщик Patriot, Свои/PAC-3_пусковая, 2026-11-02; Mark: «модель PAC-3 готова»): тягач HEMTT M983 + полуприцеп с M903,
// опоры раскинуты (в файле — боевое положение), плита TURN_PIVOT (0; 1,7; 7,15), пакет PACK_PIVOT — (0; 0,45; 1) от неё (в мире 0; 2,15; 8,15), 4 контейнера
// по 4 ячейки, у каждой своя рвущаяся крышка; окраска «Б» (смешанная: зелёные тягач, рама, левая пара; песочные правая пара и опоры). Атласы — как у Patriot
CONFIG.pac3 = { ...CONFIG.patriot, src: `${DL}/Свои/PAC-3_пусковая/pac3.glb`, tex: (m) => (/^P3_[CW]$/.test(m.name) ? 1024 : 2048), nTex: (m) => (/^P3_[CW]$/.test(m.name) ? 512 : 1024),
  hinge: [0, 2.15, 8.15], tpFix: [0, 1.7, 7.15], tube: [0.85, 1.15], alpha: { '^P3_glassF$': 0.85 } };
CONFIG.pac3_lo = { ...CONFIG.pac3, src: `${DL}/Свои/PAC-3_пусковая/pac3_lo.glb`, tex: () => 512, nTex: null, groups: (c) => patriotPart(c, false) };
// ракета PAC-3 MSE (Свои/PAC-3): 5,2 м, Ø 0,29, нос −Z; рули P3_fin0…3 «+» → fin0…3 (не складываются)
CONFIG.msl_pac3 = { src: `${DL}/Свои/PAC-3/msl_pac3.glb`, scale: 1, nose: '-z', own: true, tex: () => 1024, nTex: () => 512, pickMesh: /./,
  groups: (c) => { const f = c.path.match(/(^|\/)P3_fin(\d)/); return f ? 'fin' + f[2] : 'body'; } };
// «РЛС на вершине»: дальняя копия сборщика (25 тыс., без мелочи deco_props), цвет 512, без нормалей; узлы — те же
CONFIG.site_radar_lo = { ...CONFIG.site_radar, src: `${DL}/Свои/РЛС на вершине/radar_site_lo.glb`, tex: () => 512, nTex: null };
CONFIG.site_heli_lo = { ...CONFIG.site_heli, src: `${DL}/Свои/Вертолётная площадка/heli_site_lo.glb`, tex: () => 512, nTex: null }; // «Ведьмина поляна»: дальняя сборщика (21 тыс., без ограды и палаток)
CONFIG.site_ammo_city_lo = { ...CONFIG.site_ammo_city, src: `${DL}/Свои/Склад боеприпасов/ammo_city_lo.glb`, tex: (m) => (m.name === 'tile_conc' ? 256 : 512), nTex: null }; // склад: дальняя сборщика (24 тыс., без ограды и мелочи)
// «Арсенал в ущелье» (зима, w_ammo) — из того же набора (Свои/Арсенал в ущелье, 2026-10-28): те же материалы, окраска «зима» (снег кладёт игра); +останец со штольнями
CONFIG.site_ammo_w = { ...CONFIG.site_ammo_city, src: `${DL}/Свои/Арсенал в ущелье/arsenal.glb` };
CONFIG.site_ammo_w_lo = { ...CONFIG.site_ammo_city_lo, src: `${DL}/Свои/Арсенал в ущелье/arsenal_lo.glb` };
// склад «Фонарь Джека» (осень, a_farm) — из того же набора (Свои/Фонарь Джека, 2026-10-28): хранилища, бывшие коровники, окраска «после дождей»
// весь неразрушаемый декор deco_* — одной частью 'deco' (кроме deco_trees: у елей зимой свой снег): игра склеивает меши одной части по материалу —
// у склада горючего было 63 вызова отрисовки вблизи и 58 издали против 41 / 36 у склада боеприпасов (ревью 2026-10-28); у прежних сцен — при их перевыпуске
const siteGroups = (c) => { const n = c.path.split('/').pop().replace(/\.\d+$/, ''); return /^deco_/.test(n) && !/^deco_trees/.test(n) ? 'deco' : n; };
CONFIG.site_ammo_a = { ...CONFIG.site_ammo_city, src: `${DL}/Свои/Фонарь Джека/jack.glb`, groups: siteGroups };
CONFIG.site_ammo_a_lo = { ...CONFIG.site_ammo_city_lo, src: `${DL}/Свои/Фонарь Джека/jack_lo.glb`, groups: siteGroups };
// «Склад горючего» (город, oil) — второй сборщик (Свои/Склад горючего, 2026-10-28), свой набор: материалы F_A / F_B / F_glassF + те же tile_conc / tile_mesh
CONFIG.site_fuel_city = { ...CONFIG.site_ammo_city, src: `${DL}/Свои/Склад горючего/fuel_city.glb`, groups: siteGroups, colors: { '^tile_conc$': [0.84, 0.84, 0.82], '^F_glassF$': [0.08, 0.1, 0.11] } };
CONFIG.site_fuel_city_lo = { ...CONFIG.site_ammo_city_lo, src: `${DL}/Свои/Склад горючего/fuel_city_lo.glb`, groups: siteGroups, colors: CONFIG.site_fuel_city.colors };
CONFIG.site_fuel_w = { ...CONFIG.site_fuel_city, src: `${DL}/Свои/Склад ГСМ зима/fuel_w.glb` }; // зимний «Склад ГСМ» (w_fuel) — из того же набора
CONFIG.site_fuel_w_lo = { ...CONFIG.site_fuel_city_lo, src: `${DL}/Свои/Склад ГСМ зима/fuel_w_lo.glb` };
// «Парк бронетехники» (город, stad) — первый сборщик, набор военного городка: + бесшовная tile_po2 (плиты ограды ПО-2, 1024)
CONFIG.site_park_city = { ...CONFIG.site_ammo_city, src: `${DL}/Свои/Парк бронетехники/park_city.glb`, groups: siteGroups, tex: (m) => ({ tile_conc: 1024, tile_mesh: 512, tile_po2: 1024 })[m.name] || 2048 };
CONFIG.site_park_city_lo = { ...CONFIG.site_ammo_city_lo, src: `${DL}/Свои/Парк бронетехники/park_city_lo.glb`, groups: siteGroups };
CONFIG.site_fuel_a = { ...CONFIG.site_fuel_city, src: `${DL}/Свои/Болотный огонь/fuel_a.glb` }; // склад ГСМ «Болотный огонь» (осень, a_peat) — из набора склада горючего
CONFIG.site_fuel_a_lo = { ...CONFIG.site_fuel_city_lo, src: `${DL}/Свои/Болотный огонь/fuel_a_lo.glb` };
CONFIG.site_garr_w = { ...CONFIG.site_park_city, src: `${DL}/Свои/Военный городок/garr_w.glb` }; // «Военный городок» (зима, w_garr) — из набора парка
CONFIG.site_garr_w_lo = { ...CONFIG.site_park_city_lo, src: `${DL}/Свои/Военный городок/garr_w_lo.glb` };
CONFIG.site_cp_w = { ...CONFIG.site_fuel_city, src: `${DL}/Свои/Командный пункт/cp_w.glb` }; // «Командный пункт» (зима, w_cp) — набор КП второго сборщика (материалы F_*)
CONFIG.site_cp_w_lo = { ...CONFIG.site_fuel_city_lo, src: `${DL}/Свои/Командный пункт/cp_w_lo.glb` };
CONFIG.site_garr_a = { ...CONFIG.site_park_city, src: `${DL}/Свои/Пугало/vil_a.glb` }; // гарнизон «Пугало» (осень, a_vil) — из набора парка, «после дождей»
CONFIG.site_garr_a_lo = { ...CONFIG.site_park_city_lo, src: `${DL}/Свои/Пугало/vil_a_lo.glb` };
CONFIG.site_cp_a = { ...CONFIG.site_fuel_city, src: `${DL}/Свои/Погост/cp_a.glb` }; // КП «Погост» (осень, a_mon) — набор КП, стена монастыря, «камуфляж»
CONFIG.site_cp_a_lo = { ...CONFIG.site_fuel_city_lo, src: `${DL}/Свои/Погост/cp_a_lo.glb` };
CONFIG.site_cp_city = { ...CONFIG.site_fuel_city, src: `${DL}/Свои/КП город/cp_city.glb` }; // «Командный пункт» в городе (gov) — набор КП, «выгоревший»
CONFIG.site_cp_city_lo = { ...CONFIG.site_fuel_city_lo, src: `${DL}/Свои/КП город/cp_city_lo.glb` };
CONFIG.site_wreck_a = { ...CONFIG.site_park_city, src: `${DL}/Свои/Костяной овраг/wreck_a.glb` }; // рембаза «Костяной овраг» (осень, a_wreck) — из набора парка, «после дождей»
CONFIG.site_wreck_a_lo = { ...CONFIG.site_park_city_lo, src: `${DL}/Свои/Костяной овраг/wreck_a_lo.glb` };
CONFIG.site_air = { ...CONFIG.site_park_city, src: `${DL}/Свои/Аэродром город/air.glb` }; // «Военный аэродром» (город, air) — первый сборщик, набор парка + аэродромные постройки, «свежий»
CONFIG.site_air_lo = { ...CONFIG.site_park_city_lo, src: `${DL}/Свои/Аэродром город/air_lo.glb` };
CONFIG.site_tv_city = { ...CONFIG.site_fuel_city, src: `${DL}/Свои/Узел связи/tv_city.glb` }; // «Узел связи» (город, tv) — набор КП, башня 192 м (верх падает — city.js SITES fall)
CONFIG.site_tv_city_lo = { ...CONFIG.site_fuel_city_lo, src: `${DL}/Свои/Узел связи/tv_city_lo.glb` };
CONFIG.site_air_w = { ...CONFIG.site_air, src: `${DL}/Свои/Авиабаза зима/air_w.glb` }; // «Авиабаза» (зима, w_air) — аэродромный набор первого сборщика, «зима»
CONFIG.site_air_w_lo = { ...CONFIG.site_air_lo, src: `${DL}/Свои/Авиабаза зима/air_w_lo.glb` };
// «Железнодорожный узел» (зима, w_rail) — второй сборщик: + бесшовная tile_gravel (щебень путей и площадок)
CONFIG.site_rail_w = { ...CONFIG.site_fuel_city, src: `${DL}/Свои/Ж-д узел зима/rail_w.glb`, tex: (m) => ({ tile_conc: 1024, tile_mesh: 512, tile_gravel: 1024 })[m.name] || 2048 };
CONFIG.site_rail_w_lo = { ...CONFIG.site_fuel_city_lo, src: `${DL}/Свои/Ж-д узел зима/rail_w_lo.glb` };
// «ГЭС на плотине» (зима, w_dam) — первый сборщик, новый набор ГЭС: + бесшовная tile_dam (бетон плотины, 1024)
CONFIG.site_dam_w = { ...CONFIG.site_park_city, src: `${DL}/Свои/ГЭС зима/dam_w.glb`, tex: (m) => ({ tile_conc: 1024, tile_mesh: 512, tile_po2: 1024, tile_dam: 1024 })[m.name] || 2048 };
CONFIG.site_dam_w_lo = { ...CONFIG.site_park_city_lo, src: `${DL}/Свои/ГЭС зима/dam_w_lo.glb` };
// «Военно-морская база» (город, port) — второй сборщик, наборы склада горючего, КП и ж/д узла + корабли
CONFIG.site_port = { ...CONFIG.site_fuel_city, src: `${DL}/Свои/Порт город/port.glb` };
CONFIG.site_port_lo = { ...CONFIG.site_fuel_city_lo, src: `${DL}/Свои/Порт город/port_lo.glb` };
// дальние сцены (Mark 2026-11-25: «упрощённые модели должны повторять габариты, форму и цвет оригиналов»): из подробной, без мелочи до 1 м, силуэт - в пределах 0,2 м
if (Deno.env.get('SITE_LO')) for (const k of Object.keys(CONFIG).filter((q) => /^site_.*_lo$/.test(q))) { const hi = CONFIG[k.replace(/_lo$/, '')]; CONFIG[k] = { ...CONFIG[k], src: hi.src, minPart: +Deno.env.get('SITE_MIN') || 1, simpKeep: /tile_mesh/, simplify: 0.01, simpAbs: +Deno.env.get('SITE_LO') }; }
// машины: дальние копии (_lo, ~1000 треуг.) — для движения на дорогах дальше 250 м
// самолёты, вертолёты и ЗУ-23 на стоянках объектов-сцен (SITES place, «Военный аэродром»): лёгкие копии pk_* ~4 тыс. треугольников (полные — 3–256 тыс.:
// 16 самолётов, 2 вертолёта и 3 ЗУ-23 на аэродроме дали бы ~2 млн треугольников и сотни вызовов отрисовки вблизи)
for (const k of ['su30', 'mig29', 'e_su24', 'e_su25', 'f16', 'f18', 'e_f15e', 'e_a10', 'e_su34', 'e_mig31', 'h_mi24', 'h_ah64', 'h_mi8', 'h_uh60']) CONFIG[`pk_${k}`] = { ...CONFIG[k], target: 4000, simpErr: 0.05, tex: () => 256, nTex: null, ...(k === 'e_mig31' ? { groups: undefined } : {}) };
// «Авиа бой», онлайн: дальние копии чужих самолётов (_rl ~8 тыс. треугольников, одна текстура 512): до 11 чужих бортов рядом - полные модели
// (100-230 тыс. и десятки вызовов каждая) телефон не тянет (замер 2026-12-01); полная модель - только вблизи
for (const k of ['e_su25', 'e_yak38', 'e_mig27', 'e_su17', 'e_su24', 'e_mig21n', 'e_mig23', 'mig29', 'e_su33', 'e_su34', 'e_su27', 'su30', 'e_mig29k', 'e_mig31', 'e_su35', 'e_su57', 'e_a10', 'e_f100', 'e_etendard', 'e_f111', 'e_f5', 'e_draken', 'e_mirage_f1', 'e_f4', 'e_viggen', 'e_mirage', 'f16', 'e_f18c', 'e_f15e', 'f18', 'e_gripen', 'e_rafale', 'e_typhoon', 'e_f35', 'e_f22'])
  if (CONFIG[k]) CONFIG[`${k}_rl`] = { ...CONFIG[k], target: 8000, simpErr: 0.05, tex: () => 512, nTex: null, ...(CONFIG[k].groups ? { groups: undefined } : {}) };
for (const k of ['compact', 'coupe', 'hatch', 'van', 'offroad', 'pickup', 'sedan', 'sport', 'suv', 'wagon', 'police']) CONFIG[`c_${k}_lo`] = { ...CONFIG[`c_${k}`], target: 1000, simpErr: 0.05, tex: () => 128 };
// дальние копии противника «Летки» (_lo): вдали тонкие крылья можно упрощать сильнее — дефектов не видно, а треугольников в разы меньше
for (const [k, t] of [['e_mig21', 3000], ['e_mig31', 9000], ['e_su57', 7000], ['e_tu22m3', 7000], ['e_gripen', 3000], ['e_f22', 4000], ['e_f35', 9000]]) CONFIG[k + '_lo'] = { ...CONFIG[k], target: t, simpErr: 0.05, tex: () => 256, nTex: null, ...(k === 'e_f35' || k === 'e_f22' || k === 'e_tu22m3' || k === 'e_mig31' ? { groups: undefined } : k === 'e_su57' ? { groups: (c) => (/(^|\/)pylon_/.test(c.path) ? null : 'body') } /* пилоны съёмные */ : {}) };
// часть лежит вдоль оси пакета: H — петля (z, y), A — направление оси (z, y), across — полутолщина, along — от и до
function axis(c, H, A, across, a0, a1) { const dz = c.ctr[2] - H[0], dy = c.ctr[1] - H[1], al = dz * A[0] + dy * A[1]; return Math.abs(dz * A[1] - dy * A[0]) < across && al > a0 && al < a1; }
// оси модели → оси игры (x вправо, y вверх, нос в −Z)
const AX = { '+x': (x, y, z) => [z, y, -x], '+z': (x, y, z) => [-x, y, -z], '-z': (x, y, z) => [x, y, z], '-x': (x, y, z) => [-z, y, x] };

// нос задан вектором [fx, fz] в осях модели (модель лежит повёрнутой): вперёд → −Z, вправо → +X
const axFwd = ([fx, fz]) => { const l = Math.hypot(fx, fz); fx /= l; fz /= l; const rx = -fz, rz = fx; return (x, y, z) => [x * rx + z * rz, y, -(x * fx + z * fz)]; };
// cfg.skin — скинированные меши (лопасти мельницы на костях): позиции и нормали по позе покоя, как велит glTF (мировая матрица кости × обратная bind-матрица)
const m4mul = (a, b) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const m4trs = (n) => { if (n.matrix) return n.matrix.slice(); const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1]; };
function skinPrims(g, prims) {
  const J = g.json, W = {}, walk = (i, M) => { const w = m4mul(M, m4trs(J.nodes[i])); W[i] = w; (J.nodes[i].children || []).forEach((c) => walk(c, w)); };
  J.scenes[J.scene || 0].nodes.forEach((r) => walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  for (const p of prims) {
    const n = J.nodes[p.node]; if (n.skin === undefined) continue;
    const sk = J.skins[n.skin], ia = J.accessors[sk.inverseBindMatrices], ib = J.bufferViews[ia.bufferView], o0 = g.bin.byteOffset + (ib.byteOffset || 0) + (ia.byteOffset || 0);
    const ibm = new Float32Array(g.bin.buffer.slice(o0, o0 + ia.count * 64)), jm = sk.joints.map((j, k) => m4mul(W[j], Array.from(ibm.subarray(k * 16, k * 16 + 16))));
    const at = J.meshes[n.mesh].primitives[p.prim].attributes, JT = accessor(g, at.JOINTS_0).data, WT = accessor(g, at.WEIGHTS_0).data, P0 = accessor(g, at.POSITION).data, N0 = at.NORMAL !== undefined ? accessor(g, at.NORMAL).data : null;
    for (let v = 0; v < P0.length / 3; v++) {
      let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0;
      for (let c = 0; c < 4; c++) { const w = WT[v * 4 + c]; if (!w) continue; const M = jm[JT[v * 4 + c]], a = P0[v * 3], b = P0[v * 3 + 1], d = P0[v * 3 + 2];
        x += w * (M[0] * a + M[4] * b + M[8] * d + M[12]); y += w * (M[1] * a + M[5] * b + M[9] * d + M[13]); z += w * (M[2] * a + M[6] * b + M[10] * d + M[14]);
        if (N0) { const A = N0[v * 3], B = N0[v * 3 + 1], C = N0[v * 3 + 2]; nx += w * (M[0] * A + M[4] * B + M[8] * C); ny += w * (M[1] * A + M[5] * B + M[9] * C); nz += w * (M[2] * A + M[6] * B + M[10] * C); } }
      p.P[v * 3] = x; p.P[v * 3 + 1] = y; p.P[v * 3 + 2] = z;
      if (N0) { const l = Math.hypot(nx, ny, nz) || 1; p.N[v * 3] = nx / l; p.N[v * 3 + 1] = ny / l; p.N[v * 3 + 2] = nz / l; }
    }
  }
}
// ── гусеницы: замкнутая лента по осевой линии — выпуклая оболочка окружностей колёс (circles: [z, y, радиус осевой линии]), сверху срезана на y = top ──
// (верх прячется под полкой корпуса); звенья с шагом pitch: плита t × w, два грунтозацепа снаружи; links: false — гладкая лента из длинных плит (дальняя копия)
function orientedBox(M, c, ax, h) {
  for (let i = 0; i < 3; i++) for (const sgn of [1, -1]) {
    const j = (i + 1) % 3, k = (i + 2) % 3, nrm = ax[i].map((v) => v * sgn), base = M.pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) M.pos.push(...[0, 1, 2].map((d) => c[d] + nrm[d] * h[i] + ax[j][d] * a * h[j] + ax[k][d] * b * h[k])), M.nor.push(...nrm);
    const P0 = (q) => M.pos.slice((base + q) * 3, (base + q) * 3 + 3), A = P0(0), B = P0(1), C = P0(2), e1 = B.map((v, d) => v - A[d]), e2 = C.map((v, d) => v - A[d]);
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], fl = cr[0] * nrm[0] + cr[1] * nrm[1] + cr[2] * nrm[2] < 0;
    M.idx.push(...(fl ? [base, base + 2, base + 1, base, base + 3, base + 2] : [base, base + 1, base + 2, base, base + 2, base + 3]));
  }
}
function buildTracks(T) {
  const pts = [];
  for (const [z, y, r] of T.circles) for (let q = 0; q < 72; q++) { const a = q / 72 * 2 * Math.PI; pts.push([z + r * Math.cos(a), y + r * Math.sin(a)]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const q of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...pts].reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  let hull = [...lo.slice(0, -1), ...up.slice(0, -1)]; // против часовой стрелки в осях (z, y)
  // срез сверху: Сазерленд — Ходжман по y ≤ top
  const clip = []; for (let q = 0; q < hull.length; q++) { const a = hull[q], b = hull[(q + 1) % hull.length], ia = a[1] <= T.top, ib = b[1] <= T.top;
    if (ia) clip.push(a); if (ia !== ib) { const f = (T.top - a[1]) / (b[1] - a[1]); clip.push([a[0] + (b[0] - a[0]) * f, T.top]); } }
  hull = clip;
  const edges = hull.map((a, q) => { const b = hull[(q + 1) % hull.length]; return { a, b, l: Math.hypot(b[0] - a[0], b[1] - a[1]) }; }), L = edges.reduce((n, e) => n + e.l, 0);
  const at = (s) => { s = ((s % L) + L) % L; for (const e of edges) { if (s <= e.l) return [e.a[0] + (e.b[0] - e.a[0]) * s / e.l, e.a[1] + (e.b[1] - e.a[1]) * s / e.l]; s -= e.l; } return hull[0]; };
  const n = Math.max(8, Math.round(L / (T.links ? T.pitch : 0.3))), p = L / n, out = [];
  for (const sg of [1, -1]) {
    const M = { group: 'body', paint: 'track', mat: -1, keep: true, forceGlass: false, pos: [], nor: [], uv: [], idx: [], tc: [], hasUv: false };
    for (let i = 0; i < n; i++) {
      const c = at((i + 0.5) * p), a = at(i * p), b = at((i + 1) * p), tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tz = (b[0] - a[0]) / tl, ty = (b[1] - a[1]) / tl;
      const et = [0, ty, tz], en = [0, -tz, ty], ex = [1, 0, 0], C0 = [sg * T.xc, c[1], c[0]]; // наружу — (n_z, n_y) = (ty, −tz)
      const half = T.links ? p * 0.47 : tl * 0.53;
      orientedBox(M, C0, [ex, et, en], [T.w / 2, half, T.t / 2]);
      if (T.links) for (const o of [-0.26, 0.26]) orientedBox(M, [C0[0], C0[1] + et[1] * p * o + en[1] * (T.t / 2 + 0.0175), C0[2] + et[2] * p * o + en[2] * (T.t / 2 + 0.0175)], [ex, et, en], [T.w * 0.46, p * 0.06, 0.0175]);
    }
    out.push(M);
  }
  console.log(`  гусеницы: лента ${L.toFixed(2)} м, звеньев ${n} на борт${T.links ? '' : ' (гладкая)'}, ${out.reduce((q, m) => q + m.idx.length / 3, 0)} треугольников`);
  return out;
}
// pose - боевая поза из паспорта сборщика до сборки: { узел: { r: [ось узла 'x'|'y'|'z', градусы], t: [dx, dy, dz] в осях родителя } }
function poseGlb(g, pose) {
  if (!pose) return g;
  for (const [name, P] of Object.entries(pose)) {
    const n = g.json.nodes.find((q) => q.name === name); if (!n) throw new Error('pose: нет узла ' + name); if (n.matrix) throw new Error('pose: у узла ' + name + ' матрица');
    if (P.r) { const h = P.r[1] * Math.PI / 360, s = Math.sin(h), b = [P.r[0] === 'x' ? s : 0, P.r[0] === 'y' ? s : 0, P.r[0] === 'z' ? s : 0, Math.cos(h)], [x, y, z, w] = n.rotation || [0, 0, 0, 1];
      n.rotation = [w * b[0] + x * b[3] + y * b[2] - z * b[1], w * b[1] - x * b[2] + y * b[3] + z * b[0], w * b[2] + x * b[1] - y * b[0] + z * b[3], w * b[3] - x * b[0] - y * b[1] - z * b[2]]; }
    if (P.t) n.translation = (n.translation || [0, 0, 0]).map((v, k) => v + P.t[k]);
  }
  return g;
}
async function prepare(name, views) {
  let cfg = CONFIG[name], g = poseGlb(readGlb(Deno.readFileSync(srcOf(cfg.src))), cfg.pose), J = g.json, prims = flatten(g, { raw: !!cfg.raw }).filter((p) => (!cfg.pickMesh || cfg.pickMesh.test(p.path)) && !(cfg.dropMat && cfg.dropMat.test(((J.materials || [])[p.material] || {}).name || ''))) /* dropMat — материалы долой (линии рёбер SketchUp) */, ax = cfg.axes || (cfg.fwd ? axFwd(cfg.fwd) : AX[cfg.nose]);
  if (cfg.skin) skinPrims(g, prims);
  // rulesIn: 'game' — правила частей (groups / remove), hinge и просмотр — в осях игры (метры, нос в −Z, без центровки)
  if (cfg.rulesIn === 'game') for (const p of prims) {
    for (let i = 0; i < p.P.length; i += 3) { const v = ax(p.P[i], p.P[i + 1], p.P[i + 2]); p.P[i] = v[0] * cfg.scale; p.P[i + 1] = v[1] * cfg.scale; p.P[i + 2] = v[2] * cfg.scale; }
    if (p.N) for (let i = 0; i < p.N.length; i += 3) { const v = ax(p.N[i], p.N[i + 1], p.N[i + 2]); p.N[i] = v[0]; p.N[i + 1] = v[1]; p.N[i + 2] = v[2]; }
  }
  const tx = cfg.rulesIn === 'game' ? (x, y, z) => [x, y, z] : ax, tsc = cfg.rulesIn === 'game' ? 1 : cfg.scale;
  // copyParts — недостающие у автора детали копией соседних: [{ sel(c) — какие части (c: ctr, size, mat — в осях правил), offs: [[dx, dy, dz], …] }]
  // (у «Бука-М3» в двух колонках нет нижнего ТПК — копия нижнего из первой колонки со сдвигом)
  if (cfg.copyParts) for (const p of prims) {
    const { comp, list } = components(p.P, p.I, 0.001), want = new Map();
    for (const c of list) { c.ctr = c.max.map((v, k) => (v + c.min[k]) / 2); c.size = c.max.map((v, k) => v - c.min[k]); c.mat = p.material; c.path = p.path; for (const cp of cfg.copyParts) if (cp.sel(c)) want.set(c.id, cp.offs); }
    if (!want.size) continue;
    const P = [...p.P], N = p.N ? [...p.N] : null, UV = p.UV ? [...p.UV] : null, I = [...p.I];
    for (const [id, offs] of want) for (const o of offs) {
      const map = new Map();
      for (let t = 0; t < p.I.length / 3; t++) { if (comp[t] !== id) continue;
        for (let k = 0; k < 3; k++) { const v = p.I[t * 3 + k]; if (!map.has(v)) { map.set(v, P.length / 3); P.push(p.P[v * 3] + o[0], p.P[v * 3 + 1] + o[1], p.P[v * 3 + 2] + o[2]); if (N) N.push(p.N[v * 3], p.N[v * 3 + 1], p.N[v * 3 + 2]); if (UV) UV.push(p.UV[v * 2], p.UV[v * 2 + 1]); } I.push(map.get(v)); } }
    }
    p.P = Float32Array.from(P); if (N) p.N = Float32Array.from(N); if (UV) p.UV = Float32Array.from(UV); p.I = Uint32Array.from(I);
  }
  // raiseSel — поднятая сборка (направляющая с ракетой у «Искандера») поворачивается вокруг шарнира: { sel(c) — какие части (c: ctr, size, path — в осях правил, после copyParts),
  // hinge: [y, z] — ось шарнира вдоль X через эту точку (оси правил, метры, до центровки), angle — рад: (y, z) → (y·cos − z·sin, y·sin + z·cos) }
  if (cfg.raiseSel) for (const p of prims) {
    const { comp, list } = components(p.P, p.I, 0.001), want = new Set(), { sel, hinge: [hy, hz], angle } = cfg.raiseSel, co = Math.cos(angle), si = Math.sin(angle);
    for (const c of list) { c.ctr = c.max.map((v, k) => (v + c.min[k]) / 2); c.size = c.max.map((v, k) => v - c.min[k]); c.mat = p.material; c.path = p.path; if (sel(c)) want.add(c.id); }
    if (!want.size) continue;
    const vs = new Set(); for (let t = 0; t < comp.length; t++) if (want.has(comp[t])) for (let k = 0; k < 3; k++) vs.add(p.I[t * 3 + k]);
    for (const v of vs) { const y = p.P[v * 3 + 1] - hy, z = p.P[v * 3 + 2] - hz; p.P[v * 3 + 1] = hy + y * co - z * si; p.P[v * 3 + 2] = hz + y * si + z * co;
      if (p.N) { const ny = p.N[v * 3 + 1], nz = p.N[v * 3 + 2]; p.N[v * 3 + 1] = ny * co - nz * si; p.N[v * 3 + 2] = ny * si + nz * co; } }
  }
  // --groups: только осмотр разбивки (в осях модели): корпус серый, башня красная, пакет синий, убранное не рисуется
  if (Deno.args.includes('--groups')) {
    const P = [], I = [], C = []; let b = 0, cnt = {};
    for (const p of prims) {
      const { comp, list } = components(p.P, p.I, 0.001), gid = new Map();
      for (const c of list) { c.ctr = c.max.map((v, k) => (v + c.min[k]) / 2); c.size = c.max.map((v, k) => v - c.min[k]); c.mat = p.material; c.path = p.path; gid.set(c.id, Math.max(...c.size) * tsc < (cfg.minPart || 0) ? null : cfg.groups ? cfg.groups(c) : 'body'); }
      if (Deno.env.get('LSALL')) for (const c of list) if (Math.max(...c.size) * tsc > +(Deno.env.get('LSALL') || 0.3) && c.min[1] > +(Deno.env.get('LSY') || -1e9)) console.log('  деталь', gid.get(c.id), 'мат', c.mat, 'ц', c.ctr.map((v) => v.toFixed(2)).join(' '), 'р', c.size.map((v) => v.toFixed(2)).join(' ')); // LSALL=0.3 LSY=2 — детали крупнее 0,3 м выше y=2
      for (const x of p.P) P.push(x);
      const triG = (t) => { if (!cfg.perTri) return gid.get(comp[t]); const c = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }; for (let k = 0; k < 3; k++) { const v = p.I[t * 3 + k] * 3; for (let d = 0; d < 3; d++) { c.min[d] = Math.min(c.min[d], p.P[v + d]); c.max[d] = Math.max(c.max[d], p.P[v + d]); } } c.ctr = c.max.map((v, k) => (v + c.min[k]) / 2); c.size = c.max.map((v, k) => v - c.min[k]); return cfg.groups(c); };
      for (let t = 0; t < p.I.length / 3; t++) { const gname = triG(t); if (!gname) continue; cnt[gname] = (cnt[gname] || 0) + 1; I.push(p.I[t * 3] + b, p.I[t * 3 + 1] + b, p.I[t * 3 + 2] + b); C.push({ body: [175, 175, 180], turret: [215, 95, 85], cradle: [80, 105, 220], missile: [60, 190, 90] , radar: [235, 205, 40], rotor: [215, 95, 85], rotor2: [230, 150, 60], trotor: [80, 105, 220], mark: [235, 205, 40] }[String(gname).split('#')[0]]); }
      b += p.P.length / 3;
    }
    // RADROT=1.57 — антенну обзора повернуть вокруг её оси (как в игре: центр нижних 15 % по высоте) — видно, что не поехало с ней
    if (cfg.radarRaise && !Deno.env.get('NORAISE')) { const RC0 = [235, 205, 40], vs0 = new Set(); for (let t = 0; t < C.length; t++) if (C[t] && C[t][0] === RC0[0] && C[t][1] === RC0[1] && C[t][2] === RC0[2]) for (let k = 0; k < 3; k++) vs0.add(I[t * 3 + k]);
      const q = new Float32Array(vs0.size * 3), ids = [...vs0]; ids.forEach((v, j) => { q[j * 3] = P[v * 3]; q[j * 3 + 1] = P[v * 3 + 1]; q[j * 3 + 2] = P[v * 3 + 2]; });
      raiseX(q, null, cfg.radarRaise.hinge, cfg.radarRaise.angle); const o = cfg.radarRaise.offset || [0, 0, 0]; for (let j = 0; j < q.length; j += 3) { q[j] += o[0]; q[j + 1] += o[1]; q[j + 2] += o[2]; } ids.forEach((v, j) => { P[v * 3] = q[j * 3]; P[v * 3 + 1] = q[j * 3 + 1]; P[v * 3 + 2] = q[j * 3 + 2]; }); }
    if (Deno.env.get('RADROT')) {
      const RC = [235, 205, 40], vs = new Set(); for (let t = 0; t < C.length; t++) if (C[t] && C[t][0] === RC[0] && C[t][1] === RC[1] && C[t][2] === RC[2]) for (let k = 0; k < 3; k++) vs.add(I[t * 3 + k]);
      let y0 = 1e9, y1 = -1e9; for (const v of vs) { y0 = Math.min(y0, P[v * 3 + 1]); y1 = Math.max(y1, P[v * 3 + 1]); }
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const v of vs) if (P[v * 3 + 1] <= y0 + (y1 - y0) * 0.15) { x0 = Math.min(x0, P[v * 3]); x1 = Math.max(x1, P[v * 3]); z0 = Math.min(z0, P[v * 3 + 2]); z1 = Math.max(z1, P[v * 3 + 2]); }
      const ax = (x0 + x1) / 2, az = (z0 + z1) / 2, a = +Deno.env.get('RADROT'), c = Math.cos(a), sn = Math.sin(a);
      for (const v of vs) { const x = P[v * 3] - ax, z = P[v * 3 + 2] - az; P[v * 3] = ax + x * c + z * sn; P[v * 3 + 2] = az - x * sn + z * c; }
      console.log(`  антенна: ось x ${ax.toFixed(2)} z ${az.toFixed(2)}, повёрнута на ${a}`);
    }
    const dir = Deno.args[Deno.args.indexOf('--groups') + 1], mk = cfg.hinge ? [cfg.hinge] : [];
    const bb = bbox(Float32Array.from(P)); console.log(name, 'треугольников по группам', JSON.stringify(cnt), 'габариты', bb.mn.map((v) => v.toFixed(2)).join(' '), '…', bb.mx.map((v) => v.toFixed(2)).join(' '));
    for (const v of ['front', 'side', 'top']) writePpm(`${dir}/g_${name}_${v}.ppm`, render(Float32Array.from(P), Uint32Array.from(I), (t) => C[t], { view: v, w: +(Deno.env.get('GW') || 900), h: +(Deno.env.get('GH') || 520), marks: mk }));
    return;
  }
  const byMat = new Map(); let removed = 0;
  // dedupe — двойные грани SketchUp: две совпадающие плоскости (лицевая «белая» и обратная с текстурой) при двусторонней отрисовке
  // перебивают друг друга (белые пятна). Из совпадающих треугольников остаётся тот, у материала которого есть текстура (иначе — первый)
  const dup = new Map(); // prim → Set номеров треугольников долой
  if (cfg.dedupe) {
    // оценка материала: с текстурой — лучше, светлее и «белое» в имени — хуже (белая лицевая сторона SketchUp — заглушка)
    const score = (pi) => { const m = (J.materials || [])[prims[pi].material] || {}, pb = m.pbrMetallicRoughness || {}, f = pb.baseColorFactor || [1, 1, 1, 1];
      return (pb.baseColorTexture ? 2 : 0) + (1 - (f[0] + f[1] + f[2]) / 3) - (/white|^material(_\d+)?$/i.test(m.name || '') ? 1.5 : 0); };
    const best = new Map();
    const q = (v) => Math.round(v * 2000);
    prims.forEach((p, pi) => { for (let t = 0; t < p.I.length / 3; t++) {
      const k = [0, 1, 2].map((j) => { const v = p.I[t * 3 + j] * 3; return `${q(p.P[v])},${q(p.P[v + 1])},${q(p.P[v + 2])}`; }).sort().join('|');
      const cur = best.get(k);
      if (!cur) { best.set(k, [pi, t]); continue; }
      const [bi, bt] = cur, drop = score(pi) > score(bi) ? [bi, bt] : [pi, t];
      if (drop[0] === bi) best.set(k, [pi, t]);
      if (!dup.has(drop[0])) dup.set(drop[0], new Set()); dup.get(drop[0]).add(drop[1]);
    } });
    let n = 0; for (const v of dup.values()) n += v.size; console.log(`  двойных граней убрано: ${n}`);
  }
  for (const [pi, p] of prims.entries()) {
    let keep = null;
    if (cfg.pick) {
      const { comp, list } = components(p.P, p.I, 0.001), B = cfg.pick, sel = new Set();
      for (const c of list) { const ctr = c.max.map((v, k) => (v + c.min[k]) / 2); if (ctr.every((v, k) => v >= B[k] && v <= B[k + 3])) sel.add(c.id); }
      keep = (t) => sel.has(comp[t]);
    } else if (cfg.groups && cfg.perTri) {
      const gs = [], small = new Set();
      if (cfg.minPart) { const { comp, list } = components(p.P, p.I, 0.001); for (const c of list) if (Math.max(...c.max.map((v, k) => v - c.min[k])) * tsc < cfg.minPart) small.add(c.id); for (let t = 0; t < comp.length; t++) if (small.has(comp[t])) small.add(-1 - t); }
      // perTriComp — правилу нужна и связная деталь треугольника (cc — середина её рамки): тарелка «Тора» — детали у её центра
      const CC = cfg.perTriComp ? components(p.P, p.I, 0.001) : null, ccOf = CC && new Map(CC.list.map((q) => [q.id, q.max.map((v, k) => (v + q.min[k]) / 2)]));
      for (let t = 0; t < p.I.length / 3; t++) {
        const c = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9], v: CC ? [] : null, cc: CC ? ccOf.get(CC.comp[t]) : null }; // v — три вершины (крышки ячеек «Тора»: грань целиком в рамке; только при perTriComp)
        for (let k = 0; k < 3; k++) { const v = p.I[t * 3 + k] * 3; if (c.v) c.v.push([p.P[v], p.P[v + 1], p.P[v + 2]]); for (let d = 0; d < 3; d++) { c.min[d] = Math.min(c.min[d], p.P[v + d]); c.max[d] = Math.max(c.max[d], p.P[v + d]); } }
        c.ctr = c.max.map((v, k) => (v + c.min[k]) / 2); c.size = c.max.map((v, k) => v - c.min[k]); c.mat = p.material; c.path = p.path; gs.push(small.has(-1 - t) ? null : cfg.groups(c));
      }
      p.group = (t) => gs[t]; p.comp = Int32Array.from(gs, (g2) => (String(g2).split('#')[0] === 'cradle' ? 1 : 0)); keep = (t) => !!gs[t];
    } else if (cfg.groups) {
      const { comp, list } = components(p.P, p.I, 0.001), gid = new Map();
      // мелочь (болты, заклёпки, ручки) меньше minPart — долой: на упрощение она почти не поддаётся
      for (const c of list) { c.ctr = c.max.map((v, k) => (v + c.min[k]) / 2); c.size = c.max.map((v, k) => v - c.min[k]); c.mat = p.material; c.path = p.path; gid.set(c.id, Math.max(...c.size) * tsc < (cfg.minPart || 0) ? null : cfg.groups(c)); }
      p.group = (t) => gid.get(comp[t]); p.comp = comp; keep = (t) => !!gid.get(comp[t]);
      // glassPart(c) — эта часть — стекло, хоть материал у неё общий с другими (у Gripen «Glass» — и фонарь, и огни на крыле)
      if (cfg.glassPart) { const gs = new Set(list.filter((c) => cfg.glassPart(c)).map((c) => c.id)); p.glassT = (t) => gs.has(comp[t]); }
    } else if (cfg.remove) {
      const { comp, list } = components(p.P, p.I, cfg.scale < 0.1 ? 0.5 : 0.001), drop = new Set();
      list.forEach((c, i) => { c.size = c.max.map((v, k) => v - c.min[k]); c.ctr = c.max.map((v, k) => (v + c.min[k]) / 2); c.mat = p.material; c.path = p.path; if (cfg.remove(c, i)) drop.add(c.id); });
      keep = (t) => !drop.has(comp[t]);
    }
    // камуфляж: краска «#camo» — узор рисует игра (models.js, шейдер по координатам точки: пятна с ровными краями, не по
    // треугольникам сетки); в файле — основной цвет схемы. Части с краской «#…» и материалы из skip — без камуфляжа
    if (cfg.camo) { const g0 = p.group || (() => 'body'), mn = ((J.materials || [])[p.material] || {}).name || '', sk = cfg.camo.skip && cfg.camo.skip.test(mn);
      p.group = (t) => { const g = g0(t); return !g || sk || String(g).includes('#') ? g : g + '#camo'; }; }
    // cutZ: [z0, z1] — оставить треугольники с центром в этих пределах по длине (оси правил): головная часть ракеты и т. п.
    if (cfg.cutZ) { const k0 = keep, [z0, z1] = cfg.cutZ; keep = (t) => { if (k0 && !k0(t)) return false; for (let k = 0; k < 3; k++) { const z = p.P[p.I[t * 3 + k] * 3 + 2]; if (z < z0 || z > z1) return false; } return true; }; } // все три вершины внутри: длинные грани корпуса не торчат «иглами»
    const remaps = new Map();
    for (let t = 0; t < p.I.length / 3; t++) {
      if ((keep && !keep(t)) || (dup.has(pi) && dup.get(pi).has(t))) { removed++; continue; }
      // группа «часть#краска» (groups у моделей без текстур): своя краска части — цвет из cfg.colors по имени «материал#краска»
      const fg = !!(p.glassT && p.glassT(t)), g0 = p.group ? p.group(t) : 'body', [grp, paint] = String(g0).split('#'), key = `${g0}|${p.material}${fg ? '|g' : ''}`;
      let M = byMat.get(key); if (!M) byMat.set(key, M = { group: grp, paint, mat: p.material, mname: (J.materials && J.materials[p.material] && J.materials[p.material].name) || '', forceGlass: fg, pos: [], nor: [], uv: [], idx: [], tc: [], hasUv: !!p.UV });
      let remap = remaps.get(key); if (!remap) remaps.set(key, remap = new Int32Array(p.P.length / 3).fill(-1));
      if (p.comp) M.tc.push(`${p.node}.${p.prim}:${p.comp[t]}`);
      for (let k = 0; k < 3; k++) {
        const v = p.I[t * 3 + k];
        if (remap[v] < 0) {
          remap[v] = M.pos.length / 3;
          const [x, y, z] = tx(p.P[v * 3], p.P[v * 3 + 1] - (cfg.centerY || 0), p.P[v * 3 + 2]);
          M.pos.push(x * tsc, y * tsc, z * tsc);
          const n = p.N ? tx(p.N[v * 3], p.N[v * 3 + 1], p.N[v * 3 + 2]) : [0, 1, 0]; M.nor.push(...n);
          if (M.hasUv) M.uv.push(p.UV ? p.UV[v * 2] : 0, p.UV ? p.UV[v * 2 + 1] : 0);
        }
        M.idx.push(remap[v]);
      }
    }
  }
  // swing — консоли крыла (материал cfg.swing.mat) поворачиваются вокруг вертикальных шарниров на ±pivot[0] от оси axisX, z = pivot[1], на угол ang: передняя кромка идёт вперёд (меньше стреловидность)
  if (cfg.swing) { const { mat, axisX: a0, pivot: [pd, pz], ang } = cfg.swing, co = Math.cos(ang), si = Math.sin(ang), mats = [].concat(mat); // mat — номер материала или список (у B-1B левая и правая консоли — разные материалы)
    for (const m of byMat.values()) if (mats.includes(m.mat)) {
      for (let i = 0; i < m.pos.length; i += 3) { const sg = m.pos[i] > a0 ? 1 : -1, px = a0 + sg * pd, dx = m.pos[i] - px, dz = m.pos[i + 2] - pz;
        m.pos[i] = px + dx * co + sg * dz * si; m.pos[i + 2] = pz - sg * dx * si + dz * co;
        const nx = m.nor[i], nz = m.nor[i + 2]; m.nor[i] = nx * co + sg * nz * si; m.nor[i + 2] = -sg * nx * si + nz * co; } }
  }
  // renorm — нормали заново по треугольникам (у вывернутых граней SketchUp нормаль смотрит против обхода вершин — грань пересвечена)
  if (cfg.renorm) for (const m of byMat.values()) {
    const N = new Float64Array(m.pos.length);
    for (let i = 0; i < m.idx.length; i += 3) {
      const a = m.idx[i] * 3, b = m.idx[i + 1] * 3, c = m.idx[i + 2] * 3, P = m.pos;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; m.nor[i] = N[i] / l; m.nor[i + 1] = N[i + 1] / l; m.nor[i + 2] = N[i + 2] / l; }
  }
  // crease: N° — у моделей из STL каждая вершина у треугольника своя (грани «плоские», файл огромный): сварить совпадающие
  // вершины и сгладить нормали между гранями с углом меньше N° (острые рёбра остаются острыми)
  if (cfg.crease) for (const m of byMat.values()) {
    const cosA = Math.cos(cfg.crease * Math.PI / 180), P = m.pos, I = m.idx, nT = I.length / 3, FN = new Float64Array(nT * 3);
    for (let t = 0; t < nT; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; FN[t * 3] = nx / l; FN[t * 3 + 1] = ny / l; FN[t * 3 + 2] = nz / l;
    }
    const q = 1e4, pk = new Map(), pid = new Int32Array(P.length / 3);
    for (let i = 0; i < pid.length; i++) { const k = Math.round(P[i * 3] * q) + ',' + Math.round(P[i * 3 + 1] * q) + ',' + Math.round(P[i * 3 + 2] * q); let id = pk.get(k); if (id === undefined) pk.set(k, id = pk.size); pid[i] = id; }
    const faces = Array.from({ length: pk.size }, () => []);
    for (let t = 0; t < nT; t++) for (let j = 0; j < 3; j++) faces[pid[I[t * 3 + j]]].push(t);
    const pos = [], nor = [], uv = [], idx = [], vm = new Map();
    for (let t = 0; t < nT; t++) for (let j = 0; j < 3; j++) {
      const v = I[t * 3 + j], p = pid[v]; let nx = 0, ny = 0, nz = 0;
      for (const f of faces[p]) if (FN[f * 3] * FN[t * 3] + FN[f * 3 + 1] * FN[t * 3 + 1] + FN[f * 3 + 2] * FN[t * 3 + 2] >= cosA) { nx += FN[f * 3]; ny += FN[f * 3 + 1]; nz += FN[f * 3 + 2]; }
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const k = p + ':' + Math.round(nx * 64) + ',' + Math.round(ny * 64) + ',' + Math.round(nz * 64) + (m.hasUv ? ':' + Math.round(m.uv[v * 2] * 4096) + ',' + Math.round(m.uv[v * 2 + 1] * 4096) : '');
      let o = vm.get(k);
      if (o === undefined) { vm.set(k, o = pos.length / 3); pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nor.push(nx, ny, nz); if (m.hasUv) uv.push(m.uv[v * 2], m.uv[v * 2 + 1]); }
      idx.push(o);
    }
    m.pos = pos; m.nor = nor; m.uv = uv; m.idx = idx;
  }
  // rotorR: { rotor: R } — лопасти растянуть по радиусу до реального Ø (у модели авторская ошибка: винт короче фюзеляжа); от ступицы (cfg.hubs, оси правил, метры):
  // втулка (10 % радиуса) не трогается, дальше длина растёт линейно, хорда — пропорционально (только x и z), высота лопастей и нормали — как были
  if (cfg.rotorR) for (const [g, R1] of Object.entries(cfg.rotorR)) {
    const h = cfg.hubs[g]; let R0 = 0; for (const m of byMat.values()) if (m.group === g) for (let i = 0; i < m.pos.length; i += 3) R0 = Math.max(R0, Math.hypot(m.pos[i] - h[0], m.pos[i + 2] - h[2]));
    const r0 = R0 * 0.1, k = (R1 - r0) / (R0 - r0); console.log(`  винт ${g}: радиус ${R0.toFixed(2)} → ${R1} м (растяжка ×${k.toFixed(3)})`);
    for (const m of byMat.values()) if (m.group === g) for (let i = 0; i < m.pos.length; i += 3) { const a = m.pos[i] - h[0], b = m.pos[i + 2] - h[2], r = Math.hypot(a, b); if (r <= r0) continue; const f = (r0 + (r - r0) * k) / r; m.pos[i] = h[0] + a * f; m.pos[i + 2] = h[2] + b * f; }
  }
  // центр: по длине — середина, по высоте — ось фюзеляжа (centerY) или середина габаритов; у комплексов — земля y = 0,
  // центр по корпусу
  const all = bbox(Float32Array.from([...byMat.values()].flatMap((m) => m.pos)));
  // centerBody (вертолёты): центр — по корпусу без винтов (части, чьи имена не подходят под шаблон), по высоте тоже; axisX — x оси фюзеляжа (в осях правил)
  const bodyB = cfg.unit ? bbox(Float32Array.from([...byMat.values()].filter((m) => m.group === 'body').flatMap((m) => m.pos))) : cfg.centerBody ? bbox(Float32Array.from([...byMat.values()].filter((m) => !cfg.centerBody.test(m.group)).flatMap((m) => m.pos))) : all;
  const dz = cfg.shift ? cfg.shift[2] : cfg.axisZ !== undefined ? cfg.axisZ : (bodyB.mn[2] + bodyB.mx[2]) / 2, dy = cfg.shift ? cfg.shift[1] : cfg.unit ? (cfg.ground !== undefined ? cfg.ground : all.mn[1]) : cfg.centerBody ? (bodyB.mn[1] + bodyB.mx[1]) / 2 : cfg.centerY !== undefined ? 0 : (all.mn[1] + all.mx[1]) / 2, dx = cfg.shift ? cfg.shift[0] : cfg.axisX !== undefined ? cfg.axisX : cfg.pick || cfg.pickMesh || cfg.unit || cfg.centerX ? (bodyB.mn[0] + bodyB.mx[0]) / 2 : 0;
  for (const m of byMat.values()) for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] -= dx; m.pos[i + 1] -= dy; m.pos[i + 2] -= dz; }
  if (cfg.centerBody) {
    console.log(`  центровка: сдвиг ${[dx, dy, dz].map((v) => v.toFixed(3)).join(' ')} (из осей правил: точка − сдвиг = точка в модели)`);
    console.log(`  корпус без винтов: длина ${(bodyB.mx[2] - bodyB.mn[2]).toFixed(2)} м, ширина ${(bodyB.mx[0] - bodyB.mn[0]).toFixed(2)} м, высота ${(bodyB.mx[1] - bodyB.mn[1]).toFixed(2)} м`);
    for (const [g, h] of Object.entries(cfg.hubs || {})) { let R = 0; for (const m of byMat.values()) if (m.group === g) for (let i = 0; i < m.pos.length; i += 3) { const a = m.pos[i] - (h[0] - dx), b = m.pos[i + 1] - (h[1] - dy), c = m.pos[i + 2] - (h[2] - dz); R = Math.max(R, g === 'trotor' ? Math.hypot(b, c) : Math.hypot(a, c)); } if (R) console.log(`  винт ${g}: радиус ${R.toFixed(2)} м, Ø ${(2 * R).toFixed(2)} м`); }
  }
  // addBoxes (вертолёты без подвесок у автора): свои прямоугольные детали — крылышки, балки — в осях модели ПОСЛЕ центровки, метры:
  // { c: [x, y, z], s: [длина по x, толщина по y, хорда по z], mirror: true — и зеркально (−x), paint — краска (cfg.colors['#paint']) }
  if (cfg.addBoxes) for (const [bi, b] of cfg.addBoxes.entries()) for (const sg of b.mirror ? [1, -1] : [1]) {
    const M = { group: 'body', paint: b.paint || 'box', mat: -1, forceGlass: false, pos: [], nor: [], uv: [], idx: [], tc: [], hasUv: false }, [hx, hy, hz] = b.s.map((v) => v / 2);
    for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const u = nx ? [0, 1, 0] : [1, 0, 0], v = nx ? [0, 0, 1] : ny ? [0, 0, 1] : [0, 1, 0], h = [hx, hy, hz], base = M.pos.length / 3;
      for (const [a, c2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = [0, 1, 2].map((d) => (nx ? [nx, 0, 0] : ny ? [0, ny, 0] : [0, 0, nz])[d] * h[d] + u[d] * a * h[d] + v[d] * c2 * h[d]); M.pos.push(sg * q[0] + b.c[0] * sg, q[1] + b.c[1], q[2] + b.c[2]); M.nor.push(sg * nx, ny, nz); }
      // обход вершин — против часовой стрелки, если смотреть снаружи (у «зеркальной» половины и у граней −x / +y он выходил наоборот: коробка выглядела вывернутой)
      const P0 = (k) => M.pos.slice((base + k) * 3, (base + k) * 3 + 3), A = P0(0), B = P0(1), Cc = P0(2), e1 = B.map((v, d) => v - A[d]), e2 = Cc.map((v, d) => v - A[d]);
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], fl = cr[0] * sg * nx + cr[1] * ny + cr[2] * nz < 0;
      M.idx.push(...(fl ? [base, base + 2, base + 1, base, base + 3, base + 2] : [base, base + 1, base + 2, base, base + 2, base + 3]));
    }
    byMat.set(`box${bi}${sg}`, M);
  }
  // tracks — гусеницы комплекса (у автора нет): по бортам x = ±xc, лента звеньями (links) или гладкая; тёмная краска #track, часть body (в осях правил, затем центровка)
  if (cfg.tracks) buildTracks(cfg.tracks).forEach((M, i) => { for (let k = 0; k < M.pos.length; k += 3) { M.pos[k] -= dx; M.pos[k + 1] -= dy; M.pos[k + 2] -= dz; } byMat.set(`track${i}`, M); });
  if (cfg.groups && cfg.unit) articulate(cfg, byMat, [dx, dy, dz], cfg.rulesIn === 'game' ? (x, y, z) => [x / cfg.scale, y / cfg.scale, z / cfg.scale] : ax);
  SABS = cfg.simpAbs || 0; /* допуск в метрах, а не в долях размера: силуэт одинаково точен у домика и у всей ограды */ SIMP_ERR = cfg.simpErr || 0.05; WELD = cfg.weld || 1e-4; CLUSTER = !!cfg.cluster; LOCK = !!cfg.lockBorder; SKEEP = cfg.simpKeep || null;
  // PREPARE_SIMP — проба упрощения без правки конфига: 'none' — без него; 'доля:ошибка[:lock]' — своя доля, ошибка (доля размера), lock — края
  // открытых листов закреплены (стенд tools/airdef-models/house-compare.html, 2026-10-27)
  const PS = Deno.env.get('PREPARE_SIMP');
  if (PS === 'none') { cfg = { ...cfg }; delete cfg.simplify; delete cfg.target; } else if (PS) { const [r, e, l, kp] = PS.split(':'); cfg = { ...cfg, simplify: +r, target: undefined }; SIMP_ERR = +e || SIMP_ERR; LOCK = l === 'lock'; SKEEP = kp ? new RegExp(kp) : SKEEP; } // 4-е поле — материалы без упрощения
  // target — бюджет треугольников (упрощение до него, но не дальше допустимой ошибки SIMP_ERR — форма не мнётся); simplify — доля
  if (cfg.target || cfg.simplify) {
    let total = 0; for (const m of byMat.values()) if (!m.keep) total += m.idx.length / 3;
    const ratio = cfg.target ? Math.min(1, cfg.target / total) : cfg.simplify;
    if (ratio < 0.98) await simplifyAll(byMat, ratio);
  }
  console.log(`${name}: убрано треугольников ${removed}; длина ${(all.mx[2] - all.mn[2]).toFixed(2)} м, размах ${(all.mx[0] - all.mn[0]).toFixed(2)} м, высота ${(all.mx[1] - all.mn[1]).toFixed(2)} м`);

  // материалы и текстуры
  const tmp = await Deno.makeTempDir(), chunks = [], views_ = [], accs = [], images = [], textures = [], materials = [], meshes = [], nodes = [];
  let off = 0;
  const add = (arr, target) => { const b = arr instanceof Uint8Array ? arr : new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); chunks.push(b); const pad = (4 - (b.length % 4)) % 4; if (pad) chunks.push(new Uint8Array(pad)); views_.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target ? { target } : {}) }); off += b.length + pad; return views_.length - 1; };
  const texCache = new Map(); let texBytes = 0;
  async function texture(ti, size, png = false, data = false) { // png — с прозрачностью (листья, вырезка по альфе); data — данные, а не цвет: без перекраски texVf
    const key = `${J.textures[ti].source}:${size}:${png}:${data}`; if (texCache.has(key)) return texCache.get(key); // одна картинка у нескольких текстур (материалов) — один файл
    const im = J.images[J.textures[ti].source], bv = J.bufferViews[im.bufferView];
    const ext = im.mimeType === 'image/jpeg' ? 'jpg' : 'png';
    Deno.writeFileSync(`${tmp}/t.${ext}`, g.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
    const of = png ? 'o.png' : 'o.jpg';
    let srcT = `${tmp}/t.${ext}`; // texVf — фильтр ffmpeg для перекраски (у прототипа Су-34 грунт жёлтый → серо-голубой строевой)
    const vf = data ? null : typeof cfg.texVf === 'function' ? cfg.texVf(J.textures[ti].source) : cfg.texVf; // функция — свой фильтр у каждой картинки (по номеру в исходнике)
    if (vf) { await new Deno.Command('ffmpeg', { args: ['-loglevel', 'error', '-y', '-i', srcT, '-vf', vf, `${tmp}/f.png`] }).output(); srcT = `${tmp}/f.png`; }
    // PREPARE_HI - картинка исходного размера (не больше 4096) и качество выше: версия «Максимальные текстуры» (hi-textures.js)
    const HI = !!Deno.env.get('PREPARE_HI'); if (HI) { const d = new TextDecoder().decode((await new Deno.Command('sips', { args: ['-g', 'pixelWidth', '-g', 'pixelHeight', srcT], stdout: 'piped', stderr: 'null' }).output()).stdout).match(/pixel\w+: (\d+)/g) || []; size = Math.min(4096, Math.max(...d.map((x) => +x.split(': ')[1]), 16)); }
    await new Deno.Command('sips', { args: png ? ['-s', 'format', 'png', '-Z', String(size), srcT, '--out', `${tmp}/${of}`] : ['-s', 'format', 'jpeg', '-s', 'formatOptions', HI ? '90' : '80', '-Z', String(size), srcT, '--out', `${tmp}/${of}`], stdout: 'null', stderr: 'null' }).output();
    const jpg = Deno.readFileSync(`${tmp}/${of}`); texBytes += jpg.length;
    images.push({ bufferView: add(jpg), mimeType: png ? 'image/png' : 'image/jpeg' }); textures.push({ sampler: 0, source: images.length - 1 });
    texCache.set(key, textures.length - 1); return textures.length - 1;
  }
  let tris = 0;
  for (const m of byMat.values()) {
    const mi = m.mat;
    if (!m.idx.length) continue;
    const src = (J.materials || [])[mi] || { name: 'default', pbrMetallicRoughness: {} }, sg = src.extensions && src.extensions.KHR_materials_pbrSpecularGlossiness;
    // spec/gloss (как у F/A-18): diffuse → baseColor
    const pbr = sg ? { baseColorFactor: sg.diffuseFactor, baseColorTexture: sg.diffuseTexture } : src.pbrMetallicRoughness || {};
    // cutout — полупрозрачное (листья на картах) рисуем вырезкой по альфе, с текстурой PNG; без него BLEND — стекло
    // стекло — только полупрозрачное с «стеклянным» именем (фонарь, окна, линзы): многие авторы ставят BLEND на всё подряд (гусеницы «Тора»,
    // корпус «Вербы», крыша хаты) — без этого правила такие части выходили белыми «стёклами» без текстуры. cfg.glass — свои имена стёкол
    const GLASS = /glass|стекл|canopy|window|visor|lens|fonar|фонар/i, nm = src.name || '';
    // alpha — { имя: α }: непрозрачный материал сборщика — стеклом с этой прозрачностью (С-300: стёкла кабин и фар — как у С-400)
    const AL = cfg.alpha && Object.entries(cfg.alpha).find(([re]) => new RegExp(re).test(nm));
    if (AL) pbr.baseColorFactor = [...(pbr.baseColorFactor || [1, 1, 1]).slice(0, 3), AL[1]];
    const blend = src.alphaMode === 'BLEND' || !!AL, solid = !!(cfg.opaque && cfg.opaque.test(nm));
    const glass = m.forceGlass || !!(cfg.glassAny && cfg.glassAny.test(nm)) || (blend && !solid && !cfg.cutout && (GLASS.test(nm) || !!(cfg.glass && cfg.glass.test(nm))));
    const cut = blend && !solid && !glass; // остальное полупрозрачное — вырезкой по альфе: заборы и наклейки сохраняют дыры, корпуса — текстуру
    // colors — свои цвета материалов по имени (у модели без текстур цвета бывают «служебные»)
    const nmP = (src.name || '') + (m.paint ? '#' + m.paint : '');
    const CL = cfg.camo ? { '#camo$': CAMO_BASE[cfg.camo.scheme], ...(cfg.colors || {}) } : cfg.colors;
    const own = CL && Object.entries(CL).find(([re]) => new RegExp(re).test(nmP));
    const mat = { name: nmP, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: own ? [...own[1], 1] : pbr.baseColorFactor || [1, 1, 1, 1], metallicFactor: 0.3, roughnessFactor: 0.6 } };
    if (glass) mat.alphaMode = 'BLEND';
    if (m.forceGlass) mat.pbrMetallicRoughness.baseColorFactor = [0.3, 0.36, 0.42, 0.35]; // своё стекло — тонированное, полупрозрачное
    // стекло без своего цвета (белое непрозрачное по умолчанию) — тонированное; glassColor — свой цвет стекла модели (у F-35 — золотистый)
    if (glass && cfg.glassColor) mat.pbrMetallicRoughness.baseColorFactor = cfg.glassColor;
    else if (glass && !m.forceGlass && !pbr.baseColorFactor) mat.pbrMetallicRoughness.baseColorFactor = [0.3, 0.36, 0.42, 0.35];
    if (src.alphaMode === 'MASK' || cut) { mat.alphaMode = 'MASK'; mat.alphaCutoff = cfg.cutoff ?? src.alphaCutoff ?? 0.5; } // cutoff — свой порог (тонкая хвоя: ниже, чтобы не «облезала»)
    if (pbr.baseColorTexture && m.hasUv && !glass && !(cfg.noTex && cfg.noTex.test(nm))) /* noTex — без текстуры (растянутая по торцам выгорает) */ mat.pbrMetallicRoughness.baseColorTexture = { index: await texture(pbr.baseColorTexture.index, cfg.tex(src), mat.alphaMode === 'MASK') };
    // карта нормалей (у своих моделей запечена в Blender): PNG без потерь, размер cfg.nTex; у дальних копий (nTex: null) её нет
    if (src.normalTexture && m.hasUv && !glass && cfg.nTex) mat.normalTexture = { index: await texture(src.normalTexture.index, cfg.nTex(src), true), scale: src.normalTexture.scale ?? 1 };
    // карта блеска (paint.js): G шероховатость, B металл; PNG без потерь, тот же размер, что у нормалей; у дальних копий (nTex: null) её нет
    if (pbr.metallicRoughnessTexture && m.hasUv && !glass && cfg.nTex && !cfg.noOrm) { /* noOrm - без карты металличности (её читает только краска самолётов, paint.js) */ mat.pbrMetallicRoughness.metallicRoughnessTexture = { index: await texture(pbr.metallicRoughnessTexture.index, cfg.nTex(src), true, true) }; mat.pbrMetallicRoughness.metallicFactor = 1; mat.pbrMetallicRoughness.roughnessFactor = 1; }
    materials.push(mat);
    const pos = new Float32Array(m.pos), b = bbox(pos), n = pos.length / 3, attrs = {};
    accs.push({ bufferView: add(pos, 34962), componentType: 5126, count: n, type: 'VEC3', min: b.mn, max: b.mx }); attrs.POSITION = accs.length - 1;
    accs.push({ bufferView: add(new Float32Array(m.nor), 34962), componentType: 5126, count: n, type: 'VEC3' }); attrs.NORMAL = accs.length - 1;
    if (mat.pbrMetallicRoughness.baseColorTexture || mat.normalTexture || mat.pbrMetallicRoughness.metallicRoughnessTexture) { accs.push({ bufferView: add(new Float32Array(m.uv), 34962), componentType: 5126, count: n, type: 'VEC2' }); attrs.TEXCOORD_0 = accs.length - 1; }
    const ix = n < 65536 ? Uint16Array.from(m.idx) : Uint32Array.from(m.idx);
    accs.push({ bufferView: add(ix, 34963), componentType: n < 65536 ? 5123 : 5125, count: m.idx.length, type: 'SCALAR' });
    // hubs: { rotor: [x, y, z], … } — центр втулки винта (в осях правил, до центровки): в extras меша — models.js вращает вокруг неё
    const hub = cfg.hubs && cfg.hubs[m.group];
    meshes.push({ name: `${m.group || 'body'}|${glass ? 'glass' : nmP}`, primitives: [{ attributes: attrs, indices: accs.length - 1, material: materials.length - 1 }], ...(hub ? { extras: { hub: hub.map((v, d) => +(v - [dx, dy, dz][d]).toFixed(4)) } } : {}) });
    nodes.push({ name: meshes[meshes.length - 1].name, mesh: meshes.length - 1 });
    tris += m.idx.length / 3;
  }
  const json = { asset: { version: '2.0', generator: 'fortuna airdef prepare.js' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors: accs, bufferViews: views_,
    buffers: [{ byteLength: off }], images, samplers: [{ magFilter: 9729, minFilter: 9987 }], textures, materials };
  let js = new TextEncoder().encode(JSON.stringify(json)); const jp = (4 - (js.length % 4)) % 4; if (jp) js = new Uint8Array([...js, ...new Array(jp).fill(32)]);
  const total = 28 + js.length + off, glb = new Uint8Array(total), dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, js.length, true); dv.setUint32(16, 0x4e4f534a, true); glb.set(js, 20);
  let o = 20 + js.length; dv.setUint32(o, off, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8;
  for (const c of chunks) { glb.set(c, o); o += c.length; }
  // PREPARE_OUT — папка для готового файла вместо games/airdef/models/ (превью кандидата: tools/airdef-models/preview-candidate.js)
  const dir = Deno.env.get('PREPARE_OUT') ? Deno.env.get('PREPARE_OUT').replace(/\/?$/, '/') : new URL('../../games/airdef/models/', import.meta.url).pathname; await Deno.mkdir(dir, { recursive: true });
  Deno.writeFileSync(`${dir}${name}.glb`, glb);
  console.log(`→ models/${name}.glb: ${(total / 1024).toFixed(0)} КБ (текстуры ${(texBytes / 1024).toFixed(0)} КБ, ${textures.length} шт.), материалов ${materials.length}, треугольников ${tris}`);
  if (views) {
    const P = [], I = []; let base = 0;
    for (const m of byMat.values()) { for (const x of m.pos) P.push(x); for (const k of m.idx) I.push(k + base); base += m.pos.length / 3; }
    for (const v of ['side', 'top', 'bottom', 'front', 'iso']) writePpm(`${tmp}/${name}_${v}.ppm`, render(Float32Array.from(P), Uint32Array.from(I), () => [190, 190, 196], { view: v, w: 900, h: 500 }));
    console.log('  виды:', tmp);
  }
}
// ── шарниры комплекса: башня — вокруг вертикали через центр её основания, пакет — вокруг оси hinge; пакет поворачивается
// так, чтобы его ось смотрела в −Z (угол места 0), — в игре его поднимает u.lel. Печатает данные для launchers.js.
// подъём сложенной антенны: поворот вокруг горизонтальной оси X через шарнир h (a > 0 — задняя часть уходит вверх)
function raiseX(pos, nor, h, a) {
  const c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < pos.length; i += 3) { const dy = pos[i + 1] - h[1], dz = pos[i + 2] - h[2]; pos[i + 1] = h[1] + dy * c + dz * s; pos[i + 2] = h[2] - dy * s + dz * c; }
  if (nor) for (let i = 0; i < nor.length; i += 3) { const y = nor[i + 1], z = nor[i + 2]; nor[i + 1] = y * c + z * s; nor[i + 2] = -y * s + z * c; }
}
function articulate(cfg, byMat, shift, ax) {
  const sub = (p) => [p[0] - shift[0], p[1] - shift[1], p[2] - shift[2]];
  if (cfg.radarRaise) { const h = sub(ax(...cfg.radarRaise.hinge).map((v) => v * cfg.scale)); const o = cfg.radarRaise.offset || [0, 0, 0]; for (const m of byMat.values()) if (m.group === 'radar') { raiseX(m.pos, m.nor, h, cfg.radarRaise.angle); for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] += o[0]; m.pos[i + 1] += o[1]; m.pos[i + 2] += o[2]; } } } // и сдвиг: на крышу башни
  // raise — часть group поворачивается вокруг оси X через hinge на angle (как radarRaise) и уходит в группу to (мачта NASAMS — поднята, в башне)
  if (cfg.raise) { const R = cfg.raise, h = sub(ax(...R.hinge).map((v) => v * cfg.scale)); let n = 0; for (const m of byMat.values()) if (m.group === R.group) { raiseX(m.pos, m.nor, h, R.angle); m.group = R.to; n += m.idx.length / 3; } console.log(`  поднято (${R.group} → ${R.to}): ${n} треугольников`); }
  const hinge = cfg.hinge ? sub(ax(...cfg.hinge).map((v) => v * cfg.scale)) : null;
  // ракеты на направляющих (группа missile) качаются вместе с пакетом
  // dish (тарелка «Тора») и lid0…7 (крышки его ячеек) — части башни: в её осях, игра двигает их сама
  // расчёт ПЗРК: th0…5 — головы наводчика по позам угла места (части башни), ca0…5 — его руки (части пакета, уже в осях пакета при угле 0);
  // второй номер — своя башня turret1 (ось tp1) и рука cs0…2 (шарнир hinge1) — в осях модели, без центровки (axisX, ground, axisZ — 0)
  if (cfg.tp1) for (const m of byMat.values()) if (m.group === 'turret1' || /^cs\d+$/.test(m.group)) { const o = m.group === 'turret1' ? cfg.tp1 : cfg.hinge1; for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] -= o[0]; m.pos[i + 1] -= o[1]; m.pos[i + 2] -= o[2]; } }
  const T = [...byMat.values()].filter((m) => m.group === 'turret' || m.group === 'radar' || m.group === 'dish' || m.group === 'barrels' || /^(cradle2|clink|brl|bru)$/.test(m.group) || m.group === 'rfold' || /^lid\d/.test(m.group) || /^th\d+$/.test(m.group)), K = [...byMat.values()].filter((m) => m.group === 'cradle' || m.group === 'missile' || /^ca\d+$/.test(m.group));
  if (!T.length && !K.length) return; // машина целиком
  if (!K.length && T.every((m) => m.group === 'radar')) return; // только антенна обзора без башни (Sentinel): в осях модели, игра крутит её вокруг оси опоры
  // основание башни: нижние 0,5 м её вершин
  const T0 = T.filter((m) => m.group === 'turret'); // основание — по самой башне (антенна обзора ось не сдвигает)
  let y0 = 1e9; for (const m of T0) for (let i = 1; i < m.pos.length; i += 3) y0 = Math.min(y0, m.pos[i]);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const m of T0) for (let i = 0; i < m.pos.length; i += 3) if (m.pos[i + 1] < y0 + 0.5) { x0 = Math.min(x0, m.pos[i]); x1 = Math.max(x1, m.pos[i]); z0 = Math.min(z0, m.pos[i + 2]); z1 = Math.max(z1, m.pos[i + 2]); }
  // башни нет (С-400) — ось поворота в петле пакета
  const tp = cfg.tpFix ? cfg.tpFix.slice() : T.length ? [(x0 + x1) / 2, y0, (z0 + z1) / 2] : hinge.slice(); // tpFix — ось башни задана (как печатается ниже), если расчёт её сдвигает
  // turretYaw — башня в модели развёрнута (пусковая смотрит вбок): поворачиваем башню, пакет и петлю вокруг вертикали
  // через центр основания башни в нулевое положение (как у three.js: x' = x·cos + z·sin, z' = −x·sin + z·cos)
  if (cfg.turretYaw) {
    const c = Math.cos(cfg.turretYaw), s = Math.sin(cfg.turretYaw);
    const ry = (a, i, o) => { const x = a[i] - o[0], z = a[i + 2] - o[2]; a[i] = o[0] + x * c + z * s; a[i + 2] = o[2] - x * s + z * c; };
    for (const m of [...T, ...K]) { for (let i = 0; i < m.pos.length; i += 3) ry(m.pos, i, tp); for (let i = 0; i < m.nor.length; i += 3) ry(m.nor, i, [0, 0, 0]); }
    if (hinge) ry(hinge, 0, tp);
  }
  if (!K.length) { for (const m of T) for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] -= tp[0]; m.pos[i + 1] -= tp[1]; m.pos[i + 2] -= tp[2]; } let top = -1e9; for (const m of T) for (let i = 1; i < m.pos.length; i += 3) top = Math.max(top, m.pos[i]); console.log(`  шарниры: башня tp [${tp.map((v) => +v.toFixed(2))}], пакета нет, верх башни +${top.toFixed(2)} м`); return; }
  // ось пакета — главная компонента вершин в плоскости (z, y)
  let n = 0, mz = 0, my = 0; for (const m of K) for (let i = 0; i < m.pos.length; i += 3) { n++; my += m.pos[i + 1]; mz += m.pos[i + 2]; } my /= n; mz /= n;
  let szz = 0, syy = 0, syz = 0; for (const m of K) for (let i = 0; i < m.pos.length; i += 3) { const a = m.pos[i + 2] - mz, b = m.pos[i + 1] - my; szz += a * a; syy += b * b; syz += a * b; }
  const th = 0.5 * Math.atan2(2 * syz, szz - syy); let ez = Math.cos(th), ey = Math.sin(th); if (ez > 0) { ez = -ez; ey = -ey; } // ось — вперёд (−Z)
  const el0 = cfg.pack0 !== undefined ? cfg.pack0 : Math.atan2(ey, -ez), ce = Math.cos(el0), se = Math.sin(el0);
  for (const m of T) for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] -= tp[0]; m.pos[i + 1] -= tp[1]; m.pos[i + 2] -= tp[2]; }
  const rot = (a, i, o) => { const y = a[i + 1] - o[1], z = a[i + 2] - o[2]; a[i] -= o[0]; a[i + 1] = y * ce + z * se; a[i + 2] = -y * se + z * ce; };
  for (const m of K) { for (let i = 0; i < m.pos.length; i += 3) rot(m.pos, i, hinge); for (let i = 0; i < m.nor.length; i += 3) rot(m.nor, i, [0, 0, 0]); }
  if (K.some((m) => m.group === 'missile')) { const f2 = (v) => +v.toFixed(2), cp2 = [hinge[0] - tp[0], hinge[1] - tp[1], hinge[2] - tp[2]].map(f2); console.log(`  шарниры: башня tp [${tp.map(f2)}], пакет cp [${cp2}] (от башни), угол пакета в модели ${(el0 * 57.3).toFixed(1)}°`); extractMissile(cfg, byMat); return; }
  // контейнеры: длинные цилиндры вдоль оси пакета (по частям меша) → центры слотов
  const parts = new Map();
  for (const m of K) for (let t = 0; t < m.idx.length / 3; t++) { const id = m.tc[t]; let b = parts.get(id); if (!b) parts.set(id, b = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] }); for (let k = 0; k < 3; k++) { const v = m.idx[t * 3 + k] * 3; for (let d = 0; d < 3; d++) { b.mn[d] = Math.min(b.mn[d], m.pos[v + d]); b.mx[d] = Math.max(b.mx[d], m.pos[v + d]); } } }
  if (Deno.args.includes('--debug')) for (const b of parts.values()) { const s2 = b.mx.map((v, d) => v - b.mn[d]); if (s2[2] > 2) console.log('   длинная часть', b.mn.map((v, d) => ((v + b.mx[d]) / 2).toFixed(2)).join(' '), 'размер', s2.map((v) => v.toFixed(2)).join(' ')); }
  const tubes = [];
  // контейнер — длинная часть с сечением 0,25–0,6 м; из перекрывающихся берётся самая «толстая» (корпус ТПК, а не ракета в нём)
  const [t0, t1] = cfg.tube || [0.25, 0.6];
  for (const b of parts.values()) { const s = b.mx.map((v, d) => v - b.mn[d]); if (s[2] > 1.2 && s[0] > t0 && s[0] < t1 && s[1] > t0 && s[1] < t1) tubes.push({ x: (b.mn[0] + b.mx[0]) / 2, y: (b.mn[1] + b.mx[1]) / 2, z: (b.mn[2] + b.mx[2]) / 2, len: s[2], r: Math.min(s[0], s[1]) / 2, a: s[0] * s[1] }); }
  const slots = []; for (const t of tubes.sort((a, b) => b.a - a.a)) if (!slots.some((q) => Math.hypot(q.x - t.x, q.y - t.y) < 0.25)) slots.push(t);
  slots.sort((a, b) => a.y - b.y || a.x - b.x);
  const f = (v) => +v.toFixed(2), cp = [hinge[0] - tp[0], hinge[1] - tp[1], hinge[2] - tp[2]].map(f);
  console.log(`  шарниры: башня tp [${tp.map(f)}], пакет cp [${cp}] (от башни), угол пакета в модели ${(el0 * 57.3).toFixed(1)}°`);
  console.log(`  контейнеры (${slots.length}): ${slots.map((t) => `[${f(t.x)}, ${f(t.y)}, ${f(t.z)}]`).join(', ')}; длина ${slots[0] ? f(slots[0].len) : '?'} м, радиус ${slots[0] ? f(slots[0].r) : '?'} м`);
}
// ракеты модели на направляющих: экземпляры — группы частей, перекрывающихся в сечении (x, y); первый — образец (центр в 0,
// нос в −Z), остальные выбрасываются, их центры — слоты. stage — доля маршевой ступени: хвост образца — отдельный ускоритель
function extractMissile(cfg, byMat) {
  const Ms = [...byMat.values()].filter((m) => m.group === 'missile'), parts = new Map();
  for (const m of Ms) for (let t = 0; t < m.idx.length / 3; t++) { const id = m.tc[t]; let b = parts.get(id); if (!b) parts.set(id, b = { id, mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] }); for (let k = 0; k < 3; k++) { const v = m.idx[t * 3 + k] * 3; for (let d = 0; d < 3; d++) { b.mn[d] = Math.min(b.mn[d], m.pos[v + d]); b.mx[d] = Math.max(b.mx[d], m.pos[v + d]); } } }
  // слияние частей в экземпляры по перекрытию сечений
  const L = [...parts.values()], par = L.map((_, i) => i), f = (i) => (par[i] === i ? i : (par[i] = f(par[i])));
  // экземпляры — по оси: центры сечений ближе 0,35 м; короткие куски (рули, крылья) потом — к ближайшей длинной ракете
  const ctr = (b) => [(b.mn[0] + b.mx[0]) / 2, (b.mn[1] + b.mx[1]) / 2];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = ctr(L[i]), b = ctr(L[j]); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < (cfg.instR || 0.35)) par[f(i)] = f(j); } // instR — ракеты стоят теснее 0,35 м
  const inst = new Map(); L.forEach((b, i) => { const r = f(i); let q = inst.get(r); if (!q) inst.set(r, q = { ids: new Set(), mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] }); q.ids.add(b.id); for (let d = 0; d < 3; d++) { q.mn[d] = Math.min(q.mn[d], b.mn[d]); q.mx[d] = Math.max(q.mx[d], b.mx[d]); } });
  let list = [...inst.values()].map((q) => ({ ...q, c: q.mn.map((v, d) => (v + q.mx[d]) / 2), len: q.mx[2] - q.mn[2] }));
  const maxLen = Math.max(...list.map((q) => q.len)), big = list.filter((q) => q.len > maxLen * 0.6);
  for (const q of list) if (!big.includes(q)) { let best = null, bd = 0.9; for (const b of big) { const d = Math.hypot(q.c[0] - b.c[0], q.c[1] - b.c[1]); if (d < bd) { bd = d; best = b; } } if (best) for (const id of q.ids) best.ids.add(id); }
  list = big.sort((a, b) => a.c[1] - b.c[1] || a.c[0] - b.c[0]);
  // образец — ближайший к tplNear [x, y] (если задан), иначе первый
  if (cfg.tplNear) list.sort((a, b) => Math.hypot(a.c[0] - cfg.tplNear[0], a.c[1] - cfg.tplNear[1]) - Math.hypot(b.c[0] - cfg.tplNear[0], b.c[1] - cfg.tplNear[1]));
  const tpl = list[0], zs = cfg.stage ? -tpl.len / 2 + tpl.len * cfg.stage : 1e9;
  // крылья и рули — отдельные детали пакета внутри габарита ракеты (короче половины её длины, ближе 0,9 м к оси) — к ракете;
  // у остальных экземпляров — долой вместе с ними
  const Ks = [...byMat.values()].filter((m) => m.group === 'cradle'), cb = new Map();
  for (const m of Ks) for (let t = 0; t < m.idx.length / 3; t++) { const id = m.tc[t]; let b = cb.get(id); if (!b) cb.set(id, b = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] }); for (let k = 0; k < 3; k++) { const v = m.idx[t * 3 + k] * 3; for (let d = 0; d < 3; d++) { b.mn[d] = Math.min(b.mn[d], m.pos[v + d]); b.mx[d] = Math.max(b.mx[d], m.pos[v + d]); } } }
  const owner = new Map();
  for (const [id, b] of cb) {
    const c = b.mn.map((v, d) => (v + b.mx[d]) / 2), len = b.mx[2] - b.mn[2];
    const R = cfg.absorb ?? 0.9; // радиус «прилипания» к ракете (0 — не присоединять: вокруг ракеты стенки контейнера)
    for (const q of list) if (b.mn[2] >= q.mn[2] - 0.05 && b.mx[2] <= q.mx[2] + 0.05 && len < q.len * 0.5 && Math.hypot(c[0] - q.c[0], c[1] - q.c[1]) < R) { owner.set(id, q); break; }
  }
  for (const m of Ks) { const I2 = [], T2 = []; for (let t = 0; t < m.idx.length / 3; t++) { const q = owner.get(m.tc[t]); if (q === tpl) { tpl.ids.add(m.tc[t]); } if (q) continue; I2.push(m.idx[t * 3], m.idx[t * 3 + 1], m.idx[t * 3 + 2]); T2.push(m.tc[t]); } m.wing = m.idx.filter((_, k) => owner.get(m.tc[Math.floor(k / 3)]) === tpl); m.wingTc = m.tc.filter((id) => owner.get(id) === tpl); m.idx = I2; m.tc = T2; }
  // крылья образца — как ещё одна «ракетная» часть того же материала
  for (const m of Ks) if (m.wing.length) Ms.push({ ...m, idx: m.wing, tc: m.wingTc });
  console.log(`  к ракетам присоединено деталей пакета: ${owner.size}`);
  const out = [];
  for (const m of Ms) {
    const keepT = [], boost = [];
    for (let t = 0; t < m.idx.length / 3; t++) {
      if (!tpl.ids.has(m.tc[t])) continue;
      const zc = (m.pos[m.idx[t * 3] * 3 + 2] + m.pos[m.idx[t * 3 + 1] * 3 + 2] + m.pos[m.idx[t * 3 + 2] * 3 + 2]) / 3 - tpl.c[2];
      (zc > zs ? boost : keepT).push(t);
    }
    for (const [grp, tris] of [['missile', keepT], ['booster', boost]]) {
      if (!tris.length) continue;
      const M = { group: grp, paint: grp === 'missile' ? m.paint : undefined, mat: m.mat, pos: [], nor: [], uv: [], idx: [], tc: [], hasUv: m.hasUv }, map = new Map();
      for (const t of tris) for (let k = 0; k < 3; k++) { const v = m.idx[t * 3 + k]; if (!map.has(v)) { map.set(v, M.pos.length / 3); M.pos.push(m.pos[v * 3] - tpl.c[0], m.pos[v * 3 + 1] - tpl.c[1], m.pos[v * 3 + 2] - tpl.c[2]); M.nor.push(m.nor[v * 3], m.nor[v * 3 + 1], m.nor[v * 3 + 2]); if (m.hasUv) M.uv.push(m.uv[v * 2], m.uv[v * 2 + 1]); } M.idx.push(map.get(v)); M.tc.push(m.tc[t]); }
      out.push(M);
    }
  }
  for (const [k, m] of byMat) if (m.group === 'missile') byMat.delete(k);
  out.forEach((m, i) => byMat.set(`${m.group}|${m.mat}|${i}`, m));
  const f2 = (v) => +v.toFixed(2), r = Math.max(tpl.mx[0] - tpl.mn[0], tpl.mx[1] - tpl.mn[1]) / 2;
  console.log(`  ракеты на направляющих (${list.length}): ${list.map((q) => `[${q.c.map(f2)}]`).join(', ')}; образец: длина ${f2(tpl.len)} м, размах ${f2(r * 2)} м${cfg.stage ? `, ускоритель — хвост ${f2(tpl.len * (1 - cfg.stage))} м` : ''}`);
}
// упрощение сетки: вершины свариваются по положению (швы UV не держат сетку), упрощается сваренная сетка, потом каждому
// углу треугольника возвращается исходная вершина — из той «островной» группы UV, где три угла ближе всего друг к другу
let SABS = 0, SIMP_ERR = 0.05, WELD = 1e-4, CLUSTER = false, LOCK = false, SKEEP = null; // SKEEP (cfg.simpKeep) — материалы, которые не упрощаются (черепица из перекрытых полос рвётся) // LOCK (cfg.lockBorder) — края открытых листов не двигаются (черепица, навесы)
// исходная поверхность для дальней сцены: at(точка, нормаль) → развёртка самого близкого по плоскости исходного треугольника (нормали до ~53°, до 0,8 м), dens - развёртка на метр
function uvSource(m) {
  const G = new Map(), T = [], CELL = 3, p = m.pos; let uA = 0, pA = 0;
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]], A = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]], B = [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]], C = [p[c * 3], p[c * 3 + 1], p[c * 3 + 2]];
    const e1 = B.map((x, k) => x - A[k]), e2 = C.map((x, k) => x - A[k]), n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n); if (l < 1e-9) continue;
    uA += Math.hypot(m.uv[a * 2] - m.uv[b * 2], m.uv[a * 2 + 1] - m.uv[b * 2 + 1]); pA += Math.hypot(...e1);
    const d11 = e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2], d12 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2], d22 = e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2];
    const r = { A, e1, e2, n: n.map((x) => x / l), d11, d12, d22, D: d11 * d22 - d12 * d12, u: [a, b, c].map((v) => [m.uv[v * 2], m.uv[v * 2 + 1]]) };
    const lo = [0, 1, 2].map((k) => Math.floor((Math.min(A[k], B[k], C[k]) - 0.8) / CELL)), hi = [0, 1, 2].map((k) => Math.floor((Math.max(A[k], B[k], C[k]) + 0.8) / CELL));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = `${x},${y},${z}`; let q = G.get(k); if (!q) G.set(k, q = []); q.push(r); }
  }
  return { dens: uA / Math.max(1e-6, pA), at(x, n, all) { // all - развёртки всех слоёв рядом (стена под карнизом, вывеской)
    let best = null, bd = 0.8;
    for (const r of G.get(`${Math.floor(x[0] / CELL)},${Math.floor(x[1] / CELL)},${Math.floor(x[2] / CELL)}`) || []) {
      const al = Math.abs(r.n[0] * n[0] + r.n[1] * n[1] + r.n[2] * n[2]); if (al < 0.6) continue;
      const q = [x[0] - r.A[0], x[1] - r.A[1], x[2] - r.A[2]], d = Math.abs(q[0] * r.n[0] + q[1] * r.n[1] + q[2] * r.n[2]) + (1 - al) * 0.5; if (d >= (all ? 0.8 : bd)) continue;
      const q1 = q[0] * r.e1[0] + q[1] * r.e1[1] + q[2] * r.e1[2], q2 = q[0] * r.e2[0] + q[1] * r.e2[1] + q[2] * r.e2[2], v = (r.d22 * q1 - r.d12 * q2) / r.D, w = (r.d11 * q2 - r.d12 * q1) / r.D;
      if (v < -0.03 || w < -0.03 || v + w > 1.03) continue;
      const uv = [r.u[0][0] * (1 - v - w) + r.u[1][0] * v + r.u[2][0] * w, r.u[0][1] * (1 - v - w) + r.u[1][1] * v + r.u[2][1] * w]; if (all) all.push(uv); if (d < bd) { bd = d; best = uv; this.r = r; }
    } return best; },
    ext(x) { const r = this.r, q = [x[0] - r.A[0], x[1] - r.A[1], x[2] - r.A[2]], q1 = q[0] * r.e1[0] + q[1] * r.e1[1] + q[2] * r.e1[2], q2 = q[0] * r.e2[0] + q[1] * r.e2[1] + q[2] * r.e2[2], v = (r.d22 * q1 - r.d12 * q2) / r.D, w = (r.d11 * q2 - r.d12 * q1) / r.D;
      return [0, 1].map((k) => r.u[0][k] * (1 - v - w) + r.u[1][k] * v + r.u[2][k] * w); } };
}
async function simplifyAll(byMat, ratio) {
  await MeshoptSimplifier.ready;
  let before = 0, after = 0;
  for (const m of byMat.values()) {
    if (m.idx.length < 30 || m.keep || (SKEEP && SKEEP.test(m.mname || ''))) continue; // крошки, готовые детали (keep — гусеницы) и SKEEP не упрощаем
    const nv = m.pos.length / 3, wid = new Uint32Array(nv), key = new Map(), wpos = [], cand = [];
    for (let v = 0; v < nv; v++) {
      const k = `${Math.round(m.pos[v * 3] / WELD)},${Math.round(m.pos[v * 3 + 1] / WELD)},${Math.round(m.pos[v * 3 + 2] / WELD)}`;
      let w = key.get(k); if (w === undefined) { key.set(k, w = wpos.length / 3); wpos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); cand.push([]); }
      wid[v] = w; cand[w].push(v);
    }
    if (SABS) { // дальняя сцена: низ тонких плит слипался бы с верхом - долой; нормали потом заново
      // долой только грань вниз, над которой не дальше 0,8 м есть грань вверх (у холмов и крыш автора обход бывает вывернут - материал двусторонний, их не трогаем)
      const p = m.pos, up = new Map(), T = [];
      for (let t = 0; t < m.idx.length; t += 3) {
        const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
        if (l < 1e-9) continue;
        T.push([a, b, c, ny / l, t]);
        if (ny / l > 0.85) { const x1 = Math.max(p[a], p[b], p[c]), z1 = Math.max(p[a + 2], p[b + 2], p[c + 2]);
          for (let x = Math.floor(Math.min(p[a], p[b], p[c]) / 2); x * 2 <= x1; x++) for (let z = Math.floor(Math.min(p[a + 2], p[b + 2], p[c + 2]) / 2); z * 2 <= z1; z++) { const k = `${x},${z}`; let q = up.get(k); if (!q) up.set(k, q = []); q.push([a, b, c]); } }
      }
      const covered = (x, y, z) => (up.get(`${Math.floor(x / 2)},${Math.floor(z / 2)}`) || []).some(([a, b, c]) => {
        const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]); if (Math.abs(d) < 1e-9) return false;
        const u = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / d, v = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / d, w = 1 - u - v;
        if (u < -0.02 || v < -0.02 || w < -0.02) return false;
        const h = u * p[a + 1] + v * p[b + 1] + w * p[c + 1] - y; return h > 0.005 && h < 0.8; }); // только плоские плиты: у валунов и насыпей грани наклонные
      const K = []; for (const [a, b, c, ny, t] of T) if (!(ny < -0.85 && covered((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3))) K.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]);
      m.idx = K; if (K.length < 30) continue;
    }
    const widx = Uint32Array.from(m.idx, (v) => wid[v]); before += widx.length / 3;
    const target = Math.max(3, Math.floor(widx.length * ratio / 3) * 3);
    const RU = /_ruin/.test(m.group || ''), few = SABS && !RU && m.idx.length / 3 < 420; // целая постройка и так простая - как есть
    let thin = null, rest = widx; if (SABS && !few && !RU) { const DEC = !/^b_/.test(m.group || ''); // связные детали длиной от 4 м из ≤ 24 треугольников (раскосы ферм, стрелы, мачты) - как есть, иначе схлопываются в ничто
      const par = new Uint32Array(wpos.length / 3).map((_, k) => k), fd = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
      for (let t = 0; t < widx.length; t += 3) { const a = fd(widx[t]), b = fd(widx[t + 1]); par[b] = a; par[fd(widx[t + 2])] = fd(a); }
      const C = new Map(); for (let t = 0; t < widx.length; t += 3) { const k = fd(widx[t]); let q = C.get(k); if (!q) C.set(k, q = { n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }); q.n++; for (let j = 0; j < 3; j++) for (let d = 0; d < 3; d++) { const x = wpos[widx[t + j] * 3 + d]; q.lo[d] = Math.min(q.lo[d], x); q.hi[d] = Math.max(q.hi[d], x); } }
      thin = []; rest = []; for (let t = 0; t < widx.length; t += 3) { const q = C.get(fd(widx[t])); (q.n <= 24 && Math.hypot(q.hi[0] - q.lo[0], q.hi[1] - q.lo[1], q.hi[2] - q.lo[2]) >= 4 && (!DEC || q.hi[1] > 8) ? thin : rest).push(widx[t], widx[t + 1], widx[t + 2]); } rest = Uint32Array.from(rest);
    }
    let [out] = few || rest.length < 12 ? [rest] : MeshoptSimplifier.simplify(rest, Float32Array.from(wpos), 3, Math.min(target, rest.length), SABS ? Math.min(1, SABS * (RU ? 2.5 : 1) / Math.max(1e-3, MeshoptSimplifier.getScale(Float32Array.from(wpos), 3))) : SIMP_ERR, LOCK ? ['LockBorder'] : []);
    if (thin && thin.length) out = Uint32Array.from([...out, ...thin]);
    // топология не дала упростить — кластеризация по сетке: вершины одной ячейки сливаются, вырожденные треугольники долой
    if (CLUSTER && out.length > target * 1.6) {
      let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < wpos.length; i += 3) for (let d = 0; d < 3; d++) { lo[d] = Math.min(lo[d], wpos[i + d]); hi[d] = Math.max(hi[d], wpos[i + d]); }
      const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
      for (let cell = ext * 0.004; cell < ext * 0.2 && out.length > target * 1.6; cell *= 1.35) {
        const rep2 = new Map(), map = new Uint32Array(wpos.length / 3);
        for (let v = 0; v < map.length; v++) { const k = `${Math.floor(wpos[v * 3] / cell)},${Math.floor(wpos[v * 3 + 1] / cell)},${Math.floor(wpos[v * 3 + 2] / cell)}`; let r = rep2.get(k); if (r === undefined) rep2.set(k, r = v); map[v] = r; }
        const seen = new Set(), next = [];
        for (let t = 0; t < out.length; t += 3) { const a = map[out[t]], b = map[out[t + 1]], c = map[out[t + 2]]; if (a === b || b === c || a === c) continue; const k = [a, b, c].sort((x, y) => x - y).join(','); if (seen.has(k)) continue; seen.add(k); next.push(a, b, c); }
        out = Uint32Array.from(next);
      }
    }
    const uvd = (a, b) => (m.hasUv ? Math.abs(m.uv[a * 2] - m.uv[b * 2]) + Math.abs(m.uv[a * 2 + 1] - m.uv[b * 2 + 1]) : 0);
    const SRC = SABS && m.hasUv ? uvSource(m) : null;
    const map = new Int32Array(nv).fill(-1), P = [], N = [], U = [], I = [];
    // дальняя сцена: упрощённый треугольник мог накрыть чужой кусок развёртки (чёрный фасад, трава цвета валуна). Сверяем с исходной поверхностью в 4 точках; не сошлось - берём развёртку оттуда, не помогло - делим на 4, мельче некуда - ровный цвет исходной точки
    let u0 = 1e9, u1 = -1e9; if (SRC) for (const x of m.uv) { u0 = Math.min(u0, x); u1 = Math.max(u1, x); }
    const TILED = u1 - u0 > 1.5;
    const DEP = /_ruin/.test(m.group || '') ? 0 : /^b_/.test(m.group || '') ? 2 : 1; // обломки не делим
    const splitUv = (a, b, c) => {
      const vx = (v) => [m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]], vu = (v) => [m.uv[v * 2], m.uv[v * 2 + 1]];
      const push = (A, B, C, ua, ub, uc) => { for (const [p, u] of [[A, ua], [B, ub], [C, uc]]) { I.push(P.length / 3); P.push(...p); N.push(0, 1, 0); U.push(...u); } };
      const S4 = [[1 / 3, 1 / 3, 1 / 3], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]], mix = (A, B, C, w) => A.map((x, k) => x * w[0] + B[k] * w[1] + C[k] * w[2]);
      const go = (A, B, C, ua, ub, uc, dep) => {
        const e1 = B.map((x, k) => x - A[k]), e2 = C.map((x, k) => x - A[k]), n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n); if (l < 1e-9) return;
        for (let k = 0; k < 3; k++) n[k] /= l;
        const id = [], all = S4.map((w) => { const L = []; id.push(SRC.at(mix(A, B, C, w), n, L)); return L; }), fits = (x, y, z) => all.every((L, k) => { if (!L.length) return true; const t = mix(x, y, z, S4[k]); return L.some((q) => Math.hypot(t[0] - q[0], t[1] - q[1]) < 0.01 + SRC.dens * 1.2); });
        if (fits(ua, ub, uc)) return push(A, B, C, ua, ub, uc);
        if (TILED && SRC.at(mix(A, B, C, S4[0]), n)) return push(A, B, C, SRC.ext(A), SRC.ext(B), SRC.ext(C)); // плиточная текстура: любое продолжение годится
        const nu = [[0.96, 0.02, 0.02], [0.02, 0.96, 0.02], [0.02, 0.02, 0.96]].map((w) => SRC.at(mix(A, B, C, w), n));
        if (nu.every(Boolean) && fits(...nu)) return push(A, B, C, ...nu);
        if (dep < DEP && l / 2 > 4) { const ab = A.map((x, k) => (x + B[k]) / 2), bc = B.map((x, k) => (x + C[k]) / 2), ca = C.map((x, k) => (x + A[k]) / 2), mu = (x, y) => [(x[0] + y[0]) / 2, (x[1] + y[1]) / 2], uab = mu(ua, ub), ubc = mu(ub, uc), uca = mu(uc, ua);
          go(A, ab, ca, ua, uab, uca, dep + 1); go(ab, B, bc, uab, ub, ubc, dep + 1); go(ca, bc, C, uca, ubc, uc, dep + 1); go(ab, bc, ca, uab, ubc, uca, dep + 1); return; }
        const q = id.find(Boolean); push(A, B, C, q, q, q);
      };
      go(vx(a), vx(b), vx(c), vu(a), vu(b), vu(c), 0);
    };
    for (let t = 0; t < out.length; t += 3) {
      const A = cand[out[t]], B = cand[out[t + 1]], Cc = cand[out[t + 2]];
      let best = [A[0], B[0], Cc[0]], bd = 1e9;
      if (A.length * B.length * Cc.length > 1) for (const a of A) for (const b of B) for (const c of Cc) { const d = uvd(a, b) + uvd(b, c) + uvd(a, c); if (d < bd) { bd = d; best = [a, b, c]; } }
      if (SABS && m.hasUv) { splitUv(best[0], best[1], best[2]); continue; }
      for (const v of best) { if (map[v] < 0) { map[v] = P.length / 3; P.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); N.push(m.nor[v * 3], m.nor[v * 3 + 1], m.nor[v * 3 + 2]); if (m.hasUv) U.push(m.uv[v * 2], m.uv[v * 2 + 1]); } I.push(map[v]); }
    }
    if (SABS) { // нормали по новым граням: ровные стены и крыши, острые углы (порог 40°)
      const F = new Float32Array(I.length), by = new Map(), kk = (v) => `${Math.round(P[v * 3] * 200)},${Math.round(P[v * 3 + 1] * 200)},${Math.round(P[v * 3 + 2] * 200)}`;
      for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; F[t] = n[0] / l; F[t + 1] = n[1] / l; F[t + 2] = n[2] / l; for (let q = 0; q < 3; q++) { const k = kk(I[t + q]); let L = by.get(k); if (!L) by.set(k, L = []); L.push([t, l]); } }
      const P2 = [], N2 = [], U2 = [], I2 = [], seen = new Map();
      for (let t = 0; t < I.length; t += 3) for (let q = 0; q < 3; q++) { const v = I[t + q]; let x = 0, y = 0, z = 0; for (const [o, l] of by.get(kk(v))) if (F[o] * F[t] + F[o + 1] * F[t + 1] + F[o + 2] * F[t + 2] > 0.77) { x += F[o] * l; y += F[o + 1] * l; z += F[o + 2] * l; } const l = Math.hypot(x, y, z) || 1; const key2 = `${v}|${Math.round(x / l * 50)},${Math.round(y / l * 50)},${Math.round(z / l * 50)}`; let w = seen.get(key2);
        if (w === undefined) { seen.set(key2, w = P2.length / 3); P2.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); N2.push(x / l, y / l, z / l); if (m.hasUv) U2.push(U[v * 2], U[v * 2 + 1]); } I2.push(w); }
      P.length = 0; N.length = 0; U.length = 0; I.length = 0; for (const x of P2) P.push(x); for (const x of N2) N.push(x); for (const x of U2) U.push(x); for (const x of I2) I.push(x);
    }
    if (Deno.args.includes('--debug')) console.log(`   ${m.group}|${m.mat}: ${widx.length / 3} → ${I.length / 3}`);
    m.pos = P; m.nor = N; m.uv = U; m.idx = I; after += I.length / 3;
  }
  console.log(`  упрощение: ${before} → ${after} треугольников`);
}
// --credits: авторы и лицензии всех исходников (из asset.extras Sketchfab) → games/airdef/models/credits.js и CREDITS.md
// Файлы остаются на диске, но в игре не показываются - титры им не нужны (Mark 2026-12-07: «есть своё - убираем чужого автора»; без этого списка
// --credits возвращал их каждый раз: он берёт всё, что собрано). Проверено по коду games/airdef/** и games/avia*:
const NO_CREDIT = new Set([
  // «Летка» (games/drone, не нужна с 2026-11-30): ракеты, машины, МиГ-21, Ил-78, мост, ЛЭП, ветряк, порт, поезда - в games/airdef их нет
  'aam_r73', 'aam_r77', 'aam_r27', 'aam_r33', 'aam_aim9', 'aam_aim54', 'aam_aim7', 'aam_aim9x', 'aam_r60', 'aam_iris', 'aam_mica', 'msl_aim120', 'aam_stinger',
  'c_compact', 'c_coupe', 'c_hatch', 'c_van', 'c_offroad', 'c_pickup', 'c_sedan', 'c_sport', 'c_suv', 'c_wagon', 'c_police', 'e_mig21', 't_il78', 't_kc10',
  'br_truss', 'm_pylon', 'm_wind', 'm_ship', 'm_cont', 'm_crane', 'm_light', 'm_loco', 'm_loco2', 'obj_tanks', 'obj_rtank', 'obj_jhangar',
  // самолёты, выведенные из игры (arsenal.js RETIRED_PLANES, Mark 2026-11-18)
  'e_tu16', 'e_m4', 'e_mig19', 'e_mig17', 'e_jaguar', 'e_buccaneer', 'e_tornado', 'e_harrier',
  // дома и постройки заменены своими: панельки, 12-16-этажки, башня (KIT_SER), сталинка (PH_MODELS), офисы и стекло (ofHouses), цеха - свои wh_*;
  // вышка КДП и заправщики не ставятся (у аэродрома своя сцена site_air)
  'bld_p5', 'bld_p9', 'bld_b12', 'bld_st', 'bld_t9', 'bld_a16', 'o_block', 'o_tall', 'g_amel', 'g_fortune', 'obj_factory', 'af_atc', 'af_fuel',
  // только осень («Туманная топь» закрыта, event.js AUTUMN_OFF): мельница
  'obj_mill',
  // только старый город и долина (в архиве, ?map=city|winter; «Обучение» с 2026-12-07 на реальной земле): мосты над водой, огни подхода, сарай, частные дома.
  // Проверено 2026-12-08 по запросам файлов на «Речном узле», «Северном рубеже» и «Туманной топи» в вылете и обороне - не грузятся (Mark: «ты уверен что все они действительно используются?»)
  'br_seg', 'af_appr', 'v_barn', 'h_brick', 'h_house', 'h_log', 'h_khata', 'h_shanty', 'h_mobile',
]);
if (Deno.args[0] === '--credits') {
  const bySrc = new Map(), dir = new URL('../../games/airdef/models/', import.meta.url).pathname;
  for (const [name, cfg] of Object.entries(CONFIG)) {
    if (NO_CREDIT.has(name.replace(/_lo$/, ''))) continue; // дальняя копия (_lo) - вместе с моделью
    try { Deno.statSync(`${dir}${name}.glb`); } catch { continue; } // в игре только собранные
    if (cfg.own && !cfg.orig) continue; // собственные модели (own: true) — своя работа, титров чужих авторов нет; own + orig - в своей модели есть часть чужой (Rafale: нос CloudHub)
    const ck = cfg.src + (cfg.credit ? '|' + cfg.credit : ''); // credit — пометка об адаптации: отдельная запись титров (menu.js выводит её в названии)
    let e = bySrc.get(ck);
    // orig — исходник оказался перезаливом: в титрах настоящий автор и его страница (из asset.extras файла был бы тот, кто перезалил)
    if (!e) { const J = readGlb(Deno.readFileSync(srcOf(cfg.src))).json, x = cfg.orig || (J.asset && J.asset.extras) || {}; bySrc.set(ck, e = { title: (x.title || '') + (cfg.credit ? ` (${cfg.credit})` : ''), author: (x.author || '').replace(/ \(.*$/, ''), url: x.source || '', license: (x.license || '').replace(/ \(.*$/, ''), files: [] }); }
    e.files.push(name);
  }
  const list = []; // записи с тем же автором, названием и ссылкой (Rafale: файлы из разных исходников, один настоящий автор) - одна строка титров
  for (const e of bySrc.values()) { const t = list.find((q) => q.url === e.url && q.title === e.title && q.author === e.author); if (t) t.files.push(...e.files); else list.push(e); }
  Deno.writeTextFileSync(`${dir}credits.js`, `// Создано tools/airdef-models/prepare.js --credits — не править руками\nexport const CREDITS = ${JSON.stringify(list, null, 1)};\n`);
  Deno.writeTextFileSync(`${dir}CREDITS.md`, `# 3D-модели «Воздушного превосходства»\n\nВсе — с Sketchfab и Thingiverse (модели для печати — tools/airdef-models/stl2glb.js), лицензии указаны. Для игры изменены (tools/airdef-models/prepare.js): убраны лишние части, упрощены\nсетки, переведены в метры и развёрнуты, разделены на корпус / башню / пакет, текстуры уменьшены и пересжаты в JPEG.\n\n` +
    list.map((c) => `- "${c.title}" (${c.url}) by ${c.author} — ${c.license} — ${c.files.map((f) => '`' + f + '.glb`').join(', ')}`).join('\n') + '\n');
  console.log(`авторов ${list.length}, файлов ${list.reduce((n, c) => n + c.files.length, 0)}`);
  Deno.exit(0);
}
// PREPARE_SRC — файл-кандидат (экспорт из Blender) вместо исходника ключа: конфиг своей модели (нос −Z, метры, материалы как есть); ключ может быть и новым
if (Deno.env.get('PREPARE_SRC') && Deno.args[0] && Deno.args[0] !== 'all' && !Deno.args[0].startsWith('--')) CONFIG[Deno.args[0]] = { src: Deno.env.get('PREPARE_SRC'), scale: 1, nose: '-z', tex: () => Number(Deno.env.get('PREPARE_TEX') || 256), ...(Deno.env.get('PREPARE_NTEX') ? { nTex: () => Number(Deno.env.get('PREPARE_NTEX')) } : {}), pickMesh: /./, own: true };
// PREPARE_BASE — вместе с PREPARE_SRC: взять конфиг готового ключа целиком (centerX, groups створок и т. п.), заменить только исходник (окраска своей модели на той же развёртке)
if (Deno.env.get('PREPARE_SRC') && Deno.env.get('PREPARE_BASE') && CONFIG[Deno.env.get('PREPARE_BASE')]) CONFIG[Deno.args[0]] = { ...CONFIG[Deno.env.get('PREPARE_BASE')], src: Deno.env.get('PREPARE_SRC') };
const names = Deno.args[0] === 'all' ? Object.keys(CONFIG) : [Deno.args[0]];
if (!CONFIG[names[0]]) { console.log('модели:', Object.keys(CONFIG).join(', '), '| all'); Deno.exit(1); }
for (const n of names) await prepare(n, Deno.args.includes('--views'));
