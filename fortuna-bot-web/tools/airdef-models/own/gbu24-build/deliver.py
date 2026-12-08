# deliver.py (GBU-24, по образцу своей GBU-10) - сборка файлов из готовых карт.  G24_VAR=A|B [G24_FINAL=1] Blender -b gbu24_work.blend --python deliver.py
# Без G24_FINAL - только gbu24.glb для уровня 2 (пробная окраска). С G24_FINAL=1 - ещё файл для Sketchfab, .blend, превью, паспорт и отчёт.
import bpy, os, sys, math, json
from mathutils import Vector as V
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(bpy.data.filepath)); OUT = HERE; TX = os.path.join(HERE, 'tex'); MP = os.path.join(HERE, '_maps')
sys.path.insert(0, '/Users/mark./wtm-materials/fortuna-bot-web/tools/airdef-models/own/_kit'); import modelkit as mk
VAR = os.environ.get('G24_VAR', 'A'); FINAL = os.environ.get('G24_FINAL') == '1'; GAME_TEX, GAME_NTEX = int(os.environ.get('G24_GAME_TEX', '1024')), int(os.environ.get('G24_GAME_NTEX', '512'))
PJ = json.load(open(os.path.join(MP, 'parts.json'))); sc = bpy.data.scenes['GBU24']; col = bpy.data.collections['GBU24']; bpy.context.window_manager  # сцена уже открыта
mk.sc = sc; mk.col = col; mk.NAME = 'GBU24'; mk.S = PJ['S']; mk.X0 = PJ['X0']
objs = [o for o in col.objects if o.type == 'MESH']
PY = '/usr/bin/python3'


def lite(src, dst, px, q=None):
    code = f"import site,sys;sys.path.append(site.getusersitepackages());from PIL import Image;im=Image.open(r'''{src}''').convert('RGB');im=im.resize(({px},{px}),Image.LANCZOS) if im.size[0]!={px} else im;im.save(r'''{dst}'''{', quality=%d, subsampling=0, optimize=True' % q if q else ''})"
    os.system(f'{PY} -c "{code}"')


lite(f'{TX}/color_{VAR}.png', f'{TX}/game_color.jpg', GAME_TEX, 90); lite(f'{TX}/normal.png', f'{TX}/game_normal.png', GAME_NTEX)
if FINAL:
    lite(f'{TX}/color_{VAR}.png', f'{TX}/full_color.jpg', 4096, 92); lite(f'{TX}/normal.png', f'{TX}/full_normal.jpg', 4096, 92)


def atlas(cp, np_):
    ci = bpy.data.images.load(cp, check_existing=False); ni = bpy.data.images.load(np_, check_existing=False); ni.colorspace_settings.name = 'Non-Color'; ci.pack(); ni.pack()
    m = bpy.data.materials.get('G24_atlas') or bpy.data.materials.new('G24_atlas'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o_ = nt.nodes.new('ShaderNodeOutputMaterial'); pr = nt.nodes.new('ShaderNodeBsdfPrincipled'); tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = ci; tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = ni; nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tc.outputs['Color'], pr.inputs['Base Color']); nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs[0], pr.inputs['Normal']); nt.links.new(pr.outputs[0], o_.inputs[0]); pr.inputs['Metallic'].default_value = 0; pr.inputs['Roughness'].default_value = 0.6; pr.inputs['Specular IOR Level'].default_value = 0.3
    return m


for o in objs:
    for p in o.data.polygons: p.material_index = 0
PREV = []
if FINAL:
    m = atlas(f'{TX}/full_color.jpg', f'{TX}/full_normal.jpg')
    for o in objs: o.data.materials.clear(); o.data.materials.append(m)
    mk.MATS = [m]
    PREV = [os.path.basename(p) for p in mk.previews(OUT, views=[
        ('превью_1_общий.png', V((0, 0.05, 0)), (-0.75, 0.70, 0.42), 6.6),
        ('превью_2_сбоку.png', V((0, 0, 0)), (-1.0, 0.0, 0.06), 6.8),
        ('превью_3_хвост.png', V((0, -1.75, 0)), (-0.72, -0.62, 0.42), 2.2),
        ('превью_4_голова.png', V((0, 1.55, 0)), (-0.72, 0.60, 0.34), 2.1)])]
    os.makedirs(OUT + '/снимки', exist_ok=True)
    mk.previews(OUT + '/снимки', size=(1600, 900), views=[
        ('головка.png', V((0, 2.02, 0)), (-0.72, 0.55, 0.30), 0.9),
        ('проушины.png', V((0, -0.42, 0.16)), (-0.55, 0.05, 0.84), 1.7),
        ('поясок_и_рули.png', V((0, 1.20, 0)), (-0.9, 0.2, 0.4), 1.6),
        ('хвост_сверху.png', V((0, -1.75, 0.05)), (-0.15, -0.35, 1.0), 2.0)])
    # раскрытые крылья: отдельный снимок (в файле крылья сложены)
    for i, ph in enumerate(PJ['phi']):
        o = bpy.data.objects[f'wing{i + 1}']; o.rotation_mode = 'AXIS_ANGLE'; o.rotation_axis_angle = (math.radians(ph - PJ['fold'][str(ph)]), 0.0, -1.0, 0.0)
    bpy.context.view_layer.update()
    PREV += [os.path.basename(p) for p in mk.previews(OUT, views=[('превью_5_раскрыта.png', V((0, -0.6, 0)), (-0.62, -0.55, 0.42), 5.6)])]
    for i in range(4):
        o = bpy.data.objects[f'wing{i + 1}']; o.rotation_axis_angle = (0, 0, 0, 1); o.rotation_mode = 'XYZ'
    bpy.context.view_layer.update()
    mk.export(OUT + '/gbu24_sketchfab.glb', None)
m = atlas(f'{TX}/game_color.jpg', f'{TX}/game_normal.png')
for o in objs: o.data.materials.clear(); o.data.materials.append(m)
mk.export(OUT + '/gbu24.glb', OUT + '/gbu24.blend' if FINAL else None)
print('файл для игры', os.path.getsize(OUT + '/gbu24.glb') // 1024, 'КБ')
if FINAL:
    mk.YC = 535.0; mk.NOSE = 1.0; os.makedirs(OUT + '/проверка-чертежей', exist_ok=True)
    mk.silhouette_side(OUT + '/проверка-чертежей/модель_бок.png', (1920, 1080), (960.0, 540.0))
    col_ = {}
    try: col_ = json.load(open(os.path.join(MP, 'collide.json'), encoding='utf-8'))
    except Exception as e: print('нет итога столкновений', e)
    pts = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]; LEN = round(max(p.y for p in pts) - min(p.y for p in pts), 3); RB = PJ['rb']
    can_span = 2 * max(math.hypot((o.matrix_world @ v.co).x, (o.matrix_world @ v.co).z) for o in objs if o.name.startswith('canard') for v in o.data.vertices)
    wing_r = max(math.hypot(v.co.x, v.co.z) for v in bpy.data.objects['wing1'].data.vertices); wing_span = 2 * (PJ['r_h'] + wing_r)
    stow_w = max(p.x for p in pts) - min(p.x for p in pts); stow_h = max(p.z for p in pts) - min(p.z for p in pts)
    R = mk.passport(OUT + '/ПАСПОРТ.json', key='w_gbu24', weapon='gbu24', name='GBU-24 Paveway III', name_en='GBU-24 Paveway III', glb='gbu24.glb', blend='gbu24.blend', rev=1,
        build=['_mesh.py', 'build.py', '_collide.py', 'bake_maps.py', 'paint.py', 'deliver.py'], previews_=PREV,
        checks={'collide': col_},
        sketchfab={'title': 'GBU-24 Paveway III - Low Poly, Textured',
                   'lead': 'GBU-24 Paveway III - US laser-guided penetrator bomb on a BLU-109 body, with a glass-domed seeker, a brown guidance section, four canards and a folding tail. Hand-modelled low-poly exterior with baked wear, a yellow band, own stencils and a normal map. Canards and tail wings are separate objects on their real pivots; the wings are stowed flat in pairs as on a pylon and swing out into an X after release.',
                   'parts': ['glass seeker dome with the seeker head inside', 'guidance and control section with hatches and canard roots', 'four canards on their own shafts', 'BLU-109 body with strongback and two brass lugs', 'tail unit with strap and four hinge plates', 'four folding wings on long hinges'],
                   'tags': ['gbu-24', 'paveway iii', 'paveway', 'laser guided bomb', 'lgb', 'blu-109', 'bomb', 'aviation bomb', 'precision guided', 'military', 'weapon', 'lowpoly', 'game-ready', 'blender'],
                   'dimensions': f'length {LEN:.2f} m, body diameter {2 * RB:.2f} m, canard span {can_span:.2f} m, wing span {wing_span:.2f} m open',
                   'textures': '4096 px baked colour map and tangent-space normal map', 'glb': 'gbu24_sketchfab.glb'},
        notes=f'Ревизия 1 (2026-12-08): по картинкам Mark (референсы/). Все числа сняты с 07 (строго сбоку, 4,39 м = 1788 пикс.); крылья сложены парами в горизонталь по фото 01 и 02, раскрыты крестом по 05 и 08; окраска «Как на фото» (01): тёмно-оливковая БЧ с жёлтым пояском, светлые оливковые носок, переходник и рули, коричнево-красная средняя секция, тёмно-зелёная полоса на крыльях. Надписи свои. Для игры цвет {GAME_TEX}, нормали {GAME_NTEX}, для Sketchfab 4096.')
    R['model']['length_m'] = LEN; R['model']['span_m'] = round(stow_w, 3); R['model']['height_m'] = round(stow_h, 3); json.dump(R, open(OUT + '/ОТЧЁТ.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    pj = json.load(open(OUT + '/ПАСПОРТ.json', encoding='utf-8')); pj['tex'] = GAME_TEX; pj['nTex'] = GAME_NTEX
    G = lambda v: [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]                # в оси glTF: нос −Z, проушины +Y
    D_ = lambda ph: (math.cos(math.radians(ph)), 0.0, math.sin(math.radians(ph)))
    parts = {}
    for i, ph in enumerate(PJ['phi']):
        parts[f'canard{i + 1}'] = {'pivot_gltf': G(bpy.data.objects[f'canard{i + 1}'].location), 'axis_gltf': G(D_(ph)), 'range_deg': [-15, 15], 'note': 'передний руль, ось по радиусу креста ×, в файле 0'}
    for i, ph in enumerate(PJ['phi']):
        dl = ph - PJ['fold'][str(ph)]
        parts[f'wing{i + 1}'] = {'pivot_gltf': G(bpy.data.objects[f'wing{i + 1}'].location), 'axis_gltf': [0, 0, 1], 'range_deg': sorted([0, dl]), 'open_deg': dl,
                                 'note': f'хвостовое крыло на продольном шарнире у корня (ось вдоль бомбы, +Z glTF - к хвосту). В файле сложено в горизонталь (как на подвеске), раскрытие - поворот на {dl:+.0f}° вокруг оси, крылья встают крестом ×'}
    pj['parts'] = parts; pj['fixed'] = ['G24_seeker', 'G24_ccg', 'G24_body', 'G24_back', 'G24_lugs', 'G24_tail']
    pj['lug_top_gltf_y'] = round(PJ['lug_top'], 4)
    pj['suspension'] = {'lugs_gltf': [[0.0, round(PJ['lug_top'], 4), round(-ly, 4)] for ly in PJ['lug_y']], 'spacing_m': 0.762, 'mid_gltf': [0.0, round(PJ['lug_top'], 4), round(-(PJ['lug_y'][0] + PJ['lug_y'][1]) / 2, 4)],
                        'note': 'точки подвеса - верх перекладин двух проушин (стандарт 30 дюймов); между ними бомба прилегает к пилону гребнем-накладкой'}
    pj['swap_notes'] = ['Новый файл: Свои/GBU-24 своя/gbu24.glb вместо Свои/GBU-24/gbu24_game.glb (старую папку не трогать). Масштаб 1, нос −Z, верх (проушины) +Y, начало - середина длины на оси.',
                        f'Длина {LEN:.3f} м (прежняя 4,39). Габарит в сложенном виде {stow_w:.3f} × {stow_h:.3f} м (ширина × высота), размах раскрытых крыльев {wing_span:.3f} м, рулей {can_span:.3f} м.',
                        'Есть карта нормалей (nTex 512): в prepare.js включить нормали, цвет 1024.',
                        'Крылья: в models.js раскрытие рассчитано на вертикальную ось. Здесь ось продольная (glTF +Z через pivot_gltf): wing1 и wing3 +45°, wing2 и wing4 −45° (open_deg). Если игра не умеет продольную ось - оставить сложенными, как на подвеске.',
                        'seats-data.js: перезапустить посадку на пилоны (верх проушин lug_top_gltf_y, точки подвеса suspension.lugs_gltf).']
    json.dump(pj, open(OUT + '/ПАСПОРТ.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('deliver.py: готово', 'чистовой' if FINAL else 'проба', VAR)
