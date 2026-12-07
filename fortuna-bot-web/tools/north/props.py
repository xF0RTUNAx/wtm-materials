# «Северный рубеж» на реальной земле (tools/north/PLAN.md; копия tools/river/props.py, место Серр-Понсон, зима - без комбайнов в полях): периферия улиц - свои модели игры вдоль настоящих дорог IGN BD TOPO
# (troncon_de_route; © IGN, Licence Ouverte Etalab 2.0). Правила - по городской streetProps (games/airdef/city-render.js): фонари с урнами,
# остановки, дорожные знаки на загородных перекрёстках, баки у многоэтажных, автоматы и будки на перекрёстках плотной застройки,
# в селе - штакетник у частных домов, трактор, комбайн, водонапорная башня, вышка связи.
# Пишет games/airdef/avia/world-serre/props.bin: 16 байт на предмет - x, z (float32), поворот (uint16 = угол/2π·65536; Ry: +X → (cos, −sin),
# +Z → (sin, cos) в осях x, z), модель (uint8 - индекс в river.props.keys), 3 байта запас; и river.props {n, v, keys} в world.json.
# Модели (ось «лицом»): p_lamp, pr_bin, sg_*, pr_vend*, pr_booth - лицо / консоль по +Z к дороге; pr_bstop - длинная вдоль Z, открыта на +X;
# pr_rstop - длинная вдоль X, открыта на −Z; v_picket - секция 3 м вдоль X.
# Место предмета свободно, если: не внутри постройки (bld.bin → сетка 2 м), не на воде (river_wm.png и вода мира), не на площадке объекта-цели (+60 м),
# не на проезжей части (все дороги кроме троп и лестниц - по ширине полотна).
#   /usr/bin/python3 tools/north/props.py
import os, json, time, hashlib, math
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
from rasterio import features
from rasterio.transform import Affine
from PIL import Image

D = os.path.dirname(os.path.abspath(__file__)); DATA = f'{D}/data'; WA = os.path.normpath(f'{D}/../../games/airdef/avia/world-serre')
t0 = time.time()
def log(s): print(f'{time.time() - t0:7.1f} с  {s}', flush=True)
rng = np.random.default_rng(20261206)
HALF = 16400.0; LIM = 16300.0
KEYS = ['p_lamp', 'pr_bstop', 'pr_rstop', 'pr_bin', 'pr_wbins', 'sg_main', 'sg_yield', 'v_picket', 'v_tractor', 'v_combine', 'v_wtower', 'm_5g', 'pr_vend', 'pr_vend2', 'pr_booth']
MI = {k: i for i, k in enumerate(KEYS)}
# ── параметры (подобраны по числу предметов и виду на карте)
LAMP_STEP = 32.0            # шаг фонарей вдоль дороги, м
DENS_LAMP = 0.12            # плотность построек (окно 110 м), с которой улица считается застроенной (если дорога не urbain)
DENS_LAMP_URB = 0.05        # у дороги urbain=true - плотность в окне 330 м не ниже этого (пустые участки без фонарей)
BSTOP_URB, BSTOP_RUR = (350.0, 450.0), (1100.0, 1600.0)   # расстояние между остановками, м
VILLAGE_D3 = 0.15           # село: плотность в окне 330 м ниже этого

# ── входные данные
S = json.load(open(f'{DATA}/sites.json'))
FR = np.array([(o['x'] + o.get('rx', 0), o['z'] + o.get('rz', 0), o['w'] / 2 + 60, o['d'] / 2 + 60) for o in S.values() if 'w' in o])
J = json.load(open(f'{WA}/world.json')); WN, WHALF = J['n'], J['half']; WST = 2 * WHALF / (WN - 1)
def tail(f, dt, n):
    b = np.fromfile(f'{WA}/{f}', np.uint8); return b[b.size - n * n * np.dtype(dt).itemsize:].view(dt).reshape(n, n)
HW_ = tail('height.bin', '<u2', WN); WW_ = tail('water.bin', '<u2', WN); CV_ = tail('cover.bin', 'u1', WN); CR_ = tail('crop.bin', 'u1', WN)
WM = np.array(Image.open(f'{WA}/river_wm.png')) > 127; N10, ST10 = WM.shape[0], 10.0
bb = np.fromfile(f'{WA}/bld.bin', np.dtype([('x', '<i2'), ('z', '<i2'), ('w', '<u2'), ('d', '<u2'), ('h', '<u2'), ('r', 'u1'), ('k', 'u1')]))
BX, BZ, BW, BD, BH = bb['x'] / 2.0, bb['z'] / 2.0, bb['w'] / 10.0, bb['d'] / 10.0, bb['h'] / 10.0
BR = bb['r'].astype(np.float64) / 256 * math.pi; BRK = (bb['k'] & 7).astype(int); BFL = (bb['k'] >> 7).astype(int); BPV = ((bb['k'] >> 4) & 7).astype(int)
log(f'построек {len(bb)}')

# ── сетка 2 м: внутри построек (+0,8 м вокруг)
N2, ST2 = 16401, 2.0; TR2 = Affine(ST2, 0, -16400 - ST2 / 2, 0, -ST2, 16400 + ST2 / 2)
ux, uz = np.cos(BR), np.sin(BR); vx, vz = -uz, ux; hw_, hd_ = BW / 2 + 0.8, BD / 2 + 0.8
def corner(a, b): return BX + ux * a * hw_ + vx * b * hd_, BZ + uz * a * hw_ + vz * b * hd_
C = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
shapes = (({'type': 'Polygon', 'coordinates': [[(float(C[q][0][i]), float(-C[q][1][i])) for q in (0, 1, 2, 3, 0)]]}, 1) for i in range(len(bb)))
BM = features.rasterize(shapes, out_shape=(N2, N2), transform=TR2, fill=0, dtype='uint8')
log(f'сетка построек 2 м: {int(BM.sum())} клеток')
def at2(x, z): return BM[np.clip(np.round((z + 16400) / ST2).astype(int), 0, N2 - 1), np.clip(np.round((x + 16400) / ST2).astype(int), 0, N2 - 1)]

# ── плотность построек (как houses.py): окна 110 и 330 м; старые кварталы Прованса (класс 2) - окно 70 м
A0 = BW * BD
def dens(win, sel=None):
    g = np.zeros((N10, N10)); m = np.ones(len(A0), bool) if sel is None else sel
    ii = np.clip(np.round((BX[m] + 16400) / ST10).astype(int), 0, N10 - 1); jj = np.clip(np.round((BZ[m] + 16400) / ST10).astype(int), 0, N10 - 1)
    np.add.at(g, (jj, ii), A0[m]); return ndimage.uniform_filter(g, win) / (ST10 * ST10)
D1, D3, K2 = dens(11), dens(33), dens(7, BPV == 2)
def dat(Dm, x, z): return Dm[np.clip(np.round((np.asarray(z) + 16400) / ST10).astype(int), 0, N10 - 1), np.clip(np.round((np.asarray(x) + 16400) / ST10).astype(int), 0, N10 - 1)]
def d1(x, z): return dat(D1, x, z)
log('плотность готова')

# ── вода мира (как map-river.js waterAt: 4 узла сетки 31,25 м) и маска BD TOPO 10 м
def gH(x, z):
    fx, fz = (x + WHALF) / WST, (z + WHALF) / WST; i, j = np.floor(fx).astype(int), np.floor(fz).astype(int); u, v = fx - i, fz - j
    a = lambda ii, jj: HW_[np.clip(jj, 0, WN - 1), np.clip(ii, 0, WN - 1)] / 10.0 - 500
    return (a(i, j) * (1 - u) + a(i + 1, j) * u) * (1 - v) + (a(i, j + 1) * (1 - u) + a(i + 1, j + 1) * u) * v
def water(x, z):
    fx, fz = np.clip((x + WHALF) / WST, 0, WN - 1.001), np.clip((z + WHALF) / WST, 0, WN - 1.001); i, j = np.floor(fx).astype(int), np.floor(fz).astype(int)
    s = np.zeros(x.shape); k = np.zeros(x.shape)
    for di, dj in ((0, 0), (1, 0), (0, 1), (1, 1)):
        w = WW_[j + dj, i + di].astype(float); m = w > 0; s += np.where(m, w / 10 - 500, 0); k += m
    wy = np.where(k > 0, s / np.maximum(k, 1), np.nan)
    gw = np.where(k > 0, gH(x, z) < wy - 0.3, False)
    wm = WM[np.clip(np.round((z + 16400) / ST10).astype(int), 0, N10 - 1), np.clip(np.round((x + 16400) / ST10).astype(int), 0, N10 - 1)]
    return gw | wm
CV0_ = tail('orig/cover.bin', 'u1', WN)
def cover0(x, z): return CV0_[np.clip(np.round((z + WHALF) / WST).astype(int), 0, WN - 1), np.clip(np.round((x + WHALF) / WST).astype(int), 0, WN - 1)]
def cover(x, z): return CV_[np.clip(np.round((z + WHALF) / WST).astype(int), 0, WN - 1), np.clip(np.round((x + WHALF) / WST).astype(int), 0, WN - 1)]
def crop(x, z): return CR_[np.clip(np.round((z + WHALF) / WST).astype(int), 0, WN - 1), np.clip(np.round((x + WHALF) / WST).astype(int), 0, WN - 1)]
def in_site(x, z):
    m = np.zeros(x.shape, bool)
    for fx, fz, a, b in FR: m |= (np.abs(x - fx) < a) & (np.abs(z - fz) < b)
    return m

# ── дороги
class Rd: pass
PAVED = ('Route à 1 chaussée', 'Route à 2 chaussées', 'Rond-point')
NOLAMP = ('Sentier', 'Escalier', 'Chemin', 'Bac ou liaison maritime', 'Type autoroutier', 'Bretelle', 'Route empierrée')
roads = []
for f in json.load(open(f'{DATA}/troncon_de_route.json'))['f']:
    p = f['p']; g = f['g']
    if not g or g['t'] != 'ln': continue
    for c in g['c']:
        P = np.asarray(c, float)
        if len(P) < 2: continue
        r = Rd(); r.P = P; r.nat = p.get('nature') or ''; r.imp = int(p.get('importance') or 5); r.pos = str(p.get('position_par_rapport_au_sol')); r.urb = bool(p.get('urbain'))
        w = p.get('largeur_de_chaussee'); nv = p.get('nombre_de_voies')
        r.w = float(w) if w else (nv * 3.2 if nv else 5.0)
        if r.w < 2.5: r.w = 2.5
        if r.nat == 'Sentier': r.w = 1.5
        seg = np.hypot(*np.diff(P, axis=0).T); r.cl = np.concatenate([[0], np.cumsum(seg)]); r.L = r.cl[-1]; roads.append(r)
log(f'участков дорог {len(roads)}')
def along(r, s):  # точка и единичная касательная на расстоянии s от начала участка
    x = np.interp(s, r.cl, r.P[:, 0]); z = np.interp(s, r.cl, r.P[:, 1])
    a, b = max(0.0, s - 1.5), min(r.L, s + 1.5); tx = np.interp(b, r.cl, r.P[:, 0]) - np.interp(a, r.cl, r.P[:, 0]); tz = np.interp(b, r.cl, r.P[:, 1]) - np.interp(a, r.cl, r.P[:, 1])
    n = math.hypot(tx, tz) or 1.0; return x, z, tx / n, tz / n

# деревья точек полотна дорог (шаг 3 м) по полуширине: предмет на полотне - запрещён; тропы и лестницы не блокируют
HWB = [1.2, 2.2, 3.2, 4.2, 5.5, 7.5, 40]
bx_, bz_, bh_ = [], [], []
for r in roads:
    if r.nat in ('Sentier', 'Escalier') or r.pos != '0': continue
    n = max(2, int(r.L / 3) + 1); s = np.linspace(0, r.L, n)
    bx_.append(np.interp(s, r.cl, r.P[:, 0])); bz_.append(np.interp(s, r.cl, r.P[:, 1])); bh_.append(np.full(n, r.w / 2))
bx_, bz_, bh_ = np.concatenate(bx_), np.concatenate(bz_), np.concatenate(bh_)
TREES = []
for q, hi in enumerate(HWB):
    lo = HWB[q - 1] if q else 0; m = (bh_ > lo) & (bh_ <= hi)
    if m.any(): TREES.append((cKDTree(np.c_[bx_[m], bz_[m]]), float(bh_[m].max()), float(bh_[m].mean())))
log(f'точек полотна дорог {len(bx_)}')
def on_road(x, z, pad=0.8):
    m = np.zeros(x.shape, bool); P = np.c_[x, z]
    for tr, hmax, hmean in TREES:
        dd, _ = tr.query(P, distance_upper_bound=hmax + 3); m |= dd < (hmean + pad + 0.5)
    return m
def road_dist(x, z):
    P = np.c_[x, z]; best = np.full(x.shape, 1e9)
    for tr, _, _ in TREES: dd, _ = tr.query(P, distance_upper_bound=200); best = np.minimum(best, dd)
    return best
def free(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float)
    m = (np.abs(x) < LIM) & (np.abs(z) < LIM); ok = np.zeros(x.shape, bool)
    if not m.any(): return ok
    xs, zs = x[m], z[m]; g = (at2(xs, zs) == 0) & ~water(xs, zs) & ~in_site(xs, zs) & ~on_road(xs, zs)
    ok[m] = g; return ok
def free_r(x, z, r):  # свободен и круг радиуса r (центр + 4 точки)
    ok = free(x, z)
    for dx, dz in ((r, 0), (-r, 0), (0, r), (0, -r)): ok &= free(x + dx, z + dz)
    return ok

out = []   # (x, z, угол, модель)
def rot_to(tx, tz): return math.atan2(tx, tz)           # +Z модели → (tx, tz)
def rot_x(tx, tz): return math.atan2(-tz, tx)           # +X модели → (tx, tz)
def rot_mz(tx, tz): return math.atan2(-tx, -tz)         # −Z модели → (tx, tz)
def hsh(i, s): i = int(i); h = (i * 2654435761 + s * 40503) & 0xffffffff; h ^= h >> 15; h = (h * 2246822519) & 0xffffffff; return ((h ^ (h >> 13)) & 0xffff) / 65536

# ── фонари и урны
LX, LZ, LR, LU, LI, LH, LM = [], [], [], [], [], [], []   # кандидаты: x, z, поворот, urbain, importance, полуширина, середина-индекс
BX_, BZ_, BR_ = [], [], []                                  # урны рядом с фонарём
for idx, r in enumerate(roads):
    if r.nat in NOLAMP or r.pos != '0' or r.L < 14: continue
    n = max(1, int(round(r.L / LAMP_STEP))); off = r.w / 2 + 1.5
    sides = (-1, 1) if r.imp <= 3 else ((-1, 1)[int(hsh(idx, 1) * 2)],)
    for k in range(n):
        s = (k + 0.5) * r.L / n; x, z, tx, tz = along(r, s)
        for sd in sides:
            nx, nz = -tz * sd, tx * sd                      # нормаль к стороне sd
            px, pz = x + nx * off, z + nz * off
            LX.append(px); LZ.append(pz); LR.append(rot_to(-nx, -nz)); LU.append(r.urb); LI.append(r.imp); LH.append(hsh(idx * 31 + k, sd + 5))
            LM.append((tx, tz))
LX, LZ, LR, LU, LI, LH = (np.array(a) for a in (LX, LZ, LR, LU, LI, LH)); LM = np.array(LM)
log(f'фонари: кандидатов {len(LX)}')
dd1 = d1(LX, LZ); dd3 = dat(D3, LX, LZ); k2 = dat(K2, LX, LZ) > 0.04
g = (((LU) & (dd3 >= DENS_LAMP_URB)) | (dd1 >= DENS_LAMP)) & ~(k2 & (LI > 3))
LX, LZ, LR, LI, LH, LM = LX[g], LZ[g], LR[g], LI[g], LH[g], LM[g]
g = free(LX, LZ); LX, LZ, LR, LH, LM = LX[g], LZ[g], LR[g], LH[g], LM[g]
# близкие фонари (пересекающиеся улицы) - не ближе 7 м друг к другу
tr_ = cKDTree(np.c_[LX, LZ]); drop = np.zeros(len(LX), bool)
for a, b in sorted(tr_.query_pairs(7.0)):
    if not drop[a]: drop[b] = True
keep = ~drop; LX, LZ, LR, LH, LM = LX[keep], LZ[keep], LR[keep], LH[keep], LM[keep]
log(f'фонарей {len(LX)}')
for x, z, r in zip(LX, LZ, LR): out.append((x, z, r, MI['p_lamp']))
# урна: у части фонарей, в 5 м вдоль улицы, повёрнута как в streetProps (rot + π)
bm = LH < 0.35; BXc, BZc = LX[bm] + LM[bm, 0] * 5, LZ[bm] + LM[bm, 1] * 5
g = free_r(BXc, BZc, 0.5)
for x, z, r in zip(BXc[g], BZc[g], LR[bm][g]): out.append((x, z, r + math.pi, MI['pr_bin']))
log(f'урн {int(g.sum())}')

# ── остановки: жадно по случайному порядку, расстояние между остановками из диапазона
def stops(cands, lo, hi, name_i):
    order = rng.permutation(len(cands)); cell = hi; grid = {}; res = []
    for q in order:
        x, z, rr, sp = cands[q]
        ci, cj = int(x // cell), int(z // cell); ok = True
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                for (px, pz, ps) in grid.get((ci + a, cj + b), ()):
                    if math.hypot(px - x, pz - z) < max(sp, ps): ok = False; break
                if not ok: break
            if not ok: break
        if ok: grid.setdefault((ci, cj), []).append((x, z, sp)); res.append((x, z, rr))
    return res
def stop_cands(urban):
    C = []
    for idx, r in enumerate(roads):
        if r.nat not in PAVED[:2] or r.pos != '0' or r.L < 25: continue
        if urban and not (2 <= r.imp <= 4): continue
        if not urban and not (2 <= r.imp <= 5): continue
        x, z, tx, tz = along(r, r.L / 2); dd1_, dd3_ = float(d1(x, z)), float(dat(D3, x, z))
        if urban:
            if not ((r.urb and dd3_ >= DENS_LAMP_URB) or dd1_ >= DENS_LAMP): continue
        else:
            if r.urb or dd1_ >= DENS_LAMP or dd3_ < 0.008: continue
        sd = (-1, 1)[int(hsh(idx, 2) * 2)]; nx, nz = -tz * sd, tx * sd; off = r.w / 2 + 4.0
        C.append((x + nx * off, z + nz * off, (-nx, -nz), (350.0 + 100 * hsh(idx, 3)) if urban else (1100.0 + 500 * hsh(idx, 3)), (tx, tz)))
    return C
for urban in (True, False):
    C_ = stop_cands(urban); lo, hi = BSTOP_URB if urban else BSTOP_RUR
    pick = stops([(c[0], c[1], None, c[3]) for c in C_], lo, hi, 0) if C_ else []
    # вернуть данные кандидатов по координатам выбранных
    byxy = {(c[0], c[1]): c for c in C_}; X_, Z_, R_ = [], [], []
    for x, z, _ in pick:
        c = byxy[(x, z)]; t = c[2]; X_.append(x); Z_.append(z); R_.append(rot_x(*t) if urban else rot_mz(*t))
        X_.append(x + c[4][0] * 1.8); Z_.append(z + c[4][1] * 1.8); R_.append(0)   # точки вдоль улицы - проверка концов
        X_.append(x - c[4][0] * 1.8); Z_.append(z - c[4][1] * 1.8); R_.append(0)
    X_, Z_, R_ = np.array(X_), np.array(Z_), np.array(R_); g = free(X_[0::3], Z_[0::3]) & free(X_[1::3], Z_[1::3]) & free(X_[2::3], Z_[2::3])
    for x, z, r in zip(X_[0::3][g], Z_[0::3][g], R_[0::3][g]): out.append((x, z, r, MI['pr_bstop' if urban else 'pr_rstop']))
    log(f'остановок {"городских" if urban else "сельских"}: {int(g.sum())} (кандидатов {len(C_)})')

# ── перекрёстки: степень узла по участкам с покрытием
nodes = {}
def nk(x, z): return (int(round(x * 2)), int(round(z * 2)))
for idx, r in enumerate(roads):
    if r.pos != '0' or r.nat in ('Sentier', 'Escalier', 'Chemin', 'Bac ou liaison maritime', 'Type autoroutier'): continue
    nodes.setdefault(nk(*r.P[0]), []).append((idx, 0)); nodes.setdefault(nk(*r.P[-1]), []).append((idx, 1))
def arm(r, end, s):  # точка и касательная «от узла» на расстоянии s по участку
    if end == 1: r2 = Rd(); r2.P = r.P[::-1]; r2.cl = (r.L - r.cl)[::-1]; r2.L = r.L; r = r2
    return along(r, min(s, r.L))
SX, SZ, SR, SM = [], [], [], []
VX, VZ, VR, VM = [], [], [], []
for key, A in nodes.items():
    if len(A) < 3: continue
    arms = [(roads[i], e) for i, e in A]; px, pz = key[0] / 2, key[1] / 2
    if any(r.nat == 'Rond-point' for r, _ in arms): continue
    # дорожные знаки - загородные перекрёстки; автоматы и будки - плотная застройка
    dn1 = float(d1(px, pz))
    if dn1 < 0.06 and not any(r.urb for r, _ in arms) and any(r.nat in PAVED[:2] or r.nat == 'Route empierrée' for r, _ in arms):
        if hsh(key[0] * 7 + key[1], 9) > 0.55: continue
        ar = [(r, e) for r, e in arms if r.nat in ('Route à 1 chaussée', 'Route à 2 chaussées', 'Route empierrée') and r.L >= 18]
        if len(ar) < 3: continue
        imps = [r.imp for r, _ in ar]; im = min(imps)
        info = []
        for r, e in ar:
            x, z, tx, tz = arm(r, e, 14.0); info.append((r, x, z, tx, tz))
        if len(set(imps)) > 1: main = [r.imp == im for r, *_ in info]
        else:                                            # все одной важности: главная - самая прямая пара, третья уступает
            if len(info) != 3: continue
            bestc, bi = 0, None
            for a in range(3):
                for b in range(a + 1, 3):
                    c = -(info[a][3] * info[b][3] + info[a][4] * info[b][4])
                    if c > bestc: bestc, bi = c, (a, b)
            if bestc < 0.866: continue
            main = [q in bi for q in range(3)]
        for (r, x, z, tx, tz), mn in zip(info, main):
            off = r.w / 2 + 2.5; rx_, rz_ = tz, -tx          # справа от подъезжающего (едет к узлу: −t; справа - (tz, −tx))
            SX.append(x + rx_ * off); SZ.append(z + rz_ * off); SR.append(rot_to(tx, tz)); SM.append(MI['sg_main' if mn else 'sg_yield'])
    elif dn1 >= 0.2 and hsh(key[0] * 5 + key[1], 11) < 0.12:
        pr = [(r, e) for r, e in arms if r.imp <= 4 and r.L >= 25]
        if not pr: continue
        r, e = pr[int(hsh(key[0] + key[1], 12) * len(pr))]
        x, z, tx, tz = arm(r, e, 9 + 6 * hsh(key[0], 13)); sd = (-1, 1)[int(hsh(key[1], 14) * 2)]; nx, nz = -tz * sd, tx * sd; off = r.w / 2 + 2.8
        q = hsh(key[0] * 3 + key[1], 15); name = 'pr_vend' if q < 0.4 else 'pr_vend2' if q < 0.7 else 'pr_booth'
        VX.append(x + nx * off); VZ.append(z + nz * off); VR.append(rot_to(-nx, -nz)); VM.append((name, tx, tz))
SX, SZ, SR, SM = map(np.array, (SX, SZ, SR, SM))
if len(SX):
    g = free_r(SX, SZ, 0.4)
    for x, z, r, m in zip(SX[g], SZ[g], SR[g], SM[g]): out.append((x, z, r, m))
    log(f'знаков {int(g.sum())} (кандидатов {len(SX)}), «Главная» {int((SM[g] == MI["sg_main"]).sum())}, «Уступи дорогу» {int((SM[g] == MI["sg_yield"]).sum())}')
VX, VZ, VR = map(np.array, (VX, VZ, VR))
if len(VX):
    g = free_r(VX, VZ, 0.6); n_v = 0
    for i in np.where(g)[0]:
        name, tx, tz = VM[i]; out.append((VX[i], VZ[i], VR[i], MI[name])); n_v += 1
        if name != 'pr_booth' and hsh(i, 16) < 0.6:  # автоматы - парой
            x2, z2 = VX[i] + tx * 1.15, VZ[i] + tz * 1.15
            if free(np.array([x2]), np.array([z2]))[0]: out.append((x2, z2, VR[i], MI['pr_vend2' if name == 'pr_vend' else 'pr_vend']))
    log(f'автоматов и будок: площадок {n_v}')

# ── баки у многоэтажных жилых (вид 1): у торца, в 4 м от стены
sel = np.where((BRK == 1) & (BPV == 0))[0]; sel = sel[np.array([hsh(int(i), 21) < 0.6 for i in sel], bool)] if len(sel) else sel
sd = np.array([1 if hsh(int(i), 22) < 0.5 else -1 for i in sel]); e = BW[sel] / 2 + 4
wx, wz = BX[sel] + np.cos(BR[sel]) * e * sd, BZ[sel] + np.sin(BR[sel]) * e * sd
g = free_r(wx, wz, 0.8)
for i, x, z, s_ in zip(sel[g], wx[g], wz[g], sd[g]): out.append((x, z, math.atan2(math.cos(BR[i]) * s_, math.sin(BR[i]) * s_) + (math.pi if hsh(int(i), 23) < 0.5 else 0), MI['pr_wbins']))
log(f'баков (кандидатов {len(sel)}) {int(g.sum())}')

# ── село: частные дома (вид 0, без модели Прованса) в редкой застройке - штакетник со стороны фасада; поля у ферм - трактор, комбайн, башня, вышка
vil = np.where((BRK == 0) & (BPV == 0) & (BW * BD >= 50))[0]
vil = vil[dat(D3, BX[vil], BZ[vil]) < VILLAGE_D3]
log(f'частных домов в селе {len(vil)}')
PX, PZ, PR = [], [], []
for i in vil:
    if hsh(int(i), 31) > 0.22: continue
    u = np.array([math.cos(BR[i]), math.sin(BR[i])]); v = np.array([-u[1], u[0]]) * (-1 if BFL[i] else 1)
    L = BW[i] + 6; n = max(2, int(round(L / 3))); c = np.array([BX[i], BZ[i]]) + v * (BD[i] / 2 + 4)
    for k in range(n):
        t = (k + 0.5) * L / n - L / 2; p = c + u * t; PX.append(p[0]); PZ.append(p[1]); PR.append(-BR[i])
PX, PZ, PR = map(np.array, (PX, PZ, PR))
g = free(PX, PZ) & (road_dist(PX, PZ) < 45) if len(PX) else np.zeros(0, bool)
for x, z, r in zip(PX[g], PZ[g], PR[g]): out.append((x, z, r, MI['v_picket']))
log(f'штакетника секций {int(g.sum())} (кандидатов {len(PX)})')
FX, FZ, FR_, FM = [], [], [], []
for i in vil:
    h = hsh(int(i), 41); a = hsh(int(i), 42) * 2 * math.pi
    if h < 0.012: d, m = 35 + hsh(int(i), 43) * 30, 'v_tractor'
    elif h < 0.02: continue   # зима: комбайн в снежном поле не к месту
    elif h < 0.023: d, m = 40, 'v_wtower'
    elif h < 0.026: d, m = 70, 'm_5g'
    else: continue
    FX.append(BX[i] + math.cos(a) * d); FZ.append(BZ[i] + math.sin(a) * d); FR_.append(a if m in ('v_tractor', 'v_combine') else hsh(int(i), 44) * 6); FM.append(m)
FX, FZ, FR_ = map(np.array, (FX, FZ, FR_))
if len(FX):
    g = free_r(FX, FZ, 6)
    cv = cover0(FX, FZ); field = (cv == 11) | (cv == 3) | (crop(FX, FZ) > 80)   # по летнему покрову (orig/): у мира зимой поле, луг и лес - один класс 6 «снег» (bake.py)
    for i in np.where(g & field)[0]: out.append((FX[i], FZ[i], FR_[i], MI[FM[i]]))
    log(f'ферм: предметов в полях {int((g & field).sum())} (кандидатов {len(FX)})')

# ── запись
out = [o for o in out if abs(o[0]) < LIM and abs(o[1]) < LIM]
PA = np.zeros(len(out), dtype=[('x', '<f4'), ('z', '<f4'), ('r', '<u2'), ('m', 'u1'), ('_', 'u1', 5)])
q = np.array(out, float); PA['x'] = q[:, 0]; PA['z'] = q[:, 1]; PA['r'] = np.round((q[:, 2] % (2 * math.pi)) / (2 * math.pi) * 65536) % 65536; PA['m'] = q[:, 3]
open(f'{WA}/props.bin', 'wb').write(PA.tobytes())
J = json.load(open(f'{WA}/world.json')); J.setdefault('river', {})['props'] = {'n': int(len(PA)), 'v': hashlib.sha1(PA.tobytes()).hexdigest()[:10], 'keys': KEYS}
json.dump(J, open(f'{WA}/world.json', 'w'), ensure_ascii=False, indent=1)
cnt = np.bincount(PA['m'], minlength=len(KEYS))
log(f'props.bin {PA.nbytes / 1e6:.2f} МБ, предметов {len(PA)}: ' + ', '.join(f'{k} {int(c)}' for k, c in zip(KEYS, cnt)))
