# m24_geo.py - свой Ми-24В: корпус, мотогондолы, обтекатель редуктора, хвостовая балка, киль, стабилизатор, крыло, фонари.
# Оси: метры, нос +Y, верх +Z, земля z = 0 (шасси выпущено), x = 0 - ось симметрии. Размеры: чертёж 02 (17 506 от носа до киля, база 4 390),
# сечения и силуэты - замеры референсной модели в метрах (_ref/sl_body.json, prof2), ничего из неё не переносится.
import math, bmesh
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_GLASS, G_COCK, G_SEAM, G_DUCT
from modelkit import B

PARTS, STATIONS, INFO = h.PARTS, h.STATIONS, h.INFO
h.FX.clear()
HUB = Vector((0.0, -0.41, 4.55))            # центр втулки несущего винта
TR_C = Vector((-0.66, -10.62, 4.55))        # центр рулевого винта (слева, у Ми-24В)

# ───── корпус: (y, верх, низ, полуширина верха, низа, показатель верха, низа) ─────
HULL = [
    (5.99, 1.24, 1.10, 0.03, 0.03, 2.0, 2.0),
    (5.90, 1.29, 1.00, 0.26, 0.28, 2.4, 2.4),
    (5.70, 1.36, 0.90, 0.43, 0.47, 2.8, 2.6),
    (5.40, 1.42, 0.79, 0.52, 0.62, 3.0, 2.8),
    (5.00, 1.50, 0.73, 0.60, 0.72, 3.4, 3.0),
    (4.60, 1.55, 0.72, 0.64, 0.79, 3.6, 3.2),
    (4.30, 1.62, 0.72, 0.66, 0.83, 3.6, 3.4),
    (4.15, 1.80, 0.72, 0.66, 0.84, 3.6, 3.4),
    (3.95, 2.04, 0.72, 0.66, 0.85, 3.6, 3.4),
    (3.40, 2.12, 0.72, 0.67, 0.88, 3.6, 3.4),
    (2.95, 2.18, 0.74, 0.69, 0.91, 3.4, 3.6),
    (2.80, 2.60, 0.75, 0.70, 0.92, 3.0, 3.6),
    (2.62, 2.94, 0.75, 0.71, 0.93, 2.8, 3.6),
    (2.00, 3.00, 0.74, 0.72, 0.94, 2.8, 3.6),
    (0.00, 3.04, 0.72, 0.73, 0.95, 2.8, 3.6),
    (-1.50, 3.10, 0.72, 0.73, 0.95, 2.8, 3.6),
    (-2.00, 3.15, 0.82, 0.70, 0.89, 2.8, 3.2),
    (-2.50, 3.25, 1.02, 0.64, 0.83, 2.6, 3.0),
    (-3.00, 3.31, 1.20, 0.58, 0.72, 2.4, 2.8),
    (-3.50, 3.33, 1.42, 0.52, 0.61, 2.2, 2.6),
    (-4.00, 3.32, 1.66, 0.47, 0.51, 2.1, 2.4),
    (-5.00, 3.28, 2.00, 0.42, 0.45, 2.0, 2.2),
    (-6.00, 3.26, 2.12, 0.38, 0.41, 2.0, 2.2),
    (-7.00, 3.24, 2.26, 0.33, 0.35, 2.0, 2.1),
    (-8.00, 3.21, 2.40, 0.29, 0.31, 2.0, 2.1),
    (-9.00, 3.20, 2.52, 0.25, 0.27, 2.0, 2.0),
    (-9.80, 3.16, 2.64, 0.21, 0.23, 2.0, 2.0),
    (-10.25, 3.10, 2.80, 0.16, 0.17, 2.0, 2.0),
]
# мотогондолы (по одной на борт, центр xc): (y, верх, низ, hw верха, hw низа, nt, nb)
NAC = [
    (2.48, 3.50, 3.06, 0.25, 0.25, 2.0, 2.0),
    (2.36, 3.58, 2.98, 0.33, 0.35, 2.2, 2.2),
    (2.00, 3.62, 2.92, 0.37, 0.40, 2.4, 2.4),
    (1.20, 3.62, 2.92, 0.38, 0.41, 2.4, 2.4),
    (0.70, 3.56, 2.94, 0.36, 0.40, 2.4, 2.4),
    (0.10, 3.44, 2.98, 0.30, 0.34, 2.2, 2.2),
]
NAC_X = 0.48
# обтекатель главного редуктора (горб за двигателями)
FAIR = [
    (1.30, 3.56, 2.95, 0.55, 0.86, 2.4, 2.4),
    (1.00, 3.92, 2.95, 0.56, 0.90, 2.4, 2.4),
    (0.55, 4.10, 2.95, 0.56, 0.92, 2.6, 2.4),
    (-0.80, 4.12, 2.95, 0.56, 0.92, 2.6, 2.4),
    (-1.80, 4.03, 2.95, 0.54, 0.90, 2.6, 2.4),
    (-2.40, 3.88, 2.98, 0.48, 0.80, 2.4, 2.4),
    (-2.90, 3.62, 3.00, 0.40, 0.62, 2.2, 2.4),
    (-3.40, 3.36, 3.02, 0.30, 0.44, 2.0, 2.2),
]


def hull():
    t = h.Table(HULL); ys = sorted(set([r[0] for r in HULL] + h.ys_range(5.99, -10.25, 0.12)), reverse=True)
    return h.body('body', t, ys, n=72, cap0=True, cap1=True, sharp=50)


def nacelles():
    out = []
    for sx in (1, -1):
        rows = [r + (sx * NAC_X,) for r in NAC]; t = h.Table(rows)
        out.append(h.body(f'nac_{"r" if sx > 0 else "l"}', t, h.ys_range(2.48, 0.10, 0.08), n=56, sharp=50))
    return out


def fairing():
    t = h.Table(FAIR); return h.body('fair', t, h.ys_range(1.30, -3.40, 0.08), n=64, sharp=50)


def fin():
    """Киль - несимметричный профиль (у Ми-24 он работает как крыло, разгружая рулевой винт); хорды горизонтальны, сечения по высоте."""
    secs = []
    for z, le, ch in ((2.90, -8.62, 1.50), (3.30, -9.06, 1.34), (3.80, -9.62, 1.15), (4.30, -10.16, 0.98), (4.70, -10.56, 0.86), (4.92, -10.78, 0.78)):
        secs.append(((0.0, le, z), ch, 0.15, (0, -1, 0), (-1, 0, 0)))
    return h.wing_obj('fin', secs, nu=16, sharp=45)


def stab():
    out = []
    for sx in (1, -1):
        secs = [((sx * 0.12, -8.56, 2.96), 0.78, 0.12, (0, -1, 0), (0, 0, 1)), ((sx * 1.00, -8.57, 2.96), 0.76, 0.11, (0, -1, 0), (0, 0, 1)),
                ((sx * 1.62, -8.62, 2.96), 0.70, 0.10, (0, -1, 0), (0, 0, 1))]
        if sx < 0: secs.reverse()
        out.append(h.wing_obj(f'stab_{"r" if sx > 0 else "l"}', secs, nu=14, sharp=40))
    return out


WING = dict(x0=0.62, x1=3.72, le0=-0.86, le1=-1.42, ch0=1.84, ch1=0.78, z0=2.68, anh=11.0)


def wing_pt(sx, x, frac=0.0):
    """Точка на средней линии крыла: x - размах (м от оси), frac - доля хорды от носка."""
    W = WING; t = (x - W['x0']) / (W['x1'] - W['x0']); le = W['le0'] + (W['le1'] - W['le0']) * t; ch = W['ch0'] + (W['ch1'] - W['ch0']) * t
    z = W['z0'] - (x - W['x0']) * math.tan(math.radians(W['anh']))
    return Vector((sx * x, le - ch * frac, z)), ch


def wing():
    out = []; a = math.radians(WING['anh'])
    for sx in (1, -1):
        secs = []
        for x, tc in ((0.40, 0.15), (0.62, 0.15), (0.95, 0.15), (1.8, 0.13), (2.8, 0.12), (3.72, 0.11)):
            p, ch = wing_pt(sx, x); secs.append((p, ch, tc, (0, -1, 0), (sx * math.sin(a), 0, math.cos(a))))
        if sx < 0: secs.reverse()
        out.append(h.wing_obj(f'wing_{"r" if sx > 0 else "l"}', secs, nu=18, sharp=40))
    return out


# ───── фонари (rev 3b, Mark 2026-12-07 - фото Ми-24: «двойной пузырь»): кольцо - скруглённый пузырь, а не многогранник. Половина сечения - кривая Безье
# от подоконника (ws, zs) через выпуклый борт-блистер к плоскому верху (0, zt); 7 точек на половину равномерно по длине дуги. y точки = yb - (z - zs) * slope
# индексы кольца: 0 юбка справа, 1 подоконник справа, 2-6 борт и плечо справа, 7 верх по оси, 8-12 слева, 13 подоконник слева, 14 юбка слева
NH = 7
SIDE_R, SIDE_L, ROOF, ALL = [1, 2, 3, 4], [10, 11, 12, 13], [4, 5, 6, 7, 8, 9, 10], list(range(1, 14))


def can_ring(yb, zs, ws, zt, wt, slope, bulge=1.0):
    P = [(ws, zs), (ws * bulge * 1.15, zs + 0.52 * (zt - zs)), (wt * 1.55, zt), (0.0, zt)]
    def bz(t):
        u = 1 - t; c = (u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3)
        return (sum(c[i] * P[i][0] for i in range(4)), sum(c[i] * P[i][1] for i in range(4)))
    S = [bz(i / 240) for i in range(241)]; L = [0.0]
    for q0, q1 in zip(S[:-1], S[1:]): L.append(L[-1] + math.hypot(q1[0] - q0[0], q1[1] - q0[1]))
    half = []
    for k in range(NH):
        tgt = L[-1] * k / (NH - 1); i = min(range(241), key=lambda j: abs(L[j] - tgt)); half.append(S[i])
    half[-1] = (0.0, zt)
    pts2 = [(ws, zs - 0.08)] + half + [(-x, z) for x, z in reversed(half[:-1])] + [(-ws, zs - 0.08)]
    return [Vector((x, yb - (z - zs) * slope, z)) for x, z in pts2]


GUN_CAN = [(5.87, 1.29, 0.30, 1.98, 0.17, 0.62, 1.0), (5.62, 1.38, 0.46, 2.10, 0.24, 0.30, 1.04), (5.30, 1.45, 0.56, 2.13, 0.28, 0.0, 1.08), (4.80, 1.53, 0.61, 2.12, 0.28, 0.0, 1.08),
           (4.42, 1.58, 0.62, 2.08, 0.26, -0.25, 1.05)]   # rev 3b: задний пояс оператора; дальше перемычка до лобового лётчика (bridge)
PIL_CAN = [(4.20, 1.90, 0.58, 2.93, 0.30, 0.62, 1.0), (3.62, 2.08, 0.62, 2.95, 0.33, 0.25, 1.07), (3.00, 2.16, 0.62, 2.95, 0.34, 0.0, 1.07), (2.80, 2.20, 0.62, 2.95, 0.34, -0.15, 1.04)]   # rev 3b: лобовое круче, дверь с 3,62


def contour(rows, z_off=-0.05, inset=0.006, sub=4):
    """Нижний контур фонаря (замкнутый): перед слева направо, правый борт назад, зад справа налево, левый борт вперёд."""
    def at(r, x, z): return Vector((x, r[0] - (z - r[1]) * r[5], z))
    def side(sx):
        pts = []
        for a, b in zip(rows[:-1], rows[1:]):
            for k in range(sub):
                t = k / sub; r = [a[i] + (b[i] - a[i]) * t for i in range(6)]
                pts.append(at(r, sx * (r[2] - inset), r[1] + z_off))
        r = rows[-1]; pts.append(at(r, sx * (r[2] - inset), r[1] + z_off)); return pts
    def edge(r, d, x0, x1, n=8):
        return [at(r, x0 + (x1 - x0) * k / n, r[1] + z_off) + Vector((0, d * inset, 0)) for k in range(1, n)]
    f, b_ = rows[0], rows[-1]
    return (edge(f, -1, -(f[2] - inset), f[2] - inset) + side(1) + edge(b_, 1, b_[2] - inset, -(b_[2] - inset)) + list(reversed(side(-1))))


def curtain(name, rows, hull):
    """rev 2 (Mark 2026-12-07, щели фонарь/корпус): обшивка под кромкой фонарей местами ниже на 8-20 см - у оператора спереди
    видна кабина, у лётчика низ лобовой рамы висит. Юбка в цвет корпуса от нижнего контура фонаря лучом вниз-внутрь до обшивки
    (+4 см в неё); где обшивка выше кромки - юбка короткая и спрятана."""
    from mathutils.bvhtree import BVHTree
    M = hull.matrix_world; bt = BVHTree.FromPolygons([M @ v.co for v in hull.data.vertices], [tuple(p.vertices) for p in hull.data.polygons])
    pts = contour(rows); c = sum(pts, Vector()) / len(pts); rings = []; n_long = 0
    for p in pts:
        inw = Vector((c.x - p.x, c.y - p.y, 0)); inw = inw.normalized() if inw.length > 1e-6 else Vector()
        d = (inw * 0.35 + Vector((0, 0, -1))).normalized()
        near = bt.find_nearest(p); inside = near[0] is not None and (p - near[0]).dot(near[1]) < 0 and (p - near[0]).length < 0.10
        if inside: bot = p + d * 0.04
        else:
            hit = bt.ray_cast(p, d, 0.6)
            bot = (hit[0] + d * 0.04) if hit[0] is not None else p + d * 0.40
            if hit[0] is not None and (hit[0] - p).length > 0.12: n_long += 1
        rings.append([p, bot, bot + inw * 0.016, p + inw * 0.016])
    b = B(); b.loft(rings + [rings[0]], G_SKIN)
    ob = h.outward(b.finish(name, sharp_deg=40)); print('ЮБКА', name, 'точек', len(pts), 'длиннее 12 см', n_long)
    return ob


DOORS = {'glass_g': (1, 0, 3, 'top'), 'glass_p': (1, 1, 2, 'front')}   # борт, ряды двери от-до, петли. Обе двери справа (фото Mark 2026-12-07): у оператора
# откидывается правая часть пузыря (петли сверху), у лётчика - дверь с блистером на петлях спереди; слева у лётчика - сдвижной блистер в раме
W_SILL, W_TOP, W_RING, W_WSC = 0.046, 0.030, 0.036, 0.070          # отступ окна от кромки: подоконник, кромка крыши, дуга, лобовая рама (толстая, фото 02)


def strip(name, rings, ks, th=0.030, mat=G_GLASS):
    """Стекло оболочкой по полосе точек ks колец: наружная сторона по кольцам, внутренняя - на th глубже (бронестекло ~3 см), закрыта по контуру."""
    b = B(); rr = []
    for r in rings:
        pts = [r[k] for k in ks]; zc = r[1].z + 0.25
        rr.append(pts + [p + (Vector((0, p.y, zc)) - p).normalized() * th for p in reversed(pts)])
    b.loft(rr, mat, cap0=mat, cap1=mat); return h.outward(b.finish(name, sharp_deg=25))


def wiper(b, r0, slope, xoff, L, ang):
    """Стеклоочиститель на лобовом стекле: ось у нижней кромки, поводок и щётка лежат на стекле (наклон поводка ang от вертикали)."""
    n0 = Vector((0, 1, slope)).normalized(); up = Vector((0, -slope, 1)).normalized(); side = up.cross(n0).normalized()
    base = Vector((xoff, r0[1].y, r0[1].z)) + up * (W_WSC + 0.03)
    d = (up * math.cos(math.radians(ang)) + side * math.sin(math.radians(ang))).normalized()
    h.revolve(b, base, n0, [(-0.004, 0.022), (0.012, 0.020), (0.018, 0.012), (0.030, 0.008), (0.032, 0.0)], G_DARK, 12)        # привод
    h.bar(b, [base + n0 * 0.026, base + d * L * 0.5 + n0 * 0.020, base + d * L + n0 * 0.016], 0.012, 0.007, G_DARK, lambda p: n0)   # поводок
    s0 = base + d * L * 0.18 + n0 * 0.008; s1 = base + d * (L + 0.04) + n0 * 0.008
    h.bar(b, [s0, s1], 0.010, 0.010, G_DARK, lambda p: n0); h.bar(b, [s0 - n0 * 0.006, s1 - n0 * 0.006], 0.004, 0.006, G_SEAM, lambda p: n0)   # щётка и резина
    for t in (0.35, 0.75): h.bar(b, [base + d * (L * t) + n0 * 0.018, s0.lerp(s1, t) + n0 * 0.004], 0.006, 0.004, G_DARK, lambda p: n0)


def bridge(r):
    """Переход между кабинами (Mark 2026-12-07: «пространства между кабинами нет - они соединены», «чтобы не было видно пустых мест»):
    обтекатель от заднего кольца фонаря оператора до плоскости лобового стекла лётчика. Сечение - кольцо оператора целиком с юбкой и
    продолжением бортов на 0,3 м вниз в корпус (борта уходят в обшивку без щелей); к лобовому стеклу борта плавно сужаются до ширины
    его рамы (выше подоконника лётчика) и до ширины корпуса (ниже), конец - глухая стенка в плоскости лобового под его рамой."""
    yb, zs, sl = PIL_CAN[0][0], PIL_CAN[0][1], PIL_CAN[0][5]; pr = can_ring(*PIL_CAN[0])[1:8]
    def w_pil(z):                                                          # полуширина лобовой рамы лётчика на высоте z
        if z <= pr[0].z: return pr[0].x
        for q0, q1 in zip(pr[:-1], pr[1:]):
            if q0.z <= z <= q1.z: return q0.x + (q1.x - q0.x) * (z - q0.z) / max(q1.z - q0.z, 1e-6)
        return 0.0
    def w_end(z):
        if z >= pr[0].z: return w_pil(z) - 0.012
        return pr[0].x - 0.012 + (0.66 - pr[0].x) * min(1.0, (pr[0].z - z) / 0.30)
    src = [r[0] + Vector((0, 0, -0.30))] + list(r) + [r[-1] + Vector((0, 0, -0.30))]
    a_ = [p + Vector((0, 0.03, 0)) for p in src]
    e_ = []
    for p in src:
        x = math.copysign(min(abs(p.x), max(0.0, w_end(p.z))), p.x)
        lo = max(0.0, min(1.0, (zs - p.z) / 0.12))                         # ниже подоконника лётчика - заходит под его юбку на 15 см (без щели в углу)
        if lo > 0: x = math.copysign(min(abs(x), pr[0].x - 0.03), x)
        e_.append(Vector((x, min(p.y, yb - (p.z - zs) * sl - 0.025) - 0.15 * lo, p.z)))
    rings = []
    for i in range(7):
        t = i / 6; f = t * t * (3 - 2 * t)                                 # борта сужаются плавно (smoothstep), длина - линейно
        rings.append([Vector((pa.x + (pe.x - pa.x) * f, pa.y + (pe.y - pa.y) * t, pa.z)) for pa, pe in zip(a_, e_)])
    bb = B(); bb.loft(rings, G_SKIN, cap0=None, cap1=G_SKIN)
    ob = bb.finish('bridge', sharp_deg=35)                                 # открытый лофт: объём со знаком ненадёжен, наружу - от оси ниже подоконника
    me = ob.data; ref = Vector((0.0, 0.0, zs - 0.6))
    if sum(p.normal.dot(p.center - Vector((ref.x, p.center.y, ref.z))) * p.area for p in me.polygons) < 0:
        bm = bmesh.new(); bm.from_mesh(me)
        for f in bm.faces: f.normal_flip()
        bm.to_mesh(me); bm.free(); me.update()
    return ob


def side_ins(cols, r0, rN):
    """Отступы окна борта / крыши: подоконник шире, кромка крыши уже, дуги спереди и сзади - r0 / rN."""
    lab = lambda k: W_SILL if k in (1, 13) else W_TOP
    return {'r0': r0, 'rN': rN, 'c0': lab(cols[0]), 'cN': lab(cols[-1])}


def canopy():
    """rev 3b (Mark 2026-12-07, фото Ми-24: «нужно повторить в деталях»): два пузыря. Спереди - плоское бронестекло по переднему кольцу
    в толстой скруглённой раме с обводом и стеклоочистителем; дальше выпуклые борта-блистеры и остеклённый верх - каждое стекло в своей рамке
    (скруглённые углы, фаска, уплотнитель, болты); задний пояс глухой. Оператор: правая часть пузыря откидывается (петли по кромке крыши).
    Лётчик: перед дверью - форточки, справа дверь с блистером (петли спереди), слева сдвижной блистер."""
    out = []
    for nm, rows in (('glass_g', GUN_CAN), ('glass_p', PIL_CAN)):
        rings = [can_ring(*r) for r in rows]; sx, i0, i1, hinge = DOORS[nm]; sn = nm[-1]; zs0 = rows[0][1]
        axis = lambda p, zs0=zs0: (0.0, p.y, zs0 + 0.25)
        dk, opp = (SIDE_R, SIDE_L) if sx > 0 else (SIDE_L, SIDE_R)
        rest = [k for k in ALL if k not in dk[:-1]] if sx > 0 else [k for k in ALL if k not in dk[1:]]
        gl = [strip('g2', rings[i0:i1 + 1], rest)]
        if i0 > 0: gl.append(strip('g1', rings[:i0 + 1], ALL))
        r0 = rings[0]; pts = [r0[k] for k in ALL]; ctr = sum(pts, Vector()) / len(pts); nrm0 = Vector((0, 1, rows[0][5])).normalized()
        pb = B(); pb.loft([[ctr + (p - ctr) * 0.99 + nrm0 * 0.004 for p in pts], [ctr + (p - ctr) * 0.99 - nrm0 * 0.030 for p in pts]], G_GLASS, cap0=G_GLASS, cap1=G_GLASS)
        gl.append(h.outward(pb.finish('wsc', sharp_deg=25)))                                                                         # бронестекло
        out.append(h.join([gl[1], gl[0]] + gl[2:] if i0 > 0 else gl, nm))
        fb = B()
        ins_ws = {i: W_WSC for i in range(len(pts))}; ins_ws[len(pts) - 1] = W_SILL + 0.02                                         # низ лобовой рамы
        h.pane(fb, h.Sheet(poly=pts, axis=lambda p, r=rows[0]: (0.0, r[0] - 0.8, r[1] + 0.15)), ins_ws, 0.05, H=0.022)              # лобовая рама
        bis = lambda p: ((p - Vector(axis(p))).normalized() + nrm0 * 1.2).normalized()
        h.path_tube(fb, [r0[k] + bis(r0[k]) * 0.008 for k in ALL], 0.022, G_SKIN, 10)                                               # обвод лобового
        if i0 > 0:                                                                                                                    # форточки перед дверью и козырёк крыши
            for cols in (SIDE_R, SIDE_L):
                h.pane(fb, h.Sheet(grid=[[r[k] for k in cols] for r in rings[:i0 + 1]], axis=axis), side_ins(cols, W_RING + 0.01, W_RING), 0.035)
            h.plate(fb, [[r[k] for k in ROOF] for r in rings[:i0 + 1]], axis)
        h.pane(fb, h.Sheet(grid=[[r[k] for k in opp] for r in rings[i0:i1 + 1]], axis=axis), side_ins(opp, W_RING + 0.01, W_RING + 0.01), 0.07)   # глухой / сдвижной блистер
        h.pane(fb, h.Sheet(grid=[[r[k] for k in ROOF] for r in rings[i0:i1 + 1]], axis=axis), side_ins(ROOF, W_RING + 0.01, W_RING + 0.01), 0.06)  # верх
        h.plate(fb, [[r[k] for k in ALL] for r in rings[i1:]], axis)                                                                  # задний пояс
        for i in sorted({0, i0, i1}):                                                                                                 # угольники в узлах рамы
            for k in (1, 4, 10, 13):
                p = rings[i][k]; n = (p - Vector(axis(p))).normalized() + (nrm0 * 1.2 if i == 0 else Vector()); n.normalize()
                h.revolve(fb, p - n * 0.010, n, [(0, 0.026), (0.027, 0.026), (0.030, 0.021), (0.031, 0.0)], G_SKIN, 12)
        wiper(fb, r0, rows[0][5], -0.05 if sn == 'g' else -0.08, 0.22 if sn == 'g' else 0.36, 22 if sn == 'g' else 20)
        sk_ = [strip('sk', rings, [0, 1], th=0.02, mat=G_SKIN), strip('sk', rings, [13, 14], th=0.02, mat=G_SKIN)]                 # юбка фонаря до обшивки
        extra = []
        if nm == 'glass_g':                                                    # глухая стенка за оператором
            r = rings[-1]; pp_ = [r[k] for k in ALL]; cc = sum(pp_, Vector()) / len(pp_)
            sh = lambda p, dy: (cc + (p - cc) * 0.97) + Vector((0, dy, 0))
            wb = B(); wb.loft([[sh(p, 0.03) for p in pp_], [sh(p, -0.01) for p in pp_]], G_SKIN, cap0=G_SKIN, cap1=G_SKIN); extra.append(h.outward(wb.finish('bulk', sharp_deg=30)))
            extra.append(bridge(r))
        out.append(h.join([h.outward(fb.finish('fr', sharp_deg=30))] + sk_ + extra, nm.replace('glass', 'frame')))
        # дверь: рамка с большим окном-блистером, петли, ручка-замок у заднего нижнего угла
        db = B(); gr = [[r[k] for k in dk] for r in rings[i0:i1 + 1]]; dsh = h.Sheet(grid=gr, axis=axis)
        h.pane(db, dsh, side_ins(dk, W_RING + 0.02 if i0 > 0 else W_WSC + 0.01, W_RING + 0.02), 0.08)
        if hinge == 'top':
            a = rings[i0][dk[-1]]; c = rings[i1][dk[-1]]
        else:
            a = rings[i0][dk[0]]; c = rings[i0][dk[-1]]
        ax = (c - a).normalized(); piv = (a + c) / 2
        hn = (piv - Vector(axis(piv))); hn = (hn - ax * hn.dot(ax)).normalized()
        for t in (0.12, 0.5, 0.88):                                                                                                  # петли
            q = a.lerp(c, t) + hn * 0.016; h.tube(db, q - ax * 0.035, q + ax * 0.035, 0.012, G_METAL, 10)
        rq = rings[i1 - 1] if i1 - 1 > i0 else rings[i0]; s_k, m_k = dk[0], dk[1]
        pl = rings[i1][s_k].lerp(rings[i1][m_k], 0.45).lerp(rq[s_k].lerp(rq[m_k], 0.45), 0.15)
        pn = (pl - Vector(axis(pl))).normalized()
        yv = (Vector((0, 1, 0)) - pn * pn.y).normalized(); rot = Matrix((yv.cross(pn), yv, pn)).transposed()
        h.box(db, pl + pn * 0.004, 0.030, 0.075, 0.003, G_DARK, rot=rot); h.rbox(db, pl + pn * 0.016 + rot @ Vector((0, 0.01, 0)), 0.012, 0.06, 0.008, 0.006, G_METAL, rot=rot)
        h.revolve(db, pl + pn * 0.004 + rot @ Vector((0, -0.06, 0)), pn, [(0, 0.011), (0.006, 0.010), (0.008, 0.0)], G_METAL, 10)
        dg = strip('dglass', rings[i0:i1 + 1], dk)
        dfr = h.outward(db.finish('dframe', sharp_deg=30)); d = h.join([dfr, dg], f'cdoor_{sn}'); out.append(d)            # рама первой: uv_h считает объект стеклом по первой грани
        cen = sum((v.co for v in d.data.vertices), Vector()) / len(d.data.vertices)
        q = Matrix.Translation(piv) @ Matrix.Rotation(math.radians(60), 4, ax) @ Matrix.Translation(-piv) @ cen
        if abs(q.x) < abs(cen.x): ax = -ax
        PARTS[d.name] = dict(pivot=piv, axis=ax, range=(0.0, 80.0 if hinge == 'top' else 95.0), kind='door', eject=True,
                             note=('правая часть пузыря оператора (передняя кабина): петли по кромке крыши; плюс - вверх-наружу' if sn == 'g' else
                                   'дверь лётчика с блистером (правый борт, задняя кабина): петли по передней кромке; плюс - вперёд-наружу') +
                                  '. При аварийном покидании сбрасывается (отдельный объект)')
    return out


def body_all():
    sk = hull(); naks = nacelles(); fr = fairing(); fn = fin()
    h.unite(sk, naks + [fr, fn])
    # кабины - вырезы под фонарями (стенки и пол - материал кабины)
    cuts = []
    for c, hx, hy, hz in (((0, 4.98, 1.38), 0.44, 0.57, 0.42), ((0, 3.50, 2.18), 0.52, 0.68, 0.42)):   # rev 3: полы ниже - кабины с креслами по Ми-28   # rev 2: вырез оператора не шире фонаря спереди (был 0.50 / до y 5.64)
        b = B(); h.rbox(b, c, hx, hy, hz, 0.12, G_COCK); cuts.append(b.finish('cut', sharp_deg=30))
    h.cut(sk, cuts)
    h.resharp(sk, 50)
    return sk


YB = -4.50                                   # стык хвостовой балки с фюзеляжем (зона отрыва)


def zones(out):
    """Зоны повреждений отдельными объектами: хвостовая балка (с килем), капоты двигателей по бортам (+ ПЗУ и выхлоп), кромки разрыва, точки дыма."""
    body = out[0]; objs = {o.name: o for o in out}
    boom = h.split_box(body, 'boom', (0, YB - 8.0, 4.0), (2.5, 8.0, 4.5)); new = [boom]
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        e = h.split_box(body, f'eng_{sn}', (sx * 0.56, 1.945, 3.45), (0.56, 0.675, 0.42))
        d = objs.get(f'eng_{sn}_det')
        if d is not None: e = h.join([e, d], f'eng_{sn}'); out.remove(d)
        new.append(e)
    t = h.Table(HULL); r = t(YB); ring = h.sec_pts(YB, *r[:6], n=40); zc = (r[0] + r[1]) / 2
    new.append(h.scar_disc('scar_boom', [p + Vector((0, 0.010, 0)) for p in ring], (0, YB + 0.010, zc), (0, 1, 0), seed=3))
    new.append(h.scar_disc('cut_boom', [p + Vector((0, -0.010, 0)) for p in ring], (0, YB - 0.010, zc), (0, 1, 0), seed=4))
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        for nm, xx, sd in ((f'scar_wing_{sn}', 0.735, 5), (f'cut_wing_{sn}', 0.755, 6)):
            p0, ch = wing_pt(sx, xx); tk = ch * 0.15 * 0.5; ring = []
            for k in range(28):
                th = 2 * math.pi * k / 28; f = 0.5 - 0.5 * math.cos(th); zz = tk * math.sin(th) * (1.0 - 0.3 * f) * (1 if f < 0.98 else 0.3)
                ring.append(Vector((sx * xx, p0.y - ch * f, p0.z + zz)))
            cc = Vector((sx * xx, p0.y - ch * 0.5, p0.z)); new.append(h.scar_disc(nm, ring, cc, (sx, 0, 0), seed=sd, inset=0.03))
    src = hull(); h.unite(src, nacelles() + [fairing(), fin()]); h.resharp(src, 50)                 # чистая оболочка - источник нормалей
    # rev 2 (2026-12-07): перенос нормалей только в полосе у плоских разрезов балки/обтекателя. У вогнутого стыка гондол с корпусом перенос
    # брал нормаль с другой стороны складки - зубцы по границе eng_ (как «рваное пятно» Ми-28, зубья Ми-8); гондолы - со своими нормалями.
    h.transfer_normals([o for o in [body] + new if o.name in ('body', 'boom')], src, near=lambda co: abs(co.y - YB) < 0.08); h.drop(src)
    h.fx_point('fx_fuel', (0.0, -1.20, 1.55)); h.fx_point('fx_gear', (HUB.x, HUB.y, 3.80))
    INFO['zones'] = {
        'body': 'body, det, ant, cockpit, steps, arm_*, win*/wfr*, cdoor_*, ndoor_*, bench_*, turret, gun, swash, lamp_*',
        'tail': 'boom (с килем), tail_det, ant_t, stab_r, stab_l, trotor, trotor_b1..3; отрыв по y стыка, обрубок - scar_boom, срез на балке - cut_boom',
        'rotor': 'rotor (втулка) + rotor_b1..5 - каждая лопасть может отломиться у горизонтального шарнира (точка - pivot лопасти)',
        'wing_r': 'wing_r + wpyl_r (пилоны, законцовка с ПТУР, БАНО); обрубок - scar_wing_r, срез - cut_wing_r', 'wing_l': 'wing_l + wpyl_l; scar_wing_l, cut_wing_l',
        'eng_r': 'eng_r (капоты, ПЗУ, выхлоп); дым - fx_eng_r', 'eng_l': 'eng_l; дым - fx_eng_l', 'cabin': 'glass_g, frame_g, glass_p, frame_p, cdoor_g, cdoor_p, cockpit',
        'gear': 'gear_n, gear_r, gear_l (файл шасси)'}
    INFO['breaks'] = {'tail': Vector((0, YB, 2.70)), 'wing_r': wing_pt(1, 0.74, 0.45)[0], 'wing_l': wing_pt(-1, 0.74, 0.45)[0]}
    return out + new


def heli(stage=9):
    PARTS.clear(); STATIONS.clear(); h.FX.clear()
    out = [body_all()] + stab() + wing() + canopy()
    for nm, rows in (('frame_g', GUN_CAN), ('frame_p', PIL_CAN)):          # юбки фонарей до обшивки - в раму
        k = next(i for i, o in enumerate(out) if o.name == nm); out[k] = h.join([out[k], curtain('curt', rows, out[0])], nm)
    if stage >= 2:
        import m24_det as dt
        out += dt.details(out[0])
    if stage >= 3:
        import m24_gear as gr
        out += gr.gear_all(out[0])
    if stage >= 2: out = zones(out)
    return out
