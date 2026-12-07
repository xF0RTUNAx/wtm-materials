# «Авиа бой»: мир по реальной местности (Mark 2026-11-30: «первый путь» - Прованс). Квадрат 192 × 192 км вокруг (5,45° в. д., 43,65° с. ш.),
# поперечная проекция Меркатора с центром в середине: x - на восток, z - на юг (как в world-bake.js), метры.
# Источники (лицензии - в world.json → credits):
#   рельеф - SRTM через AWS Terrain Tiles (skadi), ~30 м;
#   классы покрытия - ESA WorldCover 10 m 2021 v200 (CC BY 4.0);
#   цвет - своя безоблачная мозаика из снимков Copernicus Sentinel-2 L2A лета 2023-2024 (TCI), медиана по датам, облака по маске SCL.
# Пишет games/airdef/avia/world-provence/: height.bin, water.bin, cover.bin (формат world-bake.js), colour_<S>.png, world.json, preview.png
#   /usr/bin/python3 tools/avia/world-real.py dem|cover|colour [S=4096]|all   (данные кэшируются в ~/Downloads/Воздушное превосходство/Мир Прованс)
import sys, os, gzip, json, math, time
import numpy as np
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import Affine
from rasterio.crs import CRS

LAT0, LON0, HALF, PLAY, N = 43.65, 5.45, 96000.0, 64000.0, 3073
# AV_PLACE=avignon - проба «Речного узла» на реальной земле (Mark 2026-12-06: «да, делай пробу»): слияние Роны и Дюранса у Авиньона,
# квадрат 96 км (шаг 31,25 м - рельеф SRTM 30 м), зона боя ±28 км; те же источники и кэш, что у Прованса
PLACE = os.environ.get('AV_PLACE', 'provence')
if PLACE == 'avignon': LAT0, LON0, HALF, PLAY, N = 43.92, 4.82, 48000.0, 28000.0, 3073  # край 48 км - за дымкой, файлы того же размера, что у Прованса
ST = 2 * HALF / (N - 1)
CK = (62.5 / ST) ** 2  # пороги в клетках ниже заданы для шага 62,5 м
CRS_W = CRS.from_proj4(f'+proj=tmerc +lat_0={LAT0} +lon_0={LON0} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs')
SRC = os.path.expanduser('~/Downloads/Воздушное превосходство/Мир Прованс')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/airdef/avia/world-' + PLACE)
os.makedirs(OUT, exist_ok=True)
T_NODE = Affine(ST, 0, -HALF - ST / 2, 0, -ST, HALF + ST / 2)  # узлы сетки N × N: строка 0 - север (z = -HALF), столбец 0 - запад
t0 = time.time()
def log(s): print(f'{time.time() - t0:6.1f} с  {s}', flush=True)

# аэродромы (Mark 2026-12-05: «адаптируй карту для каждого АР»): пара на бой выбирается по АР (avia/online.js AIR_PAIRS) - чем ниже АР, тем ближе
# аэродромы (у ранних самолётов меньше дальность ракет и топлива). Запад - базы у Бера и Салона, восток - у Тулона. Середина и истинный курс главной
# полосы - по OurAirports (runways.csv, общественное достояние): наш аэродром (главная полоса - местная z = -600) ложится на реальную полосу;
# сторону площадки (курс или обратный) скрипт выбирает сам - ту, где меньше воды (Мариньян у самого Бера)
RW = {  # id: (сторона, имя, порог 1 (lat, lon), порог 2 (lat, lon))
    'lfma': ('west', 'Экс-Ле-Милль', (43.5116, 5.36236), (43.4997, 5.3735)),
    'lfml': ('west', 'Марсель-Мариньян', (43.440922, 5.203547), (43.4259, 5.22435)),  # южная полоса 13R/31L: от 13L площадка уходила в Бер на 38 %
    'lfmy': ('west', 'Салон-де-Прованс', (43.6157, 5.10441), (43.5988, 5.11304)),
    'lfmi': ('west', 'Истр', (43.5378, 4.9133), (43.5078, 4.93462)),
    'lfmq': ('east', 'Ле-Кастелле', (43.25648, 5.77811), (43.24847, 5.79275)),
    'lftf': ('east', 'Кюэр-Пьеррефё', (43.2509, 6.1153), (43.2447, 6.13809)),
}
if PLACE == 'avignon':  # OurAirports runways.csv: Авиньон-Прованс 17/35 и Оранж-Каритат 15/33
    RW = {'lfmv': ('east', 'Авиньон-Прованс', (43.9156, 4.89956), (43.8990, 4.90408)), 'lfmo': ('west', 'Оранж-Каритат', (44.1489, 4.85974), (44.1313, 4.87736))}
AIRS_LL = []
for _id, (_sd, _nm, _a, _b) in RW.items():
    _la, _lo = (_a[0] + _b[0]) / 2, (_a[1] + _b[1]) / 2
    _h = math.degrees(math.atan2((_b[1] - _a[1]) * math.cos(math.radians(_la)), _b[0] - _a[0])) % 360  # истинный курс порог 1 → порог 2
    AIRS_LL.append({'id': _id, 'side': _sd, 'lon': _lo, 'lat': _la, 'name': _nm, 'hdg': round(_h, 1)})


BBOX = [4.2, 42.75, 6.7, 44.55] if PLACE == 'provence' else [4.2, 43.47, 5.44, 44.37]


def to_xz(lon, lat):
    from rasterio.warp import transform
    xs, ys = transform(CRS.from_epsg(4326), CRS_W, [lon], [lat])
    return xs[0], -ys[0]


def dem():
    """SRTM (skadi HGT 1″) → высоты в узлах сетки, бикубика"""
    tiles = []
    for la in (42, 43, 44):
        for lo in (4, 5, 6):
            raw = gzip.open(f'{SRC}/dem/N{la}E{lo:03d}.hgt.gz').read(); s = int(math.isqrt(len(raw) // 2))
            a = np.frombuffer(raw, '>i2').reshape(s, s).astype(np.float32); a[a < -1000] = np.nan
            tiles.append((a, Affine(1 / (s - 1), 0, lo - 0.5 / (s - 1), 0, -1 / (s - 1), la + 1 + 0.5 / (s - 1))))
    H = np.full((N, N), np.nan, np.float32)
    for a, tr in tiles:
        d = np.full((N, N), np.nan, np.float32)
        reproject(a, d, src_transform=tr, src_crs=CRS.from_epsg(4326), dst_transform=T_NODE, dst_crs=CRS_W, resampling=Resampling.cubic, src_nodata=np.nan, dst_nodata=np.nan)
        m = np.isnan(H) & ~np.isnan(d); H[m] = d[m]
    H = np.maximum(np.nan_to_num(H, nan=0.0), -3.0); log(f'рельеф: {H.min():.0f}…{H.max():.0f} м')
    return H


WC = {10: 'лес', 20: 'кустарник', 30: 'луг', 40: 'поле', 50: 'застройка', 60: 'голая земля', 70: 'снег', 80: 'вода', 90: 'болото', 95: 'мангры', 100: 'мох'}


def cover_raw():
    """WorldCover 10 м → доли классов в клетке сетки (62,5 м): для каждого класса - средняя доля (resampling average по маске)"""
    files = [f'{SRC}/wc/ESA_WorldCover_10m_2021_v200_{t}_Map.tif' for t in ('N42E003', 'N42E006')]
    frac = {}
    for k in WC:
        acc = np.zeros((N, N), np.float32)
        for f in files:
            with rasterio.open(f) as s:
                a = (s.read(1, out_shape=(s.height // 2, s.width // 2), resampling=Resampling.nearest) == k).astype(np.float32)  # 20 м достаточно
                tr = s.transform * Affine.scale(2)
                d = np.full((N, N), np.nan, np.float32)
                reproject(a, d, src_transform=tr, src_crs=s.crs, dst_transform=T_NODE, dst_crs=CRS_W, resampling=Resampling.average, dst_nodata=np.nan)
                m = ~np.isnan(d); acc[m] = np.maximum(acc[m], d[m])
        frac[k] = acc; log(f'  класс {WC[k]}: {acc.mean() * 100:.1f} %')
    return frac


def cover(H):
    """классы стенда: 0 море, 1 пресная вода, 2 песок/галька, 3 поле/луг, 4 лес, 5 скалы, 6 снег, 7 болото, 8 аэродром, 9 застройка, 10 кустарник (гарига),
    11 пашня/посевы; уровень воды; поле fld - доля посевов (для плиток полей)"""
    fr = cover_raw()
    keys = list(WC); stack = np.stack([fr[k] for k in keys]); top = np.array(keys)[stack.argmax(0)]
    nodata = stack.sum(0) < 0.2  # за краем данных WorldCover (открытое море)
    water = (fr[80] > 0.45) | (nodata & (H < 5))
    # море - вода, связанная с краем карты на юге и на уровне ~0 (SRTM над морем = 0); остальное - пресная (озёра, Рона, водохранилища)
    from scipy import ndimage
    # море - связная вода, касающаяся края карты или очень большая, с низким дном по медиане (лагуны вроде Берра - целиком морем, уровень 0:
    # шум SRTM над частью лагуны (> 3 м) раньше отрезал её в «пресную» со своим уровнем - на стыке уровней вода рвалась тёмными кусками)
    lab, nl = ndimage.label(water); sea_ids = set(np.unique(lab[-1, :])) | set(np.unique(lab[:, -1])) | set(np.unique(lab[:, 0])); sea_ids.discard(0)
    big = np.bincount(lab.ravel()); sea_ids |= {i for i in range(1, nl + 1) if big[i] > 20000 * CK}
    medH = ndimage.median(H, lab, index=np.arange(1, nl + 1)) if nl else []
    sea_ids = {i for i in sea_ids if medH[i - 1] < 5.0}
    sea = np.isin(lab, list(sea_ids)) & (H < 6.0)  # Рона связана с морем, но выше по течению - пресная (своя высота)
    # крошечные пресные водоёмы (пруды, бассейны, каналы < 30 клеток по 62 м) - суша: на сетке они дают лужи с неровным уровнем, а на снимке видны и так
    fl0, nf0 = ndimage.label(water & ~sea); sz0 = np.bincount(fl0.ravel()); tiny = (sz0 < 30 * CK); tiny[0] = False; water &= ~tiny[fl0]
    C = np.full((N, N), 3, np.uint8)
    C[top == 10] = 4; C[top == 20] = 10; C[top == 40] = 11; C[top == 50] = 9; C[top == 90] = 7; C[top == 70] = 6
    C[(top == 60) & (H > 150)] = 5; C[(top == 60) & (H <= 150)] = 2
    C[water] = 1; C[sea] = 0
    # пляж: суша у моря ниже 4 м и голая/луг - песок
    near_sea = ndimage.binary_dilation(sea, iterations=2) & ~sea & (H < 4) & np.isin(top, [30, 60, 100]); C[near_sea] = 2
    # уровень воды: море 0; пресная - медиана высоты по связной области (озеро ровное), реки - сглаженная высота
    Wl = np.zeros((N, N), np.float32) - 1000; Wl[sea] = 0.0
    fl, nf = ndimage.label(water & ~sea); Hs = ndimage.uniform_filter(H, 3)
    if nf:
        med = ndimage.median(H, fl, index=np.arange(1, nf + 1)); sz = np.bincount(fl.ravel())[1:]
        sl = ndimage.find_objects(fl)
        for i in range(nf):
            if sl[i] is None: continue
            m = np.zeros((N, N), bool); m[sl[i]] = fl[sl[i]] == i + 1
            lake = sz[i] > 400 * CK and (PLACE == 'provence' or float(np.ptp(Hs[m])) < 4.0)  # проба: длинная река с перепадом > 4 м (Рона, Дюранс) - по рельефу, не одним зеркалом
            Wl[m] = med[i] if lake else Hs[m]  # большие - ровное зеркало, малые (реки) - по рельефу
    Hf = H.copy(); dd = ndimage.distance_transform_edt(sea) * ST; Hf[sea] = -2.0 - 60.0 * np.clip(dd[sea] / 6000, 0, 1) ** 0.7  # дно: плавно от берега до 60 м (шум SRTM над морем - мимо)
    m = water & ~sea; Hf[m] = np.minimum(Hf[m], Wl[m] - 2.5)
    # берег не ниже уровня соседней воды (+0,4 м): иначе вода у кромки заливает сушу или проваливается на дальних кольцах (тёмные пятна)
    wat = Wl > -999; ring = ndimage.binary_dilation(wat, iterations=2) & ~wat; ii = ndimage.distance_transform_edt(~wat, return_distances=False, return_indices=True)
    near = Wl[ii[0], ii[1]]; Hf[ring] = np.maximum(Hf[ring], near[ring] + 0.4)
    log(f'покрытие: море {sea.mean() * 100:.1f} %, пресная {(water & ~sea).mean() * 100:.2f} %')
    return C, Wl, Hf, fr


def airfields(H, C, Wl):
    """площадка аэродрома: повёрнута по реальной полосе (a - поворот вокруг оси Y, как rotation.y в three: местная +x - вдоль полос);
    внутри - не ровный стол, а сильно сглаженный реальный рельеф (уклон доли процента), край - плавный откос 600 м; вода под площадкой - суша"""
    from scipy import ndimage
    out = []; Hs0 = ndimage.gaussian_filter(H, 900.0 / ST); jj, ii = np.mgrid[0:N, 0:N]; X = ii * ST - HALF; Z = jj * ST - HALF
    for a in AIRS_LL:
        xr, zr = to_xz(a['lon'], a['lat']); w, d = 7000, 3200; best = None
        for hdg in (a['hdg'], (a['hdg'] + 180) % 360):  # обратный курс - площадка по другую сторону главной полосы
            phi = math.radians(90.0 - hdg); c, s_ = math.cos(phi), math.sin(phi)
            for sh in (0, 250, -250, 500, -500, 750, -750, 1000, -1000, 1250, -1250, 1500, -1500, 1750, -1750):  # сдвиг вдоль полосы: площадка 7 км длиннее реальной полосы, её конец мог лечь в воду
                x = xr - (-600.0 * s_) + sh * c; z = zr - (-600.0 * c) - sh * s_  # центр площадки: главная полоса (местная z = -600) - на реальной
                lx = (X - x) * c - (Z - z) * s_; lz = (X - x) * s_ + (Z - z) * c  # мир → местные оси площадки
                inside = (np.abs(lx) <= w / 2) & (np.abs(lz) <= d / 2); wet = float((Wl[inside] > -999).mean())
                if best is None or wet < best[0] - 0.01: best = (wet, hdg, phi, c, s_, x, z, lx, lz, inside)
        wet, hdg, phi, c, s_, x, z, lx, lz, inside = best
        land = inside & (Wl <= -999)
        Hs = np.where(Wl > -999, np.maximum(Hs0, 2.0), Hs0)  # дно лагуны не тянет площадку вниз
        sel = land if land.sum() > 100 else inside
        A = np.stack([lx[sel], lz[sel], np.ones(sel.sum())], 1); gx, gz, h0 = np.linalg.lstsq(A, Hs[sel], rcond=None)[0]  # плоскость по сглаженной суше
        gx, gz = float(np.clip(gx, -0.008, 0.008)), float(np.clip(gz, -0.008, 0.008)); hc = max(3.0, float(h0))  # уклон не больше 0,8 %, не ниже 3 м
        Hp = hc + gx * lx + gz * lz  # площадка - наклонная плоскость: аэродром наклоняется вместе с ней (airbase.js, stand.js)
        ex = np.maximum(0, np.abs(lx) - w / 2); ez = np.maximum(0, np.abs(lz) - d / 2)
        t = np.clip(np.hypot(ex, ez) / 600, 0, 1); t = t * t * (3 - 2 * t)
        dry = (t < 1) & (Wl > -999); Wl[dry] = -1000; C[dry & (C <= 1)] = 3  # вода под площадкой и откосом - суша
        H[:] = H * t + Hp * (1 - t)  # класс 8 «аэродром» ставит игра только площадкам пары боя (stand.js): у остальных - свой покров, а не голый прямоугольник
        out.append({'id': a['id'], 'side': a['side'], 'name': a['name'], 'x': round(x), 'z': round(z), 'w': w, 'd': d, 'h': round(hc, 2), 'a': round(phi, 5), 'gx': round(gx, 5), 'gz': round(gz, 5), 'hdg': round(hdg, 1)})
        log(f'аэродром {a["name"]}: x {x:.0f}, z {z:.0f}, h {hc:.0f}, курс {hdg}°, вода под площадкой была {wet * 100:.1f} %, уклон {gx * 100:.2f} / {gz * 100:.2f} %')
    return out


def colour(S):
    """безоблачная мозаика Sentinel-2: на каждую клетку MGRS - до 4 летних снимков с облачностью < 1 %, обзор 20 м (overview 1) → сетка S × S;
    медиана по датам (облака/тени по SCL - мимо), клетки сшиваются с растушёвкой к краю. В PNG - sRGB-альбедо: (отражение)^(1/2,2)"""
    import urllib.request
    from PIL import Image
    from scipy import ndimage
    items = []
    url = 'https://earth-search.aws.element84.com/v1/search'
    body = {'collections': ['sentinel-2-l2a'], 'bbox': BBOX, 'datetime': '2023-06-15T00:00:00Z/2024-09-10T23:59:59Z', 'query': {'eo:cloud_cover': {'lt': 1.5}}, 'limit': 200}
    while True:
        req = urllib.request.Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json'})
        d = json.load(urllib.request.urlopen(req)); items += d['features']
        nx = [l for l in d.get('links', []) if l.get('rel') == 'next']
        if not nx or len(d['features']) == 0: break
        body = nx[0].get('body', body)
    by = {}
    for it in items:
        p = it['properties']; m = int(p['datetime'][5:7]); day = int(p['datetime'][8:10])
        if not ((m == 6 and day >= 15) or m in (7, 8) or (m == 9 and day <= 10)): continue
        if p.get('s2:nodata_pixel_percentage', 0) > 40: continue
        by.setdefault(p['grid:code'] if 'grid:code' in p else it['id'].split('_')[1], []).append(it)
    log(f'снимков: {len(items)}, клеток MGRS: {len(by)}')
    TS = Affine(2 * HALF / S, 0, -HALF, 0, -2 * HALF / S, HALF)
    acc = np.zeros((S, S, 3), np.float32); wsum = np.zeros((S, S), np.float32)
    env = rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MULTIRANGE='YES', VSI_CACHE='TRUE')
    with env:
        for code, its in sorted(by.items()):
            its = sorted(its, key=lambda x: x['properties']['eo:cloud_cover'])[:4]
            stack, valid = [], []
            for it in its:
                v = it['assets']['visual']['href']; scl = it['assets']['scl']['href']
                rgb = np.zeros((3, S, S), np.float32); ok = np.zeros((S, S), np.float32)
                with rasterio.open(v, overview_level=0) as s:  # обзор 20 м
                    src = s.read().astype(np.float32)
                    for b in range(3):
                        reproject(src[b], rgb[b], src_transform=s.transform, src_crs=s.crs, dst_transform=TS, dst_crs=CRS_W, resampling=Resampling.bilinear, src_nodata=0, dst_nodata=0)
                with rasterio.open(scl) as s:
                    sc = s.read(1); good = (~np.isin(sc, [0, 1, 3, 8, 9, 10])).astype(np.float32)
                    reproject(good, ok, src_transform=s.transform, src_crs=s.crs, dst_transform=TS, dst_crs=CRS_W, resampling=Resampling.nearest, dst_nodata=0)
                ok *= (rgb.min(0) > 0)
                if ok.sum() < 1000: continue
                rgb[:, ok < 0.5] = np.nan; stack.append(rgb); valid.append(ok)
                log(f'  {it["id"]}: облачность {it["properties"]["eo:cloud_cover"]:.2f} %, пикселей {int(ok.sum())}')
            if not stack: continue
            med = np.nanmedian(np.stack(stack), axis=0)  # 3 × S × S
            have = ~np.isnan(med[0])
            # растушёвка: вес растёт от края покрытия клетки на ~3 км
            dist = ndimage.distance_transform_edt(have) * (2 * HALF / S); w = np.clip(dist / 3000, 0, 1) ** 2 * have
            for b in range(3): acc[..., b] += np.nan_to_num(med[b]) * w
            wsum += w; del stack
            log(f'клетка {code}: снимков {len(valid)}')
    m = wsum > 1e-4; col = np.zeros_like(acc); col[m] = acc[m] / wsum[m][:, None]
    # TCI: отражение 0…0,2 → 0…255 линейно (ESA); альбедо в sRGB для палитры шейдера
    refl = col / 255 * 0.2; srgb = np.clip(refl, 0, 1) ** (1 / 2.2)
    srgb[~m] = (0.3, 0.32, 0.25)
    Image.fromarray((srgb * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/colour_{S}.png'); log(f'цвет: colour_{S}.png, покрыто {m.mean() * 100:.1f} %')


def colour_near(S=4096):
    """ближний цвет (Mark 2026-12-06, проба: «отделать ближний вид»): зона боя ±PLAY из полных снимков 10 м (без обзора 20 м) → S × S
    (≈ 13,7 м у Авиньона); те же снимки и медиана, что у colour(); чтение через WarpedVRT - только нужные блоки, сразу в сетку мира.
    Лёгкая резкость (нерезкая маска 1,5 пикс.) - снимок TCI мягкий, границы полей и лесополос иначе расплываются. Пишет colour_near_<S>.png"""
    import urllib.request
    from PIL import Image
    from scipy import ndimage
    from rasterio.vrt import WarpedVRT
    from rasterio.warp import transform_bounds
    bb = transform_bounds(CRS_W, CRS.from_epsg(4326), -PLAY, -PLAY, PLAY, PLAY)
    items, url = [], 'https://earth-search.aws.element84.com/v1/search'
    body = {'collections': ['sentinel-2-l2a'], 'bbox': list(bb), 'datetime': '2023-06-15T00:00:00Z/2024-09-10T23:59:59Z', 'query': {'eo:cloud_cover': {'lt': 1.5}}, 'limit': 200}
    while True:
        d = json.load(urllib.request.urlopen(urllib.request.Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json'}))); items += d['features']
        nx = [l for l in d.get('links', []) if l.get('rel') == 'next']
        if not nx or len(d['features']) == 0: break
        body = nx[0].get('body', body)
    by = {}
    for it in items:
        p = it['properties']; m = int(p['datetime'][5:7]); day = int(p['datetime'][8:10])
        if not ((m == 6 and day >= 15) or m in (7, 8) or (m == 9 and day <= 10)): continue
        if p.get('s2:nodata_pixel_percentage', 0) > 40: continue
        by.setdefault(p['grid:code'] if 'grid:code' in p else it['id'].split('_')[1], []).append(it)
    log(f'ближний цвет: снимков {len(items)}, клеток MGRS {len(by)}')
    TS = Affine(2 * PLAY / S, 0, -PLAY, 0, -2 * PLAY / S, PLAY)
    acc = np.zeros((S, S, 3), np.float32); wsum = np.zeros((S, S), np.float32)
    env = rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MULTIRANGE='YES', VSI_CACHE='TRUE', GDAL_CACHEMAX=512)
    with env:
        for code, its in sorted(by.items()):
            its = sorted(its, key=lambda x: x['properties']['eo:cloud_cover'])[:4]
            stack = []
            for it in its:
                with rasterio.open(it['assets']['visual']['href']) as s, WarpedVRT(s, crs=CRS_W, transform=TS, width=S, height=S, resampling=Resampling.bilinear, src_nodata=0, nodata=0) as v:
                    rgb = v.read().astype(np.float32)
                with rasterio.open(it['assets']['scl']['href']) as s, WarpedVRT(s, crs=CRS_W, transform=TS, width=S, height=S, resampling=Resampling.nearest, src_nodata=0, nodata=0) as v:
                    sc = v.read(1); ok = (~np.isin(sc, [0, 1, 3, 8, 9, 10])) & (rgb.min(0) > 0)
                if ok.sum() < 1000: continue
                rgb[:, ~ok] = np.nan; stack.append(rgb)
                log(f'  {it["id"]}: пикселей {int(ok.sum())}')
            if not stack: continue
            med = np.nanmedian(np.stack(stack), axis=0); have = ~np.isnan(med[0])
            dist = ndimage.distance_transform_edt(have) * (2 * PLAY / S); w = np.clip(dist / 3000, 0, 1) ** 2 * have
            for b in range(3): acc[..., b] += np.nan_to_num(med[b]) * w
            wsum += w; del stack
            log(f'клетка {code}: готово')
    m = wsum > 1e-4; col = np.zeros_like(acc); col[m] = acc[m] / wsum[m][:, None]
    for b in range(3): bl = ndimage.gaussian_filter(col[..., b], 1.5); col[..., b] = col[..., b] + 0.6 * (col[..., b] - bl)  # нерезкая маска
    srgb = np.clip(col / 255 * 0.2, 0, 1) ** (1 / 2.2); srgb[~m] = (0.3, 0.32, 0.25)
    Image.fromarray((srgb * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/colour_near_{S}.png'); log(f'ближний цвет: colour_near_{S}.png, покрыто {m.mean() * 100:.1f} %, {2 * PLAY / S:.1f} м/пикс.')
    J = json.load(open(f'{OUT}/world.json')); J['near'] = {'S': S, 'half': PLAY}; json.dump(J, open(f'{OUT}/world.json', 'w'), ensure_ascii=False, indent=1)  # стенд грузит colour_near_<S>.ktx2 только по этой метке


def shore(S=4096):
    """точная береговая линия: маска воды WorldCover 10 м → сетка 2S (≈ 23 м) → знаковое расстояние до берега (м, вода +) → альфа colour_S.png
    (0,5 + d / 240, ±120 м) и KTX2: вода и земля решают кромку по ней (плавная линия вместо ступенек сетки 62,5 м)"""
    from PIL import Image
    from scipy import ndimage
    S2 = S * 2; T2 = Affine(2 * HALF / S2, 0, -HALF, 0, -2 * HALF / S2, HALF)
    frac = np.zeros((S2, S2), np.float32); have = np.zeros((S2, S2), np.float32)
    for t in ('N42E003', 'N42E006'):
        with rasterio.open(f'{SRC}/wc/ESA_WorldCover_10m_2021_v200_{t}_Map.tif') as s:
            a = s.read(1)
            for arr, dst in (((a == 80) | (a == 0)).astype(np.float32), frac), ((a != 0).astype(np.float32) * 0 + 1.0, have):
                d = np.full((S2, S2), np.nan, np.float32)
                reproject(arr, d, src_transform=s.transform, src_crs=s.crs, dst_transform=T2, dst_crs=CRS_W, resampling=Resampling.average, dst_nodata=np.nan)
                m = ~np.isnan(d); dst[m] = np.maximum(dst[m], d[m])
            del a
    frac[have < 0.5] = 1.0  # за краем данных - открытое море
    water = frac > 0.5; px = 2 * HALF / S2
    sd = (ndimage.distance_transform_edt(water) - ndimage.distance_transform_edt(~water)) * px
    sd = np.clip(sd, -120, 120).astype(np.float32); sd4 = sd.reshape(S, 2, S, 2).mean((1, 3))
    rgb = np.asarray(Image.open(f'{OUT}/colour_{S}.png').convert('RGB'))
    a8 = np.clip(np.round((0.5 + sd4 / 240) * 255), 0, 255).astype(np.uint8)
    Image.fromarray(np.dstack([rgb, a8])).save(f'{OUT}/colour_{S}.png'); log(f'берег: альфа в colour_{S}.png, вода {water.mean() * 100:.1f} %')


def write(H, Wl, C, airs, fr):
    u16 = np.clip(np.round((H + 500) * 10), 0, 65535).astype('<u2'); u16.tofile(f'{OUT}/height.bin')
    wq = np.where(Wl > -999, np.round((Wl + 500) * 10), 0).clip(0, 65535).astype('<u2'); wq.tofile(f'{OUT}/water.bin')
    C.astype(np.uint8).tofile(f'{OUT}/cover.bin')
    fld = np.clip(fr[40] * 255, 0, 255).astype(np.uint8); fld.tofile(f'{OUT}/crop.bin')
    json.dump({'n': N, 'half': HALF, 'play': PLAY, 'step': ST, 'enc': '(h+500)*10 u16', 'water': 'water.bin: (уровень+500)*10 u16, 0 - нет',
               'cover': 'cover.bin u8: 0 море, 1 пресная вода, 2 песок, 3 луг, 4 лес, 5 скалы, 6 снег, 7 болото, 8 аэродром, 9 застройка, 10 кустарник, 11 поле',
               'crop': 'crop.bin u8: доля посевов в клетке ×255', 'colour': 'colour_<S>.png: sRGB-альбедо со спутника, строка 0 - север',
               'seaY': 0, 'airs': airs if PLACE == 'provence' else [{k: v for k, v in a.items() if k != 'id'} for a in airs], 'place': 'Прованс' if PLACE == 'provence' else 'Авиньон (проба)', 'proj': CRS_W.to_proj4(), 'hmin': float(H.min()), 'hmax': float(H.max()),
               'credits': ['Рельеф: SRTM (NASA/USGS, общественное достояние) через AWS Terrain Tiles (Mapzen); в Европе частично EU-DEM (Copernicus)',
                           'Классы покрытия: ESA WorldCover 10 m 2021 v200, © ESA WorldCover project / Contains modified Copernicus Sentinel data (2021), CC BY 4.0',
                           'Цвет: Contains modified Copernicus Sentinel data (2023-2024), Sentinel-2 L2A через Earth Search (Element 84)']},
              open(f'{OUT}/world.json', 'w'), ensure_ascii=False, indent=1)
    # превью: затенённый рельеф + вода
    from PIL import Image
    gx, gz = np.gradient(H, ST); sh = np.clip(0.75 + (-gx * 0.6 + gz * 0.6) * 1.5, 0.3, 1.3)
    pal = np.array([[30, 60, 110], [50, 90, 140], [200, 190, 150], [150, 160, 90], [50, 90, 45], [140, 130, 120], [240, 240, 245], [90, 110, 80], [170, 170, 170], [150, 120, 110], [120, 125, 80], [190, 170, 100]], np.float32)
    img = (pal[C] * sh[..., None]).clip(0, 255).astype(np.uint8); Image.fromarray(img[::3, ::3]).save(f'{OUT}/preview.png')
    log('файлы записаны')


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what in ('dem', 'cover', 'all'):
        H = dem(); C, Wl, H, fr = cover(H); airs = airfields(H, C, Wl); write(H, Wl, C, airs, fr)
    if what in ('colour', 'all'):
        colour(int(sys.argv[2]) if len(sys.argv) > 2 else 4096)
    if what == 'near':
        colour_near(int(sys.argv[2]) if len(sys.argv) > 2 else 4096)
    if what in ('shore', 'colour', 'all'):
        shore(int(sys.argv[2]) if len(sys.argv) > 2 else 4096)
    # версия файлов мира (bv в world.json, tools/avia/world-ver.py): без неё телефоны сутки держат прежние height/water/cover.bin из кэша R2
    import subprocess, os; subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'world-ver.py'), OUT], check=False)
