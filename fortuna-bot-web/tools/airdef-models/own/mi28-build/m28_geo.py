# m28_geo.py - свой Ми-28Н: нижний корпус с плоскими бортами, верхняя палуба с редуктором, мотогондолы, хвостовая балка и килевая балка,
# стабилизатор на киле, крыло с обратным V, ступенчатые тандемные фонари (оператор впереди-внизу, лётчик сзади-выше).
# Оси: метры, нос +Y, верх +Z, земля z = 0 (основные колёса), x = 0 - ось симметрии; фюзеляж по строительной горизонтали (как на чертеже 01:
# хвостовое колесо на ~1 м выше земли). Сечения и силуэты - замеры референсной модели mi-28_final в метрах (масштаб 2,309 по длине фюзеляжа 17,01 м,
# _ref/sl_body.json, sl_all.json); из неё ничего не переносится.
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_GLASS, G_COCK, G_SEAM, G_DUCT
from modelkit import B

PARTS, STATIONS, INFO = h.PARTS, h.STATIONS, h.INFO
h.FX.clear()
HUB = Vector((0.0, 0.0, 3.62))              # центр втулки несущего винта
TR_C = Vector((0.68, -10.73, 3.80))         # центр рулевого винта (справа, X-образный)

# ───── нижний корпус + хвостовая балка + килевая балка: (y, верх, низ, полуширина верха, низа, показатель верха, низа) ─────
HULL = [
    (4.92, 1.80, 1.66, 0.03, 0.03, 2.0, 2.0),
    (4.82, 1.93, 1.52, 0.20, 0.22, 2.4, 2.4),
    (4.60, 2.00, 1.40, 0.30, 0.34, 2.6, 2.6),
    (4.40, 2.02, 1.10, 0.37, 0.46, 2.8, 2.8),
    (4.20, 2.02, 0.96, 0.42, 0.56, 3.0, 3.0),
    (3.80, 2.02, 0.94, 0.48, 0.70, 3.2, 3.4),
    (3.50, 2.00, 0.94, 0.56, 0.78, 3.2, 3.6),
    (3.00, 2.02, 0.94, 0.66, 0.86, 3.2, 3.6),
    (2.55, 2.06, 0.92, 0.74, 0.92, 3.2, 3.6),
    (2.40, 2.28, 0.90, 0.77, 0.95, 3.2, 3.6),
    (1.80, 2.32, 0.86, 0.80, 0.98, 3.2, 3.8),
    (1.20, 2.34, 0.83, 0.82, 0.99, 3.2, 3.8),
    (0.40, 2.36, 0.85, 0.84, 0.99, 3.2, 3.8),
    (-1.00, 2.36, 0.86, 0.84, 0.99, 3.2, 3.8),
    (-2.20, 2.36, 0.92, 0.82, 0.97, 3.2, 3.6),
    (-2.60, 2.37, 0.97, 0.78, 0.93, 3.0, 3.4),
    (-3.00, 2.38, 1.08, 0.66, 0.84, 2.8, 3.0),
    (-3.40, 2.39, 1.17, 0.52, 0.58, 2.8, 2.8),
    (-3.80, 2.37, 1.20, 0.47, 0.46, 3.0, 3.0),
    (-5.00, 2.35, 1.27, 0.44, 0.40, 3.0, 3.0),
    (-7.00, 2.30, 1.38, 0.40, 0.34, 3.0, 3.0),
    (-9.00, 2.30, 1.50, 0.36, 0.31, 3.0, 3.0),
    (-9.40, 2.62, 1.51, 0.34, 0.30, 3.0, 3.0),
    (-9.80, 3.02, 1.56, 0.31, 0.27, 2.8, 2.8),
    (-10.20, 3.72, 1.73, 0.28, 0.24, 2.6, 2.6),
    (-10.60, 4.00, 2.26, 0.24, 0.21, 2.4, 2.4),
    (-11.00, 3.97, 2.85, 0.21, 0.18, 2.2, 2.2),
    (-11.40, 3.92, 3.44, 0.16, 0.14, 2.0, 2.0),
    (-11.68, 3.88, 3.78, 0.04, 0.04, 2.0, 2.0),
]
Y_NOSE, Y_TAIL = 4.92, -11.68
# верхняя палуба за кабиной лётчика: обтекатель главного редуктора и отсеки оборудования
FAIR = [
    (1.30, 3.02, 2.28, 0.44, 0.64, 2.4, 2.6),
    (1.00, 3.14, 2.28, 0.54, 0.70, 2.6, 2.8),
    (-0.60, 3.15, 2.28, 0.58, 0.72, 2.6, 2.8),
    (-1.80, 3.05, 2.28, 0.56, 0.72, 2.6, 2.8),
    (-2.60, 2.93, 2.28, 0.50, 0.68, 2.4, 2.6),
    (-3.00, 2.84, 2.30, 0.42, 0.58, 2.2, 2.4),
    (-3.45, 2.50, 2.32, 0.20, 0.32, 2.0, 2.0),
]
# мотогондолы (по одной на борт, центр NAC_X): (y, верх, низ, hw верха, hw низа, nt, nb)
NAC_X = 1.00
NAC = [
    (0.76, 2.64, 2.32, 0.16, 0.16, 2.0, 2.0),
    (0.55, 2.76, 2.20, 0.30, 0.30, 2.2, 2.2),
    (0.30, 3.00, 2.09, 0.40, 0.40, 2.4, 2.4),
    (0.00, 3.08, 2.04, 0.43, 0.43, 2.6, 2.6),
    (-1.50, 3.06, 2.06, 0.44, 0.44, 2.6, 2.6),
    (-2.10, 2.94, 2.07, 0.42, 0.42, 2.4, 2.4),
    (-2.50, 2.74, 2.09, 0.31, 0.31, 2.2, 2.2),
    (-3.10, 2.54, 2.10, 0.17, 0.17, 2.0, 2.0),
]


def hull():
    t = h.Table(HULL); ys = sorted(set([r[0] for r in HULL] + h.ys_range(Y_NOSE, Y_TAIL, 0.16)), reverse=True)
    return h.body('body', t, ys, n=60, cap0=True, cap1=True, sharp=50)


def fairing():
    t = h.Table(FAIR); return h.body('fair', t, h.ys_range(1.30, -3.45, 0.12), n=48, sharp=50)


def nacelles():
    out = []
    for sx in (1, -1):
        rows = [r + (sx * NAC_X,) for r in NAC]; t = h.Table(rows)
        out.append(h.body(f'nac_{"r" if sx > 0 else "l"}', t, h.ys_range(0.76, -3.10, 0.11), n=44, sharp=50))
    return out


STAB = dict(le=-10.42, ch=1.00, z=3.70, x0=-0.18, x1=-2.20)          # стабилизатор на верху киля, влево (сторона против рулевого винта)


def stab():
    secs = [((STAB['x1'], STAB['le'] - 0.10, STAB['z'] - 0.02), STAB['ch'] - 0.20, 0.10, (0, -1, 0), (0, 0, 1)),
            ((STAB['x0'], STAB['le'], STAB['z']), STAB['ch'], 0.12, (0, -1, 0), (0, 0, 1))]
    return [h.wing_obj('stab_l', secs, nu=14, sharp=40)]


WING = dict(x0=0.95, x1=2.52, le=0.02, ch=1.04, z0=2.26, anh=15.5)


def wing_pt(sx, x, frac=0.0):
    """Точка на средней линии крыла: x - размах (м от оси), frac - доля хорды от носка."""
    W = WING; z = W['z0'] - (x - 1.25) * math.tan(math.radians(W['anh'])); ch = W['ch']
    return Vector((sx * x, W['le'] - ch * frac, z)), ch


def wing():
    out = []; a = math.radians(WING['anh'])
    for sx in (1, -1):
        secs = []
        for x, tc in ((0.95, 0.17), (1.25, 0.17), (1.80, 0.15), (2.52, 0.13)):
            p, ch = wing_pt(sx, x); secs.append((p, ch, tc, (0, -1, 0), (sx * math.sin(a), 0, math.cos(a))))
        if sx < 0: secs.reverse()
        out.append(h.wing_obj(f'wing_{"r" if sx > 0 else "l"}', secs, nu=18, sharp=40))
    return out


# ───── фонари: кольцо - многогранник из плоских бронестёкол, y точки = yb - (z - zs) * slope ─────
def can_ring(yb, zs, ws, zt, wt, slope, bulge=1.0):
    zm = zs + (zt - zs) * 0.55; wm = ws * bulge
    pts2 = [(ws, zs - 0.22), (ws, zs), (wm, zm), (wt, zt), (-wt, zt), (-wm, zm), (-ws, zs), (-ws, zs - 0.22)]
    return [Vector((x, yb - (z - zs) * slope, z)) for x, z in pts2]


GUN_CAN = [(3.66, 2.00, 0.40, 2.26, 0.20, 0.95, 1.0), (3.42, 2.00, 0.54, 2.50, 0.29, 0.22, 1.02), (3.00, 2.02, 0.64, 2.56, 0.33, 0.0, 1.03),
           (2.62, 2.06, 0.72, 2.56, 0.34, 0.0, 1.03), (2.48, 2.08, 0.74, 2.52, 0.34, -0.30, 1.0)]
PIL_CAN = [(2.42, 2.28, 0.56, 2.80, 0.30, 0.95, 1.0), (2.16, 2.30, 0.70, 3.02, 0.40, 0.25, 1.03), (1.80, 2.32, 0.78, 3.06, 0.45, 0.0, 1.04),
           (1.40, 2.34, 0.80, 3.08, 0.46, 0.0, 1.04), (1.26, 2.34, 0.80, 3.08, 0.46, -0.20, 1.0)]


DOORS = {'glass_g': (-1, 1, 3), 'glass_p': (1, 1, 3)}      # дверь: борт (оператор - слева, лётчик - справа, фото 04), ряды фонаря от-до; петли сверху


def strip(name, rings, ks, th=0.012, mat=G_GLASS):
    """Стекло тонкой оболочкой по полосе точек ks колец (наружная и внутренняя сторона, закрыта по контуру)."""
    b = B(); rr = []
    for r in rings:
        pts = [r[k] for k in ks]; zc = r[1].z + 0.25
        rr.append(pts + [p + (Vector((0, p.y, zc)) - p).normalized() * th for p in reversed(pts)])
    b.loft(rr, mat, cap0=mat, cap1=mat); return h.outward(b.finish(name, sharp_deg=25))


def canopy():
    out = []
    for nm, rows in (('glass_g', GUN_CAN), ('glass_p', PIL_CAN)):
        rings = [can_ring(*r) for r in rows]; sx, i0, i1 = DOORS[nm]; sn = nm[-1]
        dk = [1, 2, 3] if sx > 0 else [4, 5, 6]; rest = [3, 4, 5, 6] if sx > 0 else [1, 2, 3, 4]
        gl = [strip(nm, rings[:i0 + 1], [1, 2, 3, 4, 5, 6]), strip('g2', rings[i0:i1 + 1], rest), strip('g4', rings[i1:], [1, 2, 3, 4, 5, 6])]
        out.append(h.join(gl, nm))
        fb = B(); db = B(); nrm = lambda p, r0=rows[0]: (p - Vector((0, p.y, r0[1] - 0.3))).normalized()
        mid = dk[1]
        for k in (1, 2, 3, 4, 5, 6):
            if k == mid:
                h.bar(fb, [r[k] for r in rings[:i0 + 1]], 0.05, 0.032, G_SKIN, nrm); h.bar(fb, [r[k] for r in rings[i1:]], 0.05, 0.032, G_SKIN, nrm)
                h.bar(db, [r[k] for r in rings[i0:i1 + 1]], 0.04, 0.026, G_SKIN, nrm)
            else: h.bar(fb, [r[k] for r in rings], 0.05, 0.032, G_SKIN, nrm)
        sk_ = [strip('sk', rings, [0, 1], th=0.02, mat=G_SKIN), strip('sk', rings, [6, 7], th=0.02, mat=G_SKIN)]          # юбка фонаря - обшивка до корпуса
        for i, r in enumerate(rings):
            if i0 < i < i1:
                h.bar(fb, [r[k] for k in rest[:-1]] if sx > 0 else [r[k] for k in rest[1:]], 0.06, 0.034, G_SKIN, nrm)
                h.bar(db, [r[k] for k in dk], 0.05, 0.03, G_SKIN, nrm)
            else: h.bar(fb, [r[1], r[2], r[3], r[4], r[5], r[6]], 0.06, 0.034, G_SKIN, nrm)
        for r in (rings[i0], rings[i1]): h.bar(db, [r[k] + nrm(r[k]) * 0.006 for k in dk], 0.035, 0.022, G_SKIN, nrm)     # обвод двери
        h.bar(db, [r[dk[0]] + nrm(r[dk[0]]) * 0.006 for r in rings[i0:i1 + 1]], 0.035, 0.022, G_SKIN, nrm)
        h.bar(db, [r[dk[-1]] + nrm(r[dk[-1]]) * 0.006 for r in rings[i0:i1 + 1]], 0.035, 0.022, G_SKIN, nrm)
        out.append(h.join([h.outward(fb.finish('fr', sharp_deg=30))] + sk_, nm.replace('glass', 'frame')))
        dg = strip('dglass', rings[i0:i1 + 1], dk, th=0.014)
        dfr = h.outward(db.finish('dframe', sharp_deg=30)); d = h.join([dg, dfr], f'cdoor_{sn}'); out.append(d)
        top = 3 if sx > 0 else 4; a = rings[i0][top]; c = rings[i1][top]; ax = (c - a).normalized(); piv = (a + c) / 2
        cen = sum((v.co for v in d.data.vertices), Vector()) / len(d.data.vertices)
        q = Matrix.Translation(piv) @ Matrix.Rotation(math.radians(60), 4, ax) @ Matrix.Translation(-piv) @ cen
        if abs(q.x) < abs(cen.x): ax = -ax
        PARTS[d.name] = dict(pivot=piv, axis=ax, range=(0.0, 80.0), kind='door', eject=True,
                             note=('дверь оператора (левый борт, передняя кабина)' if sn == 'g' else 'дверь лётчика (правый борт, задняя кабина)') +
                                  ': петли по верхней кромке; плюс - вверх-наружу. При аварийном покидании сбрасывается (отдельный объект)')
    return out


CAB_CUTS = (((0, 3.02, 1.76), 0.56, 0.60, 0.38), ((0, 1.84, 2.06), 0.64, 0.56, 0.36))


def body_all():
    sk = hull(); naks = nacelles(); fr = fairing()
    h.unite(sk, naks + [fr])
    cuts = []
    for rows, floor in ((GUN_CAN, 1.38), (PIL_CAN, 1.70)):                     # вырез кабины по следу фонаря (на 4 см внутрь рамы), до пола
        rings = []
        for r in rows:
            q = can_ring(*r); zs = r[1]; cc = lambda p: Vector((0, p.y, zs + 0.25))
            ins = [p + (cc(p) - p).normalized() * 0.04 for p in q[1:7]]
            rings.append([Vector((ins[0].x, q[1].y, floor))] + ins + [Vector((ins[-1].x, q[6].y, floor))])
        b = B(); b.loft(rings, G_COCK, cap0=G_COCK, cap1=G_COCK); cuts.append(h.outward(b.finish('cut', sharp_deg=30)))
    h.cut(sk, cuts)
    h.resharp(sk, 50)
    return sk


YB = -3.60                                   # стык хвостовой балки с фюзеляжем (зона отрыва)


def clean_src():
    src = hull(); h.unite(src, nacelles() + [fairing()]); h.resharp(src, 50); return src


def zones(out):
    """Зоны повреждений отдельными объектами: хвостовая балка (с килевой балкой), мотогондолы, кромки разрыва, точки дыма."""
    body = out[0]; objs = {o.name: o for o in out}
    boom = h.split_box(body, 'boom', (0, YB - 9.0, 3.0), (2.5, 9.0, 3.5)); new = [boom]
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        e = h.split_box(body, f'eng_{sn}', (sx * 1.04, -1.17, 2.60), (0.46, 1.96, 0.58))
        d = objs.get(f'eng_{sn}_det')
        if d is not None: e = h.join([e, d], f'eng_{sn}'); out.remove(d)
        new.append(e)
    t = h.Table(HULL); r = t(YB); ring = h.sec_pts(YB, *r[:6], n=40); zc = (r[0] + r[1]) / 2
    new.append(h.scar_disc('scar_boom', [p + Vector((0, 0.010, 0)) for p in ring], (0, YB + 0.010, zc), (0, 1, 0), seed=3))
    new.append(h.scar_disc('cut_boom', [p + Vector((0, -0.010, 0)) for p in ring], (0, YB - 0.010, zc), (0, 1, 0), seed=4))
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'
        for nm, xx, sd in ((f'scar_wing_{sn}', 1.48, 5), (f'cut_wing_{sn}', 1.50, 6)):
            p0, ch = wing_pt(sx, xx); tk = ch * 0.16 * 0.5; ring = []
            for k in range(28):
                th = 2 * math.pi * k / 28; f = 0.5 - 0.5 * math.cos(th); zz = tk * math.sin(th) * (1.0 - 0.3 * f) * (1 if f < 0.98 else 0.3)
                ring.append(Vector((sx * xx, p0.y - ch * f, p0.z + zz)))
            cc = Vector((sx * xx, p0.y - ch * 0.5, p0.z)); new.append(h.scar_disc(nm, ring, cc, (sx, 0, 0), seed=sd, inset=0.03))
    src = clean_src()
    h.transfer_normals([o for o in [body] + new if o.name in ('body', 'boom', 'eng_r', 'eng_l')], src); h.drop(src)
    h.fx_point('fx_fuel', (0.0, -1.00, 1.30)); h.fx_point('fx_gear', (HUB.x, HUB.y, 3.30))
    INFO['zones'] = {
        'body': 'body, det, ant, cockpit, steps, cdoor_*, turret, gun, sight, swash, lamp_*, gear_* (неубирающееся шасси)',
        'tail': 'boom (с килевой балкой), tail_det, ant_t, stab_l, gear_t (хвостовая опора), trotor, trotor_b1..4; отрыв по y стыка, обрубок - scar_boom, срез на балке - cut_boom',
        'rotor': 'rotor (втулка) + rotor_b1..5 - каждая лопасть может отломиться у шарнира (точка - pivot лопасти); radar - шар РЛС над втулкой',
        'wing_r': 'wing_r + wpyl_r (пилоны); обрубок - scar_wing_r, срез - cut_wing_r', 'wing_l': 'wing_l + wpyl_l; scar_wing_l, cut_wing_l',
        'eng_r': 'eng_r (гондола, ПЗУ, выхлоп с ЭВУ); дым - fx_eng_r', 'eng_l': 'eng_l; дым - fx_eng_l', 'cabin': 'glass_g, frame_g, glass_p, frame_p, cdoor_g, cdoor_p, cockpit'}
    INFO['breaks'] = {'tail': Vector((0, YB, 1.80)), 'wing_r': wing_pt(1, 1.49, 0.45)[0], 'wing_l': wing_pt(-1, 1.49, 0.45)[0]}
    return out + new


def heli(stage=9):
    PARTS.clear(); STATIONS.clear(); h.FX.clear()
    out = [body_all()] + stab() + wing() + canopy()
    if stage >= 2:
        import m28_det as dt
        out += dt.details(out[0])
    if stage >= 3:
        import m28_gear as gr
        out += gr.gear_all(out[0])
    if stage >= 2: out = zones(out)
    return out
