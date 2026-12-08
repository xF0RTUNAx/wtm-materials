# _collide.py — ход крыльев JSOW 0…100 % (21 шаг): касания BVH консолей с корпусом, седлом (без пальца оси - втулки на нём по устройству),
# друг с другом и с рулями; проверка, что убранные консоли не выходят за борта корпуса шире чем на 2 см (хвостовая часть уже) → печать и _live/collide.json
import bpy, math, json, os
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HD = os.path.dirname(os.path.abspath(__file__)); _p = os.path.join(HD, 'build.py'); __file__ = _p
exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))
objs = [o for o in COL.objects if o.type == 'MESH']
STEEL = next(i for i, m in enumerate(bpy.data.objects['body_saddle'].data.materials) if m and m.name.startswith('JSW_steel'))
def tree(o, skip_mat=None):
    m = o.matrix_world; P = [tuple(p.vertices) for p in o.data.polygons if skip_mat is None or p.material_index != skip_mat]
    return BVHTree.FromPolygons([m @ v.co for v in o.data.vertices], P)
hits = {}
for i in range(21):
    f = i / 20; pose(f)
    T = {o.name: tree(o, STEEL if o.name == 'body_saddle' else None) for o in objs}
    for n in ('wing_r', 'wing_l'):
        for o in objs:
            if o.name == n or (n == 'wing_l' and o.name == 'wing_r'): continue
            if T[n].overlap(T[o.name]): hits.setdefault(f'{n} × {o.name}', []).append(round(f, 2))
pose()
over = {}
for n in ('wing_r', 'wing_l'):
    o = bpy.data.objects[n]; k = 0
    for v in o.data.vertices:
        p = o.matrix_world @ v.co; a = L / 2 - p.y
        if abs(p.x) > interp(TW, max(0.0, min(L, a))) + 0.02: k += 1
    over[n] = k
print('УБРАННЫЕ КРЫЛЬЯ: вершин шире корпуса > 2 см', over, flush=True)
for k, v in hits.items(): print('ПЕР', k, v[0], '…', v[-1], f'({len(v)})', flush=True)
print('ПЕРЕСЕЧЕНИЙ', len(hits), flush=True)
os.makedirs(os.path.join(HD, '_live'), exist_ok=True); json.dump(dict(hits=hits, wings_over=over), open(os.path.join(HD, '_live', 'collide.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
