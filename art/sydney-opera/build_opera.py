"""Run in Blender through MCP. Author and export only the isolated Opera scene."""
import bpy
import json
import math
from pathlib import Path
from mathutils import Vector

ROOT = Path('/Users/jarvis/project/game/playground')
SCENE_NAME = 'Sydney Opera Reference Study'
if SCENE_NAME in bpy.data.scenes:
    raise RuntimeError('Study already exists; inspect it before rebuilding.')
scene = bpy.data.scenes.new(SCENE_NAME)
bpy.context.window.scene = scene

def material(name, color, roughness=0.7, metallic=0):
    mat = bpy.data.materials.new('Opera ' + name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    return mat

mats = [material('Ivory ceramic', (0.88, 0.86, 0.78)),
        material('Sandstone', (0.48, 0.36, 0.24), .9),
        material('Sea green glazing', (0.13, 0.25, 0.24), .32, .18)]
assets = []

def mesh(name, vertices, faces, mat_index, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.data.materials.append(mats[mat_index])
    obj['opera_batch'] = mat_index
    for poly in data.polygons:
        poly.use_smooth = smooth
    assets.append(obj)
    return obj

def box(name, x, y, z, w, d, h):
    vs = [(x+sx*w/2, y+sy*d/2, z+sz*h/2) for sz in (-1,1) for sy in (-1,1) for sx in (-1,1)]
    fs = [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]
    return mesh(name,vs,fs,1)

def platform(name, outline, bottom, top):
    n=len(outline)
    vs=[(x,y,z) for z in (bottom,top) for x,y in outline]
    fs=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    fs += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh(name,vs,fs,1)

platform('Waterfront platform',[(-24,-16),(21,-16),(26,-11),(26,10),(22,16),(-24,16)],0,0.8)
platform('Low podium',[(-21,-12),(20,-12),(23,-8),(23,8),(19,11),(-21,11)],.8,2.0)
platform('Hall plinth',[(-19,-10.8),(17,-10.8),(20,-7),(20,7),(17,10.8),(-19,10.8)],2,3.3)
for i in range(6):
    box('Broad stair %02d'%i,-2,11.1+i*.78,2.98-i*.38,29,.85,.42)

# Model coordinates: X along the halls, Y across them, Z up. Each roof unit
# comprises two genuinely curved triangular patches meeting along a ridge.
# The tip moves forward as it rises; the lateral springing foot stays low.
BASE=3.3
def controls(x,y,L,W,H,direction,side):
    def p(a,b,c): return Vector((x+direction*a,y+side*b,BASE+c))
    return [p(0,0,0), p(L,0,H), p(.64*L,.5*W,0),
            p(.04*L,0,.86*H), p(.96*L,.41*W,.55*H),
            p(.25*L,.27*W,.015*H)]

def surface(ctrl, a,b,c):
    A,B,C,AB,BC,AC=ctrl
    return a*a*A+b*b*B+c*c*C+2*a*b*AB+2*b*c*BC+2*a*c*AC

def tube(name, points, radius, mat_index=0):
    vs=[]; fs=[]; sides=5
    for i,p in enumerate(points):
        tangent=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
        ref=Vector((0,0,1)) if abs(tangent.z)<.95 else Vector((0,1,0))
        u=tangent.cross(ref).normalized(); v=tangent.cross(u).normalized()
        for j in range(sides):
            q=p+radius*(u*math.cos(j*2*math.pi/sides)+v*math.sin(j*2*math.pi/sides))
            vs.append(tuple(q))
    for i in range(len(points)-1):
        for j in range(sides):
            k=i*sides+j; nj=i*sides+(j+1)%sides
            fs.append((k,nj,nj+sides,k+sides))
    fs += [tuple(reversed(range(sides))),tuple(range(len(vs)-sides,len(vs)))]
    return mesh(name,vs,fs,mat_index,True)

def roof(name,x,y,L,W,H,direction):
    n=10
    for side in (-1,1):
        ctrl=controls(x,y,L,W,H,direction,side)
        vs=[]; idx={}; fs=[]
        for i in range(n+1):
            for j in range(n+1-i):
                idx[i,j]=len(vs)
                vs.append(tuple(surface(ctrl,1-(i+j)/n,i/n,j/n)))
        for i in range(n):
            for j in range(n-i):
                face=(idx[i,j],idx[i+1,j],idx[i,j+1])
                fs.append(face if direction*side>0 else face[::-1])
                if i+j<n-1:
                    face=(idx[i+1,j],idx[i+1,j+1],idx[i,j+1])
                    fs.append(face if direction*side>0 else face[::-1])
        obj=mesh(name+(' left' if side<0 else ' right'),vs,fs,0,True)
        solid=obj.modifiers.new('Ceramic shell thickness','SOLIDIFY')
        solid.thickness=.10
        solid.offset=-1
        # The front opening follows the same curved edge, inset into the shell.
        rim=[surface(ctrl,0,1-i/12,i/12) for i in range(13)]
        foot=Vector((x+direction*L*.70,y,BASE+.02))
        gv=[tuple(foot)]+[tuple(p-Vector((direction*.20,0,0))) for p in rim]
        gf=[(0,i+1,i+2) for i in range(len(rim)-1)]
        mesh(name+' recessed glazing '+str(side),gv,gf,2)
        tube(name+' rim '+str(side),rim,.075)
        for k in (3,6,9):
            tube(name+' glazing mullion '+str(side)+' '+str(k),[foot,rim[k]],.035)
    ctrl=controls(x,y,L,W,H,direction,1)
    tube(name+' spine',[surface(ctrl,1-i/14,i/14,0) for i in range(15)],.085)

# Two parallel halls, staggered and with an opposing terminal roof.
for spec in [
 ('Concert rear',-17,5.5,6.8,8.7,6.5,1),
 ('Concert middle',-13,5.5,10,9.4,10.5,1),
 ('Concert crown',-7.5,5.5,13,10,16,1),
 ('Concert counter sail',12.5,5.5,7.5,10,9.5,-1),
 ('Theatre rear',-15,-5.6,5.8,7.3,5.5,1),
 ('Theatre middle',-11.5,-5.6,8.5,8,8.3,1),
 ('Theatre crown',-6.5,-5.6,11,8.6,12.1,1),
 ('Theatre counter sail',11,-5.6,7,8.6,7.6,-1),
 ('Bennelong sail',14,-4.5,5.4,5.2,4.9,1),
 ('Bennelong counter sail',21,-4.5,2.6,5.2,3.2,-1)]:
    roof(*spec)

world=bpy.data.worlds.new('Opera preview world')
world.use_nodes=True
background=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND')
background.inputs[0].default_value=(.26,.32,.39,1)
background.inputs[1].default_value=.6
scene.world=world
for name,loc,power,size in [('Key',(-15,-20,38),22000,22),('Fill',(15,15,25),15000,18)]:
    data=bpy.data.lights.new('Opera '+name,'AREA'); data.energy=power; data.shape='DISK'; data.size=size
    obj=bpy.data.objects.new('Opera '+name,data); scene.collection.objects.link(obj); obj.location=loc
    obj.rotation_euler=(Vector((0,0,5))-obj.location).to_track_quat('-Z','Y').to_euler()
camdata=bpy.data.cameras.new('Opera review camera')
cam=bpy.data.objects.new('Opera review camera',camdata);scene.collection.objects.link(cam)
cam.location=(43,-54,37);cam.rotation_euler=(Vector((0,0,6))-cam.location).to_track_quat('-Z','Y').to_euler()
camdata.type='ORTHO';camdata.ortho_scale=62;scene.camera=cam
scene.render.engine='CYCLES';scene.cycles.samples=24
scene.render.resolution_x=1200;scene.render.resolution_y=900;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.shading.type='MATERIAL'
print(json.dumps({'scene':scene.name,'model_objects':len(assets)}))
