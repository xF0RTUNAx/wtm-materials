# k50_det.py - детали своего Ка-50: соосные несущие винты (верхний rotor, нижний rotor2, лопасти отдельно), автомат перекоса, пушка 2А42 на подвижной
# установке правого борта, окно «Шквала» в носу, ПВД по оси, ПЗУ двигателей и выхлопы, 2 пилона на крыло и законцовочные контейнеры УВ-26, детали хвоста,
# одноместная кабина (кресло К-37-800, доска, ручки, лётчик). Размеры и места - по замерам референса (_ref/parts.json) и фото 01-13.
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import (G_SKIN, G_METAL, G_DARK, G_GLASS, G_TYRE, G_COCK, G_STRAP, G_SCREEN, G_BELT, G_HANDLE, G_SEAM, G_DUCT, G_LENS_R, G_LENS_G, G_LENS_W)
from modelkit import B
import k50_geo as g

DROOP = 0.06                     # провис концов в полёте; стоянка - отдельной сборкой
R_ROT = 7.25                     # радиус (Ø 14,5 м)
SW_LO, SW_UP = 2.86, 3.66        # кольца автоматов перекоса: нижнего винта и верхнего (между винтами)


def rotors():
    out = []
    up = h.rotor_head('rotor', g.HUB, 3, R_ROT, 0.50, 4.74, 3.74, 0.26, cw=1, droop=DROOP, twist=-9.0, phase=math.radians(0), sw_z=SW_UP, tip='swept', tc=0.12,
                      lag=False, cap='dome', split=True)
    lo = h.rotor_head('rotor2', g.HUB2, 3, R_ROT, 0.50, g.HUB2.z + 0.10, 2.78, 0.26, cw=-1, droop=DROOP, twist=-9.0, phase=math.radians(60), sw_z=SW_LO, tip='swept', tc=0.12,
                      lag=False, cap=None, split=True)
    b = B(); h.tube(b, (0, 0, 2.74), (0, 0, g.HUB.z - 0.08), 0.085, G_METAL, 20)                                                         # верхний вал - внутри нижнего
    h.revolve(b, Vector((0, 0, 4.74)), (0, 0, 1), [(0, 0.09), (0.05, 0.09), (0.09, 0.06), (0.10, 0.0)], G_METAL, 16, cap0=G_METAL)       # колпак вала
    ex = h.outward(b.finish('rotor_x', sharp_deg=35)); r = h.join([up[0], ex], 'rotor'); r['hub'] = list(g.HUB)
    b = B(); h.tube(b, (0, 0, 2.74), (0, 0, g.HUB2.z - 0.08), 0.13, G_METAL, 24)                                                         # нижний (наружный) вал
    for k in range(3):
        ph = math.radians(30 + 120 * k); d = Vector((math.cos(ph), math.sin(ph), 0))
        h.tube(b, Vector((0, 0, SW_LO + 0.04)) + d * 0.30, Vector((0, 0, SW_UP - 0.02)) + d * 0.30, 0.018, G_METAL, 8)                    # тяга к верхнему автомату
        h.path_tube(b, [Vector((0, 0, 2.93)) + d * 0.14, Vector((0, 0, 3.00)) + d * 0.24, Vector((0, 0, 3.08)) + d * 0.15], 0.02, G_METAL, 8)  # шлиц-шарнир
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
    c = Vector((0, 0, 2.78)); sb = B()
    h.revolve(b, Vector((0, 0, 2.62)), (0, 0, 1), [(0.0, 0.20), (0.03, 0.20), (0.035, 0.15), (0.13, 0.14), (0.15, 0.125)], G_METAL, 28, cap1=G_METAL)   # неподвижный стакан колонки от площадки редуктора до автомата перекоса (реф. 129)
    h.revolve(sb, c, (0, 0, 1), [(-0.03, 0.40), (0.03, 0.40), (0.035, 0.30), (0.035, 0.15), (-0.03, 0.15), (-0.03, 0.40)], G_METAL, 28)
    sw = h.outward(sb.finish('swash', sharp_deg=35))
    g.PARTS['swash'] = dict(pivot=c.copy(), axis=Vector((1, 0, 0)), range=(-6.0, 6.0), kind='tilt', axis2=Vector((0, 1, 0)), range2=(-6.0, 6.0),
                            note='нижний автомат перекоса (неподвижное кольцо): наклон вокруг x и y (axis2); вращающиеся кольца и тяги - на втулках rotor / rotor2')
    for ph in (90, 210, 330):
        d = Vector((math.cos(math.radians(ph)), math.sin(math.radians(ph)), 0))
        h.tube(b, c + d * 0.36 + Vector((0, 0, -0.03)), c + d * 0.40 + Vector((0, 0, -0.20)), 0.028, G_METAL, 10)
        h.tube(b, c + d * 0.40 + Vector((0, 0, -0.20)), c + d * 0.42 + Vector((0, 0, -0.34)), 0.045, G_METAL, 12)
    return sw


GUN_P = Vector((1.00, 0.30, 0.95))           # ось качания пушки (реф. 315 / 430: казённик y -0,56…0,03, ствол 328 до y 2,35, z 0,94)
GUN_END = 2.35


def gun():
    """Пушка 2А42 на подвижной установке правого борта: каретка (turret, малый ход по азимуту) и качающаяся часть (gun, -37…+3,5°); короб патронов в борту."""
    out = []; P = GUN_P; L = GUN_END - P.y - 0.22 - 0.20                     # длина ствола до дульного тормоза
    b = B()
    h.rbox(b, P + Vector((0.0, -0.30, 0.12)), 0.09, 0.42, 0.05, 0.02, G_METAL)
    for sy in (1, -1): h.rbox(b, P + Vector((0.0, -0.30 + sy * 0.30, 0.04)), 0.06, 0.04, 0.08, 0.015, G_METAL)
    out.append(h.outward(b.finish('turret', sharp_deg=35)))
    b = B()
    h.rbox(b, P + Vector((0, -0.25, 0.0)), 0.08, 0.36, 0.08, 0.02, G_DARK)                 # казённик
    h.rbox(b, P + Vector((0, -0.30, -0.10)), 0.06, 0.26, 0.03, 0.012, G_DARK)
    h.tube(b, P + Vector((-0.10, 0, 0)), P + Vector((0.10, 0, 0)), 0.032, G_METAL, 10)
    h.revolve(b, P + Vector((0, 0.10, 0)), (0, 1, 0), [(0, 0.06), (0.12, 0.06), (0.14, 0.045), (L * 0.35, 0.040), (L * 0.36, 0.033), (L + 0.12, 0.030), (L + 0.13, 0.0)], G_DARK, 18, cap0=G_DARK)
    h.revolve(b, P + Vector((0, 0.22 + L, 0)), (0, 1, 0), [(0, 0.035), (0.07, 0.05), (0.18, 0.05), (0.19, 0.028), (0.20, 0.0)], G_DARK, 16, cap0=G_DARK)
    for k in range(4): h.box(b, P + Vector((0, 0.28 + L + k * 0.03, 0.045)), 0.03, 0.008, 0.010, G_METAL)
    h.tube(b, P + Vector((0, 0.10, 0.08)), P + Vector((0, 0.80, 0.06)), 0.014, G_METAL, 8)
    out.append(h.outward(b.finish('gun', sharp_deg=35)))
    b = B()                                                                                  # rev 5: пушка вынесена наружу (борт без ниши) - лафет: полка от борта над пушкой
    h.rbox(b, Vector((0.90, -0.05, 1.15)), 0.07, 0.42, 0.05, 0.02, G_SKIN)                   # и короб подачи за казёнником; внутренние края утоплены в борт
    h.rbox(b, Vector((0.89, -0.46, 0.97)), 0.06, 0.12, 0.13, 0.025, G_SKIN)
    for yy in (-0.30, 0.20): h.rbox(b, Vector((0.90, yy, 1.08)), 0.05, 0.03, 0.05, 0.01, G_METAL)          # кронштейны каретки
    h.path_tube(b, [Vector((0.90, -0.40, 1.06)), Vector((0.96, -0.30, 1.06)), P + Vector((0, -0.42, 0.06))], 0.03, G_METAL, 8)   # лента из короба
    out.append(h.outward(b.finish('gun_mount', sharp_deg=35)))
    g.PARTS['turret'] = dict(pivot=P.copy(), axis=Vector((0, 0, 1)), range=(-2.5, 2.0), note='каретка 2А42: поворот по азимуту (плюс - ствол влево, к оси); rev 5: к борту не больше 2° - ствол не входит в борт')
    g.PARTS['gun'] = dict(pivot=P.copy(), axis=Vector((1, 0, 0)), range=(-37.0, 3.5), parent='turret', note='качающаяся часть 2А42: ось поперёк; плюс - ствол вверх')
    return out


def nose_window(b):
    """rev 4 (Mark 2026-12-07: «на референсе внизу это какой-то прибор, а у нас просто подбородок»): под носом - короб прибора
    (реф. 222 низ 0,475 на y 4,0-4,8, полуширина 0,34; окно 217: 0,49 x 0,20 на y 4,93-5,04, z 0,64-0,84; линзы 225/235 по бокам у x ±0,37, y 4,77, z 0,66),
    спереди - окно «Шквала» в раме, по бортам короба - круглые линзы в обоймах; на боках носа - два малых колпака (реф. 293/313). Объект nwin."""
    nb = B(); Y0, Y1, ZT = 3.86, 4.96, 0.97

    def sec(y, zb, w, r=0.09, m=10):
        pts = []
        for k in range(m + 1):                                                # нижний правый угол, от низа на оси
            a_ = -math.pi / 2 + (math.pi / 2) * k / m; pts.append((w - r + r * math.cos(a_), zb + r + r * math.sin(a_)))
        half = [(0.0, zb)] + pts + [(w, ZT)]
        ring = [Vector((x, y, z)) for x, z in half] + [Vector((0.0, y, ZT))] + [Vector((-x, y, z)) for x, z in reversed(half[1:])]
        return ring
    prof = h.Table([(3.86, 0.62, 0.0, 0.26), (3.98, 0.53, 0.0, 0.31), (4.10, 0.485, 0.0, 0.335), (4.30, 0.475, 0.0, 0.34), (4.70, 0.475, 0.0, 0.34),
                    (4.86, 0.49, 0.0, 0.335), (4.96, 0.51, 0.0, 0.32)])
    rings = []
    for y in h.ys_range(Y0, Y1, 0.04):
        zb, _, w = prof(y); rings.append(sec(y, zb, w, r=min(0.09, (ZT - zb) * 0.3)))
    nb.loft(rings, G_SKIN, cap0=G_SKIN, cap1=G_SKIN)
    # окно «Шквала» на лбу короба: рама, тёмное стекло чуть утоплено
    fc = Vector((0, Y1, 0.74))
    h.rbox(nb, fc + Vector((0, 0.010, 0)), 0.275, 0.012, 0.125, 0.03, G_METAL)
    h.rbox(nb, fc + Vector((0, 0.016, 0)), 0.245, 0.010, 0.100, 0.025, G_GLASS)
    for sx in (-1, 1):                                                         # болты прижимной рамы
        for dz in (-0.11, 0.11): h.revolve(nb, fc + Vector((sx * 0.25, 0.022, dz)), (0, 1, 0), [(0, 0.008), (0.004, 0.006), (0.005, 0.0)], G_METAL, 8)
    # линзы по бортам короба (у переднего конца), в обоймах
    for sx in (1, -1):
        c = Vector((sx * 0.34, 4.77, 0.66)); ax = (sx, 0, 0)
        h.revolve(nb, c, ax, [(-0.02, 0.105), (0.02, 0.105), (0.03, 0.095), (0.03, 0.08)], G_METAL, 28)
        h.revolve(nb, c + Vector((sx * 0.02, 0, 0)), ax, [(0.0, 0.082), (0.03, 0.074), (0.055, 0.050), (0.068, 0.025), (0.072, 0.0)], G_GLASS, 28)
        h.revolve(nb, c + Vector((sx * 0.012, 0, 0)), ax, [(0.0, 0.06), (0.004, 0.06), (0.005, 0.0)], G_DARK, 20)
    # малые колпаки на боках носа (датчики), на обшивке по лучу
    for sx in (1, -1):
        p0, n0 = h.ray(Vector((sx * 1.5, 5.14, 1.24)), Vector((-sx, 0, 0)))
        if p0 is None: continue
        h.revolve(nb, p0 - n0 * 0.01, tuple(n0), [(0, 0.062), (0.018, 0.060), (0.022, 0.052)], G_METAL, 20, cap1=G_METAL)
        h.revolve(nb, p0 + n0 * 0.012, tuple(n0), [(0, 0.048), (0.018, 0.040), (0.03, 0.022), (0.034, 0.0)], G_GLASS, 20)
    return h.outward(nb.finish('nwin', sharp_deg=35))


def pitot(b):
    p0 = Vector((0, 5.30, 1.43)); p1 = Vector((0, 6.28, 1.45))                              # ПВД по оси над окном «Шквала» (реф. 218)
    h.tube(b, p0 + Vector((0, -0.12, -0.01)), p0 + Vector((0, 0.30, 0)), 0.035, G_SKIN, 10); h.tube(b, p0 + Vector((0, 0.30, 0)), p1, 0.018, G_METAL, 10, r1=0.011)
    c = Vector((0, 5.95, 1.45)); h.box(b, c + Vector((0, 0.03, 0.07)), 0.003, 0.04, 0.05, G_METAL); h.box(b, c + Vector((0.07, 0.03, 0)), 0.05, 0.04, 0.003, G_METAL)
    h.box(b, c + Vector((-0.07, 0.03, 0)), 0.05, 0.04, 0.003, G_METAL)


def engines(b, eb):
    """ПЗУ - «грибки» перед гондолами (кольцевой вход с сеткой), выхлопные патрубки вбок-вниз-назад; жалюзи и лючки (eb[борт] - зона двигателя)."""
    for sx in (1, -1):
        bb = eb[sx]; c = Vector((sx * g.NAC_X, 1.06, 2.26))                    # rev 4: по оси гондолы (было смещено - тёмное кольцо торчало хомутом)
        # «грибок» ПЗУ (реф. 226: r 0,25, глубина 0,30) вынесен вперёд на 4-7 см: между его кромкой и торцом гондолы - кольцевая щель входа
        h.revolve(bb, c, (0, 1, 0), [(0.04, 0.20), (0.05, 0.235), (0.07, 0.25), (0.13, 0.25), (0.20, 0.23), (0.27, 0.18), (0.32, 0.11), (0.35, 0.05), (0.36, 0.0)], G_SKIN, 40, cap0=G_SKIN)
        h.revolve(bb, c + Vector((0, 0.003, 0)), (0, 1, 0), [(0, 0.252), (0, 0.15)], G_DARK, 40)               # дно щели - тёмная сетка на торце гондолы
        h.revolve(bb, c, (0, 1, 0), [(0.0, 0.255), (0.012, 0.262), (0.02, 0.262), (0.026, 0.255)], G_METAL, 40)  # обечайка входа на торце
        for k in range(16):                                                                                      # рёбра сетки поперёк щели
            ph = 2 * math.pi * k / 16; d = Vector((math.cos(ph), 0, math.sin(ph)))
            h.box(bb, c + Vector((0, 0.035, 0)) + d * 0.22, 0.005, 0.035, 0.005, G_METAL, rot=Matrix.Rotation(ph, 3, 'Y'))
        o = Vector((sx * 1.50, -1.30, 1.92)); a = Vector((sx * 0.62, -0.40, -0.62)).normalized()
        h.revolve(bb, o - a * 0.25, a, [(-0.02, 0.17), (0.20, 0.18), (0.30, 0.185), (0.33, 0.17), (0.30, 0.155), (0.0, 0.15)], G_DUCT, 28, cap0=G_DUCT)
        h.revolve(bb, o - a * 0.20, a, [(0, 0.13), (0.02, 0.0)], G_DARK, 20, cap0=G_DARK)
        h.revolve(bb, o + a * 0.08, -a, [(0, 0.15), (0.26, 0.14)], G_DARK, 28)
        h.fx_point(f'fx_eng_{"r" if sx > 0 else "l"}', o + a * 0.10)
        for k in range(6): h.box(bb, Vector((sx * 1.31, -0.10 - k * 0.09, 2.24)), 0.006, 0.03, 0.12, G_DARK)
        h.rbox(bb, Vector((sx * 0.92, -0.20, 2.61)), 0.12, 0.25, 0.012, 0.008, G_SEAM)
    for sx in (1, -1):
        h.rbox(b, Vector((sx * 0.30, -1.60, 2.60)), 0.08, 0.20, 0.05, 0.03, G_SKIN)
        h.revolve(b, Vector((sx * 0.30, -1.39, 2.60)), (0, 1, 0), [(0, 0.04), (0.01, 0.0)], G_DARK, 12)


def wings(wb):
    """Пилоны с балочными держателями (2 на крыло, реф. 335 / 338: x 1,77 и 2,66) и законцовочные контейнеры УВ-26 (реф. 224: x 3,29-3,50, y -0,61…0,89)."""
    for sx in (1, -1):
        b = wb[sx]; sn = 'r' if sx > 0 else 'l'
        for i, (x, hz) in enumerate(((1.77, 0.17), (2.66, 0.13))):
            zw = g.wing_pt(sx, x, 0.5)[0].z
            bot = Vector((sx * x, 0.38, zw - 0.06))
            h.rbox(b, bot + Vector((0, -0.10, -hz * 0.7)), 0.045, 0.70, hz * 0.75, 0.03, G_SKIN)
            h.rbox(b, bot + Vector((0, 0.0, -hz * 1.5 - 0.05)), 0.055, 0.66, 0.05, 0.02, G_METAL)
            for sy in (1, -1):
                h.tube(b, bot + Vector((0, sy * 0.30, -hz * 1.5 - 0.08)), bot + Vector((sx * 0.12, sy * 0.30, -hz * 1.5 - 0.15)), 0.011, G_METAL, 6)
                h.tube(b, bot + Vector((0, sy * 0.30, -hz * 1.5 - 0.08)), bot + Vector((-sx * 0.12, sy * 0.30, -hz * 1.5 - 0.15)), 0.011, G_METAL, 6)
            g.STATIONS[f'st{sn}{i}'] = bot + Vector((0, 0.0, -hz * 1.5 - 0.10))
        c = Vector((sx * 3.40, 0.14, 1.62))                                                   # контейнер УВ-26: коробка с рядами патронов снизу
        h.rbox(b, c, 0.10, 0.74, 0.30, 0.05, G_SKIN)
        h.revolve(b, c + Vector((0, 0.74, 0)), (0, 1, 0), [(0, 0.10), (0.06, 0.08), (0.10, 0.0)], G_SKIN, 16, cap0=G_SKIN)
        for i in range(8):
            for j in range(2): h.revolve(b, c + Vector((sx * (j - 0.5) * 0.09, -0.55 + i * 0.13, -0.30)), (0, 0, -1), [(0, 0.035), (0.004, 0.035)], G_DARK, 10, cap1=G_DARK)
        h.revolve(b, Vector((sx * 3.30, 0.60, 1.66)) + Vector((sx * 0.20, 0.30, 0)), (0, 1, 0), [(0, 0.03), (0.03, 0.03), (0.045, 0.0)], G_LENS_G if sx > 0 else G_LENS_R, 12)
        h.revolve(b, c + Vector((0, 0.80, -0.10)), (0, 1, 0), [(0, 0.05), (0.02, 0.04), (0.03, 0.0)], G_LENS_W, 12, cap0=G_LENS_W)


def gear_fairings(gb):
    """Обтекатели-ниши основных колёс на бортах за крылом (колесо убирается назад, наполовину в обшивке)."""
    for sx in (1, -1):
        b = gb[sx]; xc = sx * 0.805
        rows = [(-1.30, 1.12, 0.86, 0.06, 0.06, 2.0, 2.0, xc), (-1.40, 1.30, 0.66, 0.22, 0.22, 2.2, 2.2, xc), (-1.62, 1.41, 0.60, 0.29, 0.29, 2.4, 2.4, xc),
                (-2.25, 1.41, 0.60, 0.29, 0.29, 2.4, 2.4, xc), (-2.45, 1.32, 0.67, 0.23, 0.23, 2.3, 2.3, xc), (-2.58, 1.20, 0.80, 0.14, 0.14, 2.2, 2.2, xc),
                (-2.66, 1.08, 0.92, 0.04, 0.04, 2.0, 2.0, xc)]          # убранное колесо разворачивается на 32° (косая ось уборки) - колпак по его габариту x 0,56-1,04, y -1,38…-2,37
        t = h.Table(rows); rings = []
        for y in h.ys_range(-1.30, -2.66, 0.04):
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
        h.rbox(b, Vector((sx * 0.66, -3.70, 1.70)), 0.05, 0.28, 0.10, 0.02, G_METAL)
        for k in range(5): h.revolve(b, Vector((sx * 0.71, -3.70 + (k - 2) * 0.10, 1.70)), (sx, 0, 0), [(0, 0.03), (0.003, 0.03)], G_DARK, 10, cap1=G_DARK)
    h.revolve(b, Vector((0, -8.05, 2.05)), (0, -1, 0), [(0, 0.03), (0.04, 0.03), (0.05, 0.0)], G_LENS_W, 12)
    h.revolve(b, Vector((0, -1.00, 2.50)), (0, 0, 1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)
    h.revolve(bd, Vector((0, -0.30, 0.66)), (0, 0, -1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)
    h.rbox(b, Vector((0, -8.02, 3.40)), 0.05, 0.10, 0.25, 0.03, G_SKIN)
    a0 = h.join(ants[:1], 'ant'); a1 = h.join(ants[1:], 'ant_t')
    return a0, a1


def cockpits(b):
    """Одноместная бронированная кабина (реф. 185 / 178): кресло К-37-800 по оси, доска с ИЛС и экраном «Шквала», ручка, шаг-газ слева, педали, пульты по бортам."""
    FLOOR = 0.96
    h.rbox(b, Vector((0, 2.70, FLOOR - 0.02)), 0.44, 0.66, 0.02, 0.01, G_COCK)
    c = Vector((0, 2.22, FLOOR + 0.04)); w = 0.24
    h.rbox(b, c + Vector((0, 0.20, 0.08)), w, 0.20, 0.06, 0.03, G_COCK)
    rot = Matrix.Rotation(math.radians(-14), 3, 'X')
    h.rbox(b, c + Vector((0, 0.0, 0.44)), w, 0.06, 0.38, 0.04, G_COCK, rot=rot)
    h.rbox(b, c + Vector((0, 0.07, 0.60)), w * 0.9, 0.06, 0.22, 0.03, G_STRAP, rot=rot)
    h.rbox(b, c + Vector((0, -0.06, 0.95)), w * 0.75, 0.07, 0.10, 0.03, G_COCK, rot=rot)
    for sx in (1, -1):
        h.tube(b, c + Vector((sx * (w - 0.03), -0.10, 0.05)), c + Vector((sx * (w - 0.03), -0.30, 1.05)), 0.018, G_METAL, 8)
        h.box(b, c + Vector((sx * w * 0.45, 0.10, 0.50)), 0.025, 0.004, 0.24, G_BELT, rot=Matrix.Rotation(math.radians(-25), 3, 'X'))
        h.rbox(b, c + Vector((sx * (w + 0.02), 0.12, 0.30)), 0.012, 0.16, 0.10, 0.008, G_HANDLE)
        h.rbox(b, Vector((sx * 0.33, 2.40, FLOOR + 0.42)), 0.055, 0.38, 0.05, 0.02, G_COCK)         # боковые пульты (rev 5: внутри стенок выреза кабины)
        for k in range(4): h.revolve(b, Vector((sx * 0.33, 2.15 + k * 0.14, FLOOR + 0.475)), (0, 0, 1), [(0, 0.015), (0.01, 0.012), (0.012, 0.0)], G_DARK, 8)
    h.box(b, c + Vector((0, 0.36, 0.16)), 0.03, 0.004, 0.08, G_BELT)
    rot = Matrix.Rotation(math.radians(-14), 3, 'X'); d = Vector((0, 3.08, FLOOR + 0.78))
    h.rbox(b, d, 0.33, 0.05, 0.20, 0.03, G_COCK, rot=rot)                                       # rev 5 (Mark: «сквозь кабину проходят модели»): доска уже фонаря
    for i in range(5):
        for j in range(2):
            p = d + rot @ Vector(((i - 2) * 0.125, -0.055, (j - 0.5) * 0.19))
            if i == 2: h.rbox(b, p, 0.065, 0.006, 0.075, 0.01, G_SCREEN, rot=rot); continue
            h.revolve(b, p, rot @ Vector((0, -1, 0)), [(0, 0.045), (0.008, 0.045), (0.008, 0.037)], G_METAL, 12)
            h.revolve(b, p + rot @ Vector((0, 0.002, 0)), rot @ Vector((0, -1, 0)), [(0, 0.037), (0.004, 0.0)], G_SCREEN, 12, cap0=G_SCREEN)
    h.rbox(b, d + rot @ Vector((0, -0.09, 0.21)), 0.31, 0.09, 0.025, 0.02, G_COCK, rot=rot)      # козырёк
    h.rbox(b, d + Vector((0, -0.10, 0.29)), 0.09, 0.02, 0.06, 0.01, G_GLASS)                       # стекло ИЛС
    h.tube(b, (0, 2.62, FLOOR + 0.05), (0, 2.72, FLOOR + 0.50), 0.016, G_DARK, 8); h.rbox(b, Vector((0, 2.73, FLOOR + 0.54)), 0.03, 0.03, 0.05, 0.015, G_DARK)
    h.tube(b, (-0.30, 2.05, FLOOR + 0.28), (-0.30, 2.35, FLOOR + 0.44), 0.016, G_DARK, 8)            # шаг-газ
    for dx in (-0.13, 0.13): h.rbox(b, Vector((dx, 3.10, FLOOR + 0.10)), 0.05, 0.10, 0.02, 0.01, G_METAL)
    h.crew(b, (0, 2.22, FLOOR + 0.04), [(-0.30, 2.35, FLOOR + 0.46), (0, 2.73, FLOOR + 0.54)], [(-0.13, 3.08, FLOOR + 0.12), (0.13, 3.08, FLOOR + 0.12)], back_deg=14)


def steps(body):
    h.bvh_ready([body]); b = B()
    for sx in (1, -1):
        for (y, z) in ((2.30, 1.25), (2.10, 1.55)):
            p, n = h.ray(Vector((sx * 2.0, y, z)), Vector((-sx, 0, 0)))
            if p is None: continue
            h.rbox(b, p + Vector((sx * 0.04, 0, 0)), 0.04, 0.10, 0.01, 0.005, G_METAL)
        p, n = h.ray(Vector((sx * 2.0, 1.75, 2.30)), Vector((-sx, 0, 0)))
        if p is not None: h.path_tube(b, [p + Vector((0, 0.12, 0)), p + Vector((sx * 0.05, 0.10, 0)), p + Vector((sx * 0.05, -0.10, 0)), p + Vector((0, -0.12, 0))], 0.01, G_METAL, 6)
    return h.outward(b.finish('steps', sharp_deg=35))


def details(body):
    out = rotors() + gun()
    b = B(); out.append(swash_static(b)); pitot(b)
    gb = {1: B(), -1: B()}; gear_fairings(gb); out += [h.outward(gb[sx].finish(f'gfair_{"r" if sx > 0 else "l"}', sharp_deg=35)) for sx in (1, -1)]
    eb = {1: B(), -1: B()}; engines(b, eb); wb = {1: B(), -1: B()}; wings(wb); tb = B(); ant, ant_t = tail(tb, b)
    out.append(h.outward(b.finish('det', sharp_deg=35))); out += [ant, ant_t, h.outward(tb.finish('tail_det', sharp_deg=35))]
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'; out.append(h.outward(eb[sx].finish(f'eng_{sn}_det', sharp_deg=35))); out.append(h.outward(wb[sx].finish(f'wpyl_{sn}', sharp_deg=35)))
    cb = B(); cockpits(cb); out.append(h.outward(cb.finish('cockpit', sharp_deg=35)))
    out.append(steps(body)); out.append(nose_window(b))
    return out
