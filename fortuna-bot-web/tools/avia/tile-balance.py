# баланс плиток «Авиа: лето»: g - усиление яркостного рисунка (к общему контрасту), k - доля цветового разброса (гасит пёстрые)
# запуск: /usr/bin/python3 tools/avia/tile-balance.py "<Текстуры Авиа боя>/атласы/png" games/airdef/ground-tiles-avia.js (после каждой пересборки атласов)
import sys, json, re, numpy as np
from PIL import Image
png, js = sys.argv[1], sys.argv[2]
src = open(js).read(); i = src.index('{'); obj = json.loads(src[i:src.rindex('}') + 1])
for key, a, tL in (('n', 'av_n_c_lo', 0.33), ('f', 'av_f_c_lo', 0.28)):
  im = np.asarray(Image.open(f'{png}/{a}.png').convert('RGB')).astype(np.float32) / 255; S = im.shape[0] // 4; m = S // 16
  for t in range(16):
    y, x = divmod(t, 4); c = im[y*S+m:(y+1)*S-m, x*S+m:(x+1)*S-m] ** 2; r = c / c.reshape(-1, 3).mean(0); L = r.mean(2)
    ch = np.abs(r / np.maximum(L, 1e-3)[..., None] - 1).mean()
    obj[key][t]['g'] = round(float(np.clip(tL / L.std(), 0.5, 1.6)), 3); obj[key][t]['k'] = round(float(np.clip(0.05 / max(ch, 1e-3), 0.3, 1.0)), 3)
open(js, 'w').write(src[:i] + json.dumps(obj, ensure_ascii=False) + src[src.rindex('}') + 1:])
print([(e['name'], e['g'], e['k']) for e in obj['n']]); print([(e['name'], e['g'], e['k']) for e in obj['f']])
