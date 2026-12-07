# paint.py - краска AH-1W по буферам hk_bake.py (numpy). Запуск: /usr/bin/python3 paint.py <буферы> <папка текстур>
# Ревизия 3: капоты и обтекатель редуктора - части корпуса (маски по положению), копоть от овальных сопел назад.
# Окраска: однотонный светло-серый (FS 36375 «вертолётный серый»), как на большинстве фото (06, 07, 09, 11); тёмные выхлопы,
# копоть вверх-назад по капотам и балке, масло у втулки и редукторов. Знаки только вымышленные: номер, служебные надписи; флагов, стран и родов войск нет.
import sys, os, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '_вертолёты_запад'))
import hk_paint as K
BUF, OUT = sys.argv[1], sys.argv[2]
C = K.load(BUF)
V = int(os.environ.get('PAINT_V', '3'))            # 3 - краска v3 (одобрена Mark 2026-12-07), 1 - прежняя
if V >= 3: K.RIV_DARK = 0.22; K.SEAM_W, K.SEAM_D, K.RIV_R, K.RIV_H = 0.016, 0.0045, 0.0055, 0.0012
ALL = np.ones(C.n, bool)
SKIN = K.mat(C, 'skin', 'skin_d')
GRAY = (0.47, 0.50, 0.53); GRAY_D = (0.37, 0.39, 0.41)
K.base(C, K.mat(C, 'skin'), GRAY, 0.6)
K.base(C, K.mat(C, 'skin_d'), GRAY_D, 0.64)
if V >= 3: K.base(C, K.mat(C, 'skin'), (0.45, 0.48, 0.505), (0.78, 0.80)[0]); K.base(C, K.mat(C, 'skin_d'), (0.355, 0.375, 0.395), (0.78, 0.80)[1])   # v3: светло-серый FS 36375, чуть темнее v1
K.base(C, K.mat(C, 'metal'), (0.44, 0.44, 0.43), 0.42, 0.85)
K.base(C, K.mat(C, 'dark'), (0.05, 0.05, 0.05), 0.72)
K.base(C, K.mat(C, 'cock'), (0.085, 0.09, 0.095), 0.75)
K.base(C, K.mat(C, 'blade'), (0.11, 0.115, 0.115), 0.55)
K.base(C, K.mat(C, 'sensor'), (0.03, 0.035, 0.04), 0.12, 0.4)
K.base(C, K.mat(C, 'light'), (0.55, 0.10, 0.08), 0.25)
K.base(C, K.mat(C, 'crew'), (0.24, 0.25, 0.20), 0.85)
K.base(C, K.mat(C, 'helmet'), (0.30, 0.31, 0.28), 0.45)
if V >= 3:                                                                                   # v3.1: «металл» - крашеные узлы, голое железо только на стёртых кромках
    MET = K.mat(C, 'metal'); K.base(C, MET, (0.25, 0.25, 0.24), 0.58, 0.0); K.tone(C, MET, 0.10, 0.3, 77)
    K.chips(C, MET, (0.52, 0.52, 0.50), k=1.0, thr=0.42, metal_under=0.9, rough_under=0.32, seed=78)
    K.mix(C, MET, 0.5 * K.sm(0.55, 0.8, K.noise(C.P[MET], 0.15, 3, 79)), mul=(0.7, 0.68, 0.62), rough=0.4)
    BLD = K.mat(C, 'blade'); C.rough[BLD] = 0.72
    K.chips(C, BLD, (0.46, 0.46, 0.45), k=0.9, thr=0.5, metal_under=0.8, rough_under=0.35, seed=80)
    K.rough_var(C, BLD, k=0.10, seed=81)
K.tone(C, SKIN, 0.06, 1.4, 1); K.tone(C, SKIN, 0.03, 0.25, 2, 3)

# ---------- швы, люки, заклёпки ----------
FUS = K.obj(C, '^fuselage$') | (K.obj(C, '^tail$') & (C.P[:, 1] > -7.0) & (np.abs(C.P[:, 0]) < 0.40) & (C.P[:, 2] < 1.7))   # rev 2: балка в объекте tail
RINGS = (4.05, 3.35, 2.40, 1.20, 0.55, -0.60, -1.80, -3.00, -4.20, -5.40, -6.60, -7.50)
K.panel_tone(C, FUS, list(RINGS), [0.90, 1.40], 0.05, 1)
DOT = (0.70, 0.64, 0.22) if V >= 3 else None
if V >= 3:
    K.batches(C, FUS, list(RINGS), [0.90, 1.40], amount=0.10, sat=0.14, seed=1)
    K.batches(C, SKIN & ~FUS, [3.0, 1.5, 0.0, -1.5, -3.0, -6.0, -8.0], [1.5, 2.5], amount=0.09, sat=0.12, seed=2)
    K.mottle(C, SKIN, 0.05)
    K.touchup(C, SKIN, n=12, size=(0.10, 0.55), seed=4)
    K.touchup(C, SKIN, n=6, size=(0.12, 0.45), view='top', seed=5)
for y in RINGS:
    K.ring(C, FUS, y)
K.long_line(C, FUS & (C.P[:, 1] < -2.6), 2, 1.36)
K.long_line(C, FUS & (C.P[:, 1] > -2.6), 2, 0.86)
DOG = (FUS & (C.P[:, 2] > 2.35) & (np.abs(C.P[:, 0]) < 0.45) & (C.P[:, 1] > -2.6) & (C.P[:, 1] < 1.0)) | K.obj(C, '^topdeck$')   # rev 3: обтекатель редуктора - в корпусе
K.panel_tone(C, DOG, [0.55, -0.40, -1.35, -2.2], [], 0.04, 2)
for y in (0.55, -0.40, -1.35, -2.2):
    K.ring(C, DOG, y)
NAC = (FUS & (np.abs(C.P[:, 0]) > 0.45) & (C.P[:, 2] > 1.6) & (C.P[:, 1] > -2.9) & (C.P[:, 1] < 0.7)) | (K.obj(C, '^nacelle_[rl]$') & K.mat(C, 'skin'))   # rev 3: капоты - в корпусе
K.panel_tone(C, NAC, [-0.9, -1.6, -2.3], [], 0.04, 3)
for y in (-0.9, -1.6, -2.3):
    K.ring(C, NAC, y)
for sd in (1, -1):
    K.hatch(C, FUS, 'side', sd, (3.55, 1.20), (0.55, 0.40), 0.04, tone_k=0.012)            # отсек электроники в носу
    K.hatch(C, FUS, 'side', sd, (-0.20, 1.55), (1.10, 0.60), 0.05, tone_k=-0.01)          # отсек за кабиной
    K.hatch(C, FUS, 'side', sd, (-1.60, 1.35), (0.80, 0.40), 0.04, screws=True, riv=False, dot=DOT if sd > 0 else None)
    K.hatch(C, FUS, 'side', sd, (-4.30, 1.15), (0.60, 0.26), 0.03, screws=True, riv=False, dot=DOT if sd > 0 else None)
    K.hatch(C, FUS, 'side', sd, (-6.90, 1.25), (0.45, 0.22), 0.03, screws=True, riv=False, dot=DOT if sd > 0 else None)
    K.hatch(C, NAC, 'side', sd, (-1.45, 2.02), (1.10, 0.50), 0.05, tone_k=0.015)          # капот двигателя
    K.grille(C, DOG, 'side', sd, (-0.10, 2.40), (0.60, 0.22))                            # жалюзи редуктора
K.walkway(C, DOG | FUS, (0.10, 0.40), (1.0, 0.18))

# ---------- износ, грязь, копоть ----------
if V >= 3:
    K.chalk(C, SKIN, k=0.1)
    K.fade_top(C, SKIN, k=0.16)
    K.grime(C, SKIN, k=0.32, low=0.22)
    K.seam_dirt(C, SKIN, k=0.48)
    K.dust(C, SKIN | K.mat(C, 'dark', 'metal', 'tyre'), k=0.26, zhi=1.3)
    K.rain(C, SKIN, k=0.18)
    LOW = SKIN & FUS
    K.scuffs(C, LOW, n=60, zmax=2.0, seed=85)
    K.scuffs(C, SKIN, n=30, view='top', seed=86)
    K.scuffs(C, LOW, n=14, r=(0.25, 0.6), width=(0.025, 0.06), span=(0.8, 1.8), kind='wipe', seed=88)
    K.streaks(C, SKIN, k=0.10)
else:
    K.grime(C, SKIN, k=0.55, low=0.40)
    K.streaks(C, SKIN, k=0.18)
K.scratches(C, SKIN | K.mat(C, 'blade'), k=0.05)
PRIMER = (0.36, 0.38, 0.35)
K.chips(C, SKIN & ~K.obj(C, '^(tail|wing_[rl])$'), PRIMER, k=0.8, thr=0.62)
K.chips(C, SKIN & K.obj(C, '^(tail|wing_[rl])$'), PRIMER, k=0.5, thr=0.72, seed=19)
K.chips(C, SKIN & (C.P[:, 2] < 1.0) & (FUS | K.obj(C, '^skids$')), (0.55, 0.55, 0.53), k=0.7, thr=0.62, metal_under=0.7, rough_under=0.4, seed=17)
for sd in (1, -1):                                                                       # выхлоп вверх-назад-наружу: копоть по капоту и балке
    K.soot(C, ALL & ~K.mat(C, 'blade'), (0.70 * sd, -3.25, 2.00), (0.15 * sd, -1.0, -0.15), 3.4, 0.30, k=0.7)
    if V >= 3: K.soot_film(C, SKIN, (0.70 * sd, -3.25, 2.00), (0.15 * sd, -1.0, -0.15), 6.5, 0.5, k=0.20)
K.oil(C, ALL, (0, 0, 3.05), 0.40, run=1.1, k=0.55)
K.oil(C, ALL, (0.2, -8.75, 2.82), 0.22, run=0.8, k=0.5, seed=14)
K.oil(C, ALL, (0, -6.95, 1.70), 0.15, run=0.5, k=0.35, seed=15)

# ---------- лопасти: носок с истиранием, жёлтые законцовки ----------
BL = K.obj(C, r'^(rotor|rotor_blade\d)$') & K.mat(C, 'blade')
if BL.any():
    P = C.P[BL]; r = np.hypot(P[:, 0], P[:, 1]); az = np.arctan2(-P[:, 0], P[:, 1]); az2 = np.round(az / np.pi) * np.pi
    ld = np.stack([-np.cos(az2), -np.sin(az2)], 1)
    c = (P[:, 0] * ld[:, 0] + P[:, 1] * ld[:, 1])
    sub = np.zeros_like(BL); sub[np.flatnonzero(BL)] = True
    K.mix(C, sub, K.sm(0.30, 0.40, c) * K.sm(1.3, 1.6, r) * 0.9, color=(0.42, 0.42, 0.41), rough=0.35, metal=0.8)
    K.mix(C, sub, K.sm(6.95, 7.05, r), color=(0.78, 0.62, 0.12), rough=0.5)
    K.mix(C, sub, 0.35 * K.sm(0.5, 0.9, K.noise(P, 0.4, 3, 41)), mul=(1.12, 1.12, 1.10))
TB = K.obj(C, '^trotor$') & K.mat(C, 'blade')
if TB.any():
    P = C.P[TB]; r = np.hypot(P[:, 1] - (-8.75), P[:, 2] - 2.82)
    sub = np.zeros_like(TB); sub[np.flatnonzero(TB)] = True
    K.mix(C, sub, K.sm(1.10, 1.14, r) * K.sm(1.30, 1.26, r), color=(0.75, 0.08, 0.06), rough=0.5)
    K.mix(C, sub, K.sm(1.30, 1.34, r), color=(0.80, 0.80, 0.78), rough=0.5)

# ---------- знаки (вымышленные) ----------
BLK = (0.06, 0.065, 0.07); WARN = (0.80, 0.62, 0.12)
TAIL = K.obj(C, '^tail$')
for sd in (1, -1):
    K.text(C, FUS, '16 2781', 'side', sd, (-5.60, 1.22), 0.13, BLK, rough=0.7)
    K.text(C, TAIL, '27', 'side', sd, (-8.10, 2.05), 0.26, BLK, rough=0.7)
    K.text(C, FUS, 'NO STEP', 'side', sd, (-2.40, 1.70), 0.05, BLK)
    K.text(C, FUS, 'RESCUE', 'side', sd, (1.95, 1.05), 0.05, BLK)
    K.chevrons(C, TAIL, 'side', sd, (-7.55, 1.55), (0.45, 0.09), WARN, pitch=0.09)
    K.text(C, TAIL, 'DANGER  KEEP CLEAR', 'side', sd, (-7.55, 1.42), 0.042, BLK)
W = K.obj(C, '^wing_[rl]$')
K.text(C, W, 'NO STEP', 'top', 1, (0.15, 1.0), 0.06, BLK); K.text(C, W, 'NO STEP', 'top', 1, (0.15, -1.0), 0.06, BLK)

if V >= 3:
    K.rough_var(C, SKIN, k=0.16)
    K.rough_patches(C, SKIN)
    K.relief(C, FUS, list(RINGS))
    K.relief(C, SKIN & ~FUS)
    K.micro(C, SKIN)
K.finish(C, OUT, 'ah1', sizes=(C.S, C.S // 2, C.S // 4), nstrength=1.4 if V < 3 else 2.0)
