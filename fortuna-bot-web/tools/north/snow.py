# «Северный рубеж» на реальной земле (tools/north/PLAN.md, шаг 2): зима - в файлах мира, общий шейдер земли (avia/terrain.js) не меняется.
# Снимки лета (Sentinel-2 colour_4096 / colour_near_4096, аэрофото IGN ortho 2 м и ortho-f 0,25 м) → зимний вид:
#  - кроны (тёмная и зелёная точка - тот же признак treeK, что у леса avia/forest.js: лес встаёт там же) остаются, чуть холоднее и темнее;
#    лиственный лес BD TOPO («Forêt fermée de feuillus») - голые серо-бурые кроны со снегом между ними;
#  - открытая земля (луга, поля, пашня, осыпи, дворы, крыши) - снег; мелкий рисунок снимка сохраняется как неровности снега (яркость
#    относительно размытой, ±12 %), тени - как тени на снегу;
#  - дороги BD TOPO (важность 1-4) на аэрофото 2 м - расчищенный асфальт с наметённой кромкой; крутые скалы (уклон > 40°) - камень с припорошкой;
#  - под водой - как было (рисует вода).
# Покров (класс 6 «снег» на открытой земле) - bake.py. Порядок: world.py → bake.py → snow.py.
# Летние оригиналы - один раз в world-serre/summer/ (повторный запуск начинает с них).
#   /usr/bin/python3 tools/north/snow.py [colour|ortho|ortho-f|far|all]   (far - дальний цвет из зимних плиток ortho, после ortho)
import os, sys, json, glob, shutil, time
import numpy as np
from scipy import ndimage
from PIL import Image

D = os.path.dirname(os.path.abspath(__file__)); DATA = f'{D}/data'
WS = os.path.normpath(f'{D}/../../games/airdef/avia/world-serre'); SUM = f'{WS}/summer'
J = json.load(open(f'{WS}/world.json')); n, half = J['n'], J['half']; st = 2 * half / (n - 1)
t0 = time.time()
def log(s): print(f'{time.time() - t0:7.1f} с  {s}', flush=True)

SNOW = np.array([0.74, 0.77, 0.82], np.float32)      # альбедо снега (линейное), под свет основной игры
TK = (0.04, 0.065, 1.15, 1.4)                         # как avia/forest.js treeK
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def treek(l):
    L = l[..., 0] * 0.3 + l[..., 1] * 0.59 + l[..., 2] * 0.11; g = l[..., 1] / np.maximum(1e-3, 0.5 * (l[..., 0] + l[..., 2]))
    return (1 - sstep(TK[0], TK[1], L)) * sstep(TK[2], TK[3], g), L

# высоты мира (уклон) и, в зоне, лиственный лес и дороги BD TOPO - для аэрофото
hb = np.fromfile(f'{WS}/height.bin', np.uint8); HW = hb[hb.size - n * n * 2:].view('<u2').reshape(n, n).astype(np.float32) / 10 - 500
SLW = np.hypot(*np.gradient(HW, st))
wb = np.fromfile(f'{WS}/water.bin', np.uint8); WL = wb[wb.size - n * n * 2:].view('<u2').reshape(n, n).astype(np.float32)
# под водой - где уровень выше земли: у водохранилища снимок летний (уровень ниже, берег - трава), а мир держит уровень полного озера - край выше воды
# раньше оставался летним зелёным
WW = np.where(WL > 0, np.clip((WL / 10 - 500 - HW) / 1.5, 0, 1), 0).astype(np.float32)
def world_at(A, x, z, order=1): return ndimage.map_coordinates(A, [(z + half) / st, (x + half) / st], order=order, mode='nearest')

def winter(l, tk, L, slope, decid=None, road=None, blur_px=6, wet=None, cs=0.0):
    """l - линейный RGB (…, 3); tk - «здесь крона»; L - яркость; slope - уклон (tan); decid - доля лиственного леса; road - доля дороги;
    cs - снег в кронах (аэрофото: лес по нему не ставится - серо-снежные крапины вместо летней зелени; снимки 13,7 / 23 м - 0, по ним forest.js ищет кроны)"""
    bl = ndimage.gaussian_filter(L, blur_px)
    t = np.clip(L / np.maximum(bl, 1e-4), 0.7, 1.25)                   # рисунок снимка: колеи, межи, кочки, тени
    sh = np.clip((bl - L) / np.maximum(bl, 1e-4), 0, 1)                 # тень на снегу (от домов, деревьев, склона) - темнее и холоднее
    # снег со светотенью снимка (Mark 2026-12-07: «неестественные» - была ровная белая заливка, кварталы и поля без рисунка)
    snow = SNOW * (0.7 + 0.3 * np.clip(t, 0.6, 1.25))[..., None] * (1 - 0.42 * sh)[..., None] * (1 + np.array([-0.06, -0.02, 0.05], np.float32) * sh[..., None])
    mx, mn = l.max(-1), l.min(-1); neu = (1 - sstep(0.12, 0.25, (mx - mn) / np.maximum(mx, 1e-3))) * sstep(0.04, 0.1, L) * (1 - sstep(0.3, 0.5, L))
    snow = snow * (1 - 0.3 * neu)[..., None]                            # серое мощёное (улицы, дворы, площадки) - притоптанный снег, темнее полей
    crown = l * np.array([0.82, 0.92, 0.88], np.float32) * 0.6           # хвоя зимой: темнее («газон» летнего снимка); зелень G/((R+B)/2) не ниже -
    crown = crown + SNOW * (0.12 * np.clip((t - 1.12) * 8, 0, 1))[..., None]  # по ней лес встаёт (forest.js treeK); снег на ветвях - редкие крапины
    if cs > 0:   # аэрофото: по нему forest.js тоже ставит деревья (satAt - кольцо tOrt): кроны темнее при той же зелени, снег - редкими пятнами
        crown = crown * 0.7
        tb = ndimage.gaussian_filter(t, 1.2)
        sk = cs * np.clip((tb - 1.03) * 5.0, 0, 1)[..., None]
        crown = crown * (1 - sk) + SNOW * 0.85 * sk
    if decid is not None:                                               # голые лиственные кроны: серо-бурые, между ветвями - снег
        bare = (L[..., None] * np.array([1.15, 1.0, 0.9], np.float32) * 1.4)
        crown = crown * (1 - decid[..., None]) + (bare * 0.55 + SNOW * 0.45) * decid[..., None]
    out = snow * (1 - tk[..., None]) + crown * tk[..., None]
    rock = sstep(0.75, 1.0, slope)[..., None] * (1 - tk[..., None])     # крутые скалы: камень, снег - в трещинах и на полках
    out = out * (1 - rock) + (l * 1.1 * 0.6 + SNOW * 0.4) * rock
    if road is not None:                                                # расчищенная дорога, кромка - наметённый снег
        asph = np.array([0.055, 0.056, 0.06], np.float32) * (0.85 + 0.3 * t)[..., None]
        out = out * (1 - road[..., None]) + asph * road[..., None]
    if wet is not None: out = out * (1 - wet[..., None]) + (l * 0.45 + np.array([0.01, 0.028, 0.035], np.float32) * 0.55) * wet[..., None]   # под водой - снимок, притушенный к холодной глубокой воде (летняя бирюза зимой давала молочное озеро)
    return np.clip(out, 0, 1)

def keep_summer(paths):
    os.makedirs(SUM, exist_ok=True)
    for p in paths:
        q = os.path.join(SUM, os.path.relpath(p, WS))
        if not os.path.exists(q): os.makedirs(os.path.dirname(q), exist_ok=True); shutil.copy(p, q)
    return [os.path.join(SUM, os.path.relpath(p, WS)) for p in paths]

def colour():
    FAR = None
    HZ, P, _, _, WOOD = zone_masks(); B = 8                  # доля леса BD TOPO в клетке 16 м - в зоне IGN кроны только там
    WF = WOOD[:WOOD.shape[0] // B * B, :WOOD.shape[1] // B * B].reshape(WOOD.shape[0] // B, B, -1, B).mean((1, 3)).astype(np.float32) / 255
    for name, ext in (('colour_4096.png', half), ('colour_near_4096.png', J['near']['half'])):
        src, = keep_summer([f'{WS}/{name}'])
        im = Image.open(src); a = np.asarray(im).astype(np.float32) / 255; rgb, alpha = a[..., :3], (a[..., 3:] if a.shape[2] == 4 else None)
        S = rgb.shape[0]; px = 2 * ext / S
        l = rgb ** 2.2; tk, L = treek(l)
        c = (np.arange(S) + 0.5) * px - ext; ZZ, XX = np.meshgrid(c, c, indexing='ij')
        wf = ndimage.map_coordinates(ndimage.uniform_filter(WF, max(1, int(round(px / (P * B))))), [(ZZ + HZ) / (P * B) - 0.5, (XX + HZ) / (P * B) - 0.5], order=1, mode='nearest')
        inz = sstep(0, 400, np.minimum(HZ - np.abs(XX), HZ - np.abs(ZZ)))
        tk = tk * (1 - inz + inz * np.clip(wf * 1.6, 0, 1))
        sl = world_at(SLW, XX, ZZ)
        out = winter(l, tk, L, sl, blur_px=max(1.0, 40 / px), wet=np.clip(world_at(WW, XX, ZZ) * 1.5 - 0.25, 0, 1))
        if FAR is None: FAR = (out, S, 2 * ext / S, ext)
        else:   # ближний снимок (13,7 м) к своему краю - тоном дальнего (23 м): квадрат был виден на горах бирюзовым пятном
            fo, fS, fpx, fe = FAR
            fu = np.stack([ndimage.map_coordinates(fo[..., ch], [(ZZ + fe) / fpx - 0.5, (XX + fe) / fpx - 0.5], order=1, mode='nearest') for ch in range(3)], -1)
            sg = (600 / px, 600 / px, 0); rt = np.clip((ndimage.gaussian_filter(fu, sg) + 1e-3) / (ndimage.gaussian_filter(out, sg) + 1e-3), 0.4, 2.5)
            e = np.minimum(ext - np.abs(XX), ext - np.abs(ZZ)); wgt = 1 - sstep(0, 6000, e)
            out = np.clip(out * rt ** wgt[..., None], 0, 1)
        o8 = (out ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)
        if alpha is not None:
            # ГЭС (bake.py, сцена на 5694, 3046): береговая карта WorldCover помнит настоящую земляную насыпь - перед стеной сцены (вода мира,
            # дно срезано) она давала сушу: вода отбрасывалась, виден был снежный срез дна плоским пятном; за стеной (нижний бьеф - суша мира) - воду.
            # В рамке ГЭС берег - по воде мира, к краю рамки (150 м) - плавно к WorldCover
            box = np.clip(np.minimum(800 - np.abs(XX - 5694.5), 560 - np.abs(ZZ - 3046.1)) / 150, 0, 1)
            if box.max() > 0:
                M = np.where(box > 0, world_at(WW, XX, ZZ) > 0.3, alpha[..., 0] > 0.5)
                sd = np.clip((ndimage.distance_transform_edt(M) - ndimage.distance_transform_edt(~M)) * px, -120, 120)
                alpha = alpha * (1 - box[..., None]) + (0.5 + sd / 240)[..., None] * box[..., None]
            o8 = np.dstack([o8, (np.clip(alpha[..., 0], 0, 1) * 255 + 0.5).astype(np.uint8)])
        Image.fromarray(o8).save(f'{WS}/{name}'); log(f'{name}: {S}², {px:.1f} м/пикс., кроны {tk.mean() * 100:.1f} %')

def zone_masks():
    """лиственный лес и дороги BD TOPO на сетке 2 м всей зоны IGN (±16,4 км) - как маски uint8"""
    from rasterio import features
    from rasterio.transform import Affine
    HZ, P = 16400.0, 2.0; M = int(2 * HZ / P); TR = Affine(P, 0, -HZ, 0, -P, HZ)
    sh = []
    for f in json.load(open(f'{DATA}/zone_de_vegetation.json'))['f']:
        if f['p'].get('nature') == 'Forêt fermée de feuillus' and f['g'] and f['g']['t'] == 'pg':
            for poly in f['g']['c']: sh.append(({'type': 'Polygon', 'coordinates': [[(x, -z) for x, z in r] for r in poly]}, 255))
    DEC = features.rasterize(sh, out_shape=(M, M), transform=TR, fill=0, dtype='uint8')
    # лес вообще (все леса, рощи, живые изгороди, сады): летние тёмные поля снимка treek принимал за кроны - на снегу выходили тёмные пятна
    WOODN = ('Haie', 'Bois', 'Forêt ouverte', 'Lande ligneuse', 'Forêt fermée mixte', 'Forêt fermée de conifères', 'Forêt fermée de feuillus', 'Verger', 'Peupleraie')
    sh = [({'type': 'Polygon', 'coordinates': [[(x, -z) for x, z in r] for r in poly]}, 255)
          for f in json.load(open(f'{DATA}/zone_de_vegetation.json'))['f'] if f['p'].get('nature') in WOODN and f['g'] and f['g']['t'] == 'pg' for poly in f['g']['c']]
    WOOD = ndimage.grey_dilation(features.rasterize(sh, out_shape=(M, M), transform=TR, fill=0, dtype='uint8'), size=5)   # +4 м: кроны за кромкой
    RW = {'1': 9.0, '2': 7.5, '3': 6.5, '4': 5.5}
    sh = []
    for f in json.load(open(f'{DATA}/troncon_de_route.json'))['f']:
        p, g = f['p'], f['g']; im = str(p.get('importance'))
        if im not in RW or not g or g['t'] != 'ln' or str(p.get('position_par_rapport_au_sol')) not in ('0', 'None'): continue
        w = float(p.get('largeur_de_chaussee') or RW[im])
        for l in g['c']: sh.append(({'type': 'LineString', 'coordinates': [(x, -z) for x, z in l]}, max(1, min(8, int(round(w / P / 2))))))
    RD = features.rasterize(sh, out_shape=(M, M), transform=TR, fill=0, dtype='uint8', all_touched=True)   # полуширина в пикселях
    log(f'маски зоны {M}²: лиственный лес {(DEC > 0).mean() * 100:.1f} %, лес всего {(WOOD > 0).mean() * 100:.1f} %, дороги {(RD > 0).mean() * 100:.2f} %')
    return HZ, P, DEC, RD, WOOD

def ortho(fine=False):
    T = J['orthoF' if fine else 'orthoT']; od = 'ortho-f' if fine else 'ortho'
    files = sorted(glob.glob(f'{WS}/{od}/*.webp')); srcs = keep_summer(files)
    HZ, P, DEC, RD, WOOD = zone_masks()
    # дорога - расстояние до оси меньше полуширины (растр полуширины → расширение по ней)
    rdist = ndimage.distance_transform_edt(RD == 0) * P; hw = ndimage.grey_dilation(RD, size=17).astype(np.float32) * P
    ROAD = np.clip((hw + 1.0 - rdist) / 2.0, 0, 1).astype(np.float32)          # мягкая кромка 2 м
    del rdist, hw
    tile, px = T['tile'], T['px']; mpp = tile / px
    for k, (src, dst) in enumerate(zip(srcs, files)):
        i, j = map(int, os.path.basename(dst)[:-5].split('_'))
        x0, z0 = T['x0'] + i * tile, T['z0'] + j * tile
        l = (np.asarray(Image.open(src).convert('RGB')).astype(np.float32) / 255) ** 2.2
        tk, L = treek(ndimage.uniform_filter(l, (3, 3, 1)) if fine else l)
        c = (np.arange(px) + 0.5) * mpp; ZZ, XX = np.meshgrid(z0 + c, x0 + c, indexing='ij')
        sl = world_at(SLW, XX, ZZ)
        inz = (np.abs(XX) < HZ - 1) & (np.abs(ZZ) < HZ - 1)
        mi, mj = np.clip(((XX + HZ) / P).astype(int), 0, DEC.shape[1] - 1), np.clip(((ZZ + HZ) / P).astype(int), 0, DEC.shape[0] - 1)
        dec = np.where(inz, DEC[mj, mi] / 255.0, 0).astype(np.float32); rd = np.where(inz, ROAD[mj, mi], 0).astype(np.float32)
        wd = np.where(inz, WOOD[mj, mi] / 255.0, 1).astype(np.float32)
        if fine: dec = ndimage.gaussian_filter(dec, 4); rd = ndimage.gaussian_filter(rd, 2); wd = ndimage.gaussian_filter(wd, 3)
        tk = tk * wd
        out = winter(l, tk, L, sl, decid=dec, road=rd, blur_px=(24 if fine else 6), wet=np.clip(world_at(WW, XX, ZZ) * 1.5 - 0.25, 0, 1), cs=0.6)
        if fine:   # тон крупнее ~6 м - как у зимнего снимка 2 м на этом месте: квадраты 0,25 м вокруг целей выходили светлее и площе (видна граница)
            TC = J['orthoT']; ci, cj = int((x0 - TC['x0']) // TC['tile']), int((z0 - TC['z0']) // TC['tile']); cpath = f'{WS}/ortho/{ci}_{cj}.webp'
            if os.path.exists(cpath):
                cm = TC['tile'] / TC['px']; ox, oz = int(round((x0 - TC['x0'] - ci * TC['tile']) / cm)), int(round((z0 - TC['z0'] - cj * TC['tile']) / cm)); m = int(round(tile / cm))
                cc = (np.asarray(Image.open(cpath).convert('RGB')).astype(np.float32) / 255) ** 2.2
                cu = ndimage.zoom(cc[oz:oz + m, ox:ox + m], (px / m, px / m, 1), order=1)
                if cu.shape == out.shape:
                    sg = (24, 24, 0); out = np.clip(out * np.clip((ndimage.gaussian_filter(cu, sg) + 1e-3) / (ndimage.gaussian_filter(out, sg) + 1e-3), 0.5, 1.8), 0, 1)
        Image.fromarray((out ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)).save(dst, quality=82, method=5)
        if k % 200 == 0: log(f'{od}: {k}/{len(files)}')
    log(f'{od}: готово, плиток {len(files)}')

def far():
    """дальний цвет из зимнего аэрофото (Mark 2026-12-07 с iPhone: «дальние зелёные, а вблизи переходят в заснеженные»): в зоне плиток ortho 2 м
    colour_near и colour_4096 собираются из самих зимних плиток (уменьшены до 8 м, среднее в линейном цвете) - даль по определению совпадает
    с ближним; за зоной - Sentinel, приведённый к тону плиток у края (отношение размытых ~1 км, протянутое наружу и гаснущее за 8 км).
    Запуск после ortho (зимние плитки уже готовы); colour снова - сначала colour, потом far."""
    T = J['orthoT']; tile, px, NT = T['tile'], T['px'], T['n']; R = 4; q = px // R; mpp = tile / q   # мозаика 8 м
    MOS = np.zeros((NT * q, NT * q, 3), np.float32); OK = np.zeros((NT * q, NT * q), bool)
    for f in glob.glob(f'{WS}/ortho/*.webp'):
        i, j = map(int, os.path.basename(f)[:-5].split('_'))
        if not (0 <= i < NT and 0 <= j < NT): continue
        l = (np.asarray(Image.open(f).convert('RGB')).astype(np.float32) / 255) ** 2.2
        MOS[j * q:(j + 1) * q, i * q:(i + 1) * q] = l.reshape(q, R, q, R, 3).mean((1, 3)); OK[j * q:(j + 1) * q, i * q:(i + 1) * q] = True
    log(f'far: мозаика {MOS.shape[0]}², {mpp:.0f} м/пикс., плиток {OK.sum() // (q * q)}')
    E = ndimage.distance_transform_edt(OK) * mpp                                   # до края зоны плиток, м
    for name, ext in (('colour_near_4096.png', J['near']['half']), ('colour_4096.png', half)):
        im = Image.open(f'{WS}/{name}'); a = np.asarray(im).astype(np.float32) / 255; rgb, alpha = a[..., :3], (a[..., 3:] if a.shape[2] == 4 else None)
        S = rgb.shape[0]; cp = 2 * ext / S; l = rgb ** 2.2
        c = (np.arange(S) + 0.5) * cp - ext; ZZ, XX = np.meshgrid(c, c, indexing='ij')
        gi, gj = (XX - T['x0']) / mpp - 0.5, (ZZ - T['z0']) / mpp - 0.5
        sm = max(0.0, cp / mpp / 2 - 0.5)                                            # пред-размытие под шаг снимка (без ряби)
        mos = np.stack([ndimage.map_coordinates(ndimage.gaussian_filter(MOS[..., ch], sm) if sm > 0.3 else MOS[..., ch], [gj, gi], order=1, mode='nearest') for ch in range(3)], -1)
        e = ndimage.map_coordinates(E, [gj, gi], order=1, mode='constant', cval=0.0)
        w = sstep(0, 1500, e)                                                         # внутри зоны - плитки, к краю за 1,5 км - Sentinel
        # за зоной: цвет Sentinel переносится по квантилям каждого канала, снятым там, где есть и плитки, и снимок (тёмная зелень леса Sentinel →
        # серо-тёмный зимний лес плиток, снег → снег); средний тон по области этого не давал - леса за краем оставались зелёными со швом
        inn = e > 1500; Q = np.linspace(0, 1, 257); lw = np.array([0.3, 0.59, 0.11], np.float32)
        Ls, Lm = l @ lw, mos @ lw
        qs, qm = np.quantile(Ls[inn], Q), np.quantile(Lm[inn], Q); qs = np.maximum.accumulate(qs + np.arange(257) * 1e-7)
        L2 = np.interp(Ls, qs, qm)                                                    # яркость - по квантилям
        bins = np.clip((np.sqrt(Lm[inn]) * 24).astype(int), 0, 23); cm = np.ones((24, 3), np.float32)   # оттенок - средний у плиток той же яркости
        chm = mos[inn] / np.maximum(Lm[inn], 1e-4)[:, None]
        for k in range(24):
            sel = bins == k
            if sel.sum() > 50: cm[k] = chm[sel].mean(0)
        own = l / np.maximum(Ls, 1e-4)[..., None]
        sen = np.clip(L2[..., None] * (cm[np.clip((np.sqrt(L2) * 24).astype(int), 0, 23)] * 0.8 + own * 0.2), 0, 1)
        out = mos * w[..., None] + sen * (1 - w[..., None])
        o8 = (np.clip(out, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)
        if alpha is not None: o8 = np.dstack([o8, (np.clip(alpha[..., 0], 0, 1) * 255 + 0.5).astype(np.uint8)])
        Image.fromarray(o8).save(f'{WS}/{name}'); log(f'far: {name} - из плиток {(w > 0.99).mean() * 100:.0f} % снимка')

if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what in ('colour', 'all'): colour()
    if what in ('ortho', 'all') and 'orthoT' in J: ortho(False)
    if what in ('ortho-f', 'all') and 'orthoF' in J: ortho(True)
    if what in ('far', 'all') and 'orthoT' in J: far()
