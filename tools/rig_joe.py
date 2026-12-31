"""Give the static 'Joe' model a skeleton: blender --background --factory-startup --python tools/rig_joe.py -- [preview.jpg]
A watertight voxel copy of the whole body gets the bone-heat weights, every real part then copies them from the nearest surface."""
import bpy, os, sys, math
from mathutils import Vector, Matrix
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets', 'realistic'); PREVIEW = sys.argv[-1] if sys.argv[-1].endswith('.jpg') else None
J = dict(pelvis=(0, .02, .93), spine_01=(0, .02, 1.02), spine_02=(0, .02, 1.14), spine_03=(0, .025, 1.27), neck_01=(0, .03, 1.44), head=(0, .0, 1.53),
         clavicle=(.03, .01, 1.40), upperarm=(.165, .02, 1.385), lowerarm=(.297, .02, 1.158), hand=(.405, -.055, 1.01), thigh=(.095, .01, .90), calf=(.112, .038, .48), foot=(.14, .05, .095), ball=(.152, -.075, .025))
TAIL = dict(head=(0, 0, 1.72), hand=(.475, -.125, .90), ball=(.156, -.15, .02), pelvis=(0, .02, 1.02))
NEXT = dict(pelvis='spine_01', spine_01='spine_02', spine_02='spine_03', spine_03='neck_01', neck_01='head', clavicle='upperarm', upperarm='lowerarm', lowerarm='hand', thigh='calf', calf='foot', foot='ball')
PARENT = dict(spine_01='pelvis', spine_02='spine_01', spine_03='spine_02', neck_01='spine_03', head='neck_01', clavicle='spine_03', upperarm='clavicle', lowerarm='upperarm', hand='lowerarm', thigh='pelvis', calf='thigh', foot='calf', ball='foot')
SIDED = {'clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'}
KEEP = {}   # triangles; parts not named stay whole (the baker's simplifier respects texture seams, Blender's does not)
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'joe.glb')); sc = bpy.context.scene
def only(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
for o in [o for o in sc.objects if 'Mouth' in o.name]: bpy.data.objects.remove(o)
parts = [o for o in sc.objects if o.type == 'MESH']   # lips are closed; the inside would only poke through
for o in parts: o.data = o.data.copy(); o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
for o in [o for o in sc.objects if o.type != 'MESH']: bpy.data.objects.remove(o)
# ---- skeleton
arm = bpy.data.objects.new('Armature', bpy.data.armatures.new('Armature')); sc.collection.objects.link(arm); only(arm); bpy.ops.object.mode_set(mode='EDIT'); eb = arm.data.edit_bones
for n, h in J.items():
    for s in (['_l', '_r'] if n in SIDED else ['']):
        f = lambda p: Vector((-p[0] if s == '_r' else p[0], p[1], p[2])); b = eb.new(n + s); b.head = f(h); b.tail = f(TAIL.get(n) or J[NEXT[n]]); p = PARENT.get(n)
        if p: b.parent = eb[p + s if p in SIDED else p]
bpy.ops.object.mode_set(mode='OBJECT')
# ---- proxy
only(parts[0]); [o.select_set(True) for o in parts]; bpy.ops.object.duplicate(); bpy.ops.object.join(); px = bpy.context.view_layer.objects.active; px.data.materials.clear()
r = px.modifiers.new('v', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = .011; bpy.ops.object.modifier_apply(modifier='v'); px.name = 'proxy'
# the heat solver gives up on small models: solve at ten times the size, then shrink back
def scale(k):
    for d in (px.data, arm.data): d.transform(Matrix.Scale(k, 4))
only(px); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
shells = sorted([o for o in bpy.context.selected_objects if o.type == 'MESH'], key=lambda o: -len(o.data.vertices)); px = shells[0]; print('RIG shells', [len(o.data.vertices) for o in shells[:8]], flush=True)
for o in shells[1:]: bpy.data.objects.remove(o)
scale(10); bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT'); px.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm; bpy.ops.object.parent_set(type='ARMATURE_AUTO'); scale(.1)
bad = sum(1 for v in px.data.vertices if not v.groups); print('RIG proxy', len(px.data.vertices), 'unweighted', bad, flush=True)
# ---- real parts
for o in parts:
    m = o.data.materials[0].name; only(o); t = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if KEEP.get(m, 1e9) < t: d = o.modifiers.new('d', 'DECIMATE'); d.ratio = KEEP[m] / t; bpy.ops.object.modifier_apply(modifier='d')
    if m in ('Hair', 'Eyes', 'Mouth'): g = o.vertex_groups.new(name='head'); g.add(range(len(o.data.vertices)), 1, 'REPLACE')
    else:
        d = o.modifiers.new('w', 'DATA_TRANSFER'); d.object = px; d.use_vert_data = True; d.data_types_verts = {'VGROUP_WEIGHTS'}; d.vert_mapping = 'POLYINTERP_NEAREST'; [o.vertex_groups.new(name=g.name) for g in px.vertex_groups]; bpy.ops.object.modifier_apply(modifier='w')
        bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4); bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    a = o.modifiers.new('a', 'ARMATURE'); a.object = arm; o.parent = arm; print('RIG part', m, t, '->', sum(len(p.vertices) - 2 for p in o.data.polygons), [i.name for i in [n.image for n in o.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]], o.data.materials[0].surface_render_method, flush=True)
bpy.data.objects.remove(px)
for im in bpy.data.images:
    if im.size[0]: k = 1024 if any(w in im.name for w in ('Face', 'shirt', 'Shirt')) else 512; im.size[0] > k and im.scale(k, k)
bpy.ops.object.select_all(action='SELECT'); out = os.path.join(ROOT, 'refined', 'joe.glb'); bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_yup=True, export_image_format='AUTO', export_animations=False, export_skins=True); print('RIG saved', os.path.getsize(out) // 1024, 'KB', flush=True)
if PREVIEW:
    pb = arm.pose.bones
    for n, ax, a in [('upperarm_l', 'X', -.9), ('lowerarm_l', 'X', -1.1), ('thigh_r', 'X', -1.0), ('calf_r', 'X', 1.2), ('head', 'Y', .4)]: pb[n].rotation_mode = 'XYZ'; setattr(pb[n].rotation_euler, ax.lower(), a)
    sc.render.engine = 'BLENDER_EEVEE_NEXT'; sc.render.resolution_x, sc.render.resolution_y = 900, 700; sc.eevee.taa_render_samples = 8; cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); cam.location = (1.1, -2.9, 1.3); cam.rotation_euler = (Vector((0, 0, .9)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 42; sc.camera = cam
    s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3; s.rotation_euler = (.8, .2, .5); sc.collection.objects.link(s); w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .75, 1); sc.world = w; sc.view_settings.view_transform = 'Standard'; sc.render.filepath = PREVIEW; sc.render.image_settings.file_format = 'JPEG'; bpy.ops.render.render(write_still=True)
