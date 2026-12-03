# Облако диполей для «Авиа боя» и основной игры (Mark 2026-12-03: «в блендере собирать новые ЛТЦ/диполи»).
# Тысячи полосок фольги, кувыркающихся в воздухе: металл отражает солнце и небо - облако поблёскивает; между полосками - лёгкая серая
# дымка (мелкие обрывки и пыль пиропатрона). Облако полностью раскрыто; рост и таяние делает игра (cmfx.js).
#   blender -b --factory-startup -P tools/airdef-fx/ltc/chaff.py -- <папка> [кадров = 16] [кадр px = 256] [сэмплы = 64]
# Пишет <папка>/f_000.png… (RGBA 16 бит, обычная альфа) и meta.json.
# Цикл без шва: каждая полоска поворачивается за цикл ровно на k оборотов (k - целое), положение облака одно на все кадры.
import bpy, sys, os, json, math, random
import bmesh
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]
OUT = a[0]; NF = int(a[1]) if len(a) > 1 else 16; PX = int(a[2]) if len(a) > 2 else 256; SPP = int(a[3]) if len(a) > 3 else 64
os.makedirs(OUT, exist_ok=True)
F = 10.0                       # м: сторона кадра
NSTR = int(os.environ.get('CHAFF_N', '7000'))
SL, SW = 0.16, 0.016           # м: длина и ширина полоски (крупнее настоящих 1-2 см - иначе на 256 px их не видно)
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc.render.engine = 'CYCLES'
sys.path.insert(0, os.path.expanduser('~/Downloads/Воздушное превосходство/Модели/Свои/_инструменты'))
import gpu_setup; print('Cycles:', gpu_setup.use_gpu(sc), flush=True)
sc.cycles.samples = SPP; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 4
sc.render.resolution_x = sc.render.resolution_y = PX; sc.render.resolution_percentage = 100
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
try: sc.view_settings.view_transform = 'Standard'
except TypeError: pass
# небо (отражается в фольге) и солнце сверху-спереди: блики летят в камеру
w = bpy.data.worlds.new('небо'); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (0.42, 0.56, 0.8, 1); bg.inputs[1].default_value = 0.7
sd = bpy.data.lights.new('солнце', 'SUN'); sd.energy = 4.0; sd.angle = math.radians(1.5)
sun = bpy.data.objects.new('солнце', sd); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(50), 0, math.radians(-25))
cd = bpy.data.cameras.new('кам'); cd.type = 'ORTHO'; cd.ortho_scale = F
cam = bpy.data.objects.new('кам', cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -30, 0); cam.rotation_euler = (math.pi / 2, 0, 0)

def mat_nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    return m, nt
# фольга
fm, nt = mat_nodes('фольга')
bs = nt.nodes.new('ShaderNodeBsdfPrincipled'); bs.inputs['Base Color'].default_value = (0.86, 0.88, 0.9, 1)
bs.inputs['Metallic'].default_value = 1.0; bs.inputs['Roughness'].default_value = 0.22
o_ = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(bs.outputs[0], o_.inputs[0])

# облако: несколько сгустков + редкий широкий ореол; кромка уходит в ноль задолго до края кадра
rng = random.Random(5)
clumps = [(Vector((rng.gauss(0, 1.3), rng.gauss(0, 0.9), rng.gauss(0, 0.9))), rng.uniform(0.45, 1.3)) for _ in range(9)]  # неровное, рваное облако
ST = []
while len(ST) < NSTR:
    if rng.random() < 0.82:
        c, s = rng.choice(clumps); p = c + Vector((rng.gauss(0, s), rng.gauss(0, s), rng.gauss(0, s * 0.8)))
    else:
        p = Vector((rng.gauss(0, 1.9), rng.gauss(0, 1.9), rng.gauss(0, 1.6)))
    if p.length > F * 0.42: continue
    ax = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
    ST.append(dict(p=p, ax=ax, r0=Matrix.Rotation(rng.uniform(0, 6.283), 3, Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()),
                   k=rng.choice((1, 1, 2, 2, 3)) * rng.choice((-1, 1)), ph=rng.uniform(0, 6.283)))
strips = bpy.data.objects.new('диполи', bpy.data.meshes.new('диполи')); sc.collection.objects.link(strips); strips.data.materials.append(fm)
def build(t):
    bm = bmesh.new()
    for s in ST:
        R = Matrix.Rotation(s['ph'] + 2 * math.pi * s['k'] * t, 3, s['ax']) @ s['r0']
        u = R @ Vector((SL / 2, 0, 0)); v = R @ Vector((0, SW / 2, 0)); p = s['p']
        vs = [bm.verts.new(p - u - v), bm.verts.new(p + u - v), bm.verts.new(p + u + v), bm.verts.new(p - u + v)]
        bm.faces.new(vs)
    bm.to_mesh(strips.data); bm.free()

# дымка: шар, плотность - гаусс от центра × шум (рваная), серая, рассеивает солнце
bpy.ops.mesh.primitive_ico_sphere_add(radius=F * 0.46, subdivisions=3)
hz = bpy.context.active_object; hm, nt = mat_nodes('дымка')
tc = nt.nodes.new('ShaderNodeTexCoord'); nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.35; nz.inputs['Detail'].default_value = 5
nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
ln = nt.nodes.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; nt.links.new(tc.outputs['Object'], ln.inputs[0])
def m(op, x, y):
    n = nt.nodes.new('ShaderNodeMath'); n.operation = op
    for i, q in enumerate((x, y)):
        if isinstance(q, (int, float)): n.inputs[i].default_value = q
        else: nt.links.new(q, n.inputs[i])
    return n.outputs[0]
g = m('EXPONENT', m('MULTIPLY', m('POWER', m('DIVIDE', ln.outputs['Value'], 2.4), 2.0), -1.0), 0)
dens = m('MULTIPLY', m('MULTIPLY', g, m('POWER', m('MAXIMUM', m('SUBTRACT', nz.outputs[0], 0.3), 0.0), 1.4)), float(os.environ.get('CHAFF_HAZE', '1.2')))
pv = nt.nodes.new('ShaderNodeVolumePrincipled'); pv.inputs['Color'].default_value = (0.78, 0.8, 0.82, 1); pv.inputs['Anisotropy'].default_value = 0.3
nt.links.new(dens, pv.inputs['Density'])
o_ = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(pv.outputs[0], o_.inputs['Volume'])
hz.data.materials.append(hm)

for f in range(NF):
    build(f / NF)
    sc.render.filepath = os.path.join(OUT, f'f_{f:03d}.png')
    bpy.ops.render.render(write_still=True)
    print('кадр', f, flush=True)
json.dump(dict(frames=NF, px=PX, size=F, strips=NSTR, note='диполи: облако раскрыто, обычная альфа'), open(os.path.join(OUT, 'meta.json'), 'w'), ensure_ascii=False, indent=1)
print('готово', OUT, flush=True)
