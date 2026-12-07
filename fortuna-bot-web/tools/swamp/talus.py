# -*- coding: utf-8 -*-
# «Туманная топь»: насыпи бокажа (сборщик «Бретань», bz_talus / bz_talus_b) по живым изгородям IGN BD TOPO (zone_de_vegetation nature «Haie»,
# © IGN, Licence Ouverte Etalab 2.0). Полигон изгороди → растр 2 м → осевая линия (утоньшение Чжана-Суэня) → ломаные → звенья по 10 м
# (концы звеньев стыкуются: звено стоит серединой на отрезке ломаной, поворот - по отрезку, масштаб x - длина отрезка / 10, 0,6…1,35).
# Каждое 2-3-е звено - bz_talus_b (сломанный тетард и ясень, паспорт). На площадках целей (sites.json + 40 м) и в постройках (bld.bin + 2 м) звеньев нет.
# Пишет games/airdef/avia/world-arree/talus.bin: 8 байт на звено - x, z (int16, 0,5 м), поворот (uint16, 0…2π), масштаб x (uint8, 0,01), вариант (uint8: 0 talus, 1 talus_b);
# звенья отсортированы по клеткам 256 м (world.json river.talus: n, v, cs, idx - начало каждой клетки, чтобы игра брала только окно у камеры).
#   /usr/bin/python3 tools/swamp/talus.py
import os, json, time, hashlib, math
import numpy as np
from rasterio import features
from rasterio.transform import Affine

D = os.path.dirname(os.path.abspath(__file__)); DATA = f'{D}/data'; WA = os.path.normpath(f'{D}/../../games/airdef/avia/world-arree')
t0 = time.time()
def log(s): print(f'{time.time() - t0:7.1f} с  {s}', flush=True)
HALF, PX = 16384, 2.0; N = int(2 * HALF / PX)
TR = Affine(PX, 0, -HALF, 0, -PX, HALF)          # строка j - z = j * PX - HALF (ось z игры - на юг, в json z как у игры: рисуем по (x, -z))
sh = []
for f in json.load(open(f'{DATA}/zone_de_vegetation.json'))['f']:
    if f['p'].get('nature') != 'Haie' or not f['g']: continue
    for poly in f['g']['c']: sh.append(({'type': 'Polygon', 'coordinates': [[(x, -z) for x, z in r] for r in poly]}, 1))
M = features.rasterize(sh, out_shape=(N, N), transform=TR, fill=0, dtype='uint8', all_touched=False).astype(bool)
log(f'изгородей {len(sh)}, пикселей {int(M.sum())} ({M.sum() * PX * PX / 1e6:.1f} км²)')

def thin(B):  # Чжан-Суэнь, векторно; B - bool с рамкой 1
    B = B.copy()
    while True:
        ch = 0
        for step in (0, 1):
            P = [np.roll(np.roll(B, -dj, 0), -di, 1) for dj, di in ((-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1))]  # P2…P9
            Pi = [p.astype(np.uint8) for p in P]
            nb = sum(Pi); tr = sum(((Pi[k] == 0) & (Pi[(k + 1) % 8] == 1)).astype(np.uint8) for k in range(8))
            if step == 0: c = (Pi[0] * Pi[2] * Pi[4] == 0) & (Pi[2] * Pi[4] * Pi[6] == 0)
            else: c = (Pi[0] * Pi[2] * Pi[6] == 0) & (Pi[0] * Pi[4] * Pi[6] == 0)
            rm = B & (nb >= 2) & (nb <= 6) & (tr == 1) & c
            n = int(rm.sum()); ch += n; B &= ~rm
        if not ch: return B
SK = np.zeros_like(M); T = 2048
rows = np.where(M.any(1))[0]
for j0 in range(0, N, T):
    a, b = max(0, j0 - 16), min(N, j0 + T + 16)
    if not M[a:b].any(): continue
    for i0 in range(0, N, T):
        c0, c1 = max(0, i0 - 16), min(N, i0 + T + 16); blk = M[a:b, c0:c1]
        if not blk.any(): continue
        S = thin(np.pad(blk, 1))[1:-1, 1:-1]
        SK[j0:min(N, j0 + T), i0:min(N, i0 + T)] = S[j0 - a:j0 - a + min(T, N - j0), i0 - c0:i0 - c0 + min(T, N - i0)]
log(f'осевых пикселей {int(SK.sum())} (~{SK.sum() * PX / 1000:.0f} км)')

# ломаные: обход 8-связных пикселей от концов (у кого один сосед), потом остатки (кольца)
J, I = np.nonzero(SK); idx = {(int(j), int(i)) for j, i in zip(J, I)}
NB = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1))
def nbrs(p): return [(p[0] + a, p[1] + b) for a, b in NB if (p[0] + a, p[1] + b) in idx]
lines = []
ends = [p for p in idx if len(nbrs(p)) == 1]
def walk(p):
    L = [p]; idx.discard(p)
    while True:
        n = nbrs(L[-1])
        if not n: return L
        q = min(n, key=lambda q: abs(q[0] - L[-1][0]) + abs(q[1] - L[-1][1]))  # прямой сосед раньше диагонального
        idx.discard(q); L.append(q)
for p in ends:
    if p in idx: lines.append(walk(p))
while idx: lines.append(walk(next(iter(idx))))
log(f'ломаных {len(lines)}')

S = json.load(open(f'{DATA}/sites.json'))
FR = [(o['x'] + o.get('rx', 0), o['z'] + o.get('rz', 0), o['w'] / 2 + 40, o['d'] / 2 + 40) for o in S.values() if 'w' in o]
B = np.fromfile(f'{WA}/bld.bin', dtype=[('x', '<i2'), ('z', '<i2'), ('w', '<u2'), ('d', '<u2'), ('h', '<u2'), ('r', 'u1'), ('k', 'u1')])
BM = np.zeros((N // 2, N // 2), bool)  # постройки + 2 м, растр 4 м
for x, z, w, d, r in zip(B['x'] / 2, B['z'] / 2, B['w'] / 10 + 4, B['d'] / 10 + 4, B['r'] / 256 * math.pi):
    c, s = math.cos(r), math.sin(r); ex, ez = abs(c) * w / 2 + abs(s) * d / 2, abs(s) * w / 2 + abs(c) * d / 2
    BM[max(0, int((z - ez + HALF) / 4)):int((z + ez + HALF) / 4) + 1, max(0, int((x - ex + HALF) / 4)):int((x + ex + HALF) / 4) + 1] = True
def hh(i, s): h = (i * 2654435761 + s * 40503) & 0xffffffff; h ^= h >> 15; h = (h * 2246822519) & 0xffffffff; return ((h ^ (h >> 13)) & 0xffff) / 65536
out = []; drop = 0
for li, L in enumerate(lines):
    P = np.array([(i * PX - HALF + PX / 2, j * PX - HALF + PX / 2) for j, i in L], float)   # x, z (z = j * PX - HALF: строка растра по (x, -z) → z = HALF - …)
    P[:, 1] = -(HALF - (np.array([j for j, i in L]) * PX + PX / 2))
    if len(P) < 3: continue
    seg = np.hypot(*np.diff(P, axis=0).T); s = np.concatenate([[0], np.cumsum(seg)]); tot = s[-1]
    if tot < 6: continue
    n = max(1, int(round(tot / 10))); st = tot / n
    if not (6 <= st <= 13.5): continue
    k = np.linspace(0, tot, n + 1); Q = np.stack([np.interp(k, s, P[:, 0]), np.interp(k, s, P[:, 1])], 1)
    for q in range(n):
        a, b = Q[q], Q[q + 1]; cx, cz = (a + b) / 2; L2 = math.hypot(*(b - a))
        if L2 < 5: continue
        if any(abs(cx - fx) < fw and abs(cz - fz) < fd for fx, fz, fw, fd in FR) or BM[min(N // 2 - 1, int((cz + HALF) / 4)), min(N // 2 - 1, int((cx + HALF) / 4))]: drop += 1; continue
        rot = math.atan2(-(b[1] - a[1]), b[0] - a[0]) % (2 * math.pi)   # ось x модели вдоль отрезка (поворот вокруг Y: x' = cos, z' = -sin)
        out.append((cx, cz, rot, min(1.35, max(0.6, L2 / 10)), 1 if hh(li * 131 + q, 5) < 0.38 else 0))
A = np.array(out)
log(f'звеньев {len(A)} (~{A[:, 3].sum() * 10 / 1000:.0f} км), убрано у целей и построек {drop}, вариант _b {int(A[:, 4].sum())}')
CS = 256; GN = int(2 * HALF / CS)
cell = (np.clip(((A[:, 1] + HALF) // CS).astype(int), 0, GN - 1) * GN + np.clip(((A[:, 0] + HALF) // CS).astype(int), 0, GN - 1))
o = np.argsort(cell, kind='stable'); A = A[o]; cell = cell[o]
rec = np.zeros(len(A), dtype=[('x', '<i2'), ('z', '<i2'), ('r', '<u2'), ('s', 'u1'), ('v', 'u1')])
rec['x'] = np.clip(np.round(A[:, 0] * 2), -32767, 32767); rec['z'] = np.clip(np.round(A[:, 1] * 2), -32767, 32767)
rec['r'] = np.round(A[:, 2] / (2 * math.pi) * 65536) % 65536; rec['s'] = np.round(A[:, 3] * 100); rec['v'] = A[:, 4]
open(f'{WA}/talus.bin', 'wb').write(rec.tobytes())
start = np.searchsorted(cell, np.arange(GN * GN + 1)).astype(np.int32)
open(f'{WA}/talus_idx.bin', 'wb').write(start.tobytes())
Jw = json.load(open(f'{WA}/world.json')); Jw.setdefault('river', {})['talus'] = {'n': int(len(rec)), 'v': hashlib.sha1(rec.tobytes()).hexdigest()[:10], 'cs': CS, 'gn': GN, 'half': HALF}
json.dump(Jw, open(f'{WA}/world.json', 'w'), ensure_ascii=False, indent=1)
log(f'talus.bin {rec.nbytes / 1e6:.1f} МБ, talus_idx.bin {start.nbytes / 1e6:.2f} МБ')
