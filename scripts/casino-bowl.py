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
scene.cycles.samples = 24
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
scene.world.color = (.30, .24, .18)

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
bark = material('Plum branch', (.086, .021, .005), .1, .28, .35)
ivory = material('Porcelain', (.94, .78, .53), .06, .20, .43)
red = material('Vermilion', (.50, .003, .006), .20, .23, .42)
black = material('Base', (.06, .008, .004), .45, .24)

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
ring(dish,1.969,.25,.025,red)
ring(dish,1.882,.217,.016,gold)
ring(dish,1.765,.16,.014,red)
ring(dish,2.037,.14,.038,red)
ring(dish,2.017,.102,.019,gold)
spin('Foot',[(.001,-.222),(1.03,-.222),(1.085,-.2),(1.09,-.135)],black,dish)
ring(dish,1.071,-.199,.023,gold)
# An inverted rice bowl. The small annular foot is on the top.
profile=[(1.46,.088),(1.50,.11),(1.51,.18),(1.5,.30),(1.477,.46),(1.423,.66),(1.34,.84),(1.23,1.01),(1.08,1.17),(.91,1.298),(.74,1.38),(.59,1.43),(.53,1.447),(.525,1.51),(.56,1.59),(.546,1.64),(.474,1.64),(.462,1.52),(.434,1.492),(.001,1.492)]
spin('Bowl',profile,ivory,lid)
ring(lid,1.484,.14,.061,gold)
ring(lid,1.508,.225,.022,inlay)
ring(lid,1.5,.28,.014,red)
ring(lid,.555,1.594,.037,gold)
ring(lid,.511,1.633,.023,inlay)
ring(lid,.541,1.46,.022,inlay)
ring(lid,.687,1.402,.012,gold)
# Gold inlay follows the curved surface instead of a flat label.
def surface(a,z,offset=.013):
    for (r0,z0),(r1,z1) in zip(profile,profile[1:]):
        if z0<=z<=z1:
            r=r0+(r1-r0)*(z-z0)/(z1-z0)+offset
            return (r*sin(a),-r*cos(a),z)
    raise ValueError(z)

# Paint flowering plum branches directly on the rotating porcelain.
carmine = material('Red enamel', (.29,.002,.001), .1,.24,.4)
def branch(points,width):
    line=[]
    for (a,z),(b,h) in zip(points,points[1:]):
        for j in range(8):
            line.append(surface(a+(b-a)*j/8,z+(h-z)*j/8,.014))
    line.append(surface(*points[-1],.014))
    stroke('Plum branch',[line],width,bark,lid)

branch([(-1.65,.43),(-1.16,.62),(-.92,.61),(-.62,.52),(-.35,.59),
        (.01,.54),(.31,.66),(.48,.84),(.78,.96),(1.12,1.21),(1.66,1.15)],.024)
for twig in [
    [(-1.24,.61),(-1.02,.88),(-.99,1.0),(-.79,1.21)],
    [(-.6,.53),(-.67,.75),(-.57,.83),(-.52,1.03),(-.28,1.17)],
    [(-.55,.91),(-.3,.93),(-.18,1.02)],
    [(-.36,.6),(-.27,.78),(-.21,.79)],
    [(.11,.58),(.28,.43),(.64,.4),(.87,.49),(.96,.68)],
    [(.45,.81),(.28,1.09),(.04,1.23)],
    [(.69,.93),(.83,.81),(1.28,.74)],
    [(.96,1.12),(.88,1.27)],
    [(.60,.40),(.51,.57)],
]:
    branch(twig,.012)

def flower(a,z,r,turn):
    # Map each petal through the bowl profile so it hugs the curved glaze.
    def point(x,y,h):
        return surface(a+x/(1.55-.38*z*z),z+y*(1-.22*z*z),h)
    def dot(x,y,r,mat,depth):
        pts=[point(x,y,depth)]
        for j in range(24):
            t=tau*j/24
            pts.append(point(x+r*cos(t),y+r*sin(t),depth))
        mesh('Enamel',pts,[(0,i+1,(i+1)%24+1) for i in range(24)],mat,lid)
    for k in range(5):
        angle=turn+k*tau/5
        x,y=r*.55*cos(angle),r*.55*sin(angle)
        dot(x,y,r*.434,red if k%2 else carmine,.028)
        dot(x*.66,y*.66,r*.20,carmine,.033)
        dot(x*.64,y*.64,r*.062,inlay,.039)
    dot(0,0,r*.18,gold,.045)
for f in [(-1.2,.66,.14,1),(-.99,1.0,.17,1),(-.76,1.20,.077,1),
          (-.94,.52,.087,0),(-.63,.61,.205,.3),(-.56,1.01,.137,.4),
          (-.32,1.15,.064,.6),(-.20,1.0,.09,.3),(-.20,.77,.079,1),
          (.003,.56,.235,.82),(.31,.73,.121,.72),(.30,1.08,.145,.77),
          (.06,1.23,.065,.57),(.5,.48,.105,.98),(.67,.94,.202,.94),
          (.85,1.26,.066,.5),(.92,.49,.143,.3),(1.11,.73,.119,.52),
          (1.18,1.17,.15,.9),(1.4,.85,.071,.2)]:
    flower(*f)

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
light('Paper screen',(4,-3,2.6),(1,.92,.83),160,1.3,4)
light('Ivory rim',(-3.2,1.3,2.5),(1,.83,.51),320,1.5,3)
light('Lacquer rim',(3.4,1.1,2.1),(1,.20,.08),260,1.4,3.5)
light('Warm glint',(.2,3,4.2),(1,.69,.34),480,4,.7)
light('Low fill',(.3,-4,-1.8),(.81,.60,.45),100,4,1)
cam=bpy.data.objects.new('Camera',bpy.data.cameras.new('Lens'))
scene.collection.objects.link(cam)
scene.camera=cam
cam.location=(0,-13,5.85)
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
    rig.location=(.27*k*sin(a),.095*sin(2*a),.121*k*(1-cos(2*a))-.077)
    rig.rotation_euler=(radians(4)*cos(a+.2)*k,radians(8)*k*sin(a-.35),radians(6)*sin(2*t))
    lid.location=(.043*sin(a+.8),.02*cos(a),.025*abs(sin(2*a)))
    lid.rotation_euler=(0,.017*sin(2*a),.055*sin(a-.74))
    for obj in [lid,rig]:
        obj.keyframe_insert(data_path='location',frame=i)
        obj.keyframe_insert(data_path='rotation_euler',frame=i)
scene.render.filepath=str(out/'bowl-')
