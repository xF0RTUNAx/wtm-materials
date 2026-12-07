# paint.py - краска RAH-66 по буферам hk_bake.py (numpy). Запуск: /usr/bin/python3 paint.py <буферы> <папка текстур>
# Окраска: тёмно-серый матовый, как на большинстве полётных фото (02, 03, 04); тон по панелям гранёного корпуса, тёмные кромки створок,
# копоть у щелевых выхлопов вдоль балки, масло у втулки. Знаки только вымышленные; флагов, стран, родов войск нет (правило Mark).
import sys, os, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '_вертолёты_запад'))
import hk_paint as K
BUF, OUT = sys.argv[1], sys.argv[2]
C = K.load(BUF)
ALL = np.ones(C.n, bool)
SKIN = K.mat(C, 'skin', 'skin_d')
GR = (0.155, 0.165, 0.165); GR_D = (0.115, 0.122, 0.122)
K.base(C, K.mat(C, 'skin'), GR, 0.62)
K.base(C, K.mat(C, 'skin_d'), GR_D, 0.66)
K.base(C, K.mat(C, 'metal'), (0.40, 0.40, 0.39), 0.42, 0.85)
K.base(C, K.mat(C, 'dark'), (0.04, 0.04, 0.04), 0.75)
K.base(C, K.mat(C, 'tyre'), (0.07, 0.07, 0.065), 0.9)
K.base(C, K.mat(C, 'cock'), (0.08, 0.085, 0.09), 0.75)
K.base(C, K.mat(C, 'blade'), (0.10, 0.105, 0.105), 0.55)
K.base(C, K.mat(C, 'sensor'), (0.03, 0.035, 0.045), 0.10, 0.4)
K.base(C, K.mat(C, 'light'), (0.55, 0.10, 0.08), 0.25)
K.base(C, K.mat(C, 'crew'), (0.24, 0.25, 0.20), 0.85)
K.base(C, K.mat(C, 'helmet'), (0.30, 0.31, 0.28), 0.45)
K.tone(C, SKIN, 0.07, 1.4, 1); K.tone(C, SKIN, 0.035, 0.25, 2, 3)

P = C.P
FUS = K.obj(C, '^fuselage$') | K.obj(C, '^tail$') & (P[:, 1] > -5.2)   # фюзеляж и хвостовая балка (зона tail) до канала
TAIL = K.obj(C, '^tail$')
RINGS = (4.05, 3.30, 0.75, -0.95, -1.95, -2.95, -3.95, -4.95)
K.panel_tone(C, FUS, list(RINGS), [1.20, 1.75], 0.05, 1)
for y in RINGS:
    K.ring(C, FUS, y)
K.long_line(C, FUS, 2, 1.45)
K.long_line(C, FUS & (P[:, 1] < 0.6), 2, 1.95)
for sd in (1, -1):
    K.hatch(C, FUS, 'side', sd, (3.60, 1.30), (0.50, 0.28), 0.04, screws=True, riv=False)           # отсек электроники в носу
    K.hatch(C, FUS, 'side', sd, (-1.45, 1.75), (0.90, 0.40), 0.05, tone_k=0.012)                    # капот двигателя
    K.hatch(C, FUS, 'side', sd, (-3.40, 1.40), (0.45, 0.25), 0.03, screws=True, riv=False)
    K.hatch(C, FUS, 'side', sd, (-4.60, 1.35), (0.35, 0.22), 0.03, screws=True, riv=False)
    K.grille(C, FUS, 'side', sd, (-0.55, 2.10), (0.40, 0.16))
ENG = K.obj(C, '^eng_[rl]$') & K.mat(C, 'skin')
K.tone(C, ENG, 0.02, 0.5, 6)
GD = K.obj(C, '^gear_(t?door)_[rl]$') & K.mat(C, 'skin')
K.tone(C, GD, 0.015, 0.5, 8)
BAY = K.obj(C, '^bay_[rl]$') & K.mat(C, 'skin')
K.tone(C, BAY, 0.02, 0.6, 5)
K.walkway(C, FUS, (-1.6, 2.30), (0.70, 0.20))

K.grime(C, SKIN, k=0.40, low=0.40)
K.streaks(C, SKIN, k=0.15)
K.scratches(C, SKIN | K.mat(C, 'blade'), k=0.05)
PRIMER = (0.30, 0.31, 0.30)
K.chips(C, SKIN & ~K.obj(C, '^tail$'), PRIMER, k=0.7, thr=0.65)
K.chips(C, GD, (0.50, 0.50, 0.48), k=0.7, thr=0.6, metal_under=0.6, seed=29)
K.chips(C, SKIN & K.obj(C, '^tail$'), PRIMER, k=0.5, thr=0.72, seed=19)
K.chips(C, BAY & (np.abs(P[:, 2] - 0.85) < 0.25), (0.50, 0.50, 0.48), k=0.8, thr=0.55, metal_under=0.6, seed=23)
for sd in (1, -1):
    K.soot(C, ALL & ~K.mat(C, 'blade'), (sd * 0.82, -1.80, 1.10), (sd * 0.15, -1.0, -0.05), 3.4, 0.30, k=0.55)
K.oil(C, ALL, (0, 0, 2.85), 0.35, run=0.9, k=0.5)
K.oil(C, ALL, (0, -6.54, 1.53), 0.20, run=0.5, k=0.35, seed=14)

BL = K.obj(C, r'^(rotor|rotor_blade\d)$') & K.mat(C, 'blade')
if BL.any():
    Q = P[BL]; r = np.hypot(Q[:, 0], Q[:, 1])
    sub = np.zeros_like(BL); sub[np.flatnonzero(BL)] = True
    K.mix(C, sub, K.sm(5.65, 5.72, r), color=(0.62, 0.62, 0.60), rough=0.4, metal=0.7)
    K.mix(C, sub, 0.30 * K.sm(0.5, 0.9, K.noise(Q, 0.4, 3, 41)), mul=(1.10, 1.10, 1.10))

BLK = (0.05, 0.05, 0.05); LG = (0.30, 0.31, 0.31)
for sd in (1, -1):
    K.text(C, FUS, '07-3418', 'side', sd, (-3.60, 1.60), 0.12, LG, rough=0.7)
    K.text(C, TAIL, '418', 'side', sd, (-7.10, 2.75), 0.18, LG, rough=0.7)
    K.text(C, FUS, 'NO STEP', 'side', sd, (-1.60, 2.05), 0.04, LG)
    K.text(C, FUS, 'RESCUE', 'side', sd, (2.20, 1.30), 0.045, LG)
    K.text(C, TAIL, 'DANGER  KEEP CLEAR', 'side', sd, (-6.54, 0.60), 0.04, LG)

K.finish(C, OUT, 'rah66', sizes=(C.S, C.S // 2, C.S // 4), nstrength=1.3)
