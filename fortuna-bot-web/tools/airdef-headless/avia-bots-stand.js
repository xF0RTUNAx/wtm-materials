// Стенд ботов «Авиа боя» без браузера: бот против бота на рельефе Прованса (пара аэродромов АР 4), ИИ - games/drone/sim/battle.js,
// лётная модель ботов - как на сервере (hilift.js aviaFM), подвески - AVIA_AC. Сравнение «до / после» правок ИИ - по одинаковым зёрнам.
//   deno run -A tools/airdef-headless/avia-bots-stand.js --mode=air --n=40          бой 4 × 4 истребителей (пары: ведущий и ведомый)
//   deno run -A tools/airdef-headless/avia-bots-stand.js --mode=mix --n=20          «Смешанные»: 2 истребителя + 2 штурмовика на сторону, ЗРК, базы
//   deno run -A tools/airdef-headless/avia-bots-stand.js --mode=dodge --n=1500 [--low] уклонение от одной ракеты по навыку (--low - у земли)
//   deno run -A tools/airdef-headless/avia-bots-stand.js --mode=help                     проверка battle.callHelp
//   --old=<папка>  - battle.js и ground-core.js из этой папки (копии прежних версий с абсолютными импортами), --seed=1, --skill=0.55 (всем; иначе - пары как в combat.js)
// Итог: сбития, врезания в землю, пуски и доля уклонений от ракет (ракета не попала), средняя дальность пуска, время боя; mix - сброшено,
// уничтожено объектов и ЗРК, потери штурмовиков (ЗРК / истребители / земля); мс счёта на секунду боя (нагрузка ИИ).
const arg = (k, d) => { const a = Deno.args.find((s) => s.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const N = +arg('n', 30), MODE = arg('mode', 'air'), SEED = +arg('seed', 1), OLD = arg('old', null), SK = arg('skill', null);
let seed = SEED; Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; // до импорта battle.js: rnd = Math.random берётся при загрузке
import * as THREE from 'npm:three@0.128.0';
globalThis.THREE = THREE;
const G_ = '../../games/';
const BURL = OLD ? 'file://' + OLD + '/battle.js' : new URL(G_ + 'drone/sim/battle.js?v=20261208a', import.meta.url).href;
const GURL = OLD ? 'file://' + OLD + '/ground-core.js' : new URL(G_ + 'airdef/avia/ground-core.js?v=20261208a', import.meta.url).href;
const { createBattle, AC } = await import(BURL);
const GC = await import(GURL);
const { setGround } = await import(G_ + 'drone/sim/core.js?v=20261208a');
const { MISSILES } = await import(G_ + 'drone/missiles.js?v=20261208a');
const { AVIA_AC, loadReady } = await import(G_ + 'airdef/avia/aam.js?v=20261208a');
const { aviaFM } = await import(G_ + 'airdef/avia/hilift.js?v=20261208a');
const { avPlaneAr, AV_STRIKE } = await import(G_ + 'airdef/avia/avia-data.js?v=20261208a');
const { SPECS } = await import(G_ + 'airdef/sim/flight.js?v=20261208a');
const O = await import(G_ + 'airdef/avia/online.js?v=20261208a');
const { WAR_PLANS } = await import(G_ + 'airdef/avia/war-plans-data.js?v=20261208a');
const WR = await import('../../game-server/avia-war.js');

// ── карта: рельеф (height.bin из папки игры), пара аэродромов АР 4, план наземной войны ──
const WD = new URL(G_ + 'airdef/avia/world-provence/', import.meta.url);
const W = JSON.parse(Deno.readTextFileSync(new URL('world.json', WD)));
const u8 = Deno.readFileSync(new URL('height.bin', WD));
const Wp = O.worldFor(W, 4), ids = Wp.airs.map((s) => s.id || s.side);
const H0 = O.groundFn(Wp, O.heightOf(W, new Uint16Array(u8.buffer, u8.byteOffset, u8.length / 2)));
const PL = GC.planFrom(WAR_PLANS[ids.join('-')]);
const H = MODE === 'mix' ? GC.warGround(H0, PL.pads) : H0;
setGround(H);
const SE = O.siteOf(Wp, 'east'), SW = O.siteOf(Wp, 'west');
const AIW = { R: Math.max(W.play || O.ZONE.R, ...Wp.airs.map((s) => Math.hypot(s.x, s.z) + 4000)), CEIL: O.ZONE.CEIL, cx: 0, cz: 0 };
const D = Math.hypot(SW.x - SE.x, SW.z - SE.z), ux = (SW.x - SE.x) / D, uz = (SW.z - SE.z) / D, mx = (SE.x + SW.x) / 2, mz = (SE.z + SW.z) / 2;
const fmKey = (k) => (SPECS[k] ? k : AVIA_AC[k] && AVIA_AC[k].side === 'west' ? 'f16' : 'mig29');
const POOL = Object.fromEntries(O.SIDES.map((sd) => [sd, Object.keys(AVIA_AC).filter((k) => AVIA_AC[k].side === sd && SPECS[k] && loadReady(k) && Math.abs(avPlaneAr(k) - 4) <= 1)]));
const SKILL = [0.3, 0.55, 0.85];
const pick = (L) => L[Math.floor(Math.random() * L.length)];

function run() {
  const sides = [[], []], st = { kills: 0, crash: 0, samKill: 0, launches: 0, hits: 0, rad: [0, 0], ir: [0, 0], range: 0, why: {}, T: 0,
    rel: 0, obj: 0, sams: 0, stLost: { sam: 0, air: 0, ground: 0 }, figLost: 0, stIn: 0, sk: { lo: [0, 0], mid: [0, 0], hi: [0, 0], loR: [0, 0], midR: [0, 0], hiR: [0, 0] }, lowT: 0, popT: 0, egT: 0, defT: 0, samN: 0, samMun: 0, samInt: 0, dry: 0 };
  let G = null;
  const B = createBattle({
    mode: () => O.MODE.arcade, noGuns: true, ground: H, world: AIW, tactics: true,
    opponents: (o) => sides[1 - o.team], targetable: (t) => !t.dead, canAct: () => true, hurt: () => {},
    mission: (e) => (G ? GC.strikeMission(G, e, H) : false), threat: GC.samThreat ? (e) => (G ? GC.samThreat(G, e) : null) : undefined,
    sunDir: new THREE.Vector3(0.4, 0.75, -0.5).normalize(), sunVis: () => true,
    fx: {
      launched(m) { st.launches++; st.range += m.target ? m.target.pos.distanceTo(m.pos) : 0; },
      missileResult(m, hit) { const k = m.M.kind === 'ir' ? st.ir : st.rad; k[0]++; if (m.target && m.target.skill !== undefined) { const q = m.target.skill < 0.35 ? 'lo' : m.target.skill < 0.6 ? 'mid' : 'hi', b = st.sk[q], b2 = st.sk[q + 'R']; b[0]++; if (hit) b[1]++; if (m.M.kind !== 'ir') { b2[0]++; if (hit) b2[1]++; } } if (hit) { st.hits++; k[1]++; } else { const w = m.why || 'мимо'; st.why[w] = (st.why[w] || 0) + 1; } },
      killed(e, by, msl) {
        if (by === 'ЗЕМЛЯ') st.crash++; else if (msl && msl.sam) st.samKill++; else st.kills++;
        if (e.striker) st.stLost[by === 'ЗЕМЛЯ' ? 'ground' : msl && msl.sam ? 'sam' : 'air']++; else if (MODE === 'mix') st.figLost++;
      },
    },
  });
  // пары: ведущий и ведомый (как combat.js spawnBot), мастерство пары - случайное
  const spawn = (team, i, plane, pos, yaw, lead, load) => {
    const ac = AVIA_AC[plane], sk = SK ? +SK : (lead ? lead.S.skill : pick(SKILL));
    const S = { ...AC.fighter, name: ac.name, code: ac.code, rcs: ac.rcs, ir: ac.ir, cm: O.cmOf(ac.cm, 'arcade'), radarR: ac.radar.range, hp: 100, skill: sk };
    const off = lead ? new THREE.Vector3(-uz * 3500, 600, ux * 3500) : null;
    const e = B.spawnCraft('fighter', S, load || ac.load.slice(), pos, yaw, lead, off, team, plane);
    Object.assign(e, { fm: aviaFM(fmKey(plane)), fuel: 0.8, payload: 900, side: O.SIDES[team] }); e.speed = 250; e.flank = lead ? 1 : -1; e.altOff = lead ? 2200 : 600;
    sides[team].push(e); return e;
  };
  const nF = MODE === 'mix' ? 2 : 4;
  for (let team = 0; team < 2; team++) {
    const sg = team === 0 ? -1 : 1, yaw = Math.atan2(sg * ux, sg * uz); /* лицом к противнику */ let lead = null;
    for (let i = 0; i < nF; i++) {
      const lat = (i - (nF - 1) / 2) * 3000 + (Math.random() - 0.5) * 3000, x = mx + ux * sg * 28000 - uz * lat, z = mz + uz * sg * 28000 + ux * lat;
      const e = spawn(team, i, pick(POOL[O.SIDES[team]]), new THREE.Vector3(x, Math.max(H(x, z) + 1500, 3000 + Math.random() * 3000), z), yaw, i % 2 ? lead : null);
      if (i % 2 === 0) lead = e;
    }
  }
  if (MODE === 'mix') {
    const sams = {}, reserve = {};
    for (const sd of O.SIDES) { const k = GC.pickSams(sd, 4, 2); sams[sd] = [k[0]]; reserve[sd] = k[1] ? [k[1]] : []; }
    G = GC.createGroundCore({ H, plan: PL, sams, reserve, ar: 4, mode: 'arcade', crafts: (sd) => sides[O.SIDES.indexOf(sd)].filter((a) => !a.dead),
      damage: (a, amt, by, from, unit) => { if (!a.dead) B.damage(a, amt, by, { pos: from || a.pos, M: { short: by }, sam: true, unit }, null); },
      onEvent: (k, d) => { if (k === 'wpnRelease' && d.w.owner && d.w.owner.striker) st.rel++; else if (k === 'objDead') st.obj++; else if (k === 'unitDead') st.sams++; else if (k === 'samLaunch') { st.samN++; if (d.m.target && d.m.target.isMun) st.samMun++; } else if (k === 'wpnEnd' && d.res && d.res.intercepted) st.samInt++; } });
    for (let team = 0; team < 2; team++) {
      const sd = O.SIDES[team], own = team === 0 ? SE : SW, sg = team === 0 ? 1 : -1, set = WR.autoSet(sd, 4);
      for (let i = 0; i < set.strike.length; i++) {
        const [plane, v] = set.strike[i], L = WR.warLoad(plane, 'strike', v), lat = (i - 0.5) * 4000;
        const x = own.x + ux * sg * 6000 - uz * lat, z = own.z + uz * sg * 6000 + ux * lat;
        const e = spawn(team, 9, plane, new THREE.Vector3(x, H(x, z) + 1500, z), Math.atan2(-ux * sg, -uz * sg), null, L.load);
        e.mission = { phase: 'in', ag: L.ag, t: null, cd: 0, alt: AV_STRIKE[plane] ? 3500 : 1500 }; e.striker = true; e.leader = null; e.flank = 0; st.stIn++;
      }
    }
  }
  const dt = 0.025, TMAX = MODE === 'mix' ? 420 : 300; let t = 0, k = 0;
  for (; t < TMAX; t += dt, k++) {
    for (const s of sides) for (const o of s) if (!o.dead) B.updateAI(o, dt);
    for (let i = B.missiles.length - 1; i >= 0; i--) { const m = B.missiles[i]; if (!m.dead) B.updateMissile(m, dt); if (m.dead) B.missiles.splice(i, 1); }
    B.updateCMs(dt);
    if (G && k % 2 === 1) G.step(dt * 2);
    if (k % 40) continue;
    for (const s of sides) for (const o of s) if (!o.dead) { if (o.state === 'defend') st.defT++; if (o.striker) { if (o.lowFly) st.lowT++; if (o.state === 'egress') st.egT++; if (o.state === 'strike' && !o.lowFly && o.wantAB) st.popT++; } }
    const alive = sides.map((s) => s.filter((o) => !o.dead));
    if (!alive[0].length || !alive[1].length) break;
    if (MODE === 'air' && !B.missiles.length && alive.every((s) => s.every((o) => !o.msl.some(Boolean)))) break; // ракеты кончились у всех
    if (G && (G.baseDead('east') || G.baseDead('west'))) break;
  }
  st.T = t;
  if (G) for (const sd of O.SIDES) for (const u of G.def[sd].units) if (!u.dead && u.ammo <= 0 && !(u.reserve > 0) && !(u.reloadT > 0)) st.dry++; /* ЗРК без ракет к концу боя */
  return st;
}

// ── уклонение (--mode=dodge): один бот без ракет, по нему одна ракета из типовой позиции; стрелок летит прямо на него и держит захват.
// РЛ ГСН (Р-27Р, Р-77-1, AIM-120C) - с 10-20 км, ракурс любой; ИК (Р-73, AIM-9M) - с 2-4 км, задняя полусфера. Итог - доля уклонений по навыку
const LOWD = Deno.args.includes('--low'); // --low: бот в 300-800 м над землёй (проверка рельефа)
const DK = ['av_r27r', 'av_r77', 'av_aim120c', 'av_r73', 'av_aim9m'];
function dodge(i) {
  const sides = [[], []], key = DK[i % DK.length], ir = MISSILES[key].kind === 'ir', st = { hit: 0, n: 1, key, ir, skill: 0, crash: 0 };
  const B = createBattle({ mode: () => O.MODE.arcade, noGuns: true, ground: H, world: AIW, tactics: true, opponents: (o) => sides[1 - o.team], targetable: (t) => !t.dead, canAct: () => true, hurt: () => {},
    sunDir: new THREE.Vector3(0.4, 0.75, -0.5).normalize(), sunVis: () => true,
    fx: { missileResult(m, hit) { if (hit) st.hit = 1; }, killed(e, by) { if (by === 'ЗЕМЛЯ') st.crash = 1; } } });
  const plane = pick(POOL.east), ac = AVIA_AC[plane], sk = [0.3, 0.55, 0.85][Math.floor(i / DK.length) % 3];
  const S = { ...AC.fighter, name: ac.name, code: ac.code, rcs: ac.rcs, ir: ac.ir, cm: O.cmOf(ac.cm, 'arcade'), radarR: ac.radar.range, hp: 100, skill: sk };
  const x = mx + (Math.random() - 0.5) * 30000, z = mz + (Math.random() - 0.5) * 30000, yaw = Math.random() * Math.PI * 2;
  const e = B.spawnCraft('fighter', S, [], new THREE.Vector3(x, LOWD ? H(x, z) + 300 + Math.random() * 500 : Math.max(H(x, z) + 1200, 2500 + Math.random() * 4000), z), yaw, null, null, 0, plane);
  Object.assign(e, { fm: aviaFM(fmKey(plane)), fuel: 0.8, payload: 900, side: 'east' }); e.speed = 260; st.skill = e.skill; sides[0].push(e);
  // стрелок: ИК - сзади ±60°, РЛ - любой ракурс
  const a = yaw + Math.PI + (ir ? (Math.random() - 0.5) * 2.1 : (Math.random() - 0.5) * 2 * Math.PI), R = ir ? 2000 + Math.random() * 2000 : 10000 + Math.random() * 10000;
  const sp = new THREE.Vector3(e.pos.x - Math.sin(a) * R, e.pos.y + (Math.random() - 0.3) * 1500, e.pos.z - Math.cos(a) * R);
  const sh = { team: 1, pos: sp, vel: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, speed: 280, dead: false, human: false, stt: true, tgt: e, S: { name: 'стрелок' }, r: 8, ir: 1, ab: false, msl: [], seenBy: new Set() };
  const aimAt = () => { const d = e.pos.clone().sub(sh.pos); sh.yaw = Math.atan2(-d.x, -d.z); sh.pitch = Math.asin(d.y / d.length()); sh.vel.copy(d.normalize()).multiplyScalar(sh.speed); };
  aimAt(); sides[1].push(sh); e.tgt = sh;
  const m = B.launchMissile(sh, key, e, null), dt = 0.025;
  for (let t = 0; t < 60 && !m.dead && !e.dead; t += dt) { aimAt(); sh.pos.addScaledVector(sh.vel, dt); if (sh.pos.distanceTo(e.pos) < 1500) sh.pos.addScaledVector(sh.vel, -dt); B.updateAI(e, dt); B.updateMissile(m, dt); B.updateCMs(dt); }
  return st;
}
if (MODE === 'dodge') {
  const b = {}; for (let i = 0; i < N; i++) { seed = SEED * 1000 + i * 7919; const s = dodge(i), q = (s.skill < 0.35 ? 'новичок' : s.skill < 0.6 ? 'средний' : 'опытный') + (s.ir ? ' ИК' : ' РЛ'); b[q] = b[q] || [0, 0, 0]; b[q][0]++; b[q][1] += s.hit; b[q][2] += s.crash; }
  console.log(`«Авиа бой», уклонение от одной ракеты: пусков ${N}, ${OLD ? 'ПРЕЖНИЙ ИИ' : 'текущий ИИ'}`);
  for (const q of Object.keys(b).sort()) console.log(`  ${q}: уклонился ${(100 * (b[q][0] - b[q][1]) / b[q][0]).toFixed(0)} % из ${b[q][0]}${b[q][2] ? ', врезался ' + b[q][2] : ''}`);
  Deno.exit(0);
}

// ── зов «помогите» (--mode=help): союзный бот в 30 км бьётся со своим противником; игрок (человек) зовёт - бот переключается на того, кто
// атакует игрока, и летит к нему; без зова - остаётся на своём
if (MODE === 'help') {
  const sides = [[], []], B = createBattle({ mode: () => O.MODE.arcade, noGuns: true, ground: H, world: AIW, tactics: true, opponents: (o) => sides[1 - o.team], targetable: (t) => !t.dead, canAct: () => true, hurt: () => {}, sunDir: new THREE.Vector3(0, 1, 0), sunVis: () => false });
  const V = (x, y, z) => new THREE.Vector3(x, y, z), mk = (team, pos, yaw) => { const ac = AVIA_AC.mig29, e = B.spawnCraft('fighter', { ...AC.fighter, name: 'x', code: 'x', rcs: 5, ir: 1, cm: 10, radarR: 40000, hp: 100, skill: 0.6 }, ['av_r27r', 'av_r73'], pos, yaw, null, null, team, 'mig29'); Object.assign(e, { fm: aviaFM('mig29'), fuel: 0.8, payload: 900 }); sides[team].push(e); return e; };
  const me = { team: 0, human: true, pos: V(mx, 6000, mz), vel: V(250, 0, 0), yaw: 0, pitch: 0, roll: 0, dead: false, r: 8, ir: 1, rcs: () => 5, radar: { contacts: new Map(), lock: null, lostT: 0, scanT: 0, t: 0 } }; sides[0].push(me);
  const ally = mk(0, V(mx + 30000, 6000, mz), 0), foeA = mk(1, V(mx + 33000, 6000, mz + 9000), Math.PI), foeB = mk(1, V(mx - 12000, 6000, mz), -Math.PI / 2);
  foeB.tgt = me; foeB.stt = true; foeA.tgt = ally; ally.tgt = foeA;
  const think = (n) => { for (let i = 0; i < n; i++) { foeB.tgt = me; foeB.stt = true; for (const e of [ally]) B.updateAI(e, 0.25); B.updateCMs(0.25); } };
  think(12); const before = ally.tgt === foeA;
  B.callHelp(0, me.pos.x, me.pos.z); think(12); const after = ally.tgt === foeB, st1 = ally.state, dx = me.pos.x - ally.pos.x, dz = me.pos.z - ally.pos.z, toward = (ally.want.x * dx + ally.want.z * dz) / Math.hypot(dx, dz) > 0.7;
  think(30 * 4); const off = ally.tgt === foeA;
  console.log(`  без зова - своя цель: ${before ? 'OK' : 'ОШИБКА'}; после callHelp - атакующий игрока: ${after ? 'OK' : 'ОШИБКА'}, курс к игроку: ${toward ? 'OK' : 'ОШИБКА'} (${st1}); через 30 с зов кончился: ${off ? 'своя цель' : 'цель ' + (ally.tgt === foeB ? 'атакующий игрока' : '?')}`);
  Deno.exit(before && after && toward ? 0 : 1);
}

const tot = {}, add = (a, b) => { for (const k in b) { if (typeof b[k] === 'number') a[k] = (a[k] || 0) + b[k]; else if (Array.isArray(b[k])) a[k] = (a[k] || [0, 0]).map((v, i) => v + b[k][i]); else { a[k] = a[k] || {}; add(a[k], b[k]); } } };
const t0 = performance.now(); let simT = 0;
for (let i = 0; i < N; i++) { seed = SEED * 1000 + i * 7919; const s = run(); simT += s.T; add(tot, s); }
const ms = performance.now() - t0, pc = (a, b) => (b ? (100 * a / b).toFixed(0) + ' %' : '-'), f1 = (v) => (v / N).toFixed(2);
console.log(`«Авиа бой», стенд ботов: ${MODE}, боёв ${N}, ${OLD ? 'ПРЕЖНИЙ ИИ' : 'текущий ИИ'}`);
console.log(`  сбито ракетами ${f1(tot.kills)} / бой, ЗРК ${f1(tot.samKill)}, врезались в землю ${f1(tot.crash)} / бой`);
console.log(`  пусков ${f1(tot.launches)} / бой, попаданий ${pc(tot.hits, tot.rad[0] + tot.ir[0])}, уклонений ${pc(tot.rad[0] + tot.ir[0] - tot.hits, tot.rad[0] + tot.ir[0])} (РЛ ${pc(tot.rad[0] - tot.rad[1], tot.rad[0])}, ИК ${pc(tot.ir[0] - tot.ir[1], tot.ir[0])}), средняя дальность пуска ${(tot.range / Math.max(1, tot.launches) / 1000).toFixed(1)} км`);
console.log(`  почему мимо: ${Object.entries(tot.why || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', ')}`);
console.log(`  уклонений по навыку цели: новичок (< 0,35) ${pc(tot.sk.lo[0] - tot.sk.lo[1], tot.sk.lo[0])} из ${tot.sk.lo[0]}, средний ${pc(tot.sk.mid[0] - tot.sk.mid[1], tot.sk.mid[0])} из ${tot.sk.mid[0]}, опытный (≥ 0,6) ${pc(tot.sk.hi[0] - tot.sk.hi[1], tot.sk.hi[0])} из ${tot.sk.hi[0]} (из них РЛ: ${['lo', 'mid', 'hi'].map((q) => pc(tot.sk[q + 'R'][0] - tot.sk[q + 'R'][1], tot.sk[q + 'R'][0])).join(' / ')}); в обороне ${f1(tot.defT)} бото-с / бой`);
console.log(`  время боя ${(simT / N).toFixed(0)} с; счёт ИИ ${(ms / simT).toFixed(2)} мс на секунду боя`);
if (MODE === 'mix') console.log(`  штурмовики: сброшено ${f1(tot.rel)} / бой, объектов ${f1(tot.obj)}, ЗРК ${f1(tot.sams)}; потери штурмовиков из ${f1(tot.stIn)}: ЗРК ${f1(tot.stLost.sam)}, истребители ${f1(tot.stLost.air)}, земля ${f1(tot.stLost.ground)}; истребителей потеряно ${f1(tot.figLost)}; на малой ${f1(tot.lowT)} с, «горка» ${f1(tot.popT)} с, уход ${f1(tot.egT)} с (на бой)`);
if (MODE === 'mix') console.log(`  ЗРК: пусков ${f1(tot.samN)} / бой, из них по оружию ${f1(tot.samMun)}, перехвачено ${f1(tot.samInt)}; пустых к концу боя ${f1(tot.dry)}`);
