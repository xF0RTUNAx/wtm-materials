# m8_det.py - детали своего Ми-8: пятилопастный несущий винт с автоматом перекоса, трёхлопастный рулевой винт слева на концевой балке,
# ПЗУ на входе двигателей, ЭВУ на выхлопе, вентилятор перед редуктором, фермы подвески (3 держателя на борт) с подкосами, сдвижные двери,
# хвост (промежуточный и хвостовой редукторы, антенны, огни), кабина экипажа (кресла лётчиков, борттехник, приборная доска, экипаж), ступеньки.
# Замеры - референсная модель в метрах (_ref/parts.json: втулка 460-530, ЭВУ 6/7, ПЗУ 8-11, фермы 148, держатели 14-16, сиденья 21/22, доска 278),
# высоты + 0,36 м к замерам (клиренс по чертежу 01).
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import (G_SKIN, G_METAL, G_DARK, G_GLASS, G_TYRE, G_COCK, G_STRAP, G_SCREEN, G_BELT, G_HANDLE, G_SEAM, G_DUCT, G_LENS_R, G_LENS_G, G_LENS_W)
from modelkit import B
import m8_geo as g

DROOP = 0.10                     # провис концов лопастей в полёте; стоянка - отдельной сборкой
R_ROT = 10.65                    # радиус несущего винта (Ø 21,3 м)
SW_Z = 4.50                      # верхнее (вращающееся) кольцо автомата перекоса


def rotors():
    out = []
    rr = h.rotor_head('rotor', g.HUB, 5, R_ROT, 0.52, 5.24, 4.10, 0.40, cw=1, droop=DROOP, twist=-5.0, blade_r0=1.30, phase=math.radians(18), sw_z=SW_Z,
                      tip='square', tc=0.12, cap=None, split=True)
    b = B(); hb = g.HUB
    h.tube(b, (hb.x, hb.y, 4.10), (hb.x, hb.y, hb.z - 0.08), 0.13, G_METAL, 20)                                                         # вал от редуктора до втулки
    h.revolve(b, Vector((hb.x, hb.y, hb.z + 0.08)), (0, 0, 1), [(0, 0.30), (0.10, 0.30), (0.16, 0.24), (0.22, 0.14), (0.26, 0.0)], G_METAL, 28, cap0=G_METAL)   # колпак втулки
    for k in range(5):                                                                                                                 # гидродемпферы над рукавами (реф. 481-485)
        ph = math.radians(18) + 2 * math.pi * k / 5 + math.radians(22); d = Vector((math.cos(ph), math.sin(ph), 0))
        h.tube(b, hb + d * 0.26 + Vector((0, 0, 0.14)), hb + d * 0.62 + Vector((0, 0, 0.10)), 0.045, G_METAL, 10)
    ph = math.radians(90); d = Vector((math.cos(ph), math.sin(ph), 0))
    h.path_tube(b, [Vector((hb.x, hb.y, SW_Z + 0.03)) + d * 0.42, Vector((hb.x, hb.y, SW_Z + 0.12)) + d * 0.30, Vector((hb.x, hb.y, SW_Z + 0.16)) + d * 0.16], 0.025, G_METAL, 8)   # шлиц-шарнир
    ex = h.outward(b.finish('rotor_x', sharp_deg=35)); r = h.join([rr[0], ex], 'rotor'); r['hub'] = [hb.x, hb.y, hb.z]
    out.append(r); out += rr[1:]
    g.PARTS['rotor'] = dict(pivot=hb.copy(), axis=Vector((0, 0, -1)), range=(0.0, 360.0), kind='spin', note='несущий винт: вращение вокруг вертикали через центр втулки, по часовой сверху')
    for k in range(5): g.PARTS[f'rotor_b{k + 1}']['note'] += '; отдельный объект - может отломиться у шарнира'
    # рулевой винт: 3 лопасти, слева, толкающий (ось наружу -x)
    ax = Vector((-1, 0, 0))
    tr = h.tail_rotor('trotor', g.TR_C, ax, 3, 1.955, 0.27, cw=1, r0=0.30, phase=math.radians(30), hub_r=0.15, split=True)
    tr[0]['hub'] = list(g.TR_C); out += tr
    g.PARTS['trotor'] = dict(pivot=g.TR_C.copy(), axis=ax.copy(), range=(0.0, 360.0), kind='spin', note='рулевой винт слева на концевой балке (3 лопасти): ось поперёк')
    return out


def swash_static(b):
    """Невращающееся кольцо автомата перекоса (swash - наклоняется), три гидроусилителя из обтекателя редуктора, основание вала."""
    c = Vector((g.HUB.x, g.HUB.y, SW_Z - 0.08)); sb = B()
    h.revolve(sb, c, (0, 0, 1), [(-0.035, 0.50), (0.035, 0.50), (0.04, 0.38), (0.04, 0.17), (-0.035, 0.17), (-0.035, 0.50)], G_METAL, 32)
    sw = h.outward(sb.finish('swash', sharp_deg=35))
    g.PARTS['swash'] = dict(pivot=c.copy(), axis=Vector((1, 0, 0)), range=(-6.0, 6.0), kind='tilt', axis2=Vector((0, 1, 0)), range2=(-6.0, 6.0),
                            note='тарелка автомата перекоса: наклон вокруг x и y (axis2); тяги к лопастям и верхнее кольцо - на втулке')
    h.revolve(b, Vector((c.x, c.y, 4.18)), (0, 0, 1), [(0, 0.34), (0.08, 0.30), (0.16, 0.20)], G_METAL, 28, cap0=G_METAL)              # горловина редуктора
    for ph in (90, 210, 330):
        d = Vector((math.cos(math.radians(ph)), math.sin(math.radians(ph)), 0))
        h.tube(b, c + d * 0.44 + Vector((0, 0, -0.04)), c + d * 0.48 + Vector((0, 0, -0.18)), 0.03, G_METAL, 10)
        h.tube(b, c + d * 0.48 + Vector((0, 0, -0.18)), c + d * 0.50 + Vector((0, 0, -0.34)), 0.05, G_METAL, 12)
    return sw


EVU = [(1.00, 1.25, 3.42), (1.28, -0.23, 3.42)]        # ось ЭВУ: вход (у выхлопа двигателя) и срез (реф. 6/7)


def engines(b, eb, body):
    """ПЗУ на входе каждого двигателя (купол с решёткой и фланцем, реф. 8-11), ЭВУ (реф. 6/7), жалюзи капотов, вентилятор (реф. 206/211), выхлоп АИ-9."""
    h.bvh_ready([body])
    for sx in (1, -1):
        e = eb[sx]; c = Vector((sx * 0.32, 3.00, 3.30))
        h.revolve(e, c + Vector((0, -0.06, 0)), (0, 1, 0), [(0, 0.33), (0.06, 0.33), (0.08, 0.30), (0.08, 0.0)], G_SKIN, 40, cap0=G_SKIN)   # фланец ПЗУ
        h.revolve(e, c + Vector((0, 0.02, 0)), (0, 1, 0), [(0, 0.27), (0.10, 0.27), (0.20, 0.24), (0.27, 0.17), (0.31, 0.08), (0.32, 0.0)], G_SKIN, 40)   # купол ПЗУ
        for k in range(6):                                                                                                             # решётка входа на куполе
            h.revolve(e, c + Vector((0, 0.05 + k * 0.04, 0)), (0, 1, 0), [(0, 0.272 - k * 0.012 - (0.03 if k > 3 else 0)), (0.008, 0.272 - k * 0.012 - (0.03 if k > 3 else 0))], G_DARK, 40)
        h.revolve(e, c + Vector((0, 0.335, 0)), (0, 1, 0), [(0, 0.05), (0.02, 0.04), (0.025, 0.0)], G_METAL, 16)
        # ЭВУ: обечайка от выхлопа двигателя назад-наружу, раструб среза, смеситель внутри
        a = Vector((sx * EVU[0][0], EVU[0][1], EVU[0][2])); o = Vector((sx * EVU[1][0], EVU[1][1], EVU[1][2])); ax = (o - a).normalized(); L = (o - a).length
        h.revolve(e, a, ax, [(-0.05, 0.24), (0.10, 0.33), (0.30, 0.36), (L - 0.25, 0.37), (L - 0.05, 0.40), (L, 0.40), (L, 0.35)], G_SKIN, 40, cap0=G_SKIN)
        for k in range(4): h.revolve(e, a + ax * (0.45 + k * 0.28), ax, [(0, 0.364), (0.018, 0.364)], G_SEAM, 40)                         # стыки секций ЭВУ
        h.revolve(e, o, -ax, [(0, 0.35), (0.06, 0.30), (0.40, 0.22), (0.42, 0.0)], G_DUCT, 32, cap1=G_DARK)                            # срез: внутренняя стенка, глубина
        h.revolve(e, o - ax * 0.30, -ax, [(0, 0.22), (0.05, 0.0)], G_DARK, 24, cap1=G_DARK)
        for k in range(3):                                                                                                             # стойки ЭВУ к капоту
            pp = a + ax * (0.35 + k * 0.45); q, n = h.ray(pp + Vector((-sx * 0.2, 0, 0.6)), Vector((-sx * 0.2, 0, -1)).normalized())
            if q is not None: h.tube(e, pp + Vector((-sx * 0.16, 0, 0.22)), q, 0.03, G_METAL, 8)
        h.fx_point(f'fx_eng_{"r" if sx > 0 else "l"}', o + ax * 0.15)
        for k in range(6):                                                                                                             # жалюзи капота двигателя
            q, n = h.ray(Vector((sx * 2.5, 2.55 - k * 0.12, 3.15)), Vector((-sx, 0, 0)))
            if q is not None: h.box(e, q + n * 0.003, 0.004, 0.035, 0.12, G_DARK)
    # вентилятор охлаждения перед редуктором
    fc = Vector((0, 1.50, 3.86))
    h.revolve(b, fc, (0, 1, 0), [(0, 0.30), (0.10, 0.30), (0.14, 0.28), (0.14, 0.0)], G_SKIN, 36, cap0=G_SKIN)
    h.revolve(b, fc + Vector((0, 0.10, 0)), (0, 1, 0), [(0, 0.25), (0.05, 0.25)], G_DARK, 36, cap0=G_DARK)
    for k in range(12):
        ph = 2 * math.pi * k / 12; d = Vector((math.cos(ph), 0, math.sin(ph)))
        h.box(b, fc + Vector((0, 0.16, 0)) + d * 0.14, 0.11, 0.006, 0.02, G_METAL, rot=Matrix.Rotation(-ph, 3, 'Y'))
    h.revolve(b, fc + Vector((0, 0.15, 0)), (0, 1, 0), [(0, 0.06), (0.04, 0.05), (0.06, 0.0)], G_METAL, 16)
    # выхлоп ВСУ АИ-9 справа за редуктором, жалюзи на палубе
    q, n = h.ray(Vector((2.5, -2.20, 3.45)), Vector((-1, 0, 0)))
    if q is not None:
        h.revolve(b, q, n, [(0, 0.12), (0.10, 0.12), (0.12, 0.10)], G_DUCT, 20); h.revolve(b, q + n * 0.11, -n, [(0, 0.10), (0.10, 0.0)], G_DARK, 16, cap1=G_DARK)
    for sx in (1, -1):
        for k in range(5):
            q, n = h.ray(Vector((sx * 0.45, -1.00 - k * 0.12, 5.0)), Vector((0, 0, -1)))
            if q is not None: h.box(b, q + n * 0.002, 0.14, 0.03, 0.004, G_DARK)


def outriggers(wb):
    """Фермы подвески: балка (реф. 148) от борта над баком, подкос к борту выше, 3 держателя (реф. 14-16) с балочными держателями на борт."""
    for sx in (1, -1):
        b = wb[sx]; sn = 'r' if sx > 0 else 'l'
        rr = []
        for x, zc in ((1.16, 1.66), (1.90, 1.63), (3.62, 1.58)):
            ring = []
            for k in range(28):
                t = 2 * math.pi * k / 28; ring.append(Vector((sx * x, 0.355 + 0.40 * math.cos(t), zc + 0.10 * math.sin(t) * (1.0 if math.cos(t) > -0.6 else 0.85))))
            rr.append(ring)
        b.loft(rr, G_SKIN, cap0=G_SKIN, cap1=G_SKIN)
        h.revolve(b, Vector((sx * 3.62, 0.355, 1.58)), (sx, 0, 0), [(0, 0.10), (0.04, 0.08), (0.06, 0.0)], G_SKIN, 20)                # законцовка
        for yy in (0.10, 0.60):                                                                                                         # подкосы к борту (вверх)
            h.tube(b, Vector((sx * 2.35, yy, 1.66)), Vector((sx * 1.16, yy - 0.05, 2.62)), 0.045, G_SKIN, 12)
            h.rbox(b, Vector((sx * 1.18, yy - 0.05, 2.62)), 0.04, 0.07, 0.07, 0.02, G_METAL)
        h.rbox(b, Vector((sx * 1.22, 0.355, 1.66)), 0.07, 0.42, 0.12, 0.03, G_METAL)                                                    # узел у борта
        for i, x in enumerate((2.21, 2.80, 3.36)):
            h.rbox(b, Vector((sx * x, 0.17, 1.45)), 0.07, 0.78, 0.10, 0.04, G_SKIN)                                                    # пилон (держатель)
            h.rbox(b, Vector((sx * x, 0.38, 1.37)), 0.065, 0.36, 0.03, 0.015, G_METAL)                                                 # балочный держатель
            for yy in (0.15, 0.61):
                for dx in (0.10, -0.10):
                    h.tube(b, Vector((sx * x, yy, 1.37)), Vector((sx * x + dx, yy, 1.32)), 0.012, G_METAL, 6)                          # упоры
            g.STATIONS[f'st{sn}{i}'] = Vector((sx * x, 0.38, 1.34))


def doors(body):
    """Сдвижные двери грузовой кабины (оба борта, реф. 0/1: y 1,89-3,14) - полотно по обшивке, направляющие сверху и снизу, ручка; шов задних створок."""
    out = []; h.bvh_ready([body])
    for sx in (1, -1):
        cast = lambda u, v, sx=sx: (Vector((sx * 3.0, 1.92 + 1.20 * u, 0.98 + 1.40 * v)), Vector((-sx, 0, 0)))
        out.append(h.patch('door', cast, 10, 12, lift=0.010, th=0.016, mat=G_SKIN))
        b = B()
        for z in (2.44, 0.94):
            pts = []
            for k in range(9):
                y = 0.90 + k * 0.28; q, n = h.ray(Vector((sx * 3.0, y, z)), Vector((-sx, 0, 0)))
                if q is not None: pts.append(q + n * 0.03)
            if len(pts) > 1: h.path_tube(b, pts, 0.02, G_METAL, 8)                                                                 # направляющие
        q, n = h.ray(Vector((sx * 3.0, 3.00, 1.60)), Vector((-sx, 0, 0)))
        if q is not None: h.rbox(b, q + n * 0.04, 0.02, 0.10, 0.02, 0.01, G_DARK)                                                       # ручка
        out.append(h.outward(b.finish('drail', sharp_deg=30)))
    return h.join(out, 'doors')


def tail(b, bd, body):
    """Промежуточный редуктор у излома балки, хвостовой редуктор слева на вершине концевой балки, хвостовая опора-костыль (gear), антенны, огни."""
    h.bvh_ready([body]); c = g.TR_C
    h.revolve(b, Vector((-0.10, c.y, c.z)), (-1, 0, 0), [(0, 0.24), (0.20, 0.24), (0.40, 0.20), (0.52, 0.14), (0.56, 0.0)], G_SKIN, 28, cap0=G_SKIN)   # хвостовой редуктор
    h.rbox(b, Vector((0, -11.36, 3.62)), 0.20, 0.34, 0.12, 0.08, G_SKIN)                                                              # промежуточный редуктор
    for k in range(6):                                                                                                                # обтекатель вала по балке сверху
        y = -5.6 - k * 1.0; zt = h.Table(g.HULL)(y)[0]
        h.rbox(b, Vector((0, y - 0.45, zt + 0.02)), 0.10, 0.45, 0.05, 0.04, G_SKIN)
    ants = []
    for (y, hgt) in ((-5.90, 0.42), (-7.60, 0.30)):
        zt = h.Table(g.HULL)(y)[0] - 0.01
        ants.append(h.wing_obj('ant', [((0.0, y + 0.08, zt + 0.04), 0.20, 0.08, (0, -1, 0), (1, 0, 0)), ((0.0, y - 0.04, zt + hgt), 0.08, 0.08, (0, -1, 0), (1, 0, 0))], mat=G_DARK))
    for sx in (1, -1):
        r = h.Table(g.HULL)(-6.0); h.tube(b, (sx * 0.10, -6.0, r[1] + 0.05), (sx * 0.12, -6.05, r[1] - 0.32), 0.008, G_METAL, 6)       # штыревые снизу
    h.revolve(b, Vector((0.0, -13.12, 4.98)), (0, -1, 0), [(0, 0.03), (0.04, 0.03), (0.05, 0.0)], G_LENS_W, 12)                       # хвостовой огонь
    h.revolve(b, Vector((0, -6.80, 3.60)), (0, 0, 1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)                         # проблесковый сверху
    h.revolve(bd, Vector((0, -1.0, 0.80)), (0, 0, -1), [(0, 0.06), (0.05, 0.055), (0.08, 0.0)], G_LENS_R, 16)                        # и снизу
    for sx in (1, -1):                                                                                                                # кассеты АСО по бокам балки
        y = -5.60; r = h.Table(g.HULL)(y); hw = (r[2] + r[3]) / 2
        h.rbox(bd, Vector((sx * (hw + 0.05), y, (r[0] + r[1]) / 2 - 0.10)), 0.07, 0.34, 0.09, 0.02, G_METAL)
        for k in range(4): h.revolve(bd, Vector((sx * (hw + 0.05), y + (k - 1.5) * 0.14, (r[0] + r[1]) / 2 - 0.19)), (0, 0, -1), [(0, 0.03), (0.003, 0.03)], G_DARK, 10, cap1=G_DARK)
    for sx in (1, -1):                                                                                                                # БАНО на баках
        h.revolve(bd, Vector((sx * 1.86, 1.70, 1.22)), (sx, 0.5, 0), [(0, 0.04), (0.03, 0.035), (0.05, 0.0)], G_LENS_G if sx > 0 else G_LENS_R, 12)
    a0 = ants[0]; a1 = h.join(ants[1:], 'ant_t')
    return a0, a1


def nose(b, body):
    """ПВД (два, над кабиной), стеклоочистители, нижние фары-маяки, люк на крыше кабины, антенна над кабиной."""
    h.bvh_ready([body])
    for sx in (1, -1):
        q, n = h.ray(Vector((sx * 0.62, 4.62, 5.0)), Vector((0, 0, -1)))                                                              # ПВД: основание на обшивке
        p0 = q + Vector((0, 0, 0.07)); p1 = Vector((sx * 0.62, 6.30, p0.z + 0.04))
        h.tube(b, q + Vector((0, -0.06, -0.01)), p0 + Vector((0, 0.40, 0.0)), 0.035, G_SKIN, 10); h.tube(b, p0 + Vector((0, 0.40, 0)), p1, 0.016, G_METAL, 10, r1=0.010)
        h.tube(b, Vector((sx * 0.48, 5.18, 2.20)), Vector((sx * 0.40, 5.30, 1.86)), 0.008, G_DARK, 6)                                  # стеклоочистители
    q, n = h.ray(Vector((0, 3.95, 5.0)), Vector((0, 0, -1)))
    if q is not None: h.rbox(b, q + n * 0.004, 0.30, 0.30, 0.006, 0.02, G_SKIN)                                                         # верхний люк
    q, n = h.ray(Vector((0, 4.40, 5.0)), Vector((0, 0, -1)))
    if q is not None: h.tube(b, q, q + Vector((0, -0.10, 0.36)), 0.010, G_DARK, 6)                                                       # антенна над кабиной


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

    def panel(c, w, hgt, tilt, n=8):
        c = Vector(c); rot = Matrix.Rotation(math.radians(tilt), 3, 'X')
        h.rbox(b, c, w, 0.04, hgt, 0.03, G_COCK, rot=rot)
        for i in range(n):
            for j in range(2):
                p = c + rot @ Vector(((i - (n - 1) / 2) * w / (n / 2 + 0.2), -0.045, (j - 0.5) * hgt * 0.9))
                h.revolve(b, p, rot @ Vector((0, -1, 0)), [(0, 0.045), (0.008, 0.045), (0.008, 0.038)], G_METAL, 12)
                h.revolve(b, p + rot @ Vector((0, 0.002, 0)), rot @ Vector((0, -1, 0)), [(0, 0.038), (0.004, 0.0)], G_SCREEN, 12, cap0=G_SCREEN)
        h.rbox(b, c + rot @ Vector((0, -0.12, hgt + 0.03)), w * 0.95, 0.12, 0.03, 0.02, G_COCK, rot=rot)                                # козырёк доски

    FL = 1.15
    h.rbox(b, Vector((0, 4.30, FL + 0.01)), 0.90, 0.80, 0.02, 0.01, G_COCK)                                                            # пол кабины
    SL = (-0.46, 3.92, FL + 0.17); SR = (0.46, 3.92, FL + 0.17)                                                                        # кресла лётчиков (реф. 21/22)
    seat(SL, 0.25); seat(SR, 0.25)
    panel((0, 5.08, 1.62), 0.70, 0.20, -28)                                                                                             # приборная доска (реф. 278)
    h.rbox(b, Vector((0, 4.92, 1.36)), 0.14, 0.30, 0.18, 0.04, G_COCK)                                                                 # центральный пульт
    for k in range(4): h.rbox(b, Vector((0, 4.70 + k * 0.10, 1.56)), 0.10, 0.03, 0.01, 0.005, G_SCREEN)
    for sx in (1, -1):
        x = sx * 0.46
        h.tube(b, (x, 4.40, FL + 0.03), (x, 4.46, FL + 0.55), 0.016, G_DARK, 8); h.rbox(b, Vector((x, 4.46, FL + 0.58)), 0.03, 0.03, 0.05, 0.015, G_HANDLE)   # ручка
        h.tube(b, (x - sx * 0.30, 4.00, FL + 0.20), (x - sx * 0.30, 4.20, FL + 0.38), 0.016, G_DARK, 8)                                # шаг-газ
        h.rbox(b, Vector((x - sx * 0.30, 4.21, FL + 0.40)), 0.03, 0.05, 0.03, 0.015, G_DARK)
        for dx in (0.10, -0.10): h.rbox(b, Vector((x + dx, 4.78, FL + 0.12)), 0.05, 0.10, 0.02, 0.01, G_METAL)                          # педали
        h.rbox(b, Vector((sx * 0.95, 4.20, 1.62)), 0.06, 0.40, 0.18, 0.02, G_COCK)                                                    # боковые пульты
    h.rbox(b, Vector((0, 3.55, FL + 0.40)), 0.20, 0.16, 0.04, 0.02, G_COCK)                                                             # откидное сиденье борттехника
    h.rbox(b, Vector((0, 3.42, FL + 0.70)), 0.20, 0.04, 0.26, 0.02, G_STRAP)
    h.rbox(b, Vector((0, 3.40, 2.20)), 0.70, 0.04, 0.60, 0.02, G_COCK)                                                                 # перегородка с дверью в грузовую кабину
    h.crew(b, SL, [(-0.76, 4.21, FL + 0.40), (-0.46, 4.46, FL + 0.58)], [(-0.56, 4.78, FL + 0.13), (-0.36, 4.78, FL + 0.13)])
    h.crew(b, SR, [(0.16, 4.21, FL + 0.40), (0.46, 4.46, FL + 0.58)], [(0.36, 4.78, FL + 0.13), (0.56, 4.78, FL + 0.13)])
    h.crew(b, (0, 3.36, FL + 0.40), [(-0.20, 3.95, FL + 0.70), (0.20, 3.95, FL + 0.70)], [(-0.12, 3.85, FL + 0.02), (0.12, 3.85, FL + 0.02)])   # борттехник


def steps(body):
    """Подножки: под кабиной экипажа (реф. 142/145), под сдвижными дверями, на палубу."""
    h.bvh_ready([body]); b = B()
    for sx in (1, -1):
        for (y, z) in ((3.50, 1.22), (3.50, 1.72), (2.50, 0.92)):
            p, n = h.ray(Vector((sx * 3.0, y, z)), Vector((-sx, 0, 0)))
            if p is None: continue
            h.rbox(b, p + n * 0.05, 0.05, 0.18, 0.012, 0.006, G_METAL)
            for dy in (0.14, -0.14): h.tube(b, p + n * 0.09 + Vector((0, dy, 0.0)), p + Vector((0, dy, 0.06)), 0.008, G_METAL, 6)
        p, n = h.ray(Vector((sx * 3.0, 3.20, 2.40)), Vector((-sx, 0, 0)))
        if p is not None: h.path_tube(b, [p + Vector((0, 0.14, 0)), p + n * 0.05 + Vector((0, 0.12, 0)), p + n * 0.05 + Vector((0, -0.12, 0)), p + Vector((0, -0.14, 0))], 0.012, G_METAL, 6)
    return h.outward(b.finish('steps', sharp_deg=35))


def details(body):
    out = rotors()
    b = B(); out.append(swash_static(b)); nose(b, body)
    eb = {1: B(), -1: B()}; engines(b, eb, body); wb = {1: B(), -1: B()}; outriggers(wb); tb = B(); ant, ant_t = tail(tb, b, body)
    out.append(doors(body))
    out.append(h.outward(b.finish('det', sharp_deg=35))); out += [ant, ant_t, h.outward(tb.finish('tail_det', sharp_deg=35))]
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'; out.append(h.outward(eb[sx].finish(f'eng_{sn}_det', sharp_deg=35))); out.append(h.outward(wb[sx].finish(f'wpyl_{sn}', sharp_deg=35)))
    cb = B(); cockpits(cb); out.append(h.outward(cb.finish('cockpit', sharp_deg=35)))
    out.append(steps(body))
    return out
