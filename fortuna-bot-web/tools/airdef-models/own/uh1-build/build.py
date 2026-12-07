# UH-1H Iroquois - свой вертолёт игры, ключ h_uh1. Свои меши: форма по картинкам Mark (01 чертёж, фото 04-13) и замерам референсной модели
# (референс/bell_uh-1_iroquois_huey.glb - только силуэты и сечения: _ref/, масштаб 1:1; вершины, текстуры, UV не взяты; uh-1y_venom.glb и картинка 03 - UH-1Y, не брались).
# Оси: X вправо, Y нос, Z верх, Y=0 ось несущего винта, Z=0 земля (низ полозьев).
# Подвижные части: rotor (2 лопасти, качающаяся втулка, стабилизирующая штанга), trotor (2 лопасти слева на киле), door_r / door_l (сдвижные двери кабины назад, ход в метрах),
# stab (синхронизированный стабилизатор). Кабина: кресла, приборная доска, экипаж; стекло тонированное. AH_PARK=1 - стояночная копия (лопасти с провисом).
import sys, os, math, importlib, json
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.environ['AH_DIR']
KIT = os.path.join(HERE, '..', '_вертолёты_запад'); sys.path.insert(0, KIT)
import bpy
from mathutils import Vector as V, Matrix
import hk; importlib.reload(hk)
import hk_win; importlib.reload(hk_win)
from hk import loft_keys, loft_xz, rrect, cyl, tube, box, wing, revolve, wheel, blade, mirror_x, join, set_origin, rotx, roty, rotz, transform
from hk_win import bvh_of, surf, patch, outline, flip, pilot, scar, empties
from hk import rpoly

PARK = os.environ.get('AH_PARK') == '1'
MATS = hk.begin('UH1', {
    'skin': ((0.29, 0.30, 0.22), 0.6, 0.0), 'skin_d': ((0.22, 0.23, 0.17), 0.65, 0.0), 'metal': ((0.40, 0.40, 0.39), 0.4, 0.85), 'dark': ((0.04, 0.04, 0.04), 0.7, 0.0),
    'glass': ((0.55, 0.62, 0.66), 0.05, 0.0), 'cock': ((0.07, 0.075, 0.08), 0.7, 0.0), 'blade': ((0.09, 0.095, 0.09), 0.6, 0.0),
    'sensor': ((0.02, 0.025, 0.03), 0.15, 0.3), 'light': ((0.6, 0.1, 0.08), 0.3, 0.0), 'crew': ((0.24, 0.25, 0.20), 0.8, 0.0), 'helmet': ((0.28, 0.29, 0.26), 0.5, 0.0)})
OBJ = {}
PARTS = {}
BREAK_Y = -3.00          # стык хвостовой балки: точка отрыва хвоста
FX, ZONES, FLARES, STATIONS = {}, {}, {}, {}
HUB = V((0, 0, 3.50)); R_MAIN = 7.315
TR_HUB = V((-0.30, -8.95, 3.45)); R_TAIL = 1.295


def keep(o):
    OBJ[o.name] = o
    return o


def S(zb, wb, rb, ws, zl, zu, wt, zt, rt=0.10, rs=0.12, ztop=None, i=0.0):
    ztop = zt if ztop is None else ztop
    return [(0, zb + i), (max(0.01, wb - i), zb + i, rb), (ws - i, zl, rs), (ws - i, zu, rs), (max(0.01, wt - i), zt - i, rt), (0, ztop - i)]


KEYS = [(3.36, (1.00, 0.03, 0.02, 0.05, 1.00, 1.05, 0.03, 1.08, .02, .02, 1.09)),
        (3.00, (0.57, 0.40, 0.15, 0.82, 0.85, 1.10, 0.55, 1.40, .25, .20, 1.44)),
        (2.50, (0.46, 0.55, 0.18, 0.86, 0.85, 1.25, 0.55, 1.75, .30, .25, 1.90)),
        (2.00, (0.44, 0.60, 0.22, 1.02, 0.90, 1.40, 0.62, 1.98, .35, .25, 2.18)),
        (1.50, (0.42, 0.70, 0.25, 1.09, 0.95, 1.50, 0.95, 1.98, .25, .20, 2.22)),
        (1.00, (0.41, 0.75, 0.30, 1.20, 1.00, 1.60, 1.05, 2.02, .25, .20, 2.22)),
        (0.00, (0.40, 0.80, 0.32, 1.26, 1.10, 1.55, 1.05, 2.10, .20, .20, 2.20)),
        (-0.50, (0.42, 0.80, 0.32, 1.22, 1.10, 1.55, 1.00, 2.09, .20, .20, 2.19)),
        (-1.00, (0.45, 0.80, 0.32, 1.13, 1.10, 1.55, 0.92, 2.08, .20, .20, 2.17)),
        (-1.50, (0.54, 0.75, 0.30, 1.00, 1.10, 1.60, 0.80, 2.06, .20, .20, 2.15)),
        (-2.00, (0.64, 0.62, 0.25, 0.80, 1.20, 1.65, 0.62, 2.00, .20, .20, 2.10)),
        (-2.50, (0.77, 0.40, 0.20, 0.55, 1.30, 1.60, 0.40, 1.90, .15, .15, 2.05)),
        (-3.00, (0.94, 0.18, 0.10, 0.24, 1.40, 1.60, 0.18, 1.85, .08, .08, 2.03)),
        (-4.00, (1.13, 0.15, 0.08, 0.20, 1.55, 1.70, 0.15, 1.92, .08, .08, 2.12)),
        (-5.00, (1.33, 0.13, 0.07, 0.18, 1.70, 1.80, 0.13, 2.00, .07, .07, 2.21)),
        (-6.00, (1.52, 0.12, 0.06, 0.16, 1.85, 1.95, 0.12, 2.10, .06, .06, 2.29)),
        (-7.00, (1.72, 0.10, 0.05, 0.14, 2.00, 2.10, 0.10, 2.25, .05, .05, 2.38)),
        (-7.70, (1.86, 0.07, 0.035, 0.09, 2.08, 2.18, 0.07, 2.33, .035, .035, 2.42))]


def keyset(y0=-99, y1=99, inset=0.0):
    return [(y, S(*k[:8], rt=k[8], rs=k[9], ztop=k[10], i=inset)) for y, k in sorted(KEYS) if y0 <= y <= y1]


def cut_apply(f, cuts):
    n0 = hk.tris(f)
    for c in cuts:
        m = f.modifiers.new('B', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
        bpy.context.view_layer.objects.active = f
        bpy.ops.object.modifier_apply(modifier=m.name); bpy.data.objects.remove(c)
    print('вырезы: фюзеляж', n0, '->', hk.tris(f), 'тр.')


def openings(f):
    T = bvh_of(f); glass, frames, cut = [], [], []
    X = V((1, 0, 0)); Y = V((0, 1, 0)); Z = V((0, 0, 1))
    # лобовое: два стекла под 37°
    a = math.radians(37); su = V((0, -math.cos(a), math.sin(a))); sn = V((0, math.sin(a), math.cos(a)))
    for s in (1, -1):
        O = V((s * 0.40, 2.42, 1.74))
        cut.append(box(f'cut_ws_{s}', O, (0.66, 1.00, 0.50), 0.0, 'skin', rot=rotx(-37)))
        glass.append(patch(f'ws_glass_{s}', T, O, X, su, 0.72, 1.06, 0.10, sn, 0.004, 'glass'))
        frames.append(outline(f'ws_frame_{s}', T, O, X, su, 0.70, 1.04, 0.10, sn, 0.006, 0.024, 'skin_d'))
        # нижние «подбородочные» окна (под ноги)
        cn = V((0, 0.6, -0.8)); cv = V((0, 0.8, 0.6)); Oc = V((s * 0.42, 2.78, 0.70))
        cut.append(box(f'cut_chin_{s}', Oc, (0.46, 0.44, 0.50), 0.0, 'skin', rot=rotx(36.9)))
        glass.append(patch(f'chin_glass_{s}', T, Oc, X, cv, 0.48, 0.46, 0.08, cn, 0.004, 'glass'))
        frames.append(outline(f'chin_fr_{s}', T, Oc, X, cv, 0.48, 0.46, 0.08, cn, 0.006, 0.022, 'dark'))
        # окна в крыше кабины
        Or = V((s * 0.36, 1.62, 2.20))
        cut.append(box(f'cut_roof_{s}', Or, (0.40, 0.50, 0.50), 0.0, 'skin'))
        glass.append(patch(f'roof_glass_{s}', T, Or, X, Y, 0.42, 0.52, 0.06, Z, 0.004, 'glass'))
        frames.append(outline(f'roof_fr_{s}', T, Or, X, Y, 0.42, 0.52, 0.06, Z, 0.006, 0.022, 'dark'))
    # бортовые окна: дверь лётчика (верх, низ), передняя откидная панель кабины
    WIN = [(1.46, 1.58, 0.72, 0.70, 0.10), (1.46, 0.80, 0.50, 0.36, 0.06), (0.70, 1.52, 0.34, 0.54, 0.06)]
    for s in (1, -1):
        n = X * s
        for k, (y, z, w, h, r) in enumerate(WIN):
            O = V((s * 1.2, y, z))
            cut.append(box(f'cut_w{k}_{s}', O, (0.60, w - 0.04, h - 0.04), 0.0, 'skin'))
            glass.append(patch(f'win{k}_glass_{s}', T, O, Y, Z, w - 0.02, h - 0.02, r, n, 0.004, 'glass'))      # кромка стекла под рамкой
            frames.append(outline(f'win{k}_fr_{s}', T, O, Y, Z, w - 0.02, h - 0.02, r, n, 0.006, 0.021, 'dark'))   # рамка закрывает срез обшивки и кромку стекла
        cut.append(box(f'cut_door_{s}', V((s * 1.2, -0.30, 1.25)), (0.60, 1.46, 1.22), 0.0, 'skin'))
    cut_apply(f, cut)
    inner = [flip(loft_keys('liner', keyset(-2.0, 3.3, 0.05), step=0.2, ne=2, na=3, mat='cock'))]
    fl = box('floor', (0, 0.25, 0.53), (2.0, 4.1, 0.05), 0.0, 'cock')      # пол кабины по внутреннему контуру корпуса (раньше торчал полкой под днищем)
    clip = loft_keys('floor_clip', keyset(-2.0, 3.3, 0.03), step=0.2, ne=2, na=3, mat='cock')
    m = fl.modifiers.new('B', 'BOOLEAN'); m.object = clip; m.operation = 'INTERSECT'; m.solver = 'EXACT'
    bpy.context.view_layer.objects.active = fl
    bpy.ops.object.modifier_apply(modifier=m.name); bpy.data.objects.remove(clip)
    inner.append(fl)
    for s in (1, -1):
        x = s * 0.52
        inner.append(box(f'seat_pan_{s}', (x, 1.45, 0.82), (0.50, 0.50, 0.10), 0.03, 'cock'))
        inner.append(box(f'seat_back_{s}', (x, 1.17, 1.25), (0.50, 0.10, 0.78), 0.03, 'cock', rot=rotx(-12)))
        inner.append(box(f'seat_armor_{s}', (s * 0.80, 1.35, 1.10), (0.05, 0.70, 0.55), 0.01, 'skin_d'))
        inner.append(cyl(f'cyclic_{s}', (x, 1.85, 0.75), (x, 1.88, 1.12), 0.018, 8, mat='dark'))
        inner.append(cyl(f'collective_{s}', (x - 0.28, 1.25, 0.90), (x - 0.28, 1.62, 1.05), 0.02, 8, mat='dark'))
        inner.append(box(f'troop_back_{s}', (s * 0.50, -1.65, 1.15), (0.90, 0.06, 0.60), 0.01, 'skin_d'))
        inner.append(box(f'troop_pan_{s}', (s * 0.50, -1.45, 0.88), (0.90, 0.40, 0.05), 0.01, 'skin_d'))
        inner.append(pilot(f'pilot_{s}', (x, 1.45, 0.87), hands=[(x + 0.02, 1.88, 1.13), (x - 0.27, 1.62, 1.07)]))
    inner.append(box('panel', (0, 2.30, 1.30), (1.50, 0.10, 0.48), 0.02, 'cock', rot=rotx(12)))
    for k, x in enumerate((-0.50, -0.25, 0.0, 0.25, 0.50)):
        for z in (1.20, 1.40):
            inner.append(cyl(f'gauge_{k}_{z}', (x, 2.24, z), (x, 2.235, z), 0.06, 14, mat='sensor'))
    inner.append(box('glare', (0, 2.36, 1.58), (1.50, 0.30, 0.04), 0.01, 'cock'))
    inner.append(box('pedestal', (0, 1.90, 0.85), (0.30, 0.80, 0.40), 0.02, 'cock'))
    keep(join(glass, 'canopy_glass')); keep(join(frames, 'canopy_frame')); keep(join(inner, 'cockpit'))
    return T


def doors(T):
    Y = V((0, 1, 0)); Z = V((0, 0, 1))
    for s in (1, -1):
        n = V((s, 0, 0)); O = V((s * 1.2, -0.30, 1.25))
        ds = patch(f'door_skin_{s}', T, O, Y, Z, 1.52, 1.30, 0.06, n, 0.065, 'skin', thick=0.025, rings=(1.0, 0.86, 0.72, 0.58, 0.44, 0.30, 0.16))
        Ow = V((s * 1.2, -0.30, 1.48))
        cw = box(f'cut_dwin_{s}', Ow, (0.80, 0.58, 0.52), 0.0, 'skin')          # проём окна в листе двери
        m = ds.modifiers.new('B', 'BOOLEAN'); m.object = cw; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
        bpy.context.view_layer.objects.active = ds
        bpy.ops.object.modifier_apply(modifier=m.name); bpy.data.objects.remove(cw)
        d = [ds]
        d.append(patch(f'door_glass_{s}', T, Ow, Y, Z, 0.60, 0.54, 0.06, n, 0.052, 'glass'))
        d.append(outline(f'door_wfr_{s}', T, Ow, Y, Z, 0.60, 0.54, 0.06, n, 0.066, 0.021, 'dark'))
        q, nn = surf(T, V((s * 1.2, 0.30, 1.20)), n)
        d.append(box(f'door_handle_{s}', q + nn * 0.085, (0.03, 0.16, 0.04), 0.01, 'metal'))
        dr = join(d, 'door_r' if s > 0 else 'door_l'); q, nn = surf(T, O, n); set_origin(dr, q); keep(dr)
        PARTS[dr.name] = dict(pivot=list(q), axis=[0, -1, 0], range=[0, 1.30], step=0.13, slide=True, note='сдвижная грузовая дверь: едет назад по рельсам, ход 0..1,30 м')
        rl = []
        for z in (1.95, 0.52):
            pts = []
            for y in [0.50 - 0.2 * i for i in range(12)]:
                q, nn = surf(T, V((s * 1.2, y, z)), n); pts.append(q + nn * 0.036)
            rl.append(tube(f'rail_{s}_{z}', pts, 0.04, 8, 'skin_d', 45.0))
        keep(join(rl, f'rails_{"r" if s > 0 else "l"}'))


def top():
    o = []
    ks = [(1.35, rrect(0, 2.18, 0.70, 0.14, 0.04)), (1.00, rrect(0, 2.32, 0.80, 0.54, 0.12)), (0.40, rrect(0, 2.36, 0.86, 0.60, 0.14)), (-0.80, rrect(0, 2.36, 0.86, 0.60, 0.14)),
          (-1.90, rrect(0, 2.34, 0.82, 0.60, 0.14)), (-2.50, rrect(0, 2.24, 0.66, 0.52, 0.12)), (-2.75, rrect(0, 2.22, 0.40, 0.42, 0.10))]
    o.append(loft_xz('doghouse', ks, 'skin', step=0.15))
    e = []
    e.append(revolve('exhaust', [(0.0, 0.17), (0.25, 0.19), (0.42, 0.20), (0.43, 0.17), (0.05, 0.16)], V((0, -2.70, 2.30)), tuple(V((0, -1, 0.30)).normalized()), 22, 'skin_d', 40.0, False, False))
    e.append(revolve('exhaust_in', [(0.10, 0.16), (0.42, 0.16)], V((0, -2.70, 2.30)), tuple(V((0, -1, 0.30)).normalized()), 18, 'dark', 50.0, True, False))
    o.append(revolve('mast_fair', [(0, 0.22), (0.08, 0.18), (0.14, 0.10)], (0, 0, 2.66), (0, 0, 1), 20, 'skin', 40.0, False, False))
    for s in (1, -1):
        e.append(box(f'intake_screen_{s}', (s * 0.44, -0.95, 2.40), (0.04, 0.90, 0.30), 0.01, 'dark'))
        o.append(box(f'cowl_hinge_{s}', (s * 0.42, -0.40, 2.64), (0.03, 2.2, 0.03), 0.008, 'skin_d'))
        o.append(box(f'step_{s}', (s * 1.02, 1.20, 0.50), (0.10, 0.30, 0.03), 0.01, 'metal'))
    for s in (1, -1):
        n = V((s, 0, 0.3)).normalized(); e.append(box(f'cowl_{s}', (s * 0.44, -1.55, 2.40), (0.03, 0.80, 0.44), 0.01, 'skin'))
    keep(join(e, 'eng'))
    FX['fx_eng_r'] = [0.0, -3.10, 2.42]; FX['fx_eng_l'] = [0.0, -3.10, 2.42]; FX['fx_fuel'] = [0, -1.0, 0.75]; FX['fx_gear'] = [0, 0.0, 2.45]
    o.append(box('beacon', (0, -1.90, 2.68), (0.10, 0.10, 0.06), 0.02, 'light'))
    o.append(cyl('pitot', (0, 2.05, 2.24), (0, 2.75, 2.26), 0.015, 8, mat='metal'))
    o.append(box('pitot_mast', (0, 2.05, 2.21), (0.03, 0.10, 0.07), 0.008, 'skin_d'))
    o.append(box('ant_whip_base', (0, -1.2, 2.18), (0.05, 0.05, 0.04), 0.01, 'skin_d'))
    o.append(cyl('ant_whip', (0, -1.2, 2.20), (0, -1.6, 3.00), 0.006, 6, mat='dark'))
    o.append(box('ant_blade', (0, -3.2, 2.06), (0.02, 0.20, 0.14), 0.006, 'skin_d'))
    keep(join(o, 'topdeck'))


def lights():
    """посадочная фара под носом: выдвигается вниз-вперёд из ниши (0 - выпущена, -80 - убрана)"""
    lp = V((0, 2.48, 0.52))
    lt = [cyl('ll_arm', lp, lp + V((0, 0.0, -0.08)), 0.025, 8, mat='metal'),
          revolve('ll_head', [(0, 0.10), (0.06, 0.11), (0.12, 0.09), (0.13, 0.0)], lp + V((0, 0.04, -0.12)), (0, 0.6, -0.8), 16, 'metal', 40.0, True, False)]
    ll = join(lt, 'land_light'); set_origin(ll, lp); keep(ll)
    from hk_win import well
    solid = loft_keys('_solid', keyset(1.0, 99), step=0.12, ne=3, na=4, mat='skin')
    keep(well('ll_well', solid, (-0.13, 2.25, 0.36), (0.13, 2.60, 0.62), [OBJ['fuselage']] + ([OBJ['cockpit']] if 'cockpit' in OBJ else [])))
    bpy.data.objects.remove(solid)
    PARTS['land_light'] = dict(pivot=list(lp), axis=[1, 0, 0], range=[-70, 0], note='посадочная фара: 0 - выпущена, -70 - убрана в нишу')


def m156(T):
    """узлы M156 по бортам за кабиной: балка из-под пола под грузовой дверью наружу, держатель с замками; блок M158 (7 НАР) - груз станции"""
    for s in (1, -1):
        sd = 'r' if s > 0 else 'l'; y = -0.55
        q, nn = surf(T, V((s * 0.9, y, 0.30)), V((s, 0, -0.5)))
        o = [tube(f'm156_beam_{s}', [q - nn * 0.02, (s * 1.25, y, 0.38), (s * 1.40, y, 0.45), (s * 1.52, y, 0.74)], 0.045, 10, 'skin_d', 45.0),
             box(f'm156_foot_{s}', q + nn * 0.01, (0.10, 0.24, 0.10), 0.02, 'skin_d'),
             box(f'm156_head_{s}', (s * 1.55, y, 0.80), (0.12, 0.20, 0.12), 0.02, 'skin_d'),
             box(f'm156_rack_{s}', (s * 1.58, y, 0.85), (0.08, 0.62, 0.07), 0.015, 'skin_d')]
        for e in (-1, 1): o.append(box(f'm156_sway_{s}{e}', (s * 1.58, y + e * 0.26, 0.80), (0.05, 0.04, 0.08), 0.01, 'metal'))
        keep(join(o, f'wing_{sd}'))
        STATIONS['0' if s > 0 else '1'] = [s * 1.58, y, 0.815]
    FLARES.update(r=[0.16, -3.40, 0.98], l=[-0.16, -3.40, 0.98])


def skids():
    o = []
    for s in (1, -1):
        o.append(tube(f'skid_{s}', [(s * 1.28, 2.55, 0.42), (s * 1.28, 2.38, 0.22), (s * 1.28, 2.15, 0.10), (s * 1.28, 1.8, 0.08), (s * 1.28, -1.60, 0.08)], 0.045, 12, 'skin_d', 50.0))
        o.append(revolve(f'skid_cap_{s}', [(0, 0.045), (0.02, 0.03), (0.035, 0.0)], (s * 1.28, -1.60, 0.08), (0, -1, 0), 12, 'skin_d', 50.0, False, False))
        o.append(box(f'skid_shoe_{s}', (s * 1.28, 0.2, 0.035), (0.05, 2.4, 0.012), 0.004, 'metal'))
        o.append(box(f'skid_step_{s}', (s * 1.28, 1.40, 0.14), (0.16, 0.36, 0.02), 0.006, 'metal'))
    for y in (1.38, -0.94):
        pts = [(-1.28, y, 0.08), (-1.22, y, 0.30), (-1.05, y, 0.45), (-0.70, y, 0.50), (0.70, y, 0.50), (1.05, y, 0.45), (1.22, y, 0.30), (1.28, y, 0.08)]
        o.append(tube(f'cross_{y}', pts, 0.05, 12, 'skin_d', 50.0))
        for s in (1, -1): o.append(box(f'cross_saddle_{s}_{y}', (s * 0.72, y, 0.49), (0.18, 0.12, 0.06), 0.015, 'skin_d'))
    keep(join(o, 'skids'))


def tail():
    o = [loft_keys('boom', keyset(-99, BREAK_Y), step=0.12, ne=3, na=4, mat='skin')]
    o.append(tube('ant_towel', [(0, -4.0, 1.13), (0, -4.0, 0.98), (0, -5.2, 0.98), (0, -5.2, 1.33)], 0.015, 6, 'dark'))
    o.append(tube('tail_skid', [(0, -7.75, 1.92), (0, -8.20, 1.70), (0, -8.45, 1.62)], 0.025, 8, 'metal'))
    o.append(box('cm_disp', (0, -3.40, 1.02), (0.30, 0.26, 0.06), 0.01, 'skin_d'))   # кассета ловушек под балкой
    sec = [(x, BREAK_Y, z) for x, z in rpoly(dict(keyset())[BREAK_Y], 3, 4)]
    keep(scar('scar_tail', sec, V((0, BREAK_Y, 0)), V((0, 1, 0)), 0.012)); keep(scar('cut_tail', sec, V((0, BREAK_Y, 0)), V((0, -1, 0)), 0.012, seed=2))
    secs = [((0, -7.30, 1.85), (0, -1, 0), (1, 0, 0), 1.25, 0.20), ((0, -7.65, 2.50), (0, -1, 0), (1, 0, 0), 1.00, 0.18), ((0, -8.00, 2.90), (0, -1, 0), (1, 0, 0), 0.78, 0.16), ((0, -8.50, 3.50), (0, -1, 0), (1, 0, 0), 0.66, 0.15),
            ((0, -8.72, 3.72), (0, -1, 0), (1, 0, 0), 0.46, 0.14)]
    o.append(wing('fin', secs, 12, 'skin', 30.0))
    o.append(revolve('tgb_fair', [(0, 0.0), (0.05, 0.12), (0.18, 0.15), (0.26, 0.10), (0.30, 0.0)], V((0.0, -8.95, 3.45)), (-1, 0, 0), 18, 'skin', 40.0, False, False))
    o.append(tube('fin_shaft', [(0, -7.80, 2.40), (0, -8.36, 3.10), (0, -8.70, 3.42), (0, -8.85, 3.45)], 0.03, 10, 'skin'))
    o.append(box('fin_light', (0, -8.93, 3.10), (0.04, 0.08, 0.05), 0.01, 'light'))
    o.append(box('stab_mount', (0, -6.00, 1.91), (0.34, 0.30, 0.12), 0.03, 'skin_d'))
    keep(join(o, 'tail'))
    sp = V((0, -6.00, 1.91)); h = []
    for s in (1, -1):
        h.append(wing(f'stab_{s}', [((0.15 * s, -5.74, 1.91), (0, -1, 0), (0, 0, 1), 0.56, 0.13), ((1.36 * s, -5.76, 1.91), (0, -1, 0), (0, 0, 1), 0.50, 0.12)], 10, 'skin', 30.0, camber=-0.03))
        h.append(box(f'stab_tip_{s}', (1.37 * s, -6.02, 1.91), (0.03, 0.52, 0.08), 0.01, 'skin'))
    h.append(cyl('stab_shaft', sp + V((-0.20, 0, 0)), sp + V((0.20, 0, 0)), 0.035, 12, mat='metal'))
    st = join(h, 'stab'); set_origin(st, sp); keep(st)
    PARTS['stab'] = dict(pivot=list(sp), axis=[1, 0, 0], range=[-12, 12], note='синхронизированный стабилизатор (связан с ручкой): ±12°, плюс - задняя кромка вниз')


def rotor():
    """несущий винт Bell: качающаяся втулка, две лопасти, стабилизирующая штанга с грузами поперёк лопастей; вращение против часовой сверху"""
    o = []; h = HUB
    o.append(cyl('mast', h + V((0, 0, -0.90)), h + V((0, 0, 0.12)), 0.09, 18, mat='metal'))
    sw = h + V((0, 0, -0.62))
    swo = revolve('swash', [(-0.04, 0.10), (-0.04, 0.30), (0.04, 0.30), (0.04, 0.10)], sw, (0, 0, 1), 26, 'metal', 40.0, False, False); set_origin(swo, sw); keep(swo)
    PARTS['swash'] = dict(pivot=list(sw), axis=[0, 0, 1], range=[-0.03, 0.03], slide=True, tilt_deg=8, note='автомат перекоса: ход ±3 см (общий шаг) и наклон до 8°')
    o.append(box('hub_yoke', h, (0.24, 1.10, 0.12), 0.03, 'metal'))
    o.append(box('hub_trunnion', h, (0.28, 0.20, 0.18), 0.03, 'metal'))
    o.append(cyl('teeter_pin', h + V((-0.16, 0, 0)), h + V((0.16, 0, 0)), 0.032, 12, mat='metal'))
    bar = h + V((0, 0, 0.22))
    o.append(cyl('stab_bar', bar + V((-1.05, 0, 0)), bar + V((1.05, 0, 0)), 0.022, 8, mat='metal'))
    for sx in (1, -1):
        o.append(revolve(f'bar_weight_{sx}', [(0, 0.0), (0.04, 0.045), (0.26, 0.045), (0.30, 0.0)], bar + V((sx * 0.85, 0, 0)), (sx, 0, 0), 12, 'dark', 40.0, False, False))
        o.append(cyl(f'bar_link_{sx}', bar + V((sx * 0.30, 0, 0)), sw + V((sx * 0.25, 0, 0.04)), 0.015, 8, mat='metal'))
    o.append(box('bar_pivot', bar, (0.18, 0.12, 0.10), 0.02, 'metal'))
    blades = []
    for k, az in enumerate((0, 180)):
        a = math.radians(az); rd = V((-math.sin(a), math.cos(a), 0)); ld = V((-math.cos(a), -math.sin(a), 0))
        o.append(cyl(f'grip{k}', h + rd * 0.45, h + rd * 0.95, 0.085, 16, mat='metal'))
        horn = h + rd * 0.58 + ld * 0.20 + V((0, 0, -0.03))
        o.append(box(f'horn{k}', horn, (0.06, 0.06, 0.05), 0.01, 'metal'))
        o.append(cyl(f'plink{k}', horn, sw + rd * 0.26 + ld * 0.20 + V((0, 0, 0.04)), 0.017, 8, mat='metal'))
        b = [box(f'blade_root{k}', h + rd * 1.02, (0.22, 0.14, 0.10), 0.02, 'metal', rot=rotz(az)),
             blade(f'blade{k}', h, az, 0.98, R_MAIN, 0.53, 0.095, 4.0, -6.0, droop=(0.35 if PARK else 0.0), nst=12, mat='blade', cone=(0.0 if PARK else 1.2))]
        bo = join(b, f'rotor_blade{k}'); set_origin(bo, h + rd * 0.95); keep(bo); blades.append(bo)
        PARTS[bo.name] = dict(pivot=list(h), axis=[1, 0, 0], range=[-6, 6], parent='rotor', pitch_axis=list(rd), pitch_range=[-6, 16],
                              note='лопасть: качание всей втулки вокруг оси X (качающаяся втулка, общий шарнир teeter_pin), шаг вокруг своей оси; при качании зажимы втулки (rotor) качать вместе, иначе касание у комля; может отломиться (scar_blade)')
        q = h + rd * 1.15; ring = [q + ld * (0.26 * math.cos(t)) + V((0, 0, 0.025 * math.sin(t))) for t in [2 * math.pi * i / 12 for i in range(12)]]
        keep(scar(f'scar_blade{k}', ring, q, rd, 0.004, seed=k + 3))
    r = join(o, 'rotor'); set_origin(r, h); keep(r)
    for nm in [b.name for b in blades] + ['scar_blade0', 'scar_blade1']:
        c = OBJ[nm]; c.parent = r; c.matrix_parent_inverse = r.matrix_world.inverted()


def tail_rotor():
    o = []; h = TR_HUB
    o.append(revolve('tr_hub', [(-0.09, 0.0), (-0.09, 0.09), (0.05, 0.09), (0.09, 0.04), (0.11, 0.0)], h, (-1, 0, 0), 18, 'metal', 40.0, False, False))
    o.append(cyl('tr_shaft', h + V((0.28, 0, 0)), h, 0.045, 12, mat='metal'))
    o.append(box('tr_yoke', h + V((-0.02, 0, 0)), (0.06, 0.46, 0.08), 0.02, 'metal'))       # коромысло вдоль лопастей
    o.append(cyl('tr_xshaft', h + V((-0.09, 0, 0)), h + V((-0.20, 0, 0)), 0.022, 10, mat='metal'))  # шток управления шагом
    o.append(box('tr_xhead', h + V((-0.18, 0, 0)), (0.03, 0.045, 0.26), 0.008, 'metal'))          # крестовина
    for k, ang in enumerate((0, 180)):
        a = math.radians(ang); rd = V((0, math.cos(a), math.sin(a))); ld = V((0, -math.sin(a), math.cos(a)))
        o.append(cyl(f'tr_grip{k}', h + V((-0.02, 0, 0)) + rd * 0.07, h + V((-0.02, 0, 0)) + rd * 0.25, 0.04, 10, mat='metal'))
        o.append(box(f'tr_horn{k}', h + V((-0.045, 0, 0)) + rd * 0.15 + ld * 0.075, (0.03, 0.045, 0.11), 0.007, 'metal'))   # рычаг поворота лопасти
        o.append(cyl(f'tr_link{k}', h + V((-0.18, 0, 0)) + ld * 0.115, h + V((-0.058, 0, 0)) + rd * 0.15 + ld * 0.115, 0.011, 6, mat='metal'))
        for j in (0.19, 0.23):
            o.append(cyl(f'tr_bolt{k}_{j}', h + V((0.03, 0, 0)) + rd * j, h + V((-0.07, 0, 0)) + rd * j, 0.010, 6, mat='metal'))
        o.append(box(f'tr_root{k}', h + V((-0.02, 0, 0)) + rd * 0.23 - ld * 0.03, (0.05, 0.12, 0.16), 0.012, 'metal'))       # комель-накладка
        secs = []
        for i in range(6):
            t = i / 5; r = 0.20 + (R_TAIL - 0.20) * t
            secs.append((h + rd * r + ld * 0.06 + V((-0.02, 0, 0)), -ld, V((1, 0, 0)), 0.21, 0.11))
        o.append(wing(f'tr_blade{k}', secs, 8, 'blade', 30.0))
    r = join(o, 'trotor'); set_origin(r, h); keep(r)


f = keep(loft_keys('fuselage', keyset(BREAK_Y, 99), step=0.12, ne=3, na=4, mat='skin'))
T = openings(f); doors(T); top(); lights(); m156(T); skids(); tail(); rotor(); tail_rotor()
empties(FX)
ZONES.update(body=dict(objects=['body'], note='фюзеляж с кабиной'), tail=dict(objects=['tail', 'stab', 'trotor'], break_at=[0, BREAK_Y, 1.5], scar='scar_tail', cut='cut_tail', note='хвостовая балка с килем, стабилизатором и рулевым винтом отрывается целиком у стыка'),
             eng=dict(objects=['eng'], fx=['fx_eng_r', 'fx_eng_l'], note='один двигатель T53: обе точки fx у одного выхлопа'), cockpit=dict(objects=['cockpit', 'canopy_frame', 'glass']),
             wing_r=dict(objects=['wing_r'], note='узел M156 правый со станцией 0'), wing_l=dict(objects=['wing_l'], note='узел M156 левый со станцией 1'),
             blades=dict(objects=['rotor_blade0', 'rotor_blade1'], scar='scar_blade<k>', note='лопасть может отломиться у комля (r 1,15 м)'),
             skids=dict(note='полозья без амортизаторов: упругие поперечины, обжатие не моделируется'))
SCALE = 1.0
if PARK:
    for nm in ('rotor', 'trotor'):
        o = bpy.data.objects.get(nm)
        if o: o.name = nm + '_static'
bpy.context.view_layer.update()
for o in sorted(OBJ.values(), key=lambda q: -hk.tris(q))[:12]: print(f'{o.name:22s} {hk.tris(o):7d} тр.')
hk.stats()
json.dump(dict(prefix='UH1', key='h_uh1', base='uh1', parts=PARTS, stations=STATIONS, keep=['tail', 'eng', 'cockpit', 'canopy_frame', 'wing_r', 'wing_l'], scars=['scar_tail', 'cut_tail', 'scar_blade0', 'scar_blade1'],
               fx=FX, flares=FLARES, zones=ZONES, break_y=BREAK_Y, hub=list(HUB), tr_hub=list(TR_HUB),
               r_main=R_MAIN, r_tail=R_TAIL, scale=SCALE, park=PARK, spin=['rotor', 'trotor']),
          open(os.path.join(HERE, '_build_meta%s.json' % ('_park' if PARK else '')), 'w'), ensure_ascii=False, indent=1)
