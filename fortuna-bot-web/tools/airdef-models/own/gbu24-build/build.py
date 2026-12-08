# GBU-24 Paveway III — своя модель для «Воздушного превосходства» (ключ w_gbu24, оружие gbu24, база gbu24, префикс G24). Длина 4,39 м, как у прежней модели.
# Картинки Mark (референсы/, опись — ПЛАН.md): 07 — рендер строго сбоку, главный контур (с него сняты все числа, 407 пикс/м: длина 4,39 м = нос x 12 … концы крыльев x 1800,
#   корпус BLU-109 Ø 0,368 м); 01, 02 — фото на подвесе: крылья сложены парами в горизонталь; 05, 08 — крылья раскрыты крестом ×; 03, 06 — блок наведения.
# Метры, нос +Y (в glTF уйдёт в −Z), верх +Z (проушины), начало — середина длины на оси. Рули и крылья — крестом × (45°, 135°, 225°, 315°), как на фото 01 и 05.
# Подвижные части (в файле — положение на подвеске):
#   canard1…4 — передние рули, поворот вокруг своей радиальной оси (ось руля у корня) на ±15°;
#   wing1…4 — хвостовые крылья на продольных шарнирах у корня: на подвеске сложены парами в горизонталь (фото 01, 02), после сброса поворачиваются на 45° в крест ×.
#   G24_OUT="<папка>" Blender -b --factory-startup --python build.py [--python bake.py]
#
# СПИСОК ДЕТАЛЕЙ:
#  + головка: стеклянный купол, под ним тёмная головка с линзой на подвесе, кольцо-оправа
#  + блок наведения: оливковый носок, коричневая средняя секция с лючками, накладка-гребень сверху и снизу, боковой лючок, оливковый переходник, стыки
#  + 4 передних руля × с корневыми накладками и осями
#  + корпус BLU-109 вращением по снятому профилю; жёлтый поясок — в текстуре; гребень-накладка сверху с крышкой взрывателя; две проушины латунного цвета
#  + хвостовой блок: стяжная лента на стыке, обтекатель, 4 пластины-гребня с шарнирами, замок с чекой на борту
#  + 4 крыла: сложены в горизонталь, каждое на своём шарнире
#  − надписи с картинок не копируются, свои — в текстуре
import sys, os, math, random, json
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else '/Users/mark./Downloads/Воздушное превосходство/Модели/Свои/GBU-24 своя'
HERE = '/Users/mark./Downloads/Воздушное превосходство/Модели/Свои/GBU-24 своя'
sys.path.insert(0, '/Users/mark./wtm-materials/fortuna-bot-web/tools/airdef-models/own/_kit')
import bpy, bmesh
from mathutils import Vector as V, Matrix
import modelkit as mk

random.seed(24); pi = math.pi
S = 4.39 / 1788.0; X0 = 12.0 + 1788.0 / 2                                         # м на пиксель референса 07 (нос x 12 … концы крыльев x 1800), середина длины
y = lambda x: (X0 - x) * S
rp = lambda p: p * S
mk.configure('GBU24', S, x0=X0, yc=535.0, rb=75.0, nseg=32, nose='left')
ZN = ['olive', 'brown', 'glass', 'seeker', 'dark', 'steel', 'lug', 'canard', 'wing', 'stub', 'strap', 'lens']
Z_OLIVE, Z_BROWN, Z_GLASS, Z_SEEKER, Z_DARK, Z_STEEL, Z_LUG, Z_CANARD, Z_WING, Z_STUB, Z_STRAP, Z_LENS = range(len(ZN))
MATS = []
for n in ZN:
    m_ = bpy.data.materials.get('G24_' + n) or bpy.data.materials.new('G24_' + n); m_.use_nodes = True; MATS.append(m_)
UP = V((0, 0, 1)); YA = V((0, 1, 0))
exec(compile(open(os.path.join(HERE, '_mesh.py'), encoding='utf-8').read(), os.path.join(HERE, '_mesh.py'), 'exec'), globals())
AX = mat((0, 0, 0), (0, 1, 0), (0, 0, -1))                                       # ось корпуса: шов снизу

PHI = (45.0, 135.0, 225.0, 315.0)
D = lambda ph: V((math.cos(math.radians(ph)), 0, math.sin(math.radians(ph))))     # от оси наружу по кресту ×
A_ = lambda ph: V((-math.sin(math.radians(ph)), 0, math.cos(math.radians(ph))))   # поперёк плоскости креста


def plane(ph, off=0.0):
    """Оси плоскости креста: x — вдоль оси бомбы к носу, y — радиус наружу, z — поперёк."""
    d = D(ph); a = A_(ph)
    return Matrix(((0, d.x, a.x, a.x * off), (1, d.y, a.y, a.y * off), (0, d.z, a.z, a.z * off), (0, 0, 0, 1)))


# ── профиль: (радиус, x) в пикселях референса 07 ──
R_G = 42.0                                                                       # блок наведения: Ø 0,206 м
R_B = 75.0                                                                       # корпус BLU-109: Ø 0,368 м
PROF_BODY = [(R_G, 516), (43.5, 530), (46.5, 542), (52, 560), (58, 580), (64, 600), (68, 620), (71, 640), (73, 660), (74.3, 680), (R_B, 700), (R_B, 1372), (74.0, 1378)]
PROF_TAIL = [(70.0, 1376), (79.5, 1382), (79.5, 1392), (78.0, 1396), (78.0, 1460), (76.5, 1520), (72.0, 1580), (65.0, 1640), (55.0, 1690), (44.0, 1730), (33.0, 1760), (22.0, 1780),
             (12.0, 1791), (4.0, 1796), (0, 1797)]

# ── головка: купол, оправа, тёмная головка с линзой (неподвижна: подвес внутри купола в игре не нужен) ──
h = M('G24_seeker')
h.rev([(0, 12.5), (10, 13.6), (18, 16.4), (24, 19.6), (29, 24.0), (33, 29.0), (36, 34.0), (38, 39.0), (38.6, 42.0)], 48, Z_GLASS)
h.rev([(37.6, 41.0), (40.6, 41.5), (41.6, 44.0), (41.6, 48.0), (41.0, 49.0)], 48, Z_STEEL)
h.rev([(0, 27.0), (9, 27.6), (16, 29.6), (21, 33.0), (24, 37.0), (24.5, 42.0)], 32, Z_SEEKER)           # головка за стеклом
h.rev([(0, 26.6), (6.5, 26.9), (8.5, 27.6)], 16, Z_LENS, cap1=False)
seeker = h.obj()

# ── блок наведения: носок, коричневая секция, переходник; гребни, лючки, стыки ──
c = M('G24_ccg')
c.rev([(41.0, 48.5), (R_G, 50.0), (R_G, 99.0)], 48, Z_OLIVE, cap0=False, cap1=False)
c.rev([(R_G, 99.0), (42.6, 100.0), (42.6, 429.0), (R_G, 430.0)], 48, Z_BROWN, cap0=False, cap1=False)
c.rev([(R_G, 430.0), (R_G, 517.0)], 48, Z_OLIVE, cap0=False, cap1=False)
c.rev([(38.0, 48.0), (38.0, 518.0)], 20, Z_DARK, cap0=True, cap1=True)                                     # внутренняя стенка: закрывает торцы
RG = rp(R_G)
# гребень сверху (x 190…435) и снизу (x 200…245) — фото 06, рендер 07
for z_sg, xa, xb, w_, hh in ((1, 190.0, 436.0, 0.044, 0.014), (-1, 200.0, 246.0, 0.050, 0.012)):
    c.prism((0, y(xa), z_sg * (RG - 0.004)), (0, y(xb), z_sg * (RG - 0.004)), w_, 0.010, side=(1, 0, 0), zone=Z_BROWN)
    c.prism((0, y(xa + 3), z_sg * (RG + hh / 2)), (0, y(xb - 3), z_sg * (RG + hh / 2)), w_ * 0.82, hh, side=(1, 0, 0), zone=Z_BROWN)
# боковые лючки (по обе стороны), круглый разъём справа
for sg in (-1, 1):
    c.prism((sg * (RG - 0.002), y(166), -0.010), (sg * (RG - 0.002), y(282), -0.010), 0.040, 0.012, side=(0, 0, 1), zone=Z_OLIVE)
cc_ = V((RG, y(445), -0.012)); c.lathe([(0.020, -0.004), (0.020, 0.006), (0.016, 0.009), (0.010, 0.009)], 14, mat(cc_, (1, 0, 0)), Z_STEEL)
# накладки под корнями рулей и оси рулей
CAN_X = 436.0                                                                    # ось руля (px)
for ph in PHI:
    d = D(ph); a = A_(ph)
    c.prism(d * (RG + 0.0005) + YA * y(250), d * (RG + 0.0005) + YA * y(476), 0.030, 0.007, side=a, zone=Z_OLIVE)
    c.lathe([(0.0118, 0.0075), (0.0118, -0.003), (0.017, -0.003), (0.017, 0.0055), (0.014, 0.0075)], 16, mat(d * (RG + 0.004) + YA * y(CAN_X), d, YA), Z_STEEL, cap0=False, cap1=False, loop=True)
ccg = c.obj()

# ── передние рули: контур снят с 07 (верхний руль виден в плоскости) ──
CAN = [(255.0, None), (407.0, 196.0), (471.0, 196.0), (466.0, None)]
RC_ROOT = RG + 0.0125
canards = []
for i, ph in enumerate(PHI):
    d = D(ph); pv = d * (RG + 0.004) + YA * y(CAN_X); k = M(f'canard{i + 1}', pv)
    pts = [(y(x_), RC_ROOT if r_ is None else rp(r_)) for x_, r_ in CAN]
    k.foil(pts, plane(ph), 0.011, 0.0026, 0.020, Z_CANARD)
    k.lathe([(0.011, 0.0007), (0.011, 0.0100)], 14, mat(pv, d, YA), Z_STEEL)      # шейка оси: из втулки до пластины руля
    canards.append(k.obj())

# ── корпус BLU-109 ──
b = M('G24_body'); b.rev(PROF_BODY, 64, Z_OLIVE)
RB = rp(R_B)
b.lathe([(0.030, -0.002), (0.030, 0.0026), (0.027, 0.0040)], 16, mat(V((0, y(560), rp(52) + 0.0005)), (0, 0.27, 1)), Z_OLIVE, cap0=False)   # заглушка носового взрывателя
body = b.obj()

# ── гребень-накладка сверху корпуса (x 790…1330, толщина 0,026, ширина ±40°) с крышкой хвостового взрывателя ──
g = M('G24_back')
TH0, TH1, SB_T = math.radians(-40), math.radians(40), 0.026
rings = []
XS = [790, 805, 825, 845, 1275, 1295, 1315, 1332]
TT = [0.0, 0.35, 0.80, 1.0, 1.0, 0.80, 0.35, 0.0]
NA = 24
for x_, tt in zip(XS, TT):
    r0 = RB - 0.003; r1 = RB + SB_T * tt + 0.0005; yy = y(x_); ring = []
    for k in range(NA + 1):                                                    # наружная дуга
        th = TH0 + (TH1 - TH0) * k / NA; ring.append(V((r1 * math.sin(th), yy, r1 * math.cos(th))))
    for k in range(NA, -1, -1):                                                # внутренняя дуга (под обшивкой)
        th = (TH0 + (TH1 - TH0) * k / NA) * (0.86 + 0.14 * tt); ring.append(V((r0 * math.sin(th), yy, r0 * math.cos(th))))
    rings.append(ring)
g.loft(rings, Z_OLIVE, True, True, True, round_=True)
SB_TOP = RB + SB_T
g.lathe([(0.034, -0.002), (0.034, 0.003), (0.030, 0.0045)], 18, mat(V((0, y(975), SB_TOP)), UP), Z_OLIVE, cap0=False)
back = g.obj()

# ── проушины: стандарт 30 дюймов (0,762 м) между осями, литые, латунного цвета; площадка, две наклонные щеки, перекладина ──
LUG_C = (898.0 + 1218.0) / 2; LUG_D = 0.762
LUG_Y = (y(LUG_C) + LUG_D / 2, y(LUG_C) - LUG_D / 2)
LUG_TOP = SB_TOP + 0.050
l = M('G24_lugs')
for yy in LUG_Y:
    zb = SB_TOP - 0.003
    l.prism((0, yy + 0.050, zb + 0.005), (0, yy - 0.050, zb + 0.005), 0.062, 0.016, side=(1, 0, 0), zone=Z_LUG)
    for dy in (1, -1):                                                         # щёки: у площадки шире, к перекладине сходятся
        p0 = V((0, yy + dy * 0.036, zb + 0.010)); p1 = V((0, yy + dy * 0.015, LUG_TOP - 0.008))
        l.prism(p0, p1, 0.030, 0.012, side=(1, 0, 0), zone=Z_LUG)
    l.prism((0, yy + 0.022, LUG_TOP - 0.007), (0, yy - 0.022, LUG_TOP - 0.007), 0.030, 0.013, side=(1, 0, 0), zone=Z_LUG)
lugs = l.obj()

# ── хвостовой блок: лента на стыке, обтекатель, 4 пластины-гребня с шарнирами, замок с чекой ──
t = M('G24_tail')
t.rev(PROF_TAIL, 64, Z_OLIVE)
t.rev([(76.6, 1368.0), (77.6, 1369.0), (77.6, 1381.0), (76.6, 1382.0)], 64, Z_STRAP, cap0=False, cap1=False)
R_H = 0.207                                                                      # линия шарниров крыльев (радиус)
STUB = [(1388.0, 0.170), (1390.0, R_H - 0.0095), (1794.0, R_H - 0.0095), (1760.0, 0.062), (1650.0, 0.118), (1500.0, 0.164)]
STUB_T = 0.010
for ph in PHI:
    t.foil([(y(x_), r_) for x_, r_ in STUB], plane(ph), STUB_T, 0.004, 0.010, Z_STUB)
    for xa, xb in ((1398.0, 1470.0), (1560.0, 1640.0), (1720.0, 1786.0)):        # петли шарнира на пластине (неподвижные)
        p0 = D(ph) * R_H + YA * y(xa); p1 = D(ph) * R_H + YA * y(xb)
        t.lathe([(0.0085, 0.0), (0.0085, (p1 - p0).length)], 12, mat(p0, (p1 - p0).normalized(), D(ph)), Z_STUB, round_=True)
        t.prism(D(ph) * (R_H - 0.006) + YA * y(xa + 2), D(ph) * (R_H - 0.006) + YA * y(xb - 2), 0.007, 0.008, side=A_(ph), zone=Z_STUB)   # перемычка петли к пластине
for sg in (1, -1):                                                               # замок с чекой на бортах
    r_ = rp(73.0); t.prism((sg * r_, y(1552), -0.010), (sg * r_, y(1600), -0.010), 0.024, 0.014, side=UP, zone=Z_STEEL)
    t.prism((sg * (r_ + 0.006), y(1556), -0.010), (sg * (r_ + 0.006), y(1596), -0.010), 0.010, 0.006, side=UP, zone=Z_DARK)
tail = t.obj()

# ── крылья: в файле сложены в горизонталь (поворот −45° у 45° и 315°, +45° у 135° и 225° от креста ×), начало — на линии шарнира у передней кромки ──
WING = [(1392.0, 0.000), (1392.0, 0.236), (1402.0, 0.254), (1418.0, 0.259), (1745.0, 0.259), (1800.0, 0.224), (1800.0, 0.000)]   # (x пикс., от шарнира наружу, м)
FOLD = {45.0: 0.0, 135.0: 180.0, 225.0: 180.0, 315.0: 360.0}                     # направление сложенного крыла (угол от +X к +Z)
wings = []; WING_T = 0.008
for i, ph in enumerate(PHI):
    pv = D(ph) * R_H + YA * y(1392.0); w = M(f'wing{i + 1}', pv)
    phf = FOLD[ph]; df = D(phf); af = A_(phf)
    mw = Matrix(((0, df.x, af.x, pv.x), (1, df.y, af.y, pv.y), (0, df.z, af.z, pv.z), (0, 0, 0, 1)))
    pts = [(y(x_) - pv.y, r_ + 0.0098) for x_, r_ in WING]
    w.foil(pts, mw, WING_T, 0.0028, 0.014, Z_WING)
    for xa, xb in ((1474.0, 1556.0), (1644.0, 1716.0)):                          # петли шарнира на крыле — между петлями пластины
        p0 = V((pv.x, y(xa), pv.z)); p1 = V((pv.x, y(xb), pv.z))
        w.lathe([(0.0085, 0.0), (0.0085, (p1 - p0).length)], 12, mat(p0, (p1 - p0).normalized(), df), Z_WING, round_=True)
        w.prism(p0 + df * 0.0075 + YA * (-0.005), p1 + df * 0.0075 + YA * 0.005, 0.007, 0.006, side=df, zone=Z_WING)   # перемычка петли к крылу
    wings.append(w.obj())

OBJS = [seeker, ccg, *canards, body, back, lugs, tail, *wings]
bpy.context.view_layer.update()
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in OBJS}; print('треугольников', sum(tris.values()), tris)
pts = [o.matrix_world @ v.co for o in OBJS for v in o.data.vertices]
LEN = max(p.y for p in pts) - min(p.y for p in pts)
print('габарит: длина %.3f, x %.3f…%.3f, z %.3f…%.3f' % (LEN, min(p.x for p in pts), max(p.x for p in pts), min(p.z for p in pts), max(p.z for p in pts)))
wtop = max((o.matrix_world @ v.co).z for o in wings for v in o.data.vertices); ctop = max((o.matrix_world @ v.co).z for o in canards for v in o.data.vertices)
print(f'верх проушин {LUG_TOP:.4f}, верх сложенных крыльев {wtop:.4f}, верх рулей {ctop:.4f}')
assert wtop < LUG_TOP - 0.05, 'сложенные крылья выше проушин'
PJ = dict(zones=ZN, S=S, X0=X0, lug_y=LUG_Y, lug_top=LUG_TOP, rb=RB, rg=RG, phi=PHI, fold=FOLD, r_h=R_H, can_x=CAN_X, wing_x0=1392.0, sb_top=SB_TOP,
          prof_body=PROF_BODY, prof_tail=PROF_TAIL, length=LEN)
_out = os.environ.get('G24_OUT', HERE); os.makedirs(os.path.join(_out, '_maps'), exist_ok=True); json.dump(PJ, open(os.path.join(_out, '_maps', 'parts.json'), 'w'), ensure_ascii=False)
print('build.py: готово')
