// «Авиа бой»: атмосфера одной моделью для неба, света и дали (вместо плоского тумана).
// Однократное рассеяние в плоской атмосфере: молекулы (рэлеевское - синь неба, покраснение солнца у горизонта, высота однородной
// атмосферы 8 км) и дымка (ми - белёсый ореол вокруг солнца, плотная у земли, 1,2 км). Оптическая толщина по лучу - аналитически
// (экспонента по высоте), длина пути у горизонта - формулой воздушной массы Кастена-Янга. Цвет солнца и рассеянный свет неба для
// освещения считаются на процессоре теми же формулами (setAtmo) - земля, вода, самолёты освещены тем же небом, что видно.
// Шейдерам: ATMO_GLSL - skyRad(dir, h) (небо), atmoApply(color, P, cam) (даль), uSunL (свет солнца), uAmb (свет неба).
/* global THREE */

const BR = [5.8e-6, 13.5e-6, 33.1e-6], HR = 8000, HM = 1200; // рэлеевское рассеяние на уровне моря, 1/м (R, G, B); высоты однородной атмосферы

// погоды-освещение: высота солнца (°), направление (° от севера по часовой), дымка (1/м у земли), яркость солнца, усиление неба (π - согласовано
// с освещением земли без деления на π: иначе небо ярче земли втрое и даль заливает склоны), плотность дали, свет неба, экспозиция
export const ATMO_PRESETS = {
  clear: { name: 'Ясно', elev: 48, az: 150, mie: 9e-6, sunI: 2.9, skyK: 3.14, aerK: 1.3, ambK: 1.0, exp: 1.25, g: 0.76 },
  sunset: { name: 'Закат', elev: 2.5, az: 255, mie: 22e-6, sunI: 3.4, skyK: 3.14, aerK: 1.5, ambK: 1.1, exp: 1.8, g: 0.82 },
  // гроза: сплошной слой облаков (ovc - доля закрытого солнца под ним, deck - высота нижней кромки слоя, м), густая дымка, серый свет неба
  storm: { name: 'Гроза', elev: 38, az: 200, mie: 30e-6, sunI: 2.9, skyK: 3.14, aerK: 1.05, ambK: 0.6, exp: 1.1, g: 0.7, ovc: 0.97, deck: 1500, deckK: 0.42, tint: [0.82, 0.92, 1.12] }, // Mark: гроза - почти ночь, но всё нужное видно (холодный сине-серый)
};

export function atmoUniforms() {
  return { uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunL: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3(0.3, 0.4, 0.5) },
    uBR: { value: new THREE.Vector3(...BR) }, uBM: { value: 9e-6 }, uSunAM: { value: 1 }, uOzAM: { value: 1 }, uSkyZ: { value: new THREE.Vector3() }, uSkyH: { value: new THREE.Vector3() }, uSkyS: { value: new THREE.Vector3() }, uSunI: { value: 3 }, uSkyK: { value: 9 }, uAerK: { value: 4 }, uMieG: { value: 0.76 },
    uOvc: { value: 0 }, uDeck: { value: 1e5 }, uOvcC: { value: new THREE.Vector3(0.3, 0.3, 0.32) }, uFlash: { value: 0 } }; // сплошная облачность (гроза), нижняя кромка, цвет её низа; вспышка молнии (0…1)
}

// воздушная масса (Кастен-Янг): относительная длина пути через атмосферу по высоте над горизонтом sinE
const airmass = (s) => { const e = Math.asin(Math.max(-1, Math.min(1, s))) * 180 / Math.PI; return 1 / (Math.max(s, 0) + 0.50572 * Math.pow(Math.max(e, 0) + 6.07995, -1.6364)); };

// пресет → значения: направление солнца, его цвет у земли (прошедший через атмосферу), свет неба для освещения
export function setAtmo(U, p) {
  const el = p.elev * Math.PI / 180, az = p.az * Math.PI / 180;
  U.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
  const m = airmass(Math.sin(el)), tr = BR.map((b) => Math.exp(-(b * HR + p.mie * HM) * m)); U.uSunAM.value = m; U.uOzAM.value = 1 / (Math.max(Math.sin(el), 0) + 0.045); const oz = [0.025, 0.04, 0.0015].map((o) => Math.exp(-o * U.uOzAM.value)); tr.forEach((t, i) => { tr[i] = t * oz[i]; });
  U.uSunL.value.set(...tr.map((t) => t * p.sunI));
  U.uBM.value = p.mie; U.uSunI.value = p.sunI; U.uSkyK.value = p.skyK; U.uAerK.value = p.aerK; U.uMieG.value = p.g;
  U.uOvc.value = 0; U.uDeck.value = p.deck || 1e5; // небо для света неба - без слоя (ниже: серый свет под ним)
  // свет неба на горизонтальную площадку: среднее яркости неба по полусфере (грубо - зенит и горизонт пополам), с тем же цветом солнца
  const zen = skyRadCPU([0, 1, 0], U), hor = skyRadCPU([Math.cos(az + Math.PI / 2), 0.08, Math.sin(az + Math.PI / 2)], U);
  U.uAmb.value.set(...zen.map((z, i) => (z * 0.6 + hor[i] * 0.4) * p.ambK));
  // небо для отражений в воде: зенит, горизонт от солнца и к солнцу (дешёвая замена skyRad в каждом пикселе воды)
  const sd = [Math.sin(az), 0.03, -Math.cos(az)];
  U.uSkyZ.value.set(...skyRadCPU([0, 1, 0], U)); U.uSkyS.value.set(...skyRadCPU(sd, U)); U.uSkyH.value.set(...skyRadCPU([-sd[0], 0.03, -sd[2]], U));
  // гроза: низ слоя - серый (свет неба сквозь толщу, чуть голубее), свет неба внизу - серый, отражения воды - низ слоя
  const ovc = p.ovc || 0; U.uOvc.value = ovc;
  if (ovc) {
    const am = U.uAmb.value, l = (am.x * 0.3 + am.y * 0.59 + am.z * 0.11); const dk = p.deckK || 0.8, tn = p.tint || [0.9, 0.97, 1.1]; U.uOvcC.value.set(l * tn[0] * dk, l * tn[1] * dk, l * tn[2] * dk); // низ слоя - тёмный, холоднее
    am.set(am.x + (l * 0.8 * tn[0] - am.x) * ovc, am.y + (l * 0.86 * tn[1] - am.y) * ovc, am.z + (l * 0.98 * tn[2] - am.z) * ovc);
    for (const v of [U.uSkyZ.value, U.uSkyS.value, U.uSkyH.value]) v.lerp(U.uOvcC.value, ovc * 0.9);
  }
}
// свет солнца у точки высоты h под слоем грозы: доля прошедшего (для материалов моделей на процессоре: самолёт)
export const deckSun = (U, h) => 1 - U.uOvc.value * Math.min(1, Math.max(0, (U.uDeck.value + 250 - h) / 400));

// то же, что skyRad в шейдере (для света неба на процессоре)
function skyRadCPU(d, U) {
  const s = U.uSun.value, c = d[0] * s.x + d[1] * s.y + d[2] * s.z, g = U.uMieG.value;
  const phR = 0.0596831 * (1 + c * c), phM = 0.0795775 * (1 - g * g) / Math.pow(1 + g * g - 2 * g * c, 1.5), m = airmass(Math.max(d[1], 0));
  const hs = 12000 * Math.min(1, Math.max(0, d[1] * 1.5)), oz = [0.025, 0.04, 0.0015], sl = BR.map((b, i) => U.uSunI.value * Math.exp(-(b * HR * Math.exp(-hs / HR) + U.uBM.value * HM * Math.exp(-hs / HM)) * U.uSunAM.value - oz[i] * U.uOzAM.value));
  return BR.map((b, i) => { const oR = HR * m, oM = HM * m, tau = b * oR + U.uBM.value * oM; return U.uSkyK.value * sl[i] * (b * phR * oR + U.uBM.value * phM * oM) / Math.max(tau, 1e-9) * (1 - Math.exp(-tau)); });
}

export const ATMO_GLSL = `
uniform vec3 uSun, uSunL, uAmb, uBR, uSkyZ, uSkyH, uSkyS, uOvcC; uniform float uBM, uSunI, uSkyK, uAerK, uMieG, uSunAM, uOzAM, uOvc, uDeck, uFlash;
// свет солнца на высоте hs (прошёл атмосферу над этой высотой): высоко - белее, на закате у земли - красный, вершины - в зареве
vec3 sunAt(float hs) { return uSunI * exp(-(uBR * 8000.0 * exp(-max(hs, 0.0) / 8000.0) + uBM * 1200.0 * exp(-max(hs, 0.0) / 1200.0)) * uSunAM - vec3(0.025, 0.04, 0.0015) * uOzAM)
  * (1.0 - uOvc * clamp((uDeck + 250.0 - hs) / 400.0, 0.0, 1.0)); } /* под слоем грозы солнце закрыто */
// озон (слой на ~25 км) поглощает оранжево-зелёное: без него закатное небо жёлто-зелёное, с ним - синее вверху и оранжевое у солнца
float phR(float c) { return 0.0596831 * (1.0 + c * c); }
float phM(float c) { float g = uMieG, g2 = g * g; return 0.0795775 * (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }
float airmass(float s) { float e = degrees(asin(clamp(s, -1.0, 1.0))); return 1.0 / (max(s, 0.0) + 0.50572 * pow(max(e, 0.0) + 6.07995, -1.6364)); }
// оптическая толщина отрезка от высоты h0 до h1 длиной d при высоте однородной атмосферы H (на единицу коэффициента)
float od(float h0, float h1, float d, float H) { float a = exp(-max(h0, 0.0) / H), b = exp(-max(h1, 0.0) / H), dh = h1 - h0; return abs(dh) < 2.0 ? d * a : d * (a - b) * H / dh; }
// рассеянный свет: доля солнечного света, рассеянная к глазу на отрезке с толщинами oR, oM (молекулы, дымка)
vec3 inscat(float c, float oR, float oM, float K, float hs, out vec3 T) {
  vec3 tau = uBR * oR + uBM * oM; T = exp(-tau);
  return K * sunAt(hs) * (uBR * phR(c) * oR + uBM * phM(c) * oM) / max(tau, vec3(1e-9)) * (1.0 - T);
}
// небо в направлении d с высоты h; ниже горизонта - как у горизонта (дальняя земля уходит в него же)
vec3 skyRad(vec3 d, float h) {
  bool deckA = uOvc > 0.5 && h > uDeck, deckB = deckA && d.y < 0.0; float dy0 = d.y; if (deckA) d.y = max(d.y, 0.02); /* над слоем грозы ниже горизонта - верх слоя с дымкой до горизонта, не тёмная земля (Mark 2026-12-01: «чёрные полоски»; конец функции) */
  float m = airmass(max(d.y, 0.0)), c = dot(d, uSun); vec3 T;
  vec3 L = inscat(c, 8000.0 * exp(-h / 8000.0) * m, 1200.0 * exp(-h / 1200.0) * m, uSkyK, min(h, 1200.0) + 12000.0 * clamp(d.y * 1.5, 0.0, 1.0), T); // рассеяние вверх - выше, где солнце ещё не покраснело
  L += uAmb * 0.04 * (1.0 - T); // многократное рассеяние - чуть света неба
  /* под слоем грозы небо - его низ (сам слой рисует weather.js, здесь - чтобы даль и горизонт были серыми); вспышка молнии подсвечивает */
  float ov = uOvc * step(h, uDeck) * smoothstep(-0.03, 0.06, d.y);
  vec3 R = mix(L, uOvcC, ov) + uOvcC * uFlash * 2.5 * uOvc;
  if (deckB) { float D = (h - uDeck) / max(-dy0, 1e-4); vec3 T2 = exp(-(uBR * od(h, uDeck, D, 8000.0) + uBM * od(h, uDeck, D, 1200.0)) * uAerK);
    vec3 top = (sunAt(uDeck + 900.0) * 0.255 + uAmb * 0.55) * 0.65 * vec3(0.92, 0.94, 1.0); R = top * T2 + R * (1.0 - T2); } /* как верх слоя вдали (weather.js): цвет туч сквозь дымку того же пути */
  return R;
}
// то же по вершинам (даль и цвет неба меняются плавно - в пикселе остаётся одно смешивание col * T + L): T - пропускание, L - рассеянный свет
void atmoVert(vec3 P, vec3 cam, out vec3 T, out vec3 L) {
  vec3 v = P - cam; float d = length(v); vec3 dir = v / max(d, 1e-3);
  T = exp(-(uBR * od(cam.y, P.y, d, 8000.0) + uBM * od(cam.y, P.y, d, 1200.0)) * uAerK);
  L = skyRad(normalize(vec3(dir.x, max(dir.y, 0.02), dir.z)), cam.y) * (1.0 - T);
}
// даль: цвет точки P (м) из камеры cam - ослабление по пути, а рассеянный свет - небо в том же направлении (не ниже горизонта) в доле (1 - T):
// у горизонта дальняя земля сходится ровно с небом (без шва), вблизи дымки почти нет
vec3 atmoApply(vec3 col, vec3 P, vec3 cam) {
  vec3 v = P - cam; float d = length(v); vec3 dir = v / max(d, 1e-3);
  vec3 T = exp(-(uBR * od(cam.y, P.y, d, 8000.0) + uBM * od(cam.y, P.y, d, 1200.0)) * uAerK);
  vec3 sk = skyRad(normalize(vec3(dir.x, max(dir.y, 0.02), dir.z)), cam.y);
  return col * T + sk * (1.0 - T);
}
`;
