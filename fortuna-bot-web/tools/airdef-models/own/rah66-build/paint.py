# paint.py - краска RAH-66 по буферам hk_bake.py (numpy). Запуск: /usr/bin/python3 paint.py <буферы> <папка текстур>
# Окраска: тёмно-серый матовый, как на большинстве полётных фото (02, 03, 04); тон по панелям гранёного корпуса, тёмные кромки створок,
# копоть у щелевых выхлопов вдоль балки, масло у втулки. Знаки только вымышленные; флагов, стран, родов войск нет (правило Mark).
import sys, os, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '_вертолёты_запад'))
import hk_paint as K
BUF, OUT = sys.argv[1], sys.argv[2]
V2 = os.environ.get('PAINT_V', '3') == '2'          # краска v2 (студийный вид): выгорание, грязь в швах, дождь, топливо, затёртости
C = K.load(BUF)
V = int(os.environ.get('PAINT_V', '3'))            # 3 - краска v3 (одобрена Mark 2026-12-07), 1 - прежняя
if V >= 3: K.RIV_DARK = 0.22; K.SEAM_W, K.SEAM_D, K.RIV_R, K.RIV_H = 0.016, 0.0045, 0.0055, 0.0012
ALL = np.ones(C.n, bool)
SKIN = K.mat(C, 'skin', 'skin_d')
GR = (0.155, 0.165, 0.165); GR_D = (0.115, 0.122, 0.122)
K.base(C, K.mat(C, 'skin'), GR, 0.62)
K.base(C, K.mat(C, 'skin_d'), GR_D, 0.66)
if V >= 3: K.base(C, K.mat(C, 'skin'), (0.155, 0.165, 0.165), (0.74, 0.76)[0]); K.base(C, K.mat(C, 'skin_d'), (0.115, 0.122, 0.122), (0.74, 0.76)[1])   # v3: тёмно-серый матовый, как v1
K.base(C, K.mat(C, 'metal'), (0.40, 0.40, 0.39), 0.42, 0.85)
K.base(C, K.mat(C, 'dark'), (0.04, 0.04, 0.04), 0.75)
K.base(C, K.mat(C, 'tyre'), (0.07, 0.07, 0.065), 0.9)
K.base(C, K.mat(C, 'cock'), (0.08, 0.085, 0.09), 0.75)
K.base(C, K.mat(C, 'blade'), (0.10, 0.105, 0.105), 0.55)
K.base(C, K.mat(C, 'sensor'), (0.03, 0.035, 0.045), 0.10, 0.4)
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
K.tone(C, SKIN, 0.07, 1.4, 1); K.tone(C, SKIN, 0.035, 0.25, 2, 3)

P = C.P
FUS = K.obj(C, '^fuselage$') | K.obj(C, '^tail$') & (P[:, 1] > -5.2)   # фюзеляж и хвостовая балка (зона tail) до канала
TAIL = K.obj(C, '^tail$')
RINGS = (4.05, 3.30, 0.75, -0.95, -1.95, -2.95, -3.95, -4.95)
K.panel_tone(C, FUS, list(RINGS), [1.20, 1.75], 0.11 if V2 else 0.05, 1, hue=0.03 if V2 else 0.012, rough_k=0.10 if V2 else 0.05)
DOT = (0.70, 0.64, 0.22) if V >= 3 else None
if V >= 3:
    K.batches(C, FUS, list(RINGS), [1.20, 1.75], amount=0.10, sat=0.14, seed=1)
    K.batches(C, SKIN & ~FUS, [3.0, 1.5, 0.0, -1.5, -3.0, -6.0, -8.0], [1.5, 2.5], amount=0.09, sat=0.12, seed=2)
    K.mottle(C, SKIN, 0.05)
    K.touchup(C, SKIN, n=12, size=(0.10, 0.55), seed=4)
    K.touchup(C, SKIN, n=6, size=(0.12, 0.45), view='top', seed=5)
for y in RINGS:
    K.ring(C, FUS, y)
K.long_line(C, FUS, 2, 1.45)
K.long_line(C, FUS & (P[:, 1] < 0.6), 2, 1.95)
for sd in (1, -1):
    K.hatch(C, FUS, 'side', sd, (3.60, 1.30), (0.50, 0.28), 0.04, screws=True, riv=False, dot=DOT if sd > 0 else None)           # отсек электроники в носу
    K.hatch(C, FUS, 'side', sd, (-1.45, 1.75), (0.90, 0.40), 0.05, tone_k=0.012)                    # капот двигателя
    K.hatch(C, FUS, 'side', sd, (-3.40, 1.40), (0.45, 0.25), 0.03, screws=True, riv=False, dot=DOT if sd > 0 else None)
    K.hatch(C, FUS, 'side', sd, (-4.60, 1.35), (0.35, 0.22), 0.03, screws=True, riv=False, dot=DOT if sd > 0 else None)
    K.grille(C, FUS, 'side', sd, (-0.55, 2.10), (0.40, 0.16))
ENG = K.obj(C, '^eng_[rl]$') & K.mat(C, 'skin')
K.tone(C, ENG, 0.02, 0.5, 6)
GD = K.obj(C, '^gear_(t?door)_[rl]$') & K.mat(C, 'skin')
K.tone(C, GD, 0.015, 0.5, 8)
BAY = K.obj(C, '^bay_[rl]$') & K.mat(C, 'skin')
K.tone(C, BAY, 0.02, 0.6, 5)
K.walkway(C, FUS, (-1.6, 2.30), (0.70, 0.20))

def surf_pt(m, tgt, nrm):
    """точка обшивки маски m, ближайшая к tgt среди смотрящих в сторону nrm"""
    ii = np.flatnonzero(m & (C.N @ np.array(nrm, np.float32) > 0.5)); d = np.linalg.norm(P[ii] - np.array(tgt, np.float32), axis=1)
    return P[ii[np.argmin(d)]]
if V >= 3:
    K.chalk(C, SKIN, k=0.12)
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
    K.fuel(C, SKIN, surf_pt(FUS, (1.0, -0.9, 1.55), (1, 0, 0)), radius=0.16, run=0.85, k=0.5)
    K.wear(C, SKIN, [surf_pt(FUS, (sd * 1.0, y, z), (sd, 0, 0)) for sd in (1, -1) for y, z in ((2.55, 1.30), (1.45, 1.50))] + [surf_pt(FUS, (0, -1.6, 3.0), (0, 0, 1))], radius=0.20, k=0.6)
elif V2:
    K.micro(C, SKIN)
    K.fade_top(C, SKIN, k=0.42)
    K.grime(C, SKIN, k=0.48, low=0.48)
    K.seam_dirt(C, SKIN, k=0.60)
    K.rain(C, SKIN, k=0.34)
    K.streaks(C, SKIN, k=0.08)
    K.fuel(C, SKIN, surf_pt(FUS, (1.0, -0.9, 1.55), (1, 0, 0)), radius=0.16, run=0.85, k=0.55)
    steps = [surf_pt(FUS, (sd * 1.0, y, z), (sd, 0, 0)) for sd in (1, -1) for y, z in ((2.55, 1.30), (1.45, 1.50))] + [surf_pt(FUS, (0, -1.6, 3.0), (0, 0, 1))]
    K.wear(C, SKIN, steps, radius=0.20, k=0.65)
    K.rough_var(C, SKIN, k=0.10)
else:
    K.grime(C, SKIN, k=0.40, low=0.40)
    K.streaks(C, SKIN, k=0.15)
K.scratches(C, SKIN | K.mat(C, 'blade'), k=0.05)
PRIMER = (0.30, 0.31, 0.30)
K.chips(C, SKIN & ~K.obj(C, '^tail$'), PRIMER, k=0.8 if V2 else 0.7, thr=0.58 if V2 else 0.65)
K.chips(C, GD, (0.50, 0.50, 0.48), k=0.7, thr=0.6, metal_under=0.6, seed=29)
K.chips(C, SKIN & K.obj(C, '^tail$'), PRIMER, k=0.5, thr=0.72, seed=19)
K.chips(C, BAY & (np.abs(P[:, 2] - 0.85) < 0.25), (0.50, 0.50, 0.48), k=0.8, thr=0.55, metal_under=0.6, seed=23)
for sd in (1, -1):
    K.soot(C, ALL & ~K.mat(C, 'blade'), (sd * 0.82, -1.80, 1.10), (sd * 0.15, -1.0, -0.05), 3.4, 0.30, k=0.55)
    if V >= 3: K.soot_film(C, SKIN, (sd * 0.82, -1.80, 1.10), (sd * 0.15, -1.0, -0.05), 6.5, 0.5, k=0.20)
K.oil(C, ALL, (0, 0, 2.85), 0.35, run=0.9, k=0.65 if V2 else 0.5)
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

# rev 3.1: винты рам фонаря - два ряда по каждой раме (линии рам из _frames.json, пишет build.py), как на фото музея (картинки 05, 07)
import json as _json
_fp = os.path.join(os.path.dirname(os.path.abspath(__file__)), '_frames.json')
FR = K.obj(C, '^canopy_frame$')
if os.path.exists(_fp) and FR.any():
    PF = C.P[FR]; NF = C.N[FR]; idx = np.flatnonzero(FR)
    bd = np.full(len(PF), 9.0, np.float32); bo = np.zeros(len(PF), np.float32); bt = np.zeros(len(PF), np.float32); bw = np.zeros(len(PF), np.float32)
    for f in _json.load(open(_fp)):
        Q = np.array(f['pts'], np.float32); L = 0.0
        for a, b in zip(Q[:-1], Q[1:]):
            d = b - a; l = float(np.linalg.norm(d))
            if l < 1e-6: continue
            u = d / l; q = PF - a; t = np.clip(q @ u, 0, l); r = q - np.outer(t, u); dist = np.linalg.norm(r, axis=1)
            better = dist < bd
            off = np.einsum('ij,ij->i', r, np.cross(u[None, :], NF))
            bd[better] = dist[better]; bo[better] = off[better]; bt[better] = L + t[better]; bw[better] = f['w']; L += l
    on = bd < bw * 0.5 + 0.004
    sub = np.zeros_like(FR); sub[idx[on]] = True
    K.rivets(C, sub, bo[on], bt[on], spacing=0.05, r=0.006, h=0.0009, rows=(-0.017, 0.017))
    print('рамы фонаря: винты на', int(on.sum()), 'текселях')

if V >= 3:
    K.rough_var(C, SKIN, k=0.16)
    K.rough_patches(C, SKIN)
    K.relief(C, FUS, list(RINGS))
    K.relief(C, SKIN & ~FUS)
    K.micro(C, SKIN)
K.finish(C, OUT, 'rah66', sizes=(C.S, C.S // 2, C.S // 4), nstrength=1.3 if V < 3 else 2.0)
