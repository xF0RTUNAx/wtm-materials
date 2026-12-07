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
    h.revolve(b, Vector((0, 0, 2.74)), (0, 0, 1), [(0.0, 0.20), (0.03, 0.20), (0.035, 0.15), (0.13, 0.14), (0.15, 0.125)], G_METAL, 28, cap1=G_METAL)   # неподвижный стакан колонки от площадки редуктора до автомата перекоса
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
        bb = eb[sx]; c = Vector((sx * g.NAC_X, 1.06, 2.26))
        # rev 3a (Mark 2026-12-07: «что это за чёрный ободок?»): тёмное кольцо r 0,31 было шире торца гондолы (0,30 x 0,26) и торчало хомутом.
        # Теперь «грибок» ПЗУ r 0,25 вынесен вперёд на 4-7 см, между ним и торцом - кольцевая щель входа с тёмной сеткой и рёбрами
        h.revolve(bb, c, (0, 1, 0), [(0.04, 0.20), (0.05, 0.235), (0.07, 0.25), (0.13, 0.25), (0.20, 0.23), (0.27, 0.18), (0.32, 0.11), (0.35, 0.05), (0.36, 0.0)], G_SKIN, 40, cap0=G_SKIN)
        h.revolve(bb, c + Vector((0, 0.003, 0)), (0, 1, 0), [(0, 0.252), (0, 0.15)], G_DARK, 40)
        h.revolve(bb, c, (0, 1, 0), [(0.0, 0.255), (0.012, 0.262), (0.02, 0.262), (0.026, 0.255)], G_METAL, 40)
        for k in range(16):
            ph = 2 * math.pi * k / 16; d = Vector((math.cos(ph), 0, math.sin(ph)))
            h.box(bb, c + Vector((0, 0.035, 0)) + d * 0.22, 0.005, 0.035, 0.005, G_METAL, rot=Matrix.Rotation(ph, 3, 'Y'))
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
    """Кабина рядом (rev 3, Mark 2026-12-07: «кабина дёшево»): лётчик слева, штурман-оператор справа. Общая доска с четырьмя МФИ и резервными
    приборами, противобликовый козырёк, ИЛС у лётчика; катапультные кресла К-37-800 (чашка, бронеспинка, заголовник, направляющие, ручки
    катапультирования жёлто-чёрные) с подвесной системой; у обоих ручка циклического шага и рычаг шаг-газ (у штурмана - на среднем пульте),
    педали; средний и боковые пульты с тумблерами, блоки на задней стенке. Цвет кабины - тёмно-серый (hcfg.COCK_RGB), доска - чёрная."""
    FLOOR = 1.26
    tilt = lambda deg: Matrix.Rotation(math.radians(deg), 3, 'X')
    h.rbox(b, Vector((0, 2.76, FLOOR - 0.02)), 0.70, 0.76, 0.02, 0.01, G_COCK)                                               # пол

    def mfd(c, rot, w=0.085, hh=0.105):
        h.rbox(b, c + rot @ Vector((0, -0.014, 0)), w + 0.022, 0.010, hh + 0.022, 0.008, G_DARK, rot=rot)                  # рамка МФИ
        h.box(b, c + rot @ Vector((0, -0.019, 0)), w, 0.0015, hh, G_SCREEN, rot=rot)                                       # экран (утоплен)
        for i in range(5):
            f = (i - 2) / 2.4
            for s_ in (-1, 1): h.box(b, c + rot @ Vector((s_ * (w + 0.012), -0.026, f * hh * 0.9)), 0.005, 0.003, 0.007, G_SEAM, rot=rot)
            h.box(b, c + rot @ Vector((f * w * 0.9, -0.026, -(hh + 0.012))), 0.007, 0.003, 0.005, G_SEAM, rot=rot)

    def gauge(c, rot, r=0.026):
        n = rot @ Vector((0, -1, 0))
        h.revolve(b, c, n, [(0, r + 0.007), (0.010, r + 0.007), (0.012, r + 0.002), (0.006, r)], G_DARK, 16)
        h.revolve(b, c + n * 0.005, n, [(0, r), (0.001, 0.0)], G_SCREEN, 16, cap0=G_SCREEN)

    def console(xc, y0, y1, z, hx=0.055):
        h.rbox(b, Vector((xc, (y0 + y1) / 2, z - 0.12)), hx, (y0 - y1) / 2, 0.12, 0.015, G_COCK)
        h.box(b, Vector((xc, (y0 + y1) / 2, z + 0.002)), hx - 0.006, (y0 - y1) / 2 - 0.006, 0.003, G_SEAM)
        n_ = int((y0 - y1) / 0.07)
        for i in range(n_):
            yy = y1 + (i + 0.5) * (y0 - y1) / n_
            for k in (-1, 0, 1):
                p = Vector((xc + k * hx * 0.55, yy, z + 0.005))
                if (i + k) % 3 == 0: h.revolve(b, p, (0, 0, 1), [(0, 0.010), (0.012, 0.009), (0.014, 0.0)], G_DARK, 8)   # ручка
                else: h.tube(b, p, p + Vector((0, 0.004, 0.020)), 0.0028, G_METAL, 6)                                      # тумблер

    def seat(c, w=0.23, ang=14.0):
        """К-37-800: чашка, бронеспинка, высокий заголовник с блоком парашюта, направляющие, ручки катапультирования."""
        c = Vector(c); R = tilt(ang)
        h.rbox(b, c + Vector((0, 0.24, 0.06)), w, 0.20, 0.05, 0.02, G_COCK)                                                  # чашка
        h.rbox(b, c + Vector((0, 0.25, 0.13)), w - 0.03, 0.19, 0.026, 0.02, G_STRAP)                                         # подушка сиденья
        h.rbox(b, c + R @ Vector((0, 0.06, 0.45)), w + 0.012, 0.045, 0.45, 0.02, G_COCK, rot=R)                               # спинка
        h.rbox(b, c + R @ Vector((0, 0.145, 0.40)), w - 0.035, 0.035, 0.28, 0.025, G_STRAP, rot=R)                            # подушка спинки
        h.rbox(b, c + R @ Vector((0, 0.07, 0.95)), w - 0.02, 0.07, 0.13, 0.03, G_COCK, rot=R)                                 # заголовник (блок парашюта)
        h.rbox(b, c + R @ Vector((0, 0.15, 0.93)), 0.10, 0.03, 0.075, 0.025, G_STRAP, rot=R)                                  # подушка заголовника
        for sx in (1, -1):
            h.rbox(b, c + R @ Vector((sx * (w + 0.02), 0.13, 0.34)), 0.014, 0.085, 0.29, 0.01, G_COCK, rot=R)                 # боковины
            h.rbox(b, c + Vector((sx * (w + 0.02), 0.24, 0.13)), 0.014, 0.20, 0.075, 0.01, G_COCK)
            h.tube(b, c + R @ Vector((sx * 0.15, -0.01, -0.12)), c + R @ Vector((sx * 0.15, -0.01, 1.10)), 0.020, G_METAL, 8)  # направляющие
            h.path_tube(b, [c + Vector((sx * 0.12, 0.43, 0.10)), c + Vector((sx * 0.12, 0.47, 0.03)), c + Vector((sx * 0.06, 0.47, 0.03))], 0.010, G_HANDLE, 6)  # ручки катапультирования
        h.tube(b, c + R @ Vector((0, -0.04, 0.10)), c + R @ Vector((0, -0.04, 0.80)), 0.045, G_DARK, 12)                     # ракетный двигатель кресла

    def harness(c, w=0.23, ang=14.0):
        c = Vector(c); up = Vector((0, -math.sin(math.radians(ang)), math.cos(math.radians(ang)))); fw = Vector((0, math.cos(math.radians(ang)), math.sin(math.radians(ang))))
        R = tilt(ang); hip = c + Vector((0, 0.27, 0.17)); sh = hip + up * 0.50; bk = hip + up * 0.12 + fw * 0.135
        axis = lambda p: hip + up * (p - hip).dot(up)
        nr = lambda p: ((p - axis(p)).normalized() if (p - axis(p)).length > 1e-4 else fw)
        for sx in (1, -1):
            pts = [c + R @ Vector((sx * 0.08, 0.17, 0.70)), sh + Vector((sx * 0.085, 0, 0)) + up * 0.072 - fw * 0.02, sh + Vector((sx * 0.09, 0, 0)) + fw * 0.07 + up * 0.02,
                   hip + up * 0.36 + fw * 0.118 + Vector((sx * 0.08, 0, 0)), bk + Vector((sx * 0.025, 0, 0.03))]
            h.bar(b, pts, 0.044, 0.006, G_BELT, nr)
            h.bar(b, [c + Vector((sx * (w - 0.01), 0.20, 0.17)), hip + up * 0.05 + fw * 0.13 + Vector((sx * 0.13, 0, 0)), bk + Vector((sx * 0.03, 0, -0.02))], 0.05, 0.006, G_BELT, nr)
        h.revolve(b, bk, fw, [(0, 0.042), (0.012, 0.040), (0.016, 0.0)], G_METAL, 16)                                        # замок

    S = {sx: Vector((sx * 0.36, 2.20, FLOOR + 0.04)) for sx in (-1, 1)}                                                     # лётчик слева, штурман справа
    for sx in (-1, 1): seat(S[sx]); harness(S[sx])
    # доска: четыре МФИ (по два на рабочее место), резервные приборы в середине, козырёк во всю ширину
    R = tilt(-18); c = Vector((0, 3.16, 1.93))
    h.rbox(b, c, 0.66, 0.04, 0.19, 0.02, G_SEAM, rot=R); f = c + R @ Vector((0, -0.04, 0))
    for sx in (-1, 1):
        for xx in (0.20, 0.50): mfd(f + R @ Vector((sx * xx, 0, 0.01)), R)
    for zz in (0.10, 0.02, -0.06): gauge(f + R @ Vector((0, 0, zz)), R, 0.024)
    for sx in (-1, 1): gauge(f + R @ Vector((sx * 0.07, 0, 0.12)), R, 0.018); gauge(f + R @ Vector((sx * 0.07, 0, -0.10)), R, 0.018)
    w_, z_, rise = 0.68, 2.14, 0.035
    arc = lambda y, dz: [Vector((x, y, z_ + dz + rise * (1 - (x / w_) ** 2))) for x in [w_ * (2 * k / 16 - 1) for k in range(17)]]
    b.loft([arc(y, 0.0) + list(reversed(arc(y, -0.018))) for y in (3.22, 2.97)], G_DARK, cap0=G_DARK, cap1=G_DARK)           # козырёк
    h.path_tube(b, [p + Vector((0, 0, -0.004)) for p in arc(2.97, 0.0)], 0.012, G_DARK, 8)
    h.rbox(b, Vector((-0.36, 3.02, 2.20)), 0.07, 0.06, 0.03, 0.012, G_DARK)                                                  # ИЛС лётчика: проектор
    C_ = tilt(32); hc_ = Vector((-0.36, 3.04, 2.30))
    h.box(b, hc_, 0.075, 0.002, 0.060, G_GLASS, rot=C_)                                                                     # стекло ИЛС
    for sx in (1, -1): h.bar(b, [Vector((-0.36 + sx * 0.08, 3.00, 2.21)), hc_ + C_ @ Vector((sx * 0.08, 0, 0.062))], 0.008, 0.008, G_DARK, lambda p: Vector((0, -1, 0)))
    h.bar(b, [hc_ + C_ @ Vector((-0.08, 0, 0.064)), hc_ + C_ @ Vector((0.08, 0, 0.064))], 0.008, 0.008, G_DARK, lambda p: Vector((0, -1, 0)))
    console(0.0, 2.98, 2.42, FLOOR + 0.38, 0.085)                                                                            # средний пульт
    for sx in (-1, 1):
        x = sx * 0.36; console(sx * 0.62, 2.62, 1.98, FLOOR + 0.40, 0.055)                                                   # боковые пульты
        h.revolve(b, Vector((x, 2.64, FLOOR + 0.005)), (0, 0, 1), [(0, 0.06), (0.03, 0.05), (0.10, 0.022)], G_DARK, 12)       # чехол ручки
        h.path_tube(b, [Vector((x, 2.64, FLOOR + 0.08)), Vector((x, 2.66, FLOOR + 0.22)), Vector((x, 2.69, FLOOR + 0.27))], 0.014, G_DARK, 8)   # ручка циклического шага
        h.rbox(b, Vector((x, 2.70, FLOOR + 0.32)), 0.022, 0.03, 0.05, 0.018, G_DARK, rot=tilt(-15))
        h.rbox(b, Vector((x, 2.73, FLOOR + 0.31)), 0.006, 0.008, 0.012, 0.004, G_METAL); h.revolve(b, Vector((x, 2.70, FLOOR + 0.37)), (0, 0, 1), [(0, 0.008), (0.006, 0.0)], G_LENS_R, 8)
        xc = x - 0.30                                                                                                         # шаг-газ слева от кресла
        h.tube(b, (xc, 2.08, FLOOR + 0.16), (xc, 2.36, FLOOR + 0.28), 0.016, G_DARK, 8)
        h.rbox(b, Vector((xc, 2.41, FLOOR + 0.30)), 0.024, 0.06, 0.026, 0.015, G_DARK, rot=tilt(26))
        h.revolve(b, Vector((xc, 2.08, FLOOR + 0.16)), (1, 0, 0), [(-0.03, 0.035), (0.03, 0.035)], G_METAL, 10, cap0=G_METAL, cap1=G_METAL)
        for k in (-1, 1):
            h.rbox(b, Vector((x + k * 0.13, 2.98, FLOOR + 0.10)), 0.032, 0.065, 0.012, 0.008, G_METAL, rot=tilt(-50))      # педали
            h.tube(b, (x + k * 0.13, 3.03, FLOOR + 0.02), (x + k * 0.13, 2.99, FLOOR + 0.10), 0.012, G_METAL, 8)
        h.rbox(b, Vector((sx * 0.64, 2.75, FLOOR + 0.52)), 0.012, 0.055, 0.016, 0.008, G_HANDLE)                            # аварийный сброс двери
    h.rbox(b, Vector((0, 1.95, FLOOR + 0.55)), 0.62, 0.04, 0.42, 0.02, G_COCK)                                               # задняя стенка: блоки
    for xx, zz in ((-0.50, 1.70), (-0.15, 1.95), (0.18, 1.62), (0.50, 1.90), (0.0, 2.15)): h.rbox(b, Vector((xx, 2.00, zz)), 0.10, 0.03, 0.07, 0.01, G_SEAM)
    for sx in (-1, 1):
        x = sx * 0.36
        h.crew(b, S[sx], [(x - 0.30, 2.41, FLOOR + 0.32), (x, 2.70, FLOOR + 0.30)], [(x - 0.13, 2.96, FLOOR + 0.11), (x + 0.13, 2.96, FLOOR + 0.11)], back_deg=14)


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
