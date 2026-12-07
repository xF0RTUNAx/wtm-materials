# «Авиа бой», проба (Mark 2026-12-06: «отделать ближний вид» «Речного узла»): участок аэрофото IGN BD ORTHO (Licence Ouverte Etalab 2.0 -
# только указание источника) поверх снимка Sentinel-2. WMS data.geopf.fr (EPSG:3857, до 5010 пикс. на запрос) → сетка мира (поперечный Меркатор
# world-real.py) S × S вокруг (CX, CZ) ± HALF → ortho_<S>.png + запись в world.json ('ortho': {S, cx, cz, half}).
#   AV_PLACE=avignon /usr/bin/python3 tools/avia/ortho-patch.py [CX=1000] [CZ=6000] [HALF=5000] [S=4096]
import sys, os, json, io, time, urllib.request
import numpy as np
import rasterio
from rasterio.io import MemoryFile
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.transform import Affine, from_bounds
from rasterio.crs import CRS
from PIL import Image

PLACE = os.environ.get('AV_PLACE', 'avignon')
LAT0, LON0 = (43.92, 4.82) if PLACE == 'avignon' else (43.65, 5.45)
A = sys.argv[1:] + ['1000', '6000', '5000', '4096'][len(sys.argv[1:]):]
CX, CZ, HALF, S = float(A[0]), float(A[1]), float(A[2]), int(A[3])
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/airdef/avia/world-' + PLACE)
CRS_W = CRS.from_proj4(f'+proj=tmerc +lat_0={LAT0} +lon_0={LON0} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs')
M = CRS.from_epsg(3857)
t0 = time.time()
def log(s): print(f'{time.time() - t0:6.1f} с  {s}', flush=True)

# мир: x - восток, z - юг; в проекции y = -z. Строка 0 - север (z = CZ - HALF)
TS = Affine(2 * HALF / S, 0, CX - HALF, 0, -2 * HALF / S, -(CZ - HALF))
x0, y0, x1, y1 = CX - HALF, -(CZ + HALF), CX + HALF, -(CZ - HALF)
mb = transform_bounds(CRS_W, M, x0 - 300, y0 - 300, x1 + 300, y1 + 300)
# в Меркаторе масштаб ~1/cos(lat): пиксель WMS - чуть мельче нужного
mpp = 2 * HALF / S / 1.39 * 0.9
T = 4000; nx = int(np.ceil((mb[2] - mb[0]) / mpp / T)); ny = int(np.ceil((mb[3] - mb[1]) / mpp / T))
acc = np.zeros((3, S, S), np.float32); have = np.zeros((S, S), np.float32)
for j in range(ny):
    for i in range(nx):
        bx0 = mb[0] + i * T * mpp; by1 = mb[3] - j * T * mpp; bx1 = bx0 + T * mpp; by0 = by1 - T * mpp
        url = ('https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=&CRS=EPSG:3857'
               f'&BBOX={bx0},{by0},{bx1},{by1}&WIDTH={T}&HEIGHT={T}&FORMAT=image/jpeg')
        for k in range(4):
            try: raw = urllib.request.urlopen(url, timeout=180).read(); break
            except Exception as e: log(f'  повтор ({e})'); time.sleep(5)
        im = np.asarray(Image.open(io.BytesIO(raw)).convert('RGB')).transpose(2, 0, 1).astype(np.float32)
        src_t = from_bounds(bx0, by0, bx1, by1, T, T)
        for b in range(3):
            d = np.zeros((S, S), np.float32)
            reproject(im[b], d, src_transform=src_t, src_crs=M, dst_transform=TS, dst_crs=CRS_W, resampling=Resampling.lanczos, src_nodata=None, dst_nodata=0)
            m = d > 0; acc[b][m] = d[m]
        have[acc[0] > 0] = 1
        log(f'плитка {j * nx + i + 1}/{nx * ny}')
# цвет - как у снимка Sentinel-2 (colour_near): у аэрофото другое время года и баланс (светлее, синее) - на краю участка был бы шов.
# Крупный цвет (размытие ~60 м) берём со снимка, мелкую фактуру - с фото: лин(фото) × размыто(лин(снимок)) / размыто(лин(фото))
from scipy import ndimage
J0 = json.load(open(f'{OUT}/world.json')); NS, NP = J0['near']['S'], J0['near']['half']
nr = np.asarray(Image.open(f'{OUT}/colour_near_{NS}.png').convert('RGB')).astype(np.float32) / 255
sc = 2 * NP / NS; a0 = (CX - HALF + NP) / sc; b0 = (CZ - HALF + NP) / sc; k = 2 * HALF / S / sc
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32); ref = np.stack([ndimage.map_coordinates(nr[..., c] ** 2.2, [b0 + (yy + 0.5) * k - 0.5, a0 + (xx + 0.5) * k - 0.5], order=1) for c in range(3)])
lin = (acc / 255) ** 2.2; sg = 60 / (2 * HALF / S)
for c in range(3): lin[c] = lin[c] * ndimage.gaussian_filter(ref[c], sg) / np.maximum(ndimage.gaussian_filter(lin[c], sg), 1e-4)
acc = np.clip(lin, 0, 1) ** (1 / 2.2) * 255
log('цвет подогнан под снимок Sentinel-2')
img = np.clip(acc, 0, 255).astype(np.uint8).transpose(1, 2, 0)
Image.fromarray(img).save(f'{OUT}/ortho_{S}.png')
J = json.load(open(f'{OUT}/world.json')); J['ortho'] = {'S': S, 'cx': CX, 'cz': CZ, 'half': HALF}
cr = 'Аэрофото: IGN BD ORTHO (© IGN, Licence Ouverte Etalab 2.0)'
if cr not in J['credits']: J['credits'].append(cr)
json.dump(J, open(f'{OUT}/world.json', 'w'), ensure_ascii=False, indent=1)
log(f'ortho_{S}.png: {2 * HALF / S:.2f} м/пикс., покрыто {have.mean() * 100:.1f} %')
