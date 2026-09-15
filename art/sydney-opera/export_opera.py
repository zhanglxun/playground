"""Export the isolated Blender study as three synchronous Three.js mesh batches."""
import bpy
import json
from pathlib import Path

ROOT=Path('/Users/jarvis/project/game/playground')
scene=bpy.data.scenes['Sydney Opera Reference Study']
bpy.context.window.scene=scene
depsgraph=bpy.context.evaluated_depsgraph_get()
batches=[{'name':name,'positions':[],'normals':[],'indices':[]} for name in
         ('Opera Shells','Opera Podium','Opera Glass Walls')]
vertex_maps=[{}, {}, {}]
for obj in scene.objects:
    if obj.type!='MESH' or 'opera_batch' not in obj: continue
    evaluated=obj.evaluated_get(depsgraph)
    data=evaluated.to_mesh()
    data.calc_loop_triangles()
    batch=batches[int(obj['opera_batch'])]
    vertex_map=vertex_maps[int(obj['opera_batch'])]
    normal_matrix=obj.matrix_world.to_3x3().inverted().transposed()
    for triangle in data.loop_triangles:
        if triangle.area<1e-9: continue
        for loop_index in triangle.loops:
            loop=data.loops[loop_index]
            p=obj.matrix_world @ data.vertices[loop.vertex_index].co
            n=(normal_matrix @ data.corner_normals[loop_index].vector).normalized()
            # Blender Z-up to Three.js Y-up, preserving handedness.
            pos=tuple(round(v,5) for v in (p.x,p.z,-p.y))
            normal=tuple(round(v,5) for v in (n.x,n.z,-n.y))
            key=pos+normal
            if key not in vertex_map:
                vertex_map[key]=len(batch['positions'])//3
                batch['positions'].extend(pos)
                batch['normals'].extend(normal)
            batch['indices'].append(vertex_map[key])
    evaluated.to_mesh_clear()
target=ROOT/'src/themes/sydney/opera/operaHouseBlenderMesh.json'
target.write_text(json.dumps({'version':1,'source':'art/sydney-opera/opera-house.blend',
    'coordinateSystem':'Y-up','batches':batches},separators=(',',':'))+'\n')
# Write a separate asset library; do not overwrite the user's currently open file.
bpy.data.libraries.write(str(ROOT/'art/sydney-opera/opera-house.blend'),{scene},fake_user=True,compress=True)
print(json.dumps({'file':str(target),'bytes':target.stat().st_size,
    'triangles':{b['name']:len(b['indices'])//3 for b in batches}}))
