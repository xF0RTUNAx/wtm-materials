# «Северный рубеж» на реальной земле (tools/north/PLAN.md, шаг 4; копия tools/river/houses.py, место Серр-Понсон): постройки зоны боя из IGN BD TOPO (batiment, © IGN, Licence Ouverte Etalab 2.0)
# коробками для игры и сервера. Контур постройки → прямоугольник наименьшей площади (повёрнутый); неровные контуры (Г, П, дворы - заполнение
# прямоугольника < 0,72) режутся на полосы по сетке в своих осях, соседние одинаковые полосы склеиваются. Высота - «hauteur» BD TOPO (до карниза),
# без неё - по этажам (3 м) или 5 м. Мелочь меньше 20 м² не берётся; на площадках объектов-целей (sites.json, + 40 м) построек нет (сцены - свои).
# Вид: 0 частный дом, 1 многоэтажный жилой, 2 общественный / офис, 4 склад / цех / ангар, 5 прочее (сараи, «Indifférencié»), 6 теплица,
# 7 церковь, башня, замок, памятник.
# Пишет games/airdef/avia/world-serre/bld.bin: 12 байт на коробку - x, z (int16, 0,5 м), w, d, h (uint16, 0,1 м), поворот (uint8, 0…π),
# вид (uint8: биты 0-3 - вид, бит 7 - фасад к −v); оси - как у игры (x - восток, z - юг), w - вдоль оси поворота, w ≥ d. bake.py не нужен; bv мира не меняется (свой хэш - world.json river.bld).
#   /usr/bin/python3 tools/north/houses.py
import os, json, time, hashlib, math
import numpy as np

D = os.path.dirname(os.path.abspath(__file__)); DATA = f'{D}/data'; WA = os.path.normpath(f'{D}/../../games/airdef/avia/world-serre')
t0 = time.time()
def log(s): print(f'{time.time() - t0:7.1f} с  {s}', flush=True)
S = json.load(open(f'{DATA}/sites.json'))
FR = [(o['x'] + o.get('rx', 0), o['z'] + o.get('rz', 0), o['w'] / 2 + 40, o['d'] / 2 + 40) for o in S.values() if 'w' in o]
HALF = 16380

def hull(P):
    P = sorted(set(map(tuple, P)))
    if len(P) < 3: return np.array(P)
    def cr(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in P:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(P):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return np.array(lo[:-1] + up[:-1])

def obb(P):  # прямоугольник наименьшей площади по рёбрам выпуклой оболочки: (cx, cz, w, d, угол оси w)
    H = hull(P)
    if len(H) < 3: return None
    best = None
    for i in range(len(H)):
        e = H[(i + 1) % len(H)] - H[i]; L = math.hypot(*e)
        if L < 1e-6: continue
        u = e / L; v = np.array([-u[1], u[0]]); a, b = H @ u, H @ v
        ar = (a.max() - a.min()) * (b.max() - b.min())
        if best is None or ar < best[0]: best = (ar, u, v, a.min(), a.max(), b.min(), b.max())
    ar, u, v, a0, a1, b0, b1 = best
    c = u * (a0 + a1) / 2 + v * (b0 + b1) / 2
    ang = math.atan2(u[1], u[0]) % math.pi   # ось w в мире: (cos, sin) в осях (x, z)
    return c[0], c[1], a1 - a0, b1 - b0, ang, ar

def parea(r): r = np.asarray(r); return 0.5 * abs(np.dot(r[:, 0], np.roll(r[:, 1], 1)) - np.dot(r[:, 1], np.roll(r[:, 0], 1)))

def inside(px, pz, ring):  # чётность пересечений, векторно по точкам
    r = np.asarray(ring); x0, z0 = r[:, 0], r[:, 1]; x1, z1 = np.roll(x0, -1), np.roll(z0, -1)
    res = np.zeros(px.shape, bool)
    for k in range(len(r)):
        c = ((z0[k] > pz) != (z1[k] > pz)) & (px < (x1[k] - x0[k]) * (pz - z0[k]) / (z1[k] - z0[k] + 1e-12) + x0[k])
        res ^= c
    return res

def kind_of(p, h, ar):
    u, n = p.get('usage_1') or '', p.get('nature') or ''
    if n == 'Serre': return 6
    if n in ('Eglise', 'Chapelle', 'Tour, donjon', 'Château', 'Monument', 'Arène ou théâtre antique', 'Arc de triomphe', 'Moulin à vent', 'Fort, blockhaus, casemate') or u == 'Religieux': return 7
    if n in ('Industriel, agricole ou commercial', 'Silo') or u in ('Industriel', 'Agricole') or (u == 'Commercial et services' and ar > 1500 and h < 14): return 4
    if u == 'Résidentiel': return 1 if h >= 10 else 0
    if u == 'Commercial et services' or u == 'Sportif': return 2
    if u == 'Annexe': return 5
    return 0 if (ar > 50 and h >= 4) else 5

out = []; n_in = n_small = n_site = n_split = 0
for f in json.load(open(f'{DATA}/batiment.json'))['f']:
    p = f['p']; n_in += 1
    h = p.get('hauteur') or ((p.get('nombre_d_etages') or 0) * 3 + 1 if p.get('nombre_d_etages') else 5.0)
    h = float(min(120, max(2.2, h)))
    for poly in f['g']['c']:
        ring = poly[0]; A = parea(ring) - sum(parea(r) for r in poly[1:])
        if A < 20: n_small += 1; continue
        r = obb(np.asarray(ring, float))
        if not r: continue
        cx, cz, w, d, ang, ar = r
        if abs(cx) > HALF or abs(cz) > HALF: continue
        if any(abs(cx - fx) < fw and abs(cz - fz) < fd for fx, fz, fw, fd in FR): n_site += 1; continue
        k = kind_of(p, h, A) | (8 if (p.get('nature') in ('Eglise', 'Chapelle') or (p.get('usage_1') == 'Religieux' and k == 7)) else 0)  # бит 3 - храм (вид дальше - биты 0-2)
        if A / max(ar, 1e-6) >= 0.72 or A < 200 or (k & 8 and A < 1500):  # храм в плане - крест: не резать (модель церкви)
            out.append((cx, cz, w, d, h, ang, k)); continue
        # неровный контур: полосы поперёк оси w по сетке res, склейка соседних одинаковых
        n_split += 1; res = max(3.0, math.sqrt(A) / 12)
        u = np.array([math.cos(ang), math.sin(ang)]); v = np.array([-u[1], u[0]])
        na, nb = max(1, int(math.ceil(w / res))), max(1, int(math.ceil(d / res)))
        ga = (np.arange(na) + 0.5) * w / na - w / 2; gb = (np.arange(nb) + 0.5) * d / nb - d / 2
        GA, GB = np.meshgrid(ga, gb)                       # строки - вдоль b
        PX, PZ = cx + GA * u[0] + GB * v[0], cz + GA * u[1] + GB * v[1]
        M = inside(PX, PZ, ring)
        for hole in poly[1:]: M &= ~inside(PX, PZ, hole)
        runs = []                                         # (a0, a1, b0, b1) в клетках
        for j in range(nb):
            row = M[j]; i = 0
            while i < na:
                if not row[i]: i += 1; continue
                i0 = i
                while i < na and row[i]: i += 1
                hit = next((q for q in runs if q[0] == i0 and q[1] == i and q[3] == j), None)
                if hit: hit[3] = j + 1
                else: runs.append([i0, i, j, j + 1])
        sa, sb = w / na, d / nb
        # узкие полосы (уже 3,2 м: крыло, галерея, ступень контура) - не отдельные дома: на них вставал ужатый «игрушечный» дом с тёмной крышей
        # и другая модель, чем у соседней полосы того же здания (Mark 2026-12-07: «проходят сквозь друг друга», «черные небольшие участки»)
        wide = [q for q in runs if min((q[1] - q[0]) * sa, (q[3] - q[2]) * sb) >= 3.2]
        runs = wide or runs
        for a0, a1, b0, b1 in runs:
            la, lb = (a0 + a1) / 2 * sa - w / 2, (b0 + b1) / 2 * sb - d / 2
            out.append((cx + la * u[0] + lb * v[0], cz + la * u[1] + lb * v[1], (a1 - a0) * sa, (b1 - b0) * sb, h, ang, k & 7))  # храм, разрезанный на полосы, - не храм
# фасад - к ближайшей дороге (все участки дорог BD TOPO, кроме тропинок; сетка 10 м, расстояние до дороги): ось w - длинная сторона,
# лицо - сторона +v (v = (−sin, cos)) или −v (бит 7 вида)
from rasterio import features
from rasterio.transform import Affine
from scipy import ndimage
N10, ST = 3281, 10.0; TR = Affine(ST, 0, -16400 - ST / 2, 0, -ST, 16400 + ST / 2)
sh = [({'type': 'LineString', 'coordinates': [(x, -z) for x, z in l]}, 1) for f in json.load(open(f'{DATA}/troncon_de_route.json'))['f'] if f['g'] and f['g']['t'] == 'ln' and f['p'].get('nature') not in ('Sentier', 'Escalier') for l in f['g']['c']]
RD = ndimage.distance_transform_edt(features.rasterize(sh, out_shape=(N10, N10), transform=TR, fill=0, dtype='uint8', all_touched=True) == 0) * ST
def rdist(x, z):
    i = int(round((x + 16400) / ST)); j = int(round((z + 16400) / ST))
    return RD[min(N10 - 1, max(0, j)), min(N10 - 1, max(0, i))]
fin = []
for cx, cz, w, d, h, ang, k in out:
    if w < d: w, d, ang = d, w, (ang + math.pi / 2) % math.pi
    vx, vz = -math.sin(ang), math.cos(ang); o = d / 2 + 8
    flip = 128 if rdist(cx - vx * o, cz - vz * o) < rdist(cx + vx * o, cz + vz * o) else 0
    fin.append((cx, cz, w, d, h, ang, k | flip))
out = fin
# ── дома Прованса («Авиа бой», avia/flora/ph.bin) там, где уместно (Mark 2026-12-06: «бонусом какие-то из авиа боя где это уместно»):
# старые кварталы (плотность застройки в окне 110 м ≥ PV_CORE) - ряды pv_village стена к стене фасадом к улице (два ряда спина к спине
# у глубоких коробок), храмы - pv_church, в полях (плотность в окне 330 м < PV_RURAL) - масы, бастиды, сараи, винные погреба.
# Класс - биты 4-6 вида (игра: эти коробки вблизи - модели Прованса, вид uMdl 3), раскладка - pv.bin (16 байт: x, z f32; поворот u16 0…2π;
# модель u8; масштаб x, y, z u8 по 0,01)
PV_CORE, PV_RURAL = 0.36, 0.05
J = json.load(open(f'{WA}/../flora/ph.json')); PB = open(f'{WA}/../flora/ph.bin', 'rb').read()
PVK = [k for k in J['keys'] if not k.startswith('pv_kit')]; BB = {}
for key in PVK:
    pt = J['keys'][key]['lods'][0]; P = np.frombuffer(PB, np.float32, pt['nv'] * 3, pt['pos']).reshape(-1, 3)
    BB[key] = (P[:, 0].min(), P[:, 0].max(), P[:, 1].max(), P[:, 2].min(), P[:, 2].max())
A0 = np.array([(o[0], o[1], o[2] * o[3]) for o in out])
def dens(win):
    g = np.zeros((N10, N10)); ii = np.clip(np.round((A0[:, 0] + 16400) / ST).astype(int), 0, N10 - 1); jj = np.clip(np.round((A0[:, 1] + 16400) / ST).astype(int), 0, N10 - 1)
    np.add.at(g, (jj, ii), A0[:, 2]); return ndimage.uniform_filter(g, win) / (ST * ST)
D1, D3 = dens(11), dens(33)
def dat(Dm, x, z): return Dm[min(N10 - 1, max(0, int(round((z + 16400) / ST)))), min(N10 - 1, max(0, int(round((x + 16400) / ST))))]
def hh(i, s): h = (i * 2654435761 + s * 40503) & 0xffffffff; h ^= h >> 15; h = (h * 2246822519) & 0xffffffff; return ((h ^ (h >> 13)) & 0xffff) / 65536
pv = []; cls_n = [0] * 8
def place(key, x, z, a, sx, sy, sz, rot90=False):
    """модель key в центр (x, z): ось X модели - вдоль угла a (поворот вокруг Y на -a), фасад (-Z модели) - к улице - решает вызывающий через a"""
    x0, x1, ytop, z0, z1 = BB[key]
    if rot90: a += math.pi / 2
    th = -a; c, s_ = math.cos(th), math.sin(th)
    ox, oz = -(x0 + x1) / 2 * sx, -(z0 + z1) / 2 * sz      # центр рамки модели → в ноль
    pv.append((x + c * ox + s_ * oz, z - s_ * ox + c * oz, th % (2 * math.pi), PVK.index(key), sx, sy, sz))
def fit(key, W, Dd, H=None, rot90=False, lo=0.6, hi=1.6):
    x0, x1, ytop, z0, z1 = BB[key]; mx, mz = x1 - x0, z1 - z0
    if rot90: mx, mz = mz, mx
    sx, sz = W / mx, Dd / mz
    if not (lo <= sx <= hi and lo <= sz <= hi and max(sx, sz) / min(sx, sz) <= 1.7): return None
    sy = min(1.4, max(0.75, (H / ytop) if H else math.sqrt(sx * sz)))
    return (sz, sy, sx) if rot90 else (sx, sy, sz)
# цеха и склады игры (city-render.js BLD 23…29: [имя, X, Y, Z]) - та же проверка, что в bldVariant: копии вдоль и поперёк, растяжение до ×1,8
WHM = [(30, 14, 45), (30, 13, 40), (36, 17.2, 54), (24, 7.8, 72), (24, 9, 96), (40, 12.2, 40), (30, 12, 60)]
def wh_ok(w, d, h):
    L, S = max(w, d), min(w, d); best = 1e9
    for mx, my, mz in WHM:
        nl, nw = max(1, round(L / mz)), max(1, round(S / mx))
        best = min(best, max(abs(math.log(L / nl / mz)), abs(math.log(S / nw / mx)), abs(math.log(h / my))))
    return best <= math.log(1.8)
VIL = {2: ('pv_village_2n', 'pv_village_2w'), 3: ('pv_village_3n', 'pv_village_3w'), 4: ('pv_village_4n', 'pv_village_4w')}
fin = []
for i, (cx, cz, w, d, h, ang, k) in enumerate(out):
    rk, ch, flip = k & 7, k & 8, k & 128; c = 0
    face = ang + (0 if flip else math.pi)                    # +Z модели → +v при повороте -ang; дорога у -v (flip) - фасад (-Z) к ней
    d1, d3 = dat(D1, cx, cz), dat(D3, cx, cz)
    if ch and 12 <= w <= 48 and 6 <= d <= 26:
        f = fit('pv_church', w, d, rot90=True, lo=0.55, hi=2.2)
        if f: place('pv_church', cx, cz, face, *f, rot90=True); c = 1
    elif d1 >= PV_CORE and rk in (0, 1, 2, 5) and 4 <= d <= 24 and 3 <= h <= 18 and w >= 4.2:
        fl = 2 if h < 7.5 else 3 if h < 10.5 else 4
        rows = [(0.0, d, face)] if d <= 14 else [(-d / 4, d / 2, ang), (d / 4, d / 2, ang + math.pi)]  # два ряда спина к спине: фасады наружу
        vx, vz = -math.sin(ang), math.cos(ang); ux, uz = math.cos(ang), math.sin(ang)
        for off, dd, fa in rows:
            n = max(1, int(round(w / 6.4))); uw = w / n
            for q in range(n):
                key = VIL[fl][1 if uw > 6.4 else 0] if hh(i * 7 + q, 3) > 0.25 else VIL[max(2, min(4, fl + (1 if hh(i, q) > 0.5 else -1)))][1 if uw > 6.4 else 0]
                x0, x1, ytop, z0, z1 = BB[key]; la = (q + 0.5) * uw - w / 2
                sx, sz = uw / (x1 - x0), dd / (z1 - z0); sy = min(1.35, max(0.8, (h + 2.2) / ytop))
                if not (0.55 <= sx <= 1.6 and 0.5 <= sz <= 1.6): continue
                place(key, cx + ux * la + vx * off, cz + uz * la + vz * off, fa, sx, sy, sz)
        c = 2
    elif d3 < PV_RURAL and rk in (0, 5) and 3.5 <= h <= 12 and w * d >= 200:
        key = 'pv_bastide' if (w * d >= 350 and h >= 7 and hh(i, 5) < 0.3) else ('pv_mas_a' if hh(i, 6) < 0.5 else 'pv_mas_b')
        f = fit(key, w, d, h + 1.5)
        if f: place(key, cx, cz, face, *f); c = 4 if key == 'pv_bastide' else 3
    elif d3 < PV_RURAL * 1.6 and rk == 4 and 500 <= w * d <= 1500 and h <= 13:
        f = fit('pv_cave', w, d, h + 1.5)
        if f: place('pv_cave', cx, cz, face, *f); c = 6
    # сараи, гаражи, пристройки, сельские склады - везде, где у игры нет своей модели (Mark 2026-12-06: «убедись что не используются процедурные
    # модели - замени их нашими готовыми»): склад, который не вписывается в свои цеха игры (wh_ok - как bldVariant в city-render.js), и прочие
    # постройки (вид 5) - каменный сарай / сельский ангар / погреб Прованса; длинные - секциями модели подряд
    if not c and h <= 13 and (18 <= w * d or d < 3.5 and w * d >= 6) and (rk == 5 or (rk == 4 and not wh_ok(w, d, h)) or (rk in (0, 1, 2) and d < 3.5)):  # узкая пристройка, садовый домик - не дом
        key = 'pv_shed_b' if w * d < 130 else 'pv_shed' if w * d < 900 or h < 6 else 'pv_cave'
        x0, x1, ytop, z0, z1 = BB[key]; mx, mz = x1 - x0, z1 - z0
        sz = d / mz
        if sz < 0.5 and key != 'pv_shed_b': key = 'pv_shed_b'; x0, x1, ytop, z0, z1 = BB[key]; mx, mz = x1 - x0, z1 - z0; sz = d / mz
        n = max(1, int(round(w / (mx * min(1.6, max(0.55, sz)))))); uw = w / n; sx = uw / mx
        # обрезки неровных корпусов (4-6 м) - малый сарай и поперёк (поворот на 90°, если так растяжение меньше), пределы шире: коробка хуже
        r90 = False; lo, hi = (0.3, 2.3) if key == 'pv_shed_b' else (0.45, 1.8)
        if key == 'pv_shed_b' and n == 1 and abs(math.log(w / mz)) + abs(math.log(d / mx)) < abs(math.log(sx)) + abs(math.log(sz)): r90 = True; sx, sz = d / mx, w / mz
        if lo <= sz <= hi and lo <= sx <= hi:
            sy = min(1.5, max(0.55, (h + 1) / ytop)); ux, uz = math.cos(ang), math.sin(ang)
            for q in range(n): la = (q + 0.5) * uw - w / 2; place(key, cx + ux * la, cz + uz * la, face, sx, sy, sz, rot90=r90)  # при r90 sx = d / X модели, sz = w / Z модели - уже в осях модели
            c = 6 if key == 'pv_cave' else 5
    cls_n[c] += 1
    fin.append((cx, cz, w, d, h, ang, (k & ~0x70) | (c << 4)))
out = fin
PA = np.zeros(len(pv), dtype=[('x', '<f4'), ('z', '<f4'), ('r', '<u2'), ('m', 'u1'), ('sx', 'u1'), ('sy', 'u1'), ('sz', 'u1'), ('_', 'u1', 2)])
if pv:
    q = np.array(pv); PA['x'] = q[:, 0]; PA['z'] = q[:, 1]; PA['r'] = np.round(q[:, 2] / (2 * math.pi) * 65536) % 65536; PA['m'] = q[:, 3]
    for j, f in ((4, 'sx'), (5, 'sy'), (6, 'sz')): PA[f] = np.clip(np.round(q[:, j] * 100), 1, 255)
open(f'{WA}/pv.bin', 'wb').write(PA.tobytes())
log(f'Прованс: коробок по классам {cls_n} (1 храм, 2 ряды, 3 мас, 4 бастида, 5 сарай, 6 погреб), экземпляров {len(PA)}, по моделям {np.bincount(PA["m"], minlength=len(PVK)).tolist()}')
log(f'построек {n_in}, мелких {n_small}, на площадках {n_site}, неровных (разрезано) {n_split}; коробок {len(out)}')
A = np.array(out, np.float64)
rec = np.zeros(len(A), dtype=[('x', '<i2'), ('z', '<i2'), ('w', '<u2'), ('d', '<u2'), ('h', '<u2'), ('r', 'u1'), ('k', 'u1')])
rec['x'] = np.round(A[:, 0] * 2); rec['z'] = np.round(A[:, 1] * 2)
rec['w'] = np.clip(np.round(A[:, 2] * 10), 5, 65535); rec['d'] = np.clip(np.round(A[:, 3] * 10), 5, 65535); rec['h'] = np.clip(np.round(A[:, 4] * 10), 1, 65535)
rec['r'] = np.round(A[:, 5] / math.pi * 256) % 256; rec['k'] = A[:, 6]
open(f'{WA}/bld.bin', 'wb').write(rec.tobytes())
J = json.load(open(f'{WA}/world.json')); J.setdefault('river', {})['bld'] = {'n': int(len(rec)), 'v': hashlib.sha1(rec.tobytes()).hexdigest()[:10]}
J['river']['pv'] = {'n': int(len(PA)), 'v': hashlib.sha1(PA.tobytes()).hexdigest()[:10], 'keys': PVK}
json.dump(J, open(f'{WA}/world.json', 'w'), ensure_ascii=False, indent=1)
log(f'bld.bin {rec.nbytes / 1e6:.1f} МБ, виды {np.bincount(rec["k"] & 7, minlength=8).tolist()}, фасад к −v {int((rec["k"] >= 128).sum())}')
