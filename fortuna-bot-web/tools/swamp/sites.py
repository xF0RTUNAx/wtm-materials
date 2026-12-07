# «Туманная топь» на реальной земле (tools/swamp/PLAN.md, шаг 5): места объектов-целей осенней карты (ключи map-autumn.js - на них задания и обучение,
# сцены city.js SITES *_a) на реальной земле Монт-д'Аре - ровные открытые площадки без воды, построек BD TOPO и крупных дорог, каждая у своего
# реального места: РЛС «Лысая гора» - вершина Рок-Тредюдон (настоящая телемачта), КП «Погост» (заброшенный монастырь) - у аббатства Релек,
# гарнизон «Пугало» - деревня Ботмёр на краю топи, склад ГСМ «Болотный огонь» - у бывшей АЭС Бреннилис на берегу озера Сен-Мишель (торфяник Йен-Элез),
# вертолётная площадка «Ведьмина поляна» - пустошь у каменных рядов «Свадьба камней» под горой Сен-Мишель, рембаза «Костяной овраг» - дно долины Элез
# ниже озера, склад «Фонарь Джека» (бывшая ферма) - бокаж к югу, у Локеффре. Источники: IGN RGE ALTI, BD TOPO (© IGN, Licence Ouverte Etalab 2.0).
# Пишет tools/swamp/data/sites.json {key: {x, z, h, w, d, ...}} и обзор sites.png (рамки, подписи)
#   /usr/bin/python3 tools/swamp/sites.py
import os, json, math
import numpy as np
from scipy import ndimage
from rasterio import features
from rasterio.transform import Affine
from PIL import Image, ImageDraw

D = os.path.dirname(os.path.abspath(__file__)); DATA = f'{D}/data'
J = json.load(open(f'{DATA}/height10.json')); N, HALF, ST = J['n'], J['half'], J['step']
H = np.fromfile(f'{DATA}/height10.f32', np.float32).reshape(N, N)
TR = Affine(ST, 0, -HALF - ST / 2, 0, -ST, HALF + ST / 2)
GX = -HALF + np.arange(N) * ST

def feats(name, filt, kind):
    sh = []
    for f in json.load(open(f'{DATA}/{name}.json'))['f']:
        g = f['g']
        if not g or not filt(f['p']): continue
        if kind == 'pg' and g['t'] == 'pg':
            for poly in g['c']: sh.append(({'type': 'Polygon', 'coordinates': [[(x, -z) for x, z in r] for r in poly]}, 1))
        if kind == 'ln' and g['t'] == 'ln':
            for l in g['c']: sh.append(({'type': 'LineString', 'coordinates': [(x, -z) for x, z in l]}, 1))
    return sh
def rast(sh, all_touched=False): return features.rasterize(sh, out_shape=(N, N), transform=TR, fill=0, dtype='uint8', all_touched=all_touched).astype(bool) if sh else np.zeros((N, N), bool)
WM = rast(feats('surface_hydrographique', lambda p: p.get('persistance') == 'Permanent' and str(p.get('position_par_rapport_au_sol')) == '0', 'pg'))
BM = rast(feats('batiment', lambda p: True, 'pg'))
RAIL = rast(feats('troncon_de_voie_ferree', lambda p: str(p.get('position_par_rapport_au_sol')) == '0', 'ln'), True)
RM = ndimage.binary_dilation(rast(feats('troncon_de_route', lambda p: str(p.get('importance')) in '123' and p.get('nature') != 'Sentier', 'ln'), True), iterations=2) | ndimage.binary_dilation(RAIL, iterations=2)
SL = np.hypot(*np.gradient(H, ST))
_lab, _nl = ndimage.label(WM); _sz = np.bincount(_lab.ravel()); _sz[0] = 0
LAKEM = _lab == int(np.argmax(_sz))                      # озеро Сен-Мишель (водохранилище) - самая большая вода зоны
DW = ndimage.distance_transform_edt(~LAKEM) * ST        # до водохранилища
DR = ndimage.distance_transform_edt(~RAIL) * ST         # до ж/д
print(f'вода {WM.mean() * 100:.2f} %, постройки {BM.mean() * 100:.2f} %, дороги и ж/д {RM.mean() * 100:.2f} %')

def integ(a): s = np.zeros((N + 1, N + 1)); s[1:, 1:] = a.astype(float).cumsum(0).cumsum(1); return s
SW, SB, SR = integ(WM), integ(BM), integ(RM)
def ij(x, z, w, d):
    i0, i1 = int((x - w / 2 + HALF) / ST), int((x + w / 2 + HALF) / ST); j0, j1 = int((z - d / 2 + HALF) / ST), int((z + d / 2 + HALF) / ST)
    return max(0, i0), min(N, i1), max(0, j0), min(N, j1)
def rect(S, x, z, w, d):
    i0, i1, j0, j1 = ij(x, z, w, d); return (S[j1, i1] - S[j0, i1] - S[j1, i0] + S[j0, i0]) / max(1, (i1 - i0) * (j1 - j0))
def hstat(x, z, w, d):
    i0, i1, j0, j1 = ij(x, z, w, d); a = H[j0:j1, i0:i1]; return float(np.percentile(a, 5)), float(np.percentile(a, 95)), float(np.median(a))
def at(A, x, z): return A[min(N - 1, max(0, int(round((z + HALF) / ST)))), min(N - 1, max(0, int(round((x + HALF) / ST))))]

out, taken = {}, []
def search(key, w, d, c, r, score, G=50, far=2500, lim=15000, water_pad=100, foot=None):
    """foot = (ox, oz, w, d) - занятая сценой рамка относительно нуля (по умолчанию - вся w × d)"""
    best = None; cx, cz = c
    for z in np.arange(cz - r, cz + r + 1, G):
        for x in np.arange(cx - r, cx + r + 1, G):
            if abs(x) + w / 2 > lim or abs(z) + d / 2 > lim or (x - cx) ** 2 + (z - cz) ** 2 > r * r: continue
            if any(math.hypot(x - tx, z - tz) < far for tx, tz in taken): continue
            fx, fz, fw, fd = (x + foot[0], z + foot[1], foot[2], foot[3]) if foot else (x, z, w, d)
            if rect(SW, fx, fz, fw + water_pad, fd + water_pad) > 0: continue
            b = rect(SB, fx, fz, fw, fd)
            if b > 0.015 or rect(SR, fx, fz, fw, fd) > 0: continue
            lo, hi, md = hstat(fx, fz, fw, fd)
            s = score(x, z, lo, hi, md, b)
            if s is not None and (best is None or s < best[0]): best = (s, x, z, md, hi - lo, b)
    if best is None: raise SystemExit(f'{key}: места нет')
    s, x, z, md, rg, b = best; taken.append((x, z))
    print(f'{key}: ({x:.0f}, {z:.0f}) h {md:.1f}, перепад {rg:.1f} м, постройки {b * 100:.1f} %')
    return float(x), float(z), round(md, 2)

PLACES = {  # реальные места (BD TOPO zone_d_activite_ou_d_interet / вершины RGE ALTI), x - восток, z - юг, м
    'a_radar': ("Рок-Тредюдон (телемачта, 382 м)", (300.0, -6030.0)),
    'a_mon': ("аббатство Релек", (3379.0, -9617.0)),
    'a_vil': ("Ботмёр", (-3164.0, -2635.0)),
    'a_peat': ("бывшая АЭС Бреннилис", (529.0, 831.0)),
    'a_heli': ("«Свадьба камней» под горой Сен-Мишель", (-3551.0, 1527.0)),
    'a_wreck': ("долина Элез ниже озера", (4500.0, 2800.0)),
    'a_farm': ("бокаж у Локеффре", (1604.0, 4506.0)),
}
def near(c, k=300.0): return lambda x, z: math.hypot(x - c[0], z - c[1]) / k

# ── РЛС «Лысая гора»: вершина гряды Монт-д'Аре (Рок-Тредюдон) - площадка срезается bake.py на 8 м
def peak(c, r):
    cx, cz = c; i0, i1, j0, j1 = ij(cx, cz, 2 * r, 2 * r); a = H[j0:j1, i0:i1]; j, i = np.unravel_index(np.argmax(a), a.shape)
    return float(GX[i0 + i]), float(GX[j0 + j]), float(a[j, i])
px, pz, ph = peak(PLACES['a_radar'][1], 700)
taken.append((px, pz)); out['a_radar'] = {'x': px, 'z': pz, 'h': round(ph - 8, 2), 'w': 160, 'd': 120, 'peak': 1}
print(f'a_radar: ({px:.0f}, {pz:.0f}) вершина {ph:.0f} м')

def put(key, w, d, r, extra=None, k=300.0, **kw):
    c = PLACES[key][1]; nd = near(c, k)
    def sc(x, z, lo, hi, md, b):
        e = extra(x, z, lo, hi, md, b) if extra else 0.0
        return None if e is None else (hi - lo) * 1.5 + b * 300 + nd(x, z) + e
    x, z, h = search(key, w, d, c, r, sc, **kw)
    out[key] = {'x': x, 'z': z, 'h': h, 'w': w, 'd': d}

put('a_mon', 460, 380, 2000, k=80, far=2000)                     # КП «Погост»: монастырь - рядом с настоящим аббатством
put('a_vil', 350, 290, 2000, far=2000)                     # гарнизон «Пугало»: край деревни
def lake_near(x, z, lo, hi, md, b):                         # ГСМ у воды: насосная к озеру
    dn = at(DW, x, z); return None if dn > 450 else dn / 20
put('a_peat', 370, 480, 2500, lake_near, k=100, far=1500, water_pad=40)
put('a_heli', 520, 520, 3000, far=2000)
def valley(x, z, lo, hi, md, b):                            # дно долины: окрестности (2 км) выше на 50+ м
    env = hstat(x, z, 2000, 2000)[1]; return None if env - md < 50 else -(env - md) * 0.05
put('a_wreck', 430, 330, 3000, valley, far=2000, water_pad=60)
put('a_farm', 540, 450, 2500, k=120, far=2000)

for k, (nm, c) in PLACES.items(): out[k]['place'] = nm

json.dump(out, open(f'{DATA}/sites.json', 'w'), ensure_ascii=False, indent=1)
# обзор: осенний снимок зоны (world-arree/colour_near_4096.png, Sentinel-2) с рамками целей и подписями; без снимка - рельеф
from PIL import ImageFont
WAp = os.path.normpath(f'{D}/../../games/airdef/avia/world-arree'); OS = 1600; Z = 15000.0
try:
    NJ = json.load(open(f'{WAp}/world.json'))['near']; im = Image.open(f'{WAp}/colour_near_4096.png').convert('RGB'); px = 2 * NJ['half'] / im.width
    c0 = int((NJ['half'] - Z) / px); c1 = int((NJ['half'] + Z) / px); I = im.crop((c0, c0, c1, c1)).resize((OS, OS), Image.LANCZOS)
    I = Image.eval(I, lambda v: min(255, int(v * 1.5)))
except Exception as e:
    print('снимка нет:', e); I = Image.new('RGB', (OS, OS), (60, 60, 60))
dr = ImageDraw.Draw(I); sc = OS / (2 * Z)
try: F = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 22); FS = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 17)
except Exception: F = FS = ImageFont.load_default()
NAMES = {'a_radar': 'РЛС «Лысая гора»', 'a_mon': 'КП «Погост»', 'a_vil': 'Гарнизон «Пугало»', 'a_peat': 'Склад ГСМ «Болотный огонь»', 'a_heli': 'Вертолётная площадка «Ведьмина поляна»', 'a_wreck': 'Рембаза «Костяной овраг»', 'a_farm': 'Склад «Фонарь Джека»'}
for k, o in out.items():
    w, d = o.get('w', 600), o.get('d', 600); X, Zp = (o['x'] + Z) * sc, (o['z'] + Z) * sc
    dr.rectangle([X - w / 2 * sc, Zp - d / 2 * sc, X + w / 2 * sc, Zp + d / 2 * sc], outline=(255, 230, 0), width=3)
    t1, t2 = f"{k}  {NAMES.get(k, '')}", o.get('place', '')
    for dx, dy in ((-1, -1), (1, 1), (-1, 1), (1, -1)): dr.text((X + 14 + dx, Zp - 22 + dy), t1, font=F, fill=(0, 0, 0)); dr.text((X + 14 + dx, Zp + 2 + dy), t2, font=FS, fill=(0, 0, 0))
    dr.text((X + 14, Zp - 22), t1, font=F, fill=(255, 230, 0)); dr.text((X + 14, Zp + 2), t2, font=FS, fill=(255, 255, 255))
for i in range(-15, 16, 5):   # сетка 5 км
    g = (i * 1000 + Z) * sc; dr.line([(g, 0), (g, OS)], fill=(255, 255, 255), width=1); dr.line([(0, g), (OS, g)], fill=(255, 255, 255), width=1)
dr.text((10, OS - 30), 'Монт-д\'Аре, Бретань: зона ±15 км, сетка 5 км, север сверху. Снимок: Copernicus Sentinel-2 (осень), места: IGN BD TOPO, RGE ALTI', font=FS, fill=(255, 255, 255))
I.save(f'{DATA}/sites.png')
