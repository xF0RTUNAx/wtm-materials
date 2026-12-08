# _trial.py — проба окраски AGM-86 (Cycles на видеокарте, без запекания): рабочая сетка + детальная копия + фаски 4 мм (как запекутся в нормали);
#   кадры с ракурсов картинок Mark и крупные планы → _проба/*.png; листы «картинка | проба» - _compare.py. A86_SHOTS, A86_SAMPLES, A86_WEAR.
#   Окраска - по мировым координатам в раскрытой позе (как запекание); в кадрах «сложена» надписи подвижных частей могут съехать - после запекания их нет.
import bpy, os, sys, math
from mathutils import Vector
HD = os.path.dirname(os.path.abspath(__file__))
for f in ('build.py', 'hi.py', 'a86_paint.py'):
    _p = os.path.join(HD, f); __file__ = _p; exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))
sys.path.insert(0, os.path.join(HD, '..', '_инструменты')); import gpu_setup
print('Cycles:', gpu_setup.use_gpu(sc), flush=True)
apply_paint(VAR_A86, int(os.environ.get('A86_WEAR', '1')))
sc.render.engine = 'CYCLES'; sc.cycles.samples = int(os.environ.get('A86_SAMPLES', '64')); sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = float(os.environ.get('A86_EXP', '-0.5'))
w = bpy.data.worlds.new('V_world'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
sky = nt.nodes.new('ShaderNodeTexSky')
try: sky.sky_type = 'NISHITA'
except Exception: pass
try: sky.sun_elevation = math.radians(32); sky.sun_rotation = math.radians(210); sky.sun_size = math.radians(1.0)
except Exception: pass
nt.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.075
for o in COL.objects:
    if o.type == 'MESH':
        bv = o.modifiers.new('bev', 'BEVEL'); bv.width = 0.004; bv.segments = 2; bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(35); bv.use_clamp_overlap = True
        try: bv.harden_normals = True
        except Exception: pass
cam = bpy.data.objects.new('V_cam', bpy.data.cameras.new('V_cam')); COL.objects.link(cam); sc.camera = cam; cam.data.clip_start = 0.01
OUT = os.path.join(HD, '_проба'); os.makedirs(OUT, exist_ok=True)
D = (1.0, 1.0, 1.0); F = (0.0, 0.0, 0.0)                                                    # раскрыта / сложена (на пилоне)
SH = [('t1_как_05', D, (-7.6, 0.7, 0.9), (0, -0.1, 0.0), 40, (1600, 800)),
      ('t2_как_01', D, (8.0, -0.6, 1.4), (0, 0.0, -0.1), 42, (1600, 900)),
      ('t3_как_02', D, (-4.6, 5.2, 3.6), (0, -0.3, 0.0), 34, (1600, 1000)),
      ('t4_как_03', D, (-6.2, 4.4, 1.2), (0, -0.3, 0.0), 34, (1600, 1000)),
      ('t5_как_04', D, (4.4, -5.8, 2.4), (0, 0.4, 0.0), 34, (1600, 1000)),
      ('t6_как_07_сложена', F, (3.4, 5.6, 2.6), (0, -0.2, 0.0), 34, (1600, 1000)),
      ('t7_сложена_сбоку', F, (-8.0, 0.0, 0.4), (0, 0.0, 0.05), 40, (1600, 700)),
      ('c1_нос', D, (-1.7, 3.9, 0.55), (0, 2.5, 0.0), 40, (1500, 1000)),
      ('c2_заборник_киль_знак', D, (-1.9, -0.5, 1.2), (0, -2.0, 0.25), 40, (1500, 1000)),
      ('c3_хвост_сопло', D, (-1.3, -4.9, 0.8), (0, -2.9, 0.1), 40, (1500, 1000)),
      ('c4_спина_узлы', F, (-1.1, 1.3, 1.6), (0, 0.4, 0.25), 40, (1500, 1000)),
      ('c5_крыло_сверху', D, (-2.4, -0.2, 1.8), (-1.1, -0.4, -0.15), 40, (1500, 1000)),
      ('c6_хвост_сложен', F, (-1.7, -4.7, 1.3), (0, -2.7, 0.2), 40, (1500, 1000)),
      ('c7_снизу_сложена', F, (-1.5, 0.9, -1.7), (0, -0.1, -0.25), 40, (1500, 1000)),
      ('c8_заборник_зад_раскрыт', D, (-0.75, -1.25, 0.95), (0, -1.85, 0.45), 40, (1500, 1000)),
      ('c9_заборник_зад_сложен', F, (-0.75, -1.25, 0.95), (0, -1.85, 0.40), 40, (1500, 1000))]
_only = os.environ.get('A86_SHOTS'); SH = [x for x in SH if not _only or x[0] in _only.split(',')]
for name, ps, pos, tgt, lens, res in SH:
    pose(*ps)
    cam.location = Vector(pos); cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True); print('снимок', name, flush=True)
print('проба готова', flush=True)
