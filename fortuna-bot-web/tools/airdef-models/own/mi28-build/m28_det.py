# m28_det.py - детали своего Ми-28Н: пятилопастный несущий винт с автоматом перекоса, надвтулочная РЛС (шар на неподвижной колонке),
# X-образный рулевой винт справа на киле (две пары лопастей в двух плоскостях), подвижная пушечная установка с 2А42 и патронными коробами,
# ТОЭС под носом и антенна в носу, ПЗУ и ЭВУ двигателей, пилоны (по 2 на крыло) и контейнеры УВ-26 на законцовках, хвост, антенны, огни,
# кабины тандемом (кресла, доски, ручки, экипаж), ступеньки.
# Замеры - референсная модель в метрах (_ref/parts.json: шар ТОЭС 142, антенна носа 8, ствол 389, короба 378/379, ЭВУ 446/447, рулевой винт 193/238).
import math
import bpy
from mathutils import Vector, Matrix
import hkit as h
from hkit import (G_SKIN, G_METAL, G_DARK, G_GLASS, G_TYRE, G_COCK, G_STRAP, G_SCREEN, G_BELT, G_HANDLE, G_SEAM, G_DUCT, G_LENS_R, G_LENS_G, G_LENS_W)
from modelkit import B
import m28_geo as g

DROOP = 0.06                     # провис концов лопастей в полёте; стоянка - отдельной сборкой
R_ROT = 8.60                     # радиус несущего винта (Ø 17,2 м)
SW_Z = 3.40                      # верхнее (вращающееся) кольцо автомата перекоса
RADAR_C = Vector((0.0, 0.0, 4.70))
RADAR_R = 0.44


def rotors():
    out = []
    rr = h.rotor_head('rotor', g.HUB, 5, R_ROT, 0.67, g.HUB.z + 0.20, 3.20, 0.30, cw=1, droop=DROOP, twist=-7.0, phase=math.radians(18), sw_z=SW_Z, tip='swept', tc=0.12,
                      cap=None, split=True)
    b = B(); h.tube(b, (g.HUB.x, g.HUB.y, 3.16), (g.HUB.x, g.HUB.y, g.HUB.z - 0.08), 0.12, G_METAL, 20)                              # вал от палубы до втулки
    ph = math.radians(90); d = Vector((math.cos(ph), math.sin(ph), 0))
    h.path_tube(b, [Vector((0, 0, SW_Z + 0.03)) + d * 0.30, Vector((0, 0, SW_Z + 0.12)) + d * 0.22, Vector((0, 0, SW_Z + 0.14)) + d * 0.13], 0.022, G_METAL, 8)   # шлиц-шарнир
    ex = h.outward(b.finish('rotor_x', sharp_deg=35)); r = h.join([rr[0], ex], 'rotor'); r['hub'] = [g.HUB.x, g.HUB.y, g.HUB.z]
    out.append(r); out += rr[1:]
    g.PARTS['rotor'] = dict(pivot=g.HUB.copy(), axis=Vector((0, 0, -1)), range=(0.0, 360.0), kind='spin', note='несущий винт: вращение вокруг вертикали через центр втулки, по часовой сверху')
    for k in range(5): g.PARTS[f'rotor_b{k + 1}']['note'] += '; отдельный объект - может отломиться у шарнира'
    # X-образный рулевой винт: две пары лопастей, плоскости разнесены по оси на 0,18 м, угол между парами ≈ 55° (фото 06, реф. 193 / 238)
    ax = Vector((1, 0, 0)); c1 = g.TR_C + ax * 0.09; c2 = g.TR_C - ax * 0.09
    t1 = h.tail_rotor('trotor', c1, ax, 2, 1.92, 0.24, cw=1, r0=0.18, phase=math.radians(62), hub_r=0.12, split=True)
    t2 = h.tail_rotor('trotor2', c2, ax, 2, 1.92, 0.24, cw=1, r0=0.18, phase=math.radians(117), hub_r=0.11, split=True)
    for k, o in enumerate(t2[1:]):
        old = o.name; o.name = f'trotor_b{k + 3}'; D = g.PARTS.pop(old); D['parent'] = 'trotor'; D['note'] = D['note'].replace(f'лопасть {k + 1}', f'лопасть {k + 3}')
        g.PARTS[o.name] = D
    b = B(); h.tube(b, c2 - ax * 0.05, c1, 0.06, G_METAL, 14)                                                                     # общий вал двух ступиц
    tx = h.outward(b.finish('trotor_x', sharp_deg=35))
    tr = h.join([t1[0], t2[0], tx], 'trotor'); tr['hub'] = list(g.TR_C)
    out += [tr] + t1[1:] + t2[1:]
    g.PARTS['trotor'] = dict(pivot=g.TR_C.copy(), axis=ax.copy(), range=(0.0, 360.0), kind='spin', note='рулевой винт справа на киле (X-образный, 4 лопасти в двух плоскостях): ось поперёк')
    return out


def radar():
    """Надвтулочная РЛС: неподвижная колонка внутри полого вала, переходник и сферический обтекатель антенны (не вращается с винтом)."""
    b = B(); top = g.HUB.z + 0.20
    h.tube(b, (0, 0, top - 0.10), (0, 0, RADAR_C.z - RADAR_R * 0.85), 0.075, G_METAL, 16)
    h.revolve(b, Vector((0, 0, top + 0.02)), (0, 0, 1), [(0, 0.15), (0.06, 0.15), (0.10, 0.11), (0.14, 0.08)], G_METAL, 20, cap0=G_METAL)
    h.revolve(b, Vector((0, 0, RADAR_C.z - RADAR_R - 0.10)), (0, 0, 1), [(0, 0.09), (0.06, 0.16), (0.10, 0.20), (0.12, 0.20)], G_SKIN, 24, cap0=G_SKIN)
    prof = [(RADAR_R * math.cos(t), RADAR_R * math.sin(t)) for t in [math.radians(a) for a in range(-90, 91, 10)]]
    prof = [(z, max(r, 0.0)) for r, z in prof]
    h.revolve(b, RADAR_C, (0, 0, 1), [(z, r) for z, r in prof], G_SKIN, 36)
    for zz in (-0.05, 0.05): h.revolve(b, RADAR_C + Vector((0, 0, zz)), (0, 0, 1), [(0, RADAR_R + 0.004), (0.012, RADAR_R + 0.004)], G_SEAM, 36)    # стыки секций обтекателя
    return h.outward(b.finish('radar', sharp_deg=35))


def swash_static(b):
    """Невращающееся кольцо автомата перекоса (своим объектом swash - наклоняется) и три гидроусилителя из обтекателя редуктора."""
    c = Vector((g.HUB.x, g.HUB.y, SW_Z - 0.075)); sb = B()
    h.revolve(sb, c, (0, 0, 1), [(-0.03, 0.40), (0.03, 0.40), (0.035, 0.30), (0.035, 0.15), (-0.03, 0.15), (-0.03, 0.40)], G_METAL, 28)
    sw = h.outward(sb.finish('swash', sharp_deg=35))
    g.PARTS['swash'] = dict(pivot=c.copy(), axis=Vector((1, 0, 0)), range=(-6.0, 6.0), kind='tilt', axis2=Vector((0, 1, 0)), range2=(-6.0, 6.0),
                            note='тарелка автомата перекоса: наклон вокруг x и y (axis2); тяги к лопастям и верхнее кольцо - на втулке')
    h.revolve(b, Vector((c.x, c.y, 3.10)), (0, 0, 1), [(0, 0.28), (0.06, 0.24), (0.12, 0.18)], G_METAL, 24, cap0=G_METAL)
    for ph in (90, 210, 330):
        d = Vector((math.cos(math.radians(ph)), math.sin(math.radians(ph)), 0))
        h.tube(b, c + d * 0.36 + Vector((0, 0, -0.03)), c + d * 0.40 + Vector((0, 0, -0.17)), 0.028, G_METAL, 10)
        h.tube(b, c + d * 0.40 + Vector((0, 0, -0.17)), c + d * 0.42 + Vector((0, 0, -0.30)), 0.045, G_METAL, 12)
    return sw


T_PIV = Vector((0.0, 3.10, 0.84))            # ось поворота установки НППУ-28 (вертикаль)
G_PIV = Vector((0.0, 3.18, 0.56))            # ось качания пушки


def turret():
    """НППУ-28: поворотная часть с патронными коробами по бортам (рысканье ±110°) и качающаяся 2А42 (+13 / -40°)."""
    out = []; b = B(); T = T_PIV
    h.revolve(b, T + Vector((0, 0, 0.10)), (0, 0, -1), [(0, 0.34), (0.06, 0.34), (0.10, 0.30), (0.16, 0.22), (0.18, 0.10), (0.185, 0.0)], G_SKIN, 32, cap0=G_SKIN)   # погон и башенка
    for sx in (1, -1):                                                                                                         # патронные короба (реф. 378 / 379)
        h.rbox(b, Vector((sx * 0.34, 3.15, 0.58)), 0.17, 0.66, 0.19, 0.03, G_SKIN)
        for k in range(3): h.box(b, Vector((sx * 0.512, 2.82 + k * 0.33, 0.58)), 0.004, 0.012, 0.17, G_SEAM)              # рёбра короба
        h.path_tube(b, [Vector((sx * 0.20, 3.40, 0.62)), Vector((sx * 0.12, 3.30, 0.60)), Vector((sx * 0.08, 3.18, 0.58))], 0.03, G_METAL, 8)   # рукава подачи
        h.rbox(b, Vector((sx * 0.14, 3.18, 0.72)), 0.03, 0.12, 0.13, 0.01, G_METAL)                                            # щёки цапф
    h.rbox(b, Vector((0, 2.72, 0.70)), 0.18, 0.18, 0.12, 0.03, G_SKIN)
    out.append(h.outward(b.finish('turret', sharp_deg=35)))
    b = B(); P = G_PIV
    h.rbox(b, P + Vector((0, -0.18, 0.0)), 0.08, 0.40, 0.09, 0.02, G_DARK)                                                       # ствольная коробка
    h.tube(b, P + Vector((-0.11, 0, 0)), P + Vector((0.11, 0, 0)), 0.035, G_METAL, 10)
    h.revolve(b, P + Vector((0, 0.22, -0.01)), (0, 1, 0), [(0, 0.07), (0.20, 0.07), (0.24, 0.05), (2.00, 0.038), (2.02, 0.0)], G_DARK, 18, cap0=G_DARK)   # ствол до y 5,4
    h.revolve(b, P + Vector((0, 2.05, -0.01)), (0, 1, 0), [(0, 0.03), (0.06, 0.05), (0.16, 0.05), (0.17, 0.028), (0.18, 0.0)], G_DARK, 16, cap0=G_DARK)   # дульный тормоз
    for k in range(4): h.box(b, P + Vector((0, 2.11 + k * 0.03, 0.045)), 0.028, 0.008, 0.012, G_METAL)
    h.tube(b, P + Vector((0, 0.20, 0.09)), P + Vector((0, 0.85, 0.07)), 0.016, G_METAL, 8)                                      # газоотвод
    out.append(h.outward(b.finish('gun', sharp_deg=35)))
    g.PARTS['turret'] = dict(pivot=T.copy(), axis=Vector((0, 0, 1)), range=(-110.0, 110.0), note='установка НППУ-28: поворот вокруг вертикали; плюс - ствол влево')
    g.PARTS['gun'] = dict(pivot=P.copy(), axis=Vector((1, 0, 0)), range=(-40.0, 13.0), parent='turret', note='качающаяся часть 2А42: ось поперёк; плюс - ствол вверх (+13 / -40)')
    return out


S_C = Vector((0.04, 4.30, 1.12))


def sight():
    """ТОЭС под носом: шейка в корпусе, шар (sight) поворачивается по азимуту; окна - тёмное стекло и линза дальномера."""
    b = B(); h.revolve(b, S_C + Vector((0, 0, 0.14)), (0, 0, 1), [(0, 0.19), (0.10, 0.20), (0.20, 0.22), (0.24, 0.0)], G_SKIN, 28, cap0=G_SKIN)
    neck = h.outward(b.finish('sneck', sharp_deg=35))
    b = B(); h.revolve(b, S_C, (0, 0, 1), [(-0.22, 0.0), (-0.20, 0.10), (-0.13, 0.19), (-0.05, 0.225), (0.05, 0.225), (0.12, 0.19), (0.16, 0.15)], G_SKIN, 32, cap1=G_SKIN)
    for k, (dx, dz, r) in enumerate(((-0.07, 0.03, 0.065), (0.07, 0.03, 0.065), (0.0, -0.09, 0.045))):
        m = G_GLASS if k < 2 else G_LENS_W
        h.revolve(b, S_C + Vector((dx, 0.205, dz)), (0, 1, 0), [(0, r), (0.02, r), (0.025, 0.0)], m, 20, cap0=m)
    sb = h.outward(b.finish('sight', sharp_deg=35))
    g.PARTS['sight'] = dict(pivot=S_C.copy(), axis=Vector((0, 0, 1)), range=(-110.0, 110.0), kind='sight', note='шар ТОЭС: поворот по азимуту вокруг вертикали (плюс - влево)')
    return neck, sb


def nose(b):
    """Носовой обтекатель антенны наведения (цилиндр с куполом, реф. 8), ПВД, стеклоочистители."""
    c = Vector((0.08, 4.78, 1.80))
    h.revolve(b, c, (0, 1, 0), [(0, 0.17), (0.32, 0.17), (0.40, 0.155), (0.47, 0.11), (0.52, 0.05), (0.53, 0.0)], G_SKIN, 28, cap0=G_SKIN)
    h.revolve(b, c + Vector((0, 0.30, 0)), (0, 1, 0), [(0, 0.173), (0.015, 0.173)], G_SEAM, 28)
    p0 = Vector((-0.30, 4.40, 1.92)); p1 = Vector((-0.30, 5.55, 1.93))                                                     # ПВД на левом борту носа
    h.tube(b, p0 + Vector((0.05, -0.12, 0.0)), p0 + Vector((0, 0.30, 0)), 0.03, G_SKIN, 10); h.tube(b, p0 + Vector((0, 0.30, 0)), p1, 0.015, G_METAL, 10, r1=0.010)
    for k, row in enumerate((g.GUN_CAN[0], g.PIL_CAN[0])):                                                                  # стеклоочистители на лобовых
        y, zs = row[0], row[1]
        h.tube(b, (0.0, y + 0.05, zs + 0.02), (0.0, y - 0.15 * row[5], zs + 0.22), 0.008, G_DARK, 6)


def engines(b, eb, body):
    h.bvh_ready([body])
    """ПЗУ (кольцевой вход вокруг кока), ЭВУ - экранно-выхлопные устройства с выходом вниз-наружу (реф. 446 / 447), жалюзи, ВСУ."""
    for sx in (1, -1):
        e = eb[sx]; c = Vector((sx * 0.98, 0.46, 2.55))
        h.revolve(e, c, (0, 1, 0), [(-0.10, 0.41), (0.0, 0.445), (0.05, 0.45), (0.10, 0.43), (0.12, 0.39), (0.08, 0.36), (-0.10, 0.36)], G_SKIN, 40, cap0=None)   # обечайка ПЗУ
        h.revolve(e, c + Vector((0, -0.06, 0)), (0, 1, 0), [(0, 0.37), (0.12, 0.37)], G_DARK, 40)                              # кольцевой канал
        for k in range(10):
            ph = 2 * math.pi * k / 10; d = Vector((math.cos(ph), 0, math.sin(ph)))
            h.box(e, c + Vector((0, 0.02, 0)) + d * 0.40, 0.006, 0.08, 0.035, G_METAL, rot=Matrix.Rotation(ph, 3, 'Y'))      # стойки обечайки
        # ЭВУ: короб от торца гондолы назад, расширяется и уходит наружу; выход - тёмный, вниз-наружу
        rings = []
        for i in range(9):
            t = i / 8; y = -2.10 - 1.42 * t; xc = sx * (1.08 + 0.26 * t * t); top = 2.86 - 0.04 * t; bot = 2.18 - 0.14 * t
            hw = 0.17 + 0.05 * t; rings.append(h.sec_pts(y, top, bot, hw, hw + 0.03, 4.0, 4.0, 28, xc))
        e.loft(rings, G_SKIN, cap0=G_SKIN, cap1=G_DUCT)
        o = Vector((sx * 1.40, -3.25, 2.12)); a = Vector((sx * 0.55, -0.35, -0.75)).normalized()
        h.revolve(e, o, a, [(-0.10, 0.16), (0.03, 0.17), (0.05, 0.15), (-0.05, 0.14)], G_DUCT, 24)                            # насадок выхода
        h.revolve(e, o + a * 0.01, -a, [(0, 0.14), (0.12, 0.10), (0.13, 0.0)], G_DARK, 20, cap1=G_DARK)                       # копоть в глубине
        for k in range(5): h.box(e, Vector((sx * (1.10 + 0.03 * k), -2.45 - k * 0.18, 2.88 - 0.008 * k)), 0.10, 0.05, 0.006, G_DARK)   # жалюзи подсоса
        h.fx_point(f'fx_eng_{"r" if sx > 0 else "l"}', o + a * 0.12)
        for k in range(6):
            q, n = h.ray(Vector((sx * 2.5, -0.40 - k * 0.12, 2.60)), Vector((-sx, 0, 0)))
            if q is not None: h.box(e, q + Vector((sx * 0.002, 0, 0)), 0.004, 0.035, 0.14, G_DARK)                            # жалюзи гондолы
    for sx in (1, -1):
        for k in range(5):
            q, n = h.ray(Vector((sx * 0.28, -1.95 - k * 0.10, 5.0)), Vector((0, 0, -1)))
            if q is not None: h.box(b, q + Vector((0, 0, 0.002)), 0.12, 0.03, 0.004, G_DARK)                               # жалюзи на палубе за редуктором
    h.revolve(b, Vector((0, -3.30, 2.70)), (0, -1, 0.35), [(0, 0.10), (0.10, 0.10), (0.11, 0.09)], G_DUCT, 16)               # выход ВСУ
    h.revolve(b, Vector((0, -3.30, 2.70)) + Vector((0, -1, 0.35)).normalized() * 0.1, (0, 1, -0.35), [(0, 0.085), (0.08, 0.08)], G_DARK, 16)


def wings(wb):
    """Пилоны с балочными держателями: внутренний x 1,78, внешний x 2,45 (реф.); контейнеры УВ-26 на законцовках; БАНО."""
    for sx in (1, -1):
        b = wb[sx]
        for i, x in enumerate((1.78, 2.40)):
            p, ch = g.wing_pt(sx, x, 0.45); bot = p - Vector((0, 0, 0.07))
            h.rbox(b, bot + Vector((0, -0.05, -0.12)), 0.05, 0.62, 0.14, 0.04, G_SKIN)                      # пилон
            h.rbox(b, bot + Vector((0, -0.05, -0.29)), 0.06, 0.50, 0.04, 0.02, G_METAL)                     # балочный держатель БДЗ
            for sy in (1, -1):
                h.tube(b, bot + Vector((0, -0.05 + sy * 0.32, -0.31)), bot + Vector((sx * 0.12, -0.05 + sy * 0.32, -0.37)), 0.012, G_METAL, 6)
                h.tube(b, bot + Vector((0, -0.05 + sy * 0.32, -0.31)), bot + Vector((-sx * 0.12, -0.05 + sy * 0.32, -0.37)), 0.012, G_METAL, 6)
            g.STATIONS[f'st{"r" if sx > 0 else "l"}{i}'] = bot + Vector((0, -0.05, -0.38))
        tip, ch = g.wing_pt(sx, 2.52, 0.50)
        h.revolve(b, tip + Vector((sx * 0.10, 0.55, -0.02)), (0, -1, 0), [(0, 0.0), (0.12, 0.09), (0.30, 0.11), (1.05, 0.11), (1.10, 0.08), (1.12, 0.0)], G_SKIN, 20)   # контейнер УВ-26
        for k in range(4): h.revolve(b, tip + Vector((sx * 0.10, -0.40 + k * 0.08, -0.12)), (0, 0, -1), [(0, 0.025), (0.003, 0.025)], G_DARK, 10, cap1=G_DARK)
        h.rbox(b, tip + Vector((sx * 0.04, 0.0, 0.0)), 0.05, 0.40, 0.04, 0.015, G_SKIN)
        h.revolve(b, tip + Vector((sx * 0.10, 0.66, -0.02)), (0, 1, 0), [(0, 0.03), (0.025, 0.03), (0.04, 0.0)], G_LENS_G if sx > 0 else G_LENS_R, 12)   # БАНО


def tail(b, bd):
    # редуктор рулевого винта: обтекатель на вершине киля справа до ступицы
    h.revolve(b, Vector((0.05, g.TR_C.y, g.TR_C.z)), (1, 0, 0), [(0.0, 0.20), (0.18, 0.20), (0.32, 0.16), (0.42, 0.10), (0.44, 0.0)], G_SKIN, 24, cap0=G_SKIN)
    h.rbox(b, Vector((0, -10.95, 3.85)), 0.13, 0.42, 0.14, 0.06, G_SKIN)
    ants = []
    for (x, y, hgt) in ((0.0, -4.10, 0.22), (0.0, -6.40, 0.30)):
        zt = h.Table(g.HULL)(y)[0] - 0.01
        ants.append(h.wing_obj('ant', [((x, y + 0.08, zt - 0.03), 0.22, 0.08, (0, -1, 0), (1, 0, 0)), ((x, y - 0.02, zt + hgt), 0.10, 0.08, (0, -1, 0), (1, 0, 0))], mat=G_DARK))
    for sx in (1, -1):
        h.tube(b, (sx * 0.12, -5.20, h.Table(g.HULL)(-5.20)[1] + 0.06), (sx * 0.14, -5.22, h.Table(g.HULL)(-5.20)[1] - 0.30), 0.008, G_METAL, 6)   # штыревые снизу
    h.revolve(b, Vector((0, -11.70, 3.84)), (0, -1, 0), [(0, 0.03), (0.04, 0.03), (0.05, 0.0)], G_LENS_W, 12)        # хвостовой огонь
    h.revolve(b, Vector((0, -4.90, 2.34)), (0, 0, 1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)          # проблесковый сверху
    h.revolve(bd, Vector((0, -0.6, 0.85)), (0, 0, -1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)         # и снизу
    for sx in (1, -1):                                                                                                 # кассеты АСО по бокам балки
        y = -4.30; r = h.Table(g.HULL)(y); hw = (r[2] + r[3]) / 2
        h.rbox(bd, Vector((sx * (hw + 0.05), y, (r[0] + r[1]) / 2 - 0.05)), 0.07, 0.30, 0.09, 0.02, G_METAL)
        for k in range(4): h.revolve(bd, Vector((sx * (hw + 0.05), y + (k - 1.5) * 0.12, (r[0] + r[1]) / 2 - 0.14)), (0, 0, -1), [(0, 0.03), (0.003, 0.03)], G_DARK, 10, cap1=G_DARK)
    a0 = ants[0]; a1 = h.join(ants[1:], 'ant_t')
    return a0, a1


def cockpits(b):
    def seat(c, w=0.24):
        c = Vector(c)
        h.rbox(b, c + Vector((0, 0.20, 0.08)), w, 0.20, 0.05, 0.03, G_COCK)
        rot = Matrix.Rotation(math.radians(-12), 3, 'X')
        h.rbox(b, c + Vector((0, 0.0, 0.42)), w, 0.05, 0.34, 0.04, G_COCK, rot=rot)
        h.rbox(b, c + Vector((0, 0.06, 0.60)), w * 0.9, 0.06, 0.20, 0.03, G_STRAP, rot=rot)
        h.rbox(b, c + Vector((0, -0.05, 0.86)), w * 0.6, 0.06, 0.08, 0.03, G_STRAP, rot=rot)
        for sx in (1, -1):
            h.box(b, c + Vector((sx * w * 0.45, 0.10, 0.50)), 0.025, 0.004, 0.24, G_BELT, rot=Matrix.Rotation(math.radians(-25), 3, 'X'))
            h.rbox(b, c + Vector((sx * (w + 0.02), 0.05, 0.40)), 0.012, 0.12, 0.36, 0.01, G_DARK)
        h.box(b, c + Vector((0, 0.36, 0.16)), 0.03, 0.004, 0.08, G_BELT)

    def panel(c, w, hgt, tilt, n=6):
        c = Vector(c); rot = Matrix.Rotation(math.radians(tilt), 3, 'X')
        h.rbox(b, c, w, 0.04, hgt, 0.03, G_COCK, rot=rot)
        for i in range(n):
            for j in range(2):
                p = c + rot @ Vector(((i - (n - 1) / 2) * w / (n / 2 + 0.2), -0.045, (j - 0.5) * hgt * 0.9))
                if abs(i - (n - 1) / 2) < 0.6: h.rbox(b, p, 0.06, 0.006, 0.07, 0.01, G_SCREEN, rot=rot); continue
                h.revolve(b, p, rot @ Vector((0, -1, 0)), [(0, 0.04), (0.008, 0.04), (0.008, 0.033)], G_METAL, 12)
                h.revolve(b, p + rot @ Vector((0, 0.002, 0)), rot @ Vector((0, -1, 0)), [(0, 0.033), (0.004, 0.0)], G_SCREEN, 12, cap0=G_SCREEN)
        h.rbox(b, c + rot @ Vector((0, -0.10, hgt + 0.03)), w * 0.9, 0.10, 0.03, 0.02, G_COCK, rot=rot)

    SG = (0, 2.78, 1.42); SP = (0, 1.60, 1.74)                                                         # кресла: оператор впереди-внизу, лётчик сзади-выше
    h.rbox(b, Vector((0, 3.00, 1.40)), 0.50, 0.55, 0.02, 0.01, G_COCK); h.rbox(b, Vector((0, 1.84, 1.72)), 0.56, 0.52, 0.02, 0.01, G_COCK)    # полы
    seat(SG, 0.22); seat(SP, 0.24)
    panel((0, 3.50, 1.86), 0.34, 0.14, -16)                                                             # доска оператора
    h.rbox(b, Vector((0, 3.28, 1.78)), 0.10, 0.10, 0.14, 0.03, G_COCK); h.revolve(b, Vector((0, 3.20, 1.92)), (0, -1, 0), [(0, 0.04), (0.08, 0.04), (0.09, 0.05), (0.10, 0.05)], G_DARK, 12, cap1=G_DARK)   # визир
    panel((0, 2.30, 2.22), 0.40, 0.15, -18)                                                             # доска лётчика (за кабиной оператора, выше)
    for sx in (1, -1):
        h.tube(b, (sx * 0.16, 3.12, 1.50), (sx * 0.20, 3.10, 1.64), 0.015, G_DARK, 8); h.rbox(b, Vector((sx * 0.20, 3.10, 1.67)), 0.025, 0.03, 0.05, 0.015, G_HANDLE)
        h.rbox(b, Vector((sx * 0.40, 2.90, 1.56)), 0.07, 0.36, 0.05, 0.02, G_COCK); h.rbox(b, Vector((sx * 0.44, 1.75, 1.94)), 0.07, 0.38, 0.05, 0.02, G_COCK)
        h.rbox(b, Vector((sx * 0.14, 2.08, 1.76)), 0.06, 0.10, 0.02, 0.01, G_METAL)                     # педали лётчика
    h.tube(b, (0, 1.88, 1.76), (0, 1.98, 2.02), 0.016, G_DARK, 8); h.rbox(b, Vector((0, 1.99, 2.06)), 0.03, 0.03, 0.05, 0.015, G_DARK)          # ручка
    h.tube(b, (-0.32, 1.70, 1.82), (-0.32, 1.84, 1.98), 0.016, G_DARK, 8); h.rbox(b, Vector((-0.32, 1.85, 2.01)), 0.03, 0.04, 0.03, 0.015, G_DARK)   # шаг-газ
    h.crew(b, SG, [(-0.20, 3.10, 1.67), (0.20, 3.10, 1.67)], [(-0.14, 3.32, 1.44), (0.14, 3.32, 1.44)])
    h.crew(b, SP, [(-0.32, 1.85, 2.01), (0.0, 1.99, 2.06)], [(-0.14, 2.08, 1.77), (0.14, 2.08, 1.77)])


def steps(body):
    h.bvh_ready([body]); b = B()
    for sx in (1, -1):
        for (y, z) in ((3.00, 1.20), (1.80, 1.30), (1.80, 1.80)):
            p, n = h.ray(Vector((sx * 2.0, y, z)), Vector((-sx, 0, 0)))
            if p is None: continue
            h.rbox(b, p + Vector((sx * 0.045, 0, 0)), 0.045, 0.10, 0.01, 0.005, G_METAL)
        p, n = h.ray(Vector((sx * 2.0, 1.10, 2.10)), Vector((-sx, 0, 0)))
        if p is not None: h.path_tube(b, [p + Vector((0, 0.12, 0)), p + Vector((sx * 0.05, 0.10, 0)), p + Vector((sx * 0.05, -0.10, 0)), p + Vector((0, -0.12, 0))], 0.01, G_METAL, 6)
    return h.outward(b.finish('steps', sharp_deg=35))


def details(body):
    out = rotors() + [radar()] + turret()
    nk, sb = sight(); out += [nk, sb]
    b = B(); out.append(swash_static(b)); nose(b)
    eb = {1: B(), -1: B()}; engines(b, eb, body); wb = {1: B(), -1: B()}; wings(wb); tb = B(); ant, ant_t = tail(tb, b)
    out.append(h.outward(b.finish('det', sharp_deg=35))); out += [ant, ant_t, h.outward(tb.finish('tail_det', sharp_deg=35))]
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'; out.append(h.outward(eb[sx].finish(f'eng_{sn}_det', sharp_deg=35))); out.append(h.outward(wb[sx].finish(f'wpyl_{sn}', sharp_deg=35)))
    cb = B(); cockpits(cb); out.append(h.outward(cb.finish('cockpit', sharp_deg=35)))
    out.append(steps(body))
    return out
