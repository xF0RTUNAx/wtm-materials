#!/usr/bin/env python3
# «Авиа бой»: встроить самолёт со сборки «уборка шасси + рули» (сборщики hawk21 / gear-west, схема МиГ-29 / Су-27СМ / F-16D / F-15E).
#   python3 tools/avia/av-plane.py <ключ игры> <база файлов> "<папка самолёта в Свои>"     напр.: e_su35 su35 "Су-35С"
# Делает то же, что вручную для первых четырёх (bd9aa979, acdc7a10):
#  1. <папка>/_уборка/<база>.glb → own/<база>_av.glb (самолёт с нишами и отдельными рулями), <база>_gear.glb → own/<база>_gear_av.glb,
#     ПАСПОРТ_рули.json и ПАСПОРТ_уборка.json → own/<база>-build/;
#  2. таблица клипа уборки: tools/airdef-models/gear-anim.js → models/<ключ>_gear_av.anim.json;
#  3. prepare.js: записи <ключ>_av (groups: surfGroups) и <ключ>_gear_av (groups: gearGroups) - копии записей <ключ> / <ключ>_gear;
#  4. models.js: ключ - в список самолётов «Авиа боя» (avModel / avGear), версии в GLB_V_OWN, рули (pivots + surf) - в AV_SURF;
#  5. сборка моделей (prepare.js) и сжатые текстуры (ktx-models.js, общие с основной моделью).
import json, os, re, shutil, subprocess, sys
KEY, BASE, DIR = sys.argv[1], sys.argv[2], sys.argv[3]
WEB = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(os.path.expanduser('~/Downloads/Воздушное превосходство/Модели/Свои'), DIR, '_уборка')
OWN = os.path.join(WEB, 'tools/airdef-models/own')
VER = sys.argv[4] if len(sys.argv) > 4 else '20261201a'
GB = os.environ.get('GB', BASE)  # имя файлов игры (own/<GB>.glb), если у сборщика другое: GB=e_mig31 … av-plane.py e_mig31 mig31 "МиГ-31БМ"
run = lambda *a: subprocess.run(a, cwd=WEB, check=True)
# 1. файлы
shutil.copy(os.path.join(SRC, BASE + '.glb'), os.path.join(OWN, GB + '_av.glb'))
shutil.copy(os.path.join(SRC, BASE + '_gear.glb'), os.path.join(OWN, GB + '_gear_av.glb'))
os.makedirs(os.path.join(OWN, GB + '-build'), exist_ok=True)
for f in ('ПАСПОРТ_рули.json', 'ПАСПОРТ_уборка.json'):
    if os.path.exists(os.path.join(SRC, f)): shutil.copy(os.path.join(SRC, f), os.path.join(OWN, GB + '-build', f))
# 2. клип
run('deno', 'run', '-A', 'tools/airdef-models/gear-anim.js', f'tools/airdef-models/own/{GB}_gear_av.glb', f'{KEY}_gear_av')
# растворение стоек, которые в нишу целиком не входят (Mark 2026-12-06, Су-7БМК): ПАСПОРТ_уборка.json fade {parts, t} → в таблицу клипа (avia/rig.js)
PU = os.path.join(SRC, 'ПАСПОРТ_уборка.json'); AJ = os.path.join(WEB, f'games/airdef/models/{KEY}_gear_av.anim.json')
if os.path.exists(PU):
    PJ = json.load(open(PU)); fd = PJ.get('fade'); A = json.load(open(AJ))
    if not fd and PJ.get('растворение'): r = PJ['растворение']; fd = {'parts': r['узлы'], 't': [round(x / A['dur'], 4) for x in r['уборка_с']]}  # запись сборщика: секунды клипа
    if fd:
        A['fade'] = fd; json.dump(A, open(AJ, 'w'), separators=(',', ':'), ensure_ascii=False); print(f'  растворение: {fd}')
# 3. prepare.js
p = os.path.join(WEB, 'tools/airdef-models/prepare.js'); s = open(p).read()
for src_key, dst_key, src_file, dst_file, extra in [(KEY, KEY + '_av', f'./own/{GB}.glb', f'./own/{GB}_av.glb', f", groups: surfGroups('{GB}')"),
                                                    (KEY + '_gear', KEY + '_gear_av', f'./own/{GB}_gear.glb', f'./own/{GB}_gear_av.glb', f", groups: gearGroups('{KEY}_gear_av')")]:
    if re.search(r'^  ' + re.escape(dst_key) + r': \{', s, re.M): continue
    m = re.search(r'^  ' + re.escape(src_key) + r': \{.*$', s, re.M); assert m, src_key
    body = m.group(0).split(' // ')[0].rstrip(); assert body.endswith('},'), src_key
    new = body.replace(src_key + ': {', dst_key + ': {', 1).replace(src_file, dst_file); assert dst_file in new, dst_key
    new = new[:-2].rstrip() + extra + ' }, // «Авиа бой»: ' + ('самолёт игрока с нишами шасси и рулями' if 'gear' not in dst_key else f'стойки и створки с клипом уборки (models/{dst_key}.anim.json)')
    s = s.replace(m.group(0), m.group(0) + '\n' + new, 1)
open(p, 'w').write(s)
# 4. models.js
p = os.path.join(WEB, 'games/airdef/models.js'); s = open(p).read()
m = re.search(r"for \(const k of \[([^\]]*)\]\) \{ if \(paintOn && META\[k\]\)", s); assert m
keys = [k.strip().strip("'") for k in m.group(1).split(',')]
if KEY not in keys: s = s.replace(m.group(0), m.group(0).replace(m.group(1), m.group(1) + f", '{KEY}'"), 1)
m = re.search(r"^(  e_su27_av: '[0-9a-z]+'.*?)( // «Авиа бой».*)$", s, re.M); assert m
line = m.group(1)
for k in (KEY + '_av', KEY + '_gear_av'):
    line = re.sub(r"(, )?" + re.escape(k) + r": '[0-9a-z]+'", '', line)
    line = line.rstrip(',') + f", {k}: '{VER}',"
s = s.replace(m.group(0), line + m.group(2), 1)
m = re.search(r"^const AV_SURF = (\{.*?\}); ", s, re.M); assert m
av = json.loads(m.group(1))
R = json.load(open(os.path.join(SRC, 'ПАСПОРТ_рули.json')))
keep = {k: v for k, v in av.get(KEY, {}).items() if k not in ('pivots', 'surf', 'surfParent')}  # свои поля игры (brakeGear у F-111F) - не терять при пересдаче
av[KEY] = {'pivots': R['pivots'], 'surf': R['surf'], **keep}
if R.get('surf_parent'): av[KEY]['surfParent'] = R['surf_parent']
s = s.replace(m.group(1), json.dumps(av, separators=(',', ':'), ensure_ascii=False), 1)
open(p, 'w').write(s)
# 5. сборка и текстуры
run('deno', 'run', '-A', 'tools/airdef-models/prepare.js', KEY + '_av')
run('deno', 'run', '-A', 'tools/airdef-models/prepare.js', KEY + '_gear_av')
run('deno', 'run', '-A', 'tools/airdef-models/ktx-models.js', KEY, KEY + '_gear', KEY + '_av', KEY + '_gear_av')
print(f'✓ {KEY}: встроен (модели {KEY}_av, {KEY}_gear_av, рулей {len(R["surf"])})')
