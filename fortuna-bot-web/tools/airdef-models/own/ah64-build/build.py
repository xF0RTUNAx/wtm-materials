# AH-64D Apache Longbow - свой вертолёт игры, ключ h_ah64. РЕВИЗИЯ 3 (замечание Mark 2026-12-07: «слабая, не детализированная, местами неправильная»).
# Свои меши: форма по картинкам Mark (картинки/01-12) и замерам референсной модели (референс/boeing_ah-64d..., только сечения, силуэты
# и контуры стёкол: _ref3/sec3.json, _ref3/glass.json, ортопроекции; ни одной вершины, текстуры или UV из неё не взято).
# Ревизия 3: корпус - лофт по 72-лучевым сечениям референса (с кабиной заодно), фонарь врезан в корпус (полость кабины + проёмы по контурам
# стёкол, рама - сама обшивка между проёмами, стекло - тонкий слой обшивки по проёму: зазоров нет); TADS/PNVS, гондолы с «чёрной дырой»,
# крылья, пилоны, киль, стабилизатор, втулка - по ортопроекциям референса и фото.
# Оси: X вправо, Y нос, Z верх, Y=0 ось несущего винта, Z=0 земля. Строится в осях референса (_ref2/_ref3), в конце масштаб SCALE (база шасси 10,59 м).
# Запуск: blender -b --factory-startup --python build.py   (AH_PARK=1 - стояночная копия: винты остановлены, лопасти с провисом)
import sys, os, math, importlib, json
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
HUB = V((0, 0, 3.62)); R_MAIN = 7.315 / 1.031          # Ø 14,63 м после масштаба SCALE
TR_HUB = V((-0.40, -9.16, 2.88)); R_TAIL = 1.395 / 1.031   # по ортопроекции референса (rev 2 стоял на -8,72: ошибка)
REF3 = os.path.join(HERE, '_ref3')
SEC = {round(s['y'], 1): s for s in json.load(open(os.path.join(REF3, 'sec3.json')))['body']}
NA = 72


def keep(o, part=None):
    OBJ[o.name] = o
    return o


def bool_t(a, b, op='DIFFERENCE', keep_b=False):
    """булева операция EXACT с переносом материала резака (стенки полостей получают материал резака)"""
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
# сечения, где лучи прошли мимо отдельных кусков бокового стекла референса (провал внутрь): заменяются интерполяцией соседних целых
BAD = {0.9, 1.0, 1.1, 1.7, 1.8, 1.9, 2.1, 2.5, 2.6, 3.1}


def _ring0(y, dr, n=144):
    """n = 72 (лучи референса) или 144 (между лучами - середина радиуса: острые рёбра фонаря)"""
    s = SEC[round(y, 1)]; r = s['r']; m = n // NA
    rr = [r[k // m] + (r[(k // m + 1) % NA] - r[k // m]) * (k % m) / m for k in range(n)]
    return [V(((rr[k] - dr) * math.sin(2 * math.pi * k / n), y, s['cz'] + (rr[k] - dr) * math.cos(2 * math.pi * k / n))) for k in range(n)]


def raw_ring(y, dr=0.0, n=144):
    y = round(y, 1)
    if y not in BAD: return _ring0(y, dr, n)
    lo = y; hi = y
    while lo in BAD: lo = round(lo - 0.1, 1)
    while hi in BAD: hi = round(hi + 0.1, 1)
    t = (y - lo) / (hi - lo); a, b = _ring0(lo, dr, n), _ring0(hi, dr, n)
    return [V((a[k].x + (b[k].x - a[k].x) * t, y, a[k].z + (b[k].z - a[k].z) * t)) for k in range(n)]


def sec_ring(y, dr=0.0, n=144):
    """кольцо корпуса (72 луча от верха по часовой к +x), dr - внутрь; до y 2,8 сглажено по длине 1-2-1 (шум сечений)"""
    a = raw_ring(y, dr, n)
    if y <= 2.81 and round(y - 0.1, 1) in SEC and round(y + 0.1, 1) in SEC:
        b, c = raw_ring(y - 0.1, dr, n), raw_ring(y + 0.1, dr, n)
        a = [V((0.25 * b[k].x + 0.5 * a[k].x + 0.25 * c[k].x, y, 0.25 * b[k].z + 0.5 * a[k].z + 0.25 * c[k].z)) for k in range(n)]
    # фонарь гранёный: точки снаружи плоскости стекла (в её пределах по длине) - по лучу на плоскость
    # в зоне фонаря луч ставится точно на ближайшую плоскость стекла, если попадание внутри контура стекла с запасом 12 см (рамы)
    O = V((0, y, SEC[round(y, 1)]['cz']))
    pl = [g for g in GPL if g[5] <= y <= g[6]]
    if pl:
        for k in range(n):
            d = V((math.sin(2 * math.pi * k / n), 0, math.cos(2 * math.pi * k / n))); best = None
            for N, c, u, w, poly, y0, y1 in pl:
                den = N.dot(d)
                if den < 0.15: continue
                t = N.dot(c - N * dr - O) / den; q = O + d * t
                if t <= 0: continue
                qq = ((q - c).dot(u), (q - c).dot(w)); ds = 0.0 if _inside(qq, poly) else _pdist(qq, poly)
                wt = 1.0 if ds <= 0.07 else max(0.0, 1.0 - (ds - 0.07) / 0.08)
                if wt > 0: best = (t, wt) if best is None else (min(best[0], t), max(best[1], wt))
            if best is not None:
                t0 = (a[k] - O).dot(d); a[k] = O + d * (t0 + (best[0] - t0) * best[1])
    return [tuple(p) for p in a]


YS = [round(-9.0 + 0.2 * i, 1) for i in range(49)] + [round(0.7 + 0.1 * i, 1) for i in range(30)]   # в кабине шаг 0,1


def nose_rings(dr=0.0):
    """нос от 3,6 до торца 4,23 (под TADS): кольцо 3,6 сводится к коробу по ортопроекции (низ 1,10, верх 1,90, полуширина 0,45)"""
    base = sec_ring(3.6, dr); zs = [p[2] for p in base]; zb0, zt0 = min(zs), max(zs); w0 = max(p[0] for p in base)
    out = []
    for y, zb1, zt1, w1 in ((3.75, 1.02, 2.01, 0.60), (3.90, 1.04, 1.98, 0.57), (4.05, 1.07, 1.95, 0.52), (4.17, 1.09, 1.92, 0.47), (4.23, 1.12, 1.89, 0.43), (4.26, 1.17, 1.84, 0.36)):
        out.append([(x * w1 / w0, y, zb1 + (z - zb0) * (zt1 - zb1) / (zt0 - zb0)) for x, _, z in base])
    return out


def fuselage():
    R = {y: sec_ring(y) for y in YS if y >= BREAK_Y}
    Rb = {y: sec_ring(y, 0.0, NA) for y in YS if y <= BREAK_Y}           # балка - 72 луча (чётные точки совпадают с кольцом корпуса)
    b = Rb[-9.0]; cz = SEC[-9.0]['cz']
    tail_end = [[(x * k, y, cz + (z - cz) * k) for x, _, z in b] for y, k in ((-9.20, 0.45), (-9.12, 0.80))]
    front = [R[y] for y in YS if y >= BREAK_Y] + nose_rings()
    back = tail_end + [Rb[y] for y in YS if y <= BREAK_Y]
    core = keep(hk.loft('fuselage', front, True, True, 'skin', 30.0))
    keep(hk.loft('boom', back, True, True, 'skin', 30.0))
    sec = Rb[BREAK_Y]
    keep(scar('scar_tail', sec, V((0, BREAK_Y, 0)), V((0, 1, 0)), 0.012)); keep(scar('cut_tail', sec, V((0, BREAK_Y, 0)), V((0, -1, 0)), 0.012, seed=2))
    return core


# ---------------- фонарь: полость, проёмы, стекло ----------------
# контуры стёкол референса (_ref3/glass.json, правые = среднее правой и зеркала левой стороны)
PANELS = {
    'ws': [(-0.47, 3.20, 2.27), (0.47, 3.20, 2.27), (0.52, 3.43, 2.08), (-0.52, 3.43, 2.08)],                                    # козырёк оператора
    'gtop': [(-0.30, 2.11, 2.72), (0.30, 2.11, 2.72), (0.47, 3.14, 2.31), (-0.47, 3.14, 2.31)],                                 # крыша оператора (наклонная)
    'proof': [(-0.27, 1.20, 2.86), (0.27, 1.20, 2.86), (0.27, 1.60, 2.85), (0.27, 1.75, 2.82), (0.27, 1.87, 2.80), (0.27, 2.00, 2.76),
              (-0.27, 2.00, 2.76), (-0.27, 1.87, 2.80), (-0.27, 1.75, 2.82), (-0.27, 1.60, 2.85)],                                # крыша лётчика
    'gside_r': [(0.61, 2.11, 2.11), (0.575, 2.10, 2.275), (0.515, 2.10, 2.45), (0.415, 2.10, 2.64), (0.585, 3.14, 2.245), (0.63, 3.43, 2.025),
                (0.63, 3.43, 1.69), (0.64, 2.96, 1.75)],                                                                         # борт оператора (дверь справа)
    'pside_r': [(0.42, 1.86, 2.72), (0.41, 1.73, 2.75), (0.41, 1.59, 2.77), (0.41, 1.45, 2.78), (0.41, 1.21, 2.78), (0.41, 0.87, 2.78), (0.45, 0.87, 2.66),
                (0.625, 1.34, 1.97), (0.625, 1.99, 1.97), (0.60, 1.99, 2.27), (0.54, 1.99, 2.45), (0.43, 1.98, 2.68)],          # борт лётчика
}
for k in ('gside', 'pside'):
    PANELS[k + '_l'] = [(-x, y, z) for x, y, z in reversed(PANELS[k + '_r'])]
# угловые полосы рамы между крышей и бортом (у референса - узкие грани): только плоскости обшивки, без проёма
STRIPS = {'gc_r': [(0.30, 2.11, 2.72), (0.47, 3.14, 2.31), (0.585, 3.14, 2.245), (0.415, 2.10, 2.64)],
          'pc_r': [(0.27, 1.20, 2.86), (0.27, 2.00, 2.76), (0.43, 1.98, 2.68), (0.42, 1.86, 2.72), (0.41, 1.21, 2.78)],
          'wc_r': [(0.47, 3.20, 2.27), (0.52, 3.43, 2.08), (0.63, 3.43, 2.025), (0.585, 3.14, 2.245)]}
for k in list(STRIPS):
    STRIPS[k[:-1] + 'l'] = [(-x, y, z) for x, y, z in reversed(STRIPS[k])]


def _gpl():
    out = []
    for nm, pts in list(PANELS.items()) + list(STRIPS.items()):
        ex, N = inset_loop(pts, -0.15); c = sum((V(p) for p in pts), V()) / len(pts)
        if N.dot(c - V((0, c.y, 1.75))) < 0: N = -N
        u = (V(pts[1]) - V(pts[0])); u = (u - N * u.dot(N)).normalized(); w = N.cross(u)
        ys = [p.y for p in ex]; out.append((N, c, u, w, [((V(q) - c).dot(u), (V(q) - c).dot(w)) for q in pts], min(ys), max(ys)))
    return out


def inset_loop(pts, d):
    """сдвиг контура внутрь в его плоскости на d (нормаль Ньюэлла, углы по биссектрисе)"""
    P = [V(p) for p in pts]; n = len(P); N = V()
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]; N += V(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
    N.normalize(); m = []
    for i in range(n):
        e = P[(i + 1) % n] - P[i]; e = e - N * e.dot(N); e.normalize(); m.append(N.cross(e))
    out = []
    for i in range(n):
        a, b = m[i - 1], m[i]; o = (a + b) / max(0.3, 1 + a.dot(b)); out.append(P[i] + o * d)
    return out, N


def _planes():
    out = []
    for nm, pts in PANELS.items():
        ins, N = inset_loop(pts, -0.07)                 # контур на 7 см шире стекла: в нём обшивка ложится на плоскость стекла
        c = sum((V(p) for p in pts), V()) / len(pts)
        if N.dot(c - V((0, c.y, 1.75))) < 0: N = -N        # наружу
        u = (V(pts[1]) - V(pts[0])); u = (u - N * u.dot(N)).normalized(); w = N.cross(u)
        out.append((N, c, u, w, [((q - c).dot(u), (q - c).dot(w)) for q in ins]))
    return out


def _pdist(pt, poly):
    x, y = pt; best = 1e9; n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % n]; dx, dy = x2 - x1, y2 - y1; L = dx * dx + dy * dy
        t = 0.0 if L < 1e-12 else max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / L))
        best = min(best, math.hypot(x - x1 - t * dx, y - y1 - t * dy))
    return best


def _inside(pt, poly):
    x, y = pt; ins = False; n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1): ins = not ins
    return ins


def flatten(o, off=0.0):
    """обшивка у стёкол - на плоскость стекла (фонарь гранёный, как у настоящего), off - внутрь (полость, слой стекла)"""
    PL = _planes(); me = o.data; n = 0
    for v in me.vertices:
        p = o.matrix_world @ v.co
        if not (0.75 < p.y < 3.55 and p.z > 1.6): continue
        best = None
        for N, c, u, w, poly in PL:
            d = N.dot(p - (c - N * off))
            if abs(d) > 0.10: continue
            q = p - N * d
            if _inside(((q - c).dot(u), (q - c).dot(w)), poly) and (best is None or abs(d) < abs(best[0])): best = (d, N)
        if best: v.co = o.matrix_world.inverted() @ (p - best[1] * best[0]); n += 1
    me.update(); print('flatten', o.name, n, 'вершин')
    return o


GPL = _gpl()


def prism(name, pts, d, h=0.22, mat='cock'):
    """призма проёма: снаружи по контуру, внутрь сужается к центру стекла (откос), чтобы не подрезать рамы изнутри"""
    ins, N = inset_loop(pts, d); c = sum(ins, V()) / len(ins)
    if N.dot(c - V((0, c.y, 1.75))) < 0: N = -N
    return hk.loft(name, [[tuple(c + (p - c) * 0.55 - N * h) for p in ins], [tuple(p - N * 0.02) for p in ins], [tuple(p + N * h) for p in ins]], True, True, mat, 10.0)


def canopy_and_cockpit():
    f = OBJ['fuselage']
    # полость кабины: корпус внутрь на 5 см, пол на 1,30
    cav = hk.loft('cut_cav', [sec_ring(y, 0.05) for y in YS if 0.8 <= y <= 3.4], True, True, 'cock', 30.0)
    bool_t(cav, box('cut_cavbox', (0, 2.1, 2.45), (2.0, 3.4, 2.30), 0.0, 'cock'), 'INTERSECT')
    bool_t(f, cav)
    for nm, pts in PANELS.items():          # проёмы: рамка 5 см с каждой стороны стекла референса
        bool_t(f, prism('cut_win_' + nm, pts, 0.05))
    # стекло: слой обшивки 4-10 мм под наружной поверхностью, по контуру на 2 см шире проёма (кромки уходят под раму)
    gl = []
    for nm, pts in PANELS.items():
        s = hk.loft(nm + '_gsrc', [sec_ring(y, 0.004) for y in YS if 0.6 <= y <= 3.6], True, True, 'glass', 10.0)
        md = s.modifiers.new('S', 'SOLIDIFY'); md.thickness = 0.006; md.offset = -1.0; md.use_even_offset = True
        bpy.context.view_layer.objects.active = s
        for o in bpy.context.view_layer.objects: o.select_set(o == s)
        bpy.ops.object.modifier_apply(modifier=md.name)
        gl.append(bool_t(s, prism('cut_g_' + nm, pts, 0.025, mat='glass'), 'INTERSECT'))
    g = join(gl, 'canopy_glass'); hk.finish(g, 10.0); keep(g)
    # рама снаружи: петли двери, ручки, стеклоочиститель, провод-кусачки
    fr = []
    for sg in (1, -1):
        for y, z in ((2.16, 2.52), (2.16, 2.20)):
            fr.append(box(f'hinge_g_{y}_{z}_{sg}', (sg * (0.47 if z > 2.4 else 0.60), y, z), (0.05, 0.08, 0.05), 0.01, 'skin_d'))
        for y, z in ((0.93, 2.60), (0.93, 2.25)):
            fr.append(box(f'hinge_p_{y}_{z}_{sg}', (sg * (0.47 if z > 2.4 else 0.57), y, z), (0.05, 0.08, 0.05), 0.01, 'skin_d'))
        fr.append(box(f'handle_g_{sg}', (sg * 0.655, 3.05, 1.80), (0.03, 0.18, 0.03), 0.008, 'metal'))
        fr.append(box(f'handle_p_{sg}', (sg * 0.645, 1.75, 1.92), (0.03, 0.18, 0.03), 0.008, 'metal'))
        fr.append(box(f'rail_top_{sg}', (sg * 0.34, 1.60, 2.84), (0.03, 0.80, 0.025), 0.006, 'skin_d'))    # кромка крыши
    fr.append(box('wiper', (0.10, 3.33, 2.20), (0.02, 0.32, 0.02), 0.004, 'dark', rot=rotx(-40)))
    fr.append(box('wsps_top', (0, 2.05, 2.86), (0.05, 0.40, 0.12), 0.012, 'metal', rot=rotx(-28)))       # верхний провод-кусачка
    fr.append(box('wsps_top_base', (0, 2.05, 2.78), (0.12, 0.20, 0.06), 0.015, 'skin_d'))
    fr.append(box('wsps_low', (0, 3.98, 0.98), (0.05, 0.36, 0.09), 0.012, 'metal', rot=rotx(30)))        # нижний под носом
    for sg in (1, -1):
        fr.append(cyl(f'pitot_{sg}', (sg * 0.32, 4.05, 1.92), (sg * 0.32, 4.45, 1.92), 0.012, 8, mat='metal'))   # приёмники давления
        fr.append(revolve(f'rwr_f_{sg}', [(0, 0.06), (0.04, 0.055), (0.07, 0.0)], (sg * 0.50, 3.95, 1.86), (sg * 0.7, 0.7, 0.0), 12, 'skin_d', 40.0, True, False))
    keep(join(fr, 'canopy_frame'))
    # кабины: кресла, доски, ручки, экипаж (пол - срез полости на 1,30)
    ck = []
    for y, z in ((1.22, 1.58), (2.42, 1.40)):     # лётчик сзади выше, оператор спереди ниже
        ck.append(box(f'seat_pan_{y}', (0, y, z), (0.48, 0.48, 0.10), 0.03, 'cock'))
        ck.append(box(f'seat_base_{y}', (0, y - 0.02, (z + 1.30) / 2), (0.40, 0.40, z - 1.30), 0.02, 'cock'))
        ck.append(box(f'seat_back_{y}', (0, y - 0.28, z + 0.40), (0.48, 0.10, 0.78), 0.03, 'cock', rot=rotx(-12)))
        ck.append(box(f'seat_head_{y}', (0, y - 0.36, z + 0.86), (0.32, 0.12, 0.22), 0.03, 'cock'))
        ck.append(box(f'belts_{y}', (0, y - 0.21, z + 0.42), (0.30, 0.02, 0.60), 0.005, 'skin_d', rot=rotx(-12)))
        for sg in (1, -1):
            ck.append(box(f'console_{sg}_{y}', (sg * 0.42, y + 0.1, z + 0.12), (0.16, 0.8, 0.20), 0.02, 'cock'))
            ck.append(box(f'console_top_{sg}_{y}', (sg * 0.42, y + 0.1, z + 0.225), (0.14, 0.7, 0.012), 0.0, 'sensor'))
        ck.append(cyl(f'cyclic_{y}', (0, y + 0.32, z + 0.05), (0, y + 0.36, z + 0.42), 0.018, 8, mat='dark'))
        ck.append(cyl(f'collective_{y}', (-0.36, y - 0.05, z + 0.18), (-0.36, y + 0.32, z + 0.32), 0.018, 8, mat='dark'))
        for sg in (1, -1):
            ck.append(box(f'pedal_{sg}_{y}', (sg * 0.14, y + 0.72, z - 0.12), (0.08, 0.04, 0.18), 0.01, 'dark', rot=rotx(20)))
    ck.append(box('panel_rear', (0, 1.88, 2.05), (0.84, 0.12, 0.42), 0.02, 'cock', rot=rotx(20)))
    for sg in (1, -1):
        ck.append(box(f'mfd_rear_{sg}', (sg * 0.20, 1.81, 2.07), (0.24, 0.012, 0.22), 0.0, 'sensor', rot=rotx(20)))
        ck.append(box(f'mfd_front_{sg}', (sg * 0.20, 3.08, 1.70), (0.24, 0.012, 0.22), 0.0, 'sensor', rot=rotx(25)))
    ck.append(box('glare_rear', (0, 1.93, 2.28), (0.86, 0.26, 0.05), 0.01, 'cock'))
    ck.append(box('panel_front', (0, 3.14, 1.70), (0.80, 0.12, 0.40), 0.02, 'cock', rot=rotx(25)))
    ck.append(box('ort_hood', (0, 2.98, 1.98), (0.40, 0.36, 0.24), 0.04, 'cock'))                    # оптический ретранслятор TADS (ORT)
    ck.append(box('ort_grips', (0, 2.82, 1.92), (0.46, 0.08, 0.06), 0.02, 'dark'))
    ck.append(box('bulkhead', (0, 2.06, 1.70), (1.10, 0.06, 0.80), 0.0, 'cock'))                      # переборка между кабинами (низ)
    ck.append(pilot('crew_rear', (0, 1.22, 1.63), hands=[(0.0, 1.56, 1.74), (-0.34, 1.37, 1.76)]))
    ck.append(pilot('crew_front', (0, 2.42, 1.45), hands=[(0.16, 2.80, 1.92), (-0.16, 2.80, 1.92)]))
    keep(join(ck, 'cockpit'))
    keep(box('shield_glass', (0, 2.06, 2.38), (0.92, 0.02, 0.56), 0.0, 'glass'))                       # прозрачная броне-перегородка


# ---------------- обтекатели авионики (FAB) ----------------
def sponsons():
    rows = [(4.12, 0.74, 1.16, 1.40, 0.06), (4.03, 0.86, 1.05, 1.52, 0.10), (3.80, 0.90, 1.00, 1.57, 0.12), (3.20, 0.915, 0.97, 1.57, 0.12), (2.40, 0.915, 0.93, 1.60, 0.12),
            (1.20, 0.90, 0.84, 1.58, 0.12), (0.00, 0.87, 0.76, 1.58, 0.12), (-1.20, 0.86, 0.69, 1.52, 0.12), (-1.90, 0.82, 0.66, 1.40, 0.10), (-2.30, 0.66, 0.74, 1.18, 0.06)]
    ks = [(y, rrect((0.50 + xo) / 2, (zb + zt) / 2, xo - 0.50, zt - zb, r)) for y, xo, zb, zt, r in rows]
    o = [loft_xz('fab_r', ks, 'skin', step=0.2)]
    for y0, z0, h in ((3.05, 1.27, 0.40), (1.85, 1.22, 0.46), (0.65, 1.17, 0.50)):      # лючки авионики - тонкими плитами
        o.append(box(f'fab_door_{y0}', (0.912, y0 - 0.48, z0), (0.012, 0.92, h), 0.004, 'skin'))
    o.append(box('fab_step', (0.93, 1.55, 1.06), (0.08, 0.20, 0.03), 0.008, 'metal'))                   # подножки и поручень
    o.append(box('fab_step2', (0.93, 2.75, 1.10), (0.08, 0.20, 0.03), 0.008, 'metal'))
    o.append(tube('fab_grab', [(0.92, 2.25, 1.50), (0.95, 2.30, 1.50), (0.95, 2.60, 1.50), (0.92, 2.65, 1.50)], 0.012, 6, 'metal'))
    o.append(revolve('fab_rwr', [(0, 0.05), (0.03, 0.045), (0.05, 0.0)], (0.90, 3.96, 1.30), (0.6, 0.8, 0.0), 12, 'skin_d', 40.0, True, False))
    r = join(o, 'fab_r'); keep(r); keep(mirror_x(r, 'fab_l'))


# ---------------- гондолы двигателей ----------------
def nacelles():
    out = []
    ks = [(y, rrect(0.55 + w / 2, (zb + zt) / 2, w, zt - zb, rr)) for y, zb, zt, w, rr in
          ((-0.50, 1.75, 2.50, 1.04, 0.22), (-0.60, 1.72, 2.55, 1.11, 0.25), (-1.20, 1.72, 2.57, 1.11, 0.25), (-1.80, 1.71, 2.54, 1.11, 0.25), (-2.25, 1.70, 2.50, 1.08, 0.24), (-2.45, 1.71, 2.46, 1.02, 0.22))]
    out.append(loft_xz('nacelle_r', ks, 'skin', step=0.2))
    ic = V((1.16, -0.52, 2.21))
    out.append(revolve('intake_cowl_r', [(0.0, 0.31), (0.25, 0.305), (0.38, 0.29), (0.45, 0.27), (0.48, 0.245), (0.475, 0.215), (0.45, 0.20)], ic, (0, 1, 0), 24, 'skin', 40.0, False, False))
    out.append(revolve('intake_duct_r', [(0.45, 0.20), (0.02, 0.20)], ic, (0, 1, 0), 24, 'dark', 50.0, False, True))
    out.append(revolve('intake_hub_r', [(0.06, 0.13), (0.22, 0.11), (0.32, 0.06), (0.36, 0.0)], ic, (0, 1, 0), 18, 'metal', 50.0, True, False))
    for k in range(6):          # стойки направляющего аппарата
        a = math.radians(30 + 60 * k)
        out.append(box(f'intake_strut_r{k}', ic + V((0.16 * math.cos(a), 0.12, 0.16 * math.sin(a))), (0.015, 0.04, 0.09), 0.0, 'metal', rot=roty(-math.degrees(a))))
    out.append(revolve('intake_ring_r', [(0.0, 0.32), (0.05, 0.325), (0.10, 0.32)], ic + V((0, 0.0, 0)), (0, 1, 0), 24, 'skin_d', 40.0, False, False))
    # «чёрная дыра»: короб глушителя за гондолой, выход назад-наружу с горизонтальными лопатками
    eks = [(-2.40, rrect(1.10, 2.08, 1.00, 0.76, 0.20)), (-2.75, rrect(1.16, 2.06, 0.92, 0.68, 0.16)), (-3.02, rrect(1.20, 2.06, 0.82, 0.60, 0.10))]
    out.append(loft_xz('exhaust_r', eks, 'skin', step=0.15))
    eo = V((1.50, -2.92, 2.06)); er = rotz(-28)
    out.append(box('exh_pit_r', eo + er @ V((-0.03, 0, 0)), (0.10, 0.36, 0.48), 0.0, 'dark', rot=er))
    out.append(box('exh_frame_r', eo + er @ V((0.0, 0, 0)), (0.04, 0.42, 0.54), 0.02, 'skin_d', rot=er))
    out[-1] = bool_t(out[-1], box('cut_exh', eo + er @ V((0.0, 0, 0)), (0.2, 0.36, 0.48), 0.0, 'dark', rot=er))
    for k in range(4):
        out.append(box(f'exh_slat_r{k}', eo + er @ V((0.0, 0.0, -0.18 + 0.12 * k)), (0.06, 0.36, 0.02), 0.004, 'metal', rot=er @ roty(-18)))
    # капоты: продольные замки, решётки охлаждения, петли, антенна-«рукоять», штырь
    for k in range(6):
        out.append(box(f'nac_grille_r{k}', (1.10, -1.70 - 0.09 * k, 2.585), (0.46, 0.035, 0.02), 0.005, 'dark'))
    for z in (1.86, 2.40):
        out.append(box(f'nac_latch_r{z}', (1.665, -1.45, z), (0.02, 1.50, 0.03), 0.006, 'skin_d'))
    for y in (-0.80, -1.45, -2.10):
        out.append(box(f'nac_hinge_r{y}', (1.10, y, 2.585), (0.06, 0.06, 0.02), 0.008, 'metal'))
    out.append(tube('nac_ant_r', [(1.50, -1.00, 2.52), (1.52, -1.00, 2.74), (1.62, -1.00, 2.78), (2.22, -1.00, 2.78)], 0.022, 8, 'skin_d'))
    out.append(revolve('nac_ant_pod_r', [(0, 0.0), (0.03, 0.04), (0.12, 0.04), (0.15, 0.0)], (2.20, -1.00, 2.78), (1, 0, 0), 12, 'skin_d', 40.0, False, False))
    out.append(cyl('nac_whip_r', (1.16, -1.30, 2.57), (1.16, -1.36, 2.82), 0.007, 6, r1=0.004, mat='dark'))
    out.append(box('nac_light_r', (1.67, -0.70, 2.12), (0.03, 0.06, 0.05), 0.01, 'light'))
    r = join(out, 'nacelle_r'); keep(r); keep(mirror_x(r, 'nacelle_l'))


def topdeck():
    """мачта у корпуса, ИК-станция помех за мачтой, антенны, маяк (обтекатель редуктора - часть корпуса по сечениям)"""
    o = []
    o.append(revolve('mast_base', [(0, 0.34), (0.10, 0.33), (0.16, 0.26), (0.24, 0.20)], (0, 0, 2.96), (0, 0, 1), 28, 'metal', 40.0, False, False))
    o.append(revolve('mast_sleeve', [(0, 0.20), (0.10, 0.19), (0.16, 0.16)], (0, 0, 3.20), (0, 0, 1), 24, 'metal', 40.0, False, False))
    o.append(cyl('ir_jammer_base', (0, -1.55, 2.72), (0, -1.55, 2.92), 0.17, 20, mat='skin'))
    o.append(revolve('ir_jammer', [(0, 0.15), (0.05, 0.16), (0.24, 0.16), (0.30, 0.12), (0.33, 0.0)], (0, -1.55, 2.90), (0, 0, 1), 20, 'sensor', 35.0, True, False))
    o.append(box('ant_top1', (0, -2.6, 2.36), (0.02, 0.20, 0.14), 0.006, 'skin_d'))
    for sg in (1, -1):
        o.append(box(f'deck_grille_{sg}', (sg * 0.42, -0.95, 2.80), (0.20, 0.50, 0.02), 0.004, 'dark'))
    o.append(revolve('beacon', [(0, 0.05), (0.06, 0.05), (0.10, 0.0)], (0, -3.3, 1.88), (0, 0, 1), 12, 'light', 40.0, True, False))
    keep(join(o, 'topdeck'))


# ---------------- крылья и пилоны ----------------
def wings():
    o = []
    secs = [((0.58, 0.16, 1.56), (0, -1, 0), (0, 0, 1), 1.24, 0.17), ((1.60, 0.12, 1.56), (0, -1, 0), (0, 0, 1), 1.16, 0.16), ((2.80, 0.10, 1.56), (0, -1, 0), (0, 0, 1), 1.12, 0.15)]
    o.append(wing('wing_r', secs, 14, 'skin', 30.0))
    o.append(revolve('wingtip_r', [(0, 0.0), (0.10, 0.07), (0.35, 0.09), (0.90, 0.09), (1.05, 0.06), (1.14, 0.0)], (2.84, 0.14, 1.555), (0, -1, 0), 16, 'skin', 40.0, False, False))
    o.append(revolve('navlight_r', [(0, 0.0), (0.04, 0.035), (0.08, 0.0)], (2.84, 0.16, 1.555), (0, 1, 0), 10, 'light', 50.0, False, False))
    o.append(box('wing_flap_line_r', (1.70, -0.86, 1.62), (2.20, 0.02, 0.01), 0.0, 'skin_d'))
    st = {}
    for k, x in enumerate((1.70, 2.67)):
        prof = [((x, 0.52, 1.48), (0, -1, 0), (-1, 0, 0), 1.40, 0.10), ((x, 0.48, 1.24), (0, -1, 0), (-1, 0, 0), 1.34, 0.10)]
        o.append(wing(f'pylon_r{k}', prof, 10, 'skin', 30.0))
        o.append(box(f'pylon_rail_r{k}', (x, 0.07, 1.205), (0.11, 0.72, 0.06), 0.012, 'metal'))
        o.append(box(f'pylon_lug_r{k}', (x, 0.07, 1.165), (0.05, 0.40, 0.03), 0.008, 'dark'))
        for y in (-0.22, 0.36):
            o.append(box(f'pylon_sway_r{k}_{y}', (x, y, 1.16), (0.20, 0.03, 0.04), 0.005, 'metal'))
        o.append(cyl(f'pylon_act_r{k}', (x - 0.07, -0.30, 1.47), (x - 0.07, -0.55, 1.30), 0.025, 8, mat='metal'))   # привод наклона пилона
        st[k] = V((x, 0.07, 1.15))
    w = join(o, 'wing_r'); keep(w); keep(mirror_x(w, 'wing_l'))
    for sd, sg in (('r', 1), ('l', -1)):
        ring = [(sg * 0.66, 0.16 - 1.24 * t, 1.56 + 0.10 * math.sin(math.pi * t) * (1 if k == 0 else -1)) for k in (0, 1) for t in ([i / 6 for i in range(7)] if k == 0 else [1 - i / 6 for i in range(1, 6)])]
        keep(scar(f'scar_wing_{sd}', ring, V((sg * 0.66, -0.46, 1.56)), V((sg, 0, 0)), 0.006, seed=5 + sg))
    return st


# ---------------- TADS / PNVS ----------------
def nose_sensors():
    m = []
    m.append(box('tads_mnt', (0, 4.46, 1.79), (0.46, 0.54, 0.28), 0.11, 'skin'))                     # неподвижная надстройка y 4,19..4,73, z 1,65..1,93
    m.append(box('tads_mnt_chin', (0, 4.40, 1.62), (0.36, 0.34, 0.08), 0.03, 'skin_d'))
    keep(join(m, 'tads_mount'))
    tp = V((0, 4.59, 1.40))
    t = []
    t.append(cyl('tads_core', tp + V((-0.24, 0, 0)), tp + V((0.24, 0, 0)), 0.235, 28, mat='skin'))
    for s in (1, -1):
        t.append(revolve(f'tads_drum_{s}', [(0.0, 0.0), (0.0, 0.245), (0.02, 0.262), (0.11, 0.262), (0.14, 0.24), (0.15, 0.0)], tp + V((s * 0.22, 0, 0)), (s, 0, 0), 28, 'skin', 40.0, False, False))
        t.append(revolve(f'tads_cap_{s}', [(0, 0.236), (0.025, 0.215), (0.045, 0.15), (0.052, 0.0)], tp + V((s * 0.37, 0, 0)), (s, 0, 0), 28, 'skin', 40.0, False, False))   # пологий колпак на весь торец барабана
        t.append(revolve(f'tads_seam_{s}', [(0, 0.266), (0.012, 0.266)], tp + V((s * 0.30, 0, 0)), (s, 0, 0), 28, 'skin_d', 40.0, False, False))
    t.append(box('tads_face', tp + V((0, 0.19, 0.0)), (0.50, 0.10, 0.36), 0.05, 'skin'))
    t.append(box('tads_face_r', tp + V((0.25, 0.20, 0.0)), (0.22, 0.10, 0.36), 0.05, 'skin'))
    t.append(cyl('tads_yoke', tp + V((0, -0.02, 0.20)), tp + V((0, -0.02, 0.26)), 0.17, 22, mat='skin_d'))
    t.append(box('tads_win_l', tp + V((-0.155, 0.245, 0.01)), (0.12, 0.03, 0.27), 0.04, 'sensor'))     # дневной канал (узкое высокое окно)
    t.append(box('tads_win_r', tp + V((0.255, 0.255, -0.01)), (0.19, 0.03, 0.26), 0.07, 'sensor'))    # FLIR (большое)
    t.append(box('tads_win_c', tp + V((0.05, 0.245, -0.13)), (0.08, 0.03, 0.06), 0.015, 'sensor'))     # лазер
    t.append(box('tads_shroud_l', tp + V((-0.155, 0.235, 0.17)), (0.16, 0.06, 0.02), 0.005, 'skin_d'))
    tads = join(t, 'tads'); set_origin(tads, tp); keep(tads)
    PARTS['tads'] = dict(pivot=list(tp), axis=[0, 0, 1], range=[-12, 12], note='турель TADS: поворот по курсу; у настоящей ±120°, у модели ±12° (дальше барабаны задевают нос; в игре турель не поворачивается)')
    pp = V((0, 4.64, 1.93))
    p = []
    p.append(cyl('pnvs_neck', pp, pp + V((0, 0, 0.05)), 0.085, 18, mat='skin_d'))
    p.append(revolve('pnvs_head', [(0.0, 0.0), (0.0, 0.10), (0.02, 0.105), (0.15, 0.105), (0.18, 0.08), (0.19, 0.0)], pp + V((0, 0, 0.05)), (0, 0, 1), 20, 'skin', 40.0, False, False))
    p.append(box('pnvs_face', pp + V((0, 0.07, 0.15)), (0.16, 0.08, 0.13), 0.03, 'skin'))
    p.append(box('pnvs_win', pp + V((0, 0.11, 0.15)), (0.12, 0.02, 0.10), 0.02, 'sensor'))
    p.append(box('pnvs_fin', pp + V((0, -0.10, 0.14)), (0.03, 0.10, 0.12), 0.01, 'skin'))
    pn = join(p, 'pnvs'); set_origin(pn, pp); keep(pn)
    PARTS['pnvs'] = dict(pivot=list(pp), axis=[0, 0, 1], range=[-90, 90], note='PNVS: поворот по курсу ±90°')


def gun():
    """M230: подвеска по курсу (gun_az, ось Z), качание (gun_el, ось X); походное - ствол вперёд"""
    az = V((0, 2.55, 0.80))
    a = []
    a.append(box('gun_mount_plate', az + V((0, 0, 0.06)), (0.36, 0.40, 0.04), 0.01, 'metal'))
    a.append(cyl('gun_mount_ring', az, az + V((0, 0, 0.06)), 0.16, 20, mat='metal'))
    a.append(box('gun_yoke_l', az + V((-0.17, 0.0, -0.10)), (0.03, 0.18, 0.22), 0.008, 'metal'))
    a.append(box('gun_yoke_r', az + V((0.17, 0.0, -0.10)), (0.03, 0.18, 0.22), 0.008, 'metal'))
    a.append(box('gun_hyd', az + V((0.12, -0.12, -0.04)), (0.06, 0.10, 0.10), 0.01, 'dark'))
    ga = join(a, 'gun_az'); set_origin(ga, az); keep(ga)
    el = V((0, 2.55, 0.62))
    e = []
    e.append(cyl('gun_trunnion', el + V((-0.17, 0, 0)), el + V((0.17, 0, 0)), 0.035, 12, mat='metal'))
    e.append(box('gun_receiver', el + V((0, 0.17, 0.0)), (0.22, 0.60, 0.17), 0.02, 'dark'))
    e.append(box('gun_feeder', el + V((0.095, 0.12, 0.05)), (0.07, 0.30, 0.10), 0.015, 'dark'))
    e.append(box('gun_motor', el + V((-0.10, -0.05, 0.04)), (0.08, 0.14, 0.09), 0.015, 'dark'))
    e.append(cyl('gun_barrel', el + V((0, 0.35, 0.0)), el + V((0, 1.55, 0.0)), 0.042, 14, mat='dark'))
    e.append(cyl('gun_barrel_sleeve', el + V((0, 0.35, 0.0)), el + V((0, 0.75, 0.0)), 0.060, 14, mat='dark'))
    for k in range(5):
        e.append(cyl(f'gun_rib{k}', el + V((0, 0.40 + 0.07 * k, 0.0)), el + V((0, 0.42 + 0.07 * k, 0.0)), 0.068, 14, mat='dark'))
    e.append(revolve('gun_muzzle', [(0, 0.05), (0.10, 0.055), (0.12, 0.045), (0.12, 0.02)], el + V((0, 1.52, 0.0)), (0, 1, 0), 14, 'dark', 40.0, True, False))
    ge = join(e, 'gun_el'); set_origin(ge, el); ge.parent = ga; ge.matrix_parent_inverse = ga.matrix_world.inverted(); keep(ge)
    PARTS['gun_az'] = dict(pivot=list(az), axis=[0, 0, 1], range=[-86, 86], note='M230: по курсу ±86°')
    PARTS['gun_el'] = dict(pivot=list(el), axis=[1, 0, 0], range=[-60, 9], parent='gun_az', note='M230: качание, минус - ствол вниз; +9 вверх (у настоящей +11, дальше задевает низ рамы)')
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
        g.append(box(f'm_brake_{s}', ax + V((-s * 0.12, -0.05, -0.02)), (0.04, 0.12, 0.10), 0.01, 'metal'))
        top = V((s * 0.80, 0.42, 1.12)); mid = V((s * 0.90, 0.68, 0.74))
        o.append(cyl(f'm_oleo_{s}', top, top.lerp(mid, 0.62), 0.065, 12, mat='skin'))
        g.append(cyl(f'm_rod_{s}', top.lerp(mid, 0.6), mid, 0.040, 12, mat='metal'))
        gg = join(g, 'gear_r' if s > 0 else 'gear_l'); set_origin(gg, piv); keep(gg)
        PARTS[gg.name] = dict(pivot=list(piv), axis=[-1, 0, 0], range=[-4, 3], note='рычаг главной стойки с колесом: обжатие амортизатора, плюс - колесо вверх (сжатие)')
        o.append(cyl(f'm_hyd_{s}', top + V((0, 0.05, 0.0)), (s * 0.9, 0.95, 0.80), 0.012, 6, mat='dark'))
        o.append(box(f'm_brace_mount_{s}', (s * 0.80, 0.42, 1.18), (0.12, 0.16, 0.10), 0.02, 'skin'))
    tw = V((0, -9.42, 0.20)); t = []
    t.append(wheel('twheel', tw, (1, 0, 0), 0.20, 0.13))
    keep(join([tube('t_strut', [(0, -8.95, 0.50), (0, -9.20, 0.42), (0, -9.36, 0.33)], 0.05, 10, 'skin'), box('t_strut_mount', (0, -8.93, 0.50), (0.14, 0.22, 0.08), 0.02, 'skin'),
                cyl('t_pivot', (0, -9.36, 0.30), (0, -9.36, 0.38), 0.04, 10, mat='metal')], 'tail_strut'))
    t.append(box('t_fork', (0, -9.40, 0.27), (0.20, 0.10, 0.12), 0.02, 'skin'))
    t.append(cyl('t_axle', (-0.10, -9.42, 0.20), (0.10, -9.42, 0.20), 0.03, 10, mat='metal'))
    gt = join(t, 'gear_t'); set_origin(gt, V((0, -9.36, 0.30))); keep(gt)
    PARTS['gear_t'] = dict(pivot=[0, -9.36, 0.30], axis=[0, 0, 1], range=[-60, 60], note='хвостовое колесо: самоустанавливающееся по курсу, на стоянке со стопором 0')
    keep(join(o, 'gear'))


# ---------------- хвост ----------------
def tail():
    o = []
    # киль по ортопроекции референса: передняя кромка (-8,10; 1,22) -> (-9,38; 3,40), задняя (-9,18; 1,22) -> (-10,20; 3,30)
    secs = [((0, -7.95, 0.95), (0, -1, 0), (1, 0, 0), 1.20, 0.17), ((0, -8.10, 1.22), (0, -1, 0), (1, 0, 0), 1.08, 0.17), ((0, -8.72, 2.30), (0, -1, 0), (1, 0, 0), 0.96, 0.15),
            ((0, -9.28, 3.22), (0, -1, 0), (1, 0, 0), 0.86, 0.13), ((0, -9.42, 3.40), (0, -1, 0), (1, 0, 0), 0.76, 0.11)]
    o.append(wing('fin', secs, 14, 'skin', 30.0))
    o.append(revolve('fin_cap', [(0, 0.0), (0.03, 0.035), (0.70, 0.03), (0.76, 0.0)], (0, -9.40, 3.405), (0, -1, 0), 10, 'skin', 40.0, False, False))
    o += [OBJ.pop('boom'), OBJ.pop('tail_strut')]
    o.append(box('ant_top2', (0, -4.4, 1.66), (0.02, 0.22, 0.14), 0.006, 'skin_d'))
    o.append(box('ant_belly', (0, -3.0, 0.56), (0.02, 0.20, 0.12), 0.006, 'skin_d'))
    o.append(cyl('ant_whip', (0.0, -5.6, 1.42), (0.0, -6.0, 1.95), 0.008, 6, r1=0.004, mat='dark'))
    for sg in (1, -1):
        o.append(box(f'cm_disp_{sg}', (sg * 0.60, -4.55, 1.02), (0.07, 0.30, 0.18), 0.01, 'skin_d'))   # кассеты M130
        FLARES['r' if sg > 0 else 'l'] = [sg * 0.65, -4.55, 1.02]
        o.append(revolve(f'rwr_t_{sg}', [(0, 0.05), (0.03, 0.045), (0.05, 0.0)], (sg * 0.06, -9.30, 3.20), (sg * 0.6, -0.8, 0.0), 12, 'skin_d', 40.0, True, False))
    # обтекатель хвостового редуктора: эллипс 0,6 x 0,34 м на левой стороне киля вокруг втулки
    tg = revolve('tgb_fair', [(0, 0.30), (0.06, 0.30), (0.14, 0.26), (0.22, 0.16), (0.26, 0.0)], (-0.04, -9.16, 2.88), (-1, 0, 0), 24, 'skin', 40.0, False, False)
    tg.data.transform(Matrix.Translation(V((0, -9.16, 2.88))) @ Matrix.Diagonal((1.0, 1.0, 0.57, 1.0)) @ Matrix.Translation(V((0, 9.16, -2.88)))); o.append(tg)
    o.append(revolve('igb_fair', [(0, 0.0), (0.10, 0.12), (0.30, 0.14), (0.45, 0.0)], (0, -7.90, 1.30), (0, -1, 0), 14, 'skin', 40.0, False, False))   # промежуточный редуктор
    o.append(tube('tail_shaft', [(0, -8.05, 1.32), (0, -8.40, 1.95), (0, -8.75, 2.55), (-0.02, -8.98, 2.85)], 0.055, 10, 'skin'))
    o.append(box('fin_tip_light', (0, -10.10, 3.36), (0.05, 0.12, 0.05), 0.01, 'light'))
    o.append(box('tail_bumper', (0, -9.10, 0.42), (0.10, 0.24, 0.06), 0.02, 'metal'))
    keep(join(o, 'tail'))
    # стабилизатор (управляемый): ось X через четверть хорды
    sp = V((0, -9.15, 0.95))
    st = []
    for s in (1, -1):
        st.append(wing(f'stab_{s}', [((0.10 * s, -8.95, 0.95), (0, -1, 0), (0, 0, 1), 0.78, 0.12), ((1.70 * s, -9.02, 0.95), (0, -1, 0), (0, 0, 1), 0.68, 0.11)], 12, 'skin', 30.0))
        st.append(box(f'stab_end_{s}', (1.71 * s, -9.36, 0.95), (0.02, 0.68, 0.07), 0.008, 'skin'))
    stab = join(st, 'stab'); set_origin(stab, sp); keep(stab)
    PARTS['stab'] = dict(pivot=list(sp), axis=[1, 0, 0], range=[-5, 35], note='управляемый стабилизатор: 0 - в полёте вперёд, +35 - задняя кромка вниз (носок вверх) на висении')


# ---------------- несущий винт ----------------
def rotor():
    """втулка (ось Z через HUB): верхняя и нижняя плиты с болтами, пакеты пластин, стаканы шага, демпферы, рога и тяги; 4 лопасти; радар Longbow неподвижен"""
    o = []
    h = HUB
    o.append(cyl('mast', h + V((0, 0, -0.66)), h + V((0, 0, 0.22)), 0.12, 24, mat='metal'))
    o.append(revolve('hub_plate_u', [(0.04, 0.0), (0.04, 0.33), (0.07, 0.34), (0.10, 0.30), (0.10, 0.0)], h, (0, 0, 1), 32, 'metal', 40.0, False, False))
    o.append(revolve('hub_plate_l', [(-0.10, 0.0), (-0.10, 0.30), (-0.07, 0.34), (-0.04, 0.33), (-0.04, 0.0)], h, (0, 0, 1), 32, 'metal', 40.0, False, False))
    o.append(revolve('hub_cap', [(0.10, 0.20), (0.14, 0.18), (0.18, 0.10), (0.20, 0.0)], h, (0, 0, 1), 24, 'metal', 40.0, False, False))
    for k in range(12):
        a = 2 * math.pi * (k + 0.5) / 12
        o.append(cyl(f'hub_bolt{k}', h + V((0.27 * math.cos(a), 0.27 * math.sin(a), 0.10)), h + V((0.27 * math.cos(a), 0.27 * math.sin(a), 0.13)), 0.018, 6, mat='metal'))
    sw = h + V((0, 0, -0.30))
    sp = [revolve('swash_lo', [(-0.05, 0.13), (-0.05, 0.38), (0.0, 0.38), (0.0, 0.13)], sw, (0, 0, 1), 32, 'metal', 40.0, False, False),
          revolve('swash_hi', [(0.005, 0.13), (0.005, 0.34), (0.045, 0.34), (0.045, 0.13)], sw, (0, 0, 1), 32, 'metal', 40.0, False, False)]
    for k in range(3):   # сервоприводы под неподвижным кольцом
        a = math.radians(90 + 120 * k)
        sp.append(cyl(f'swash_servo{k}', sw + V((0.30 * math.cos(a), 0.30 * math.sin(a), -0.05)), sw + V((0.30 * math.cos(a), 0.30 * math.sin(a), -0.30)), 0.03, 8, mat='metal'))
    swo = join(sp, 'swash'); set_origin(swo, sw); keep(swo)
    PARTS['swash'] = dict(pivot=list(sw), axis=[0, 0, 1], range=[-0.02, 0.02], slide=True, tilt_deg=8, note='автомат перекоса: ход ±2 см (общий шаг) и наклон до 8°')
    blades = []
    for k in range(4):
        az = 90 * k
        a = math.radians(az); rd = V((-math.sin(a), math.cos(a), 0)); ld = V((-math.cos(a), -math.sin(a), 0))
        o.append(box(f'hub_strap{k}', h + rd * 0.55, (0.22, 0.60, 0.07), 0.02, 'metal', rot=rotz(az)))          # пакет пластин
        o.append(revolve(f'pitch_case{k}', [(0.0, 0.10), (0.04, 0.125), (0.36, 0.115), (0.44, 0.105), (0.50, 0.085)], h + rd * 0.58, rd, 18, 'metal', 40.0, True, True))
        for t in (0.62, 0.98):
            o.append(cyl(f'pc_ring{k}_{t}', h + rd * t, h + rd * (t + 0.03), 0.13, 18, mat='metal'))
        o.append(cyl(f'damper{k}', h + rd * 0.30 + ld * 0.17 + V((0, 0, 0.05)), h + rd * 0.82 + ld * 0.14 + V((0, 0, 0.05)), 0.045, 10, mat='dark'))
        o.append(box(f'damper_eye{k}', h + rd * 0.84 + ld * 0.14 + V((0, 0, 0.05)), (0.06, 0.06, 0.05), 0.01, 'metal'))
        o.append(box(f'droop_stop{k}', h + rd * 0.36 + V((0, 0, -0.12)), (0.10, 0.08, 0.06), 0.01, 'metal'))
        horn = h + rd * 0.78 + ld * 0.20 + V((0, 0, -0.06))
        o.append(box(f'horn{k}', horn, (0.07, 0.07, 0.06), 0.01, 'metal'))
        o.append(cyl(f'plink{k}', horn, sw + rd * 0.30 + ld * 0.20 + V((0, 0, 0.05)), 0.018, 8, mat='metal'))
        b = [blade(f'blade{k}', h, az, 1.12, R_MAIN, 0.533 / 1.031, 0.10, 6.0, -3.0, sweep_r=R_MAIN - 0.48, sweep=20.0, droop=(0.22 if PARK else 0.0), tip_chord=0.36, nst=14, mat='blade'),
             box(f'blade_root{k}', h + rd * 1.15, (0.22, 0.16, 0.10), 0.02, 'metal', rot=rotz(az)),
             box(f'blade_tab{k}', h + rd * (R_MAIN * 0.72) + ld * (-0.26), (0.02, 0.30, 0.012), 0.0, 'blade', rot=rotz(az))]
        fh = h + rd * 0.55; bo = join(b, f'rotor_blade{k}'); set_origin(bo, fh); keep(bo); blades.append(bo)
        PARTS[bo.name] = dict(pivot=list(fh), axis=list(ld), range=[-5, 10], parent='rotor', pitch_axis=list(rd), pitch_range=[-8, 20],
                              note='лопасть (втулка полностью шарнирная): взмах вокруг оси (плюс - вверх), шаг вокруг своей оси; на стоянке свес; может отломиться (scar_blade)')
        q = h + rd * 1.24; ring = [q + ld * (0.25 * math.cos(t)) + V((0, 0, 0.025 * math.sin(t))) for t in [2 * math.pi * i / 12 for i in range(12)]]
        keep(scar(f'scar_blade{k}', ring, q, rd, 0.004, seed=k + 3)); blades.append(OBJ[f'scar_blade{k}'])
    r = join(o, 'rotor')
    set_origin(r, h); keep(r)
    for c in blades: c.parent = r; c.matrix_parent_inverse = r.matrix_world.inverted()
    f = []
    f.append(cyl('fcr_stalk', h + V((0, 0, 0.22)), h + V((0, 0, 0.72)), 0.09, 18, mat='skin'))
    f.append(revolve('fcr_neck', [(0, 0.17), (0.08, 0.15), (0.14, 0.11)], h + V((0, 0, 0.58)), (0, 0, 1), 18, 'skin', 40.0, True, True))
    dome = revolve('fcr_dome', [(0, 0.0), (0.03, 0.40), (0.08, 0.60), (0.20, 0.70), (0.34, 0.68), (0.42, 0.50), (0.46, 0.0)], h + V((0, 0, 0.72)), (0, 0, 1), 36, 'skin', 40.0, False, False)
    dome.data.transform(Matrix.Translation(h + V((0, 0, 0.72))) @ Matrix.Diagonal((1.0, 0.70, 1.0, 1.0)) @ Matrix.Translation(-(h + V((0, 0, 0.72)))))
    f.append(dome)
    f.append(revolve('fcr_seam', [(0.0, 0.712), (0.02, 0.712)], h + V((0, 0, 0.92)), (0, 0, 1), 36, 'skin_d', 40.0, False, False))
    f[-1].data.transform(Matrix.Translation(h + V((0, 0, 0.92))) @ Matrix.Diagonal((1.0, 0.70, 1.0, 1.0)) @ Matrix.Translation(-(h + V((0, 0, 0.92)))))
    fcr = join(f, 'fcr'); keep(fcr)
    PARTS['fcr'] = dict(pivot=list(h), axis=[0, 0, 1], note='радар Longbow: неподвижен относительно корпуса (не часть rotor)')


def tail_rotor():
    o = []; h = TR_HUB; ax = V((-1, 0, 0))
    o.append(revolve('tr_hub', [(-0.10, 0.0), (-0.10, 0.12), (0.06, 0.12), (0.12, 0.06), (0.15, 0.0)], h, ax, 18, 'metal', 40.0, False, False))
    o.append(cyl('tr_shaft', h + V((0.34, 0, 0)), h, 0.06, 12, mat='metal'))
    for k, ang in enumerate((0, 55, 180, 235)):     # ножничная раскладка 55/125
        a = math.radians(ang); rd = V((0, math.cos(a), math.sin(a))); ld = V((0, -math.sin(a), math.cos(a)))
        dx = -0.05 * (k % 2)
        o.append(cyl(f'tr_cuff{k}', h + rd * 0.10 + V((dx, 0, 0)), h + rd * 0.30 + V((dx, 0, 0)), 0.045, 10, mat='metal'))
        secs = []
        for i in range(6):
            t = i / 5; r = 0.28 + (R_TAIL - 0.28) * t
            secs.append((h + rd * r + ld * 0.12 + V((dx, 0, 0)), -ld, V((1, 0, 0)), 0.254, 0.11))
        o.append(wing(f'tr_blade{k}', secs, 8, 'blade', 30.0))
    r = join(o, 'trotor'); set_origin(r, h); keep(r)


fuselage(); sponsons(); nacelles(); topdeck()
STATIONS = wings()
canopy_and_cockpit(); nose_sensors(); gun(); gear(); tail(); rotor(); tail_rotor()
SCALE = 1.031      # база шасси 10,59 м (AH-64D), было 10,27 по референсу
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
FX.update(fx_eng_r=[1.55, -2.92, 2.06], fx_eng_l=[-1.55, -2.92, 2.06], fx_fuel=[0, -0.6, 1.10], fx_gear=[0, -0.2, 2.95])
FX = {k: [v * SCALE for v in p] for k, p in FX.items()}; FLARES = {k: [v * SCALE for v in p] for k, p in FLARES.items()}; BREAK_Y *= SCALE
empties(FX)
ZONES.update(body=dict(objects=['body'], note='фюзеляж с кабиной, FAB, надстройка'), tail=dict(objects=['tail', 'stab', 'trotor', 'gear_t'], break_at=[0, BREAK_Y, 1.6], scar='scar_tail', cut='cut_tail', note='хвостовая балка с килем, стабилизатором, рулевым винтом и хвостовым колесом отрывается целиком у стыка за двигателями'),
             eng_r=dict(objects=['nacelle_r'], fx='fx_eng_r'), eng_l=dict(objects=['nacelle_l'], fx='fx_eng_l'), cockpit=dict(objects=['cockpit', 'canopy_frame', 'glass']),
             wing_r=dict(objects=['wing_r'], scar='scar_wing_r', note='крыло с пилонами 0, 1'), wing_l=dict(objects=['wing_l'], scar='scar_wing_l', note='крыло с пилонами 2, 3'),
             blades=dict(objects=['rotor_blade0..3'], scar='scar_blade<k>', note='лопасть может отломиться у комля (r 1,28 м)'))
if PARK:
    for nm in ('rotor', 'trotor'):
        o = bpy.data.objects.get(nm)
        if o: o.name = nm + '_static'
bpy.context.view_layer.update()
for o in sorted(OBJ.values(), key=lambda q: -hk.tris(q))[:14]: print(f'{o.name:22s} {hk.tris(o):7d} тр.')
hk.stats()
json.dump(dict(prefix='AH64', key='h_ah64', base='ah64', parts=PARTS, stations={str(k): list(v) for k, v in STATIONS.items()}, hub=list(HUB), tr_hub=list(TR_HUB),
               keep=['nacelle_r', 'nacelle_l', 'wing_r', 'wing_l', 'tail', 'cockpit', 'canopy_frame'], scars=['scar_tail', 'cut_tail', 'scar_wing_r', 'scar_wing_l'] + [f'scar_blade{k}' for k in range(4)],
               fx=FX, flares=FLARES, zones=ZONES, break_y=BREAK_Y,
               r_main=R_MAIN, r_tail=R_TAIL, scale=SCALE, park=PARK, spin=['rotor', 'trotor']),
          open(os.path.join(HERE, '_build_meta%s.json' % ('_park' if PARK else '')), 'w'), ensure_ascii=False, indent=1)
