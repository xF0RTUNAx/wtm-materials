// «Авиа бой»: средиземноморская растительность Прованса вокруг аэродромов - свои 3D-модели (сборщик «Прованс - дома и растительность»,
// формат «Деревья ред. 2»; упаковка - tools/avia/flora-pack.js → avia/flora/pv.bin + pv.json + атласы KTX2).
// Где и что растёт - по реальной карте покрытия (ESA WorldCover в cover.bin): лес - алеппская сосна, каменный дуб, пиния; гарига -
// розмарин, ладанник, кермесовый дуб, можжевельник и редкие деревца; поля - оливковые сады рядами и кипарисы-ветроломы; застройка -
// платаны, старые оливы, пинии, кипарисы парами; у самих полос - пусто (как на настоящих базах). Растения - только вокруг аэродромов
// (там камера ближе всего: взлёт, посадка), дальше - лес-импосторы (forest.js).
// Отрисовка: экземпляры (InstancedMesh) по ключу × уровню × части (кора / листва); каждые 0,4 с - ближайшие экземпляры по уровням
// (LOD0 / 1 / 2) с лимитом на уровень по пресету графики. Ветер - как у леса (weather.js uWind: порывы волнами) по весам вершин
// (COLOR_0: R гибкость, G фаза ветки, B дрожь края; A - затенение кроны), оттенок листвы - по снимку в этой точке (как forest.js).
/* global THREE */
import { ATMO_GLSL } from './atmo.js?v=20261201r3';
import { CLOUD_GLSL } from './clouds.js?v=20261201o3';
import { ktxLoadUrl } from '../ktx.js?v=20261130a';
import { assetsBase } from '../offline.js?v=20261130a';

const h2 = (x, z, s) => { let h = (Math.round(x * 1.7) * 374761393 + Math.round(z * 1.7) * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vnoise = (x, z, s) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = h2(i, j, s), b = h2(i + 1, j, s), c = h2(i, j + 1, s), d = h2(i + 1, j + 1, s), su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v); return (a * (1 - su) + b * su) * (1 - sv) + (c * (1 - su) + d * su) * sv; };
const pick = (r, T) => { let x = r * T.reduce((s, t) => s + t[1], 0); for (const t of T) { if ((x -= t[1]) <= 0) return t[0]; } return T[0][0]; };
// что растёт по классу покрытия: [шаг сетки м, вероятность в клетке, [[ключ, вес]…]]; классы - world-real.py
const RULES = {
  4: [[10, 0.42, [['pv_aleppo', 40], ['pv_aleppo_b', 12], ['pv_holmoak', 22], ['pv_holmoak_b', 12], ['pv_umbrella', 10], ['pv_cypress', 4]]], [5, 0.12, [['pv_garrigue_kermes', 3], ['pv_garrigue_juniper', 2], ['pv_garrigue_cistus', 2], ['pv_garrigue_rosemary', 1]]]],
  10: [[5, 0.3, [['pv_garrigue_rosemary', 3], ['pv_garrigue_cistus', 3], ['pv_garrigue_kermes', 3], ['pv_garrigue_juniper', 2]]], [14, 0.08, [['pv_holmoak_b', 3], ['pv_aleppo_b', 3], ['pv_olive_y', 1], ['pv_umbrella', 1]]]],
  9: [[18, 0.08, [['pv_plane', 3], ['pv_plane_b', 2], ['pv_olive', 2], ['pv_umbrella', 2], ['pv_cypress', 2], ['pv_cypress_b', 1]]]],
  3: [[12, 0.03, [['pv_olive', 2], ['pv_holmoak_b', 2], ['pv_cypress', 1]]], [6, 0.03, [['pv_garrigue_rosemary', 1], ['pv_garrigue_cistus', 1]]]],
  5: [[6, 0.06, [['pv_garrigue_juniper', 3], ['pv_garrigue_kermes', 1]]]],
  8: [[8, 0.012, [['pv_garrigue_kermes', 1], ['pv_garrigue_rosemary', 1], ['pv_garrigue_juniper', 1]]]],
};
// лимиты экземпляров на уровень (ближайшие к камере) и дальности уровней, м - по пресету графики (k: 0 - выкл)
const LIM = (k, phone) => ({ n: [Math.round((phone ? 8 : 25) * k), Math.round((phone ? 60 : 160) * k), Math.round((phone ? 220 : 700) * k)], d: phone ? [90, 320, 750] : [180, 600, 1300] });

export async function createFlora({ AU, W, cU8, H, sites, phone = false, k = 1, base = assetsBase() + 'avia/flora/' }) {
  const group = new THREE.Group(); group.name = 'flora';
  if (!(k > 0)) return { group, update() {}, count: 0 };
  const [J, binBuf] = await Promise.all([fetch(base + 'pv.json').then((r) => r.json()), fetch(base + 'pv.bin').then((r) => r.arrayBuffer())]);
  const L = LIM(k, phone), sfx = phone ? '_lo' : '';
  // ── расстановка (один раз): клетки вокруг каждой площадки (прямоугольник площадки + 1,6 км), без самой площадки и её обочин ──
  const n = W.n, st = 2 * W.half / (n - 1), cls = (x, z) => { const i = Math.round((x + W.half) / st), j = Math.round((z + W.half) / st); return i < 0 || j < 0 || i >= n || j >= n ? 0 : cU8[j * n + i]; };
  const inst = new Map(); for (const key of Object.keys(J.keys)) inst.set(key, []);
  for (const s of sites) {
    const ca = Math.cos(s.a || 0), sa = Math.sin(s.a || 0), loc = (x, z) => { const dx = x - s.x, dz = z - s.z; return [dx * ca - dz * sa, dx * sa + dz * ca]; };
    const HW = s.w / 2 + 1600, HD = s.d / 2 + 1600, R = Math.hypot(HW, HD);
    for (const [ci, rules] of Object.entries(RULES)) for (const [step, p, T] of rules) {
      const salt = Math.round(step * 13 + p * 1000);
      for (let gz = s.z - R; gz < s.z + R; gz += step) for (let gx = s.x - R; gx < s.x + R; gx += step) {
        const r0 = h2(gx, gz, salt); if (r0 > p * 1.6) continue; // быстрый отсев - до дорогих проверок
        const x = gx + (h2(gx, gz, salt + 1) - 0.5) * step * 0.9, z = gz + (h2(gx, gz, salt + 2) - 0.5) * step * 0.9;
        const [lx, lz] = loc(x, z); if (Math.abs(lx) > HW || Math.abs(lz) > HD) continue;
        if (Math.abs(lx) < s.w / 2 + 60 && Math.abs(lz) < s.d / 2 + 60) continue; // площадка и обочины - пусто
        if (cls(x, z) !== +ci) continue;
        const dens = p * (0.35 + 1.3 * vnoise(x / 140, z / 140, salt)); if (r0 > dens) continue; // куртины и поляны (шум 140 м)
        const key = pick(h2(x, z, salt + 3), T); const y = H(x, z); if (y < 0.3) continue;
        inst.get(key).push(x, y, z, h2(x, z, salt + 4) * 6.2832, 0.85 + 0.3 * h2(x, z, salt + 5), h2(x, z, salt + 6));
      }
    }
    // оливковые сады: поле (класс 11) - блоками по шуму, ровной сеткой 6 × 6 м вдоль оси площадки (как поля вокруг)
    for (let lz = -HD; lz < HD; lz += 6) for (let lx = -HW; lx < HW; lx += 6) {
      if (Math.abs(lx) < s.w / 2 + 120 && Math.abs(lz) < s.d / 2 + 120) continue;
      const x = s.x + lx * ca + lz * sa, z = s.z - lx * sa + lz * ca; if (cls(x, z) !== 11) continue;
      const blk = vnoise(x / 220, z / 220, 77); if (blk < 0.72) continue; const y = H(x, z); if (y < 0.3) continue;
      inst.get('pv_olive_y').push(x, y, z, h2(x, z, 9) * 6.2832, 0.8 + 0.25 * h2(x, z, 10), h2(x, z, 11));
    }
  }
  // ── геометрия и материалы ──
  const tex = new Map(); const texP = (name) => tex.get(name) || tex.set(name, ktxLoadUrl(`${base}${name}${sfx}.ktx2`).then((t) => { t.anisotropy = 4; return t; }).catch(() => null)).get(name);
  const mats = new Map();
  function mat(name, leaf) {
    let m = mats.get(name); if (m) return m;
    const U = { ...AU, map: { value: null }, uLeaf: { value: leaf ? 1 : 0 } };
    texP(name).then((t) => { U.map.value = t; m.needsUpdate = true; });
    m = new THREE.ShaderMaterial({ uniforms: U, side: THREE.FrontSide, vertexShader: `
uniform sampler2D tSat; uniform float uHalf, uSat, uLeaf; uniform vec4 uWind; uniform vec3 uCam;
attribute vec4 aNrm, aCol; attribute vec4 aI;
varying vec2 vUv; varying vec3 vN, vAT, vAL, vSunC, vK, vW; varying float vAO, vDist;
${ATMO_GLSL}
${CLOUD_GLSL}
void main() {
  vec3 base = instanceMatrix[3].xyz; float Hm = aI.z; // высота экземпляра, м
  vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
  // ветер: ствол клонится порывами (волны по лесу), ветка - своей фазой, край кроны дрожит; хвойные и кусты - через веса вершин
  vec2 wd = uWind.xy; float flex = aCol.r, g = aCol.g * 6.2832, ph = aI.y * 6.2832;
  float gst = 0.55 + 0.45 * sin(dot(base.xz, wd) / 70.0 - uWind.w * 1.6 + ph * 0.25) * (0.6 + 0.4 * sin(dot(base.xz, vec2(-wd.y, wd.x)) / 230.0 + uWind.w * 0.37));
  float bend = uWind.z * (0.025 + 0.06 * gst) * Hm * flex;
  wp.xz += wd * bend + vec2(cos(g), sin(g)) * (0.006 + 0.01 * uWind.z) * Hm * flex * sin(uWind.w * 1.9 + g + ph);
  wp.y -= bend * 0.2 * flex;
  wp += aCol.b * (0.015 + 0.06 * uWind.z) * sin(uWind.w * vec3(6.1, 7.3, 5.2) + g * 3.0 + position.yzx * 2.1);
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * aNrm.xyz); vUv = uv; vAO = aCol.a; vW = wp;
  vec2 sq = (base.xz + uHalf) / (2.0 * uHalf); sq = 1.0 - abs(mod(sq, 2.0) - 1.0); vec3 sc = pow(textureLod(tSat, sq, 1.0).rgb, vec3(2.2));
  vK = mix(vec3(1.0), clamp(pow(sc / vec3(0.08, 0.105, 0.05), vec3(0.6)), vec3(0.55), vec3(1.35)), uSat * uLeaf * 0.45) * (0.9 + 0.2 * aI.x); // листва - в тон местности на снимке, ±10 % по экземпляру
  vDist = distance(wp, uCam);
  atmoVert(wp, uCam, vAT, vAL); vSunC = sunAt(wp.y) * (1.0 - cloudShadow(base + vec3(0.0, Hm * 0.5, 0.0), uSun));
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`, fragmentShader: `
uniform sampler2D map; uniform vec3 uSun, uAmb, uCam; uniform float uLeaf;
varying vec2 vUv; varying vec3 vN, vAT, vAL, vSunC, vK, vW; varying float vAO, vDist;
void main() {
  vec4 a = texture2D(map, vUv);
  if (uLeaf > 0.5) { vec2 ts = vUv * 1024.0; float ml = 0.5 * log2(max(max(dot(dFdx(ts), dFdx(ts)), dot(dFdy(ts), dFdy(ts))), 1.0)); if (a.a < mix(0.5, 0.28, clamp((ml - 1.5) / 4.0, 0.0, 1.0))) discard; } // вдали порог ниже - крона не «облезает» (мипы альфы)
  vec3 alb = pow(a.rgb, vec3(2.2)) * vK;
  vec3 N = normalize(vN); if (uLeaf > 0.5 && !gl_FrontFacing) N = -N;
  float nl = max(dot(N, uSun), 0.0), sky = 0.55 + 0.45 * N.y;
  vec3 V = normalize(uCam - vW); float back = uLeaf * pow(max(dot(-V, uSun), 0.0), 4.0) * 0.6; // против солнца листва просвечивает
  vec3 lit = vSunC * (uLeaf > 0.5 ? 0.35 + 0.65 * nl + back : nl) + uAmb * sky;
  vec3 c = alb * lit * (0.35 + 0.65 * vAO);
  gl_FragColor = vec4(c * vAT + vAL, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}` });
    mats.set(name, m); return m;
  }
  const bin = binBuf; const sets = [];
  for (const [key, K] of Object.entries(J.keys)) {
    const list = inst.get(key); if (!list.length) continue;
    const N = list.length / 6, Hm = (K.size ? K.size[1] : 10) - 0.5;
    K.lods.forEach((parts, lod) => {
      const cap = Math.min(N, L.n[lod]); if (!cap) return;
      const meshes = parts.map((pt) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, pt.pos, pt.nv * 3), 3));
        g.setAttribute('aNrm', new THREE.BufferAttribute(new Int8Array(bin, pt.nrm, pt.nv * 4), 4, true));
        g.setAttribute('uv', pt.uvF ? new THREE.BufferAttribute(new Float32Array(bin, pt.uv, pt.nv * 2), 2) : new THREE.BufferAttribute(new Uint16Array(bin, pt.uv, pt.nv * 2), 2, true));
        g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(bin, pt.col, pt.nv * 4), 4, true));
        g.setIndex(new THREE.BufferAttribute(pt.i32 ? new Uint32Array(bin, pt.idx, pt.ni) : new Uint16Array(bin, pt.idx, pt.ni), 1));
        g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
        const m = new THREE.InstancedMesh(g, mat(pt.tex, pt.leaf), cap); m.count = 0; m.frustumCulled = false; m.matrixAutoUpdate = false; group.add(m); return m;
      });
      sets.push({ key, lod, cap, meshes, list, N, Hm });
    });
  }
  // ── каждые 0,4 с: ближайшие экземпляры по уровням ──
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S3 = new THREE.Vector3();
  const byKey = new Map(); for (const s of sets) { (byKey.get(s.key) || byKey.set(s.key, []).get(s.key))[s.lod] = s; }
  // общий бюджет на все породы (кусты гариги - 0,4 дерева): ближние - подробнее; уровень заполнен - экземпляр уходит в следующий
  const KS = [...byKey.entries()].map(([key, ls]) => ({ key, ls, list: ls.find(Boolean).list, w: /garrigue/.test(key) ? 0.4 : 1 }));
  let t0 = -1, cnt = 0; const near = [], ord = [];
  function update(cam, t) {
    if (t0 >= 0 && t - t0 < 0.4) return; t0 = t; cnt = 0;
    const cx = cam.position.x, cz = cam.position.z, cy = cam.position.y, D2 = L.d[2] * L.d[2]; near.length = 0; ord.length = 0;
    KS.forEach((K, ki) => { const l = K.list, N = l.length / 6; for (let i = 0; i < N; i++) { const dx = l[i * 6] - cx, dz = l[i * 6 + 2] - cz, dy = l[i * 6 + 1] - cy, d2 = dx * dx + dz * dz + dy * dy; if (d2 < D2) { ord.push(near.length); near.push(d2, ki, i); } } });
    ord.sort((a, b) => near[a] - near[b]);
    const used = [0, 0, 0]; for (const K of KS) K.fill = [0, 0, 0];
    for (const j of ord) {
      const d = Math.sqrt(near[j]), K = KS[near[j + 1]], i = near[j + 2], ls = K.ls, l = K.list; let lod = d < L.d[0] ? 0 : d < L.d[1] ? 1 : 2;
      while (lod < 3 && (!ls[lod] || used[lod] + K.w > L.n[lod] || K.fill[lod] >= ls[lod].cap)) lod++; if (lod > 2) continue;
      used[lod] += K.w; const s = ls[lod], k = K.fill[lod]++, sc = l[i * 6 + 4];
      M4.compose(P.set(l[i * 6], l[i * 6 + 1], l[i * 6 + 2]), Q.setFromAxisAngle(Y, l[i * 6 + 3]), S3.setScalar(sc));
      for (const m of s.meshes) { m.setMatrixAt(k, M4); const a = m.geometry.attributes.aI.array; a[k * 4] = l[i * 6 + 5]; a[k * 4 + 1] = l[i * 6 + 5]; a[k * 4 + 2] = s.Hm * sc; }
    }
    for (const K of KS) K.ls.forEach((s, lod) => { if (!s) return; for (const m of s.meshes) { m.count = K.fill[lod]; m.instanceMatrix.needsUpdate = true; m.geometry.attributes.aI.needsUpdate = true; } cnt += K.fill[lod]; });
  }
  const total = [...inst.values()].reduce((s, l) => s + l.length / 6, 0);
  return { group, update, get count() { return cnt; }, total };
}
