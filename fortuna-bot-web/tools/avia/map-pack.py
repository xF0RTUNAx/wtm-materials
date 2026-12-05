# «Авиа бой»: подложка карты avia/map_provence.webp - квадрат зоны боя ±play (world.json) из world-provence: классы покрытия с тенью рельефа
# (палитра - как preview.png в world-real.py), 1024 × 1024. Запускать после world-real.py dem (Mark 2026-12-05: аэродромы по АР - старый Оранж
# остался на подложке серым прямоугольником).   /usr/bin/python3 tools/avia/map-pack.py
import json, os, numpy as np
from PIL import Image
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/airdef/avia/')
W = json.load(open(D + 'world-provence/world.json')); N, HALF, ST, PLAY = W['n'], W['half'], W['step'], W['play']
H = np.fromfile(D + 'world-provence/height.bin', '<u2').reshape(N, N).astype(np.float32) / 10 - 500
C = np.fromfile(D + 'world-provence/cover.bin', np.uint8).reshape(N, N)
gx, gz = np.gradient(H, ST); sh = np.clip(0.75 + (-gx * 0.6 + gz * 0.6) * 1.5, 0.3, 1.3)
pal = np.array([[30, 60, 110], [50, 90, 140], [200, 190, 150], [150, 160, 90], [50, 90, 45], [140, 130, 120], [240, 240, 245], [90, 110, 80], [170, 170, 170], [150, 120, 110], [120, 125, 80], [190, 170, 100]], np.float32)
img = (pal[C] * sh[..., None]).clip(0, 255).astype(np.uint8)
a = int(round((HALF - PLAY) / ST)); b = N - a
Image.fromarray(img[a:b, a:b]).resize((1024, 1024), Image.LANCZOS).save(D + 'map_provence.webp', quality=82, method=6)
print('map_provence.webp', os.path.getsize(D + 'map_provence.webp') // 1024, 'КБ')
