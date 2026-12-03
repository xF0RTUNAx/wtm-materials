# Кадры flare.py / chaff.py → лист 4×4 в games/airdef/fx/ (<вид>2.webp и <вид>2_lo.webp вдвое меньше - для слабых; нужен cwebp): ЛТЦ - flare2 (свечение для сложения: RGB - цвет × яркость, A - яркость),
# диполи - chaff2 (обычная альфа). Края клетки растворяются (без швов раскадровки и «вырезанных» краёв).
#   /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 tools/airdef-fx/ltc/pack.py flare|chaff <папка кадров> [клетка px = 256]
import sys, os, glob
import numpy as np, OpenImageIO as oiio
kind, d = sys.argv[1], sys.argv[2]; CELL = int(sys.argv[3]) if len(sys.argv) > 3 else 256
FX = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../games/airdef/fx'))
fs = sorted(glob.glob(os.path.join(d, 'f_*.png')))[:16]
assert len(fs) == 16, f'нужно 16 кадров, есть {len(fs)}'
def rd(f):
    cfg = oiio.ImageSpec(); cfg.attribute('oiio:UnassociatedAlpha', 1)   # PNG Blender - прямая альфа, без умножения
    i = oiio.ImageInput.open(f, cfg); x = i.read_image(oiio.FLOAT); i.close(); return x
def fit(x):
    if x.shape[0] == CELL: return x
    b = oiio.ImageBufAlgo.resize(oiio.ImageBuf(x), roi=oiio.ROI(0, CELL, 0, CELL, 0, 1, 0, x.shape[2])); return b.get_pixels(oiio.FLOAT)
yy, xx = np.mgrid[0:CELL, 0:CELL]; u = (xx + 0.5) / CELL; v = (yy + 0.5) / CELL
sm = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
edge = sm(np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)) / 0.07)   # 7 % края - в ноль
sheet = np.zeros((CELL * 4, CELL * 4, 4), np.float32)
for i, f in enumerate(fs):
    x = fit(rd(f)); r, c = divmod(i, 4)
    if kind == 'flare':
        rgb = x[..., :3] * edge[..., None]; a = rgb.max(-1)
        cellv = np.concatenate([rgb, a[..., None]], -1)
    else:
        a = x[..., 3] * edge; rgb = x[..., :3]
        cellv = np.concatenate([rgb, a[..., None]], -1)
    sheet[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = cellv
import subprocess, tempfile
out = os.path.join(tempfile.mkdtemp(), f'{kind}2.png')
b = oiio.ImageBuf(np.clip(sheet, 0, 1)); b.specmod().attribute('oiio:UnassociatedAlpha', 1); b.write(out, 'uint8')
for suf, rs in (('', []), ('_lo', ['-resize', str(CELL * 2), str(CELL * 2)])):
    w = os.path.join(FX, f'{kind}2{suf}.webp')
    subprocess.run(['cwebp', '-quiet', '-q', '90', '-alpha_q', '90', '-exact', *rs, out, '-o', w], check=True)
    print(w, os.path.getsize(w) // 1024, 'КБ')
