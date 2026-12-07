# m24_det.py - детали своего Ми-24В: несущий и рулевой винты, автомат перекоса, турель УСПУ-24 с ЯкБ-12,7, ПЗУ, выхлопы, вентилятор маслорадиатора,
# подносовые блоки, ПВД, крыло: пилоны с балочными держателями и законцовки с ПТУР в контейнерах, обтекатели основных стоек, хвостовая опора,
# антенны, огни, окна, бронеплиты, ступеньки, кабины (кресла, приборные доски, ручки, прицел оператора).
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import (G_SKIN, G_METAL, G_DARK, G_GLASS, G_TYRE, G_COCK, G_STRAP, G_SCREEN, G_BELT, G_HANDLE, G_SEAM, G_DUCT, G_LENS_R, G_LENS_G, G_LENS_W)
from modelkit import B
import m24_geo as g

DROOP = 0.06                     # провис концов лопастей: в полёте почти нет; стоянка - отдельной сборкой (pk_h_mi24)


def rotors():
    out = []
    rr = h.rotor_head('rotor', g.HUB, 5, 8.65, 0.58, g.HUB.z + 0.22, 4.10, 0.30, cw=1, droop=DROOP, twist=-5.0, phase=math.radians(18), sw_z=4.30, tip='square', tc=0.12, split=True)
    r = rr[0]
    b = B(); h.tube(b, (g.HUB.x, g.HUB.y, 4.12), (g.HUB.x, g.HUB.y, g.HUB.z - 0.08), 0.11, G_METAL, 20)                       # вал от обтекателя до втулки
    for k in range(5):                                                                                                         # шлиц-шарнир (вращается с валом)
        if k: break
        ph = math.radians(90); d = Vector((math.cos(ph), math.sin(ph), 0))
        h.path_tube(b, [Vector((g.HUB.x, g.HUB.y, 4.33)) + d * 0.30, Vector((g.HUB.x, g.HUB.y, 4.42)) + d * 0.20, Vector((g.HUB.x, g.HUB.y, 4.44)) + d * 0.11], 0.022, G_METAL, 8)
    ex = h.outward(b.finish('rotor_x', sharp_deg=35)); r = h.join([r, ex], 'rotor'); r['hub'] = [g.HUB.x, g.HUB.y, g.HUB.z]
    out.append(r); out += rr[1:]
    tr = h.tail_rotor('trotor', g.TR_C, (-1, 0, 0), 3, 1.95, 0.27, cw=1, r0=0.20, phase=math.radians(30), hub_r=0.13, split=True)
    out += tr
    g.PARTS['rotor'] = dict(pivot=g.HUB.copy(), axis=Vector((0, 0, -1)), range=(0.0, 360.0), kind='spin', note='несущий винт: вращение вокруг вертикали через центр втулки, по часовой сверху (восток)')
    g.PARTS['trotor'] = dict(pivot=g.TR_C.copy(), axis=Vector((-1, 0, 0)), range=(0.0, 360.0), kind='spin', note='рулевой винт слева на киле: ось поперёк')
    return out


def swash_static(b):
    """Невращающееся кольцо автомата перекоса (своим объектом swash - наклоняется), поводок и три гидроусилителя из обтекателя."""
    c = Vector((g.HUB.x, g.HUB.y, 4.225)); sb = B()
    h.revolve(sb, c, (0, 0, 1), [(-0.03, 0.40), (0.03, 0.40), (0.035, 0.30), (0.035, 0.13), (-0.03, 0.13), (-0.03, 0.40)], G_METAL, 28)
    sw = h.outward(sb.finish('swash', sharp_deg=35))
    g.PARTS['swash'] = dict(pivot=c.copy(), axis=Vector((1, 0, 0)), range=(-6.0, 6.0), kind='tilt', axis2=Vector((0, 1, 0)), range2=(-6.0, 6.0),
                            note='тарелка автомата перекоса: наклон вокруг x (продольный) и y (поперечный, axis2); тяги к лопастям и верхнее кольцо - на втулке')
    h.revolve(b, Vector((c.x, c.y, 4.05)), (0, 0, 1), [(0, 0.26), (0.06, 0.22), (0.12, 0.16)], G_METAL, 24, cap0=G_METAL)       # основание вала (гофр)
    for k, ph in enumerate((90, 210, 330)):
        d = Vector((math.cos(math.radians(ph)), math.sin(math.radians(ph)), 0))
        h.tube(b, c + d * 0.36 + Vector((0, 0, -0.03)), c + d * 0.42 + Vector((0, 0, -0.30)), 0.03, G_METAL, 10)
        h.tube(b, c + d * 0.42 + Vector((0, 0, -0.30)), c + d * 0.44 + Vector((0, 0, -0.42)), 0.045, G_METAL, 12)
    d = Vector((0, -1, 0)); h.path_tube(b, [c + d * 0.40, c + d * 0.52 + Vector((0, 0, -0.12)), c + d * 0.50 + Vector((0, 0, -0.25))], 0.025, G_METAL, 8)
    return sw


def turret():
    """УСПУ-24: башня (рысканье) и качающаяся часть с ЯкБ-12,7 (тангаж)."""
    T0 = Vector((0.0, 5.45, 0.90)); out = []
    b = B()
    h.revolve(b, T0, (0, 0, -1), [(-0.08, 0.30), (0.0, 0.31), (0.10, 0.295), (0.18, 0.25), (0.24, 0.17), (0.27, 0.06), (0.275, 0.0)], G_SKIN, 32, cap0=G_SKIN)
    h.revolve(b, T0 + Vector((0, 0, -0.08)), (0, 0, 1), [(0, 0.325), (0.035, 0.325)], G_METAL, 32, cap0=G_METAL, cap1=G_METAL)         # погон
    for sg in (1, -1): h.box(b, T0 + Vector((sg * 0.13, 0.20, -0.02)), 0.018, 0.10, 0.12, G_SKIN)                                  # щёки амбразуры
    tu = h.outward(b.finish('turret', sharp_deg=35)); out.append(tu)
    b = B(); P0 = T0 + Vector((0, 0.0, -0.02))
    h.rbox(b, P0 + Vector((0, 0.10, 0)), 0.10, 0.22, 0.085, 0.03, G_DARK)                                                        # люлька
    h.revolve(b, P0 + Vector((0, 0.30, 0)), (0, 1, 0), [(0, 0.075), (0.10, 0.075), (0.12, 0.06), (0.30, 0.06)], G_METAL, 18, cap0=G_METAL, cap1=G_METAL)   # блок стволов
    for k in range(4):
        ph = math.radians(45 + 90 * k); o = Vector((math.cos(ph) * 0.032, 0, math.sin(ph) * 0.032))
        h.tube(b, P0 + Vector((0, 0.55, 0)) + o, P0 + Vector((0, 1.17, 0)) + o, 0.0125, G_DARK, 8)
        h.revolve(b, P0 + Vector((0, 1.17, 0)) + o, (0, -1, 0), [(0, 0.004), (0.04, 0.004)], G_DARK, 8, cap0=G_DARK)               # каналы (тёмные)
    for yy in (0.62, 0.92, 1.12): h.revolve(b, P0 + Vector((0, yy, 0)), (0, 1, 0), [(0, 0.058), (0.02, 0.058)], G_METAL, 16, cap0=G_METAL, cap1=G_METAL)   # обоймы
    h.revolve(b, P0 + Vector((0, 1.14, 0)), (0, 1, 0), [(0, 0.05), (0.06, 0.06), (0.07, 0.06)], G_DARK, 16, cap0=G_DARK)               # пламегаситель
    gu = h.outward(b.finish('gun', sharp_deg=35)); out.append(gu)
    g.PARTS['turret'] = dict(pivot=T0.copy(), axis=Vector((0, 0, 1)), range=(-60.0, 60.0), note='башня УСПУ-24: ось вертикально через центр; плюс - ствол влево')
    g.PARTS['gun'] = dict(pivot=P0.copy(), axis=Vector((1, 0, 0)), range=(-60.0, 20.0), parent='turret', note='качающаяся часть ЯкБ-12,7: ось поперёк; плюс - ствол вверх (+20 / -60)')
    return out


def nose_pods(b):
    """Подносовые блоки: слева - антенна «Радуги-Ф», справа - блок визира с линзой; переходные обтекатели к фюзеляжу."""
    for sx in (1, -1):
        c = Vector((sx * 0.50, 4.47, 0.47))
        prof = [(-0.38, 0.0), (-0.36, 0.07), (-0.30, 0.13), (-0.20, 0.16), (0.20, 0.16), (0.30, 0.14), (0.36, 0.10), (0.38, 0.0)] if sx < 0 else \
               [(-0.38, 0.0), (-0.36, 0.07), (-0.30, 0.13), (-0.20, 0.165), (0.26, 0.165), (0.33, 0.15), (0.36, 0.13), (0.36, 0.0)]
        h.revolve(b, c, (0, 1, 0), prof, G_SKIN, 24, cap1=G_SKIN)
        h.rbox(b, c + Vector((-sx * 0.10, 0.0, 0.16)), 0.09, 0.30, 0.11, 0.04, G_SKIN)
        if sx > 0:
            h.revolve(b, c + Vector((0, 0.36, 0)), (0, 1, 0), [(0, 0.11), (0.012, 0.11), (0.016, 0.0)], G_LENS_W, 20, cap0=G_LENS_W)
            h.revolve(b, c + Vector((0, 0.355, 0)), (0, 1, 0), [(0, 0.135), (0.02, 0.135), (0.02, 0.11)], G_METAL, 20)


def pitot(b):
    """ПВД ДУАС-В: штанга на правом борту рамы фонаря оператора, с флюгерами углов атаки и скольжения."""
    p0 = Vector((0.19, 5.30, 2.13)); p1 = Vector((0.19, 7.06, 2.14))
    h.tube(b, p0, p0 + Vector((0, 0.5, 0)), 0.035, G_METAL, 12); h.tube(b, p0 + Vector((0, 0.5, 0)), p1, 0.018, G_METAL, 10, r1=0.012)
    h.tube(b, p0 + Vector((0, -0.08, -0.10)), p0 + Vector((0, 0.25, 0)), 0.03, G_SKIN, 10)
    c = Vector((0.19, 6.75, 2.14))
    h.box(b, c + Vector((0, 0.04, 0.09)), 0.003, 0.05, 0.06, G_METAL); h.box(b, c + Vector((0.09, 0.04, 0)), 0.06, 0.05, 0.003, G_METAL)
    h.tube(b, c, c + Vector((0, 0, 0.04)), 0.008, G_METAL, 6); h.tube(b, c, c + Vector((0.04, 0, 0)), 0.008, G_METAL, 6)


def engines(b, eb):
    """ПЗУ перед двигателями и выхлопные патрубки (в eb[борт] - зона двигателя), вентилятор маслорадиатора, решётки, сливы."""
    b0 = b
    for sx in (1, -1):
        b = eb[sx]
        c = Vector((sx * 0.38, 2.50, 3.28))
        h.revolve(b, c, (0, 1, 0), [(-0.12, 0.25), (0.0, 0.275), (0.24, 0.275), (0.26, 0.27), (0.30, 0.25), (0.36, 0.20), (0.41, 0.12), (0.44, 0.05), (0.445, 0.0)], G_SKIN, 36, cap0=G_SKIN)
        h.revolve(b, c + Vector((0, 0.03, 0)), (0, 1, 0), [(0, 0.281), (0.18, 0.281)], G_DARK, 36)               # кольцевой вход ПЗУ (сетка)
        for k in range(12):
            ph = 2 * math.pi * k / 12; d = Vector((math.cos(ph), 0, math.sin(ph)))
            h.box(b, c + Vector((0, 0.12, 0)) + d * 0.283, 0.006, 0.09, 0.006, G_METAL, rot=Matrix.Rotation(ph, 3, 'Y'))
        # выхлопной патрубок: колено наружу и немного назад-вниз
        o = Vector((sx * 0.70, 0.44, 3.27)); a = Vector((sx * 1.0, -0.30, -0.12)).normalized()
        h.revolve(b, o, a, [(-0.10, 0.21), (0.10, 0.22), (0.26, 0.24), (0.30, 0.245), (0.31, 0.225), (0.27, 0.21), (0.0, 0.20)], G_DUCT, 28, cap0=G_DUCT)
        h.revolve(b, o + a * 0.05, a, [(0, 0.17), (0.02, 0.0)], G_DARK, 20, cap0=G_DARK)                           # турбина в глубине
        h.revolve(b, o + a * 0.31, -a, [(0, 0.20), (0.25, 0.19)], G_DARK, 28)                                       # копоть внутри
        h.fx_point(f'fx_eng_{"r" if sx > 0 else "l"}', o + a * 0.34)
    b = b0
    c = Vector((0, 1.12, 3.87))                                                                                        # вентилятор маслорадиатора
    h.revolve(b, c, (0, 1, 0), [(-0.10, 0.22), (0.02, 0.22), (0.05, 0.20), (0.05, 0.17), (-0.05, 0.16)], G_SKIN, 28)
    h.revolve(b, c + Vector((0, -0.05, 0)), (0, 1, 0), [(0, 0.165), (0.005, 0.04), (0.04, 0.0)], G_DARK, 24, cap0=G_DARK)
    for k in range(9):
        ph = 2 * math.pi * k / 9; h.box(b, c + Vector((math.cos(ph) * 0.10, -0.04, math.sin(ph) * 0.10)), 0.05, 0.004, 0.012, G_METAL, rot=Matrix.Rotation(ph + 0.4, 3, 'Y'))
    # жалюзи на боках обтекателя редуктора и выход ВСУ слева
    for sx in (1, -1):
        for k in range(6): h.box(b, Vector((sx * 0.905, -1.05 - k * 0.09, 3.38)), 0.006, 0.03, 0.14, G_DARK)
    h.revolve(b, Vector((-0.78, -2.15, 3.42)), (-1, -0.4, 0.3), [(0, 0.10), (0.10, 0.10), (0.11, 0.09)], G_DUCT, 16)
    h.revolve(b, Vector((-0.78, -2.15, 3.42)) + Vector((-1, -0.4, 0.3)).normalized() * 0.1, (1, 0.4, -0.3), [(0, 0.085), (0.08, 0.08)], G_DARK, 16)


def wings(wb):
    """Пилоны с балочными держателями (2 на крыло) и законцовки-пусковые с двумя ПТУР «Штурм» в контейнерах на каждой (wb[борт] - зона крыла)."""
    a = math.radians(g.WING['anh'])
    for sx in (1, -1):
        b = wb[sx]
        for i, x in enumerate((1.80, 2.84)):
            p, ch = g.wing_pt(sx, x, 0.45); bot = p - Vector((0, 0, 0.09))
            h.rbox(b, bot + Vector((0, 0.05, -0.15)), 0.055, 0.50, 0.17, 0.04, G_SKIN)                      # пилон
            h.rbox(b, bot + Vector((0, 0.05, -0.34)), 0.065, 0.42, 0.05, 0.02, G_METAL)                     # балочный держатель
            for sy in (1, -1):                                                                              # упоры
                h.tube(b, bot + Vector((0, 0.05 + sy * 0.30, -0.36)), bot + Vector((sx * 0.13, 0.05 + sy * 0.30, -0.42)), 0.012, G_METAL, 6)
                h.tube(b, bot + Vector((0, 0.05 + sy * 0.30, -0.36)), bot + Vector((-sx * 0.13, 0.05 + sy * 0.30, -0.42)), 0.012, G_METAL, 6)
            g.STATIONS[f'st{"r" if sx > 0 else "l"}{i}'] = bot + Vector((0, 0.05, -0.43))
        tip, ch = g.wing_pt(sx, 3.72, 0.40)
        h.rbox(b, tip + Vector((sx * 0.05, 0, -0.26)), 0.035, 0.52, 0.30, 0.02, G_SKIN)                      # торцевая пусковая
        beam = Vector((sx * 3.78, tip.y, 1.73))
        h.rbox(b, beam, 0.25, 0.80, 0.04, 0.015, G_METAL)                                                     # поперечная балка с направляющими
        for xx in (3.61, 3.955):
            c = Vector((sx * xx, -1.62, 1.635))
            h.revolve(b, c + Vector((0, -0.84, 0)), (0, 1, 0), [(0, 0.0), (0.01, 0.07), (1.66, 0.07), (1.68, 0.0)], G_SKIN, 20)    # контейнер 9М114
            for yy in (-0.70, 0.0, 0.70): h.revolve(b, c + Vector((0, yy, 0)), (0, 1, 0), [(0, 0.075), (0.04, 0.075)], G_METAL, 20, cap0=G_METAL, cap1=G_METAL)
            h.revolve(b, c + Vector((0, 0.82, 0)), (0, -1, 0), [(0, 0.06), (0.01, 0.0)], G_DARK, 16, cap0=G_DARK)
            h.box(b, c + Vector((0, 0, 0.08)), 0.02, 0.60, 0.02, G_METAL)
        h.tube(b, beam + Vector((sx * 0.02, 0.3, -0.04)), beam + Vector((sx * 0.02, 0.3, -0.30)), 0.02, G_METAL, 8)   # нижняя стойка
        h.revolve(b, Vector((sx * 3.78, tip.y + 0.54, 2.02)), (0, 1, 0), [(0, 0.035), (0.03, 0.035), (0.045, 0.0)], G_LENS_G if sx > 0 else G_LENS_R, 12)   # БАНО


def gear_fairings(gb):
    for sx in (1, -1):
        b = gb[sx]
        rows = [(-1.50, 1.40, 1.05, 0.10, 0.12, 2.0, 2.0, sx * 0.66), (-1.66, 1.56, 0.86, 0.30, 0.34, 2.2, 2.4, sx * 0.66), (-2.05, 1.62, 0.80, 0.36, 0.38, 2.4, 2.6, sx * 0.66),
                (-2.40, 1.58, 0.86, 0.32, 0.34, 2.2, 2.4, sx * 0.66), (-2.60, 1.45, 1.10, 0.12, 0.12, 2.0, 2.0, sx * 0.66)]
        t = h.Table(rows)
        rings = []
        for y in h.ys_range(-1.50, -2.60, 0.05):
            r = t(y); rings.append(h.sec_pts(y, r[0], r[1], r[2], r[3], r[4], r[5], 40, r[6]))
        b.loft(rings, G_SKIN, cap0=G_SKIN, cap1=G_SKIN)


def tail(b, bd):
    # хвостовая опора: две подкосные трубы и амортизатор к пяте
    shoe = Vector((0, -9.62, 1.93))
    for sx in (1, -1): h.tube(b, (sx * 0.16, -9.00, 2.60), shoe + Vector((sx * 0.03, 0, 0.04)), 0.028, G_METAL, 10)
    h.oleo(b, (0, -9.50, 2.66), shoe + Vector((0, -0.03, 0.05)), 0.045, 0.03)
    h.rbox(b, shoe, 0.07, 0.14, 0.03, 0.02, G_METAL)
    # редуктор рулевого винта (обтекатель на вершине киля, слева)
    h.revolve(b, Vector((-0.06, -10.62, 4.55)), (-1, 0, 0), [(-0.02, 0.18), (0.10, 0.19), (0.22, 0.15), (0.32, 0.10), (0.36, 0.0)], G_SKIN, 24, cap0=G_SKIN)
    h.rbox(b, Vector((0, -10.80, 4.72)), 0.10, 0.42, 0.18, 0.07, G_SKIN)
    # антенны: ножевые на балке, лучевые тросовые к концам стабилизатора, штыревые снизу
    ants = []
    for (x, y, hgt) in ((0.0, -3.80, 0.22), (0.21, -5.10, 0.36), (-0.22, -6.15, 0.36)):
        zt = h.Table(g.HULL)(y)[0] - (0.0 if x == 0 else 0.02)
        ants.append(h.wing_obj('ant', [((x, y + 0.08, zt - 0.03), 0.22, 0.08, (0, -1, 0), (1, 0, 0)), ((x, y - 0.02, zt + hgt), 0.10, 0.08, (0, -1, 0), (1, 0, 0))], mat=G_DARK))
    for sx in (1, -1):
        h.path_tube(b, [(0, -3.74, 3.50), (sx * 1.60, -8.88, 2.99)], 0.004, G_DARK, 5)
        h.tube(b, (sx * 0.12, -4.40, 2.0 + 0.0), (sx * 0.14, -4.42, 1.62), 0.008, G_METAL, 6)
    h.revolve(b, Vector((0, -11.42, 4.40)), (0, -1, 0), [(0, 0.03), (0.04, 0.03), (0.05, 0.0)], G_LENS_W, 12)        # хвостовой огонь
    h.revolve(b, Vector((0, -4.70, 3.30)), (0, 0, 1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)          # проблесковый сверху
    h.revolve(bd, Vector((0, -0.4, 0.73)), (0, 0, -1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)          # и снизу
    # кассеты АСО-2В по бокам балки
    for sx in (1, -1):
        h.rbox(bd, Vector((sx * 0.47, -4.10, 2.00)), 0.07, 0.30, 0.09, 0.02, G_METAL)
        for k in range(4): h.revolve(bd, Vector((sx * 0.47, -4.10 + (k - 1.5) * 0.12, 1.91)), (0, 0, -1), [(0, 0.03), (0.003, 0.03)], G_DARK, 10, cap1=G_DARK)
    a0 = ants[0]; a0.name = 'ant'; a1 = h.join(ants[1:], 'ant_t')
    return a0, a1


def cockpits(b):
    """Кабины Ми-24В (rev 3, Mark 2026-12-07: «почему ми-24 со старыми дешевыми кабинами»): начинка по образцу Ми-28 rev 3 - бронекресла с
    заголовником и подвесной системой, доски со стрелочными приборами (у Ми-24В МФИ нет), противобликовые козырьки, прицел оператора на колонке
    с двумя рукоятками, коллиматорный прицел лётчика, ручка, шаг-газ, педали, пульты с тумблерами, ручки сброса дверей (правый борт).
    Каждая кабина строится в осях Ми-28 и переносится на место Ми-24 (оператор +2,05 / -0,48 м, лётчик +1,56 / +0,02 м, ширина x1,08)."""
    tilt = lambda deg: Matrix.Rotation(math.radians(deg), 3, 'X')

    def gauge(c, rot, r=0.026):
        n = rot @ Vector((0, -1, 0))
        h.revolve(b, c, n, [(0, r + 0.007), (0.010, r + 0.007), (0.012, r + 0.002), (0.006, r)], G_DARK, 16)
        h.revolve(b, c + n * 0.005, n, [(0, r), (0.001, 0.0)], G_SCREEN, 16, cap0=G_SCREEN)

    def mfd(c, rot, w=0.075, hh=0.095):
        h.rbox(b, c + rot @ Vector((0, -0.012, 0)), w + 0.020, 0.008, hh + 0.020, 0.008, G_DARK, rot=rot)                   # блок приборов (у Ми-24В - стрелочные)
        for sx_ in (-1, 1):
            for sz_ in (-1, 1): gauge(c + rot @ Vector((sx_ * w * 0.5, -0.020, sz_ * hh * 0.5)), rot, 0.030)

    def panel(c, w, hh, deg):
        c = Vector(c); R = tilt(deg)
        h.rbox(b, c, w, 0.035, hh, 0.02, G_SEAM, rot=R)                                                                     # доска
        return c + R @ Vector((0, -0.035, 0)), R                                                                             # лицевая плоскость

    def shield(yf, yb_, z, w, rise=0.03):
        """Противобликовый козырёк над доской: выпуклая пластина с резиновой кромкой."""
        arc = lambda y, dz: [Vector((x, y, z + dz + rise * (1 - (x / w) ** 2))) for x in [w * (2 * k / 12 - 1) for k in range(13)]]
        rr = [arc(y, 0.0) + list(reversed(arc(y, -0.016))) for y in (yf, yb_)]
        b.loft(rr, G_DARK, cap0=G_DARK, cap1=G_DARK)
        h.path_tube(b, [p + Vector((0, 0, -0.004)) for p in arc(yb_, 0.0)], 0.011, G_DARK, 8)

    def console(xc, y0, y1, z, hx=0.055):
        h.rbox(b, Vector((xc, (y0 + y1) / 2, z - 0.10)), hx, (y0 - y1) / 2, 0.10, 0.015, G_COCK)
        h.box(b, Vector((xc, (y0 + y1) / 2, z + 0.002)), hx - 0.006, (y0 - y1) / 2 - 0.006, 0.003, G_SEAM)
        n_ = int((y0 - y1) / 0.07)
        for i in range(n_):
            yy = y1 + (i + 0.5) * (y0 - y1) / n_
            for k in (-1, 0, 1):
                p = Vector((xc + k * hx * 0.55, yy, z + 0.005))
                if (i + k) % 3 == 0: h.revolve(b, p, (0, 0, 1), [(0, 0.010), (0.012, 0.009), (0.014, 0.0)], G_DARK, 8)   # ручка
                else: h.tube(b, p, p + Vector((0, 0.004, 0.020)), 0.0028, G_METAL, 6)                                      # тумблер

    def seat(c, w=0.23, ang=12.0):
        c = Vector(c); R = tilt(ang)
        h.rbox(b, c + Vector((0, 0.24, 0.06)), w, 0.20, 0.05, 0.02, G_COCK)                                                  # чашка
        h.rbox(b, c + Vector((0, 0.25, 0.13)), w - 0.03, 0.19, 0.026, 0.02, G_STRAP)                                         # подушка сиденья
        h.rbox(b, c + R @ Vector((0, 0.08, 0.43)), w + 0.012, 0.025, 0.43, 0.02, G_COCK, rot=R)                               # бронеспинка
        h.rbox(b, c + R @ Vector((0, 0.145, 0.38)), w - 0.035, 0.035, 0.27, 0.025, G_STRAP, rot=R)                            # подушка спинки
        h.rbox(b, c + R @ Vector((0, 0.10, 0.85)), 0.135, 0.025, 0.11, 0.02, G_COCK, rot=R)                                   # заголовник
        h.rbox(b, c + R @ Vector((0, 0.165, 0.86)), 0.105, 0.04, 0.075, 0.03, G_STRAP, rot=R)                                 # подушка заголовника
        for sx in (1, -1):
            h.rbox(b, c + R @ Vector((sx * (w + 0.02), 0.14, 0.32)), 0.014, 0.085, 0.27, 0.01, G_COCK, rot=R)                 # боковины
            h.rbox(b, c + Vector((sx * (w + 0.02), 0.24, 0.13)), 0.014, 0.20, 0.075, 0.01, G_COCK)
            h.tube(b, c + R @ Vector((sx * 0.13, 0.03, -0.10)), c + R @ Vector((sx * 0.13, 0.03, 1.00)), 0.018, G_METAL, 8)    # направляющие
            h.tube(b, c + R @ Vector((sx * 0.13, 0.03, -0.10)), c + Vector((sx * 0.13, 0.32, -0.04)), 0.014, G_METAL, 8)     # амортизатор

    def harness(c, w=0.23, ang=12.0):
        """Подвесная система поверх фигуры: плечевые ремни через плечи к замку, поясные от боковин к замку."""
        c = Vector(c); R = tilt(ang); up = Vector((0, -math.sin(math.radians(ang)), math.cos(math.radians(ang)))); fw = Vector((0, math.cos(math.radians(ang)), math.sin(math.radians(ang))))
        hip = c + Vector((0, 0.27, 0.17)); sh = hip + up * 0.50; bk = hip + up * 0.12 + fw * 0.135
        axis = lambda p: hip + up * (p - hip).dot(up)
        nr = lambda p: ((p - axis(p)).normalized() if (p - axis(p)).length > 1e-4 else fw)
        for sx in (1, -1):
            pts = [c + R @ Vector((sx * 0.08, 0.17, 0.70)), sh + Vector((sx * 0.085, 0, 0)) + up * 0.072 - fw * 0.02, sh + Vector((sx * 0.09, 0, 0)) + fw * 0.07 + up * 0.02,
                   hip + up * 0.36 + fw * 0.118 + Vector((sx * 0.08, 0, 0)), bk + Vector((sx * 0.025, 0, 0.03))]
            h.bar(b, pts, 0.044, 0.006, G_BELT, nr)
            h.bar(b, [c + Vector((sx * (w - 0.01), 0.20, 0.17)), hip + up * 0.05 + fw * 0.13 + Vector((sx * 0.13, 0, 0)), bk + Vector((sx * 0.03, 0, -0.02))], 0.05, 0.006, G_BELT, nr)
        h.revolve(b, bk, fw, [(0, 0.042), (0.012, 0.040), (0.016, 0.0)], G_METAL, 16)                                        # замок

    SG = (0, 2.78, 1.42); SP = (0, 1.60, 1.74)                                                         # места в осях Ми-28
    root = b; parts = []
    for nm_, off_ in (('g', Vector((0, 2.05, -0.48))), ('p', Vector((0, 1.56, 0.02)))):      # кабины Ми-24 ниже Ми-28: кресла опущены, заголовники под крышей
        b = B()
        if nm_ == 'g':
            h.rbox(b, Vector((0, 3.00, 1.40)), 0.44, 0.55, 0.02, 0.01, G_COCK); seat(SG); harness(SG)
            f, R = panel((0, 3.47, 1.88), 0.36, 0.125, -14)
            for sx in (1, -1): mfd(f + R @ Vector((sx * 0.19, 0, 0.0)), R)
            for zz in (0.06, -0.05): gauge(f + R @ Vector((0, 0, zz)), R, 0.024)
            for sx in (1, -1): gauge(f + R @ Vector((sx * 0.315, 0, 0.06)), R, 0.020); gauge(f + R @ Vector((sx * 0.315, 0, -0.05)), R, 0.020)
            shield(3.50, 3.31, 2.01, 0.37)
            h.tube(b, (0, 3.36, 2.03), (0, 3.29, 2.19), 0.036, G_DARK, 12)                                                         # колонка прицела
            E = tilt(-8); h.rbox(b, Vector((0, 3.25, 2.25)), 0.075, 0.075, 0.055, 0.02, G_DARK, rot=E)                               # блок окуляра
            for sx in (1, -1):
                h.revolve(b, Vector((sx * 0.033, 3.18, 2.26)), (0, -1, 0), [(0, 0.024), (0.025, 0.026), (0.03, 0.020), (0.02, 0.016)], G_DARK, 12)   # наглазники
                h.tube(b, (0, 3.29, 2.14), (sx * 0.16, 3.21, 2.03), 0.014, G_DARK, 8)                                                # рычаги к рукояткам
                h.tube(b, (sx * 0.16, 3.21, 2.03), (sx * 0.16, 3.19, 1.88), 0.019, G_DARK, 10)                                        # рукоятки
                h.revolve(b, Vector((sx * 0.16, 3.21, 2.03)), (0, 0, 1), [(0, 0.022), (0.02, 0.020), (0.03, 0.0)], G_DARK, 10)
                h.rbox(b, Vector((sx * 0.16, 3.215, 1.97)), 0.006, 0.008, 0.012, 0.004, G_METAL)                                     # кнопка
            h.rbox(b, Vector((0, 3.24, 2.315)), 0.06, 0.03, 0.012, 0.01, G_STRAP)                                                    # налобник
            for sx in (1, -1):
                console(sx * 0.37, 3.28, 2.86, 1.66)
                for k in (-1, 1): h.rbox(b, Vector((sx * 0.13 + k * 0.035, 3.52, 1.50)), 0.03, 0.06, 0.012, 0.008, G_METAL, rot=tilt(-50))   # педали
                h.tube(b, (sx * 0.13, 3.57, 1.42), (sx * 0.13, 3.53, 1.50), 0.012, G_METAL, 8)
            h.rbox(b, Vector((0, 2.55, 1.74)), 0.30, 0.035, 0.22, 0.02, G_COCK)                                                       # переборка: блоки
            for xx, zz in ((-0.16, 1.80), (0.12, 1.66), (0.14, 1.86)): h.rbox(b, Vector((xx, 2.60, zz)), 0.09, 0.03, 0.06, 0.01, G_SEAM)
            h.rbox(b, Vector((0.44, 3.02, 1.76)), 0.012, 0.055, 0.016, 0.008, G_HANDLE)                                             # сброс двери оператора (левая)
            h.crew(b, SG, [(-0.16, 3.19, 1.93), (0.16, 3.19, 1.93)], [(-0.13, 3.50, 1.51), (0.13, 3.50, 1.51)])
        else:
            h.rbox(b, Vector((0, 1.84, 1.72)), 0.44, 0.52, 0.02, 0.01, G_COCK); seat(SP, 0.24); harness(SP, 0.24)
            f, R = panel((0, 2.20, 2.22), 0.38, 0.125, -15)
            for sx in (1, -1): mfd(f + R @ Vector((sx * 0.185, 0, 0.0)), R)
            for zz in (0.07, -0.02): gauge(f + R @ Vector((0, 0, zz)), R, 0.024)
            gauge(f + R @ Vector((0, 0, -0.09)), R, 0.018)
            for sx in (1, -1): gauge(f + R @ Vector((sx * 0.33, 0, 0.06)), R, 0.021); gauge(f + R @ Vector((sx * 0.33, 0, -0.05)), R, 0.021)
            shield(2.25, 2.08, 2.35, 0.38)
            h.rbox(b, Vector((0, 2.15, 2.415)), 0.07, 0.06, 0.03, 0.012, G_DARK)                                                     # ИЛС: проектор
            C_ = tilt(32); hc_ = Vector((0, 2.17, 2.52))
            h.box(b, hc_, 0.075, 0.002, 0.060, G_GLASS, rot=C_)                                                                     # стекло ИЛС
            for sx in (1, -1): h.bar(b, [Vector((sx * 0.08, 2.13, 2.43)), hc_ + C_ @ Vector((sx * 0.08, 0, 0.062))], 0.008, 0.008, G_DARK, lambda p: Vector((0, -1, 0)))
            h.bar(b, [hc_ + C_ @ Vector((-0.08, 0, 0.064)), hc_ + C_ @ Vector((0.08, 0, 0.064))], 0.008, 0.008, G_DARK, lambda p: Vector((0, -1, 0)))
            h.revolve(b, Vector((0, 2.04, 1.725)), (0, 0, 1), [(0, 0.06), (0.03, 0.05), (0.10, 0.022)], G_DARK, 12)                 # чехол ручки
            h.path_tube(b, [Vector((0, 2.04, 1.80)), Vector((0, 2.06, 1.93)), Vector((0, 2.09, 1.97))], 0.014, G_DARK, 8)          # ручка циклического шага
            h.rbox(b, Vector((0, 2.10, 2.02)), 0.022, 0.03, 0.05, 0.018, G_DARK, rot=tilt(-15))
            h.rbox(b, Vector((0, 2.13, 2.01)), 0.006, 0.008, 0.012, 0.004, G_METAL); h.revolve(b, Vector((0, 2.10, 2.07)), (0, 0, 1), [(0, 0.008), (0.006, 0.0)], G_LENS_R, 8)
            h.tube(b, (-0.305, 1.62, 1.84), (-0.305, 1.88, 1.97), 0.016, G_DARK, 8)                                                # шаг-газ
            h.rbox(b, Vector((-0.305, 1.93, 1.99)), 0.024, 0.06, 0.026, 0.015, G_DARK, rot=tilt(26))
            h.revolve(b, Vector((-0.305, 1.62, 1.84)), (1, 0, 0), [(-0.03, 0.035), (0.03, 0.035)], G_METAL, 10, cap0=G_METAL, cap1=G_METAL)
            for sx in (1, -1):
                console(sx * 0.38, 2.08, 1.56, 1.98, 0.05)
                for k in (-1, 1): h.rbox(b, Vector((sx * 0.13 + k * 0.035, 2.36, 1.80)), 0.03, 0.06, 0.012, 0.008, G_METAL, rot=tilt(-50))
                h.tube(b, (sx * 0.13, 2.41, 1.72), (sx * 0.13, 2.37, 1.80), 0.012, G_METAL, 8)
            h.rbox(b, Vector((0, 1.34, 2.05)), 0.32, 0.04, 0.24, 0.02, G_COCK)
            h.rbox(b, Vector((0.46, 1.86, 2.06)), 0.012, 0.055, 0.016, 0.008, G_HANDLE)                                              # сброс двери лётчика (правая)
            h.crew(b, SP, [(-0.305, 1.93, 2.00), (0.0, 2.10, 2.02)], [(-0.13, 2.34, 1.81), (0.13, 2.34, 1.81)])
        ob = h.outward(b.finish(f'cab_{nm_}', sharp_deg=35))
        ob.data.transform(Matrix.Translation(off_) @ Matrix.Diagonal((1.08, 1.0, 1.0, 1.0))); ob.data.update(); parts.append(ob)
    h.rbox(root, Vector((0, 4.10, 1.60)), 0.30, 0.04, 0.30, 0.02, G_COCK)                                                    # перегородка за оператором
    return parts


def armour_windows(body):
    """Бронеплиты бортов кабин (накладки по обшивке), окна десантной кабины, ступеньки и поручни."""
    h.bvh_ready([body]); out = []
    for sx in (1, -1):
        def cast(u, v, sx=sx, y0=4.55, y1=5.40, z0=0.92, z1=1.30):
            return Vector((sx * 2.0, y0 + (y1 - y0) * u, z0 + (z1 - z0) * v)), Vector((-sx, 0, 0))
        out.append(h.patch(f'arm_g{sx}', cast, 6, 4, lift=0.002, th=0.014))
        def cast2(u, v, sx=sx):
            return Vector((sx * 2.0, 2.95 + 1.15 * u, 1.40 + 0.52 * v)), Vector((-sx, 0, 0))
        out.append(h.patch(f'arm_p{sx}', cast2, 8, 4, lift=0.002, th=0.014))
        for y in (0.70, 0.22, -0.26):
            def cw(u, v, sx=sx, y=y): return Vector((sx * 2.0, y - 0.13 + 0.26 * u, 1.80 + 0.24 * v)), Vector((-sx, 0, 0))
            out.append(h.patch(f'win{sx}{y}', cw, 2, 2, lift=0.003, th=0.008, mat=G_GLASS))
            def cf(u, v, sx=sx, y=y): return Vector((sx * 2.0, y - 0.16 + 0.32 * u, 1.77 + 0.30 * v)), Vector((-sx, 0, 0))
            out.append(h.patch(f'wfr{sx}{y}', cf, 2, 2, lift=0.001, th=0.010, mat=G_SEAM))
    b = B()
    for sx in (1, -1):
        for (y, z) in ((3.70, 1.10), (3.40, 1.55), (2.40, 1.00), (2.40, 1.55)):                  # ступеньки-откидные и поручни
            p, n = h.ray(Vector((sx * 2.0, y, z)), Vector((-sx, 0, 0)))
            if p is None: continue
            h.rbox(b, p + Vector((sx * 0.05, 0, 0)), 0.05, 0.09, 0.01, 0.005, G_METAL)
        p, n = h.ray(Vector((sx * 2.0, 2.10, 2.40)), Vector((-sx, 0, 0)))
        if p is not None: h.path_tube(b, [p + Vector((0, 0.12, 0)), p + Vector((sx * 0.05, 0.10, 0)), p + Vector((sx * 0.05, -0.10, 0)), p + Vector((0, -0.12, 0))], 0.01, G_METAL, 6)
    out.append(h.outward(b.finish('steps', sharp_deg=35)))
    return out


def details(body):
    out = rotors() + turret()
    b = B(); out.append(swash_static(b)); nose_pods(b); pitot(b)
    gb = {1: B(), -1: B()}; gear_fairings(gb); out += [h.outward(gb[sx].finish(f'gfair_{"r" if sx > 0 else "l"}', sharp_deg=35)) for sx in (1, -1)]
    eb = {1: B(), -1: B()}; engines(b, eb); wb = {1: B(), -1: B()}; wings(wb); tb = B(); ant, ant_t = tail(tb, b)
    out.append(h.outward(b.finish('det', sharp_deg=35))); out += [ant, ant_t, h.outward(tb.finish('tail_det', sharp_deg=35))]
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'; out.append(h.outward(eb[sx].finish(f'eng_{sn}_det', sharp_deg=35))); out.append(h.outward(wb[sx].finish(f'wpyl_{sn}', sharp_deg=35)))
    cb = B(); extra = cockpits(cb); out.append(h.join([h.outward(cb.finish('cockpit', sharp_deg=35))] + extra, 'cockpit'))
    out += armour_windows(body)
    return out
