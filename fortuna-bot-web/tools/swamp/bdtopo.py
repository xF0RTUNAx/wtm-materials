# «Туманная топь» на реальной земле (tools/swamp/PLAN.md; копия tools/north - место Монт-д'Аре, Йен-Элез): слои IGN BD TOPO V3 (© IGN, Licence Ouverte Etalab 2.0) для квадрата зоны боя.
# WFS Géoplateforme, GeoJSON в EPSG:4326, листами по 1000 записей (startIndex; сортировка по cleabs - иначе листы могут перекрываться),
# квадрат режется на клетки 4 × 4, чтобы запросы были короткими. Пишет tools/swamp/data/<слой>.json - список записей
# {p: свойства (только нужные), g: геометрия в метрах игры [x, z]}. Проекция - как у height.py (tmerc 48,36 / −3,88; z - на юг).
#   /usr/bin/python3 tools/swamp/bdtopo.py <слой> [потоков]      слои: surface_hydrographique, batiment, troncon_de_route, ...
import sys, os, json, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from rasterio.warp import transform as rtf
from rasterio.crs import CRS

LAT0, LON0, HALF = 48.36, -3.88, 16400.0
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data'); os.makedirs(OUT, exist_ok=True)
CW, CG = CRS.from_proj4(f'+proj=tmerc +lat_0={LAT0} +lon_0={LON0} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs'), CRS.from_epsg(4326)
class TW:
  transform = staticmethod(lambda xs, ys: rtf(CG, CW, xs, ys))
class TB:
  transform = staticmethod(lambda xs, ys: rtf(CW, CG, xs, ys))
KEEP = {
  'surface_hydrographique': ['nature', 'persistance', 'position_par_rapport_au_sol'],
  'batiment': ['nature', 'usage_1', 'hauteur', 'nombre_d_etages', 'altitude_minimale_sol', 'altitude_maximale_toit', 'materiaux_de_la_toiture'],
  'troncon_de_route': ['nature', 'importance', 'nombre_de_voies', 'largeur_de_chaussee', 'position_par_rapport_au_sol', 'urbain'],
  'troncon_de_voie_ferree': ['nature', 'nombre_de_voies', 'position_par_rapport_au_sol', 'electrifie'],
  'construction_lineaire': ['nature', 'hauteur'],
  'zone_de_vegetation': ['nature'],
  'construction_surfacique': ['nature'],
  'piste_d_aerodrome': ['nature', 'fonction'],
  'equipement_de_transport': ['nature'],
  'zone_d_activite_ou_d_interet': ['nature', 'categorie', 'toponyme'],   # аббатство, бывшая АЭС, торфоразработки - для мест целей
  'zone_d_habitation': ['nature', 'toponyme'],
}
t0 = time.time()
def log(s): print(f'{time.time() - t0:7.1f} с  {s}', flush=True)

def get(url):
    for t in range(6):
        try: return json.loads(urllib.request.urlopen(url, timeout=240).read())
        except Exception as e: log(f'  повтор ({e})'); time.sleep(5 + 10 * t)
    raise RuntimeError('не скачано: ' + url)

def conv(g):
    t = g['type']; c = g['coordinates']
    def ring(r): xs, ys = TW.transform([p[0] for p in r], [p[1] for p in r]); return [[round(x, 2), round(-y, 2)] for x, y in zip(xs, ys)]
    if t == 'Point': return {'t': 'pt', 'c': ring([c])[0]}
    if t == 'LineString': return {'t': 'ln', 'c': [ring(c)]}
    if t == 'MultiLineString': return {'t': 'ln', 'c': [ring(l) for l in c]}
    if t == 'Polygon': return {'t': 'pg', 'c': [[ring(r) for r in c]]}
    if t == 'MultiPolygon': return {'t': 'pg', 'c': [[ring(r) for r in p] for p in c]}
    return None

def cell(L, ci, cj, K):
    s = 2 * HALF / K; x0, z0 = -HALF + ci * s, -HALF + cj * s
    lo, la = TB.transform([x0, x0 + s, x0, x0 + s], [-z0, -z0, -(z0 + s), -(z0 + s)])
    b = (min(la), min(lo), max(la), max(lo))
    out, start = {}, 0
    while True:
        q = {'SERVICE': 'WFS', 'VERSION': '2.0.0', 'REQUEST': 'GetFeature', 'TYPENAMES': f'BDTOPO_V3:{L}', 'OUTPUTFORMAT': 'application/json',
             'SRSNAME': 'EPSG:4326', 'COUNT': 1000, 'STARTINDEX': start, 'SORTBY': 'cleabs',
             'BBOX': f'{b[0]},{b[1]},{b[2]},{b[3]},urn:ogc:def:crs:EPSG::4326'}
        d = get('https://data.geopf.fr/wfs/ows?' + urllib.parse.urlencode(q))
        fs = d.get('features', [])
        for f in fs:
            p = f['properties']; g = f.get('geometry')
            if g: out[p['cleabs']] = {'p': {k: p.get(k) for k in KEEP.get(L, [])}, 'g': conv(g)}
        if len(fs) < 1000: break
        start += 1000
    return out

if __name__ == '__main__':
    L = sys.argv[1]; NW = int(sys.argv[2]) if len(sys.argv) > 2 else 4; K = 4 if L != 'batiment' else 12
    allf = {}; cells = [(i, j) for j in range(K) for i in range(K)]; done = 0
    with ThreadPoolExecutor(NW) as ex:
        for r in ex.map(lambda c: cell(L, c[0], c[1], K), cells):
            allf.update(r); done += 1; log(f'{L}: клеток {done}/{len(cells)}, записей {len(allf)}')
    json.dump({'layer': L, 'src': 'IGN BD TOPO V3, © IGN, Licence Ouverte Etalab 2.0', 'f': list(allf.values())}, open(f'{OUT}/{L}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    log(f'готово: {len(allf)} записей → {OUT}/{L}.json')
