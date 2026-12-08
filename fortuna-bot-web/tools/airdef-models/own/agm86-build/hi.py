# hi.py — детальная копия AGM-86 для запекания (приём high → low, как у своей Storm Shadow): утопленные стыки отсеков (06 сбоку: 0,30; 0,79; 1,74; 2,13; 3,95; 4,55; 5,48; 5,92 м),
#   продольные швы бортов, ряды заклёпок по стыкам, лючки с винтами, створка отсека крыльев снизу (06 снизу), винты узлов подвески, заклёпки киля и стабилизаторов, болты кольца сопла.
#   Исполняется после build.py; коллекция A86_HI, объекты <имя>__hi (дети своих). Высота деталей над поверхностью ≤ 4 мм (кейдж 12 мм охватывает всё).
import math
HI_COL = bpy.data.collections.get('A86_HI') or bpy.data.collections.new('A86_HI')
if HI_COL.name not in sc.collection.children: sc.collection.children.link(HI_COL)
for _o in list(HI_COL.objects): bpy.data.objects.remove(_o, do_unlink=True)
HB = {}
def hb(low):
    if low not in HB: HB[low] = B(low + '__hi')
    return HB[low]
exec(compile(open(os.path.join(HERE, 'hikit.py'), encoding='utf-8').read(), os.path.join(HERE, 'hikit.py'), 'exec'))
JOINTS = [RADOME_A, 0.79, 1.74, 2.13, 3.95, 4.55, 5.48, 5.92]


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
    for a in JOINTS: groove(b, a, M_MSL if a <= RADOME_A + 1e-6 else M_BODY)
    for k in range(28):                                                                     # винты обтекателя головки
        th = -math.pi / 2 + 2 * math.pi * (k + 0.5) / 28; p, n = onsurf(RADOME_A + 0.03, th); hexbolt(b, p + n * 0.0006, n, s=0.007, h=0.0012, washer=False, mat=M_BODY)
    for a in (0.79, 4.55, 5.48):                                                            # ряды заклёпок по стыкам отсеков
        for k in range(64):
            th = -math.pi / 2 + 2 * math.pi * (k + 0.5) / 64; p, n = onsurf(a + 0.022, th); rivet(b, p + n * 0.0004, n, r=0.0045, mat=M_BODY)
    for sd in (1, -1):
        seam(b, 0.79, 4.55, 0.07, sd); seam(b, 0.79, 3.95, -0.19, sd)                         # продольные швы бортов (06 сбоку)
        for a0, a1, z0, z1 in ((1.95, 2.30, -0.05, 0.12), (4.02, 4.38, -0.13, 0.04), (5.55, 5.80, -0.06, 0.10)):   # лючки на бортах
            x = sd * side_x((a0 + a1) / 2, (z0 + z1) / 2); n = Vector((sd, 0, 0))
            u, v = Vector((0, 1, 0)), Vector((0, 0, 1)); o = Vector((x, 0, 0))
            slab(b, o, u, v, n, rect(YA(a1), z0, YA(a0), z1), t=0.0012, base=-0.03, ch=0.0006)
            for yy in (YA(a1) + 0.015, YA(a0) - 0.015):
                for zz in (z0 + 0.015, z1 - 0.015): hexbolt(b, Vector((x + sd * side_x((a0 + a1) / 2, zz) * 0 + sd * 0.0012, yy, zz)), n, s=0.006, h=0.0012, washer=False, mat=M_BODY)
    # створка отсека крыльев снизу (06 снизу: светлая трапеция 2,65…4,51 м, спереди шире) и винты по краю
    o = Vector((0, 0, -0.289)); u, v, n = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, -1))
    poly = [(-0.155, YA(2.66)), (0.155, YA(2.66)), (0.075, YA(4.50)), (-0.075, YA(4.50))]
    slab(b, o, u, v, n, poly, t=0.0012, base=-0.03, ch=0.0006)
    for k in range(14):
        t = k / 13; a = 2.70 + (4.46 - 2.70) * t; w = 0.145 - 0.075 * t
        for sx in (-1, 1): hexbolt(b, Vector((sx * w, YA(a), -0.289 - 0.0012 + 0.0 * a)), n, s=0.006, h=0.0012, washer=False, mat=M_BODY)
    # кольцо сопла: болты
    oc = nozzle_c()
    for k in range(16):
        ang = 2 * math.pi * k / 16; hexbolt(b, oc + Vector((0.103 * math.cos(ang), -0.0325, 0.103 * math.sin(ang))), Vector((0, -1, 0)), s=0.006, h=0.0015, washer=False, mat=M_MEMB)


def lugs_hi():
    b = hb('body_lugs'); zt = 0.289 + 0.010
    for a in LUGS:
        for dx in (-0.035, 0.035):
            for dy in (-0.036, 0.036): hexbolt(b, Vector((dx, YA(a) + dy, zt)), Vector((0, 0, 1)), s=0.008, h=0.002, washer=False, mat=M_STEEL)


def wing_hi():
    """заклёпки нервюр сверху: в транспортном положении (поворот консоли учтён - берём вершины верха из самой сетки)"""
    for nm in ('wing_r', 'wing_l'):
        b = hb(nm); o = bpy.data.objects[nm]; M = o.matrix_world; side = 1 if nm == 'wing_r' else -1
        zc0 = WING['zr'] if side > 0 else WING['zl']; dih = math.tan(math.radians(WING['dih']))
        R = Matrix.Translation(o.location) @ Matrix.Rotation(math.radians(-OPEN[nm]), 4, 'Z') @ Matrix.Translation(-o.location)
        for s in [0.42 + 0.18 * k for k in range(8)]:
            le = WING['le0'] + WING['le_k'] * s; te = WING['te0'] + WING['te_k'] * s; c = te - le; th = c * (0.075 - 0.018 * s / WING['span'])
            for f in (0.18, 0.62):
                p = Vector((side * s, YA(le + c * f), zc0 + s * dih + th / 2 * (0.95 if f < 0.5 else 0.80) + 0.0003))
                rivet(b, R @ p, R.to_3x3() @ Vector((0, 0, 1)), r=0.0028, mat=M_LID)


def build_hi():
    body_hi(); lugs_hi(); wing_hi()
    pose(); bpy.context.view_layer.update(); out = {}
    for low, b in HB.items():
        lo = bpy.data.objects.get(low); o = b.finish(HI_COL, sharp=40)
        if lo is not None: o.parent = lo; o.matrix_parent_inverse = lo.matrix_world.inverted()
        out[low] = o
    return out


HI = build_hi()
print('A86 hi: объектов', len(HI), 'треугольников', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in HI.values()), flush=True)
