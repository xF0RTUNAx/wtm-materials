# AH-1W SuperCobra - свой вертолёт игры, ключ h_ah1. РЕВИЗИЯ 3 (замечание Mark 2026-12-07: «очень некачественная, пространство между кабиной и корпусом»).
# Свои меши: форма по картинкам Mark (картинки/02 чертёж AH-1W, фото 05-11) и замерам референсной модели (референс/ah-1w_super_cobra.glb -
# только сечения, силуэты и контуры стёкол: _ref3/sec.json -> sec_clean.json (медиана), _ref3/glass.json; вершины, текстуры, UV не взяты).
# Ревизия 3: корпус с гондолами - лофт по 72-лучевым сечениям референса (у кабины 144), фонарь врезан в корпус: полость кабины + проёмы
# по контурам стёкол, рама - сама обшивка между проёмами, стекло - тонкий слой обшивки по проёму (щели между фонарём и корпусом нет по построению).
# Оси: X вправо, Y нос, Z верх, Y=0 ось несущего винта, Z=0 земля (низ полозьев). Масштаб 1 : 1 (референс: Ø несущего 14,63 - как у настоящего).
# Подвижные части: rotor (2 лопасти, качающаяся втулка), trotor (2 лопасти справа на киле), gun_az / gun_el (турель M197 под носом).
# Запуск: blender_q.sh --python build.py   (AH_PARK=1 - стояночная копия: лопасти вдоль оси, провис)
import sys, os, math, importlib, json
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.environ['AH_DIR']
KIT = os.path.join(HERE, '..', '_вертолёты_запад'); sys.path.insert(0, KIT)
import bpy
from mathutils import Vector as V, Matrix
import hk; importlib.reload(hk)
import hk_win; importlib.reload(hk_win)
from hk_win import pilot, flip, scar, empties
from hk import cyl, tube, box, wing, revolve, blade, mirror_x, join, set_origin, rotx, roty, rotz, transform

PARK = os.environ.get('AH_PARK') == '1'
MATS = hk.begin('AH1', {
    'skin': ((0.42, 0.45, 0.47), 0.55, 0.0), 'skin_d': ((0.30, 0.32, 0.33), 0.6, 0.0), 'metal': ((0.35, 0.35, 0.34), 0.4, 0.8), 'dark': ((0.03, 0.03, 0.03), 0.7, 0.0),
    'glass': ((0.55, 0.62, 0.66), 0.05, 0.0), 'cock': ((0.06, 0.065, 0.07), 0.7, 0.0), 'blade': ((0.08, 0.085, 0.09), 0.6, 0.0),
    'sensor': ((0.02, 0.025, 0.03), 0.15, 0.3), 'light': ((0.6, 0.1, 0.08), 0.3, 0.0), 'crew': ((0.24, 0.25, 0.20), 0.8, 0.0), 'helmet': ((0.28, 0.29, 0.26), 0.5, 0.0)})
OBJ = {}
PARTS = {}
BREAK_Y = -3.60          # стык хвостовой балки за гондолами: точка отрыва хвоста
FX, ZONES, FLARES = {}, {}, {}
HUB = V((0, 0, 3.76)); R_MAIN = 7.315
TR_HUB = V((0.46, -8.75, 2.82)); R_TAIL = 1.48
REF3 = os.path.join(HERE, '_ref3')
_S = json.load(open(os.path.join(REF3, 'sec_clean.json')))
SY = [round(v, 1) for v in _S['y']]; YI = {y: i for i, y in enumerate(SY)}; SX, SZ = _S['x'], _S['z']; NA = len(SX[0])
GL = json.load(open(os.path.join(REF3, 'glass.json')))


def keep(o):
    OBJ[o.name] = o
    return o


def bool_t(a, b, op='DIFFERENCE', keep_b=False):
    """булева операция MANIFOLD (запасной EXACT) с переносом материала резака"""
    m = a.modifiers.new('B', 'BOOLEAN'); m.object = b; m.operation = op
    for sv in (os.environ.get('AH_SOLVER', 'MANIFOLD'), 'EXACT'):
        try: m.solver = sv; break
        except Exception: continue
    try: m.material_mode = 'TRANSFER'
    except Exception: pass
    bpy.context.view_layer.objects.active = a
    for o in bpy.context.view_layer.objects: o.select_set(o == a)
    try: bpy.ops.object.modifier_apply(modifier=m.name)
    except Exception as e: print('булева операция не применилась', a.name, b.name, e); a.modifiers.remove(m)
    if not keep_b: bpy.data.objects.remove(b)
    return a


# ---------------- корпус по сечениям референса ----------------
def ring(y, dr=0.0, n=144, w=1):
    """кольцо корпуса: 72 луча от верха по часовой к +x (n=144 - с серединами), dr - внутрь по нормали контура"""
    i = YI[round(y, 1)]; P = [(SX[i][k], SZ[i][k]) for k in range(NA)]
    if dr:
        Q = []
        for k in range(NA):
            a, b = P[k - w], P[(k + w) % NA]; tx, tz = b[0] - a[0], b[1] - a[1]; L = math.hypot(tx, tz) or 1.0
            Q.append((P[k][0] + dr * tz / L, P[k][1] - dr * tx / L))     # наружу (-tz, tx) -> внутрь (tz, -tx)
        P = Q
    if n == 2 * NA:
        P = [q for k in range(NA) for q in (P[k], ((P[k][0] + P[(k + 1) % NA][0]) / 2, (P[k][1] + P[(k + 1) % NA][1]) / 2))]
    return [(x, y, z) for x, z in P]


def top_z(y):
    i = YI[round(y, 1)]; return max(SZ[i])


def side_x(y, z):
    """полуширина корпуса на высоте z (по правой половине контура)"""
    i = YI[round(y, 1)]; best = (9, 0.0)
    for k in range(NA // 2 + 1):
        if abs(SZ[i][k] - z) < best[0]: best = (abs(SZ[i][k] - z), SX[i][k])
    return best[1]


YF = [round(BREAK_Y + 0.2 * i, 1) for i in range(18)] + [round(0.0 + 0.1 * i, 1) for i in range(48)]     # спереди: шаг 0,2, от мачты к носу 0,1
YF = sorted(set(y for y in YF if y in YI))
YB = [y for y in [round(-8.6 + 0.2 * i, 1) for i in range(26)] if y in YI and y <= BREAK_Y]


def fuselage():
    front = [ring(y) for y in YF]
    e = ring(YF[-1]); c = sum((V(p) for p in e), V()) / len(e)
    for dy, k in ((0.02, 0.93), (0.035, 0.62)):            # носовой торец: скругление вперёд
        front.append([tuple(c + (V(p) - c) * k + V((0, dy, 0))) for p in e])
    core = keep(hk.loft('fuselage', front, True, True, 'skin', 30.0))
    b0 = ring(YB[0], 0, NA); cb = sum((V(p) for p in b0), V()) / NA
    back = [[tuple(cb + (V(p) - cb) * 0.5 + V((0, -0.06, 0))) for p in b0]] + [ring(y, 0, NA) for y in YB]
    keep(hk.loft('boom', back, True, True, 'skin', 30.0))
    sec = ring(BREAK_Y, 0, NA)
    keep(scar('scar_tail', sec, V((0, BREAK_Y, 0)), V((0, 1, 0)), 0.012)); keep(scar('cut_tail', sec, V((0, BREAK_Y, 0)), V((0, -1, 0)), 0.012, seed=2))
    return core


# ---------------- фонарь: полость, проёмы, стекло ----------------
PANELS = {'top': [tuple(p) for p in GL['top']], 'fside_r': [tuple(p) for p in GL['fside_r']], 'rside_r': [tuple(p) for p in GL['rside_r']]}
for k in ('fside', 'rside'):
    PANELS[k + '_l'] = [(-x, y, z) for x, y, z in reversed(PANELS[k + '_r'])]


def inset_loop(pts, d):
    """сдвиг контура внутрь в его средней плоскости на d (нормаль Ньюэлла, углы по биссектрисе)"""
    P = [V(p) for p in pts]; n = len(P); N = V()
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]; N += V(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
    N.normalize(); m = []
    for i in range(n):
        e = P[(i + 1) % n] - P[i]; e = e - N * e.dot(N)
        if e.length < 1e-6: e = P[(i + 2) % n] - P[i]; e = e - N * e.dot(N)
        e.normalize(); m.append(N.cross(e))
    out = []
    for i in range(n):
        a, b = m[i - 1], m[i]; o = (a + b) / max(0.3, 1 + a.dot(b)); out.append(P[i] + o * d)
    c = sum(P, V()) / n
    if sum(((q - c).length for q in out)) > sum(((p - c).length for p in P)) and d > 0:     # обход в другую сторону: сдвиг наружу -> перевернуть
        out = [P[i] - (out[i] - P[i]) for i in range(n)]
    return out, N


def prism(name, pts, d, h=0.34, mat='cock'):
    """призма проёма: снаружи по контуру, внутрь сужается к центру стекла (откос), чтобы не подрезать рамы изнутри"""
    ins, N = inset_loop(pts, d); c = sum(ins, V()) / len(ins)
    if N.dot(c - V((0, c.y, 1.9))) < 0: N = -N
    return hk.loft(name, [[tuple(c + (p - c) * 0.55 - N * h) for p in ins], [tuple(p - N * 0.02) for p in ins], [tuple(p + N * h) for p in ins]], True, True, mat, 10.0)


def canopy_and_cockpit():
    f = OBJ['fuselage']
    # полость кабины: корпус внутрь на 5 см; пол у оператора (спереди) 0,98, у лётчика 1,22
    for nm, y0, y1, zf in (('rear', 1.2, 2.5, 1.22), ('front', 2.4, 3.9, 0.98)):
        cav = hk.loft('cut_cav_' + nm, [ring(y, 0.05, w=4) for y in YF if y0 <= y <= y1], True, True, 'cock', 30.0)
        bool_t(cav, box('cut_cavbox_' + nm, (0, (y0 + y1) / 2, (zf + 2.8) / 2), (1.4, y1 - y0 + 0.4, 2.8 - zf), 0.0, 'cock'), 'INTERSECT')
        bool_t(f, cav)
    for nm, pts in PANELS.items():          # проёмы: рама 2 см с каждой стороны стекла референса
        bool_t(f, prism('cut_win_' + nm, pts, 0.02))
    gl = []
    for nm, pts in PANELS.items():          # стекло: слой обшивки 4-10 мм под наружной поверхностью, по контуру стекла референса (кромки под рамой)
        s = hk.loft(nm + '_gsrc', [ring(y, 0.004) for y in YF if 1.0 <= y <= 4.1], True, True, 'glass', 10.0)
        md = s.modifiers.new('S', 'SOLIDIFY'); md.thickness = 0.006; md.offset = -1.0; md.use_even_offset = True
        bpy.context.view_layer.objects.active = s
        for o in bpy.context.view_layer.objects: o.select_set(o == s)
        bpy.ops.object.modifier_apply(modifier=md.name)
        gl.append(bool_t(s, prism('cut_g_' + nm, pts, 0.008, mat='glass'), 'INTERSECT'))
    g = join(gl, 'canopy_glass'); hk.finish(g, 10.0); keep(g)
    # окантовка проёмов: рамка по контуру стекла на обшивке, закрывает кромку стекла и срез обшивки
    def onskin(p, off):
        y = min(4.1, max(1.0, round(p[1], 1))); R = ring(y); cz = sum(q[2] for q in R) / len(R)
        a = math.atan2(p[2] - cz, p[0])
        b = min(R, key=lambda q: abs(math.atan2(math.sin(math.atan2(q[2] - cz, q[0]) - a), math.cos(math.atan2(q[2] - cz, q[0]) - a))))
        d = math.hypot(b[0], b[2] - cz) + off
        return (math.cos(a) * d, p[1], cz + math.sin(a) * d)
    edge = []
    for nm, pts in PANELS.items():
        ins, _ = inset_loop(pts, 0.012); po = [tuple(V(q) * 2 - i) for q, i in zip(pts, ins)]     # ось рамки на 1,2 см наружу от контура стекла
        lp = [onskin(q, 0.006) for q in po]; lp = lp + lp[:2]
        edge.append(tube('cf_edge_' + nm, lp, 0.032, 6, 'metal', 40.0, False))
    # рама снаружи: продольные полозья крыши, петли, ручки, стеклоочиститель, приёмники
    fr = []
    for sg in (1, -1):
        rail = [(sg * 0.205, y, z + 0.012) for _, y, z in GL['top'][2:13]]
        fr.append(tube(f'cf_rail_{sg}', rail, 0.016, 6, 'metal', 45.0))
        for y in (1.55, 2.35, 3.05, 3.55):
            zt = max(z for x, yy, z in ring(y) if abs(x) < 0.25) + 0.01
            fr.append(box(f'cf_hinge_{y}_{sg}', (sg * 0.215, y, zt), (0.05, 0.09, 0.03), 0.008, 'metal'))
        fr.append(box(f'cf_handle_r_{sg}', (sg * (side_x(2.2, 1.80) + 0.015), 2.2, 1.80), (0.03, 0.16, 0.03), 0.008, 'metal'))
        fr.append(box(f'cf_handle_f_{sg}', (sg * (side_x(3.3, 1.50) + 0.015), 3.3, 1.50), (0.03, 0.16, 0.03), 0.008, 'metal'))
        fr.append(cyl(f'pitot_{sg}', (sg * 0.16, 4.10, 1.62), (sg * 0.16, 4.55, 1.62), 0.012, 8, mat='metal'))
    fr.append(box('wiper', (0.06, 3.80, 1.93), (0.02, 0.30, 0.02), 0.004, 'dark', rot=rotx(-42)))
    fr.append(box('roof_vent', (0, 1.50, top_z(1.5) + 0.02), (0.20, 0.30, 0.05), 0.02, 'skin_d'))
    fr.append(cyl('roof_ant', (0, 1.30, top_z(1.3)), (0, 1.12, top_z(1.3) + 0.24), 0.012, 6, r1=0.006, mat='dark'))
    keep(join(fr + edge, 'canopy_frame'))
    # кабины: кресла, доски, ручки, прицел TSU, экипаж
    ck = []
    for y, z in ((1.62, 1.30), (2.86, 1.06)):     # лётчик сзади выше, оператор спереди ниже
        ck.append(box(f'seat_pan_{y}', (0, y, z), (0.46, 0.46, 0.10), 0.03, 'cock'))
        ck.append(box(f'seat_base_{y}', (0, y - 0.02, z - 0.10), (0.40, 0.40, 0.16), 0.02, 'cock'))
        ck.append(box(f'seat_back_{y}', (0, y - 0.27, z + 0.40), (0.46, 0.10, 0.78), 0.03, 'cock', rot=rotx(-12)))
        ck.append(box(f'seat_head_{y}', (0, y - 0.35, z + 0.86), (0.30, 0.12, 0.22), 0.03, 'cock'))
        ck.append(box(f'belts_{y}', (0, y - 0.20, z + 0.42), (0.28, 0.02, 0.60), 0.005, 'skin_d', rot=rotx(-12)))
        for sg in (1, -1):
            ck.append(box(f'console_{sg}_{y}', (sg * 0.33, y + 0.1, z + 0.14), (0.12, 0.7, 0.22), 0.02, 'cock'))
            ck.append(box(f'console_top_{sg}_{y}', (sg * 0.33, y + 0.1, z + 0.255), (0.10, 0.6, 0.01), 0.0, 'sensor'))
        ck.append(cyl(f'cyclic_{y}', (0.12, y + 0.30, z + 0.05), (0.12, y + 0.34, z + 0.40), 0.018, 8, mat='dark'))
        ck.append(cyl(f'collective_{y}', (-0.30, y - 0.05, z + 0.18), (-0.30, y + 0.30, z + 0.32), 0.018, 8, mat='dark'))
        for sg in (1, -1):
            ck.append(box(f'pedal_{sg}_{y}', (sg * 0.13, y + 0.70, z - 0.04), (0.07, 0.04, 0.16), 0.01, 'dark', rot=rotx(20)))
    ck.append(box('panel_rear', (0, 2.34, 1.98), (0.62, 0.10, 0.34), 0.02, 'cock', rot=rotx(20)))
    for sg in (1, -1):
        ck.append(box(f'mfd_rear_{sg}', (sg * 0.15, 2.28, 1.99), (0.20, 0.012, 0.18), 0.0, 'sensor', rot=rotx(20)))
    ck.append(box('glare_rear', (0, 2.40, 2.16), (0.62, 0.22, 0.04), 0.01, 'cock'))
    ck.append(box('panel_front', (0, 3.58, 1.52), (0.56, 0.12, 0.32), 0.02, 'cock', rot=rotx(22)))
    ck.append(box('tsu_sight', (0, 3.36, 1.66), (0.24, 0.36, 0.28), 0.03, 'cock'))          # прицел TSU у оператора
    ck.append(box('tsu_eyes', (0, 3.17, 1.72), (0.16, 0.04, 0.08), 0.01, 'sensor'))
    ck.append(box('tsu_grips', (0, 3.22, 1.56), (0.44, 0.06, 0.05), 0.02, 'dark'))
    ck.append(box('bulkhead', (0, 2.50, 1.30), (0.80, 0.05, 0.60), 0.0, 'cock'))
    ck.append(pilot('crew_rear', (0, 1.62, 1.35), hands=[(0.12, 1.94, 1.70), (-0.30, 1.92, 1.62)]))
    ck.append(pilot('crew_front', (0, 2.86, 1.11), hands=[(0.16, 3.20, 1.56), (-0.16, 3.20, 1.56)]))
    keep(join(ck, 'cockpit'))


# ---------------- надстройка: обтекатель редуктора, мачта, ИК-станция, антенны ----------------
def topdeck():
    o = []
    i0 = YI[0.0]; zt = SZ[i0][0]                     # верх обтекателя на оси (луч 0)
    o.append(revolve('mast_well', [(0, 0.27), (0.02, 0.25), (0.03, 0.0)], (0, 0.05, zt - 0.02), (0, 0, 1), 28, 'dark', 40.0, False, False))   # проём вокруг мачты
    o.append(revolve('mast_base', [(-0.12, 0.17), (0.04, 0.15), (0.10, 0.11)], (0, 0.05, zt - 0.02), (0, 0, 1), 24, 'metal', 40.0, False, False))
    o.append(revolve('mast_lip', [(0, 0.29), (0.025, 0.29), (0.03, 0.26)], (0, 0.05, zt - 0.03), (0, 0, 1), 28, 'skin_d', 40.0, False, False))
    y = -1.25; zj = top_z(y)
    o.append(cyl('ir_jam_base', (0, y, zj - 0.03), (0, y, zj + 0.06), 0.12, 18, mat='skin'))
    o.append(revolve('ir_jammer', [(0, 0.11), (0.05, 0.12), (0.18, 0.12), (0.22, 0.08), (0.24, 0.0)], (0, y, zj + 0.05), (0, 0, 1), 18, 'sensor', 35.0, True, False))   # ИК-станция («дискотека»)
    o.append(revolve('beacon', [(0, 0.045), (0.045, 0.045), (0.07, 0.0)], (0, -0.55, top_z(-0.6) - 0.01), (0, 0, 1), 12, 'light', 40.0, True, False))
    for sg in (1, -1):        # маслорадиаторы/жалюзи на верху гондол
        for k in range(5):
            yy = -1.45 - 0.13 * k; xx = 0.62; zz = max(z for x, _, z in ring(round(yy, 1)) if abs(x - xx) < 0.06) + 0.004
            o.append(box(f'nac_louver_{sg}_{k}', (sg * xx, yy, zz), (0.30, 0.035, 0.018), 0.005, 'dark'))
        o.append(box(f'cool_scoop_{sg}', (sg * 0.30, 0.75, top_z(0.8) - 0.04), (0.16, 0.30, 0.10), 0.03, 'skin'))
    o.append(box('ant_top', (0, -2.4, top_z(-2.4) + 0.05), (0.02, 0.16, 0.12), 0.006, 'skin_d'))
    o.append(cyl('ant_whip', (0, -4.4, top_z(-4.4) - 0.01), (0, -4.8, top_z(-4.4) + 0.55), 0.007, 6, r1=0.004, mat='dark'))
    for y in (-0.4, 0.9):          # поручни/скобы на обтекателе
        o.append(box(f'grab_{y}', (0.18, y, top_z(y) + 0.015), (0.02, 0.18, 0.03), 0.006, 'metal'))
    keep(join(o, 'topdeck'))


# ---------------- гондолы двигателей (в корпусе): решётки воздухозаборников, выхлопные сопла, замки ----------------
def nacelles():
    out = []
    # воздухозаборник: скруглённая рамка с сеткой, смотрит наружу-вперёд (по виду сверху референса y 0,21..0,81, z 1,83..2,49)
    c = V((0.655, 0.52, 2.16)); n = V((0.906, 0.423, 0.0)).normalized(); u = V((-n.y, n.x, 0)); w = V((0, 0, 1))
    def rr(a, b, r, k=6):
        pts = []
        for cx, cz, a0 in ((a - r, b - r, 0), (-(a - r), b - r, 90), (-(a - r), -(b - r), 180), (a - r, -(b - r), 270)):
            for i in range(k + 1):
                t = math.radians(a0 + 90 * i / k); pts.append((cx + r * math.cos(t), cz + r * math.sin(t)))
        return pts
    def ring3(pts, off, sc=1.0): return [tuple(c + n * off + u * (x * sc) + w * (z * sc)) for x, z in pts]
    R0 = rr(0.33, 0.33, 0.10)
    out.append(hk.loft('intake_frame_r', [ring3(R0, -0.06, 1.02), ring3(R0, 0.03, 1.02), ring3(R0, 0.045, 0.97), ring3(R0, 0.03, 0.90), ring3(R0, -0.01, 0.90)], False, False, 'metal', 40.0))
    out.append(hk.loft('intake_screen_r', [ring3(R0, 0.0, 0.90), ring3(R0, -0.005, 0.0)], False, True, 'dark', 40.0))
    for k in range(-6, 7):             # сетка (проволочная решётка) - прутки
        out.append(box(f'scr_v_{k}', c + n * 0.006 + u * (0.045 * k), (0.008, 0.008, 0.56), 0.0, 'metal', rot=Matrix((u, n, w)).transposed()))
        out.append(box(f'scr_h_{k}', c + n * 0.006 + w * (0.045 * k), (0.56, 0.008, 0.008), 0.0, 'metal', rot=Matrix((u, n, w)).transposed()))
    out.append(box('scr_div', c + n * 0.012 + u * 0.05, (0.025, 0.02, 0.58), 0.005, 'metal', rot=Matrix((u, n, w)).transposed()))
    # выхлопное сопло: овальная труба назад и чуть наружу, внутри тёмное
    e0 = V((0.64, -2.84, 1.98)); d = V((0.12, -1.0, 0.06)).normalized(); su = V((1, 0.12, 0)).normalized(); sw = d.cross(su).normalized()
    def oval(r1, r2, k=24): return [(r1 * math.cos(2 * math.pi * i / k), r2 * math.sin(2 * math.pi * i / k)) for i in range(k)]
    def o3(p0, pts): return [tuple(p0 + su * x + sw * z) for x, z in pts]
    L = 0.40
    out.append(hk.loft('exh_r', [o3(e0, oval(0.19, 0.38)), o3(e0 + d * (L - 0.03), oval(0.17, 0.36)), o3(e0 + d * L, oval(0.16, 0.35)),
                                 o3(e0 + d * (L - 0.005), oval(0.14, 0.33)), o3(e0 + d * 0.05, oval(0.14, 0.33))], False, True, 'skin_d', 40.0))
    out.append(hk.loft('exh_lip_r', [o3(e0 + d * (L - 0.06), oval(0.180, 0.370)), o3(e0 + d * (L - 0.04), oval(0.186, 0.376)), o3(e0 + d * (L - 0.02), oval(0.180, 0.370))], False, False, 'metal', 40.0))
    out.append(hk.loft('exh_in_r', [o3(e0 + d * (L - 0.01), oval(0.138, 0.328)), o3(e0 + d * 0.10, oval(0.13, 0.32))], False, True, 'dark', 50.0))
    out.append(revolve('exh_cone_r', [(0.0, 0.10), (0.12, 0.08), (0.22, 0.0)], tuple(e0 + d * 0.10), tuple(d), 16, 'dark', 50.0, True, False))
    for k in range(3):
        out.append(box(f'exh_strap_{k}', e0 + d * (0.12 + 0.09 * k) + su * 0.19, (0.012, 0.03, 0.55), 0.004, 'metal', rot=Matrix((su, d, sw)).transposed()))
    # замки и петли капотов, лючки
    for y in (-0.6, -1.3, -2.0):
        z = 2.30; x = side_x(y, z) + 0.004
        out.append(box(f'nac_latch_{y}', (x, y, z), (0.012, 0.10, 0.03), 0.004, 'metal'))
        out.append(box(f'nac_latch_lo_{y}', (side_x(y, 1.78) + 0.004, y, 1.78), (0.012, 0.10, 0.03), 0.004, 'metal'))
    out.append(box('nac_hinge_line', (side_x(-1.3, 2.05) + 0.003, -1.3, 2.05), (0.008, 1.5, 0.012), 0.002, 'skin_d'))
    out.append(box('fire_handle', (side_x(-0.9, 2.12) + 0.008, -0.9, 2.12), (0.02, 0.12, 0.06), 0.006, 'skin_d'))
    r = join(out, 'nacelle_r'); keep(r); keep(mirror_x(r, 'nacelle_l'))


def wings():
    o = []
    x0 = side_x(0.15, 1.46) - 0.04
    secs = [((x0, 0.75, 1.46), (0, -1, 0), (0, 0, 1), 1.20, 0.15), ((1.0, 0.70, 1.44), (0, -1, 0), (0, 0, 1), 1.10, 0.14), ((1.42, 0.66, 1.42), (0, -1, 0), (0, 0, 1), 1.02, 0.13)]
    o.append(wing('wing_r', secs, 14, 'skin', 30.0))
    # законцовка: обтекатель-«лыжа» пусковой (скруглённый торец как у референса) и навигационный огонь
    o.append(hk.loft('wingtip_r', [[(1.42 + dx, y, 1.42 + dz) for dx, dz in [(0.0, 0.08), (0.10, 0.08), (0.14, 0.04), (0.14, -0.06), (0.10, -0.10), (0.0, -0.10)]] for y in (0.70, 0.66, -0.30, -0.34)],
                       True, True, 'skin', 35.0, closed=True))
    o.append(revolve('wt_nose_r', [(0.0, 0.08), (0.06, 0.07), (0.10, 0.0)], (1.49, 0.70, 1.41), (0, 1, 0), 12, 'skin', 40.0, False, False))
    o.append(cyl('tip_rail_r', (1.56, 0.62, 1.30), (1.56, -0.26, 1.30), 0.04, 12, mat='skin_d'))
    o.append(revolve('navlight_r', [(0, 0.0), (0.03, 0.03), (0.06, 0.0)], (1.565, 0.71, 1.42), (0, 1, 0), 10, 'light', 50.0, False, False))
    st = {}
    for k, x in enumerate((0.75, 1.20)):
        o.append(wing(f'pylon_r{k}', [((x, 0.60, 1.38), (0, -1, 0), (-1, 0, 0), 0.82, 0.12), ((x, 0.56, 1.20), (0, -1, 0), (-1, 0, 0), 0.74, 0.15)], 10, 'skin', 30.0))
        o.append(box(f'pylon_rack_r{k}', (x, 0.20, 1.16), (0.10, 0.62, 0.06), 0.01, 'metal'))
        for yy in (0.40, 0.0):
            o.append(box(f'pylon_lug_r{k}_{yy}', (x, yy, 1.12), (0.03, 0.05, 0.05), 0.006, 'metal'))
            for s in (1, -1):
                o.append(box(f'pylon_sway_r{k}_{yy}_{s}', (x + s * 0.06, yy, 1.11), (0.02, 0.03, 0.07), 0.004, 'metal', rot=roty(s * 25)))
        o.append(box(f'pylon_conn_r{k}', (x + 0.04, 0.45, 1.22), (0.03, 0.08, 0.05), 0.008, 'dark'))
        st[k] = V((x, 0.20, 1.13))
    o.append(box('wing_fairing_r', (x0 + 0.05, 0.18, 1.46), (0.16, 1.28, 0.26), 0.07, 'skin'))     # зализ корня
    w = join(o, 'wing_r'); keep(w); keep(mirror_x(w, 'wing_l'))
    for sd, sg in (('r', 1), ('l', -1)):
        rg = [(sg * x0, 0.75 - 1.20 * t, 1.46 + 0.08 * math.sin(math.pi * t) * (1 if k == 0 else -1)) for k in (0, 1) for t in ([i / 6 for i in range(7)] if k == 0 else [1 - i / 6 for i in range(1, 6)])]
        keep(scar(f'scar_wing_{sd}', rg, V((sg * x0, 0.15, 1.46)), V((sg, 0, 0)), 0.006, seed=5 + sg))
    return st


def nose():
    o = []
    # головка прицела TSU на носу: окно вперёд (широкое) и окно лазера, козырёк-створка справа
    yn = YF[-1] + 0.02; i = YI[YF[-1]]; zc = (min(SZ[i]) + max(SZ[i])) / 2
    o.append(box('tsu_frame', (0.0, yn + 0.015, zc), (0.27, 0.03, 0.30), 0.03, 'skin_d'))
    o.append(box('tsu_win', (-0.05, yn + 0.032, zc + 0.03), (0.13, 0.012, 0.17), 0.01, 'sensor'))
    o.append(box('tsu_win2', (0.075, yn + 0.032, zc - 0.01), (0.07, 0.012, 0.10), 0.008, 'sensor'))
    o.append(box('tsu_hood', (0.0, yn + 0.04, zc + 0.155), (0.29, 0.06, 0.025), 0.008, 'skin_d'))
    o.append(revolve('tsu_vent', [(0, 0.05), (0.01, 0.05), (0.015, 0.0)], (side_x(4.3, 1.45) - 0.002, 4.3, 1.45), (1, 0, 0), 14, 'dark', 40.0, False, False))
    for s in (1, -1):
        o.append(box(f'nose_lamp_{s}', (s * (side_x(4.0, 1.15) - 0.01), 4.0, 1.15), (0.03, 0.06, 0.05), 0.015, 'light'))
        o.append(revolve(f'nose_rwr_{s}', [(0, 0.045), (0.03, 0.04), (0.05, 0.0)], (s * (side_x(3.95, 1.70) - 0.01), 3.95, 1.70), (s * 0.6, 0.8, 0), 12, 'skin_d', 40.0, True, False))
        # замки патронного отсека (створки - швами краски) и ступени
        yb = 2.0; o.append(box(f'ammo_latch_{s}', (s * (side_x(yb, 1.18) + 0.004), yb + 0.3, 1.18), (0.012, 0.08, 0.025), 0.004, 'metal'))
        o.append(box(f'step_{s}', (s * (side_x(2.0, 0.72) + 0.03), 2.0, 0.72), (0.06, 0.18, 0.025), 0.008, 'metal'))
        o.append(box(f'step2_{s}', (s * (side_x(1.2, 1.05) + 0.02), 1.2, 1.05), (0.04, 0.14, 0.02), 0.006, 'metal'))
    keep(join(o, 'nose_det'))


def gun():
    """M197 (три ствола 20 мм): турель под носом - gun_az (курс, ось Z), gun_el (качание, ось X); походное - стволы вперёд"""
    az = V((0, 3.62, 0.80))
    a = [revolve('turret_body', [(-0.28, 0.0), (-0.28, 0.20), (-0.20, 0.27), (-0.02, 0.29), (0.0, 0.0)], az + V((0, 0, -0.02)), (0, 0, 1), 32, 'skin', 40.0, False, True)]
    a.append(revolve('turret_ring', [(0, 0.30), (0.03, 0.30)], az + V((0, 0, -0.035)), (0, 0, 1), 32, 'skin_d', 40.0, False, False))
    for s in (1, -1):
        a.append(box(f'gun_yoke_{s}', az + V((s * 0.16, 0.12, -0.30)), (0.05, 0.26, 0.16), 0.015, 'skin'))
    a.append(box('gun_fairing', az + V((0, -0.10, -0.30)), (0.30, 0.22, 0.14), 0.04, 'skin'))
    ga = join(a, 'gun_az'); set_origin(ga, az); keep(ga)
    el = V((0, 3.74, 0.50))
    e = [cyl('gun_trunnion', el + V((-0.15, 0, 0)), el + V((0.15, 0, 0)), 0.03, 12, mat='metal')]
    e.append(box('gun_housing', el + V((0, 0.12, 0.0)), (0.22, 0.46, 0.17), 0.03, 'dark'))
    e.append(box('gun_drive', el + V((0.09, -0.05, 0.05)), (0.07, 0.14, 0.09), 0.015, 'dark'))
    for k in range(3):
        a3 = math.radians(90 + 120 * k); off = V((0.045 * math.cos(a3), 0, 0.045 * math.sin(a3)))
        e.append(cyl(f'gun_barrel{k}', el + off + V((0, 0.30, 0)), el + off + V((0, 1.50, 0)), 0.020, 10, mat='dark'))
    for y in (0.62, 1.05, 1.42):
        e.append(cyl(f'gun_clamp_{y}', el + V((0, y, 0)), el + V((0, y + 0.05, 0)), 0.075, 14, mat='dark'))
    e.append(revolve('gun_muzzle', [(0, 0.08), (0.04, 0.08), (0.05, 0.06)], el + V((0, 1.50, 0)), (0, 1, 0), 14, 'dark', 40.0, False, False))
    ge = join(e, 'gun_el'); set_origin(ge, el); ge.parent = ga; ge.matrix_parent_inverse = ga.matrix_world.inverted(); keep(ge)
    PARTS['gun_az'] = dict(pivot=list(az), axis=[0, 0, 1], range=[-100, 100], note='турель M197: по курсу ±100° (дальше турель задевает борт)')
    PARTS['gun_el'] = dict(pivot=list(el), axis=[1, 0, 0], range=[-50, 18], parent='gun_az', note='M197: качание, минус - стволы вниз')
    keep(tube('ammo_chute', [(0.10, 3.40, 0.72), (0.18, 3.14, 0.64), (0.22, 2.84, 0.62)], 0.045, 8, 'dark'))


def skids():
    o = []
    for s in (1, -1):
        o.append(tube(f'skid_{s}', [(s * 1.0, 2.98, 0.40), (s * 1.0, 2.82, 0.20), (s * 1.0, 2.62, 0.09), (s * 1.0, 2.3, 0.075), (s * 1.0, -0.90, 0.075)], 0.045, 12, 'skin_d', 50.0))
        o.append(revolve(f'skid_cap_{s}', [(0, 0.045), (0.02, 0.03), (0.035, 0.0)], (s * 1.0, -0.90, 0.075), (0, -1, 0), 12, 'skin_d', 50.0, False, False))
        o.append(box(f'skid_shoe_{s}', (s * 1.0, 1.0, 0.035), (0.05, 1.6, 0.012), 0.004, 'metal'))
        o.append(box(f'skid_step_{s}', (s * 1.0, 1.73, 0.12), (0.10, 0.14, 0.02), 0.005, 'metal'))
    for y in (1.73, -0.43):
        zb = min(z for x, _, z in ring(round(y, 1)) if abs(x) < 0.4)
        pts = [(-1.0, y, 0.075), (-0.95, y, 0.28), (-0.80, y, zb - 0.06), (-0.40, y, zb - 0.02), (0.40, y, zb - 0.02), (0.80, y, zb - 0.06), (0.95, y, 0.28), (1.0, y, 0.075)]
        o.append(tube(f'cross_{y}', pts, 0.05, 12, 'skin_d', 50.0))
        for s in (1, -1):
            o.append(box(f'cross_clamp_{y}_{s}', (s * 0.40, y, zb - 0.005), (0.10, 0.12, 0.05), 0.01, 'metal'))
    keep(join(o, 'skids'))


def tail():
    o = []
    secs = [((0, -7.00, 1.40), (0, -1, 0), (1, 0, 0), 1.45, 0.13), ((0, -7.43, 1.85), (0, -1, 0), (1, 0, 0), 1.30, 0.13), ((0, -7.73, 2.10), (0, -1, 0), (1, 0, 0), 1.20, 0.12),
            ((0, -8.04, 2.35), (0, -1, 0), (1, 0, 0), 0.99, 0.12), ((0, -8.36, 2.60), (0, -1, 0), (1, 0, 0), 0.66, 0.12), ((0, -8.48, 2.74), (0, -1, 0), (1, 0, 0), 0.50, 0.11)]
    o.append(wing('fin', secs, 14, 'skin', 30.0, camber=0.02))
    o.append(box('fin_cap', (0, -8.73, 2.76), (0.07, 0.50, 0.05), 0.02, 'skin'))
    o.append(OBJ.pop('boom'))
    for sg in (1, -1):
        x = side_x(-4.3, 1.12)
        o.append(box(f'cm_disp_{sg}', (sg * (x + 0.03), -4.25, 1.12), (0.06, 0.30, 0.18), 0.01, 'skin_d'))   # кассеты ловушек на балке
        for k in range(3):
            for j in range(2):
                o.append(cyl(f'cm_cell_{sg}_{k}_{j}', (sg * (x + 0.055), -4.35 + 0.1 * k, 1.07 + 0.09 * j), (sg * (x + 0.062), -4.35 + 0.1 * k, 1.07 + 0.09 * j), 0.03, 8, mat='dark'))
        FLARES['r' if sg > 0 else 'l'] = [sg * (x + 0.06), -4.25, 1.12]
        o.append(revolve(f'rwr_t_{sg}', [(0, 0.045), (0.03, 0.04), (0.05, 0.0)], (sg * 0.10, -8.80, 2.50), (sg * 0.6, -0.8, 0), 12, 'skin_d', 40.0, True, False))
    o.append(tube('tail_skid', [(0, -7.90, 1.10), (0, -8.10, 0.82), (0, -8.18, 0.70)], 0.025, 8, 'metal'))
    o.append(revolve('tgb_fair', [(0, 0.0), (0.08, 0.13), (0.24, 0.15), (0.38, 0.11), (0.44, 0.0)], (0.0, -8.75, 2.82), (1, 0, 0), 20, 'skin', 40.0, False, False))
    o.append(revolve('igb_fair', [(0, 0.0), (0.06, 0.12), (0.22, 0.13), (0.34, 0.0)], (0, -6.85, 1.78), (0, -1, 0.35), 18, 'skin', 40.0, False, False))
    o.append(box('fin_light', (0, -8.95, 2.70), (0.05, 0.10, 0.05), 0.01, 'light'))
    o.append(box('fin_tail_light', (0, -8.62, 1.70), (0.04, 0.06, 0.05), 0.01, 'light'))
    for s in (1, -1):
        o.append(wing(f'stab_{s}', [((0.10 * s, -5.24, 1.36), (0, -1, 0), (0, 0, 1), 0.76, 0.12), ((1.10 * s, -5.30, 1.38), (0, -1, 0), (0, 0, 1), 0.64, 0.11)], 12, 'skin', 30.0, camber=-0.02))
        o.append(box(f'stab_tip_{s}', (1.11 * s, -5.62, 1.38), (0.03, 0.62, 0.07), 0.015, 'skin'))
    keep(join(o, 'tail'))


def rotor():
    """несущий винт: качающаяся втулка (ось качания вдоль размаха), две лопасти; в игре rotor (против часовой сверху)"""
    o = []; h = HUB
    o.append(cyl('mast', h + V((0, 0, -0.85)), h + V((0, 0, 0.10)), 0.10, 20, mat='metal'))
    o.append(revolve('mast_nut', [(0, 0.12), (0.06, 0.12), (0.10, 0.08), (0.14, 0.0)], h + V((0, 0, 0.10)), (0, 0, 1), 16, 'metal', 40.0, False, False))
    sw = h + V((0, 0, -0.52))
    swo = join([revolve('swash_lo', [(-0.05, 0.10), (-0.05, 0.30), (0.0, 0.31), (0.0, 0.10)], sw, (0, 0, 1), 28, 'metal', 40.0, False, False),
                revolve('swash_hi', [(0.005, 0.10), (0.005, 0.28), (0.045, 0.27), (0.045, 0.10)], sw, (0, 0, 1), 28, 'metal', 40.0, False, False)], 'swash')
    set_origin(swo, sw); keep(swo)
    PARTS['swash'] = dict(pivot=list(sw), axis=[0, 0, 1], range=[-0.03, 0.03], slide=True, tilt_deg=8, note='автомат перекоса: ход ±3 см (общий шаг) и наклон до 8°')
    for k in range(3):        # тяги управления к неподвижному кольцу
        a = math.radians(90 + 120 * k); p = sw + V((0.26 * math.cos(a), 0.26 * math.sin(a), -0.03))
        o.append(cyl(f'servo_rod{k}', p, p + V((0, 0, -0.32)), 0.016, 8, mat='metal'))
    o.append(box('scissors', sw + V((0.13, 0, 0.18)), (0.03, 0.05, 0.30), 0.006, 'metal', rot=roty(20)))
    # втулка: две пластины ярма, шарнир качания с подушками, стопоры
    for dz in (0.055, -0.055):
        o.append(box(f'yoke_{dz}', h + V((0, 0, dz)), (0.24, 1.10, 0.035), 0.012, 'metal'))
    o.append(cyl('teeter_pin', h + V((-0.20, 0, 0.0)), h + V((0.20, 0, 0.0)), 0.035, 12, mat='metal'))
    for s in (1, -1):
        o.append(box(f'pillow_{s}', h + V((s * 0.15, 0, 0.0)), (0.07, 0.16, 0.16), 0.02, 'metal'))
        o.append(box(f'flap_stop_{s}', h + V((0, s * 0.20, -0.09)), (0.12, 0.05, 0.05), 0.01, 'dark'))
    blades = []
    for k, az in enumerate((0, 180)):
        a = math.radians(az); rd = V((-math.sin(a), math.cos(a), 0)); ld = V((-math.cos(a), -math.sin(a), 0))
        horn = h + rd * 0.62 + ld * 0.22 + V((0, 0, -0.03))
        o.append(cyl(f'plink{k}', horn, sw + rd * 0.26 + ld * 0.22 + V((0, 0, 0.05)), 0.018, 8, mat='metal'))
        o.append(cyl(f'drag_brace{k}', h + rd * 0.40 + ld * -0.12, h + rd * 0.90 + ld * -0.10, 0.022, 8, mat='metal'))
        g = [cyl(f'grip{k}', h + rd * 0.48, h + rd * 0.98, 0.09, 16, mat='metal'), box(f'horn{k}', horn, (0.06, 0.06, 0.05), 0.01, 'metal'),
             box(f'grip_plate{k}', h + rd * 1.02, (0.26, 0.16, 0.12), 0.02, 'metal', rot=rotz(az)),
             blade(f'blade{k}', h, az, 1.0, R_MAIN, 0.84, 0.095, 4.0, -6.0, droop=(0.30 if PARK else 0.0), nst=14, mat='blade', cone=(0.0 if PARK else 1.0))]
        for j in range(4):      # болты крепления лопасти
            g.append(cyl(f'grip_bolt{k}_{j}', h + rd * (0.95 + 0.06 * (j % 2)) + ld * (0.05 if j < 2 else -0.05) + V((0, 0, 0.06)), h + rd * (0.95 + 0.06 * (j % 2)) + ld * (0.05 if j < 2 else -0.05) + V((0, 0, 0.085)), 0.018, 6, mat='dark'))
        for i, t in enumerate((0.78, 0.86)):
            g.append(cyl(f'grip_band{k}_{i}', h + rd * t, h + rd * (t + 0.02), 0.096, 16, mat='metal'))
        bo = join(g, f'rotor_blade{k}'); set_origin(bo, h); keep(bo); blades.append(bo)
        PARTS[bo.name] = dict(pivot=list(h), axis=[1, 0, 0], range=[-6, 6], parent='rotor', pitch_axis=list(rd), pitch_range=[-6, 16],
                              note='лопасть качающейся втулки: качание вокруг оси X через втулку (обе лопасти вместе, противоположно), шаг вокруг своей оси; может отломиться (scar_blade)')
        q = h + rd * 1.15; rg = [q + ld * (0.42 * math.cos(t)) + V((0, 0, 0.05 * math.sin(t))) for t in [2 * math.pi * i / 12 for i in range(12)]]
        keep(scar(f'scar_blade{k}', rg, q, rd, 0.004, seed=k + 3)); blades.append(OBJ[f'scar_blade{k}'])
    r = join(o, 'rotor'); set_origin(r, h); keep(r)
    for c in blades: c.parent = r; c.matrix_parent_inverse = r.matrix_world.inverted()


def tail_rotor():
    o = []; h = TR_HUB
    o.append(revolve('tr_hub', [(-0.10, 0.0), (-0.10, 0.10), (0.05, 0.10), (0.10, 0.04), (0.12, 0.0)], h, (1, 0, 0), 18, 'metal', 40.0, False, False))
    o.append(cyl('tr_shaft', h + V((-0.40, 0, 0)), h, 0.055, 12, mat='metal'))
    o.append(box('tr_yoke', h + V((0.02, 0, 0)), (0.07, 0.52, 0.09), 0.02, 'metal'))        # коромысло вдоль лопастей
    o.append(cyl('tr_xshaft', h + V((0.10, 0, 0)), h + V((0.22, 0, 0)), 0.026, 10, mat='metal'))   # шток управления шагом
    o.append(box('tr_xhead', h + V((0.20, 0, 0)), (0.035, 0.05, 0.30), 0.01, 'metal'))           # крестовина
    for k, ang in enumerate((0, 180)):
        a = math.radians(ang); rd = V((0, math.cos(a), math.sin(a))); ld = V((0, -math.sin(a), math.cos(a)))
        o.append(cyl(f'tr_grip{k}', h + V((0.02, 0, 0)) + rd * 0.08, h + V((0.02, 0, 0)) + rd * 0.30, 0.048, 10, mat='metal'))
        o.append(box(f'tr_horn{k}', h + V((0.05, 0, 0)) + rd * 0.18 + ld * 0.085, (0.035, 0.05, 0.13), 0.008, 'metal'))   # рычаг поворота лопасти
        o.append(cyl(f'tr_link{k}', h + V((0.20, 0, 0)) + ld * 0.13, h + V((0.065, 0, 0)) + rd * 0.18 + ld * 0.13, 0.013, 6, mat='metal'))
        for j in (0.24, 0.29):
            o.append(cyl(f'tr_bolt{k}_{j}', h + V((-0.04, 0, 0)) + rd * j, h + V((0.08, 0, 0)) + rd * j, 0.012, 6, mat='metal'))
        o.append(box(f'tr_root{k}', h + V((0.02, 0, 0)) + rd * 0.28 - ld * 0.04, (0.06, 0.14, 0.20), 0.015, 'metal'))      # комель-накладка
        secs = []
        for i in range(6):
            t = i / 5; r = 0.24 + (R_TAIL - 0.24) * t
            secs.append((h + rd * r + ld * 0.07 + V((0.02, 0, 0)), -ld, V((1, 0, 0)), 0.29, 0.11))
        o.append(wing(f'tr_blade{k}', secs, 10, 'blade', 30.0))
    r = join(o, 'trotor'); set_origin(r, h); keep(r)


fuselage(); canopy_and_cockpit(); topdeck(); nacelles(); STATIONS = wings(); nose(); gun(); skids(); tail(); rotor(); tail_rotor()
SCALE = 1.0
FX.update(fx_eng_r=[0.70, -3.20, 2.00], fx_eng_l=[-0.70, -3.20, 2.00], fx_fuel=[0, -1.0, 1.05], fx_gear=[0, -0.3, 2.85])
empties(FX)
ZONES.update(body=dict(objects=['body'], note='фюзеляж с надстройкой, турель, нос'), tail=dict(objects=['tail', 'trotor'], break_at=[0, BREAK_Y, 1.3], scar='scar_tail', cut='cut_tail', note='хвостовая балка с килем, стабилизатором и рулевым винтом отрывается целиком у стыка за гондолами'),
             eng_r=dict(objects=['nacelle_r'], fx='fx_eng_r', note='гондола в корпусе: решётка воздухозаборника, сопло, капоты'), eng_l=dict(objects=['nacelle_l'], fx='fx_eng_l'),
             cockpit=dict(objects=['cockpit', 'canopy_frame', 'glass']),
             wing_r=dict(objects=['wing_r'], scar='scar_wing_r', note='крыло с пилонами 0, 1'), wing_l=dict(objects=['wing_l'], scar='scar_wing_l', note='крыло с пилонами 2, 3'),
             blades=dict(objects=['rotor_blade0', 'rotor_blade1'], scar='scar_blade<k>', note='лопасть может отломиться у комля (r 1,15 м)'), skids=dict(objects=['skids'], note='полозья: отдельный объект, могут сломаться при грубой посадке'))
if PARK:
    for nm in ('rotor', 'trotor'):
        o = bpy.data.objects.get(nm)
        if o: o.name = nm + '_static'
bpy.context.view_layer.update()
for o in sorted(OBJ.values(), key=lambda q: -hk.tris(q))[:14]: print(f'{o.name:22s} {hk.tris(o):7d} тр.')
hk.stats()
json.dump(dict(prefix='AH1', key='h_ah1', base='ah1', parts=PARTS, stations={str(k): list(v) for k, v in STATIONS.items()}, hub=list(HUB), tr_hub=list(TR_HUB),
               keep=['nacelle_r', 'nacelle_l', 'wing_r', 'wing_l', 'tail', 'cockpit', 'canopy_frame', 'skids'], scars=['scar_tail', 'cut_tail', 'scar_wing_r', 'scar_wing_l', 'scar_blade0', 'scar_blade1'],
               fx=FX, flares=FLARES, zones=ZONES, break_y=BREAK_Y,
               r_main=R_MAIN, r_tail=R_TAIL, scale=SCALE, park=PARK, spin=['rotor', 'trotor']),
          open(os.path.join(HERE, '_build_meta%s.json' % ('_park' if PARK else '')), 'w'), ensure_ascii=False, indent=1)
