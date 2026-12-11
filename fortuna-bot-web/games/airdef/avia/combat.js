// «Авиа бой», стенд: бой против ботов. Движок боя - «Летки» (drone/sim/battle.js: ракеты с ИК, полуактивной и активной ГСН, наведение,
// неконтактный взрыватель, ловушки и диполи, РЛС с захватом, доплеровский провал, ИИ: сопровождение, пуски в зоне, «бим», ловушки).
// Своё здесь: ракеты и РЛС «Авиа боя» (aam.js), наши модели ракет (avia/aam/*.glb), лётная модель игры у ботов (sim/flight.js - энергия как у
// игрока), правила AVIA_DESIGN.md: без пушек, «призрак» 15 с после отрыва (нельзя захватывать и пускать, по нему - тоже), одна перезарядка в воздухе
// через 10 с после последней ракеты. Картинка: дымные следы, факел двигателя, вспышки ловушек, взрывы; прицельные метки, СПО, строка оружия.
/* global THREE */
import { AVIA_AC, loadReady } from './aam.js?v=20261209d';
import { avPlaneAr, AV_STRIKE } from './avia-data.js?v=20261209d';
import { strikeLoads, sortieLoad, COVER_KINDS } from './strike-data.js?v=20261209d';
import { tr, trIf, LANG } from '../i18n.js?v=20261209d';
import { MISSILES } from '../../drone/missiles.js?v=20261209d';
import { createBattle, AC } from '../../drone/sim/battle.js?v=20261209d';
import { setGround, fwdOf, irCanSee, irWhy, angleBetween, dlz, closingOf, D2R } from '../../drone/sim/core.js?v=20261209d';
import { flightModel, SPECS } from '../sim/flight.js?v=20261209d';
import { planeModel, wantModel, modelLoaded, planeMeta, wantUnit, unitModelGlb, wantWeapon, weaponPending, pylonMesh, seatStores, stOrder } from '../models.js?v=20261209d';
import { weaponGeo } from '../units-render.js?v=20261209d';
import { LNCH } from '../launchers.js?v=20261209d';
import { initDamage, hitZones, applyDamage, burnRate, dmgBrief } from '../sim/damage.js?v=20261209d';
import { planeDamageVis, planeFire, updateDebris } from '../plane-damage.js?v=20261209d';
import { createFx } from '../units-render.js?v=20261209d';
import { createFlames, sceneLight, flameOf } from './flame.js?v=20261209d';
import { createAero } from '../aero.js?v=20261209d';
import { surfRig } from './rig.js?v=20261209d';
import { aviaFM, hlStep } from './hilift.js?v=20261209d';
import { assetsBase } from '../offline.js?v=20261209d';
import { aamModel, mslR, hangAAM } from './aam-mesh.js?v=20261209d';
import { makeFlame, MOTOR, setPuffCam } from '../plume.js?v=20261209d';
import { createRemotes } from './remote.js?v=20261209d';
import { createSAMs, SAM_R, SAM_MSL } from './sam.js?v=20261209d';
import { createGround, createGroundMirror } from './ground.js?v=20261209d';
import { strikeMission, samThreat } from './ground-core.js?v=20261209d';
import { AG } from '../arsenal.js?v=20261209d';
import { AV_POD_R, avRange, avNear } from './ranges.js?v=20261209d';
const SAM_LBL = 25000; // подпись своего ПВО на земле - ближе, м
import { createWreck } from '../wreck.js?v=20261209d';

const EVN = { consL: tr('оторвало левую консоль'), consR: tr('оторвало правую консоль'), tailL: tr('повреждён хвост'), tailR: tr('повреждён хвост'), tailAll: tr('оторвало хвост'), fire: tr('ПОЖАР') };
const DEC = LANG === 'en' ? '.' : ','; // десятичный знак на языке игры
const NEG_Z = new THREE.Vector3(0, 0, -1), KM = (m) => tr('{0} км', [(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', DEC)]);

// след ракеты - заметный у всех (смесевое топливо, как у ракет основной игры), ширина - по диаметру ракеты (Mark 2026-12-01: «заметный след, масштабировать
// под диаметр - эффектнее»); диаметр - из паспорта ракеты (specs «Длина / диаметр»), ×1,5 - чтобы след читался и у тонких

// ── частицы: дым следов и взрывов (тёмный, тает), огонь (факел двигателя, ловушки, вспышка взрыва - светится) ──
function particles(n, glow) {
  const g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), A = new Float32Array(n * 4); // A: время рождения, жизнь, размер, яркость (у дыма - светлота: 1 - белый след ракеты, 0,3 - серый, 0,12 - чёрный)
  for (let i = 0; i < n; i++) { P[i * 3 + 1] = -1e6; A[i * 4] = -1e6; A[i * 4 + 1] = 1; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aA', new THREE.BufferAttribute(A, 4)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const U = { uT: { value: 0 }, uPx: { value: 400 }, uAmb: { value: new THREE.Vector3(0.3, 0.35, 0.4) }, uSun: { value: new THREE.Vector3(2, 2, 2) } };
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, vertexShader: `
uniform float uT, uPx; attribute vec4 aA; varying float vK, vB;
void main() { float age = uT - aA.x, k = clamp(age / aA.y, 0.0, 1.0); vK = k; vB = aA.w;
  vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, ${glow ? '0.0' : 'age * 1.2'}, 0.0), 1.0);
  gl_PointSize = age < 0.0 || k >= 1.0 ? 0.0 : uPx * aA.z * ${glow ? '(1.0 - 0.5 * k)' : '(0.35 + 1.4 * sqrt(k))'} / max(-mv.z, 1.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
uniform vec3 uAmb, uSun; varying float vK, vB;
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
  ${glow ? 'float a = (1.0 - r) * (1.0 - vK) * vB; gl_FragColor = vec4(vec3(1.0, 0.72, 0.38) * a * 3.0, a);'
    : 'float a = (1.0 - r) * (1.0 - vK) * 0.55; gl_FragColor = vec4((uAmb * 1.3 + uSun * 0.35) * 0.9 * vB, a);'}
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = glow ? 260 : 250; let next = 0, lo = n, hi = -1;
  // в видеокарту - только изменённый за кадр кусок (flush раз в кадр), не весь буфер на каждую частицу
  const flush = () => { if (hi < lo) return; for (const [at, k] of [[g.attributes.position, 3], [g.attributes.aA, 4]]) { at.updateRange.offset = lo * k; at.updateRange.count = (hi - lo + 1) * k; at.needsUpdate = true; } lo = n; hi = -1; };
  return { pts, U, flush, add(p, life, size, bright = 1) { const i = next; next = (next + 1) % n; P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; A[i * 4] = U.uT.value; A[i * 4 + 1] = life; A[i * 4 + 2] = size; A[i * 4 + 3] = bright;
    if (i < lo) lo = i; if (i > hi) hi = i; } };
}

// plane - createPlane (plane.js), name - модель самолёта игрока; ground(x, z) - высота земли; world - арена { R, CEIL, cx, cz }
// ui - createAviaUI (avia-ui.js): интерфейс игры в дизайне «Вылета» основной игры («Табло», СПО, сообщения, кнопки, итоги); без него (стенд) - прежние плашки и кнопки
// train - «Обучение» (training.js): боты сами не появляются (их ставит урок: trainBot / trainFoes / trainShoot), время боя и счёт вылетов не идут, ракеты по игроку урона не наносят
// (учебное повреждение - trainHurt, пожар не доводит до гибели);
// события для сценария: on('lock' | 'fire' | 'kill' | 'hurt' | 'mslEnd' | 'repaired' | 'lost', fn)
// net - онлайн (avia/net.js, бой уже начат: net.start): своих ботов нет, чужие самолёты - по снимкам (remote.js), пуски, ловушки, захват и «ремонт готов» -
// командами серверу (свою ракету видно сразу, сервер подтверждает ml или отклоняет deny), урон по себе - только по hurt, свои потери (земля, топливо,
// граница, пожар) - self; сбитие, новый вылет, очки, время, вылеты и итог - с сервера (AVIA_DESIGN.md §9 «Что делает клиент»)
export function createCombat({ scene, camera, AU, plane, name, ground, world, home = null, foeHome = null, sites = null, phone = false, bots = 2, allyBots = 0, war = null, snd = null, onExit = null, ui = null, loadKind = 'base', diff = 'arcade', train = false, net = null }) {
  const NET = !!net, ST = NET ? net.start : null, NW = NET && !!ST.war; /* онлайн: start сервера - правила, место, подвеска; NW - «Прикрытие + Штурмовка + ПВО» (набор, окно вылета и наземная война - сервера) */
  const S_ = snd || new Proxy({}, { get: () => () => false }); // звук (airdef/sound.js) - необязателен
  let sid = 0; const dist = (p) => p.distanceTo(camera.position);
  const EV = {}, emit = (n, ...a) => { for (const f of EV[n] || []) f(...a); }; /* события боя для обучения (training.js) */
  // подвеска из меню: базовая / современная - у игрока и у ботов одинаковая эпоха; если у выбранной нет моделей ракет - другая (ракеты ещё собираются)
  const LM = (k) => { const ac = AVIA_AC[k], m = loadKind === 'modern' ? loadReady(k, true) || !loadReady(k) : !loadReady(k) && loadReady(k, true); return m ? { ...ac, load: ac.loadM } : ac; };
  let name0 = AVIA_AC[name] ? name : 'mig29', me0 = NET ? { ...AVIA_AC[name0], load: ST.load.slice() } : LM(name0), me = war && war.aam && !NET ? { ...me0, load: war.aam.map((k) => 'av_' + k) } : me0, myAr = avPlaneAr(name0); /* онлайн: подвеска - с сервера */
  // соперник - самолёт другой стороны с готовой подвеской и моделью, АР не дальше ±1 от игрока (ближе - чаще); нет таких - МиГ-29 / F-16
  // самолёты ботов одиночного боя (Mark 2026-12-05: «более разнообразный набор союзных и вражеских юнитов, чтобы не было только одинаковых»): у каждой
  // стороны - набор из нескольких типов своей стороны с готовой подвеской и моделью, АР не дальше ±1 от игрока (свой АР - чаще); новый бот берёт тип,
  // которого сейчас в воздухе меньше всех. Нет таких - МиГ-29 / F-16. Типов на телефоне меньше (память моделей)
  const poolOf = (side, n, skip = null) => { const c = Object.keys(AVIA_AC).filter((k) => AVIA_AC[k].side === side && (loadReady(k) || loadReady(k, true)) && planeMeta(k) && Math.abs(avPlaneAr(k) - myAr) <= 1);
    const w = c.map((k) => (avPlaneAr(k) === myAr ? 3 : 1) * (k === skip ? 0.3 : 1)), out = [];
    while (out.length < n && c.length) { let r = Math.random() * w.reduce((x, y) => x + y), i = 0; for (; i < c.length - 1; i++) if ((r -= w[i]) < 0) break; out.push(c[i]); c.splice(i, 1); w.splice(i, 1); }
    return out; };
  const foeSide = me.side === 'east' ? 'west' : 'east', NTYPE = phone ? 2 : 3;
  const FOES = NET ? [] : poolOf(foeSide, NTYPE), ALLIES = NET || !allyBots ? [] : poolOf(me.side, NTYPE, name0);
  if (!NET && !FOES.length) FOES.push(foeSide === 'west' ? 'f16' : 'mig29');
  const foeName = NET ? (foeSide === 'west' ? 'f16' : 'mig29') : FOES[0], foe = LM(foeName), allyName = ALLIES[0] || null; /* foe - для уроков «Обучения» (мишени) и онлайна */
  for (const k of [...FOES, ...ALLIES]) { wantModel(k); for (const m of LM(k).load) aamModel(MISSILES[m].model); }
  for (const k of me.load) aamModel(MISSILES[k].model); /* онлайн: модели чужих ракет - по пуску (ml) */
  // штурмовики ботов («Прикрытие + Штурмовка + ПВО»): ударные своей стороны с моделью и подвеской основной игры, АР ±1; в паре - каждая вторая пара
  // (Mark 2026-12-06: «не больше половины штурмовки на команду»)
  const strikePool = (side, n) => { const c = Object.keys(AVIA_AC).filter((k) => AVIA_AC[k].side === side && planeMeta(k) && Math.abs(avPlaneAr(k) - myAr) <= 1 && strikeLoads(k).some((l) => l.items.every(([a]) => AG[a].kind !== 'rocket')));
    const out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(Math.random() * c.length), 1)[0]); return out; };
  const SFOES = war && !NET ? strikePool(foeSide, NTYPE) : [], SALLIES = war && !NET && allyBots ? strikePool(me.side, NTYPE) : [];
  for (const k of [...SFOES, ...SALLIES]) wantModel(k);
  const typeFor = (team, strike = false) => { if (strike) { const sp = team === 1 ? SFOES : SALLIES; if (sp.length) return sp[Math.floor(Math.random() * sp.length)]; } const pool = team === 1 ? FOES : ALLIES, L = team === 1 ? enemies : allies, cnt = (k) => L.filter((e) => !e.dead && e.model === k).length;
    const m = Math.min(...pool.map(cnt)), best = pool.filter((k) => cnt(k) === m); return best[Math.floor(Math.random() * best.length)]; };
  setGround(ground);
  // «Аркада» / «Про» (как MODES основной игры, sim/strike.js): урон по игроку, мастерство ботов, ловушки, перезарядки в воздухе, метки целей
  const PRO = diff === 'real', MODE = PRO ? { aiSkill: 1, dmgTaken: 1, gunHome: 0, cmK: 2, rearms: 1, marks: 'seen' } : { aiSkill: 0.8, dmgTaken: 0.75, gunHome: 0, cmK: 2.8, rearms: 2, marks: 'all' }, meshes = new Map(); let enemies = []; const allies = [], T0 = [plane.craft]; /* allies - союзные боты одиночного боя; T0 - команда игрока для ИИ противника (игрок + союзники) */ /* онлайн - противники из снимков (remote.js) */
  const smoke = particles(phone ? 1600 : 4000, false), fire = particles(phone ? 500 : 1200, true); scene.add(smoke.pts, fire.pts);
  // игрок: аппарат лётной модели plane.js + поля боя «Летки»
  const P = plane.craft;
  Object.assign(P, { human: true, team: 0, hp: 100, r: 8, ir: me.ir, rcs: () => me.rcs, radarSpec: me.radar, radar: { contacts: new Map(), lock: null, lostT: 0, scanT: 0, t: 0 }, flares: Math.round(me.cm * 2 * MODE.cmK), chaff: Math.round(me.cm * 2 * MODE.cmK) });
  // правила боя (AVIA_DESIGN.md, раздел 3): 15 мин, 3 вылета, очки (сбитие 100, попадание 20, посадка с повреждением +20), граница карты
  const RULES = { time: NET ? ST.len : 1200, sorties: NET ? ST.sorties : war && war.set ? 4 : 3, /* набор 2+2+2: 4 вылета, каждый борт - один раз */ kill: 100, hit: 20, saved: 20, outT: 30, repairT: NET ? ST.repairT : 30 }; // Mark 2026-12-01: бой до 20 минут, в «Про» и «Аркаде» по 3 вылета
  // топливо (Mark 2026-12-01: «по топливу сбалансировано, чтобы хватило»): не по реальным расходам, а одинаково для всех - полный бак на максимале
  // ~22 мин, на форсаже ~7 мин; самолёты с большим запасом (доля топлива во взлётной массе) - до +20 %, с малым - до -15 %. Вылет на встречу
  // от аэродрома (~70 км туда, 6-8 мин боя с форсажем, ~70 км обратно) расходует ~85 %. Пусто - двигатели глохнут; на своей площадке - полный бак
  const fuelRf = (k) => { const s = SPECS[k] || SPECS.mig29, f = s.fuel / (s.empty + s.fuel); return Math.min(1.2, Math.max(0.85, f / 0.3)); }; let FUEL_RF = fuelRf(name0); /* новый вылет на другом борту (sortie) - свой */
  const fuelBurn = (thr, ab) => (0.12 + 0.88 * thr * thr) / (22 * 60 * FUEL_RF) + (ab ? 1 / (7 * 60 * FUEL_RF) - 1 / (22 * 60 * FUEL_RF) : 0);
  let fuelWarn = 0; P.fuel = 1; let netDown = false, cdT = NET ? ST.cd : 0; /* онлайн: самолёт потерян (ждём новый вылет от сервера); отсчёт до начала боя */
  let score = 0, timeLeft = RULES.time, sorties = RULES.sorties, started = false, over = null, outT = -1, repairT = -1, repDone = false, onBase = false, flapSaid = false; // repDone - только что отремонтирован на этой стоянке (новый ремонт - после взлёта); onBase - на земле своего аэродрома (бить нельзя)
  let botsOn = false; const RESPAWN_BOT = 20; let load = me.load.slice(), rearm = MODE.rearms, rearmT = -1, sel = 'radar', ghostT = 0, wasGround = true, kills = 0, deaths = 0, msgT = 0, msg = '', spawnT = -1, hitT = 0;
  // ударное оружие («Прикрытие + Штурмовка + ПВО», ground.js): ключи AG основной игры; в воздухе не перезаряжается - только посадка и новый вылет
  // онлайн: agAll - полная подвеска вылета, ag - что осталось (сброшенное - null, той же длины; вошли в бой или перезагрузили страницу в полёте)
  let avObj = 0, avSam = 0, avInt = 0; // «Смешанные»: объекты базы, ЗРК и перехваченное оружие противника - в итог боя (avia-progress.js claim, награды Mark 2026-12-06)
  let AGL = NW ? (ST.agAll || (ST.ag || []).filter(Boolean)).slice() : war && war.ag ? war.ag.flatMap(([k, n]) => Array(n).fill(k)) : []; let agLoad = NW && ST.agAll && ST.ag && ST.ag.length === AGL.length ? ST.ag.slice() : AGL.slice(), agT = null; const agPip = new THREE.Vector3(); let agPipOk = false;
  for (const k of new Set(AGL)) wantWeapon(k);
  const seeker = { target: null, t: 0, locked: false, why: null };
  const SUN = { sun: true, pos: new THREE.Vector3(), vel: new THREE.Vector3() };
  const seekLure = () => { const t = seeker.target; return !t ? null : t === SUN ? 'sun' : t.type === 'flare' ? 'flare' : null; }; // ГСН держит не самолёт: 'sun' / 'flare' // солнце как «цель» ГСН (дальняя точка по направлению на солнце)
  let msgKind = ''; const say = (t, s = 2.5, kind = '') => { msg = t; msgT = s; msgKind = kind; };
  // очки за попадание приходят сразу после сбития (и в одиночном бою, и с сервера) - не затирать «сбит» (Mark 2026-12-04: «не показывается, что я сбил,
  // засчитывается как попадание»), а дописать к нему. По центру - только своё (Mark 2026-12-06): «F-15E сбит +100», очки за попадание - к тому же числу
  let killTxt = '', killPts = 0; const sayKill = (t, pts) => { killTxt = t; killPts = pts; say(pts ? `${t} +${pts}` : t, 3, 'kill'); };
  const sayHit = (pts) => { if (msgKind === 'kill' && msgT > 0) { killPts += pts; msg = `${killTxt} +${killPts}`; } else say(tr('попадание +{0}', [pts]), 1.5); };
  // лента справа (avia-ui.js feed; Mark 2026-12-06: «все сбития - в правую свободную сторону»): кто, чем, кого; команда 0 - своя, 1 - противник, -1 - без стрелка; pts - мои очки
  const ME_NAME = (ui && ui.myName) || tr('Вы');
  const feedOut = (a, at, w, v, vt, pts = 0, hit = false) => { if (ui && ui.feed) ui.feed({ a, at, w, v, vt, pts, hit }); }; // hit - «попадание»: строка на 2 с (Mark 2026-12-06)
  const who = (o) => (!o ? '' : o === P ? ME_NAME : o.pilot ? o.pilot.name : o.S ? o.S.name : ''); // одиночный бой: лётчик бота (таблица боя) или тип
  const wName = (m) => (m && m.M && m.M.short ? trIf(m.M.short) : '');
  plane.onReset = () => { podSet(null); if (dmgVis) { initDamage(P); dmgVis.sync(P); } P.hp = 100; P.fuel = 1; fuelWarn = 0; load = me.load.slice(); agLoad = AGL.slice(); rearm = MODE.rearms; rearmT = -1; P.radar.lock = null; P.flares = P.chaff = Math.round(me.cm * 2 * MODE.cmK); ghostT = 0; wasGround = true; showMounts(); };

  // ═════════════ Набор 2+2+2 («Прикрытие + Штурмовка + ПВО», меню → stand.js ?set=) ═════════════
  // 4 вылета, каждый борт - один раз (AVIA_DESIGN.md раздел 2); борт и подвеска - в окне вылета (sortie.js): перед первым вылетом и после потери.
  // Пока окно открыто, самолёт на тормозах (hold). Штурмовиков в воздухе у команды - не больше половины (strikers).
  // онлайн (NW): набор, вылетавшие борта, ожидание и штурмовики команды - из окна вылета сервера (sw); выбор и «На полосу» - команды серверу
  const SET = NW ? ST.wset : war && war.set && !NET ? war.set : null, flown = new Set(); let downAt = 0, sortieOpen = !!SET, cur = null, SW = null;
  const RESPAWN = 10; /* с после потери до нового вылета */
  const strikeMax = () => (SW ? SW.strikeMax : Math.max(1, Math.floor((allyBots + 1) / 2))) /* хотя бы один штурмовик (и без союзников, и в уроке; как сервер) */, strikeAir = () => (SW ? SW.strikeAir : allies.filter((e) => !e.dead && e.mission).length); /* без игрока: он сейчас выбирает */
  const slotOk = (role, i) => !!SET && !!SET[role][i] && !flown.has(role + i) && (role !== 'strike' || strikeAir() < strikeMax());
  const firstFree = () => { for (const role of ['cover', 'strike']) for (const i of [0, 1]) if (slotOk(role, i)) return { role, i }; return null; };
  if (SET) { const r = (NW ? ST.role : war.role) === 'strike' ? 'strike' : 'cover', i = NW ? ST.i | 0 : SET[r].findIndex(([k]) => k === name); cur = { role: r, i: Math.max(0, i) }; }
  function applySortie(srv = null) { // борт cur с его подвеской - на полосу (тот же аппарат P: другой самолёт, ракеты, ударное, топливо); srv - вылет от сервера (spawn: подвеска сервера)
    const [k, v] = SET[cur.role][cur.i], L = sortieLoad(k, cur.role, v, loadKind === 'modern');
    war.role = cur.role; war.aam = L.aam; war.ag = L.ag;
    name = k; if (AVIA_AC[k]) name0 = k; me0 = LM(name0); me = { ...me0, load: srv && srv.load ? srv.load.slice() : L.aam.map((x) => 'av_' + x) }; FUEL_RF = fuelRf(name0);
    AGL = srv && srv.ag ? srv.ag.slice() : L.ag.flatMap(([a, n]) => Array(n).fill(a)); for (const a of new Set(AGL)) wantWeapon(a); for (const m of me.load) aamModel(MISSILES[m].model);
    P.ir = me.ir; P.radarSpec = me.radar; P.plane = name; mounts = null; agMounts = null; dmgVis = null; pAero = null;
    if (plane.name !== k) plane.swap(k); else plane.reset();
  }
  // выбрать борт (role 'cover' | 'strike', i - место) и подвеску v; на полосе (первый вылет) - сразу виден, после потери - встанет по «На полосу»
  // «Про» (меню → ?lok=): подвеска места разрешена, если её бит есть в маске (некупленное оружие - под замком)
  const loOk = (role, i, v) => { const m = SET && SET.lok && SET.lok[role] && SET.lok[role][i]; if (m === undefined || m === null || m < 0) return true; const j = role === 'cover' ? COVER_KINDS.indexOf(v) : +v; return j >= 0 && !!((m >> j) & 1); };
  function sortiePick(role, i, v) {
    if (!SET || !sortieOpen || !SET[role] || !SET[role][i] || flown.has(role + i)) return false;
    if (v !== undefined && !loOk(role, i, v)) return false;
    if (v !== undefined) SET[role][i][1] = v;
    if (NW) { if (!slotOk(role, i)) return false; cur = { role, i }; net.sortie(role, i, v); emit('sortie'); return true; } /* сервер: стоит на полосе - spawn с новым бортом, иначе - окно (sw) */
    const same = cur && cur.role === role && cur.i === i; cur = { role, i };
    if (!plane.info().crash && (!same || v !== undefined)) applySortie(); emit('sortie'); return true;
  }
  const sortieWait = () => (SW ? Math.max(0, SW.wait - (performance.now() / 1000 - SW.at)) : plane.info().crash ? Math.max(0, RESPAWN - (performance.now() / 1000 - downAt)) : 0);
  function sortieGo() { // «На полосу»
    if (!SET || !sortieOpen || sortieWait() > 0 || !cur || !slotOk(cur.role, cur.i)) return false;
    if (NW) { net.go(); return true; } /* сервер: окно закроет (sw), сбитому - новый вылет (spawn) */
    if (plane.info().crash) applySortie();
    flown.add(cur.role + cur.i); sortieOpen = false; emit('sortie'); return true;
  }
  // состояние для окна: набор, вылетавшие, выбранный, ожидание, штурмовики в воздухе, ЗРК игрока (первый стоит, второй - в резерве)
  function sortieInfo() {
    if (!SET) return null;
    if (!NW && sortieOpen && cur && !slotOk(cur.role, cur.i)) { const f = firstFree(); if (f) cur = f; } /* выбранный уже вылетал или штурмовиков в воздухе предел - первый свободный (онлайн - выбирает сервер) */
    const own = (q) => !NW || q.owner === myId(), D = GW && GW.def[me.side], mv = GW ? GW.movingOf(me.side).filter(own) : []; /* онлайн: ЗРК стороны - и чужие, мои - по хозяину */
    const sams = SET.sam.map((k, i) => { const u = D && D.units.find((q) => q.key === k && !q.dead && own(q)), m = mv.find((q) => q.key === k);
      return { key: k, state: u ? (u.ammo > 0 ? 'on' : 'empty') : m ? 'move' : i === 0 || (D && D.units.some((q) => q.key === SET.sam[0] && !q.dead)) ? (i === 0 ? 'dead' : 'res') : 'res', ammo: u ? u.ammo : 0, max: u ? u.S.ammo : 0, res: u ? u.reserve ?? 0 : 0 }; }); /* res - запас на перезарядки */
    return { set: SET, flown: [...flown], cur, open: sortieOpen, wait: sortieWait(), strikeAir: strikeAir(), strikeMax: strikeMax(), left: sorties, total: RULES.sorties, sams, ok: (r, i) => slotOk(r, i), loOk, go: () => !!cur && slotOk(cur.role, cur.i) && sortieWait() <= 0 };
  }

  const V = new THREE.Vector3(), V2 = new THREE.Vector3();
  // ракеты на пилонах: точки подвески модели парами от фюзеляжа к законцовкам (без точек на оси), подвеска по порядку: пара 1 - load[0..1] …
  let agMounts = null; const agMat = new THREE.MeshStandardMaterial({ color: 0x8a8f86, roughness: 0.6, metalness: 0.3 }); /* ударное на пилонах: [{ m, i - номер в AGL }] */
  let mounts = null; // [{ st: Vector3 (оси модели), mesh }] по номерам load
  // диполи: облако блёсток из середины точек отстрела модели (sim/cm.js, ключ - модель самолёта; у ботов без ключа - общие точки стороны)
  const cmFx = (o, type) => { if (type !== 'chaff') return; if (!o.plane && o === P) o.plane = name; if (!o.cmSide) o.cmSide = o.side || (o === P ? me.side : 'east'); FX.cmDrop(o, 'chaff'); };
  function mountMissiles() {
    if (mounts || !plane.ready || !plane.model) return;
    // ударное - на внутренние точки (тяжёлое ближе к фюзеляжу, порядок stOrder - как у игрока основной игры), посадка на пилоны по таблице seats-data.js;
    // во внутренних отсеках (pm.internal; pm.out - точки снаружи) не видно; ракеты «воздух-воздух» - на оставшиеся точки
    let st = plane.stations || [];
    if (AGL.length && st.length && !agMounts) { if (AGL.some(weaponPending)) { for (const k of AGL) wantWeapon(k); return; } /* модели ещё грузятся - повесим, когда придут */
      const pm = planeMeta(name) || {}, inner = !!pm.internal, out = new Set((inner && pm.out) || []), ord = stOrder(st.length), used = new Set(), seatL = []; agMounts = []; let oi = 0;
      for (const i of AGL.map((k, j) => j).sort((a, b) => AG[AGL[b]].mass - AG[AGL[a]].mass)) { if (oi >= ord.length) break; const j = ord[oi++], p = st[j], k = AGL[i], W = AG[k]; if (!p) continue; used.add(j);
        const m = pylonMesh(k, W, weaponGeo, agMat); m.position.set(p.x, p.y - (W.vis.hang ?? W.vis.r) - 0.05, p.z); m.visible = !inner || out.has(j); m.userData.vis = m.visible; plane.model.add(m); agMounts.push({ m, i }); if (m.visible) seatL.push({ m, st: j, key: k, W }); }
      if (seatL.length) seatStores(plane.model, name, seatL);
      st = st.filter((_, j) => !used.has(j)); }
    mounts = hangAAM(plane.model, st, me.load, (k) => MISSILES[k], { noMesh: !!(planeMeta(name) || {}).internal /* F-22A, F-35A: ракеты в отсеках - снаружи не видны */, onMesh: () => showMounts() });
  }
  // повреждения своего самолёта: зоны, отрыв частей, дым и огонь из зон (plane-damage.js основной игры)
  let dmgVis = null, wreck = null, pAero = null; const burnt = []; const WIND = new THREE.Vector3(4, 0, 1.5);
  // взрывы, следы ракет и дым подбитых - модуль эффектов основных режимов (units-render.js createFx; Mark 2026-12-01: «взрывы ракет из основных режимов»):
  // разрыв в воздухе и сбитый самолёт - листы симуляции со светом сцены (ex6 air), след ракеты - лента и клубы как у ракет основной игры, подбитый бот - клубы дыма
  const FX = createFx(scene, { particles: phone ? 1500 : 3000, fxLo: phone, airOnly: !war }); /* наземная война (ground.js) - и наземные листы, пожары, воронки */ FX.cam = () => camera; FX.wind = () => WIND;
  // онлайн: чужие самолёты по снимкам (remote.js) - их «аппараты» видят РЛС и ИК-ГСН, метки, СПО и карта; своя команда - из комнаты
  const myId = () => (net && net.me ? net.me.id : 0), myP = () => (NET && net.room ? net.room.players.find((q) => q.id === myId()) : null);
  const myTeam = NET ? (myP() || { team: me.side === 'east' ? 0 : 1 }).team : 0;
  const R_ = NET ? createRemotes({ scene, AU, FX, me: () => P, myId, team: () => myTeam }) : null; if (R_) { enemies = R_.enemies; if (net.room) R_.setRoom(net.room); }
  function setupDamage() { if (dmgVis || !plane.ready || !plane.model) return; initDamage(P); dmgVis = planeDamageVis(scene, plane.model, name, planeMeta(name), FX); /* дым и огонь из зон - клубами основной игры (FX.zoneTrail) */ dmgVis.sync(P); }
  function showMounts() { if (mounts) mounts.forEach((mt, i) => { if (mt.mesh) mt.mesh.visible = !!load[i]; }); if (agMounts) for (const a of agMounts) a.m.visible = a.m.userData.vis && !!agLoad[a.i]; }
  // перехват летящего оружия (AVIA_DESIGN.md раздел 2, Mark 2026-12-06): крылатые ракеты, ударные дроны, планирующие бомбы - цели для РЛС и ракет
  // истребителей обеих сторон (сбитие своей ракетой +40) и для ЗРК (ground.js); обычные бомбы - нет. Цель в бою - «тень» оружия с его положением
  let FA = enemies, TA = T0; const MG = new Map(); /* оружие → тень */
  const interceptable = (w) => !w.dead && (w.W.kind === 'cruise' || w.W.uav || (w.W.kind === 'gps' && w.W.glide));
  function munGhosts() {
    if (!GW) { FA = enemies; TA = T0; return; }
    for (const [w, t] of MG) if (w.dead) { t.dead = true; MG.delete(w); }
    const fa = enemies.slice(), ta = T0.slice();
    for (const sd of ['east', 'west']) for (const w of GW.def[sd].wpns) {
      if (!interceptable(w)) continue; let t = MG.get(w);
      if (!t) { const nm = tr(w.W.short || w.W.name); t = { mun: w, team: sd === me.side ? 1 : 0, cid: NET ? -w.id : 0, /* онлайн: захват и пуск по оружию - номер −gid */ pos: w.pos, vel: new THREE.Vector3(), S: { name: nm, short: nm, code: '', rcs: w.rcs }, rcs: w.rcs, ir: w.ir, r: 3, hp: 10, dead: false, yaw: 0, pitch: 0, ab: false, speed: 0 }; MG.set(w, t); }
      t.vel.copy(w.dir).multiplyScalar(w.speed); t.speed = w.speed; t.yaw = Math.atan2(-w.dir.x, -w.dir.z); t.pitch = Math.asin(Math.max(-1, Math.min(1, w.dir.y)));
      (t.team === 1 ? fa : ta).push(t);
    }
    FA = fa; TA = ta;
  }
  function munDown(t, msl) {
    const w = t.mun; t.dead = true; MG.delete(w); if (msl) msl.munHit = true; /* за перехват - только +40, без «попадания» */ if (w.dead) return; w.dead = true; w.intercepted = true;
    FX.explosion(w.pos, 8, 'air'); S_.explosion && S_.explosion(dist(w.pos), 0.5, 'air');
    const ko = msl && !msl.sam ? msl.owner : null; if (ko && ko.pilot) { ko.pilot.int++; ko.pilot.score += 40; } /* бот - в таблицу боя */
    if (ko === P) { score += 40; avInt++; sayKill(tr('{0}: перехвачено', [t.S.name]), 40); }
    feedOut(ko ? who(ko) : msl && msl.sam ? wName(msl) : '', ko ? ko.team : msl && msl.sam ? (msl.side === me.side ? 0 : 1) : -1, ko ? wName(msl) : '', t.S.name, t.team, ko === P ? 40 : 0);
  }
  const B = createBattle({
    mission: (e) => botMission(e), /* штурмовики-боты: заход на цель и сброс (ниже) */
    tactics: !train, threat: (e) => (GW && !NW ? samThreat(GW, e) : null), /* ИИ с тактикой (battle.js; уроки - прежний, они под него), уход и от ракет ЗРК наземной войны */
    mode: () => MODE, noGuns: true, ground, world, remoteCM: () => NET, /* онлайн: увод ракет ловушками считает сервер, здесь - только картинка */
    opponents: (o) => (o.team === 0 ? FA : TA), /* T0 - игрок и союзные боты (обновляется в update); FA / TA - с летящим оружием (наземная война, munGhosts) */
    targetable: (t) => !t.dead && !(t === P && (ghostT > 0 || onBase)), /* на земле своего аэродрома - не цель (Mark 2026-12-02) */
    canAct: () => !P.dead,
    hurt: (t, amount, by, msl) => { if (t !== P || ghostT > 0 || P.dead) return; if (train) { hitT = 0.6; S_.hit(); emit('hurt', msl); return; } /* учебная ракета урона не наносит */ // зоны (sim/damage.js): крылья, хвост, двигатели, бак - по стороне подрыва
      const ev = hitZones(P, amount, msl ? msl.pos : null); if (dmgVis) dmgVis.sync(P); P.hp -= amount; hitT = 0.6; S_.hit(); if (ev.includes('fire')) S_.alarm();
      if (P.hp <= 0) { const ko = msl && !msl.sam ? msl.owner : null; if (ko && ko.pilot) { ko.pilot.k++; ko.pilot.score += RULES.kill; } feedOut(ko ? who(ko) : wName(msl), ko ? ko.team : 1, ko ? wName(msl) : '', ME_NAME, 0); /* лента и таблица боя */
        lost(tr('сбит')); boom(P.pos, 2.2); } else say(tr('попадание: −{0}{1}', [Math.round(amount), ev.length ? ' · ' + ev.map((k) => EVN[k] || k).join(', ') : ''])); },
    sunDir: AU.uSun.value, sunVis: () => AU.uOvc.value < 0.5,
    fx: {
      launchPos(o, key, slot, out) { const mt = o === P && slot && mounts && mounts[slot.i]; if (mt && mt.mesh) { mt.mesh.updateMatrixWorld(true); mt.mesh.getWorldPosition(out); return; } fwdOf(o, V); out.copy(o.pos).addScaledVector(V, 2).add(V2.set(0, -1.2, 0)); },
      launched(m) { if (m.owner === P) S_.airLaunch(30); else S_.airLaunch(dist(m.pos)); aamModel(MISSILES[m.key].model).then((t) => { if (!t || m.dead) return; m.mesh = t.clone(); scene.add(m.mesh); }); m.puffT = 0; },
      motor(m, on) { m.motorOn = on; },
      detonated(m, dealt) { if (m.mesh) { scene.remove(m.mesh); m.mesh = null; } boom(m.pos, dealt ? 1 : 0.6); S_.explosion(dist(m.pos), dealt ? 0.8 : 0.5, 'air'); },
      killed(e, by, msl) { if (e === P) return; if (e.mun) { munDown(e, msl); return; } const ko = msl && !msl.sam ? msl.owner : null, ours = !!(msl && msl.sam && msl.side === me.side && e.team === 1), half = Math.round(RULES.kill / 2);
        if (e.pilot) e.pilot.d++; if (ko && ko.pilot && ko.team !== e.team) { ko.pilot.k++; ko.pilot.score += RULES.kill; } /* таблица боя: лётчики ботов */ if (ours) score += half; emit('kill', e, msl); kills += e.team === 1 && (!msl || msl.owner === P || !allyBots) ? 1 : 0; /* со союзниками - только свои сбития */ if (msl && msl.owner === P) score += RULES.kill; boom(e.pos, 2.5); S_.planeKill(dist(e.pos)); const sh = meshes.get(e); if (sh) { foeWreck(sh, sh.children[0], e.vel); scene.remove(sh); meshes.delete(e); }
        if (ko === P) sayKill(tr('{0} сбит', [e.S.name || tr('противник')]), RULES.kill); /* по центру - только своё; сбития союзников, ЗРК и противника - в ленту справа */
        feedOut(ko ? who(ko) : msl && msl.sam ? wName(msl) : '', ko ? ko.team : msl && msl.sam ? (msl.side === me.side ? 0 : 1) : -1, ko ? wName(msl) : msl ? '' : by ? trIf(by) : '', who(e), e.team, ko === P ? RULES.kill : ours ? half : 0); },
      cmDrop(o, type) { S_.flare(); cmFx(o, type); }, aiCM(o, type) { cmFx(o, type); }, /* ловушки - как в «Вылете» (cmfx.js): ЛТЦ - каплей с дымной лентой (по тику ниже), диполи - облаком из точек отстрела */
      missileResult(m, hit) { emit('mslEnd', m, hit); if (m.owner === P && hit && !m.munHit) { score += RULES.hit; sayHit(RULES.hit); const t = m.target; if (t && !t.dead && t.hp > 0) feedOut(ME_NAME, 0, wName(m), who(t), t.team, 0, true); } },
      hit(e, amount) { if (e.fm) hitZones(e, amount, null); }, // боты: повреждённый летит хуже (подъёмная сила, тяга, управление)
      radarLost() { say(tr('срыв захвата')); },
    },
  });
  // ПВО аэродромов (sam.js): одиночный бой - комплексы стреляют здесь; онлайн - стреляет сервер, здесь только кто облучает (для СПО) и зона
  const SAMS = sites && !train && !war ? createSAMs({ battle: B, sites, teamOf: (sd) => (sd === me.side ? 0 : 1), foes: (tm) => (tm === 0 ? enemies : T0), ground, fire: !NET,
    targetable: (t) => !t.dead && !(t === P && (ghostT > 0 || onBase)) }) : null; let inSam = false;
  // наземная война «Прикрытие + Штурмовка + ПВО» (ground.js): ЗРК игроков, базы, ударное оружие; самолёты стороны - T0 (я и союзники) или противники
  P.side = me.side; P.plane = name;
  // онлайн (NW): зеркало боя сервера (createGroundMirror) - состояние по событиям gs / gu / … и снимкам, сброс и перестановка - команды серверу; очки - сервера (score)
  const isMe = (o) => (NET ? o === myId() : o === P);
  // гибель объекта / ЗРК: своё - по центру, всё - в ленту (стрелок онлайн - id игрока, в одиночном бою - самолёт); боты одиночного боя - в таблицу боя
  const gwOwn = (o) => (NET ? nameOf(o) : who(o)), gwFeed = (d, name, pts) => feedOut(gwOwn(d.owner), d.side === me.side ? 1 : 0, '', name, d.side === me.side ? 0 : 1, isMe(d.owner) ? pts : 0);
  const gwEvent = (k, d) => { emit('gw', k, d); if (k === 'wpnEnd' && !NET && d.w && d.w.owner === P && d.res) { const n = [...d.res.objects.filter((o) => !o.dead).map((o) => trIf(o.name)), ...d.res.units.filter((u) => !u.dead).map((u) => trIf(u.S.short || u.S.name))].slice(0, 3); for (const q of n) feedOut(ME_NAME, 0, trIf(d.w.W.short || ''), q, 1, 0, true); } /* своё оружие задело, но не уничтожило - строка «попадание» */ /* обучение (training.js): шаги по событиям наземной войны */ if (k === 'objDead') { const v = d.o.value || 100; if (!NET && d.owner && d.owner.pilot) { d.owner.pilot.obj++; d.owner.pilot.score += v; } if (d.side !== me.side) { if (!NET && d.owner === P) { score += v; avObj++; } if (isMe(d.owner)) sayKill(tr('{0} уничтожен', [d.o.name]), v); } gwFeed(d, d.o.name, v); }
      else if (k === 'unitDead') { const n = tr(d.u.S.short || d.u.S.name); if (!NET && d.owner && d.owner.pilot) { d.owner.pilot.sam++; d.owner.pilot.score += 60; } if (d.side !== me.side) { if (!NET && d.owner === P) { score += 60; avSam++; } if (isMe(d.owner)) sayKill(tr('ЗРК {0} уничтожен', [n]), 60); } gwFeed(d, n, 60); }
      else if (k === 'samSpare' && d.side === me.side) say(tr('Второй ЗРК {0} развёрнут', [tr(d.u.S.short || d.u.S.name)]), 3);
      else if (k === 'samReady' && d.side === me.side) say(tr('ЗРК {0} развёрнут на новой позиции', [tr(d.u.S.short || d.u.S.name)]), 3);
      else if (k === 'boom' && S_.explosion) S_.explosion(dist(d.p), d.air ? 0.5 : Math.min(1, 0.4 + d.R / 80), d.air ? 'air' : 'ground'); };
  const v3a = (v) => (v ? [v.x, v.y, v.z] : null);
  const GW = !war || !sites ? null : NW ? createGroundMirror({ scene, FX, H: ground, plan: war.plan, craftOf: (cid) => (cid > 0 ? pOf(cid) : null), onEvent: gwEvent,
    act: { reloc: (id, spot) => net.reloc(id, spot), ag: (k, o) => net.ag(k, v3a(o.aim), o.target ? o.target.id : 0, v3a(o.dir), netSt(plane.info())) } })
    : createGround({ scene, FX, H: ground, coverAt: war.coverAt, plan: war.plan, airs: [sites.east, sites.west].filter(Boolean), sams: war.sams, reserve: war.reserve, ar: war.ar || 4, mode: PRO ? 'real' : 'arcade',
      crafts: (sd) => (sd === me.side ? T0 : enemies), damage: (a, amt, by, from) => B.damage(a, amt, by, { pos: from || a.pos, M: { short: by }, sam: true, side: a === P || a.team === 0 ? foeSide : me.side }), /* sam - сбил ЗРК стороны side: хозяину половина очков */
      onEvent: gwEvent }); /* команда 0 - своя сторона (и в онлайне: на картинке «я» - 0) */
  // машины ПВО на площадке: свои модели основной игры (корпус, башня, качающаяся часть, ракеты на направляющих), башня - за целью комплекса
  function samMeshes(dt) {
    if (!SAMS) return;
    for (const u of SAMS.units) {
      let v = u.vis;
      if (!v) { if (u.visT > 0) { u.visT -= dt; continue; } u.visT = 1; wantUnit(u.def.unit); const gm = unitModelGlb(u.def.unit), Ld = LNCH[u.def.unit] && LNCH[u.def.unit].L[0]; if (!gm || !Ld) continue;
        const g = new THREE.Group(), tg = new THREE.Group(), cg = new THREE.Group(); if (gm.body) g.add(gm.body); if (gm.turret) tg.add(gm.turret); if (gm.cradle) cg.add(gm.cradle);
        if (gm.missile) for (const sp of Ld.slots) { const q = gm.missile.clone(); q.position.fromArray(sp); cg.add(q); }
        tg.position.fromArray(Ld.tp); cg.position.fromArray(Ld.cp); tg.add(cg); g.add(tg); g.position.copy(u.base); g.rotation.y = (sites[u.side].a || 0) + (u.def.lx > 0 ? Math.PI / 2 : -Math.PI / 2); scene.add(g); v = u.vis = { g, tg, cg }; }
      if (dist(u.base) > 6000) continue; const want = u.tgt ? u.aimYaw - v.g.rotation.y : 0, cur = v.tg.rotation.y, dy = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
      v.tg.rotation.y = cur + Math.max(-1.2 * dt, Math.min(1.2 * dt, dy)); v.cg.rotation.x += ((u.tgt ? Math.max(0, Math.min(1.1, u.pitch)) : 0.1) - v.cg.rotation.x) * Math.min(1, dt * 2);
    }
  }
  // после ремонта (Mark 2026-12-03): плавное затемнение, за ним самолёт - на место старта боя (как в начале), снова видно
  const fadeEl = document.createElement('div'); fadeEl.style.cssText = 'position:fixed;inset:0;background:#05070a;opacity:0;pointer-events:none;transition:opacity .45s ease;z-index:40;'; document.body.appendChild(fadeEl);
  let fading = false;
  function fadeSwap(fn) { if (fading) { fn(); return; } fading = true; fadeEl.style.transition = 'opacity .45s ease'; fadeEl.style.opacity = '1';
    setTimeout(() => { try { fn(); } finally { setTimeout(() => { fadeEl.style.transition = 'opacity .7s ease'; fadeEl.style.opacity = '0'; fading = false; }, 250); } }, 470); }
  const toStart = () => { if (!P.dead && !plane.info().crash && !over) { plane.reset(); repairT = -1; repDone = true; } }; /* reset - на место старта, стоит; onReset пополнит то же, что ремонт */
  function lost(why, self = 'crash') { if (NET) { if (netDown) return; netDown = true; plane.crash(why); net.self(self); say(why, 4); return; } /* онлайн: потерю засчитывает сервер (kill) - вылеты и новый вылет оттуда */
    if (train) { plane.crash(why); say(tr('{0} · вылет заново', [why]), 3); emit('lost', why); return; } /* обучение: гибель - новый вылет без счёта вылетов */ deaths++; sorties--; plane.crash(why); if (sorties <= 0) end(tr('вылеты кончились')); else if (SET) { say(why, 4); downAt = performance.now() / 1000; sortieOpen = true; emit('down', why); } else say(tr('{0} · осталось вылетов: {1}', [why, sorties]), 4); } /* набор 2+2+2: обломки лежат (plane.hold), окно вылета (sortie.js) - выбор следующего борта */
  // бой с ботами (Mark 2026-12-06: «Бой закончился по времени - все равно ведь кто-то победил? Надо нормальную боевую свободку сделать»): итог как в онлайне -
  // победа стороны по очкам (у кого больше - тот и победил, поровну - ничья), счёт сторон, таблицы пилотов; в наземной войне - объекты и ЗРК сторон.
  // Стороны в итогах - как у сервера: 0 восток, 1 запад
  function teamsEnd(why) {
    const T = table(); if (!T) return null;
    const sx = (t) => ((t === 0 ? me.side : foeSide) === 'east' ? 0 : 1), sc = [0, 0];
    sc[sx(0)] = T.score[0]; sc[sx(1)] = T.score[1];
    const players = T.rows.map((r, i) => ({ id: r.me ? 'me' : 'b' + i, team: sx(r.team), name: r.name, planeName: r.plane, k: r.k, d: r.d, score: r.score, bot: !!r.bot }));
    const ground = GW && war ? ['east', 'west'].map((sd) => ({ left: GW.def[sd].objects.filter((o) => !o.dead).length, all: GW.def[sd].objects.length, sam: GW.def[sd].units.filter((u) => u.dead).length })) : null;
    return { win: sc[0] === sc[1] ? -1 : sc[0] > sc[1] ? 0 : 1, why: 'time', whyText: why, score: sc, players, ground, myTeam: sx(0) };
  }
  function end(why) { if (over) return; over = { why, score, kills, deaths, avObj, sams: avSam, avInt, sorties, sortiesMax: RULES.sorties, teams: NET || train ? null : teamsEnd(why) }; /* вылеты - на момент конца (последний кадр «Табло» снят до потери борта) */ if (ui) { ui.over(over); return; } overEl.innerHTML = `<b>Бой окончен</b><br>${why}<br>очки ${score} · сбито ${kills} · потеряно ${deaths}<br>`;
    const b = document.createElement('button'); b.textContent = 'новый бой'; b.style.cssText = 'margin-top:10px;font:inherit;padding:8px 16px;border:0;border-radius:6px;background:#2f6b47;color:#fff;pointer-events:auto;'; b.onclick = restart; overEl.appendChild(b);
    if (onExit) { const x = document.createElement('button'); x.textContent = 'в ангар'; x.style.cssText = b.style.cssText + 'margin-left:8px;background:#4a5563;'; x.onclick = () => onExit(over); overEl.appendChild(x); } /* игра (avia.html): выход в меню через створки */
    overEl.style.display = ''; }
  function restart() { if (NET) return; ROSTER[0].length = ROSTER[1].length = 0; binoOff(); over = null; if (ui) ui.over(null); overEl.style.display = 'none'; score = 0; kills = 0; deaths = 0; avObj = avSam = avInt = 0; timeLeft = RULES.time; sorties = RULES.sorties; started = false;
    for (const e of [...enemies, ...allies]) { e.dead = true; const sh = meshes.get(e); if (sh) { scene.remove(sh); meshes.delete(e); } } enemies.length = 0; allies.length = 0; spawnT = -1; botsOn = false; for (const m of B.missiles) { m.dead = true; if (m.mesh) scene.remove(m.mesh); } B.missiles.length = 0; if (SET) { flown.clear(); sortieOpen = true; cur = firstFree() || cur; applySortie(); emit('sortie'); } /* новый бой: на полосе - первый борт набора */ plane.reset(); }
  // сбитый чужой самолёт (бот, соперник онлайн) разламывается и горит, как свой (Mark 2026-12-04); взрыв уже дал boom. Не больше 3 разом и
  // ближе 6 км: каждая гибель - три копии модели и густой шлейф, на телефоне - 2
  function foeWreck(ship, model, vel) {
    if (!ship || !model || !ship.visible || model.visible === false) return; ship.updateMatrixWorld(true);
    if (burnt.filter((w) => w.foe && !w.done).length >= (phone ? 2 : 3) || ship.position.distanceTo(camera.position) > 6000) return;
    const w = createWreck({ scene, model, ship, vel, ground, fx: FX, wind: WIND, boom: false }); w.foe = true; burnt.push(w);
  }
  function boom(p, k) { FX.explosion(p, k >= 1.5 ? 30 : 6 + 4 * k, k >= 1.5 ? 'plane' : 'air'); } /* разрыв ракеты / сбитый самолёт - взрывы основных режимов */

  // боты: модель противника, лётная модель игры, подвеска и РЛС «Авиа боя»
  // пара: ведущий и ведомый (держится справа-сзади, пока далеко; в бою - сам), мастерство пары - случайное (новичок / опытный / ас)
  const SKILL = [[0.3, tr('новичок')], [0.55, tr('опытный')], [0.85, tr('ас')]]; const TP = [{ lead: null, skill: SKILL[1] }, { lead: null, skill: SKILL[1] }]; /* пара - своя у каждой команды */
  // d0 - как далеко впереди игрока (урок «Обучения» - ближе); без него - со своего аэродрома (Mark 2026-12-03: «должны лететь со своего аэродрома»):
  // пара уходит от полосы к аэродрому соперника разомкнутым строем (3,5 км по фронту, ведомый выше), в бою заходит клещами (battle.js e.flank),
  // ракеты кончились - домой (e.home), там садится (снимается) и через RESPAWN_BOT с взлетает новый. team 0 - союзник игрока (со своего аэродрома игрока)
  // штурмовиков в воздухе у команды - не больше половины (Mark 2026-12-06); игрок-штурмовик считается
  const strikers = (team) => (team === 1 ? enemies : allies).filter((e) => !e.dead && e.mission).length + (team === 0 && war && war.role === 'strike' && !P.dead ? 1 : 0);
  function spawnBot(i, d0 = null, team = 1) {
    const F = team === 1, strike = !!war && d0 === null && (i >> 1) % 2 === 1 && (F ? SFOES : SALLIES).length > 0 && strikers(team) < Math.floor((F ? bots : allyBots + 1) / 2), kN = d0 === null ? typeFor(team, strike) : foeName, K = LM(kN), base = F ? foeHome : home, aim = F ? home : foeHome, tp = TP[team];
    let SL = null; if (strike) { const L = strikeLoads(kN).map((l, j) => j).filter((j) => strikeLoads(kN)[j].items.every(([a]) => AG[a].kind !== 'rocket')); SL = sortieLoad(kN, 'strike', L[Math.floor(Math.random() * L.length)]); for (const [a] of SL.ag) wantWeapon(a); }
    if (i % 2 === 0) { tp.skill = SKILL[Math.floor(Math.random() * SKILL.length)]; tp.lead = null; }
    const S = { ...AC.fighter, name: K.name, code: K.code, rcs: K.rcs, ir: K.ir, cm: K.cm, radarR: K.radar.range, hp: 100, skill: tp.skill[0], rank: tp.skill[1] };
    const lead = tp.lead, wing = !!(lead && !lead.dead); let pos, yaw, off = null;
    if (d0 === null && base) {
      V.set((aim ? aim.x : world.cx || 0) - base.x, 0, (aim ? aim.z : world.cz || 0) - base.z).normalize(); const side = V2.set(-V.z, 0, V.x);
      pos = new THREE.Vector3(base.x, 0, base.z).addScaledVector(V, 4500 + Math.random() * 2500).addScaledVector(side, (wing ? 1 : -1) * (1500 + Math.random() * 800) + (F ? 0 : (i >> 1) * 900));
      pos.y = ground(pos.x, pos.z) + 1600 + Math.random() * 1200 + (wing ? 600 : 0); yaw = Math.atan2(-V.x, -V.z);
      if (wing) off = new THREE.Vector3().addScaledVector(side, 3500).addScaledVector(V, -1200).add(V2.set(0, 600, 0));
    } else {
      fwdOf(P, V); V.y = 0; if (V.lengthSq() < 0.01) V.set(1, 0, 0); V.normalize();
      const side = V2.set(-V.z, 0, V.x); pos = P.pos.clone().addScaledVector(V, d0 ?? 36000).addScaledVector(side, (i - 0.5) * 6000 + (Math.random() - 0.5) * 4000);
      pos.y = Math.max(ground(pos.x, pos.z) + 1500, 4000 + Math.random() * 3000); yaw = Math.atan2(V.x, V.z);
      if (wing) { pos.copy(lead.pos).addScaledVector(side, 700).addScaledVector(V, 500); pos.y = lead.pos.y - 150; off = new THREE.Vector3(700, -150, 500); }
    }
    const e = B.spawnCraft('fighter', S, SL ? SL.aam.map((k) => 'av_' + k) : K.load.slice(), pos, yaw, wing ? lead : null, off, team, kN);
    if (SL) { e.mission = { phase: 'in', ag: SL.ag.flatMap(([k, n]) => Array(n).fill(k)), t: null, cd: 0, alt: AV_STRIKE[kN] ? 3500 : 1500 }; for (const k of e.msl.filter(Boolean)) aamModel(MISSILES[k.key || k].model); }
    e.fm = aviaFM(SPECS[kN] ? kN : K.side === 'west' ? 'f16' : 'mig29'); /* с механизацией и щитками (hilift.js) - бот пользуется ими сам (botHL) */ e.fuel = 0.8; e.payload = 900; e.sid = ++sid; e.side = K.side; (F ? enemies : allies).push(e); pilotFor(e, F ? 1 : 0); /* лётчик места - таблица боя */ if (!wing) tp.lead = e;
    if (d0 === null && base) { e.flank = wing ? 1 : -1; e.altOff = wing ? 2200 : 600; e.home = new THREE.Vector3(base.x, ground(base.x, base.z) + 1500, base.z); } /* клещи: ведущий слева, ведомый справа и выше */
    return e;
  }
  // штурмовик-бот: общий с сервером ground-core.js strikeMission (обход раскрытых ЗРК, малая высота, «горка», уход после сброса). ИИ думает 4 раза в секунду
  const botMission = (e) => (GW ? strikeMission(GW, e, ground) : false);
  function dropBot(e) { e.dead = true; const sh = meshes.get(e); if (sh) { scene.remove(sh); meshes.delete(e); } } // сел на своём аэродроме - снять без сбития
  // механизация бота: закрылки - в медленном ближнем бою на вираже (выше предела своих закрылков - убраны, с запасом), щитки - когда
  // догоняет игрока сзади слишком быстро и проскочил бы вперёд; скорости - игровые, как у игрока (hilift.js)
  function botHL(e, dt) {
    const h = e.fm && e.fm.hl; if (!h) return;
    const T = e.tgt && !e.tgt.dead ? e.tgt : P, d = e.pos.distanceTo(T.pos), kmh = e.speed * 3.6, vs = e.fm.vStall(e); /* относительно своей цели (союзник - противника) */
    if (!e.hlF && d < 4000 && kmh < h.v * 0.85 && (e.n || 1) > 2) e.hlF = true;
    else if (e.hlF && (kmh > h.v * 0.93 || d > 5500)) e.hlF = false;
    fwdOf(e, V); V2.copy(T.pos).sub(e.pos); const behind = V2.lengthSq() > 1 && angleBetween(V, V2) < 0.6, clos = d > 1 ? -(T.vel ? V2.dot(T.vel) : 0) / d + e.speed * Math.cos(angleBetween(V, V2)) : 0;
    const br = behind && d < 1500 && clos > 70 && e.speed > 1.5 * vs;
    hlStep(e, dt, e.hlF, br, 1, kmh);
  }
  function botMesh(e) {
    let sh = meshes.get(e); if (sh) return sh; if (!modelLoaded(e.model)) return null;
    const pm = planeModel(e.side || foe.side, 'fighter', e.model); if (!pm) return null; sh = new THREE.Group(); sh.rotation.order = 'YXZ'; sh.add(pm.obj); scene.add(sh); meshes.set(e, sh); e.flames = createFlames(pm.obj, pm.nozzles, pm.nr || 0.45, AU, e.model); e.aero = createAero(pm.obj, { key: e.model, nozzles: pm.nozzles, nr: pm.nr || 0.45, dry: !!flameOf(e.model).noAB, ro: 255 }); /* шлейф без форсажа, «юбка», жгуты с законцовок (aero.js) */ e.rig = surfRig(pm.obj, planeMeta(e.model)); e.r0 = e.roll; e.fireVis = planeFire(pm.obj, { nozzles: pm.nozzles, nr: pm.nr }, FX); /* горящий двигатель или бак - пламя листом и чёрный след (Mark 2026-12-04) */ return sh; /* рули ботов - по их угловым скоростям: ручки у бота нет, крен - по ходу угла */
  }

  // ── обучение (training.js): учебные боты летят прямо и не стреляют сами; сценарий ставит их (trainBot) и по сигналу пускает ракету по игроку (trainShoot) ──
  function trainBot(pos, yaw, speed, armed = false) { // без оружия (мишень) или с оружием «Авиа боя» (нападающий)
    const S = { ...AC.fighter, name: foe.name, code: foe.code, rcs: 3, ir: 1, cm: 0, radarR: armed ? foe.radar.range : 0, hp: 60, skill: 0.5, rank: tr('мишень') };
    const e = B.spawnCraft('fighter', S, armed ? foe.load.slice() : [], pos, yaw, null, null, 1, foeName);
    e.train = true; e.speed = speed; e.thr = 0.8; e.ab = false; e.cmFlare = e.cmChaff = 0; e.sid = ++sid; fwdOf(e, e.vel).multiplyScalar(speed); enemies.push(e); return e;
  }
  function trainFly(e, dt) { // прямо по курсу, постоянная скорость; над землёй не ниже 900 м; у границы арены - плавный разворот; захват (trainLock) - пока РЛС бота видит игрока
    if (e.stt && (P.dead || !B.aiSees(e, P))) e.stt = false;
    const out = Math.max(Math.abs(e.pos.x - (world.cx || 0)), Math.abs(e.pos.z - (world.cz || 0))) > world.R - 8000; if (out) e.yaw += 0.12 * dt;
    e.pitch = 0; e.roll += ((out ? -0.5 : 0) - e.roll) * Math.min(1, 2 * dt); fwdOf(e, e.vel).multiplyScalar(e.speed); e.pos.addScaledVector(e.vel, dt);
    const g = ground(e.pos.x, e.pos.z) + 900; if (e.pos.y < g) e.pos.y += Math.min(g - e.pos.y, 80 * dt);
  }
  function trainShoot(e, kind = 'ir') { // нападающий пускает по игроку ракету: kind 'ir' - с тепловой ГСН, 'radar' - радиолокационную (нет у него - как у игрока); нос на игрока только на момент пуска
    const rk = (l) => l.find((k) => kindOf(k) !== 'ir'), key = kind === 'radar' ? rk(foe.load) || rk(me.load) : foe.load.find((k) => kindOf(k) === 'ir') || foe.load[foe.load.length - 1], y0 = e.yaw, p0 = e.pitch;
    if (kind === 'radar') { e.tgt = P; e.stt = true; } /* полуактивной нужен подсвет: захват бота держится, пока он видит игрока (trainFly) */
    V.copy(P.pos).sub(e.pos); e.yaw = Math.atan2(-V.x, -V.z); e.pitch = Math.asin(V.y / (V.length() || 1)); const m = B.launchMissile(e, key, P, null); e.yaw = y0; e.pitch = p0; return m;
  }
  function trainLock(e, on) { e.tgt = P; e.stt = !!on; } // учебный бот берёт игрока на сопровождение (на СПО - «захват») или отпускает
  // мишень отстреливает ловушки; m - ракета игрока: первая ловушка её уводит наверняка (урок «Тепловая ракета» - повторить пуск)
  function trainFlares(e, m) { e.cmFlare = Math.max(e.cmFlare || 0, 2); B.dropCM(e, 'flare'); const c = B.cms[B.cms.length - 1]; if (m && !m.dead && !m.decoy && c && c.type === 'flare') { m.decoy = c; m.why = 'flare'; } }
  // противники с ИИ боя (как в бою, по одному или парой) на d метров впереди - урок «Правила боя», «Контрольный бой»
  function trainFoes(n, d) { const out = []; for (let i = 0; i < n; i++) { const e = spawnBot(i, d); e.tf = true; out.push(e); } return out; }
  // учебное повреждение (урок «Повреждения»): осколки сзади слева - зоны sim/damage.js (hitZones), двигатель загорается; корпус не ниже 30 %
  const QH = new THREE.Quaternion(), EH = new THREE.Euler();
  function trainHurt(amount) {
    if (P.dead) return []; if (!P.dz) initDamage(P);
    V.set(-6, 0, 12).applyQuaternion(QH.setFromEuler(EH.set(P.pitch, P.yaw, P.roll, 'YXZ'))).add(P.pos);
    const ev = hitZones(P, amount, V, () => 0.5); if (!P.fire) { P.dz.eng[0] = Math.min(P.dz.eng[0], 0.28); P.fire = 1; applyDamage(P); ev.push('fire'); }
    if (dmgVis) dmgVis.sync(P); P.hp = Math.max(30, P.hp - amount); hitT = 0.6; S_.hit(); S_.alarm();
    say(tr('попадание: −{0}{1}', [Math.round(amount), ev.length ? ' · ' + ev.map((k) => EVN[k] || k).join(', ') : '']), 4); return ev;
  }
  function clearTrain() { // убрать всех учебных ботов и их ракеты без сбитий и счёта
    for (const e of enemies) if (e.train || e.tf) { e.dead = true; const sh = meshes.get(e); if (sh) { scene.remove(sh); meshes.delete(e); } }
    for (const m of B.missiles) if (m.owner.train || m.owner.tf) m.dead = true;
  }
  const ammo = (kk) => load.filter((x) => x && (kk === 'ir') === (kindOf(x) === 'ir')).length;
  const refill = (ag = false) => { load = me.load.slice(); rearm = MODE.rearms; rearmT = -1; if (ag) agLoad = AGL.slice(); showMounts(); }; /* ag - и ударное (уроки «Смешанных») */
  const weaponName = (kk) => { const k = me.load.find((x) => (kk === 'ir') === (kindOf(x) === 'ir')); return k ? MISSILES[k].short : ''; };
  const selected = () => { const k = selKey(); return k ? (isAG(k) ? 'ag' : kindOf(k) === 'ir' ? 'ir' : 'radar') : sel; };

  // оружие: «радио» (ПАРГС/АРГС) и «ИК»; пуск
  const kindOf = (k) => MISSILES[k].kind, pick = (s) => load.findIndex((k) => k && (s === 'ir' ? kindOf(k) === 'ir' : kindOf(k) !== 'ir'));
  let agCur = null; const isAG = (k) => !!k && !MISSILES[k] && !!AG[k], agKey = () => (agCur && agLoad.includes(agCur) ? agCur : (agCur = agLoad.find((x) => x) || null));
  function selKey() {
    if (sel === 'ag') { const a = agKey(); if (a) return a; sel = 'radar'; }
    let i = pick(sel); if (i < 0) { sel = sel === 'ir' ? 'radar' : 'ir'; i = pick(sel); }
    if (i < 0 && agKey()) { sel = 'ag'; return agKey(); } /* ракеты кончились - на ударное */
    return i < 0 ? null : load[i];
  }
  const nextSel = () => { const order = ['radar', 'ir'].filter((g) => pick(g) >= 0).concat([...new Set(agLoad.filter((x) => x))].map((k) => 'ag:' + k)); if (!order.length) return; const cur = sel === 'ag' ? 'ag:' + agKey() : sel, nx = order[(order.indexOf(cur) + 1) % order.length]; if (nx.startsWith('ag:')) { sel = 'ag'; agCur = nx.slice(3); } else sel = nx; };
  // цель ПРР: излучающий ЗРК противника, ближний к носу, в конусе 60° и в дальности (контейнер ей не нужен - идёт по излучению)
  // дальность пуска с высоты h над целью и скорости самолёта (avia/ranges.js, Mark 2026-12-06: «пересмотри по всем юнитам»; то же - сервер avia-war.js podWhy)
  const agRange = (W, k, T) => (k && W ? avRange(k, W, T ? P.pos.y - T.y : 1e9, P.speed) : 14000), agNear = (W, k, T) => (k && W && T ? avNear(k, W, P.pos.y - T.y, P.speed) : 0);
  const hDist = (T) => Math.hypot(T.x - P.pos.x, T.z - P.pos.z); // дальность - по земле (так считает таблица)
  function agPick(W) {
    if (!GW || !W || W.kind !== 'arm') return null;
    fwdOf(P, V); const cone = 60 * D2R, k = agKey(); let best = null, ba = 1e9;
    for (const t of GW.targets(foeSide, true)) { if (!t.u.shown) continue; /* нераскрытый (до первого пуска) - не цель, как у контейнера (podCands) и на сервере */ if (hDist(t.pos) > agRange(W, k, t.pos)) continue; const a = angleBetween(V, V2.copy(t.pos).sub(P.pos)); if (a < cone && a < ba) { ba = a; best = t; } }
    return best;
  }
  // ── прицельный контейнер «ТВ» (Mark 2026-12-06: «а не лучше сделать через ТВ и в авиа боях?»; как «Вылет» основной игры, air.js) ──
  // управляемое ударное (лазерные и ТВ-бомбы, ракеты «воздух-земля», по координатам, крылатые): контейнер сам берёт ближайшую цель впереди (70° от носа:
  // объекты базы противника, потом его ЗРК, уже выдавшие себя пуском); «Захват» / R - следующая (слева направо). Захват точки - 1 с подряд: цель не дальше
  // 45 км и не ближе 1 км, самолёт выше 400 м над землёй, цель не за корпусом (выше 10° над крылом или сзади) и не за рельефом; захваченная точка держится.
  // Лазерным, ТВ и ракетам нужен захват; по координатам и крылатым хватает выбранной цели (её место известно). Окно - stand.js (pod.js), пока выбрано такое оружие
  const POD_KINDS = new Set(['lgb', 'tvb', 'agm', 'gps', 'cruise']), POD_R = AV_POD_R, POD_H = 400, POD_ACQ = 1;
  const pod = { show: false, tgt: null, lock: null, acq: 0, why: '', chkT: 0, pickT: 0, zi: 1, pos: new THREE.Vector3(), dir: new THREE.Vector3(0, -0.5, -1).normalize(), masked: false };
  const podOn = (W) => !!W && POD_KINDS.has(W.kind), coordW = (W) => W.kind === 'gps' || W.kind === 'cruise';
  const sameT = (a, b) => !!a && !!b && (a.u ? a.u === b.u : a.o === b.o);
  const podCands = () => (GW ? GW.targets(foeSide).filter((t) => t.kind === 'obj' || t.u.shown) : []); /* чужой ЗРК - после первого пуска (как метки) */
  function podPick() {
    fwdOf(P, V); let best = null, bs = 1e12;
    for (const t of podCands()) { V2.copy(t.pos).sub(P.pos); if (angleBetween(V, V2) > 70 * D2R) continue; const s = V2.length() + (t.kind === 'sam' ? 1e6 : 0); if (s < bs) { bs = s; best = t; } }
    return best;
  }
  function podSet(t) { pod.tgt = t; pod.lock = null; pod.acq = 0; pod.why = ''; pod.chkT = 0; }
  function podNext() { // «Захват» / R с ударным: следующая цель по направлению от носа (слева направо)
    const L = podCands(); if (!L.length) { S_.deny(); say(tr('Нет целей')); return; }
    const brg = (t) => { let b = Math.atan2(-(t.pos.x - P.pos.x), -(t.pos.z - P.pos.z)) - P.yaw; while (b > Math.PI) b -= 2 * Math.PI; while (b < -Math.PI) b += 2 * Math.PI; return -b; };
    L.sort((a, b) => brg(a) - brg(b)); const j = L.findIndex((t) => sameT(t, pod.tgt));
    podSet(L[(j + 1) % L.length]); S_.click && S_.click(); say(tr('Цель: {0}', [pod.tgt.name]), 1.4); emit('podTarget', pod.tgt);
  }
  const losOk = (a, b) => { const dx = b.x - a.x, dy = b.y + 2 - a.y, dz = b.z - a.z, L = Math.hypot(dx, dz); if (L < 1) return true; const n = Math.ceil(L / 120);
    for (let s = 1; s < n - 1; s++) { const t = s / n; if (a.y + dy * t < ground(a.x + dx * t, a.z + dz * t)) return false; } return true; }; /* последний шаг (~120 м у цели) не проверяем: склон под самой целью */
  const PE = new THREE.Euler(0, 0, 0, 'YXZ'), PQ = new THREE.Quaternion(), LQ = new THREE.Vector3();
  function updatePod(dt) {
    const k = sel === 'ag' ? agKey() : null, W = k && AG[k];
    pod.show = !!GW && podOn(W) && !P.dead && !over && !plane.info().crash && !netDown;
    pod.pos.copy(P.pos); pod.pos.y -= 1.5;
    if (!pod.show) return;
    if (pod.tgt && t0dead(pod.tgt)) podSet(null);
    if (pod.lock && pod.pos.distanceTo(pod.lock) > POD_R[1] * 1.2) { pod.lock = null; pod.acq = 0; } /* ушли дальше 54 км - сопровождение потеряно, захват заново */
    if (!pod.tgt && (pod.pickT -= dt) <= 0) { pod.pickT = 0.5; const t = podPick(); if (t) podSet(t); }
    { const k = agKey(), W = AG[k], T = pod.lock || (pod.tgt && pod.tgt.pos); pod.coord = !!W && coordW(W); pod.zone = ''; pod.R = 0;
      if (T && W) { const dh = hDist(T); pod.R = agRange(W, k, T); pod.zone = dh > pod.R ? 'far' : dh < agNear(W, k, T) ? 'near' : 'ok'; } }
    if (pod.lock) pod.dir.copy(pod.lock).sub(pod.pos).normalize();
    else if (pod.tgt) pod.dir.copy(pod.tgt.pos).sub(pod.pos).normalize();
    else { fwdOf(P, pod.dir); pod.dir.y -= 0.45; pod.dir.normalize(); }
    PQ.setFromEuler(PE.set(P.pitch, P.yaw, P.roll || 0, 'YXZ')).invert(); LQ.copy(pod.dir).applyQuaternion(PQ);
    pod.masked = Math.asin(Math.max(-1, Math.min(1, LQ.y))) > 0.17 || Math.abs(Math.atan2(LQ.x, -LQ.z)) > 2.8; /* контейнер под фюзеляжем: вверх и назад не видит */
    if (pod.tgt && !pod.lock && (pod.chkT -= dt) <= 0) {
      pod.chkT = 0.1; const T = pod.tgt.pos, d = pod.pos.distanceTo(T), h = P.pos.y - ground(P.pos.x, P.pos.z);
      pod.why = d > POD_R[1] ? tr('далеко - ближе {0} км', [POD_R[1] / 1000]) : d < POD_R[0] ? tr('слишком близко') : h < POD_H ? tr('низко - выше {0} м', [POD_H]) : pod.masked ? tr('закрыта корпусом') : !losOk(pod.pos, T) ? tr('закрыта рельефом') : '';
      if (pod.why) pod.acq = 0; else if ((pod.acq += 0.1) >= POD_ACQ) { pod.lock = T.clone(); pod.acq = 0; S_.lock && S_.lock(); emit('podLock', pod.tgt); }
    }
  }
  function fireAG() {
    const i = agLoad.indexOf(agKey()); if (i < 0 || !GW) { say(tr('ударного оружия нет')); return; }
    const k = agLoad[i], W = AG[k]; let aim = null, target = null, dir;
    if (W.kind === 'rocket') dir = fwdOf(P, new THREE.Vector3());
    else if (podOn(W)) {
      const t = pod.tgt && !t0dead(pod.tgt) ? pod.tgt : null; if (!t) { S_.deny(); say(tr('ТВ: нет цели впереди')); return; }
      if (!pod.lock && !coordW(W)) { S_.deny(); say(pod.why ? tr('ТВ: {0}', [pod.why]) : tr('ТВ: идёт захват')); return; }
      if (pod.lock && !coordW(W)) { const h = P.pos.y - ground(P.pos.x, P.pos.z), why = pod.pos.distanceTo(pod.lock) < POD_R[0] ? tr('слишком близко') : h < POD_H ? tr('низко - выше {0} м', [POD_H]) : !losOk(pod.pos, pod.lock) ? tr('закрыта рельефом') : '';
        if (why) { S_.deny(); say(tr('ТВ: {0}', [why])); return; } } /* в момент сброса - те же условия, что при захвате (их же проверяет сервер онлайна: avia-war.js podWhy) */
      { const T = pod.lock || t.pos, R = agRange(W, k, T); if (hDist(T) > R) { S_.deny(); say(tr('далеко - ближе {0}', [KM(R)])); return; } if (hDist(T) < agNear(W, k, T)) { S_.deny(); say(tr('слишком близко')); return; } } /* по координатам без захвата - в своей дальности */
      aim = (pod.lock || t.pos).clone(); target = t.u || null;
      if (W.kind === 'lgb' || W.kind === 'agm') P.laserSpot = aim.clone(); /* подсвет - контейнер держит захваченную точку */
    } else if (W.kind !== 'bomb') {
      const t = agPick(W); if (!t) { S_.deny(); say(tr('нет излучающего ЗРК впереди')); return; }
      aim = t.pos.clone(); target = t.u || null;
    }
    GW.release(P, k, { aim, target, dir }); agLoad[i] = null; showMounts(); S_.release(W.kind === 'agm' || W.kind === 'arm' || W.kind === 'cruise'); /* звук отделения, у ракет - запись пуска, как в «Вылете» (main.js); был S_.launch - такого звука нет (Mark 2026-12-09: «у пуска ракет по ПВО нет звука») */ say(tr('{0}: сброс', [tr(W.short || W.name)]), 1.2); emit('agFire', { k, W, target: podOn(W) ? pod.tgt : null });
  }
  const t0dead = (t) => (t.u ? t.u.dead || t.u.gone : t.o ? t.o.dead : false);
  function updateSeeker(dt) {
    const k = selKey(), M_ = k && MISSILES[k]; seeker.locked = false; seeker.why = null;
    if (!M_ || M_.kind !== 'ir') { seeker.target = null; seeker.t = 0; return; }
    fwdOf(P, V); let best = null, bestA = 1e9; const L = P.radar.lock, cur = seeker.target, fovNow = (L && !L.dead ? Math.max(M_.ir.slaved, M_.ir.fov) : M_.ir.fov) * D2R;
    /* ЛТЦ и солнце до пуска (Mark 2026-12-03): ГСН, ушедшая на ловушку, держит её, пока та горит и в поле; на солнце - пока оно в поле */
    if (cur && cur.type === 'flare' && cur.life > 0 && angleBetween(V, V2.copy(cur.pos).sub(P.pos)) <= fovNow) best = cur;
    else {
      if (L && !L.dead && irCanSee(M_, L, P.pos, V, M_.ir.slaved)) best = L;
      else for (const e of enemies) { if (e.dead || !irCanSee(M_, e, P.pos, V, M_.ir.fov)) continue; const a = angleBetween(V, V2.copy(e.pos).sub(P.pos)); if (a < bestA) { bestA = a; best = e; } }
      if (best) best = B.lureFlare(M_, best, P.pos, P) || best; /* цель сбросила ЛТЦ рядом - ГСН может перескочить на ловушку */
    }
    const sd = AU.uSun.value;
    if (AU.uOvc.value < 0.5 && sd.y > -0.02 && angleBetween(V, sd) <= fovNow) { /* солнце в поле ГСН: старые (ir.sun) уходят на него всегда, остальные - если цель рядом с солнцем (4°), помехозащищённые (irccm ≥ 0,7) - нет */
      const look = best && best !== SUN ? V2.copy(best.pos).sub(P.pos) : V;
      if (M_.ir.sun || (M_.ir.irccm < 0.7 && angleBetween(look, sd) < 4 * D2R)) { SUN.pos.copy(P.pos).addScaledVector(sd, 30000); best = SUN; }
    }
    if (best && (best === seeker.target || (seeker.target && (best === SUN || best.owner === seeker.target)))) { seeker.t += dt; seeker.target = best; } else { seeker.target = best; seeker.t = 0; } /* перескок с цели на её ловушку или на солнце - тон не сбрасывается (головка просто уходит) */
    seeker.locked = !!best && seeker.t >= 0.5;
    if (!best) { let c = L && !L.dead ? L : null, ca = 40 * D2R; if (!c) for (const e of enemies) { if (e.dead) continue; const a = angleBetween(V, V2.copy(e.pos).sub(P.pos)); if (a < ca) { ca = a; c = e; } } if (c) seeker.why = irWhy(M_, c, P.pos, V, c === L ? M_.ir.slaved : M_.ir.fov); }
  }
  function fire1() {
    if (P.dead || plane.info().ground) return; if (ghostT > 0) { S_.deny(); say(tr('«призрак» ещё {0} с - пуск нельзя', [Math.ceil(ghostT)])); return; }
    const k = selKey(); if (!k) { say(rearm && rearmT > 0 ? tr('перезарядка через {0} с', [Math.ceil(rearmT)]) : tr('ракет нет')); return; }
    if (isAG(k)) { fireAG(); return; }
    const M_ = MISSILES[k]; let t = null;
    if (M_.kind === 'ir') { if (!seeker.locked) { const w = seeker.why; say(!w ? tr('ГСН не видит цель') : w.why === 'range' ? tr('далеко - видит с {0}', [KM(w.maxR)]) : w.why === 'aspect' ? tr('зайдите в хвост') : tr('наведите нос на цель')); return; } t = seeker.target; }
    else { t = P.radar.lock; if (!t || t.dead) { say(tr('нет захвата РЛС')); return; } const d = t.pos.distanceTo(P.pos); if (d < M_.rmin) { say(tr('слишком близко')); return; } }
    const lure = t === SUN ? 'sun' : t && t.type === 'flare' ? 'flare' : null, dc = lure === 'flare' ? t : null; if (lure) t = dc ? dc.owner : null; /* ГСН на ловушке или на солнце: ракета уйдёт за ними */
    const i = load.indexOf(k); if (NET) { net.launch(k, i, t ? t.cid : 0, netSt(plane.info()), lure); netLaunch(k, i, t); } else { const m = B.launchMissile(P, k, t, { i }); if (dc) { m.decoy = dc; m.why = 'flare'; } else if (lure) { m.lost = true; m.why = 'sun'; } } load[i] = null; /* онлайн: пуск - команда серверу, своя ракета видна сразу */ showMounts(); say(tr('пуск {0}', [M_.short]), 1.5); emit('fire', k, t);
    if (!load.some((x) => x) && rearm) rearmT = 10;
  }
  function lock() {
    if (sel === 'ag' && podOn(AG[agKey()])) { podNext(); return; } /* ударное с контейнером: «Захват» - следующая цель «ТВ» */
    if (ghostT > 0) { say(tr('«призрак» - захват нельзя')); return; }
    const c = [...P.radar.contacts.entries()].filter(([e, ct]) => !e.dead && !ct.jam && !e.ghost).sort((a, b) => Math.abs(a[1].az) - Math.abs(b[1].az) || a[1].r - b[1].r);
    if (!c.length) { S_.deny(); say(tr('РЛС: целей нет')); return; }
    const i = c.findIndex(([e]) => e === P.radar.lock), e = c[(i + 1) % c.length][0];
    if (B.chaffSpoils(e, P.pos, P)) { S_.deny(); say(tr('захват ушёл на диполи')); return; } /* свежие диполи цели (Mark 2026-12-03) */
    if (B.radarSees(P, e) === true) { P.radar.lock = e; P.radar.lostT = 0; S_.lock(); if (NET) net.lock(e.cid); say(tr('захват: {0}, {1}', [e.S.name, KM(e.pos.distanceTo(P.pos))]), 1.5); emit('lock', e); } else say(tr('цель в провале - захват не держится'));
  }
  const cm = () => { B.dropCM(P, 'flare'); B.dropCM(P, 'chaff'); if (NET && !P.dead) { net.cm('flare'); net.cm('chaff'); } }; /* онлайн: увод ракет и срыв захватов - на сервере */

  // ── кнопки и метки ──
  const hudEl = document.createElement('div'); hudEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;font:12px/1.3 "Golos Text",-apple-system,system-ui,sans-serif;color:#dff5e6;';
  document.body.appendChild(hudEl);
  const bar = ui ? null : document.createElement('div'); if (bar) bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(10px + env(safe-area-inset-bottom,0px));padding:5px 10px;border-radius:6px;background:rgba(10,16,24,.62);white-space:pre;text-align:center;font-variant-numeric:tabular-nums;';
  const rwr = ui ? null : document.createElement('div'); if (rwr) rwr.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(10px + env(safe-area-inset-top,0px));padding:4px 10px;border-radius:6px;font-weight:600;display:none;';
  const top = ui ? null : document.createElement('div'); if (top) top.style.cssText = 'position:fixed;right:calc(10px + env(safe-area-inset-right,0px));top:calc(52px + env(safe-area-inset-top,0px));padding:4px 9px;border-radius:6px;background:rgba(10,16,24,.62);font-variant-numeric:tabular-nums;white-space:pre;text-align:right;';
  const overEl = document.createElement('div'); overEl.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);padding:16px 22px;border-radius:10px;background:rgba(10,16,24,.85);text-align:center;font-size:15px;line-height:1.6;display:none;';
  if (ui) hudEl.append(overEl); else hudEl.append(bar, rwr, top, overEl); /* с ui остаются только метки целей: «Табло», СПО и итоги - в интерфейсе игры */
  const FOE_C = '#ff6a55'; // подписи противника (самолёт, расстояние) - красные, как принято для врага (Mark 2026-12-04: «другой цвет»; союзники онлайн - синие)
  const marks = Array.from({ length: NET ? 12 : 12 }, () => { /* онлайн: до 11 чужих - противники и союзники */ const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;will-change:transform;border:1.5px solid #8cf0a8;display:none;'; const t = document.createElement('span'); t.style.cssText = `position:absolute;left:30px;top:-2px;white-space:pre;font-size:11px;font-weight:600;color:${FOE_C};text-shadow:0 0 2px #000,0 0 4px #000;`; d.appendChild(t); hudEl.appendChild(d); return d; });
  // круги тепловой ГСН (Mark 2026-12-03, как в WTM): большой - поле захвата выбранной ракеты вокруг оси самолёта (держать цель внутри),
  // малый - сама головка: на оси, пока ищет; на цели, когда видит; залит красным - захват (можно пускать)
  const ring = document.createElement('div'), dot = document.createElement('div');
  ring.style.cssText = 'position:fixed;left:0;top:0;border:1.5px solid rgba(110,240,140,.75);border-radius:50%;display:none;will-change:transform;box-sizing:border-box;';
  dot.style.cssText = 'position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border:1.5px solid rgba(110,240,140,.9);border-radius:50%;display:none;will-change:transform;box-sizing:border-box;';
  hudEl.append(ring, dot);
  const BS = new THREE.Vector3();
  function drawSeeker() {
    const k = selKey(), M_ = k && MISSILES[k], info = plane.info();
    if (!M_ || M_.kind !== 'ir' || P.dead || info.ground || over) { ring.style.display = dot.style.display = 'none'; return; }
    fwdOf(P, V); BS.copy(P.pos).addScaledVector(V, 2000).project(camera);
    if (BS.z > 1) { ring.style.display = dot.style.display = 'none'; return; }
    const cx = (BS.x * 0.5 + 0.5) * innerWidth, cy = (-BS.y * 0.5 + 0.5) * innerHeight, L = P.radar.lock;
    const deg = L && !L.dead && M_.ir.slaved > M_.ir.fov ? M_.ir.slaved : M_.ir.fov, foc = innerHeight / 2 / Math.tan(camera.fov * D2R / 2);
    const r = Math.min(Math.tan(Math.min(deg, 80) * D2R) * foc, Math.min(innerWidth, innerHeight) * 0.46);
    ring.style.display = ''; ring.style.width = ring.style.height = `${Math.round(r * 2)}px`; ring.style.transform = `translate(${cx - r}px, ${cy - r}px)`;
    let dx = cx, dy = cy; const t = seeker.target;
    if (t && !t.dead) { V2.copy(t.pos).project(camera); if (V2.z < 1) { dx = (V2.x * 0.5 + 0.5) * innerWidth; dy = (-V2.y * 0.5 + 0.5) * innerHeight; } }
    dot.style.display = ''; dot.style.transform = `translate(${dx}px, ${dy}px)`;
    const lu = seekLure(); /* ГСН на солнце или ловушке - жёлтая точка и своя строка (Mark 2026-12-04: «солнце не показывается как захваченное»), а не «ЗАХВАТ» цели */
    dot.style.borderColor = lu ? '#ffc830' : seeker.locked ? '#ff5040' : 'rgba(110,240,140,.9)'; dot.style.background = lu ? 'rgba(255,200,48,.3)' : seeker.locked ? 'rgba(255,80,64,.22)' : 'transparent';
  }
  const pbtn = ui ? null : document.getElementById('pbtn');
  if (pbtn) for (const [t, f] of [['пуск', fire1], ['захват', lock], ['оружие', nextSel], ['ловушки', cm]]) { const b = document.createElement('button'); b.textContent = t; b.onclick = f; pbtn.prepend(b); }
  if (!ui) addEventListener('keydown', (e) => { if (!active) return; if (e.code === 'Space') { e.preventDefault(); fire1(); } if (e.code === 'KeyL' || e.code === 'KeyX') lock(); if (e.code === 'KeyT') nextSel(); if (e.code === 'KeyC') cm(); });

  let active = true, puffT = 0, hudT = 0, wlist = [], cmHeld = false, cmT = 0, zone = null; // zone - зона пуска выбранной радиолокационной по захвату: 'far' | 'in' | 'sure' | null
  const selectWeapon = (i) => { if (i < 0 || !wlist[i]) nextSel(); else { sel = wlist[i].kind; if (sel === 'ag') agCur = wlist[i].key; } }; // i < 0 - следующее (по кругу), иначе - по строке «Табло»
  const cmHold = (on) => { cmHeld = !!on; if (on) { cm(); cmT = 0.6; } }; // ловушки зажаты: залп сразу и затем каждые 0,6 с (как в основной игре)
  function update(dt) {
    if (!active) { hudEl.style.display = 'none'; return; } hudEl.style.display = '';
    if (youWait && plane.ready) { const y = youWait; youWait = null; youNet(y); } /* «you» пришёл, пока модель грузилась (сборка самолёта ставит его на старт) */
    mountMissiles(); setupDamage(); const info = plane.info(); smoke.U.uT.value += dt; fire.U.uT.value += dt; smoke.U.uAmb.value.copy(AU.uAmb.value); smoke.U.uSun.value.copy(AU.uSunL.value).multiplyScalar(1 - AU.uOvc.value);
    smoke.U.uPx.value = fire.U.uPx.value = innerHeight * (devicePixelRatio || 1) * 0.6;
    if (cmHeld && !P.dead && (cmT -= dt) <= 0) { cm(); cmT = 0.6; }
    const wasDead = P.dead; P.dead = info.crash; if (P.dead && !wasDead) P.laserSpot = null; /* сбит - подсвета нет */
    if (SET && info.crash && !wasDead && !sortieOpen && !over) lost(info.msg || tr('сбит')); /* набор 2+2+2: разбился сам (земля, посадка) - тоже потеря вылета: обломки лежат (hold), окно вылета */
    if (P.dead && !wasDead && plane.model && !wreck) { wreck = createWreck({ scene, model: plane.model, ship: plane.ship, vel: P.vel, ground, fx: FX, wind: WIND, onGround: info.agl < 6 }); plane.ship.visible = false; } /* гибель: самолёт разламывается (wreck.js), камера - сбоку */
    if (!P.dead && wreck) { wreck.dispose(); burnt.push(wreck); wreck = null; plane.ship.visible = true; } if (wreck) wreck.update(dt);
    for (let i = burnt.length - 1; i >= 0; i--) { burnt[i].update(dt); if (burnt[i].finished) burnt.splice(i, 1); } for (const w of burnt) if (w.foe && w.done && !w.gone) { w.dispose(); w.gone = true; } /* чужие: части упали - убрать (пожар на земле догорает) */ /* место падения догорает после нового вылета */
    if (msgT > 0) msgT -= dt; if (hitT > 0) hitT -= dt;
    if (NET && info.crash && !netDown && !over) { netDown = true; net.self(P.fuel <= 0 ? 'fuel' : 'ground'); boom(P.pos, 1.6); } /* онлайн: разбился о землю (или сел без топлива) - потеря у себя */
    if (cdT > 0) cdT -= dt;
    // «призрак» после отрыва; боты - после первого взлёта
    if (wasGround && !info.ground) { ghostT = train ? 0 : NET ? ST.ghostT : 15; if (!train && !NET && spawnT < 0 && !enemies.length && !botsOn) spawnT = 3; } /* обучение: без «призрака» - захват и пуск сразу после взлёта */
    wasGround = info.ground; if (ghostT > 0) ghostT -= dt;
    T0.length = 1; T0[0] = P; for (const a of allies) T0.push(a); /* команда игрока для ИИ противника и ПВО */
    if (spawnT > 0 && (spawnT -= dt) <= 0) { for (let i = enemies.length; i < bots; i++) spawnBot(i); if (allyName && home && foeHome) for (let i = allies.length; i < allyBots; i++) spawnBot(i, null, 0); spawnT = -1; botsOn = true; } /* взлёт пары (или замена сбитому / севшему) */
    if (!NET) for (const L of [enemies, allies]) for (const e of L) if (!e.dead) botHL(e, dt);
    if (!NET) for (let i = enemies.length - 1; i >= 0; i--) { const e = enemies[i]; if (!e.dead) { if (e.train) trainFly(e, dt); else B.updateAI(e, dt); } if (e.dead) enemies.splice(i, 1); }
    if (!NET) for (let i = allies.length - 1; i >= 0; i--) { const e = allies[i]; if (!e.dead) B.updateAI(e, dt); if (e.dead) allies.splice(i, 1); }
    if (!train && !NET && botsOn && spawnT < 0 && (enemies.length < bots || (allyName && allies.length < allyBots))) spawnT = foeHome ? RESPAWN_BOT : 12; // замена сбитому или севшему: со своего аэродрома - через RESPAWN_BOT с
    if (!NET) for (const e of [...enemies, ...allies]) if (!e.dead && e.state === 'rtb' && e.home && Math.hypot(e.pos.x - e.home.x, e.pos.z - e.home.z) < 3500) dropBot(e); /* долетел домой без ракет - сел */
    if (GW) { GW.tick(dt); munGhosts(); }
    if (SAMS) { SAMS.tick(dt); samMeshes(dt); if (!P.dead && !info.ground) { const z = SAMS.zoneOf(P); if (z && !inSam) say(tr('Зона ПВО аэродрома противника'), 3); inSam = !!z; } } /* ПВО аэродромов (sam.js) */
    if (dmgVis && !P.dead) { const br = burnRate(P); if (br > 0) { P.hp -= br * dt; if (train) P.hp = Math.max(P.hp, 15); /* обучение: пожар не губит */ if (P.hp <= 0) { lost(tr('сгорел'), 'fire'); boom(P.pos, 1.6); } } dmgVis.update(dt, P, WIND); }
    updateDebris(scene, dt, ground, WIND);
    if (!NET) for (const L of [enemies, allies]) for (const e of L) if (!e.dead && e.hp < 65 && !(e.fireVis && e.fireVis.on)) FX.damageSmoke(e, dt, e.hp / 130, WIND); /* горит - след даёт пожар (planeFire) */ /* подбитый бот: клубы следа основной игры (сильнее подбит - темнее и гуще) */ // подбитый бот дымит: серым, сильно подбитый - чёрным
    if (!info.ground) started = true;
    if (started && !P.dead && !over) { P.fuel = Math.max(0, P.fuel - fuelBurn(P.thr, P.ab) * dt);
      const fw = P.fuel <= 0 ? 3 : P.fuel < 0.1 ? 2 : P.fuel < 0.25 ? 1 : 0; if (fw > fuelWarn) say(fw === 3 ? tr('Топливо кончилось - двигатели остановлены') : fw === 2 ? tr('Топливо на исходе!') : tr('Топливо: пора на аэродром'), 4); fuelWarn = fw; }
    if (NET) timeLeft = Math.max(0, RULES.time - net.serverNow()); /* онлайн: время боя - сервера, конец - его end */
    else if (started && !over && !train) { timeLeft -= dt; if (timeLeft <= 0) end(tr('время вышло')); } /* обучение: время боя не идёт */
    // граница карты: вне арены - предупреждение и 10 с, потом борт потерян
    const rOut = Math.max(Math.abs(P.pos.x - (world.cx || 0)), Math.abs(P.pos.z - (world.cz || 0))) > world.R; // игровая зона - квадрат ±R (128 км)
    if (rOut && !P.dead && !over) { if (outT < 0) outT = RULES.outT; outT -= dt; if (outT <= 0) { outT = -1; lost(tr('вне зоны боя'), 'zone'); } } else outT = -1;
    // посадка на свой аэродром: остановился на площадке - через 30 с ремонт, топливо, ракеты, ловушки и перезарядка в воздухе снова есть
    const hx = home ? P.pos.x - home.x : 0, hz = home ? P.pos.z - home.z : 0, hs = Math.sin(home && home.a || 0), hc = Math.cos(home && home.a || 0); const onPad = home && info.ground && Math.abs(hx * hc - hz * hs) < home.w / 2 && Math.abs(hx * hs + hz * hc) < home.d / 2; /* площадка повёрнута (a) */
    if (info.flaps && info.flapHold && !flapSaid) { flapSaid = true; say(tr('закрылки выйдут ниже {0} км/ч', [Math.round(info.flapV)]), 2.5); } if (!info.flaps || !info.flapHold) flapSaid = false;
    onBase = !!onPad; if (!onPad) repDone = false; /* Mark 2026-12-02: ремонт не начинается заново сразу после ремонта - только после нового вылета */
    if (onPad && P.speed < 1 && !P.dead && started && !repDone) { if (repairT < 0) repairT = RULES.repairT; repairT -= dt;
      if (repairT <= 0 && NET) { net.repair(); repairT = -1; repDone = true; } /* онлайн: «ремонт готов» - серверу, пополнение - из repaired */
      else if (repairT <= 0) { const dmged = P.hp < 99 || (P.dz && (P.dz.wingL < 1 || P.dz.wingR < 1 || P.dz.tail < 1)); if (dmged) { score += RULES.saved; say(tr('борт сохранён +{0}', [RULES.saved]), 3); } else say(tr('ремонт и перезарядка готовы'), 3);
        if (dmgVis) { initDamage(P); dmgVis.sync(P); } P.hp = 100; P.fuel = 1; fuelWarn = 0; load = me.load.slice(); agLoad = AGL.slice(); rearm = MODE.rearms; rearmT = -1; P.flares = P.chaff = Math.round(me.cm * 2 * MODE.cmK); showMounts(); repairT = -1; repDone = true; emit('repaired'); if (!train) fadeSwap(toStart); } } else repairT = -1;
    if (!P.dead) { B.updateRadar(P, dt); updateSeeker(dt); const sk = selKey(); S_.growl(sk && !isAG(sk) && kindOf(sk) === 'ir' && !info.ground ? (seeker.locked ? 0.05 : seeker.target ? 0.03 : 0) : 0, seeker.locked ? 900 : seeker.target ? 560 : 420); /* тон ИК-ГСН (sound.js growl, как у оператора в обороне): цель в поле - ровный, захват - высокий */ }
    if (rearmT > 0 && (rearmT -= dt) <= 0 && !NET) { load = me.load.slice(); rearm -= 1; rearmT = -1; showMounts(); say(tr('перезарядка: подвески полные')); } /* онлайн: подвески - из rearm сервера */
    // ракеты: движок, модель, след, факел
    puffT += dt; const puff = puffT > (phone ? 0.05 : 0.03); if (puff) puffT = 0;
    if (NET) netMissiles(dt); const ML = NET ? NM : B.missiles; /* онлайн: ракеты - по снимкам и событиям сервера */
    for (let i = ML.length - 1; i >= 0; i--) {
      const m = ML[i]; if (!m.dead && !NET) B.updateMissile(m, dt);
      if (m.mesh) { m.mesh.position.copy(m.pos); m.mesh.quaternion.setFromUnitVectors(NEG_Z, m.dir); }
      const on = !m.dead && m.motorOn;
      if (on) { if (m.mesh) m.mesh.updateMatrixWorld(true); V.copy(m.pos).addScaledVector(m.dir, -2.2); if (!m.fl) fire.add(V, 0.06, 2.2, 1.6); const tw = m.tw || (m.tw = { pos: m.pos, dir: m.dir, key: '', speed: 0, W: { kind: 'aam', vis: { r: mslR(m.M) } } }); tw.speed = m.speed || 0; FX.wpnTrail(tw, V); }
      if (m.mesh) aamFlame(m, on); /* факел у среза сопла - как у ударных ракет (видно в «Бинокле»; Mark 2026-12-11) */ /* след - лента и клубы, как у ракет основной игры */
      if (m.dead) { if (m.mesh) { scene.remove(m.mesh); m.mesh = null; } ML.splice(i, 1); }
    }
    B.updateCMs(dt); for (const c of B.cms) if (c.type === 'flare' && c.life > 0) { if (c.max === undefined) { c.max = c.life + dt; c.rb = true; /* дымная лента - у каждой ЛТЦ, и на телефоне (Mark 2026-12-04: «некоторые вылетают просто так») */ } FX.flareTick(c, dt); } /* ЛТЦ боя - спрайтом основной игры (cmfx.js) */
    // модели ботов
    if (NET) R_.update(dt, net, camera, WIND); /* чужие самолёты: модель по расстоянию, факел, дым подбитых */
    const lt = sceneLight(AU); if (!NET) for (const e of [...enemies, ...allies]) { const sh = botMesh(e); if (sh) { sh.position.copy(e.pos); sh.rotation.set(e.pitch, e.yaw, e.roll); if (e.flames) e.flames.update(dt, e.thr ?? 1, e.ab, lt, { alt: e.pos.y }); if (e.aero) e.aero.update(dt, FX, { thr: e.thr ?? 1, light: sceneLight(AU, e.pos.y), cam: camera.position }); if (e.fireVis) e.fireVis.update(dt, e.dead ? null : e, WIND); if (e.rig && e.rig.count && dt > 0) { const dr = (e.roll - e.r0) / dt; e.r0 = e.roll; const v = Math.max(e.speed || 1, 1), vs = e.fm ? e.fm.vStall(e) : 60; e.rig.step(dt, { roll: Math.max(-1, Math.min(1, -dr / 2)), pitch: Math.max(-1, Math.min(1, (e.wp || 0) / 0.35)), yaw: 0, kmh: v * 3.6, aoaK: Math.max(0, Math.min(1, (e.n || 1) * (vs / v) * (vs / v))), gear: false, brake: false }); } } }
    if (!pAero && plane.ready && plane.model) pAero = createAero(plane.model, { key: name, nozzles: plane.nozzles, nr: plane.nr, dry: !!flameOf(name).noAB, ro: 255 }); /* свой самолёт: шлейф без форсажа, «юбка», жгуты (aero.js) */
    if (pAero && !P.dead) pAero.update(dt, FX, { thr: P.thr ?? 1, light: sceneLight(AU, P.pos.y), cam: camera.position });
    smoke.flush(); fire.flush(); FX.update(dt);
    if (NET && !netDown && !over) net.tickState(dt, netSt(info)); /* своё состояние серверу, 20 раз в секунду */
    const txt = (hudT -= dt) <= 0; if (txt) { hudT = 0.1; hud(info); } updatePod(dt); agUpdate(); drawMarks(txt); drawSeeker(); drawAG(); // строка и подписи - 10 раз в секунду (DOM на телефоне дорог), метки - каждый кадр
  }
  function hud(info) {
    const k = selKey(), M_ = k && MISSILES[k], n = k ? load.filter((x) => x && (sel === 'ir' ? kindOf(x) === 'ir' : kindOf(x) !== 'ir')).length : 0, L = P.radar.lock;
    let st = !M_ ? (rearmT > 0 ? tr('перезарядка через {0} с', [Math.ceil(rearmT)]) : tr('ракет нет')) : M_.kind === 'ir' ? (seekLure() ? tr(seekLure() === 'sun' ? 'ГСН: СОЛНЦЕ' : 'ГСН: ЛОВУШКА') : seeker.locked ? tr('ГСН: ЗАХВАТ') : seeker.target ? tr('ГСН: …') : tr('ГСН: поиск')) : (L ? tr('РЛС: захват {0}', [KM(L.pos.distanceTo(P.pos))]) : tr('РЛС: обзор'));
    if (isAG(k)) { const W = AG[k], nm = tr(W.short || W.name); st = W.kind === 'bomb' ? (agPipOk ? tr('{0}: точка падения', [nm]) : tr('{0}: высоко или далеко', [nm])) : W.kind === 'rocket' ? tr('{0}: по прицелу', [nm]) : podOn(W) ? (agT ? `${nm} · ${agT.name} · ${KM(agT.pos.distanceTo(P.pos))} · ${pod.lock ? tr('ТВ: ЗАХВАТ') : pod.why || tr('ТВ: захват…')}` : tr('{0}: нет цели впереди', [nm])) : agT ? `${nm} · ${agT.name} · ${KM(agT.pos.distanceTo(P.pos))}` : tr('{0}: нет излучающего ЗРК впереди', [nm]); }
    zone = null; if (M_ && L && !L.dead && M_.kind !== 'ir') { const z = dlz(M_, P.pos.y, P.speed, closingOf(L, P.pos)), d = L.pos.distanceTo(P.pos); zone = d > z.rmax ? 'far' : d < z.rne ? 'sure' : 'in'; st += ' · ' + (zone === 'far' ? tr('ДАЛЕКО (≤ {0})', [KM(z.rmax)]) : zone === 'sure' ? tr('НАВЕРНЯКА') : tr('В ЗОНЕ')); } // зона: дальше rmax не долетит, ближе rne - не уйти и манёвром
    const db = P.dz ? dmgBrief(P) : '';
    // СПО: облучение, захват, пуск (ракеты, которые «слышит» станция: активная ГСН, подсвет, пуск при захвате)
    // сбит или разбился - СПО молчит: ракеты, что шли в меня, уже не важны (Mark 2026-12-04: «после того как меня уничтожили - остаётся уведомление о ракете»)
    const down = P.dead || info.crash || netDown, ML = down ? [] : NET ? NM : B.missiles;
    let w = '', wLock = false; const mt = ML.find((m) => !m.dead && m.target === P && m.M && (m.M.kind === 'arh' ? m.active : m.M.kind === 'sarh')); let hh = 0; /* онлайн: ракеты из снимков (NM) */
    if (mt) { V.copy(mt.pos).sub(P.pos); const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), ang = Math.atan2(fx * V.z - fz * V.x, fx * V.x + fz * V.z); // от носа, + - вправо
      const h = ((Math.round(ang / (Math.PI / 6)) % 12) + 12) % 12; hh = h || 12; w = tr('СПО: ПУСК! на {0} ч · {1}', [hh, KM(V.length())]); }
    else if (!down && enemies.some((e) => !e.dead && e.stt && e.tgt === P)) { w = tr('СПО: ЗАХВАТ'); wLock = true; }
    else if (!down && enemies.some((e) => !e.dead && B.aiSees(e, P))) w = tr('СПО: облучение');
    const rl = down ? [] : enemies.filter((e) => !e.dead && (e.stt && e.tgt === P || B.aiSees(e, P))).map((e) => ({ u: { id: e.sid }, e, state: ML.some((m) => !m.dead && m.owner === e && m.target === P) ? 'launch' : e.stt && e.tgt === P ? 'track' : 'search' }));
    if (SAMS && !down) for (const r of SAMS.watching(P)) { rl.push({ u: { id: r.u.cid }, e: r.u, state: r.state }); if (!mt && !wLock && r.state !== 'search') { w = tr('СПО: ЗАХВАТ'); wLock = true; } } /* ПВО аэродрома: РЛС комплекса */
    let gm = null; /* наземная война: РЛС комплексов противника и их ракеты по мне */
    if (GW && !down) { for (const r of GW.rwr(P)) { rl.push({ u: { id: 'g' + r.u.id }, e: { pos: r.u.pos, S: { code: r.u.S.rwr || '' } }, state: r.state }); if (!mt && !wLock && r.state !== 'search') { w = tr('СПО: ЗАХВАТ'); wLock = true; } }
      gm = GW.def[foeSide].sams.filter((m) => !m.dead && m.target === P);
      if (!mt && gm.length) { const m0 = gm.reduce((a, b) => (a.pos.distanceTo(P.pos) < b.pos.distanceTo(P.pos) ? a : b)); V.copy(m0.pos).sub(P.pos); const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), ang = Math.atan2(fx * V.z - fz * V.x, fx * V.x + fz * V.z);
        const h = ((Math.round(ang / (Math.PI / 6)) % 12) + 12) % 12; hh = h || 12; w = tr('СПО: ПУСК! на {0} ч · {1}', [hh, KM(V.length())]); } }
    const mw = ML.filter((m) => !m.dead && m.target === P && m.pos.distanceTo(P.pos) < 7000); if (gm) for (const m of gm) if (m.pos.distanceTo(P.pos) < 9000) mw.push(m);
    S_.rwrTick(0.1, rl, mw); // СПО: облучение, захват, пуск; датчик пуска - ракета ближе 7 км
    if (ui) { // игра: «Табло», СПО, сообщения и предупреждения - интерфейс в дизайне «Вылета» (avia-ui.js)
      const bearing = (p) => Math.atan2(-(p.x - P.pos.x), -(p.z - P.pos.z)) - P.yaw; // от носа, + - влево (как СПО основной игры)
      ui.rwr(rl.map((r) => ({ b: bearing(r.e.pos), state: r.state, code: r.e.S.code || foe.code })), mw.map((m) => ({ b: bearing(m.pos) })), name, me.side);
      const grp = (kk) => { const ks = me.load.filter((x) => (kk === 'ir') === (kindOf(x) === 'ir')); if (!ks.length) return null; const cur = load.filter((x) => x && ks.includes(x)); const k0 = cur[0] || ks[0]; return { kind: kk, key: k0.replace(/^av_/, ''), name: MISSILES[k0].short, count: cur.length }; }; /* key - миниатюра thumbs/aam_<key>.webp */
      wlist = ['radar', 'ir'].map(grp).filter(Boolean); for (const a of new Set(AGL)) wlist.push({ kind: 'ag', key: a, img: `airdef/thumbs/wpn_${a}.webp?v=20261202x`, name: tr(AG[a].short || AG[a].name), count: agLoad.filter((x) => x === a).length });
      const sk = k ? (isAG(k) ? 'ag' : kindOf(k) === 'ir' ? 'ir' : 'radar') : sel; for (const g of wlist) g.sel = g.kind === sk && (sk !== 'ag' || g.key === k);
      const mm = timeLeft;
      ui.hud({ v: info.v, h: Math.max(0, info.agl), ab: info.ab, thrPct: info.thr * 100, time: mm, score, sorties, sortiesMax: RULES.sorties, kills, deaths, weapons: wlist, st, hit: hitT > 0, cm: P.flares, rearm, rearmT, ghost: ghostT, hull: P.hp, fuel: P.fuel, dmg: db, repair: repairT, repairMax: RULES.repairT,
        msg: cdT > 0 ? tr('Бой начнётся через {0} с', [Math.ceil(cdT)]) : msgT > 0 ? msg : '', warn: outT >= 0 ? tr('ВЕРНИТЕСЬ В ЗОНУ: {0} с', [Math.ceil(outT)]) : mt || wLock ? w : '', warnRed: true });
      return;
    }
    bar.textContent = `${M_ ? M_.short + ' ×' + n : '-'} · ${st}\n${db ? db + '\n' : ''}корпус ${Math.max(0, Math.round(P.hp))} % · ловушки ${P.flares} · сбито ${kills} · потеряно ${deaths}${rearm ? ` · перезарядка ×${rearm}` : ''}${ghostT > 0 ? ` · «призрак» ${Math.ceil(ghostT)} с` : ''}${msgT > 0 ? '\n' + msg : ''}`;
    const mm = Math.max(0, Math.floor(timeLeft / 60)), ss = Math.max(0, Math.floor(timeLeft % 60));
    top.textContent = `${mm}:${String(ss).padStart(2, '0')} · очки ${score}\nвылеты ${'●'.repeat(Math.max(0, sorties))}${'○'.repeat(Math.max(0, RULES.sorties - sorties))}${outT >= 0 ? `\nВЕРНИТЕСЬ В ЗОНУ: ${Math.ceil(outT)} с` : ''}${repairT >= 0 ? `\nремонт: ${Math.ceil(repairT)} с` : ''}`;
    top.style.background = outT >= 0 ? 'rgba(200,40,30,.8)' : 'rgba(10,16,24,.62)';
    bar.style.background = hitT > 0 ? 'rgba(160,30,20,.75)' : 'rgba(10,16,24,.62)';
    rwr.style.display = w ? '' : 'none'; rwr.textContent = w; rwr.style.background = mt ? 'rgba(200,40,30,.8)' : 'rgba(200,140,30,.7)'; rwr.style.color = '#fff';
  }
  // метки целей (каждый кадр, сдвигом transform; подписи - 10 раз в секунду): зелёный квадрат - видит РЛС, красный ромб - захват, круг - ГСН
  let rwrEl, rwrR = null, rwrT = 0; const rwrBox = () => { const t = performance.now(); if (t - rwrT > 500) { rwrT = t; rwrEl = rwrEl || document.getElementById('rwr'); rwrR = rwrEl && rwrEl.offsetParent !== null ? rwrEl.getBoundingClientRect() : null; } return rwrR; };
  function drawMarks(txt) {
    const L = P.radar.lock; let i = 0; const R = rwrBox(); /* подпись цели под кругом СПО - опускаем её ниже круга (на телефоне СПО вверху по центру) */
    for (const e of FA) {
      if (e.dead || i >= marks.length || (e.mun && !P.radar.contacts.has(e) && e.pos.distanceTo(P.pos) > 8000)) continue; V.copy(e.pos).project(camera); const d = marks[i++];
      if (V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1) { d.style.display = 'none'; continue; }
      if (d.ally) { d.ally = false; Object.assign(d.firstChild.style, { transform: '', left: '30px', color: FOE_C, textAlign: '' }); }
      const seen = P.radar.contacts.has(e), locked = L === e, ir = seeker.target === e;
      if (MODE.marks === 'seen' && !seen && !locked && !ir && e.pos.distanceTo(P.pos) > 4000) { d.style.display = 'none'; continue; } /* «Про»: метки только того, что видно */
      const sx = (V.x * 0.5 + 0.5) * innerWidth, sy = (-V.y * 0.5 + 0.5) * innerHeight;
      d.style.display = ''; d.style.transform = `translate(${sx}px, ${sy}px)${locked ? ' rotate(45deg)' : ''}`;
      const under = R && !locked && sx > R.left - 150 && sx < R.right + 6 && sy > R.top - 24 && sy < R.bottom + 4; d.firstChild.style.top = under ? `${Math.round(R.bottom - sy + 16)}px` : '-2px';
      if (txt) { d.style.borderColor = locked ? '#ff5040' : seen ? '#8cf0a8' : 'rgba(220,235,225,.55)'; d.style.borderRadius = ir && seeker.locked ? '50%' : '0';
        d.firstChild.style.transform = locked ? 'rotate(-45deg)' : ''; d.firstChild.textContent = `${NET && e.label ? e.label + '\n' : ''}${e.S.name}\n${KM(e.pos.distanceTo(P.pos))}`; } /* Mark 2026-12-03: только самолёт и скорость; 2026-12-04: «не скорость, а расстояние до него» (онлайн - ещё имя игрока) */
    }
    for (const a of NET ? R_.allies : allies) { /* союзники - синие метки над самолётом (онлайн - с именем игрока) */
      if (a.dead || i >= marks.length) continue; V.copy(a.pos).project(camera); const d = marks[i++];
      if (V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1) { d.style.display = 'none'; continue; }
      const sx = (V.x * 0.5 + 0.5) * innerWidth, sy = (-V.y * 0.5 + 0.5) * innerHeight; d.style.display = ''; d.style.transform = `translate(${sx}px, ${sy - 22}px)`;
      if (txt) { d.style.borderColor = 'transparent'; d.style.borderRadius = '0'; d.firstChild.style.top = '-2px'; d.firstChild.style.transform = 'translateX(-50%)'; d.firstChild.style.left = '13px'; d.firstChild.style.color = '#93c5fd'; d.firstChild.style.textAlign = 'center';
        d.firstChild.textContent = `${a.label ? a.label + '\n' : ''}${a.S.name} · ${KM(a.pos.distanceTo(P.pos))}`; }
      d.ally = true;
    }
    for (; i < marks.length; i++) marks[i].style.display = 'none';
    // своё ПВО аэродрома (Mark 2026-12-05: «пусть союзное ПВО отображается на карте и на земле, чтобы было понятно его позиции»): голубой треугольник
    // над машиной, подпись - комплекс и расстояние; дальше SAM_LBL - только треугольник
    if (SAMS) for (const u of SAMS.units) {
      const foeU = u.team !== 0; if (foeU && !u.shown) continue; let d = u.mk; /* чужой - только после его первого пуска, красным */
      if (!d) { d = u.mk = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;will-change:transform;pointer-events:none;display:none;';
        d.innerHTML = `<svg width="14" height="12" viewBox="0 0 14 12" style="position:absolute;left:-7px;top:-12px;overflow:visible"><path d="M7 1 L13 11 L1 11 Z" fill="${foeU ? 'rgba(248,113,113,.35)' : 'rgba(96,165,250,.35)'}" stroke="${foeU ? '#fca5a5' : '#93c5fd'}" stroke-width="1.5"/></svg><span style="position:absolute;left:0;top:-30px;transform:translateX(-50%);white-space:pre;text-align:center;font:600 11px/1.15 Golos Text,-apple-system,Segoe UI,sans-serif;color:${foeU ? '#fca5a5' : '#93c5fd'};text-shadow:0 0 2px #000,0 0 4px #000;"></span>`;
        document.body.appendChild(d); }
      V.copy(u.pos).project(camera); if (V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1) { d.style.display = 'none'; continue; }
      d.style.display = ''; d.style.transform = `translate(${(V.x * 0.5 + 0.5) * innerWidth}px, ${(-V.y * 0.5 + 0.5) * innerHeight - 6}px)`;
      if (txt) { const r = u.pos.distanceTo(P.pos); d.lastChild.textContent = r < SAM_LBL ? tr('ПВО {0}', [tr(u.def.name)]) + '\n' + KM(r) : ''; }
    }
    groundMarks(txt); samMslMarks(txt); /* наземная война; ракеты ЗРК в полёте */
  }
  // ракеты ЗРК в полёте (Mark 2026-12-06: «пусть заодно показывается ракета ПВО, которая летит»): ромб над ракетой, название и расстояние;
  // чужая - красная, своя - голубая. Комплекс ракеты: офлайн - владелец (sam.js), онлайн - найден по пуску (net 'ml')
  // ударный прицел: свободнопадающая - точка падения (CCIP, круг с точкой), управляемое - рамка на цели под носом
  function agUpdate() {
    const k = sel === 'ag' ? agKey() : null, W = k && AG[k]; agPipOk = false;
    if (!W || !GW || P.dead) { agT = null; return; }
    if (W.kind === 'bomb') { agT = null; agPipOk = GW.bombPoint(P, W, agPip) > 0; return; }
    if (podOn(W)) { agT = pod.tgt && !t0dead(pod.tgt) ? pod.tgt : null; return; } /* цель контейнера «ТВ» */
    if (agT && (t0dead(agT) || angleBetween(fwdOf(P, V), V2.copy(agT.pos).sub(P.pos)) > 60 * D2R * 1.2)) agT = null; /* ПРР: держим цель, пока она в конусе */
    if (!agT) agT = agPick(W);
  }
  const agEl = document.createElement('div'); agEl.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;will-change:transform;pointer-events:none;display:none;';
  agEl.innerHTML = '<svg width="40" height="40" viewBox="-20 -20 40 40" style="position:absolute;left:-20px;top:-20px;overflow:visible"><circle r="14" fill="none" stroke-width="1.6"/><circle r="2" stroke="none"/><path d="M-18 -18 h8 M-18 -18 v8 M18 -18 h-8 M18 -18 v8 M-18 18 h8 M-18 18 v-8 M18 18 h-8 M18 18 v-8" fill="none" stroke-width="1.8"/></svg>';
  (hudEl || document.body).appendChild(agEl);
  function drawAG() {
    const k = sel === 'ag' ? agKey() : null, W = k && AG[k], show = (p, bomb) => { V.copy(p).project(camera); if (V.z > 1) { agEl.style.display = 'none'; return; }
      const sv = agEl.firstChild, [c1, c2, br] = sv.children, col = bomb ? '#7cf09a' : podOn(W) && !pod.lock ? '#d8dccf' : '#ffb347'; /* «ТВ» без захвата - светло-серая рамка */ c1.style.display = c2.style.display = bomb ? '' : 'none'; br.style.display = bomb ? 'none' : '';
      c1.setAttribute('stroke', col); c2.setAttribute('fill', col); br.setAttribute('stroke', col);
      agEl.style.display = ''; agEl.style.transform = `translate(${(V.x * 0.5 + 0.5) * innerWidth}px, ${(-V.y * 0.5 + 0.5) * innerHeight}px)`; };
    if (!W || P.dead || over) { agEl.style.display = 'none'; return; }
    if (W.kind === 'bomb') { if (agPipOk) show(agPip, true); else agEl.style.display = 'none'; } else if (agT) show(agT.pos, false); else agEl.style.display = 'none';
  }
  // наземная война: метки объектов баз (квадрат, всегда) и ЗРК (треугольник; чужой - после первого пуска) - свои голубые, чужие красные
  function groundMark(o, pos, foeU, shape, label, txt) {
    let d = o.mk; const c = foeU ? '#fca5a5' : '#93c5fd', f = foeU ? 'rgba(248,113,113,.35)' : 'rgba(96,165,250,.35)';
    if (!d) { d = o.mk = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;will-change:transform;pointer-events:none;display:none;';
      d.innerHTML = `<svg width="14" height="12" viewBox="0 0 14 12" style="position:absolute;left:-7px;top:-12px;overflow:visible">${shape === 'sq' ? `<rect x="2" y="1" width="10" height="10" fill="${f}" stroke="${c}" stroke-width="1.5"/>` : `<path d="M7 1 L13 11 L1 11 Z" fill="${f}" stroke="${c}" stroke-width="1.5"/>`}</svg><span style="position:absolute;left:0;top:-30px;transform:translateX(-50%);white-space:pre;text-align:center;font:600 11px/1.15 Golos Text,-apple-system,Segoe UI,sans-serif;color:${c};text-shadow:0 0 2px #000,0 0 4px #000;"></span>`;
      document.body.appendChild(d); }
    V.copy(pos).project(camera); if (V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1) { d.style.display = 'none'; return; }
    d.style.display = ''; d.style.transform = `translate(${(V.x * 0.5 + 0.5) * innerWidth}px, ${(-V.y * 0.5 + 0.5) * innerHeight - 6}px)`;
    if (txt) { const r = pos.distanceTo(P.pos); d.lastChild.textContent = r < SAM_LBL ? label + '\n' + KM(r) : ''; }
  }
  const GP = new THREE.Vector3();
  function groundMarks(txt) {
    if (!GW) return;
    for (const sd of ['east', 'west']) { const foeU = sd !== me.side, D = GW.def[sd];
      for (const o of D.objects) { if (o.dead) { if (o.mk) o.mk.style.display = 'none'; continue; } GP.set(o.x, ground(o.x, o.z) + 30, o.z); groundMark(o, GP, foeU, 'sq', tr(o.name), txt); }
      for (const u of D.units) { if (u.dead || (foeU && !u.shown)) { if (u.mk) u.mk.style.display = 'none'; continue; } groundMark(u, u.pos, foeU, 'tri', tr('ПВО {0}', [tr(u.S.short || u.S.name)]), txt); } }
  }
  const samOf = (m) => m.sam || (m.owner && m.owner.sam ? m.owner : null);
  const samFlying = () => { const ML = NET ? NM : B.missiles, out = []; for (const m of ML) { if (m.dead || !SAM_MSL[m.key]) continue; const u = samOf(m); out.push({ m, foe: u ? u.team !== 0 : m.target === P }); }
    if (GW) for (const sd of ['east', 'west']) for (const m of GW.def[sd].sams) if (!m.dead) out.push({ m, foe: sd !== me.side }); return out; };
  const smk = [];
  function samMslMarks(txt) {
    const L = (SAMS || GW) && !P.dead ? samFlying() : []; let i = 0;
    for (const { m, foe } of L) {
      if (i >= 8) break; V.copy(m.pos).project(camera); if (V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1) continue;
      let d = smk[i]; if (!d) { d = smk[i] = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;will-change:transform;pointer-events:none;display:none;';
        d.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" style="position:absolute;left:-6px;top:-6px;overflow:visible"><path d="M6 0 L12 6 L6 12 L0 6 Z" stroke-width="1.6"/></svg><span style="position:absolute;left:9px;top:-7px;white-space:nowrap;font:600 11px/1.15 Golos Text,-apple-system,Segoe UI,sans-serif;text-shadow:0 0 2px #000,0 0 4px #000;"></span>';
        document.body.appendChild(d); }
      i++; const c = foe ? '#fca5a5' : '#93c5fd', path = d.firstChild.firstChild; path.setAttribute('fill', foe ? 'rgba(248,113,113,.3)' : 'rgba(96,165,250,.3)'); path.setAttribute('stroke', c); d.lastChild.style.color = c;
      d.style.display = ''; d.style.transform = `translate(${(V.x * 0.5 + 0.5) * innerWidth}px, ${(-V.y * 0.5 + 0.5) * innerHeight}px)`;
      if (txt) d.lastChild.textContent = ((m.M && m.M.short) || '') + ' ' + KM(m.pos.distanceTo(P.pos));
    }
    for (; i < smk.length; i++) smk[i].style.display = 'none';
  }
  const samMissiles = () => (SAMS || GW ? samFlying().map(({ m, foe }) => ({ x: m.pos.x, z: m.pos.z, dx: m.dir.x, dz: m.dir.z, foe })) : []);
  // своё ПВО для карты (avmap.js): место, зона по горизонту, название
  // карта наземной войны: базы обеих сторон, свои позиции ЗРК (свободные - кружок), комплексы в пути; перестановка - нажать свой ЗРК, затем свободную позицию
  let relSel = null;
  function warMap() {
    if (!GW) return null; const own = me.side, sel = relSel && !relSel.dead && !relSel.gone ? relSel : (relSel = null);
    const spots = GW.spots[own].map((q) => { const why = sel ? relWhy(sel, q) : null; return { x: q.x, z: q.z, free: !q.unit, why, kind: relKind(why), ok: !!sel && !q.unit && !why }; });
    return { bases: ['east', 'west'].flatMap((sd) => GW.def[sd].objects.map((o) => ({ x: o.x, z: o.z, name: o.name, foe: sd !== own, dead: o.dead }))),
      spots, moving: GW.movingOf(own), sel: sel ? { x: sel.pos.x, z: sel.pos.z, bad: !!sel && !spots.some((q) => q.free && !q.why) } : null,
      hint: relMsg && relMsg.t > performance.now() ? relMsg.text : sel ? (spots.some((q) => q.free && !q.why) ? tr('{0}: выберите свободную позицию', [tr(sel.S.short || sel.S.name)]) : common(spots.filter((q) => q.free).map((q) => q.why)) || tr('Позиция занята'))
        : tr('Перестановка ЗРК: нажмите свой комплекс, затем свободную позицию'), hintBad: !!(relMsg && relMsg.t > performance.now()) || !!(sel && !spots.some((q) => q.free && !q.why)) };
  }
  // Mark 2026-12-06 «не могу переставить ПВО, хотя места есть»: при выбранном комплексе у каждой свободной позиции - можно / нельзя и почему (вид на карте),
  // отказ - строкой на самой карте (раньше уходил в сообщение под картой). Офлайн - те же правила, что у ядра (ground-core relocWhy); онлайн - что видно
  // клиенту (развёртывание, середина карты, самолёт противника в зоне), остальное (ведёт цель, по нему летит оружие, пауза между перестановками) - отказ сервера
  let relMsg = null; const relSay = (text) => { relMsg = { text, t: performance.now() + 3500 }; };
  const common = (a) => { const n = {}; let b = null; for (const w of a) if (w) { n[w] = (n[w] || 0) + 1; if (!b || n[w] > n[b]) b = w; } return b; };
  function relWhy(u, q) {
    if (!u || q.unit) return null; if (!GW.mirror) return GW.relocWhy(me.side, u, q);
    if (u.setupT > 0) return tr('Комплекс ещё развёртывается'); const R = u.S.rmax || 10000;
    if (q.mid < R * 0.9) return tr('Зона огня зашла бы за середину карты');
    if (enemies.some((e) => e && !e.dead && e.pos && Math.hypot(e.pos.x - q.x, e.pos.z - q.z) < R)) return tr('В зоне позиции - самолёт противника');
    return null;
  }
  const relKind = (w) => (!w ? '' : w === tr('В зоне позиции - самолёт противника') ? 'foe' : w === tr('Зона огня зашла бы за середину карты') ? 'mid' : 'busy');
  function mapPick(x, z, tol = 3000) {
    if (!GW) return; const own = me.side, d2 = (p) => Math.hypot(p.x - x, p.z - z);
    let u = null, ud = tol; for (const q of GW.def[own].units) if (!q.dead && (!NW || q.owner === myId()) && d2(q.pos) < ud) { ud = d2(q.pos); u = q; } /* онлайн - только свои */
    if (u && u !== relSel) { relSel = u; relMsg = null; say(tr('{0}: выберите свободную позицию', [tr(u.S.short || u.S.name)]), 3); return; }
    if (!relSel) return;
    let sp = null, sd = tol; for (const q of GW.spots[own]) if (!q.unit && d2(q) < sd) { sd = d2(q); sp = q; }
    if (!sp) { say(tr('Выберите свободную позицию'), 2); relSay(tr('Выберите свободную позицию')); return; }
    const n = tr(relSel.S.short || relSel.S.name), why = GW.relocate(own, relSel, sp);
    if (why) { S_.deny(); say(why, 3); relSay(why); return; }
    relSel = null; if (GW.mirror) { say(`${n} · ${tr('марш')}`, 2.5); return; } /* онлайн: переезд решает сервер (отказ - deny с причиной) */ const m = GW.movingOf(own).slice(-1)[0]; say(tr('{0}: переезд, {1} с, затем развёртывание 45 с', [n, m ? m.left : 0]), 3.5);
  }
  const samInfo = () => { const out = SAMS ? SAMS.units.filter((u) => u.team === 0 || u.shown).map((u) => ({ x: u.base.x, z: u.base.z, r: SAM_R, name: tr(u.def.name), radar: u.radar, foe: u.team !== 0 })) : []; /* чужое - после первого пуска */
    if (GW) for (const sd of ['east', 'west']) for (const u of GW.def[sd].units) if (!u.dead && (sd === me.side || u.shown)) out.push({ x: u.pos.x, z: u.pos.z, r: u.S.rmax || SAM_R, name: tr(u.S.short || u.S.name), radar: true, foe: sd !== me.side });
    return out; };

  // ═════════════ Онлайн (net): ракеты по снимкам, события сервера ═════════════
  // NM - ракеты на картинке: { id (0 - свой пуск ещё без ответа сервера), key, M, pos, dir, speed, motorOn, active, owner, target, mesh, own, slot, t }
  const NM = [], NS = { pos: new THREE.Vector3(), dir: new THREE.Vector3() }, Q0 = new THREE.Quaternion(), E0 = new THREE.Euler();
  let youWait = null; // «you» сервера, пока модель самолёта ещё грузится (youNet)
  const pOf = (id) => (id === myId() ? P : R_ ? R_.get(id) : null);
  const netSt = (info) => ({ pos: P.pos, yaw: Math.atan2(Math.sin(P.yaw), Math.cos(P.yaw)), pitch: P.pitch, roll: Math.atan2(Math.sin(P.roll), Math.cos(P.roll)), speed: P.speed, thr: P.thr, ab: P.ab, gear: info.gear, ground: info.ground, brake: info.brake, fuel: Math.max(0, Math.min(1, P.fuel)), hp: Math.max(0, Math.min(100, P.hp)), fire: P.dead ? 0 : P.fire, dz: P.dz }); /* fire, dz - биты пожара для соперников (online.js F_FIRE_*) */
  function netMsl(o) { const m = Object.assign({ id: 0, key: '', M: null, pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), speed: 0, motorOn: true, active: false, owner: null, target: null, mesh: null, own: false, slot: -1, t: 0, seenT: 0 }, o);
    if (m.key && MISSILES[m.key]) { m.M = MISSILES[m.key]; aamModel(m.M.model).then((t) => { if (!t || m.dead) return; m.mesh = t.clone(); scene.add(m.mesh); }); } NM.push(m); return m; }
  // свой пуск: ракета сразу с пилона по носу (как в одиночном бою), сервер ответит ml (дальше - по снимкам) или deny (убрать, ракету - обратно на подвеску)
  function netLaunch(k, i, t) {
    const m = netMsl({ key: k, own: true, slot: i, owner: P, target: t, speed: P.speed + 40 }); S_.airLaunch(30);
    fwdOf(P, m.dir); const mt = mounts && mounts[i]; if (mt && mt.mesh) { mt.mesh.updateMatrixWorld(true); mt.mesh.getWorldPosition(m.pos); } else m.pos.copy(P.pos).addScaledVector(m.dir, 2).add(V2.set(0, -1.2, 0));
  }
  function netMissiles(dt) {
    for (const [id, r] of net.missiles()) if (!NM.some((m) => m.id === id)) netMsl({ id, target: pOf(r[9]) }); // вошли в бой посреди - ракеты без события пуска (модели нет, только след)
    for (const m of NM) {
      if (m.dead) continue; m.t += dt;
      if (m.id && net.missile(m.id, NS)) { // по снимкам: свою только что пущенную - плавно (без скачка от своего пилона к точке сервера)
        if (m.own && m.t < 1.5) m.pos.lerp(NS.pos, 1 - Math.exp(-dt * 5)); else m.pos.copy(NS.pos);
        m.dir.copy(NS.dir); m.speed = NS.speed; m.motorOn = !!(NS.fl & 1); m.active = !!(NS.fl & 2); m.target = pOf(NS.target); m.seenT = m.t;
      } else { m.speed += (m.motorOn ? 160 : -10) * dt; m.pos.addScaledVector(m.dir, m.speed * dt); if (m.t - m.seenT > (m.id ? 0.8 : 2.5)) m.dead = true; } /* ответа нет - досчёт по прямой; нет долго - убрать */
    }
  }
  if (NET) {
    const PV = new THREE.Vector3();
    net.on('room', (m) => { R_.setRoom(m); const p = myP(); if (p) { kills = p.k; deaths = p.d; sorties = p.sorties; score = p.score; } }); /* сбития, потери, вылеты и очки - сервера (и после перезагрузки страницы) */
    net.on('gone', (m) => R_.drop(m.id));
    let lastSc = null; net.on('score', (m) => { score = m.score; lastSc = { why: m.why, pts: m.pts, t: performance.now() }; if (m.why === 'hit') { sayHit(m.pts); if (m.v) feedOut(ME_NAME, 0, trIf(m.wk || ''), nameOf(m.v), 1, 0, true); } });
    net.on('ghit', (m) => { for (const n of (m.n || []).slice(0, 3)) feedOut(ME_NAME, 0, trIf(m.wk || ''), trIf(n), 1, 0, true); }); /* своё оружие задело объект или ЗРК (не уничтожило) */ /* lastSc - сбитие своим ЗРК: половина очков (ниже, kill) */
    net.on('hurt', (m) => { // попадание по мне: зоны повреждений - здесь (sim/damage.js), корпус - сервера
      if (netDown || P.dead) return; const ev = hitZones(P, m.amount, m.p ? PV.fromArray(m.p) : null); if (dmgVis) dmgVis.sync(P); P.hp = Math.min(P.hp - m.amount, m.hp); hitT = 0.6; S_.hit(); if (ev.includes('fire')) S_.alarm();
      emit('hurt', null); if (m.hp <= 0) { netDown = true; plane.crash(tr('сбит')); boom(P.pos, 2.2); } else say(tr('попадание: −{0}{1}', [Math.round(m.amount), ev.length ? ' · ' + ev.map((k) => EVN[k] || k).join(', ') : '']));
    });
    net.on('kill', (m) => {
      const c = pOf(m.victim), who = (R_.get(m.victim) || {}).label || '', pts = m.killer === myId() ? (lastSc && lastSc.why === 'samkill' && performance.now() - lastSc.t < 1500 ? lastSc.pts : RULES.kill) : 0;
      if (m.killer || m.by !== LEAVE_BY) feedOut(nameOf(m.killer), relOf(m.killer), m.killer ? trIf(m.by || '') : '', nameOf(m.victim), relOf(m.victim), pts); /* лента: все сбития и потери, кроме «покинул технику» */
      if (m.victim === myId()) { if (!netDown) { netDown = true; plane.crash(tr('сбит')); boom(P.pos, 2.2); } sorties = m.sorties; say(m.out ? tr('вылеты кончились') : tr('{0} · новый вылет через {1} с', [m.killer ? tr('сбит') : tr('потерян'), m.respawn]), 5); return; }
      if (c) { boom(c.pos, 2.5); S_.planeKill(dist(c.pos)); const wv = R_.shown(m.victim); if (wv) foeWreck(wv.ship, wv.model, c.vel); } /* виден - разламывается, как свой (wreck.js) */
      if (m.killer === myId()) { emit('kill', c, null); sayKill(tr('{0} сбит', [who || tr('противник')]), pts); }
    });
    net.on('spawn', (m) => { // новый вылет со своего места на полосе
      if (m.id !== myId()) return; netDown = false; sorties = m.sorties; if (m.load) me.load = m.load.slice();
      plane.setStart({ x: m.s[0], z: m.s[2], hdg: -m.s[3] * 180 / Math.PI });
      if (NW && m.role && SET[m.role] && SET[m.role][m.i]) { cur = { role: m.role, i: m.i }; SET[m.role][m.i][1] = m.lo; applySortie(m); emit('sortie'); } else plane.reset(); /* набор: борт и подвеска вылета - сервера */
      repairT = -1; say(tr('Новый вылет'), 2.5);
    });
    net.on('repaired', (m) => { fadeSwap(() => { toStart(); netRepaired(m); }); });
    const netRepaired = (m) => { if (dmgVis) { initDamage(P); dmgVis.sync(P); } P.hp = m.hp; P.fuel = m.fuel; fuelWarn = 0; load = m.load.slice(); if (m.ag) agLoad = m.ag.slice(); rearm = m.rearm; rearmT = -1; P.flares = m.flares; P.chaff = m.chaff; showMounts();
      say(m.saved ? tr('борт сохранён +{0}', [RULES.saved]) : tr('ремонт и перезарядка готовы'), 3); emit('repaired'); };
    net.on('rearm', (m) => { load = m.load.slice(); rearm = m.left; rearmT = -1; showMounts(); say(tr('перезарядка: подвески полные')); });
    net.on('deny', (m) => { if (m.what === 'repair') repDone = false; /* сервер отказал в ремонте - попросить снова */
      if (m.what === 'ag') { const j = AGL.findIndex((x, q) => x === m.k && !agLoad[q]); if (j >= 0) { agLoad[j] = m.k; showMounts(); } } /* сброс не принят - оружие обратно на подвеску */
      if (m.what === 'launch') { const k = NM.findIndex((x) => x.own && !x.id && x.slot === m.slot); if (k >= 0) { const x = NM[k]; x.dead = true; if (!load[m.slot]) load[m.slot] = x.key; showMounts(); } } /* отказ - ракета обратно на подвеску */
      if (m.msg) { S_.deny(); say(m.args ? tr(m.msg, m.args) : trIf(m.msg), 2.5); if (m.what === 'reloc') relSay(m.args ? tr(m.msg, m.args) : trIf(m.msg)); } /* args - шаблон с числами (перестановка ЗРК, контейнер): перевод здесь */
    });
    net.on('lockx', (m) => { P.radar.lock = null; say(m.why === 'ghost' ? tr('«призрак» - захват нельзя') : tr('срыв захвата')); });
    net.on('ml', (m) => {
      if (m.owner === myId()) { const x = NM.find((q) => q.own && !q.id && q.slot === m.slot); if (x) { x.id = m.id; return; } }
      if (NM.some((q) => q.id === m.id)) return;
      const o = pOf(m.owner), x = netMsl({ id: m.id, key: m.key, owner: o, target: pOf(m.target), speed: o ? o.speed + 40 : 300 }); x.pos.fromArray(m.p); if (o) fwdOf(o, x.dir);
      if (!o && SAMS && SAM_MSL[m.key]) { let bu = null, bd = 3000; for (const u of SAMS.units) { if (u.key !== m.key) continue; const d = Math.hypot(u.base.x - x.pos.x, u.base.z - x.pos.z); if (d < bd) { bd = d; bu = u; } } if (bu) { bu.shown = true; x.sam = bu; } } /* пуск ЗРК: комплекс раскрыт */
      S_.airLaunch(dist(x.pos));
    });
    net.on('mx', (m) => { const x = NM.find((q) => q.id === m.id); if (x) x.dead = true; PV.fromArray(m.p); boom(PV, m.hit ? 1 : 0.6); S_.explosion(dist(PV), m.hit ? 0.8 : 0.5, 'air'); });
    net.on('cm', (m) => { const o = R_.get(m.id); if (o && !o.dead) B.dropCM(o, m.type); }); // чужие ловушки - картинка
    net.on('you', youNet);
    if (NW) { // «Прикрытие + Штурмовка + ПВО»: окно вылета и наземная война - сервера
      net.on('sw', (m) => { SW = { ...m, at: performance.now() / 1000 }; for (const r of ['cover', 'strike', 'sam']) if (m.set && m.set[r]) SET[r] = m.set[r];
        flown.clear(); for (const f of m.flown || []) flown.add(f); if (m.cur) cur = m.cur; sortieOpen = !!m.open && !m.out; emit('sortie'); });
      for (const t of ['gs', 'gu', 'gx', 'gg', 'gr', 'gn', 'go', 'gl', 'ge', 'wl', 'we', 'gb', 'gw']) net.on(t, (m) => { if (GW) GW.apply(m); });
      net.on('gsnap', (m) => { if (GW) GW.snap(m.G, m.Wp); });
    }
    net.on('end', (m) => { // итог боя - сервера: победа стороны, счёт; таблица игроков и награда - avia/netui.js
      const mine = m.players.find((q) => q.id === myId()) || {}, tm = mine.team ?? myTeam, res = m.win < 0 ? tr('Ничья') : m.win === tm ? tr('Победа') : tr('Поражение');
      if (mine.k !== undefined) { kills = mine.k; deaths = mine.d; score = mine.score; }
      const sc = (m.score || [0, 0]), why = m.why === 'wipe' ? tr('у стороны кончились вылеты') : m.why === 'base' ? tr('база уничтожена') : tr('время вышло');
      end(`${res} · ${tr('Восток')} ${sc[0]} : ${sc[1]} ${tr('Запад')} · ${why}`);
    });
    net.on('close', () => { if (!over) end(tr('Связь с сервером потеряна')); });
    net.on('lost', () => { if (!over) end(tr('Связь с сервером потеряна')); }); /* переподключиться не вышло (net.js, 60 с) */
    if (net.you) youNet(net.you); /* вошли в идущий бой (из меню, после смены самолёта или обрыва): где самолёт сейчас - пришло вместе со start */
  }
  function youNet(m) { // самолётом правил ИИ сервера (связь пропадала, страница перезагружалась) - поставить его, где он сейчас, и вести снова; сбит - обломки до нового вылета
      if (m.dead) { netDown = true; sorties = m.sorties; if (plane.ready) plane.crash(tr('сбит')); else youWait = m; return; }
      if (!plane.ready) { youWait = m; return; } /* модель ещё грузится - поставим, когда соберётся (update) */
      plane.place(m.s); P.hp = m.hp; P.fuel = m.fuel; if (m.load) load = m.load.slice(); if (m.ag && m.ag.length === AGL.length) agLoad = m.ag.slice(); P.flares = m.flares; P.chaff = m.chaff; showMounts(); netDown = false; net.back(m.n);
  }
  // ═════ Mark 2026-12-06: таблица боя (Tab), «Бинокль», «Нужна помощь», «Покинуть технику» ═════
  // таблица боя в одиночном бою: у каждого места пары - свой лётчик с позывным (как боты сервера); сменщик сбитого или севшего садится на его место - счёт лётчика
  const CALL = ['Беркут', 'Кречет', 'Сапсан', 'Ястреб', 'Гроза', 'Буран', 'Вихрь', 'Шквал', 'Тайфун', 'Орлан', 'Филин', 'Гранит'], ROSTER = [[], []];
  function pilotFor(e, team) {
    const L = ROSTER[team], busy = new Set([...enemies, ...allies].filter((x) => x !== e && !x.dead && x.pilot).map((x) => x.pilot));
    let p = L.find((q) => !busy.has(q)); if (!p) { p = { name: `${tr('Бот')} ${CALL[(team * 6 + L.length) % CALL.length]}`, k: 0, d: 0, obj: 0, sam: 0, int: 0, score: 0 }; L.push(p); }
    p.plane = e.S.name; e.pilot = p;
  }
  function nameOf(id) { const p = id && net && net.room ? net.room.players.find((q) => q.id === id) : null; return p ? p.name : ''; } // онлайн: имя игрока / бота комнаты
  function relOf(id) { const p = id && net && net.room ? net.room.players.find((q) => q.id === id) : null; return !p ? -1 : p.team === myTeam ? 0 : 1; }
  const LEAVE_BY = 'ПОКИНУТ'; // game-server/avia-rooms.js SELF_WHY.leave - потеря «Покинуть технику» в ленту не идёт
  // строки таблицы: команда 0 - своя; war - есть наземная война (столбцы объектов, ЗРК, перехватов)
  function table() {
    const side = (t) => tr((t === 0 ? me.side : foeSide) === 'east' ? 'Восток' : 'Запад'), pn = (k) => (AVIA_AC[k] || {}).name || k || '';
    if (NET) { const R = net.room; if (!R) return null;
      const rows = R.players.map((p) => ({ name: p.name, plane: pn(p.plane), k: p.k || 0, d: p.d || 0, obj: p.obj || 0, sam: p.sam || 0, int: p.int || 0, score: p.score || 0, team: p.team === myTeam ? 0 : 1, me: p.id === myId(), bot: !!p.bot, out: !!p.out }));
      return { war: NW, rows, sides: [side(0), side(1)], score: [(R.score || [])[myTeam] || 0, (R.score || [])[1 - myTeam] || 0] }; }
    const rows = [{ name: ME_NAME, plane: pn(P.plane || name0), k: kills, d: deaths, obj: avObj, sam: avSam, int: avInt, score, team: 0, me: true }];
    for (const t of [0, 1]) for (const p of ROSTER[t]) rows.push({ ...p, team: t, bot: true });
    return { war: !!war, rows, sides: [side(0), side(1)], score: [0, 1].map((t) => rows.filter((r) => r.team === t).reduce((a, r) => a + r.score, 0)) };
  }
  setPuffCam(camera); // без камеры след считал, что до неё 600 м: вблизи («Бинокль») клубы шли редко, «бусинами» (Mark 2026-12-11)
  // факел ракеты «воздух - воздух»: срез сопла - хвост модели (+Z)
  const FB = new THREE.Box3();
  function aamFlame(m, on) {
    if (!m.fl) { if (!on) return; const q = m.mesh.position.clone(), r = m.mesh.quaternion.clone(); m.mesh.position.set(0, 0, 0); m.mesh.quaternion.identity(); m.mesh.updateMatrixWorld(true); FB.setFromObject(m.mesh); m.mesh.position.copy(q); m.mesh.quaternion.copy(r); m.mesh.updateMatrixWorld(true);
      m.fl = makeFlame(m.mesh, FB.max.z - 0.02, mslR(m.M), MOTOR.solid); m.fl.owner = m.tw; }
    m.fl.set(on ? 1 : 0, mslR(m.M) * 0.85, m.pos.y);
  }
  // «Бинокль» (как в «Вылете»): камера за последним своим пущенным оружием (ракета, бомба, ударное) до разрыва и ещё 2 с на месте попадания, потом - снова
  // самолёт; ракета по мне ближе 7 км (датчик пуска) или гибель - сразу к самолёту. Последнее - по времени, когда оружие появилось в полёте
  const shotSeen = new WeakMap(), bino = { on: false, o: null, endT: 0, init: false, off: new THREE.Vector3(), lk: new THREE.Vector3(), look: new THREE.Vector3(), last: new THREE.Vector3() }, BP = new THREE.Vector3(), BL = new THREE.Vector3(), BV = new THREE.Vector3();
  function lastShot() {
    const now = performance.now(); let b = null, bt = -1;
    const see = (o) => { let t = shotSeen.get(o); if (t === undefined) { t = now; shotSeen.set(o, t); } if (t > bt) { bt = t; b = o; } };
    for (const m of NET ? NM : B.missiles) if (!m.dead && m.owner === P) see(m);
    if (GW) for (const sd of ['east', 'west']) for (const w of GW.def[sd].wpns) if (!w.dead && (NET ? w.owner === myId() : w.owner === P)) see(w);
    return b;
  }
  const threat = () => (NET ? NM : B.missiles).some((m) => !m.dead && m.target === P && m.pos.distanceTo(P.pos) < 7000) || (!!GW && GW.def[foeSide].sams.some((m) => !m.dead && m.target === P && m.pos.distanceTo(P.pos) < 9000));
  function binoOff() { bino.on = false; bino.o = null; }
  function binoToggle() {
    if (bino.on) { binoOff(); return true; }
    const o = !P.dead && !over && !netDown ? lastShot() : null; if (!o || threat()) { S_.deny(); return false; }
    Object.assign(bino, { on: true, o, endT: 0, init: false }); return true;
  }
  const binoState = () => ({ on: bino.on, can: bino.on || (!P.dead && !over && !netDown && !!lastShot()) });
  function binoCam(cam, dt) { // stand.js: вместо камеры самолёта, пока включён
    if (!bino.on) return false;
    const o = bino.o, t = performance.now() / 1000;
    if (P.dead || over || netDown || threat() || (o.dead && !bino.init)) { binoOff(); return false; }
    if (o.dead && !bino.endT) bino.endT = t;
    if (bino.endT && t - bino.endT > 2.5) { binoOff(); return false; }
    if (!o.dead) { // сзади-сбоку и чуть сверху, взгляд - вперёд по траектории (air.js weaponCamera)
      if (o.vel && o.vel.lengthSq() > 1) BV.copy(o.vel); else BV.copy(o.dir).multiplyScalar(Math.max(1, o.speed || 0)); const spd = BV.length(); BV.normalize();
      // Mark 2026-12-09: «камера до сих пор далеко и дёргается». Камера держится за видимую модель: её положение и поворот сглажены (ground.js follow:
      // снимки сервера и шаг боя не дёргают), направление - сглаженное (~0,4 с); ближе - ~1 длина оружия сзади
      const vm = o.mesh || (GW && GW.visOf ? GW.visOf(o) : null), op = vm && vm.parent ? vm.position : o.pos;
      if (!bino.init) { bino.dir = BV.clone(); bino.side = null; bino.sk = 0; } else bino.dir.lerp(BV, 1 - Math.exp(-dt * 2.5)).normalize();
      // Mark 2026-12-11 (снимок War Thunder): видно всю ракету, огонь из сопла и дым за ней - камера сбоку-сзади и выше, со стороны солнца, взгляд чуть за хвост
      const D = bino.dir, L = (o.W && o.W.vis && o.W.vis.L) || (o.M && o.M.L) || 4, hd = Math.hypot(D.x, D.z) || 1; if (!bino.init) bino.sg = -D.z * AU.uSun.value.x + D.x * AU.uSun.value.z >= 0 ? 1 : -1;
      const sd = (L * 0.6 + 1) * bino.sg / hd; /* ≈ 18° от хвоста: «слишком сбоку» (Mark 2026-12-11) */ BP.copy(D).multiplyScalar(-(L * 1.7 + 3.5)); BP.x += -D.z * sd; BP.z += D.x * sd; BP.y += L * 0.55 + 1; BL.copy(D).multiplyScalar(L * 1.2); bino.last.copy(op);
      if (!bino.init) { bino.init = true; bino.off.copy(BP); bino.lk.copy(BL); } else { bino.off.lerp(BP, 1 - Math.exp(-dt * 3)); bino.lk.lerp(BL, 1 - Math.exp(-dt * 3)); }
      cam.position.copy(op).add(bino.off); bino.look.copy(op).add(bino.lk);
      // Mark 2026-12-09: «в момент подлёта сам удар показывает немного сбоку, чтобы видеть импакт». За ~1,8 с до удара камера за 0,7 с уходит в точку
      // сбоку от цели (с той же стороны, где была) и смотрит на место удара, чуть навстречу оружию; после разрыва - стоит и смотрит на взрыв
      if (!bino.side) { const h = impactOf(o, op, spd); if (h && h.tti < 1.8) { const S = h.air ? 55 : Math.max(38, L * 9), hx = Math.hypot(D.x, D.z) || 1, px = -D.z / hx, pz = D.x / hx;
        bino.anchor = h.ref || h.p.clone(); bino.side = new THREE.Vector3(px * S - D.x / hx * S * 0.3, S * 0.32, pz * S - D.z / hx * S * 0.3); bino.sk = 0; } }
      if (bino.side) { bino.sk = Math.min(1, bino.sk + dt / 0.7); const k = bino.sk * bino.sk * (3 - 2 * bino.sk), A = bino.anchor;
        BP.copy(A).add(bino.side); BP.y = Math.max(BP.y, ground(BP.x, BP.z) + 3); BL.copy(op).sub(A); if (BL.length() > 40) BL.setLength(40); BL.multiplyScalar(0.3).add(A);
        cam.position.lerp(BP, k); bino.look.lerp(BL, k); }
    } else bino.look.lerp(bino.last, 1 - Math.exp(-dt * 4)); // разрыв: камера замерла и смотрит на место
    cam.up.set(0, 1, 0); cam.lookAt(bino.look); cam.updateMatrixWorld(); return true;
  }
  // точка удара и время до неё: цель с точкой прицеливания (aim) или объект (самолёт, машина), иначе - пересечение траектории с землёй (онлайн-зеркало без aim)
  const IMP = new THREE.Vector3();
  function impactOf(o, p, spd) {
    const T = o.aim || (o.target && o.target.pos) || null, air = !!(T && o.target && o.target.vel && !o.aim && T.y - ground(T.x, T.z) > 60);
    let best = T ? { p: T, ref: air ? T : null, tti: p.distanceTo(T) / Math.max(spd, 50), air } : null;
    if (air) return best; /* по самолёту - только цель; по земле - и встреча траектории с землёй (ракета может удариться раньше точки прицеливания) */
    const vy = BV.y * spd, h = p.y - ground(p.x, p.z); if (vy > -5 || h <= 0) return best;
    const tt = h / -vy; if (best && best.tti <= tt) return best;
    IMP.copy(p).addScaledVector(BV, spd * tt); IMP.y = ground(IMP.x, IMP.z); return { p: IMP, ref: null, tti: tt, air: false };
  }

  // «Нужна помощь» (как в «Вылете» и «Мульти-волне»): не чаще раза в HELP_CD с; союзные боты летят к игроку (battle.callHelp), союзникам - строка ленты (и метка карты: helps)
  const HELP_CD = 30, HELP_T = 8, HELPS = []; let helpAt = -1e9;
  const helpLeft = () => Math.max(0, HELP_CD - (performance.now() / 1000 - helpAt));
  function helpMark(nm, p) { HELPS.push({ name: nm, x: p ? p[0] : 0, z: p ? p[1] : 0, t: performance.now() / 1000, p: !!p }); if (HELPS.length > 6) HELPS.shift(); if (ui && ui.feed) ui.feed({ help: true, s: tr('{0}: нужна помощь', [nm]) }); }
  function askHelp() {
    if (helpLeft() > 0 || P.dead || over || netDown || train) { S_.deny(); return false; }
    helpAt = performance.now() / 1000;
    if (NET) net.help([Math.round(P.pos.x), Math.round(P.pos.z)]);
    else { if (typeof B.callHelp === 'function') B.callHelp(0, P.pos.x, P.pos.z, HELP_CD); helpMark(ME_NAME, [P.pos.x, P.pos.z]); }
    S_.click && S_.click(); return true;
  }
  const helps = () => { const t = performance.now() / 1000; return HELPS.filter((h) => h.p && t - h.t < HELP_T); }; // для карты (avmap.js)
  if (NET) net.on('help', (m) => helpMark(m.name, m.p));
  // «Покинуть технику» (пауза): самолёт уничтожается как потеря - вылет засчитан, дальше окно вылета / новый вылет по правилам режима; онлайн - решает сервер (abandon)
  const canLeave = () => !P.dead && !over && !netDown && !train && !plane.info().crash && !(NET && cdT > 0) && !(SET && sortieOpen);
  function abandon() {
    if (!canLeave()) return false; const why = tr('Техника покинута'); binoOff(); boom(P.pos, 1.6); S_.explosion && S_.explosion(0, 0.7, 'air');
    if (NET) { netDown = true; plane.crash(why); net.abandon(); say(why, 4); return true; }
    lost(why); return true;
  }
  // голоса для объёмного звука (sound.js spatial): самолёты ботов и ракеты с работающим двигателем
  function voices(out) { for (const e of NET ? [...enemies, ...R_.allies] : [...enemies, ...allies]) if (!e.dead) { e.sfwd = fwdOf(e, e.sfwd || new THREE.Vector3()); out.push({ o: e, kind: 'jet', pos: e.pos, vel: e.vel, fwd: e.sfwd, ab: e.ab, gain: 1.1 }); }
    for (const m of NET ? NM : B.missiles) if (!m.dead && m.motorOn && m.dir) { m.svel = (m.svel || new THREE.Vector3()).copy(m.dir).multiplyScalar(m.speed); out.push({ o: m, kind: 'msl', pos: m.pos, vel: m.svel, fwd: null, ab: false, gain: 1 }); } return out; }
  // масштаб клубов эффектов основной игры (точки: размер в метрах → пиксели) - по высоте кадра; без него клубы были в 2-3 раза мельче и след
  // подбитого распадался на «бусины» (Mark 2026-12-04; в основной игре это делает main.js resize). Зовёт stand.js каждый кадр (плотность пикселей плавает)
  const fxScale = (v) => { for (const m of FX.mats) if (m.uniforms.scale) m.uniforms.scale.value = v; };
  return { table, binoToggle, binoState, binoCam, binoOn: () => bino.on, binoObj: () => { const o = bino.o, m = o && !o.dead && (o.mesh || (GW && GW.visOf ? GW.visOf(o) : null)); return m && m.parent ? m : null; }, askHelp, helpLeft, helps, abandon, canLeave, /* таблица боя, «Бинокль», «Нужна помощь», «Покинуть технику» (Mark 2026-12-06) */ pod, get aamMax() { return me.load.length; }, agLeft: () => agLoad.filter((x) => x).length, agFlying: () => !!GW && ['east', 'west'].some((sd) => GW.def[sd].wpns.some((w) => !w.dead && w.owner === P)), fxScale, get aero() { return pAero; }, /* свой aero.js (стенды) */ deathCam: (cam, dt) => !!wreck && wreck.camera(cam, dt), get sams() { return SAMS; }, get ground() { return GW; }, get allies() { return NET ? R_.allies : allies; }, samInfo, samMissiles, warMap, mapPick, get hold() { return (NET && cdT > 0) || (!!SET && sortieOpen); }, sortiePick, sortieGo, sortieInfo, get net() { return net; }, get remotes() { return R_; }, get missiles() { return NET ? NM : B.missiles; }, restart, on(n, f) { (EV[n] = EV[n] || []).push(f); }, trainBot, trainShoot, trainLock, trainFlares, trainFoes, trainHurt, get zone() { return zone; }, clearTrain, ammo, refill, weaponName, selected, say, seeker, get repairT() { return repairT; }, finish: (why) => { if (NET) net.leave(); end(why); }, get score() { return score; }, get over() { return over; }, voices, update, setActive(v) { active = v; }, get enemies() { return enemies; }, battle: B, fire: fire1, lock, selectWeapon, cmHold, smoke, fx: fire };
}
