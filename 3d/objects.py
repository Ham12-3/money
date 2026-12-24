"""The 3D objects on the page: coin, stack coin, umbrella, car, tram, house and key.

blender -b --factory-startup -P 3d/objects.py -- <out.glb>
Only the car is a downloaded model (3d/assets/car/CarConcept.glb, see README). Materials are
just names here; src/scene.js decides how each one looks. One Blender unit is a metre.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
TEXTURED = {'brick', 'slate'}
M = {}
def mat(n):
    if n not in M: M[n] = bpy.data.materials.new(n)
    return M[n]

class Kit:
    """Collects boxes per material, then becomes one mesh with metre-scale UVs."""
    def __init__(s, name): s.name, s.b = name, {}
    def bm(s, m): return s.b.setdefault(m, bmesh.new())
    def box(s, x0, x1, y0, y1, z0, z1, m, bevel=0):
        bm = s.bm(m); v = [bm.verts.new(p) for p in [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]]
        f = [bm.faces.new([v[i] for i in q]) for q in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]]
        if bevel: bmesh.ops.bevel(bm, geom=list({e for q in f for e in q.edges}), offset=bevel, segments=2, profile=.6, affect='EDGES')
    def quad(s, pts, m):
        bm = s.bm(m); bm.faces.new([bm.verts.new(p) for p in pts])
    def slab(s, pts, t, m):
        bm = s.bm(m); n = (Vector(pts[1]) - Vector(pts[0])).cross(Vector(pts[3]) - Vector(pts[0])).normalized(); n = n if n.z > 0 else -n
        lo = [bm.verts.new(p) for p in pts]; hi = [bm.verts.new(Vector(p) + n * t) for p in pts]
        bm.faces.new(lo); bm.faces.new(hi)
        for a in range(4): bm.faces.new((lo[a], lo[(a + 1) % 4], hi[(a + 1) % 4], hi[a]))
    def prism(s, yz, x0, x1, m):
        bm = s.bm(m); a = [bm.verts.new((x0, *p)) for p in yz]; b = [bm.verts.new((x1, *p)) for p in yz]
        bm.faces.new(a); bm.faces.new(b)
        for i in range(len(yz)): bm.faces.new((a[i], a[(i + 1) % len(yz)], b[(i + 1) % len(yz)], b[i]))
    def loft(s, rings, m, cap=True):
        bm = s.bm(m); R = [[bm.verts.new(p) for p in r] for r in rings]; n = len(R[0])
        for a, b in zip(R, R[1:]):
            for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        if cap: bm.faces.new(R[0]); bm.faces.new(R[-1])
    def wall(s, x0, x1, z0, z1, y0, y1, holes, m):
        xs = sorted({x0, x1, *[h[0] for h in holes], *[h[1] for h in holes]}); zs = sorted({z0, z1, *[h[2] for h in holes], *[h[3] for h in holes]})
        for a, b in zip(xs, xs[1:]):
            for c, d in zip(zs, zs[1:]):
                if not any(h[0] <= a and b <= h[1] and h[2] <= c and d <= h[3] for h in holes): s.box(a, b, y0, y1, c, d, m)
    def cyl(s, p, q, r, m, n=20, r2=None):
        p, q = Vector(p), Vector(q); d = q - p
        t = Matrix.Translation((p + q) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        bmesh.ops.create_cone(s.bm(m), cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=d.length, matrix=t)
    def ball(s, p, r, m): bmesh.ops.create_uvsphere(s.bm(m), u_segments=24, v_segments=16, radius=r, matrix=Matrix.Translation(p))
    def drape(s, x0, x1, z0, z1, y, m, folds=9, depth=.05):
        bm = s.bm(m); n = folds * 8; rows = []
        for z in (z0, (z0 + z1) / 2, z1):
            rows.append([bm.verts.new((x0 + (x1 - x0) * i / n, y + depth * math.sin(i / 8 * math.tau) * (1.15 if z == z0 else .8), z)) for i in range(n + 1)])
        for a, b in zip(rows, rows[1:]):
            for i in range(n): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    def join(s, parent, smooth=35):
        for m, bm in s.b.items():
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            if m in TEXTURED:
                uv = bm.loops.layers.uv.new('UVMap')
                for f in bm.faces:
                    n = [abs(c) for c in f.normal]; k = n.index(max(n))
                    for l in f.loops:
                        p = l.vert.co; l[uv].uv = (p.y, p.z) if k == 0 else (p.x, p.z) if k == 1 else (p.x, p.y * 1.22)
            me = bpy.data.meshes.new(s.name + '_' + m); bm.to_mesh(me); bm.free(); add(me, m, parent, smooth)

def add(me, m, parent, smooth=35):
    me.materials.clear(); me.materials.append(mat(m)); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(smooth))
    o = bpy.data.objects.new(me.name, me); S.collection.objects.link(o); o.parent = parent; return o
def root(name):
    e = bpy.data.objects.new(name, None); S.collection.objects.link(e); return e
def flat(name, splines, m, parent, depth, bevel, at=Matrix(), res=2):
    """A filled outline (holes allowed), extruded with soft edges."""
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'; c.extrude = depth; c.bevel_depth = bevel; c.bevel_resolution = res; c.offset = -bevel
    for pts in splines:
        s = c.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = True
        for p, q in zip(s.points, pts): p.co = (*q, 0, 1)
    return bake(c, name, m, parent, at)
FONT = bpy.data.fonts.load(os.path.join(bpy.utils.system_resource('DATAFILES'), 'fonts', 'Inter.woff2'))
def word(t, size, m, parent, at, depth=.004, bevel=.0015):
    c = bpy.data.curves.new('t', 'FONT'); c.body = t; c.font = FONT; c.size = size; c.extrude = depth; c.bevel_depth = bevel; c.bevel_resolution = 1; c.resolution_u = 3; c.align_x = 'CENTER'; c.align_y = 'CENTER'
    return bake(c, 'word', m, parent, at)
def bake(c, name, m, parent, at):
    o = bpy.data.objects.new(name, c); S.collection.objects.link(o); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    me.transform(at); return add(me, m, parent, 32)
def circle(r, n, cx=0, cy=0): return [(cx + r * math.cos(i / n * math.tau), cy + r * math.sin(i / n * math.tau)) for i in range(n)]

# ---------------------------------------------------------------- coins, lying flat, radius 1
T = .075
def revolve(k, prof, n, m, reeds=0):
    rings = []
    for r, z, edge in prof:
        rings.append([((r - (.012 if edge and reeds and i % 2 else 0)) * math.cos(i / n * math.tau), (r - (.012 if edge and reeds and i % 2 else 0)) * math.sin(i / n * math.tau), z) for i in range(n)])
    k.loft(rings, m, cap=False)
def coin(name, n, detail):
    e = root(name); k = Kit(name)
    f = T - .018
    revolve(k, [(.70, f, 0), (.905, f, 0), (.925, T, 0), (.975, T, 0), (.995, T - .012, 1), (.995, -T + .012, 1), (.975, -T, 0), (.925, -T, 0), (.905, -f, 0), (.70, -f, 0)], n, 'brass', True)
    for s in (1, -1):
        rings = [[(r * math.cos(i / 96 * math.tau), r * math.sin(i / 96 * math.tau), s * z) for i in range(96)] for r, z in ((.70, f - .01), (.698, f + .004), (.69, f + .006), (.68, f + .002), (.02, f + .002))]
        k.loft(rings, 'silver', cap=False); 
    k.join(e, 40)
    if not detail: return e
    w, h = .40, .36
    em = [(-w, -h), (-w, h), (-w + .17, h), (0, .0), (w - .17, h), (w, h), (w, -h), (w - .17, -h), (w - .17, h - .27), (.055, -.20), (-.055, -.20), (-w + .17, h - .27), (-w + .17, -h)]
    for flip in (0, 1):
        turn = Matrix.Rotation(math.pi * flip, 4, 'X')
        flat('em', [em], 'silver', e, .016, .012, turn @ Matrix.Translation((0, 0, f)), 3)
        text = 'RENT \u2022 BILLS \u2022 EVERYDAY \u2022 RAINY DAY \u2022 CAR \u2022 LISBON \u2022 HOME \u2022 '
        W = {'I': .55, ' ': .55, '\u2022': .8, 'M': 1.25, 'L': .85, 'E': .9, 'S': .92, 'V': 1, 'O': 1.12, 'N': 1.1, 'D': 1.06}
        tot = sum(W.get(c, 1) for c in text); a = 0
        for c in text:
            wd = W.get(c, 1); mid = (a + wd / 2) / tot * math.tau; a += wd
            if c != ' ': word(c, .125, 'brass', e, turn @ Matrix.Rotation(-mid, 4, 'Z') @ Matrix.Translation((0, .812, f)), .006, .003)
    return e
coin('coin', 320, True)
coin('disc', 120, False)   # thin columns and the small stacks
coin('dischd', 420, False) # the four big stacks

# ---------------------------------------------------------------- umbrella: canopy radius 1.15, tip up
def umbrella():
    e = root('umbrella'); k = Kit('umbrella'); G, U, V, R = 8, 12, 14, 1.15
    def at(a, t, lift=0):
        g = a / math.tau * G; q = math.sin((g % 1) * math.pi); r = R * t * (1 - .075 * q * t ** 3)
        z = .47 * (1 - t ** 2.15) - .035 * q * math.sin(t * math.pi) - .02 * t ** 6 + .012 * q * t ** 8 + lift
        return Vector((r * math.cos(a), r * math.sin(a), z + 1.05))
    bm = k.bm('cloth'); N = G * U
    rows = [[bm.verts.new(at(i / N * math.tau, max(.012, j / V))) for i in range(N)] for j in range(V + 1)]
    for a, b in zip(rows, rows[1:]):
        for i in range(N): bm.faces.new((a[i], a[(i + 1) % N], b[(i + 1) % N], b[i]))
    for g in range(G):
        a = g / G * math.tau; pts = [at(a, j / V, -.012) for j in range(V + 1)]
        for p, q in zip(pts, pts[1:]): k.cyl(p, q, .0065, 'chrome', 6)
        k.ball(at(a, 1.0) + Vector((math.cos(a), math.sin(a), 0)) * .008, .014, 'chrome')
        k.cyl(at(a, .5, -.02), (.03 * math.cos(a), .03 * math.sin(a), .92), .005, 'chrome', 6)
    k.cyl((0, 0, -.30), (0, 0, 1.56), .0125, 'chrome', 16); k.cyl((0, 0, 1.53), (0, 0, 1.67), .017, 'chrome', 16, r2=.007); k.cyl((0, 0, .88), (0, 0, .95), .032, 'dark', 20)
    path = [Vector((0, 0, -.20 - i * .02)) for i in range(9)] + [Vector((.085 - .085 * math.cos(i / 16 * math.pi * 1.12), 0, -.37 - .085 * math.sin(i / 16 * math.pi * 1.12))) for i in range(1, 17)]
    rings = []
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized(); n = d.cross(Vector((0, 1, 0))).normalized(); r = .023 * (1 if i < len(path) - 1 else .6)
        rings.append([p + (n * math.cos(j / 16 * math.tau) + Vector((0, 1, 0)) * math.sin(j / 16 * math.tau)) * r for j in range(16)])
    k.loft(rings, 'wood'); k.cyl((0, 0, -.2), (0, 0, -.17), .0245, 'brass', 20)
    k.join(e, 50)
umbrella()

# ---------------------------------------------------------------- house
DOOR, WIN = (1.0, 2.0, .16, 2.72), (-1.8, .1, .82, 2.6)
UP = [(-1.55, -.35, 3.5, 5.08), (.95, 2.05, 3.5, 5.08)]

def sash(k, h, y=.13, bars=1):
    x0, x1, z0, z1 = h; zm = (z0 + z1) / 2; t = .055
    for a, b, c, d in [(x0, x0 + t, z0, z1), (x1 - t, x1, z0, z1), (x0 + t, x1 - t, z1 - t, z1), (x0 + t, x1 - t, z0, z0 + t * 1.4)]: k.box(a, b, y, y + .09, c, d, 'timber', .004)
    for lo, hi, yy in [(z0 + t, zm + .02, y + .045), (zm - .02, z1 - t, y + .005)]:
        for a, b, c, d in [(x0 + t, x0 + t + .045, lo, hi), (x1 - t - .045, x1 - t, lo, hi), (x0 + t + .045, x1 - t - .045, lo, lo + .05), (x0 + t + .045, x1 - t - .045, hi - .045, hi)]: k.box(a, b, yy, yy + .038, c, d, 'timber', .004)
        for i in range(1, bars + 1):
            x = x0 + (x1 - x0) * i / (bars + 1); k.box(x - .011, x + .011, yy + .005, yy + .03, lo, hi, 'timber')
        k.quad([(x0 + t, yy + .02, lo), (x1 - t, yy + .02, lo), (x1 - t, yy + .02, hi), (x0 + t, yy + .02, hi)], 'glass')
def house(name, door, brick, home=False):
    k = Kit(name); W = 2.5; eave = 5.75; D = 8.4
    k.wall(-W, W, -.2, eave, 0, .3, [DOOR, WIN, *UP], brick)
    for h in [WIN, *UP]:
        k.box(h[0] - .14, h[1] + .14, -.025, .14, h[3], h[3] + .24, 'stone', .008)            # lintel
        k.box(h[0] - .1, h[1] + .1, -.075, .16, h[2] - .1, h[2], 'stone', .01)               # sill
        sash(k, h, bars=2 if h is WIN else 1)
    k.box(DOOR[0] - .14, DOOR[1] + .14, -.03, .14, DOOR[3], DOOR[3] + .26, 'stone', .008)
    k.box(DOOR[0] - .12, DOOR[1] + .12, -.36, .3, -.1, .16, 'stone', .015)                       # step
    k.box(-W, W, -.03, .02, 3.02, 3.14, 'stone', .006)                                            # string course
    k.box(-W, W, -.05, 0, -.2, .3, 'stone', .01)
    k.box(-W, W, -.1, .02, eave - .16, eave, 'stone', .008)                                       # cornice
    for i in range(20): x = -W + .125 + i * .25; k.box(x - .05, x + .05, -.075, 0, eave - .27, eave - .16, 'stone', .004)
    # Door: frame, fanlight, stiles and raised panels
    x0, x1, z0, z1 = DOOR; y = .15; t = .06; top = z0 + 2.06
    for a, b, c, d in [(x0, x0 + t, z0, z1), (x1 - t, x1, z0, z1), (x0 + t, x1 - t, z1 - t, z1), (x0 + t, x1 - t, top, top + .06)]: k.box(a, b, y - .03, y + .09, c, d, 'timber', .006)
    k.quad([(x0, y + .03, top), (x1, y + .03, top), (x1, y + .03, z1), (x0, y + .03, z1)], 'glass')
    a, b = x0 + t, x1 - t; mid = (a + b) / 2; s = .115
    k.box(a, b, y + .02, y + .05, z0 + .01, top, door)
    for q in [(a, a + s, z0 + .01, top), (b - s, b, z0 + .01, top), (a + s, b - s, z0 + .01, z0 + .24), (a + s, b - s, z0 + .86, z0 + 1.03), (a + s, b - s, top - .12, top), (mid - .05, mid + .05, z0 + .24, z0 + .86), (mid - .05, mid + .05, z0 + 1.03, top - .12)]: k.box(q[0], q[1], y, y + .03, q[2], q[3], door, .008)
    for l, r in [(a + s, mid - .05), (mid + .05, b - s)]:
        for c, d in [(z0 + .24, z0 + .86), (z0 + 1.03, top - .12)]: k.box(l + .035, r - .035, y + .006, y + .03, c + .035, d - .035, door, .012)
    k.box(mid - .13, mid + .13, y - .012, y + .01, z0 + .92, z0 + .985, 'brass', .006)              # letterbox
    k.ball((b - .055, y - .05, z0 + 1.0), .032, 'brass'); k.cyl((b - .055, y, z0 + 1.0), (b - .055, y - .05, z0 + 1.0), .012, 'brass')
    k.cyl((mid - .035, y - .018, z0 + 1.52), (mid + .035, y - .018, z0 + 1.52), .012, 'brass'); k.box(mid - .012, mid + .012, y - .025, y, z0 + 1.4, z0 + 1.56, 'brass', .005)
    # Roof, gutter, downpipe, chimney
    k.box(-W, W, -.24, -.1, eave - .02, eave + .1, 'black', .03)
    k.cyl((-W + .1, -.09, .1), (-W + .1, -.09, eave), .038, 'black')
    for z in (.9, 2.9, 4.9): k.cyl((-W + .1, -.09, z), (-W + .1, -.09, z + .07), .05, 'black')
    ov = .12; rise = eave + 2.95
    for y0, y1 in ((-.22, D / 2), (D + .22, D / 2)):
        s = 1 if y1 > y0 else -1
        k.slab([(-W - ov, y0, eave + .04), (W + ov, y0, eave + .04), (W + ov, y1, rise), (-W - ov, y1, rise)], .09, 'slate')
    k.cyl((-W - ov, D / 2, rise + .04), (W + ov, D / 2, rise + .04), .11, 'clay', 14)
    for x0, x1 in ((-W, -W + .24), (W - .24, W)):
        k.box(x0, x1, .3, D, -.2, eave, brick)
        k.prism([(.0, eave), (D, eave), (D / 2, rise - .06)], x0, x1, brick)
    k.box(-W, W, D - .3, D, -.2, eave, brick)
    k.box(W - .95, W - .02, 3.75, 4.65, eave + 1, eave + 4.0, brick); k.box(W - 1.02, W + .05, 3.68, 4.72, eave + 3.8, eave + 3.95, 'stone', .01)
    for i in range(2): k.cyl((W - .72 + i * .46, 4.2, eave + 3.95), (W - .72 + i * .46, 4.2, eave + 4.4), .12, 'clay', r2=.09)
    # Rooms
    inner = 'plaster'; I = W - .27
    for z0r, z1r in [(.1, 2.95), (3.15, 5.7)]:
        k.box(-I, I, 3.6, 3.7, z0r, z1r, inner); k.box(-I, I, .32, 3.7, z0r - .05, z0r, 'wood'); k.box(-I, I, .32, 3.7, z1r, z1r + .05, inner)
        for x in (-I, .55, I - .05): k.box(x, x + .05, .32, 3.7, z0r, z1r, inner)
    for h in [WIN, *UP]:
        w = (h[1] - h[0]) * (.24 if home else .3)
        k.drape(h[0] - .05, h[0] + w, h[2] - .1, h[3] + .05, .36, 'curtain', 4); k.drape(h[1] - w, h[1] + .05, h[2] - .1, h[3] + .05, .36, 'curtain', 4)
    return k

hk = house('house', 'door', 'brick', True); hk.join(root('house'), 35)

# ---------------------------------------------------------------- Lisbon tram, 8.2 m long
def tram():
    e = root('tram'); k = Kit('tram')
    half = [(3.0, 1.18), (3.72, .74), (3.98, .40)]
    ring = [(x, -y) for x, y in half] + [(x, y) for x, y in reversed(half)] + [(-x, y) for x, y in half] + [(-x, -y) for x, y in reversed(half)]
    def lay(z, s=1, dx=0): return [(x + (dx if x > 0 else -dx), y * s, z) for x, y in ring]
    def grow(z, d): return [(x + math.copysign(d * (.9 if abs(x) > 3.5 else .45), x), y + math.copysign(d, y), z) for x, y in ring]
    # Skirt, waist and the band over the windows
    k.loft([grow(.62, -.03), grow(.70, .0), grow(1.62, .0), grow(1.66, -.015)], 'tram', cap=True)
    k.loft([grow(1.655, .028), grow(1.72, .028)], 'cream', cap=True); k.loft([grow(.98, .012), grow(1.01, .012)], 'cream', cap=False)
    k.loft([grow(2.58, -.01), grow(2.60, .012), grow(2.88, .012)], 'tram', cap=True)
    k.loft([grow(2.88, .07), grow(2.93, .10), grow(2.99, .08), grow(3.07, -.06), grow(3.13, -.30), grow(3.16, -.55)], 'cream', cap=True)
    k.box(-2.5, 2.5, -.42, .42, 3.13, 3.36, 'cream', .05)
    for i in range(9):
        for s in (1, -1): k.box(-2.3 + i * .53, -1.92 + i * .53, s * .425 - .01, s * .425 + .01, 3.19, 3.31, 'dark')
    # Windows: a pane and pillars for every bay
    n = len(ring)
    for i in range(n):
        a, b = Vector((*ring[i], 0)), Vector((*ring[(i + 1) % n], 0)); L = (b - a).length; d = (b - a).normalized(); o = Vector((d.y, -d.x, 0))
        bays = 8 if L > 4 else 1; w = L / bays; t = Matrix.Translation(a) @ Matrix((( d.x, o.x, 0, 0), (d.y, o.y, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
        def bx(x0, x1, y0, y1, z0, z1, m, bv=0):
            bm = k.bm(m); was = set(bm.verts); k.box(x0, x1, y0, y1, z0, z1, m, bv); bmesh.ops.transform(bm, matrix=t, verts=[v for v in bm.verts if v not in was])
        for j in range(bays):
            x0, x1 = j * w, (j + 1) * w; p = .055
            bx(x0 - .002, x0 + p, -.07, .004, 1.7, 2.6, 'tram', .008); bx(x1 - p, x1 + .002, -.07, .004, 1.7, 2.6, 'tram', .008)
            bx(x0 + p, x1 - p, -.05, -.02, 1.72, 1.77, 'wood', .006); bx(x0 + p, x1 - p, -.05, -.02, 2.53, 2.58, 'wood', .006); bx(x0 + p, x1 - p, -.05, -.025, 2.22, 2.25, 'wood')
            for x in (x0 + p, x1 - p - .035): bx(x, x + .035, -.05, -.02, 1.77, 2.53, 'wood', .006)
            bx(x0 + p, x1 - p, -.038, -.034, 1.75, 2.55, 'glass')
    # Inside: floor, benches, poles, a lit ceiling
    k.box(-3.6, 3.6, -1.0, 1.0, .98, 1.02, 'wood'); k.box(-3.2, 3.2, -.75, .75, 2.55, 2.57, 'lit')
    for i in range(7):
        for s in (1, -1): k.box(-2.55 + i * .8, -2.5 + i * .8, s * .62 - .34, s * .62 + .34, 1.4, 1.98, 'wood', .015); k.box(-2.5 + i * .8, -2.15 + i * .8, s * .62 - .34, s * .62 + .34, 1.38, 1.43, 'wood', .01)
    # Ends: lamp, number, bumper, steps
    for s in (1, -1):
        f = 3.98 * s; k.cyl((f, 0, 1.33), (f + .10 * s, 0, 1.33), .15, 'chrome', 28); k.cyl((f + .085 * s, 0, 1.33), (f + .112 * s, 0, 1.33), .122, 'headlight', 28)
        k.box(min(f, f + .05 * s), max(f, f + .05 * s), -.30, .30, 2.62, 2.86, 'dark', .01)
        at = Matrix.Translation((f + .055 * s, 0, 2.74)) @ Matrix.Rotation(math.pi / 2 * s, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X'); word('28', .24, 'sign', e, at, .003, 0)
        k.box(min(f, f + .16 * s), max(f, f + .16 * s), -.62, .62, .66, .78, 'dark', .03); k.box(min(f, f + .05 * s) - .1, max(f, f + .05 * s), -.8, .8, .28, .50, 'dark', .02)
        for y in (-.52, .52): k.cyl((f, y, 1.16), (f + .03 * s, y, 1.16), .045, 'tail', 16)
        for y in (-1.0, 1.0): k.box(3.05 * s - .28, 3.05 * s + .28, y - .16, y + .16, .42, .47, 'dark', .01)
    # Truck and wheels
    k.box(-1.9, 1.9, -.72, .72, .42, .62, 'dark', .03)
    for x in (-1.25, 1.25):
        k.cyl((x, -.8, .36), (x, .8, .36), .06, 'metal', 12)
        for y in (-.74, .74): k.cyl((x, y - .05, .36), (x, y + .05, .36), .36, 'metal', 40); k.cyl((x, y - .07 if y < 0 else y + .02, .36), (x, y - .02 if y < 0 else y + .07, .36), .24, 'dark', 32)
        for y in (-.88, .88): k.box(x - .34, x + .34, y - .05, y + .05, .30, .46, 'dark', .03)
    # Pole
    k.cyl((0, 0, 3.36), (0, 0, 3.5), .12, 'dark', 20); k.cyl((.1, 0, 3.48), (-3.3, 0, 4.25), .024, 'metal', 10); k.cyl((-3.3, 0, 4.22), (-3.36, 0, 4.36), .05, 'metal', 12)
    k.join(e, 35)
tram()

# ---------------------------------------------------------------- front-door key, 1.0 long, lying flat
def key():
    e = root('key')
    bow = [(.0 + .30 * math.cos(a), .27 * math.sin(a)) for a in [math.radians(28 + i * (304 / 60)) for i in range(61)]]
    cuts = [(1.30, -.085), (1.27, -.085)]
    top = [(.36, .115), (.46, .115), (.47, .085), (1.30, .085), (1.40, .0)]
    teeth = [(1.32, -.075), (1.25, -.075), (1.18, -.01), (1.13, -.01), (1.06, -.06), (1.0, -.06), (.93, .012), (.88, .012), (.80, -.075), (.75, -.075), (.69, -.02), (.65, -.02), (.58, -.085), (.47, -.085), (.46, -.115), (.36, -.115)]
    out = bow + teeth[::-1] + top[::-1]
    out = [(x, -y) for x, y in bow][::-1]  # start under the blade and go round the bow
    out = bow + [(x, y) for x, y in teeth[::-1]] + top[::-1]
    flat('blade', [out, circle(.085, 40, -.13)], 'brass', e, .022, .012, Matrix(), 3)
    for z in (.034, -.034): k = Kit('groove'); k.box(.5, 1.28, .012, .034, min(z, z * .9), max(z, z * .9), 'dark'); k.join(e)
    word('M', .17, 'brass', e, Matrix.Translation((.10, 0, .034)) @ Matrix.Rotation(math.pi / 2, 4, 'Z'), .006, .003)
    word('M', .17, 'brass', e, Matrix.Rotation(math.pi, 4, 'X') @ Matrix.Translation((.10, 0, .034)) @ Matrix.Rotation(math.pi / 2, 4, 'Z'), .006, .003)
    # Split ring
    k = Kit('ring'); rings = []
    for i in range(80):
        a = i / 80 * math.tau; c = Vector((-.13 - .0 + .0, 0, 0)) + Vector((-.17 + .24 * math.cos(a), .0, .24 * math.sin(a))); n = Vector((math.cos(a), 0, math.sin(a)))
        rings.append([c + (n * math.cos(j / 12 * math.tau) + Vector((0, 1, 0)) * math.sin(j / 12 * math.tau)) * .017 for j in range(12)])
    k.loft(rings + [rings[0]], 'chrome', cap=False); k.join(e, 60)
key()

# ---------------------------------------------------------------- car
ROLE = {'Paint 1 Carmine': ('paint', .55), 'Paint 2 Carmine': ('trim', .4), 'Material_2': ('trim', .22), 'Rim1': ('rim', .3), 'Rim2': ('metal', .4), 'Brake': ('tail', .15), 'Glass': ('glass', .5),
        'Tireside': ('tyre', 1), 'Tiretread': ('tyre', 1), 'Headlight': ('headlight', 1), 'Brakelight': ('tail', 1), 'Signallight': ('tail', 1), 'Mirror': ('chrome', .6), 'Disc': ('metal', .5), 'Hardware': ('metal', .3), 'Mechanical': ('dark', .4), 'License': ('dark', 1)}
def car():
    was = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=HERE + '/assets/car/CarConcept.glb'); new = [o for o in bpy.data.objects if o not in was]
    bpy.context.view_layer.update(); e = root('car'); parts = {}
    foot = min((o.matrix_world @ v.co).z for o in new if o.type == 'MESH' and o.name.startswith('Mesh_') for v in o.data.vertices)
    for o in new:
        if o.type != 'MESH': continue
        for idx, slot in enumerate(o.data.materials):
            role, keep = ROLE.get(slot.name.split('.')[0], ('dark', .3))
            bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != idx], context='FACES')
            if not bm.faces: bm.free(); continue
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0002); bm.transform(Matrix.Translation((0, .24, -foot)) @ o.matrix_world)
            for l in list(bm.loops.layers.uv): bm.loops.layers.uv.remove(l)
            parts.setdefault((role, keep), []).append(bm)
    for (role, keep), bms in parts.items():
        me = bpy.data.meshes.new('car_' + role); big = bmesh.new()
        for bm in bms: tmp = bpy.data.meshes.new('t'); bm.to_mesh(tmp); bm.free(); big.from_mesh(tmp)
        big.to_mesh(me); big.free(); o = add(me, role, e, 38)
        if keep < 1:
            d = o.modifiers.new('d', 'DECIMATE'); d.ratio = keep; bpy.context.view_layer.update()
            me2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me2; me2.shade_smooth(); me2.set_sharp_from_angle(angle=math.radians(38))
    for o in new: bpy.data.objects.remove(o)
car()

tris = {}
for o in S.objects:
    if o.type == 'MESH': o.data.calc_loop_triangles(); tris[o.parent.name] = tris.get(o.parent.name, 0) + len(o.data.loop_triangles)
print('TRIS', tris, sum(tris.values()))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='NONE', export_apply=True, export_texcoords=True, export_animations=False)
print('SAVED', os.path.getsize(OUT))
