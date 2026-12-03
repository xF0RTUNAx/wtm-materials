# Просмотр кадров ЛТЦ/диполей: сложение на небе, на чёрном и на сером (ЛТЦ) или наложение по альфе (диполи), кадры в ряд.
#   /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 look.py <папка> <выход.png> [add|over] [масштаб = 1] [кадры через запятую]
import sys, glob, os
import numpy as np, OpenImageIO as oiio
d, outp = sys.argv[1], sys.argv[2]; mode = sys.argv[3] if len(sys.argv) > 3 else 'add'; k = float(sys.argv[4]) if len(sys.argv) > 4 else 1
fs = sorted(glob.glob(os.path.join(d, 'f_*.png')))
if len(sys.argv) > 5: fs = [fs[int(i)] for i in sys.argv[5].split(',')]
def rd(f):
    i = oiio.ImageInput.open(f); x = i.read_image(oiio.FLOAT); i.close(); return x
rows = []
for bgc in ((0.42, 0.58, 0.82), (0.05, 0.05, 0.06), (0.55, 0.55, 0.5)):
    cells = []
    for f in fs:
        im = rd(f); h, w = im.shape[:2]; bg = np.ones((h, w, 3)) * bgc
        c = bg + im[..., :3] if mode == 'add' else bg * (1 - im[..., 3:4]) + im[..., :3]
        cells.append(np.clip(c, 0, 1))
    rows.append(np.concatenate(cells, 1))
img = np.concatenate(rows, 0).astype(np.float32)
buf = oiio.ImageBuf(img)
if k != 1: buf = oiio.ImageBufAlgo.resize(buf, roi=oiio.ROI(0, int(img.shape[1] * k), 0, int(img.shape[0] * k), 0, 1, 0, 3))
buf.write(outp, 'uint8'); print(outp)
