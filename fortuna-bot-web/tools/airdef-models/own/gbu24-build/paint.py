# paint.py (GBU-24) - покраска в пространстве текстуры, по образцу своей GBU-10: всё считается по положению в метрах, поэтому на швах развёртки цвет не рвётся.
#   /usr/bin/python3 paint.py      → tex/color_A.png и tex/normal.png. Цвета - по фото Mark 01 («Как на фото»): тёмно-оливковая БЧ с жёлтым пояском, светлые оливковые носок, переходник и рули, коричнево-красная средняя секция, тёмно-зелёная полоса на крыльях.
import json, math, os, site, sys
sys.path.append(site.getusersitepackages())
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); MP = os.path.join(HERE, '_maps'); TX = os.path.join(HERE, 'tex'); os.makedirs(TX, exist_ok=True)
VAR = sys.argv[1] if len(sys.argv) > 1 else 'A'; PJ = json.load(open(os.path.join(MP, 'parts.json'))); ZN = PJ['zones']; Z = {n: i for i, n in enumerate(ZN)}; S = PJ['S']; X0 = PJ['X0']
ld = lambda n: np.load(os.path.join(MP, n + '.npy'))
P0 = ld('pos') * 6 - 3; N0 = ld('nrm') * 2 - 1; ID0 = np.rint(ld('id0')[..., 0] * 32).astype(int) - 1; IDX = np.rint(ld('idx')[..., 0] * 32).astype(int) - 1; AOS0 = ld('aos')[..., 0]; AOL0 = ld('aol')[..., 0]; E0 = ld('edge')[..., 0]; NT0 = ld('nt'); W = P0.shape[0]
valid = IDX >= 0; idx = np.nonzero(valid); p = P0[idx]; n_ = N0[idx]; zid = IDX[idx]; aos = np.clip(AOS0[idx], 0, 1); aol = np.clip(AOL0[idx], 0, 1); edge = E0[idx]; N = len(p); print('текселей', N, 'заполнение', round(float((ID0 >= 0).mean()), 3))
n_ = n_ / np.maximum(np.linalg.norm(n_, axis=1, keepdims=True), 1e-6); x, y, z = p[:, 0], p[:, 1], p[:, 2]; nx, ny, nz = n_[:, 0], n_[:, 1], n_[:, 2]
px = X0 - y / S; rad = np.hypot(x, z); th = np.arctan2(x, z)                  # px - положение вдоль оси в пикселях референс_1; th - угол от верха к +X
rng = np.random.default_rng(10); VOL = rng.random((128, 128, 128), dtype=np.float32)
isz = lambda *names: np.isin(zid, [Z[k] for k in names])
srgb = lambda c: (np.array(c, np.float32) / 255.0) ** 2.2
sm = lambda a, e0, e1: (lambda t: t * t * (3 - 2 * t))(np.clip((a - e0) / (e1 - e0), 0, 1))
mix = lambda a, b, t: a + (b - a) * (t[:, None] if np.ndim(t) == 1 else t)
full = lambda c: np.broadcast_to(srgb(c), (N, 3)).astype(np.float32)


def vn(q):
    i = np.floor(q).astype(np.int32); t = q - i; t = t * t * (3 - 2 * t); i0 = i & 127; i1 = (i0 + 1) & 127
    v = lambda a, b, c: VOL[a[:, 0], b[:, 1], c[:, 2]]
    c00 = v(i0, i0, i0) * (1 - t[:, 0]) + v(i1, i0, i0) * t[:, 0]; c10 = v(i0, i1, i0) * (1 - t[:, 0]) + v(i1, i1, i0) * t[:, 0]; c01 = v(i0, i0, i1) * (1 - t[:, 0]) + v(i1, i0, i1) * t[:, 0]; c11 = v(i0, i1, i1) * (1 - t[:, 0]) + v(i1, i1, i1) * t[:, 0]
    return (c00 * (1 - t[:, 1]) + c10 * t[:, 1]) * (1 - t[:, 2]) + (c01 * (1 - t[:, 1]) + c11 * t[:, 1]) * t[:, 2]


def fbm(f, oct=4, seed=0.0, gain=0.5):
    q = p.astype(np.float32) * np.array(f, np.float32).reshape(-1, 3 if np.ndim(f) else 1) + seed * 17.13; a = 1.0; s = 0; w = 0
    for o in range(oct): s = s + vn(q + o * 31.7) * a; w += a; a *= gain; q = q * 2.03
    s = s / w; lo, hi = np.quantile(s[:: max(1, len(s) // 200000)], [0.01, 0.99]); return np.clip((s - lo) / (hi - lo), 0, 1)


thr = lambda a, cover: float(np.quantile(a[:: max(1, len(a) // 200000)], 1 - cover))
print('шумы'); bl1 = fbm(1.3, 3, 1); bl2 = fbm(5.0, 4, 2); bl3 = fbm(21, 4, 3); bl4 = fbm(62, 3, 4); fine = fbm(170, 2, 5)
crev = np.clip(1 - aos, 0, 1); occ = np.clip(1 - aol, 0, 1); convex = edge * sm(aos, 0.45, 0.8)
R_H = PJ['r_h']; PHI = PJ['phi']; FOLD = {float(k): v for k, v in PJ['fold'].items()}; RB = PJ['rb']; RG = PJ['rg']; radp = rad / S
D2 = lambda ph: (math.cos(math.radians(ph)), math.sin(math.radians(ph)))
# ═══ зоны по положению ═══
ol = isz('olive'); br = isz('brown'); can = isz('canard'); wng = isz('wing'); stb = isz('stub'); strap = isz('strap')
ccg_n = ol & (px < 100.5); ccg_a = ol & (px > 429.5) & (px < 517.5); ccg_l = ccg_n | ccg_a                 # светлые оливковые носок и переходник
war = ol & (px >= 517.5) & (px < 1385) & (rad > RG + 0.002); tailz = ol & (px >= 1385)
paintz = isz('olive', 'brown', 'canard', 'wing', 'stub', 'strap')
# у крыльев - своя система: от шарнира наружу (в файле крылья сложены в горизонталь)
wr = np.zeros(N, np.float32)
for ph in PHI:
    hx, hz = D2(ph); fx, fz = D2(FOLD[ph]); m_ = wng & (np.hypot(x - hx * R_H, z - hz * R_H) < 0.30) & (((x - hx * R_H) * fx + (z - hz * R_H) * fz) > -0.02)
    wr = np.where(m_, (x - hx * R_H) * fx + (z - hz * R_H) * fz, wr)
# ═══ основа: цвета сняты с фото 01 (солнце, сбоку): БЧ и хвост тёмно-оливковые, носок, переходник и рули светлее и зеленее, средняя секция коричнево-красная ═══
K = float(os.environ.get('G24_GAIN', '1.0'))
C_WAR, C_CCG, C_BRN, C_WING, C_STUB, C_STRAP = (122, 118, 96), (150, 158, 134), (184, 116, 88), (124, 121, 99), (118, 115, 94), (104, 102, 86)
BAND, STRIPE = (228, 190, 40), (58, 72, 50)
col = full(C_WAR).copy()
col = np.where(ccg_l[:, None], full(C_CCG), col); col = np.where(can[:, None], full(C_CCG), col); col = np.where(br[:, None], full(C_BRN), col)
col = np.where(wng[:, None], full(C_WING), col); col = np.where(stb[:, None], full(C_STUB), col); col = np.where(strap[:, None], full(C_STRAP), col)
col = col * (0.94 + 0.09 * bl1)[:, None] * (0.965 + 0.05 * bl2)[:, None] * (0.98 + 0.035 * fbm((70, 18, 70), 3, 6))[:, None]
# жёлтый поясок на оживале БЧ: x 648…668
band = war & (px >= 648) & (px <= 668); col = np.where(band[:, None], full(BAND) * (0.90 + 0.14 * bl3)[:, None], col)
# тёмно-зелёная полоса на крыльях: x 1585…1685
stripe = wng & (px >= 1585) & (px <= 1685); col = np.where(stripe[:, None], full(STRIPE) * (0.92 + 0.12 * bl3)[:, None], col)
# ═══ свои надписи: жёлтый трафарет по бортам БЧ и на переходнике ═══
FONT = '/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf'
if not os.path.exists(FONT): FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'


def stencil(lines, h_m, pad=0.2):
    k = 2400; fs = int(h_m * k); ft = ImageFont.truetype(FONT, fs); ws = [ft.getlength(s) for s in lines]; Wp = int(max(ws) + fs); Hp = int(len(lines) * fs * 1.28 + fs * 0.4); im = Image.new('L', (Wp, Hp), 0); d = ImageDraw.Draw(im)
    for i, s in enumerate(lines): d.text((fs * 0.5, fs * 0.2 + i * fs * 1.28), s, fill=255, font=ft)
    return np.asarray(im, np.float32) / 255, Wp / k, Hp / k


def project(mask, wm, hm, uu, vv):
    ix = ((uu / wm + 0.5) * mask.shape[1]).astype(np.int32); iy = ((0.5 - vv / hm) * mask.shape[0]).astype(np.int32); ok = (ix >= 0) & (ix < mask.shape[1]) & (iy >= 0) & (iy < mask.shape[0]); out = np.zeros(N, np.float32); out[ok] = mask[iy[ok], ix[ok]]; return out


TXT = [(['BOMB PEN 2000 LB', 'H-6  LOT 2412 - 8'], 1000.0, 0.0, 0.028, war), (['GBU-24 B/B', 'WAU-21  SN 4471'], 470.0, 0.0, 0.012, ccg_a), (['KEEP CLEAR', 'OF FINS'], 1450.0, 0.0, 0.016, tailz)]
st_all = np.zeros(N, np.float32)
for lines, xc, zc, hgt, zone_ in TXT:
    mk_, wm, hm = stencil(lines, hgt); yc = (X0 - xc) * S; zm = zc * S
    for sg in (-1, 1):                                                         # на борту −X нос слева, на +X справа: читается с обеих сторон
        m_ = project(mk_, wm, hm, (y - yc) * sg, z - zm) * ((x * sg) > 0.05) * zone_; st_all = np.maximum(st_all, m_)
col = mix(col, full((226, 200, 84)), st_all * (0.92 - 0.30 * sm(bl3, 0.5, 0.8)))
# табличка-ярлык на средней секции (своя, без текста): светлый прямоугольник с тёмной каймой
side = np.abs(nx) > 0.55; zs = z / S
plq = br & side & (px > 300) & (px < 340) & (zs > -6) & (zs < 8); plq_e = br & side & (px > 298.5) & (px < 341.5) & (zs > -7.5) & (zs < 9.5) & ~plq
col = np.where(plq[:, None], full((214, 204, 170)) * (0.9 + 0.12 * bl3)[:, None], col); col = np.where(plq_e[:, None], full((70, 52, 40)), col)
# ═══ износ: царапины и потёртости у проушин, по кромкам рулей и крыльев, редкие сколы до грунта и металла ═══
light = np.array((1.30, 1.28, 1.22), np.float32)
sc1 = np.abs(fbm((320, 36, 44), 2, 8) - 0.5); sc2 = np.abs(fbm((36, 290, 58), 2, 9) - 0.5); scr = np.maximum(1 - sm(sc1, 0.0, 0.006), 1 - sm(sc2, 0.0, 0.006)) * sm(bl2, 0.48, 0.78) * sm(bl1, 0.3, 0.65)
col = mix(col, col * light, scr * 0.40 * paintz)
lugz = np.zeros(N, np.float32)
for ly in PJ['lug_y']: lugz = np.maximum(lugz, (1 - sm(np.hypot(y - ly, (th) * rad * 1.6), 0.06, 0.16)) * (np.abs(th) < 0.9))
rub = (sm(convex * 9.0, 0.14, 0.48) * sm(bl3, 0.32, 0.64) + lugz * sm(bl3 * 0.6 + bl4 * 0.4, 0.45, 0.75) * 0.5) * paintz; col = mix(col, col * light, np.clip(rub, 0, 1) * 0.45)
chips_n = bl3 * 0.6 + bl4 * 0.4
edge_ch = sm(convex * 9.0, 0.45, 0.75) * sm(chips_n, 0.58, 0.64) * (1.0 - 0.4 * isz('canard', 'wing')); flat_ch = sm(chips_n + sm(bl1 * 0.5 + bl2 * 0.5, 0.45, 0.7) * 0.16, thr(chips_n, 0.0030), thr(chips_n, 0.0016))
chip = np.clip(np.maximum(edge_ch, flat_ch * 0.6) + lugz * sm(chips_n, 0.58, 0.64) * 0.35, 0, 1) * paintz * (~band)
metal = mix(full((168, 166, 160)), full((122, 120, 114)), bl4); col = mix(col, col * 0.78, sm(chip, 0.12, 0.42) * 0.8); col = mix(col, metal, sm(chip, 0.45, 0.75) * 0.6)
# ═══ остальные зоны: латунь, сталь, тёмное, стекло купола ═══
lg = full((172, 136, 86)) * (0.80 + 0.28 * bl4)[:, None] * (0.78 + 0.36 * sm(nz, -0.2, 0.9))[:, None]; lg = mix(lg, full((112, 90, 60)), sm(bl3 * 0.6 + crev * 0.4, 0.60, 0.85) * 0.45); col = np.where(isz('lug')[:, None], lg, col)
stl = full((104, 106, 104)) * (0.82 + 0.25 * bl3)[:, None] * (0.78 + 0.34 * sm(nz, -0.4, 0.9))[:, None]; col = np.where(isz('steel')[:, None], stl, col)
dk = full((38, 38, 36)) * (0.82 + 0.3 * bl3)[:, None]; col = np.where(isz('dark', 'seeker')[:, None], dk, col)
col = np.where(isz('lens')[:, None], full((30, 40, 70)), col)
gl_h = sm(nz * 0.6 + ny * 0.4, 0.25, 0.95); gl_s = sm(np.abs(nx), 0.80, 0.98)                 # стекло: тёмное, сверху и по краю нарисован блик неба
gl = mix(full((26, 30, 36)), full((132, 146, 162)), np.clip(sm(nz * 0.6 + ny * 0.4, 0.55, 0.98) * 0.8 + gl_s * 0.3, 0, 1)); col = np.where(isz('glass')[:, None], gl, col)
# донный торец хвоста и внутренняя трубка блока: темнее
rear = tailz & (px > 1792); col = np.where(rear[:, None], full((40, 40, 36)), col)
# ═══ лёгкая пыль и затенение в щелях (боеприпас со склада: без грязи) ═══
col = mix(col, col * np.array((0.86, 0.84, 0.80), np.float32), sm(fbm((3.2, 40, 40), 3, 12), 0.62, 0.88) * 0.25 * paintz * (~band))
col = mix(col, full((50, 46, 38)), np.clip(sm(crev, 0.30, 0.85) * 0.45 + sm(occ, 0.55, 0.9) * 0.08, 0, 0.6))
# ═══ запечённый свет: неярко, в игре свет ещё будет ═══
shade = (0.70 + 0.30 * aol ** 1.1) * (0.52 + 0.48 * aos ** 1.05) * (0.95 + 0.08 * sm(nz, -1, 1)); COL_L = col * shade[:, None] * K
# ═══ рельеф ═══
print('рельеф'); h = np.zeros(N, np.float32); h += (fine - 0.5) * 0.05e-3 + (bl4 - 0.5) * 0.06e-3
h -= sm(chip, 0.3, 0.6) * 0.35e-3; h -= scr * 0.12e-3 * paintz
groove = lambda d, w, dep: -dep * (1 - sm(np.abs(d), w * 0.5, w))
ccgz = ol | br
lines = np.zeros(N, np.float32); col_dots = np.zeros(N, np.float32)
for xc in (100.0, 429.8, 517.0):                                               # стыки блока наведения
    g_ = groove(px - xc, 0.9, 0.9e-3) * ccgz; h += g_; lines = np.maximum(lines, (np.abs(px - xc) < 0.7) * ccgz)
g_ = groove(px - 1392.0, 0.9, 0.9e-3) * tailz; h += g_; lines = np.maximum(lines, (np.abs(px - 1392.0) < 0.7) * tailz)
dome = lambda dist, r_, hh: hh * (1 - sm(dist, r_ * 0.55, r_))


def bolts(xc, n, zone_mask, offs=0.0, r_=0.0045, hh=0.6e-3):
    global h, col_dots
    tt = (th + offs) % (2 * np.pi / n); tt = np.minimum(tt, 2 * np.pi / n - tt); dist = np.hypot((px - xc) * S, tt * rad); m_ = dome(dist, r_, hh) * zone_mask; h += m_; col_dots = np.maximum(col_dots, (dist < r_ * 1.15) * zone_mask)


bolts(104.5, 12, ccgz, 0.13); bolts(425.0, 12, ccgz, 0.13); bolts(512.5, 10, ccgz, 0.31); bolts(1397.0, 12, tailz, 0.26, 0.0052)
for xr in (150.0, 200.0, 250.0, 300.0, 350.0, 400.0): bolts(xr, 16, br, 0.0, 0.0032, 0.45e-3)          # ряды заклёпок по коричневой секции (фото 06)


def frame(xa, xb, za, zb, w=0.6, dep=0.9e-3, mask=None, sgn=None):
    global h, lines
    m = (mask if mask is not None else br) & (np.abs(nx) > 0.35)
    if sgn is not None: m = m & (np.sign(x) == sgn)
    zz = z / S; inside = (px > xa - w) & (px < xb + w) & (zz > za - w) & (zz < zb + w); dd = np.minimum.reduce([np.abs(px - xa), np.abs(px - xb), np.abs(zz - za), np.abs(zz - zb)]); line = inside & (dd < w) & m; h -= line * dep; lines = np.maximum(lines, line)


frame(120, 160, -14, 14); frame(360, 418, -16, 10); frame(1120, 1160, -14, 14, mask=war, sgn=1)     # лючки: блок с обеих сторон, на БЧ - пробка заряда справа
# рули: рёбра-прорези у задней кромки и заклёпки у корня
can_rib = can & (px > 420) & (px < 462) & ((np.abs(radp - 100) < 0.9) | (np.abs(radp - 130) < 0.9) | (np.abs(radp - 160) < 0.9)); h -= can_rib * 0.8e-3; lines = np.maximum(lines, can_rib * 0.8)
can_rows = can & (radp > 48) & (radp < 50.5) & (np.abs(((px - 262) % 14) - 7) < 1.2); h += can_rows * 0.5e-3; col_dots = np.maximum(col_dots, can_rows)
# крылья: заклёпки вдоль корня, круглый лючок, рамка у передней кромки
w_rows = wng & (wr > 0.020) & (wr < 0.028) & (np.abs(((px - 1400) % 22) - 11) < 2.2); h += w_rows * 0.5e-3; col_dots = np.maximum(col_dots, w_rows)
hatch_d = np.hypot((px - 1520) * S, wr - 0.13); hl = wng & (np.abs(hatch_d - 0.040) < 0.0022); h -= hl * 0.8e-3; lines = np.maximum(lines, hl)
for xb_ in np.arange(1404, 1800, 28.0):
    dist = np.hypot((px - xb_) * S, wr - 0.242); h += wng * dome(dist, 0.0040, 0.45e-3); col_dots = np.maximum(col_dots, (dist < 0.0046) * wng)
# пластины хвоста: заклёпки по кромке
for xs_ in np.arange(1420, 1760, 24.0):
    dist = np.hypot((px - xs_) * S, rad - 0.140); h += stb * dome(dist, 0.0042, 0.5e-3); col_dots = np.maximum(col_dots, (dist < 0.0048) * stb)
# тёмные линии в цвет: без них стыки не видно при игровом масштабе
COL_L = mix(COL_L, COL_L * 0.55, np.clip(lines, 0, 1) * 0.9); COL_L = mix(COL_L, COL_L * 0.74, np.clip(col_dots, 0, 1))
body = war
# в картинку
Hg = np.zeros((W, W), np.float32); Hg[idx] = h; inside = ID0 >= 0
Pd = P0[1:, :-1] - P0[:-1, :-1]; dm = np.linalg.norm(Pd, axis=2); good = inside[1:, :-1] & inside[:-1, :-1] & (ID0[1:, :-1] == ID0[:-1, :-1]); mpt = float(np.median(dm[good & (dm > 0)])); print('размер текселя', round(mpt * 1000, 2), 'мм')
Dx = np.zeros((W, W), np.float32); Dy = np.zeros((W, W), np.float32); Dx[:, 1:-1] = (Hg[:, 2:] - Hg[:, :-2]) * 0.5; Dy[1:-1, :] = (Hg[2:, :] - Hg[:-2, :]) * 0.5
okx = np.zeros((W, W), bool); okx[:, 1:-1] = inside[:, 2:] & inside[:, :-2]; oky = np.zeros((W, W), bool); oky[1:-1, :] = inside[2:, :] & inside[:-2, :]; Dx = np.where(okx, Dx, 0) / mpt; Dy = np.where(oky, Dy, 0) / mpt
STR = 1.5; Nt = NT0 * 2 - 1; Nt[..., 0] += -Dx * STR; Nt[..., 1] += Dy * STR                  # строка картинки идёт сверху вниз, V - снизу вверх, поэтому знак по Y другой
Nt /= np.maximum(np.linalg.norm(Nt, axis=2, keepdims=True), 1e-6); Nt = np.where(valid[..., None], Nt, np.array((0, 0, 1), np.float32)); Nt[idx[0][rear], idx[1][rear]] = (0, 0, 1)   # донная полость: без бликов на шве
out_c = np.zeros((W, W, 3), np.float32); out_c[idx] = COL_L; fill = COL_L[isz('olive')].mean(axis=0); out_c = np.where(valid[..., None], out_c, fill)
# поля вокруг островов: цвет ближайшего текселя своего острова, иначе на шве читается сосед
inside2 = inside.copy()
for _ in range(16):
    grow = np.zeros((W, W), np.float32); acc_c = np.zeros((W, W, 3), np.float32); acc_n = np.zeros((W, W, 3), np.float32)
    for ax_, sh_ in ((0, 1), (0, -1), (1, 1), (1, -1)):
        m_ = np.roll(inside2, sh_, ax_).astype(np.float32); grow += m_; acc_c += np.roll(out_c, sh_, ax_) * m_[..., None]; acc_n += np.roll(Nt, sh_, ax_) * m_[..., None]
    new = (~inside2) & (grow > 0); out_c[new] = acc_c[new] / grow[new][:, None]; Nt[new] = acc_n[new] / grow[new][:, None]; inside2 |= new
Nt /= np.maximum(np.linalg.norm(Nt, axis=2, keepdims=True), 1e-6)
enc = lambda c: np.clip(c, 0, 1) ** (1 / 2.2)
Image.fromarray((enc(out_c) * 255 + 0.5).astype(np.uint8)).save(os.path.join(TX, f'color_{VAR}.png'))
Image.fromarray(((Nt * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8)).save(os.path.join(TX, 'normal.png'))
to_hex = lambda v: '#%02x%02x%02x' % tuple(int(round(min(1, max(0, c)) ** (1 / 2.2) * 255)) for c in v)
srgb_m = lambda m_: [round(float(min(1, max(0, c)) ** (1 / 2.2)), 3) for c in COL_L[m_].mean(axis=0)]
print('средний цвет sRGB: БЧ', srgb_m(war & ~band & (np.abs(th) > 0.6)), 'поясок', srgb_m(band), 'коричн.', srgb_m(br & (np.abs(nx) > 0.5)), 'носок', srgb_m(ccg_n), 'переходник', srgb_m(ccg_a), 'рули', srgb_m(can), 'хвост', srgb_m(tailz), 'крылья', srgb_m(wng & ~stripe), 'полоса', srgb_m(stripe))
print('фото 01 sRGB: БЧ [0.404, 0.392, 0.339], поясок [0.869, 0.743, 0.174], коричн. [0.675, 0.485, 0.426], носок [0.575, 0.613, 0.535], переходник [0.491, 0.512, 0.443], рули [0.551, 0.59, 0.506], хвост [0.399, 0.385, 0.321]')
print('paint.py: готово', VAR)
