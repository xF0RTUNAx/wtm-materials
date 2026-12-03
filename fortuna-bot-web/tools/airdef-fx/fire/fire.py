# Пожар повреждённого самолёта (Mark 2026-12-03: «можно в блендере сделать пожар … при соответствующем повреждении в бою будет запускаться
# у нужной зоны самолёта этот пожар и дым»). Горящий двигатель или бак на лету: у пробоины - яркое жёлто-оранжевое ядро, назад поток рвёт
# турбулентный язык пламени на несколько метров, на конце пламя тонет в густом чёрном дыме. Дальше дым тянет игра (plane-damage.js, клубы следа).
#   blender -b --factory-startup -P tools/airdef-fx/fire/fire.py -- <папка> [кадров = 16] [ширина кадра px = 192] [сэмплы = 48]
# Пишет <папка>/f_000.png… - пламя (свечение на чёрном: для сложения) и s_000.png… - дым (обычная альфа, свой свет), meta.json.
# Кадр W×H м (вытянут по потоку), пробоина - на CY м от верха, полёт - вверх (хвост - вниз). Камера сбоку, ортографическая.
# Цикл без шва: шум бежит назад двумя слоями со сдвигом фазы на полцикла (вес - треугольник), как у ЛТЦ (ltc/flare.py).
import bpy, sys, os, json, math
a = sys.argv[sys.argv.index('--') + 1:]
OUT = a[0]; NF = int(a[1]) if len(a) > 1 else 16; PX = int(a[2]) if len(a) > 2 else 192; SPP = int(a[3]) if len(a) > 3 else 48
os.makedirs(OUT, exist_ok=True)
W, H, CY = 3.0, 9.0, 0.7          # м: кадр 1 : 3, пробоина - на 0,7 м от верхнего края
HZ = H / 2 - CY                    # высота пробоины в кадре (центр кадра - 0)
FLOW = 4.0                         # м за цикл: поток сносит пламя и дым назад
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc.render.engine = 'CYCLES'
sys.path.insert(0, os.path.expanduser('~/Downloads/Воздушное превосходство/Модели/Свои/_инструменты'))
import gpu_setup; print('Cycles:', gpu_setup.use_gpu(sc), flush=True)
sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 8; sc.cycles.volume_bounces = 2
sc.cycles.volume_step_rate = 0.5; sc.cycles.volume_max_steps = 768
sc.render.resolution_x = PX; sc.render.resolution_y = PX * 3; sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
try: sc.view_settings.view_transform = 'Standard'
except TypeError: pass
w = bpy.data.worlds.new('мир'); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
sd = bpy.data.lights.new('солнце', 'SUN'); sd.energy = 3.0; sd.angle = math.radians(2)
sun = bpy.data.objects.new('солнце', sd); sc.collection.objects.link(sun); sun.rotation_euler = (math.radians(40), math.radians(25), 0)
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
def M(nt, op, x, y=None):
    n = node(nt, 'ShaderNodeMath', operation=op)
    for i, s in enumerate((x, y)):
        if s is None: continue
        if isinstance(s, (int, float)): n.inputs[i].default_value = s
        else: nt.links.new(s, n.inputs[i])
    return n.outputs[0]
def box(name):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0)); o = bpy.context.active_object; o.name = name
    for v in o.data.vertices: v.co.x *= W * 0.98; v.co.y *= W * 0.98; v.co.z *= H * 0.98   # координаты объекта - в метрах
    o.location.z = 0; o.visible_shadow = False
    return o
# общая часть материала: координаты от пробоины, отставание назад A, радиус r, шум N (бежит назад, цикл без шва)
def base(nt, scale, w1, w2, warp=0.0):
    tc = node(nt, 'ShaderNodeTexCoord'); sep = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
    X, Y = sep.outputs[0], sep.outputs[1]; Z = M(nt, 'SUBTRACT', sep.outputs[2], HZ)
    A = M(nt, 'MAXIMUM', M(nt, 'MULTIPLY', Z, -1.0), 0.0)
    T = node(nt, 'ShaderNodeValue'); T.name = 'время'
    comb = node(nt, 'ShaderNodeCombineXYZ'); nt.links.new(X, comb.inputs[0]); nt.links.new(Y, comb.inputs[1]); nt.links.new(Z, comb.inputs[2])
    def layer(ph, wv):
        fr = M(nt, 'FRACT', M(nt, 'ADD', T.outputs[0], ph))
        ofs = node(nt, 'ShaderNodeCombineXYZ'); nt.links.new(M(nt, 'MULTIPLY', fr, FLOW), ofs.inputs[2])
        p = node(nt, 'ShaderNodeVectorMath', operation='ADD'); nt.links.new(comb.outputs[0], p.inputs[0]); nt.links.new(ofs.outputs[0], p.inputs[1])
        nz = node(nt, 'ShaderNodeTexNoise', noise_dimensions='4D'); nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = 7
        nz.inputs['Roughness'].default_value = 0.6; nz.inputs['Distortion'].default_value = 0.4; nz.inputs['W'].default_value = wv; nt.links.new(p.outputs[0], nz.inputs['Vector'])
        wgt = M(nt, 'SUBTRACT', 1.0, M(nt, 'ABSOLUTE', M(nt, 'SUBTRACT', 1.0, M(nt, 'MULTIPLY', fr, 2.0))))
        # крупный изгиб языка: медленный шум (вектор) - язык мотает поперёк потока, сильнее к хвосту
        wz = node(nt, 'ShaderNodeTexNoise', noise_dimensions='4D'); wz.inputs['Scale'].default_value = 0.42; wz.inputs['Detail'].default_value = 2
        wz.inputs['W'].default_value = wv + 20; nt.links.new(p.outputs[0], wz.inputs['Vector'])
        ws_ = node(nt, 'ShaderNodeSeparateColor'); nt.links.new(wz.outputs['Color'], ws_.inputs[0])
        return M(nt, 'MULTIPLY', nz.outputs[0], wgt), M(nt, 'MULTIPLY', M(nt, 'SUBTRACT', ws_.outputs[0], 0.5), wgt), M(nt, 'MULTIPLY', M(nt, 'SUBTRACT', ws_.outputs[1], 0.5), wgt)
    l0, l1 = layer(0.0, w1), layer(0.5, w2)
    N = M(nt, 'ADD', l0[0], l1[0])
    amp = M(nt, 'MULTIPLY', M(nt, 'POWER', A, 0.9), warp)
    Xw = M(nt, 'ADD', X, M(nt, 'MULTIPLY', M(nt, 'ADD', l0[1], l1[1]), amp)); Yw = M(nt, 'ADD', Y, M(nt, 'MULTIPLY', M(nt, 'ADD', l0[2], l1[2]), amp))
    r = M(nt, 'SQRT', M(nt, 'ADD', M(nt, 'MULTIPLY', Xw, Xw), M(nt, 'MULTIPLY', Yw, Yw)))
    return X, Y, Z, r, A, N

# ── пламя: свечение объёма (на чёрном мире) ──
fire = box('пламя'); fm, nt = mat_nodes('пламя')
X, Y, Z, r, A, N = base(nt, 1.1, 1.3, 7.9, 1.1)   # язык мотает поперёк (не ровная струя форсажа)
wid = M(nt, 'ADD', 0.1, M(nt, 'MULTIPLY', M(nt, 'POWER', A, 0.75), 0.17))                 # язык шире назад
rn = M(nt, 'DIVIDE', M(nt, 'MULTIPLY', r, M(nt, 'ADD', 0.5, N)), wid)                       # кромка рваная
LEN = float(os.environ.get('FIRE_LEN', '2.2'))                                              # м: длина языка (затухание)
tongue = M(nt, 'MULTIPLY', M(nt, 'EXPONENT', M(nt, 'MULTIPLY', M(nt, 'MULTIPLY', rn, rn), -1.0)), M(nt, 'EXPONENT', M(nt, 'DIVIDE', A, -LEN)))
tongue = M(nt, 'MULTIPLY', tongue, M(nt, 'POWER', M(nt, 'MULTIPLY', N, 2.0), 4.0))           # языки и клочья: к хвосту рвётся на куски
tongue = M(nt, 'MINIMUM', M(nt, 'MAXIMUM', M(nt, 'MULTIPLY', M(nt, 'SUBTRACT', tongue, 0.09), 2.2), 0.0), 2.0)  # резкая кромка языков
tongue = M(nt, 'MULTIPLY', tongue, M(nt, 'SUBTRACT', 1.0, M(nt, 'EXPONENT', M(nt, 'MULTIPLY', A, -9.0))))  # перед пробоиной - нет
R = M(nt, 'SQRT', M(nt, 'ADD', M(nt, 'MULTIPLY', r, r), M(nt, 'MULTIPLY', Z, Z)))
src = M(nt, 'EXPONENT', M(nt, 'MULTIPLY', M(nt, 'POWER', M(nt, 'DIVIDE', R, 0.12), 2.0), -1.0))  # пробоина: самое горячее
I = M(nt, 'ADD', M(nt, 'MULTIPLY', tongue, 1.3), M(nt, 'MULTIPLY', src, 1.1))
cr = node(nt, 'ShaderNodeValToRGB'); nt.links.new(M(nt, 'MINIMUM', M(nt, 'MULTIPLY', I, 0.75), 1.0), cr.inputs[0])
el = cr.color_ramp.elements; el[0].position = 0.0; el[0].color = (0.25, 0.025, 0.0, 1); el[1].position = 1.0; el[1].color = (1.0, 0.93, 0.66, 1)
for p, c in ((0.18, (0.85, 0.16, 0.01, 1)), (0.42, (1.0, 0.42, 0.05, 1)), (0.7, (1.0, 0.7, 0.22, 1))): e = el.new(p); e.color = c
emv = node(nt, 'ShaderNodeEmission'); nt.links.new(cr.outputs[0], emv.inputs[0]); nt.links.new(M(nt, 'MULTIPLY', I, float(os.environ.get('FIRE_GAIN', '1.8'))), emv.inputs[1])
ab = node(nt, 'ShaderNodeVolumeAbsorption'); ab.inputs['Density'].default_value = 1e-4
ad = node(nt, 'ShaderNodeAddShader'); nt.links.new(emv.outputs[0], ad.inputs[0]); nt.links.new(ab.outputs[0], ad.inputs[1])
o_ = node(nt, 'ShaderNodeOutputMaterial'); nt.links.new(ad.outputs[0], o_.inputs['Volume']); fire.data.materials.append(fm)

# ── дым: густой чёрный, начинается в пламени, раздаётся назад (прозрачная плёнка, свет солнца и неба) ──
smk = box('дым'); smm, nt = mat_nodes('дым')
X, Y, Z, r, A, N = base(nt, 0.75, 3.1, 11.7, 0.9)
ws = M(nt, 'ADD', 0.12, M(nt, 'MULTIPLY', M(nt, 'POWER', A, 0.8), 0.15))
rs = M(nt, 'DIVIDE', M(nt, 'MULTIPLY', r, M(nt, 'ADD', 0.1, M(nt, 'MULTIPLY', N, 1.4))), ws)  # клубы: кромка сильно рвётся
born = M(nt, 'MINIMUM', M(nt, 'MAXIMUM', M(nt, 'DIVIDE', M(nt, 'SUBTRACT', A, 0.5), 1.6), 0.0), 1.0)  # дым густеет за пламенем
edge = M(nt, 'MINIMUM', M(nt, 'MAXIMUM', M(nt, 'DIVIDE', M(nt, 'SUBTRACT', H - CY - 0.3, A), 3.0), 0.0), 1.0)  # у нижнего края кадра - в ноль
dn = M(nt, 'MULTIPLY', M(nt, 'EXPONENT', M(nt, 'MULTIPLY', M(nt, 'MULTIPLY', rs, rs), -1.0)), M(nt, 'MULTIPLY', born, edge))
dn = M(nt, 'MULTIPLY', M(nt, 'MAXIMUM', M(nt, 'SUBTRACT', M(nt, 'MULTIPLY', dn, M(nt, 'POWER', M(nt, 'MULTIPLY', N, 2.0), 3.2)), 0.22), 0.0), float(os.environ.get('FIRE_SMOKE', '14')))  # порог: рваные клубы, а не гладкий конус
dn = M(nt, 'MULTIPLY', dn, M(nt, 'MULTIPLY', edge, edge))                                   # к краю кадра дым тает, а не обрывается
pv = node(nt, 'ShaderNodeVolumePrincipled'); pv.inputs['Color'].default_value = (0.05, 0.045, 0.04, 1); pv.inputs['Anisotropy'].default_value = 0.2
nt.links.new(dn, pv.inputs['Density'])
o_ = node(nt, 'ShaderNodeOutputMaterial'); nt.links.new(pv.outputs[0], o_.inputs['Volume']); smk.data.materials.append(smm)

def setT(t):
    for m in (fm, smm): m.node_tree.nodes['время'].outputs[0].default_value = t
for f in range(NF):
    setT(f / NF)
    # пламя: только оно, чёрный мир, плёнка непрозрачная (иначе свечение объёма умножается на нулевую альфу)
    fire.hide_render = False; smk.hide_render = True; sc.render.film_transparent = False; bg.inputs[1].default_value = 0.0
    sc.render.filepath = os.path.join(OUT, f'f_{f:03d}.png'); bpy.ops.render.render(write_still=True)
    # дым: только он, светлое небо для подсветки, прозрачная плёнка
    fire.hide_render = True; smk.hide_render = False; sc.render.film_transparent = True; bg.inputs[0].default_value = (0.55, 0.65, 0.85, 1); bg.inputs[1].default_value = 0.8
    sc.render.filepath = os.path.join(OUT, f's_{f:03d}.png'); bpy.ops.render.render(write_still=True)
    print('кадр', f, flush=True)
json.dump(dict(frames=NF, px=[PX, PX * 3], w=W, h=H, cy=CY, note='пожар: пробоина на cy м от верха, полёт - вверх; f - свечение (сложение), s - дым (альфа)'),
          open(os.path.join(OUT, 'meta.json'), 'w'), ensure_ascii=False, indent=1)
print('готово', OUT, flush=True)
