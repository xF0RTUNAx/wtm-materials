# hi.py — детальная копия JSOW для запекания (приём high → low, как у своей AGM-86): утопленные стыки отсеков, ряды заклёпок, продольные швы бортов,
#   шестигранный лючок и гнездо взрывателя (06), лючки с винтами, винты седла, болты узлов подвески, заклёпки консолей.
#   Исполняется после build.py; коллекция JSW_HI, объекты <имя>__hi (дети своих).
import math
HI_COL = bpy.data.collections.get('JSW_HI') or bpy.data.collections.new('JSW_HI')
if HI_COL.name not in sc.collection.children: sc.collection.children.link(HI_COL)
for _o in list(HI_COL.objects): bpy.data.objects.remove(_o, do_unlink=True)
HB = {}
def hb(low):
    if low not in HB: HB[low] = B(low + '__hi')
    return HB[low]
exec(compile(open(os.path.join(HERE, 'hikit.py'), encoding='utf-8').read(), os.path.join(HERE, 'hikit.py'), 'exec'))
JOINTS = [0.76, 2.66, 3.61]                                                            # стыки отсеков (06: за носом, за выемкой, начало конуса)


def groove(b, a, mat=M_BODY, w=0.0035, k=96):
    """кольцевой стык: две кромки-валика по 1 мм над поверхностью, между ними поверхность - шов читается утопленным"""
    for d in (-w, w):
        b.loft([ring(a + d - 0.0012, k, grow=-0.002), ring(a + d - 0.0012, k, grow=0.0010), ring(a + d + 0.0012, k, grow=0.0010), ring(a + d + 0.0012, k, grow=-0.002)], mat, cap0=False, cap1=False)


def onsurf(a, th, h=0.0):
    n = Vector((math.cos(th), 0, math.sin(th))); return sec_pt(a, th) + n * h, n


def seam(b, a0, a1, z, side, mat=M_BODY):
    """продольный шов на борту на высоте z: два валика 1,2 мм с зазором 7 мм"""
    for dz in (-0.0035, 0.0035):
        pts = [Vector((side * (side_x(a, z + dz) + 0.0003), YA(a), z + dz)) for a in [a0 + (a1 - a0) * k / 24 for k in range(25)]]
        sweep(b, pts, 0.0011, mat, ns=5)


def body_hi():
    b = hb('body')
    for a in JOINTS: groove(b, a, M_BODY)
    for a in (0.76, 2.66, 3.61):                                                            # ряды заклёпок по стыкам отсеков
        for k in range(56):
            th = -math.pi / 2 + 2 * math.pi * (k + 0.5) / 56; p, n = onsurf(a + 0.018, th); rivet(b, p + n * 0.0004, n, r=0.004, mat=M_BODY)
    for sd in (1, -1):
        seam(b, 0.78, 2.64, 0.087, sd); seam(b, 0.78, 2.64, -0.15, sd)                       # продольные швы бортов (06)
        for a in [0.80 + 0.11 * k for k in range(17)]:                                       # заклёпки вдоль верхнего шва
            x = side_x(a, 0.112) + 0.0004; rivet(b, Vector((sd * x, YA(a), 0.112)), Vector((sd, 0, 0)), r=0.0035, mat=M_BODY)
        # шестигранный лючок на борту за седлом (06: x 1445, y 182) и круглое гнездо взрывателя (06: x 965, y 222)
        a, z = 3.03, 0.056; x = sd * side_x(a, z); n = Vector((sd, 0, 0)); o = Vector((x, 0, 0)); u, v = Vector((0, 1, 0)), Vector((0, 0, 1))
        hexp = [(YA(a) + 0.042 * math.cos(math.pi / 3 * k), z + 0.042 * math.sin(math.pi / 3 * k)) for k in range(6)]
        slab(b, o, u, v, n, hexp, t=0.0012, base=-0.03, ch=0.0006)
        a, z = 1.95, -0.035; x = sd * side_x(a, z)
        slab(b, Vector((x, 0, 0)), u, v, n, [(YA(a) + 0.016 * math.cos(math.pi / 6 * k), z + 0.016 * math.sin(math.pi / 6 * k)) for k in range(12)], t=0.0010, base=-0.03, ch=0.0004)
        for a0, a1, z0, z1 in ((1.62, 1.86, -0.16, -0.06), (3.20, 3.42, -0.12, -0.02)):      # прямоугольные лючки с винтами
            x = sd * side_x((a0 + a1) / 2, (z0 + z1) / 2); o = Vector((x, 0, 0))
            slab(b, o, u, v, n, rect(YA(a1), z0, YA(a0), z1), t=0.0012, base=-0.03, ch=0.0006)
            for yy in (YA(a1) + 0.012, YA(a0) - 0.012):
                for zz in (z0 + 0.012, z1 - 0.012): hexbolt(b, Vector((x + sd * 0.0012, yy, zz)), n, s=0.005, h=0.0010, washer=False, mat=M_BODY)
    # заклёпки по низу (06: ряды по краям днища)
    for sd in (1, -1):
        for a in [0.85 + 0.12 * k for k in range(16)]:
            p, n = onsurf(a, -math.pi / 2 + sd * 0.62); rivet(b, p + n * 0.0004, n, r=0.0035, mat=M_BODY)


def saddle_hi():
    b = hb('body_saddle'); zt = SAD['zt']
    for a in [1.62 + 0.10 * k for k in range(9)]:                                              # до начала спуска седла (2,55)                                           # винты по краям плиты седла
        for sd in (-1, 1): hexbolt(b, Vector((sd * (SAD['hw'] - 0.022), YA(a), zt)), Vector((0, 0, 1)), s=0.006, h=0.0012, washer=False, mat=M_BODY)


def lugs_hi():
    b = hb('body_lugs'); zt = SAD['zt'] + 0.003
    for a in LUGS:
        for dx in (-0.062, 0.062):
            for dy in (-0.042, 0.042): hexbolt(b, Vector((dx, YA(a) + dy, zt)), Vector((0, 0, 1)), s=0.007, h=0.0018, washer=False, mat=M_STEEL)


def wing_hi():
    """заклёпки нервюр сверху (в транспортном положении: поворот консоли учтён)"""
    for nm in ('wing_r', 'wing_l'):
        b = hb(nm); o = bpy.data.objects[nm]; side = 1 if nm == 'wing_r' else -1
        zc0 = WING['zr'] if side > 0 else WING['zl']
        R = Matrix.Translation(o.location) @ Matrix.Rotation(math.radians(-OPEN[nm]), 4, 'Z') @ Matrix.Translation(-o.location)
        for s in [0.30 + 0.12 * k for k in range(8)]:
            le = wing_le(s); c = wing_c(s); th = min(0.019, c * 0.072)
            for f in (0.16, 0.62):
                p = Vector((side * s, YA(le + c * f), zc0 + th / 2 * (0.95 if f < 0.5 else 0.80) + 0.0003))
                rivet(b, R @ p, R.to_3x3() @ Vector((0, 0, 1)), r=0.0025, mat=M_LID)


def build_hi():
    body_hi(); saddle_hi(); lugs_hi(); wing_hi()
    pose(); bpy.context.view_layer.update(); out = {}
    for low, b in HB.items():
        lo = bpy.data.objects.get(low); o = b.finish(HI_COL, sharp=40)
        if lo is not None: o.parent = lo; o.matrix_parent_inverse = lo.matrix_world.inverted()
        out[low] = o
    return out


HI = build_hi()
print('JSW hi: объектов', len(HI), 'треугольников', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in HI.values()), flush=True)
