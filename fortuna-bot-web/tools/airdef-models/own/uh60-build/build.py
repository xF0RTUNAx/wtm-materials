# UH-60 Black Hawk (с ESSS) - свой вертолёт игры, ключ h_uh60. Свои меши: форма по картинкам Mark (01, 03 чертежи; фото 04-11) и замерам
# референсной модели (референс/sikorsky_uh-60m_blackhawk.glb - только силуэты и сечения: _ref/, масштаб 7,6 по базе шасси 8,83 и размаху стабилизатора 4,38;
# вершины, текстуры, UV не взяты). Оси: X вправо, Y нос, Z верх, Y=0 ось несущего винта, Z=0 земля (низ колёс).
# Подвижные части: rotor (4 лопасти), trotor (4 лопасти справа на пилоне; у настоящего ось наклонена на 20°, у модели поперёк - ось игры X),
# door_r / door_l (сдвижные двери кабины назад по рельсам, ход в метрах), stab (управляемый стабилизатор).
# Станции: ESSS - по два пилона на крыло. Запуск: blender_q.sh --python build.py   (AH_PARK=1 - стояночная копия: лопасти с провисом)
import sys, os, math, importlib, json
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.environ['AH_DIR']
KIT = os.path.join(HERE, '..', '_вертолёты_запад'); sys.path.insert(0, KIT)
import bpy, bmesh
from mathutils import Vector as V, Matrix
from mathutils.bvhtree import BVHTree
import hk; importlib.reload(hk)
import hk_win; importlib.reload(hk_win)
from hk_win import scar, empties, well
from hk import rpoly
from hk import loft_keys, loft_xz, rrect, cyl, tube, box, wing, revolve, wheel, blade, mirror_x, join, set_origin, rotx, roty, rotz, transform

PARK = os.environ.get('AH_PARK') == '1'
MATS = hk.begin('UH60', {
    'skin': ((0.26, 0.28, 0.23), 0.6, 0.0), 'skin_d': ((0.20, 0.215, 0.185), 0.65, 0.0), 'metal': ((0.40, 0.40, 0.39), 0.4, 0.85), 'dark': ((0.04, 0.04, 0.04), 0.7, 0.0),
    'glass': ((0.55, 0.62, 0.66), 0.05, 0.0), 'cock': ((0.07, 0.075, 0.08), 0.7, 0.0), 'blade': ((0.09, 0.095, 0.09), 0.6, 0.0), 'tyre': ((0.07, 0.07, 0.065), 0.9, 0.0),
    'sensor': ((0.02, 0.025, 0.03), 0.15, 0.3), 'light': ((0.6, 0.1, 0.08), 0.3, 0.0), 'crew': ((0.24, 0.25, 0.20), 0.8, 0.0), 'helmet': ((0.28, 0.29, 0.26), 0.5, 0.0)})
OBJ = {}
PARTS = {}
BREAK_Y = -4.50          # стык хвостового конуса за кабиной: точка отрыва хвоста
FX, ZONES, FLARES = {}, {}, {}
HUB = V((0, 0, 3.62)); R_MAIN = 8.18
TR_HUB = V((0.46, -9.95, 3.55)); R_TAIL = 1.676


def keep(o):
    OBJ[o.name] = o
    return o


def S(zb, wb, rb, ws, zl, zu, wt, zt, rt=0.10, rs=0.12, ztop=None, i=0.0):
    ztop = zt if ztop is None else ztop
    return [(0, zb + i), (max(0.01, wb - i), zb + i, rb), (ws - i, zl, rs), (ws - i, zu, rs), (max(0.01, wt - i), zt - i, rt), (0, ztop - i)]


KEYS = [(4.80, (1.10, 0.03, 0.02, 0.06, 1.12, 1.30, 0.04, 1.36, .02, .03, 1.38)),
        (4.55, (0.88, 0.35, 0.15, 0.62, 1.00, 1.30, 0.45, 1.50, .15, .20, 1.52)),
        (4.10, (0.76, 0.60, 0.20, 1.00, 0.95, 1.50, 0.70, 1.74, .25, .25, 1.78)),
        (3.60, (0.71, 0.75, 0.22, 1.14, 0.95, 1.70, 0.80, 2.10, .30, .25, 2.16)),
        (3.00, (0.68, 0.80, 0.22, 1.19, 0.95, 1.95, 0.88, 2.48, .30, .25, 2.56)),
        (2.40, (0.66, 0.85, 0.24, 1.21, 0.98, 2.05, 0.98, 2.60, .30, .25, 2.70)),
        (1.50, (0.65, 0.85, 0.26, 1.22, 0.98, 2.10, 1.00, 2.62, .30, .25, 2.70)),
        (0.00, (0.65, 0.85, 0.26, 1.22, 0.98, 2.10, 1.00, 2.62, .30, .25, 2.70)),
        (-1.50, (0.66, 0.85, 0.26, 1.22, 1.00, 2.10, 0.98, 2.62, .30, .25, 2.70)),
        (-2.20, (0.70, 0.70, 0.24, 1.08, 1.00, 2.05, 0.85, 2.55, .30, .25, 2.62)),
        (-3.00, (0.72, 0.40, 0.15, 0.73, 1.05, 1.80, 0.45, 2.30, .20, .20, 2.45)),
        (-3.60, (0.74, 0.28, 0.12, 0.52, 1.05, 1.70, 0.30, 2.25, .15, .15, 2.42)),
        (-4.50, (0.80, 0.24, 0.10, 0.43, 1.05, 1.65, 0.25, 2.18, .12, .15, 2.31)),
        (-5.50, (0.86, 0.20, 0.10, 0.37, 1.05, 1.65, 0.22, 2.05, .10, .12, 2.18)),
        (-6.50, (0.90, 0.18, 0.08, 0.33, 1.05, 1.60, 0.20, 1.92, .10, .12, 2.03)),
        (-7.50, (0.96, 0.16, 0.08, 0.30, 1.10, 1.60, 0.18, 1.85, .08, .10, 1.92)),
        (-8.30, (1.06, 0.12, 0.06, 0.25, 1.15, 1.60, 0.15, 1.85, .06, .08, 1.90)),
        (-8.75, (1.15, 0.06, 0.03, 0.15, 1.20, 1.55, 0.08, 1.75, .03, .05, 1.78))]


def keyset(y0=-99, y1=99, inset=0.0):
    return [(y, S(*k[:8], rt=k[8], rs=k[9], ztop=k[10], i=inset)) for y, k in sorted(KEYS) if y0 <= y <= y1]


# ---------- проекция на обшивку (окна, двери, рельсы) ----------
def bvh_of(o):
    return BVHTree.FromPolygons([o.matrix_world @ v.co for v in o.data.vertices], [p.vertices[:] for p in o.data.polygons])


def surf(T, p, n):
    """точка обшивки: луч из p + n*3 против n"""
    p = V(p); n = V(n).normalized(); hit = T.ray_cast(p + n * 3.0, -n)
    return (hit[0], hit[1]) if hit[0] is not None else (p, n)


def patch(name, T, O, u, v, w, h, r, n, off, mat, thick=0.0, rings=(1.0, 0.72, 0.45, 0.2)):
    """лист по обшивке: скруглённый прямоугольник w x h (по u, v) с центром O, спроецирован вдоль n, отступ off наружу; thick - оболочка внутрь"""
    O, u, v, n = V(O), V(u), V(v), V(n).normalized()
    out = rrect(0, 0, w, h, r, ne=4, na=3); K = len(out)
    verts, front = [], []
    for s in rings:
        row = []
        for a, b in out:
            q, nn = surf(T, O + u * a * s + v * b * s, n); row.append(len(verts)); verts.append(q + nn * off)
        front.append(row)
    q, nn = surf(T, O, n); c = len(verts); verts.append(q + nn * off)
    faces = []
    for i in range(len(rings) - 1):
        for k in range(K): faces.append((front[i][k], front[i][(k + 1) % K], front[i + 1][(k + 1) % K], front[i + 1][k]))
    for k in range(K): faces.append((front[-1][k], front[-1][(k + 1) % K], c))
    if thick > 0:
        m = len(verts); verts += [p - (surf(T, p, n)[1]) * thick for p in list(verts)]
        faces += [tuple(i + m for i in reversed(f)) for f in faces]
        for k in range(K): faces.append((front[0][(k + 1) % K], front[0][k], front[0][k] + m, front[0][(k + 1) % K] + m))
    return hk.obj(name, verts, faces, mat, 40.0)


def outline(name, T, O, u, v, w, h, r, n, off, rad, mat):
    O, u, v, n = V(O), V(u), V(v), V(n).normalized()
    pts = []
    for a, b in rrect(0, 0, w, h, r, ne=3, na=3):
        q, nn = surf(T, O + u * a + v * b, n); pts.append(q + nn * off)
    pts.append(pts[0])
    return tube(name, pts, rad, 6, mat, 45.0, caps=False)


def flip(o):
    o.data.flip_normals(); return o


# ---------------- фюзеляж ----------------
def fuselage():
    f = loft_keys('fuselage', keyset(BREAK_Y, 99), step=0.12, ne=3, na=4, mat='skin')
    keep(loft_keys('boom', keyset(-99, BREAK_Y), step=0.12, ne=3, na=4, mat='skin'))
    sec = [(x, BREAK_Y, z) for x, z in rpoly(dict(keyset())[BREAK_Y], 3, 4)]
    keep(scar('scar_tail', sec, V((0, BREAK_Y, 0)), V((0, 1, 0)), 0.012)); keep(scar('cut_tail', sec, V((0, BREAK_Y, 0)), V((0, -1, 0)), 0.012, seed=2))
    return f


def openings(f):
    """окна, дверные проёмы, остекление, внутренности кабины; f - фюзеляж до вырезов"""
    T = bvh_of(f); glass, frames, cut = [], [], []
    X = V((1, 0, 0)); Y = V((0, 1, 0)); Z = V((0, 0, 1))
    # лобовое: два больших стекла под 35°, стойка посередине
    a = math.radians(35); su = V((0, -math.cos(a), math.sin(a))); sn = V((0, math.sin(a), math.cos(a)))
    for s in (1, -1):
        O = V((s * 0.45, 3.40, 2.26))
        cut.append(box(f'cut_ws_{s}', O, (0.70, 1.00, 0.50), 0.0, 'skin', rot=rotx(-35)))
        glass.append(patch(f'ws_glass_{s}', T, O, X, su, 0.76, 1.06, 0.10, sn, 0.004, 'glass'))
        frames.append(outline(f'ws_frame_{s}', T, O, X, su, 0.74, 1.04, 0.10, sn, 0.006, 0.025, 'skin_d'))
    # бортовые окна: кабина экипажа (дверь), окно стрелка, заднее окно кабины
    WIN = [(2.55, 2.08, 0.90, 0.62, 0.10), (1.55, 1.95, 0.48, 0.60, 0.08), (-1.30, 2.00, 0.44, 0.40, 0.06)]
    for s in (1, -1):
        n = X * s
        for k, (y, z, w, h, r) in enumerate(WIN):
            O = V((s * 1.2, y, z))
            cut.append(box(f'cut_w{k}_{s}', O, (0.60, w - 0.04, h - 0.04), 0.0, 'skin'))
            glass.append(patch(f'win{k}_glass_{s}', T, O, Y, Z, w, h, r, n, 0.004, 'glass'))
            frames.append(outline(f'win{k}_fr_{s}', T, O, Y, Z, w, h, r, n, 0.002, 0.011, 'dark'))
        # проём сдвижной двери
        cut.append(box(f'cut_door_{s}', V((s * 1.2, 0.30, 1.575)), (0.60, 1.62, 1.30), 0.0, 'skin'))
    n0 = hk.tris(f)
    for c in cut:
        m = f.modifiers.new('B', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
        bpy.context.view_layer.objects.active = f
        bpy.ops.object.modifier_apply(modifier=m.name); bpy.data.objects.remove(c)
    print('вырезы: фюзеляж', n0, '->', hk.tris(f), 'тр.')
    # обшивка изнутри (тёмная), пол, кресла, приборы
    inner = [flip(loft_keys('liner', keyset(-2.2, 4.1, 0.05), step=0.2, ne=2, na=3, mat='cock'))]
    fl = box('floor', (0, 0.9, 0.80), (2.25, 6.0, 0.05), 0.0, 'cock')      # пол кабины: обрезан по внутреннему контуру корпуса (раньше торчал плитой вдоль низа бортов)
    clip = loft_keys('floor_clip', keyset(-2.2, 4.1, 0.03), step=0.2, ne=2, na=3, mat='cock')
    m = fl.modifiers.new('B', 'BOOLEAN'); m.object = clip; m.operation = 'INTERSECT'; m.solver = 'EXACT'
    bpy.context.view_layer.objects.active = fl
    bpy.ops.object.modifier_apply(modifier=m.name); bpy.data.objects.remove(clip)
    inner.append(fl)
    for s in (1, -1):
        x = s * 0.55
        inner.append(box(f'seat_pan_{s}', (x, 2.40, 1.02), (0.50, 0.50, 0.10), 0.03, 'cock'))
        inner.append(box(f'seat_back_{s}', (x, 2.12, 1.45), (0.50, 0.10, 0.80), 0.03, 'cock', rot=rotx(-12)))
        inner.append(box(f'seat_armor_{s}', (s * 0.83, 2.30, 1.30), (0.05, 0.70, 0.55), 0.01, 'skin_d'))
        inner.append(cyl(f'cyclic_{s}', (x, 2.78, 0.95), (x, 2.82, 1.35), 0.018, 8, mat='dark'))
        inner.append(box(f'gunner_seat_{s}', (s * 0.80, 1.30, 1.05), (0.42, 0.42, 0.08), 0.02, 'cock'))
        inner.append(box(f'troop_back_{s}', (s * 0.55, -1.85, 1.45), (0.90, 0.06, 0.70), 0.01, 'skin_d'))
        inner.append(box(f'troop_pan_{s}', (s * 0.55, -1.62, 1.12), (0.90, 0.42, 0.05), 0.01, 'skin_d'))
    inner.append(box('panel', (0, 3.30, 1.55), (1.80, 0.10, 0.45), 0.02, 'cock', rot=rotx(15)))
    for k, x in enumerate((-0.62, -0.22, 0.22, 0.62)):
        inner.append(box(f'mfd_{k}', (x, 3.25, 1.57), (0.24, 0.012, 0.22), 0.0, 'sensor', rot=rotx(15)))
    inner.append(box('glare', (0, 3.38, 1.82), (1.80, 0.30, 0.04), 0.01, 'cock'))
    inner.append(box('console', (0, 2.85, 1.10), (0.32, 0.80, 0.30), 0.02, 'cock'))
    for s in (1, -1):
        x = s * 0.55
        inner.append(hk_win.pilot(f'pilot_{s}', (x, 2.40, 1.07), hands=[(x + 0.02, 2.80, 1.36), (x - 0.30, 2.62, 1.22)]))
    keep(join(glass, 'canopy_glass')); keep(join(frames, 'canopy_frame')); keep(join(inner, 'cockpit'))
    return T


def doors(T):
    """сдвижные двери кабины: лист по обшивке снаружи, два окна; едут назад (-Y) по рельсам"""
    Y = V((0, 1, 0)); Z = V((0, 0, 1))
    for s in (1, -1):
        n = V((s, 0, 0)); O = V((s * 1.2, 0.30, 1.575))
        d = [patch(f'door_skin_{s}', T, O, Y, Z, 1.70, 1.36, 0.06, n, 0.065, 'skin', thick=0.025, rings=(1.0, 0.86, 0.72, 0.58, 0.44, 0.30, 0.16))]
        for k, y in enumerate((-0.08, 0.68)):
            Ow = V((s * 1.2, y, 1.98))
            d.append(patch(f'door_glass{k}_{s}', T, Ow, Y, Z, 0.46, 0.40, 0.06, n, 0.070, 'glass'))
            d.append(outline(f'door_wfr{k}_{s}', T, Ow, Y, Z, 0.46, 0.40, 0.06, n, 0.068, 0.014, 'dark'))
        q, nn = surf(T, V((s * 1.2, 1.00, 1.55)), n)
        d.append(box(f'door_handle_{s}', q + nn * 0.085, (0.03, 0.16, 0.04), 0.01, 'metal'))
        for z in (0.95, 2.20):
            q, nn = surf(T, V((s * 1.2, 1.05, z)), n); d.append(box(f'door_roller_{s}_{z}', q + nn * 0.04, (0.06, 0.08, 0.05), 0.01, 'metal'))
        dr = join(d, 'door_r' if s > 0 else 'door_l'); q, nn = surf(T, O, n); set_origin(dr, q); keep(dr)
        PARTS[dr.name] = dict(pivot=list(q), axis=[0, -1, 0], range=[0, 1.65], step=0.15, slide=True, note='сдвижная дверь кабины: едет назад по рельсам, ход 0..1,65 м')
        # рельсы: верхний над проёмом, нижний под ним; петли-ступени
        rl = []
        for z in (2.31, 0.84):
            pts = []
            for y in [1.20 - 0.25 * i for i in range(15)]:
                q, nn = surf(T, V((s * 1.2, y, z)), n); pts.append(q + nn * 0.036)
            rl.append(tube(f'rail_{s}_{z}', pts, 0.04, 8, 'skin_d', 45.0))
        q, nn = surf(T, V((s * 1.2, 2.10, 0.98)), n); rl.append(box(f'step_{s}', q + nn * 0.08, (0.14, 0.30, 0.03), 0.01, 'metal'))
        keep(join(rl, f'rails_{"r" if s > 0 else "l"}'))


def top():
    o = []
    ks = [(1.75, rrect(0, 2.66, 1.00, 0.16, 0.07)), (1.30, rrect(0, 2.74, 1.36, 0.52, 0.16)), (0.60, rrect(0, 2.78, 1.40, 0.60, 0.18)), (-0.40, rrect(0, 2.78, 1.30, 0.64, 0.18)),
          (-1.60, rrect(0, 2.76, 1.10, 0.68, 0.18)), (-2.50, rrect(0, 2.66, 0.90, 0.64, 0.16)), (-3.20, rrect(0, 2.45, 0.60, 0.34, 0.12)), (-3.80, rrect(0, 2.32, 0.30, 0.12, 0.05))]
    o.append(loft_xz('doghouse', ks, 'skin', step=0.15))
    o.append(revolve('mast_fair', [(0, 0.34), (0.10, 0.30), (0.18, 0.18)], (0, 0, 3.02), (0, 0, 1), 24, 'skin', 40.0, False, False))
    for s in (1, -1):
        o.append(box(f'cowl_hinge_{s}', (s * 0.62, 0.0, 2.95), (0.03, 2.4, 0.03), 0.008, 'skin_d'))
    o.append(box('ant_top', (0, -2.9, 2.62), (0.02, 0.22, 0.16), 0.006, 'skin_d'))
    o.append(revolve('ir_jammer', [(0, 0.11), (0.05, 0.13), (0.22, 0.13), (0.26, 0.09), (0.28, 0.0)], (0, -3.45, 2.38), (0, 0, 1), 18, 'sensor', 35.0, True, False))
    zs = lambda y: 2.38 + (y + 3.6) * (0.23 / 1.9) if y > -5.5 else 2.15 + (y + 5.5) * (0.25 / 2.1)
    o.append(tube('tail_shaft_cover', [(0, -3.6, 2.38), (0, BREAK_Y - 0.02, zs(BREAK_Y))], 0.07, 10, 'skin'))
    sa = [tube('tail_shaft_aft', [(0, BREAK_Y - 0.02, zs(BREAK_Y)), (0, -5.5, 2.15), (0, -7.6, 1.90)], 0.07, 10, 'skin')]
    for y in (-4.3, -5.3, -6.3, -7.2):
        hb = box(f'shaft_hanger_{y}', (0, y, 2.38 + (y + 3.6) * 0.12), (0.18, 0.10, 0.12), 0.02, 'skin'); (o if y > BREAK_Y else sa).append(hb)
    keep(join(sa, 'shaft_aft'))
    # провод-резак: над кабиной и под носом; ПВД на крыше
    o.append(box('wsc_top', (0, 2.95, 2.80), (0.05, 0.30, 0.18), 0.01, 'metal', rot=rotx(30)))
    o.append(box('wsc_low', (0, 3.95, 0.66), (0.05, 0.40, 0.12), 0.01, 'metal', rot=rotx(-20)))
    for s in (1, -1):
        o.append(cyl(f'pitot_{s}', (s * 0.30, 2.80, 2.70), (s * 0.30, 3.35, 2.72), 0.014, 8, mat='metal'))
        o.append(box(f'pitot_mast_{s}', (s * 0.30, 2.80, 2.66), (0.03, 0.10, 0.10), 0.008, 'skin_d'))
        o.append(box(f'nose_lamp_{s}', (s * 0.48, 4.25, 0.80), (0.10, 0.10, 0.04), 0.02, 'light'))
    o.append(box('cargo_hook', (0, -0.3, 0.60), (0.20, 0.30, 0.08), 0.02, 'metal'))
    o.append(box('ant_belly', (0, -2.4, 0.66), (0.02, 0.20, 0.14), 0.006, 'skin_d'))
    keep(join(o, 'topdeck'))


def engines():
    out = []
    c = V((0.80, -0.05, 3.00))
    ks = [(-0.05, rrect(0.80, 3.00, 0.52, 0.52, 0.25)), (-0.30, rrect(0.80, 3.00, 0.62, 0.62, 0.30)), (-1.60, rrect(0.80, 3.00, 0.64, 0.62, 0.30)), (-2.25, rrect(0.82, 2.98, 0.56, 0.54, 0.26))]
    out.append(loft_xz('nacelle_r', ks, 'skin', step=0.2, cap0=False))
    out.append(revolve('intake_lip_r', [(0.00, 0.23), (0.03, 0.27), (0.08, 0.29), (0.14, 0.28), (0.10, 0.24), (0.02, 0.22)], c, (0, -1, 0), 28, 'skin', 40.0, False, False))
    out.append(revolve('intake_duct_r', [(0.02, 0.225), (0.40, 0.20)], c, (0, -1, 0), 24, 'dark', 50.0, False, True))
    out.append(revolve('intake_hub_r', [(0.34, 0.12), (0.22, 0.10), (0.12, 0.05), (0.08, 0.0)], c, (0, -1, 0), 18, 'metal', 50.0, False, False))
    hs = [(-2.20, rrect(0.84, 2.98, 0.52, 0.50, 0.20)), (-2.60, rrect(1.06, 2.97, 0.62, 0.48, 0.12)), (-3.00, rrect(1.30, 2.95, 0.56, 0.40, 0.08))]
    out.append(loft_xz('hirss_r', hs, 'skin_d', step=0.1, cap1=False))
    out.append(hk.loft('hirss_out_r', [[(x, -3.00, z) for x, z in rrect(1.30, 2.95, 0.56, 0.40, 0.08)], [(x, -2.92, z) for x, z in rrect(1.30, 2.95, 0.48, 0.32, 0.06)]], False, True, 'dark', 40.0))
    for k in range(5):
        out.append(box(f'hirss_slat_r{k}', (1.30, -3.005, 2.83 + 0.06 * k), (0.50, 0.012, 0.012), 0.0, 'skin_d'))
    for k in range(3):
        out.append(box(f'nac_louver_r{k}', (1.10, -1.0 - 0.12 * k, 3.00), (0.02, 0.06, 0.30), 0.005, 'dark'))
    out.append(loft_xz('nac_fair_r', [(-0.04, rrect(0.78, 2.70, 0.40, 0.14, 0.06)), (-0.25, rrect(0.78, 2.70, 0.50, 0.16, 0.06)), (-2.20, rrect(0.80, 2.70, 0.50, 0.16, 0.06))], 'skin'))
    out.append(box('nac_latch_r', (1.12, -1.0, 2.86), (0.02, 1.5, 0.03), 0.006, 'skin_d'))
    r = join(out, 'nacelle_r'); keep(r); keep(mirror_x(r, 'nacelle_l'))


def esss():
    """ESSS ревизии 2.1 (замечание Mark 2026-12-07, фото «пилоны прямо»): балка - труба почти горизонтально (поперечное V -3°),
    пилоны - вертикальные цилиндры под балкой, внизу держатель с упорами; станция - низ держателя."""
    o = []; st = {}
    A, B = V((1.02, 1.18, 2.40)), V((3.18, 1.18, 2.29)); D = (B - A).normalized()
    zb = lambda x: A.z + (B.z - A.z) * (x - A.x) / (B.x - A.x)
    o.append(cyl('esss_beam_r', A, B, 0.105, 18, r1=0.095, mat='skin'))
    o.append(revolve('esss_rootf_r', [(0.0, 0.20), (0.16, 0.19), (0.38, 0.14), (0.56, 0.106)], A, D, 18, 'skin', 40.0, True, False))
    o.append(box('esss_root_r', (1.08, 1.18, 2.40), (0.16, 0.56, 0.42), 0.05, 'skin'))
    o.append(revolve('esss_cap_r', [(0, 0.095), (0.05, 0.08), (0.12, 0.0)], B, D, 18, 'skin', 40.0, False, False))
    for t in (0.75, 1.55):   # хомуты балки
        o.append(cyl(f'esss_band_r{t}', A + D * t, A + D * (t + 0.05), 0.112, 18, mat='skin_d'))
    o.append(tube('esss_strut_r', [(2.05, 1.18, zb(2.05) - 0.09), (1.60, 1.20, 1.85), (1.20, 1.28, 1.36)], 0.045, 10, 'skin_d'))
    o.append(tube('esss_strut2_r', [(1.55, 1.10, zb(1.55) - 0.09), (1.22, 1.20, 1.80)], 0.035, 8, 'skin_d'))
    o.append(box('esss_foot_r', (1.20, 1.28, 1.36), (0.10, 0.16, 0.16), 0.02, 'skin_d'))
    for k, x in enumerate((2.15, 3.00)):
        z0 = zb(x)
        o.append(box(f'pylon_saddle_r{k}', (x, 1.18, z0 - 0.07), (0.20, 0.30, 0.08), 0.03, 'skin'))
        o.append(revolve(f'pylon_r{k}', [(0.0, 0.10), (0.30, 0.115), (0.34, 0.10)], (x, 1.18, z0 - 0.08), (0, 0, -1), 18, 'skin', 40.0, False, True))
        o.append(box(f'rack_r{k}', (x, 1.18, z0 - 0.46), (0.11, 0.52, 0.08), 0.01, 'metal'))
        for y in (0.96, 1.40):
            o.append(box(f'sway_r{k}_{y}', (x, y, z0 - 0.51), (0.20, 0.03, 0.04), 0.005, 'metal'))
        st[k] = V((x, 1.18, z0 - 0.53))
    w = join(o, 'esss_r'); keep(w); keep(mirror_x(w, 'esss_l'))
    for sd, sg in (('r', 1), ('l', -1)):
        ring = [(sg * 1.02, 1.18 + 0.20 * math.cos(t), 2.40 + 0.20 * math.sin(t)) for t in [2 * math.pi * i / 14 for i in range(14)]]
        keep(scar(f'scar_esss_{sd}', ring, V((sg * 1.02, 1.18, 2.40)), V((sg, 0, 0)), 0.006, seed=5 + sg))
    return {0: st[0], 1: st[1], 2: V((-st[0].x, st[0].y, st[0].z)), 3: V((-st[1].x, st[1].y, st[1].z))}


def gear():
    o = []
    for s in (1, -1):
        ax = V((s * 1.30, 1.10, 0.33)); g = []
        g.append(wheel(f'mwheel_{s}', (s * 1.38, 1.10, 0.33), (1, 0, 0), 0.33, 0.20, n=28))
        g.append(cyl(f'axle_{s}', ax, ax + V((s * 0.12, 0, 0)), 0.045, 10, mat='metal'))
        g.append(tube(f'drag_beam_{s}', [(s * 0.80, 2.30, 0.76), (s * 1.05, 1.75, 0.55), (s * 1.28, 1.15, 0.36)], 0.06, 10, 'skin_d'))
        top = V((s * 1.22, 1.42, 1.28)); dn = (top - ax).normalized()           # амортизатор наклонён вперёд - перед проёмом двери
        g.append(cyl(f'oleo_lo_{s}', ax, ax + dn * 0.58, 0.055, 12, mat='metal'))
        piv = V((s * 0.80, 2.30, 0.76)); gg = join(g, 'gear_r' if s > 0 else 'gear_l'); set_origin(gg, piv); keep(gg)
        PARTS[gg.name] = dict(pivot=list(piv), axis=[-1, 0, 0], range=[-4, 5], note='балка главной стойки с колесом и штоком амортизатора: обжатие, плюс - колесо вверх (сжатие)')
        o.append(cyl(f'oleo_hi_{s}', ax + dn * 0.53, top, 0.075, 12, mat='skin_d'))
        o.append(box(f'oleo_fit_{s}', (s * 1.20, 1.43, 1.30), (0.12, 0.18, 0.16), 0.02, 'skin_d'))
    # хвостовое колесо
    tw = V((0, -7.62, 0.19)); t = []
    t.append(wheel('twheel', tw, (1, 0, 0), 0.19, 0.12, n=20))
    for s in (1, -1): t.append(box(f'tfork_{s}', tw + V((s * 0.085, 0.05, 0.12)), (0.025, 0.10, 0.28), 0.008, 'metal'))
    t.append(box('tfork_top', tw + V((0, 0.08, 0.27)), (0.20, 0.10, 0.05), 0.01, 'metal'))
    tp = tw + V((0, 0.08, 0.28)); tax = (V((0, -7.30, 1.02)) - tp).normalized()
    gt = join(t, 'gear_t'); set_origin(gt, tp); keep(gt)
    PARTS['gear_t'] = dict(pivot=list(tp), axis=list(tax), range=[-60, 60], note='хвостовое колесо: ориентирование вокруг оси стойки, на стоянке со стопором 0')
    keep(join([cyl('tstrut', tp, V((0, -7.30, 1.02)), 0.05, 12, mat='metal'), cyl('tstrut_hi', V((0, -7.40, 0.75)), V((0, -7.28, 1.05)), 0.07, 12, mat='skin_d'),
               cyl('tbrace', tw + V((0, 0.10, 0.26)), V((0, -6.85, 0.95)), 0.035, 10, mat='skin_d')], 'tail_strut'))
    keep(join(o, 'gear'))


def tail():
    o = []
    secs = [((0, -7.40, 1.25), (0, -1, 0), (1, 0, 0), 1.75, 0.22), ((0, -7.80, 1.75), (0, -1, 0), (1, 0, 0), 1.35, 0.27), ((0, -8.55, 2.60), (0, -1, 0), (1, 0, 0), 1.05, 0.30), ((0, -9.20, 3.30), (0, -1, 0), (1, 0, 0), 0.90, 0.30),
            ((0, -9.65, 3.85), (0, -1, 0), (1, 0, 0), 0.80, 0.30)]
    o.append(wing('pylon', secs, 12, 'skin', 30.0))
    o.append(revolve('pylon_cap', [(0, 0.0), (0.06, 0.10), (0.30, 0.12), (0.62, 0.08), (0.78, 0.0)], (0, -9.62, 3.85), (0, -1, 0), 16, 'skin', 40.0, False, False))
    o.append(revolve('tgb_fair', [(0, 0.0), (0.06, 0.15), (0.20, 0.20), (0.32, 0.16), (0.40, 0.0)], V((0.02, -9.95, 3.55)), (1, 0, 0), 20, 'skin', 40.0, False, False))
    o.append(box('fin_light', (0, -10.22, 3.88), (0.06, 0.10, 0.06), 0.01, 'light'))
    Tp = bvh_of(o[0]); sp_d = V((0, -0.654, 0.756)); ch_d = V((0, 0.756, 0.654))
    o.append(patch('pylon_grille', Tp, V((-0.30, -8.40, 1.98)), ch_d, sp_d, 0.36, 0.40, 0.03, V((-1, 0, 0)), 0.004, 'dark'))   # решётка охлаждения редуктора - по обшивке киля
    o.append(box('stab_mount', (0, -9.05, 1.78), (0.40, 0.40, 0.16), 0.04, 'skin_d'))
    o += [OBJ.pop('boom'), OBJ.pop('shaft_aft'), OBJ.pop('tail_strut')]
    for sg in (1, -1):
        o.append(box(f'cm_disp_{sg}', (sg * 0.41, -5.00, 1.30), (0.06, 0.34, 0.20), 0.01, 'skin_d'))   # кассеты M130 на хвостовом конусе
        FLARES['r' if sg > 0 else 'l'] = [sg * 0.45, -5.00, 1.30]
    keep(join(o, 'tail'))
    sp = V((0, -9.05, 1.78)); h = []
    for s in (1, -1):
        h.append(wing(f'stab_{s}', [((0.17 * s, -8.62, 1.78), (0, -1, 0), (0, 0, 1), 0.88, 0.12), ((2.19 * s, -8.70, 1.78), (0, -1, 0), (0, 0, 1), 0.80, 0.10)], 10, 'skin', 30.0, camber=-0.02))
        h.append(box(f'stab_tip_{s}', (2.19 * s, -9.10, 1.78), (0.03, 0.80, 0.09), 0.01, 'skin'))
    h.append(cyl('stab_shaft', sp + V((-0.24, 0, 0)), sp + V((0.24, 0, 0)), 0.04, 12, mat='metal'))
    st = join(h, 'stab'); set_origin(st, sp); keep(st)
    PARTS['stab'] = dict(pivot=list(sp), axis=[1, 0, 0], range=[-10, 40], note='управляемый стабилизатор: 0 - в полёте вперёд, +40 - задняя кромка вниз (носок вверх) на висении')


def rotor():
    """несущий винт: эластомерная втулка, 4 лопасти со стреловидными законцовками, бифилярный гаситель сверху; вращение против часовой сверху"""
    o = []; h = HUB
    o.append(cyl('mast', h + V((0, 0, -0.62)), h + V((0, 0, 0.10)), 0.12, 20, mat='metal'))
    sw = h + V((0, 0, -0.40))
    swo = revolve('swash', [(-0.04, 0.12), (-0.04, 0.36), (0.04, 0.36), (0.04, 0.12)], sw, (0, 0, 1), 28, 'metal', 40.0, False, False); set_origin(swo, sw); keep(swo)
    PARTS['swash'] = dict(pivot=list(sw), axis=[0, 0, 1], range=[-0.03, 0.03], slide=True, tilt_deg=8, note='автомат перекоса: ход ±3 см (общий шаг) и наклон до 8°')
    o.append(revolve('hub_plate', [(-0.06, 0.0), (-0.06, 0.40), (0.06, 0.40), (0.06, 0.0)], h, (0, 0, 1), 28, 'metal', 40.0, False, False))
    bif = h + V((0, 0, 0.20))
    o.append(cyl('bif_post', h, bif, 0.08, 14, mat='metal'))
    blades = []
    for k, az in enumerate((45, 135, 225, 315)):
        a = math.radians(az); rd = V((-math.sin(a), math.cos(a), 0)); ld = V((-math.cos(a), -math.sin(a), 0))
        o.append(box(f'bearing{k}', h + rd * 0.40, (0.20, 0.20, 0.18), 0.04, 'dark', rot=rotz(az)))
        o.append(cyl(f'damper{k}', h + rd * 0.30 + ld * 0.22, h + rd * 0.80 + ld * 0.14, 0.04, 10, mat='metal'))
        horn = h + rd * 0.62 - ld * 0.20 + V((0, 0, -0.04))
        o.append(cyl(f'plink{k}', horn, sw + rd * 0.32 - ld * 0.20 + V((0, 0, 0.04)), 0.018, 8, mat='metal'))
        o.append(cyl(f'bif_arm{k}', bif, bif + rd * 0.42, 0.03, 8, mat='metal'))
        o.append(box(f'bif_mass{k}', bif + rd * 0.45, (0.10, 0.12, 0.16), 0.02, 'dark', rot=rotz(az)))
        b = [cyl(f'spindle{k}', h + rd * 0.48, h + rd * 1.00, 0.075, 14, mat='metal'), box(f'horn{k}', horn, (0.06, 0.06, 0.05), 0.01, 'metal'),
             box(f'blade_cuff{k}', h + rd * 1.05, (0.24, 0.14, 0.10), 0.02, 'metal', rot=rotz(az)),
             blade(f'blade{k}', h, az, 1.02, R_MAIN, 0.53, 0.095, 9.0, -9.0, sweep_r=R_MAIN - 0.55, sweep=20.0, tip_chord=0.32,
                   droop=(0.45 if PARK else 0.0), nst=14, mat='blade', cone=(0.0 if PARK else 1.5))]
        fh = h + rd * 0.40; bo = join(b, f'rotor_blade{k}'); set_origin(bo, fh); keep(bo); blades.append(bo)
        PARTS[bo.name] = dict(pivot=list(fh), axis=list(ld), range=[-5, 10], parent='rotor', pitch_axis=list(rd), pitch_range=[-8, 20],
                              note='лопасть на эластомерном подшипнике: взмах вокруг оси (плюс - вверх), шаг вокруг своей оси; на стоянке свес; может отломиться (scar_blade)')
        q = h + rd * 1.22; ring = [q + ld * (0.27 * math.cos(t)) + V((0, 0, 0.03 * math.sin(t))) for t in [2 * math.pi * i / 12 for i in range(12)]]
        keep(scar(f'scar_blade{k}', ring, q, rd, 0.004, seed=k + 3)); blades.append(OBJ[f'scar_blade{k}'])
    r = join(o, 'rotor'); set_origin(r, h); keep(r)
    for c in blades: c.parent = r; c.matrix_parent_inverse = r.matrix_world.inverted()


def lights():
    """посадочная фара под носом: выдвигается вниз-вперёд из ниши (0 - выпущена, -70 - убрана)"""
    lp = V((0, 3.45, 0.82))
    lt = [cyl('ll_arm', lp, lp + V((0, 0.0, -0.08)), 0.025, 8, mat='metal'),
          revolve('ll_head', [(0, 0.10), (0.06, 0.11), (0.12, 0.09), (0.13, 0.0)], lp + V((0, 0.04, -0.12)), (0, 0.6, -0.8), 16, 'metal', 40.0, True, False)]
    ll = join(lt, 'land_light'); set_origin(ll, lp); keep(ll)
    solid = loft_keys('_solid', keyset(1.0, 99), step=0.12, ne=3, na=4, mat='skin')
    keep(well('ll_well', solid, (-0.13, 3.22, 0.62), (0.13, 3.57, 0.90), [OBJ['fuselage'], OBJ['cockpit']]))
    bpy.data.objects.remove(solid)
    PARTS['land_light'] = dict(pivot=list(lp), axis=[1, 0, 0], range=[-70, 0], note='посадочная фара: 0 - выпущена, -70 - убрана в нишу')


def tail_rotor():
    o = []; h = TR_HUB
    o.append(revolve('tr_hub', [(-0.10, 0.0), (-0.10, 0.12), (0.06, 0.12), (0.12, 0.05), (0.14, 0.0)], h, (1, 0, 0), 18, 'metal', 40.0, False, False))
    o.append(cyl('tr_shaft', h + V((-0.30, 0, 0)), h, 0.05, 12, mat='metal'))
    for k, ang in enumerate((45, 135, 225, 315)):
        a = math.radians(ang); rd = V((0, math.cos(a), math.sin(a))); ld = V((0, -math.sin(a), math.cos(a)))
        secs = []
        for i in range(6):
            t = i / 5; r = 0.18 + (R_TAIL - 0.18) * t
            secs.append((h + rd * r + ld * 0.06 + V((0.02, 0, 0)), -ld, V((1, 0, 0)), 0.25, 0.11))
        o.append(wing(f'tr_blade{k}', secs, 8, 'blade', 30.0))
        o.append(cyl(f'tr_link{k}', h + rd * 0.10 + V((-0.06, 0, 0)), h + rd * 0.22 + V((0.02, 0, 0)), 0.012, 6, mat='metal'))
    r = join(o, 'trotor'); set_origin(r, h); keep(r)


f = keep(fuselage()); T = openings(f); doors(T); top(); engines(); STATIONS = esss(); gear(); tail(); rotor(); tail_rotor(); lights()
SCALE = 1.0
FX.update(fx_eng_r=[1.30, -3.05, 2.95], fx_eng_l=[-1.30, -3.05, 2.95], fx_fuel=[0, -1.6, 0.85], fx_gear=[0, -0.4, 3.05])
empties(FX)
ZONES.update(body=dict(objects=['body'], note='фюзеляж с кабиной и надстройкой'), tail=dict(objects=['tail', 'stab', 'trotor', 'gear_t'], break_at=[0, BREAK_Y, 1.6], scar='scar_tail', cut='cut_tail', note='хвостовой конус с килем, стабилизатором, рулевым винтом и хвостовым колесом отрывается целиком у стыка за кабиной'),
             eng_r=dict(objects=['nacelle_r'], fx='fx_eng_r'), eng_l=dict(objects=['nacelle_l'], fx='fx_eng_l'), cockpit=dict(objects=['cockpit', 'canopy_frame', 'glass']),
             wing_r=dict(objects=['esss_r'], scar='scar_esss_r', note='ESSS с пилонами 0, 1'), wing_l=dict(objects=['esss_l'], scar='scar_esss_l', note='ESSS с пилонами 2, 3'),
             blades=dict(objects=['rotor_blade0..3'], scar='scar_blade<k>', note='лопасть может отломиться у комля (r 1,22 м)'), doors=dict(objects=['door_r', 'door_l'], note='двери кабины могут сорваться с рельсов'))
if PARK:
    for nm in ('rotor', 'trotor'):
        o = bpy.data.objects.get(nm)
        if o: o.name = nm + '_static'
bpy.context.view_layer.update()
for o in sorted(OBJ.values(), key=lambda q: -hk.tris(q))[:12]: print(f'{o.name:22s} {hk.tris(o):7d} тр.')
hk.stats()
json.dump(dict(prefix='UH60', key='h_uh60', base='uh60', parts=PARTS, stations={str(k): list(v) for k, v in STATIONS.items()}, hub=list(HUB), tr_hub=list(TR_HUB),
               keep=['nacelle_r', 'nacelle_l', 'esss_r', 'esss_l', 'tail', 'cockpit', 'canopy_frame'], scars=['scar_tail', 'cut_tail', 'scar_esss_r', 'scar_esss_l'] + [f'scar_blade{k}' for k in range(4)],
               fx=FX, flares=FLARES, zones=ZONES, break_y=BREAK_Y,
               r_main=R_MAIN, r_tail=R_TAIL, scale=SCALE, park=PARK, spin=['rotor', 'trotor']),
          open(os.path.join(HERE, '_build_meta%s.json' % ('_park' if PARK else '')), 'w'), ensure_ascii=False, indent=1)
