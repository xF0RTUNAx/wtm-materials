# m24_geo.py - свой Ми-24В: корпус, мотогондолы, обтекатель редуктора, хвостовая балка, киль, стабилизатор, крыло, фонари.
# Оси: метры, нос +Y, верх +Z, земля z = 0 (шасси выпущено), x = 0 - ось симметрии. Размеры: чертёж 02 (17 506 от носа до киля, база 4 390),
# сечения и силуэты - замеры референсной модели в метрах (_ref/sl_body.json, prof2), ничего из неё не переносится.
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_GLASS, G_COCK, G_SEAM, G_DUCT
from modelkit import B

PARTS, STATIONS, INFO = h.PARTS, h.STATIONS, h.INFO
h.FX.clear()
HUB = Vector((0.0, -0.41, 4.55))            # центр втулки несущего винта
TR_C = Vector((-0.66, -10.62, 4.55))        # центр рулевого винта (слева, у Ми-24В)

# ───── корпус: (y, верх, низ, полуширина верха, низа, показатель верха, низа) ─────
HULL = [
    (5.99, 1.24, 1.10, 0.03, 0.03, 2.0, 2.0),
    (5.90, 1.29, 1.00, 0.26, 0.28, 2.4, 2.4),
    (5.70, 1.36, 0.90, 0.43, 0.47, 2.8, 2.6),
    (5.40, 1.42, 0.79, 0.52, 0.62, 3.0, 2.8),
    (5.00, 1.50, 0.73, 0.60, 0.72, 3.4, 3.0),
    (4.60, 1.55, 0.72, 0.64, 0.79, 3.6, 3.2),
    (4.30, 1.62, 0.72, 0.66, 0.83, 3.6, 3.4),
    (4.15, 1.80, 0.72, 0.66, 0.84, 3.6, 3.4),
    (3.95, 2.04, 0.72, 0.66, 0.85, 3.6, 3.4),
    (3.40, 2.12, 0.72, 0.67, 0.88, 3.6, 3.4),
    (2.95, 2.18, 0.74, 0.69, 0.91, 3.4, 3.6),
    (2.80, 2.60, 0.75, 0.70, 0.92, 3.0, 3.6),
    (2.62, 2.94, 0.75, 0.71, 0.93, 2.8, 3.6),
    (2.00, 3.00, 0.74, 0.72, 0.94, 2.8, 3.6),
    (0.00, 3.04, 0.72, 0.73, 0.95, 2.8, 3.6),
    (-1.50, 3.10, 0.72, 0.73, 0.95, 2.8, 3.6),
    (-2.00, 3.15, 0.82, 0.70, 0.89, 2.8, 3.2),
    (-2.50, 3.25, 1.02, 0.64, 0.83, 2.6, 3.0),
    (-3.00, 3.31, 1.20, 0.58, 0.72, 2.4, 2.8),
    (-3.50, 3.33, 1.42, 0.52, 0.61, 2.2, 2.6),
    (-4.00, 3.32, 1.66, 0.47, 0.51, 2.1, 2.4),
    (-5.00, 3.28, 2.00, 0.42, 0.45, 2.0, 2.2),
    (-6.00, 3.26, 2.12, 0.38, 0.41, 2.0, 2.2),
    (-7.00, 3.24, 2.26, 0.33, 0.35, 2.0, 2.1),
    (-8.00, 3.21, 2.40, 0.29, 0.31, 2.0, 2.1),
    (-9.00, 3.20, 2.52, 0.25, 0.27, 2.0, 2.0),
    (-9.80, 3.16, 2.64, 0.21, 0.23, 2.0, 2.0),
    (-10.25, 3.10, 2.80, 0.16, 0.17, 2.0, 2.0),
]
# мотогондолы (по одной на борт, центр xc): (y, верх, низ, hw верха, hw низа, nt, nb)
NAC = [
    (2.48, 3.50, 3.06, 0.25, 0.25, 2.0, 2.0),
    (2.36, 3.58, 2.98, 0.33, 0.35, 2.2, 2.2),
    (2.00, 3.62, 2.92, 0.37, 0.40, 2.4, 2.4),
    (1.20, 3.62, 2.92, 0.38, 0.41, 2.4, 2.4),
    (0.70, 3.56, 2.94, 0.36, 0.40, 2.4, 2.4),
    (0.10, 3.44, 2.98, 0.30, 0.34, 2.2, 2.2),
]
NAC_X = 0.48
# обтекатель главного редуктора (горб за двигателями)
FAIR = [
    (1.30, 3.56, 2.95, 0.55, 0.86, 2.4, 2.4),
    (1.00, 3.92, 2.95, 0.56, 0.90, 2.4, 2.4),
    (0.55, 4.10, 2.95, 0.56, 0.92, 2.6, 2.4),
    (-0.80, 4.12, 2.95, 0.56, 0.92, 2.6, 2.4),
    (-1.80, 4.03, 2.95, 0.54, 0.90, 2.6, 2.4),
    (-2.40, 3.88, 2.98, 0.48, 0.80, 2.4, 2.4),
    (-2.90, 3.62, 3.00, 0.40, 0.62, 2.2, 2.4),
    (-3.40, 3.36, 3.02, 0.30, 0.44, 2.0, 2.2),
]


def hull():
    t = h.Table(HULL); ys = sorted(set([r[0] for r in HULL] + h.ys_range(5.99, -10.25, 0.12)), reverse=True)
    return h.body('body', t, ys, n=72, cap0=True, cap1=True, sharp=50)


def nacelles():
    out = []
    for sx in (1, -1):
        rows = [r + (sx * NAC_X,) for r in NAC]; t = h.Table(rows)
        out.append(h.body(f'nac_{"r" if sx > 0 else "l"}', t, h.ys_range(2.48, 0.10, 0.08), n=56, sharp=50))
    return out


def fairing():
    t = h.Table(FAIR); return h.body('fair', t, h.ys_range(1.30, -3.40, 0.08), n=64, sharp=50)


def fin():
    """Киль - несимметричный профиль (у Ми-24 он работает как крыло, разгружая рулевой винт); хорды горизонтальны, сечения по высоте."""
    secs = []
    for z, le, ch in ((2.90, -8.62, 1.50), (3.30, -9.06, 1.34), (3.80, -9.62, 1.15), (4.30, -10.16, 0.98), (4.70, -10.56, 0.86), (4.92, -10.78, 0.78)):
        secs.append(((0.0, le, z), ch, 0.15, (0, -1, 0), (-1, 0, 0)))
    return h.wing_obj('fin', secs, nu=16, sharp=45)


def stab():
    out = []
    for sx in (1, -1):
        secs = [((sx * 0.12, -8.56, 2.96), 0.78, 0.12, (0, -1, 0), (0, 0, 1)), ((sx * 1.00, -8.57, 2.96), 0.76, 0.11, (0, -1, 0), (0, 0, 1)),
                ((sx * 1.62, -8.62, 2.96), 0.70, 0.10, (0, -1, 0), (0, 0, 1))]
        if sx < 0: secs.reverse()
        out.append(h.wing_obj(f'stab_{"r" if sx > 0 else "l"}', secs, nu=14, sharp=40))
    return out


WING = dict(x0=0.62, x1=3.72, le0=-0.86, le1=-1.42, ch0=1.84, ch1=0.78, z0=2.68, anh=11.0)


def wing_pt(sx, x, frac=0.0):
    """Точка на средней линии крыла: x - размах (м от оси), frac - доля хорды от носка."""
    W = WING; t = (x - W['x0']) / (W['x1'] - W['x0']); le = W['le0'] + (W['le1'] - W['le0']) * t; ch = W['ch0'] + (W['ch1'] - W['ch0']) * t
    z = W['z0'] - (x - W['x0']) * math.tan(math.radians(W['anh']))
    return Vector((sx * x, le - ch * frac, z)), ch


def wing():
    out = []; a = math.radians(WING['anh'])
    for sx in (1, -1):
        secs = []
        for x, tc in ((0.40, 0.15), (0.62, 0.15), (0.95, 0.15), (1.8, 0.13), (2.8, 0.12), (3.72, 0.11)):
            p, ch = wing_pt(sx, x); secs.append((p, ch, tc, (0, -1, 0), (sx * math.sin(a), 0, math.cos(a))))
        if sx < 0: secs.reverse()
        out.append(h.wing_obj(f'wing_{"r" if sx > 0 else "l"}', secs, nu=18, sharp=40))
    return out


# ───── фонари: кольцо - многогранник (плоские стёкла с рамами), y точки = yb - (z - zs) * slope ─────
def can_ring(yb, zs, ws, zt, wt, slope, bulge=1.0):
    zm = zs + (zt - zs) * 0.52; wm = ws * bulge
    pts2 = [(ws, zs - 0.08), (ws, zs), (wm, zm), (wt, zt), (-wt, zt), (-wm, zm), (-ws, zs), (-ws, zs - 0.08)]
    return [Vector((x, yb - (z - zs) * slope, z)) for x, z in pts2]


GUN_CAN = [(5.87, 1.29, 0.30, 1.98, 0.17, 0.62, 1.0), (5.62, 1.38, 0.46, 2.10, 0.24, 0.30, 1.04), (5.30, 1.45, 0.56, 2.13, 0.28, 0.0, 1.08), (4.80, 1.53, 0.61, 2.12, 0.28, 0.0, 1.08),
           (4.45, 1.58, 0.62, 2.04, 0.27, -0.25, 1.05)]
PIL_CAN = [(4.20, 1.90, 0.58, 2.93, 0.30, 0.72, 1.0), (3.45, 2.10, 0.62, 2.95, 0.33, 0.0, 1.07), (2.95, 2.16, 0.62, 2.95, 0.34, 0.0, 1.07), (2.80, 2.20, 0.62, 2.95, 0.34, -0.15, 1.04)]


def canopy():
    out = []
    for nm, rows in (('glass_g', GUN_CAN), ('glass_p', PIL_CAN)):
        rings = [can_ring(*r) for r in rows]
        b = B(); b.loft(rings, G_GLASS, cap0=G_GLASS, cap1=G_GLASS); out.append(h.outward(b.finish(nm, sharp_deg=20)))
        # рамы: продольные по рёбрам граней и поперечные по кольцам, закрытые кольца
        fb = B(); nrm = lambda p, c=Vector((0, rows[0][0], 1.2)): (p - Vector((0, p.y, rows[0][1] - 0.3))).normalized()
        for k in (1, 2, 3, 4, 5, 6):
            h.bar(fb, [r[k] for r in rings], 0.045, 0.030, G_SKIN, nrm)
        for k in (0, 7):                                   # нижняя рама-комингс по борту, садит фонарь на обшивку
            h.bar(fb, [r[k] for r in rings], 0.05, 0.034, G_SKIN, nrm)
        for r in rings:
            h.bar(fb, [r[1], r[2], r[3], r[4], r[5], r[6]], 0.05, 0.032, G_SKIN, nrm)
        out.append(h.outward(fb.finish(nm.replace('glass', 'frame'), sharp_deg=30)))
    return out


def body_all():
    sk = hull(); naks = nacelles(); fr = fairing(); fn = fin()
    h.unite(sk, naks + [fr, fn])
    # кабины - вырезы под фонарями (стенки и пол - материал кабины)
    cuts = []
    for c, hx, hy, hz in (((0, 5.02, 1.60), 0.50, 0.62, 0.42), ((0, 3.50, 2.28), 0.52, 0.68, 0.42)):
        b = B(); h.rbox(b, c, hx, hy, hz, 0.12, G_COCK); cuts.append(b.finish('cut', sharp_deg=30))
    h.cut(sk, cuts)
    h.resharp(sk, 50)
    return sk


YB = -4.50                                   # стык хвостовой балки с фюзеляжем (зона отрыва)


def zones(out):
    """Зоны повреждений отдельными объектами: хвостовая балка (с килем), капоты двигателей по бортам (+ ПЗУ и выхлоп), кромки разрыва, точки дыма."""
    body = out[0]; objs = {o.name: o for o in out}
    boom = h.split_box(body, 'boom', (0, YB - 8.0, 4.0), (2.5, 8.0, 4.5)); new = [boom]
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        e = h.split_box(body, f'eng_{sn}', (sx * 0.56, 1.945, 3.45), (0.56, 0.675, 0.42))
        d = objs.get(f'eng_{sn}_det')
        if d is not None: e = h.join([e, d], f'eng_{sn}'); out.remove(d)
        new.append(e)
    t = h.Table(HULL); r = t(YB); ring = h.sec_pts(YB, *r[:6], n=40); zc = (r[0] + r[1]) / 2
    new.append(h.scar_disc('scar_boom', [p + Vector((0, 0.010, 0)) for p in ring], (0, YB + 0.010, zc), (0, 1, 0), seed=3))
    new.append(h.scar_disc('cut_boom', [p + Vector((0, -0.010, 0)) for p in ring], (0, YB - 0.010, zc), (0, 1, 0), seed=4))
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        for nm, xx, sd in ((f'scar_wing_{sn}', 0.735, 5), (f'cut_wing_{sn}', 0.755, 6)):
            p0, ch = wing_pt(sx, xx); tk = ch * 0.15 * 0.5; ring = []
            for k in range(28):
                th = 2 * math.pi * k / 28; f = 0.5 - 0.5 * math.cos(th); zz = tk * math.sin(th) * (1.0 - 0.3 * f) * (1 if f < 0.98 else 0.3)
                ring.append(Vector((sx * xx, p0.y - ch * f, p0.z + zz)))
            cc = Vector((sx * xx, p0.y - ch * 0.5, p0.z)); new.append(h.scar_disc(nm, ring, cc, (sx, 0, 0), seed=sd, inset=0.03))
    src = hull(); h.unite(src, nacelles() + [fairing(), fin()]); h.resharp(src, 50)                 # чистая оболочка - источник нормалей
    h.transfer_normals([o for o in [body] + new if o.name in ('body', 'boom', 'eng_r', 'eng_l')], src); h.drop(src)
    h.fx_point('fx_fuel', (0.0, -1.20, 1.55)); h.fx_point('fx_gear', (HUB.x, HUB.y, 3.80))
    INFO['zones'] = {
        'body': 'body, det, ant, cockpit, steps, arm_*, win*/wfr*, cdoor_*, ndoor_*, bench_*, turret, gun, swash, lamp_*',
        'tail': 'boom (с килем), tail_det, ant_t, stab_r, stab_l, trotor, trotor_b1..3; отрыв по y стыка, обрубок - scar_boom, срез на балке - cut_boom',
        'rotor': 'rotor (втулка) + rotor_b1..5 - каждая лопасть может отломиться у горизонтального шарнира (точка - pivot лопасти)',
        'wing_r': 'wing_r + wpyl_r (пилоны, законцовка с ПТУР, БАНО); обрубок - scar_wing_r, срез - cut_wing_r', 'wing_l': 'wing_l + wpyl_l; scar_wing_l, cut_wing_l',
        'eng_r': 'eng_r (капоты, ПЗУ, выхлоп); дым - fx_eng_r', 'eng_l': 'eng_l; дым - fx_eng_l', 'cabin': 'glass_g, frame_g, glass_p, frame_p, cockpit',
        'gear': 'gear_n, gear_r, gear_l (файл шасси)'}
    INFO['breaks'] = {'tail': Vector((0, YB, 2.70)), 'wing_r': wing_pt(1, 0.74, 0.45)[0], 'wing_l': wing_pt(-1, 0.74, 0.45)[0]}
    return out + new


def heli(stage=9):
    PARTS.clear(); STATIONS.clear(); h.FX.clear()
    out = [body_all()] + stab() + wing() + canopy()
    if stage >= 2:
        import m24_det as dt
        out += dt.details(out[0])
    if stage >= 3:
        import m24_gear as gr
        out += gr.gear_all(out[0])
    if stage >= 2: out = zones(out)
    return out
