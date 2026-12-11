// «Авиа бой»: окно прицельного контейнера «ТВ» (Mark 2026-12-06: «а не лучше сделать через ТВ и в авиа боях?»; рамка - как в «Вылете»: янтарная, без скругления) - картинка как в «Вылете» основной игры
// (air.js renderPod / drawPod): серое изображение с автоуровнями по уменьшенной копии кадра, лёгкое зерно, перекрестие, увеличение по тапу (или колесом).
// Логика контейнера (цель, захват, «закрыта корпусом / рельефом») - combat.js pod; окно открыто, пока выбрано управляемое ударное (pod.show).
// createPodView({ renderer, scene, hide }) → { update(pod, craft, name), render(pod) }; hide() → вернуть видимость (свой самолёт на время кадра окна скрыт)
/* global THREE */
import { tr } from '../i18n.js?v=20261209d';
import { ico } from '../icons.js?v=20261209d';

export const POD_ZOOMS = [24, 10, 4, 1.6];
const TOUCH = new URLSearchParams(location.search).get('touch') === '1' || matchMedia('(pointer: coarse)').matches; // ?touch=1 - как телефон (как avia-ui.js IS_TOUCH: кнопки и окно - одной раскладки)
const CSS = `#podBox{position:fixed;z-index:12;display:none;right:max(14px,var(--sa-r,0px));top:calc(var(--top,10px) + 46px);width:min(30vw,380px);aspect-ratio:4/3;pointer-events:auto;border:1.5px solid rgba(232,176,74,.55);border-radius:0;overflow:hidden;cursor:crosshair;touch-action:none;box-sizing:border-box}
body.coarse #podBox{width:min(27vw,230px);top:calc(var(--top,10px) + 44px)}
#podBox .x{position:absolute;left:50%;top:50%;width:46px;height:46px;transform:translate(-50%,-50%);border:1.5px solid rgba(255,255,255,.85)}
#podBox .x::before,#podBox .x::after{content:"";position:absolute;background:rgba(255,255,255,.85)}
#podBox .x::before{left:50%;top:-14px;bottom:-14px;width:1.5px;transform:translateX(-50%)}
#podBox .x::after{top:50%;left:-14px;right:-14px;height:1.5px;transform:translateY(-50%)}
#podBox.locked .x{border-color:#fde047}#podBox.locked .x::before,#podBox.locked .x::after{background:#fde047}
#podBox .info{position:absolute;left:5px;top:3px;font:600 11px ui-monospace,Menlo,monospace;color:#fff;text-shadow:0 0 3px #000;white-space:pre}
#podBox .info2{position:absolute;left:5px;bottom:3px;right:5px;font:600 11px ui-monospace,Menlo,monospace;color:#fde047;text-shadow:0 0 3px #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#podBox .zoom{position:absolute;right:4px;top:3px;font:700 12px ui-monospace,Menlo,monospace;color:#fff;padding:2px 6px;border:1px solid rgba(255,255,255,.5);border-radius:5px}
#podBox .mask{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.75);font-weight:800;color:#fca5a5;text-align:center;padding:0 8px}
body.coarse #podBox .info,body.coarse #podBox .info2{font-size:9.5px}body.coarse #podBox .zoom{font-size:10.5px;padding:1px 4px}body.coarse #podBox .x{width:34px;height:34px}
body.endOn #podBox{display:none!important}
#podBox .min{position:absolute;right:3px;bottom:3px;width:22px;height:22px;display:flex;align-items:center;justify-content:center;border:1px solid rgba(232,176,74,.7);background:rgba(0,0,0,.45);color:#f3c96f;cursor:pointer}
#podBox .min .ic{width:14px;height:14px}#podBox .info2{right:30px}#podBox .info2.go{color:#86efac}
#podBtn{position:fixed;z-index:12;display:none;width:36px;height:36px;padding:0;border:1.5px solid rgba(232,176,74,.8);background:rgba(232,176,74,.2);color:#f3c96f;cursor:pointer;align-items:center;justify-content:center}
#podBtn .ic{width:22px;height:22px}body.endOn #podBtn{display:none!important}
body.coarse #podBox{width:min(24vw,210px)}`;

export function createPodView({ renderer, scene, hide = () => () => {}, click = () => {} }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const box = document.createElement('div'); box.id = 'podBox';
  box.innerHTML = `<div class="x"></div><div class="info"></div><div class="info2"></div><div class="zoom">×1</div><div class="mask">${tr('Цель закрыта корпусом')}</div><div class="min" role="button" aria-label="${tr('ТВ')}">${ico('close')}</div>`;
  document.body.appendChild(box);
  // Mark 2026-12-06: окно «ТВ» закрывается и открывается (кнопка в углу окна, значок на месте окна, клавиша T); выбор держится весь бой.
  // На телефоне окно - левее верхних кнопок (карта, звук, пауза), над колонками кнопок: не перекрывает управление
  const btn = document.createElement('button'); btn.id = 'podBtn'; btn.setAttribute('aria-label', tr('ТВ')); btn.innerHTML = ico('target'); document.body.appendChild(btn);
  let hidden = false; const setHidden = (v) => { hidden = v; shown = null; click(); };
  box.querySelector('.min').addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); setHidden(true); });
  btn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); setHidden(false); });
  addEventListener('keydown', (e) => { if (e.code !== 'KeyT' || !P || !P.show || e.repeat) return; const a = document.activeElement; if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return; /* набор текста («Сообщить об ошибке») */ setHidden(!hidden); });
  const place = () => { /* на телефоне - вплотную слева от верхних кнопок; на ПК - как было (CSS) */
    const mb = document.getElementById('mapBtn'), r = mb && mb.getBoundingClientRect(); if (!TOUCH || !r || !r.width) { box.style.right = box.style.top = btn.style.right = btn.style.top = ''; btn.style.right = 'max(14px,var(--sa-r,0px))'; btn.style.top = 'calc(var(--top,10px) + 46px)'; return; }
    let L = r.left; const tb = document.getElementById('tabBtn'), q = tb && tb.getBoundingClientRect(); if (q && q.width && Math.abs(q.top - r.top) < 4) L = Math.min(L, q.left); /* «Игроки» в том же ряду (окно скрыто) - значок левее него */
    const R = Math.round(innerWidth - L + 8) + 'px', T = Math.round(r.top) + 'px'; box.style.right = R; box.style.top = T; btn.style.right = R; btn.style.top = T; };
  addEventListener('resize', () => { if (shown) place(); });
  const $ = (c) => box.querySelector(c), infoEl = $('.info'), info2El = $('.info2'), zoomEl = $('.zoom'), maskEl = $('.mask');
  let P = null; // pod из combat.js
  box.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); if (P) { P.zi = (P.zi + 1) % POD_ZOOMS.length; click(); } });
  box.addEventListener('wheel', (e) => { e.preventDefault(); if (P) P.zi = Math.max(0, Math.min(POD_ZOOMS.length - 1, P.zi + (e.deltaY > 0 ? -1 : 1))); }, { passive: false });

  // ── картинка: сцена в свою текстуру, замер уровней (4 × 4 участка по уменьшенной копии), вывод серым (как air.js) ──
  const cam = new THREE.PerspectiveCamera(10, 4 / 3, 5, 60000); cam.layers.enable(1); /* и эффекты: дым, огонь, взрывы */
  const MIP = renderer.capabilities.isWebGL2, HF = MIP && !!(renderer.extensions && renderer.extensions.has('EXT_color_buffer_float'));
  const rt = new THREE.WebGLRenderTarget(1, 1, { minFilter: MIP ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: MIP, stencilBuffer: true }); /* трафарет: кольца земли (terrain.js) пишут в него свой бит */
  rt.texture.encoding = THREE.sRGBEncoding;
  const stT = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, type: HF ? THREE.HalfFloatType : THREE.UnsignedByteType }));
  let si = 0, sk = 1, sT = 0, n = 0;
  const QC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const quad = (mat) => { const S = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); q.frustumCulled = false; S.add(q); return S; };
  const statMat = new THREE.ShaderMaterial({ uniforms: { map: { value: rt.texture }, prev: { value: null }, lod: { value: 0 }, k: { value: 1 } }, vertexShader: VS, depthTest: false, depthWrite: false, extensions: { shaderTextureLOD: true },
    fragmentShader: `uniform sampler2D map, prev; uniform float lod, k; varying vec2 vUv;
      float Y(float x, float y) { return dot(texture2DLodEXT(map, vec2(x, y), lod).rgb, vec3(0.2126, 0.7152, 0.0722)); }
      void main() {
        float lo = 1.0, hi = 0.0, c = 0.0;
        for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { float y = Y((float(i) + 0.5) / 4.0, (float(j) + 0.5) / 4.0); lo = min(lo, y); hi = max(hi, y); if (i > 0 && i < 3 && j > 0 && j < 3) c += y * 0.25; }
        gl_FragColor = vec4(mix(texture2D(prev, vec2(0.5)).rgb, vec3(c, lo, hi), k), 1.0);
      }` });
  const statS = quad(statMat);
  const outMat = new THREE.ShaderMaterial({ uniforms: { map: { value: rt.texture }, st: { value: stT[0].texture }, lodL: { value: 0 }, t: { value: 0 } }, vertexShader: VS, depthTest: false, depthWrite: false,
    defines: { MIP: MIP ? 1 : 0 }, extensions: { shaderTextureLOD: MIP },
    fragmentShader: `uniform sampler2D map, st; uniform float lodL, t; varying vec2 vUv;
      float Y(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
      void main() {
      #if MIP
        vec3 s = texture2D(st, vec2(0.5)).rgb; float l = Y(texture2DLodEXT(map, vUv, lodL).rgb);
      #else
        vec3 s = vec3(0.5, 0.2, 0.8); float l = 0.5;
      #endif
        float b = s.g * 0.6, g = clamp(sqrt(0.5 / max(s.r - b, 0.03) * 0.5 / max(l - b, 0.03)), 0.8, 4.0);
        float y = (Y(texture2D(map, vUv).rgb) - b) * g;
        y += (fract(sin(dot(gl_FragCoord.xy + t, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.006 * g;
        y = y < 0.6 ? y : 1.0 - 0.4 * exp((0.6 - y) / 0.4);
        y = y > 0.1 ? y : 0.1 * exp((y - 0.1) / 0.1);
        gl_FragColor = vec4(vec3(clamp(y, 0.0, 1.0)), 1.0);
      }` });
  const outS = quad(outMat), LA = new THREE.Vector3();

  // подписи окна (10 раз в секунду - из combat hud не нужно: окно своё); craft - свой самолёт, name - ТВ / ИК
  let shown = false, btnOn = false, lastI = '', lastI2 = '', lastZ = '', lastGo = false;
  function update(pod) {
    P = pod; const want = !!pod && pod.show, on = want && !hidden; if (on !== shown) { shown = on; box.style.display = on ? 'block' : 'none'; document.body.classList.toggle('podOn', on); n = 0; if (on) place(); } /* podOn - панель урока не наезжает на окно (training.js) */
    const b = want && hidden; if (b !== btnOn) { btnOn = b; btn.style.display = b ? 'flex' : 'none'; if (b) place(); } if (!on) return;
    box.classList.toggle('locked', !!pod.lock);
    const z = `×${Math.round(POD_ZOOMS[0] / POD_ZOOMS[pod.zi] * 10) / 10}`; if (z !== lastZ) { lastZ = z; zoomEl.textContent = z; }
    maskEl.style.display = pod.masked && !pod.lock ? 'flex' : 'none';
    const d = pod.tgt ? pod.pos.distanceTo(pod.lock || pod.tgt.pos) : 0, km = (d / 1000).toFixed(1);
    const i1 = `${tr('ТВ')}  ${pod.lock ? tr('Захват {0} км', [km]) : pod.tgt ? tr('поиск {0} км', [km]) : tr('обзор')}\n${pod.tgt ? pod.tgt.name : ''}`;
    if (i1 !== lastI) { lastI = i1; infoEl.textContent = i1; }
    // зона пуска с этой высоты и скорости (combat.js pod.zone - avia/ranges.js): вне неё - «далеко»/«близко» вместо «ЗАХВАТ»; в ней - зелёным
    const zf = pod.tgt && pod.zone === 'far' ? tr('далеко - ближе {0} км', [Math.max(1, Math.floor(pod.R / 1000))]) : pod.tgt && pod.zone === 'near' ? tr('слишком близко') : '';
    const i2 = (pod.lock || pod.coord) && zf ? zf : pod.lock ? tr('ТВ: ЗАХВАТ') : pod.why || zf || (pod.tgt ? tr('захват…') : tr('ТВ: нет цели впереди')); /* только состояние, без пояснений (Mark 2026-12-06) */
    if (i2 !== lastI2) { lastI2 = i2; info2El.textContent = i2; }
    const go = !!pod.tgt && pod.zone === 'ok' && (pod.lock || pod.coord); if (go !== lastGo) { lastGo = go; info2El.classList.toggle('go', go); }
  }
  // кадр окна: поверх основного кадра, в прямоугольник #podBox
  function render(pod) {
    if (!shown || !pod || !pod.show) return;
    const r = box.getBoundingClientRect(); if (r.width < 4) return;
    const iar = renderer.info.autoReset; renderer.info.autoReset = false; /* счётчики кадра (HUD, __stand.info) - основной кадр + окно, а не одно окно */
    const pr = renderer.getPixelRatio() * (TOUCH ? 0.9 : 1), pw = Math.max(1, Math.round(r.width * pr)), ph = Math.max(1, Math.round(r.height * pr));
    if (rt.width !== pw || rt.height !== ph) { rt.setSize(pw, ph); n = 0; }
    if (n === 0) sk = 1;
    if (!TOUCH || (n++ & 1) === 0) { /* телефон: картинка окна - через кадр (настоящие ТВ-каналы и так 25-30 к/с), на экран - каждый кадр */
      if (!TOUCH) n++;
      cam.fov = POD_ZOOMS[pod.zi]; cam.aspect = r.width / Math.max(1, r.height); cam.updateProjectionMatrix();
      cam.position.copy(pod.pos); cam.up.set(0, 1, 0); cam.lookAt(LA.copy(pod.pos).add(pod.dir)); cam.updateMatrixWorld();
      const back = hide(), au = renderer.shadowMap.autoUpdate, ac = renderer.autoClear; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt); renderer.autoClear = false; renderer.state.buffers.stencil.setMask(0xff); renderer.clear(); renderer.render(scene, cam); /* маска трафарета - до очистки: иначе стирается только бит последнего кольца земли */
      renderer.autoClear = ac; renderer.shadowMap.autoUpdate = au; back();
      const now = performance.now();
      if (MIP) {
        statMat.uniforms.lod.value = Math.max(0, Math.log2(Math.max(pw, ph) / 4)); outMat.uniforms.lodL.value = Math.max(0, Math.log2(Math.max(pw, ph) / 10));
        statMat.uniforms.k.value = sk < 1 ? Math.max(HF ? 0 : 0.2, 1 - Math.exp(-Math.min(0.2, (now - sT) / 1000) / 0.35)) : 1;
        statMat.uniforms.prev.value = stT[si].texture; si ^= 1;
        renderer.setRenderTarget(stT[si]); renderer.render(statS, QC); outMat.uniforms.st.value = stT[si].texture; sk = 0;
      }
      sT = now; outMat.uniforms.t.value = (now % 1000) * 0.37;
    }
    const VW = innerWidth, VH = innerHeight;
    renderer.setRenderTarget(null); renderer.setScissorTest(true); renderer.setScissor(r.left, VH - r.top - r.height, r.width, r.height); renderer.setViewport(r.left, VH - r.top - r.height, r.width, r.height);
    const ac = renderer.autoClear; renderer.autoClear = false; renderer.render(outS, QC); renderer.autoClear = ac;
    renderer.setScissorTest(false); renderer.setViewport(0, 0, VW, VH); renderer.info.autoReset = iar;
    renderer.info.render.frame++; /* three обновляет буферы геометрии раз на номер кадра: без этого следующий основной кадр считал их свежими и рисовал дым с опозданием на кадр - у ракеты на 300 м/с разрыв 2-5 м между огнём и дымом (Mark 2026-12-11) */
  }
  // прогрев шейдеров окна: кадр в свою цель - другие варианты шейдеров всех материалов; без прогрева первое открытие «ТВ» - заметный фриз
  // (Mark 2026-11-29 про основную игру). Зовёт stand.js один раз, когда сцена собрана
  function warm() {
    if (!renderer.compile) return; const keep = renderer.getRenderTarget();
    try { renderer.setRenderTarget(rt); renderer.compile(scene, cam); renderer.setRenderTarget(stT[0]); renderer.compile(statS, QC); renderer.setRenderTarget(null); renderer.compile(outS, QC); } catch (_) { /* без WebGL - нет */ } finally { renderer.setRenderTarget(keep); }
  }
  return { update, render, warm, el: box, cam, rt };
}
