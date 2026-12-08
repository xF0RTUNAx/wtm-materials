# make_decals.py — трафареты AGM-86 (белая с надписями - слово Mark 2026-12-08, образец 05): строки 2048 × 128 пикс., белое по прозрачному (цвет задаёт окраска).
#   USAF и ALCM - крупные надписи борта (05); знак ВВС - три строки в одной рамке (синий круг с полосами, белые звезда и полосы, красная полоса);
#   мелкие трафареты вымышлены (номера партии и т. п. не с картинок). Фирменных знаков нет.   /usr/bin/python3 make_decals.py
import os, json, sys, site, math
sys.path.append(site.getusersitepackages())
from PIL import Image, ImageDraw, ImageFont
H = os.path.dirname(os.path.abspath(__file__))
AK = '/System/Library/Fonts/Supplemental/Arial Black.ttf'
NB = next(p for p in ('/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf', '/System/Library/Fonts/Supplemental/Arial Bold.ttf') if os.path.exists(p))
AB = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
ROWS = [('USAF', AK), ('ALCM', AB), ('NO STEP', NB), ('DANGER', NB), ('HOIST POINT', NB), ('LOT 86-0412   SER 3127', NB), ('@R_BLUE', None), ('@R_WHITE', None),
        ('@R_RED', None), ('LIFT HERE', NB), ('!', AB), ('EXPLOSIVE - HANDLE WITH CARE', NB), ('GND', NB), ('AF 86-0412', AB)]
SS = 4                                                                    # рисуем знак вчетверо крупнее и уменьшаем - гладкие кромки
D = 100; RW = 230                                                         # знак: круг 100 пикс., полосы на всю ширину 230


def roundel(kind):
    W, Hh = RW * SS, 100 * SS; im = Image.new('L', (W, Hh), 0); d = ImageDraw.Draw(im); cx, cy, R = W / 2, Hh / 2, D * SS / 2
    bh, bw = 0.50 * D * SS, RW * SS / 2; brd = 0.06 * D * SS
    if kind == 'blue':
        d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=255); d.rectangle([cx - bw, cy - bh / 2, cx + bw, cy + bh / 2], fill=255)
    else:
        if kind == 'white':
            star = []
            for k in range(10):
                r = R * 0.94 if k % 2 == 0 else R * 0.94 * 0.382; a = -math.pi / 2 + math.pi * k / 5
                star.append((cx + r * math.cos(a), cy + r * math.sin(a)))
            d.polygon(star, fill=255)
            for s in (-1, 1): d.rectangle(sorted([cx + s * (R * 0.92), cx + s * (bw - brd)]) and [min(cx + s * R * 0.92, cx + s * (bw - brd)), cy - bh / 2 + brd, max(cx + s * R * 0.92, cx + s * (bw - brd)), cy + bh / 2 - brd], fill=255)
        else:
            for s in (-1, 1): d.rectangle([min(cx + s * R * 0.97, cx + s * (bw - brd)), cy - bh * 0.13, max(cx + s * R * 0.97, cx + s * (bw - brd)), cy + bh * 0.13], fill=255)
    return im.resize((RW, 100), Image.LANCZOS)


im = Image.new('RGBA', (2048, 128 * len(ROWS)), (0, 0, 0, 0)); widths = []
for row, (txt, fp) in enumerate(ROWS):
    if txt.startswith('@R_'):
        t = roundel(txt[3:].lower()); w = t.width
    else:
        f = ImageFont.truetype(fp, 220); t = Image.new('L', (4600, 320), 0); ImageDraw.Draw(t).text((20, 20), txt, font=f, fill=255)
        t = t.crop(t.getbbox()); k = 100 / t.height; w = min(2030, int(t.width * k)); t = t.resize((w, 100), Image.LANCZOS)
    a = Image.new('RGBA', t.size, (255, 255, 255, 0)); a.putalpha(t); im.paste(a, (4, row * 128 + 14), a); widths.append((w + 8) / 2048)
im.save(os.path.join(H, 'a86_decals.png')); json.dump({'rows': [r[0] for r in ROWS], 'w': widths}, open(os.path.join(H, 'a86_decals.json'), 'w'), ensure_ascii=False)
print('строк', len(ROWS), [round(x, 3) for x in widths])
