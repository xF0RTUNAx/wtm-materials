# m28_gear.py - неубирающееся шасси Ми-28Н (хвостовая схема): основные стойки рычажные - рычаг от узла на борту назад-вниз к оси колеса
# и длинный амортизатор от рычага вверх-вперёд к узлу у кабины оператора (реф. 417 / 358, фото 04, 11); хвостовая опора - вилка с амортизатором под килевой балкой.
# Шасси не убирается: клипа нет (SEQ пуст), стойки - в файле игры. Двери кабин - позы pose() (doors_open).
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_TYRE
from modelkit import B
import m28_geo as g

MAIN_R, MAIN_W = 0.40, 0.30                        # колесо основной стойки (реф.: Ø 0,80, ширина 0,30)
MAIN_E = (1.11, 0.87, 0.41)                        # ось колеса (колея 2,22 м)
TAIL_R, TAIL_W = 0.20, 0.12
TAIL_E = Vector((0.05, -10.02, 1.245))             # хвостовое колесо (по строительной горизонтали - выше земли, как на чертеже 01)
SEQ = {}
NDOOR_PART = 0.0


def seq_mats(t): return {}


def rmat(name, deg):
    D = g.PARTS[name]; T = D['pivot']; return Matrix.Translation(T) @ Matrix.Rotation(math.radians(deg), 4, D['axis']) @ Matrix.Translation(-T)


def pose_mats(gear_down=True, doors_open=False):
    return {nm: rmat(nm, D['range'][1]) for nm, D in g.PARTS.items() if nm.startswith('cdoor') and doors_open}


def main_leg(sx):
    sn = 'r' if sx > 0 else 'l'; E = Vector((sx * MAIN_E[0], MAIN_E[1], MAIN_E[2]))
    inner = E + Vector((-sx * (MAIN_W / 2 + 0.05), 0, 0))
    K = Vector((sx * 0.90, 1.32, 0.98))             # шарнир рычага на борту
    U = Vector((sx * 0.98, 1.98, 1.52))             # верхний узел амортизатора
    b = B(); h.wheel(b, E, (sx, 0, 0), MAIN_R, MAIN_W, holes=6, n=32)
    h.tube(b, E + Vector((-sx * 0.08, 0, 0)), inner - Vector((sx * 0.02, 0, 0)), 0.05, G_METAL, 12)                     # полуось
    h.rbox(b, inner + Vector((0, 0.03, 0.05)), 0.05, 0.12, 0.09, 0.02, G_METAL)                                         # ступица рычага с тормозом
    lv0 = inner + Vector((0, 0.06, 0.10))
    h.tube(b, lv0, K, 0.055, G_SKIN, 14, r1=0.045)                                                                      # рычаг
    h.tube(b, K + Vector((sx * 0.10, 0, 0)), K - Vector((sx * 0.10, 0, 0)), 0.05, G_METAL, 12)                         # ось шарнира
    L = lv0 + (K - lv0) * 0.30
    h.oleo(b, U, L + Vector((0, 0, 0.04)), 0.075, 0.05, frac=0.62)                                                      # амортизатор
    h.tube(b, U + Vector((sx * 0.08, 0, 0)), U - Vector((sx * 0.08, 0, 0)), 0.045, G_METAL, 10)
    h.path_tube(b, [inner + Vector((0, -0.06, 0.12)), inner + Vector((sx * 0.05, -0.02, 0.30)), L + Vector((0, -0.04, 0.10))], 0.012, G_DARK, 6)   # тормозной шланг
    ob = h.outward(b.finish(f'gear_{sn}', sharp_deg=35))
    mb = B(); h.rbox(mb, K + Vector((sx * 0.03, 0, 0.04)), 0.07, 0.14, 0.10, 0.02, G_METAL); h.rbox(mb, U + Vector((sx * 0.02, 0, 0)), 0.06, 0.12, 0.10, 0.02, G_METAL)
    return [ob, h.outward(mb.finish(f'gmount_{sn}', sharp_deg=35))]


def tail_leg():
    E = TAIL_E; b = B()
    h.wheel(b, E, (1, 0, 0), TAIL_R, TAIL_W, holes=5, n=24)
    top = Vector((E.x, -9.66, 1.66)); fk = E + Vector((0, 0.10, 0.30))
    for sx in (1, -1): h.path_tube(b, [E + Vector((sx * (TAIL_W / 2 + 0.03), 0, 0)), fk + Vector((sx * (TAIL_W / 2 + 0.03), 0, 0)), fk], 0.022, G_METAL, 8)   # вилка
    h.tube(b, E + Vector((-(TAIL_W / 2 + 0.05), 0, 0)), E + Vector((TAIL_W / 2 + 0.05, 0, 0)), 0.02, G_METAL, 8)
    h.oleo(b, top, fk, 0.05, 0.035, frac=0.55)
    h.rbox(b, top + Vector((0, 0, 0.03)), 0.07, 0.10, 0.05, 0.02, G_METAL)
    return h.outward(b.finish('gear_t', sharp_deg=35))


def gear_all(body):
    return main_leg(1) + main_leg(-1) + [tail_leg()]


def pose(objs, gear_down=True, doors_open=False):
    M = pose_mats(gear_down, doors_open)
    for o in objs:
        if o.name in M: o.matrix_world = M[o.name] @ o.matrix_world
