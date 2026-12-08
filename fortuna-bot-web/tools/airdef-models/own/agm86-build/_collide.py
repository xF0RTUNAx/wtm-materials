# _collide.py — ход подвижных частей AGM-86: крылья 0…100 %, оперение (киль, стабилизаторы) 0…100 %, заборник 0…100 % - вместе и по одному.
# Касания BVH между частями (пары, где деталь по устройству уходит в корпус, не считаются: убранные крылья, стенки заборника в обтекателе, перо стабилизатора на опоре),
# плюс проверка, что убранные консоли целиком внутри корпуса и сложенные киль и стабилизаторы не входят в обшивку. → печать и _live/collide.json
import bpy, math, json, os
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HD = os.path.dirname(os.path.abspath(__file__)); _p = os.path.join(HD, 'build.py'); __file__ = _p
exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))
objs = [o for o in COL.objects if o.type == 'MESH']
def tree(o):
    m = o.matrix_world; return BVHTree.FromPolygons([m @ v.co for v in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons])
SKIP = set()
def skip(a, b_): SKIP.add((a, b_)); SKIP.add((b_, a))
skip('wing_r', 'wing_l'); skip('wing_r', 'body'); skip('wing_l', 'body')          # общая ось; консоли выходят из корпуса
skip('intake', 'body'); skip('stab_r', 'body'); skip('stab_l', 'body'); skip('body', 'body_lugs')
hits = {}
def check(tag, movers, prm):
    T = {o.name: tree(o) for o in objs}
    for n in movers:
        for o in objs:
            if o.name == n or (n, o.name) in SKIP: continue
            if T[n].overlap(T[o.name]): hits.setdefault(f'{tag}: {n} × {o.name}', []).append(round(prm, 2))
for i in range(21):
    f = i / 20; pose(f, 0, 0); check('крылья', ['wing_r', 'wing_l'], f)
    pose(0, f, 0); check('оперение', ['fin', 'stab_r', 'stab_l'], f)
    pose(0, 0, f); check('заборник', ['intake'], f)
    pose(f, f, f); check('вместе', [o.name for o in objs if o.name != 'body'], f)


def inside(p, margin=0.0):
    """точка внутри сечения корпуса на своём a (многоугольник ring)"""
    a = L / 2 - p.y
    if a < 0.0 or a > L: return False
    r = ring(a, 144); c = 0
    for q0, q1 in zip(r, r[1:] + r[:1]):
        if (q0.z > p.z) != (q1.z > p.z):
            x = q0.x + (q1.x - q0.x) * (p.z - q0.z) / (q1.z - q0.z)
            if x > p.x: c += 1
    if c % 2 == 0: return False
    return all((Vector((p.x, 0, p.z)) - Vector((q.x, 0, q.z))).length > margin for q in r) if margin else True


pose()
out_w = {n: sum(1 for v in bpy.data.objects[n].data.vertices if not inside(bpy.data.objects[n].matrix_world @ v.co, 0.004)) for n in ('wing_r', 'wing_l')}
print('УБРАННЫЕ КРЫЛЬЯ: вершин снаружи корпуса (зазор 4 мм)', out_w, flush=True)
for n in ('fin', 'stab_r', 'stab_l'):
    o = bpy.data.objects[n]; k = sum(1 for v in o.data.vertices if inside(o.matrix_world @ v.co))
    print('СЛОЖЕННОЕ', n, 'вершин внутри корпуса', k, flush=True)
for k, v in hits.items(): print('ПЕР', k, v[0], '…', v[-1], f'({len(v)})', flush=True)
print('ПЕРЕСЕЧЕНИЙ', len(hits), flush=True)
os.makedirs(os.path.join(HD, '_live'), exist_ok=True); json.dump(dict(hits=hits, wings_out=out_w), open(os.path.join(HD, '_live', 'collide.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
