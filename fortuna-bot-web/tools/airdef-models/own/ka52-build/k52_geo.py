# k52_geo.py - свой Ка-52: корпус с носовым обтекателем РЛС, мотогондолы, киль, стабилизатор с шайбами, крыло, фонарь (лобовое стекло и две двери-«крыло чайки»).
# Оси: метры, нос +Y, верх +Z, земля z = 0 (шасси выпущено), x = 0 - ось симметрии. Сечения, силуэты, оси винтов - замеры референсной модели в метрах
# (_ref/sl_body.json, sl_x16.json, parts.json; ka-52_alligator, масштаб 1,0: Ø винтов 14,46 м при настоящих 14,5), земля - по высоте 5,0 м (pbr-референс с выпущенным шасси).
# Из референса ничего не переносится - только числа.
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_GLASS, G_COCK, G_SEAM, G_DUCT
from modelkit import B

PARTS, STATIONS, INFO = h.PARTS, h.STATIONS, h.INFO
HUB = Vector((0.0, 0.0, 4.68))              # центр верхней втулки
HUB2 = Vector((0.0, 0.0, 3.33))             # центр нижней втулки

# ───── корпус: (y, верх, низ, полуширина верха, низа, показатель верха, низа) ─────
HULL = [
    (5.42, 1.66, 1.56, 0.05, 0.05, 2.2, 2.2),
    (5.38, 1.73, 1.51, 0.17, 0.19, 2.4, 2.4),
    (5.13, 1.85, 1.38, 0.45, 0.50, 2.4, 2.8),
    (4.88, 1.92, 1.30, 0.57, 0.62, 2.6, 2.8),
    (4.63, 1.965, 1.245, 0.65, 0.67, 2.6, 3.2),
    (4.38, 2.00, 1.19, 0.70, 0.72, 2.8, 3.4),
    (4.13, 2.03, 1.10, 0.73, 0.76, 2.8, 3.4),
    (3.88, 2.05, 0.99, 0.75, 0.79, 3.0, 3.4),
    (3.63, 2.15, 0.94, 0.76, 0.81, 3.0, 3.4),
    (3.38, 2.32, 0.92, 0.77, 0.82, 3.0, 3.6),
    (3.13, 2.49, 0.90, 0.78, 0.83, 3.0, 3.6),
    (2.88, 2.59, 0.88, 0.78, 0.84, 3.2, 3.6),
    (2.38, 2.62, 0.84, 0.80, 0.85, 3.2, 3.6),
    (1.88, 2.69, 0.80, 0.82, 0.86, 3.4, 3.8),
    (1.38, 2.73, 0.78, 0.84, 0.87, 3.6, 3.8),
    (0.60, 2.73, 0.66, 0.85, 0.88, 3.8, 4.0),
    (-0.40, 2.69, 0.65, 0.86, 0.89, 3.8, 4.0),
    (-1.40, 2.58, 0.645, 0.85, 0.88, 3.6, 4.0),
    (-1.90, 2.50, 0.68, 0.80, 0.84, 3.4, 3.8),
    (-2.40, 2.42, 0.725, 0.74, 0.78, 3.4, 3.6),
    (-3.12, 2.31, 0.79, 0.62, 0.70, 3.3, 3.6),
    (-3.87, 2.20, 0.85, 0.54, 0.62, 3.3, 3.4),
    (-4.62, 2.08, 0.915, 0.48, 0.54, 3.0, 3.3),
    (-5.12, 1.99, 0.94, 0.42, 0.49, 2.8, 3.0),
    (-5.62, 1.89, 1.005, 0.36, 0.43, 2.6, 2.8),
    (-6.12, 1.80, 1.05, 0.29, 0.34, 2.4, 2.6),
    (-6.62, 1.74, 1.095, 0.22, 0.26, 2.2, 2.4),
    (-7.12, 1.66, 1.14, 0.15, 0.17, 2.0, 2.2),
    (-7.62, 1.58, 1.15, 0.11, 0.12, 2.0, 2.0),
    (-8.10, 1.50, 1.17, 0.08, 0.09, 2.0, 2.0),
    (-8.42, 1.42, 1.21, 0.03, 0.03, 2.0, 2.0),
]
Y_NOSE, Y_TAIL = 5.42, -8.42
# мотогондолы (центр x NAC_X, двигатели по бортам верха): (y, верх, низ, hw верха, hw низа, nt, nb)
NAC_X = 0.92
NAC = [
    (1.06, 2.52, 2.00, 0.30, 0.31, 2.2, 2.2),
    (0.95, 2.60, 1.90, 0.38, 0.39, 2.4, 2.4),
    (0.60, 2.62, 1.86, 0.40, 0.41, 2.6, 2.6),
    (-0.60, 2.62, 1.86, 0.40, 0.41, 2.6, 2.6),
    (-1.10, 2.58, 1.90, 0.37, 0.38, 2.4, 2.4),
    (-1.45, 2.48, 1.98, 0.28, 0.29, 2.2, 2.2),
    (-1.62, 2.38, 2.06, 0.16, 0.16, 2.0, 2.0),
]


def hull():
    t = h.Table(HULL); ys = sorted(set([r[0] for r in HULL] + h.ys_range(Y_NOSE, Y_TAIL, 0.10)), reverse=True)
    return h.body('body', t, ys, n=80, cap0=True, cap1=True, sharp=50)


def nacelles():
    out = []
    for sx in (1, -1):
        rows = [r + (sx * NAC_X,) for r in NAC]; t = h.Table(rows)
        out.append(h.body(f'nac_{"r" if sx > 0 else "l"}', t, h.ys_range(1.06, -1.62, 0.06), n=56, sharp=50))
    return out


def mast_base():
    """Основание колонки над корпусом (обтекатель редуктора): невысокий горб с плавным переходом."""
    b = B(); h.revolve(b, Vector((0, 0.05, 2.62)), (0, 0, 1), [(0.0, 0.62), (0.08, 0.58), (0.16, 0.48), (0.22, 0.36), (0.25, 0.20), (0.26, 0.0)], G_SKIN, 40, cap1=G_SKIN)
    return h.outward(b.finish('mbase', sharp_deg=50))


def fin():
    secs = []
    for z, le, te, tc in ((1.40, -6.40, -8.40, 0.06), (1.90, -6.90, -8.44, 0.10), (2.10, -7.23, -8.46, 0.13), (2.70, -7.54, -8.53, 0.13), (3.30, -7.81, -8.49, 0.13), (3.64, -7.96, -8.49, 0.12)):
        secs.append(((0.0, le, z), le - te, tc, (0, -1, 0), (-1, 0, 0)))
    return h.wing_obj('fin', secs, nu=16, sharp=45)


STAB = dict(le=-4.70, ch=1.12, z=1.62, x1=1.54)


def stab():
    out = []
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        secs = [((sx * 0.25, STAB['le'] + 0.02, STAB['z']), STAB['ch'] + 0.02, 0.12, (0, -1, 0), (0, 0, 1)), ((sx * STAB['x1'], STAB['le'] - 0.05, STAB['z']), STAB['ch'] - 0.10, 0.10, (0, -1, 0), (0, 0, 1))]
        if sx < 0: secs.reverse()
        s = h.wing_obj(f'stab_{sn}', secs, nu=14, sharp=40)
        ep = h.wing_obj('ep', [((sx * (STAB['x1'] + 0.01), STAB['le'] - 0.18, 1.30), 0.98, 0.07, (0, -1, 0), (sx, 0, 0)),
                               ((sx * (STAB['x1'] + 0.01), STAB['le'] - 0.10, STAB['z']), 1.04, 0.07, (0, -1, 0), (sx, 0, 0)),
                               ((sx * (STAB['x1'] + 0.01), STAB['le'] - 0.26, 2.02), 0.86, 0.07, (0, -1, 0), (sx, 0, 0))], nu=12, sharp=40)   # шайба
        out.append(h.join([s, ep], f'stab_{sn}'))
    return out


WING = dict(x0=0.80, x1=3.55, z0=1.80)
WLE = h.Track([(0.55, 0.52), (0.80, 0.48), (1.40, 0.38), (3.20, 0.31), (3.55, 0.30)])      # передняя кромка по размаху (замер)
WTE = h.Track([(0.55, -1.70), (0.80, -1.60), (1.00, -1.50), (1.20, -1.20), (1.40, -1.03), (3.20, -0.41), (3.55, -0.32)])  # задняя: наплыв у корня, дальше прямая


def wing_pt(sx, x, frac=0.0):
    """Точка на средней линии крыла: x - размах от оси, frac - доля хорды от носка."""
    le, te = WLE(x), WTE(x); ch = le - te
    return Vector((sx * x, le - ch * frac, WING['z0'])), ch


def wing():
    out = []
    for sx in (1, -1):
        secs = []
        for x, tc in ((0.55, 0.10), (0.80, 0.10), (1.00, 0.11), (1.20, 0.12), (1.40, 0.13), (1.60, 0.14), (2.60, 0.13), (3.55, 0.12)):
            p, ch = wing_pt(sx, x); secs.append((p, ch, tc, (0, -1, 0), (0, 0, 1)))
        if sx < 0: secs.reverse()
        out.append(h.wing_obj(f'wing_{"r" if sx > 0 else "l"}', secs, nu=18, sharp=40))
    return out


# ───── фонарь: кольца-многоугольники по y (полуширина у борта ws на высоте zs, плечо wsh/zsh, край крыши wr/zr) ─────
# лобовое стекло (y 2.95 - 3.58) и две двери (y 1.95 - 2.95): двери откидываются вверх на петлях у хребта крыши
CAN = [(3.58, 0.74, 1.90, 0.72, 2.08, 0.30, 2.17), (3.40, 0.76, 1.89, 0.74, 2.20, 0.30, 2.31), (3.20, 0.77, 1.88, 0.75, 2.32, 0.30, 2.45),
       (2.95, 0.78, 1.88, 0.755, 2.38, 0.30, 2.565), (2.70, 0.785, 1.88, 0.76, 2.40, 0.30, 2.60), (2.40, 0.79, 1.88, 0.765, 2.41, 0.30, 2.625),
       (2.15, 0.80, 1.88, 0.77, 2.42, 0.30, 2.645), (1.95, 0.81, 1.88, 0.775, 2.42, 0.30, 2.66)]
Y_WS = 2.95                                  # стык лобового стекла и дверей
RIDGE = 0.13                                 # полуширина хребта крыши (петли дверей)


def can_half(r, sx, roof_x=0.0):
    y, ws, zs, wsh, zsh, wr, zr = r
    return [Vector((sx * x, y, z)) for x, z in ((ws, zs - 0.05), (ws, zs), (wsh, zsh), (wr, zr), (roof_x, zr + 0.012))]


def ring_path(r, sx_list, roof_x=0.0):
    """Полоса кольца: от борта через плечо к крыше (одна дверь) или от левого борта через крышу к правому (лобовое)."""
    if len(sx_list) == 2: return can_half(r, -1) + list(reversed(can_half(r, 1)))[1:]
    return can_half(r, sx_list[0], roof_x)


def shell(name, rows, sx_list, roof_x=0.0, th=0.012, mat=G_GLASS):
    """Стекло тонкой оболочкой: наружная полоса и внутренняя (сдвиг к оси кабины), закрыта по контуру."""
    b = B(); rings = []
    for r in rows:
        pts = ring_path(r, sx_list, roof_x); c = Vector((0, r[0], 1.95))
        inner = [p + (c - p).normalized() * th for p in pts]
        rings.append(pts + list(reversed(inner)))
    b.loft(rings, mat, cap0=mat, cap1=mat)
    return h.outward(b.finish(name, sharp_deg=25))


def canopy():
    out = []
    ws_rows = [r for r in CAN if r[0] >= Y_WS - 1e-6]; dr_rows = [r for r in CAN if r[0] <= Y_WS + 1e-6]
    gl = shell('glass_f', ws_rows, (1, -1)); out.append(gl)
    nrm = lambda p: (p - Vector((0, p.y, 1.95))).normalized()
    fb = B()
    rings = [ring_path(r, (1, -1)) for r in ws_rows]
    for k in range(1, 8): h.bar(fb, [rg[k] for rg in rings], 0.07 if k == 4 else 0.05, 0.03, G_SKIN, nrm)                           # продольные: комингс, плечи, края крыши, середина
    h.bar(fb, rings[-1][1:8], 0.06, 0.035, G_SKIN, nrm)                                                                              # передняя кромка (нижний ряд - впереди)
    h.bar(fb, rings[0][1:8], 0.07, 0.035, G_SKIN, nrm)                                                                               # стойка лобового и дверей
    out.append(h.outward(fb.finish('frame_f', sharp_deg=30)))
    # двери: стекло и рама своим объектом на борт (петли на хребте), хребет крыши - рама
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        g_ = shell('dglass', dr_rows, (sx,), roof_x=sx * RIDGE)
        db = B(); rings = [can_half(r, sx, sx * RIDGE) for r in dr_rows]
        for k in range(5): h.bar(db, [rg[k] for rg in rings], 0.05, 0.028, G_SKIN, nrm)
        for rg in (rings[0], rings[-1]): h.bar(db, rg, 0.06, 0.03, G_SKIN, nrm)
        mid = [can_half(r, sx, sx * RIDGE) for r in dr_rows if abs(r[0] - 2.40) < 1e-6][0]; h.bar(db, mid[:3], 0.04, 0.025, G_SKIN, nrm)   # средняя стойка двери
        fr = h.outward(db.finish('dframe', sharp_deg=30))
        d = h.join([g_, fr], f'cdoor_{sn}'); out.append(d)
        piv = Vector((sx * RIDGE, 2.45, CAN[5][6] + 0.02))
        PARTS[d.name] = dict(pivot=piv, axis=Vector((0, sx, 0)), range=(0.0, 72.0), kind='door', eject=True,
                             note='дверь кабины («крыло чайки»): петли на хребте крыши вдоль y; плюс - вверх-наружу. При катапультировании сбрасывается (отдельный объект)')
    hb = B()
    h.bar(hb, [Vector((0, r[0], r[6] + 0.012)) for r in dr_rows], 2 * RIDGE + 0.03, 0.03, G_SKIN, lambda p: Vector((0, 0, 1)))   # хребет крыши (петли дверей)
    out.append(h.outward(hb.finish('frame_r', sharp_deg=30)))
    return out


def body_all():
    sk = hull(); naks = nacelles(); fn = fin(); mb = mast_base()
    h.unite(sk, naks + [fn, mb])
    cuts = []
    b = B(); h.rbox(b, (0, 2.77, 2.33), 0.72, 0.78, 0.47, 0.10, G_COCK); cuts.append(b.finish('cut', sharp_deg=30))   # кабина под фонарём
    h.cut(sk, cuts)
    h.resharp(sk, 50)
    return sk


def clean_src():
    s = hull(); h.unite(s, nacelles() + [fin(), mast_base()]); h.resharp(s, 50); return s


YB = -3.30                                   # стык хвостовой части (зона отрыва)
Y_RAD = 4.12                                 # стык носового обтекателя РЛС


def zones(out):
    """Зоны повреждений: хвостовая часть (с килем и стабилизатором), гондолы двигателей по бортам (с ПЗУ и выхлопом), обтекатель РЛС, кромки разрыва, точки дыма."""
    body = out[0]; objs = {o.name: o for o in out}
    boom = h.split_box(body, 'boom', (0, YB - 5.0, 2.0), (2.0, 5.0, 2.5)); new = [boom]
    rad = h.split_box(body, 'radome', (0, Y_RAD + 1.0, 1.6), (1.0, 1.0, 1.0)); new.append(rad)
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        e = h.split_box(body, f'eng_{sn}', (sx * 1.17, -0.27, 2.24), (0.30, 1.40, 0.42))
        d = objs.get(f'eng_{sn}_det')
        if d is not None: e = h.join([e, d], f'eng_{sn}'); out.remove(d)
        new.append(e)
    t = h.Table(HULL); r = t(YB); ring = h.sec_pts(YB, *r[:6], n=40); zc = (r[0] + r[1]) / 2
    new.append(h.scar_disc('scar_boom', [p + Vector((0, 0.010, 0)) for p in ring], (0, YB + 0.010, zc), (0, 1, 0), seed=3))
    new.append(h.scar_disc('cut_boom', [p + Vector((0, -0.010, 0)) for p in ring], (0, YB - 0.010, zc), (0, 1, 0), seed=4))
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        for nm, xx, sd in ((f'scar_wing_{sn}', 0.925, 5), (f'cut_wing_{sn}', 0.945, 6)):
            p0, ch = wing_pt(sx, xx); tk = ch * 0.13 * 0.5; ring = []
            for k in range(28):
                th = 2 * math.pi * k / 28; f = 0.5 - 0.5 * math.cos(th); zz = tk * math.sin(th) * (1.0 - 0.3 * f) * (1 if f < 0.98 else 0.3)
                ring.append(Vector((sx * xx, p0.y - ch * f, p0.z + zz)))
            cc = Vector((sx * xx, p0.y - ch * 0.5, p0.z)); new.append(h.scar_disc(nm, ring, cc, (sx, 0, 0), seed=sd, inset=0.03))
    src = clean_src()
    h.transfer_normals([o for o in [body] + new if o.name in ('body', 'boom', 'radome', 'eng_r', 'eng_l')], src); h.drop(src)
    h.fx_point('fx_fuel', (0.0, -1.60, 1.30)); h.fx_point('fx_gear', (0.0, 0.0, 2.95))
    INFO['zones'] = {
        'body': 'body, mbase, det, ant, cockpit, gun_mount, turret, gun, swash, lamp_*, steps',
        'tail': 'boom (с килем), tail_det, ant_t, stab_r, stab_l; отрыв по y стыка, обрубок - scar_boom, срез на хвостовой части - cut_boom',
        'radome': 'radome - носовой обтекатель РЛС (свой цвет)',
        'rotor': 'rotor (верхняя втулка с валом) + rotor_b1..3, rotor2 (нижняя) + rotor2_b1..3 - каждая лопасть может отломиться (точка - pivot лопасти); при катапультировании лопасти отстреливаются',
        'wing_r': 'wing_r + wpyl_r (пилоны, законцовочная гондола); обрубок - scar_wing_r, срез - cut_wing_r', 'wing_l': 'wing_l + wpyl_l; scar_wing_l, cut_wing_l',
        'eng_r': 'eng_r (гондола, ПЗУ, выхлоп); дым - fx_eng_r', 'eng_l': 'eng_l; дым - fx_eng_l',
        'cabin': 'glass_f, frame_f, frame_r, cdoor_r, cdoor_l (двери сбрасываются при катапультировании), cockpit',
        'gear': 'gear_n, gear_r, gear_l (файл шасси)'}
    INFO['breaks'] = {'tail': Vector((0, YB, 1.55)), 'wing_r': wing_pt(1, 0.93, 0.45)[0], 'wing_l': wing_pt(-1, 0.93, 0.45)[0]}
    return out + new


def heli(stage=9):
    PARTS.clear(); STATIONS.clear(); h.FX.clear()
    out = [body_all()] + stab() + wing() + canopy()
    if stage >= 2:
        import k52_det as dt
        out += dt.details(out[0])
    if stage >= 3:
        import k52_gear as gr
        out += gr.gear_all(out[0])
    if stage >= 2: out = zones(out)
    return out
