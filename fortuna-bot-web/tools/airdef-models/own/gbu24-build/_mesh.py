# _mesh.py — построитель сеток (взят из своей GBU-10/build.py: тела вращения с прямоугольной развёрткой, пластины с заострёнными кромками). Исполняется из build.py.
def mat(o, z, x=None):
    z = V(z).normalized(); x = V(x) if x is not None else (V((1, 0, 0)) if abs(z.x) < 0.9 else V((0, 1, 0))); x = (x - z * x.dot(z)).normalized(); w = z.cross(x); o = V(o)
    return Matrix(((x.x, w.x, z.x, o.x), (x.y, w.y, z.y, o.y), (x.z, w.z, z.z, o.z), (0, 0, 0, 1)))


AX = mat((0, 0, 0), (0, 1, 0), (0, 0, -1))                                       # ось корпуса: шов снизу


class M:
    """Части одного объекта: зона - индекс материала; швы размечаются при сборке, резкие рёбра - по углу, круглое помечается."""
    def __init__(s, name, origin=(0, 0, 0)): s.name = name; s.origin = V(origin); s.bm = bmesh.new(); s.fl = s.bm.edges.layers.int.new('round'); s.uvl = s.bm.loops.layers.uv.new('preuv'); s.stl = s.bm.faces.layers.int.new('strip')

    def loft(s, rings, zone, closed=True, cap0=True, cap1=True, round_=True, loop=False):
        bm = s.bm; vs = [[bm.verts.new(p) for p in r] for r in rings]; fs = []; pairs = list(zip(vs, vs[1:])) + ([(vs[-1], vs[0])] if loop else [])
        for a, b in pairs:
            if len(a) == 1:
                for i in range(len(b)): fs.append(bm.faces.new((a[0], b[i], b[(i + 1) % len(b)])))
            elif len(b) == 1:
                for i in range(len(a)): fs.append(bm.faces.new((a[i], a[(i + 1) % len(a)], b[0])))
            else:
                n = len(a)
                for i in range(n if closed else n - 1): fs.append(bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])))
        if not loop:
            if cap0 and len(vs[0]) > 2: fs.append(bm.faces.new(list(reversed(vs[0]))))
            if cap1 and len(vs[-1]) > 2: fs.append(bm.faces.new(vs[-1]))
        for f in fs: f.material_index = zone; f.smooth = True
        s.last = fs
        for a, b in pairs:
            if len(a) > 1 and len(b) > 1:
                e = bm.edges.get((a[0], b[0]))
                if e: e.seam = True
                if round_:
                    for i in range(len(a)):
                        e = bm.edges.get((a[i], b[i]))
                        if e: e[s.fl] = 1
        return vs

    def lathe(s, prof, n, m_=None, zone=Z_OLIVE, rot=0.0, cap0=True, cap1=True, round_=True, loop=False, strip=True):
        m_ = m_ if m_ is not None else Matrix.Identity(4); rings = []
        for r_, z in prof:
            rings.append([m_ @ V((0, 0, z))] if r_ <= 1e-7 else [m_ @ V((r_ * math.cos(rot + 2 * pi * k / n), r_ * math.sin(rot + 2 * pi * k / n), z)) for k in range(n)])
        vs = s.loft(rings, zone, True, cap0, cap1, round_, loop)
        if strip:                                                                # торцы плоско: иначе развёртка гнёт их вместе с кольцом
            im = m_.inverted(); ends = [r_ for r_ in (vs[0], vs[-1]) if len(r_) > 2]
            for f in s.last:
                if len(f.verts) == n and not loop:
                    f[s.stl] = 1
                    for l_ in f.loops:
                        q = im @ l_.vert.co; l_[s.uvl].uv = (q.x, q.y)
        if strip:                                                                # развёртка заранее: прямоугольная полоса вокруг оси, шов снизу (конус иначе раскладывается широкой дугой)
            P_ = list(prof) + ([prof[0]] if loop else []); ss = [0.0]
            for (r0, z0), (r1, z1) in zip(P_, P_[1:]): ss.append(ss[-1] + math.hypot(r1 - r0, z1 - z0))
            du = 2 * pi * (sum(r_ for r_, _ in prof) / len(prof)) / n; nr = len(vs)
            for i in range(len(ss) - 1):
                a, b = vs[i], vs[(i + 1) % nr]
                for k in range(n):
                    k1 = (k + 1) % n
                    tri = (a[0], b[k], b[k1]) if len(a) == 1 else ((a[k], a[k1], b[0]) if len(b) == 1 else (a[k], a[k1], b[k1], b[k])); f = s.bm.faces.get(tri)
                    if f is None: continue
                    f[s.stl] = 1
                    for l_ in f.loops:
                        ina = l_.vert in a; ring_ = a if ina else b
                        uu = (k + 0.5) if len(ring_) == 1 else (k if ring_[k] is l_.vert else k + 1)
                        l_[s.uvl].uv = (uu * du, ss[i] if ina else ss[i + 1])
        return vs

    def rev(s, prof_px, n, zone, **kw):
        """Тело вращения вокруг оси бомбы; профиль в пикселях референс_1: (радиус, x)."""
        return s.lathe([(rp(r_), y(x)) for r_, x in prof_px], n, AX, zone, **kw)

    def prism(s, p0, p1, w, h, side=None, zone=Z_OLIVE):
        p0, p1 = V(p0), V(p1); t = (p1 - p0).normalized(); side = V(side) if side is not None else (V((1, 0, 0)) if abs(t.x) < 0.9 else V((0, 1, 0))); sd = (side - t * side.dot(t)).normalized(); u = sd.cross(t)
        ring = lambda p: [p + sd * a + u * b for a, b in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]
        return s.loft([ring(p0), ring(p1)], zone, True, True, True, False)

    def foil(s, pts, m_, t, te, inset, zone):
        """Тонкая пластина с заострёнными кромками: pts - контур (a, b) в осях m_, t - толщина посередине, te - у кромки, inset - ширина скоса."""
        c = sum((V(p) for p in pts), V((0, 0))) / len(pts); ins = []
        for p in pts:
            d = c - V(p); ins.append(V(p) + d.normalized() * min(inset, d.length * 0.45))
        ring = lambda P_, z: [m_ @ V((a.x if hasattr(a, 'x') else a[0], a.y if hasattr(a, 'y') else a[1], z)) for a in P_]
        vs = s.loft([ring(ins, -t / 2), ring(pts, -te / 2), ring(pts, te / 2), ring(ins, t / 2)], zone, True, True, True, False)
        # развёртка заранее: обе стороны плоско в осях пластины, кромка - отдельной полосой по периметру
        n = len(pts); P2 = [V(q) for q in pts]; cum = [0.0]
        for i in range(n): cum.append(cum[-1] + (P2[(i + 1) % n] - P2[i]).length)
        where = {v: (ri, k) for ri, r_ in enumerate(vs) for k, v in enumerate(r_)}; im = m_.inverted()
        for f in s.last:
            f[s.stl] = 1; rs = {where[v][0] for v in f.verts}
            if rs == {1, 2}:
                ks = [where[v][1] for v in f.verts]; wrap = (n - 1 in ks) and (0 in ks)
                for l_ in f.loops:
                    ri, k = where[l_.vert]; l_[s.uvl].uv = (cum[n] if (wrap and k == 0) else cum[k], 0.0 if ri == 1 else te)
            else:
                for l_ in f.loops:
                    q = im @ l_.vert.co; l_[s.uvl].uv = (q.x, q.y)
        return vs

    def tube(s, pts, r_, n=6, zone=Z_STEEL):
        pts = [V(p) for p in pts]; rings = []; m = len(pts); up = None
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, m - 1)] - pts[max(i - 1, 0)]).normalized()
            if up is None: up = V((1, 0, 0)) if abs(t.z) > 0.9 else V((0, 0, 1))
            sd = t.cross(up).normalized(); u = sd.cross(t); up = u; rings.append([p + (sd * math.cos(2 * pi * k / n) + u * math.sin(2 * pi * k / n)) * r_ for k in range(n)])
        return s.loft(rings, zone, True, True, True, True)

    def finish(s, sharp=math.radians(38), seam=math.radians(62)):
        bm = s.bm; bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for e in bm.edges:
            if len(e.link_faces) != 2: e.seam = True; e.smooth = False; continue
            a = e.calc_face_angle(0.0)
            e.smooth = True if e[s.fl] == 1 else a < sharp
            if a > seam and e[s.fl] != 1: e.seam = True

    def obj(s):
        s.finish()
        for v in s.bm.verts: v.co -= s.origin
        me = bpy.data.meshes.new(s.name); s.bm.to_mesh(me); s.bm.free(); o = bpy.data.objects.new(s.name, me); mk.col.objects.link(o); o.location = s.origin
        for m_ in MATS: me.materials.append(m_)
        return o


