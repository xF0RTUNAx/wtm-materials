# «Туманная топь» на реальной земле (tools/swamp/PLAN.md; копия tools/north - место Монт-д'Аре, Йен-Элез): высоты зоны боя из IGN RGE ALTI (Licence Ouverte Etalab 2.0).
# WMS-R Géoplateforme, слой ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES, числа float32 (image/x-bil;bits=32), запрос в Lambert 93
# (EPSG:2154) блоками 4 км с полем, пересчёт в сетку игры (tmerc с центром 48,36° с. ш., −3,88° в. д., как world-arree; x - восток,
# z - юг, строка 0 - север). Шаг 10 м, квадрат ±HALF м. Пишет tools/swamp/data/height10.f32 (N × N, float32) и height10.json.
#   /usr/bin/python3 tools/swamp/height.py [потоков]
import sys, os, json, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.transform import Affine, from_bounds
from rasterio.crs import CRS

LAT0, LON0 = 48.36, -3.88
HALF, ST, BLK = 16400.0, 10.0, 4100.0          # полуразмер (зона ±16 км + поле 400 м), шаг, блок
N = int(round(2 * HALF / ST)) + 1
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data'); os.makedirs(OUT, exist_ok=True)
CRS_W = CRS.from_proj4(f'+proj=tmerc +lat_0={LAT0} +lon_0={LON0} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs')
L93 = CRS.from_epsg(2154)
t0 = time.time()
def log(s): print(f'{time.time() - t0:7.1f} с  {s}', flush=True)

HM = np.full((N, N), np.nan, np.float32)
NB = int(np.ceil((N - 1) * ST / BLK))

def block(bi, bj):
    # узлы блока: i0..i1, j0..j1 (включительно)
    k = int(BLK / ST); i0, j0 = bi * k, bj * k; i1, j1 = min(N - 1, i0 + k), min(N - 1, j0 + k)
    nx, ny = i1 - i0 + 1, j1 - j0 + 1
    xa, za = -HALF + i0 * ST, -HALF + j0 * ST          # северо-западный узел (z - на юг, север = -z)
    dst_t = Affine(ST, 0, xa - ST / 2, 0, -ST, -za + ST / 2)   # пиксель = узел (центр пикселя в узле)
    PD = 60.0
    b = transform_bounds(CRS_W, L93, xa - PD, -(za + (ny - 1) * ST) - PD, xa + (nx - 1) * ST + PD, -za + PD)
    W = int(np.ceil((b[2] - b[0]) / 5.0)); H = int(np.ceil((b[3] - b[1]) / 5.0))
    url = ('https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES='
           f'&CRS=EPSG:2154&BBOX={b[0]},{b[1]},{b[2]},{b[3]}&WIDTH={W}&HEIGHT={H}&FORMAT=image/x-bil;bits=32')
    raw = None
    for t in range(6):
        try:
            raw = urllib.request.urlopen(url, timeout=180).read()
            if len(raw) != W * H * 4: raise ValueError(f'размер {len(raw)} вместо {W * H * 4}')
            break
        except Exception as e: log(f'  блок {bi},{bj}: повтор ({e})'); raw = None; time.sleep(5 + 10 * t)
    if raw is None: log(f'  блок {bi},{bj}: НЕ СКАЧАН'); return -1
    src = np.frombuffer(raw, '<f4').reshape(H, W).copy()
    src[src < -500] = np.nan                       # нет данных (море, край)
    dst = np.full((ny, nx), np.nan, np.float32)
    reproject(src, dst, src_transform=from_bounds(b[0], b[1], b[2], b[3], W, H), src_crs=L93, dst_transform=dst_t, dst_crs=CRS_W,
              resampling=Resampling.bilinear, src_nodata=np.nan, dst_nodata=np.nan)
    HM[j0:j1 + 1, i0:i1 + 1] = dst
    return 1

if __name__ == '__main__':
    NW = int(sys.argv[1]) if len(sys.argv) > 1 else 4
    todo = [(bi, bj) for bj in range(NB) for bi in range(NB)]
    log(f'сетка {N} × {N} (шаг {ST:.0f} м, ±{HALF:.0f} м), блоков {len(todo)}')
    done = 0
    with ThreadPoolExecutor(NW) as ex:
        for r in ex.map(lambda b: block(*b), todo):
            done += 1
            if done % 8 == 0 or done == len(todo): log(f'блоков {done}/{len(todo)}')
    bad = int(np.isnan(HM).sum())
    if bad:   # дыры (нет данных) - ближайшим известным
        from scipy import ndimage
        m = np.isnan(HM); idx = ndimage.distance_transform_edt(m, return_distances=False, return_indices=True); HM[m] = HM[tuple(idx[:, m])]
    HM.tofile(f'{OUT}/height10.f32')
    json.dump({'n': N, 'half': HALF, 'step': ST, 'lat0': LAT0, 'lon0': LON0, 'holes': bad, 'min': float(HM.min()), 'max': float(HM.max()),
               'src': 'IGN RGE ALTI (WMS-R ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES), © IGN, Licence Ouverte Etalab 2.0'},
              open(f'{OUT}/height10.json', 'w'), ensure_ascii=False, indent=1)
    log(f'готово: {HM.min():.1f}…{HM.max():.1f} м, дыр {bad}')
