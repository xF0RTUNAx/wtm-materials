# build.py — крылатая ракета AGM-86 ALCM, своя модель по картинкам Mark (референсы/01…07). Взамен чужой w_agm86 (mahmadsaleem11111, CC BY) тем же ключом.
# Картинки: 06 - чертёж (сверху вниз: сбоку нос слева, сверху, снизу нос справа, спереди) - главный для формы, 0,010916 м/пикс (длина 579 пикс = 6,32 м);
#   07 - лист видов сложенной и раскрытой (транспортное положение); 05 - музейная белая (окраска, надписи, заборник-кольцо, киль с чёрной законцовкой, полосы на рулях);
#   01 - ранняя в полёте; 02-04 - рендеры (только форма заборника, сопла, киля).
# Размеры: длина 6,32 м (прежняя модель игры); сечение 0,63 × 0,58 м - с чертежа 06 (вид сверху 58 пикс, сбоку 54 пикс).
# Форма: сечение - «колокол» (широкий плоский низ, борта сходятся кверху, верх скруглён: 06 спереди, 07 сзади); нос - клин: верх почти прямой, низ круто поднимается к
#   острию выше оси (06 сбоку); с 4,57 м - спинной обтекатель двигателя (плоский верх 0,31 м, 06 сверху), хвостовой отсек уже (0,44 м), сопло на торце.
# Оси: метры, нос +Y (glTF −Z), верх +Z (сторона узлов подвески), начало - на оси корпуса посередине длины. a - расстояние от носа.
# Подвижные части (в файле - транспортное положение, как на пилоне B-52; оси и углы - ПАСПОРТ):
#   wing_r / wing_l - консоли крыла: в походе убраны в корпус назад одна над другой, раскрываются поворотом вокруг вертикали на общей оси (низ корпуса, 2,95 м);
#   fin - киль: в походе лежит на спинном обтекателе вправо, поднимается поворотом вокруг продольной оси у корня;
#   stab_r / stab_l - стабилизаторы (рули высоты): в походе прижаты к бортам хвостового отсека, раскрываются вниз-наружу вокруг продольной оси у корня (07: в походе сзади видны только опоры у бортов);
#   intake - заборник двигателя: в походе лежит на пандусе обтекателя, после пуска поднимается вокруг поперечной оси у задней кромки (07, 01, 05).
#   Blender -b --factory-startup --python build.py
import os, math
import bpy, bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else '/Users/mark./Downloads/Воздушное превосходство/Модели/Свои/AGM-86'
for _f in ('a86kit.py', 'a86help.py'):
    exec(compile(open(os.path.join(HERE, _f), encoding='utf-8').read(), os.path.join(HERE, _f), 'exec'))

L = 6.32
def YA(a): return L / 2 - a
RADOME_A = 0.30                                    # стык обтекателя головки (06: светлый нос до 40 пикс)
INT = dict(a0=4.57, a1=5.02, hw=0.175, t=0.022)     # заборник: от передней кромки до шарнира, полуширина, толщина стенки
LUGS = [2.40, 3.16]                                # узлы подвески сверху (30 дюймов = 0,76 м)
WING = dict(a_piv=2.95, s_piv=0.0, zr=-0.252, zl=-0.212, span=1.88, le0=2.79, le_k=0.422, te0=3.17, te_k=0.325, dih=3.0)
FIN = dict(a_le=5.52, a_te=5.93, h=0.57, base=0.017)
STAB = dict(a_le=5.47, a_te=5.93, a_le_tip=5.73, span=0.537, z=-0.115, anh=15.0, gap=0.022)
PIV = {}


def scene():
    sc = bpy.data.scenes.get('AGM86') or bpy.data.scenes.new('AGM86')
    if bpy.context.window: bpy.context.window.scene = sc
    col = bpy.data.collections.get('AGM86') or bpy.data.collections.new('AGM86')
    if col.name not in sc.collection.children: sc.collection.children.link(col)
    for o in list(col.objects): bpy.data.objects.remove(o, do_unlink=True)
    return sc, col


sc, COL = scene(); make_mats()
for o in list(bpy.data.objects):
    if o.name in ('Cube', 'Light', 'Camera'): bpy.data.objects.remove(o, do_unlink=True)


def smoothstep(t): t = max(0.0, min(1.0, t)); return t * t * (3 - 2 * t)


def interp(tab, a):
    if a <= tab[0][0]: return tab[0][1]
    for (a0, v0), (a1, v1) in zip(tab, tab[1:]):
        if a <= a1: t = (a - a0) / (a1 - a0); return v0 + (v1 - v0) * t
    return tab[-1][1]


# замеры чертежа 06 (пикс → м: a = (x − 13) · 0,010916; z = (112,5 − y) · 0,010916)
TW = [(0.0, 0.0), (0.006, 0.022), (0.03, 0.050), (0.076, 0.077), (0.186, 0.153), (0.295, 0.207), (0.40, 0.232), (0.60, 0.276), (0.80, 0.306), (0.95, 0.317),
      (4.99, 0.317), (5.21, 0.272), (5.43, 0.218), (5.97, 0.218), (6.10, 0.192), (6.22, 0.155), (6.32, 0.118)]
TZT = [(0.0, 0.072), (0.006, 0.090), (0.03, 0.118), (0.076, 0.159), (0.186, 0.202), (0.295, 0.224), (0.513, 0.256), (0.786, 0.278), (0.95, 0.289),
       (4.57, 0.289), (5.02, 0.464), (5.94, 0.464), (6.05, 0.431), (6.16, 0.377), (6.27, 0.267), (6.32, 0.224)]
TZB = [(0.0, 0.072), (0.006, 0.052), (0.03, 0.002), (0.076, -0.062), (0.153, -0.125), (0.262, -0.191), (0.371, -0.235), (0.48, -0.272), (0.59, -0.287),
       (0.75, -0.289), (3.0, -0.289), (4.5, -0.262), (5.85, -0.256), (5.94, -0.214), (6.05, -0.162), (6.16, -0.126), (6.27, -0.084), (6.32, -0.062)]


def params(a):
    """сечение - выпуклая оболочка четырёх окружностей: нижние (±xb, zb + rb) радиус rb, верхние (±xt, zt − rt) радиус rt"""
    W, zt, zb = interp(TW, a), interp(TZT, a), interp(TZB, a)
    H = zt - zb
    if a < 0.95:                                                                         # к острию сечение скругляется до овала
        s = smoothstep(a / 0.95); lim = max(1e-4, min(W, H / 2) * 0.98)
        rb = lim * (1 - s) + 0.075 * s; rt = lim * (1 - s) + 0.10 * s; xt = 0.02 * s
    else:
        t = smoothstep((a - 4.40) / 0.17); rb = 0.075 if a < 5.2 else 0.075 - 0.005 * smoothstep((a - 5.2) / 0.2)
        xt = 0.02 + 0.09 * t; rt = 0.10 - 0.055 * t                                       # спинной обтекатель: плоский верх полушириной 0,155
        if a > 5.94: e = smoothstep((a - 5.94) / 0.38); xt = 0.11 - 0.07 * e; rt = 0.045 + 0.025 * e
    rb = min(rb, W); rt = min(rt, W); xb = max(0.0, W - rb); xt = min(xt, max(0.0, W - rt))
    return xb, rb, zb + rb, xt, rt, zt - rt


def sec_pt(a, th, grow=0.0):
    xb, rb, zbc, xt, rt, ztc = params(a); u = (math.cos(th), math.sin(th)); best = None
    for cx, cz, r in ((xb, zbc, rb), (-xb, zbc, rb), (xt, ztc, rt), (-xt, ztc, rt)):
        h = cx * u[0] + cz * u[1] + r + grow
        if best is None or h > best[0]: best = (h, cx, cz, r + grow)
    _, cx, cz, r = best
    return Vector((cx + r * u[0], YA(a), cz + r * u[1]))


K = 72
def ring(a, k=K, grow=0.0): return [sec_pt(a, -math.pi / 2 + 2 * math.pi * i / k, grow) for i in range(k)]


def side_x(a, z):
    """полуширина корпуса на высоте z (по многоугольнику сечения)"""
    r = ring(a, 144); best = 0.0
    for p, q in zip(r, r[1:] + r[:1]):
        if (p.z - z) * (q.z - z) <= 0 and abs(q.z - p.z) > 1e-9:
            x = p.x + (q.x - p.x) * (z - p.z) / (q.z - p.z); best = max(best, x)
    return best


def surf_top(a, x=0.0):
    """высота верха корпуса над точкой x"""
    r = ring(a, 144); best = -9.0
    for p, q in zip(r, r[1:] + r[:1]):
        if (p.x - x) * (q.x - x) <= 0 and abs(q.x - p.x) > 1e-9:
            best = max(best, p.z + (q.z - p.z) * (x - p.x) / (q.x - p.x))
    return best


def rotated(b, piv, axis, deg):
    """повернуть все вершины построителя вокруг оси через piv (построение в раскрытом виде → транспортное)"""
    M = Matrix.Translation(Vector(piv)) @ Matrix.Rotation(math.radians(deg), 4, Vector(axis)) @ Matrix.Translation(-Vector(piv))
    for v in b.bm.verts: v.co = M @ v.co


# ---------------- корпус ----------------
NOSE_ST = [0.004, 0.012, 0.025, 0.045, 0.07, 0.10, 0.14, 0.19, 0.245, RADOME_A, 0.36, 0.44, 0.53, 0.63, 0.74, 0.85, 0.95]
MID_ST = [1.10, 1.35, 1.70, 2.05, 2.40, 2.75, 3.10, 3.45, 3.80, 4.15, 4.40, 4.47, 4.53, 4.57, 4.65, 4.75, 4.85, 4.95, 5.02, 5.10, 5.21, 5.32, 5.43, 5.55, 5.70, 5.85, 5.94]
TAIL_ST = [5.99, 6.05, 6.10, 6.16, 6.22, 6.27, 6.30, 6.32]
STATIONS = NOSE_ST + MID_ST + TAIL_ST
NOZ = dict(r=0.096, a=6.32)


def nozzle_c():
    xb, rb, zbc, xt, rt, ztc = params(6.32); return Vector((0.0, YA(6.32), (interp(TZT, 6.32) + interp(TZB, 6.32)) / 2))


def body():
    b = B('body')
    mats = [M_MSL if a < RADOME_A - 1e-6 else M_BODY for a in STATIONS[:-1]]
    b.loft([ring(a) for a in STATIONS], mats, cap0=True, cap1=False)
    # торец: шайба от кольца корпуса до сопла, кольцо сопла (металл) и тёмный конус внутри (06 сбоку, 04, 07 сзади)
    o = nozzle_c(); rr = ring(6.32)
    b.loft([rr, [o + (p - o) * 0.55 for p in rr]], M_BODY, cap0=False, cap1=True)                    # торцевая плита
    prof = [(-0.004, NOZ['r'] + 0.014), (0.006, NOZ['r'] + 0.012), (0.026, NOZ['r'] + 0.006), (0.032, NOZ['r']), (0.030, NOZ['r'] - 0.010), (-0.03, NOZ['r'] - 0.016), (-0.09, 0.052), (-0.10, 0.002)]
    lathe(b, o, Vector((0, -1, 0)), prof, [M_MEMB, M_MEMB, M_MEMB, M_MEMB, M_TUBE, M_TUBE, M_TUBE], n=48, cap0=True, cap1=True)   # кольцо сопла и тёмный конус
    # пандус под заборником (тёмный, вход в канал): от 4,58 до 5,00 по верху обтекателя, и стенка канала внутри
    rows = []
    for k in range(9):
        a = 4.585 + (4.90 - 4.585) * k / 8; zt = surf_top(a, 0.0) + 0.0015
        rows.append([V(x, YA(a), surf_top(a, x) + 0.0015) for x in (-0.150, -0.10, -0.05, 0.0, 0.05, 0.10, 0.150)])
    b.loft(rows, M_DARK, cap0=False, cap1=False, closed=False)
    # опора киля (неподвижная): низкий гребень под корнем киля, на нём шарнир
    fin_base(b)
    # опоры стабилизаторов у бортов (07 сзади: «пеньки» у нижних углов) - от борта до шарнира
    for sg in (1, -1): stab_root(b, sg)
    # ниши консолей крыла в нижних углах бортов (тёмная щель по корню раскрытой консоли) и створка отсека крыльев снизу (06 снизу - светлая)
    for sg in (1, -1):
        zc = (WING['zr'] if sg > 0 else WING['zl'])
        for a0, a1 in ((2.86, 3.33),):
            pts = []
            for a in [a0 + (a1 - a0) * k / 6 for k in range(7)]:
                x = side_x(a, zc) + 0.0012; pts.append((a, x))
            q0 = [V(sg * x, YA(a), zc - 0.020) for a, x in pts]; q1 = [V(sg * x, YA(a), zc + 0.020) for a, x in pts]
            q0i = [p - V(sg * 0.004, 0, 0) for p in q0]; q1i = [p - V(sg * 0.004, 0, 0) for p in q1]
            b.loft([q0i, q0, q1, q1i], M_DARK, cap0=True, cap1=True, closed=False)
    return mk(b)


def fin_base(b):
    """гребень-опора киля на спинном обтекателе: профиль корня киля высотой FIN['base'], шарнир - справа по кромке"""
    zt = 0.464; zb = zt - 0.012; zh = zt + FIN['base'] - 0.002
    a0, a1 = FIN['a_le'] - 0.02, FIN['a_te']
    secs = []
    for k in range(9):
        a = a0 + (a1 - a0) * k / 8; f = math.sin(math.pi * min(1.0, k / 8 * 1.15)) ** 0.5 if k < 8 else 0.25
        w = max(0.004, 0.017 * f)
        secs.append([V(-w, YA(a), zb), V(w, YA(a), zb), V(w, YA(a), zh), V(-w, YA(a), zh)])
    b.loft(secs, M_BODY)
    for a in (FIN['a_le'] + 0.05, (FIN['a_le'] + FIN['a_te']) / 2, FIN['a_te'] - 0.05):     # проушины шарнира (справа)
        b.cyl(V(0.012, YA(a) + 0.03, zh - 0.003), V(0.012, YA(a) - 0.03, zh - 0.003), 0.004, 0.004, M_STEEL, n=10)


def stab_root(b, sg):
    """опора стабилизатора: короткий пилон от борта до оси шарнира (по всей хорде корня)"""
    z = STAB['z']; secs = []
    for k in range(7):
        a = STAB['a_le'] + 0.01 + (STAB['a_te'] - 0.01 - STAB['a_le'] - 0.01) * k / 6
        xs = side_x(a, z); xh = xs + STAB['gap']; f = 1.0 if 0 < k < 6 else 0.45
        hz = 0.016 * f
        secs.append([V(sg * (xs - 0.02), YA(a), z - hz), V(sg * xh, YA(a), z - hz * 0.7), V(sg * xh, YA(a), z + hz * 0.7), V(sg * (xs - 0.02), YA(a), z + hz)])
    b.loft(secs, M_BODY)


# ---------------- крыло ----------------
def lens(c, th):
    prof = [(0.0, 0.0), (0.015, 0.33), (0.06, 0.62), (0.15, 0.86), (0.30, 1.0), (0.50, 0.94), (0.70, 0.72), (0.88, 0.40), (1.0, 0.06)]
    up = [(x * c, z * th / 2) for x, z in prof]; lo = [(x * c, -z * th / 2) for x, z in prof[1:-1]][::-1]
    return up + lo                                                                        # x - по хорде от передней кромки, z - толщина


def wing(side):
    """консоль: стреловидность 23° по передней кромке, 18° по задней, законцовка по потоку (06 сверху). Строится раскрытой, затем убирается: поворот вокруг вертикали
    на общей оси (сложенная лежит в корпусе назад от оси; r - ниже, l - на 4 см выше)"""
    Wd = WING; nm = 'wing_r' if side > 0 else 'wing_l'; b = B(nm)
    zc0 = Wd['zr'] if side > 0 else Wd['zl']; dih = math.tan(math.radians(Wd['dih']))
    def le(s): return Wd['le0'] + Wd['le_k'] * s
    def te(s): return Wd['te0'] + Wd['te_k'] * s
    S = [0.0, 0.12, 0.30, 0.50, 0.80, 1.10, 1.40, 1.65, 1.80, 1.86]
    secs = []
    for s in S:
        c = te(s) - le(s); th = c * (0.075 - 0.018 * s / Wd['span'])
        secs.append([V(side * s, YA(le(s) + x), zc0 + s * dih + z) for x, z in lens(c, th)])
    s = Wd['span']; c = te(s) - le(s); th = c * 0.03                                       # законцовка: скруглённый торец
    secs.append([V(side * s, YA(le(s) + 0.01 + x * 0.96), zc0 + s * dih + z) for x, z in lens(c - 0.012, th)])
    b.loft(secs, M_LID, cap0=True, cap1=True)
    yp = YA(Wd['a_piv']); zp = zc0
    b.cyl(V(0, yp, zp - 0.022), V(0, yp, zp + 0.022), 0.04, 0.04, M_STEEL, n=16)         # втулка оси
    o = mk(b, pivot=(0, yp, zp))
    return o


def fold_open(side):
    """угол раскрытия крыла: средняя линия консоли (по середине хорды) после поворота должна лечь вдоль корпуса назад"""
    Wd = WING; m0 = ((Wd['le0'] + Wd['te0']) / 2); m1 = ((Wd['le0'] + Wd['le_k'] * Wd['span'] + Wd['te0'] + Wd['te_k'] * Wd['span']) / 2)
    sweep = math.degrees(math.atan2(m1 - m0, Wd['span']))
    return side * (90.0 - sweep)


# ---------------- киль ----------------
def fin():
    """киль: передняя кромка 21° с закруглённым верхним углом, задняя - вертикальная (06 сбоку, 05); законцовка чёрная (05).
    Строится стоящим, затем кладётся вправо на спинной обтекатель: поворот вокруг продольной оси через шарнир у корня справа"""
    F = FIN; b = B('fin'); z0 = 0.464 + F['base']; Ht = F['h'] - F['base']
    def le(h):
        if h <= Ht - 0.06: return F['a_le'] + 0.20 * h / (Ht - 0.06)
        t = (h - (Ht - 0.06)) / 0.06; return F['a_le'] + 0.20 + 0.035 * math.sin(t * math.pi / 2) ** 0.5 * 1.0 + 0.02 * t
    te = lambda h: F['a_te']
    H = [0.0, 0.10, 0.22, 0.34, 0.42, Ht - 0.10, Ht - 0.06, Ht - 0.03, Ht - 0.012, Ht]
    secs = []; mats = []
    for h in H:
        c = te(h) - le(h); th = max(0.006, c * (0.075 if h < 0.3 else 0.065)) * (0.35 if h >= Ht - 0.001 else 1.0)
        secs.append([V(z, YA(le(h) + x), z0 + h) for x, z in lens(c, th)])
    for h0 in H[:-1]: mats.append(M_BLACK if h0 >= Ht - 0.14 else M_LID)
    b.loft(secs, mats, cap0=True, cap1=True)
    piv = (0.016, YA((F['a_le'] + F['a_te']) / 2), z0)
    rotated(b, piv, (0, 1, 0), 90.0)                                                     # в транспортное: на бок вправо
    return mk(b, pivot=piv)


# ---------------- стабилизаторы ----------------
def stab(side):
    """стабилизатор: корень на опоре у борта (z −0,115), передняя кромка 26°, задняя прямая, отрицательное V 15° (06, 07, 01); полосы у законцовки (05).
    Строится раскрытым, затем прижимается к борту: поворот вокруг продольной оси через шарнир у корня"""
    S_ = STAB; nm = 'stab_r' if side > 0 else 'stab_l'; b = B(nm)
    am = (S_['a_le'] + S_['a_te']) / 2; xh = side_x(am, S_['z']) + S_['gap']
    an = math.radians(S_['anh']); d = Vector((side * math.cos(an), 0, -math.sin(an))); n = Vector((side * math.sin(an), 0, math.cos(an)))   # n - нормаль к плоскости пера, вверх
    p0 = Vector((side * xh, 0, S_['z']))
    def le(s): return S_['a_le'] + (S_['a_le_tip'] - S_['a_le']) * s / S_['span']
    te = lambda s: S_['a_te']
    SS = [0.0, 0.10, 0.22, 0.32, 0.40, 0.46, 0.50, 0.52]
    secs = []
    for s in SS + [S_['span'] - 0.006, S_['span']]:
        c = te(s) - le(s); th = c * (0.07 - 0.02 * s / S_['span']) * (0.4 if s >= S_['span'] - 1e-6 else 1.0)
        o = p0 + d * s
        secs.append([V(o.x, YA(le(s) + x), o.z) + n * z for x, z in lens(c, th)])
    b.loft(secs, M_LID, cap0=True, cap1=True)
    # чёрные полосы у законцовки по задней половине хорды (05: «зубцы»), обе стороны: тонкие призмы на 0,8 мм над профилем
    for s0, s1 in ((0.30, 0.37), (0.43, 0.50)):
        for sg in (1, -1):
            quads = []
            for s in (s0, s1):
                c = te(s) - le(s); th = c * (0.07 - 0.02 * s / S_['span']); o = p0 + d * s
                xs = [0.50, 0.70, 0.88, 0.99]
                hz = [0.94, 0.72, 0.40, 0.08]
                quads.append([V(o.x, YA(le(s) + x * c), o.z) + n * (sg * (h * th / 2 + 0.0008)) for x, h in zip(xs, hz)])
            lo = [[p - n * sg * 0.0006 for p in q] for q in quads]
            b.loft([lo[0] + quads[0][::-1], lo[1] + quads[1][::-1]], M_BLACK)
    piv = Vector((side * xh, YA(am), S_['z']))
    # угол складывания: плоскость пера ложится вдоль борта (борт хвостового отсека почти вертикален) с зазором 3 мм
    zt_ = S_['z'] + 0.45; xs_top = side_x(am, zt_); xs_bot = side_x(am, S_['z'])
    wall = math.degrees(math.atan2(zt_ - S_['z'], (xs_top - xs_bot) * side * side))            # наклон борта от горизонтали (вверх-наружу > 90°)
    fold = (wall + S_['anh']) * (-side)                                                         # правый: поворот вокруг +Y на −угол поднимает конец вверх
    rotated(b, piv, (0, 1, 0), fold)
    STABFOLD[nm] = -fold
    return mk(b, pivot=tuple(piv))


STABFOLD = {}


# ---------------- заборник ----------------
def intake():
    """заборник: колпак-«совок» над пандусом обтекателя - свод из толстой стенки с губой (05: белое кольцо, тёмный канал), шарнир у задней кромки на высоте обтекателя.
    Строится поднятым (как на 06 сбоку: верх губы 0,584 м), затем опускается на пандус - в транспортном положении верх лежит на 3 см над пандусом (07 сложена)"""
    I = INT; b = B('intake'); hw, t = I['hw'], I['t']
    hinge = Vector((0, YA(I['a1']), 0.464 + 0.008))
    def top(a): return 0.584 + (0.468 - 0.584) * smoothstep((a - I['a0']) / (I['a1'] - I['a0']) * 1.05)
    def foot(a): return surf_top(a, hw) - 0.075                                                  # низ стенок - внутрь обтекателя
    As = [I['a0'] + (I['a1'] - I['a0']) * k / 10 for k in range(11)]
    def arch(a, inset, lift=0.0):
        zt = top(a) - inset; zf = foot(a); w = hw - inset; n = 14; pts = []
        zc = max(zf + 0.02, zt - w * 0.85)
        e = smoothstep((a - I['a0']) / (I['a1'] - I['a0']) * 1.6 - 0.6)                         # к шарниру свод уплощается: кромки сходят на спину без рваного стыка
        zc = zc * (1 - e) + max(zc, surf_top(a, w) + 0.006) * e                                  # свод над спиной, стенки входят в обтекатель отвесно
        zc = min(zc, zt - 0.012)                                                                  # внутренний свод не выворачивается выше наружного
        for j in range(n + 1):
            th = math.pi * j / n; x = w * math.cos(th); s_ = math.sin(th)
            pts.append(V(x, YA(a), zc + (zt - zc) * s_ ** 0.55))
        return [V(w, YA(a), zf)] + pts + [V(-w, YA(a), zf)]
    outer = [arch(a, 0.0) for a in As]; inner = [arch(a, t) for a in As]
    b.loft(outer, M_BODY, cap0=False, cap1=False, closed=False)                                  # наружная поверхность свода
    b.loft([r[::-1] for r in inner], [M_DARK] * 8 + [M_BODY] * 2, cap0=False, cap1=False, closed=False)   # внутренняя - тёмный канал
    for j in (0, -1): b.loft([[o[j], i[j]] for o, i in zip(outer, inner)], M_BODY, cap0=False, cap1=False, closed=False)   # торцы стенок снизу
    o0, i0 = outer[0], inner[0]; mid = [(p + q) / 2 + V(0, 0.011, 0) for p, q in zip(o0, i0)]
    b.loft([o0, mid, i0], [M_BODY, M_BODY], cap0=False, cap1=False, closed=False)               # губа - скруглённая передняя кромка (05: белое кольцо)
    b.loft([outer[-1], inner[-1]], M_BODY, cap0=False, cap1=False, closed=False)                # задний торец у шарнира
    # угол опускания: наибольший, при котором весь свод (кроме ног стенок, уходящих в обтекатель) остаётся над спиной с зазором 8 мм
    probe = [p for a_, r in zip(As, outer) if a_ < I['a1'] - 0.12 for p in r[1:-1]]             # у шарнира свод почти не движется - не проверяется
    def clear(deg):
        M = Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(deg), 4, 'X') @ Matrix.Translation(-hinge)
        for p in probe:
            q = M @ p; aq = L / 2 - q.y
            if abs(q.x) < I['hw'] - 0.004 and q.z < surf_top(aq, q.x) + 0.008: return False
        return True
    lo_, hi_ = -60.0, 0.0                                                                       # отрицательный поворот вокруг +X опускает губу
    for _ in range(22):
        mid = (lo_ + hi_) / 2
        if clear(mid): hi_ = mid
        else: lo_ = mid
    ang = hi_
    rotated(b, hinge, (1, 0, 0), ang)
    INTFOLD['intake'] = -ang
    return mk(b, pivot=tuple(hinge))


INTFOLD = {}


# ---------------- узлы подвески ----------------
def lugs():
    b = B('body_lugs'); zt = 0.289
    for a in LUGS:                                                                            # основание и П-хомут (как у прочих ракет игры)
        cbox(b, (-0.05, YA(a) - 0.05, zt - 0.006), (0.05, YA(a) + 0.05, zt + 0.010), M_STEEL, 0.004)
        for s in (-1, 1): b.box((s * 0.028, YA(a), zt + 0.030), (0.012, 0.034, 0.042), M_STEEL)
        b.cyl(V(-0.036, YA(a), zt + 0.046), V(0.036, YA(a), zt + 0.046), 0.008, 0.008, M_STEEL, n=8)
    cbox(b, (-0.035, YA(2.05) - 0.05, zt - 0.006), (0.035, YA(2.05) + 0.05, zt + 0.012), M_DARK, 0.004)          # разъём связи с носителем
    return mk(b)


FAX = []
BODY = body(); WR = wing(1); WL = wing(-1)
OPEN = {'wing_r': fold_open(1), 'wing_l': fold_open(-1)}
for _o in (WR, WL): _o.data.transform(Matrix.Rotation(math.radians(-OPEN[_o.name]), 4, 'Z'))      # убрать консоли в корпус (транспортное положение): начало объекта - на оси
FINO = fin(); SR = stab(1); SL = stab(-1); INTO = intake(); LUGO = lugs()
bpy.context.view_layer.update()
BASE = {o.name: o.matrix_world.copy() for o in COL.objects}
MOVE = {'wing_r': dict(axis=(0, 0, 1), open=OPEN['wing_r']), 'wing_l': dict(axis=(0, 0, 1), open=OPEN['wing_l']),
        'fin': dict(axis=(0, 1, 0), open=-90.0), 'stab_r': dict(axis=(0, 1, 0), open=STABFOLD['stab_r']), 'stab_l': dict(axis=(0, 1, 0), open=STABFOLD['stab_l']),
        'intake': dict(axis=(1, 0, 0), open=INTFOLD['intake'])}


def pose(wings=0.0, tail=0.0, intake_=0.0):
    """доли раскрытия 0…1: крылья, хвостовое оперение (киль и стабилизаторы), заборник"""
    for o in COL.objects:
        if o.name in BASE: o.matrix_world = BASE[o.name].copy()
    for n, W in MOVE.items():
        f = wings if n.startswith('wing') else (intake_ if n == 'intake' else tail)
        o = bpy.data.objects[n]; p = BASE[n].translation.copy()
        o.matrix_world = Matrix.Translation(p) @ Matrix.Rotation(math.radians(W['open'] * f), 4, Vector(W['axis'])) @ Matrix.Translation(-p) @ BASE[n]
    bpy.context.view_layer.update()


TRIS = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in COL.objects if o.type == 'MESH'}
pose()
print('A86 build: треугольников', sum(TRIS.values()), TRIS, 'раскрытие', {k: round(v['open'], 1) for k, v in MOVE.items()}, flush=True)
