"""Bake a loop of a glazed porcelain dice bowl and saucer (Blender 4.3, Cycles)."""
import bpy
import sys
from pathlib import Path
from math import pi, sin, cos, tau, radians
from mathutils import Vector

out = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
out.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 48
scene.cycles.max_bounces = 4
scene.cycles.use_denoising = False
scene.cycles.use_adaptive_sampling = True
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.resolution_x = 848
scene.render.resolution_y = 496
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('Dusk')
scene.world.color = (.18, .20, .36)

def material(name, color, metal, rough, coat=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF').inputs
    p['Base Color'].default_value = (*color, 1)
    p['Metallic'].default_value = metal
    p['Roughness'].default_value = rough
    p['Coat Weight'].default_value = coat
    p['Coat Roughness'].default_value = .12
    return m

gold = material('Hammered gold', (1, .53, .088), .85, .23, .18)
inlay = material('Gold leaf', (1, .57, .13), .47, .32)
blue = material('Cobalt glaze', (.012, .018, .155), .36, .22, .55)
ivory = material('Porcelain', (.87, .85, .81), .06, .20, .43)
red = material('Vermilion', (.57, .012, .024), .20, .23, .42)
black = material('Base', (.004, .009, .06), .45, .24)

def empty(name, parent=None):
    obj = bpy.data.objects.new(name, None)
    scene.collection.objects.link(obj)
    obj.parent = parent
    return obj

def mesh(name, verts, faces, mat, parent):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(mat)
    data.update()
    for poly in data.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.parent = parent
    return obj

def spin(name, profile, mat, parent, steps=160):
    verts, faces = [], []
    for j,(radius,z) in enumerate(profile):
        for k in range(steps):
            angle = tau*k/steps
            verts.append((radius*sin(angle), -radius*cos(angle), z))
            if j:
                i, n = j*steps+k, j*steps+(k+1)%steps
                faces.append((i-steps, n-steps, n, i))
    return mesh(name, verts, faces, mat, parent)

def ring(parent,r,z,thickness,mat):
    spin('Ring', [(r+thickness*cos(tau*k/12),z+thickness*sin(tau*k/12)) for k in range(13)], mat,parent)

def stroke(name,paths,thickness,mat,parent):
    data = bpy.data.curves.new(name,'CURVE')
    data.dimensions = '3D'
    data.bevel_depth = thickness
    data.bevel_resolution = 1
    for path in paths:
        curve = data.splines.new('POLY')
        curve.points.add(len(path)-1)
        for pt,v in zip(curve.points,path):
            pt.co = (*v,1)
    obj=bpy.data.objects.new(name,data)
    data.materials.append(mat)
    scene.collection.objects.link(obj)
    obj.parent=parent

rig = empty('Rocking plate')
dish = empty('Plate',rig)
lid = empty('Bowl',rig)
spin('Saucer',[(.001,-.155),(.94,-.155),(1.18,-.14),(1.52,-.09),(1.78,-.014),(1.96,.068),(2.055,.15),(2.068,.21),(2.05,.255),(2.0,.273),(1.96,.26),(1.83,.194),(1.7,.13),(1.56,.076),(1.41,.063),(.001,.063)],ivory,dish)
ring(dish,2.047,.237,.038,gold)
ring(dish,1.969,.25,.025,blue)
ring(dish,1.882,.217,.016,gold)
ring(dish,1.765,.16,.014,blue)
ring(dish,2.037,.14,.038,blue)
ring(dish,2.017,.102,.019,gold)
spin('Foot',[(.001,-.222),(1.03,-.222),(1.085,-.2),(1.09,-.135)],black,dish)
ring(dish,1.071,-.199,.023,gold)
# An inverted rice bowl. The small annular foot is on the top.
profile=[(1.46,.088),(1.50,.11),(1.51,.18),(1.5,.30),(1.477,.46),(1.423,.66),(1.34,.84),(1.23,1.01),(1.08,1.17),(.91,1.298),(.74,1.38),(.59,1.43),(.53,1.447),(.525,1.51),(.56,1.59),(.546,1.64),(.474,1.64),(.462,1.52),(.434,1.492),(.001,1.492)]
spin('Bowl',profile,blue,lid)
ring(lid,1.484,.14,.061,gold)
ring(lid,1.508,.225,.022,inlay)
ring(lid,1.496,.335,.021,gold)
ring(lid,1.486,.404,.012,inlay)
ring(lid,.555,1.594,.037,gold)
ring(lid,.511,1.633,.023,inlay)
ring(lid,.541,1.46,.022,inlay)
ring(lid,.687,1.402,.019,gold)
ring(lid,.845,1.332,.011,inlay)
ring(lid,1.077,1.172,.017,inlay)
# Gold inlay follows the curved surface instead of a flat label.
def surface(a,z,offset=.013):
    for (r0,z0),(r1,z1) in zip(profile,profile[1:]):
        if z0<=z<=z1:
            r=r0+(r1-r0)*(z-z0)/(z1-z0)+offset
            return (r*sin(a),-r*cos(a),z)
    raise ValueError(z)

waves=[]
for j in range(3):
    for i in range(-7,8):
        a=(i+.5*(j%2))*tau/15
        if abs(a)<.42:
            continue
        for k in (1,.68,.36):
            waves.append([surface(a+.203*k*cos(pi*n/16),.458+.214*j+.229*k*sin(pi*n/16)) for n in range(17)])
stroke('Seigaiha',waves,.011,inlay,lid)
stroke('Crown',[[surface(tau*(i+f)/36,z) for f,z in [(0,1.196),(.5,1.315),(1,1.196)]] for i in range(36)],.012,inlay,lid)
# Circular gold and red seal with a five-petal sakura motif.
def badge(x,y,d=.030):
    return surface(x/1.38,.795+y*.858,d)
def disk(name,points,mat,depth,center=(0,0)):
    coords=[badge(*center,depth)]
    rings=6
    n=len(points)
    faces=[]
    for row in range(1,rings+1):
        for j,(x,y) in enumerate(points):
            k=1+(row-1)*n+j
            l=1+(row-1)*n+(j+1)%n
            coords.append(badge(center[0]+row/rings*(x-center[0]),center[1]+row/rings*(y-center[1]),depth))
            faces.append((0,k,l) if row==1 else (k-n,k,l,l-n))
    mesh(name,coords,faces,mat,lid)
def circle(r):
    return [(r*cos(tau*i/64),r*sin(tau*i/64)) for i in range(64)]
disk('Seal',circle(.45),inlay,.039)
disk('Enamel',circle(.388),red,.058)
stroke('Bezel',[[badge(x,y,.065) for x,y in circle(.42)+[(.42,0)]]],.022,gold,lid)
for j in range(5):
    a=tau*j/5
    def petal(x,y):
        return (x*cos(a)-y*sin(a),x*sin(a)+y*cos(a))
    points=[petal(x,y) for x,y in [(0,.047),(.081,.115),(.119,.218),(.095,.315),(.044,.345),(0,.289),(-.044,.345),(-.095,.315),(-.119,.218),(-.081,.115)]]
    disk('Sakura',points,inlay,.095,petal(0,.21))
disk('Pollen',circle(.061),gold,.105)

def light(name,loc,color,power,width,height,target=(0,0,.75)):
    data=bpy.data.lights.new(name,'AREA')
    data.energy=power
    data.color=color
    data.shape='RECTANGLE'
    data.size=width
    data.size_y=height
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location=loc
    obj.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
light('Key',(-3.4,-4.5,5.8),(1,.85,.74),510,4,2)
light('Paper screen',(4,-3,2.6),(.78,.72,1),160,1.3,4)
light('Cool rim',(-3.2,1.3,2.5),(.015,.59,1),580,1.5,3)
light('Pink rim',(3.4,1.1,2.1),(1,.025,.31),430,1.4,3.5)
light('Warm glint',(.2,3,4.2),(1,.69,.34),480,4,.7)
light('Low fill',(.3,-4,-1.8),(.81,.60,.45),100,4,1)
cam=bpy.data.objects.new('Camera',bpy.data.cameras.new('Lens'))
scene.collection.objects.link(cam)
scene.camera=cam
cam.location=(0,-13,4.46)
cam.rotation_euler=(Vector((0,0,.69))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=5.28
# Three impulses in one loop, with a short rest at the centre.
frames=25
scene.render.fps=25
scene.frame_end=frames-1
scene.frame_start=0
for i in range(frames):
    t=tau*i/frames
    k=.78-.22*cos(t)
    a=3*t
    rig.location=(.35*k*sin(a),.095*sin(2*a),.121*k*(1-cos(2*a))-.077)
    rig.rotation_euler=(radians(4)*cos(a+.2)*k,radians(10)*k*sin(a-.35),radians(6)*sin(2*t))
    lid.location=(.043*sin(a+.8),.02*cos(a),.025*abs(sin(2*a)))
    lid.rotation_euler=(0,.017*sin(2*a),.055*sin(a-.74))
    for obj in [lid,rig]:
        obj.keyframe_insert(data_path='location',frame=i)
        obj.keyframe_insert(data_path='rotation_euler',frame=i)
scene.render.filepath=str(out/'bowl-')
