# m8_gear.py - неубирающееся шасси Ми-8 (трёхопорное): носовая стойка со спаренными колёсами на рычаге (реф. 259, 274-277),
# основные - пирамидальные: амортизатор от узла на борту (реф. 167) через паз в баке и подкос-полуось назад к низу фюзеляжа (реф. 177);
# хвостовая опора под балкой (реф. 32); выдвижные фары под носом. Шасси не убирается: клипа нет (SEQ пуст), стойки - в файле игры.
import math
from mathutils import Vector, Matrix
import hkit as h
from hkit import G_SKIN, G_METAL, G_DARK, G_TYRE, G_LENS_W
from modelkit import B
import m8_geo as g

MAIN_R, MAIN_W = 0.43, 0.34                        # основное колесо (реф.: Ø 0,86, ширина 0,34; колея 4,59 м по осям)
MAIN_E = (2.297, -1.226, 0.42)                     # ось колеса (с обжатием шины 1 см)
NOSE_R, NOSE_W = 0.29, 0.17
NOSE_E = Vector((0.0, 3.05, 0.285))
NOSE_X = 0.153                                     # колёса носовой стойки по бортам рычага
LAMP_X, LAMP_Y = 0.36, 4.55
SEQ = {}
NDOOR_PART = 0.0


def seq_mats(t): return {}


def rmat(name, deg):
    D = g.PARTS[name]; T = D['pivot']; return Matrix.Translation(T) @ Matrix.Rotation(math.radians(deg), 4, D['axis']) @ Matrix.Translation(-T)


def pose_mats(gear_down=True, doors_open=False):
    return {nm: rmat(nm, D['range'][1]) for nm, D in g.PARTS.items() if nm.startswith('lamp') and doors_open}


def nose_leg():
    b = B(); E = NOSE_E
    for sx in (1, -1): h.wheel(b, E + Vector((sx * NOSE_X, 0, 0)), (sx, 0, 0), NOSE_R, NOSE_W, holes=5, n=28)
    h.tube(b, E + Vector((-NOSE_X + 0.05, 0, 0)), E + Vector((NOSE_X - 0.05, 0, 0)), 0.035, G_METAL, 12)                        # ось колёс
    F = Vector((0.0, 3.52, 0.34)); T = Vector((0.0, 3.42, 0.98))
    h.rbox(b, (E + F) / 2 + Vector((0, 0, 0.01)), 0.045, (F - E).length / 2 + 0.04, 0.05, 0.02, G_SKIN,
           rot=Matrix.Rotation(math.atan2(F.z - E.z, F.y - E.y), 3, 'X'))                                                       # рычаг
    h.oleo(b, T, F + Vector((0, 0, 0.04)), 0.085, 0.055, frac=0.55)                                                             # амортизатор
    h.tube(b, F + Vector((-0.07, 0, 0)), F + Vector((0.07, 0, 0)), 0.04, G_METAL, 10)                                           # шарнир рычага
    for k, sy in enumerate((1, -1)):                                                                                             # шлиц-шарнир
        pass
    h.path_tube(b, [T + (F - T) * 0.45 + Vector((0, 0.08, 0)), T + (F - T) * 0.62 + Vector((0, 0.16, 0)), F + Vector((0, 0.06, 0.06))], 0.016, G_METAL, 6)
    h.tube(b, T + (F - T) * 0.25, Vector((0.0, 3.98, 0.86)), 0.032, G_SKIN, 10)                                                  # подкос вперёд
    h.tube(b, E + Vector((0.0, 0.02, 0.06)), E + Vector((0.0, 0.10, 0.30)), 0.018, G_METAL, 8)                                  # буксировочная серьга
    h.rbox(b, T + Vector((0, 0, 0.04)), 0.09, 0.10, 0.06, 0.02, G_METAL)
    return h.outward(b.finish('gear_n', sharp_deg=35))


def main_leg(sx):
    sn = 'r' if sx > 0 else 'l'; E = Vector((sx * MAIN_E[0], MAIN_E[1], MAIN_E[2]))
    inner = E + Vector((-sx * (MAIN_W / 2 + 0.06), 0, 0))
    b = B(); h.wheel(b, E, (sx, 0, 0), MAIN_R, MAIN_W, holes=6, n=32)
    h.tube(b, E + Vector((-sx * 0.10, 0, 0)), inner, 0.06, G_METAL, 12)                                                          # полуось
    h.rbox(b, inner + Vector((0, 0, 0.02)), 0.05, 0.13, 0.10, 0.02, G_METAL)                                                   # ступица с тормозом
    top = Vector((sx * g.MAIN_TOP[0], g.MAIN_TOP[1], g.MAIN_TOP[2])); ax = Vector((sx * g.MAIN_AX[0], g.MAIN_AX[1], g.MAIN_AX[2]))
    h.oleo(b, top, inner + Vector((0, 0.02, 0.10)), 0.10, 0.06, frac=0.55)                                                      # амортизатор (реф. 167)
    h.tube(b, top + Vector((0, 0.08, 0)), top - Vector((0, 0.08, 0)), 0.05, G_METAL, 10)
    A = Vector((sx * 0.52, -2.18, 0.92))
    h.tube(b, inner + Vector((0, -0.03, 0.0)), A, 0.055, G_SKIN, 14, r1=0.045)                                                  # подкос-полуось назад к низу фюзеляжа (реф. 177)
    h.tube(b, A + Vector((0, 0.07, 0)), A - Vector((0, 0.07, 0)), 0.045, G_METAL, 10)
    h.tube(b, inner + (top - inner) * 0.22, inner + (A - inner) * 0.30, 0.03, G_METAL, 8)                                        # распорка (реф. 171)
    h.path_tube(b, [inner + Vector((0, -0.06, 0.10)), inner + (top - inner) * 0.25 + Vector((0, -0.08, 0)), inner + (top - inner) * 0.55 + Vector((0, -0.10, 0))], 0.012, G_DARK, 6)   # тормозной шланг
    ob = h.outward(b.finish(f'gear_{sn}', sharp_deg=35))
    mb = B(); h.rbox(mb, top + Vector((-sx * 0.02, 0, 0.02)), 0.06, 0.14, 0.12, 0.02, G_METAL); h.rbox(mb, A + Vector((0, 0, 0.03)), 0.08, 0.12, 0.05, 0.02, G_METAL)
    return [ob, h.outward(mb.finish(f'gmount_{sn}', sharp_deg=35))]


def tail_leg():
    """Хвостовая опора под балкой: амортизатор в обтекателе и пята (реф. 32)."""
    b = B(); r = h.Table(g.HULL)(-8.20); top = Vector((0, -8.15, r[1] + 0.06)); sh = Vector((0, -8.72, 2.60))
    h.rbox(b, Vector((0, -8.25, r[1] - 0.02)), 0.07, 0.16, 0.07, 0.03, G_SKIN)
    h.oleo(b, top, sh + Vector((0, 0.04, 0.03)), 0.045, 0.03, frac=0.55)
    h.rbox(b, sh, 0.06, 0.12, 0.025, 0.02, G_METAL)
    return h.outward(b.finish('gear_t', sharp_deg=35))


def lamps(body):
    """Две выдвижные фары под носом (посадочная и рулёжная): в нише заподлицо, ось у задней кромки поперёк."""
    h.bvh_ready([body]); out = []; cuts = []; LZ = {}
    for sx in (1, -1):
        p, n = h.ray(Vector((sx * LAMP_X, LAMP_Y, -1.0)), Vector((0, 0, 1))); LZ[sx] = p.z
        b = B(); h.revolve(b, Vector((sx * LAMP_X, LAMP_Y, p.z - 0.04)), (0, 0, 1), [(0.0, 0.113), (0.14, 0.113)], G_DARK, 28, cap0=G_DARK, cap1=G_DARK); cuts.append(b.finish('c3', sharp_deg=30))
    h.cut(body, cuts)
    for sx in (1, -1):
        b = B(); c = Vector((sx * LAMP_X, LAMP_Y, LZ[sx] - 0.004))
        h.revolve(b, c, (0, 0, 1), [(-0.012, 0.105), (0.04, 0.105), (0.05, 0.09), (0.05, 0.0)], G_SKIN, 24, cap0=G_SKIN)
        h.revolve(b, c + Vector((0, 0, 0.05)), (0, 0, 1), [(0, 0.088), (0.012, 0.07), (0.016, 0.0)], G_LENS_W, 24)
        lo = h.outward(b.finish(f'lamp_{"r" if sx > 0 else "l"}', sharp_deg=30)); out.append(lo)
        g.PARTS[lo.name] = dict(pivot=c + Vector((0, -0.105, -0.012)), axis=Vector((-1, 0, 0)), range=(0.0, 105.0), kind='lamp',
                                note='выдвижная фара под носом: ось у задней кромки поперёк; плюс - головка выходит вниз-вперёд')
    return out


def gear_all(body):
    return lamps(body) + [nose_leg()] + main_leg(1) + main_leg(-1) + [tail_leg()]


def pose(objs, gear_down=True, doors_open=False):
    M = pose_mats(gear_down, doors_open)
    for o in objs:
        if o.name in M: o.matrix_world = M[o.name] @ o.matrix_world
