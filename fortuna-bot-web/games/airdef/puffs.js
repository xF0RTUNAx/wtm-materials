// Клубы дыма из Blender для следов подбитых самолётов (2026-10-24, Mark: «запечь дымы повреждений»): как makeParticles «Летки» (точки,
// тот же emit - форму следа по траектории задаёт игра), но частица - не ровное пятно, а кадр настоящего клуба по её возрасту: плотный и
// клубящийся → рваный → тающие пряди, со светом и самозатенением (tools/airdef-fx/explode/puff.py → fx/puff.ktx2: 4 варианта × 16 кадров, 8×8).
// Клуб в листе всегда заполняет клетку (камера Blender - по границам дыма), разрастание - размером частицы, как было. Тон (серый / чёрный /
// белёсая течь) - цвет частицы × белый дым листа; свет - небо и солнце сцены (как у раскадровок). Вариант и зеркало - случайные (повторов не видно).
// ready = false, пока лист не пришёл (или его нет) - вызывающий шлёт частицы в прежний пул (мягкое пятно)
/* global THREE */
import { FXU, SOFT_GLSL, FOG_LIN, FOG_U } from '../drone/world.js?v=20261209d';
import { ktxOn, ktxLoadUrl } from './ktx.js?v=20261209d';

// cfg: con - контраст светотени листа (степень, 2,2 - как снято), shade - цвет низа клуба (след ракет); sun - клуб с красным + 2 освещён солнцем и небом сцены (api.lights): сторона к солнцу светлее, другая в тени, низ - отсвет земли, против солнца просвечивает (Mark 2026-12-11: «он взаимодействует со светом окружения?»);
// ktx, url - лист; cols, rows, frames (на вариант), variants, times - время кадров съёмки, с; onTex(t) - текстура пришла
export function makePuffs(scene, N, cfg) {
  const web = typeof document !== 'undefined' && document.createElementNS, st = { ready: false };
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), alp = new Float32Array(N), siz = new Float32Array(N), pf = new Float32Array(N * 2);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N), a0 = new Float32Array(N), grow = new Float32Array(N), drag = new Float32Array(N), grav = new Float32Array(N), xf = new Float32Array(N), t0 = new Float32Array(N), s0 = new Float32Array(N), xs = new Float32Array(N), xt = new Float32Array(N);
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -99999;
  // клуб - квадрат к камере размером в метрах (2026-12-04): прежде - точка, а точка не бывает больше 400 пикселей (видеочип - 511): вблизи (на двойной
  // чёткости - ближе ~80 м от разросшегося клуба) клубы ужимались, и след распадался на «бусины» (Mark: «Да, чини след»)
  const geo = new THREE.InstancedBufferGeometry(), IA = (a, k) => new THREE.InstancedBufferAttribute(a, k);
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('ipos', IA(pos, 3)); geo.setAttribute('pcolor', IA(col, 3));
  geo.setAttribute('alpha', IA(alp, 1)); geo.setAttribute('size', IA(siz, 1)); geo.setAttribute('pf', IA(pf, 2));
  for (const k of ['ipos', 'pcolor', 'alpha', 'size', 'pf']) geo.attributes[k].setUsage(THREE.DynamicDrawUsage);
  geo.instanceCount = 0;
  const F = cfg.frames, TM = cfg.times, T1 = TM[F - 1], K = cfg.k || 2, FI = cfg.fadeIn || 0, SQ = !!cfg.sqrtGrow; // sqrtGrow - рост ∝ √возраста (как ширина следа ракеты: турбулентная диффузия) // fadeIn - проявление, с (клубы следа ракеты у сопла не «выскакивают»)
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: new THREE.Texture() }, uGrid: { value: new THREE.Vector2(cfg.cols, cfg.rows) }, uLight: { value: new THREE.Vector3(1, 1, 1) },
      uSunW: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Vector3(1, 1, 1) }, uSkyC: { value: new THREE.Vector3(0.6, 0.6, 0.6) }, uGndC: { value: new THREE.Vector3(0.3, 0.3, 0.3) },
      scale: { value: 500 }, fogColor: { value: FOG_LIN }, fogDensity: FOG_U, ...FXU },
    extensions: { fragDepth: true },
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 ipos; attribute float alpha; attribute float size; attribute vec3 pcolor; attribute vec2 pf;
      uniform float fogDensity, scale, fxOn, fxK; varying vec3 vC; varying float vA; varying float vF; varying vec2 vP, vQ;${cfg.sun ? ' uniform vec3 uSunW; varying vec3 vSV, vUV3, vVD; varying float vL;' : ''}
      void main() {${cfg.sun ? ' vL = step(1.5, pcolor.r); vC = pow(pcolor - vec3(2.0 * vL, 0.0, 0.0), vec3(2.2));' : ' vC = pow(pcolor, vec3(2.2));'} vP = pf; vQ = position.xy + 0.5; vec4 mv = modelViewMatrix * vec4(ipos, 1.0); float d = -mv.z;${cfg.sun ? ' vSV = normalize((viewMatrix * vec4(uSunW, 0.0)).xyz); vUV3 = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); vVD = normalize(mv.xyz);' : ''}
        vF = 1.0 - exp(-fogDensity * fogDensity * d * d);
        // не больше экрана по высоте; клуб, внутри которого камера, плавно тает (иначе - стена дыма на весь экран и лишняя заливка)
        // большие клубы (дым обломков, столбы) - как при точках: не больше 400 пикселей (их вид настроен так), но клуб до 30 м - всегда в полный
        // размер (из таких - след: ужатые, они и рвали его на «бусины»); scale - пикселей на метр на 1 м (main.js resize, combat.fxScale)
        float cap = max(400.0 * d / (max(scale, 1.0) * (fxOn > 0.5 ? fxK : 1.0)), 30.0);
        float h = min(0.5 * min(size, cap), d / projectionMatrix[1][1]); vA = alpha * smoothstep(0.25, 0.8, d / max(min(size, cap), 0.01));
        mv.xy += position.xy * 2.0 * h;
        gl_Position = (d > 0.0 && vA > 0.0) ? projectionMatrix * mv : vec4(0.0, 0.0, -2.0, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    // pf.x - кадр (дробный: соседние кадры смешиваются), pf.y - номер клетки первого кадра варианта, со знаком - зеркало
    fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D map; uniform vec2 uGrid; uniform vec3 uLight, fogColor; varying vec3 vC; varying float vA; varying float vF; varying vec2 vP, vQ;${cfg.sun ? ' uniform vec3 uSunC, uSkyC, uGndC; varying vec3 vSV, vUV3, vVD; varying float vL;' : ''}
      ${SOFT_GLSL}
      vec2 cell(float i, vec2 q) { float c = mod(i, uGrid.x), r = floor(i / uGrid.x); return (vec2(c, uGrid.y - 1.0 - r) + q) / uGrid; }
      void main() {
        #include <logdepthbuf_fragment>
        vec2 q = vQ; if (vP.y < 0.0) q.x = 1.0 - q.x;
        q = clamp(q, 0.004, 0.996); // не заходить в соседнюю клетку
        float b = abs(vP.y) - 1.0, f0 = floor(vP.x), k = vP.x - f0;
        vec4 t = mix(texture2D(map, cell(b + f0, q)), texture2D(map, cell(b + min(f0 + 1.0, ${F - 1}.0), q)), k);
        float a = vA * t.a * fxSoft(8.0); if (a < 0.004) discard;
        vec3 c = pow(t.rgb, vec3(${cfg.sun ? `mix(${(cfg.con || 2.2).toFixed(2)}, 1.3, vL)` : (cfg.con || 2.2).toFixed(2)})) * vC;
        vec3 li = uLight${cfg.shade ? ` * mix(vec3(${cfg.shade.map((v) => v.toFixed(2)).join(', ')}), vec3(1.0), smoothstep(0.2, 0.8, vQ.y))` : ''};${cfg.sun ? `
        vec2 w = (vQ * 2.0 - 1.0) * 1.35; vec3 n = normalize(vec3(w * 0.45, 1.0)); // нормаль - пологая (полный шар: каждый клуб - отдельная бусина, струя распадалась)
        float ls = dot(n, vSV) * 0.5 + 0.5, up = dot(n, vUV3) * 0.5 + 0.5, ph = pow(max(dot(normalize(vVD), vSV), 0.0), 6.0) * (1.0 - t.a * 0.6);
        li = mix(li, uSunC * (0.6 * ls * ls + 0.04 + 0.4 * ph) + mix(uGndC, uSkyC, up) * 0.5, vL);` : ''}
        c *= li;
        gl_FragColor = vec4(mix(c, fogColor, vF), a);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  const done = (t) => { mat.uniforms.map.value = t; st.ready = true; if (cfg.onTex) cfg.onTex(t); };
  if (web) {
    const png = () => new THREE.TextureLoader().load(cfg.url, (t) => { t.encoding = THREE.LinearEncoding; done(t); });
    if (cfg.ktx && ktxOn()) ktxLoadUrl(cfg.ktx).then(done).catch(png); else png();
  }
  const points = new THREE.Mesh(geo, mat); points.frustumCulled = false; scene.add(points);
  let head = 0, emitted = false, wasLive = false;
  const A = geo.attributes, range = (attr, lo, n, k) => { attr.updateRange.offset = lo * k; attr.updateRange.count = n * k; attr.needsUpdate = true; };
  // возраст (доля жизни) → время съёмки → дробный кадр; t0 - с какого места листа начинать (у течи - с прядей)
  const frameAt = (u) => { const t = u * T1; let k = 0; while (k < F - 2 && TM[k + 1] <= t) k++; return Math.min(F - 1, k + (t - TM[k]) / (TM[k + 1] - TM[k])); };
  return {
    mat, points, get ready() { return st.ready; },
    // как makeParticles.emit; st - с какого места клуба (0…1: 0 - свежий, 0,5 - уже рваный); ex - прибавка размера, набираемая за ≈ et с
    // (след ракеты: из факела клуб выходит узким и раздаётся; sqrtGrow), ag - клуб уже прожил ag с (ракета прошла эту точку раньше)
    emit(x, y, z, vx, vy, vz, r, g, b, a, s, gr, l, dr, gv, start = 0, ex = 0, et = 0.3, ag = 0, fi = FI) { // fi - за сколько секунд проявляется
      const i = head = (head + 1) % N, i3 = i * 3, v = Math.floor(Math.random() * cfg.variants);
      pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z; vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;
      // клуб занимает меньше клетки, чем мягкое пятно своей точки, - размер × K: видимый - как был (иначе след издали - цепочка «бусин»)
      col[i3] = r; col[i3 + 1] = g; col[i3 + 2] = b; a0[i] = alp[i] = a; s0[i] = siz[i] = s * K; grow[i] = gr * K; max[i] = l; life[i] = Math.max(0.01, l - ag); xs[i] = ex * K; xt[i] = et; xf[i] = fi; drag[i] = dr; grav[i] = gv; t0[i] = start;
      pf[i * 2] = frameAt(start); pf[i * 2 + 1] = (v * F + 1) * (Math.random() < 0.5 ? -1 : 1);
      emitted = true;
    },
    update(dt, light) {
      if (light) mat.uniforms.uLight.value.copy(light);
      let lo = N, hi = -1;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { if (alp[i] !== 0) { alp[i] = 0; if (i < lo) lo = i; hi = i; } continue; }
        const i3 = i * 3;
        life[i] -= dt;
        pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
        const k = Math.max(0, 1 - drag[i] * dt); vel[i3] *= k; vel[i3 + 1] = vel[i3 + 1] * k + grav[i] * dt; vel[i3 + 2] *= k;
        if (SQ) { const ag = max[i] - life[i]; siz[i] = s0[i] + grow[i] * Math.sqrt(ag) + (xs[i] ? xs[i] * (1 - Math.exp(-ag / xt[i])) : 0); } else siz[i] += grow[i] * dt;
        const u = Math.max(0, life[i] / max[i]), age = 1 - u, e = Math.min(1, u * 4);
        alp[i] = a0[i] * e * e * (3 - 2 * e) * (xf[i] ? Math.min(1, (max[i] - life[i]) / xf[i]) : 1); // клуб тает сам (кадры листа) - общая прозрачность уходит только в последней четверти жизни, по S-кривой
        pf[i * 2] = frameAt(t0[i] + (1 - t0[i]) * age);
        if (i < lo) lo = i; hi = i;
      }
      if (hi < 0) { if (wasLive) { geo.instanceCount = 0; wasLive = false; } return; }
      const n = hi - lo + 1;
      range(A.ipos, lo, n, 3); range(A.alpha, lo, n, 1); range(A.size, lo, n, 1); range(A.pf, lo, n, 2);
      if (emitted) { range(A.pcolor, lo, n, 3); emitted = false; }
      geo.instanceCount = hi + 1; wasLive = true; // ниже lo - погасшие (альфа 0 - шейдер их отбрасывает)
    },
    lights(dir, sun, sky, gnd) { const u = mat.uniforms; u.uSunW.value.copy(dir); u.uSunC.value.set(sun.r ?? sun.x, sun.g ?? sun.y, sun.b ?? sun.z); u.uSkyC.value.set(sky.r ?? sky.x, sky.g ?? sky.y, sky.b ?? sky.z); u.uGndC.value.set(gnd.r ?? gnd.x, gnd.g ?? gnd.y, gnd.b ?? gnd.z); },
    clear() { life.fill(0); },
    dispose() { scene.remove(points); geo.dispose(); mat.dispose(); },
  };
}
