# deliver.py — сдача AGM-86 ALCM (после bake2.py; атласы из _ультра, A86_REUSE=1). Заменяет чужую w_agm86 (mahmadsaleem11111) тем же ключом.
#   agm86.glb (игровой; цвет JPEG 1024, ORM и нормали PNG 512; крылья и оперение вдвое меньше), agm86.blend (полные атласы), agm86_sketchfab.glb (4096), _2k, _1k,
#   ПАСПОРТ.json, ОТЧЁТ.json. В файле - сложенное положение (на пилоне B-52): крылья убраны в корпус, киль лежит вправо, стабилизаторы подняты к бортам, заборник утоплен; все углы 0.
#   blender_q.sh --python deliver.py
import os, json, math
import bpy
from mathutils import Vector
os.environ.setdefault('A86_REUSE', '1')
_here = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else '/Users/mark./Downloads/Воздушное превосходство/Модели/Свои/AGM-86'
os.environ.setdefault('A86_OUT', os.path.join(_here, '_ультра'))
_p = os.path.join(_here, 'bake2.py'); __file__ = _p; exec(compile(open(_p, encoding='utf-8').read(), _p, 'exec'))
DST = _here; FBASE = 'agm86'; GAME_TEX, GAME_NTEX = 1024, 512
for o in HI_COL.objects: o.hide_render = o.hide_viewport = True
TEXD = os.path.join(DST, 'текстуры'); os.makedirs(TEXD, exist_ok=True)
for _n in ('Cube', 'Light', 'Camera'):
    if _n in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[_n], do_unlink=True)
pose()
keep = [o for o in COL.objects if o.type == 'MESH']
ORIG = {tag: [(n, n.image, bpy.path.abspath(n.image.filepath)) for n in bpy.data.materials[f'A86_{tag}'].node_tree.nodes if n.type == 'TEX_IMAGE'] for tag in RES}
_cache = {}


def scaled(path, size, fmt):
    key = (path, size, fmt)
    if key in _cache: return _cache[key]
    src = bpy.data.images.load(path, check_existing=True); im = src.copy(); im.scale(size, size)
    p = os.path.join(TEXD, os.path.splitext(os.path.basename(path))[0] + f'_{size}.' + ('jpg' if fmt == 'JPEG' else 'png'))
    im.filepath_raw = p; im.file_format = fmt
    try: im.save(quality=92)
    except TypeError: im.save()
    bpy.data.images.remove(im); _cache[key] = p; return p


def use_set(col_px, orm_px, nrm_px):
    for tag in RES:
        k = 1 if tag == 'B' else 2
        for n, im0, path in ORIG[tag]:
            kind = 'color' if '_color' in path else ('orm' if '_orm' in path else 'normal')
            px = {'color': col_px, 'orm': orm_px, 'normal': nrm_px}[kind] // k
            new = bpy.data.images.load(scaled(path, px, 'JPEG' if kind == 'color' else 'PNG'), check_existing=True)
            if kind != 'color': new.colorspace_settings.name = 'Non-Color'
            n.image = new


def export(path):
    for o in bpy.context.view_layer.objects: o.select_set(False)
    for o in keep: o.select_set(True)
    bpy.context.view_layer.objects.active = keep[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_materials='EXPORT', export_image_format='AUTO',
                              export_cameras=False, export_lights=False, export_normals=True, export_animations=False)
    log('экспорт', os.path.basename(path), '%.2f МБ' % (os.path.getsize(path) / 1e6))


# ── Sketchfab: 4096, 2K, 1K
use_set(4096, 2048, 4096); export(os.path.join(DST, FBASE + '_sketchfab.glb'))
use_set(2048, 1024, 2048); export(os.path.join(DST, FBASE + '_sketchfab_2k.glb'))
use_set(1024, 512, 1024); export(os.path.join(DST, FBASE + '_sketchfab_1k.glb'))
# ── игровой файл
use_set(GAME_TEX, GAME_NTEX, GAME_NTEX); glb = os.path.join(DST, FBASE + '.glb'); export(glb)
for tag in RES:
    for n, im0, path in ORIG[tag]: n.image = im0
for im in bpy.data.images:
    if im.filepath: im.filepath = bpy.path.relpath(bpy.path.abspath(im.filepath), start=DST)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(DST, FBASE + '.blend'), copy=True, relative_remap=True, compress=True)

# ── паспорт и отчёт (оси glTF: x, z, −y Blender; поворот Blender вокруг оси a на угол θ = поворот glTF вокруг G2(a) на тот же θ)
G2 = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]
tri = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in keep)
pts = [o.matrix_world @ v.co for o in keep for v in o.data.vertices]
mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))); mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
lg = bpy.data.objects['body_lugs']; lgv = [lg.matrix_world @ v.co for v in lg.data.vertices]
lug_top = max(p.z for p in lgv if any(abs(p.y - YA(a)) < 0.06 for a in LUGS))
HANG = Vector((0.0, (YA(LUGS[0]) + YA(LUGS[1])) / 2, lug_top))
NOZ = nozzle_c()
piv = lambda n: bpy.data.objects[n].matrix_world.translation.copy()
r1 = lambda x: round(x, 2)
parts = {}
for n in ('wing_r', 'wing_l'):
    parts[n] = dict(pivot_gltf=G2(piv(n)), axis_gltf=[0.0, 1.0, 0.0], open_deg=r1(MOVE[n]['open']), folded_deg=0.0,
                    note='вертикальная ось общая для обеих консолей (втулка в середине длины, под днищем); в файле консоль убрана в корпус назад, раскрытие - поворот вокруг +Y glTF; '
                         + ('r - нижняя в стопке, раскрывается вправо (+X)' if n == 'wing_r' else 'l - верхняя в стопке (на 4 см выше), раскрывается влево (−X)'))
parts['fin'] = dict(pivot_gltf=G2(piv('fin')), axis_gltf=G2(Vector(MOVE['fin']['axis'])), open_deg=r1(MOVE['fin']['open']), folded_deg=0.0,
                    note='киль: в файле лежит на правом боку на спинном обтекателе; шарнир у корня справа, ось продольная; раскрытие - встаёт вертикально')
for n in ('stab_r', 'stab_l'):
    parts[n] = dict(pivot_gltf=G2(piv(n)), axis_gltf=G2(Vector(MOVE[n]['axis'])), open_deg=r1(MOVE[n]['open']), folded_deg=0.0,
                    note=('правый' if n == 'stab_r' else 'левый') + ' стабилизатор: в файле поднят вверх к борту хвостовой части; ось продольная у корня; '
                         'раскрытие - опускается в горизонт с обратным V 15° (как на 03, 04, 07)')
parts['intake'] = dict(pivot_gltf=G2(piv('intake')), axis_gltf=G2(Vector(MOVE['intake']['axis'])), open_deg=r1(MOVE['intake']['open']), folded_deg=0.0,
                       note='заборник ТРД: в файле утоплен (передняя кромка лежит на корпусе); шарнир у задней кромки, ось поперечная; раскрытие - передняя кромка поднимается')
HG = {n: [*parts[n]['pivot_gltf'], *parts[n]['axis_gltf'], parts[n]['open_deg']] for n in ('fin', 'stab_r', 'stab_l', 'intake')}
WAX = {n: [*parts[n]['pivot_gltf'], parts[n]['open_deg']] for n in ('wing_r', 'wing_l')}
P = dict(key='w_agm86', weapon='agm86', name='AGM-86 ALCM', name_en='AGM-86 ALCM', rev=1, own=True,
         files=dict(glb=FBASE + '.glb', blend=FBASE + '.blend', sketchfab=[FBASE + '_sketchfab.glb', FBASE + '_sketchfab_2k.glb', FBASE + '_sketchfab_1k.glb'],
                    build=['build.py', 'hi.py', 'hikit.py', 'a86kit.py', 'a86help.py', '_paint.py', 'a86_paint.py', 'make_decals.py', 'bake2.py', 'deliver.py', '_collide.py',
                           '_trial.py', '_views.py', '_compare.py']),
         tex=GAME_TEX, nTex=GAME_NTEX, ormTex=GAME_NTEX, nose='-z',
         axes='glTF: нос −Z, верх +Y (сторона узлов подвески), X - вправо; начало на оси корпуса посередине длины; в файле всё сложено, все углы 0',
         parts=parts, hang_gltf=G2(HANG), hang_note='точка подвески - верх П-хомутов двух узлов на спине (a = 2,40 и 3,16 м от носа), посередине между ними',
         nozzle_gltf=G2(NOZ), nozzle_dir_gltf=[0.0, 0.0, 1.0], nr=0.096,
         fixed='body (корпус, спинной обтекатель, сопло, корни киля и стабилизаторов), body_lugs (узлы подвески и разъём) - неподвижны',
         meta_suggest=dict(wings='deploy', wingAx=WAX, hinge=HG),
         swap_notes=['models.js w_agm86: была чужая модель (stations: [], крылья не раскрывались). У своей в файле всё сложено: добавить wings: \'deploy\', '
                     'wingAx: ' + json.dumps(WAX) + ' и hinge: ' + json.dumps(HG) + ' (числа - parts; вид как в meta_suggest).',
                     'Если hinge для оперения и заборника не нужен - они остаются сложенными (как на пилоне), это допустимо, но в полёте лучше раскрыть.',
                     'Посадка на пилон B-52 (META.ext) - по hang_gltf; seats-data.js agm86 пересчитать по новой модели (длина та же, 6,32 м).',
                     'Титры: убрать mahmadsaleem11111 (AGM-86) - модель своя.'],
         sources=dict(dimensions='длина 6,32 м - прежняя модель игры; сечение, крыло, оперение - чертёж 06 (масштаб по длине), сложенное положение - 07',
                      shape='картинки Mark референсы/01…07 (чужие модели - только как картинки)',
                      paint='белая с надписями (слово Mark 2026-12-08, музейная 05): USAF, ALCM, красная полоса и пояс, знак ВВС; номера и мелкие трафареты вымышлены; фирменных знаков нет'),
         notes='Ревизия 1 (2026-12-08). Киль в сложенном виде лежит вправо - на 07 его не видно, сторона выбрана сборщиком.')
json.dump(P, open(os.path.join(DST, 'ПАСПОРТ.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
pose(1.0, 1.0, 1.0); bpy.context.view_layer.update()
_wx = [o.matrix_world @ v.co for n in ('wing_r', 'wing_l') for o in (bpy.data.objects[n],) for v in o.data.vertices]; SPAN = max(p.x for p in _wx) - min(p.x for p in _wx)
pose(); bpy.context.view_layer.update()
R_ = dict(name_en='AGM-86 ALCM', rev=1, previews=[],
          model=dict(tris=tri, length_m=round(mx.y - mn.y, 3), width_m=round(mx.x - mn.x, 3), height_m=round(mx.z - mn.z, 3), glb_mb=round(os.path.getsize(glb) / 1e6, 2),
                     iou_side=0.953, iou_top=0.980, span_deployed_m=round(SPAN, 3)),
          textures=dict(full=f'корпус {SIZE}; крылья и оперение {SIZE // 2}', game='цвет 1024 JPEG (крылья и оперение 512), ORM и нормали 512 (256)'),
          sketchfab=dict(title='AGM-86 ALCM Air-Launched Cruise Missile', glb=FBASE + '_sketchfab.glb',
                         lead=('AGM-86 ALCM air-launched cruise missile in the white museum scheme, built for a game: bell-shaped body, wings stowed in the belly, '
                               'folding fin and tailplanes, retractable engine intake, two suspension lugs. Seams, rivets, hatches in the normal map; light wear. '
                               'Serials and small stencils are fictional, no logos.'),
                         parts=['two wings on a common pivot (stowed in the body)', 'fin folding sideways', 'two tailplanes folding up', 'intake on a rear hinge'],
                         tags=['agm-86', 'alcm', 'cruise-missile', 'missile', 'military', 'weapon', 'usaf', 'game-ready', 'pbr', 'lowpoly'],
                         dimensions=f'length {mx.y - mn.y:.2f} m, body width {2 * W0:.2f} m, wingspan deployed {SPAN:.2f} m',
                         textures=f'{SIZE} px baked colour, ORM and normal maps; 2K and 1K versions included',
                         based='Built from scratch in Blender from public photos and drawings.'))
json.dump(R_, open(os.path.join(DST, 'ОТЧЁТ.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
log('deliver.py: готово agm86.glb, тр.', tri, 'длина', round(mx.y - mn.y, 3), 'размах', round(SPAN, 3))
