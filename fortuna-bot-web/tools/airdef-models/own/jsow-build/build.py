# build.py — планирующая бомба AGM-154 JSOW, своя модель по картинкам Mark (референсы/01…07). Взамен чужой w_jsow (RickSlash) тем же ключом.
# Картинки: 06 - чертёж сбоку, сложена (главный для профиля: 0,002268 м/пикс, нос x 107, конец x 1915, ось z: (206,5 − y) · S);
#   02 - чертёж сбоку и сверху (ширина корпуса, планировка); 07 - фото на тележке, сложена (седло, проушины, рули стоят раскрытыми);
#   01, 03, 04, 05 - рендеры раскрытой (чужие модели - только как картинки: крыло, седло, нос, хвост).
# Размеры: длина 4,1 м (прежняя модель игры); сечение 0,41 × 0,45 м - с чертежей 02/06.
# Форма: корпус - «короб» со скруглёнными углами, нос - оживало, опущенное к низу, с нижней скулой; в середине спины - выемка под крылья,
#   над ней седло (плоская плита с узлами подвески) на передней опоре и оси крыльев; за седлом корпус понижается к хвостовому конусу;
#   шесть рулей через 60° (пара горизонтальных, пары под ±60°), на тележке раскрыты (07) - не складываются.
# Оси: метры, нос +Y (glTF −Z), верх +Z (сторона узлов подвески), начало - на оси корпуса посередине длины. a - расстояние от носа.
# Подвижные части (в файле - транспортное положение, как на пилоне F/A-18; оси и углы - ПАСПОРТ):
#   wing_r / wing_l - консоли крыла: в походе лежат в выемке под седлом назад одна над другой (r - нижняя), раскрываются поворотом
#     вокруг общей вертикальной оси на 78° до стреловидности 8° (01, 03, 04);
#   fin1…fin6 - рули: неподвижны в игре, отдельные узлы с осями по корню (на будущее).
#   blender_q.sh --python build.py
import os, math
import bpy, bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else '/Users/mark./Downloads/Воздушное превосходство/Модели/Свои/AGM-154 JSOW'
for _f in ('jswkit.py', 'jswhelp.py'):
    exec(compile(open(os.path.join(HERE, _f), encoding='utf-8').read(), os.path.join(HERE, _f), 'exec'))
L = 4.10
def YA(a): return L / 2 - a
S06 = 0.002268
SAD = dict(a0=1.42, a1=2.95, a_full=1.56, a_taper=2.55, hw=0.14, zb=0.186, zt=0.228, zt_end=0.193)   # 06: зад седла опускается, концы сложенных консолей открыты     # седло: плита над выемкой
REC = dict(a0=1.36, a1=1.50, z=0.125, a2=2.98)                                           # выемка: спуск 1,36…1,50, дно 0,125, до 2,98
LUGS = [1.80, 2.56]                                                                      # узлы подвески на седле (07: 30 дюймов)
WING = dict(a_piv=1.78, zr=0.141, zl=0.168, span=1.33, c_root=0.27, c_tip=0.24, sweep=8.0, s_rake=1.24, notch_s=0.35, notch=0.03)
FIN = dict(a_le0=3.665, a_te0=3.945, a_le1=3.745, a_te1=4.025, r0=0.05, r1=0.298, zc=-0.058)
FIN_ROLL = [0.0, 60.0, 120.0, 180.0, 240.0, 300.0]                                       # fin1 - правый горизонтальный, далее против часовой (вид сзади)
PIV = {}
FINAX = {}                                                                               # рули: (ось-точка, направление по размаху)


def scene():
    sc = bpy.data.scenes.get('JSOW') or bpy.data.scenes.new('JSOW')
    if bpy.context.window: bpy.context.window.scene = sc
    col = bpy.data.collections.get('JSOW') or bpy.data.collections.new('JSOW')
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


# замеры: 06 - верх и низ (нос, хвост), 02 - полуширина (свой масштаб по длине)
TZT = [(0.0, -0.035), (0.0975, 0.044), (0.211, 0.094), (0.324, 0.139), (0.438, 0.169), (0.551, 0.185), (0.665, 0.196), (0.778, 0.2075), (1.005, 0.219),
       (1.163, 0.228), (REC['a0'], 0.228), (REC['a0'] + 0.05, 0.215), (REC['a1'] - 0.04, 0.138), (REC['a1'], REC['z']), (REC['a2'], REC['z']), (3.17, 0.092),
       (3.613, 0.058), (3.658, 0.049), (3.749, 0.037), (3.84, 0.019), (3.93, -0.001), (4.021, -0.019), (4.066, -0.026), (4.10, -0.040)]
TZB = [(0.0, -0.035), (0.0975, -0.076), (0.211, -0.121), (0.324, -0.167), (0.438, -0.194), (0.551, -0.210), (0.665, -0.214), (0.778, -0.218), (1.005, -0.221),
       (1.163, -0.226), (2.75, -0.226), (2.887, -0.223), (3.069, -0.210), (3.25, -0.198), (3.431, -0.183), (3.613, -0.169), (3.658, -0.167), (3.749, -0.155),
       (3.84, -0.139), (3.93, -0.117), (4.021, -0.099), (4.066, -0.092), (4.10, -0.078)]
TW = [(0.0, 0.0), (0.006, 0.014), (0.03, 0.030), (0.109, 0.060), (0.219, 0.092), (0.328, 0.126), (0.437, 0.152), (0.547, 0.168), (0.656, 0.186), (0.766, 0.198),
      (1.0, 0.205), (2.73, 0.205), (2.84, 0.192), (2.95, 0.180), (3.17, 0.163), (3.39, 0.138), (3.613, 0.115), (3.658, 0.108), (3.749, 0.096), (3.84, 0.079),
      (3.93, 0.058), (4.021, 0.040), (4.066, 0.032), (4.10, 0.018)]
RC = 0.07                                                                                # радиус скругления углов короба (01, 07)


def params(a):
    """сечение - выпуклая оболочка четырёх окружностей: нижние (±xb, zb + rb) радиус rb, верхние (±xt, zt − rt) радиус rt.
    Нос: верх скруглён сильнее, нижние углы острее (скула, 06); хвост с 3,45 м - к круглому конусу"""
    W, zt, zb = interp(TW, a), interp(TZT, a), interp(TZB, a)
    H = zt - zb; lim = max(1e-4, min(W, H / 2) * 0.98)
    if a < 1.0:
        s = smoothstep(a / 1.0); rt = lim * (1 - s) * 0.9 + RC * s; rb = 0.035 * (1 - s) + RC * s
    elif a > 3.45:
        s = smoothstep((a - 3.45) / 0.30); rt = RC * (1 - s) + lim * s; rb = RC * (1 - s) + lim * s
    else:
        rt = rb = RC
    rb = min(rb, W, H / 2); rt = min(rt, W, H / 2); xb = max(0.0, W - rb); xt = max(0.0, W - rt)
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
    r = ring(a, 144); best = 0.0
    for p, q in zip(r, r[1:] + r[:1]):
        if (p.z - z) * (q.z - z) <= 0 and abs(q.z - p.z) > 1e-9:
            x = p.x + (q.x - p.x) * (z - p.z) / (q.z - p.z); best = max(best, x)
    return best


def surf_top(a, x=0.0):
    r = ring(a, 144); best = -9.0
    for p, q in zip(r, r[1:] + r[:1]):
        if (p.x - x) * (q.x - x) <= 0 and abs(q.x - p.x) > 1e-9:
            best = max(best, p.z + (q.z - p.z) * (x - p.x) / (q.x - p.x))
    return best


def rotated(b, piv, axis, deg):
    M = Matrix.Translation(Vector(piv)) @ Matrix.Rotation(math.radians(deg), 4, Vector(axis)) @ Matrix.Translation(-Vector(piv))
    for v in b.bm.verts: v.co = M @ v.co


NOSE_ST = [0.003, 0.010, 0.022, 0.040, 0.065, 0.0975, 0.14, 0.18, 0.211, 0.26, 0.324, 0.38, 0.438, 0.50, 0.551, 0.61, 0.665, 0.72, 0.778, 0.86, 0.93, 1.005]
MID_ST = [1.08, 1.163, 1.25, REC['a0'], REC['a0'] + 0.025, REC['a0'] + 0.05, 1.40, 1.43, 1.46, REC['a1'] - 0.02, REC['a1'], 1.70, 2.0, 2.3, 2.6, 2.75, 2.887, REC['a2'],
          3.069, 3.17, 3.25, 3.34, 3.431, 3.52, 3.613, 3.658, 3.70, 3.749, 3.80, 3.84, 3.885, 3.93, 3.975, 4.021, 4.045, 4.066, 4.085]
STATIONS = sorted(set(round(x, 4) for x in NOSE_ST + MID_ST))
END_A = 4.10


def body():
    b = B('body')
    b.loft([ring(a) for a in STATIONS], M_BODY, cap0=True, cap1=False)
    rr = ring(STATIONS[-1]); o = sum(rr, Vector()) / len(rr)
    rows = [rr]
    for k, (da, s_) in enumerate(((0.008, 0.80), (0.013, 0.50), (0.015, 0.0))):              # тупой торец конуса - скруглённая шапка
        rows.append([o + (p - o) * s_ + Vector((0, -da, 0)) for p in rr])
    b.loft(rows, M_BODY, cap0=False, cap1=True)
    return mk(b)


def saddle():
    """седло: плита над выемкой (скруглённый перёд, острый зад), передняя опора-киль до оси крыльев, ось крыльев, узлы подвески - в lugs()"""
    b = B('body_saddle'); S_ = SAD
    def hw(a):
        if a < S_['a_full']: t = (a - S_['a0']) / (S_['a_full'] - S_['a0']); return S_['hw'] * math.sqrt(max(0.0, 1 - (1 - t) ** 2))
        if a > S_['a_taper']: return max(0.004, S_['hw'] * (S_['a1'] - a) / (S_['a1'] - S_['a_taper']))
        return S_['hw']
    As = [S_['a0'] + 0.002] + [S_['a0'] + (S_['a_full'] - S_['a0']) * (k / 6) ** 1.6 for k in range(1, 7)] + [1.80, 2.10, 2.35, S_['a_taper'], 2.70, 2.82, 2.90, S_['a1'] - 0.004]
    def ztop(a): return S_['zt'] + (S_['zt_end'] - S_['zt']) * smoothstep((a - S_['a_taper']) / (S_['a1'] - S_['a_taper']))
    ch = 0.012                                                                            # фаска по верхней кромке
    secs = []
    for a in As:
        w = hw(a); c = min(ch, w * 0.4); zt = ztop(a)
        secs.append([V(-w, YA(a), S_['zb']), V(w, YA(a), S_['zb']), V(w, YA(a), zt - c), V(w - c, YA(a), zt), V(-w + c, YA(a), zt), V(-w, YA(a), zt - c)])
    b.loft(secs, M_BODY, cap0=True, cap1=True)
    # опора-киль под передней частью седла (от дна выемки до плиты), с плавным входом спереди
    k0, k1 = REC['a1'] - 0.06, WING['a_piv'] - 0.16
    ks = []
    for a in (k0, k0 + 0.04, (k0 + k1) / 2, k1):
        zf = max(REC['z'], surf_top(a, 0.0)) - 0.02
        ks.append([V(-0.05, YA(a), zf), V(0.05, YA(a), zf), V(0.05, YA(a), S_['zb'] + 0.002), V(-0.05, YA(a), S_['zb'] + 0.002)])
    b.loft(ks, M_BODY, cap0=True, cap1=True)
    # ось крыльев: вертикальный палец от дна выемки до плиты
    yp = YA(WING['a_piv'])
    b.cyl(V(0, yp, REC['z'] - 0.01), V(0, yp, S_['zb'] + 0.004), 0.016, 0.016, M_STEEL, n=16)
    # треугольный лючок у заднего конца седла (01)
    a = 2.30; w = hw(a) * 0.45; zt = S_['zt']
    b.loft([[V(-w, YA(a), zt - 0.0005), V(w, YA(a), zt - 0.0005), V(0, YA(a + 0.08), zt - 0.0005)],
            [V(-w * 0.9, YA(a + 0.005), zt + 0.0015), V(w * 0.9, YA(a + 0.005), zt + 0.0015), V(0, YA(a + 0.075), zt + 0.0015)]], M_DARK)
    return mk(b)


# ---------------- крыло ----------------
def lens(c, th):
    prof = [(0.0, 0.0), (0.015, 0.33), (0.06, 0.62), (0.15, 0.86), (0.30, 1.0), (0.50, 0.94), (0.70, 0.72), (0.88, 0.40), (1.0, 0.06)]
    up = [(x * c, z * th / 2) for x, z in prof]; lo = [(x * c, -z * th / 2) for x, z in prof[1:-1]][::-1]
    return up + lo


def wing_le(s): return WING['a_piv'] - WING['c_root'] / 2 + math.tan(math.radians(WING['sweep'])) * s


def wing_c(s):
    Wd = WING; c = Wd['c_root'] + (Wd['c_tip'] - Wd['c_root']) * min(s, Wd['s_rake']) / Wd['s_rake']
    if s < Wd['notch_s']: c += Wd['notch']                                                 # ступенька задней кромки у корня (01)
    if s > Wd['s_rake']: c *= 1 - 0.68 * (s - Wd['s_rake']) / (Wd['span'] - Wd['s_rake'])  # скошенная законцовка: задняя кромка уходит вперёд
    return c


def wing(side):
    """консоль: почти прямая (стреловидность 8°), ступенька задней кромки у корня, скошенная законцовка (01, 03, 04).
    Строится раскрытой, затем убирается назад под седло (r - ниже, l - выше): поворот вокруг вертикали через общую ось"""
    Wd = WING; nm = 'wing_r' if side > 0 else 'wing_l'; b = B(nm)
    zc = Wd['zr'] if side > 0 else Wd['zl']
    S = [0.0, 0.10, 0.20, Wd['notch_s'] - 0.012, Wd['notch_s'] + 0.012, 0.50, 0.70, 0.90, 1.10, Wd['s_rake'], 1.28, 1.31, Wd['span']]
    secs = []
    for s in S:
        c = wing_c(s); th = min(0.019, c * 0.072) * (0.45 if s >= Wd['span'] - 1e-6 else 1.0)
        secs.append([V(side * s, YA(wing_le(s) + x), zc + z) for x, z in lens(c, th)])
    b.loft(secs, M_LID, cap0=True, cap1=True)
    yp = YA(Wd['a_piv'])
    b.cyl(V(0, yp, zc - 0.0115), V(0, yp, zc + 0.0115), 0.03, 0.03, M_STEEL, n=16)        # втулка на оси
    return mk(b, pivot=(0, yp, zc))


def fold_open(side):
    """угол раскрытия: средняя линия консоли ложится вдоль корпуса назад"""
    s1 = WING['s_rake']; m0 = wing_le(0.0) + wing_c(0.4) / 2; m1 = wing_le(s1) + wing_c(s1) / 2
    sweep = math.degrees(math.atan2(m1 - m0, s1))
    return side * (90.0 - sweep)


# ---------------- рули ----------------
def fin(k):
    """руль: трапеция со стреловидными кромками (06, 07), тонкий чечевичный профиль; корень утоплен в конус. Плоскость руля проходит через ось хвоста"""
    F = FIN; nm = f'fin{k + 1}'; b = B(nm); ph = math.radians(FIN_ROLL[k])
    d = Vector((math.cos(ph), 0, math.sin(ph))); n = Vector((-math.sin(ph), 0, math.cos(ph)))       # d - по размаху, n - нормаль к плоскости
    oc = Vector((0, 0, F['zc']))
    secs = []
    for t in (0.0, 0.25, 0.55, 0.85, 0.97, 1.0):
        r = F['r0'] + (F['r1'] - F['r0']) * t; ale = F['a_le0'] + (F['a_le1'] - F['a_le0']) * t; ate = F['a_te0'] + (F['a_te1'] - F['a_te0']) * t
        c = ate - ale; th = c * (0.055 - 0.015 * t) * (0.45 if t >= 1.0 else 1.0)
        o = oc + d * r
        secs.append([Vector((o.x, YA(ale + x), o.z)) + n * z for x, z in lens(c, th)])
    b.loft(secs, M_LID, cap0=True, cap1=True)
    piv = oc + d * 0.075; piv = Vector((piv.x, YA((F['a_le0'] + F['a_te0']) / 2), piv.z))
    FINAX[nm] = (tuple(piv), tuple(d))
    return mk(b, pivot=tuple(piv))


# ---------------- узлы подвески ----------------
def lugs():
    b = B('body_lugs'); zt = SAD['zt']
    for a in LUGS:                                                                         # ниша с накладкой, основание и П-хомут (07, 01)
        cbox(b, (-0.075, YA(a) - 0.055, zt - 0.004), (0.075, YA(a) + 0.055, zt + 0.003), M_STEEL, 0.003)
        cbox(b, (-0.05, YA(a) - 0.035, zt + 0.002), (0.05, YA(a) + 0.035, zt + 0.010), M_DARK, 0.003)
        for s in (-1, 1): b.box((s * 0.028, YA(a), zt + 0.028), (0.012, 0.034, 0.040), M_STEEL)
        b.cyl(V(-0.036, YA(a), zt + 0.044), V(0.036, YA(a), zt + 0.044), 0.008, 0.008, M_STEEL, n=8)
    return mk(b)


BODY = body(); SADO = saddle(); WR = wing(1); WL = wing(-1)
OPEN = {'wing_r': fold_open(1), 'wing_l': fold_open(-1)}
for _o in (WR, WL): _o.data.transform(Matrix.Rotation(math.radians(-OPEN[_o.name]), 4, 'Z'))      # убрать консоли под седло назад: начало объекта - на оси
FINS = [fin(k) for k in range(6)]; LUGO = lugs()
bpy.context.view_layer.update()
BASE = {o.name: o.matrix_world.copy() for o in COL.objects}
MOVE = {'wing_r': dict(axis=(0, 0, 1), open=OPEN['wing_r']), 'wing_l': dict(axis=(0, 0, 1), open=OPEN['wing_l'])}


def pose(wings=0.0):
    """доля раскрытия крыльев 0…1 (рули не складываются)"""
    for o in COL.objects:
        if o.name in BASE: o.matrix_world = BASE[o.name].copy()
    for n, W in MOVE.items():
        o = bpy.data.objects[n]; p = BASE[n].translation.copy()
        o.matrix_world = Matrix.Translation(p) @ Matrix.Rotation(math.radians(W['open'] * wings), 4, Vector(W['axis'])) @ Matrix.Translation(-p) @ BASE[n]
    bpy.context.view_layer.update()


TRIS = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in COL.objects if o.type == 'MESH'}
pose()
print('JSOW build: треугольников', sum(TRIS.values()), TRIS, 'раскрытие', {k: round(v['open'], 1) for k, v in MOVE.items()}, flush=True)
