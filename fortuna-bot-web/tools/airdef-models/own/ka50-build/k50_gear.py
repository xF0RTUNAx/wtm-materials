# k50_gear.py - убирающееся шасси Ка-50: носовая стойка с двумя колёсами назад в открытую нишу под кабиной,
# основные - назад-вверх в обтекатели-ниши на бортах (колесо наполовину в обшивке); выдвижные посадочные фары. Места - реф. 169-184, 195-206.
# Положение 0 = шасси выпущено (файл); клип уборки - t 0..1. Шарниры - точка, равноудалённая от оси колеса выпущенного и убранного (замеры реф.).
import math
import bpy
import bmesh
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_TYRE, G_COCK, G_SEAM, G_GLASS, G_LENS_W
from modelkit import B
import k50_geo as g

MAIN_R, MAIN_W = 0.285, 0.25                        # колесо основной стойки (реф. 183: Ø 0,57, ширина 0,25)
MAIN_E = (1.275, -1.27, 0.285)                     # ось колеса выпущенного (колея 2,55 м)
MAIN_T = (0.80, -2.08, 1.02)                       # ось убранного - в обтекателе-нише
NOSE_R, NOSE_W = 0.15, 0.13
P_NOSE = Vector((0.0, 3.75, 0.84)); NOSE_E = Vector((0.0, 3.49, 0.15))   # реф. 169 (стойка), 181 / 182 (колёса x ±0,15)
SEQ = dict(legs=(0.0, 1.0))
NDOOR_PART = 1.0
LAMP_Y, LAMP_X = 2.00, 0.26


def _ease(t, a, b): u = min(1.0, max(0.0, (t - a) / (b - a))); return u * u * (3 - 2 * u)


def seq_deg(name, t):
    D = g.PARTS.get(name)
    if not D or D.get('kind') == 'actuator': return None
    if name.startswith('gear'): return D['range'][1] * _ease(t, *SEQ['legs'])
    return None


def rmat(name, deg):
    D = g.PARTS[name]; T = D['pivot']; return Matrix.Translation(T) @ Matrix.Rotation(math.radians(deg), 4, D['axis']) @ Matrix.Translation(-T)


def act_mats(degs):
    out = {}
    for nm, D in g.PARTS.items():
        if D.get('kind') != 'actuator' or D['leg'] not in degs: continue
        A, E0 = D['mount'], D['end']; E = rmat(D['leg'], degs[D['leg']]) @ E0
        q = (E0 - A).rotation_difference(E - A).to_matrix().to_4x4()
        out[nm] = Matrix.Translation(A) @ q @ Matrix.Translation(-A) if D['role'] == 'c' else Matrix.Translation(E) @ q @ Matrix.Translation(-E0)
    return out


def seq_mats(t):
    out = {}; degs = {}
    for nm in g.PARTS:
        d = seq_deg(nm, t)
        if d is None: continue
        out[nm] = rmat(nm, d); degs[nm] = d
    out.update(act_mats(degs)); return out


def pose_mats(gear_down=True, doors_open=False):
    out = {}; degs = {}
    for nm, D in g.PARTS.items():
        if D.get('kind') == 'actuator': continue
        if nm.startswith('gear'): d = 0.0 if gear_down else D['range'][1]; degs[nm] = d
        elif nm.startswith('cdoor'): d = D['range'][1] if doors_open else 0.0
        else: continue
        out[nm] = rmat(nm, d)
    out.update(act_mats(degs)); return out


def actuator(base, A, E0, leg, rc, rr, mat_c=G_SKIN):
    D = g.PARTS[leg]; ds = []
    for i in range(25): ds.append(((rmat(leg, D['range'][1] * i / 24) @ E0) - A).length)
    dmin, dmax = min(ds), max(ds); Lc = dmin - 0.03; Lr = min(dmin - 0.02, max(dmax - Lc + 0.08, 0.15))
    if Lc + Lr - dmax < 0.04: print('ЦИЛИНДР', base, 'мало перекрытие', round(Lc + Lr - dmax, 3))
    d = (E0 - A).normalized(); out = []
    b = B(); h.tube(b, A, A + d * Lc, rc, mat_c, 14); h.tube(b, A - d * 0.02, A + d * 0.06, rc * 1.25, G_METAL, 14)
    h.tube(b, A + d * (Lc - 0.03), A + d * Lc, rc * 1.12, G_METAL, 14); out.append(h.outward(b.finish(base + '_c', sharp_deg=35)))
    b = B(); h.tube(b, E0, E0 - d * Lr, rr, G_METAL, 12); h.tube(b, E0 + d * 0.03, E0 - d * 0.04, rr * 1.5, G_METAL, 12); out.append(h.outward(b.finish(base + '_r', sharp_deg=35)))
    for o, role, pv in ((out[0], 'c', A), (out[1], 'r', E0)):
        g.PARTS[o.name] = dict(kind='actuator', role=role, leg=leg, mount=A.copy(), end=E0.copy(), pivot=pv.copy(), axis=Vector((0, 0, 1)), range=None,
                               note=f'{"корпус" if role == "c" else "шток"} цилиндра {base}: узел на корпусе {tuple(round(v, 3) for v in A)}, проушина на стойке {leg} {tuple(round(v, 3) for v in E0)}; телескоп')
    print('ЦИЛИНДР', base, 'ход', round(dmin, 3), '-', round(dmax, 3), 'корпус', round(Lc, 3), 'шток', round(Lr, 3))
    return out


def nose_leg():
    b = B(); ax = NOSE_E
    for sx in (1, -1): h.wheel(b, ax + Vector((sx * 0.15, 0, 0)), (sx, 0, 0), NOSE_R, NOSE_W, holes=5, n=28)
    h.tube(b, ax + Vector((-0.23, 0, 0)), ax + Vector((0.23, 0, 0)), 0.024, G_METAL, 12)
    h.oleo(b, P_NOSE + Vector((0, 0.0, -0.03)), ax + Vector((0, 0.02, 0.08)), 0.055, 0.038, frac=0.5)
    h.tube(b, ax + Vector((0, 0.02, 0.08)), ax, 0.035, G_METAL, 12)
    h.path_tube(b, [P_NOSE + Vector((0, 0.06, -0.20)), P_NOSE + Vector((0, 0.10, -0.38)), ax + Vector((0, 0.08, 0.13))], 0.014, G_METAL, 8)
    h.tube(b, P_NOSE + Vector((-0.11, 0, 0)), P_NOSE + Vector((0.11, 0, 0)), 0.04, G_METAL, 12)
    ob = h.outward(b.finish('gear_n', sharp_deg=35))
    v = NOSE_E - P_NOSE; ang = 170.0 - math.degrees(math.atan2(-v.z, v.y))     # от «вниз-вперёд» до «назад», на 10° ниже горизонтали: колёса полуутоплены, как на фото
    g.PARTS['gear_n'] = dict(pivot=P_NOSE.copy(), axis=Vector((-1, 0, 0)), range=(0.0, round(ang, 1)), note='носовая стойка: ось поперёк; плюс - колёса назад-вверх в нишу под кабиной (0 - выпущена)')
    return [ob] + actuator('gear_n_jack', P_NOSE + Vector((0, -0.72, 0.0)), P_NOSE + Vector((0, -0.04, -0.18)), 'gear_n', 0.030, 0.020, G_METAL)


def main_pivot(sx):
    """Шарнир основной стойки на борту (x 0,90, z 1,12 - реф. 173 / 176): y - из равенства расстояний до оси колеса выпущенного и убранного."""
    E = Vector((sx * MAIN_E[0], MAIN_E[1], MAIN_E[2])); T = Vector((sx * MAIN_T[0], MAIN_T[1], MAIN_T[2])); px, pz = sx * 0.90, 1.12
    a = (px - E.x) ** 2 + (pz - E.z) ** 2; c = (px - T.x) ** 2 + (pz - T.z) ** 2
    y = (c + T.y ** 2 - a - E.y ** 2) / (2 * (T.y - E.y)); return Vector((px, y, pz)), E, T


def main_leg(sx):
    sn = "r" if sx > 0 else "l"; nm = f'gear_{sn}'
    P, E, T = main_pivot(sx); inner = E + Vector((-sx * 0.17, 0, 0))
    b = B(); h.wheel(b, E, (sx, 0, 0), MAIN_R, MAIN_W, holes=6, n=40)
    h.tube(b, E + Vector((-sx * 0.05, 0, 0)), inner, 0.045, G_METAL, 12)
    h.rbox(b, inner + Vector((0, 0, 0.04)), 0.06, 0.11, 0.07, 0.02, G_METAL)
    h.oleo(b, P + Vector((sx * 0.02, 0.0, -0.04)), inner + Vector((0, 0.02, 0.08)), 0.07, 0.05, frac=0.55)        # амортстойка - сама стойка
    h.tube(b, P + Vector((0, 0.10, 0)), P - Vector((0, 0.10, 0)), 0.055, G_METAL, 12)
    h.path_tube(b, [P + Vector((sx * 0.05, 0.12, -0.25)), P + Vector((sx * 0.14, 0.16, -0.48)), inner + Vector((0, 0.10, 0.16))], 0.016, G_METAL, 8)   # шлиц-шарнир
    h.path_tube(b, [inner + Vector((0, 0.08, 0.0)), inner + Vector((sx * 0.06, 0.18, 0.0))], 0.01, G_DARK, 6)
    ob = h.outward(b.finish(nm, sharp_deg=35))
    a = E - P; tgt = T - P; axis = a.cross(tgt).normalized(); ang = math.degrees(a.angle(tgt))
    g.PARTS[nm] = dict(pivot=P.copy(), axis=axis, range=(0.0, round(ang, 1)), note='основная стойка: шарнир на борту; плюс - уборка назад-вверх в нишу-обтекатель (0 - выпущена)')
    b = B(); h.tube(b, P + axis * 0.12, P - axis * 0.12, 0.035, G_METAL, 10); h.rbox(b, P - Vector((sx * 0.06, 0, 0)), 0.05, 0.14, 0.10, 0.02, G_METAL)
    out = [ob, h.outward(b.finish(f'gmount_{sn}', sharp_deg=35))]
    print('ОСЬ', nm, 'P', tuple(round(v, 3) for v in P), 'ось', tuple(round(v, 3) for v in axis), 'ход', round(ang, 1), 'плечо', round(a.length, 3), round(tgt.length, 3))
    A = Vector((sx * 0.80, P.y + 0.62, 1.40)); E0 = P + (inner - P) * 0.45                                       # подкос-цилиндр уборки: от узла впереди к середине стойки
    out += actuator(f'gear_{sn}_ret', A, E0, nm, 0.05, 0.034)
    return out


def lamps(body):
    h.bvh_ready([body]); out = []; cuts = []; LZ = {}
    for sx in (1, -1):
        p, n = h.ray(Vector((sx * LAMP_X, LAMP_Y, 0.0)), Vector((0, 0, 1))); LZ[sx] = p.z
        for dy in (0.0, -0.07):
            b = B(); h.revolve(b, Vector((sx * LAMP_X, LAMP_Y + dy, p.z - 0.04)), (0, 0, 1), [(0.0, 0.103), (0.13, 0.103)], G_DARK, 28, cap0=G_DARK, cap1=G_DARK); cuts.append(b.finish('c3', sharp_deg=30))
    b = B(); h.rbox(b, (0, 3.12, 0.70), 0.24, 0.55, 0.20, 0.03, G_DARK); cuts.append(b.finish('c1', sharp_deg=30))                    # ниша носовой стойки (открытая)
    h.cut(body, cuts)
    for sx in (1, -1):
        b = B(); c = Vector((sx * LAMP_X, LAMP_Y, LZ[sx] - 0.004))
        h.revolve(b, c, (0, 0, 1), [(-0.012, 0.095), (0.04, 0.095), (0.05, 0.08), (0.05, 0.0)], G_SKIN, 24, cap0=G_SKIN)
        h.revolve(b, c + Vector((0, 0, 0.05)), (0, 0, 1), [(0, 0.078), (0.012, 0.06), (0.016, 0.0)], G_LENS_W, 24)
        lo = h.outward(b.finish(f'lamp_{"r" if sx > 0 else "l"}', sharp_deg=30)); out.append(lo)
        g.PARTS[lo.name] = dict(pivot=c + Vector((0, -0.095, -0.012)), axis=Vector((-1, 0, 0)), range=(0.0, 105.0), kind='lamp',
                                note='выдвижная посадочная фара: ось у задней кромки поперёк; плюс - головка выходит вниз-вперёд')
    return out


def _hull(spec):
    """Один гладкий вырез: выпуклая оболочка набора цилиндров (ход колеса или стойки), стенки - тёмный материал."""
    b = B()
    for p0, a, prof, n in spec: h.revolve(b, p0, a, prof, G_DARK, n, cap0=G_DARK, cap1=G_DARK)
    o = b.finish('ww', sharp_deg=30); me = o.data
    di = next(k for k, m in enumerate(me.materials) if m and m.name.endswith('_dark'))
    pts = [me.vertices[i].co.copy() for i in range(len(me.vertices))]
    bm = bmesh.new()
    for q in pts: bm.verts.new(q)
    bm.verts.ensure_lookup_table(); bmesh.ops.convex_hull(bm, input=list(bm.verts))
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for f in bm.faces: f.material_index = di; f.smooth = False
    m2 = bpy.data.meshes.new('ww')
    for m in me.materials: m2.materials.append(m)
    bm.to_mesh(m2); bm.free(); m2.validate(); o.data = m2; bpy.data.meshes.remove(me); return o


def _keep_largest(o):
    """Убрать обрезки (отдельные мелкие куски оболочки), оставшиеся после выреза."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); seen = set(); isl = []
    for f0 in bm.faces:
        if f0.index in seen: continue
        st = [f0]; cur = []; seen.add(f0.index)
        while st:
            f = st.pop(); cur.append(f)
            for e in f.edges:
                for f2 in e.link_faces:
                    if f2.index not in seen: seen.add(f2.index); st.append(f2)
        isl.append(cur)
    isl.sort(key=len, reverse=True); drop = [f for c in isl[1:] if len(c) < 0.25 * len(isl[0]) for f in c]
    print('ОБРЕЗКИ', o.name, [len(c) for c in isl[:6]], 'убрано граней', len(drop))
    if drop:
        bmesh.ops.delete(bm, geom=drop, context='FACES'); bm.to_mesh(o.data); o.data.update()
    bm.free()


def wheel_wells(body):
    """Ниши основных колёс в обтекателях и обшивке: гладкий вырез по объёму колеса на последней трети хода (с зазором) и паз стойки."""
    for sx in (1, -1):
        sn = 'r' if sx > 0 else 'l'; nm_ = f'gear_{sn}'; D = g.PARTS[nm_]; ax = Vector((sx * MAIN_E[0], MAIN_E[1], MAIN_E[2])); sw, sl = [], []
        for k in range(9):
            fr = 0.70 + 0.30 * k / 8
            M = rmat(nm_, D['range'][1] * fr); c = M @ ax; a = (M.to_3x3() @ Vector((sx, 0, 0))).normalized()
            sw.append((c - a * (MAIN_W / 2 + 0.13), a, [(0, MAIN_R + 0.035), (MAIN_W + 0.22, MAIN_R + 0.035)], 32))
            Pv = D['pivot']; ln = (c - Pv).length
            if fr >= 0.80: sl.append((Pv, (c - Pv).normalized(), [(0, 0.15), (ln, 0.15)], 16))       # паз стойки в обшивке
        g.INFO.setdefault('wheel_wells', {})[sn] = [round(v, 3) for v in rmat(nm_, D['range'][1]) @ ax]
        fo = bpy.data.objects.get(f'gfair_{sn}')
        if fo is not None:                                                            # колпак: один гладкий вырез - выпуклая оболочка всей стойки с колесом по всему ходу (+4 см)
            go = bpy.data.objects[nm_]; vs = [go.matrix_world @ v.co for v in go.data.vertices][::3]; pts = []
            for k in range(13):
                M = rmat(nm_, D['range'][1] * k / 12); pts += [M @ v for v in vs]
            c0 = sum(pts, Vector()) / len(pts)
            bm = bmesh.new()
            for q in pts: bm.verts.new(q + (q - c0).normalized() * 0.04)
            bm.verts.ensure_lookup_table(); bmesh.ops.convex_hull(bm, input=list(bm.verts))
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            me = bpy.data.meshes.new('gcut'); bm.to_mesh(me); bm.free(); co = bpy.data.objects.new('gcut', me); bpy.context.scene.collection.objects.link(co)
            h.cut(fo, [co]); _keep_largest(fo)
        for nm in ('body',):
            o = bpy.data.objects.get(nm)
            if o is None: continue
            for solver in ('EXACT', 'MANIFOLD'):
                n0 = len(o.data.polygons); keep = o.data.copy()
                h.cut(o, [_hull(sw), _hull(sl)], solver=solver)
                if len(o.data.polygons) > n0 * 0.5: bpy.data.meshes.remove(keep); break
                old = o.data; o.data = keep; bpy.data.meshes.remove(old); print('ВЫРЕЗ', nm, solver, 'съел обшивку - откат')
            else: raise RuntimeError('вырез ниши ' + nm)
            if nm.startswith('gfair'): _keep_largest(o)


def gear_all(body):
    out = lamps(body) + nose_leg() + main_leg(1) + main_leg(-1)
    wheel_wells(body)
    return out


def pose(objs, gear_down=True, doors_open=False):
    M = pose_mats(gear_down, doors_open)
    for o in objs:
        if o.name in M: o.matrix_world = M[o.name] @ o.matrix_world
