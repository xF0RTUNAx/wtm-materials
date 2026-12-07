# «Северный рубеж» на реальной земле (tools/north/PLAN.md): данные карты для игры и сервера из скачанного (height.py, bdtopo.py, sites.py) -
# по образцу tools/river/bake.py:
#  - высоты: RGE ALTI 10 м; под водой - дно (уровень минус глубина по удалению от берега);
#  - вода: постоянные водоёмы BD TOPO на уровне земли (водохранилище Серр-Понсон, Дюранс, пруды), уровень - отметка RGE ALTI по самой воде (~150 м);
#  - площадки целей (sites.json): рамка сцены + 40 м ровно на своей высоте, дальше плавно к земле (откос по перепаду, 120…450 м); РЛС - вершина срезана на 8 м;
#  - покров: зимой открытая земля - класс 6 «снег» (луг, поле, кустарник, застройка, болото, пологие осыпи), лес, крутые скалы и вода - как были.
# Вписывает это в мир world-serre: квадрат ±16,4 км - данные IGN, к краю (400 м) плавно к SRTM. Оригиналы мира - один раз в world-serre/orig/.
# Маска воды 10 м - world-serre/river_wm.png. Порядок: world.py → height.py, bdtopo.py → sites.py → bake.py → snow.py, houses.py, props.py.
#   /usr/bin/python3 tools/north/bake.py
import os, json, time, shutil, hashlib
import numpy as np
from scipy import ndimage
from rasterio import features
from rasterio.transform import Affine
from PIL import Image

D = os.path.dirname(os.path.abspath(__file__)); DATA = f'{D}/data'
WA = os.path.normpath(f'{D}/../../games/airdef/avia/world-serre')
t0 = time.time()
def log(s): print(f'{time.time() - t0:7.1f} с  {s}', flush=True)

J = json.load(open(f'{DATA}/height10.json')); N10, HALF, ST = J['n'], J['half'], J['step']
H10 = np.fromfile(f'{DATA}/height10.f32', np.float32).reshape(N10, N10)
log(f'высоты {N10}² по {ST:.0f} м, {H10.min():.1f}…{H10.max():.1f} м')
hy = json.load(open(f'{DATA}/surface_hydrographique.json'))['f']
shapes = []
for f in hy:
    p, g = f['p'], f['g']
    if p.get('persistance') != 'Permanent' or str(p.get('position_par_rapport_au_sol')) != '0' or not g or g['t'] != 'pg': continue
    for poly in g['c']: shapes.append(({'type': 'Polygon', 'coordinates': [[(x, -z) for x, z in r] for r in poly]}, 1))
TR = Affine(ST, 0, -HALF - ST / 2, 0, -ST, HALF + ST / 2)
WM = features.rasterize(shapes, out_shape=(N10, N10), transform=TR, fill=0, dtype='uint8').astype(bool)
log(f'вода: {len(shapes)} многоугольников, {WM.mean() * 100:.2f} % площади')
GX = -HALF + np.arange(N10) * ST
S = json.load(open(f'{DATA}/sites.json'))
# ── ГЭС: сцена site_dam_w (стена 800 м, гребень +66 м, вода +61 м) - на реальной плотине Серр-Понсон, повёрнута на −π/2: водохранилище - на восток,
# как в жизни; стена - по меридиану поперёк горловины озера в 300 м восточнее середины насыпи (насыпь идёт наискосок, сцена - кратно π/2).
# Отметка - от реального зеркала (777,3 м): ноль сцены 716,3 м. Реальная плотина - земляная, 130 м; у сцены перепад 66 м, поэтому нижний бьеф
# (запад) - рельеф зимней карты вокруг её ГЭС (data/damgrid.f32, снят с map-winter.js: русло, терраса ОРУ +13 м) на 716 м, к реальной долине -
# откос 220 м; перед стеной - вода (дно срезано); за концами стены - примыкания до гребня. Порядок: sites.py → bake.py (пишет w_dam в sites.json).
DWL, DX, DZ, DRY = 777.3, 5694.5, 3046.1, -np.pi / 2
if 'w_dam' in S:
    DB = DWL - 61; DCR = DB + 66
    DGJ = json.load(open(f'{DATA}/damgrid.json')); DGA = np.fromfile(f'{DATA}/damgrid.f32', np.float32).reshape(DGJ['nz'], DGJ['nx'])
    r0, r1 = int((DZ - 1300 + HALF) / ST), int((DZ + 1300 + HALF) / ST); c0, c1 = int((DX - 1300 + HALF) / ST), int((DX + 1300 + HALF) / ST)
    WX, WZ = np.meshgrid(GX[c0:c1] - DX, GX[r0:r1] - DZ)
    c_, s_ = np.cos(DRY), np.sin(DRY); LXd = WX * c_ - WZ * s_; LZd = WX * s_ + WZ * c_        # мировые → местные (обратный rotation.y)
    def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
    sub = H10[r0:r1, c0:c1]; wsub = WM[r0:r1, c0:c1]
    # нижний бьеф: рамка |x| ≤ 420, z −117…470 - рельеф зимней ГЭС, откос 220 м
    dout = np.hypot(np.maximum(0, np.abs(LXd) - 420), np.maximum(0, LZd - 470))
    kd = (1 - ss(0, 220, dout)) * (LZd >= -117)
    Td = DB + ndimage.map_coordinates(DGA, [(np.clip(LZd, -95, DGJ['Z1']) - DGJ['Z0']) / DGJ['S'], (np.clip(LXd, DGJ['X0'], DGJ['X1']) - DGJ['X0']) / DGJ['S']], order=1, mode='nearest')
    sub[:] = sub * (1 - kd) + Td * kd; wsub[kd > 0.3] = False
    # верхний бьеф: перед стеной (z −330…−117) дно на 8-18 м ниже зеркала, откос 150 м
    uout = np.hypot(np.maximum(0, np.abs(LXd) - 400), np.maximum(0, -330 - LZd))
    ku = (1 - ss(0, 150, uout)) * (LZd < -117)
    Tu = DWL - 8 - np.clip(-117 - LZd, 0, 200) * 0.05
    sub[:] = np.minimum(sub, sub * (1 - ku) + Tu * ku); wsub[(ku > 0) & (sub < DWL - 0.5)] = True
    # примыкания: за концами стены (|x| 380…900) - гребень +3 м полосой ±30 м, откосы 60 м
    ka = (1 - ss(30, 90, np.abs(LZd + 100))) * ss(360, 400, np.abs(LXd)) * (1 - ss(850, 900, np.abs(LXd)))
    sub[:] = np.maximum(sub, sub * (1 - ka) + (DCR + 3) * ka)
    S['w_dam'] = {**S['w_dam'], 'x': DX, 'z': DZ, 'h': round(DB, 2), 'sy': round(DB, 2), 'ry': DRY, 'w': 580, 'd': 800, 'rx': -110, 'rz': 0, 'dam': 1}
    json.dump(S, open(f'{DATA}/sites.json', 'w'), ensure_ascii=False, indent=1)
    log(f'ГЭС: сцена ({DX:.0f}, {DZ:.0f}) ry −π/2, ноль {DB:.1f} м, гребень {DCR:.1f} м')
core = ndimage.binary_erosion(WM, iterations=1); sg = 150 / ST / 2
num = ndimage.gaussian_filter(np.where(core, H10, 0).astype(np.float64), sg); den = ndimage.gaussian_filter(core.astype(np.float64), sg)
LV = np.where(den > 1e-4, num / np.maximum(den, 1e-9), np.nan).astype(np.float32)
LV = np.where(WM & np.isnan(LV), H10, LV); LV[~WM] = np.nan
# большое водохранилище - одно ровное зеркало (медиана по воде): сглаживание по 150 м давало ступеньки у мысов
lab, nl = ndimage.label(WM); sz = np.bincount(lab.ravel()); sz[0] = 0
for i in np.where(sz > 20000)[0]:
    m = lab == i; LV[m] = float(np.median(H10[m & core])); log(f'водоём {i}: {sz[i] * ST * ST / 1e6:.1f} км², зеркало {LV[m][0]:.1f} м')
dist = ndimage.distance_transform_edt(WM) * ST
BED = LV - np.minimum(25.0, 0.6 + dist * 0.06)               # у водохранилища глубже, чем у реки
H = H10.copy(); H[WM] = np.minimum(H10[WM], BED[WM])
near = ndimage.binary_dilation(WM, iterations=2) & ~WM
LVn = ndimage.grey_dilation(np.nan_to_num(LV, nan=-1e3), size=5); H[near] = np.maximum(H[near], LVn[near] + 0.3)
def pad(cx, cz, w, d, h, m=40, bl=120, grade=6.0):
    dx = np.maximum(0, np.abs(GX - cx) - w / 2 - m); dz = np.maximum(0, np.abs(GX - cz) - d / 2 - m)
    # ширина откоса - по перепаду (Mark 2026-12-08: «никаких видимых земляных ступеней»): склон к площадке не круче ~1:6 (в среднем ~10°),
    # но не шире 450 м - площадки на склоне (ГСМ 42 м, ж/д 29 м) раньше давали откос 120 м - видную земляную ступень
    blv = np.clip(np.abs(H - h) * grade, bl, 450.0) if grade else bl   # вершина РЛС - срез без подсыпки склонов
    k = np.clip(1 - np.hypot(dz[:, None], dx[None, :]) / blv, 0, 1); k = k * k * (3 - 2 * k); k[WM] = 0
    H[:] = H * (1 - k) + h * k
for key, o in S.items():
    if o.get('h') is None or o.get('dam'): continue           # ГЭС - своя площадка (выше)
    bl = 160 if o.get('peak') else 120
    pad(o['x'] + o.get('rx', 0), o['z'] + o.get('rz', 0), o['w'], o['d'], o['h'], bl=bl, grade=0 if o.get('peak') else 6.0)
    log(f'площадка {key}: ({o["x"]:.0f}, {o["z"]:.0f}) {o["h"]:.1f} м')

os.makedirs(f'{WA}/orig', exist_ok=True)
for f in ['height.bin', 'water.bin', 'cover.bin', 'world.json']:
    if not os.path.exists(f'{WA}/orig/{f}'): shutil.copy(f'{WA}/{f}', f'{WA}/orig/{f}')
WJ = json.load(open(f'{WA}/orig/world.json')); n, wh = WJ['n'], WJ['half']; ws = 2 * wh / (n - 1)
hb = np.fromfile(f'{WA}/orig/height.bin', np.uint8); hdr = hb[:hb.size - n * n * 2]; Hw = hb[hb.size - n * n * 2:].view('<u2').reshape(n, n).astype(np.float32) / 10 - 500
wb = np.fromfile(f'{WA}/orig/water.bin', np.uint8); wdr = wb[:wb.size - n * n * 2]; Ww = wb[wb.size - n * n * 2:].view('<u2').reshape(n, n).copy()
cb = np.fromfile(f'{WA}/orig/cover.bin', np.uint8); cdr = cb[:cb.size - n * n]; Cw = cb[cb.size - n * n:].reshape(n, n).copy()
g = -wh + np.arange(n) * ws; sel = np.where(np.abs(g) <= HALF)[0]; i0, i1 = sel[0], sel[-1] + 1
gx = (g[i0:i1] + HALF) / ST; YY, XX = np.meshgrid(gx, gx, indexing='ij')
Hs = ndimage.uniform_filter(H, 3); Hn = ndimage.map_coordinates(Hs, [YY, XX], order=1, mode='nearest').astype(np.float32)
e = np.minimum.outer(np.minimum(g[i0:i1] + HALF, HALF - g[i0:i1]), np.minimum(g[i0:i1] + HALF, HALF - g[i0:i1]))
k = np.clip(e / 400.0, 0, 1); k = k * k * (3 - 2 * k)
Hw[i0:i1, i0:i1] = Hw[i0:i1, i0:i1] * (1 - k) + Hn * k
WMn = ndimage.map_coordinates(WM.astype(np.float32), [YY, XX], order=0, mode='nearest') > 0.5
LVn = ndimage.map_coordinates(np.nan_to_num(LV, nan=-1e3), [YY, XX], order=0, mode='nearest')
inside = k > 0.5
sub = Ww[i0:i1, i0:i1]; sub[inside] = 0
lvok = WMn & inside & (LVn > -500)
sub[lvok] = np.clip(np.round((LVn[lvok] + 500) * 10), 1, 65535).astype(np.uint16)
Hsub = Hw[i0:i1, i0:i1]; Hsub[lvok] = np.minimum(Hsub[lvok], LVn[lvok] - 0.6)
csub = Cw[i0:i1, i0:i1]; csub[inside & (csub <= 1) & ~lvok] = 3; csub[lvok] = 1
# зима: открытая земля - снег (класс 6); пологие осыпи - тоже, крутые скалы (уклон > 37°) - камень
SLW = np.hypot(*np.gradient(Hw, ws))
Cw[np.isin(Cw, [2, 3, 7, 9, 10, 11]) | ((Cw == 5) & (SLW < 0.75))] = 6
FOR = (Cw == 4).mean(); Cw[Cw == 4] = 6   # лес - тоже снег под деревьями: плитка класса 4 terrain.js - летняя трава; деревья north ставит по снимку (forest.js, ближний снимок есть)
log(f'мир {n}² по {ws:.2f} м: квадрат IGN {i1 - i0}², воды {lvok.sum()} узлов; снег {(Cw == 6).mean() * 100:.1f} % (из них лес {FOR * 100:.1f} %)')
open(f'{WA}/height.bin', 'wb').write(hdr.tobytes() + np.clip(np.round((Hw + 500) * 10), 0, 65535).astype('<u2').tobytes())
open(f'{WA}/water.bin', 'wb').write(wdr.tobytes() + Ww.astype('<u2').tobytes())
open(f'{WA}/cover.bin', 'wb').write(cdr.tobytes() + Cw.astype(np.uint8).tobytes())
Image.fromarray((WM * 255).astype(np.uint8)).save(f'{WA}/river_wm.png', optimize=True)
J2 = json.load(open(f'{WA}/world.json'))
J2['river'] = {**J2.get('river', {}), 'half': 16000, 'ign': HALF, 'wm': {'n': int(N10), 'step': ST, 'half': HALF}, 'sites': S}
for c in ['Рельеф зоны боя: IGN RGE ALTI (© IGN, Licence Ouverte Etalab 2.0)', 'Вода, здания, дороги, лес: IGN BD TOPO (© IGN, Licence Ouverte Etalab 2.0)']:
    if c not in J2['credits']: J2['credits'].append(c)
hsh = hashlib.sha1()
for f in ['height.bin', 'water.bin', 'cover.bin', 'crop.bin']:
    if os.path.exists(f'{WA}/{f}'): hsh.update(open(f'{WA}/{f}', 'rb').read())
J2['bv'] = hsh.hexdigest()[:10]
json.dump(J2, open(f'{WA}/world.json', 'w'), ensure_ascii=False, indent=1)
log(f'готово, bv {J2["bv"]}')
