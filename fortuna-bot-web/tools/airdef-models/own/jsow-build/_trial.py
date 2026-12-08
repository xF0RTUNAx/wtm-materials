# _trial.py — проба окраски JSOW (Cycles на видеокарте, без запекания): рабочая сетка + детальная копия + фаски 4 мм (как запекутся в нормали);
#   кадры с ракурсов картинок Mark и крупные планы → _проба/*.png; листы «картинка | проба» - _compare.py. JSW_SHOTS, JSW_SAMPLES, JSW_WEAR.
#   Окраска - по мировым координатам в раскрытой позе (как запекание); в кадрах «сложена» трафареты консолей могут съехать - после запекания их нет.
import bpy, os, sys, math
from mathutils import Vector
HD = os.path.dirname(os.path.abspath(__file__))
for f in ('build.py', 'hi.py', 'jsw_paint.py'):
    _p = os.path.join(HD, f); __file__ = _p; exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))
sys.path.insert(0, os.path.join(HD, '..', '_инструменты')); import gpu_setup
print('Cycles:', gpu_setup.use_gpu(sc), flush=True)
apply_paint(VAR_JSW, int(os.environ.get('JSW_WEAR', '1')))
sc.render.engine = 'CYCLES'; sc.cycles.samples = int(os.environ.get('JSW_SAMPLES', '64')); sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = float(os.environ.get('JSW_EXP', '-0.5'))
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
D = (1.0,); F = (0.0,)                                                                      # раскрыта / сложена (на пилоне)
SH = [('t1_как_01', D, (-2.6, 4.4, 2.2), (0, -0.3, 0.0), 32, (1600, 900)),
      ('t2_как_03', D, (-2.3, -4.2, 2.0), (0, -0.4, 0.0), 32, (1600, 1000)),
      ('t3_как_04', D, (-2.0, 4.0, 2.6), (0, -0.6, 0.0), 30, (1600, 1000)),
      ('t4_как_05', D, (1.4, 3.6, 0.9), (0, 0.6, 0.0), 30, (1600, 1600)),
      ('t5_как_07', F, (4.2, -1.6, 0.9), (0, 0.0, 0.0), 32, (1600, 870)),
      ('t6_как_06', F, (-7.5, 0.0, 0.0), (0, 0.0, 0.0), 42, (1600, 420)),
      ('c1_нос', D, (-1.1, 2.7, 0.5), (0, 1.4, 0.0), 40, (1500, 1000)),
      ('c2_седло_сложена', F, (-0.9, 0.9, 1.0), (0, -0.1, 0.18), 40, (1500, 1000)),
      ('c3_хвост', D, (-0.9, -3.0, 0.6), (0, -1.75, -0.03), 40, (1500, 1000)),
      ('c4_крыло_корень', D, (-1.0, 0.8, 0.9), (-0.2, -0.1, 0.15), 40, (1500, 1000)),
      ('c5_снизу', D, (-1.4, 1.2, -1.4), (0, -0.2, -0.1), 34, (1500, 1000))]
_only = os.environ.get('JSW_SHOTS'); SH = [x for x in SH if not _only or x[0] in _only.split(',')]
for name, ps, pos, tgt, lens, res in SH:
    pose(*ps)
    cam.location = Vector(pos); cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True); print('снимок', name, flush=True)
print('проба готова', flush=True)
