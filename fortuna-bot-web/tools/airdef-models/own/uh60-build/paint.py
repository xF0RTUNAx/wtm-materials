# paint.py - краска UH-60 по буферам hk_bake.py (numpy). Запуск: /usr/bin/python3 paint.py <буферы> <папка текстур>
# Окраска: армейский тёмно-оливковый (как AH-64, по фото 07, 10, 11 - не темнее снимков), чёрные выхлопы HIRSS с копотью, масло у втулки и редукторов.
# Знаки только вымышленные: номер, служебные надписи. Флагов, названий стран и родов войск нет (правило Mark).
import sys, os, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '_вертолёты_запад'))
import hk_paint as K
BUF, OUT = sys.argv[1], sys.argv[2]
C = K.load(BUF)
V = int(os.environ.get('PAINT_V', '3'))
if V >= 3: K.RIV_DARK = 0.22
if V >= 3: K.SEAM_W, K.SEAM_D, K.RIV_R, K.RIV_H = 0.016, 0.0045, 0.0055, 0.0012   # v3.1: швы и заклёпки читаются в 2048            # 3 - проба v3 (2026-12-07, по полевым фото Commons, _ref_фото)
ALL = np.ones(C.n, bool)
SKIN = K.mat(C, 'skin', 'skin_d')
OLIVE = (0.255, 0.272, 0.226); OLIVE_D = (0.20, 0.212, 0.182); RS = (0.62, 0.66)
if V >= 3: OLIVE = (0.252, 0.245, 0.208); OLIVE_D = (0.205, 0.200, 0.170); RS = (0.76, 0.80)   # v3.1, снят в ангаре и принят 2026-12-07: тёмная олива, матовый CARC
K.base(C, K.mat(C, 'skin'), OLIVE, RS[0])
K.base(C, K.mat(C, 'skin_d'), OLIVE_D, RS[1])
K.base(C, K.mat(C, 'metal'), (0.42, 0.42, 0.40), 0.42, 0.85)
K.base(C, K.mat(C, 'dark'), (0.05, 0.05, 0.05), 0.72)
K.base(C, K.mat(C, 'tyre'), (0.075, 0.075, 0.07), 0.9)
K.base(C, K.mat(C, 'cock'), (0.085, 0.09, 0.095), 0.75)
K.base(C, K.mat(C, 'blade'), (0.10, 0.105, 0.10), 0.55)
K.base(C, K.mat(C, 'sensor'), (0.03, 0.035, 0.04), 0.12, 0.4)
K.base(C, K.mat(C, 'light'), (0.55, 0.10, 0.08), 0.25)
K.base(C, K.mat(C, 'crew'), (0.24, 0.25, 0.20), 0.85)
K.base(C, K.mat(C, 'helmet'), (0.30, 0.31, 0.28), 0.45)
if V >= 3:                                                                                   # v3.1: «металл» - крашеные узлы (втулка, тяги, стойки), голое железо только на стёртых кромках
    MET = K.mat(C, 'metal'); K.base(C, MET, (0.25, 0.25, 0.24), 0.58, 0.0); K.tone(C, MET, 0.10, 0.3, 77)
    K.chips(C, MET, (0.52, 0.52, 0.50), k=1.0, thr=0.42, metal_under=0.9, rough_under=0.32, seed=78)
    K.mix(C, MET, 0.5 * K.sm(0.55, 0.8, K.noise(C.P[MET], 0.15, 3, 79)), mul=(0.7, 0.68, 0.62), rough=0.4)   # смазка и грязь на втулке
    BLD = K.mat(C, 'blade'); C.rough[BLD] = 0.72
    K.chips(C, BLD, (0.46, 0.46, 0.45), k=0.9, thr=0.5, metal_under=0.8, rough_under=0.35, seed=80)          # истёртые кромки лопастей
    K.rough_var(C, BLD, k=0.10, seed=81)
K.tone(C, SKIN, 0.07, 1.4, 1); K.tone(C, SKIN, 0.035, 0.25, 2, 3)

# ---------- швы, люки, заклёпки ----------
FUS = K.obj(C, '^fuselage$') | (K.obj(C, '^tail$') & (C.P[:, 1] > -7.3) & (np.abs(C.P[:, 0]) < 0.6) & (C.P[:, 2] < 2.1))   # rev 2: хвостовой конус в объекте tail
RINGS = (4.30, 3.62, 1.95, -0.55, -2.25, -3.60, -5.00, -6.40, -7.80)
K.panel_tone(C, FUS, list(RINGS), [1.00, 2.20], 0.05, 1)
if V >= 3:
    K.batches(C, FUS, list(RINGS), [1.00, 1.45, 2.20], amount=0.07, sat=0.10, seed=1)
    K.batches(C, K.obj(C, '^(topdeck|nacelle_[rl]|door_[rl]|esss_[rl]|stab)$') & SKIN, [1.0, 0.0, -0.8, -1.0, -1.6, -2.0], [2.6, 3.0], amount=0.07, sat=0.10, seed=2)
    K.batches(C, K.obj(C, '^tail$') & SKIN, [-7.8, -8.6, -9.4], [2.0, 2.8, 3.6], amount=0.09, seed=3)
    K.mottle(C, SKIN, 0.05)
    K.touchup(C, SKIN, n=12, size=(0.10, 0.55), seed=4)
    K.touchup(C, SKIN, n=6, size=(0.12, 0.45), view='top', seed=5)
for y in RINGS:
    K.ring(C, FUS, y)
K.long_line(C, FUS & (C.P[:, 1] < -2.3), 2, 1.45)
K.long_line(C, FUS & (C.P[:, 1] > -2.3), 2, 0.92)
K.long_line(C, FUS & (C.P[:, 1] > -2.3), 2, 2.30)
TOP = K.obj(C, '^topdeck$'); NAC = K.obj(C, '^nacelle_[rl]$') & K.mat(C, 'skin')
K.panel_tone(C, TOP | NAC, [1.0, 0.0, -1.0, -2.0], [], 0.04, 2)
for y in (1.0, -0.0, -1.0, -2.0):
    K.ring(C, TOP, y)
for y in (-0.8, -1.6):
    K.ring(C, NAC, y)
DOT = (0.70, 0.64, 0.22) if V >= 3 else None
for sd in (1, -1):
    K.hatch(C, FUS, 'side', sd, (2.58, 1.62), (1.20, 1.30), 0.05, riv=False, tone_k=0.01)          # дверь кабины экипажа
    K.hatch(C, FUS, 'side', sd, (1.58, 1.60), (0.62, 1.25), 0.04, riv=False, tone_k=-0.008)        # дверь-окно стрелка
    K.hatch(C, FUS, 'side', sd, (3.95, 1.15), (0.50, 0.35), 0.04, screws=True, riv=False, dot=DOT if sd > 0 else None)          # отсек электроники в носу
    K.hatch(C, FUS, 'side', sd, (-1.30, 1.35), (0.60, 0.45), 0.04, screws=True, riv=False)
    K.hatch(C, FUS, 'side', sd, (-2.90, 1.55), (0.45, 0.35), 0.03, screws=True, riv=False, dot=DOT if sd < 0 else None)
    K.hatch(C, FUS, 'side', sd, (-5.60, 1.55), (0.40, 0.25), 0.03, screws=True, riv=False)
    K.hatch(C, NAC, 'side', sd, (-1.10, 3.00), (1.30, 0.45), 0.05, tone_k=0.015)                    # капот двигателя
    K.grille(C, TOP, 'side', sd, (0.70, 2.85), (0.60, 0.20))
    K.grille(C, FUS, 'side', sd, (-2.60, 2.10), (0.40, 0.18))
DOOR = K.obj(C, '^door_[rl]$') & K.mat(C, 'skin')
K.tone(C, DOOR, 0.02, 0.6, 5)
K.walkway(C, TOP | FUS, (1.40, 0.55), (0.60, 0.30))
K.walkway(C, NAC, (-1.10, 0.80), (1.40, 0.22))

# ---------- износ, грязь, копоть ----------
if V >= 3:
    K.chalk(C, SKIN, k=0.08)
    K.fade_top(C, SKIN, k=0.12)
    K.grime(C, SKIN, k=0.30, low=0.20)
    K.seam_dirt(C, SKIN, k=0.48)
    K.dust(C, SKIN | K.mat(C, 'dark', 'metal', 'tyre'), k=0.22, zhi=1.2)
    K.rain(C, SKIN, k=0.16)
    LOW = SKIN & K.obj(C, '^(fuselage|door_[rl]|nacelle_[rl]|tail)$')
    K.scuffs(C, LOW, n=70, zmax=2.0, seed=85)
    K.scuffs(C, SKIN, n=30, view='top', seed=86)
    K.scuffs(C, LOW, n=14, r=(0.25, 0.6), width=(0.025, 0.06), span=(0.8, 1.8), kind='wipe', seed=88)
    K.boots(C, SKIN, (1.40, 0.55), (1.2, 0.5), n=24)                                       # площадка у редуктора
    K.boots(C, SKIN, (-1.10, 0.80), (1.4, 0.3), n=16, seed=90)                             # капоты
    K.wear(C, LOW, [(sd * 1.05, y, 0.95) for sd in (1, -1) for y in (2.40, 0.40, -0.50)], radius=0.16, k=0.6)   # у ступеней и ручек дверей
else:
    K.grime(C, SKIN, k=0.50, low=0.40)
K.streaks(C, SKIN, k=0.16 if V < 3 else 0.10)
K.scratches(C, SKIN | K.mat(C, 'blade'), k=0.05)
PRIMER = (0.32, 0.33, 0.31)
K.chips(C, SKIN & ~K.obj(C, '^(tail|stab|esss_[rl])$'), PRIMER, k=0.9, thr=0.6)
K.chips(C, SKIN & K.obj(C, '^(tail|stab|esss_[rl])$'), PRIMER, k=0.6, thr=0.7, seed=19)
K.chips(C, SKIN & (C.P[:, 2] < 1.1) & (FUS | K.obj(C, '^(gear|gear_[rlt]|door_[rl])$')), (0.55, 0.55, 0.53), k=0.7, thr=0.62, metal_under=0.7, rough_under=0.4, seed=17)
K.chips(C, DOOR & (np.abs(C.P[:, 1] - 1.10) < 0.12), (0.50, 0.50, 0.48), k=0.9, thr=0.5, metal_under=0.6, seed=23)   # затёрто у ручки
for sd in (1, -1):
    K.soot(C, ALL & ~K.mat(C, 'blade'), (1.30 * sd, -3.00, 2.95), (0.35 * sd, -1.0, -0.20), 3.6, 0.34, k=0.65 if V < 3 else 0.80)
    if V >= 3: K.soot_film(C, SKIN, (1.30 * sd, -3.00, 2.95), (0.30 * sd, -1.0, -0.12), 7.0, 0.55, k=0.22, seed=89 + sd)
K.oil(C, ALL, (0, 0, 3.05), 0.45, run=1.2, k=0.55)
K.oil(C, ALL, (0.02, -9.95, 3.55), 0.25, run=0.9, k=0.5, seed=14)
K.oil(C, ALL, (0, -7.90, 1.95), 0.18, run=0.6, k=0.35, seed=15)

# ---------- лопасти ----------
BL = K.obj(C, r'^(rotor|rotor_blade\d)$') & K.mat(C, 'blade')
if BL.any():
    P = C.P[BL]; r = np.hypot(P[:, 0], P[:, 1]); az = np.arctan2(-P[:, 0], P[:, 1])
    az4 = np.round((az - np.pi / 4) / (np.pi / 2)) * (np.pi / 2) + np.pi / 4
    ld = np.stack([-np.cos(az4), -np.sin(az4)], 1)
    c = (P[:, 0] * ld[:, 0] + P[:, 1] * ld[:, 1])
    sub = np.zeros_like(BL); sub[np.flatnonzero(BL)] = True
    K.mix(C, sub, K.sm(0.17, 0.24, c) * K.sm(1.3, 1.6, r) * 0.9, color=(0.40, 0.40, 0.39), rough=0.35, metal=0.8)
    K.mix(C, sub, K.sm(7.55, 7.65, r) * 0.6, mul=(1.35, 1.35, 1.3))
    K.mix(C, sub, 0.35 * K.sm(0.5, 0.9, K.noise(P, 0.4, 3, 41)), mul=(1.15, 1.15, 1.12))
TB = K.obj(C, '^trotor$') & K.mat(C, 'blade')
if TB.any():
    P = C.P[TB]; r = np.hypot(P[:, 1] + 9.95, P[:, 2] - 3.55)
    sub = np.zeros_like(TB); sub[np.flatnonzero(TB)] = True
    K.mix(C, sub, K.sm(1.30, 1.34, r) * K.sm(1.50, 1.46, r), color=(0.75, 0.08, 0.06), rough=0.5)
    K.mix(C, sub, K.sm(1.50, 1.54, r), color=(0.80, 0.80, 0.78), rough=0.5)

# ---------- знаки (вымышленные) ----------
WARN = (0.80, 0.62, 0.12); BLK = (0.035, 0.035, 0.035)
TAIL = K.obj(C, '^tail$'); ES = K.obj(C, '^esss_[rl]$')
for sd in (1, -1):
    K.text(C, FUS, '24-61907', 'side', sd, (-6.30, 1.48), 0.15, BLK, rough=0.7)
    K.text(C, TAIL, '907', 'side', sd, (-8.90, 2.55), 0.24, BLK, rough=0.7)
    K.text(C, FUS, 'RESCUE', 'side', sd, (1.58, 1.05), 0.05, BLK)
    K.text(C, FUS, 'NO STEP', 'side', sd, (-3.0, 2.15), 0.05, BLK)
    K.chevrons(C, TAIL, 'side', sd, (-8.20, 1.55), (0.55, 0.10), WARN, pitch=0.09)
    K.text(C, TAIL, 'DANGER  KEEP CLEAR', 'side', sd, (-8.25, 1.40), 0.045, BLK)
K.text(C, ES, 'NO STEP', 'top', 1, (1.34, 2.10), 0.06, BLK); K.text(C, ES, 'NO STEP', 'top', 1, (1.34, -2.10), 0.06, BLK)

if V >= 3:
    for sd in (1, -1):
        K.notes(C, FUS, 'side', sd, (-1.30, 1.72), ['FUEL JP-8', 'CAP 1360 L', 'GRAVITY REFUEL'], 0.020)
        K.notes(C, FUS, 'side', sd, (3.95, 1.45), ['AVIONICS', 'DO NOT STEP'], 0.020)
        K.notes(C, FUS, 'side', sd, (-2.00, 0.75), ['JACK PT'], 0.024)
        K.notes(C, FUS, 'side', sd, (-4.80, 1.30), ['GROUND HERE'], 0.022)
        K.notes(C, TAIL, 'side', sd, (-9.30, 3.05), ['LIFT', 'HERE'], 0.022)
        K.notes(C, K.obj(C, '^door_[rl]$') & SKIN, 'side', sd, (0.10, 1.55), ['EMERGENCY', 'EXIT', 'PULL'], 0.026)
    K.rough_var(C, SKIN, k=0.16)
    K.rough_patches(C, SKIN)
    K.relief(C, FUS, list(RINGS))
    K.relief(C, SKIN & ~FUS)
    K.micro(C, SKIN)
K.finish(C, OUT, 'uh60', sizes=(C.S, C.S // 2, C.S // 4), nstrength=1.4 if V < 3 else 2.0)
