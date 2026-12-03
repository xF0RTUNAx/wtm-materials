# Кадры fire.py → лист 4×4 в games/airdef/fx/fire2.webp (+ fire2_lo.webp вдвое меньше - для слабых; нужен cwebp).
# Клетка - кадр 1 : 3 (пробоина - у верхнего края, хвост - вниз). RGB - пламя (свечение для сложения, sRGB), A - дым (прямая альфа).
# Края клетки растворяются (без швов раскадровки).
#   /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 tools/airdef-fx/fire/pack.py <папка кадров> [ширина клетки px = 128]
import sys, os, glob, subprocess, tempfile
import numpy as np, OpenImageIO as oiio
d = sys.argv[1]; CW = int(sys.argv[2]) if len(sys.argv) > 2 else 128; CH = CW * 3
FX = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../games/airdef/fx'))
fs = sorted(glob.glob(os.path.join(d, 'f_*.png')))[:16]
assert len(fs) == 16, f'нужно 16 кадров, есть {len(fs)}'
def rd(f):
    cfg = oiio.ImageSpec(); cfg.attribute('oiio:UnassociatedAlpha', 1)
    i = oiio.ImageInput.open(f, cfg); x = i.read_image(oiio.FLOAT); i.close()
    if x.shape[1] != CW: x = oiio.ImageBufAlgo.resize(oiio.ImageBuf(x), roi=oiio.ROI(0, CW, 0, CH, 0, 1, 0, x.shape[2])).get_pixels(oiio.FLOAT)
    return x
yy, xx = np.mgrid[0:CH, 0:CW]; u = (xx + 0.5) / CW; v = (yy + 0.5) / CH
sm = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
edge = sm(np.minimum(u, 1 - u) / 0.1) * sm(np.minimum(v, 1 - v) / 0.03)
sheet = np.zeros((CH * 4, CW * 4, 4), np.float32)
for i, f in enumerate(fs):
    F = rd(f); S = rd(f.replace('/f_', '/s_')); r, c = divmod(i, 4)
    cell = np.concatenate([np.clip(F[..., :3], 0, 1) * edge[..., None], (S[..., 3] * edge)[..., None]], -1)
    sheet[r * CH:(r + 1) * CH, c * CW:(c + 1) * CW] = cell
out = os.path.join(tempfile.mkdtemp(), 'fire2.png')
b = oiio.ImageBuf(np.clip(sheet, 0, 1)); b.specmod().attribute('oiio:UnassociatedAlpha', 1); b.write(out, 'uint8')
for suf, rs in (('', []), ('_lo', ['-resize', str(CW * 2), str(CH * 2)])):
    w = os.path.join(FX, f'fire2{suf}.webp')
    subprocess.run(['cwebp', '-quiet', '-q', '90', '-alpha_q', '90', '-exact', *rs, out, '-o', w], check=True)
    print(w, os.path.getsize(w) // 1024, 'КБ')
