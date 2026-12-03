# Головка горящей ЛТЦ для «Авиа боя» и основной игры (Mark 2026-12-03: «в блендере повторить ЛТЦ как на видео»).
# Эталон - запись Mark ~/Downloads/ScreenRecording_12-03-2026 21-06-03_1.mov: ослепительно белое ядро, короткий жёлто-оранжевый язык
# назад по полёту, искры, летящие от ядра и сносимые потоком назад; за ним - густой белый дым (дым рисует игра, plume.js MOTOR.flare).
#   blender -b --factory-startup -P tools/airdef-fx/ltc/flare.py -- <папка> [кадров = 16] [ширина кадра px = 256] [сэмплы = 48]
# Пишет <папка>/f_000.png… (RGBA 16 бит, свечение на чёрном: для сложения в игре) и meta.json.
# Кадр квадратный W×W м; ядро - на CY·W от верха, полёт - вверх (хвост - вниз). Камера сбоку, ортографическая.
# Цикл без шва: язык пламени - два слоя шума, бегущих назад со сдвигом по фазе на полцикла (вес - треугольник), искры - фаза по кругу.
import bpy, sys, os, json, math, random
import bmesh
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
OUT = a[0]; NF = int(a[1]) if len(a) > 1 else 16; PX = int(a[2]) if len(a) > 2 else 256; SPP = int(a[3]) if len(a) > 3 else 48
os.makedirs(OUT, exist_ok=True)
W = 3.0; H = W; CY = 0.3   # м: кадр квадратный (как клетки cmfx.js), ядро - на CY·W от верхнего края
HZ = H / 2 - CY * W              # высота ядра в кадре (центр кадра - 0)
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc.render.engine = 'CYCLES'
sys.path.insert(0, os.path.expanduser('~/Downloads/Воздушное превосходство/Модели/Свои/_инструменты'))
import gpu_setup; print('Cycles:', gpu_setup.use_gpu(sc), flush=True)
sc.cycles.samples = SPP; sc.cycles.use_denoising = False
sc.cycles.volume_step_rate = 0.5; sc.cycles.volume_max_steps = 512
sc.render.resolution_x = PX; sc.render.resolution_y = PX; sc.render.resolution_percentage = 100
sc.render.film_transparent = False  # прозрачная плёнка умножает свечение объёма на его (нулевую) альфу - снимаем на чёрном мире, для сложения альфа не нужна
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
try: sc.view_settings.view_transform = 'Standard'
except TypeError: pass
sc.view_settings.exposure = 0.0
w = bpy.data.worlds.new('чёрный'); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[1].default_value = 0.0
# камера: смотрит вдоль +Y, вверх - +Z
cd = bpy.data.cameras.new('кам'); cd.type = 'ORTHO'; cd.ortho_scale = H
cam = bpy.data.objects.new('кам', cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -20, 0); cam.rotation_euler = (math.pi / 2, 0, 0)

def mat_nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    return m, nt
def node(nt, t, **kw):
    n = nt.nodes.new(t)
    for k, v in kw.items(): setattr(n, k, v)
    return n
def math_(nt, op, x, y=None, v2=None):
    n = node(nt, 'ShaderNodeMath', operation=op)
    for i, s in enumerate((x, y)):
        if s is None: continue
        if isinstance(s, (int, float)): n.inputs[i].default_value = s
        else: nt.links.new(s, n.inputs[i])
    if v2 is not None: n.inputs[2].default_value = v2
    return n.outputs[0]

# ── ядро: маленькая сфера, ослепительно белая ──
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.07, location=(0, 0, HZ), segments=24, ring_count=12)
core = bpy.context.active_object; cm, nt = mat_nodes('ядро')
em = node(nt, 'ShaderNodeEmission'); em.inputs[0].default_value = (1, 0.97, 0.9, 1); em.inputs[1].default_value = 400
out = node(nt, 'ShaderNodeOutputMaterial'); nt.links.new(em.outputs[0], out.inputs[0]); core.data.materials.append(cm)
core.visible_shadow = False

# ── свечение и язык пламени: один объём (куб), шейдер считает от ядра ──
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, HZ))
vol = bpy.context.active_object; vol.scale = (W * 0.98, W * 0.98, 1.0)
# куб от верха кадра до низа: смещаем меш, чтобы начало координат объекта было в ядре
top, bot = H / 2 - HZ, -(HZ + H / 2)
for v in vol.data.vertices: v.co.z = top if v.co.z > 0 else bot
vol.scale = (W * 0.98, W * 0.98, 1.0)
vm, nt = mat_nodes('пламя')
tc = node(nt, 'ShaderNodeTexCoord'); sep = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
# объект масштабирован: координаты объекта в метрах = co * scale
X = math_(nt, 'MULTIPLY', sep.outputs[0], W * 0.98); Y = math_(nt, 'MULTIPLY', sep.outputs[1], W * 0.98); Z = sep.outputs[2]
r2 = math_(nt, 'ADD', math_(nt, 'MULTIPLY', X, X), math_(nt, 'MULTIPLY', Y, Y)); r = math_(nt, 'SQRT', r2)
R = math_(nt, 'SQRT', math_(nt, 'ADD', r2, math_(nt, 'MULTIPLY', Z, Z)))       # расстояние до ядра
A = math_(nt, 'MAXIMUM', math_(nt, 'MULTIPLY', Z, -1.0), 0.0)                    # отставание назад (хвост)
T = node(nt, 'ShaderNodeValue', label='время'); T.name = 'время'; T.outputs[0].default_value = 0.0
# шум, бегущий назад: два слоя со сдвигом полцикла, вес - треугольник (цикл без шва)
comb = node(nt, 'ShaderNodeCombineXYZ'); nt.links.new(X, comb.inputs[0]); nt.links.new(Y, comb.inputs[1]); nt.links.new(Z, comb.inputs[2])
FLOW = 1.6  # м за цикл
GAIN = float(os.environ.get('FLARE_GAIN', '3'))  # яркость объёма (на метр пути)
def layer(ph, wv):
    fr = math_(nt, 'FRACT', math_(nt, 'ADD', T.outputs[0], ph))
    ofs = node(nt, 'ShaderNodeCombineXYZ'); nt.links.new(math_(nt, 'MULTIPLY', fr, FLOW), ofs.inputs[2])
    p = node(nt, 'ShaderNodeVectorMath', operation='ADD'); nt.links.new(comb.outputs[0], p.inputs[0]); nt.links.new(ofs.outputs[0], p.inputs[1])
    nz = node(nt, 'ShaderNodeTexNoise', noise_dimensions='4D'); nz.inputs['Scale'].default_value = 1.6; nz.inputs['Detail'].default_value = 6
    nz.inputs['Roughness'].default_value = 0.62; nz.inputs['W'].default_value = wv; nt.links.new(p.outputs[0], nz.inputs['Vector'])
    wgt = math_(nt, 'SUBTRACT', 1.0, math_(nt, 'ABSOLUTE', math_(nt, 'SUBTRACT', 1.0, math_(nt, 'MULTIPLY', fr, 2.0))))
    return math_(nt, 'MULTIPLY', nz.outputs[0], wgt)
N = math_(nt, 'ADD', layer(0.0, 1.3), layer(0.5, 7.9))   # ≈ 0,5 ± шум
# язык: ширина растёт назад, яркость гаснет; кромка рваная - шум сдвигает радиус
wid = math_(nt, 'ADD', 0.07, math_(nt, 'MULTIPLY', math_(nt, 'POWER', A, 0.6), 0.16))
rn = math_(nt, 'DIVIDE', math_(nt, 'MULTIPLY', r, math_(nt, 'ADD', 0.55, N)), wid)
tongue = math_(nt, 'MULTIPLY', math_(nt, 'EXPONENT', math_(nt, 'MULTIPLY', math_(nt, 'MULTIPLY', rn, rn), -1.0)),
               math_(nt, 'EXPONENT', math_(nt, 'MULTIPLY', A, -2.6)))
tongue = math_(nt, 'MULTIPLY', tongue, math_(nt, 'POWER', math_(nt, 'MULTIPLY', N, 2.0), 2.2))            # клочья
tongue = math_(nt, 'MULTIPLY', tongue, math_(nt, 'SUBTRACT', 1.0, math_(nt, 'EXPONENT', math_(nt, 'MULTIPLY', A, -14.0))))  # не перед ядром
front = math_(nt, 'EXPONENT', math_(nt, 'MULTIPLY', math_(nt, 'POWER', math_(nt, 'DIVIDE', R, 0.13), 2.0), -1.0))  # горячая шапка вокруг ядра
halo = math_(nt, 'MULTIPLY', math_(nt, 'EXPONENT', math_(nt, 'MULTIPLY', math_(nt, 'POWER', math_(nt, 'DIVIDE', R, 0.32), 1.6), -1.0)), 0.035)
I = math_(nt, 'ADD', math_(nt, 'ADD', math_(nt, 'MULTIPLY', tongue, 1.0), math_(nt, 'MULTIPLY', front, 2.5)), halo)
# цвет по накалу: белый → жёлтый → оранжевый → бурый
cr = node(nt, 'ShaderNodeValToRGB'); nt.links.new(math_(nt, 'MINIMUM', math_(nt, 'MULTIPLY', I, 0.8), 1.0), cr.inputs[0])
el = cr.color_ramp.elements; el[0].position = 0.0; el[0].color = (0.35, 0.06, 0.01, 1); el[1].position = 1.0; el[1].color = (1, 0.98, 0.92, 1)
for p, c in ((0.15, (0.95, 0.32, 0.05, 1)), (0.4, (1.0, 0.62, 0.18, 1)), (0.7, (1.0, 0.86, 0.5, 1))): e = el.new(p); e.color = c
# чистое свечение объёма (узел «Излучение» в выход «Объём») + ничтожное поглощение: без плотности Cycles объём выбрасывает
emv = node(nt, 'ShaderNodeEmission'); nt.links.new(cr.outputs[0], emv.inputs[0]); nt.links.new(math_(nt, 'MULTIPLY', I, GAIN), emv.inputs[1])
ab = node(nt, 'ShaderNodeVolumeAbsorption'); ab.inputs['Density'].default_value = 1e-4
ad = node(nt, 'ShaderNodeAddShader'); nt.links.new(emv.outputs[0], ad.inputs[0]); nt.links.new(ab.outputs[0], ad.inputs[1])
out = node(nt, 'ShaderNodeOutputMaterial'); nt.links.new(ad.outputs[0], out.inputs['Volume'])
vol.data.materials.append(vm); vol.visible_shadow = False

# ── искры: полоски-«смазы» вдоль пути, фаза по кругу ──
rng = random.Random(7)
NS = 46
SP = []
for i in range(NS):
    k = rng.choice((1, 1, 2))           # сколько раз за цикл вылетает (каждый раз - своё направление)
    SP.append(dict(k=k, ph=rng.random(), dirs=[], life=[rng.uniform(0.18, 0.45) for _ in range(k)], b=rng.uniform(0.4, 1.0), w=rng.uniform(0.006, 0.011)))
    for j in range(k):
        th = math.acos(rng.uniform(-0.6, 1.0)); fi = rng.uniform(0, 2 * math.pi)  # чаще вбок и вперёд, поток сносит назад
        v = rng.uniform(1.2, 3.2)
        SP[-1]['dirs'].append(Vector((math.sin(th) * math.cos(fi), math.sin(th) * math.sin(fi), math.cos(th))) * v)
DRAG = 14.0   # м/с² - снос потоком назад (-Z)
sm, nt = mat_nodes('искры')
at = node(nt, 'ShaderNodeAttribute', attribute_name='b', attribute_type='GEOMETRY')
em = node(nt, 'ShaderNodeEmission'); em.inputs[0].default_value = (1.0, 0.62, 0.25, 1)
nt.links.new(math_(nt, 'MULTIPLY', at.outputs['Fac'], 9.0), em.inputs[1])
out = node(nt, 'ShaderNodeOutputMaterial'); nt.links.new(em.outputs[0], out.inputs[0])
spk = bpy.data.objects.new('искры', bpy.data.meshes.new('искры')); sc.collection.objects.link(spk); spk.data.materials.append(sm)
spk.visible_shadow = False
def build_sparks(t):
    bm = bmesh.new(); lay = bm.verts.layers.float.new('b')
    camdir = Vector((0, 1, 0))
    for s in SP:
        u = (t * s['k'] + s['ph']) % 1.0; j = int((t * s['k'] + s['ph']) // 1.0) % s['k']
        L = s['life'][j]; tt = u * L; v0 = s['dirs'][j]
        P = lambda q: Vector((0, 0, HZ)) + v0 * q + Vector((0, 0, -0.5 * DRAG * q * q))
        p1 = P(tt); p0 = P(max(0.0, tt - 0.03))
        br = s['b'] * (math.sin(math.pi * min(1.0, u * 1.15)) ** 0.7) * (1 - u) ** 0.5
        if br < 0.02: continue
        d = p1 - p0
        if d.length < 1e-4: d = Vector((0, 0, 1e-3))
        side = d.cross(camdir).normalized() * s['w']
        vs = [bm.verts.new(p0 - side), bm.verts.new(p0 + side), bm.verts.new(p1 + side), bm.verts.new(p1 - side)]
        for vv in vs: vv[lay] = br
        bm.faces.new(vs)
    me = spk.data; bm.to_mesh(me); bm.free()
    # атрибут b - на точки
    if 'b' not in me.attributes: pass

meta = dict(frames=NF, px=PX, w=W, h=H, cy=CY, note='ЛТЦ: ядро на cy·w от верха кадра, полёт - вверх')
for f in range(NF):
    t = f / NF
    vm.node_tree.nodes['время'].outputs[0].default_value = t
    build_sparks(t)
    sc.render.filepath = os.path.join(OUT, f'f_{f:03d}.png')
    bpy.ops.render.render(write_still=True)
    print('кадр', f, flush=True)
json.dump(meta, open(os.path.join(OUT, 'meta.json'), 'w'), ensure_ascii=False, indent=1)
print('готово', OUT, flush=True)
