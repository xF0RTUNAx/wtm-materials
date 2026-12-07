# «Речной узел» на реальной земле (tools/river/PLAN.md, шаг 5): места объектов-целей (сцены city.js SITES) на реальной земле -
# ровные открытые площадки без воды и почти без построек BD TOPO, в своём районе; военно-морская база - на восточном берегу Роны
# (вода к западу от площадки, берег почти по меридиану). Пишет tools/river/data/sites.json {key: {x, z, h, w, d}} и обзор sites.png;
# bake.py выравнивает площадки (высота h) и прорезает у базы акваторию, map-river.js ставит сцены.
#   /usr/bin/python3 tools/river/sites.py
import os, json, time
import numpy as np
from scipy import ndimage
from rasterio import features
from rasterio.transform import Affine
from PIL import Image, ImageDraw

D = os.path.dirname(os.path.abspath(__file__)); DATA = f'{D}/data'
J = json.load(open(f'{DATA}/height10.json')); N, HALF, ST = J['n'], J['half'], J['step']
H = np.fromfile(f'{DATA}/height10.f32', np.float32).reshape(N, N)
TR = Affine(ST, 0, -HALF - ST / 2, 0, -ST, HALF + ST / 2)
def rast(path, filt):
    sh = []
    for f in json.load(open(path))['f']:
        g = f['g']
        if not g or g['t'] != 'pg' or not filt(f['p']): continue
        for poly in g['c']: sh.append(({'type': 'Polygon', 'coordinates': [[(x, -z) for x, z in r] for r in poly]}, 1))
    return features.rasterize(sh, out_shape=(N, N), transform=TR, fill=0, dtype='uint8').astype(bool)
WM = rast(f'{DATA}/surface_hydrographique.json', lambda p: p.get('persistance') == 'Permanent' and str(p.get('position_par_rapport_au_sol')) == '0')
BM = rast(f'{DATA}/batiment.json', lambda p: True)
# крупные дороги (важность 1-3) и железные дороги - под площадку нельзя (сцены не перекрывают трассы)
def rastl(path, filt, r):
    sh = []
    for f in json.load(open(path))['f']:
        g = f['g']
        if g and g['t'] == 'ln' and filt(f['p']):
            for l in g['c']: sh.append(({'type': 'LineString', 'coordinates': [(x, -z) for x, z in l]}, 1))
    m = features.rasterize(sh, out_shape=(N, N), transform=TR, fill=0, dtype='uint8', all_touched=True).astype(bool)
    return ndimage.binary_dilation(m, iterations=r)
RM = rastl(f'{DATA}/troncon_de_route.json', lambda p: str(p.get('importance')) in '123' and p.get('nature') != 'Sentier', 2) | \
     rastl(f'{DATA}/troncon_de_voie_ferree.json', lambda p: p.get('nature') in ('Voie ferrée principale', 'LGV', 'Voie de service'), 2)
print('вода', WM.mean(), 'постройки', BM.mean(), 'дороги', RM.mean())
# суммы по прямоугольникам - интегральные изображения
def integ(a): s = np.zeros((N + 1, N + 1)); s[1:, 1:] = a.cumsum(0).cumsum(1); return s
SW, SB, SR = integ(WM.astype(float)), integ(BM.astype(float)), integ(RM.astype(float))
def rect(S, x, z, w, d):
    i0, i1 = int((x - w / 2 + HALF) / ST), int((x + w / 2 + HALF) / ST); j0, j1 = int((z - d / 2 + HALF) / ST), int((z + d / 2 + HALF) / ST)
    i0, j0 = max(0, i0), max(0, j0); i1, j1 = min(N, i1), min(N, j1)
    return (S[j1, i1] - S[j0, i1] - S[j1, i0] + S[j0, i0]) / max(1, (i1 - i0) * (j1 - j0))
def hstat(x, z, w, d):
    i0, i1 = int((x - w / 2 + HALF) / ST), int((x + w / 2 + HALF) / ST); j0, j1 = int((z - d / 2 + HALF) / ST), int((z + d / 2 + HALF) / ST)
    a = H[max(0, j0):j1, max(0, i0):i1]; return np.percentile(a, 5), np.percentile(a, 95), float(np.median(a))
# объекты: сцена, размер (city.js), район (центр, радиус), что важно: hill - вершина (узел связи)
OBJ = {
  'gov':  dict(w=360, d=170, c=(-200, -2600), r=2500, dw=300),     # командный пункт - у Авиньона
  'tv':   dict(w=170, d=370, c=(-3500, -3000), r=5000, hill=1),  # узел связи - на высоте (холмы Вильнёв-лез-Авиньона)
  'tpp':  dict(w=540, d=520, c=(1500, 7500), r=6000),      # склад боеприпасов - за Дюрансом, в полях
  'oil':  dict(w=540, d=540, c=(3000, -5500), r=4500),     # склад горючего - Ле-Понте / Сорг, у железной дороги
  'stad': dict(w=530, d=530, c=(7500, -4500), r=5000),     # парк бронетехники - восточнее, Монфаве / Морьер
}
G = 50
out = {}
taken = []
for k, o in OBJ.items():
    best = None; cx, cz = o['c']; w, d = o['w'] + 60, o['d'] + 60
    for z in np.arange(cz - o['r'], cz + o['r'] + 1, G):
        for x in np.arange(cx - o['r'], cx + o['r'] + 1, G):
            if abs(x) > 15000 or abs(z) > 15000 or (x - cx) ** 2 + (z - cz) ** 2 > o['r'] ** 2: continue
            if any(abs(x - tx) < 1500 and abs(z - tz) < 1500 for tx, tz in taken): continue
            if rect(SW, x, z, w + 100, d + 100) > 0: continue
            b = rect(SB, x, z, w, d)
            if b > 0.02 or rect(SR, x, z, w, d) > 0: continue
            lo, hi, md = hstat(x, z, w, d)
            s = (hi - lo) + b * 300 + np.hypot(x - cx, z - cz) / o.get('dw', 1500)
            if o.get('hill'): s -= (md - hstat(x, z, 2000, 2000)[2]) * 0.5
            if best is None or s < best[0]: best = (s, x, z, md, hi - lo, b)
    s, x, z, md, rg, b = best; taken.append((x, z))
    out[k] = {'x': float(x), 'z': float(z), 'h': round(float(md), 2), 'w': o['w'], 'd': o['d']}
    print(f'{k}: ({x:.0f}, {z:.0f}) h {md:.1f}, перепад {rg:.1f} м, постройки {b * 100:.1f} %')
# военно-морская база: вода к западу (x −200…−150 от центра), суша к востоку (−60…+130), z ±400; берег можно подправить (bake)
best = None
for z in np.arange(-15000, 15001, G):
    for x in np.arange(-15000, 15001, G):
        if rect(SW, x - 175, z, 50, 800) < 0.97: continue
        lw = rect(SW, x + 35, z, 190, 800)
        if lw > 0.04: continue
        if rect(SR, x + 35, z, 190, 800) > 0: continue
        b = rect(SB, x + 35, z, 190, 800); lo, hi, md = hstat(x + 35, z, 190, 800)
        s = lw * 200 + b * 200 + (hi - lo) * 0.5 + np.hypot(x - 1000, z + 4000) / 4000
        if best is None or s < best[0]: best = (s, x, z, md, hi - lo, b, lw)
s, x, z, md, rg, b, lw = best
out['port'] = {'x': float(x), 'z': float(z), 'w': 330, 'd': 800, 'rx': -35}
print(f'port: ({x:.0f}, {z:.0f}) суша {md:.1f}, перепад {rg:.1f} м, постройки {b * 100:.1f} %, вода на суше {lw * 100:.1f} %')
# аэродром Авиньон-Прованс: ВПП 17/35 по аэрофото IGN (торцы), сцена site_air (рамка 990 × 695, центр на z −122,5 от нуля сцены) - рядом с полосой,
# не на ней (100 м от оси), на открытом месте
A0, A1 = np.array([6392.0, 498.0]), np.array([6758.0, 2328.0]); ac = (A0 + A1) / 2; ad = A1 - A0; aL = float(np.hypot(*ad))
hdg = (np.degrees(np.arctan2(-ad[0], ad[1])) + 360) % 360
best = None
seg = [A0 + ad * t for t in np.linspace(0, 1, 60)]
for z in np.arange(ac[1] - 3000, ac[1] + 3001, G):
    for x in np.arange(ac[0] - 3000, ac[0] + 3001, G):
        cz = z - 122.5
        if any(abs(q[0] - x) < 495 + 100 and abs(q[1] - cz) < 347.5 + 100 for q in seg): continue
        if rect(SW, x, cz, 990, 695) > 0.002: continue
        if rect(SR, x, cz, 990, 695) > 0: continue
        b = rect(SB, x, cz, 990, 695); lo, hi, md = hstat(x, cz, 990, 695)
        dist = min(np.hypot(q[0] - x, q[1] - cz) for q in seg)
        sc = b * 400 + (hi - lo) + dist / 40
        if best is None or sc < best[0]: best = (sc, x, z, md, hi - lo, b, dist)
sc, x, z, md, rg, b, dist = best
out['air'] = {'x': float(x), 'z': float(z), 'h': round(float(md), 2), 'w': 990, 'd': 695, 'rz': -122.5,
  'rwy': {'x': float(ac[0]), 'z': float(ac[1]), 'L': round(aL), 'W': 45, 'hdg': round(float(hdg), 1)}}
print(f'air: ({x:.0f}, {z:.0f}) h {md:.1f}, перепад {rg:.1f}, постройки {b * 100:.1f} %, до ВПП {dist:.0f} м; ВПП курс {hdg:.1f}, {aL:.0f} м')
json.dump(out, open(f'{DATA}/sites.json', 'w'), ensure_ascii=False, indent=1)
# обзор: вода, постройки, рельеф, рамки
s = 4; im = np.full((N // s, N // s, 3), 0, np.uint8)
hh = H[::s, ::s][:N // s, :N // s]; g = np.clip((hh - 10) * 2.2 + 60, 0, 255); im[..., 0] = im[..., 1] = im[..., 2] = g
im[RM[::s, ::s][:N // s, :N // s]] = [230, 230, 230]; im[BM[::s, ::s][:N // s, :N // s]] = [200, 90, 60]; im[WM[::s, ::s][:N // s, :N // s]] = [40, 90, 200]
I = Image.fromarray(im); dr = ImageDraw.Draw(I)
for k, o in out.items():
    w, d = o.get('w', 900), o.get('d', 900); X, Z = (o['x'] + o.get('rx', 0) + HALF) / ST / s, (o['z'] + o.get('rz', 0) + HALF) / ST / s
    dr.rectangle([X - w / 2 / ST / s, Z - d / 2 / ST / s, X + w / 2 / ST / s, Z + d / 2 / ST / s], outline=(255, 255, 0), width=2); dr.text((X + 8, Z), k, fill=(255, 255, 0))
I.save(f'{DATA}/sites.png')
