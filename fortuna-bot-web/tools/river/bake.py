# «Речной узел» на реальной земле (tools/river/PLAN.md): данные карты для игры и сервера из скачанного (height.py, bdtopo.py).
#  - высоты: RGE ALTI 10 м → сетка 20 м; под водой - дно (уровень минус глубина по удалению от берега);
#  - вода: постоянные водоёмы BD TOPO (река, водохранилища за плотинами, каналы, пруды, карьеры), уровень - высота поверхности
#    RGE ALTI (над водой у IGN - отметка воды), сглаженная по самой воде на ~150 м;
#  - покров: ESA WorldCover из world-avignon (cover.bin, 31,25 м) → 20 м; вода - по BD TOPO.
# Вписывает это в мир world-avignon (тот же мир у стенда «Авиа боя» и у карты river основной игры - земля, вода и расчёт высот
# сервера совпадают): height.bin / water.bin / cover.bin (3073², 31,25 м, ±48 км) - в квадрате ±16,4 км данные IGN, к краю квадрата
# (400 м) плавно к прежнему SRTM. Оригиналы - один раз в world-avignon/orig/. Маска воды 10 м - world-avignon/river_wm.png.
#   /usr/bin/python3 tools/river/bake.py
import os, json, time
import numpy as np
from scipy import ndimage
from rasterio import features
from rasterio.transform import Affine
from PIL import Image

import shutil, hashlib
D = os.path.dirname(os.path.abspath(__file__)); DATA = f'{D}/data'
WA = f'{D}/../../games/airdef/avia/world-avignon'
t0 = time.time()
def log(s): print(f'{time.time() - t0:7.1f} с  {s}', flush=True)

J = json.load(open(f'{DATA}/height10.json')); N10, HALF, ST = J['n'], J['half'], J['step']
H10 = np.fromfile(f'{DATA}/height10.f32', np.float32).reshape(N10, N10)
log(f'высоты {N10}² по {ST:.0f} м, {H10.min():.1f}…{H10.max():.1f} м')

# вода: постоянные водоёмы на уровне земли
hy = json.load(open(f'{DATA}/surface_hydrographique.json'))['f']
shapes = []
for f in hy:
    p, g = f['p'], f['g']
    if p.get('persistance') != 'Permanent' or str(p.get('position_par_rapport_au_sol')) != '0' or not g or g['t'] != 'pg': continue
    for poly in g['c']: shapes.append(({'type': 'Polygon', 'coordinates': [[(x, -z) for x, z in r] for r in poly]}, 1))
TR = Affine(ST, 0, -HALF - ST / 2, 0, -ST, HALF + ST / 2)     # узел (i, j) - центр пикселя; Y = -z (север вверх)
WM = features.rasterize(shapes, out_shape=(N10, N10), transform=TR, fill=0, dtype='uint8', all_touched=False).astype(bool)
log(f'вода: {len(shapes)} многоугольников, {WM.mean() * 100:.2f} % площади')

# уровень воды: средняя отметка RGE ALTI по самой воде в окне ~150 м (нормированная свёртка), без берегов (эрозия на 1 узел)
core = ndimage.binary_erosion(WM, iterations=1)
sg = 150 / ST / 2
num = ndimage.gaussian_filter(np.where(core, H10, 0).astype(np.float64), sg); den = ndimage.gaussian_filter(core.astype(np.float64), sg)
LV = np.where(den > 1e-4, num / np.maximum(den, 1e-9), np.nan).astype(np.float32)
# узкая вода без «ядра» (каналы 1-2 узла) - своя отметка
LV = np.where(WM & np.isnan(LV), H10, LV)
LV[~WM] = np.nan
# площадки объектов-целей (sites.py): ВМБ - акватория к западу от причальной стенки (урез наискосок, как у сцены site_port: x −144 на севере … −74 на юге
# от нуля сцены), уровень - средний у берега; суша сцены - на 6,4 м выше воды (как в городе: площадка 2,4, вода −4)
S = json.load(open(f'{DATA}/sites.json'))
GX = -HALF + np.arange(N10) * ST
PS = S['port']; prz, prx = GX - PS['z'], GX - PS['x']
Lp = float(np.nanmedian(LV[(np.abs(prz)[:, None] < 600) & (np.abs(prx)[None, :] < 500) & WM]))
shore = (-144 + (np.clip(prz, -400, 400) + 400) / 800 * 70)[:, None]
fr = (np.abs(prz) <= 430)[:, None] & (prx[None, :] <= 140)
pwat = fr & (prx[None, :] >= -215) & (prx[None, :] < shore); pland = fr & (prx[None, :] >= shore) & (prx[None, :] >= -215)
WM[pwat] = True; WM[pland] = False; LV[pwat] = Lp; LV[pland] = np.nan
PS['h'] = round(Lp + 6.4, 2); PS['wy'] = round(Lp, 2)
log(f'ВМБ: вода {Lp:.2f} м, площадка {PS["h"]:.2f} м')
# дно: глубина растёт от берега (0,6 м у кромки, до 7 м на стрежне больших рек)
dist = ndimage.distance_transform_edt(WM) * ST
BED = LV - np.minimum(7.0, 0.6 + dist * 0.045)
H = H10.copy(); H[WM] = np.minimum(H10[WM], BED[WM])
# берег над водой: суша у воды не ниже уровня + 0,3 м (на 10 м плитке края RGE ALTI местами под отметкой воды - вода заливала бы берег)
near = ndimage.binary_dilation(WM, iterations=2) & ~WM
if near.any():
    LVn = ndimage.grey_dilation(np.nan_to_num(LV, nan=-1e3), size=5)
    H[near] = np.maximum(H[near], LVn[near] + 0.3)
log(f'уровень воды {np.nanmin(LV):.1f}…{np.nanmax(LV):.1f} м')
# площадки: рамка сцены + 40 м - ровно на своей высоте, дальше 120 м плавно к земле; вода не трогается (у ВМБ стенка у самой воды)
def pad(cx, cz, w, d, h, m=40, bl=120):
    dx = np.maximum(0, np.abs(GX - cx) - w / 2 - m); dz = np.maximum(0, np.abs(GX - cz) - d / 2 - m)
    k = np.clip(1 - np.hypot(dz[:, None], dx[None, :]) / bl, 0, 1); k = k * k * (3 - 2 * k); k[WM] = 0
    H[:] = H * (1 - k) + h * k
for key, o in S.items():
    pad(o['x'] + o.get('rx', 0), o['z'] + o.get('rz', 0), o['w'], o['d'], o['h'])
    log(f'площадка {key}: ({o["x"]:.0f}, {o["z"]:.0f}) {o["h"]:.1f} м')

# вписать в мир world-avignon (31,25 м): высота - RGE ALTI, сглаженная до шага мира (среднее 3 × 3 узла 10 м), с краем квадрата
os.makedirs(f'{WA}/orig', exist_ok=True)
for f in ['height.bin', 'water.bin', 'cover.bin', 'world.json']:
    if not os.path.exists(f'{WA}/orig/{f}'): shutil.copy(f'{WA}/{f}', f'{WA}/orig/{f}')
WJ = json.load(open(f'{WA}/orig/world.json')); n, wh = WJ['n'], WJ['half']; ws = 2 * wh / (n - 1)
hb = np.fromfile(f'{WA}/orig/height.bin', np.uint8); hdr = hb[:hb.size - n * n * 2]; Hw = hb[hb.size - n * n * 2:].view('<u2').reshape(n, n).astype(np.float32) / 10 - 500
wb = np.fromfile(f'{WA}/orig/water.bin', np.uint8); wdr = wb[:wb.size - n * n * 2]; Ww = wb[wb.size - n * n * 2:].view('<u2').reshape(n, n).copy()
cb = np.fromfile(f'{WA}/orig/cover.bin', np.uint8); cdr = cb[:cb.size - n * n]; Cw = cb[cb.size - n * n:].reshape(n, n).copy()
g = -wh + np.arange(n) * ws; sel = np.where(np.abs(g) <= HALF)[0]; i0, i1 = sel[0], sel[-1] + 1
gx = (g[i0:i1] + HALF) / ST                      # узел мира → дробный индекс сетки 10 м
YY, XX = np.meshgrid(gx, gx, indexing='ij')
Hs = ndimage.uniform_filter(H, 3)
Hn = ndimage.map_coordinates(Hs, [YY, XX], order=1, mode='nearest').astype(np.float32)
e = np.minimum.outer(np.minimum(g[i0:i1] + HALF, HALF - g[i0:i1]), np.minimum(g[i0:i1] + HALF, HALF - g[i0:i1]))
k = np.clip(e / 400.0, 0, 1); k = k * k * (3 - 2 * k)
Hw[i0:i1, i0:i1] = Hw[i0:i1, i0:i1] * (1 - k) + Hn * k
# вода: узел мира - вода, если вода BD TOPO в его узле 10 м (ближайший); уровень - сглаженный LV; внутри квадрата прежняя вода (WorldCover) убирается
WMn = ndimage.map_coordinates(WM.astype(np.float32), [YY, XX], order=0, mode='nearest') > 0.5
LVn = ndimage.map_coordinates(np.nan_to_num(LV, nan=-1e3), [YY, XX], order=0, mode='nearest')
inside = k > 0.5
sub = Ww[i0:i1, i0:i1]; sub[inside] = 0
lvok = WMn & inside & (LVn > -500)
sub[lvok] = np.clip(np.round((LVn[lvok] + 500) * 10), 1, 65535).astype(np.uint16)
# под водой земля мира - не выше дна (уровень - 0,6 м): на шаге 31,25 м сглаженный берег поднимал дно над водой
Hsub = Hw[i0:i1, i0:i1]; Hsub[lvok] = np.minimum(Hsub[lvok], LVn[lvok] - 0.6)
csub = Cw[i0:i1, i0:i1]; csub[inside & (csub <= 1) & ~lvok] = 3; csub[lvok] = 1
log(f'мир {n}² по {ws:.2f} м: квадрат IGN {i1 - i0}², воды {lvok.sum()} узлов')
(hdr.tobytes() + np.clip(np.round((Hw + 500) * 10), 0, 65535).astype('<u2').tobytes())
open(f'{WA}/height.bin', 'wb').write(hdr.tobytes() + np.clip(np.round((Hw + 500) * 10), 0, 65535).astype('<u2').tobytes())
open(f'{WA}/water.bin', 'wb').write(wdr.tobytes() + Ww.astype('<u2').tobytes())
open(f'{WA}/cover.bin', 'wb').write(cdr.tobytes() + Cw.astype(np.uint8).tobytes())
Image.fromarray((WM * 255).astype(np.uint8)).save(f'{WA}/river_wm.png', optimize=True)
J2 = json.load(open(f'{WA}/world.json'))
J2['river'] = {**J2.get('river', {}), 'half': 16000, 'ign': HALF, 'wm': {'n': int(N10), 'step': ST, 'half': HALF}, 'sites': S}
for c in ['Рельеф зоны боя: IGN RGE ALTI (© IGN, Licence Ouverte Etalab 2.0)', 'Вода, здания, дороги: IGN BD TOPO (© IGN, Licence Ouverte Etalab 2.0)']:
    if c not in J2['credits']: J2['credits'].append(c)
hsh = hashlib.sha1()
for f in ['height.bin', 'water.bin', 'cover.bin']: hsh.update(open(f'{WA}/{f}', 'rb').read())
J2['bv'] = hsh.hexdigest()[:10]
json.dump(J2, open(f'{WA}/world.json', 'w'), ensure_ascii=False, indent=1)
log(f'готово, bv {J2["bv"]}')
