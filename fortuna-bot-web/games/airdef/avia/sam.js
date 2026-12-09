// «Авиа бой»: ПВО аэродромов (Mark 2026-12-03: «добавить различное ПВО около своего аэродрома, чтобы противники не могли свободно летать,
// но не слишком сильное - бой основан на истребителях»). У каждого аэродрома два комплекса ближнего действия: тепловой (Стрела-10М3 / M48 Chaparral)
// и радиолокационный (Оса-АКМ / Roland 2). Слабые нарочно: зона SAM_R по горизонту и до SAM_TOP над комплексом, одна ракета в воздухе на комплекс,
// перезарядка SAM_CD, боевая часть меньше авиационной (попадание калечит, сбивает редко с первого раза).
// Как уйти: тепловую уводят ЛТЦ (ГСН старая); радиолокационную слышит СПО (облучение, захват, пуск), её срывают диполи, и она не видит цель
// ниже LOW_AGL дальше LOW_R (складки местности) - прижаться к земле. Своих не трогают; «призрак» и самолёт на своей площадке - не цель (targetable).
// Чистый модуль (без DOM; THREE - глобальный, как в battle.js): одиночный бой (combat.js) и сервер (game-server/avia-rooms.js) считают одинаково.
/* global THREE */
import { MISSILES } from '../../drone/missiles.js?v=20261209c';
import { irCanSee } from '../../drone/sim/core.js?v=20261209c';
import { padWorld } from './online.js?v=20261209c';

// ракеты комплексов (каталог «Летки» + свои поля): кинематика по образцу авиационных, но зона и урон меньше; model - похожая модель «Авиа боя» (avia/aam)
const from = (k, o) => ({ ...MISSILES[k], cat: 'sam', mounts: [], ...o });
export const SAM_MSL = {
  // 9М333 («Стрела-10М3»): тепловая с двухдиапазонной ГСН, сбоку-сзади и немного в лоб; солнце не мешает, ловушки - да
  av_sam_s10: from('r60m', { name: '9М333 «Стрела-10М3»', short: '9М333', mass: 41, acc: 190, burn: 2.4, kd: 2.4, g: 18, life: 13, rmin: 500, vmin: 250,
    ir: { range: 5000, fov: 10, slaved: 10, aspect: 130, irccm: 0.3, loal: false, sun: false }, dmg: 45, blast: 6, model: 'r60m' }),
  // MIM-72G (M48 Chaparral): Sidewinder для земли - всеракурсная ГСН, ловушки уводят чаще, чем авиационную AIM-9M
  av_sam_chap: from('aim9l', { name: 'MIM-72G Chaparral', short: 'MIM-72G', mass: 86, acc: 175, burn: 2.6, kd: 2.0, g: 18, life: 14, rmin: 500, vmin: 250,
    ir: { range: 5000, fov: 10, slaved: 10, aspect: 150, irccm: 0.3, loal: false, sun: false }, dmg: 45, blast: 6, model: 'aim9m' }),
  // 9М33М3 («Оса-АКМ») и Roland 2: наводятся станцией комплекса (в игре - как полуактивная: нужен захват до попадания)
  av_sam_osa: from('r27r', { name: '9М33М3 «Оса-АКМ»', short: '9М33М3', kind: 'sarh', mass: 128, acc: 210, burn: 3, kd: 1.6, g: 16, life: 16, rmin: 1200, vmin: 250, eccm: 0.35, dmg: 55, blast: 8, model: 'r27r' }),
  av_sam_roland: from('aim7m', { name: 'Roland 2', short: 'Roland', kind: 'sarh', mass: 67, acc: 215, burn: 2.8, kd: 1.7, g: 16, life: 15, rmin: 1000, vmin: 250, eccm: 0.35, dmg: 50, blast: 7, model: 'mica_em' }),
};
Object.assign(MISSILES, SAM_MSL);

export const SAM_R = 9000;      // зона по горизонту от комплекса, м
export const SAM_TOP = 4500;    // выше комплекса - не достаёт, м
export const SAM_CD = [16, 22]; // перезарядка после пуска, с (случайно в пределах)
const LOW_AGL = 150, LOW_R = 3000; // радиолокационный не видит цель ниже LOW_AGL над землёй дальше LOW_R

// места на площадке аэродрома (оси площадки, м: lx - вдоль длинной стороны, lz - поперёк) - по краям, у торцов, далеко от полос и стоянок
export const SAM_SITES = {
  east: [{ key: 'av_sam_osa', unit: 'osa', name: 'Оса-АКМ', lx: -2700, lz: -1350, radarR: 16000, code: '8' }, { key: 'av_sam_s10', unit: 'strela10', name: 'Стрела-10М3', lx: 2700, lz: 1350, code: 'S10' }],
  west: [{ key: 'av_sam_roland', unit: 'roland', name: 'Roland 2', lx: -2700, lz: -1350, radarR: 15000, code: 'RO' }, { key: 'av_sam_chap', unit: 'chaparral', name: 'M48 Chaparral', lx: 2700, lz: 1350, code: 'CH' }],
};

// battle - createBattle (пуски, ИИ-«видит», ракеты); fire = false - только наведение без пусков (онлайн-клиент); sites - аэродромы { east, west } (world.json airs); teamOf(side) - номер команды стороны в этом бою;
// foes(team) - самолёты противника этой команды; ground(x, z) - высота земли; targetable(t) - можно ли бить (призрак, своя площадка)
export function createSAMs({ battle, sites, teamOf, foes, ground, targetable = () => true, fire = true, rnd = Math.random }) {
  const units = [], V = new THREE.Vector3(), F = new THREE.Vector3();
  let id = 0;
  for (const side of ['east', 'west']) {
    const s = sites[side]; if (!s) continue;
    for (const d of SAM_SITES[side]) {
      const [x, z] = padWorld(s, d.lx, d.lz), y = ground(x, z), M_ = MISSILES[d.key];
      units.push({ sam: true, side, team: teamOf(side), def: d, key: d.key, M: M_, radar: M_.kind !== 'ir', base: new THREE.Vector3(x, y, z), pos: new THREE.Vector3(x, y + 5, z),
        vel: new THREE.Vector3(), speed: 30, yaw: 0, pitch: 0, roll: 0, dead: false, hp: 1e9, r: 3, cid: -(++id), name: M_.short,
        S: { name: M_.name, code: d.code, radarR: d.radarR || 0, rcs: 5, ir: 0 }, stt: false, tgt: null, cd: 4 + rnd() * 8, m: null, aimYaw: 0 });
    }
  }
  const agl = (t) => t.pos.y - ground(t.pos.x, t.pos.z);
  const inZone = (u, t) => Math.hypot(t.pos.x - u.pos.x, t.pos.z - u.pos.z) <= SAM_R && t.pos.y - u.pos.y <= SAM_TOP && agl(t) > 20;
  // радиолокационный комплекс видит цель (РЛС «бота» battle.aiSees: конус носа, дальность по ЭПР) и она не прячется у земли
  const radarSees = (u, t) => !(agl(t) < LOW_AGL && t.pos.distanceTo(u.pos) > LOW_R) && battle.aiSees(u, t);
  function aimAt(u, t) { V.copy(t.pos).sub(u.pos); const L = V.length() || 1; u.yaw = Math.atan2(-V.x, -V.z); u.pitch = Math.min(1.3, Math.asin(V.y / L) + 0.1); u.aimYaw = u.yaw; }
  function tick(dt) {
    for (const u of units) {
      u.cd -= dt; if (u.m && u.m.dead) u.m = null;
      // ракета в воздухе: радиолокационный держит цель, пока видит её (подсвет)
      if (u.m) { const t = u.m.target; if (u.radar && t && !t.dead) { aimAt(u, t); u.tgt = t; u.stt = radarSees(u, t); } continue; }
      let best = null, bd = 1e9;
      for (const t of foes(u.team)) { if (!t || t.dead || !targetable(t) || !inZone(u, t)) continue; const d = t.pos.distanceTo(u.pos); if (d < bd) { bd = d; best = t; } }
      if (!best) { u.stt = false; u.tgt = null; continue; }
      aimAt(u, best); u.tgt = best;
      if (u.radar) u.stt = radarSees(u, best) && !(battle.chaffSpoils && battle.chaffSpoils(best, u.pos, u)); /* свежие диполи цели могут сорвать захват станции */
      if (!fire || u.cd > 0 || bd < u.M.rmin) continue; /* fire = false - онлайн-клиент: стреляет сервер, здесь только захват для СПО */
      const ok = u.radar ? u.stt : irCanSee(u.M, best, u.pos, F.set(-Math.sin(u.yaw) * Math.cos(u.pitch), Math.sin(u.pitch), -Math.cos(u.yaw) * Math.cos(u.pitch)), u.M.ir.fov + 8);
      if (!ok) continue;
      u.m = battle.launchMissile(u, u.key, best, null); u.shown = true; /* после первого пуска противник видит комплекс (Mark 2026-12-06) */ const fl = !u.radar && battle.lureFlare && battle.lureFlare(u.M, best, u.pos, u); if (fl) { u.m.decoy = fl; u.m.why = 'flare'; } /* ГСН перескочила на ловушку */ u.cd = SAM_CD[0] + rnd() * (SAM_CD[1] - SAM_CD[0]);
    }
  }
  // кто из комплексов облучает t (для СПО): радиолокационный в захвате - 'track', с ракетой в воздухе - 'launch', видит, но не стреляет - 'search'
  function watching(t) {
    const out = [];
    for (const u of units) { if (!u.radar || u.team === t.team) continue; if (u.m && !u.m.dead && u.m.target === t) out.push({ u, state: 'launch' }); else if (u.tgt === t && u.stt) out.push({ u, state: 'track' }); else if (u.def.radarR && inZone(u, t) && radarSees(u, t)) out.push({ u, state: 'search' }); }
    return out;
  }
  // t - в зоне чьего-то ПВО (своей стороны нет)
  const zoneOf = (t) => units.find((u) => u.team !== t.team && inZone(u, t)) || null;
  return { units, tick, watching, zoneOf };
}
