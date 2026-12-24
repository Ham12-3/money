"""The street in the scroll scene, built and path-traced in Blender.

blender -b --factory-startup -P 3d/street.py -- <outdir> <frames|a-b[/step]> [--size 1440x810] [--spp 64] [--passes base,home,poster,car,mask] [--tall]
Models and textures go in 3d/assets (see README).
"""
import bpy, bmesh, math, os, random, sys, time
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
A = HERE + '/assets/'
argv = sys.argv[sys.argv.index('--') + 1:]
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
OUT, WHICH = argv[0], argv[1]
RX, RY = map(int, opt('--size', '1440x810').split('x'))
SPP = int(opt('--spp', '64'))
PASSES = opt('--passes', 'base,home,poster,car,mask').split(',')
TALL = '--tall' in argv
LAST = 100
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

# ---------------------------------------------------------------- materials
def mat(name, color=(.8, .8, .8), rough=.5, metal=0, coat=0, trans=0, emit=None, strength=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = .04
    b.inputs['Transmission Weight'].default_value = trans
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = strength
    return m

def img(path, data=False):
    i = bpy.data.images.load(path, check_existing=True)
    if data: i.colorspace_settings.name = 'Non-Color'
    return i

def pbr(name, folder, size, wet=0, puddles=False, tint=None, bump=.012, nor=1.0):
    """Scanned surface; size is how many metres one tile covers. wet darkens and polishes it."""
    m = mat(name); nt = m.node_tree; N, L = nt.nodes, nt.links; b = N['Principled BSDF']
    uv = N.new('ShaderNodeUVMap'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / size, 1 / size, 1)
    L.new(uv.outputs[0], mp.inputs[0])
    def tex(k, data):
        t = N.new('ShaderNodeTexImage'); t.image = img(f'{A}{folder}/{k}.jpg', data); L.new(mp.outputs[0], t.inputs[0]); return t
    col, no, ro, di = tex('Diffuse', False), tex('nor_gl', True), tex('Rough', True), tex('Displacement', True)
    hsv = N.new('ShaderNodeHueSaturation'); hsv.inputs['Value'].default_value = 1 - .5 * wet; hsv.inputs['Saturation'].default_value = 1 + .2 * wet
    L.new(col.outputs[0], hsv.inputs['Color']); c = hsv.outputs[0]
    if tint:
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
        L.new(c, mx.inputs[6]); mx.inputs[7].default_value = (*tint, 1); c = mx.outputs[2]
    r = N.new('ShaderNodeMath'); r.operation = 'MULTIPLY'; r.inputs[1].default_value = 1 - .62 * wet; L.new(ro.outputs[0], r.inputs[0]); rough = r.outputs[0]
    nm = N.new('ShaderNodeNormalMap'); L.new(no.outputs[0], nm.inputs['Color']); nm.inputs['Strength'].default_value = nor
    bp = N.new('ShaderNodeBump'); bp.inputs['Distance'].default_value = bump; bp.inputs['Strength'].default_value = .8
    L.new(di.outputs[0], bp.inputs['Height']); L.new(nm.outputs[0], bp.inputs['Normal']); normal = bp.outputs[0]
    if puddles:
        # Water collects where slow noise is low and the surface itself is low
        geo = N.new('ShaderNodeNewGeometry')
        ns = N.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = .55; ns.inputs['Detail'].default_value = 5; ns.inputs['Roughness'].default_value = .55
        L.new(geo.outputs['Position'], ns.inputs['Vector'])
        ad = N.new('ShaderNodeMath'); ad.operation = 'MULTIPLY_ADD'; ad.inputs[1].default_value = -.12; L.new(di.outputs[0], ad.inputs[0]); L.new(ns.outputs[0], ad.inputs[2])
        rp = N.new('ShaderNodeMapRange'); rp.interpolation_type = 'SMOOTHSTEP'
        rp.inputs['From Min'].default_value = .42; rp.inputs['From Max'].default_value = .485; L.new(ad.outputs[0], rp.inputs['Value'])
        w = rp.outputs[0]
        mr = N.new('ShaderNodeMix'); mr.inputs[2].default_value = .015; L.new(w, mr.inputs[0]); L.new(rough, mr.inputs[3]); mr2 = mr
        # Rings where drops land
        vo = N.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 5.5; L.new(geo.outputs['Position'], vo.inputs['Vector'])
        wv = N.new('ShaderNodeMath'); wv.operation = 'SINE'; ml = N.new('ShaderNodeMath'); ml.operation = 'MULTIPLY'; ml.inputs[1].default_value = 62
        L.new(vo.outputs['Distance'], ml.inputs[0]); L.new(ml.outputs[0], wv.inputs[0])
        fa = N.new('ShaderNodeMapRange'); fa.inputs['From Min'].default_value = .05; fa.inputs['From Max'].default_value = .42; fa.inputs['To Min'].default_value = 1; fa.inputs['To Max'].default_value = 0
        L.new(vo.outputs['Distance'], fa.inputs['Value']); mm = N.new('ShaderNodeMath'); mm.operation = 'MULTIPLY'; L.new(wv.outputs[0], mm.inputs[0]); L.new(fa.outputs[0], mm.inputs[1])
        rb = N.new('ShaderNodeBump'); rb.inputs['Distance'].default_value = .0012; rb.inputs['Strength'].default_value = .55; L.new(mm.outputs[0], rb.inputs['Height'])
        mv = N.new('ShaderNodeMix'); mv.data_type = 'VECTOR'; L.new(w, mv.inputs[0]); L.new(rb.outputs[0], mv.inputs[4]); L.new(normal, mv.inputs[5])
        normal = mv.outputs[1]; rough = mr2.outputs[0]
        dk = N.new('ShaderNodeMix'); dk.data_type = 'RGBA'; dk.blend_type = 'MULTIPLY'; dk.inputs['Factor'].default_value = 1
        cr = N.new('ShaderNodeMapRange'); cr.inputs['To Min'].default_value = .45; L.new(w, cr.inputs['Value']); L.new(c, dk.inputs[6]); L.new(cr.outputs[0], dk.inputs[7]); c = dk.outputs[2]
    L.new(c, b.inputs['Base Color']); L.new(rough, b.inputs['Roughness']); L.new(normal, b.inputs['Normal'])
    b.inputs['Specular IOR Level'].default_value = .5
    return m

M = {
    'brick': pbr('brick', 'red_brick_03', 1.12, wet=.35),
    'brick2': pbr('brick2', 'red_brick_03', 1.12, wet=.35, tint=(.78, .74, .7)),
    'slate': pbr('slate', 'roof_slates_02', 2.4, wet=.7),
    'road': pbr('road', 'asphalt_02', 2.6, wet=.85, puddles=True, nor=.9),
    'pave': pbr('pave', 'concrete_pavement_02', 2.6, wet=.8, puddles=True, nor=.8),
    'stone': mat('stone', (.46, .43, .38), .55),
    'timber': mat('timber', (.72, .71, .67), .3, coat=.3),
    'red': mat('red', (.33, .008, .012), .22, coat=1),
    'blue': mat('blue', (.012, .06, .15), .22, coat=1),
    'green': mat('green', (.012, .07, .045), .22, coat=1),
    'black': mat('black', (.012, .012, .013), .28, coat=.5),
    'brass': mat('brass', (.75, .5, .2), .16, metal=1),
    'iron': mat('iron', (.02, .021, .023), .32),
    'clay': mat('clay', (.35, .13, .07), .7),
    'plaster': mat('plaster', (.36, .25, .16), .8),
    'dark': mat('dark', (.035, .034, .036), .7),
    'curtain': mat('curtain', (.62, .5, .38), .9),
    'wood': mat('wood', (.16, .075, .03), .35, coat=.2),
    'white': mat('white', (.8, .79, .76), .35),
    'line': mat('line', (.55, .55, .52), .35),
}
def aged(name, dirt, scale, amount, bump=0):
    # Uneven colour, streaked downwards the way rain leaves it
    nt = M[name].node_tree; N, L = nt.nodes, nt.links; b = N['Principled BSDF']; g = N.new('ShaderNodeNewGeometry'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, scale * .35)
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1; n.inputs['Detail'].default_value = 9; n.inputs['Roughness'].default_value = .68; L.new(g.outputs['Position'], mp.inputs[0]); L.new(mp.outputs[0], n.inputs['Vector'])
    mr = N.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; mr.inputs['From Min'].default_value = .38; mr.inputs['From Max'].default_value = .72; mr.inputs['To Max'].default_value = amount; L.new(n.outputs[0], mr.inputs['Value'])
    m = N.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.inputs[6].default_value = b.inputs['Base Color'].default_value; m.inputs[7].default_value = (*dirt, 1); L.new(mr.outputs[0], m.inputs[0]); L.new(m.outputs[2], b.inputs['Base Color'])
    if bump: bp = N.new('ShaderNodeBump'); bp.inputs['Distance'].default_value = bump; n2 = N.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 55; n2.inputs['Detail'].default_value = 6; L.new(g.outputs['Position'], n2.inputs['Vector']); L.new(n2.outputs[0], bp.inputs['Height']); L.new(bp.outputs[0], b.inputs['Normal'])
M['stone'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.36, .33, .28, 1)
aged('stone', (.1, .09, .075), 3.2, .85, .004); aged('timber', (.38, .36, .31), 5, .6); aged('line', (.05, .05, .052), 9, .95); aged('curtain', (.4, .3, .22), 4, .5)
def glass(name):
    # Thin window glass: reflects the street, lets light straight through
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links
    N.remove(N['Principled BSDF']); o = N['Material Output']
    g = N.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = .01; t = N.new('ShaderNodeBsdfTransparent')
    f = N.new('ShaderNodeFresnel'); f.inputs[0].default_value = 1.75; mx = N.new('ShaderNodeMixShader')
    L.new(f.outputs[0], mx.inputs[0]); L.new(t.outputs[0], mx.inputs[1]); L.new(g.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], o.inputs[0])
    return m
M['glass'] = glass('pane')

# Everything that glows belongs to one of these, so each can be rendered alone
GLOW = {'base': [], 'home': [], 'poster': [], 'car': []}
def glow(group, name, color, strength, tex=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes
    N.remove(N['Principled BSDF']); e = N.new('ShaderNodeEmission'); e.inputs[0].default_value = (*color, 1); e.inputs[1].default_value = strength
    nt.links.new(e.outputs[0], N['Material Output'].inputs[0]); GLOW[group].append((e.inputs[1], strength)); M[name] = m; return m
def lamp(group, loc, power, color, size=.15, kind='POINT', rot=None, sx=None, sy=None):
    d = bpy.data.lights.new('l', kind); d.color = color; d.energy = power
    if kind == 'AREA': d.shape = 'RECTANGLE'; d.size = sx; d.size_y = sy
    else: d.shadow_soft_size = size
    o = bpy.data.objects.new('l', d); o.location = loc
    if rot: o.rotation_euler = rot
    o.visible_camera = False; S.collection.objects.link(o); GLOW[group].append((d, power)); return o

# ---------------------------------------------------------------- geometry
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
    def done(s, smooth=()):
        out = []
        for m, bm in s.b.items():
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces); uv = bm.loops.layers.uv.new('UVMap')
            for f in bm.faces:
                n = [abs(c) for c in f.normal]; k = n.index(max(n))
                for l in f.loops:
                    p = l.vert.co; l[uv].uv = (p.y, p.z) if k == 0 else (p.x, p.z) if k == 1 else (p.x, p.y)
            me = bpy.data.meshes.new(s.name + m); bm.to_mesh(me); bm.free(); me.materials.append(M[m])
            o = bpy.data.objects.new(s.name + m, me); S.collection.objects.link(o); out.append(o)
            if m in smooth or m in ('iron', 'brass', 'clay', 'curtain', 'white'): me.shade_smooth(); mo = o.modifiers.new('e', 'EDGE_SPLIT'); mo.split_angle = math.radians(40)
        return out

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
    k = Kit(name); W = 2.5; eave = 5.75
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
    if home:
        for i, ch in enumerate('36'):
            tc = bpy.data.curves.new('n', 'FONT'); tc.body = ch; tc.size = .13; tc.extrude = .006; tc.materials.append(M['brass']); to = bpy.data.objects.new('n', tc); S.collection.objects.link(to); to.location = (HX + mid - .075 + i * .075, FY + y - .008, .12 + z0 + 1.72); to.rotation_euler = (math.pi / 2, 0, 0)
    k.cyl((mid - .035, y - .018, z0 + 1.52), (mid + .035, y - .018, z0 + 1.52), .012, 'brass'); k.box(mid - .012, mid + .012, y - .025, y, z0 + 1.4, z0 + 1.56, 'brass', .005)
    # Roof, gutter, downpipe, chimney
    k.box(-W, W, -.24, -.1, eave - .02, eave + .1, 'black', .03)
    k.cyl((-W + .1, -.09, .1), (-W + .1, -.09, eave), .038, 'black')
    for z in (.9, 2.9, 4.9): k.cyl((-W + .1, -.09, z), (-W + .1, -.09, z + .07), .05, 'black')
    k.quad([(-W, -.2, eave + .06), (W, -.2, eave + .06), (W, 4.2, eave + 2.95), (-W, 4.2, eave + 2.95)], 'slate')
    k.box(-W - .02, W + .02, 4.1, 4.3, eave + 2.88, eave + 3.02, 'clay', .03)
    k.box(W - .75, W + .75, 3.2, 3.9, eave + 1, eave + 4.1, brick); k.box(W - .82, W + .82, 3.12, 3.98, eave + 3.9, eave + 4.05, 'stone', .01)
    for i in range(4): k.cyl((W - .5 + i * .33, 3.55, eave + 4.05), (W - .5 + i * .33, 3.55, eave + 4.5), .11, 'clay', r2=.085)
    # Rooms
    inner = 'plaster' if home else 'dark'
    for z0r, z1r in [(.1, 2.95), (3.15, 5.7)]:
        k.box(-W, W, 3.6, 3.7, z0r, z1r, inner); k.box(-W, W, .3, 3.7, z0r - .05, z0r, 'wood'); k.box(-W, W, .3, 3.7, z1r, z1r + .05, inner)
        for x in (-W, .55, W - .05): k.box(x, x + .05, .3, 3.7, z0r, z1r, inner)
    for h in [WIN, *UP]:
        w = (h[1] - h[0]) * (.24 if home else .3)
        k.drape(h[0] - .05, h[0] + w, h[2] - .1, h[3] + .05, .36, 'curtain', 4); k.drape(h[1] - w, h[1] + .05, h[2] - .1, h[3] + .05, .36, 'curtain', 4)
    return k

def place(objs, x, y, flip=False):
    for o in objs: o.location = (x, y, .12); o.rotation_euler = (0, 0, math.pi if flip else 0)
def copy(objs, x, y, flip=False):
    n = []
    for o in objs:
        c = o.copy(); S.collection.objects.link(c); n.append(c)
    place(n, x, y, flip); return n

HX, FY = 1.7, 5.5
glow('home', 'shade', (1, .55, .22), 5)
h = house('home', 'red', 'brick', True)
# Front room: lamp, sofa, bookshelf, pictures. Upstairs: a pendant.
h.cyl((-.05, 2.6, .1), (-.05, 2.6, 1.45), .012, 'brass'); h.cyl((-.05, 2.6, 1.42), (-.05, 2.6, 1.72), .2, 'shade', 32, .13)
h.box(-2.2, -.4, 2.7, 3.5, .1, .55, 'blue', .06); h.box(-2.2, -.4, 3.25, 3.55, .5, 1.0, 'blue', .07)
for x, w_, z in [(-1.95, .5, 1.45), (-1.2, .36, 1.5), (-.72, .3, 1.62)]: h.box(x, x + w_, 3.56, 3.6, z, z + w_ * 1.25, 'black', .004); h.box(x + .04, x + w_ - .04, 3.545, 3.58, z + .04, z + w_ * 1.25 - .04, 'white')
h.cyl((-.95, 2, 5.2), (-.95, 2, 5.45), .22, 'shade', 32, .1); h.cyl((1.5, 1.8, 5.2), (1.5, 1.8, 5.45), .18, 'shade', 32, .1)
h.cyl((1.5, 1.6, 2.5), (1.5, 1.6, 2.7), .15, 'shade', 32, .1)
home = h.done(); place(home, HX, FY)
WARM = (1, .63, .33)
for p, e in [((-.95, 2.2, 2.35), 70), ((-.05, 2.35, 1.55), 42), ((-.95, 1.9, 5.0), 62), ((1.5, 1.7, 5.0), 48), ((1.5, 1.5, 2.45), 26)]: lamp('home', (HX + p[0], FY + p[1], .12 + p[2]), e, WARM, .16)

glow('base', 'far', (1, .7, .42), .55)
def neighbour(name, door, brick, lit):
    k = house(name, door, brick)
    for w_ in lit: k.quad([(w_[0], .5, w_[2]), (w_[1], .5, w_[2]), (w_[1], .5, w_[3]), (w_[0], .5, w_[3])], 'far')
    return k.done()
kinds = [neighbour('n1', 'blue', 'brick2', [UP[0]]), neighbour('n2', 'black', 'brick', []), neighbour('n3', 'green', 'brick2', [WIN])]
for o in sum(kinds, []): o.location = (0, 0, -99)
opposite = []
for i in range(-6, 7):
    if i: copy(kinds[[0, 1, 2, 1, 0][i % 5]], HX + 5 * i, FY)
    if i not in (0,): opposite += copy(kinds[[1, 2, 0, 1][i % 4]], HX - 1.5 + 5 * i, -FY, True)

# The room we start in, across the road
r = Kit('room'); PX0, PX1, PZ0, PZ1 = -1.75, 1.55, .85, 2.55
r.wall(-2.5, 2.5, 0, 2.95, -FY - .3, -FY, [(PX0, PX1, PZ0, PZ1)], 'dark')
r.wall(-2.5, 2.5, 2.95, 5.8, -FY - .3, -FY, [], 'brick2')
for x in (-2.55, 2.5): r.box(x, x + .05, -10, -FY - .3, 0, 2.95, 'dark')
r.box(-2.5, 2.5, -10, -FY - .3, 2.95, 3, 'dark'); r.box(-2.5, 2.5, -10, -FY - .3, 0, .05, 'wood'); r.box(-2.5, 2.5, -10.1, -10, 0, 3, 'dark')
yy = -FY - .2
for a, b, c, d in [(PX0, PX0 + .07, PZ0, PZ1), (PX1 - .07, PX1, PZ0, PZ1), (PX0, PX1, PZ1 - .07, PZ1), (PX0, PX1, PZ0, PZ0 + .07)]: r.box(a, b, yy, yy + .08, c, d, 'timber', .008)
r.box(PX0 - .12, PX1 + .12, -FY - .56, -FY - .2, PZ0 - .05, PZ0, 'timber', .012)
r.drape(PX0 - .5, PX0 + .12, .1, PZ1 + .25, -FY - .42, 'curtain', 4, .05)
r.cyl((1.05, -FY - .42, PZ0), (1.05, -FY - .42, PZ0 + .095), .04, 'white', 40, .044)  # mug
room = r.done()

# Ground
g = Kit('ground')
g.quad([(-60, -3.2, 0), (60, -3.2, 0), (60, 3.2, 0), (-60, 3.2, 0)], 'road')
for s_ in (1, -1):
    a, b = sorted((3.35 * s_, 5.6 * s_)); g.quad([(-60, a, .12), (60, a, .12), (60, b, .12), (-60, b, .12)], 'pave')
    a, b = sorted((3.2 * s_, 3.35 * s_))
    for i in range(-44, 44): g.box(i * .92, i * .92 + .912, a, b, -.1, .125, 'stone', .014)
for i in range(-20, 20): g.quad([(i * 3 + .2, -.06, .003), (i * 3 + 1.7, -.06, .003), (i * 3 + 1.7, .06, .003), (i * 3 + .2, .06, .003)], 'line')
if TALL: g.quad([(-60, -20, .115), (60, -20, .115), (60, -5.5, .115), (-60, -5.5, .115)], 'pave')
g.done()

# Lisbon, on a lit poster by the kerb
PO = Vector((-4.15, 4.35, .12)); pk = Kit('poster')
pk.box(-.68, .68, -.09, .09, .42, 2.5, 'iron', .02); pk.box(-.5, .5, -.06, .06, 0, .42, 'iron', .01)
pm = bpy.data.materials.new('lisbon'); pm.use_nodes = True; nt = pm.node_tree; b = nt.nodes['Principled BSDF']
t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(HERE + '/../src/photos/lisbon-trams.jpg'); t.extension = 'EXTEND'
nt.links.new(t.outputs[0], b.inputs['Base Color']); nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Roughness'].default_value = .08
GLOW['poster'].append((b.inputs['Emission Strength'], .85)); M['lisbon'] = pm
po = pk.done()
me = bpy.data.meshes.new('p'); me.from_pydata([(-.6, -.095, .5), (.6, -.095, .5), (.6, -.095, 2.42), (-.6, -.095, 2.42)], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new()
iw, ih = t.image.size; crop = (ih * (1.2 / 1.92)) / iw; u0 = .5 - crop / 2
if crop <= 1: q = [(u0, 0), (u0 + crop, 0), (u0 + crop, 1), (u0, 1)]
else: v = iw / (1.2 / 1.92) / ih; q = [(0, .5 - v / 2), (1, .5 - v / 2), (1, .5 + v / 2), (0, .5 + v / 2)]
for i, c in enumerate(q): uv.data[i].uv = c
me.materials.append(pm); p = bpy.data.objects.new('p', me); S.collection.objects.link(p); po.append(p)
for o in po: o.location = PO; o.rotation_euler = (0, 0, .16)
lamp('poster', PO + Vector((.05, -.35, 1.45)), 11, (.95, .97, 1), kind='AREA', rot=(-math.pi / 2, 0, .16), sx=1.1, sy=1.8).visible_glossy = False

# ---------------------------------------------------------------- bought-in models
def load(path):
    was = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); return [o for o in bpy.data.objects if o not in was]
def under(objs, loc, rz=0, scale=1):
    e = bpy.data.objects.new('e', None); S.collection.objects.link(e)
    for o in objs:
        if o.parent is None: o.parent = e
    e.location = loc; e.rotation_euler = (0, 0, rz); e.scale = (scale,) * 3; return e
under(load(A + 'planter_box_01/planter_box_01.gltf'), (HX + .45, FY - .34, .12), 0, .8)
glow('base', 'bulb', (1, .66, .34), 26)
lv = Kit('leaves'); bm = lv.bm('leaf'); M['leaf'] = mat('leaf', (.035, .085, .022), .32)
for i in range(5200):
    d = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized(); q = Vector((d.x * .4, d.y * .22, .3 + d.z * .22)) * random.uniform(.86, 1.04)
    if q.z < .12: continue
    u = d.cross(Vector((random.random(), random.random(), random.random()))).normalized() * random.uniform(.011, .019); v = (d + u * 20).cross(u).normalized() * u.length * .6
    bm.faces.new([bm.verts.new(q + w) for w in (-u, v, u, -v)])
for o in lv.done(): o.location = (HX + .45, FY - .34, .3)
for x in (6.6, -12, 25):
    lm = load(A + 'street_lamp_01/street_lamp_01.gltf'); under(lm, (x, 3.75, .12), -math.pi / 2); bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in lm if o.type == 'MESH' for v in o.data.vertices]; top = max(q.z for q in pts)
    head = [q for q in pts if q.z > top - .75]; cx = sum(q.x for q in head) / len(head); cy = sum(q.y for q in head) / len(head); BULB = (cx, cy, top - .47)
    for o in lm:
        o.visible_shadow = False
        for sl in o.material_slots:
            if '_glass' in sl.material.name: sl.material = M['glass']
            elif '_bulb' in sl.material.name: sl.material = M['bulb']
    bk = Kit('bulb'); bk.ball(BULB, .075, 'bulb'); bk.done(); lamp('base', BULB, 300 if x == 6.6 else 220, (1, .7, .4), .1)
print('LAMP', BULB, top)
CX, CY = 0, 1.95
car = load(A + 'car/CarConcept.glb'); bpy.context.view_layer.update()
foot = min((o.matrix_world @ v.co).z for o in car if o.name.startswith('Mesh_') for v in o.data.vertices)
under(car, (CX, CY, -foot), -math.pi / 2)
bpy.context.view_layer.update()
paint = [m for m in bpy.data.materials if m.name.startswith('Paint 1 Carmine')][0]
def beads(m, scale=95, dist=.0011):
    """Raindrops standing on a surface."""
    nt = m.node_tree; N, L = nt.nodes, nt.links; b = N['Principled BSDF'] if 'Principled BSDF' in N else [n for n in N if n.type == 'BSDF_PRINCIPLED'][0]
    tc = N.new('ShaderNodeTexCoord'); tc.object = None; h = None
    for sc, cut in ((scale, .42), (scale * .42, .3)):
        v = N.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = sc; L.new(tc.outputs['Object'], v.inputs['Vector'])
        sep = N.new('ShaderNodeSeparateColor'); L.new(v.outputs['Color'], sep.inputs[0])
        rad = N.new('ShaderNodeMath'); rad.operation = 'MULTIPLY'; rad.inputs[1].default_value = cut; L.new(sep.outputs[0], rad.inputs[0])
        mr = N.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHERSTEP'; mr.inputs['To Min'].default_value = 1; mr.inputs['To Max'].default_value = 0; L.new(v.outputs['Distance'], mr.inputs['Value']); L.new(rad.outputs[0], mr.inputs['From Max'])
        if h is None: h = mr.outputs[0]
        else:
            a = N.new('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = 2; L.new(mr.outputs[0], a.inputs[0]); L.new(h, a.inputs[2]); h = a.outputs[0]
    bp = N.new('ShaderNodeBump'); bp.inputs['Distance'].default_value = dist; bp.inputs['Strength'].default_value = .85; L.new(h, bp.inputs['Height'])
    L.new(bp.outputs[0], b.inputs['Coat Normal'])
    return b, bp
for m in bpy.data.materials:
    n = m.name
    if n.startswith(('Paint 1 Carmine', 'Paint 2 Carmine')): beads(m)
    elif n.startswith(('License', 'Tireside')):   # the badge on these isn't covered by the licence
        b = [x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'][0]
        for l in list(m.node_tree.links):
            if l.to_node == b and l.to_socket.name in ('Base Color', 'Normal'): m.node_tree.links.remove(l)
        b.inputs['Base Color'].default_value = (.012, .012, .012, 1) if n.startswith('Tire') else (.55, .55, .5, 1); b.inputs['Roughness'].default_value = .5
    elif n.startswith(('Headlight', 'Brakelight', 'Signallight')):
        b = [x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'][0]; e = b.inputs['Emission Strength']
        GLOW['car'].append((e, {'H': 42, 'B': 26, 'S': 0}[n[0]]))
        if n[0] == 'B': b.inputs['Emission Color'].default_value = (1, .02, .01, 1)
for s_ in (.62, -.62): lamp('car', (CX - 2.3, CY + s_, .62), 48, (.86, .93, 1), .05, 'SPOT', rot=(math.radians(80), 0, math.pi / 2)).data.spot_size = math.radians(64)
for s_ in (.55, -.55): lamp('car', (CX + 2.06, CY + s_, .72), 7, (1, .03, .02), .1)

# ---------------------------------------------------------------- light
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; nt = w.node_tree; N, L = nt.nodes, nt.links
e = N.new('ShaderNodeTexEnvironment'); e.image = img(A + 'hdri/kloofendal_overcast_puresky.hdr'); e2 = N.new('ShaderNodeTexEnvironment'); e2.image = img(A + 'hdri/modern_evening_street.hdr')
mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[0].default_value = .5; L.new(e.outputs[0], mx.inputs[6])
if TALL:   # the taller frame sees the sky, so keep the photographed buildings out of it
    lp = N.new('ShaderNodeLightPath'); ma = N.new('ShaderNodeMath'); ma.operation = 'MULTIPLY_ADD'; ma.inputs[1].default_value = -.5; ma.inputs[2].default_value = .5; L.new(lp.outputs['Is Camera Ray'], ma.inputs[0]); L.new(ma.outputs[0], mx.inputs[0])
L.new(e2.outputs[0], mx.inputs[7])
ti = N.new('ShaderNodeMix'); ti.data_type = 'RGBA'; ti.blend_type = 'MULTIPLY'; ti.inputs[0].default_value = 1; ti.inputs[7].default_value = (.42, .62, 1, 1); L.new(mx.outputs[2], ti.inputs[6]); L.new(ti.outputs[2], N['Background'].inputs[0])
GLOW['base'].append((N['Background'].inputs[1], float(opt('--sky', '.32'))))
lamp('base', (-17, .5, 6), 700, (1, .75, .5), .3)

def only(group):
    for k, v in GLOW.items():
        for s_, val in v:
            x = val if k == group else 0
            if hasattr(s_, 'energy'): s_.energy = x
            else: s_.default_value = x

# ---------------------------------------------------------------- camera: one continuous move
#        frame, position,            looking at,        lens, f-stop
PATH = [(0,   (.05, -8.95, 1.66),  (-.1, 2, 1.5),    30, 5),
        (14,  (.0, -7.3, 1.58),   (-.1, 2, 1.28),   30, 5),
        (26,  (-1.6, -3.9, 1.15), (-.1, 2, .78),    34, 4),
        (40,  (-4.9, -1.5, .74),  (-.35, 2, .56),   38, 4),
        (52,  (-5.4, .55, .62),   (-.2, 2, .6),     40, 4),
        (64,  (-3.0, -2.6, 1.0),  (.5, 2.6, 1.0),   34, 5),
        (76,  (1.6, -2.4, 2.1),   (1.6, 5.5, 2.35), 28, 7),
        (86,  (1.7, -3.4, 2.9),   (1.4, 5.5, 2.75), 26, 9),
        (100, (-.35, -8.6, 3.0),  (-.35, 5.5, 1.85), 27, 9)]
if TALL: PATH = [(0, (.05, -8.95, 1.66), (.35, 2, 1.5), 28, 5), (14, (0, -7.3, 1.58), (.2, 2, 1.35), 28, 5), (24, (-.6, -5.2, 1.4), (.1, 2, 1.25), 27, 5),
        (40, (-5, -3.4, 1), (-.2, 2.2, 1.5), 27, 5), (52, (-7.2, .3, .85), (-.2, 2.2, 1.4), 27, 5), (64, (-3.9, -4.3, 1.3), (.6, 2.8, 1.9), 26, 6),
        (76, (1.6, -4.6, 2), (1.7, 5.5, 3), 25, 8), (86, (1.6, -7, 2.6), (1.4, 5.5, 3.1), 25, 9), (100, (-.2, -11.6, 3.2), (-.2, 5.5, 2.6), 26, 9)]
def track(f):
    i = max(0, min(len(PATH) - 2, sum(k[0] <= f for k in PATH) - 1)); a, b = PATH[i], PATH[i + 1]; u = (f - a[0]) / (b[0] - a[0])
    pa, nb = PATH[max(0, i - 1)], PATH[min(len(PATH) - 1, i + 2)]
    def h(k):   # cubic with matched speeds, so the move never jolts
        g = lambda q: Vector(q[k]) if isinstance(q[k], tuple) else q[k]
        A_, B_ = g(a), g(b); d = b[0] - a[0]
        ta = (B_ - g(pa)) / max(1, b[0] - pa[0]) * d if i else (B_ - A_) * 0
        tb = (g(nb) - A_) / max(1, nb[0] - a[0]) * d if i < len(PATH) - 2 else (B_ - A_) * 0
        return A_ * (2 * u**3 - 3 * u**2 + 1) + ta * (u**3 - 2 * u**2 + u) + B_ * (3 * u**2 - 2 * u**3) + tb * (u**3 - u**2)
    return h(1), h(2), h(3), h(4)
cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); S.collection.objects.link(cam); S.camera = cam; cd.clip_start = .03; cd.dof.use_dof = True; cd.sensor_width = 36
if TALL: cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 36

def aim(f):
    p, t, l, st = track(f); cam.location = p; cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler(); cd.lens = l
    cd.dof.focus_distance = max(.6, (t - p).length - (1 if f < 60 else 0)); cd.dof.aperture_fstop = st
    gone = p.y < -5.2 and f > 60
    for o in room + opposite: o.visible_camera = not gone

# Where things land on screen in each frame, for the labels and the raindrops on the glass
if '--track' in argv:
    import json
    from bpy_extras.object_utils import world_to_camera_view as see
    S.render.resolution_x, S.render.resolution_y = RX, RY; rows = []
    for f in range(LAST + 1):
        aim(f); bpy.context.view_layer.update()
        at = lambda *q: [round(c, 4) for c in see(S, cam, Vector(q))]
        a, b = at(PX0 + .07, -FY - .16, PZ0 + .07), at(PX1 - .07, -FY - .16, PZ1 - .07)
        rows.append({'pane': [*a[:2], *b[:2], a[2]], 'car': at(CX - .1, CY, 1.32), 'home': at(HX - .95, FY, 5.35), 'trip': at(PO.x, PO.y, 2.75)})
    json.dump(rows, open(opt('--track', ''), 'w'), separators=(',', ':')); sys.exit()

# ---------------------------------------------------------------- render
S.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices()
for d in pr.devices: d.use = d.type == 'METAL'
c = S.cycles; c.device = 'GPU'; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_use_gpu = True; c.use_adaptive_sampling = True; c.adaptive_threshold = .03
c.max_bounces = 7; c.diffuse_bounces = 3; c.glossy_bounces = 4; c.transmission_bounces = 6; c.transparent_max_bounces = 12; c.sample_clamp_indirect = 6; c.caustics_reflective = c.caustics_refractive = False; c.blur_glossy = .6
S.render.resolution_x, S.render.resolution_y = RX, RY; S.render.use_persistent_data = True
S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'
im = S.render.image_settings; im.file_format = 'OPEN_EXR'; im.color_mode = 'RGB'; im.color_depth = '16'; im.exr_codec = 'DWAA'
os.makedirs(OUT, exist_ok=True)

maskm = bpy.data.materials.new('mask'); maskm.use_nodes = True; nt = maskm.node_tree; N, L = nt.nodes, nt.links; N.remove(N['Principled BSDF'])
geo = N.new('ShaderNodeNewGeometry'); sx = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Position'], sx.inputs[0]); mr = N.new('ShaderNodeMapRange'); L.new(sx.outputs[2], mr.inputs['Value'])
zs = [(o.matrix_world @ Vector(q)).z for o in car if o.type == 'MESH' and o.data.materials and o.data.materials[0] == paint for q in o.bound_box]
mr.inputs['From Min'].default_value = min(zs); mr.inputs['From Max'].default_value = max(zs); mr.inputs['To Min'].default_value = .2
em = N.new('ShaderNodeEmission'); L.new(mr.outputs[0], em.inputs[0]); L.new(em.outputs[0], N['Material Output'].inputs[0])
blackm = bpy.data.materials.new('blk'); blackm.use_nodes = True; blackm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1); blackm.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
def masking(on, keep={}):
    for me in bpy.data.meshes:
        if on:
            keep[me.name] = list(me.materials)
            if any(m and m.name == 'pane' for m in me.materials): continue
            for i, m in enumerate(me.materials):
                me.materials[i] = m if m and m.name.startswith('Glass') else maskm if m == paint else blackm
        elif me.name in keep:
            for i, m in enumerate(keep[me.name]): me.materials[i] = m
    if not on: keep.clear()

frames = []
for part in WHICH.split(','):
    if '-' in part: ab, _, st = part.partition('/'); a, b = ab.split('-'); frames += range(int(a), int(b) + 1, int(st or 1))
    else: frames.append(int(part))
# One pass at a time over all frames, so Blender can keep the scene in memory
for ps in PASSES:
    only(ps if ps != 'mask' else None)
    if ps == 'mask': masking(True)
    c.samples = 8 if ps == 'mask' else SPP if ps == 'base' else max(24, SPP * 5 // 8); c.use_denoising = ps != 'mask'
    S.render.resolution_percentage = 100 if ps in ('base', 'home') else 50
    for f in frames:
        path = f'{OUT}/{ps}_{f:03d}.exr'
        if os.path.exists(path): continue
        aim(f); t0 = time.time(); S.render.filepath = path; bpy.ops.render.render(write_still=True); print(f'DONE {ps} {f} {time.time() - t0:.1f}s', flush=True)
