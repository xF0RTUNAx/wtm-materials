# k52_det.py - детали своего Ка-52: соосные несущие винты (верхний rotor, нижний rotor2, лопасти отдельно), автомат перекоса, пушка 2А42 на подвижной
# установке правого борта, шар ГОЭС под носом, ПВД, ПЗУ двигателей и выхлопы, пилоны с балочными держателями и законцовочные гондолы, детали хвоста,
# кабина рядом (кресла К-37-800, доски, ручки, экипаж). Размеры и места - по замерам референса (_ref/parts.json) и фото 01-13.
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import (G_SKIN, G_METAL, G_DARK, G_GLASS, G_TYRE, G_COCK, G_STRAP, G_SCREEN, G_BELT, G_HANDLE, G_SEAM, G_DUCT, G_LENS_R, G_LENS_G, G_LENS_W)
from modelkit import B
import k52_geo as g

DROOP = 0.06                     # провис концов в полёте; стоянка - отдельной сборкой
R_ROT = 7.25                     # радиус (Ø 14,5 м)
SW_LO, SW_UP = 2.98, 3.92        # кольца автоматов перекоса: нижнего винта и верхнего (между винтами)


def rotors():
    out = []
    up = h.rotor_head('rotor', g.HUB, 3, R_ROT, 0.50, 5.00, 4.0, 0.26, cw=1, droop=DROOP, twist=-9.0, phase=math.radians(0), sw_z=SW_UP, tip='swept', tc=0.12,
                      lag=False, cap='dome', split=True)
    lo = h.rotor_head('rotor2', g.HUB2, 3, R_ROT, 0.50, g.HUB2.z + 0.10, 2.9, 0.26, cw=-1, droop=DROOP, twist=-9.0, phase=math.radians(60), sw_z=SW_LO, tip='swept', tc=0.12,
                      lag=False, cap=None, split=True)
    b = B(); h.tube(b, (0, 0, 2.86), (0, 0, g.HUB.z - 0.08), 0.085, G_METAL, 20)                                                         # верхний вал - внутри нижнего
    h.revolve(b, Vector((0, 0, 5.00)), (0, 0, 1), [(0, 0.09), (0.05, 0.09), (0.09, 0.06), (0.10, 0.0)], G_METAL, 16, cap0=G_METAL)       # колпак вала
    ex = h.outward(b.finish('rotor_x', sharp_deg=35)); r = h.join([up[0], ex], 'rotor'); r['hub'] = list(g.HUB)
    b = B(); h.tube(b, (0, 0, 2.86), (0, 0, g.HUB2.z - 0.08), 0.13, G_METAL, 24)                                                         # нижний (наружный) вал
    for k in range(3):
        ph = math.radians(30 + 120 * k); d = Vector((math.cos(ph), math.sin(ph), 0))
        h.tube(b, Vector((0, 0, SW_LO + 0.04)) + d * 0.30, Vector((0, 0, SW_UP - 0.02)) + d * 0.30, 0.018, G_METAL, 8)                    # тяга к верхнему автомату
        h.path_tube(b, [Vector((0, 0, 3.05)) + d * 0.14, Vector((0, 0, 3.12)) + d * 0.24, Vector((0, 0, 3.20)) + d * 0.15], 0.02, G_METAL, 8)  # шлиц-шарнир
    ex2 = h.outward(b.finish('rotor2_x', sharp_deg=35)); r2 = h.join([lo[0], ex2], 'rotor2'); r2['hub'] = list(g.HUB2)
    out += [r] + up[1:] + [r2] + lo[1:]
    g.PARTS['rotor'] = dict(pivot=g.HUB.copy(), axis=Vector((0, 0, -1)), range=(0.0, 360.0), kind='spin', note='верхний несущий винт: по часовой сверху, ось - вертикаль через центр втулки')
    g.PARTS['rotor2'] = dict(pivot=g.HUB2.copy(), axis=Vector((0, 0, 1)), range=(0.0, 360.0), kind='spin', note='нижний несущий винт: против часовой сверху (навстречу верхнему)')
    for k in range(3):
        for nm in (f'rotor_b{k + 1}', f'rotor2_b{k + 1}'):
            g.PARTS[nm]['eject'] = True; g.PARTS[nm]['note'] += '; при катапультировании отстреливается (отдельный объект)'
    return out


def swash_static(b):
    """Невращающееся кольцо нижнего автомата перекоса (своим объектом swash - наклоняется) и три рулевых привода из обтекателя."""
    c = Vector((0, 0, 2.90)); sb = B()
    h.revolve(sb, c, (0, 0, 1), [(-0.03, 0.40), (0.03, 0.40), (0.035, 0.30), (0.035, 0.15), (-0.03, 0.15), (-0.03, 0.40)], G_METAL, 28)
    sw = h.outward(sb.finish('swash', sharp_deg=35))
    g.PARTS['swash'] = dict(pivot=c.copy(), axis=Vector((1, 0, 0)), range=(-6.0, 6.0), kind='tilt', axis2=Vector((0, 1, 0)), range2=(-6.0, 6.0),
                            note='нижний автомат перекоса (неподвижное кольцо): наклон вокруг x и y (axis2); вращающиеся кольца и тяги - на втулках rotor / rotor2')
    for ph in (90, 210, 330):
        d = Vector((math.cos(math.radians(ph)), math.sin(math.radians(ph)), 0))
        h.tube(b, c + d * 0.36 + Vector((0, 0, -0.03)), c + d * 0.40 + Vector((0, 0, -0.20)), 0.028, G_METAL, 10)
        h.tube(b, c + d * 0.40 + Vector((0, 0, -0.20)), c + d * 0.42 + Vector((0, 0, -0.34)), 0.045, G_METAL, 12)
    return sw


GUN_P = Vector((0.90, 0.30, 1.24))           # ось качания пушки (подвижная установка правого борта)


def gun():
    """Пушка 2А42 на подвижной установке: каретка (turret, малый поворот по азимуту) и качающаяся часть (gun, -37…+3,5°); короб и лоток патронов."""
    out = []; P = GUN_P
    b = B()
    h.rbox(b, P + Vector((0.02, -0.25, 0.10)), 0.10, 0.42, 0.06, 0.02, G_METAL)
    for sy in (1, -1): h.rbox(b, P + Vector((0.02, -0.25 + sy * 0.30, 0.0)), 0.07, 0.04, 0.08, 0.015, G_METAL)
    out.append(h.outward(b.finish('turret', sharp_deg=35)))
    b = B()
    h.rbox(b, P + Vector((0, -0.20, 0)), 0.10, 0.42, 0.11, 0.025, G_DARK)
    h.rbox(b, P + Vector((0, -0.25, -0.13)), 0.07, 0.30, 0.04, 0.015, G_DARK)
    h.tube(b, P + Vector((-0.11, 0, 0)), P + Vector((0.11, 0, 0)), 0.035, G_METAL, 10)
    h.revolve(b, P + Vector((0, 0.22, 0.02)), (0, 1, 0), [(0, 0.065), (0.12, 0.065), (0.14, 0.05), (0.90, 0.042), (0.92, 0.0)], G_DARK, 18, cap0=G_DARK)
    h.revolve(b, P + Vector((0, 1.10, 0.02)), (0, 1, 0), [(0, 0.035), (0.08, 0.055), (0.18, 0.055), (0.19, 0.03), (0.20, 0.0)], G_DARK, 16, cap0=G_DARK)
    for k in range(4): h.box(b, P + Vector((0, 1.16 + k * 0.03, 0.06)), 0.03, 0.008, 0.012, G_METAL)
    h.tube(b, P + Vector((0, 0.15, 0.12)), P + Vector((0, 0.90, 0.10)), 0.016, G_METAL, 8)
    out.append(h.outward(b.finish('gun', sharp_deg=35)))
    b = B()
    h.rbox(b, Vector((0.86, 0.25, 1.47)), 0.13, 0.55, 0.05, 0.03, G_SKIN)
    h.rbox(b, Vector((0.80, 0.00, 1.20)), 0.10, 0.25, 0.16, 0.03, G_SKIN)
    h.path_tube(b, [Vector((0.82, -0.20, 1.24)), Vector((0.88, -0.13, 1.30)), P + Vector((0, -0.30, 0.10))], 0.035, G_METAL, 8)
    out.append(h.outward(b.finish('gun_mount', sharp_deg=35)))
    g.PARTS['turret'] = dict(pivot=P.copy(), axis=Vector((0, 0, 1)), range=(-2.5, 9.0), note='каретка 2А42: поворот по азимуту (плюс - ствол влево, к оси), реальный ход малый')
    g.PARTS['gun'] = dict(pivot=P.copy(), axis=Vector((1, 0, 0)), range=(-37.0, 3.5), parent='turret', note='качающаяся часть 2А42: ось поперёк; плюс - ствол вверх')
    return out


def sight():
    """Шар ГОЭС под носом: шейка в корпусе, шар (sight) поворачивается по азимуту, окна - тёмное стекло."""
    C = Vector((0, 4.20, 0.95)); b = B()
    h.revolve(b, C + Vector((0, 0, 0.18)), (0, 0, 1), [(0, 0.22), (0.10, 0.22), (0.22, 0.25), (0.26, 0.0)], G_SKIN, 28, cap0=G_SKIN)
    neck = h.outward(b.finish('sneck', sharp_deg=35))
    b = B(); h.revolve(b, C, (0, 0, 1), [(-0.30, 0.0), (-0.28, 0.11), (-0.20, 0.22), (-0.10, 0.28), (0.0, 0.30), (0.10, 0.28), (0.20, 0.22), (0.24, 0.17)], G_SKIN, 32, cap1=G_SKIN)
    for k, (dx, dz, r) in enumerate(((-0.09, 0.02, 0.085), (0.09, 0.02, 0.085), (0.0, -0.11, 0.06))):
        h.revolve(b, C + Vector((dx, 0.285, dz)), (0, 1, 0), [(0, r), (0.02, r), (0.025, 0.0)], G_GLASS if k < 2 else G_LENS_W, 20, cap0=G_GLASS if k < 2 else G_LENS_W)
    sb = h.outward(b.finish('sight', sharp_deg=35))
    g.PARTS['sight'] = dict(pivot=C.copy(), axis=Vector((0, 0, 1)), range=(-110.0, 110.0), kind='sight', note='шар ГОЭС: поворот по азимуту вокруг вертикали (плюс - влево)')
    return neck, sb


def pitot(b):
    p0 = Vector((0.26, 4.70, 1.20)); p1 = Vector((0.26, 6.05, 1.18))
    h.tube(b, p0 + Vector((-0.04, -0.1, 0.03)), p0 + Vector((0, 0.35, 0)), 0.03, G_SKIN, 10); h.tube(b, p0 + Vector((0, 0.35, 0)), p1, 0.016, G_METAL, 10, r1=0.010)
    c = Vector((0.26, 5.75, 1.18)); h.box(b, c + Vector((0, 0.03, 0.06)), 0.003, 0.04, 0.05, G_METAL); h.box(b, c + Vector((0.06, 0.03, 0)), 0.05, 0.04, 0.003, G_METAL)
    for sx in (1, -1): h.path_tube(b, [Vector((sx * 0.74, 3.60, 2.02)), Vector((sx * 0.80, 3.72, 2.02)), Vector((sx * 0.80, 3.95, 2.02))], 0.012, G_METAL, 8)


def engines(b, eb):
    """ПЗУ - «грибки» перед гондолами (кольцевой вход с сеткой), выхлопные патрубки вбок-вниз-назад; жалюзи и лючки (eb[борт] - зона двигателя)."""
    for sx in (1, -1):
        bb = eb[sx]; c = Vector((sx * g.NAC_X, 1.06, 2.24))
        h.revolve(bb, c, (0, 1, 0), [(-0.08, 0.27), (0.0, 0.28), (0.08, 0.28), (0.16, 0.26), (0.24, 0.20), (0.30, 0.12), (0.33, 0.05), (0.34, 0.0)], G_SKIN, 36, cap0=G_SKIN)
        h.revolve(bb, c + Vector((0, -0.10, 0)), (0, 1, 0), [(0, 0.31), (0.10, 0.31)], G_DARK, 36)
        for k in range(16):
            ph = 2 * math.pi * k / 16; d = Vector((math.cos(ph), 0, math.sin(ph)))
            h.box(bb, c + Vector((0, -0.05, 0)) + d * 0.30, 0.006, 0.06, 0.006, G_METAL, rot=Matrix.Rotation(ph, 3, 'Y'))
        o = Vector((sx * 1.06, -1.60, 1.98)); a = Vector((sx * 0.45, -0.75, -0.48)).normalized()
        h.revolve(bb, o - a * 0.25, a, [(-0.02, 0.17), (0.20, 0.18), (0.30, 0.185), (0.33, 0.17), (0.30, 0.155), (0.0, 0.15)], G_DUCT, 28, cap0=G_DUCT)
        h.revolve(bb, o - a * 0.20, a, [(0, 0.13), (0.02, 0.0)], G_DARK, 20, cap0=G_DARK)
        h.revolve(bb, o + a * 0.08, -a, [(0, 0.15), (0.26, 0.14)], G_DARK, 28)
        h.fx_point(f'fx_eng_{"r" if sx > 0 else "l"}', o + a * 0.10)
        for k in range(6): h.box(bb, Vector((sx * 1.30, -0.30 - k * 0.09, 2.26)), 0.006, 0.03, 0.12, G_DARK)
        h.rbox(bb, Vector((sx * 0.92, -0.20, 2.62)), 0.12, 0.25, 0.012, 0.008, G_SEAM)
    for sx in (1, -1):
        h.rbox(b, Vector((sx * 0.30, -1.60, 2.60)), 0.08, 0.20, 0.05, 0.03, G_SKIN)
        h.revolve(b, Vector((sx * 0.30, -1.39, 2.60)), (0, 1, 0), [(0, 0.04), (0.01, 0.0)], G_DARK, 12)


def wings(wb):
    """Пилоны с балочными держателями (3 на крыло) и законцовочные гондолы РЭБ с антенной-штангой (wb[борт] - зона крыла)."""
    for sx in (1, -1):
        b = wb[sx]; sn = 'r' if sx > 0 else 'l'
        for i, (x, hz) in enumerate(((1.94, 0.13), (2.64, 0.13), (3.13, 0.10))):
            bot = Vector((sx * x, 0.17, g.WING['z0'] - 0.07))
            h.rbox(b, bot + Vector((0, 0.0, -hz * 0.7)), 0.05, 0.62, hz * 0.75, 0.03, G_SKIN)
            h.rbox(b, bot + Vector((0, 0.0, -hz * 1.5 - 0.05)), 0.06, 0.70, 0.05, 0.02, G_METAL)
            for sy in (1, -1):
                h.tube(b, bot + Vector((0, sy * 0.38, -hz * 1.5 - 0.08)), bot + Vector((sx * 0.12, sy * 0.38, -hz * 1.5 - 0.15)), 0.011, G_METAL, 6)
                h.tube(b, bot + Vector((0, sy * 0.38, -hz * 1.5 - 0.08)), bot + Vector((-sx * 0.12, sy * 0.38, -hz * 1.5 - 0.15)), 0.011, G_METAL, 6)
            g.STATIONS[f'st{sn}{i}'] = bot + Vector((0, 0.0, -hz * 1.5 - 0.10))
        c = Vector((sx * 3.68, 0.05, 1.68))
        h.revolve(b, c + Vector((0, -0.78, 0)), (0, 1, 0), [(0, 0.0), (0.06, 0.08), (0.18, 0.14), (0.30, 0.15), (1.30, 0.15), (1.42, 0.13), (1.52, 0.08), (1.56, 0.0)], G_SKIN, 28)
        h.revolve(b, c + Vector((0, 0.74, 0)), (0, 1, 0), [(0, 0.075), (0.02, 0.06), (0.03, 0.0)], G_LENS_W, 16, cap0=G_LENS_W)
        h.rbox(b, Vector((sx * 3.60, 0.0, 1.80)), 0.06, 0.40, 0.08, 0.03, G_SKIN)
        h.tube(b, c + Vector((0, -0.30, -0.10)), c + Vector((0, -0.30, 0.52)), 0.018, G_METAL, 8)
        h.revolve(b, c + Vector((0, -0.30, 0.52)), (0, 0, 1), [(0, 0.05), (0.04, 0.05), (0.07, 0.0)], G_SKIN, 12, cap0=G_SKIN)
        h.tube(b, c + Vector((0, -0.30, -0.10)), c + Vector((0, -0.30, -0.36)), 0.018, G_METAL, 8)
        h.revolve(b, Vector((sx * 3.56, 0.32, 1.86)), (0, 1, 0), [(0, 0.03), (0.03, 0.03), (0.045, 0.0)], G_LENS_G if sx > 0 else G_LENS_R, 12)


def gear_fairings(gb):
    """Обтекатели-ниши основных колёс на бортах за крылом (колесо убирается назад, наполовину в обшивке)."""
    for sx in (1, -1):
        b = gb[sx]; xc = sx * 0.76
        rows = [(-1.62, 1.12, 0.86, 0.06, 0.06, 2.0, 2.0, xc), (-1.72, 1.28, 0.68, 0.18, 0.18, 2.2, 2.2, xc), (-1.95, 1.39, 0.60, 0.23, 0.23, 2.4, 2.4, xc),
                (-2.25, 1.39, 0.60, 0.23, 0.23, 2.4, 2.4, xc), (-2.45, 1.31, 0.67, 0.19, 0.19, 2.3, 2.3, xc), (-2.58, 1.20, 0.80, 0.12, 0.12, 2.2, 2.2, xc),
                (-2.66, 1.08, 0.92, 0.04, 0.04, 2.0, 2.0, xc)]          # колесо в убранном положении помещается целиком (ход стойки - k52_gear)
        t = h.Table(rows); rings = []
        for y in h.ys_range(-1.62, -2.66, 0.04):
            r = t(y); rings.append(h.sec_pts(y, r[0], r[1], r[2], r[3], r[4], r[5], 40, r[6]))
        b.loft(rings, G_SKIN, cap0=G_SKIN, cap1=G_SKIN)


def tail(b, bd):
    ants = []
    for (y, hgt) in ((-2.60, 0.20), (-4.20, 0.26)):
        zt = h.Table(g.HULL)(y)[0]
        ants.append(h.wing_obj('ant', [((0, y + 0.08, zt - 0.03), 0.22, 0.08, (0, -1, 0), (1, 0, 0)), ((0, y - 0.02, zt + hgt), 0.10, 0.08, (0, -1, 0), (1, 0, 0))], mat=G_DARK))
    for (y, hgt) in ((-3.40, 0.22), (-5.40, 0.20)):
        zb = h.Table(g.HULL)(y)[1]
        ants.append(h.wing_obj('ant', [((0, y + 0.08, zb + 0.03), 0.20, 0.08, (0, -1, 0), (1, 0, 0)), ((0, y - 0.02, zb - hgt), 0.09, 0.08, (0, -1, 0), (1, 0, 0))], mat=G_DARK))
    for sx in (1, -1):
        zb = h.Table(g.HULL)(-4.30)[1]
        h.revolve(b, Vector((sx * 0.14, -4.30, zb + 0.02)), (0, 0, -1), [(0, 0.13), (0.06, 0.12), (0.11, 0.06), (0.13, 0.0)], G_LENS_W, 20)
        h.rbox(b, Vector((sx * 0.46, -3.70, 1.70)), 0.05, 0.28, 0.10, 0.02, G_METAL)
        for k in range(5): h.revolve(b, Vector((sx * 0.51, -3.70 + (k - 2) * 0.10, 1.70)), (sx, 0, 0), [(0, 0.03), (0.003, 0.03)], G_DARK, 10, cap1=G_DARK)
    h.revolve(b, Vector((0, -8.52, 2.40)), (0, -1, 0), [(0, 0.03), (0.04, 0.03), (0.05, 0.0)], G_LENS_W, 12)
    h.revolve(b, Vector((0, -1.00, 2.58)), (0, 0, 1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)
    h.revolve(bd, Vector((0, -0.30, 0.66)), (0, 0, -1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)
    h.rbox(b, Vector((0, -8.50, 3.30)), 0.05, 0.10, 0.25, 0.03, G_SKIN)
    a0 = h.join(ants[:1], 'ant'); a1 = h.join(ants[1:], 'ant_t')
    return a0, a1


def cockpits(b):
    """Кабина рядом: лётчик слева, штурман справа. Кресла К-37-800, общая приборная доска с козырьком, ручки, шаг-газ, педали, пол над нишей носовой стойки."""
    FLOOR = 1.26
    h.rbox(b, Vector((0, 2.76, FLOOR - 0.02)), 0.70, 0.76, 0.02, 0.01, G_COCK)
    def seat(c, w=0.24):
        c = Vector(c)
        h.rbox(b, c + Vector((0, 0.20, 0.08)), w, 0.20, 0.06, 0.03, G_COCK)
        rot = Matrix.Rotation(math.radians(-14), 3, 'X')
        h.rbox(b, c + Vector((0, 0.0, 0.44)), w, 0.06, 0.38, 0.04, G_COCK, rot=rot)
        h.rbox(b, c + Vector((0, 0.07, 0.60)), w * 0.9, 0.06, 0.22, 0.03, G_STRAP, rot=rot)
        h.rbox(b, c + Vector((0, -0.06, 0.95)), w * 0.75, 0.07, 0.10, 0.03, G_COCK, rot=rot)
        for sx in (1, -1):
            h.tube(b, c + Vector((sx * (w - 0.03), -0.10, 0.05)), c + Vector((sx * (w - 0.03), -0.30, 1.05)), 0.018, G_METAL, 8)
            h.box(b, c + Vector((sx * w * 0.45, 0.10, 0.50)), 0.025, 0.004, 0.24, G_BELT, rot=Matrix.Rotation(math.radians(-25), 3, 'X'))
            h.rbox(b, c + Vector((sx * (w + 0.02), 0.12, 0.30)), 0.012, 0.16, 0.10, 0.008, G_HANDLE)
        h.box(b, c + Vector((0, 0.36, 0.16)), 0.03, 0.004, 0.08, G_BELT)
    for sx in (1, -1): seat((sx * 0.36, 2.20, FLOOR + 0.04), 0.23)
    rot = Matrix.Rotation(math.radians(-16), 3, 'X'); c = Vector((0, 3.18, 1.92))
    h.rbox(b, c, 0.66, 0.05, 0.22, 0.03, G_COCK, rot=rot)
    for i in range(8):
        for j in range(2):
            p = c + rot @ Vector(((i - 3.5) * 0.16, -0.055, (j - 0.5) * 0.20))
            if abs(i - 3.5) < 1.2: h.rbox(b, p, 0.065, 0.006, 0.075, 0.01, G_SCREEN, rot=rot); continue
            h.revolve(b, p, rot @ Vector((0, -1, 0)), [(0, 0.045), (0.008, 0.045), (0.008, 0.037)], G_METAL, 12)
            h.revolve(b, p + rot @ Vector((0, 0.002, 0)), rot @ Vector((0, -1, 0)), [(0, 0.037), (0.004, 0.0)], G_SCREEN, 12, cap0=G_SCREEN)
    h.rbox(b, c + rot @ Vector((0, -0.12, 0.25)), 0.64, 0.13, 0.03, 0.02, G_COCK, rot=rot)
    h.rbox(b, Vector((0, 2.80, FLOOR + 0.22)), 0.10, 0.45, 0.20, 0.03, G_COCK)
    for sx in (1, -1):
        h.tube(b, (sx * 0.36, 2.66, FLOOR + 0.05), (sx * 0.36, 2.74, FLOOR + 0.46), 0.016, G_DARK, 8); h.rbox(b, Vector((sx * 0.36, 2.75, FLOOR + 0.50)), 0.03, 0.03, 0.05, 0.015, G_DARK)
        h.rbox(b, Vector((sx * 0.66, 2.30, FLOOR + 0.30)), 0.05, 0.40, 0.05, 0.02, G_COCK)
        h.tube(b, (sx * 0.62, 2.10, FLOOR + 0.18), (sx * 0.62, 2.40, FLOOR + 0.32), 0.016, G_DARK, 8)
        for dx in (-0.12, 0.12): h.rbox(b, Vector((sx * 0.36 + dx, 3.10, FLOOR + 0.08)), 0.05, 0.10, 0.02, 0.01, G_METAL)
    h.rbox(b, Vector((0.36, 2.98, 2.14)), 0.07, 0.05, 0.06, 0.02, G_DARK)
    for sx in (1, -1):
        hands = [(sx * 0.62, 2.40, FLOOR + 0.34), (sx * 0.36, 2.75, FLOOR + 0.50)]
        if sx > 0: hands.reverse()
        h.crew(b, (sx * 0.36, 2.20, FLOOR + 0.04), hands, [(sx * 0.36 - 0.12, 3.08, FLOOR + 0.10), (sx * 0.36 + 0.12, 3.08, FLOOR + 0.10)], back_deg=14)


def steps(body):
    h.bvh_ready([body]); b = B()
    for sx in (1, -1):
        for (y, z) in ((2.30, 1.10), (2.10, 1.50)):
            p, n = h.ray(Vector((sx * 2.0, y, z)), Vector((-sx, 0, 0)))
            if p is None: continue
            h.rbox(b, p + Vector((sx * 0.04, 0, 0)), 0.04, 0.10, 0.01, 0.005, G_METAL)
        p, n = h.ray(Vector((sx * 2.0, 1.75, 2.30)), Vector((-sx, 0, 0)))
        if p is not None: h.path_tube(b, [p + Vector((0, 0.12, 0)), p + Vector((sx * 0.05, 0.10, 0)), p + Vector((sx * 0.05, -0.10, 0)), p + Vector((0, -0.12, 0))], 0.01, G_METAL, 6)
    return h.outward(b.finish('steps', sharp_deg=35))


def details(body):
    out = rotors() + gun()
    nk, sb = sight(); out += [nk, sb]
    b = B(); out.append(swash_static(b)); pitot(b)
    gb = {1: B(), -1: B()}; gear_fairings(gb); out += [h.outward(gb[sx].finish(f'gfair_{"r" if sx > 0 else "l"}', sharp_deg=35)) for sx in (1, -1)]
    eb = {1: B(), -1: B()}; engines(b, eb); wb = {1: B(), -1: B()}; wings(wb); tb = B(); ant, ant_t = tail(tb, b)
    out.append(h.outward(b.finish('det', sharp_deg=35))); out += [ant, ant_t, h.outward(tb.finish('tail_det', sharp_deg=35))]
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'; out.append(h.outward(eb[sx].finish(f'eng_{sn}_det', sharp_deg=35))); out.append(h.outward(wb[sx].finish(f'wpyl_{sn}', sharp_deg=35)))
    cb = B(); cockpits(cb); out.append(h.outward(cb.finish('cockpit', sharp_deg=35)))
    out.append(steps(body))
    return out
