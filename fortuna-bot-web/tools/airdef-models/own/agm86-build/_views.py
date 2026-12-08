# _views.py — рабочие кадры формы AGM-86 (Workbench, быстро): ортогональные силуэты для наложения на чертёж 06 (сбоку, сверху, спереди - раскрыта)
#   и общие виды в транспортном и раскрытом положении. → _проба/форма_*.png   A86_VIEWS=имена через запятую
import bpy, os, sys, math
from mathutils import Vector
HD = os.path.dirname(os.path.abspath(__file__))
_p = os.path.join(HD, 'build.py'); __file__ = _p; exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))
OUT = os.path.join(HD, '_проба'); os.makedirs(OUT, exist_ok=True)
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'BOTH'
try: sh.show_object_outline = True
except Exception: pass
sc.render.film_transparent = False
w = bpy.data.worlds.new('V'); sc.world = w; w.color = (0.85, 0.87, 0.9)
cam = bpy.data.objects.new('V_cam', bpy.data.cameras.new('V_cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_start = 0.01; cam.data.clip_end = 100
D, F = (1, 1, 1), (0, 0, 0)
SH = [  # имя, поза, позиция, цель, орто-масштаб (0 - перспектива, иначе ширина кадра, м), фокус, разрешение
    ('o_side', D, (12, 0, 0), (0, 0, 0.2), 7.0, 0, (1400, 800)),
    ('o_top', D, (0, 0, 12), (0, 0, 0), 7.0, 0, (1400, 1400)),
    ('o_front', D, (0, 12, 0.2), (0, 0, 0.2), 4.2, 0, (1200, 900)),
    ('o_rear', D, (0, -12, 0.2), (0, 0, 0.2), 4.2, 0, (1200, 900)),
    ('f_rear', F, (0, -12, 0.15), (0, 0, 0.15), 1.6, 0, (900, 900)),
    ('f_front', F, (0, 12, 0.1), (0, 0, 0.1), 1.6, 0, (900, 900)),
    ('f_side', F, (12, 0, 0), (0, 0, 0.1), 7.0, 0, (1400, 700)),
    ('f_bottom', F, (0, 0, -12), (0, 0, 0), 7.0, 0, (1400, 900)),
    ('p_dep', D, (5.5, 5.0, 2.8), (0, -0.4, 0), 0, 30, (1600, 1000)),
    ('p_dep_tail', D, (-2.2, -5.4, 1.6), (0, -2.6, 0.2), 0, 38, (1600, 1000)),
    ('p_fold', F, (5.5, 5.0, 2.8), (0, -0.4, 0), 0, 30, (1600, 1000)),
    ('p_fold_tail', F, (2.0, -5.2, 1.4), (0, -2.6, 0.2), 0, 38, (1600, 1000)),
    ('p_fold_under', F, (3.0, 3.5, -2.4), (0, -0.4, -0.1), 0, 30, (1600, 1000)),
    ('p_nose', D, (1.8, 4.6, 0.3), (0, 2.6, 0.0), 0, 40, (1600, 1000)),
]
_only = os.environ.get('A86_VIEWS'); SH = [x for x in SH if not _only or x[0] in _only.split(',')]
for name, ps, pos, tgt, ortho, lens, res in SH:
    pose(*ps)
    cam.location = Vector(pos); cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    if ortho: cam.data.type = 'ORTHO'; cam.data.ortho_scale = ortho
    else: cam.data.type = 'PERSP'; cam.data.lens = lens
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = os.path.join(OUT, 'форма_' + name + '.png'); bpy.ops.render.render(write_still=True); print('кадр', name, flush=True)
print('кадры готовы', flush=True)
