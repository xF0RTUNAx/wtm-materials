# RAH-66 Comanche - свой вертолёт игры, ключ h_rah66. Свои меши: форма по картинкам Mark (01 чертёж, фото 02-08) и замерам референсной модели
# (референс/boeing-sikorsky_rah-66_comanche.glb - только силуэты и сечения: _ref/, масштаб 0,957 по Ø несущего 11,90; вершины, текстуры, UV не взяты).
# Оси: X вправо, Y нос, Z верх, Y=0 ось несущего винта, Z=0 земля (низ колёс в выпущенном положении).
# Выбор формы (rev 2, замечание Mark 2026-12-07): втулка по референсной модели - конус-«абажур» над втулкой, лопасти в гранёных стаканах; хвост - Т-образный стабилизатор с концевыми шайбами (03, 04, 08).
# Подвижные части: rotor (5 лопастей), trotor (фенестрон, 8 лопастей, ось X), gear_r / gear_l / gear_t (уборка шасси), bay_r / bay_l (створки отсеков с ракетами),
# gun_az / gun_el (пушка под носом). Кабина: тандем, кресла, доски, экипаж; стекло тонированное. AH_PARK=1 - стояночная копия.
import sys, os, math, importlib, json
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.environ['AH_DIR']
KIT = os.path.join(HERE, '..', '_вертолёты_запад'); sys.path.insert(0, KIT)
import bpy
from mathutils import Vector as V, Matrix
import hk; importlib.reload(hk)
import hk_win; importlib.reload(hk_win)
from hk import rpoly, loft
from hk import loft_keys, loft_xz, rrect, cyl, tube, box, wing, revolve, wheel, blade, mirror_x, join, set_origin, rotx, roty, rotz, transform
from hk_win import bvh_of, surf, patch, outline, flip, pilot

PARK = os.environ.get('AH_PARK') == '1'
MATS = hk.begin('RAH66', {
    'skin': ((0.16, 0.17, 0.17), 0.55, 0.0), 'skin_d': ((0.12, 0.13, 0.13), 0.6, 0.0), 'metal': ((0.40, 0.40, 0.39), 0.4, 0.85), 'dark': ((0.03, 0.03, 0.03), 0.7, 0.0),
    'glass': ((0.55, 0.62, 0.66), 0.05, 0.0), 'cock': ((0.07, 0.075, 0.08), 0.7, 0.0), 'blade': ((0.09, 0.095, 0.09), 0.6, 0.0), 'tyre': ((0.07, 0.07, 0.065), 0.9, 0.0),
    'sensor': ((0.02, 0.025, 0.03), 0.15, 0.3), 'light': ((0.6, 0.1, 0.08), 0.3, 0.0), 'crew': ((0.24, 0.25, 0.20), 0.8, 0.0), 'helmet': ((0.28, 0.29, 0.26), 0.5, 0.0)})
OBJ = {}
PARTS = {}
BREAK_Y = -2.95          # стык хвостовой балки с фюзеляжем: точка отрыва хвоста
FX, ZONES, CLIP = {}, {}, {}
FLARES = {}
FRAMES = []          # рамы фонаря (rev 3.1): полилинии для винтов в краске


def scar(name, ring, c, n, off, seed=1):
    """кромка разрыва: рваный опалённый диск по сечению ring (точки 3D), чуть сдвинут по n; в игре скрыт, показывается после отрыва"""
    import random
    rnd = random.Random(seed); n = V(n).normalized(); c = V(c)
    cen = sum((V(p) for p in ring), V()) / len(ring) + n * off
    verts = [cen] + [cen + (V(p) + n * off - cen) * (0.97 - 0.10 * rnd.random()) for p in ring]
    faces = [(0, 1 + i, 1 + (i + 1) % len(ring)) for i in range(len(ring))]
    if (V(verts[1]) - cen).cross(V(verts[2]) - cen).dot(n) < 0: faces = [tuple(reversed(f)) for f in faces]
    return hk.obj(name, verts, faces, 'dark', 10.0)
HUB = V((0, 0, 3.20)); R_MAIN = 5.95
TR_HUB = V((0, -6.54, 1.53)); R_TAIL = 0.66; R_DUCT = 0.70


def keep(o):
    OBJ[o.name] = o
    return o


def S(zb, wb, rb, ws, zl, zu, wt, zt, rt=0.02, rs=0.02, ztop=None, i=0.0):
    ztop = zt if ztop is None else ztop
    return [(0, zb + i), (max(0.01, wb - i), zb + i, rb), (ws - i, zl, rs), (ws - i, zu, rs), (max(0.01, wt - i), zt - i, rt), (0, ztop - i)]


# гранёное сечение: низ, нижняя грань к скуле, скула, верхняя грань, верх (острые рёбра - малые радиусы)
KEYS = [(-5.40, (0.88, 0.14, 0.02, 0.36, 1.20, 1.25, 0.18, 1.56, 0.02, 0.02, 1.58)),
        (-4.95, (0.82, 0.18, 0.02, 0.44, 1.20, 1.25, 0.22, 1.60, 0.02, 0.02, 1.63)),
        (-3.95, (0.65, 0.25, 0.02, 0.66, 1.18, 1.24, 0.30, 1.72, 0.02, 0.02, 1.74)),
        (-2.95, (0.65, 0.32, 0.02, 0.78, 1.22, 1.28, 0.40, 1.82, 0.02, 0.02, 1.85)),
        (-1.95, (0.62, 0.40, 0.02, 0.96, 1.42, 1.48, 0.50, 2.15, 0.02, 0.02, 2.23)),
        (-0.95, (0.61, 0.45, 0.02, 0.98, 1.46, 1.52, 0.55, 2.36, 0.02, 0.02, 2.84)),
        (-0.45, (0.61, 0.45, 0.02, 1.00, 1.45, 1.50, 0.58, 2.40, 0.02, 0.02, 2.84)),
        (0.55, (0.62, 0.45, 0.02, 1.00, 1.42, 1.48, 0.60, 2.25, 0.02, 0.02, 2.62)),
        (0.85, (0.62, 0.45, 0.02, 0.99, 1.41, 1.47, 0.42, 2.22, 0.02, 0.02, 2.52)),   # rev 3: горб за фонарём, крыша фонаря уходит в него
        (1.05, (0.62, 0.44, 0.02, 0.98, 1.40, 1.46, 0.58, 1.80, 0.02, 0.02, 1.84)),
        (1.55, (0.61, 0.42, 0.02, 0.95, 1.40, 1.46, 0.56, 1.78, 0.02, 0.02, 1.82)),
        (2.55, (0.60, 0.32, 0.02, 0.76, 1.34, 1.40, 0.50, 1.76, 0.02, 0.02, 1.80)),
        (3.05, (0.62, 0.25, 0.02, 0.64, 1.32, 1.38, 0.42, 1.76, 0.02, 0.02, 1.80)),
        (3.55, (0.72, 0.20, 0.02, 0.54, 1.22, 1.27, 0.24, 1.86, 0.02, 0.02, 1.91)),
        (4.05, (0.84, 0.14, 0.02, 0.47, 1.20, 1.24, 0.16, 1.72, 0.02, 0.02, 1.77)),
        (4.55, (0.92, 0.10, 0.02, 0.40, 1.20, 1.24, 0.10, 1.50, 0.02, 0.02, 1.53)),
        (4.95, (1.10, 0.03, 0.01, 0.06, 1.18, 1.20, 0.03, 1.30, 0.01, 0.01, 1.32))]


def keyset(y0=-99, y1=99, inset=0.0):
    return [(y, S(*k[:8], rt=k[8], rs=k[9], ztop=k[10], i=inset)) for y, k in sorted(KEYS) if y0 <= y <= y1]


def cut_apply(f, cuts):
    for c in cuts:
        m = f.modifiers.new('B', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
        bpy.context.view_layer.objects.active = f
        bpy.ops.object.modifier_apply(modifier=m.name); bpy.data.objects.remove(c)


def fuselage():
    f = loft_keys('fuselage', keyset(BREAK_Y, 99), step=0.10, ne=2, na=2, mat='skin', smooth=20.0)
    # хвостовая балка от стыка (точка отрыва BREAK_Y) + кольцевой канал фенестрона + киль - одна зона «tail»
    o = [loft_keys('boom', keyset(-99, BREAK_Y), step=0.10, ne=2, na=2, mat='skin', smooth=20.0)]
    sec = [(x, BREAK_Y, z) for x, z in rpoly(dict(keyset())[BREAK_Y], 2, 2)]
    keep(scar('scar_tail', sec, V((0, BREAK_Y, 0)), V((0, 1, 0)), 0.012))
    keep(scar('cut_tail', sec, V((0, BREAK_Y, 0)), V((0, -1, 0)), 0.012))
    sh = [(-5.25, rrect(0, 1.45, 0.60, 1.10, 0.10)), (-5.55, rrect(0, 1.42, 0.62, 1.70, 0.20)), (-6.00, rrect(0, 1.30, 0.62, 2.06, 0.25)), (-6.60, rrect(0, 1.36, 0.60, 2.16, 0.25)),
          (-7.15, rrect(0, 1.46, 0.56, 2.04, 0.25)), (-7.50, rrect(0, 1.75, 0.46, 1.40, 0.20)), (-7.70, rrect(0, 1.90, 0.30, 0.70, 0.12))]
    shroud = loft_xz('shroud', sh, 'skin', step=0.12, smooth=20.0)
    cut_apply(shroud, [cyl('duct_cut', TR_HUB + V((-0.6, 0, 0)), TR_HUB + V((0.6, 0, 0)), R_DUCT, 40, mat='skin')])
    o.append(shroud)
    o.append(revolve('duct', [(-0.31, R_DUCT + 0.05), (-0.26, R_DUCT), (0.26, R_DUCT), (0.31, R_DUCT + 0.05)], TR_HUB, (1, 0, 0), 40, 'skin_d', 40.0, False, False))
    o.append(revolve('tr_housing', [(-0.20, 0.0), (-0.20, 0.14), (0.05, 0.15), (0.20, 0.12), (0.26, 0.0)], TR_HUB, (1, 0, 0), 20, 'skin_d', 40.0, False, False))
    for k in range(10):
        a = math.radians(18 + 36 * k); d = V((0, math.cos(a), math.sin(a)))
        o.append(box(f'stator{k}', TR_HUB + V((-0.15, 0, 0)) + d * (R_DUCT + 0.14) / 2, (0.03, 0.10, R_DUCT - 0.13), 0.005, 'skin_d',
                     rot=Matrix.Rotation(a - math.pi / 2, 3, 'X') @ rotz(0)))
    # киль от верха канала вверх-назад; Т-стабилизатор с концевыми шайбами
    o.append(wing('fin', [((0, -6.40, 2.30), (0, -1, 0), (1, 0, 0), 1.10, 0.14), ((0, -7.05, 2.90), (0, -1, 0), (1, 0, 0), 0.95, 0.13),
                          ((0, -7.55, 3.32), (0, -1, 0), (1, 0, 0), 0.82, 0.12)], 12, 'skin', 25.0))
    for s in (1, -1):
        o.append(wing(f'tstab_{s}', [((0.04 * s, -7.45, 3.30), (0, -1, 0), (0, 0, 1), 0.70, 0.11), ((1.80 * s, -7.67, 3.30), (0, -1, 0), (0, 0, 1), 0.50, 0.10)], 10, 'skin', 25.0))
        o.append(wing(f'endplate_{s}', [((1.82 * s, -7.49, 2.98), (0, -1, 0), (1, 0, 0), 0.55, 0.10), ((1.82 * s, -7.67, 3.62), (0, -1, 0), (1, 0, 0), 0.45, 0.10)], 8, 'skin', 25.0))
    o.append(box('fin_light', (0, -8.25, 3.32), (0.04, 0.08, 0.05), 0.01, 'light'))
    keep(join(o, 'tail'))
    return f


def openings(f):
    """кабина: остекление гранёным фонарём, внутренности, экипаж"""
    T = bvh_of(f)
    def C(ws, zs, wsh, zsh, wt, zt, ztop):
        return [(0, zs), (ws, zs, 0.0), (wsh, zsh, 0.0), (wt, zt, 0.0), (0, ztop)]
    # rev 3 (замечание Mark 2026-12-07: «кабина внедрена в корпус, винт выше кабины»): фонарь - продолжение верхних граней корпуса,
    # борта стекла сходятся кверху (как в сечениях референса y 2,3-3,05: от скулы к узкой крыше), подоконник шире, крыша на 0,24 м ниже;
    # было: вертикальные стенки 0,5 м на узкой крыше фюзеляжа - «теплица» сверху
    # rev 3.1 (фото музея 05-07): окна высокие - подоконник спускается почти до скулы корпуса, у переднего окна ниже, чем у заднего
    keys = [(0.80, C(0.76, 1.78, 0.44, 2.18, 0.22, 2.46, 2.50)), (1.30, C(0.82, 1.76, 0.45, 2.18, 0.23, 2.46, 2.50)), (2.10, C(0.80, 1.74, 0.43, 2.14, 0.22, 2.42, 2.46)),
            (2.70, C(0.70, 1.74, 0.39, 2.05, 0.20, 2.32, 2.36)), (3.15, C(0.58, 1.76, 0.33, 1.92, 0.17, 2.12, 2.15)), (3.55, C(0.44, 1.82, 0.25, 1.86, 0.14, 1.88, 1.90))]   # rev 3.1c: основание лобового ровно на гребне носа (ключ корпуса 3,55)
    # rev 2: подоконник (нижняя кромка стекла) каждого ключа сажается на обшивку (луч сверху вниз по корпусу) и уходит под неё на 1,5 см -
    # стекло доведено до корпуса по всему периметру, в том числе у лобового стекла (было на 17 см выше обшивки)
    # сечения через 0,2 м (линейно между ключами - грани стекла остаются плоскими, а подоконник идёт по изгибу обшивки)
    dense = []
    for j in range(len(keys) - 1):
        (y0, h0), (y1, h1) = keys[j], keys[j + 1]; n = max(1, math.ceil((y1 - y0) / 0.1 - 1e-6))   # сечения через 0,1 м - как шаг лофта корпуса
        for i in range(n):
            t = i / n; dense.append((y0 + (y1 - y0) * t, [tuple(a + (b - a) * t for a, b in zip(p0, p1)) for p0, p1 in zip(h0, h1)]))
    dense.append((keys[-1][0], [tuple(p) for p in keys[-1][1]]))
    hz = lambda x, y: (lambda h: h.z if h is not None else None)(T.ray_cast(V((x, y, 3.6)), V((0, 0, -1)))[0])
    hx = lambda y, z: (lambda h: h.x if h is not None else None)(T.ray_cast(V((0, y, z)), V((1, 0, 0)))[0])
    # rev 3.1b (замечание Mark: «рваности вместо нормального внедрения»): подоконник - ровная линия по высоте (как на фото: низ заднего окна прямой,
    # у переднего ниже), точка подоконника - где эта высота выходит на обшивку (луч изнутри вбок); вырез корпуса - ровно по этой линии,
    # край обшивки совпадает с краем стекла, рама подоконника закрывает шов
    ZS = [(0.80, 1.58), (1.95, 1.55), (2.15, 1.49), (2.70, 1.43), (3.15, 1.41), (3.55, 1.45)]
    def zs_at(y):
        for (ya, za), (yb, zb) in zip(ZS, ZS[1:]):
            if y <= yb: return za + (zb - za) * max(0.0, (y - ya) / (yb - ya))
        return ZS[-1][1]
    sill = []
    for j, (y, half) in enumerate(dense):
        half = [list(p) for p in half]; half[1][2] = 0.0
        if j < len(dense) - 1:
            z = zs_at(y); x = hx(y, z)
            if x is not None: half[1][0] = x - 0.006; half[1][1] = z
            xe = x if x is not None else half[1][0]
        else:                     # лобовая дуга ложится на нос: все точки на 1,2 см над обшивкой
            ws = half[1][0]; z = hz(ws, y); half[1][1] = z - 0.015 if z is not None else half[1][1]; xe = ws
            for p in half[2:]:
                zz = hz(p[0], y)
                if zz is not None: p[1] = zz + 0.012
        half = [tuple(p) for p in half]; dense[j] = (y, half); sill.append((y, xe, half[1][1]))
    for j, (y, half) in enumerate(keys):
        keys[j] = next(d for d in dense if abs(d[0] - y) < 1e-6)
    print('фонарь: подоконник', [(round(y, 2), round(z, 3)) for y, _, z in sill])
    # стекло - открытая снизу оболочка (без донышка, чтобы видно кабину)
    from hk import rpoly, loft
    glass = keep(loft('canopy_glass', [[(x, y, z) for x, z in rpoly(half, 2, 1)[1:]] for y, half in dense], True, True, 'glass', 10.0, closed=False))
    # rev 3.1 - рамы по фото (картинки 05, 06, 07; _ref_фонарь c02, c05): лобовое стекло одной панелью (без средней стойки); с борта два больших окна -
    # заднее (задний лётчик) и переднее (передний, спускается ниже); стойка A наклонная вдоль лобового, стойка B почти вертикальная между кабинами,
    # у заднего окна срезан нижний передний угол; рамы плоские 6-8 см с двумя рядами винтов (винты - в краске по _frames.json); крыша - узкая полоса по оси
    import bisect, bmesh
    ys = [d[0] for d in dense]

    def cpt(y, u, sgn=1):
        """точка на стекле: y вдоль, u - индекс профиля (1 подоконник, 2 плечо, 3 угол крыши, 4 ось крыши), дробный"""
        y = min(max(y, ys[0]), ys[-1]); j = max(0, min(len(dense) - 2, bisect.bisect_right(ys, y) - 1))
        t = (y - ys[j]) / max(1e-6, ys[j + 1] - ys[j])
        def at(half):
            i = min(int(math.floor(u)), 3); f = u - i; pa, pb = half[i], half[i + 1]
            return pa[0] + (pb[0] - pa[0]) * f, pa[1] + (pb[1] - pa[1]) * f
        (x0, z0), (x1, z1) = at(dense[j][1]), at(dense[j + 1][1])
        return V((sgn * (x0 + (x1 - x0) * t), y, z0 + (z1 - z0) * t))

    def path(pts_yu, sgn=1, n=6):
        """ломаная по стеклу через точки (y, u), каждая часть делится на n: список (y, u, sgn)"""
        out = []
        for (ya, ua), (yb, ub) in zip(pts_yu, pts_yu[1:]):
            for k in range(n): t = k / n; out.append((ya + (yb - ya) * t, ua + (ub - ua) * t, sgn))
        out.append((pts_yu[-1][0], pts_yu[-1][1], sgn)); return out

    def nrm_at(y, u, sgn):
        """нормаль стекла наружу: по разностям вдоль y и вдоль профиля (на изломе - биссектриса граней)"""
        e = 0.06; du = cpt(y, min(4.0, u + e), sgn) - cpt(y, max(1.0, u - e), sgn); dy = cpt(y + e, u, sgn) - cpt(y - e, u, sgn)
        n = dy.cross(du).normalized() if sgn > 0 else du.cross(dy).normalized()
        p = cpt(y, u, sgn)
        if n.dot(V((p.x, 0, p.z - 1.55))) < 0: n = -n
        return n

    def band(nm, sm, w, th=0.012):
        """плоская рама: полоса шириной w по стеклу, высота th над стеклом; sm - точки (y, u, sgn)"""
        pts = [cpt(*q) for q in sm]; vs = []; m = len(pts)
        for i, (q, p) in enumerate(zip(sm, pts)):
            t = (pts[min(i + 1, m - 1)] - pts[max(i - 1, 0)]).normalized(); n = nrm_at(*q)
            s = t.cross(n).normalized()
            vs += [p + s * w / 2 - n * 0.016, p - s * w / 2 - n * 0.016, p - s * w / 2 + n * th, p + s * w / 2 + n * th]
        fs = [(4 * i + k, 4 * i + (k + 1) % 4, 4 * i + 4 + (k + 1) % 4, 4 * i + 4 + k) for i in range(m - 1) for k in range(4)]
        fs += [(3, 2, 1, 0), (4 * m - 4, 4 * m - 3, 4 * m - 2, 4 * m - 1)]
        o = hk.obj(nm, vs, fs, 'skin_d', 30.0)
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
        FRAMES.append(dict(name=nm, w=w, pts=[[round(c, 4) for c in p] for p in pts]))
        return o

    Y_REAR, Y_B, Y_WS = ys[0] + 0.02, 2.05, 2.85          # задняя кромка, стойка B, верх лобового стекла
    fr = [band('cf_spine', path([(Y_REAR, 4.0), (Y_WS, 4.0)], n=14), 0.05),
          band('cf_ws_top', path([(Y_WS, 3.0), (Y_WS, 4.0)], 1, 4) + path([(Y_WS, 4.0), (Y_WS, 3.0)], -1, 4)[1:], 0.07),
          band('cf_ws_base', path([(ys[-1] - 0.045, 1.0), (ys[-1] - 0.045, 4.0)], 1, 8) + path([(ys[-1] - 0.045, 4.0), (ys[-1] - 0.045, 1.0)], -1, 8)[1:], 0.09)]
    for sgn in (1, -1):
        sd = 'r' if sgn > 0 else 'l'
        fr += [band(f'cf_sill_{sd}', path([(Y_REAR - 0.02, 1.0), (ys[-1], 1.0)], sgn, 48), 0.08),                       # подоконник
               band(f'cf_top_{sd}', path([(Y_REAR, 3.0), (Y_WS, 3.0)], sgn, 14), 0.06),                                    # угол крыши
               band(f'cf_post_c_{sd}', path([(Y_REAR, 1.0), (Y_REAR, 2.0), (Y_REAR, 3.0), (Y_REAR, 4.0)], sgn, 3), 0.08),  # задняя кромка
               band(f'cf_post_b_{sd}', path([(Y_B, 1.0), (Y_B, 2.0), (Y_B, 3.0), (Y_B, 4.0)], sgn, 3), 0.075),             # стойка B
               band(f'cf_post_a_{sd}', path([(Y_WS, 3.0), (3.13, 2.0), (ys[-1] - 0.045, 1.0)], sgn, 5), 0.075),            # стойка A
               band(f'cf_chamfer_{sd}', path([(Y_B, 1.50), (Y_B - 0.24, 1.0)], sgn, 4), 0.05)]                             # срез угла заднего окна
    keep(join(fr, 'canopy_frame'))
    json.dump(FRAMES, open(os.path.join(HERE, '_frames.json'), 'w'), ensure_ascii=False)
    # вырез под фонарь в верхе фюзеляжа (кабина открыта под стекло)
    # вырез повторяет след стекла: стенки на 6 см внутрь от подоконника, проём весь под стеклом и рамой (щелей и дыр по краю нет)
    def cutter(nm, k=0.0):
        """вырез: всё выше линии подоконника внутри |x| < точки подоконника на обшивке (край выреза = край стекла)"""
        rings = []
        for j, (y, xe, zs) in enumerate(sill):
            yy = y + (0.03 if j == 0 else -0.03 if j == len(sill) - 1 else 0.0); xc = max(0.05, xe - k)
            z0 = zs if j < len(sill) - 1 else zs + 0.015
            rings.append([(xc, yy, z0), (xc, yy, 3.3), (-xc, yy, 3.3), (-xc, yy, z0)])
        return loft(nm, rings, True, True, 'skin', 10.0)
    cut_apply(f, [cutter('cut_cock')])
    ln = loft_keys('liner', keyset(0.6, 3.6, 0.05), step=0.2, ne=1, na=1, mat='cock')
    cut_apply(ln, [cutter('cut_ln', 0.0)])
    ck = [flip(ln)]
    # полка подоконника: закрывает щель между краем обшивки и обшивкой кабины (с борта сквозь стекло не видно пустоты)
    for sg in (1, -1):
        vs = []; ss = sill[:-1]
        for (y, xe, zs) in ss: vs += [(sg * (xe + 0.004), y, zs - 0.004), (sg * (xe - 0.085), y, zs - 0.004)]
        fs = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(ss) - 1)]
        ck.append(hk.obj(f'sill_ledge_{sg}', vs, fs, 'cock', 30.0))
    ck.append(box('cock_floor', (0, 2.1, 0.92), (0.80, 2.8, 0.04), 0.0, 'cock'))
    for nm, y, z, pw in (('front', 2.62, 1.06, 0.54), ('rear', 1.45, 1.26, 0.70)):
        ck.append(box(f'seat_pan_{nm}', (0, y, z), (0.48, 0.48, 0.10), 0.03, 'cock'))
        ck.append(box(f'seat_back_{nm}', (0, y - 0.27, z + 0.40), (0.48, 0.10, 0.78), 0.03, 'cock', rot=rotx(-12)))
        ck.append(box(f'console_l_{nm}', (-0.36, y + 0.1, z + 0.12), (0.12, 0.7, 0.22), 0.02, 'cock'))
        ck.append(box(f'console_r_{nm}', (0.36, y + 0.1, z + 0.12), (0.12, 0.7, 0.22), 0.02, 'cock'))
        ck.append(box(f'panel_{nm}', (0, y + 0.62, z + 0.52), (pw, 0.10, 0.36), 0.02, 'cock', rot=rotx(20)))
        for k, x in enumerate((-0.16, 0.16)):
            ck.append(box(f'mfd_{nm}{k}', (x, y + 0.56, z + 0.53), (0.24, 0.012, 0.22), 0.0, 'sensor', rot=rotx(20)))
        ck.append(box(f'glare_{nm}', (0, y + 0.70, z + 0.70), (pw, 0.22, 0.04), 0.01, 'cock'))
        ck.append(pilot(f'crew_{nm}', (0, y, z + 0.05), hands=[(0.20, y + 0.40, z + 0.30), (-0.22, y + 0.20, z + 0.30)]))
    keep(join(ck, 'cockpit'))
    return T


def details(T):
    o = []
    # сенсорная головка на носу (EOSS), окна тёмные
    o.append(loft_xz('eoss_head', [(3.95, rrect(0, 1.57, 0.36, 0.20, 0.04)), (4.20, rrect(0, 1.61, 0.46, 0.30, 0.05)), (4.48, rrect(0, 1.57, 0.40, 0.26, 0.05)), (4.58, rrect(0, 1.55, 0.30, 0.18, 0.04))], 'skin', 25.0))
    o.append(box('eoss_win', (0, 4.585, 1.55), (0.26, 0.012, 0.14), 0.01, 'sensor'))
    for s in (1, -1):
        e = []
        # капот двигателя по боку надстройки (зона повреждения), воздухозаборник за фонарём
        n = V((s, 0, 0.45)).normalized(); q, nn = surf(T, V((s * 0.7, -1.05, 2.25)), n)
        e.append(patch(f'cowl_{s}', T, q, V((0, 1, 0)), n.cross(V((0, 1, 0))) * s, 1.90, 0.42, 0.05, n, 0.006, 'skin', thick=0.02))
        e.append(box(f'intake_{s}', (s * 0.62, -0.35, 2.30), (0.10, 0.55, 0.30), 0.01, 'dark', rot=roty(s * 25)))
        e.append(box(f'intake_lip_{s}', (s * 0.66, -0.07, 2.30), (0.14, 0.04, 0.34), 0.01, 'skin', rot=roty(s * 25)))
        keep(join(e, 'eng_r' if s > 0 else 'eng_l'))
        # выхлоп: длинные щели вдоль балки под скулой (на балке - зона хвоста не трогается, щель на фюзеляже до стыка)
        q, nn = surf(T, V((s * 0.8, -2.10, 1.10)), V((s, 0, -0.4)))
        o.append(box(f'exh_slot_{s}', q + nn * 0.005, (0.03, 1.40, 0.10), 0.01, 'dark', rot=roty(s * 22)))
        FX['fx_eng_r' if s > 0 else 'fx_eng_l'] = list(q + nn * 0.05 + V((0, -0.70, 0)))
        o.append(box(f'nav_{s}', (s * 1.0, 0.3, 1.47), (0.04, 0.10, 0.04), 0.01, 'light'))
        # отстрел ловушек: кассеты на боках балки за выхлопом
        q, nn = surf(T, V((s * 0.6, -2.70, 1.55)), V((s, 0, 0.2)))
        o.append(box(f'cm_disp_{s}', q + nn * 0.01, (0.03, 0.22, 0.12), 0.01, 'skin_d', rot=roty(s * 10)))
        FLARES['r' if s > 0 else 'l'] = list(q + nn * 0.03)
    FX['fx_fuel'] = [0, -0.9, 1.05]; FX['fx_gear'] = [0, -0.15, 2.60]
    # обтекатель мачты (rev 2): круглая башенка из крыши надстройки до кольца автомата перекоса, основание утоплено в корпус
    o.append(revolve('mast_fair', [(0, 0.74), (0.60, 0.475), (0.635, 0.455), (0.65, 0.44), (0.655, 0.0)], (0, 0, 2.29), (0, 0, 1), 40, 'skin', 30.0, False, False))
    o.append(cyl('pitot', (0, 4.40, 1.40), (0, 5.40, 1.32), 0.018, 8, mat='metal'))
    lp = V((0, 3.15, 0.66))
    lt = [cyl('ll_arm', lp, lp + V((0, 0.0, -0.10)), 0.025, 8, mat='metal'),
          revolve('ll_head', [(-0.06, 0.0), (-0.06, 0.07), (0.02, 0.08), (0.04, 0.0)], lp + V((0, 0.0, -0.14)), (0, 1, 0), 14, 'metal', 40.0, False, True),
          cyl('ll_glass', lp + V((0, 0.045, -0.14)), lp + V((0, 0.05, -0.14)), 0.065, 14, mat='sensor')]
    ll = join(lt, 'land_light'); set_origin(ll, lp); keep(ll)
    PARTS['land_light'] = dict(pivot=list(lp), axis=[1, 0, 0], range=[-90, 0], note='посадочная фара: 0 - выпущена вниз-вперёд, -90 - убрана в нишу (лицом в обшивку)')
    o.append(box('ant_top', (0, -2.4, 2.06), (0.02, 0.20, 0.14), 0.006, 'skin_d'))
    keep(join(o, 'topdeck'))


def gun():
    """XM301 20 мм под носом: gun_az (курс, ось Z), gun_el (качание, ось X)"""
    az = V((0, 3.70, 0.78))
    a = [revolve('turret_body', [(-0.22, 0.0), (-0.22, 0.16), (-0.15, 0.22), (-0.02, 0.24), (0.0, 0.0)], az, (0, 0, 1), 24, 'skin', 30.0, False, True)]
    for s in (1, -1): a.append(box(f'gun_yoke_{s}', az + V((s * 0.13, 0.08, -0.18)), (0.04, 0.20, 0.12), 0.01, 'skin'))
    ga = join(a, 'gun_az'); set_origin(ga, az); keep(ga)
    el = V((0, 3.78, 0.60))
    e = [cyl('gun_trunnion', el + V((-0.12, 0, 0)), el + V((0.12, 0, 0)), 0.03, 12, mat='metal')]
    e.append(box('gun_housing', el + V((0, 0.10, 0.0)), (0.16, 0.40, 0.14), 0.03, 'dark'))
    for k in range(3):
        a3 = math.radians(90 + 120 * k); off = V((0.04 * math.cos(a3), 0, 0.04 * math.sin(a3)))
        e.append(cyl(f'gun_barrel{k}', el + off + V((0, 0.28, 0)), el + off + V((0, 1.30, 0)), 0.018, 10, mat='dark'))
    e.append(cyl('gun_clamp', el + V((0, 0.95, 0)), el + V((0, 1.00, 0)), 0.065, 14, mat='dark'))
    ge = join(e, 'gun_el'); set_origin(ge, el); ge.parent = ga; ge.matrix_parent_inverse = ga.matrix_world.inverted(); keep(ge)
    PARTS['gun_az'] = dict(pivot=list(az), axis=[0, 0, 1], range=[-75, 75], note='пушка XM301: по курсу ±75°')
    PARTS['gun_el'] = dict(pivot=list(el), axis=[1, 0, 0], range=[-36, 4], parent='gun_az', note='XM301: качание, минус - вниз')


def well(name, T0, lo, hi, cuts_into):
    """ниша: вырез в обшивке по коробке lo..hi и тёмная внутренняя коробка, обрезанная корпусом (снаружи не торчит)"""
    c = (V(lo) + V(hi)) / 2; sz = V(hi) - V(lo)
    w = box(name, c, tuple(sz), 0.0, 'cock'); m = w.modifiers.new('I', 'BOOLEAN'); m.object = T0; m.operation = 'INTERSECT'; m.solver = 'EXACT'
    bpy.context.view_layer.objects.active = w; bpy.ops.object.modifier_apply(modifier=m.name)
    # убрать грани по обшивке (крышку проёма): оставить только стенки коробки
    import bmesh
    bm = bmesh.new(); bm.from_mesh(w.data); lo_, hi_ = V(lo), V(hi)
    on = lambda q: any(abs(q[i] - lo_[i]) < 1e-3 or abs(q[i] - hi_[i]) < 1e-3 for i in range(3))
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not on(f.calc_center_median())], context='FACES'); bm.to_mesh(w.data); bm.free(); flip(w)
    for o in cuts_into: cut_apply(o, [box(name + '_cut', c, tuple(sz), 0.0, 'skin')])
    return w


def gear(T):
    """шасси убирается (как у настоящего): главные стойки назад-вверх в ниши под кабиной, хвостовая вперёд-вверх в нишу балки.
    Клип «gear» (CLIP): 0 - выпущено, створки прикрыты частично; створки открываются -> стойки уходят -> створки закрываются."""
    solid = loft_keys('_solid', keyset(), step=0.10, ne=2, na=2, mat='skin')   # объём корпуса для обрезки ниш
    wl = []
    for s in (1, -1):
        sd = 'r' if s > 0 else 'l'
        pv = V((s * 0.42, 2.20, 0.97)); w = V((s * 0.60, 1.75, 0.20))
        g = [wheel(f'mw_{s}', w, (1, 0, 0), 0.20, 0.14, n=22)]
        g.append(cyl(f'mstrut_{s}', pv, w + V((-s * 0.06, 0, 0.0)), 0.045, 12, mat='metal'))
        g.append(cyl(f'mstrut_hi_{s}', pv, pv.lerp(w, 0.45), 0.065, 12, mat='skin_d'))
        g.append(cyl(f'mtrunnion_{s}', pv + V((-0.07, 0, 0)), pv + V((0.07, 0, 0)), 0.05, 12, mat='metal'))
        gr = join(g, f'gear_{sd}'); set_origin(gr, pv); keep(gr)
        PARTS[gr.name] = dict(pivot=list(pv), axis=[-1, 0, 0], range=[0, 76], clip='gear', note='главная стойка: 0 - выпущена, +76 - убрана назад-вверх в нишу')
        wl.append(well(f'mwell_{s}', solid, (min(s * 0.34, s * 0.80), 1.08, 0.40), (max(s * 0.34, s * 0.80), 2.33, 1.45), [OBJ['fuselage'], OBJ['cockpit']]))
        # створка ниши: петля по внешней кромке проёма, открывается наружу-вниз
        n = V((s * 0.82, 0, -0.57)).normalized(); O = V((s * 0.62, 1.70, 0.89)); v = n.cross(V((0, 1, 0))) * (-s)
        d = patch(f'mdoor_{s}', T, O, V((0, 1, 0)), v, 1.12, 0.70, 0.03, n, 0.012, 'skin', thick=0.010)
        hinge = V((s * 0.81, 1.70, 1.18))
        set_origin(d, hinge); d.name = f'gear_door_{sd}'; keep(d)
        PARTS[d.name] = dict(pivot=list(hinge), axis=[0, -s, 0], range=[0, 100], clip='gear', note='створка ниши главной стойки: 0 - закрыта, +100 - открыта наружу-вниз')
        CLIP[gr.name] = [[0.0, 0.25, 0, 0], [0.25, 0.80, 0, 76], [0.80, 1.0, 76, 76]]
        CLIP[d.name] = [[0.0, 0.25, 40, 100], [0.25, 0.80, 100, 100], [0.80, 1.0, 100, 0]]
    # хвостовая: стойка наклонена вперёд, уходит вперёд-вверх; две створки по бокам щели
    pv = V((0, -5.15, 1.00)); w = V((0, -4.85, 0.17))
    g = [wheel('tw', w, (1, 0, 0), 0.17, 0.10, n=18)]
    for s in (1, -1): g.append(box(f'tfork_{s}', w + V((s * 0.075, -0.05, 0.10)), (0.022, 0.10, 0.24), 0.008, 'metal'))
    g.append(cyl('tstrut', w + V((0, -0.06, 0.22)), pv, 0.045, 12, mat='metal'))
    g.append(cyl('ttrunnion', pv + V((-0.06, 0, 0)), pv + V((0.06, 0, 0)), 0.045, 10, mat='metal'))
    gt = join(g, 'gear_t'); set_origin(gt, pv); keep(gt)
    PARTS['gear_t'] = dict(pivot=list(pv), axis=[1, 0, 0], range=[0, 80], clip='gear', note='хвостовая стойка: 0 - выпущена, +80 - убрана вперёд-вверх в нишу балки')
    CLIP['gear_t'] = [[0.0, 0.25, 0, 0], [0.25, 0.80, 0, 80], [0.80, 1.0, 80, 80]]
    TT = bvh_of(OBJ['tail'])   # до выреза ниши, чтобы створки легли по обшивке
    wl.append(well('twell', solid, (-0.14, -5.25, 0.55), (0.14, -4.00, 1.40), [OBJ['tail']]))
    for s in (1, -1):
        sd = 'r' if s > 0 else 'l'
        d = patch(f'tdoor_{s}', TT, V((s * 0.075, -4.625, 0.77)), V((0, 1, 0)), V((1, 0, 0)), 1.20, 0.112, 0.02, V((0, 0, -1)), 0.010, 'skin', thick=0.010)
        hinge = surf(TT, V((s * 0.13, -4.625, 0.5)), V((0, 0, -1)))[0] + V((0, 0, 0.01))
        set_origin(d, hinge); d.name = f'gear_tdoor_{sd}'; keep(d)
        PARTS[d.name] = dict(pivot=list(hinge), axis=[0, -s, 0], range=[0, 95], clip='gear', note='створка ниши хвостовой стойки: 0 - закрыта, +95 - открыта вниз')
        CLIP[d.name] = [[0.0, 0.25, 80, 95], [0.25, 0.80, 95, 95]] + ([[0.80, 0.92, 95, 0], [0.92, 1.0, 0, 0]] if s > 0 else [[0.80, 0.88, 95, 95], [0.88, 1.0, 95, 0]])
    wl.append(well('llwell', solid, (-0.10, 2.93, 0.50), (0.10, 3.25, 0.80), [OBJ['fuselage'], OBJ['cockpit']]))   # ниша посадочной фары
    bpy.data.objects.remove(solid)
    keep(join(wl, 'gear_wells'))


def bays(T):
    """отсеки вооружения в боках: створка на петле по скуле, ракеты на внутренней стороне створки"""
    st = {}
    for s in (1, -1):
        n = V((s * 0.8, 0, -0.6)).normalized(); O = V((s * 0.74, 0.05, 1.08))
        u = V((0, 1, 0)); v = n.cross(u) * (-s)
        d = [patch(f'bay_skin_{s}', T, O, u, v, 1.90, 0.62, 0.03, n, 0.008, 'skin', thick=0.025, rings=(1.0, 0.8, 0.6, 0.4, 0.2))]
        for k, y in enumerate((-0.55, 0.05, 0.65)):
            c = O - n * 0.16 + V((0, y - 0.05, 0))
            d.append(cyl(f'msl_rail_{s}{k}', c + V((0, -0.45, 0)), c + V((0, 0.45, 0)), 0.018, 6, mat='metal'))
            st[f'{"r" if s > 0 else "l"}{k}'] = c - n * 0.05
        hinge = V((s * 1.0, 0.05, 1.46))
        bd = join(d, 'bay_r' if s > 0 else 'bay_l'); set_origin(bd, hinge); keep(bd)
        PARTS[bd.name] = dict(pivot=list(hinge), axis=[0, -s, 0], range=[0, 100], note='створка отсека вооружения: петля по скуле, 0 - закрыта, +100 - открыта наружу-вверх; ракеты на ней (станции)')
    # ниша за створкой - тёмная
    # проём в обшивке под створкой и тёмная ниша за ним
    cuts, wl = [], []
    for s in (1, -1):
        n = V((s * 0.82, 0, -0.57)).normalized(); O = V((s * 0.74, 0.05, 1.08))
        cuts.append(box(f'bay_cut_{s}', O, (0.16, 1.84, 0.56), 0.0, 'skin', rot=roty(s * 35)))
        wl.append(box(f'bay_well_{s}', O - n * 0.24, (0.03, 1.86, 0.58), 0.01, 'cock', rot=roty(s * 35)))
        for e in (-1, 1): wl.append(box(f'bay_end_{s}{e}', O - n * 0.12 + V((0, e * 0.93, 0)), (0.24, 0.03, 0.58), 0.0, 'cock', rot=roty(s * 35)))
    cut_apply(OBJ['fuselage'], cuts)
    keep(join(wl, 'bay_wells'))
    return {k: list(v) for k, v in st.items()}


def oct8(w, t, c=0.30):
    """гранёное сечение стакана лопасти: прямоугольник w (по хорде) x t (толщина) со срезанными углами"""
    k = c * min(w, t); w2, t2 = w / 2, t / 2
    return [(w2, t2 - k), (w2 - k, t2), (-w2 + k, t2), (-w2, t2 - k), (-w2, -t2 + k), (-w2 + k, -t2), (w2 - k, -t2), (w2, -t2 + k)]


def rotor():
    """rev 2 по референсной модели и музейным фото (07): бесшарнирная втулка - корпус усечённым конусом, кольцо с болтами, шейка и высокий
    конус-«абажур» над втулкой; лопасть сидит в гранёном стакане (pitch case), стакан входит в корпус втулки фланцем - ничего не висит в воздухе.
    Каждая лопасть со стаканом - отдельный объект: взмах и шаг на своих осях. Автомат перекоса - отдельный объект swash (низкое кольцо над обтекателем мачты)."""
    o = []; h = HUB
    o.append(cyl('mast', h + V((0, 0, -0.38)), h + V((0, 0, -0.12)), 0.15, 20, mat='metal'))
    o.append(revolve('hub_body', [(-0.18, 0.0), (-0.18, 0.46), (-0.165, 0.50), (0.12, 0.39), (0.16, 0.35), (0.16, 0.0)], h, (0, 0, 1), 40, 'skin_d', 30.0, False, False))
    o.append(revolve('hub_ring', [(0.16, 0.0), (0.16, 0.335), (0.20, 0.335), (0.20, 0.0)], h, (0, 0, 1), 40, 'metal', 30.0, False, False))
    for k in range(20):
        a = 2 * math.pi * k / 20
        o.append(box(f'hub_bolt{k}', h + V((0.338 * math.cos(a), 0.338 * math.sin(a), 0.18)), (0.018, 0.018, 0.022), 0.003, 'metal', rot=rotz(math.degrees(a))))
    o.append(revolve('hub_neck', [(0.20, 0.0), (0.20, 0.30), (0.36, 0.245), (0.38, 0.0)], h, (0, 0, 1), 32, 'skin_d', 30.0, False, False))
    # конус над втулкой (обтекатель): основание 0,50 м, верх 0,35 м со скруглённой кромкой, высота 0,74 м
    o.append(revolve('hub_cone', [(0.38, 0.0), (0.38, 0.47), (0.386, 0.497), (0.405, 0.505), (1.06, 0.356), (1.095, 0.335), (1.115, 0.29), (1.125, 0.18), (1.128, 0.0)],
                     h, (0, 0, 1), 40, 'skin', 30.0, False, False))
    sw = h + V((0, 0, -0.235))
    sp = [revolve('swash_lo', [(-0.02, 0.16), (-0.02, 0.37), (0.0, 0.37), (0.0, 0.16)], sw, (0, 0, 1), 32, 'metal', 40.0, False, False),
          revolve('swash_hi', [(0.003, 0.16), (0.003, 0.34), (0.02, 0.34), (0.02, 0.16)], sw, (0, 0, 1), 32, 'metal', 40.0, False, False)]
    for k in range(5):
        a = math.radians(72 * k + 36); d = V((-math.sin(a), math.cos(a), 0))
        sp.append(box(f'swash_lug{k}', sw + d * 0.355 + V((0, 0, 0.01)), (0.05, 0.04, 0.04), 0.006, 'metal', rot=rotz(72 * k + 36)))
    swo = join(sp, 'swash'); set_origin(swo, sw); keep(swo)
    PARTS['swash'] = dict(pivot=list(sw), axis=[0, 0, 1], range=[0.0, 0.02], slide=True, tilt_deg=3, note='автомат перекоса: кольцо между обтекателем мачты и втулкой, ход вверх 2 см (общий шаг) и наклон до 3° (циклический)')
    CONE = math.radians(0.0 if PARK else 1.2)
    for k in range(5):
        az = 72 * k; a = math.radians(az); rd = V((-math.sin(a), math.cos(a), 0)); ld = V((-math.cos(a), -math.sin(a), 0))
        # стакан: (r, ширина по хорде, толщина, крутка °, сдвиг к задней кромке)
        st = [(0.30, 0.22, 0.20, 0, 0), (0.43, 0.22, 0.20, 0, 0), (0.43, 0.27, 0.25, 0, 0), (0.50, 0.27, 0.25, 0, 0), (0.50, 0.22, 0.20, 0, 0),
              (0.98, 0.19, 0.165, 0, 0), (0.98, 0.215, 0.19, 0, 0), (1.04, 0.215, 0.19, 0, 0), (1.04, 0.19, 0.16, 0, 0),
              (1.22, 0.25, 0.10, 4, 0.01), (1.40, 0.32, 0.055, 7, 0.02), (1.50, 0.33, 0.042, 8, 0.02)]
        rings = []
        for r, w, t, tw, sh in st:
            tw = math.radians(tw); u = (ld * math.cos(tw) + V((0, 0, 1)) * math.sin(tw)).normalized(); v = (V((0, 0, 1)) * math.cos(tw) - ld * math.sin(tw)).normalized()
            c = h + rd * r + V((0, 0, r * math.sin(CONE))) - ld * sh
            rings.append([tuple(c + u * x + v * z) for x, z in oct8(w, t)])
        b = [loft(f'pitchcase{k}', rings, True, True, 'skin_d', 20.0),
             blade(f'blade{k}', h, az, 1.40, R_MAIN, 0.33, 0.095, 8.0, -6.0, sweep_r=R_MAIN - 0.40, sweep=25.0, tip_chord=0.20,
                   droop=(0.30 if PARK else 0.0), nst=12, mat='blade', cone=(0.0 if PARK else 1.2))]
        fh = h + rd * 0.45
        bo = join(b, f'rotor_blade{k}'); set_origin(bo, fh); keep(bo)
        PARTS[bo.name] = dict(pivot=list(fh), axis=list(ld), range=[-4, 8], parent='rotor', pitch_axis=list(rd), pitch_range=[-8, 18],
                              note='лопасть со стаканом: взмах вокруг оси у корпуса втулки (плюс - вверх), шаг вокруг своей оси; на стоянке - свес (droop); может отломиться у кольца стакана (scar_blade)')
        q = h + rd * 1.01 + V((0, 0, 1.01 * math.sin(CONE)))
        ring = [tuple(q + ld * x + V((0, 0, z))) for x, z in oct8(0.212, 0.188)]
        sc = scar(f'scar_blade{k}', ring, q, rd, 0.004, seed=k + 3); keep(sc)
    r = join(o, 'rotor'); set_origin(r, h); keep(r)
    for k in range(5):
        for nm in (f'rotor_blade{k}', f'scar_blade{k}'):
            c = OBJ[nm]; c.parent = r; c.matrix_parent_inverse = r.matrix_world.inverted()
    OBJ['swash'].parent = None


def tail_rotor():
    """фенестрон: 8 лопастей в канале, неравный шаг (как у настоящего - для тишины), ось X; каждая лопасть - объект с осью шага"""
    o = []; h = TR_HUB
    o.append(revolve('tr_hub', [(-0.08, 0.0), (-0.08, 0.13), (0.08, 0.13), (0.10, 0.0)], h + V((0.10, 0, 0)), (1, 0, 0), 18, 'metal', 40.0, False, False))
    r = join(o, 'trotor'); set_origin(r, h); keep(r)
    for k, ang in enumerate((0, 41, 90, 131, 180, 221, 270, 311)):
        a = math.radians(ang); rd = V((0, math.cos(a), math.sin(a))); ld = V((0, -math.sin(a), math.cos(a)))
        secs = []
        for i in range(4):
            t = i / 3; rr = 0.13 + (R_TAIL - 0.13) * t
            secs.append((h + V((0.10, 0, 0)) + rd * rr + ld * 0.05, -ld, V((1, 0, 0)), 0.11, 0.10))
        bo = wing(f'trotor_blade{k}', secs, 6, 'blade', 30.0); set_origin(bo, h + V((0.10, 0, 0)) + rd * 0.13); keep(bo)
        bo.parent = r; bo.matrix_parent_inverse = r.matrix_world.inverted()
        PARTS[bo.name] = dict(pivot=list(h + V((0.10, 0, 0)) + rd * 0.13), axis=list(rd), range=[-20, 30], parent='trotor', note='лопасть фенестрона: шаг вокруг своей оси')


f = keep(fuselage()); T = openings(f); details(T); gun(); gear(T); STATIONS = bays(T); rotor(); tail_rotor()
for nm, p in FX.items():
    e = bpy.data.objects.new(nm, None); e.empty_display_size = 0.15; e.location = p; bpy.context.scene.collection.objects.link(e)
ZONES.update(body=dict(objects=['body'], note='фюзеляж с кабиной'), tail=dict(objects=['tail', 'trotor', 'trotor_blade*'], break_at=[0, BREAK_Y, 1.25], scar='scar_tail', cut='cut_tail', note='хвостовая балка с фенестроном отрывается целиком у стыка'),
             eng_r=dict(objects=['eng_r'], fx='fx_eng_r'), eng_l=dict(objects=['eng_l'], fx='fx_eng_l'), cockpit=dict(objects=['cockpit', 'glass']),
             blades=dict(objects=['rotor_blade0..4'], scar='scar_blade<k>', note='каждая лопасть может отломиться у комля (r 0,95 м)'),
             bays=dict(objects=['bay_r', 'bay_l'], note='крыльев нет (у RAH-66 оружие во внутренних отсеках); подвеска на створках'))
SCALE = 1.0
# поза файла = начало клипа (стойки выпущены, створки приоткрыты): поворот объекта, не сетки; угол записан в file_angle
for n, segs in CLIP.items():
    a0 = segs[0][2]
    if a0:
        o = OBJ[n]; d = PARTS[n]; p = V(d['pivot'])
        o.matrix_world = Matrix.Translation(p) @ Matrix.Rotation(math.radians(a0), 4, V(d['axis'])) @ Matrix.Translation(-p) @ o.matrix_world
        d['file_angle'] = a0; d['note'] += f'; в файле приоткрыта на {a0}° (поза выпущенного шасси)'
if PARK:
    for nm in ('rotor', 'trotor'):
        o = bpy.data.objects.get(nm)
        if o: o.name = nm + '_static'
bpy.context.view_layer.update()
for o in sorted(OBJ.values(), key=lambda q: -hk.tris(q))[:12]: print(f'{o.name:22s} {hk.tris(o):7d} тр.')
hk.stats()
json.dump(dict(prefix='RAH66', key='h_rah66', base='rah66', parts=PARTS, stations=STATIONS, stations_parent={k: ('bay_r' if k[0] == 'r' else 'bay_l') for k in STATIONS}, keep=['tail', 'eng_r', 'eng_l', 'cockpit', 'canopy_frame'], scars=['scar_tail', 'cut_tail'] + [f'scar_blade{k}' for k in range(5)],
               fx=FX, flares=FLARES, zones=ZONES, clip=dict(name='gear', dur=4.0, parts=CLIP), break_y=BREAK_Y,
               flight=dict(gear_r=76, gear_l=76, gear_t=80, gear_door_r=0, gear_door_l=0, gear_tdoor_r=0, gear_tdoor_l=0, land_light=-90), show_open=dict(bay_r=100), bays=dict(bay_r=dict(open=100, stations=['r0', 'r1', 'r2'], note='правая створка: ракеты на внутренней стороне, станции r0..r2 движутся с ней'), bay_l=dict(open=100, stations=['l0', 'l1', 'l2'], note='левая створка: станции l0..l2')),
               hub=list(HUB), tr_hub=list(TR_HUB), r_main=R_MAIN, r_tail=R_TAIL, scale=SCALE, park=PARK, spin=['rotor', 'trotor']),
          open(os.path.join(HERE, '_build_meta%s.json' % ('_park' if PARK else '')), 'w'), ensure_ascii=False, indent=1)
