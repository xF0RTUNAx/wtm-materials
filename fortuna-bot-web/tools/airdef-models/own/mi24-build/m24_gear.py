# m24_gear.py - убирающееся шасси Ми-24В (носовая стойка с двумя колёсами назад в нишу, основные - назад-вверх в обтекатели), створки ниши носовой стойки,
# двери десантной кабины (по борту: верхняя половина - вверх, нижняя - вниз ступенькой). Положение 0 = полёт: шасси убрано, всё закрыто.
import math
import bpy
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_TYRE, G_COCK, G_SEAM, G_GLASS, G_LENS_W
from modelkit import B
import m24_geo as g

MAIN_AX = 0.40; MAIN_R = 0.40; MAIN_W = 0.28; MAIN_X = 1.59; MAIN_Y = -1.44
NOSE_R = 0.25; NOSE_W = 0.16; NOSE_Y = 2.89
P_NOSE = Vector((0.0, 3.08, 1.15))                 # шарнир носовой стойки
RET = {}
NDOOR_PART = 0.70        # створки ниши при выпущенной стойке прикрыты частично (доля хода; проверено collide_h)
# клип уборки (t 0 - выпущено, 1 - убрано): створки до конца открываются, стойки уходят, створки закрываются
SEQ = dict(ndoor_open=(0.0, 0.18), legs=(0.14, 0.80), ndoor_close=(0.82, 1.0))
LAMP_Y, LAMP_X, LAMP_Z = 3.62, 0.24, 0.735


def _ease(t, a, b): u = min(1.0, max(0.0, (t - a) / (b - a))); return u * u * (3 - 2 * u)


def seq_deg(name, t):
    """Угол части в клипе уборки (t 0..1). None - часть не участвует (силовые цилиндры считаются в seq_mats от своей стойки)."""
    D = g.PARTS.get(name)
    if not D or D.get('kind') == 'actuator': return None
    r = D['range'][1]
    if name.startswith('gear'): return r * _ease(t, *SEQ['legs'])
    if name.startswith('ndoor'):
        if t <= SEQ['ndoor_open'][1]: return r * (NDOOR_PART + (1 - NDOOR_PART) * _ease(t, *SEQ['ndoor_open']))
        return r * (1.0 - _ease(t, *SEQ['ndoor_close']))
    return None


def rmat(name, deg):
    D = g.PARTS[name]; T = D['pivot']; return Matrix.Translation(T) @ Matrix.Rotation(math.radians(deg), 4, D['axis']) @ Matrix.Translation(-T)


def act_mats(degs):
    """Силовые цилиндры по углам стоек degs {стойка: угол}: корпус качается на своём узле и смотрит на проушину штока, шток идёт со стойкой."""
    out = {}
    for nm, D in g.PARTS.items():
        if D.get('kind') != 'actuator' or D['leg'] not in degs: continue
        A, E0 = D['mount'], D['end']; E = rmat(D['leg'], degs[D['leg']]) @ E0
        q = (E0 - A).rotation_difference(E - A).to_matrix().to_4x4()
        out[nm] = Matrix.Translation(A) @ q @ Matrix.Translation(-A) if D['role'] == 'c' else Matrix.Translation(E) @ q @ Matrix.Translation(-E0)
    return out


def seq_mats(t):
    """Сдвиги (мировые 4x4 от позы файла) всех частей клипа уборки в момент t."""
    out = {}; degs = {}
    for nm in g.PARTS:
        d = seq_deg(nm, t)
        if d is None: continue
        out[nm] = rmat(nm, d)
        if nm.startswith('gear'): degs[nm] = d
    out.update(act_mats(degs)); return out


def pose_mats(gear_down=True, doors_open=False):
    out = {}; degs = {}
    for nm, D in g.PARTS.items():
        if D.get('kind') == 'actuator' or nm.startswith(('rotor', 'trotor', 'turret', 'gun', 'swash', 'lamp')): continue
        if nm.startswith('gear'): d = 0.0 if gear_down else D['range'][1]; degs[nm] = d
        elif nm.startswith('ndoor'): d = D['range'][1] * NDOOR_PART if gear_down else 0.0
        elif nm.startswith('cdoor'): d = D['range'][1] if doors_open else 0.0
        else: continue
        out[nm] = rmat(nm, d)
    out.update(act_mats(degs)); return out


def actuator(base, A, E0, leg, rc, rr, mat_c=G_SKIN):
    """Телескопический цилиндр между узлом на корпусе A и проушиной E0 на стойке leg: base_c (корпус, качается на A), base_r (шток, ходит со стойкой).
    Длины - по ходу стойки: шток не выходит из корпуса и не упирается в дно."""
    D = g.PARTS[leg]; ds = []
    for i in range(25):
        ds.append(((rmat(leg, D['range'][1] * i / 24) @ E0) - A).length)
    dmin, dmax = min(ds), max(ds); Lc = dmin - 0.03; Lr = min(dmin - 0.02, max(dmax - Lc + 0.08, 0.15))
    if Lc + Lr - dmax < 0.04: print('ЦИЛИНДР', base, 'мало перекрытие', round(Lc + Lr - dmax, 3))
    d = (E0 - A).normalized(); out = []
    b = B(); h.tube(b, A, A + d * Lc, rc, mat_c, 14); h.tube(b, A - d * 0.02, A + d * 0.06, rc * 1.25, G_METAL, 14)
    h.tube(b, A + d * (Lc - 0.03), A + d * Lc, rc * 1.12, G_METAL, 14); out.append(h.outward(b.finish(base + '_c', sharp_deg=35)))
    b = B(); h.tube(b, E0, E0 - d * Lr, rr, G_METAL, 12); h.tube(b, E0 + d * 0.03, E0 - d * 0.04, rr * 1.5, G_METAL, 12); out.append(h.outward(b.finish(base + '_r', sharp_deg=35)))
    for o, role, pv in ((out[0], 'c', A), (out[1], 'r', E0)):
        g.PARTS[o.name] = dict(kind='actuator', role=role, leg=leg, mount=A.copy(), end=E0.copy(), pivot=pv.copy(), axis=Vector((0, 0, 1)), range=None,
                               note=f'{"корпус" if role == "c" else "шток"} цилиндра {base}: узел на корпусе {tuple(round(v, 3) for v in A)}, проушина на стойке {leg} {tuple(round(v, 3) for v in E0)}; длина меняется (телескоп), в каждом кадре - поворот на узле / сдвиг с проушиной')
    print('ЦИЛИНДР', base, 'ход', round(dmin, 3), '-', round(dmax, 3), 'корпус', round(Lc, 3), 'шток', round(Lr, 3))
    return out


def rot_about(ob, piv, axis, deg):
    M = Matrix.Translation(piv) @ Matrix.Rotation(math.radians(deg), 4, Vector(axis).normalized()) @ Matrix.Translation(-piv)
    ob.matrix_world = M @ ob.matrix_world


def nose_leg():
    b = B(); ax = Vector((0, NOSE_Y, NOSE_R))
    for sx in (1, -1): h.wheel(b, ax + Vector((sx * 0.135, 0, 0)), (sx, 0, 0), NOSE_R, NOSE_W, holes=5, n=32)
    h.tube(b, ax + Vector((-0.20, 0, 0)), ax + Vector((0.20, 0, 0)), 0.03, G_METAL, 12)                             # ось
    h.oleo(b, P_NOSE + Vector((0, -0.02, -0.02)), ax + Vector((0, 0.06, 0.10)), 0.065, 0.045, frac=0.5)                # амортстойка
    h.tube(b, ax + Vector((0, 0.06, 0.10)), ax, 0.045, G_METAL, 12)                                                    # вилка
    h.path_tube(b, [P_NOSE + Vector((0, 0.10, -0.30)), P_NOSE + Vector((0, 0.20, -0.45)), ax + Vector((0, 0.10, 0.18))], 0.018, G_METAL, 8)   # шлиц-шарнир
    h.tube(b, P_NOSE + Vector((-0.12, 0, 0)), P_NOSE + Vector((0.12, 0, 0)), 0.04, G_METAL, 12)                       # ось уборки
    ob = h.outward(b.finish('gear_n', sharp_deg=35))
    g.PARTS['gear_n'] = dict(pivot=P_NOSE.copy(), axis=Vector((-1, 0, 0)), range=(0.0, 94.0), note='носовая стойка: ось поперёк; плюс - колёса назад-вверх в нишу (0 - выпущена)')
    return [ob] + actuator('gear_n_jack', P_NOSE + Vector((0, -0.62, 0.38)), P_NOSE + Vector((0, -0.06, -0.26)), 'gear_n', 0.035, 0.022, G_METAL)


def main_leg(sx):
    """Основная стойка: качается на узле переднего подкоса F (ось уборки через него), колесо уходит назад-вверх в обтекатель;
    задний подкос и амортстойка - телескопические цилиндры (корпус на своём узле, шток на стойке)."""
    sn = "r" if sx > 0 else "l"; nm = f'gear_{sn}'
    b = B(); ax = Vector((sx * MAIN_X, MAIN_Y, MAIN_AX)); inner = ax + Vector((-sx * 0.20, 0, 0))
    h.wheel(b, ax, (sx, 0, 0), MAIN_R, MAIN_W, holes=6, n=40)
    h.tube(b, ax + Vector((-sx * 0.05, 0, 0)), inner, 0.045, G_METAL, 12)
    F = Vector((sx * 0.78, -0.98, 0.98)); R = Vector((sx * 0.78, -1.92, 1.00)); O = Vector((sx * 0.98, -1.62, 1.55))
    h.tube(b, F, inner + Vector((0, 0.04, 0.02)), 0.045, G_SKIN, 12)                                                   # передний подкос (ось уборки - через его узел)
    h.tube(b, F + Vector((0, 0.06, 0)), F - Vector((0, 0.06, 0)), 0.05, G_METAL, 12)
    h.rbox(b, inner + Vector((0, 0, 0.04)), 0.06, 0.12, 0.07, 0.02, G_METAL)
    for e in (inner + Vector((0, -0.04, 0.02)), inner + Vector((0, 0, 0.08))): h.tube(b, e + Vector((0, 0.04, 0)), e - Vector((0, 0.04, 0)), 0.04, G_METAL, 10)   # проушины
    h.path_tube(b, [inner + Vector((0, 0.08, 0.0)), inner + Vector((sx * 0.07, 0.20, 0.0))], 0.01, G_DARK, 6)           # тормозной шланг
    ob = h.outward(b.finish(nm, sharp_deg=35))
    P = F.copy(); a = ax - P; want = Vector((sx * 0.90, -2.05, 1.02)); tgt = (want - P).normalized() * a.length
    axis = a.cross(tgt).normalized(); ang = math.degrees(a.angle(tgt))
    g.PARTS[nm] = dict(pivot=P, axis=axis, range=(0.0, round(ang, 1)), note='основная стойка: ось через узел переднего подкоса; плюс - уборка назад-вверх в обтекатель (0 - выпущена)')
    # второй подкос V: узел на той же оси уборки (по ней шарнир), к проушине стойки - жёсткий, ходит со стойкой
    k = 0.30 if (P + axis * 0.30).z < P.z else -0.30; F2 = P + axis * k; e2 = inner + Vector((0, -0.04, 0.02))   # нижний узел - у днища
    b = B(); h.tube(b, F2, e2, 0.045, G_SKIN, 12); h.tube(b, F2 + axis * 0.06, F2 - axis * 0.06, 0.05, G_METAL, 12); o2 = h.outward(b.finish('tmp_v', sharp_deg=35))
    ob = h.join([ob, o2], nm)
    b = B(); h.tube(b, F2 + axis * 0.09, F2 - axis * 0.09, 0.03, G_METAL, 10); h.tube(b, P + axis * 0.09, P - axis * 0.09, 0.03, G_METAL, 10)
    out = [ob, h.outward(b.finish(f'gmount_{sn}', sharp_deg=35))]                                                 # оси шарнира на корпусе
    print('ОСЬ', nm, 'F', tuple(round(v, 2) for v in P), 'F2', tuple(round(v, 2) for v in F2), 'ось', tuple(round(v, 2) for v in axis), 'ход', round(ang, 1))
    out += actuator(f'gear_{sn}_ol', O, inner + Vector((0, 0, 0.08)), nm, 0.075, 0.05)                                   # амортстойка
    return out


def doors(body):
    """Створки ниши носовой стойки и двери десантной кабины: обшивка по лучам до выреза, потом вырез ниши/проёма."""
    h.bvh_ready([body]); out = []
    for sx in (1, -1):                                          # створки ниши: шарнир у наружной кромки вдоль Y
        def cn(u, v, sx=sx): return Vector((sx * (0.014 + 0.234 * v), 3.20 - 1.30 * u, 0.0)), Vector((0, 0, 1))
        d = h.patch(f'ndoor_{"r" if sx > 0 else "l"}', cn, 8, 3, lift=0.0, th=0.014); out.append(d)
        p, n = h.ray(Vector((sx * 0.252, 2.55, 0.0)), Vector((0, 0, 1)))
        g.PARTS[d.name] = dict(pivot=p.copy(), axis=Vector((0, sx, 0)), range=(0.0, 92.0), note='створка ниши носовой стойки: шарнир у наружной кромки; плюс - внутренняя кромка вниз')
    for sx in (1, -1):
        for half, z0, z1, hz, ax_s, rng in (('up', 1.655, 2.26, 2.27, -1, 80.0), ('dn', 1.005, 1.61, 1.000, 1, 90.0)):
            def cd(u, v, sx=sx, z0=z0, z1=z1): return Vector((sx * 2.0, 1.27 + 0.86 * u, z0 + (z1 - z0) * v)), Vector((-sx, 0, 0))
            d = h.patch(f'cdoor_{half}_{"r" if sx > 0 else "l"}', cd, 6, 5, lift=0.0, th=0.016); out.append(d)
            p, n = h.ray(Vector((sx * 2.0, 1.70, hz)), Vector((-sx, 0, 0))); p = p + Vector((sx * 0.022, 0, 0))     # петли снаружи обшивки
            g.PARTS[d.name] = dict(pivot=p.copy(), axis=Vector((0, ax_s * sx, 0)), range=(0.0, rng),
                                   note='дверь десантной кабины, ' + ('верхняя половина: петли сверху, плюс - вверх' if half == 'up' else 'нижняя половина-трап: петли снизу, плюс - вниз'))
        def cw(u, v, sx=sx): return Vector((sx * 2.0, 1.52 + 0.30 * u, 1.86 + 0.26 * v)), Vector((-sx, 0, 0))
        w = h.patch(f'dwin_{"r" if sx > 0 else "l"}', cw, 2, 2, lift=0.006, th=0.008, mat=G_GLASS); nm_ = out[-2].name; out[-2] = h.join([out[-2], w], nm_)
    # вырезы: ниша носовой стойки и проёмы дверей (глубина - видна тёмная кабина)
    cuts = []
    b = B(); h.rbox(b, (0, 2.55, 1.21), 0.262, 0.67, 0.49, 0.02, G_DARK); cuts.append(b.finish('c1', sharp_deg=30))
    for sx in (1, -1):
        b = B(); h.box(b, (sx * 0.90, 1.70, 1.64), 0.22, 0.45, 0.65, G_DARK); cuts.append(b.finish('c2', sharp_deg=30))
    LZ = {}
    for sx in (1, -1):                                          # ниши выдвижных фар: круглые, по обшивке снизу
        p, n = h.ray(Vector((sx * LAMP_X, LAMP_Y, 0.0)), Vector((0, 0, 1))); LZ[sx] = p.z
        for dy in (0.0, -0.07):                                 # овальная ниша: головка уходит назад-вверх своей задней частью
            b = B(); h.revolve(b, Vector((sx * LAMP_X, LAMP_Y + dy, p.z - 0.04)), (0, 0, 1), [(0.0, 0.123), (0.13, 0.123)], G_DARK, 28, cap0=G_DARK, cap1=G_DARK); cuts.append(b.finish('c3', sharp_deg=30))
    h.cut(body, cuts)
    for sx in (1, -1):                                          # выдвижные посадочные фары: головка заподлицо, ось у задней кромки
        b = B(); c = Vector((sx * LAMP_X, LAMP_Y, LZ[sx] - 0.004))
        h.revolve(b, c, (0, 0, 1), [(-0.012, 0.115), (0.04, 0.115), (0.05, 0.10), (0.05, 0.0)], G_SKIN, 24, cap0=G_SKIN)     # корпус (снаружи - обшивка)
        h.revolve(b, c + Vector((0, 0, 0.05)), (0, 0, 1), [(0, 0.095), (0.012, 0.07), (0.016, 0.0)], G_LENS_W, 24)               # стекло фары (внутрь, видно в выпущенной)
        for sy in (1, -1): h.tube(b, c + Vector((0.0, -0.11, 0.02)), c + Vector((0.0, -0.12, 0.02)), 0.02, G_METAL, 8)
        lo = h.outward(b.finish(f'lamp_{"r" if sx > 0 else "l"}', sharp_deg=30)); out.append(lo)
        g.PARTS[lo.name] = dict(pivot=c + Vector((0, -0.115, -0.012)), axis=Vector((-1, 0, 0)), range=(0.0, 105.0), kind='lamp',
                                note='выдвижная посадочная фара: ось у задней кромки поперёк; плюс - головка выходит вниз-вперёд, стекло смотрит вперёд-вниз')
    for sx in (1, -1):                                          # пол/порог проёма и стенки - тёмное нутро; кабина: скамья у борта
        b = B(); h.box(b, (sx * 0.62, 1.70, 1.10), 0.18, 0.40, 0.03, G_COCK); h.box(b, (sx * 0.50, 1.70, 1.35), 0.05, 0.42, 0.22, G_COCK)
        out.append(h.outward(b.finish(f'bench_{"r" if sx > 0 else "l"}', sharp_deg=30)))
    return out


def wheel_wells(body):
    """Ниши основных колёс в обтекателях (и обшивке): вырез по объёму колеса в конце хода и на последней трети хода (с зазором) и по узлу колеса -
    колесо выглядывает снизу, как на Ми-24."""
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'; nm_ = f'gear_{sn}'; D = g.PARTS[nm_]; ax = Vector((sx * MAIN_X, MAIN_Y, MAIN_AX))
        inner = Vector((sx * (MAIN_X - 0.20), MAIN_Y, MAIN_AX + 0.04)); spec = []
        for fr in (1.0, 0.85, 0.70):
            M = rmat(nm_, D['range'][1] * fr); c = M @ ax; a = (M.to_3x3() @ Vector((sx, 0, 0))).normalized()
            spec.append((c - a * (MAIN_W / 2 + 0.05), a, [(0, MAIN_R + 0.04), (MAIN_W + 0.10, MAIN_R + 0.04)], 32))
            if fr == 1.0:
                e = M @ inner; spec.append((e - a * 0.22, a, [(0, 0.20), (0.44, 0.20)], 24)); g.INFO.setdefault('wheel_wells', {})[sn] = [round(v, 3) for v in c]
        def cutters():
            out = []
            for p0, a, prof, n in spec:
                b = B(); h.revolve(b, p0, a, prof, G_DARK, n, cap0=G_DARK, cap1=G_DARK); out.append(b.finish('ww', sharp_deg=30))
            return out
        for nm in (f'gfair_{sn}', 'body'):
            o = bpy.data.objects.get(nm)
            if o is not None: h.cut(o, cutters(), solver='EXACT')


def gear_all(body):
    out = doors(body) + nose_leg() + main_leg(1) + main_leg(-1)
    wheel_wells(body)
    return out


def pose(objs, gear_down=True, doors_open=False):
    """Расставить подвижные части от позы файла: шасси выпущено или убрано (с цилиндрами), двери - по флагу."""
    M = pose_mats(gear_down, doors_open)
    for o in objs:
        if o.name in M: o.matrix_world = M[o.name] @ o.matrix_world
