"""Refine downloaded models in Blender: public/assets/realistic/*.glb -> public/assets/realistic/refined/*.glb
   blender --background --factory-startup --python tools/refine.py -- [--preview dir] name [name ...]
Each model is cleaned (ground plates, interiors and clutter removed), welded, scaled to real metres, centred on
its footprint and decimated. Models marked `bake` get one new 1K UV atlas with colour x ambient occlusion,
roughness and tangent-space normals baked in Cycles, so a 20-material house becomes a single texture layer."""
import bpy, bmesh, sys, os, re, math
from mathutils import Matrix, Vector

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets', 'realistic')
GLASS = r'glass|window$'
# size = (axis, metres): axis 'z' height, 'x' longest footprint side.  drop = object or material names.  yaw = degrees
CFG = {
    'villa1': dict(size=('x', 24), bake=1, blue=1, tris=7000, drop=r'Car Paint|Car_Paint', spin=0),
    'villa2': dict(size=('x', 25), bake=1, blue=1, tris=7000, drop=r'01_-_Default|02_-_Default'),
    'villa3': dict(size=('x', 26), bake=1, tris=7500, drop=r'^base$'),
    'mansion': dict(size=('x', 40), tris=5200), 'estate': dict(size=('x', 40), tris=5600),
    'bungalow': dict(size=('x', 14), bake=1, tris=5200, drop=r'^plan$|cherry|dougfir'),
    'farmhouse': dict(size=('x', 20), bake=1, tris=9000, drop=r'Walls$|Ceiling|Fabric|Curtain|Doorknob|Metal027|Brick058|Wood042'),
    'raised': dict(size=('x', 12), bake=1, tris=5500, drop=r'Decal'),
    'motel': dict(size=('x', 22), tris=9000, drop=r'^(concrete|bush|grass|grass3d|wood|metall|rail|no_light|red_light|blue_light)$'),
    'motelrow': dict(size=('x', 52), bake=1, tris=3400, turn='back', drop=r'DoorKnobs|Asphalt|Concrete_Color'),
    'laloft': dict(size=('z', 38), tris=4600, turn='centre'), 'wamu': dict(size=('x', 60), tris=1200, drop=r'Ground'),
    'banktower': dict(size=('z', 190), tris=1500), 'midrise': dict(size=('z', 78), tris=1900), 'slab': dict(size=('z', 56), tris=1450),
    'brickshop': dict(size=('x', 24), spin=-90, bake=1, tris=3500), 'cornershop': dict(size=('x', 15), bake=1, tris=3500), 'delirow': dict(size=('x', 22), spin=180, bake=1, tris=5000), 'hirise': dict(size=('z', 70), bake=1, tris=3500),
    'liquor': dict(size=('x', 17), tris=1100), 'firehouse': dict(size=('x', 34), tris=3800),
}
# the skyline set: one shared sheet for 22 towers, so every tower we use gets its own atlas
for i, n in enumerate([10, 12, 16, 22, 28, 32, 34, 4, 46, 6], 1): CFG[f'tower{i}'] = dict(src='skyline', pick=f'^Object_{n}$', scale=96, bake=1, tris=900)
argv = sys.argv[sys.argv.index('--') + 1:]
PREVIEW = argv.pop(argv.index('--preview') + 1) if '--preview' in argv else None
names = [a for a in argv if a != '--preview'] or list(CFG)

def activate(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o

def bounds(o):
    v = [p.co for p in o.data.vertices]; return Vector([min(p[k] for p in v) for k in range(3)]), Vector([max(p[k] for p in v) for k in range(3)])

def bsdf(m): return next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m and m.use_nodes else None

def set_in(m, name, value):
    b = bsdf(m); s = b.inputs[name]
    for l in list(s.links): m.node_tree.links.remove(l)
    s.default_value = value

def bake(o, name, S=1024):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    keep = o.data.uv_layers.get('UVMap')
    for l in [l.name for l in o.data.uv_layers if keep and l.name != 'UVMap']: o.data.uv_layers.remove(o.data.uv_layers[l])
    if o.data.uv_layers: o.data.uv_layers[0].active_render = True
    uv = o.data.uv_layers.new(name='atlas'); o.data.uv_layers.active = uv; activate(o)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0015, area_weight=.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=.0015, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
    imgs = {}
    def run(kind, key, samples, **kw):
        im = imgs[key] = bpy.data.images.new(f'{name}_{key}', S, S, alpha=False, float_buffer=False, is_data=key != 'color'); 
        for m in o.data.materials:
            n = m.node_tree.nodes.get('BAKE') or m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'BAKE'; n.image = im; n.select = True; m.node_tree.nodes.active = n
        sc.cycles.samples = samples; bpy.ops.object.bake(type=kind, margin=6, use_clear=True, **kw)
    for m in o.data.materials: set_in(m, 'Metallic', 0.)   # a metallic surface would bake to black in the diffuse pass
    run('DIFFUSE', 'color', 4, pass_filter={'COLOR'}); run('ROUGHNESS', 'rough', 2); run('NORMAL', 'normal', 2)
    sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.light_settings.distance = 2.2; run('AO', 'ao', 20)
    import numpy as np
    def arr(k): a = np.empty(S * S * 4, dtype=np.float32); imgs[k].pixels.foreach_get(a); return a.reshape(-1, 4)
    c, a, r = arr('color'), arr('ao'), arr('rough'); c[:, :3] *= (.35 + .65 * a[:, :1]); c[:, 3] = 1
    if CFG[name].get('blue'): g = (c[:, 2] > c[:, 0] * 1.35) & (c[:, 1] < c[:, 2] * .9) & (c[:, 2] > .12); c[g, :3] = c[g, :3] * .1 + .012; r[g, 0] = .05   # window tint
    imgs['color'].pixels.foreach_set(c.ravel()); imgs['color'].update()
    orm = np.ones_like(r); orm[:, 1] = r[:, 0]; orm[:, 2] = 0; imgs['rough'].pixels.foreach_set(orm.ravel()); imgs['rough'].update()
    for l in [l for l in o.data.uv_layers if l.name != 'atlas']: o.data.uv_layers.remove(l)
    m = bpy.data.materials.new(name + '_baked'); m.use_nodes = True; t = m.node_tree; b = bsdf(m)
    def tex(k): n = t.nodes.new('ShaderNodeTexImage'); n.image = imgs[k]; imgs[k].pack(); return n
    t.links.new(tex('color').outputs[0], b.inputs['Base Color']); sep = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(tex('rough').outputs[0], sep.inputs[0]); t.links.new(sep.outputs[1], b.inputs['Roughness']); t.links.new(sep.outputs[2], b.inputs['Metallic'])
    nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(tex('normal').outputs[0], nm.inputs['Color']); t.links.new(nm.outputs[0], b.inputs['Normal'])
    o.data.materials.clear(); o.data.materials.append(m); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons))

def preview(o, name):
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE_NEXT'; sc.render.resolution_x, sc.render.resolution_y = 480, 340; sc.eevee.taa_render_samples = 8
    a, b = bounds(o); r = (b - a).length; c = (a + b) / 2; cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); cam.data.clip_end = 5000
    cam.location = c + Vector((.55, -1, .45)).normalized() * r * 1.35; cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam
    s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3.5; s.rotation_euler = (.8, .2, .5); sc.collection.objects.link(s)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .75, 1); sc.world = w; sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = os.path.join(PREVIEW, name + '.jpg'); sc.render.image_settings.file_format = 'JPEG'; bpy.ops.render.render(write_still=True)

def refine(name):
    c = CFG[name]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, c.get('src', name) + '.glb'))
    drop = re.compile(c['drop'], re.I) if c.get('drop') else None; ms = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in list(ms):
        if not o.data.polygons or (c.get('pick') and not re.search(c['pick'], o.name)) or (drop and drop.search(o.name.replace(' ', '_'))): ms.remove(o); bpy.data.objects.remove(o)
    for o in ms:
        o.data = o.data.copy(); o.data.transform(o.matrix_world); o.data.clear_custom_split_normals_data() if False else None
        if o.matrix_world.determinant() < 0: o.data.flip_normals()
        o.parent = None; o.matrix_world = Matrix(); o.data.uv_layers and setattr(o.data.uv_layers[0], 'name', 'UVMap')
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in ms]; bpy.context.view_layer.objects.active = ms[0]; bpy.ops.object.join() if len(ms) > 1 else None
    o = bpy.context.view_layer.objects.active
    if drop:
        kill = {i for i, s in enumerate(o.material_slots) if s.material and drop.search(s.material.name.replace(' ', '_'))}; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in kill], context='FACES'); bm.to_mesh(o.data); bm.free()
    bpy.context.view_layer.update(); a, b = bounds(o); d = b - a; axis, size = c.get('size', ('z', 1)); k = c.get('scale') or size / (d.z if axis == 'z' else max(d.x, d.y))
    o.data.transform(Matrix.Rotation(math.radians(c.get('spin', 0)), 4, 'Z') @ Matrix.Scale(k, 4) @ Matrix.Translation(-Vector(((a.x + b.x) / 2, (a.y + b.y) / 2, a.z))))
    bm = bmesh.new(); bm.from_mesh(o.data); n0 = sum(len(f.verts) - 2 for f in bm.faces); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.004); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=.002); bm.to_mesh(o.data); bm.free()
    for m in o.data.materials:   # window panes: dark, smooth and opaque, so they reflect the sky by day and light up at night
        if m and bsdf(m) and re.search(GLASS, m.name, re.I): set_in(m, 'Base Color', (.018, .024, .03, 1)); set_in(m, 'Roughness', .06); set_in(m, 'Alpha', 1.); 'Transmission Weight' in bsdf(m).inputs and set_in(m, 'Transmission Weight', 0.)
        elif m and not bsdf(m): m.use_nodes = True
    n1 = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n1 > c['tris'] * 1.05: mod = o.modifiers.new('d', 'DECIMATE'); mod.ratio = c['tris'] / n1; mod.use_collapse_triangulate = True; activate(o); bpy.ops.object.modifier_apply(modifier='d')
    if c.get('bake'): [set_in(m, 'Alpha', 1.) for m in o.data.materials if bsdf(m)]; bake(o, name)
    if c.get('turn'):   # facade-only models: a half-turned copy closes the open side
        a, b = bounds(o); q = o.data.copy(); y = b.y if c['turn'] == 'back' else (a.y + b.y) / 2; q.transform(Matrix.Translation((a.x + b.x, 2 * y, 0)) @ Matrix.Rotation(math.pi, 4, 'Z')); t = bpy.data.objects.new('t', q); bpy.context.scene.collection.objects.link(t); activate(o); t.select_set(True); bpy.ops.object.join(); a, b = bounds(o); o.data.transform(Matrix.Translation((-(a.x + b.x) / 2, -(a.y + b.y) / 2, 0)))
    o.name = name; n2 = sum(len(p.vertices) - 2 for p in o.data.polygons); a, b = bounds(o); os.makedirs(os.path.join(ROOT, 'refined'), exist_ok=True); activate(o)
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'refined', name + '.glb'), use_selection=True, export_image_format='JPEG', export_jpeg_quality=92, export_yup=True, export_materials='EXPORT')
    print(f'REFINED {name}: {n0} -> {n2} tris, {len(o.data.materials)} materials, size {(b.x - a.x):.1f} x {(b.y - a.y):.1f} x {(b.z - a.z):.1f} m', flush=True)
    if PREVIEW: preview(o, name)

for n in names:
    try: refine(n)
    except Exception as e:
        import traceback; traceback.print_exc(); print('FAILED', n, e, flush=True)
