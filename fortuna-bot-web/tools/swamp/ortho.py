# «Авиа бой», проба «Речного узла» (Mark 2026-12-06: лицензия IGN подходит, «продолжай общую работу над речным узлом»): аэрофото IGN BD ORTHO
# (Licence Ouverte Etalab 2.0 - свободно, в том числе в коммерции и с изменениями; только указать источник) на всю зону боя ±PLAY плитками для подгрузки
# по мере полёта (avia/ortho-ring.js). Плитка - 1024 м, 512 пикс. (2 м/пикс.), WebP; файлы world-<место>/ortho/<i>_<j>.webp, i - на восток от -PLAY,
# j - на юг (мир: x - восток, z - юг), строка 0 - север. Цвет подогнан под ближний снимок Sentinel-2 (colour_near), как в ortho-patch.py.
# Запросы WMS блоками 4 × 4 плитки с полем (размытие цвета и ресэмплинг без швов); уже готовые блоки пропускаются - можно прервать и запустить снова.
#   /usr/bin/python3 tools/swamp/ortho.py [потоков=4] [только блок i,j для пробы]
# Ближний слой (вид от ЗРК, Mark: «вблизи - про речной узел»): AV_FINE=cx,cz,half - квадрат вокруг (cx, cz) в полном разрешении IGN: плитка 256 м,
# 1024 пикс. (0,25 м/пикс.), world-<место>/ortho-f/<i>_<j>.webp (сетка от того же -PLAY), цвет - под уже готовые плитки 2 м (размытие 8 м: без шва
# между слоями), запись world.json orthoF {tile, px, n, x0, z0, fmt, box: [i0, j0, i1, j1]} - кольцо просит только плитки внутри box.
import sys, os, json, io, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.transform import Affine, from_bounds
from rasterio.crs import CRS
from scipy import ndimage
from PIL import Image

PLACE = 'arree'   # «Туманная топь» (tools/swamp/PLAN.md): копия tools/north/ortho.py с местом Монт-д'Аре; цвет плиток подгоняется под осенний ближний снимок Sentinel-2 - осенний тон без перекраски
LAT0, LON0 = 48.36, -3.88
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/airdef/avia/world-' + PLACE)
J0 = json.load(open(f'{OUT}/world.json')); PLAY = J0['play']
FINES = [[float(v) for v in q.split(',')] for q in os.environ['AV_FINE'].split(';')] if os.environ.get('AV_FINE') else None   # «Северный рубеж»: квадраты через «;» (у каждой цели свой)
FINE = FINES[0] if FINES else None
TM, TP, BT = (256.0, 1024, 4) if FINE else (1024.0, 512, 4)   # плитка: метров, пикселей; блок - BT × BT плиток
MPP = TM / TP; NT = int(np.ceil(2 * PLAY / TM)); NB = (NT + BT - 1) // BT; X0 = -PLAY
OD = 'ortho-f' if FINE else 'ortho'
if FINE:   # плитки квадрата и блоки, которые их содержат
    BOXES = [[int(np.floor((F[0] - F[2] - X0) / TM)), int(np.floor((F[1] - F[2] - X0) / TM)), int(np.ceil((F[0] + F[2] - X0) / TM)), int(np.ceil((F[1] + F[2] - X0) / TM))] for F in FINES]
    TILES = {(i, j) for B in BOXES for j in range(B[1], B[3]) for i in range(B[0], B[2])}   # плитки всех квадратов
    BOX = [min(B[0] for B in BOXES), min(B[1] for B in BOXES), max(B[2] for B in BOXES), max(B[3] for B in BOXES)]
MG = 96                                 # поле блока, пикс. (3 сигмы размытия цвета)
CRS_W = CRS.from_proj4(f'+proj=tmerc +lat_0={LAT0} +lon_0={LON0} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs')
M = CRS.from_epsg(3857)
os.makedirs(f'{OUT}/{OD}', exist_ok=True)
t0 = time.time()
def log(s): print(f'{time.time() - t0:7.1f} с  {s}', flush=True)

NS, NP = J0['near']['S'], J0['near']['half']
NR = (np.asarray(Image.open(f'{OUT}/summer/colour_near_{NS}.png' if os.path.exists(f'{OUT}/summer/colour_near_{NS}.png') else f'{OUT}/colour_near_{NS}.png').convert('RGB')).astype(np.float32) / 255) ** 2.2
SC = 2 * NP / NS

def block(bi, bj):
    names = [(i, j) for j in range(bj * BT, min(NT, bj * BT + BT)) for i in range(bi * BT, min(NT, bi * BT + BT))]
    if FINE: names = [(i, j) for i, j in names if (i, j) in TILES]
    if not names or all(os.path.exists(f'{OUT}/{OD}/{i}_{j}.webp') for i, j in names): return 0
    S = BT * TP + 2 * MG
    xa, za = X0 + bi * BT * TM - MG * MPP, X0 + bj * BT * TM - MG * MPP   # северо-западный угол блока с полем (z - на юг)
    TS = Affine(MPP, 0, xa, 0, -MPP, -za)
    PD = 10 if FINE else 100; mb = transform_bounds(CRS_W, M, xa - PD, -(za + S * MPP) - PD, xa + S * MPP + PD, -za + PD)
    MK = 1 / np.cos(np.radians(LAT0)); W = int(np.ceil((mb[2] - mb[0]) / (MPP * MK * 0.9))); H = int(np.ceil((mb[3] - mb[1]) / (MPP * MK * 0.9)))   # масштаб Меркатора на широте места (было 1,39 - север 44,5°: у топи 48,4° запрос шире предела WMS, HTTP 400)
    url = ('https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=&CRS=EPSG:3857'
           f'&BBOX={mb[0]},{mb[1]},{mb[2]},{mb[3]}&WIDTH={W}&HEIGHT={H}&FORMAT=image/jpeg')
    raw = None
    for k in range(6):
        try: raw = urllib.request.urlopen(url, timeout=180).read(); Image.open(io.BytesIO(raw)).verify(); break
        except Exception as e: log(f'  блок {bi},{bj}: повтор ({e})'); raw = None; time.sleep(5 + 10 * k)
    if raw is None: log(f'  блок {bi},{bj}: НЕ СКАЧАН'); return -1
    im = np.asarray(Image.open(io.BytesIO(raw)).convert('RGB')).transpose(2, 0, 1).astype(np.float32)
    src_t = from_bounds(mb[0], mb[1], mb[2], mb[3], W, H)
    acc = np.zeros((3, S, S), np.float32)
    for b in range(3):
        reproject(im[b], acc[b], src_transform=src_t, src_crs=M, dst_transform=TS, dst_crs=CRS_W, resampling=Resampling.lanczos, src_nodata=None, dst_nodata=0)
    # цвет - как у снимка Sentinel-2: лин(фото) × размыто(лин(снимок)) / размыто(лин(фото)), размытие ~60 м
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32); k = MPP / SC
    a0, b0 = (xa + NP) / SC, (za + NP) / SC
    lin = np.clip(acc / 255, 0, 1) ** 2.2; sg = (8 if FINE else 60) / MPP
    if FINE:   # опора - плитки 2 м (уже подогнаны под Sentinel-2): мозаика плиток, покрывающих блок
        CT, CP = J0['orthoT']['tile'], J0['orthoT']['px']; cm = CT / CP
        ci0, cj0 = int((xa - X0) // CT), int((za - X0) // CT); ci1, cj1 = int((xa + S * MPP - X0) // CT), int((za + S * MPP - X0) // CT)
        mos = np.zeros(((cj1 - cj0 + 1) * CP, (ci1 - ci0 + 1) * CP, 3), np.float32)
        for cj in range(cj0, cj1 + 1):
            for ci in range(ci0, ci1 + 1):
                f = f'{OUT}/summer/ortho/{ci}_{cj}.webp' if os.path.isdir(f'{OUT}/summer/ortho') else f'{OUT}/ortho/{ci}_{cj}.webp'   # опора - летние плитки (ortho/ уже перекрашены snow.py)
                if os.path.exists(f): mos[(cj - cj0) * CP:(cj - cj0 + 1) * CP, (ci - ci0) * CP:(ci - ci0 + 1) * CP] = (np.asarray(Image.open(f).convert('RGB')).astype(np.float32) / 255) ** 2.2
        gx = (xa - X0 - ci0 * CT + (xx + 0.5) * MPP) / cm - 0.5; gy = (za - X0 - cj0 * CT + (yy + 0.5) * MPP) / cm - 0.5
    for c in range(3):
        ref = ndimage.map_coordinates(mos[..., c], [gy, gx], order=1, mode='nearest') if FINE else ndimage.map_coordinates(NR[..., c], [b0 + (yy + 0.5) * k - 0.5, a0 + (xx + 0.5) * k - 0.5], order=1, mode='nearest')
        lin[c] = lin[c] * ndimage.gaussian_filter(ref, sg) / np.maximum(ndimage.gaussian_filter(lin[c], sg), 1e-4)
    img = (np.clip(lin, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8).transpose(1, 2, 0)
    for i, j in names:
        y0 = MG + (j - bj * BT) * TP; x0 = MG + (i - bi * BT) * TP
        Image.fromarray(img[y0:y0 + TP, x0:x0 + TP]).save(f'{OUT}/{OD}/{i}_{j}.webp', quality=82, method=5)
    return 1

if __name__ == '__main__':
    NW = int(sys.argv[1]) if len(sys.argv) > 1 else 4
    todo = [tuple(map(int, sys.argv[2].split(',')))] if len(sys.argv) > 2 else [(bi, bj) for bj in range(NB) for bi in range(NB)]
    if FINE: todo = [(bi, bj) for bi, bj in todo if any((i, j) in TILES for j in range(bj * BT, bj * BT + BT) for i in range(bi * BT, bi * BT + BT))]
    # с центра наружу - проба видна раньше
    todo.sort(key=lambda b: (b[0] - NB / 2 + 0.5) ** 2 + (b[1] - NB / 2 + 0.5) ** 2)
    log(f'плиток {NT} × {NT} ({TM:.0f} м, {MPP:.1f} м/пикс.), блоков {len(todo)}')
    done = 0
    with ThreadPoolExecutor(NW) as ex:
        for r in ex.map(lambda b: block(*b), todo):
            done += 1
            if done % 4 == 0 or done == len(todo): log(f'блоков {done}/{len(todo)}')
    J = json.load(open(f'{OUT}/world.json'))
    if FINE: J['orthoF'] = {'tile': TM, 'px': TP, 'n': NT, 'x0': X0, 'z0': X0, 'fmt': 'webp', 'box': BOX, **({'tiles': sorted(f'{i}_{j}' for i, j in TILES)} if len(FINES) > 1 else {})}   # tiles - кольцо просит только их
    else: J['orthoT'] = {'tile': TM, 'px': TP, 'n': NT, 'x0': X0, 'z0': X0, 'fmt': 'webp'}
    cr = 'Аэрофото: IGN BD ORTHO (© IGN, Licence Ouverte Etalab 2.0)'
    if cr not in J['credits']: J['credits'].append(cr)
    json.dump(J, open(f'{OUT}/world.json', 'w'), ensure_ascii=False, indent=1)
    log('готово')
