# paint.py - краска AH-64D по буферам hk_bake.py (numpy, без Blender). Запуск: /usr/bin/python3 paint.py <буферы> <папка текстур>
# Окраска: армейский тёмно-оливковый (FS 34031, по фото 06, 08, 10 - не темнее снимков в тени), винты тёмно-серые с износом носка,
# выхлоп «чёрная дыра» с копотью вниз-назад, масло у втулки и редукторов. Знаки: только вымышленные номер и служебные надписи; флагов, названий стран и родов войск нет.
import sys, os, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '_вертолёты_запад'))
import hk_paint as K
BUF, OUT = sys.argv[1], sys.argv[2]
S = 1.031                                       # масштаб сборки (build.py: SCALE), числа ниже - в осях до масштаба
s = lambda *v: tuple(x * S for x in v)
C = K.load(BUF)
ALL = np.ones(C.n, bool)
SKIN = K.mat(C, 'skin', 'skin_d')
OLIVE = (0.255, 0.275, 0.228); OLIVE_D = (0.20, 0.215, 0.185)
K.base(C, K.mat(C, 'skin'), OLIVE, 0.62)
K.base(C, K.mat(C, 'skin_d'), OLIVE_D, 0.66)
K.base(C, K.mat(C, 'metal'), (0.42, 0.42, 0.40), 0.42, 0.85)
K.base(C, K.mat(C, 'dark'), (0.055, 0.055, 0.05), 0.72)
K.base(C, K.mat(C, 'tyre'), (0.075, 0.075, 0.07), 0.9)
K.base(C, K.mat(C, 'cock'), (0.085, 0.09, 0.095), 0.75)
K.base(C, K.mat(C, 'blade'), (0.10, 0.105, 0.10), 0.55)
K.base(C, K.mat(C, 'sensor'), (0.03, 0.035, 0.04), 0.12, 0.4)
K.base(C, K.mat(C, 'light'), (0.55, 0.10, 0.08), 0.25)
K.base(C, K.mat(C, 'crew'), (0.24, 0.25, 0.20), 0.85)
K.base(C, K.mat(C, 'helmet'), (0.30, 0.31, 0.28), 0.45)
GL = K.obj(C, '^(fcr)$') & SKIN; K.mix(C, GL, np.full(GL.sum(), 1.0), color=(0.24, 0.255, 0.215))   # купол радара - стеклопластик, чуть другой тон
K.tone(C, SKIN, 0.07, 1.4, 1); K.tone(C, SKIN, 0.035, 0.25, 2, 3)

# ---------- швы и заклёпки ----------
FUS = K.obj(C, '^fuselage$') | (K.obj(C, '^tail$') & (C.P[:, 1] > -8.1 * S) & (np.abs(C.P[:, 0]) < 0.7 * S) & (C.P[:, 2] < 1.9 * S))   # rev 2: балка с гребнем в объекте tail
RINGS = (3.55, 2.98, 0.55, -0.62, -1.80, -3.05, -4.30, -5.55, -6.80, -8.05)
K.panel_tone(C, FUS, [y * S for y in RINGS], [1.05 * S, 1.75 * S], 0.05, 1)
for y in RINGS:
    K.ring(C, FUS, y * S)
K.long_line(C, FUS & (C.P[:, 1] < -1.9 * S), 2, 1.05 * S)
K.long_line(C, FUS & (C.P[:, 1] > 0.6 * S), 2, 1.02 * S)
FAB = K.obj(C, '^fab_[rl]$')
K.panel_tone(C, FAB, [y * S for y in (3.25, 2.15, 1.05, -0.05, -1.0)], [1.12 * S], 0.05, 2)
K.panel_tone(C, K.obj(C, '^(nacelle_[rl]|topdeck|wing_[rl]|tail|stab)$'), [y * S for y in (-0.62, -1.20, -1.95, -8.6, 0.0)], [2.18 * S], 0.04, 3)
for y in (3.25, 2.15, 1.05, -0.05, -1.0):
    K.ring(C, FAB, y * S)
NAC = K.obj(C, '^nacelle_[rl]$') & K.mat(C, 'skin')
for y in (-0.62, -1.20, -1.95):
    K.ring(C, NAC, y * S)
for sd in (1, -1):
    K.hatch(C, FUS, 'side', sd, s(1.70, 1.62), s(0.85, 0.42), 0.04, tone_k=0.012)          # отсек за кабиной
    K.hatch(C, FUS, 'side', sd, s(-2.55, 1.62), s(1.0, 0.45), 0.04, tone_k=-0.01)
    K.hatch(C, FUS, 'side', sd, s(-4.9, 1.15), s(0.7, 0.30), 0.03, screws=True, riv=False)
    K.hatch(C, FUS, 'side', sd, s(-7.3, 0.95), s(0.5, 0.22), 0.03, screws=True, riv=False)
    K.hatch(C, NAC, 'side', sd, s(-1.30, 2.18), s(1.15, 0.55), 0.05, tone_k=0.015)          # капот двигателя
    K.grille(C, FUS, 'side', sd, s(-0.9, 2.05), s(0.55, 0.20))                             # жалюзи у редуктора
TOP = K.obj(C, '^topdeck$')
K.ring(C, TOP, -0.6 * S); K.long_line(C, TOP, 0, 0.0, riv=False)
K.walkway(C, FAB | FUS, s(0.6, 0.78), s(1.6, 0.26))                                       # дорожки на плечах фюзеляжа у кабины
K.walkway(C, NAC, s(-1.2, 1.10), s(0.9, 0.36))

# ---------- износ, грязь, потёки ----------
K.grime(C, SKIN, k=0.50, low=0.38)
K.streaks(C, SKIN, k=0.16)
K.scratches(C, SKIN | K.mat(C, 'blade'), k=0.05)
PRIMER = (0.32, 0.33, 0.31)
K.chips(C, SKIN & ~K.obj(C, '^(tail|stab|wing_[rl])$'), PRIMER, k=0.9, thr=0.6)
K.chips(C, SKIN & K.obj(C, '^(tail|stab|wing_[rl])$'), PRIMER, k=0.6, thr=0.7, seed=19)
K.chips(C, SKIN & (C.P[:, 2] < 1.3) & K.obj(C, '^(fuselage|fab_[rl]|fab_door.*|gear|gear_[rlt])$'), (0.55, 0.55, 0.53), k=0.7, thr=0.62, metal_under=0.7, rough_under=0.4, seed=17)   # низ: до металла
for sd in (1, -1):
    K.soot(C, ALL & ~K.mat(C, 'blade'), s(1.50 * sd, -2.95, 2.06), (0.55 * sd, -1.0, -0.45), 3.2, 0.32, k=0.65)
K.oil(C, ALL, s(0, 0, 3.05), 0.45, run=1.2, k=0.55)
K.oil(C, ALL, s(0, -8.70, 2.95), 0.25, run=0.9, k=0.5, seed=14)                            # хвостовой редуктор
K.oil(C, ALL, s(0, -7.70, 1.30), 0.18, run=0.5, k=0.35, seed=15)                           # промежуточный редуктор

# ---------- лопасти: стальной носок с истиранием, тёмные законцовки ----------
BL = K.obj(C, r'^(rotor|rotor_blade\d)$') & K.mat(C, 'blade')
if BL.any():
    P = C.P[BL]; r = np.hypot(P[:, 0], P[:, 1]); az = np.arctan2(-P[:, 0], P[:, 1]); az4 = np.round(az / (np.pi / 2)) * (np.pi / 2)
    ld = np.stack([-np.cos(az4), -np.sin(az4)], 1)                         # передняя кромка (вращение против часовой сверху)
    c = (P[:, 0] * ld[:, 0] + P[:, 1] * ld[:, 1])
    le = K.sm(0.17, 0.24, c) * K.sm(1.3, 1.6, r)
    sub = np.zeros_like(BL); sub[np.flatnonzero(BL)] = True
    K.mix(C, sub, le * 0.9, color=(0.40, 0.40, 0.39), rough=0.35, metal=0.8)
    K.mix(C, sub, K.sm(6.9 * S, 7.0 * S, r) * 0.5, mul=(1.25, 1.25, 1.2))
    K.mix(C, sub, 0.35 * K.sm(0.5, 0.9, K.noise(P, 0.4, 3, 41)), mul=(1.15, 1.15, 1.12))   # выцветание

# ---------- знаки (вымышленные) ----------
WARN = (0.80, 0.62, 0.12); BLK = (0.035, 0.035, 0.035)
TAIL = K.obj(C, '^tail$')
for sd in (1, -1):
    K.text(C, FUS, '07-1468', 'side', sd, s(-6.05, 1.05), 0.16 * S, BLK, rough=0.7)       # вымышленный номер на балке
    K.text(C, TAIL, '468', 'side', sd, s(-8.55, 1.95), 0.22 * S, BLK, rough=0.7)
    K.text(C, FUS, 'NO STEP', 'side', sd, s(-3.4, 1.55), 0.05 * S, BLK)
    K.text(C, FAB, 'RESCUE', 'side', sd, s(2.35, 1.30), 0.05 * S, BLK)
    K.chevrons(C, TAIL, 'side', sd, s(-8.05, 1.25), s(0.5, 0.10), WARN, pitch=0.09)
    K.text(C, TAIL, 'DANGER  KEEP CLEAR', 'side', sd, s(-8.05, 1.10), 0.045 * S, BLK)
TOPW = K.obj(C, '^wing_[rl]$')
K.text(C, TOPW, 'NO STEP', 'top', 1, s(-0.40, 1.9), 0.06 * S, BLK); K.text(C, TOPW, 'NO STEP', 'top', 1, s(-0.40, -1.9), 0.06 * S, BLK)

K.finish(C, OUT, 'ah64', sizes=(C.S, C.S // 2, C.S // 4), nstrength=1.4)
