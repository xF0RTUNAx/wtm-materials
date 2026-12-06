# Версия файлов мира «Авиа боя» (Mark 2026-12-06: на телефоне аэродромы «проваливались» - браузер держал прежний height.bin
# из кэша R2 сутки). Пишет в world.json поле bv - хэш height/water/cover/crop; stand.js просит их с ?b=<bv>, world.json - с версией модулей.
# Запускать после любой пересборки мира (world-bake.js, выравнивание площадок): python3 tools/avia/world-ver.py [папка мира]
import hashlib, json, sys, pathlib
d = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'games/airdef/avia/world-provence')
h = hashlib.sha1()
for n in ('height.bin', 'water.bin', 'cover.bin', 'crop.bin'):
    p = d / n
    if p.exists(): h.update(p.read_bytes())
W = json.loads((d / 'world.json').read_text())
W['bv'] = h.hexdigest()[:10]
txt = json.dumps(W, ensure_ascii=False, indent=1)
(d / 'world.json').write_text(txt + '\n')
print('bv', W['bv'])
