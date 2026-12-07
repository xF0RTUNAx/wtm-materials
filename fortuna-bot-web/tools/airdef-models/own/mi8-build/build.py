# Ми-8 (АМТШ/МТВ) - свой вертолёт игры, ключ h_mi8. Свои меши: m8_geo.py (корпус, остекление), m8_det.py (винты, ЭВУ, фермы, детали), m8_gear.py (неубирающееся шасси).
# Запуск: M8_STAGE=1…3 Blender -b --factory-startup --python build.py [-- npz=путь blend=путь]. Окно Blender не открывается.
import sys, os, importlib, time
sys.dont_write_bytecode = True
HERE = '/Users/mark./Downloads/Воздушное превосходство/Модели/Свои/Ми-8'
sys.path.insert(0, '/Users/mark./wtm-materials/fortuna-bot-web/tools/airdef-models/own/_kit')
sys.path.insert(0, '/Users/mark./Downloads/Воздушное превосходство/Модели/Свои/_вертолёты_восток')
sys.path.insert(0, HERE)
import bpy
import numpy as np
import modelkit as mk
import hkit as h
import m8_geo as g

ARGS = dict(a.split('=', 1) for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) if '=' in a)
STAGE = int(os.environ.get('M8_STAGE', '9')); T0 = time.time()
h.setup(mk, 'M8')
OBJS = g.heli(STAGE)
if 'pose' in ARGS:
    import m8_gear as gr; gr.pose(OBJS, gear_down=ARGS['pose'] in ('down', 'open'), doors_open=ARGS['pose'] == 'open')
bpy.context.view_layer.update()
for o in OBJS: print(f'{o.name:22s} {h.tri_count(o):7d} тр.')
print('всего', sum(h.tri_count(o) for o in OBJS), 'тр., за', round(time.time() - T0, 1), 'с')
pts = [o.matrix_world @ v.co for o in OBJS for v in o.data.vertices]
print('габарит: X', round(min(p.x for p in pts), 3), round(max(p.x for p in pts), 3), 'Y', round(min(p.y for p in pts), 3), round(max(p.y for p in pts), 3), 'Z', round(min(p.z for p in pts), 3), round(max(p.z for p in pts), 3))
if 'npz' in ARGS:
    V = []; T = []; P = []
    for i, o in enumerate(OBJS):
        if o.name.startswith(('rotor', 'trotor')) and ARGS.get('rotors', '0') == '0': continue
        M = o.matrix_world; b0 = len(V); V += [tuple(M @ v.co) for v in o.data.vertices]
        for p in o.data.polygons:
            vs = list(p.vertices)
            for k in range(1, len(vs) - 1): T.append((b0 + vs[0], b0 + vs[k], b0 + vs[k + 1])); P.append(i)
    np.savez(ARGS['npz'], V=np.array(V, np.float32), T=np.array(T, np.int32), part=np.array(P, np.int32)); print('npz', ARGS['npz'])
if 'blend' in ARGS: bpy.ops.wm.save_as_mainfile(filepath=ARGS['blend']); print('blend', ARGS['blend'])
