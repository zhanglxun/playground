"""Create the catalogue-only blue shark from the CC0 source scan.

Run with Blender in background mode from the repository root. The downloaded
source is deliberately kept untouched under art/fish/.
"""

import bpy
from pathlib import Path

root = Path.cwd()
source = root / 'art/fish/cc0____blue_shark_prionace_glauca.glb'
target = root / 'public/assets/fish/blue-shark.glb'

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(source))
meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
for obj in meshes:
    print('SOURCE', obj.name, 'faces', len(obj.data.polygons), 'dimensions', tuple(obj.dimensions))
    # Sketchfab includes a tiny calibration cube, separate from the scanned animal.
    if len(obj.data.polygons) <= 12:
        bpy.data.objects.remove(obj, do_unlink=True)
        continue
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    modifier = obj.modifiers.new(name='Catalogue reduction', type='DECIMATE')
    modifier.ratio = 0.16
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.select_set(False)
    print('REDUCED', obj.name, len(obj.data.polygons))

target.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', export_apply=True)
print('OUTPUT', target, target.stat().st_size)
