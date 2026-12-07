# AH-1W SuperCobra - свой вертолёт игры, ключ h_ah1. Свои меши: форма по картинкам Mark (картинки/02 чертёж AH-1W, фото 05-11) и замерам
# референсной модели (референс/ah-1w_super_cobra.glb - только силуэты и сечения: _ref/, hk_ref.py; вершины, текстуры, UV не взяты).
# Оси: X вправо, Y нос, Z верх, Y=0 ось несущего винта, Z=0 земля (низ полозьев). Масштаб 1 : 1 (референс: Ø несущего 14,63, корпус 13,9 - как у настоящего).
# Картинки 01, 03, 04 - одномоторный AH-1 (только общие линии), 10 и 12 - частично AH-1Z (четыре лопасти, другие гондолы): с них взяты только общие детали.
# Подвижные части: rotor (2 лопасти, качающаяся втулка), trotor (2 лопасти справа на киле), gun_az / gun_el (турель M197 под носом).
# Запуск: blender_q.sh --python build.py   (AH_PARK=1 - стояночная копия: лопасти вдоль оси, провис)
import sys, os, math, importlib, json
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.environ['AH_DIR']
KIT = os.path.join(HERE, '..', '_вертолёты_запад'); sys.path.insert(0, KIT)
import bpy
from mathutils import Vector as V, Matrix
import hk; importlib.reload(hk)
from hk import loft_keys, loft_xz, rrect, cyl, tube, box, wing, revolve, wheel, blade, mirror_x, join, set_origin, rotx, roty, rotz, transform

PARK = os.environ.get('AH_PARK') == '1'
MATS = hk.begin('AH1', {
    'skin': ((0.42, 0.45, 0.47), 0.55, 0.0), 'skin_d': ((0.30, 0.32, 0.33), 0.6, 0.0), 'metal': ((0.35, 0.35, 0.34), 0.4, 0.8), 'dark': ((0.03, 0.03, 0.03), 0.7, 0.0),
    'glass': ((0.55, 0.62, 0.66), 0.05, 0.0), 'cock': ((0.06, 0.065, 0.07), 0.7, 0.0), 'blade': ((0.08, 0.085, 0.09), 0.6, 0.0),
    'sensor': ((0.02, 0.025, 0.03), 0.15, 0.3), 'light': ((0.6, 0.1, 0.08), 0.3, 0.0)})
OBJ = {}
PARTS = {}
HUB = V((0, 0, 3.76)); R_MAIN = 7.315
TR_HUB = V((0.46, -8.75, 2.82)); R_TAIL = 1.48


def keep(o):
    OBJ[o.name] = o
    return o


def S(zb, wb, rb, ws, zl, zu, wt, zt, rt=0.10, rs=0.12, ztop=None):
    return [(0, zb), (wb, zb, rb), (ws, zl, rs), (ws, zu, rs), (wt, zt, rt), (0, zt if ztop is None else ztop)]


# ---------------- фюзеляж (узкий, тандем; в зоне кабины верх - по порогу фонаря) ----------------
def fuselage():
    keys = [
        (-8.08, S(1.12, 0.03, 0.02, 0.05, 1.18, 1.40, 0.04, 1.50, 0.02, 0.02, 1.52)),
        (-7.70, S(1.08, 0.06, 0.03, 0.11, 1.16, 1.50, 0.07, 1.62, 0.03, 0.04, 1.66)),
        (-7.20, S(0.98, 0.09, 0.05, 0.18, 1.10, 1.45, 0.10, 1.58, 0.04, 0.05, 1.66)),
        (-6.60, S(0.94, 0.10, 0.06, 0.22, 1.05, 1.40, 0.13, 1.52, 0.05, 0.07, 1.63)),
        (-6.00, S(0.86, 0.12, 0.08, 0.26, 1.01, 1.39, 0.15, 1.52, 0.06, 0.08, 1.63)),
        (-4.80, S(0.73, 0.17, 0.10, 0.32, 0.92, 1.36, 0.18, 1.53, 0.08, 0.10, 1.64)),
        (-3.60, S(0.69, 0.18, 0.10, 0.34, 0.90, 1.36, 0.20, 1.55, 0.08, 0.10, 1.64)),
        (-3.00, S(0.67, 0.21, 0.12, 0.35, 0.88, 1.45, 0.22, 1.72, 0.08, 0.10, 1.84)),
        (-2.40, S(0.64, 0.24, 0.12, 0.36, 0.85, 1.90, 0.30, 2.30, 0.10, 0.10, 2.36)),
        (-1.20, S(0.53, 0.30, 0.12, 0.39, 0.80, 2.00, 0.33, 2.38, 0.10, 0.10, 2.44)),
        (0.00, S(0.52, 0.32, 0.12, 0.42, 0.75, 2.05, 0.34, 2.40, 0.10, 0.10, 2.45)),
        (0.55, S(0.52, 0.32, 0.12, 0.43, 0.72, 2.00, 0.36, 2.30, 0.10, 0.10, 2.40)),
        (0.75, S(0.52, 0.30, 0.12, 0.43, 0.70, 1.75, 0.41, 1.82, 0.03, 0.10, 1.84)),
        (1.20, S(0.52, 0.27, 0.12, 0.44, 0.70, 1.62, 0.42, 1.77, 0.03, 0.10, 1.78)),
        (1.80, S(0.50, 0.26, 0.12, 0.46, 0.72, 1.55, 0.44, 1.72, 0.03, 0.10, 1.74)),
        (2.40, S(0.40, 0.27, 0.12, 0.49, 0.90, 1.45, 0.45, 1.66, 0.03, 0.10, 1.68)),
        (3.00, S(0.40, 0.26, 0.12, 0.49, 0.90, 1.45, 0.44, 1.64, 0.03, 0.10, 1.65)),
        (3.30, S(0.46, 0.25, 0.12, 0.46, 0.92, 1.50, 0.42, 1.66, 0.03, 0.10, 1.67)),
        (3.60, S(0.82, 0.22, 0.10, 0.42, 0.98, 1.55, 0.39, 1.71, 0.04, 0.10, 1.73)),
        (3.95, S(0.90, 0.18, 0.10, 0.37, 1.02, 1.55, 0.30, 1.80, 0.06, 0.10, 1.84)),
        (4.20, S(0.94, 0.14, 0.08, 0.31, 1.05, 1.45, 0.20, 1.65, 0.08, 0.10, 1.68)),
        (4.40, S(1.00, 0.10, 0.06, 0.22, 1.12, 1.45, 0.12, 1.60, 0.06, 0.08, 1.62)),
    ]
    keep(loft_keys('fuselage', keys, step=0.12, ne=3, na=4, mat='skin'))
    # надстройка: редуктор, мачта, ИК-станция, гребень к балке
    ks = [(0.80, rrect(0, 2.28, 0.46, 0.36, 0.10)), (0.55, rrect(0, 2.60, 0.56, 0.76, 0.14)), (0.00, rrect(0, 2.62, 0.58, 0.75, 0.14)), (-0.90, rrect(0, 2.58, 0.58, 0.70, 0.14)),
          (-1.35, rrect(0, 2.40, 0.52, 0.50, 0.12)), (-1.90, rrect(0, 2.22, 0.44, 0.40, 0.10)), (-2.60, rrect(0, 2.05, 0.36, 0.40, 0.08)), (-3.15, rrect(0, 1.78, 0.20, 0.26, 0.05))]
    o = [loft_xz('doghouse', ks, 'skin', step=0.15)]
    o.append(revolve('mast_base', [(0, 0.22), (0.10, 0.20), (0.16, 0.13)], (0, 0, 2.96), (0, 0, 1), 24, 'metal', 40.0, False, False))
    o.append(cyl('ir_jam_base', (0, -0.95, 2.86), (0, -0.95, 2.97), 0.13, 18, mat='skin'))
    o.append(box('cool_scoop', (0, 0.60, 3.00), (0.24, 0.34, 0.18), 0.04, 'skin'))
    o.append(revolve('ir_jammer', [(0, 0.12), (0.05, 0.13), (0.20, 0.13), (0.24, 0.09), (0.26, 0.0)], (0, -0.95, 2.95), (0, 0, 1), 18, 'sensor', 35.0, True, False))
    # вал рулевого винта по верху балки под крышками
    o.append(tube('tail_shaft_cover', [(0, -3.05, 1.70), (0, -5.0, 1.68), (0, -6.95, 1.67)], 0.075, 12, 'skin'))
    for y in (-3.6, -4.6, -5.6, -6.5):
        o.append(box(f'shaft_hanger_{y}', (0, y, 1.70), (0.20, 0.10, 0.17), 0.02, 'skin'))
    o.append(box('ant_top', (0, -2.2, 2.62), (0.02, 0.16, 0.12), 0.006, 'skin_d'))
    o.append(cyl('ant_whip', (0, -4.2, 1.70), (0, -4.6, 2.30), 0.007, 6, r1=0.004, mat='dark'))
    o.append(revolve('beacon', [(0, 0.05), (0.05, 0.05), (0.08, 0.0)], (0, -2.9, 1.98), (0, 0, 1), 12, 'light', 40.0, True, False))
    keep(join(o, 'topdeck'))


def nacelles():
    out = []
    ks = [(-0.25, rrect(0.64, 2.02, 0.52, 0.80, 0.25)), (-0.50, rrect(0.64, 2.02, 0.60, 0.92, 0.28)), (-2.20, rrect(0.64, 2.02, 0.60, 0.92, 0.28)), (-2.75, rrect(0.63, 2.06, 0.50, 0.76, 0.24))]
    out.append(loft_xz('nacelle_r', ks, 'skin', step=0.2, cap0=False))
    c = V((0.66, -0.25, 2.02))
    out.append(revolve('intake_lip_r', [(0.00, 0.20), (0.03, 0.25), (0.08, 0.27), (0.14, 0.26), (0.10, 0.22), (0.02, 0.20)], c, (0, -1, 0), 28, 'skin', 40.0, False, False))
    out.append(revolve('intake_duct_r', [(0.02, 0.205), (0.45, 0.19)], c, (0, -1, 0), 24, 'dark', 50.0, False, True))
    out.append(revolve('intake_hub_r', [(0.38, 0.11), (0.26, 0.09), (0.16, 0.04), (0.12, 0.0)], c, (0, -1, 0), 18, 'metal', 50.0, False, False))
    out.append(hk.loft('nacelle_face_r', [[(x, -0.26, z) for x, z in rrect(0.64, 2.02, 0.52, 0.80, 0.25)],
                                          [(0.66 + 0.205 * math.cos(-math.pi / 2 + 2 * math.pi * k / len(rrect(0, 0, 1, 1, 0.3))), -0.27, 2.02 + 0.205 * math.sin(-math.pi / 2 + 2 * math.pi * k / len(rrect(0, 0, 1, 1, 0.3)))) for k in range(len(rrect(0, 0, 1, 1, 0.3)))]],
                       False, False, 'skin', 40.0))
    # выхлоп: патрубок назад-вверх-наружу, внутри тёмный
    a, b = V((0.66, -2.62, 2.10)), V((0.82, -3.10, 2.40))
    d = (b - a).normalized()
    out.append(revolve('exh_r', [(0.0, 0.25), (0.30, 0.23), (0.55, 0.22), (0.56, 0.19), (0.05, 0.20)], a, tuple(d), 24, 'skin_d', 40.0, False, False))
    out.append(revolve('exh_in_r', [(0.10, 0.19), (0.50, 0.19)], a, tuple(d), 20, 'dark', 50.0, True, False))
    for k in range(4):
        out.append(box(f'nac_louver_r{k}', (0.64, -1.55 - 0.10 * k, 2.49), (0.36, 0.04, 0.02), 0.005, 'dark'))
    out.append(box('nac_latch_r', (0.95, -1.4, 2.02), (0.02, 1.5, 0.03), 0.006, 'skin_d'))
    r = join(out, 'nacelle_r'); keep(r); keep(mirror_x(r, 'nacelle_l'))


def wings():
    o = []
    secs = [((0.38, 0.75, 1.46), (0, -1, 0), (0, 0, 1), 1.20, 0.15), ((1.0, 0.70, 1.44), (0, -1, 0), (0, 0, 1), 1.10, 0.14), ((1.46, 0.64, 1.42), (0, -1, 0), (0, 0, 1), 1.00, 0.13)]
    o.append(wing('wing_r', secs, 12, 'skin', 30.0))
    o.append(box('wingtip_r', (1.50, 0.16, 1.42), (0.08, 0.98, 0.14), 0.03, 'skin'))
    o.append(cyl('tip_rail_r', (1.60, 0.70, 1.36), (1.60, -0.30, 1.36), 0.05, 12, mat='skin_d'))
    o.append(revolve('navlight_r', [(0, 0.0), (0.04, 0.035), (0.08, 0.0)], (1.54, 0.70, 1.42), (0, 1, 0), 10, 'light', 50.0, False, False))
    st = {}
    for k, x in enumerate((0.75, 1.35)):
        p = wing(f'pylon_r{k}', [((x, 0.62, 1.38), (0, -1, 0), (-1, 0, 0), 0.82, 0.12), ((x, 0.58, 1.20), (0, -1, 0), (-1, 0, 0), 0.74, 0.14)], 8, 'skin', 30.0)
        o.append(p)
        o.append(box(f'pylon_rail_r{k}', (x, 0.21, 1.18), (0.09, 0.62, 0.05), 0.01, 'metal'))
        st[k] = V((x, 0.21, 1.15))
    w = join(o, 'wing_r'); keep(w); keep(mirror_x(w, 'wing_l'))
    return st


def canopy_and_cockpit():
    def C(zs, ws, wsh, zsh, wr, zr, zt):
        return [(0, zs), (ws, zs, 0.0), (wsh, zsh, 0.0), (wr, zr, 0.0), (0, zt)]
    keys = [(0.72, C(1.82, 0.43, 0.40, 2.20, 0.26, 2.55, 2.58)), (1.30, C(1.76, 0.44, 0.41, 2.18, 0.26, 2.50, 2.53)), (1.95, C(1.72, 0.45, 0.42, 2.12, 0.26, 2.43, 2.46)),
            (2.55, C(1.66, 0.45, 0.42, 2.06, 0.26, 2.37, 2.40)), (3.15, C(1.64, 0.44, 0.40, 2.00, 0.24, 2.28, 2.31)), (3.75, C(1.72, 0.40, 0.34, 1.92, 0.20, 2.02, 2.04)),
            (3.98, C(1.72, 0.34, 0.30, 1.76, 0.16, 1.78, 1.79))]
    keep(loft_keys('canopy_glass', keys, ne=1, na=1, mat='glass', lin=True, smooth=10.0, ys=[k[0] for k in keys]))
    fr = []
    for sgn in (1, -1):
        for i, rr in ((1, 0.032), (2, 0.022), (3, 0.026)):
            fr.append(tube(f'cf_rail{i}_{sgn}', [(sgn * keys[j][1][i][0], keys[j][0], keys[j][1][i][1]) for j in range(len(keys))], rr, 6, 'skin_d', 45.0))
    for j in (0, 1, 3, 5, 6):
        y, half = keys[j]
        pts = [(x, y, z) for x, z in [(half[1][0], half[1][1]), (half[2][0], half[2][1]), (half[3][0], half[3][1]), (0, half[4][1]), (-half[3][0], half[3][1]), (-half[2][0], half[2][1]), (-half[1][0], half[1][1])]]
        fr.append(tube(f'cf_arch{j}', pts, 0.030 if j in (0, 3) else 0.024, 6, 'skin_d', 45.0))
    # петли и ручки дверей (фонарь открывается вбок: у стрелка - вправо, у лётчика - влево)
    for y in (1.0, 2.0, 2.75, 3.4):
        fr.append(box(f'cf_hinge_{y}', (0.27, y, 2.47 - 0.05 * (y - 1)), (0.04, 0.08, 0.03), 0.008, 'metal'))
    keep(join(fr, 'canopy_frame'))
    ck = []
    ck.append(box('cock_floor', (0, 2.0, 1.02), (0.80, 2.8, 0.04), 0.0, 'cock'))
    for y, z in ((1.35, 1.32), (2.70, 1.05)):
        ck.append(box(f'seat_pan_{y}', (0, y, z), (0.46, 0.46, 0.10), 0.03, 'cock'))
        ck.append(box(f'seat_back_{y}', (0, y - 0.27, z + 0.40), (0.46, 0.10, 0.78), 0.03, 'cock', rot=rotx(-12)))
        ck.append(box(f'seat_head_{y}', (0, y - 0.35, z + 0.86), (0.30, 0.12, 0.22), 0.03, 'cock'))
        ck.append(box(f'belts_{y}', (0, y - 0.20, z + 0.42), (0.28, 0.02, 0.60), 0.005, 'skin_d', rot=rotx(-12)))
        ck.append(box(f'console_l_{y}', (-0.33, y + 0.1, z + 0.14), (0.12, 0.7, 0.22), 0.02, 'cock'))
        ck.append(box(f'console_r_{y}', (0.33, y + 0.1, z + 0.14), (0.12, 0.7, 0.22), 0.02, 'cock'))
        ck.append(cyl(f'cyclic_{y}', (0.18, y + 0.30, z + 0.05), (0.18, y + 0.34, z + 0.40), 0.018, 8, mat='dark'))
        ck.append(cyl(f'collective_{y}', (-0.30, y - 0.05, z + 0.18), (-0.30, y + 0.30, z + 0.32), 0.018, 8, mat='dark'))
    ck.append(box('panel_rear', (0, 2.08, 1.98), (0.70, 0.10, 0.36), 0.02, 'cock', rot=rotx(20)))
    ck.append(box('panel_rear_mfd', (0, 2.02, 1.99), (0.50, 0.012, 0.20), 0.0, 'sensor', rot=rotx(20)))
    ck.append(box('panel_front', (0, 3.35, 1.55), (0.66, 0.12, 0.34), 0.02, 'cock', rot=rotx(20)))
    ck.append(box('tsu_sight', (0, 3.18, 1.70), (0.24, 0.36, 0.28), 0.03, 'cock'))
    ck.append(box('tsu_eyes', (0, 3.00, 1.76), (0.16, 0.04, 0.08), 0.01, 'sensor'))
    keep(join(ck, 'cockpit'))


def nose():
    o = []
    # NTS - головка ночного прицела на самом носу, два окна вперёд
    o.append(box('nts_head', (0, 4.56, 1.31), (0.44, 0.36, 0.40), 0.06, 'skin'))
    o.append(box('nts_win_l', (-0.10, 4.745, 1.33), (0.15, 0.012, 0.20), 0.01, 'sensor'))
    o.append(box('nts_win_r', (0.11, 4.745, 1.30), (0.13, 0.012, 0.16), 0.01, 'sensor'))
    o.append(box('nts_hood', (0, 4.66, 1.535), (0.44, 0.22, 0.05), 0.02, 'skin'))
    for s in (1, -1):
        o.append(cyl(f'pitot_{s}', (s * 0.16, 3.95, 1.88), (s * 0.16, 4.40, 1.90), 0.012, 8, mat='metal'))
        o.append(box(f'nose_lamp_{s}', (s * 0.30, 4.05, 1.20), (0.06, 0.06, 0.06), 0.02, 'light'))
    # створки патронного отсека, шомпол антенны
    o.append(box('ammo_bay_r', (0.494, 2.65, 1.12), (0.012, 0.9, 0.42), 0.004, 'skin'))
    o.append(box('ammo_bay_l', (-0.494, 2.65, 1.12), (0.012, 0.9, 0.42), 0.004, 'skin'))
    keep(join(o, 'nose_det'))


def gun():
    """M197 (три ствола 20 мм): турель под носом - gun_az (курс, ось Z), gun_el (качание, ось X); походное - стволы вперёд"""
    az = V((0, 3.58, 0.66))
    a = [revolve('turret_body', [(-0.28, 0.0), (-0.28, 0.20), (-0.20, 0.27), (-0.02, 0.29), (0.0, 0.0)], az, (0, 0, 1), 28, 'skin', 40.0, False, True)]
    a.append(box('gun_yoke_l', az + V((-0.16, 0.12, -0.22)), (0.04, 0.22, 0.14), 0.01, 'skin'))
    a.append(box('gun_yoke_r', az + V((0.16, 0.12, -0.22)), (0.04, 0.22, 0.14), 0.01, 'skin'))
    ga = join(a, 'gun_az'); set_origin(ga, az); keep(ga)
    el = V((0, 3.70, 0.44))
    e = [cyl('gun_trunnion', el + V((-0.15, 0, 0)), el + V((0.15, 0, 0)), 0.03, 12, mat='metal')]
    e.append(box('gun_housing', el + V((0, 0.12, 0.0)), (0.20, 0.42, 0.16), 0.03, 'dark'))
    for k in range(3):
        a3 = math.radians(90 + 120 * k); off = V((0.045 * math.cos(a3), 0, 0.045 * math.sin(a3)))
        e.append(cyl(f'gun_barrel{k}', el + off + V((0, 0.30, 0)), el + off + V((0, 1.46, 0)), 0.020, 10, mat='dark'))
    for y in (0.75, 1.30):
        e.append(cyl(f'gun_clamp_{y}', el + V((0, y, 0)), el + V((0, y + 0.05, 0)), 0.075, 14, mat='dark'))
    ge = join(e, 'gun_el'); set_origin(ge, el); ge.parent = ga; ge.matrix_parent_inverse = ga.matrix_world.inverted(); keep(ge)
    PARTS['gun_az'] = dict(pivot=list(az), axis=[0, 0, 1], range=[-105, 105], note='турель M197: по курсу ±105° (дальше ствол упирается в борт)')
    PARTS['gun_el'] = dict(pivot=list(el), axis=[1, 0, 0], range=[-50, 18], parent='gun_az', note='M197: качание, минус - стволы вниз')
    keep(tube('ammo_chute', [(0.10, 3.36, 0.60), (0.18, 3.10, 0.52), (0.22, 2.80, 0.50)], 0.045, 8, 'dark'))


def skids():
    o = []
    for s in (1, -1):
        o.append(tube(f'skid_{s}', [(s * 1.0, 2.98, 0.40), (s * 1.0, 2.82, 0.20), (s * 1.0, 2.62, 0.09), (s * 1.0, 2.3, 0.075), (s * 1.0, -0.90, 0.075)], 0.045, 12, 'skin_d', 50.0))
        o.append(revolve(f'skid_cap_{s}', [(0, 0.045), (0.02, 0.03), (0.035, 0.0)], (s * 1.0, -0.90, 0.075), (0, -1, 0), 12, 'skin_d', 50.0, False, False))
        o.append(box(f'skid_shoe_{s}', (s * 1.0, 1.0, 0.035), (0.05, 1.6, 0.012), 0.004, 'metal'))
    for y in (1.73, -0.43):
        pts = [(-1.0, y, 0.075), (-0.95, y, 0.28), (-0.80, y, 0.44), (-0.45, y, 0.54), (0.45, y, 0.54), (0.80, y, 0.44), (0.95, y, 0.28), (1.0, y, 0.075)]
        o.append(tube(f'cross_{y}', pts, 0.05, 12, 'skin_d', 50.0))
    keep(join(o, 'skids'))


def tail():
    o = []
    # киль по силуэту референса: передняя кромка -7,43 / -8,36 на высотах 1,85 / 2,60, задняя -8,73 / -8,98
    secs = [((0, -7.00, 1.40), (0, -1, 0), (1, 0, 0), 1.45, 0.13), ((0, -7.43, 1.85), (0, -1, 0), (1, 0, 0), 1.30, 0.13), ((0, -7.73, 2.10), (0, -1, 0), (1, 0, 0), 1.20, 0.12),
            ((0, -8.04, 2.35), (0, -1, 0), (1, 0, 0), 0.99, 0.12), ((0, -8.36, 2.60), (0, -1, 0), (1, 0, 0), 0.66, 0.12), ((0, -8.48, 2.74), (0, -1, 0), (1, 0, 0), 0.50, 0.11)]
    o.append(wing('fin', secs, 12, 'skin', 30.0))
    o.append(tube('tail_skid', [(0, -7.90, 1.10), (0, -8.10, 0.82), (0, -8.18, 0.70)], 0.025, 8, 'metal'))
    # редуктор рулевого винта на верху киля справа, вал вдоль передней кромки
    o.append(revolve('tgb_fair', [(0, 0.0), (0.08, 0.13), (0.24, 0.15), (0.38, 0.11), (0.44, 0.0)], (0.0, -8.75, 2.82), (1, 0, 0), 20, 'skin', 40.0, False, False))
    o.append(tube('fin_shaft', [(0, -6.95, 1.70), (0, -7.50, 2.00), (0, -8.10, 2.45), (0, -8.62, 2.80)], 0.055, 10, 'skin'))
    o.append(box('fin_light', (0, -8.95, 2.70), (0.05, 0.10, 0.05), 0.01, 'light'))
    # стабилизатор (неподвижный в модели)
    for s in (1, -1):
        o.append(wing(f'stab_{s}', [((0.10 * s, -5.20, 1.36), (0, -1, 0), (0, 0, 1), 0.74, 0.12), ((1.12 * s, -5.26, 1.38), (0, -1, 0), (0, 0, 1), 0.62, 0.11)], 10, 'skin', 30.0, camber=-0.02))
    keep(join(o, 'tail'))


def rotor():
    """несущий винт: качающаяся втулка (ось качания вдоль размаха), две лопасти; в игре rotor (против часовой сверху)"""
    o = []; h = HUB
    o.append(cyl('mast', h + V((0, 0, -0.85)), h + V((0, 0, 0.16)), 0.10, 20, mat='metal'))
    sw = h + V((0, 0, -0.52))
    o.append(revolve('swash', [(-0.04, 0.10), (-0.04, 0.32), (0.04, 0.32), (0.04, 0.10)], sw, (0, 0, 1), 28, 'metal', 40.0, False, False))
    o.append(box('hub_yoke', h, (0.26, 1.10, 0.13), 0.03, 'metal'))
    o.append(cyl('teeter_pin', h + V((-0.18, 0, 0.0)), h + V((0.18, 0, 0.0)), 0.035, 12, mat='metal'))
    o.append(box('hub_trunnion', h + V((0, 0, 0.0)), (0.30, 0.22, 0.20), 0.03, 'metal'))
    blades = []
    for k, az in enumerate((0, 180)):
        a = math.radians(az); rd = V((-math.sin(a), math.cos(a), 0)); ld = V((-math.cos(a), -math.sin(a), 0))
        o.append(cyl(f'grip{k}', h + rd * 0.50, h + rd * 0.98, 0.09, 16, mat='metal'))
        horn = h + rd * 0.62 + ld * 0.22 + V((0, 0, -0.03))
        o.append(box(f'horn{k}', horn, (0.06, 0.06, 0.05), 0.01, 'metal'))
        o.append(cyl(f'plink{k}', horn, sw + rd * 0.28 + ld * 0.22 + V((0, 0, 0.04)), 0.018, 8, mat='metal'))
        o.append(box(f'blade_root{k}', h + rd * 1.05, (0.22, 0.14, 0.10), 0.02, 'metal', rot=rotz(az)))
        blades.append(blade(f'blade{k}', h, az, 1.0, R_MAIN, 0.84, 0.095, 4.0, -6.0, droop=(0.30 if PARK else 0.0), nst=12, mat='blade', cone=(0.0 if PARK else 1.0)))
    r = join(o + blades, 'rotor'); set_origin(r, h); keep(r)


def tail_rotor():
    o = []; h = TR_HUB
    o.append(revolve('tr_hub', [(-0.10, 0.0), (-0.10, 0.10), (0.05, 0.10), (0.10, 0.04), (0.12, 0.0)], h, (1, 0, 0), 18, 'metal', 40.0, False, False))
    o.append(cyl('tr_shaft', h + V((-0.40, 0, 0)), h, 0.055, 12, mat='metal'))
    o.append(box('tr_yoke', h, (0.08, 0.10, 0.50), 0.02, 'metal'))
    for k, ang in enumerate((0, 180)):
        a = math.radians(ang); rd = V((0, math.cos(a), math.sin(a))); ld = V((0, -math.sin(a), math.cos(a)))
        secs = []
        for i in range(6):
            t = i / 5; r = 0.20 + (R_TAIL - 0.20) * t
            secs.append((h + rd * r + ld * 0.07 + V((0.02, 0, 0)), -ld, V((1, 0, 0)), 0.29, 0.11))
        o.append(wing(f'tr_blade{k}', secs, 8, 'blade', 30.0))
    r = join(o, 'trotor'); set_origin(r, h); keep(r)


fuselage(); nacelles(); STATIONS = wings(); canopy_and_cockpit(); nose(); gun(); skids(); tail(); rotor(); tail_rotor()
SCALE = 1.0
if PARK:
    for nm in ('rotor', 'trotor'):
        o = bpy.data.objects.get(nm)
        if o: o.name = nm + '_static'
bpy.context.view_layer.update()
for o in sorted(OBJ.values(), key=lambda q: -hk.tris(q))[:12]: print(f'{o.name:22s} {hk.tris(o):7d} тр.')
hk.stats()
json.dump(dict(prefix='AH1', key='h_ah1', base='ah1', parts=PARTS, stations={str(k): list(v) for k, v in STATIONS.items()}, hub=list(HUB), tr_hub=list(TR_HUB),
               r_main=R_MAIN, r_tail=R_TAIL, scale=SCALE, park=PARK, spin=['rotor', 'trotor']),
          open(os.path.join(HERE, '_build_meta%s.json' % ('_park' if PARK else '')), 'w'), ensure_ascii=False, indent=1)
