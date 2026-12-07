# «Северный рубеж» на реальной земле (tools/north/PLAN.md, шаг 3): места объектов-целей зимней карты (сцены city.js SITES *_w) на реальной
# земле у Серр-Понсона - ровные открытые площадки без воды, построек BD TOPO, крупных дорог и ж/д, каждая в своём районе и со своим
# характером: аэродром - у реальной полосы Гап-Таллар, ГЭС - у реальной плотины, ж/д узел - вдоль линии Гап - Бриансон, склад ГСМ - на
# берегу водохранилища, арсенал - на дне ущелья, КП - в высокогорной котловине, РЛС - на вершине, военный городок - у Гапа.
# ry - поворот сцены (кратно π/2; сцена ж/д узла вдоль линии, плотина поперёк реки): w, d в записи - уже в осях мира.
# Пишет tools/north/data/sites.json {key: {x, z, h, w, d, ry?, ...}} и обзор sites.png; bake.py выравнивает площадки, map-north.js ставит сцены.
#   /usr/bin/python3 tools/north/sites.py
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
LAKEM = _lab == int(np.argmax(_sz))                      # водохранилище Серр-Понсон - самая большая вода зоны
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

# ── аэродром Гап-Таллар (LFNA 02/20, BD TOPO piste_d_aerodrome): сцена site_air_w - восточнее полосы (кромка сцены x −230 от её нуля, рулёжки до кромки),
# укрытия к полосе на запад; полоса - зона урона, курс по торцам OurAirports
A0 = np.array([-12960.0, 0.0]); A1 = A0.copy()
from rasterio.warp import transform as rtf
from rasterio.crs import CRS
CW = CRS.from_proj4('+proj=tmerc +lat_0=44.5 +lon_0=6.2 +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs')
def ll(lon, lat): xs, ys = rtf(CRS.from_epsg(4326), CW, [lon], [lat]); return np.array([xs[0], -ys[0]])
A0, A1 = ll(6.03391, 44.449718), ll(6.03914, 44.457359)      # торцы 02 и 20
ac, ad = (A0 + A1) / 2, A1 - A0; aL = float(np.hypot(*ad)); hdg = (math.degrees(math.atan2(ad[0], -ad[1])) + 360) % 360
seg = np.array([A0 + ad * t for t in np.linspace(-0.1, 1.1, 60)])
def rot(lx, lz, ry): c, sn = math.cos(ry), math.sin(ry); return lx * c + lz * sn, -lx * sn + lz * c   # как rotation.y three.js: местные → мировые
def wd(w, d, ry): return (w, d) if abs(math.sin(ry)) < 0.5 else (d, w)
def s_air_for(ry):
    def f(x, z, lo, hi, md, b):
        if hi - lo > 25: return None
        ex, ez = rot(-290, 0, ry); kx, kz = x + ex, z + ez          # середина кромки сцены со стороны полосы (местный запад)
        nx, nz = rot(1, 0, ry)                                     # внутрь сцены
        d = np.hypot(seg[:, 0] - kx, seg[:, 1] - kz).min()
        side = ((seg[:, 0] - kx) * nx + (seg[:, 1] - kz) * nz)      # полоса - снаружи кромки (отрицательно)
        if side.max() > -40: return None
        return (hi - lo) * 1.5 + b * 400 + d / 10
    return f
best = None
for ry in (0.0, math.pi):
    try:
        w, d = wd(580, 1100, ry); taken0 = list(taken)
        r = search('w_air ry %.2f' % ry, w, d, (float(ac[0]), float(ac[1])), 1800, s_air_for(ry), G=25, far=0)
        taken[:] = taken0
        lo, hi, md = hstat(r[0], r[1], w, d); sc = (hi - lo)
        if best is None or sc < best[0]: best = (sc, ry, r)
    except SystemExit as e: print(e)
sc, ry, (x, z, h) = best; taken.append((x, z))
out['w_air'] = {'x': x, 'z': z, 'h': h, 'w': wd(580, 1100, ry)[0], 'd': wd(580, 1100, ry)[1], 'ry': ry, 'rwy': {'x': round(float(ac[0]), 1), 'z': round(float(ac[1]), 1), 'L': round(aL), 'W': 30, 'hdg': round(hdg, 1)}}
print('w_air выбран: ry', ry, out['w_air'])

# ── РЛС на вершине: Монт-Коломби (1734 м, над Гапом, Шоржем и плотиной; на вершине - настоящие ретрансляторы) - площадка срезается bake.py на 8 м
def peak(c, r):
    cx, cz = c; i0, i1, j0, j1 = ij(cx, cz, 2 * r, 2 * r); a = H[j0:j1, i0:i1]; j, i = np.unravel_index(np.argmax(a), a.shape)
    return float(GX[i0 + i]), float(GX[j0 + j]), float(a[j, i])
px, pz, ph = peak((1550.0, 470.0), 600)
taken.append((px, pz)); out['w_radar'] = {'x': px, 'z': pz, 'h': round(ph - 8, 2), 'w': 120, 'd': 100, 'peak': 1}
print(f'w_radar: ({px:.0f}, {pz:.0f}) вершина {ph:.0f} м')

# ── военный городок у Гапа (4-й егерский полк): ровное открытое место на окраине
GAP = ll(6.0786, 44.5594)
x, z, h = search('w_garr', 430, 390, tuple(GAP), 4500, lambda x, z, lo, hi, md, b: (hi - lo) + b * 300 + math.hypot(x - GAP[0], z - GAP[1]) / 300)
out['w_garr'] = {'x': x, 'z': z, 'h': h, 'w': 430, 'd': 390}

# ── ж/д узел вдоль линии Гап - Бриансон: сцена (x −160…+240 от нуля, пути на западе: x −60…−150) повёрнута так, чтобы пути шли вдоль линии
# (ry = ±π/2 - вдоль x); реальная линия - снаружи кромки сцены со стороны путей, в 20-60 м
def s_rail_for(ry):
    def f(x, z, lo, hi, md, b):
        if hi - lo > RAIL_RG: return None
        kx, kz = rot(-200, 0, ry)
        d = max(at(DR, x + kx + q * math.sin(ry), z + kz + q * math.cos(ry)) for q in (-450, 0, 450))   # вдоль путей (местная z)
        cx, cz = rot(-120, 0, ry)
        if d > RAIL_D or at(DR, x + cx, z + cz) < 25: return None
        return (hi - lo) * 1.5 + b * 300 + d
    return f
RAIL_RG, RAIL_D = [float(v) for v in os.environ.get('RAIL', '30,60').split(',')]
best = None
for ry in (math.pi / 2, -math.pi / 2):
    w, d = wd(400, 1200, ry); fo = rot(40, 0, ry)
    try:
        taken0 = list(taken); r = search('w_rail ry %.2f' % ry, w, d, tuple(ll(6.15, 44.555)), 11000, s_rail_for(ry), far=2500, water_pad=60, foot=(fo[0], fo[1], w, d)); taken[:] = taken0
        lo, hi, md = hstat(r[0] + fo[0], r[1] + fo[1], w, d)
        if best is None or hi - lo < best[0]: best = (hi - lo, ry, r)
    except SystemExit as e: print(e)
sc, ry, (x, z, h) = best; taken.append((x, z))
out['w_rail'] = {'x': x, 'z': z, 'h': h, 'w': wd(480, 1200, ry)[0], 'd': wd(480, 1200, ry)[1], 'ry': ry}
print('w_rail выбран: ry', ry, out['w_rail'])

# ── склад ГСМ на берегу водохранилища: береговая насосная сцены (shore: x +100, z +212 от нуля) - у воды, поворот - любой из четырёх
LAKE = ll(6.33, 44.53)
FUEL_RG, FUEL_D = [float(v) for v in os.environ.get('FUEL', '30,90').split(',')]
def s_fuel_for(ry):
    def f(x, z, lo, hi, md, b):
        if hi - lo > FUEL_RG: return None
        sx, sz = rot(100, 300, ry); dn = at(DW, x + sx, z + sz)
        if dn > FUEL_D: return None
        return (hi - lo) * 1.2 + b * 300 + dn / 10 + math.hypot(x - LAKE[0], z - LAKE[1]) / 3000
    return f
best = None
for ry in (0.0, math.pi / 2, math.pi, -math.pi / 2):
    w, d = wd(600, 480, ry)
    try:
        taken0 = list(taken); r = search('w_fuel ry %.2f' % ry, w, d, tuple(LAKE), 11000, s_fuel_for(ry), water_pad=40); taken[:] = taken0
        lo, hi, md = hstat(r[0], r[1], w, d)
        if best is None or hi - lo < best[0]: best = (hi - lo, ry, r)
    except SystemExit as e: print(e)
sc, ry, (x, z, h) = best; taken.append((x, z))
out['w_fuel'] = {'x': x, 'z': z, 'h': h, 'w': wd(600, 480, ry)[0], 'd': wd(600, 480, ry)[1], 'ry': ry}
print('w_fuel выбран: ry', ry, out['w_fuel'])

# ── арсенал в ущелье: дно долины глубоко ниже окрестных гребней (медиана 3 км выше на 250+ м), ровное
def s_ammo(x, z, lo, hi, md, b):
    env = hstat(x, z, 3000, 3000)[1]
    if env - md < 300: return None
    return (hi - lo) * 1.5 + b * 300 - (env - md) * 0.05
x, z, h = search('w_ammo', 560, 470, (0.0, 6000.0), 10000, s_ammo, G=50)
out['w_ammo'] = {'x': x, 'z': z, 'h': h, 'w': 560, 'd': 470}

# ── командный пункт в высокогорной котловине (Шансор, плато Байяр): выше 1200 м, ровно, вокруг выше
def s_cp(x, z, lo, hi, md, b):
    if md < 1150: return None
    env = hstat(x, z, 2500, 2500)[1]
    return (hi - lo) * 1.5 + b * 300 - (env - md) * 0.02 - md * 0.005
x, z, h = search('w_cp', 560, 500, tuple(ll(6.17, 44.62)), 7000, s_cp, G=50)
out['w_cp'] = {'x': x, 'z': z, 'h': h, 'w': 560, 'd': 500}

# ── ГЭС у плотины Серр-Понсон: в записи - только место реальной плотины (ось гребня по BD TOPO), сцену ставит bake.py / map-north.js
dam = [f for f in json.load(open(f'{DATA}/construction_surfacique.json'))['f'] if f['p'].get('nature') == 'Barrage']
if dam:
    r = np.array(dam[0]['g']['c'][0][0]); out['w_dam'] = {'x': round(float(r[:, 0].mean()), 1), 'z': round(float(r[:, 1].mean()), 1), 'real': 1,
        'box': [round(float(r[:, 0].min())), round(float(r[:, 1].min())), round(float(r[:, 0].max())), round(float(r[:, 1].max()))]}
    print('w_dam (реальная плотина):', out['w_dam'])

json.dump(out, open(f'{DATA}/sites.json', 'w'), ensure_ascii=False, indent=1)
# обзор: рельеф, вода, постройки, дороги, рамки
s = 4; n = N // s; hh = H[::s, ::s][:n, :n]
gx, gz = np.gradient(hh, ST * s); shd = np.clip(0.75 + (-gx + gz) * 0.8, 0.25, 1.25)
g = np.clip((hh - 550) / 9 + 70, 0, 255) * shd; im = np.stack([g, g, g], -1)
im[RM[::s, ::s][:n, :n]] = [230, 230, 200]; im[RAIL[::s, ::s][:n, :n]] = [230, 40, 230]; im[BM[::s, ::s][:n, :n]] = [200, 90, 60]; im[WM[::s, ::s][:n, :n]] = [40, 90, 200]
I = Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)); dr = ImageDraw.Draw(I)
for k, o in out.items():
    w, d = o.get('w', 600), o.get('d', 600); X, Z = (o['x'] + HALF) / ST / s, (o['z'] + HALF) / ST / s
    dr.rectangle([X - w / 2 / ST / s, Z - d / 2 / ST / s, X + w / 2 / ST / s, Z + d / 2 / ST / s], outline=(255, 255, 0), width=2); dr.text((X + 10, Z), k, fill=(255, 255, 0))
I.save(f'{DATA}/sites.png')
