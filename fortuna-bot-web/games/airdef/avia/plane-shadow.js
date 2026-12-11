// «Авиа бой»: тени своего самолёта (Mark 2026-12-11: «здесь и тени, и взаимодействие с окружением» - снимки War Thunder Mobile).
// Одна маленькая карта теней вокруг самолёта (или ракеты в «Бинокле»): крыло, киль и подвеска затеняют сам самолёт, а на землю ложится его настоящий
// силуэт - сетка по рельефу, которая смотрит в ту же карту (точка земли и самолёт - на одном луче солнца). С высотой край размывается (солнце - диск 0,5°)
// и тень тает. Остальная сцена (земля, лес, дома, аэродром) - со своими тенями, карта их не касается. size - сторона карты, 0 - без теней; ?psh=0 - выкл.
/* global THREE */
const N = 14; // клеток сетки тени на земле
export function createPlaneShadow({ renderer, scene, AU, sun, ground, size = 2048 }) {
  if (!size) return null;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; // раз в кадр (needsUpdate): кадр рисуется в несколько проходов (stand.js drawLoFx)
  const sh = sun.shadow, cam = sh.camera; sun.castShadow = true; sh.mapSize.set(size, size); sh.bias = -0.0004; sh.normalBias = 0.025; sh.radius = 1.2; cam.near = 1; cam.far = 160;
  const g = new THREE.BufferGeometry(), M = N + 1, pos = new Float32Array(M * M * 3), idx = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * M + i; idx.push(a, a + M, a + 1, a + 1, a + M, a + M + 1); }
  g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const U = { tS: { value: null }, uM: { value: sh.matrix }, uR: { value: 0.002 }, uA: { value: 0 }, uCam: AU.uCam };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -60,
    stencilWrite: true, stencilRef: 8, stencilFuncMask: 8, stencilWriteMask: 0, stencilFunc: THREE.NotEqualStencilFunc, /* где уже лежит тень дома или дерева (бит 8, houses.js) - второй раз не темнеет */
    vertexShader: `uniform mat4 uM; uniform vec3 uCam; varying vec2 vS;
      void main() { vec4 s = uM * vec4(position, 1.0); vS = s.xy / s.w; vec3 p = position; float d = distance(uCam, p);
        p += (uCam - p) / max(d, 1.0) * min(0.04 + 0.009 * d, 6.0); /* к камере: сетка земли вдали упрощена - тень не тонет (как у домов) */
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `#include <packing>
      uniform sampler2D tS; uniform float uR, uA; varying vec2 vS;
      float o(vec2 q) { return step(unpackRGBAToDepth(texture2D(tS, q)), 0.9995); }
      void main() {
        float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832, k = 0.0; // поворот выборок по пикселю - край без полос
        for (int i = 0; i < 12; i++) { float f = float(i), r = sqrt((f + 0.5) / 12.0), t = f * 2.39996 + a; k += o(vS + vec2(cos(t), sin(t)) * r * uR); }
        vec2 e = min(vS, 1.0 - vS); k *= smoothstep(0.0, 0.02, min(e.x, e.y)) / 12.0; if (k < 0.004) discard;
        gl_FragColor = vec4(0.035, 0.04, 0.055, k * uA);
      }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 0.35; mesh.visible = false; mesh.userData.fx = mesh.userData.fullRes = true; scene.add(mesh); // в полном разрешении, не в проходе эффектов; 0,35 - после декалей полосы (0), до дыма (0,46): тень на земле не ложится поверх дыма
  // что бросает и принимает тень: освещённые непрозрачные части; подвеска вешается и снимается по ходу боя - переразметка раз в 0,5 с
  const mark = (root) => root.traverse((o) => { if (!o.isMesh || o.userData.fx || o.userData.glass) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!m || !(m.isMeshStandardMaterial || m.isMeshPhongMaterial || m.isMeshLambertMaterial) || m.transparent) return; o.castShadow = o.receiveShadow = true; });
  const C = new THREE.Vector3(), box = new THREE.Box3(), bb = new THREE.Box3(), S = new THREE.Vector3(); let mt = 1, root0 = null, half = 12;
  const radius = (root) => { box.makeEmpty(); root.updateMatrixWorld(true); root.traverse((o) => { if (o.isMesh && !o.userData.fx && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); box.union(bb); } }); return box.isEmpty() ? 12 : box.getSize(S).length() * 0.5; };
  return {
    mesh,
    // root - модель в мире (самолёт или ракета в «Бинокле»), at - её место, own - самолёт (ракета тень на землю не бросает: мала)
    update(dt, root, at, own = true) {
      if (!root || !root.visible) { mesh.visible = false; return; }
      mt += dt; if (root !== root0 || mt > 0.5) { mt = 0; mark(root); if (root !== root0) { half = Math.max(1.5, Math.min(40, radius(root) * 1.04)); root0 = root; cam.left = cam.bottom = -half; cam.right = cam.top = half; cam.updateProjectionMatrix(); } }
      const L = AU.uSun.value; C.copy(at); sun.position.copy(C).addScaledVector(L, 80); sun.target.position.copy(C); sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true;
      const vis = own ? Math.min(1, Math.max(0, (L.y - 0.04) / 0.12)) * (1 - 0.9 * AU.uOvc.value) : 0; let t = 0;
      if (vis > 0.02) { let x = C.x, z = C.z; for (let i = 0; i < 4; i++) { t = Math.max(0, C.y - ground(x, z)) / L.y; x = C.x - L.x * t; z = C.z - L.z * t; } }
      const k = vis * (1 - Math.min(1, Math.max(0, (t - 350) / 450))); mesh.visible = k > 0.02 && !!sh.map; if (!mesh.visible) return;
      const cx = C.x - L.x * t, cz = C.z - L.z * t, hl = Math.hypot(L.x, L.z) || 1, ax = L.x / hl, az = L.z / hl, A = half * Math.min(8, 1 / L.y), B = half;
      for (let j = 0, n = 0; j < M; j++) for (let i = 0; i < M; i++, n += 3) { const u = (i / N * 2 - 1) * A, v = (j / N * 2 - 1) * B, x = cx + ax * u - az * v, z = cz + az * u + ax * v; pos[n] = x; pos[n + 1] = ground(x, z) + 0.03; pos[n + 2] = z; }
      g.attributes.position.needsUpdate = true; U.tS.value = sh.map.texture; U.uR.value = Math.max(1.5 / size, (0.02 + t * 0.0047) / (2 * half)); U.uA.value = 0.62 * k;
    },
  };
}
