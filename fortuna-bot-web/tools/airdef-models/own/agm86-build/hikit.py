# hikit.py — кирпичи детальной копии (для запекания): накладки-«кожа» с зазорами, болты, заклёпки, сварка, уплотнители, рифление, петли, замки.
# Общие для пусковой SAMP/T (hi.py) и ракеты Aster 30 (Aster30/build.py). Исполняется после smpkit/smphelp (нужны B, V, lathe, sweep, inset, _clip, M_*).
import math
from mathutils import Vector
GAP, SKIN = 0.006, 0.002


def frame(n):
    n = Vector(n).normalized()
    if abs(n.x) > 0.9: u = V(0, 1, 0)
    elif abs(n.y) > 0.9: u = V(1, 0, 0)
    else: u = V(1, 0, 0) if abs(n.x) < 0.9 else V(0, 1, 0)
    u = (u - n * u.dot(n)).normalized(); return u, n.cross(u)


# ───────────── кирпичи ─────────────
def slab(b, o, u, v, n, poly, t=SKIN, base=-0.022, ch=0.0012, mat=M_BODY):
    """плоская накладка по многоугольнику [(a, c)] в плоскости (o, u, v), от base до t по нормали n, верхняя кромка - фаска ch"""
    if len(poly) < 3: return
    if _area(poly) < 0: poly = poly[::-1]
    P_ = lambda a, c, d: o + u * a + v * c + n * d
    top = inset(poly, ch) if ch > 0 else poly
    b.loft([[P_(a, c, base) for a, c in poly], [P_(a, c, t - ch) for a, c in poly], [P_(a, c, t) for a, c in top]], mat)


def _area(poly):
    return 0.5 * sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly)))


def hull(pts):
    pts = sorted(set((round(a, 6), round(c, 6)) for a, c in pts))
    cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 1e-9: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 1e-9: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def clip_convex(poly, region):
    """отсечь многоугольник выпуклой оболочкой region [(a, c)] (CCW)"""
    region = hull(region)
    for k in range(len(region)):
        (pa, pc), (qa, qc) = region[k], region[(k + 1) % len(region)]; da, dc = qa - pa, qc - pc
        poly = _clip(poly, dc, -da, dc * pa - da * pc)
        if len(poly) < 3: return []
    return poly


def rect(a0, c0, a1, c1): return [(a0, c0), (a1, c0), (a1, c1), (a0, c1)]


def panels(b, o, u, v, n, region, rects, mat=M_BODY, t=SKIN):
    """кожа-панели: прямоугольники rects [(a0, c0, a1, c1)] (уже с зазорами), отсечённые областью region"""
    for a0, c0, a1, c1 in rects:
        if a1 - a0 < 0.01 or c1 - c0 < 0.01: continue
        p = clip_convex(rect(a0, c0, a1, c1), region)
        if len(p) >= 3 and abs(_area(p)) > 4e-4: slab(b, o, u, v, n, p, t=t, mat=mat)


def around(box, hole, g=GAP):
    """прямоугольник box с проёмом hole (дверь): 4 куска вокруг + сама дверь, зазор g по контуру проёма"""
    A0, C0, A1, C1 = box; a0, c0, a1, c1 = hole; h = g / 2
    return [(A0, C0, a0 - h, C1), (a1 + h, C0, A1, C1), (a0 - h, c1 + h, a1 + h, C1), (a0 - h, C0, a1 + h, c0 - h), (a0 + h, c0 + h, a1 - h, c1 - h)]


def split(rects, at, axis, g=GAP):
    out = []
    for r in rects:
        a0, c0, a1, c1 = r
        lo, hi_ = (a0, a1) if axis == 'a' else (c0, c1)
        if lo + 0.02 < at < hi_ - 0.02:
            if axis == 'a': out += [(a0, c0, at - g / 2, c1), (at + g / 2, c0, a1, c1)]
            else: out += [(a0, c0, a1, at - g / 2), (a0, at + g / 2, a1, c1)]
        else: out.append(r)
    return out


def hexbolt(b, p, n, s=0.022, h=0.010, washer=True, stud=0.0, mat=M_STEEL):
    """шестигранная головка (под ключ s) с фаской, шайба, по желанию - конец шпильки"""
    p, n = Vector(p), Vector(n).normalized(); u, w = frame(n); R = s / 2 / math.cos(math.pi / 6)
    if washer:
        lathe(b, p - n * 0.002, n, [(0, R * 1.25), (0.0025, R * 1.25), (0.0025, R * 1.05)], mat, n=12, cap0=True, cap1=True)
    z0 = 0.0025 if washer else 0.0
    rings = []
    for d, k in ((z0 - 0.001, 1.0), (z0 + h * 0.80, 1.0), (z0 + h, 0.82)):
        rings.append([p + n * d + (u * math.cos(math.pi / 3 * j + math.pi / 6) + w * math.sin(math.pi / 3 * j + math.pi / 6)) * R * k for j in range(6)])
    b.loft(rings, mat)
    if stud > 0: b.cyl(p + n * (z0 + h - 0.001), p + n * (z0 + h + stud), s * 0.36, s * 0.33, mat, n=8)


def rivet(b, p, n, r=0.0065, mat=M_BODY):
    lathe(b, Vector(p) - Vector(n).normalized() * 0.001, n, [(0, r), (r * 0.35, r * 0.92), (r * 0.6, r * 0.7), (r * 0.78, 0.001)], mat, n=8, cap0=True, cap1=False)


def weld(b, pts, out, r=0.0055, step=0.0062, mat=M_BODY, closed=False):
    """сварной валик по ломаной pts в угол (out - куда смотрит валик, от металла): чешуя - наклонённые капли с шагом step"""
    pts = [Vector(p) for p in pts] + ([Vector(pts[0])] if closed else []); out = Vector(out).normalized()
    for p, q in zip(pts, pts[1:]):
        L = (q - p).length; t = (q - p).normalized(); m = max(2, int(L / step))
        for k in range(m):
            c = p + (q - p) * ((k + 0.5) / m) + out * r * 0.25
            lathe(b, c - t * r * 0.55, t, [(0, 0.0005), (r * 0.25, r * 0.80), (r * 0.70, r), (r * 1.15, r * 0.80), (r * 1.45, 0.0005)], mat, n=7, cap0=False, cap1=False)


def ring_pts(o, ax, r, n=24):
    o, ax = Vector(o), Vector(ax).normalized(); u = ax.orthogonal().normalized(); w = ax.cross(u)
    return [o + (u * math.cos(2 * math.pi * k / n) + w * math.sin(2 * math.pi * k / n)) * r for k in range(n)]


def seal(b, loop, r=0.0065, mat=M_RUBBER):
    """резиновый уплотнитель - трубка по замкнутому контуру"""
    pts = [Vector(p) for p in loop]; dense = []
    for p, q in zip(pts, pts[1:] + pts[:1]):
        m = max(1, int((q - p).length / 0.05))
        for k in range(m): dense.append(p + (q - p) * (k / m))
    sweep(b, dense + dense[:1], r, mat, ns=6, caps=False)


def diamond(b, o, u, v, n, a0, c0, a1, c1, pitch=0.030, mat=M_BODY):
    """рифлёный лист (чечевица ±45°, шаг pitch)"""
    L, W = pitch * 0.72, pitch * 0.20; ia = 0
    a = a0 + pitch / 2
    while a < a1 - pitch / 2:
        c = c0 + pitch / 2; ic = 0
        while c < c1 - pitch / 2:
            ang = math.pi / 4 if (ia + ic) % 2 == 0 else -math.pi / 4; ca, sa = math.cos(ang), math.sin(ang)
            lens = [(-L / 2, 0), (-L / 4, W / 2), (L / 4, W / 2), (L / 2, 0), (L / 4, -W / 2), (-L / 4, -W / 2)]
            slab(b, o, u, v, n, [(a + x * ca - y * sa, c + x * sa + y * ca) for x, y in lens], t=0.0018, base=-0.001, ch=0.0008, mat=mat)
            c += pitch; ic += 1
        a += pitch; ia += 1


def piano_hinge(b, p0, p1, nrm, r=0.008, knuckle=0.05, mat=M_BODY):
    p0, p1, nn = Vector(p0), Vector(p1), Vector(nrm).normalized(); L = (p1 - p0).length; d = (p1 - p0).normalized(); m = max(2, int(L / knuckle))
    for k in range(m):
        a = p0 + d * (L * k / m + 0.001); c = p0 + d * (L * (k + 1) / m - 0.001)
        b.cyl(a + nn * r * 0.9, c + nn * r * 0.9, r, r, mat, n=8)
    b.cyl(p0 + nn * r * 0.9 - d * 0.004, p0 + nn * r * 0.9, r * 0.45, r * 0.45, M_STEEL, n=6)


def latch(b, p, nrm, mat=M_STEEL):
    """замок-барашек (четверть оборота): шайба-основание, головка со шлицем-барашком"""
    p, nn = Vector(p), Vector(nrm).normalized(); u, w = frame(nn)
    lathe(b, p - nn * 0.002, nn, [(0, 0.024), (0.004, 0.024), (0.006, 0.020), (0.006, 0.001)], mat, n=16, cap0=True, cap1=True)
    b.beam([p + nn * 0.005 - w * 0.018, p + nn * 0.005 + w * 0.018], u, 0.008, 0.010, mat)


