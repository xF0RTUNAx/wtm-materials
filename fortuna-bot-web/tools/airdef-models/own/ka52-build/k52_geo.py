# k52_geo.py - свой Ка-52: корпус с носовым обтекателем РЛС, мотогондолы, киль, стабилизатор с шайбами, крыло, фонарь (лобовое стекло и две двери-«крыло чайки»).
# Оси: метры, нос +Y, верх +Z, земля z = 0 (шасси выпущено), x = 0 - ось симметрии. Сечения, силуэты, оси винтов - замеры референсной модели в метрах
# (_ref/sl_body.json, sl_x16.json, parts.json; ka-52_alligator, масштаб 1,0: Ø винтов 14,46 м при настоящих 14,5), земля - по высоте 5,0 м (pbr-референс с выпущенным шасси).
# Из референса ничего не переносится - только числа.
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_GLASS, G_COCK, G_SEAM, G_DUCT
from modelkit import B

PARTS, STATIONS, INFO = h.PARTS, h.STATIONS, h.INFO
HUB = Vector((0.0, 0.0, 4.68))              # центр верхней втулки
HUB2 = Vector((0.0, 0.0, 3.33))             # центр нижней втулки

# ───── корпус: (y, верх, низ, полуширина верха, низа, показатель верха, низа) ─────
HULL = [
    (5.42, 1.66, 1.56, 0.05, 0.05, 2.2, 2.2),
    (5.38, 1.73, 1.51, 0.17, 0.19, 2.4, 2.4),
    (5.13, 1.85, 1.38, 0.45, 0.50, 2.4, 2.8),
    (4.88, 1.92, 1.30, 0.57, 0.62, 2.6, 2.8),
    (4.63, 1.965, 1.245, 0.65, 0.67, 2.6, 3.2),
    (4.38, 2.00, 1.19, 0.70, 0.72, 2.8, 3.4),
    (4.13, 2.03, 1.10, 0.73, 0.76, 2.8, 3.4),
    (3.88, 2.05, 0.99, 0.75, 0.79, 3.0, 3.4),
    (3.63, 2.15, 0.94, 0.76, 0.81, 3.0, 3.4),
    (3.38, 2.32, 0.92, 0.77, 0.82, 3.0, 3.6),
    (3.13, 2.49, 0.90, 0.78, 0.83, 3.0, 3.6),
    (2.88, 2.59, 0.88, 0.78, 0.84, 3.2, 3.6),
    (2.38, 2.62, 0.84, 0.80, 0.85, 3.2, 3.6),
    (1.88, 2.69, 0.80, 0.82, 0.86, 3.4, 3.8),
    (1.38, 2.73, 0.78, 0.84, 0.87, 3.6, 3.8),
    (0.60, 2.73, 0.66, 0.85, 0.88, 3.8, 4.0),
    (-0.40, 2.69, 0.65, 0.86, 0.89, 3.8, 4.0),
    (-1.40, 2.58, 0.645, 0.85, 0.88, 3.6, 4.0),
    (-1.90, 2.50, 0.68, 0.80, 0.84, 3.4, 3.8),
    (-2.40, 2.42, 0.725, 0.74, 0.78, 3.4, 3.6),
    (-3.12, 2.31, 0.79, 0.62, 0.70, 3.3, 3.6),
    (-3.87, 2.20, 0.85, 0.54, 0.62, 3.3, 3.4),
    (-4.62, 2.08, 0.915, 0.48, 0.54, 3.0, 3.3),
    (-5.12, 1.99, 0.94, 0.42, 0.49, 2.8, 3.0),
    (-5.62, 1.89, 1.005, 0.36, 0.43, 2.6, 2.8),
    (-6.12, 1.80, 1.05, 0.29, 0.34, 2.4, 2.6),
    (-6.62, 1.74, 1.095, 0.22, 0.26, 2.2, 2.4),
    (-7.12, 1.66, 1.14, 0.15, 0.17, 2.0, 2.2),
    (-7.62, 1.58, 1.15, 0.11, 0.12, 2.0, 2.0),
    (-8.10, 1.50, 1.17, 0.08, 0.09, 2.0, 2.0),
    (-8.42, 1.42, 1.21, 0.03, 0.03, 2.0, 2.0),
]
Y_NOSE, Y_TAIL = 5.42, -8.42
# мотогондолы (центр x NAC_X, двигатели по бортам верха): (y, верх, низ, hw верха, hw низа, nt, nb)
NAC_X = 0.92
NAC = [
    (1.06, 2.52, 2.00, 0.30, 0.31, 2.2, 2.2),
    (0.95, 2.60, 1.90, 0.38, 0.39, 2.4, 2.4),
    (0.60, 2.62, 1.86, 0.40, 0.41, 2.6, 2.6),
    (-0.60, 2.62, 1.86, 0.40, 0.41, 2.6, 2.6),
    (-1.10, 2.58, 1.90, 0.37, 0.38, 2.4, 2.4),
    (-1.45, 2.48, 1.98, 0.28, 0.29, 2.2, 2.2),
    (-1.62, 2.38, 2.06, 0.16, 0.16, 2.0, 2.0),
]


def hull():
    t = h.Table(HULL); ys = sorted(set([r[0] for r in HULL] + h.ys_range(Y_NOSE, Y_TAIL, 0.10)), reverse=True)
    return h.body('body', t, ys, n=80, cap0=True, cap1=True, sharp=50)


def nacelles():
    out = []
    for sx in (1, -1):
        rows = [r + (sx * NAC_X,) for r in NAC]; t = h.Table(rows)
        out.append(h.body(f'nac_{"r" if sx > 0 else "l"}', t, h.ys_range(1.06, -1.62, 0.06), n=56, sharp=50))
    return out


def mast_base():
    """Обтекатель редуктора над корпусом: невысокий горб с плавным переходом, закрыт снизу (rev 3a, 2026-12-07: был открыт снизу - объединение
    с корпусом молча не выполнялось, колонка с автоматом перекоса висела над обшивкой). Верх - площадка под неподвижный стакан колонки (k52_det)."""
    b = B(); h.revolve(b, Vector((0, 0.05, 2.62)), (0, 0, 1), [(0.0, 0.66), (0.06, 0.60), (0.11, 0.48), (0.15, 0.34), (0.17, 0.22)], G_SKIN, 40, cap0=G_SKIN, cap1=G_SKIN)
    return h.outward(b.finish('mbase', sharp_deg=50))


def fin():
    secs = []
    for z, le, te, tc in ((1.40, -6.40, -8.40, 0.06), (1.90, -6.90, -8.44, 0.10), (2.10, -7.23, -8.46, 0.13), (2.70, -7.54, -8.53, 0.13), (3.30, -7.81, -8.49, 0.13), (3.64, -7.96, -8.49, 0.12)):
        secs.append(((0.0, le, z), le - te, tc, (0, -1, 0), (-1, 0, 0)))
    return h.wing_obj('fin', secs, nu=16, sharp=45)


STAB = dict(le=-4.70, ch=1.12, z=1.62, x1=1.54)


def stab():
    out = []
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        secs = [((sx * 0.25, STAB['le'] + 0.02, STAB['z']), STAB['ch'] + 0.02, 0.12, (0, -1, 0), (0, 0, 1)), ((sx * STAB['x1'], STAB['le'] - 0.05, STAB['z']), STAB['ch'] - 0.10, 0.10, (0, -1, 0), (0, 0, 1))]
        if sx < 0: secs.reverse()
        s = h.wing_obj(f'stab_{sn}', secs, nu=14, sharp=40)
        ep = h.wing_obj('ep', [((sx * (STAB['x1'] + 0.01), STAB['le'] - 0.18, 1.30), 0.98, 0.07, (0, -1, 0), (sx, 0, 0)),
                               ((sx * (STAB['x1'] + 0.01), STAB['le'] - 0.10, STAB['z']), 1.04, 0.07, (0, -1, 0), (sx, 0, 0)),
                               ((sx * (STAB['x1'] + 0.01), STAB['le'] - 0.26, 2.02), 0.86, 0.07, (0, -1, 0), (sx, 0, 0))], nu=12, sharp=40)   # шайба
        out.append(h.join([s, ep], f'stab_{sn}'))
    return out


WING = dict(x0=0.80, x1=3.55, z0=1.80)
WLE = h.Track([(0.55, 0.52), (0.80, 0.48), (1.40, 0.38), (3.20, 0.31), (3.55, 0.30)])      # передняя кромка по размаху (замер)
WTE = h.Track([(0.55, -1.70), (0.80, -1.60), (1.00, -1.50), (1.20, -1.20), (1.40, -1.03), (3.20, -0.41), (3.55, -0.32)])  # задняя: наплыв у корня, дальше прямая


def wing_pt(sx, x, frac=0.0):
    """Точка на средней линии крыла: x - размах от оси, frac - доля хорды от носка."""
    le, te = WLE(x), WTE(x); ch = le - te
    return Vector((sx * x, le - ch * frac, WING['z0'])), ch


def wing():
    out = []
    for sx in (1, -1):
        secs = []
        for x, tc in ((0.55, 0.10), (0.80, 0.10), (1.00, 0.11), (1.20, 0.12), (1.40, 0.13), (1.60, 0.14), (2.60, 0.13), (3.55, 0.12)):
            p, ch = wing_pt(sx, x); secs.append((p, ch, tc, (0, -1, 0), (0, 0, 1)))
        if sx < 0: secs.reverse()
        out.append(h.wing_obj(f'wing_{"r" if sx > 0 else "l"}', secs, nu=18, sharp=40))
    return out


# ───── фонарь rev 3 (Mark 2026-12-07: «кабина дёшево, не так как на референсах; в корпус входит не очень органично») ─────
# Фонарь - часть обшивки: сечения HULL - замер референса вместе с фонарём, поэтому стёкла и рамки лежат прямо на поверхности корпуса,
# без ступеньки и торцевых накладок; кабина - полость внутрь от обшивки (стенка 6 см). Как у настоящего: лобовое - два больших стекла
# по бокам средней стойки, загибаются на борт; двери «крыло чайки» - большое окно от подоконника до крыши, петли на хребте.
# Рамки - окно со скруглёнными углами, фаска, резиновый уплотнитель, болты прижимной планки (набор hkit.pane, как у Ми-28 rev 3).
Y_W0, Y_W1 = 3.56, 2.97        # лобовое: передняя (нижняя) и задняя кромки
Y_D0, Y_D1 = 2.93, 1.97        # двери: передняя и задняя кромки
Z_WLOW, Z_SILL = 1.95, 1.90    # низ лобового на борту, подоконник дверей
POST, RIDGE = 0.05, 0.13       # полуширина средней стойки лобового и хребта крыши (петли дверей)
WALL = 0.06                    # стенка кабины
_TAB = []


def _tab():
    if not _TAB: _TAB.append(h.Table(HULL))
    return _TAB[0]


def surf(y, th, sx=1):
    """Точка верхней половины сечения корпуса (как h.sec_pts): th = 0 - борт на середине высоты, pi/2 - верх на оси."""
    top, bot, hwt, hwb, nt, nb = _tab()(y)[:6]
    zc = (top + bot) / 2; ht = (top - bot) / 2; c, s = max(math.cos(th), 0.0), max(math.sin(th), 0.0)
    u = c ** (2 / nt); v = s ** (2 / nt); t = h.smooth01((v + 1) / 2); hw = hwb + (hwt - hwb) * t
    return Vector((sx * hw * u, y, zc + ht * v))


def _solve(f, target, inc):
    a, b_ = 0.0, math.pi / 2
    for _ in range(40):
        m = (a + b_) / 2
        if (f(m) < target) == inc: a = m
        else: b_ = m
    return (a + b_) / 2


def th_z(y, z): return _solve(lambda t: surf(y, t).z, z, True)
def th_x(y, x): return _solve(lambda t: surf(y, t).x, x, False)
def ax_(p): t = _tab()(p.y); return (0.0, p.y, (t[0] + t[1]) / 2)


def nrm_at(p): return (p - Vector(ax_(p))).normalized()


def patch(y0, y1, nr, a0, a1, nc, sx):
    G = []
    for i in range(nr):
        y = y0 + (y1 - y0) * i / (nr - 1); t0, t1 = a0(y), a1(y)
        G.append([surf(y, t0 + (t1 - t0) * j / (nc - 1), sx) for j in range(nc)])
    return G


def ws_patch(sx): return patch(Y_W0, Y_W1, 13, lambda y: th_z(y, Z_WLOW), lambda y: th_x(y, POST), 22, sx)
def door_patch(sx): return patch(Y_D0, Y_D1, 13, lambda y: th_z(y, Z_SILL), lambda y: th_x(y, RIDGE), 22, sx)


def snap(p):
    """Ближайшая точка точной поверхности корпуса в том же сечении и нормаль: рамки ложатся по обшивке без граней сетки («лесенка» на пробе)."""
    sx = 1 if p.x >= 0 else -1; y = p.y; f = lambda t: (surf(y, t, sx) - p).length_squared
    k = min(range(33), key=lambda i: f(i * math.pi / 64)); a, b_ = max(0.0, (k - 1) * math.pi / 64), min(math.pi / 2, (k + 1) * math.pi / 64)
    for _ in range(28):
        m1 = a + (b_ - a) / 3; m2 = b_ - (b_ - a) / 3
        if f(m1) < f(m2): b_ = m2
        else: a = m1
    t = (a + b_) / 2; q = surf(y, t, sx); e = 1e-3
    n = (surf(y, min(t + e, math.pi / 2), sx) - surf(y, max(t - e, 0.0), sx)).cross(surf(y + e, t, sx) - surf(y - e, t, sx)).normalized()
    n = -n if n.dot(q - Vector(ax_(q))) < 0 else n
    # 2026-12-07: точка - на самой сетке обшивки (80 граней по кругу, хорда отходит от кривой на мм): иначе скос рамы то тонул под гранью,
    # то выходил из-под неё, и запечённая тень ложилась зубцами по числу граней. Нормаль остаётся гладкой (точной).
    hit = _hull_bvh().ray_cast(q + n * 0.03, -n, 0.08)[0]
    return (hit if hit is not None else q), n


_BVH = []
SEAL = G_DARK   # уплотнитель стекла (опыт без него зубцы не убрал)
SINK = 0.0015     # низ рамы под обшивкой: 1,5 мм (4 мм давали рваную линию ухода скоса под грани обшивки и тёмные зубцы в запечке)
def onskin(G): return [[snap(Vector(p))[0] for p in row] for row in G]
def _hull_bvh():
    if not _BVH:
        import bmesh
        from mathutils.bvhtree import BVHTree
        ob = hull(); bm = bmesh.new(); bm.from_mesh(ob.data); bm.transform(ob.matrix_world)
        _BVH.append(BVHTree.FromBMesh(bm)); bm.free(); h.drop(ob)
    return _BVH[0]


def spine(y0, y1, nr, xw):
    """Сетка через ось (от -xw до +xw по верху) - накладки средней стойки и хребта."""
    G = []
    for i in range(nr):
        y = y0 + (y1 - y0) * i / (nr - 1); t0 = th_x(y, xw)
        G.append([surf(y, t0 + (math.pi / 2 - t0) * j / 4, -1) for j in range(5)] + [surf(y, math.pi / 2 - (math.pi / 2 - t0) * j / 4, 1) for j in range(1, 5)])
    return G


def kwiper(b, sx):
    """Стеклоочиститель: ось у низа стекла у стойки, рычаг и щётка вверх по стеклу (в покое)."""
    def lp(y, x, hh):
        p = surf(y, th_x(y, x), sx); n = nrm_at(p); return p + n * hh, n
    p0, n0 = lp(3.47, 0.15, 0.0); p1, _ = lp(3.44, 0.155, 0.032); p2, _ = lp(3.14, 0.21, 0.030)
    h.revolve(b, p0, n0, [(0, 0.019), (0.022, 0.017), (0.034, 0.0)], G_DARK, 12)
    h.path_tube(b, [p0 + n0 * 0.024, p1, p2], 0.006, G_DARK, 6)
    q0, _ = lp(3.40, 0.17, 0.020); q1, _ = lp(3.08, 0.225, 0.020)
    h.path_tube(b, [q0, q1], 0.0055, G_DARK, 6)


def canopy():
    out = []; fb = B(); gb = B()
    for sx in (1, -1):
        G = ws_patch(sx); sh = h.Sheet(grid=G, axis=ax_, mdev=0.0008, snap=snap)
        h.pane(fb, sh, {'r0': 0.085, 'rN': 0.10, 'c0': 0.065, 'cN': 0.040}, 0.10, H=0.018, ch=0.012, skirt=0.014, sink=SINK, seal=SEAL)
        h.plate(gb, onskin(G), ax_, top=-0.006, bot=0.030, mat=G_GLASS)
        kwiper(fb, sx)
    h.plate(fb, onskin(spine(Y_W0 + 0.004, Y_W1 - 0.004, 9, POST + 0.006)), ax_, top=0.016, bot=0.004)                                  # средняя стойка лобового
    out.append(h.outward(gb.finish('glass_f', sharp_deg=25)))
    out.append(h.outward(fb.finish('frame_f', sharp_deg=30)))
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        G = door_patch(sx); sh = h.Sheet(grid=G, axis=ax_, mdev=0.0008, snap=snap); db = B()
        h.pane(db, sh, {'r0': 0.065, 'rN': 0.075, 'c0': 0.13, 'cN': 0.075}, 0.12, H=0.018, ch=0.012, skirt=0.014, sink=SINK, seal=SEAL)
        for y in (2.82, 2.45, 2.08):                                                                                                  # петли на хребте
            p = surf(y, th_x(y, RIDGE + 0.012), sx) + nrm_at(surf(y, th_x(y, RIDGE + 0.012), sx)) * 0.016
            h.tube(db, p + Vector((0, 0.045, 0)), p - Vector((0, 0.045, 0)), 0.012, G_METAL, 10)
        pl = surf(2.10, th_z(2.10, Z_SILL + 0.07), sx); pn = nrm_at(pl)                                                              # ручка-замок у заднего нижнего угла
        yv = (Vector((0, 1, 0)) - pn * pn.y).normalized(); rot = Matrix((yv.cross(pn), yv, pn)).transposed()
        h.box(db, pl + pn * 0.020, 0.032, 0.080, 0.003, G_DARK, rot=rot); h.rbox(db, pl + pn * 0.032 + rot @ Vector((0, 0.01, 0)), 0.012, 0.062, 0.008, 0.006, G_METAL, rot=rot)
        h.revolve(db, pl + pn * 0.020 + rot @ Vector((0, -0.065, 0)), pn, [(0, 0.011), (0.006, 0.010), (0.008, 0.0)], G_METAL, 10)
        gl = B(); h.plate(gl, onskin(G), ax_, top=-0.006, bot=0.030, mat=G_GLASS)
        fr = h.outward(db.finish('dframe', sharp_deg=30)); g_ = h.outward(gl.finish('dglass', sharp_deg=25))
        d = h.join([fr, g_], f'cdoor_{sn}'); out.append(d)                # рама первой: иначе uv_h считает дверь стеклом
        yp = (Y_D0 + Y_D1) / 2; pz = surf(yp, th_x(yp, RIDGE), sx)
        piv = Vector((sx * RIDGE, yp, pz.z + 0.02))
        PARTS[d.name] = dict(pivot=piv, axis=Vector((0, -sx, 0)), range=(0.0, 72.0), kind='door', eject=True,
                             note='дверь кабины («крыло чайки»): петли на хребте крыши вдоль y; плюс - вверх-наружу. При катапультировании сбрасывается (отдельный объект)')
    hb = B(); h.plate(hb, onskin(spine(Y_D0 + 0.01, Y_D1 - 0.01, 9, RIDGE - 0.004)), ax_, top=0.012, bot=0.004)                           # хребет крыши (ответные петли)
    for y in (2.82, 2.45, 2.08):
        for dy in (0.06, -0.06):
            p = surf(y + dy, th_x(y + dy, RIDGE - 0.01), 1); q = Vector((-p.x, p.y, p.z)); nn = nrm_at(p)
            h.tube(hb, p + nn * 0.016 + Vector((0, 0.012, 0)), p + nn * 0.016 - Vector((0, 0.012, 0)), 0.012, G_METAL, 10)
            h.tube(hb, q + nn * 0.016 + Vector((0, 0.012, 0)), q + nn * 0.016 - Vector((0, 0.012, 0)), 0.012, G_METAL, 10)
    out.append(h.outward(hb.finish('frame_r', sharp_deg=30)))
    return out


def cavity():
    """Полость кабины: сечения корпуса внутрь на WALL, низ - ниже пола (пол кабины - плита в cockpit)."""
    t = _tab(); rows = []
    for y in h.ys_range(3.62, 1.90, 0.08):
        top, bot, hwt, hwb, nt, nb = t(y)[:6]
        rows.append((y, top - WALL, 1.00, hwt - WALL, hwb - WALL, nt, 3.0))
    return h.body('cut_cab', h.Table(rows), [r[0] for r in rows], n=72, mat=G_COCK)


def slab(name, G, top, bot, mat):
    """Плита по сетке участка: верх и низ по нормали, все стенки - линейчатые полосы (у h.plate торцы - неплоские n-угольники,
    булева операция режет их треугольниками наискосок: у передней кромки лобового был серп-щель под рамкой, Mark 2026-12-07)."""
    R, C = len(G), len(G[0]); b = B(); bm = b.bm
    def nrm(i, j):
        n = (G[min(i + 1, R - 1)][j] - G[max(i - 1, 0)][j]).cross(G[i][min(j + 1, C - 1)] - G[i][max(j - 1, 0)]).normalized()
        return -n if n.dot(G[i][j] - Vector(ax_(G[i][j]))) < 0 else n
    T = [[bm.verts.new(G[i][j] + nrm(i, j) * top) for j in range(C)] for i in range(R)]
    D = [[bm.verts.new(G[i][j] - nrm(i, j) * bot) for j in range(C)] for i in range(R)]
    def F(q): f = bm.faces.new(q); f.material_index = mat
    for i in range(R - 1):
        for j in range(C - 1): F((T[i][j], T[i][j + 1], T[i + 1][j + 1], T[i + 1][j])); F((D[i][j], D[i + 1][j], D[i + 1][j + 1], D[i][j + 1]))
    rg = [(0, j) for j in range(C)] + [(i, C - 1) for i in range(1, R)] + [(R - 1, j) for j in range(C - 2, -1, -1)] + [(i, 0) for i in range(R - 2, 0, -1)]
    for k in range(len(rg)):
        a, c = rg[k], rg[(k + 1) % len(rg)]; F((T[a[0]][a[1]], D[a[0]][a[1]], D[c[0]][c[1]], T[c[0]][c[1]]))
    return h.outward(b.finish(name, sharp_deg=30))


def openings():
    """Вырезы окон в обшивке - по участкам лобового и дверей (кромка выреза под рамкой)."""
    return [slab('cut_win', G, 0.05, 0.11, G_COCK) for sx in (1, -1) for G in (ws_patch(sx), door_patch(sx))]


def body_all():
    sk = hull(); naks = nacelles(); fn = fin(); mb = mast_base()
    h.unite(sk, naks + [fn, mb])
    h.cut(sk, [cavity()] + openings())
    h.resharp(sk, 50)
    return sk


def clean_src():
    s = hull(); h.unite(s, nacelles() + [fin(), mast_base()]); h.resharp(s, 50); return s


YB = -3.30                                   # стык хвостовой части (зона отрыва)
Y_RAD = 4.12                                 # стык носового обтекателя РЛС


def zones(out):
    """Зоны повреждений: хвостовая часть (с килем и стабилизатором), гондолы двигателей по бортам (с ПЗУ и выхлопом), обтекатель РЛС, кромки разрыва, точки дыма."""
    body = out[0]; objs = {o.name: o for o in out}
    boom = h.split_box(body, 'boom', (0, YB - 5.0, 2.0), (2.0, 5.0, 2.5)); new = [boom]
    rad = h.split_box(body, 'radome', (0, Y_RAD + 1.0, 1.6), (1.0, 1.0, 1.0)); new.append(rad)
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        e = h.split_box(body, f'eng_{sn}', (sx * 1.17, -0.27, 2.24), (0.30, 1.40, 0.42))
        d = objs.get(f'eng_{sn}_det')
        if d is not None: e = h.join([e, d], f'eng_{sn}'); out.remove(d)
        new.append(e)
    t = h.Table(HULL); r = t(YB); ring = h.sec_pts(YB, *r[:6], n=40); zc = (r[0] + r[1]) / 2
    new.append(h.scar_disc('scar_boom', [p + Vector((0, 0.010, 0)) for p in ring], (0, YB + 0.010, zc), (0, 1, 0), seed=3))
    new.append(h.scar_disc('cut_boom', [p + Vector((0, -0.010, 0)) for p in ring], (0, YB - 0.010, zc), (0, 1, 0), seed=4))
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        for nm, xx, sd in ((f'scar_wing_{sn}', 0.925, 5), (f'cut_wing_{sn}', 0.945, 6)):
            p0, ch = wing_pt(sx, xx); tk = ch * 0.13 * 0.5; ring = []
            for k in range(28):
                th = 2 * math.pi * k / 28; f = 0.5 - 0.5 * math.cos(th); zz = tk * math.sin(th) * (1.0 - 0.3 * f) * (1 if f < 0.98 else 0.3)
                ring.append(Vector((sx * xx, p0.y - ch * f, p0.z + zz)))
            cc = Vector((sx * xx, p0.y - ch * 0.5, p0.z)); new.append(h.scar_disc(nm, ring, cc, (sx, 0, 0), seed=sd, inset=0.03))
    src = clean_src()
    # rev 2 (2026-12-07): перенос нормалей только в полосе у плоских разрезов балки/обтекателя. У вогнутого стыка гондол с корпусом перенос
    # брал нормаль с другой стороны складки - зубцы по границе eng_ (как «рваное пятно» Ми-28, зубья Ми-8); гондолы - со своими нормалями.
    h.transfer_normals([o for o in [body] + new if o.name in ('body', 'boom', 'radome')], src, near=lambda co: abs(co.y - YB) < 0.08 or abs(co.y - Y_RAD) < 0.08); h.drop(src)
    h.fx_point('fx_fuel', (0.0, -1.60, 1.30)); h.fx_point('fx_gear', (0.0, 0.0, 2.95))
    INFO['zones'] = {
        'body': 'body, mbase, det, ant, cockpit, gun_mount, turret, gun, swash, lamp_*, steps',
        'tail': 'boom (с килем), tail_det, ant_t, stab_r, stab_l; отрыв по y стыка, обрубок - scar_boom, срез на хвостовой части - cut_boom',
        'radome': 'radome - носовой обтекатель РЛС (свой цвет)',
        'rotor': 'rotor (верхняя втулка с валом) + rotor_b1..3, rotor2 (нижняя) + rotor2_b1..3 - каждая лопасть может отломиться (точка - pivot лопасти); при катапультировании лопасти отстреливаются',
        'wing_r': 'wing_r + wpyl_r (пилоны, законцовочная гондола); обрубок - scar_wing_r, срез - cut_wing_r', 'wing_l': 'wing_l + wpyl_l; scar_wing_l, cut_wing_l',
        'eng_r': 'eng_r (гондола, ПЗУ, выхлоп); дым - fx_eng_r', 'eng_l': 'eng_l; дым - fx_eng_l',
        'cabin': 'glass_f, frame_f, frame_r, cdoor_r, cdoor_l (двери сбрасываются при катапультировании), cockpit',
        'gear': 'gear_n, gear_r, gear_l (файл шасси)'}
    INFO['breaks'] = {'tail': Vector((0, YB, 1.55)), 'wing_r': wing_pt(1, 0.93, 0.45)[0], 'wing_l': wing_pt(-1, 0.93, 0.45)[0]}
    return out + new


def heli(stage=9):
    PARTS.clear(); STATIONS.clear(); h.FX.clear()
    out = [body_all()] + stab() + wing() + canopy()
    if stage >= 2:
        import k52_det as dt
        out += dt.details(out[0])
    if stage >= 3:
        import k52_gear as gr
        out += gr.gear_all(out[0])
    if stage >= 2: out = zones(out)
    return out
