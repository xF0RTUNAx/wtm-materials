// «Туманная топь»: насыпи бокажа - земляной вал с изгородью и дубом-тетардом (сборщик «Бретань», bz_talus / bz_talus_b, звено 10 м).
// Где стоят - живые изгороди IGN BD TOPO (tools/swamp/talus.py → world-arree/talus.bin: звенья по клеткам 256 м + talus_idx.bin - начала клеток).
// Геометрия и картинки - tools/swamp/talus-pack.js → avia/flora-bz/tl.bin, tl.json, tl_*.ktx2. Материал - как у покрова (cover.js coverMat:
// свет и дымка атмосферы, тени облаков; листва - вырез по альфе), край дальности растворяется штриховкой.
// Уровни: LOD0 ближе d[0], LOD1 до d[1], LOD2 до d[2] (паспорт: LOD0 не больше 20 звеньев в 80 м на телефоне, LOD1 до 400 м, LOD2 до 2 км),
// с лимитом звеньев на уровень (ближние первыми). Пересчёт - сдвиг камеры на 20 м или раз в 0,6 с.
//   const tl = createTalus({ scene, AU: terr.uniforms, H: city.groundH, I: WJ.river.talus, base: WD, fbase: assetsBase() + 'avia/flora-bz/', phone });
//   каждый кадр: tl.update(camera); tl.near(x, z, r) - есть ли звено ближе r (neartrees.js block: свои деревья на насыпь не ставить)
/* global THREE */
import { ktxLoadUrl } from '../ktx.js?v=20261209b';
import { coverMat } from './cover.js?v=20261209b';
import { cachedFetch } from '../offline.js?v=20261209b';

export function createTalus({ scene, AU, H, I, base, fbase, phone = false, lim = null }) {
  const L = lim || (phone ? { n: [20, 260, 1800], d: [80, 400, 1400] } : { n: [140, 1600, 7000], d: [140, 600, 2200] });
  const group = new THREE.Group(); group.name = 'talus'; scene.add(group);
  let D = null, IDX = null, G = null; const sfx = phone ? '_lo' : '';
  const CS = I.cs, GN = I.gn, HALF = I.half;
  Promise.all([cachedFetch(base + 'talus.bin?b=' + I.v).then((r) => r.arrayBuffer()), cachedFetch(base + 'talus_idx.bin?b=' + I.v).then((r) => r.arrayBuffer()),
    fetch(fbase + 'tl.json').then((r) => r.json()), fetch(fbase + 'tl.bin').then((r) => r.arrayBuffer())]).then(([a, b, J, gb]) => {
    D = new DataView(a); IDX = new Int32Array(b);
    const tex = new Map(), texP = (n) => tex.get(n) || tex.set(n, ktxLoadUrl(`${fbase}tl_${n}${sfx}.ktx2`).then((t) => { t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })).get(n);
    const mats = new Map(), mat = (n, leaf) => { const k = n + leaf; let m = mats.get(k); if (m) return m; m = coverMat(AU, null, leaf, L.d[2], 0, leaf ? 2 : 0); mats.set(k, m); texP(n).then((t) => { m.uniforms.map.value = t; m.needsUpdate = true; }); return m; };
    const tint = new THREE.Color(1 / 0.62, 1 / 0.62, 1 / 0.62), tintL = new THREE.Color(0.8 / 0.62, 0.78 / 0.62, 0.74 / 0.62); // листва чуть темнее атласа: вдали ряды тетардов не светились точками ярче леса
    G = Object.entries(J.keys).map(([key, lods]) => lods.map((parts, lod) => parts.map((p) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gb, p.pos, p.nv * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(gb, p.nrm, p.nv * 4), 4, true));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(gb, p.uv, p.nv * 2), 2));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(gb, p.idx, p.ni), 1));
      const m = new THREE.InstancedMesh(g, mat(p.tex, p.leaf), L.n[lod]); m.frustumCulled = false;
      for (let q = 0; q < L.n[lod]; q++) m.setColorAt(q, p.leaf ? tintL : tint);
      m.count = 0; // после setColorAt: цвет экземпляров создаётся по count
      m.name = `${key}@${lod}|${p.tex}`; group.add(m); return m;
    })));
    cx0 = 1e9;
  }).catch((e) => console.warn('насыпи не загрузились:', e.message));
  const at = (q) => [D.getInt16(q * 8, true) / 2, D.getInt16(q * 8 + 2, true) / 2, D.getUint16(q * 8 + 4, true) / 65536 * Math.PI * 2, D.getUint8(q * 8 + 6) / 100, D.getUint8(q * 8 + 7)];
  const cellOf = (v) => Math.min(GN - 1, Math.max(0, Math.floor((v + HALF) / CS)));
  function near(x, z, r) {
    if (!D) return false; const r2 = r * r;
    for (let j = cellOf(z - r); j <= cellOf(z + r); j++) for (let i = cellOf(x - r); i <= cellOf(x + r); i++) for (let q = IDX[j * GN + i], e = IDX[j * GN + i + 1]; q < e; q++) {
      const dx = D.getInt16(q * 8, true) / 2 - x, dz = D.getInt16(q * 8 + 2, true) / 2 - z; if (dx * dx + dz * dz < r2) return true;
    }
    return false;
  }
  let cx0 = 1e9, cz0 = 1e9, t0 = 0, cnt = 0; const M4 = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const dl = [], ord = [];
  function update(cam) {
    if (!G) return; const cx = cam.position.x, cz = cam.position.z, now = performance.now();
    if (Math.hypot(cx - cx0, cz - cz0) < 20 && now - t0 < 600) return; cx0 = cx; cz0 = cz; t0 = now;
    const R = L.d[2], R2 = R * R, cy = cam.position.y; dl.length = 0; ord.length = 0;
    for (let j = cellOf(cz - R); j <= cellOf(cz + R); j++) for (let i = cellOf(cx - R); i <= cellOf(cx + R); i++) for (let q = IDX[j * GN + i], e = IDX[j * GN + i + 1]; q < e; q++) {
      const dx = D.getInt16(q * 8, true) / 2 - cx, dz = D.getInt16(q * 8 + 2, true) / 2 - cz, d2 = dx * dx + dz * dz; if (d2 < R2) { ord.push(dl.length); dl.push(d2, q); }
    }
    ord.sort((a, b) => dl[a] - dl[b]);
    const fill = G.map((k) => k.map(() => 0)), used = [0, 0, 0];
    for (const o of ord) {
      const d = Math.sqrt(dl[o] + (cy - 2) * (cy - 2) * 0.25); let lod = d < L.d[0] ? 0 : d < L.d[1] ? 1 : 2;
      while (lod < 3 && used[lod] >= L.n[lod]) lod++; if (lod > 2) break;
      const [x, z, rot, sx, v] = at(dl[o + 1]), K = G[v] || G[0], parts = K[lod]; if (!parts) continue;
      const c = Math.cos(rot) * 5 * sx, s = Math.sin(rot) * 5 * sx, y = Math.min(H(x, z), H(x + c, z - s), H(x - c, z + s)) - 0.08; // ось x модели вдоль звена: концы на нижней земле
      M4.compose(P.set(x, y, z), Q.setFromAxisAngle(Y, rot), S.set(sx, 0.92 + 0.16 * ((dl[o + 1] * 2654435761 >>> 16) & 255) / 255, 1));
      const k = fill[v][lod]++; used[lod]++;
      for (const m of parts) m.setMatrixAt(k, M4);
    }
    cnt = 0;
    G.forEach((K, v) => K.forEach((parts, lod) => { for (const m of parts) { m.count = fill[v][lod]; m.instanceMatrix.needsUpdate = true; } cnt += fill[v][lod]; }));
  }
  return { group, update, near, get count() { return cnt; } };
}
