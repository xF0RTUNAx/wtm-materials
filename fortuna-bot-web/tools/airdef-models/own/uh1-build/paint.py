# paint.py - краска UH-1H по буферам hk_bake.py (numpy). Запуск: /usr/bin/python3 paint.py <буферы> <папка текстур>
# Окраска: оливковый (FS 34087), как на большинстве фото (04, 05, 07, 08); чёрная противобликовая панель на носу перед лобовым стеклом,
# копоть выхлопа по балке, масло у втулки и редукторов. Знаки только вымышленные; флагов, стран, родов войск нет (правило Mark).
import sys, os, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '_вертолёты_запад'))
import hk_paint as K
BUF, OUT = sys.argv[1], sys.argv[2]
C = K.load(BUF)
V = int(os.environ.get('PAINT_V', '3'))            # 3 - краска v3 (одобрена Mark 2026-12-07), 1 - прежняя
if V >= 3: K.RIV_DARK = 0.22; K.SEAM_W, K.SEAM_D, K.RIV_R, K.RIV_H = 0.016, 0.0045, 0.0055, 0.0012
ALL = np.ones(C.n, bool)
SKIN = K.mat(C, 'skin', 'skin_d')
OD = (0.285, 0.29, 0.215); OD_D = (0.22, 0.225, 0.17)
K.base(C, K.mat(C, 'skin'), OD, 0.66)
K.base(C, K.mat(C, 'skin_d'), OD_D, 0.7)
if V >= 3: K.base(C, K.mat(C, 'skin'), (0.262, 0.262, 0.210), (0.80, 0.82)[0]); K.base(C, K.mat(C, 'skin_d'), (0.205, 0.205, 0.165), (0.80, 0.82)[1])   # v3: олива: R≈G, синий ниже на 20 % (FS 34087 по фото), не желтее
K.base(C, K.mat(C, 'metal'), (0.42, 0.42, 0.40), 0.42, 0.85)
K.base(C, K.mat(C, 'dark'), (0.05, 0.05, 0.05), 0.72)
K.base(C, K.mat(C, 'tyre'), (0.075, 0.075, 0.07), 0.9)
K.base(C, K.mat(C, 'cock'), (0.085, 0.09, 0.095), 0.75)
K.base(C, K.mat(C, 'blade'), (0.10, 0.105, 0.10), 0.55)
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
K.tone(C, SKIN, 0.08, 1.4, 1); K.tone(C, SKIN, 0.04, 0.25, 2, 3)

P = C.P
FUS = K.obj(C, '^fuselage$') | (K.obj(C, '^tail$') & (P[:, 1] > -7.25) & (np.abs(P[:, 0]) < 0.3))   # фюзеляж и балка (балка теперь в зоне tail)
# противобликовая панель: верх носа перед лобовым стеклом, матовая чёрно-оливковая
P = C.P
AG = FUS & (P[:, 1] > 2.55) & (P[:, 2] > 1.05 + 0.0 * P[:, 0]) & (np.abs(P[:, 0]) < 0.75)
K.mix(C, AG, np.full(AG.sum(), 0.92), color=(0.06, 0.065, 0.06), rough=0.85)

RINGS = (2.60, 2.05, 0.95, -1.10, -2.05, -2.95, -4.40, -5.80, -7.10)
K.panel_tone(C, FUS, list(RINGS), [0.95, 1.60], 0.05, 1)
DOT = (0.70, 0.64, 0.22) if V >= 3 else None
if V >= 3:
    K.batches(C, FUS, list(RINGS), [0.95, 1.60], amount=0.10, sat=0.14, seed=1)
    K.batches(C, SKIN & ~FUS, [3.0, 1.5, 0.0, -1.5, -3.0, -6.0, -8.0], [1.5, 2.5], amount=0.09, sat=0.12, seed=2)
    K.mottle(C, SKIN, 0.05)
    K.touchup(C, SKIN, n=12, size=(0.10, 0.55), seed=4)
    K.touchup(C, SKIN, n=6, size=(0.12, 0.45), view='top', seed=5)
for y in RINGS:
    K.ring(C, FUS, y)
K.long_line(C, FUS & (P[:, 1] < -2.9), 2, 1.70 * 0 + 1.62)
K.long_line(C, FUS & (P[:, 1] > -2.9), 2, 0.62)
TOP = K.obj(C, '^topdeck$')
K.panel_tone(C, TOP, [0.6, -0.4, -1.4, -2.3], [], 0.04, 2)
for y in (0.6, -0.4, -1.4, -2.3):
    K.ring(C, TOP, y)
for sd in (1, -1):
    K.hatch(C, FUS, 'side', sd, (1.48, 1.25), (1.02, 1.55), 0.05, riv=False, tone_k=0.01)          # дверь лётчика
    K.hatch(C, FUS, 'side', sd, (0.70, 1.25), (0.48, 1.30), 0.04, riv=False, tone_k=-0.008)        # откидная панель
    K.hatch(C, FUS, 'side', sd, (2.80, 1.05), (0.40, 0.30), 0.04, screws=True, riv=False, dot=DOT if sd > 0 else None)          # отсек в носу
    K.hatch(C, FUS, 'side', sd, (-1.60, 1.45), (0.45, 0.35), 0.04, screws=True, riv=False, dot=DOT if sd > 0 else None)
    K.hatch(C, FUS, 'side', sd, (-3.70, 1.70), (0.50, 0.25), 0.03, screws=True, riv=False, dot=DOT if sd > 0 else None)
    K.hatch(C, TOP, 'side', sd, (-1.10, 2.40), (1.40, 0.40), 0.05, tone_k=0.015)                    # капот двигателя
    K.grille(C, TOP, 'side', sd, (0.50, 2.40), (0.50, 0.20))
DOOR = K.obj(C, '^door_[rl]$') & K.mat(C, 'skin')
K.tone(C, K.obj(C, '^eng$') & K.mat(C, 'skin'), 0.02, 0.5, 6)
K.chips(C, K.obj(C, '^wing_[rl]$'), (0.50, 0.50, 0.48), k=0.7, thr=0.55, metal_under=0.6, seed=31)
K.tone(C, DOOR, 0.02, 0.6, 5)
K.walkway(C, TOP | FUS, (0.10, 0.62), (0.80, 0.22))

if V >= 3:
    K.chalk(C, SKIN, k=0.14)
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
    K.grime(C, SKIN, k=0.55, low=0.42)
    K.streaks(C, SKIN, k=0.18)
K.scratches(C, SKIN | K.mat(C, 'blade'), k=0.05)
PRIMER = (0.36, 0.37, 0.32)
K.chips(C, SKIN & ~K.obj(C, '^(tail|stab)$'), PRIMER, k=0.9, thr=0.6)
K.chips(C, SKIN & K.obj(C, '^(tail|stab)$'), PRIMER, k=0.6, thr=0.7, seed=19)
K.chips(C, SKIN & (P[:, 2] < 0.9) & K.obj(C, '^(fuselage|skids|door_[rl])$'), (0.55, 0.55, 0.53), k=0.8, thr=0.6, metal_under=0.7, rough_under=0.4, seed=17)
K.chips(C, DOOR & (np.abs(P[:, 1] - 0.30) < 0.12), (0.50, 0.50, 0.48), k=0.9, thr=0.5, metal_under=0.6, seed=23)
K.soot(C, ALL & ~K.mat(C, 'blade'), (0, -2.85, 2.35), (0.0, -1.0, 0.05), 4.5, 0.36, k=0.7)
if V >= 3: K.soot_film(C, SKIN, (0, -2.85, 2.35), (0.0, -1.0, 0.05), 6.5, 0.5, k=0.20)
K.oil(C, ALL, (0, 0, 2.70), 0.40, run=1.1, k=0.55)
K.oil(C, ALL, (0, -8.95, 3.45), 0.22, run=0.8, k=0.5, seed=14)
K.oil(C, ALL, (0, -7.75, 2.35), 0.16, run=0.5, k=0.35, seed=15)

BL = K.obj(C, '^rotor$') & K.mat(C, 'blade')
if BL.any():
    Q = P[BL]; r = np.hypot(Q[:, 0], Q[:, 1]); az = np.arctan2(-Q[:, 0], Q[:, 1]); az2 = np.round(az / np.pi) * np.pi
    ld = np.stack([-np.cos(az2), -np.sin(az2)], 1); c = (Q[:, 0] * ld[:, 0] + Q[:, 1] * ld[:, 1])
    sub = np.zeros_like(BL); sub[np.flatnonzero(BL)] = True
    K.mix(C, sub, K.sm(0.17, 0.24, c) * K.sm(1.3, 1.6, r) * 0.9, color=(0.42, 0.42, 0.41), rough=0.35, metal=0.8)
    K.mix(C, sub, K.sm(6.95, 7.05, r), color=(0.78, 0.62, 0.12), rough=0.5)
    K.mix(C, sub, 0.35 * K.sm(0.5, 0.9, K.noise(Q, 0.4, 3, 41)), mul=(1.12, 1.12, 1.10))
TB = K.obj(C, '^trotor$') & K.mat(C, 'blade')
if TB.any():
    Q = P[TB]; r = np.hypot(Q[:, 1] + 8.95, Q[:, 2] - 3.45)
    sub = np.zeros_like(TB); sub[np.flatnonzero(TB)] = True
    K.mix(C, sub, K.sm(0.98, 1.02, r) * K.sm(1.16, 1.12, r), color=(0.75, 0.08, 0.06), rough=0.5)
    K.mix(C, sub, K.sm(1.16, 1.20, r), color=(0.80, 0.80, 0.78), rough=0.5)

WARN = (0.80, 0.62, 0.12); BLK = (0.035, 0.035, 0.035); WHT = (0.62, 0.62, 0.58)
TAIL = K.obj(C, '^tail$')
for sd in (1, -1):
    K.text(C, FUS, '71-20946', 'side', sd, (-4.70, 1.78), 0.15, BLK, rough=0.7)
    K.text(C, TAIL, '946', 'side', sd, (-8.15, 2.55), 0.22, BLK, rough=0.7)
    K.text(C, FUS, 'RESCUE', 'side', sd, (1.48, 0.62), 0.05, BLK)
    K.text(C, FUS, 'NO STEP', 'side', sd, (-2.60, 1.85), 0.05, BLK)
    K.chevrons(C, FUS, 'side', sd, (-7.20, 1.95), (0.50, 0.10), WARN, pitch=0.09)
    K.text(C, FUS, 'DANGER  KEEP CLEAR', 'side', sd, (-7.20, 2.11), 0.045, BLK)

if V >= 3:
    K.rough_var(C, SKIN, k=0.16)
    K.rough_patches(C, SKIN)
    K.relief(C, FUS, list(RINGS))
    K.relief(C, SKIN & ~FUS)
    K.micro(C, SKIN)
K.finish(C, OUT, 'uh1', sizes=(C.S, C.S // 2, C.S // 4), nstrength=1.4 if V < 3 else 2.0)
