# smphelp.py — общие построители (из Искандер-М/build.py): mk, inset, xprism, yprism, cbox, hatch, bolts_ring, bolt_row, sweep, rope, catenary, arc_pts. Исполняется внутри build.py.

def mk(b, pivot=(0, 0, 0), parent=None, sharp=32):
    pv = Vector(pivot)
    bmesh.ops.translate(b.bm, verts=b.bm.verts, vec=-pv)
    o = b.finish(COL, sharp=sharp)
    o.location = pv - (PIV[parent.name] if parent else Vector())
    if parent: o.parent = parent
    PIV[o.name] = pv.copy()
    return o


def inset(poly, d):
    """сдвиг многоугольника [(a, b)] внутрь на d (по биссектрисам)"""
    n = len(poly); out = []
    cx = sum(p[0] for p in poly) / n; cy = sum(p[1] for p in poly) / n
    for i in range(n):
        p0, p1, p2 = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        e1 = (p1 - p0).normalized(); e2 = (p2 - p1).normalized()
        n1 = Vector((-e1.y, e1.x)); n2 = Vector((-e2.y, e2.x)); bis = n1 + n2
        if bis.length < 1e-6: bis = n1
        bis.normalize(); k = d / max(bis.dot(n1), 0.3); q = p1 + bis * k
        if (q - Vector((cx, cy))).length > (p1 - Vector((cx, cy))).length: q = p1 - bis * k
        out.append((q.x, q.y))
    return out


def xprism(b, prof, x0, x1, mat, ch=0.0):
    """тело из профиля [(Y, Z)] вдоль X от x0 до x1; ch - фаска боковых кромок"""
    if ch > 0:
        e = inset(prof, ch)
        rings = [[V(x0, y, z) for y, z in e], [V(x0 + ch, y, z) for y, z in prof], [V(x1 - ch, y, z) for y, z in prof], [V(x1, y, z) for y, z in e]]
    else:
        rings = [[V(x0, y, z) for y, z in prof], [V(x1, y, z) for y, z in prof]]
    b.loft(rings, mat)


def yprism(b, prof, y0, y1, mat):
    """тело из профиля [(X, Z)] вдоль Y"""
    b.loft([[V(x, y0, z) for x, z in prof], [V(x, y1, z) for x, z in prof]], mat)


def cbox(b, lo, hi, mat, ch=0.03):
    """брусок с фасками вертикальных и верхних кромок (по X-профилю)"""
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    c = min(ch, (y1 - y0) / 3, (z1 - z0) / 3, (x1 - x0) / 3)
    prof = [(y0, z0), (y1, z0), (y1, z1 - c), (y1 - c, z1), (y0 + c, z1), (y0, z1 - c)]
    xprism(b, prof, x0, x1, mat, ch=c)


HLOG = []   # журнал для детальной копии (hi.py): ('hatch'|'bolts'|'ring', имя объекта, параметры)


def hatch(b, x, y0, y1, z0, z1, side, mat=None, hinge=True, handle=True, rim=True):
    """лючок на борту: рамка-кант 2 см, петли, ручка (side ±1 - наружу +X/−X); rim=False - дверь заподлицо (зазор и петли - в детальной копии)"""
    mat = M_BODY if mat is None else mat; t = 0.012
    HLOG.append(('hatch', b.name, (x, y0, y1, z0, z1, side, rim)))
    for k, (ya, za, yb, zb) in enumerate(((y0 + 0.025, z0, y1 - 0.025, z0 + 0.025), (y0 + 0.025, z1 - 0.025, y1 - 0.025, z1), (y0, z0, y0 + 0.025, z1), (y1 - 0.025, z0, y1, z1)) if rim else ()):
        tt = t * (1.0 if k < 2 else 1.25)                                                 # стойки рамки чуть толще перекладин - углы без мерцания
        xa, xb = (x, x + side * tt) if side > 0 else (x + side * tt, x)
        b.box(((xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2), (abs(xb - xa), yb - ya, zb - za), mat)
    if hinge:
        for zz in (z0 + 0.12, z1 - 0.12):
            b.cyl(V(x + side * 0.02, y0 + 0.01, zz - 0.04), V(x + side * 0.02, y0 + 0.01, zz + 0.04), 0.014, 0.014, M_STEEL, n=6)
    if handle:
        yh = y1 - 0.09; zc = (z0 + z1) / 2
        b.bar(V(x + side * 0.045, yh, zc - 0.07), V(x + side * 0.045, yh, zc + 0.07), 0.02, 0.02, M_STEEL)
        for zz in (zc - 0.07, zc + 0.07): b.bar(V(x, yh, zz), V(x + side * 0.05, yh, zz), 0.018, 0.018, M_STEEL)


def bolts_ring(b, o, ax, r, n, mat=M_STEEL, h=0.025, rb=0.018):
    HLOG.append(('ring', b.name, (tuple(o), tuple(ax), r, n, h, rb)))
    o, ax = Vector(o), Vector(ax).normalized(); u = ax.orthogonal().normalized(); w = ax.cross(u)
    for k in range(n):
        a = 2 * math.pi * k / n; d = u * math.cos(a) + w * math.sin(a); p = o + d * r
        b.cyl(p - d * 0.005, p + d * h, rb, rb * 0.9, mat, n=6)


def bolt_row(b, p0, p1, n, nrm, rb=0.011, h=0.010, mat=M_BODY):
    """ряд болтов (шестигранные головки) от p0 до p1 наружу nrm"""
    HLOG.append(('bolts', b.name, (tuple(p0), tuple(p1), n, tuple(nrm), rb, h)))
    p0, p1, nn = Vector(p0), Vector(p1), Vector(nrm).normalized()
    for k in range(n):
        p = p0 + (p1 - p0) * (k / max(1, n - 1)); b.cyl(p - nn * 0.004, p + nn * h, rb, rb * 0.85, mat, n=6)


def sweep(b, pts, rad, mat, ns=5, caps=True):
    """труба по гладкой ломаной: кольца перпендикулярно касательной (рамка переносится без скручивания)"""
    pts = [Vector(p) for p in pts]; rings = []; nrm = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if nrm is None: nrm = t.orthogonal().normalized()
        nrm = (nrm - t * nrm.dot(t)).normalized(); w = t.cross(nrm)
        rings.append([p + (nrm * math.cos(2 * math.pi * k / ns) + w * math.sin(2 * math.pi * k / ns)) * rad for k in range(ns)])
    b.loft(rings, mat, caps, caps)


def rope(b, path, r=0.020, mat=None, pitch=0.09, per=5, strands=3):
    """витой трос (Mark 2026-11-18: «тросы - из материала, похожего на верёвки»): 3 пряди винтом вокруг оси пути"""
    mat = M_CANVAS if mat is None else mat
    P = [Vector(p) for p in path]; L_ = sum((q - p).length for p, q in zip(P, P[1:])); n = max(8, int(L_ / pitch * per))
    seg = []; acc = [0.0]
    for p, q in zip(P, P[1:]): acc.append(acc[-1] + (q - p).length)
    def at(d):
        for k in range(len(P) - 1):
            if d <= acc[k + 1] or k == len(P) - 2:
                f = (d - acc[k]) / max(1e-9, acc[k + 1] - acc[k]); return P[k] + (P[k + 1] - P[k]) * f, (P[k + 1] - P[k]).normalized()
    nrm = None; axis = []
    for i in range(n + 1):
        p, t = at(L_ * i / n)
        if nrm is None: nrm = t.orthogonal().normalized()
        nrm = (nrm - t * nrm.dot(t)).normalized(); axis.append((p, t, nrm, t.cross(nrm), L_ * i / n))
    for j in range(strands):
        sp = [p + (nn * math.cos(2 * math.pi * (d / pitch) + 2 * math.pi * j / strands) + ww * math.sin(2 * math.pi * (d / pitch) + 2 * math.pi * j / strands)) * r * 0.45 for p, t, nn, ww, d in axis]
        sweep(b, sp, r * 0.58, mat, ns=5)


def catenary(x0, x1, y, z, sag, n=14, wob=0.0):
    return [V(x0 + (x1 - x0) * k / n, y + wob * math.sin(k * 1.3), z - sag * (1 - (2 * k / n - 1) ** 2)) for k in range(n + 1)]


def arc_pts(cy, cz, r, a0, a1, n):
    return [(cy + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]




def sq_ring(b, c, w, h, r, depth, mat, n=32):
    """плита-рамка: снаружи прямоугольник w × h, внутри круглое отверстие r; от c вдоль +Y на depth (торцевые рамки ТПК)"""
    c = Vector(c); outer, inner = [], []
    for k in range(n):
        a = 2 * math.pi * k / n + math.pi / 4; ca, sa = math.cos(a), math.sin(a)
        m = max(abs(ca) / (w / 2), abs(sa) / (h / 2)); outer.append((ca / m, sa / m)); inner.append((ca * r, sa * r))
    P_ = lambda pts, dy: [c + V(px, dy, pz) for px, pz in pts]
    b.loft([P_(outer, 0), P_(inner, 0), P_(inner, depth), P_(outer, depth)], mat, cap0=False, cap1=False)
