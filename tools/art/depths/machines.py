"""Rigid assemblies: unwrap the kit once, then split its atlas by moving joint."""
import math
import bpy
import numpy as np
from mathutils import Matrix
from finish import Part, Down, bodies, charts, bake, say
from forge import M, iron, timber, fire, sculpt, fbm, planish, studs, lumps, block, drum, ring, either, rod, carve, fuse, join
from claw import masonry


def collar_ring(x, y, z, radius, tube):
    """Closed radial low cage. Preserve the cast detail in the bake, not in sliver triangles."""
    sides, section = 32, 6
    verts, faces = [], []
    for i in range(sides):
        a = i * math.tau / sides
        for j in range(section):
            b = j * math.tau / section
            r = radius + tube * math.cos(b)
            verts.append((x + r * math.cos(a), y + r * math.sin(a), z + tube * math.sin(b)))
            k, kn = i * section, ((i + 1) % sides) * section
            nxt = (j + 1) % section
            faces.append((k + j, kn + j, kn + nxt, k + nxt))
    return M(verts, np.array(faces))


class Machine:
    def __init__(self):
        self.parts = []
        self.cast = iron('casting', tone=0.112, rust=0.44, wear=0.9, hammer=0.67, ash=0.26)
        self.trim = iron('copper', tone=0.289, tint=(1.0,0.48,0.21), rust=0.38, wear=1.0, hammer=0.34, rough=0.37)
        self.bright = iron('polished', tone=0.24, rust=0.23, wear=1, polish=0.83, hammer=0.19, rough=0.32)
        self.soot = iron('soot', tone=0.033, rust=0.31, ash=0.7, rough=0.63)

    def add(self, joint, mat, n, mesh, cage=None):
        obj = mesh.obj(joint,mat)
        bpy.context.scene.collection.objects.link(obj)
        if cage is not None:
            cage_obj = cage.obj(joint + '_cage', mat)
            cage = cage_obj.data
            bpy.data.objects.remove(cage_obj)
        self.parts.append(Part(joint,joint,obj,n=n,low=cage))

    def finish(self, name, size, mesh_only):
        names = list(dict.fromkeys(p.bone for p in self.parts))
        indices = {k:i for i,k in enumerate(names)}
        places = {k:Matrix.Translation((0,4*i,0)) for k,i in indices.items()}
        bpy.context.view_layer.update()
        high, low, _ = bodies(self.parts, places, indices, shadow=0)
        for part in self.parts:
            bpy.data.objects.remove(part.obj, do_unlink=True)
        body = low['body']
        charts(body, size)
        buffers = bake.buffers(body, np.array([np.eye(3)]*len(names)))
        out = bake.Pack()
        for joint, i in indices.items():
            tri = buffers['idx']
            used, local = np.unique(tri[buffers['bone'][tri] == i], return_inverse=True)
            out.add(joint, dict(pos=buffers['pos'][used],nor=buffers['nor'][used],uv=buffers['uv'][used],idx=local.astype('u4')))
        out.write(name)
        if not mesh_only:
            Down(high, body, size).pictures(name)
        say('done',name)


def cast(field,lo,hi,step=0.005):
    return sculpt(field,lo,hi,step).push(lambda p,n: 0.0036 * fbm(p,10,4) + 0.0028 * (planish(p,0.048,7)-0.5))


def cart(size,mesh_only):
    m = Machine()
    # Tapered riveted tub. Rolled lip and reinforcing hoops follow the same draft angle.
    def tub(z, height, w, inset=0):
        shape = block((0,0,z),(w,w-0.021,height),min(height*0.55,0.042))
        def field(p):
            q = p.copy()
            q[:,:2] /= (1 + (p[:,2:3]-0.65)*0.38)
            return shape(q) + inset
        return field
    shell = carve(0.006,tub(0.638,0.252,0.431),tub(0.716,0.265,0.403))
    m.add('orecart',m.cast,2160,cast(shell,(-0.52,-0.52,0.34),(0.52,0.52,0.96),0.005))
    for z in [0.446,0.86]:
        m.add('orecart',m.trim,590,cast(carve(0.004,tub(z,0.034,0.449),tub(z,0.071,0.41)),(-0.53,-0.53,z-0.05),(0.53,0.53,z+0.05)))
    rivets, ribs = [], []
    for s in (-1,1):
        for x in (-0.264,0.264):
            ribs.append(block((x,s*0.413,0.65),(0.029,0.018,0.207),0.008,(-s*9,0,0)))
            rivets += [((x,s*(0.431+(z-0.65)*0.16),z),(0,s,0)) for z in (0.5,0.65,0.80)]
        for x in (-0.34,-0.17,0,0.17,0.34):
            rivets.append(((s*0.48,x,0.854),(s,0,0)))
    m.add('orecart',m.bright,530,cast(either(*ribs),(-0.32,-0.51,0.4),(0.32,0.51,0.9)))
    m.add('orecart',m.trim,650,studs(rivets,0.018,0.63))
    base = either(*[block((0,y,0.36),(0.479,0.059,0.06),0.012) for y in (-0.244,0.244)],*[rod((x,-0.44,0.251),(x,0.44,0.251),0.053) for x in (-0.281,0.281)])
    m.add('orecart',m.soot,680,cast(base,(-0.51,-0.51,0.17),(0.51,0.51,0.45)))
    rng = np.random.default_rng(235)
    bed = [(x,y,0.913-0.4*(x*x+y*y)+rng.uniform(-0.05,0.045)) for x in np.linspace(-0.318,0.318,6) for y in np.linspace(-0.306,0.306,6)]
    m.add('orecart',masonry('ore',(0.07,0.065,0.061)),2450,lumps(bed,0.134,24))
    m.add('orecart',fire('azure',(0.042,0.31,0.73),1.55),780,lumps([(0.188,-0.18,0.997),(-0.129,0.141,1.014),(0.033,0.034,1.067)],0.088,29,squash=(1,1,1.66)))
    # One cast wheel reused four times, with six swept spokes and a stepped boss.
    axis = (0,1,0)
    wheel = carve(0.004,drum((0,0,0),axis,0.164,0.039),drum((0,0,0),axis,0.127,0.056))
    spoke = [rod((0,0,0),(0.141*math.cos(a),0,0.141*math.sin(a)),0.021,0.014) for a in np.arange(6)*math.tau/6]
    m.add('wheel',m.bright,1100,cast(fuse(0.006,wheel,*spoke),(-0.18,-0.06,-0.18),(0.18,0.06,0.18),0.0026))
    hub = fuse(0.003,drum((0,0,0),axis,0.069,0.053),drum((0,0,0),axis,0.038,0.069))
    m.add('wheel',m.trim,440,cast(hub,(-0.09,-0.08,-0.09),(0.09,0.08,0.09),0.0028))
    for s in (-1,1):
        rail = either(block((s*0.405,0,0.056),(0.038,0.50,0.032),0.007),block((s*0.405,0,0.039),(0.061,0.5,0.012),0.004))
        m.add('track',m.bright,190,cast(rail,(s*0.405-0.08,-0.51,0.006),(s*0.405+0.08,0.51,0.102)))
        m.add('track',timber('tie'+str(s)),190,cast(block((0,s*0.25,0.018),(0.589,0.075,0.022),0.009),(-0.61,s*0.25-0.09,-0.02),(0.61,s*0.25+0.09,0.058)))
    m.finish('orecart',size,mesh_only)

def vent(size,mesh_only):
    m = Machine()
    up = (0,0,1)
    m.add('steamvent',m.soot,760,cast(block((0,0,0.013),(0.98,0.98,0.035),0.026),(-1,-1,-0.04),(1,1,0.065),0.009))
    for x in (-0.47,0.47):
        for y in (-0.47,0.47):
            collar = fuse(0.008,ring((x,y,0.066),up,0.381,0.042),ring((x,y,0.077),up,0.31,0.025))
            cage = join(collar_ring(x,y,0.066,0.381,0.042), collar_ring(x,y,0.077,0.31,0.025))
            m.add('steamvent',m.trim,790,cast(collar,(x-0.44,y-0.44,0.014),(x+0.44,y+0.44,0.12),0.005),cage)
            screws = [((x+0.384*math.cos(a),y+0.384*math.sin(a),0.103),up) for a in np.arange(10)*math.tau/10]
            m.add('steamvent',m.bright,390,studs(screws,0.023,0.6))
            # Cast spokes support the poppet, a raised scalloped cap with a pressure port beneath it.
            bars = [rod((x,y,0.063),(x+0.32*math.cos(a),y+0.32*math.sin(a),0.071),0.026,0.018) for a in np.arange(8)*math.tau/8]
            m.add('steamvent',m.cast,530,cast(either(*bars),(x-0.36,y-0.36,0.024),(x+0.36,y+0.36,0.116)))
            cap = fuse(0.012,drum((x,y,0.104),up,0.147,0.033,0.014),drum((x,y,0.073),up,0.074,0.101),ring((x,y,0.133),up,0.115,0.011))
            m.add('relief',m.bright,690,cast(cap,(x-0.168,y-0.168,-0.046),(x+0.168,y+0.168,0.204),0.0036))
            m.add('relief',m.trim,218,cast(drum((x,y,0.162),up,0.063,0.035,0.015),(x-0.087,y-0.087,0.11),(x+0.087,y+0.087,0.21),0.003))
    m.finish('steamvent',size,mesh_only)


def sluice(size, mesh_only):
    m = Machine()
    key = 'lavaflow'
    m.add(key,m.soot,900,cast(block((0,0,0.019),(1.493,0.993,0.038),0.022),(-1.53,-1.03,-0.035),(1.53,1.03,0.078),0.008))
    # Riveted flanges, with a heavier iron housing shielding each end of the race.
    for s in (-1,1):
        rail = block((0,s*0.922,0.085),(1.475,0.069,0.075),0.025)
        rim = block((0,s*0.927,0.155),(1.475,0.028,0.023),0.012)
        m.add(key,m.cast,590,cast(rail,(-1.51,s*0.922-0.095,0),(1.51,s*0.922+0.095,0.18)))
        m.add(key,m.trim,340,cast(rim,(-1.51,s*0.927-0.05,0.11),(1.51,s*0.927+0.05,0.20)))
        m.add(key,m.bright,470,studs([((x,s*0.93,0.178),(0,0,1)) for x in np.linspace(-1.18,1.18,9)],0.022,0.57))
        housing = block((s*1.351,0,0.084),(0.141,0.881,0.102),0.039)
        mouths = [block((s*1.26,z,0.112),(0.13,0.095,0.042),0.023) for z in np.linspace(-0.68,0.68,6)]
        m.add(key,m.cast,1290,cast(carve(0.007,housing,*mouths),(s*1.351-0.18,-0.91,-0.04),(s*1.351+0.18,0.91,0.22)))
        m.add(key,m.bright,300,studs([((s*1.38,z,0.187),(0,0,1)) for z in (-0.77,-0.46,-0.16,0.16,0.46,0.77)],0.023,0.64))
    slag = [(x, y, 0.048) for x,y in [(-1.04,0.76),(-0.73,-0.75),(-0.35,0.79),(0.24,0.78),(0.53,-0.79),(0.87,-0.76),(1.09,0.75)]]
    m.add(key,masonry('slag',(0.044,0.032,0.024)),650,lumps(slag,0.116,18,squash=(1,0.62,0.26)))
    m.finish(key,size,mesh_only)


def spikeworks(size, mesh_only):
    """One tile of the floor trap: a socketed grate, and the sixteen spikes that stand out of it."""
    m = Machine()
    spots = [(-0.345 + i * 0.23, -0.345 + j * 0.23) for i in range(4) for j in range(4)]
    up = (0, 0, 1)
    plate = block((0, 0, 0.012), (0.485, 0.485, 0.017), 0.012)
    holes = [drum((x, y, 0.03), up, 0.047, 0.03) for x, y in spots]
    m.add('plate', m.soot, 700, cast(carve(0.005, plate, *holes), (-0.52, -0.52, -0.03), (0.52, 0.52, 0.06)))
    m.add('plate', m.soot, 40, cast(block((0, 0, 0.004), (0.44, 0.44, 0.006), 0.004), (-0.47, -0.47, -0.02), (0.47, 0.47, 0.03), 0.012))
    corners = [((sx * 0.45, sy * 0.45, 0.031), up) for sx in (-1, 1) for sy in (-1, 1)]
    m.add('plate', m.bright, 120, studs(corners, 0.024, 0.6))
    for x, y in spots:
        m.add('plate', m.trim, 56, cast(ring((x, y, 0.03), up, 0.057, 0.011), (x - 0.08, y - 0.08, 0.008), (x + 0.08, y + 0.08, 0.055), 0.004))
    rnd = np.random.default_rng(6)
    for x, y in spots:
        h = 0.60 + rnd.uniform(-0.03, 0.03)
        tip = (x + rnd.uniform(-0.012, 0.012), y + rnd.uniform(-0.012, 0.012), h)
        blade = rod((x, y, -0.10), tip, 0.048, 0.002)
        m.add('spikes', m.cast, 90, cast(blade, (x - 0.06, y - 0.06, -0.13), (x + 0.06, y + 0.06, h + 0.02), 0.004))
        collar = drum((x, y, 0.035), up, 0.056, 0.014, 0.005)
        m.add('spikes', m.trim, 36, cast(collar, (x - 0.08, y - 0.08, 0.0), (x + 0.08, y + 0.08, 0.07), 0.004))
    m.finish('spikeworks', size, mesh_only)
