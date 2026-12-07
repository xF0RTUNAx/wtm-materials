# k50_geo.py - свой Ка-50: корпус с округлым носом (окно «Шквала»), мотогондолы, киль, стабилизатор с шайбами, крыло, одноместный фонарь (лобовое и правая дверь).
# Оси: метры, нос +Y, верх +Z, земля z = 0 (шасси выпущено), x = 0 - ось симметрии. Сечения, силуэты, оси винтов - замеры референсной модели в метрах
# (helicopter_ka-50: масштаб 1,5 - колёсная база 4,77 м и длина 14,2 м как на чертеже 02; поворот 180° - нос +Y; _ref/sl_body.json, sl_can.json, parts.json).
# Диаметр винтов в референсе занижен (13,5 м) - у нас настоящие 14,5 м. Из референса ничего не переносится - только числа.
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_GLASS, G_COCK, G_SEAM, G_DUCT
from modelkit import B

PARTS, STATIONS, INFO = h.PARTS, h.STATIONS, h.INFO
HUB = Vector((0.0, 0.0, 4.42))              # центр верхней втулки (реф. 127)
HUB2 = Vector((0.0, 0.0, 3.21))             # центр нижней втулки (реф. 126)

# ───── корпус: (y, верх, низ, полуширина верха, низа, показатель верха, низа) ─────
HULL = [
    (5.45, 1.26, 1.14, 0.05, 0.05, 2.2, 2.2),
    (5.35, 1.40, 1.04, 0.24, 0.24, 2.2, 2.2),
    (5.20, 1.47, 0.92, 0.36, 0.36, 2.3, 2.3),
    (5.00, 1.50, 0.74, 0.44, 0.44, 2.4, 2.4),
    (4.75, 1.53, 0.56, 0.50, 0.50, 2.4, 2.6),
    (4.50, 1.58, 0.49, 0.54, 0.53, 2.5, 2.8),
    (4.00, 1.70, 0.50, 0.60, 0.59, 2.6, 2.8),
    (3.70, 1.74, 0.60, 0.63, 0.63, 2.8, 3.0),
    (3.30, 1.75, 0.655, 0.64, 0.67, 3.0, 3.4),
    (2.75, 1.76, 0.655, 0.66, 0.73, 3.0, 3.6),
    (2.25, 1.78, 0.657, 0.70, 0.79, 3.0, 3.6),
    (2.05, 2.30, 0.657, 0.73, 0.81, 3.2, 3.6),
    (1.75, 2.48, 0.656, 0.76, 0.84, 3.4, 3.8),
    (1.00, 2.56, 0.657, 0.80, 0.87, 3.6, 3.8),
    (0.00, 2.585, 0.657, 0.82, 0.88, 3.8, 4.0),
    (-1.00, 2.50, 0.687, 0.82, 0.87, 3.8, 4.0),
    (-1.75, 2.455, 0.786, 0.80, 0.85, 3.6, 3.8),
    (-2.50, 2.444, 0.910, 0.72, 0.76, 3.4, 3.6),
    (-3.50, 2.367, 1.082, 0.60, 0.64, 3.3, 3.4),
    (-4.50, 2.292, 1.257, 0.49, 0.52, 3.0, 3.3),
    (-5.50, 2.22, 1.421, 0.37, 0.39, 2.8, 3.0),
    (-6.50, 2.157, 1.587, 0.26, 0.28, 2.4, 2.6),
    (-7.25, 2.00, 1.773, 0.15, 0.165, 2.0, 2.2),
    (-7.55, 1.93, 1.85, 0.04, 0.04, 2.0, 2.0),
]
Y_NOSE, Y_TAIL = 5.45, -7.55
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
    """Основание колонки над корпусом (обтекатель редуктора): невысокий горб с плавным переходом."""
    b = B(); h.revolve(b, Vector((0, 0.05, 2.52)), (0, 0, 1), [(0.0, 0.62), (0.08, 0.58), (0.16, 0.48), (0.22, 0.36), (0.25, 0.20), (0.26, 0.0)], G_SKIN, 40, cap1=G_SKIN)
    return h.outward(b.finish('mbase', sharp_deg=50))


def fin():
    secs = []
    for z, le, te, tc in ((1.86, -6.00, -8.22, 0.06), (2.10, -6.10, -8.30, 0.10), (2.30, -6.50, -8.26, 0.12), (2.50, -6.83, -8.22, 0.13), (2.90, -7.30, -8.19, 0.13), (3.30, -7.46, -8.18, 0.12), (3.70, -7.50, -8.13, 0.11), (4.23, -7.55, -8.01, 0.10)):   # реф. 219
        secs.append(((0.0, le, z), le - te, tc, (0, -1, 0), (-1, 0, 0)))
    return h.wing_obj('fin', secs, nu=16, sharp=45)


STAB = dict(le=-4.59, ch=1.09, z=1.90, x1=1.53)        # реф. 223 / 233


def stab():
    out = []
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        secs = [((sx * 0.25, STAB['le'] + 0.02, STAB['z']), STAB['ch'] + 0.02, 0.12, (0, -1, 0), (0, 0, 1)), ((sx * STAB['x1'], STAB['le'] - 0.05, STAB['z']), STAB['ch'] - 0.10, 0.10, (0, -1, 0), (0, 0, 1))]
        if sx < 0: secs.reverse()
        s = h.wing_obj(f'stab_{sn}', secs, nu=14, sharp=40)
        ep = h.wing_obj('ep', [((sx * (STAB['x1'] + 0.01), STAB['le'] - 0.18, STAB['z'] - 0.32), 0.98, 0.07, (0, -1, 0), (sx, 0, 0)),
                               ((sx * (STAB['x1'] + 0.01), STAB['le'] - 0.10, STAB['z']), 1.04, 0.07, (0, -1, 0), (sx, 0, 0)),
                               ((sx * (STAB['x1'] + 0.01), STAB['le'] - 0.26, STAB['z'] + 0.40), 0.86, 0.07, (0, -1, 0), (sx, 0, 0))], nu=12, sharp=40)   # шайба
        out.append(h.join([s, ep], f'stab_{sn}'))
    return out


WING = dict(x0=0.80, x1=3.30, z0=1.62)                     # законцовка x 3,3, z 1,55-1,69 (реф.)
WLE = h.Track([(0.55, 0.72), (0.80, 0.70), (1.40, 0.62), (3.00, 0.53), (3.30, 0.51)])      # передняя кромка по размаху (замер)
WTE = h.Track([(0.55, -1.50), (0.80, -1.40), (1.00, -1.30), (1.20, -1.00), (1.40, -0.85), (3.00, -0.30), (3.30, -0.25)])  # задняя: наплыв у корня, дальше прямая


def wing_pt(sx, x, frac=0.0):
    """Точка на средней линии крыла: x - размах от оси, frac - доля хорды от носка."""
    le, te = WLE(x), WTE(x); ch = le - te
    return Vector((sx * x, le - ch * frac, WING['z0'])), ch


def wing():
    out = []
    for sx in (1, -1):
        secs = []
        for x, tc in ((0.55, 0.10), (0.80, 0.10), (1.00, 0.11), (1.20, 0.12), (1.40, 0.13), (1.60, 0.14), (2.60, 0.13), (3.30, 0.12)):
            p, ch = wing_pt(sx, x); secs.append((p, ch, tc, (0, -1, 0), (0, 0, 1)))
        if sx < 0: secs.reverse()
        out.append(h.wing_obj(f'wing_{"r" if sx > 0 else "l"}', secs, nu=18, sharp=40))
    return out


# ───── фонарь: кольца-многоугольники по y (полуширина у борта ws на высоте zs, плечо wsh/zsh, край крыши wr/zr) - замер реф. 232 (_ref/sl_can.json) ─────
# лобовое стекло (y 2.95 - 3.45) и боковины; справа - дверь (петли у хребта крыши, вверх-наружу), слева - неподвижное стекло
CAN = [(3.45, 0.50, 1.72, 0.48, 1.80, 0.20, 1.84), (3.30, 0.52, 1.72, 0.50, 1.88, 0.22, 1.96), (3.12, 0.53, 1.72, 0.51, 1.98, 0.24, 2.11),
       (2.95, 0.54, 1.72, 0.52, 2.10, 0.25, 2.26), (2.70, 0.55, 1.72, 0.53, 2.16, 0.26, 2.34), (2.40, 0.55, 1.73, 0.53, 2.18, 0.26, 2.38),
       (2.12, 0.52, 1.74, 0.50, 2.20, 0.25, 2.43), (1.98, 0.50, 1.74, 0.48, 2.20, 0.24, 2.45)]
Y_WS = 2.95                                  # стык лобового стекла и дверей
RIDGE = 0.13                                 # полуширина хребта крыши (петли дверей)


def can_half(r, sx, roof_x=0.0):
    y, ws, zs, wsh, zsh, wr, zr = r
    return [Vector((sx * x, y, z)) for x, z in ((ws, zs - 0.05), (ws, zs), (wsh, zsh), (wr, zr), (roof_x, zr + 0.012))]


def ring_path(r, sx_list, roof_x=0.0):
    """Полоса кольца: от борта через плечо к крыше (одна дверь) или от левого борта через крышу к правому (лобовое)."""
    if len(sx_list) == 2: return can_half(r, -1) + list(reversed(can_half(r, 1)))[1:]
    return can_half(r, sx_list[0], roof_x)


def shell(name, rows, sx_list, roof_x=0.0, th=0.012, mat=G_GLASS):
    """Стекло тонкой оболочкой: наружная полоса и внутренняя (сдвиг к оси кабины), закрыта по контуру."""
    b = B(); rings = []
    for r in rows:
        pts = ring_path(r, sx_list, roof_x); c = Vector((0, r[0], 1.95))
        inner = [p + (c - p).normalized() * th for p in pts]
        rings.append(pts + list(reversed(inner)))
    b.loft(rings, mat, cap0=mat, cap1=mat)
    return h.outward(b.finish(name, sharp_deg=25))


def canopy():
    out = []
    ws_rows = [r for r in CAN if r[0] >= Y_WS - 1e-6]; dr_rows = [r for r in CAN if r[0] <= Y_WS + 1e-6]
    gl = shell('glass_f', ws_rows, (1, -1)); out.append(gl)
    nrm = lambda p: (p - Vector((0, p.y, 1.95))).normalized()
    # rev 3 (Mark 2026-12-07: дешёвые кабины - так же у Ка-50): не брусья одной толщины, а рамка каждого стекла по рецепту Ми-28 rev 3 -
    # скруглённые углы окна, фаска к стеклу, уплотнитель, болты прижимной планки; лобовое - три плоских стекла, двери - два окна со средней стойкой
    axis = lambda p: (0.0, p.y, 1.95)
    fb = B()
    rings = [ring_path(r, (1, -1)) for r in ws_rows]                     # 0 юбка, 1 подоконник, 2 плечо, 3 край крыши, 4 середина, 5-8 - правый борт
    lip = []                                                                                                                          # нижняя кромка лобовых - глухая обойма (узкая полоса у носа),
    for rg in rings[:2]:                                                                                                              # от юбки до юбки, нормали от оси ниже фонаря
        pp = list(rg[0:9]); c0 = lambda p: Vector((0.0, p.y, 1.40))
        lip.append([p + (p - c0(p)).normalized() * 0.026 for p in pp] + [p - (p - c0(p)).normalized() * 0.035 for p in reversed(pp)])
    fb.loft(lip, G_SKIN, cap0=G_SKIN, cap1=G_SKIN)
    h.pane(fb, h.Sheet(grid=[[rg[k] for k in (3, 4, 5)] for rg in rings[1:]], axis=axis), {'r0': 0.030, 'rN': 0.046, 'c0': 0.034, 'cN': 0.034}, 0.05)    # среднее лобовое
    for ks in ((1, 2, 3), (5, 6, 7)):                                                                                                 # боковые лобовые
        h.pane(fb, h.Sheet(grid=[[rg[k] for k in ks] for rg in rings[1:]], axis=axis), {'r0': 0.046, 'rN': 0.046, 'c0': 0.042 if ks[0] == 1 else 0.034,
               'cN': 0.034 if ks[0] == 1 else 0.042}, 0.045)
    h.path_tube(fb, [p + (p - Vector(axis(p))).normalized() * 0.006 for p in rings[0][1:8]], 0.018, G_SKIN, 10)                 # нижняя кромка лобовых стёкол
    for i in (len(rings) - 1,):                                                                                                       # угольники в узлах рамы (стык с дверями)
        for k in (1, 3, 5, 7):
            p = rings[i][k]; n = (p - Vector(axis(p))).normalized()
            h.revolve(fb, p - n * 0.010, n, [(0, 0.024), (0.025, 0.024), (0.028, 0.020), (0.029, 0.0)], G_SKIN, 12)
    out.append(h.outward(fb.finish('frame_f', sharp_deg=30)))
    # справа - дверь (стекло и рама своим объектом, петли на хребте), слева - неподвижная боковина в раме
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        g_ = shell('dglass' if sx > 0 else 'glass_s', dr_rows, (sx,), roof_x=sx * RIDGE)
        db = B(); rings = [can_half(r, sx, sx * RIDGE) for r in dr_rows]            # 0 юбка, 1 подоконник, 2 плечо, 3 край крыши, 4 хребет
        im = next(i for i, r in enumerate(dr_rows) if abs(r[0] - 2.40) < 1e-6)
        for a_, b_ in ((0, im), (im, len(rings) - 1)):                                       # два окна двери / боковины, между ними средняя стойка
            gr = [[rg[k] for k in (1, 2, 3)] for rg in rings[a_:b_ + 1]]                    # окно - от подоконника до края крыши (крыша металлическая, фото Mark)
            if sx < 0: gr = [list(reversed(row)) for row in gr]
            sill_l, top_l = ('c0', 'cN') if sx > 0 else ('cN', 'c0')
            h.pane(db, h.Sheet(grid=gr, axis=axis), {'r0': 0.040 if a_ == 0 else 0.022, 'rN': 0.022 if a_ == 0 else 0.040, sill_l: 0.20, top_l: 0.030}, 0.06)            # окна высоко: ниже - бронированный борт кабины (фото Mark)
        if sx > 0:                                                                           # ручка-замок двери у заднего нижнего угла
            pl = rings[-2][1].lerp(rings[-2][2], 0.35); pn = (pl - Vector(axis(pl))).normalized()
            h.rbox(db, pl + pn * 0.016, 0.008, 0.06, 0.012, 0.006, G_METAL)
        h.plate(db, [[rg[k] for k in (3, 4)] for rg in rings], axis)                         # металлическая крыша кабины над окнами (Ка-50 - не «оранжерея»)
        fr = h.outward(db.finish('dframe' if sx > 0 else 'frame_s', sharp_deg=30))
        if sx < 0: out += [g_, fr]; continue
        d = h.join([fr, g_], f'cdoor_{sn}'); out.append(d)                # рама первой: иначе uv_h считает дверь стеклом
        r5 = [r for r in dr_rows if abs(r[0] - 2.40) < 1e-6][0]; piv = Vector((sx * RIDGE, 2.45, r5[6] + 0.02))
        cen = sum((v.co for v in d.data.vertices), Vector()) / len(d.data.vertices); ax = Vector((0, 1, 0))
        q = Matrix.Translation(piv) @ Matrix.Rotation(math.radians(60), 4, ax) @ Matrix.Translation(-piv) @ cen
        if q.z < cen.z: ax = -ax                                                      # знак оси - чтобы дверь шла вверх-наружу (проверка поворотом)
        PARTS[d.name] = dict(pivot=piv, axis=ax, range=(0.0, 72.0), kind='door', eject=True,
                             note='дверь кабины (правый борт): петли на хребте крыши вдоль y; плюс - вверх-наружу. При катапультировании сбрасывается (отдельный объект)')
    sb = B()                                                                          # юбка фонаря - обшивка от подоконника вниз до корпуса (нет щели под рамой)
    for sx in (1, -1):
        rr = []
        for r in CAN:
            w = r[1] - 0.006; top = Vector((sx * w, r[0], r[2] + 0.01)); bot = Vector((sx * (w + 0.01), r[0], r[2] - 0.26))
            rr.append([bot, top, top + Vector((-sx * 0.02, 0, 0)), bot + Vector((-sx * 0.02, 0, 0))])
        sb.loft(rr, G_SKIN, cap0=G_SKIN, cap1=G_SKIN)
    # rev 3 (фото Mark: нос плавно поднимается к лобовым стёклам): вместо плоского щитка - обтекатель от нижней обоймы лобовых вперёд до обшивки носа
    from mathutils.bvhtree import BVHTree
    import bmesh
    ho = hull(); bm = bmesh.new(); bm.from_mesh(ho.data); bm.transform(ho.matrix_world); bt = BVHTree.FromBMesh(bm); bm.free(); h.drop(ho)
    r0 = CAN[0]; lipA = []
    for p in ring_path(r0, (1, -1)):
        q = Vector((p.x * 1.02, p.y + 0.004, p.z + 0.03 if 0 < abs(p.x) < r0[1] - 0.01 or abs(p.x) < 1e-6 else p.z)); lipA.append(q)
    def on_hull(x, y):
        hit = bt.ray_cast(Vector((x, y, 4.0)), Vector((0, 0, -1)), 6.0)[0]
        return hit.z - 0.02 if hit is not None else 1.60
    rows = []
    for t in (0.0, 0.3, 0.6, 1.0):
        y = r0[0] + 0.004 + 0.45 * t; row = []
        for q in lipA:
            x = q.x * (1 - 0.10 * t); zh = on_hull(x, y); f = t * t * (3 - 2 * t)
            row.append(Vector((x, y, q.z + (zh - q.z) * f)))
        rows.append(row)
    sb.loft(rows, G_SKIN, cap0=G_SKIN, cap1=None)
    # rev 2 (Mark 2026-12-07, щели фонарь/корпус): сзади фонарь был открыт - за кромкой крыши видна кабина. Глухая накладка по контуру
    # заднего кольца, низ - в юбке/корпусе (как торцы Ка-52)
    r = CAN[-1]; zf = r[2] - 0.26
    pts = [Vector((p.x, p.y, max(p.z, zf))) for p in ring_path(r, (1, -1))]; pts[0].z = pts[-1].z = zf
    sb.loft([[p + Vector((0, 0.006, 0)) for p in pts], [p + Vector((0, -0.030, 0)) for p in pts]], G_SKIN, cap0=G_SKIN, cap1=G_SKIN)
    out.append(h.outward(sb.finish('frame_k', sharp_deg=30)))
    hb = B()
    h.bar(hb, [Vector((0, r[0], r[6] + 0.012)) for r in dr_rows], 2 * RIDGE + 0.03, 0.03, G_SKIN, lambda p: Vector((0, 0, 1)))   # хребет крыши (петли дверей)
    out.append(h.outward(hb.finish('frame_r', sharp_deg=30)))
    return out


def body_all():
    sk = hull(); naks = nacelles(); fn = fin(); mb = mast_base()
    h.unite(sk, naks + [fn, mb])
    cuts = []
    b = B(); h.rbox(b, (0, 2.66, 1.55), 0.40, 0.61, 0.60, 0.10, G_COCK); cuts.append(b.finish('cut', sharp_deg=30))   # кабина под фонарём
    h.cut(sk, cuts)
    h.resharp(sk, 50)
    return sk


def clean_src():
    s = hull(); h.unite(s, nacelles() + [fin(), mast_base()]); h.resharp(s, 50); return s


YB = -3.30                                   # стык хвостовой части (зона отрыва)


def zones(out):
    """Зоны повреждений: хвостовая часть (с килем и стабилизатором), гондолы двигателей по бортам (с ПЗУ и выхлопом), кромки разрыва, точки дыма."""
    body = out[0]; objs = {o.name: o for o in out}
    boom = h.split_box(body, 'boom', (0, YB - 5.0, 2.0), (2.0, 5.0, 2.5)); new = [boom]
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        e = h.split_box(body, f'eng_{sn}', (sx * 1.08, -0.27, 2.24), (0.26, 1.42, 0.44))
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
    h.transfer_normals([o for o in [body] + new if o.name in ('body', 'boom')], src, near=lambda co: abs(co.y - YB) < 0.08); h.drop(src)
    h.fx_point('fx_fuel', (0.0, -1.60, 1.30)); h.fx_point('fx_gear', (0.0, 0.0, 2.95))
    INFO['zones'] = {
        'body': 'body, mbase, det, ant, cockpit, gun_mount, turret, gun, swash, lamp_*, steps, nwin',
        'tail': 'boom (с килем), tail_det, ant_t, stab_r, stab_l; отрыв по y стыка, обрубок - scar_boom, срез на хвостовой части - cut_boom',
        'rotor': 'rotor (верхняя втулка с валом) + rotor_b1..3, rotor2 (нижняя) + rotor2_b1..3 - каждая лопасть может отломиться (точка - pivot лопасти); при катапультировании лопасти отстреливаются',
        'wing_r': 'wing_r + wpyl_r (пилоны, законцовочная гондола); обрубок - scar_wing_r, срез - cut_wing_r', 'wing_l': 'wing_l + wpyl_l; scar_wing_l, cut_wing_l',
        'eng_r': 'eng_r (гондола, ПЗУ, выхлоп); дым - fx_eng_r', 'eng_l': 'eng_l; дым - fx_eng_l',
        'cabin': 'glass_f, frame_f, frame_r, glass_s, frame_s, cdoor_r (дверь сбрасывается при катапультировании), cockpit',
        'gear': 'gear_n, gear_r, gear_l (файл шасси)'}
    INFO['breaks'] = {'tail': Vector((0, YB, 1.55)), 'wing_r': wing_pt(1, 0.93, 0.45)[0], 'wing_l': wing_pt(-1, 0.93, 0.45)[0]}
    return out + new


def heli(stage=9):
    PARTS.clear(); STATIONS.clear(); h.FX.clear()
    out = [body_all()] + stab() + wing() + canopy()
    if stage >= 2:
        import k50_det as dt
        out += dt.details(out[0])
    if stage >= 3:
        import k50_gear as gr
        out += gr.gear_all(out[0])
    if stage >= 2: out = zones(out)
    return out
