# _compare.py — листы «картинка Mark | проба» одной высоты → _проба/сравнение_*.jpg; медиана цвета белого борта на фото 05 и пробе t1. /usr/bin/python3 _compare.py
import sys, site, os; sys.path.append(site.getusersitepackages())
from PIL import Image
HD = os.path.dirname(os.path.abspath(__file__)); PR = os.path.join(HD, '_проба'); RF = os.path.join(HD, 'референсы')
PAIRS = (('t1_как_05', '05_музей_белая_ALCM_сбоку.png'), ('t2_как_01', '01_фото_полёт_ранняя_сбоку.webp'), ('t3_как_02', '02_рендер_полёт_серая_жёлтая_полоса.webp'),
         ('t4_как_03', '03_рендер_спереди_сбоку_раскрыта.png'), ('t5_как_04', '04_рендер_сзади_сбоку_заборник_сопло.webp'), ('t6_как_07_сложена', '07_виды_сложена_и_раскрыта.png'))
for shot, ref in PAIRS:
    p = os.path.join(PR, shot + '.png')
    if not os.path.exists(p): continue
    a = Image.open(os.path.join(RF, ref)).convert('RGB'); b = Image.open(p).convert('RGB'); h = 720
    a = a.resize((int(a.width * h / a.height), h)); b = b.resize((int(b.width * h / b.height), h))
    c = Image.new('RGB', (a.width + b.width + 10, h), (30, 30, 30)); c.paste(a, (0, 0)); c.paste(b, (a.width + 10, 0))
    c.save(os.path.join(PR, 'сравнение_' + shot[3:] + '.jpg'), quality=88); print('лист', shot)


def med(im, box):
    px = sorted(im.crop(box).getdata(), key=lambda q: sum(q)); return px[len(px) // 2]
p = os.path.join(PR, 't1_как_05.png')
if os.path.exists(p):
    print('медиана борта: фото 05', med(Image.open(os.path.join(RF, PAIRS[0][1])).convert('RGB'), (60, 125, 140, 150)),
          'проба', med(Image.open(p).convert('RGB'), tuple(int(v) for v in sys.argv[1:5]) if len(sys.argv) > 4 else (300, 380, 500, 420)))
