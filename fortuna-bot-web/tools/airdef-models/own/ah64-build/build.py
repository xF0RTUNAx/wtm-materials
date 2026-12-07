# AH-64D Apache Longbow - свой вертолёт игры, ключ h_ah64. Свои меши: форма по картинкам Mark (картинки/01-12) и замерам референсной модели
# (референс/boeing_ah-64d..., только сечения и силуэты: _ref/, hk_ref.py; ни одной вершины, текстуры или UV из неё не взято).
# Оси: X вправо, Y нос, Z верх, Y=0 ось несущего винта, Z=0 земля. Масштаб: длина корпуса как у прежней модели игры (14,97 м).
# Картинки: 01 чертёж три вида; 02 чертёж AH-64D Longbow (бок, сверху, спереди); 03 полёт спереди слева; 04 спереди, радар; 05 снизу спереди;
#   06 бок, нос, пушка (выставка); 07 строй, бок; 08 стоянка, правый бок; 09 сзади, стабилизатор; 10 бок, двигатель; 11 рулит; 12 спереди, радар, втулка.
# Запуск: AH_STAGE=9 Blender -b --factory-startup --python build.py   (AH_PARK=1 - стояночная копия: винты остановлены, лопасти с провисом)
import sys, os, math, importlib
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.environ['AH_DIR']
KIT = os.path.join(HERE, '..', '_вертолёты_запад'); sys.path.insert(0, KIT); sys.path.insert(0, HERE)
import bpy
from mathutils import Vector as V, Matrix
import hk; importlib.reload(hk)
import hk_win; importlib.reload(hk_win)
from hk_win import pilot, flip, scar, empties
from hk import rpoly
from hk import loft_keys, loft_xz, rrect, cyl, tube, box, wing, revolve, wheel, blade, mirror_x, join, set_origin, rotx, roty, rotz, transform

PARK = os.environ.get('AH_PARK') == '1'
MATS = hk.begin('AH64', {
    'skin': ((0.13, 0.14, 0.11), 0.55, 0.0), 'skin_d': ((0.10, 0.11, 0.09), 0.6, 0.0), 'metal': ((0.35, 0.35, 0.34), 0.4, 0.8), 'dark': ((0.03, 0.03, 0.03), 0.7, 0.0),
    'glass': ((0.55, 0.62, 0.66), 0.05, 0.0), 'tyre': ((0.04, 0.04, 0.04), 0.9, 0.0), 'cock': ((0.06, 0.065, 0.07), 0.7, 0.0), 'blade': ((0.05, 0.05, 0.05), 0.6, 0.0),
    'sensor': ((0.02, 0.025, 0.03), 0.15, 0.3), 'light': ((0.6, 0.1, 0.08), 0.3, 0.0), 'crew': ((0.24, 0.25, 0.20), 0.8, 0.0), 'helmet': ((0.28, 0.29, 0.26), 0.5, 0.0)})
OBJ = {}
PARTS = {}
BREAK_Y = -3.60          # стык хвостовой балки (за двигателями): точка отрыва хвоста
FX, ZONES, FLARES = {}, {}, {}
FKEYS = []
# втулка: высота до верха втулки 3,84 м и до верха радара 4,95 м (данные AH-64D) - в масштабе корпуса до SCALE; референс ниже на 0,22 м
HUB = V((0, 0, 3.62)); R_MAIN = 7.315 / 1.031          # Ø 14,63 м после масштаба SCALE
TR_HUB = V((-0.40, -8.72, 2.97)); R_TAIL = 1.395 / 1.031   # Ø 2,79 м после масштаба


def keep(o, part=None):
    OBJ[o.name] = o
    return o


# ---------------- фюзеляж ----------------
def fuselage():
    # половина сечения: низ по оси, нижний угол, низ борта, верх борта, верхний угол, верх по оси; третье число - радиус скругления
    def S(zb, wb, rb, ws, zl, zu, wt, zt, rt=0.10, rs=0.12, ztop=None):
        return [(0, zb), (wb, zb, rb), (ws, zl, rs), (ws, zu, rs), (wt, zt, rt), (0, zt if ztop is None else ztop)]
    keys = [
        (-8.80, S(0.50, 0.12, 0.06, 0.18, 0.62, 0.86, 0.10, 1.05, 0.04, 0.05, 1.08)),
        (-8.15, S(0.56, 0.14, 0.09, 0.26, 0.74, 0.93, 0.12, 1.16, 0.05, 0.07, 1.20)),
        (-7.20, S(0.55, 0.19, 0.12, 0.33, 0.72, 0.92, 0.15, 1.17, 0.06, 0.10, 1.23)),
        (-6.00, S(0.51, 0.24, 0.14, 0.41, 0.70, 1.00, 0.20, 1.28, 0.08, 0.12, 1.37)),
        (-4.80, S(0.52, 0.29, 0.15, 0.54, 0.72, 1.15, 0.30, 1.41, 0.10, 0.14, 1.50)),
        (-4.20, S(0.53, 0.32, 0.16, 0.61, 0.75, 1.25, 0.40, 1.48, 0.10, 0.15, 1.57)),
        (-3.60, S(0.54, 0.45, 0.16, 0.61, 0.76, 1.55, 0.50, 1.77, 0.10, 0.12)),
        (-3.00, S(0.57, 0.45, 0.16, 0.61, 0.80, 1.90, 0.50, 2.11, 0.10, 0.12)),
        (-2.40, S(0.60, 0.45, 0.17, 0.61, 0.85, 2.15, 0.50, 2.44, 0.10, 0.12)),
        (-1.20, S(0.65, 0.45, 0.18, 0.61, 0.90, 2.35, 0.48, 2.78, 0.12, 0.12)),
        (0.00, S(0.71, 0.45, 0.18, 0.61, 0.95, 2.45, 0.42, 2.97, 0.12, 0.12)),
        (0.50, S(0.73, 0.45, 0.18, 0.61, 0.95, 2.20, 0.40, 2.86, 0.10, 0.12)),
        (0.58, S(0.74, 0.45, 0.18, 0.61, 0.95, 1.62, 0.55, 1.73, 0.03, 0.10)),
        (1.80, S(0.83, 0.45, 0.18, 0.62, 1.05, 1.56, 0.56, 1.68, 0.03, 0.10)),
        (2.40, S(0.85, 0.42, 0.18, 0.62, 1.08, 1.50, 0.55, 1.62, 0.03, 0.10)),
        (3.00, S(0.93, 0.37, 0.15, 0.60, 1.08, 1.46, 0.52, 1.56, 0.03, 0.10)),
        (3.30, S(0.96, 0.34, 0.13, 0.58, 1.12, 1.70, 0.46, 1.92, 0.06, 0.09)),
        (3.65, S(0.99, 0.28, 0.10, 0.55, 1.20, 1.72, 0.42, 1.95, 0.08, 0.08)),
        (4.00, S(1.03, 0.20, 0.08, 0.46, 1.28, 1.70, 0.34, 1.88, 0.08, 0.07)),
        (4.16, S(1.08, 0.14, 0.05, 0.38, 1.32, 1.66, 0.28, 1.83, 0.06, 0.06)),
    ]
    FKEYS[:] = keys
    core = loft_keys('fuselage', [k for k in keys if k[0] >= BREAK_Y], step=0.12, ne=3, na=4, mat='skin')
    keep(core)
    keep(loft_keys('boom', [k for k in keys if k[0] <= BREAK_Y], step=0.12, ne=3, na=4, mat='skin'))
    sec = [(x, BREAK_Y, z) for x, z in rpoly(dict(keys)[BREAK_Y], 3, 4)]
    keep(scar('scar_tail', sec, V((0, BREAK_Y, 0)), V((0, 1, 0)), 0.012)); keep(scar('cut_tail', sec, V((0, BREAK_Y, 0)), V((0, -1, 0)), 0.012, seed=2))
    # спинной гребень хвостовой балки (тонкий обтекатель кабелей)
    sp = [(y, rrect(0, z, w, 0.10, 0.04)) for y, z, w in ((-4.3, 1.57, 0.16), (-6.0, 1.38, 0.13), (-7.6, 1.25, 0.10), (-8.0, 1.22, 0.08))]
    sp = [(y, rrect(0, z - 0.06, w, 0.22, 0.04)) for y, z, w in ((-4.3, 1.57, 0.16), (-6.0, 1.38, 0.13), (-7.6, 1.25, 0.10), (-8.0, 1.22, 0.08))]
    keep(loft_xz('spine', sp, 'skin', step=0.25))
    # переход балки в киль: обтекатель снизу
    return core


def sponsons():
    """обтекатели авионики вдоль нижних бортов (FAB), правый и зеркальный левый"""
    ks = [(3.80, rrect(0.54, 1.1, 0.34, 0.24, 0.06)), (3.55, rrect(0.62, 1.12, 0.52, 0.42, 0.07)), (3.20, rrect(0.69, 1.12, 0.56, 0.5, 0.07)),
          (1.20, rrect(0.70, 1.1, 0.56, 0.52, 0.07)), (0.10, rrect(0.68, 1.06, 0.52, 0.52, 0.07)), (-0.80, rrect(0.64, 1.0, 0.46, 0.52, 0.07)),
          (-1.70, rrect(0.60, 0.96, 0.38, 0.46, 0.06)), (-1.95, rrect(0.56, 0.98, 0.26, 0.3, 0.04))]
    r = loft_xz('fab_r', ks, 'skin', step=0.25)
    l = mirror_x(r, 'fab_l'); keep(r); keep(l)
    # лючки и замки на FAB - плитами
    for y0 in (2.7, 1.6, 0.4):
        for o in (box(f'fab_door_r_{y0}', (0.975, y0 - 0.45, 1.12), (0.012, 0.85, 0.36), 0.004, 'skin'),):
            keep(o); keep(mirror_x(o, o.name.replace('_r_', '_l_')))


def nacelles():
    out = []
    ks = [(-0.42, rrect(1.10, 2.18, 0.80, 0.74, 0.30)), (-0.70, rrect(1.10, 2.18, 0.92, 0.84, 0.34)), (-1.60, rrect(1.08, 2.18, 0.96, 0.86, 0.34)),
          (-2.20, rrect(1.06, 2.20, 0.90, 0.80, 0.30)), (-2.45, rrect(1.04, 2.20, 0.80, 0.70, 0.24))]
    n = loft_xz('nacelle_r', ks, 'skin', step=0.15, cap0=False)
    out.append(n)
    # воздухозаборник: обечайка, канал, кок
    lip = revolve('intake_lip_r', [(0.00, 0.20), (0.03, 0.27), (0.08, 0.30), (0.14, 0.29), (0.10, 0.24), (0.02, 0.20)], (1.10, -0.40, 2.18), (0, -1, 0), 28, 'skin', 40.0, False, False)
    duct = revolve('intake_duct_r', [(0.02, 0.205), (0.40, 0.20)], (1.10, -0.40, 2.18), (0, -1, 0), 24, 'dark', 50.0, False, True)
    cone = revolve('intake_hub_r', [(0.32, 0.12), (0.22, 0.10), (0.12, 0.05), (0.08, 0.0)], (1.10, -0.40, 2.18), (0, -1, 0), 18, 'metal', 50.0, False, False)
    # торец гондолы вокруг заборника (кольцо до скругл. прямоугольника)
    face = hk.loft('nacelle_face_r', [[(x, -0.42, z) for x, z in rrect(1.10, 2.18, 0.80, 0.74, 0.30)],
                                     [(1.10 + 0.205 * math.cos(-math.pi / 2 + 2 * math.pi * k / len(rrect(0, 0, 1, 1, 0.3))) * 1.0, -0.43, 2.18 + 0.205 * math.sin(-math.pi / 2 + 2 * math.pi * k / len(rrect(0, 0, 1, 1, 0.3)))) for k in range(len(rrect(0, 0, 1, 1, 0.3)))]],
                     False, False, 'skin', 40.0)
    out += [lip, duct, cone, face]
    # «чёрная дыра»: короб глушителя выхлопа с жалюзи, наружу и назад
    ex = box('exhaust_r', (1.18, -2.62, 2.22), (0.62, 0.42, 0.58), 0.05, 'skin')
    out.append(ex)
    for k in range(4):
        z = 2.02 + 0.13 * k
        sl = box(f'exh_slat_r{k}', (1.50, -2.70, z), (0.03, 0.40, 0.05), 0.008, 'metal', rot=rotz(-22))
        out.append(sl)
    pit = box('exh_pit_r', (1.47, -2.66, 2.22), (0.04, 0.34, 0.50), 0.0, 'dark')
    out.append(pit)
    # капоты: продольные замки, решётка охлаждения сверху
    for k in range(5):
        out.append(box(f'nac_grille_r{k}', (1.10, -1.75 - 0.09 * k, 2.60), (0.42, 0.035, 0.02), 0.005, 'dark'))
    out.append(box('nac_latch_r', (1.56, -1.4, 2.18), (0.02, 1.4, 0.03), 0.006, 'skin_d'))
    r = join(out, 'nacelle_r'); keep(r); keep(mirror_x(r, 'nacelle_l'))
    # пилон двигателя к фюзеляжу (переход)
    pk = [(-0.45, rrect(0.60, 2.20, 0.30, 0.60, 0.06)), (-2.4, rrect(0.60, 2.18, 0.30, 0.56, 0.06))]
    a = loft_xz('nac_root_r', pk, 'skin'); keep(a); keep(mirror_x(a, 'nac_root_l'))


def topdeck():
    """обтекатель главного редуктора, вентиляционные решётки, станция ИК-помех за мачтой, антенны"""
    o = []
    ks = [(0.55, rrect(0, 2.90, 0.70, 0.30, 0.06)), (0.35, rrect(0, 2.93, 0.82, 0.40, 0.09)), (-0.60, rrect(0, 2.95, 0.86, 0.44, 0.10)), (-1.30, rrect(0, 2.81, 0.80, 0.50, 0.09)), (-1.75, rrect(0, 2.62, 0.6, 0.44, 0.05))]
    o.append(loft_xz('doghouse', ks, 'skin', step=0.2))
    o.append(revolve('mast_base', [(0, 0.30), (0.08, 0.30), (0.12, 0.24), (0.18, 0.20)], (0, 0, 3.10), (0, 0, 1), 28, 'metal', 40.0, False, False))
    o.append(revolve('mast_sleeve', [(0, 0.20), (0.10, 0.19), (0.16, 0.16)], (0, 0, 3.28), (0, 0, 1), 24, 'metal', 40.0, False, False))
    # ИК-станция помех («фонарь»)
    o.append(cyl('ir_jammer_base', (0, -1.55, 2.85), (0, -1.55, 3.02), 0.17, 20, mat='skin'))
    o.append(revolve('ir_jammer', [(0, 0.15), (0.05, 0.16), (0.24, 0.16), (0.30, 0.12), (0.33, 0.0)], (0, -1.55, 3.0), (0, 0, 1), 20, 'sensor', 35.0, True, False))
    # антенны и огни
    o.append(box('ant_top1', (0, -2.6, 2.50), (0.02, 0.18, 0.12), 0.006, 'skin_d'))
    o.append(revolve('beacon', [(0, 0.05), (0.06, 0.05), (0.10, 0.0)], (0, -3.2, 2.12), (0, 0, 1), 12, 'light', 40.0, True, False))
    d = join(o, 'topdeck'); keep(d)


def wings():
    o = []
    secs = [((0.55, 0.12, 1.40), (0, -1, 0), (0, 0, 1), 1.22, 0.16), ((1.6, 0.06, 1.40), (0, -1, 0), (0, 0, 1), 1.14, 0.14), ((2.60, 0.02, 1.39), (0, -1, 0), (0, 0, 1), 1.06, 0.12)]
    o.append(wing('wing_r', secs, 12, 'skin', 30.0))
    # законцовка: обтекатель с огнём и пусковой точкой
    o.append(revolve('wingtip_r', [(0, 0.0), (0.12, 0.07), (0.4, 0.09), (0.9, 0.09), (1.1, 0.06), (1.18, 0.0)], (2.64, 0.25, 1.395), (0, -1, 0), 16, 'skin', 40.0, False, False))
    o.append(revolve('navlight_r', [(0, 0.0), (0.04, 0.035), (0.08, 0.0)], (2.64, 0.27, 1.395), (0, 1, 0), 10, 'light', 50.0, False, False))
    # пилоны: обтекатель-нож, сверху крепление к крылу, снизу держатель
    st = {}
    for k, x in enumerate((1.70, 2.40)):
        prof = [((x, 0.05, 1.33), (0, -1, 0), (-1, 0, 0), 0.95, 0.12), ((x, 0.02, 1.12), (0, -1, 0), (-1, 0, 0), 0.88, 0.14)]
        p = wing(f'pylon_r{k}', prof, 8, 'skin', 30.0)
        o.append(p)
        o.append(box(f'pylon_rail_r{k}', (x, -0.42, 1.09), (0.10, 0.70, 0.06), 0.012, 'metal'))
        o.append(box(f'pylon_lug_r{k}', (x, -0.42, 1.045), (0.05, 0.42, 0.03), 0.008, 'dark'))
        st[k] = V((x, -0.42, 1.03))
    w = join(o, 'wing_r'); keep(w); keep(mirror_x(w, 'wing_l'))
    for sd, sg in (('r', 1), ('l', -1)):
        ring = [(sg * 0.56, 0.12 - 1.22 * t, 1.40 + 0.08 * math.sin(math.pi * t) * (1 if k == 0 else -1)) for k in (0, 1) for t in ([i / 6 for i in range(7)] if k == 0 else [1 - i / 6 for i in range(1, 6)])]
        keep(scar(f'scar_wing_{sd}', ring, V((sg * 0.56, -0.5, 1.4)), V((sg, 0, 0)), 0.006, seed=5 + sg))
    return st


def canopy_and_cockpit():
    # стекло: плоские грани между ключами (lin), полупрофиль от порога к верху
    def C(zs, ws, wsh, zsh, wr, zr, zt):
        return [(0, zs), (ws, zs, 0.0), (wsh, zsh, 0.0), (wr, zr, 0.0), (0, zt)]
    # половина: (0,zs) - условно внутри, порог, плечо, крыша, верх
    keys = [(0.56, C(1.74, 0.60, 0.53, 2.42, 0.27, 2.80, 2.84)), (1.10, C(1.72, 0.60, 0.53, 2.42, 0.27, 2.78, 2.82)),
            (1.62, C(1.70, 0.60, 0.52, 2.38, 0.27, 2.70, 2.74)), (1.78, C(1.69, 0.60, 0.51, 2.30, 0.25, 2.53, 2.56)), (2.45, C(1.63, 0.60, 0.49, 2.26, 0.24, 2.50, 2.53)),
            (2.88, C(1.58, 0.58, 0.47, 2.22, 0.23, 2.46, 2.49)), (3.34, C(1.93, 0.47, 0.42, 1.98, 0.22, 1.99, 2.00))]
    g = hk.loft('canopy_glass', [[(x, y, z) for x, z in rpoly(half, 1, 1)[1:]] for y, half in keys], True, True, 'glass', 10.0, closed=False)   # без донышка - видно кабину
    keep(g)
    # вырез верха фюзеляжа под фонарём и обшивка кабины изнутри
    def inset(half, d=0.05):
        out = []
        for i, h in enumerate(half):
            x, z = h[0], h[1]; r = h[2] if len(h) > 2 else 0.0
            z = z + d if i <= 1 else (z - d if i >= len(half) - 2 else z)
            out.append((max(0.01, x - d) if i not in (0, len(half) - 1) else 0, z, r) if i not in (0, len(half) - 1) else (0, z))
        return out
    ln = loft_keys('liner', [(y, inset(h)) for y, h in FKEYS if 0.58 <= y <= 3.30], step=0.15, ne=2, na=2, mat='cock')
    for o in (OBJ['fuselage'], ln):
        cb = box('cut_cock', (0, 1.85, 1.95), (1.08, 2.50, 0.70), 0.0, 'skin'); m = o.modifiers.new('B', 'BOOLEAN'); m.object = cb; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=m.name); bpy.data.objects.remove(cb)
    # рама: пороги, кромки крыши, поперечные дуги - замкнутые трубы
    fr = []
    def edge(i):
        return [(sgn * keys[j][1][i][0], keys[j][0], keys[j][1][i][1]) for j in range(len(keys))]
    for sgn in (1, -1):
        for i, rr in ((1, 0.035), (2, 0.025), (3, 0.03)):
            fr.append(tube(f'cf_rail{i}_{sgn}', [(sgn * x, y, z) for x, y, z in [(keys[j][1][i][0], keys[j][0], keys[j][1][i][1]) for j in range(len(keys))]], rr, 6, 'skin_d', 45.0))
    for j in (0, 2, 3, 5, 6):
        y, half = keys[j]
        pts = [(x, y, z) for x, z in [(half[1][0], half[1][1]), (half[2][0], half[2][1]), (half[3][0], half[3][1]), (0, half[4][1]), (-half[3][0], half[3][1]), (-half[2][0], half[2][1]), (-half[1][0], half[1][1])]]
        fr.append(tube(f'cf_arch{j}', pts, 0.032 if j in (0, 3) else 0.026, 6, 'skin_d', 45.0))
    # двери: вертикальные стойки
    for sgn in (1, -1):
        for y in (0.95, 2.15):
            zs = 1.71 if y < 1.7 else 1.64
            fr.append(tube(f'cf_post_{y}_{sgn}', [(sgn * 0.60, y, zs), (sgn * 0.52, y, 2.36 if y < 1.7 else 2.25)], 0.022, 6, 'skin_d', 45.0))
    # перегородка между кабинами (взрывостойкий экран) - стекло
    keep(join(fr, 'canopy_frame'))
    # кабины: пол, кресла, приборные доски, ручки
    ck = [flip(ln)]
    ck.append(box('cock_floor', (0, 1.9, 1.20), (1.1, 2.6, 0.04), 0.0, 'cock'))
    for y, z in ((1.05, 1.42), (2.35, 1.20)):
        ck.append(box(f'seat_pan_{y}', (0, y, z), (0.48, 0.48, 0.10), 0.03, 'cock'))
        ck.append(box(f'seat_back_{y}', (0, y - 0.28, z + 0.40), (0.48, 0.10, 0.78), 0.03, 'cock', rot=rotx(-12)))
        ck.append(box(f'seat_head_{y}', (0, y - 0.36, z + 0.86), (0.32, 0.12, 0.22), 0.03, 'cock'))
        ck.append(box(f'belts_{y}', (0, y - 0.21, z + 0.42), (0.30, 0.02, 0.60), 0.005, 'skin_d', rot=rotx(-12)))
        ck.append(box(f'console_l_{y}', (-0.45, y + 0.1, z + 0.12), (0.16, 0.8, 0.20), 0.02, 'cock'))
        ck.append(box(f'console_r_{y}', (0.45, y + 0.1, z + 0.12), (0.16, 0.8, 0.20), 0.02, 'cock'))
        ck.append(cyl(f'cyclic_{y}', (0, y + 0.32, z + 0.05), (0, y + 0.36, z + 0.42), 0.018, 8, mat='dark'))
        ck.append(cyl(f'collective_{y}', (-0.36, y - 0.05, z + 0.18), (-0.36, y + 0.32, z + 0.32), 0.018, 8, mat='dark'))
    ck.append(box('panel_rear', (0, 1.72, 2.02), (0.80, 0.10, 0.40), 0.02, 'cock', rot=rotx(20)))
    ck.append(box('panel_rear_mfd', (0, 1.66, 2.03), (0.62, 0.012, 0.22), 0.0, 'sensor', rot=rotx(20)))
    ck.append(box('panel_front', (0, 2.90, 1.62), (0.78, 0.12, 0.36), 0.02, 'cock', rot=rotx(20)))
    ck.append(box('ort_hood', (0, 2.82, 1.92), (0.36, 0.30, 0.20), 0.03, 'cock'))
    ck.append(box('panel_front_mfd', (0, 2.83, 1.63), (0.62, 0.012, 0.20), 0.0, 'sensor', rot=rotx(20)))
    ck.append(box('glare_rear', (0, 1.80, 2.24), (0.80, 0.24, 0.04), 0.01, 'cock'))
    ck.append(pilot('crew_rear', (0, 1.05, 1.47), hands=[(0.0, 1.40, 1.60), (-0.34, 1.20, 1.62)]))      # лётчик сзади (выше)
    ck.append(pilot('crew_front', (0, 2.35, 1.25), hands=[(0.0, 2.70, 1.38), (-0.34, 2.50, 1.40)]))     # оператор спереди
    ck.append(box('blast_shield', (0, 1.74, 2.42), (0.92, 0.02, 0.42), 0.0, 'glass'))
    keep(join([c for c in ck if c.name != 'blast_shield'], 'cockpit')); keep(ck[-1])
    # провод-кусачки над кабиной и под носом
    w = []
    w.append(box('wsps_top', (0, 2.78, 2.58), (0.04, 0.32, 0.10), 0.01, 'metal', rot=rotx(-35)))
    w.append(box('wsps_low', (0, 3.95, 0.96), (0.04, 0.30, 0.08), 0.01, 'metal', rot=rotx(35)))
    w.append(box('wiper', (0.08, 3.25, 1.98), (0.02, 0.36, 0.02), 0.004, 'dark', rot=rotx(-40)))
    keep(join(w, 'wsps'))


def nose_sensors():
    """TADS/PNVS: поворотная турель в носу (по курсу), PNVS сверху; неподвижная часть - обтекатель"""
    base = revolve('tads_mount', [(0, 0.30), (0.08, 0.30), (0.14, 0.27), (0.16, 0.0)], (0, 4.14, 1.40), (0, 1, 0), 24, 'skin', 40.0, False, True)
    keep(base)
    tp = V((0, 4.50, 1.38))      # ось турели: вертикаль через центр
    t = []
    t.append(revolve('tads_body', [(-0.26, 0.0), (-0.25, 0.14), (-0.18, 0.22), (0.18, 0.22), (0.25, 0.14), (0.26, 0.0)], tp, (0, 0, 1), 24, 'skin', 40.0, False, False))
    for s in (1, -1):
        c = tp + V((s * 0.30, 0.02, 0.0))
        t.append(revolve(f'tads_drum_{s}', [(-0.06, 0.0), (-0.06, 0.20), (0.0, 0.215), (0.10, 0.215), (0.12, 0.17), (0.12, 0.0)], c - V((s * 0.06, 0, 0)), (s, 0, 0), 24, 'skin', 40.0, False, False))
        t.append(box(f'tads_win_{s}', c + V((s * 0.03, 0.19, 0.03)), (0.17, 0.02, 0.16), 0.01, 'sensor'))
    t.append(box('tads_win_c', tp + V((0, 0.21, 0.0)), (0.22, 0.02, 0.18), 0.012, 'sensor'))
    tads = join(t, 'tads'); set_origin(tads, tp); keep(tads)
    PARTS['tads'] = dict(pivot=list(tp), axis=[0, 0, 1], range=[-30, 30], note='турель TADS: поворот по курсу; у настоящей ±120°, у модели ±30° (дальше боковые блоки датчиков задевают нос; в игре турель не поворачивается)')
    pp = V((0, 4.28, 1.92))
    p = []
    p.append(cyl('pnvs_neck', pp + V((0, 0, -0.14)), pp, 0.10, 18, mat='skin'))
    p.append(revolve('pnvs_head', [(-0.10, 0.0), (-0.10, 0.11), (0.08, 0.12), (0.10, 0.0)], pp + V((0, 0, 0.02)), (0, 0, 1), 18, 'skin', 40.0, False, False))
    p.append(box('pnvs_win', pp + V((0, 0.11, 0.06)), (0.12, 0.02, 0.10), 0.01, 'sensor'))
    pn = join(p, 'pnvs'); set_origin(pn, pp); keep(pn)
    PARTS['pnvs'] = dict(pivot=list(pp), axis=[0, 0, 1], range=[-90, 90], note='PNVS: поворот по курсу ±90°')


def gun():
    """M230: подвеска по курсу (gun_az, ось Z), качание (gun_el, ось X); походное - ствол вперёд, чуть вниз 0"""
    az = V((0, 2.55, 0.80))
    a = []
    a.append(box('gun_mount_plate', az + V((0, 0, 0.06)), (0.36, 0.40, 0.04), 0.01, 'metal'))
    a.append(cyl('gun_mount_ring', az, az + V((0, 0, 0.06)), 0.16, 20, mat='metal'))
    a.append(box('gun_yoke_l', az + V((-0.17, 0.0, -0.10)), (0.03, 0.18, 0.22), 0.008, 'metal'))
    a.append(box('gun_yoke_r', az + V((0.17, 0.0, -0.10)), (0.03, 0.18, 0.22), 0.008, 'metal'))
    ga = join(a, 'gun_az'); set_origin(ga, az); keep(ga)
    el = V((0, 2.55, 0.62))
    e = []
    e.append(cyl('gun_trunnion', el + V((-0.17, 0, 0)), el + V((0.17, 0, 0)), 0.035, 12, mat='metal'))
    e.append(box('gun_receiver', el + V((0, 0.17, 0.0)), (0.22, 0.60, 0.17), 0.02, 'dark'))
    e.append(box('gun_feeder', el + V((0.095, 0.12, 0.05)), (0.07, 0.30, 0.10), 0.015, 'dark'))
    e.append(cyl('gun_barrel', el + V((0, 0.35, 0.0)), el + V((0, 1.55, 0.0)), 0.042, 14, mat='dark'))
    e.append(cyl('gun_barrel_sleeve', el + V((0, 0.35, 0.0)), el + V((0, 0.75, 0.0)), 0.060, 14, mat='dark'))
    e.append(revolve('gun_muzzle', [(0, 0.05), (0.10, 0.055), (0.12, 0.045), (0.12, 0.02)], el + V((0, 1.52, 0.0)), (0, 1, 0), 14, 'dark', 40.0, True, False))
    ge = join(e, 'gun_el'); set_origin(ge, el); ge.parent = ga; ge.matrix_parent_inverse = ga.matrix_world.inverted(); keep(ge)
    PARTS['gun_az'] = dict(pivot=list(az), axis=[0, 0, 1], range=[-86, 86], note='M230: по курсу ±86°')
    PARTS['gun_el'] = dict(pivot=list(el), axis=[1, 0, 0], range=[-60, 11], parent='gun_az', note='M230: качание, минус - ствол вниз; +11 вверх')
    # лоток патронов к фюзеляжу
    keep(tube('ammo_chute', [(0.13, 2.45, 0.70), (0.20, 2.2, 0.78), (0.22, 1.8, 0.82)], 0.05, 8, 'dark'))


def gear():
    o = []
    for s in (1, -1):
        ax = V((s * 1.04, 0.72, 0.31)); g = []
        g.append(wheel(f'mwheel_{s}', ax, (1, 0, 0), 0.31, 0.20))
        piv = V((s * 0.86, 1.30, 0.98))
        g.append(tube(f'm_arm_{s}', [piv, (s * 0.93, 1.02, 0.64), ax + V((-s * 0.13, 0.04, 0.02))], 0.055, 10, 'skin'))
        g.append(cyl(f'm_axle_{s}', ax + V((-s * 0.16, 0, 0)), ax + V((s * 0.02, 0, 0)), 0.045, 10, mat='metal'))
        g.append(box(f'm_fork_{s}', ax + V((-s * 0.13, 0.08, 0.10)), (0.05, 0.30, 0.20), 0.02, 'skin'))
        # амортстойка: цилиндр сверху, хромовый шток
        top = V((s * 0.80, 0.42, 1.12)); mid = V((s * 0.90, 0.68, 0.74))
        o.append(cyl(f'm_oleo_{s}', top, top.lerp(mid, 0.62), 0.065, 12, mat='skin'))
        g.append(cyl(f'm_rod_{s}', top.lerp(mid, 0.6), mid, 0.040, 12, mat='metal'))
        gg = join(g, 'gear_r' if s > 0 else 'gear_l'); set_origin(gg, piv); keep(gg)
        PARTS[gg.name] = dict(pivot=list(piv), axis=[-1, 0, 0], range=[-4, 4], note='рычаг главной стойки с колесом: обжатие амортизатора, плюс - колесо вверх (сжатие)')
        o.append(cyl(f'm_hyd_{s}', top + V((0, 0.05, 0.0)), (s * 0.9, 0.95, 0.80), 0.012, 6, mat='dark'))
        o.append(box(f'm_brace_mount_{s}', (s * 0.80, 0.42, 1.18), (0.12, 0.16, 0.10), 0.02, 'skin'))
        o.append(box(f'm_step_{s}', (s * 0.98, 1.55, 0.86), (0.18, 0.12, 0.03), 0.01, 'metal'))
    # хвостовое колесо: вилка из низа киля
    tw = V((0, -9.55, 0.20)); t = []
    t.append(wheel('twheel', tw, (1, 0, 0), 0.20, 0.13))
    keep(join([tube('t_strut', [(0, -8.72, 0.56), (0, -9.15, 0.44), (0, -9.47, 0.33)], 0.05, 10, 'skin'), box('t_strut_mount', (0, -8.70, 0.55), (0.14, 0.20, 0.08), 0.02, 'skin'),
                cyl('t_pivot', (0, -9.47, 0.30), (0, -9.47, 0.38), 0.04, 10, mat='metal')], 'tail_strut'))
    t.append(box('t_fork', (0, -9.53, 0.27), (0.20, 0.10, 0.12), 0.02, 'skin'))
    t.append(cyl('t_axle', (-0.10, -9.55, 0.20), (0.10, -9.55, 0.20), 0.03, 10, mat='metal'))
    gt = join(t, 'gear_t'); set_origin(gt, V((0, -9.47, 0.30))); keep(gt)
    PARTS['gear_t'] = dict(pivot=[0, -9.47, 0.30], axis=[0, 0, 1], range=[-60, 60], note='хвостовое колесо: ориентирование по курсу (самоустанавливающееся), на стоянке со стопором 0')
    keep(join(o, 'gear'))


def tail():
    o = []
    # киль по референсу и чертежу 02: стреловидность передней кромки ~29°, хорда ~0,92 м, задняя кромка вверху -9,92
    secs = [((0, -7.62, 0.80), (0, -1, 0), (1, 0, 0), 1.30, 0.15), ((0, -7.87, 1.22), (0, -1, 0), (1, 0, 0), 0.95, 0.15), ((0, -8.45, 2.25), (0, -1, 0), (1, 0, 0), 0.93, 0.13),
            ((0, -8.98, 3.22), (0, -1, 0), (1, 0, 0), 0.94, 0.12), ((0, -9.12, 3.36), (0, -1, 0), (1, 0, 0), 0.76, 0.10)]
    fin = wing('fin', secs, 12, 'skin', 30.0)
    o.append(fin)
    o += [OBJ.pop('boom'), OBJ.pop('spine'), OBJ.pop('tail_strut')]
    o.append(box('ant_top2', (0, -4.4, 1.64), (0.02, 0.22, 0.14), 0.006, 'skin_d'))
    o.append(cyl('ant_whip', (0.0, -5.6, 1.40), (0.0, -6.0, 1.95), 0.008, 6, r1=0.004, mat='dark'))
    for sg in (1, -1):
        o.append(box(f'cm_disp_{sg}', (sg * 0.33, -4.55, 1.05), (0.06, 0.30, 0.18), 0.01, 'skin_d'))   # кассеты M130
        FLARES['r' if sg > 0 else 'l'] = [sg * 0.37, -4.55, 1.05]
    # редуктор хвостового винта на верху киля, слева
    o.append(revolve('tgb_fair', [(0, 0.0), (0.10, 0.16), (0.30, 0.19), (0.46, 0.15), (0.54, 0.0)], (0.08, -8.72, 2.97), (-1, 0, 0), 20, 'skin', 40.0, False, False))
    o.append(revolve('tgb_fair2', [(0, 0.10), (0.4, 0.14), (0.8, 0.0)], (0, -8.62, 3.06), (0, -1, 0), 14, 'skin', 40.0, False, False))
    # вал на киле: обтекатель вдоль передней кромки
    o.append(tube('tail_shaft', [(0, -7.80, 1.24), (0, -8.20, 1.95), (0, -8.55, 2.62), (0, -8.70, 2.92)], 0.06, 10, 'skin'))
    o.append(box('fin_tip_light', (0, -9.55, 3.38), (0.05, 0.12, 0.05), 0.01, 'light'))
    keep(join(o, 'tail'))
    # стабилизатор (управляемый): ось X через (0, -9.15, 0.80)
    sp = V((0, -8.88, 0.92))
    st = []
    for s in (1, -1):
        st.append(wing(f'stab_{s}', [((0.16 * s, -8.50, 0.92), (0, -1, 0), (0, 0, 1), 0.86, 0.12), ((1.70 * s, -8.58, 0.92), (0, -1, 0), (0, 0, 1), 0.72, 0.11)], 10, 'skin', 30.0))
        st.append(box(f'stab_end_{s}', (1.71 * s, -8.94, 0.92), (0.02, 0.72, 0.06), 0.008, 'skin'))
    stab = join(st, 'stab'); set_origin(stab, sp); keep(stab)
    PARTS['stab'] = dict(pivot=list(sp), axis=[1, 0, 0], range=[-5, 35], note='управляемый стабилизатор: 0 - в полёте вперёд, +35 - задняя кромка вниз (носок вверх) на висении')


def rotor():
    """несущий винт: втулка (ось Z через HUB), 4 лопасти; в игре - объект rotor (крутится против часовой сверху)"""
    o = []
    h = HUB
    o.append(cyl('mast', h + V((0, 0, -0.66)), h + V((0, 0, 0.22)), 0.12, 20, mat='metal'))
    o.append(revolve('hub_core', [(-0.10, 0.0), (-0.10, 0.26), (0.10, 0.26), (0.10, 0.0)], h, (0, 0, 1), 24, 'metal', 40.0, False, False))
    # автомат перекоса
    sw = h + V((0, 0, -0.30))
    swo = revolve('swash', [(-0.04, 0.12), (-0.04, 0.36), (0.04, 0.36), (0.04, 0.12)], sw, (0, 0, 1), 28, 'metal', 40.0, False, False); set_origin(swo, sw); keep(swo)
    PARTS['swash'] = dict(pivot=list(sw), axis=[0, 0, 1], range=[-0.03, 0.03], slide=True, tilt_deg=8, note='автомат перекоса: ход ±3 см (общий шаг) и наклон до 8°')
    blades = []
    for k in range(4):
        az = 90 * k
        a = math.radians(az); rd = V((-math.sin(a), math.cos(a), 0)); ld = V((-math.cos(a), -math.sin(a), 0))
        # рукав (пакет пластин) и стакан
        o.append(box(f'hub_arm{k}', h + rd * 0.46, (0.26, 0.62, 0.10), 0.03, 'metal', rot=rotz(az)))
        o.append(cyl(f'grip{k}', h + rd * 0.70, h + rd * 1.05, 0.085, 16, mat='metal'))
        o.append(cyl(f'damper{k}', h + rd * 0.30 + ld * 0.16 + V((0, 0, 0.06)), h + rd * 0.80 + ld * 0.12 + V((0, 0, 0.05)), 0.04, 10, mat='dark'))
        # рог и тяга шага к автомату перекоса
        horn = h + rd * 0.78 + ld * 0.20 + V((0, 0, -0.04))
        o.append(box(f'horn{k}', horn, (0.06, 0.06, 0.05), 0.01, 'metal'))
        o.append(cyl(f'plink{k}', horn, sw + rd * 0.30 + ld * 0.20 + V((0, 0, 0.04)), 0.018, 8, mat='metal'))
        b = [blade(f'blade{k}', h, az, 1.02, R_MAIN, 0.533 / 1.031, 0.10, 6.0, -3.0, sweep_r=R_MAIN - 0.48, sweep=20.0, droop=(0.22 if PARK else 0.0), tip_chord=0.36, nst=12, mat='blade'),
             box(f'blade_root{k}', h + rd * 1.08, (0.20, 0.12, 0.09), 0.02, 'metal', rot=rotz(az))]
        fh = h + rd * 0.55; bo = join(b, f'rotor_blade{k}'); set_origin(bo, fh); keep(bo); blades.append(bo)
        PARTS[bo.name] = dict(pivot=list(fh), axis=list(ld), range=[-5, 10], parent='rotor', pitch_axis=list(rd), pitch_range=[-8, 20],
                              note='лопасть (втулка полностью шарнирная): взмах вокруг оси (плюс - вверх), шаг вокруг своей оси; на стоянке свес; может отломиться (scar_blade)')
        q = h + rd * 1.20; ring = [q + ld * (0.25 * math.cos(t)) + V((0, 0, 0.025 * math.sin(t))) for t in [2 * math.pi * i / 12 for i in range(12)]]
        keep(scar(f'scar_blade{k}', ring, q, rd, 0.004, seed=k + 3)); blades.append(OBJ[f'scar_blade{k}'])
    r = join(o, 'rotor')
    set_origin(r, h); keep(r)
    for c in blades: c.parent = r; c.matrix_parent_inverse = r.matrix_world.inverted()
    # Longbow: радар на неподвижной надставке мачты (не крутится с винтом)
    f = []
    f.append(cyl('fcr_stalk', h + V((0, 0, 0.22)), h + V((0, 0, 0.72)), 0.09, 16, mat='skin'))
    f.append(revolve('fcr_neck', [(0, 0.15), (0.10, 0.13), (0.14, 0.10)], h + V((0, 0, 0.58)), (0, 0, 1), 16, 'skin', 40.0, True, True))
    dome = revolve('fcr_dome', [(0, 0.0), (0.04, 0.42), (0.10, 0.62), (0.22, 0.70), (0.34, 0.66), (0.42, 0.46), (0.45, 0.0)], h + V((0, 0, 0.72)), (0, 0, 1), 32, 'skin', 40.0, False, False)
    transform(dome, None, (0, 0, 0)); dome.data.transform(Matrix.Translation(h + V((0, 0, 0.72))) @ Matrix.Diagonal((1.0, 0.64, 1.0, 1.0)) @ Matrix.Translation(-(h + V((0, 0, 0.72)))))
    f.append(dome)
    fcr = join(f, 'fcr'); keep(fcr)
    PARTS['fcr'] = dict(pivot=list(h), axis=[0, 0, 1], note='радар Longbow: неподвижен относительно корпуса (не часть rotor)')


def tail_rotor():
    o = []; h = TR_HUB; ax = V((-1, 0, 0))
    o.append(revolve('tr_hub', [(-0.10, 0.0), (-0.10, 0.11), (0.06, 0.11), (0.12, 0.05), (0.14, 0.0)], h, ax, 18, 'metal', 40.0, False, False))
    o.append(cyl('tr_shaft', h + V((0.32, 0, 0)), h, 0.06, 12, mat='metal'))
    for k, ang in enumerate((0, 55, 180, 235)):
        a = math.radians(ang); rd = V((0, math.cos(a), math.sin(a))); ld = V((0, -math.sin(a), math.cos(a)))
        secs = []
        for i in range(6):
            t = i / 5; r = 0.16 + (R_TAIL - 0.16) * t
            le = h + rd * r + ld * 0.06 + V((-0.02 if k in (1, 3) else 0.0, 0, 0)) + V((-0.04 * (k % 2), 0, 0))
            secs.append((le, -ld, V((1, 0, 0)), 0.254, 0.11))
        o.append(wing(f'tr_blade{k}', secs, 8, 'blade', 30.0))
    r = join(o, 'trotor'); set_origin(r, h); keep(r)


STAGE = int(os.environ.get('AH_STAGE', '9'))
fuselage(); sponsons(); nacelles(); topdeck()
STATIONS = wings()
canopy_and_cockpit(); nose_sensors(); gun(); gear(); tail(); rotor(); tail_rotor()
# масштаб: база шасси 10,59 м (AH-64D), было 10,27 по референсу
SCALE = 1.031
_par = {o.name: (o.parent.name if o.parent else None) for o in OBJ.values()}
for o in OBJ.values():
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in OBJ.values():
    o.data.transform(Matrix.Scale(SCALE, 4)); o.location = o.location * SCALE
bpy.context.view_layer.update()
for nm, pn in _par.items():
    if pn: c = OBJ[nm]; pa = OBJ[pn]; c.parent = pa; c.matrix_parent_inverse = pa.matrix_world.inverted()
for d in PARTS.values(): d['pivot'] = [v * SCALE for v in d['pivot']]
STATIONS = {k: tuple(v * SCALE for v in p) for k, p in STATIONS.items()}
HUB = HUB * SCALE; TR_HUB = TR_HUB * SCALE; R_MAIN *= SCALE; R_TAIL *= SCALE
FX.update(fx_eng_r=[1.50, -2.70, 2.22], fx_eng_l=[-1.50, -2.70, 2.22], fx_fuel=[0, -0.6, 1.10], fx_gear=[0, -0.2, 2.95])
FX = {k: [v * SCALE for v in p] for k, p in FX.items()}; FLARES = {k: [v * SCALE for v in p] for k, p in FLARES.items()}; BREAK_Y *= SCALE
empties(FX)
ZONES.update(body=dict(objects=['body'], note='фюзеляж с кабиной, FAB, надстройка'), tail=dict(objects=['tail', 'stab', 'trotor', 'gear_t'], break_at=[0, BREAK_Y, 1.6], scar='scar_tail', cut='cut_tail', note='хвостовая балка с килем, стабилизатором, рулевым винтом и хвостовым колесом отрывается целиком у стыка за двигателями'),
             eng_r=dict(objects=['nacelle_r'], fx='fx_eng_r'), eng_l=dict(objects=['nacelle_l'], fx='fx_eng_l'), cockpit=dict(objects=['cockpit', 'canopy_frame', 'glass']),
             wing_r=dict(objects=['wing_r'], scar='scar_wing_r', note='крыло с пилонами 0, 1'), wing_l=dict(objects=['wing_l'], scar='scar_wing_l', note='крыло с пилонами 2, 3'),
             blades=dict(objects=['rotor_blade0..3'], scar='scar_blade<k>', note='лопасть может отломиться у комля (r 1,24 м)'))
if PARK:
    for nm in ('rotor', 'trotor'):
        o = bpy.data.objects.get(nm)
        if o: o.name = nm + '_static'
bpy.context.view_layer.update()
for o in sorted(OBJ.values(), key=lambda q: -hk.tris(q))[:12]: print(f'{o.name:22s} {hk.tris(o):7d} тр.')
hk.stats()
# данные для проверки ходов и сдачи (hk_collide.py, hk_deliver.py)
import json as _json
_json.dump(dict(prefix='AH64', key='h_ah64', base='ah64', parts=PARTS, stations={str(k): list(v) for k, v in STATIONS.items()}, hub=list(HUB), tr_hub=list(TR_HUB),
                keep=['nacelle_r', 'nacelle_l', 'wing_r', 'wing_l', 'tail', 'cockpit', 'canopy_frame'], scars=['scar_tail', 'cut_tail', 'scar_wing_r', 'scar_wing_l'] + [f'scar_blade{k}' for k in range(4)],
                fx=FX, flares=FLARES, zones=ZONES, break_y=BREAK_Y,
                r_main=R_MAIN, r_tail=R_TAIL, scale=SCALE, park=PARK, spin=['rotor', 'trotor']),
           open(os.path.join(HERE, '_build_meta%s.json' % ('_park' if PARK else '')), 'w'), ensure_ascii=False, indent=1)
