"""Mutfagin son kareleri: Blender Cycles, islemciyle. Videodaki krem mutfak kareleri bu betikle hesaplandi.

  blender -b -P blender/mutfak_render.py -- genis 540 24

Sira: KAMERA GENISLIK ORNEK [ayar=deger ...]. Kameralar: genis, evye, 01, 02, 03, cm. Videoda 1080 piksel ve ustu, 72 ornek.
Once tarayicida glb.html sayfasindan mutfak.glb dosyasini indirip bu klasore koy.
Baska dosya icin: glb=yol  cikti=yol  gok=yol.exr"""
import bpy, sys, json, math, os
from mathutils import Vector, Quaternion, Matrix
HERE=os.path.dirname(os.path.abspath(__file__))
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
cam,W,SPP=(args+['genis','540','24'][len(args):])[:3]; W=int(W); SPP=int(SPP)
# Videodaki ayarlar: genis kareler ve lavabo yakin plani
o=dict(p.split('=') for p in ('exp=1.2 cx=99 cy=427 cz=173 gx=151 gy=505 gz=84 fov=44' if cam=='evye' else
  'exp=1.4 win=2.2 env=1.6 lamp=1.3 view=.45 steel=#bfb8ac rmin=.2 rmax=.36 wall=#dfd1b6 ceil=#e6dbc5 upper=#dcd0ba').split())
o.update(p.split('=',1) for p in args[3:]); F=lambda k,d: float(o.get(k,d))
glb=o.get('glb',os.path.join(HERE,'mutfak.glb')); lights=os.path.join(HERE,'isiklar.txt')
exr=o.get('gok',os.path.join(HERE,'..','dokular','dreifaltigkeitsberg_2k.exr')); out=os.path.abspath(o.get('cikti',os.path.join(HERE,f'kare_{cam}.png')))
if not os.path.exists(glb): sys.exit('mutfak.glb yok: node sunucu.mjs ile sayfayi ac, glb.html adresinden indirip blender/ klasorune koy.')
for x in list(bpy.data.objects): bpy.data.objects.remove(x)
S=bpy.context.scene; S.render.engine='CYCLES'
bpy.ops.import_scene.gltf(filepath=glb)
K=.01; root=Matrix.Scale(K,4)
for ob in list(S.objects):
    if ob.parent is None: ob.matrix_world = root @ ob.matrix_world
bpy.context.view_layer.update()
for ob in list(S.objects):                              # eski golge duzlemi pencerede siyah bant yapiyordu
    if max(ob.dimensions)>12 and ob.material_slots and ob.material_slots[0].name.startswith('x_000000'):
        print('SILINDI',ob.name,tuple(ob.dimensions)); bpy.data.objects.remove(ob)
P=lambda x,y,z: Vector((x*K,-z*K,y*K))                 # three.js cm -> Blender m
UP=Quaternion((1,0,0),math.radians(90))
def hexlin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]
    return [v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in c]+[1]
def bsdf(m): return next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
def tint(name,color=None,**kw):
    for m in bpy.data.materials:
        if m.name.split('.')[0]!=name: continue
        b=bsdf(m); i=b.inputs['Base Color']
        if color:
            if i.is_linked:
                n=i.links[0].from_node
                if n.type in('MIX','MIX_RGB'):
                    for s in n.inputs:
                        if s.type=='RGBA' and not s.is_linked: s.default_value=hexlin(color)
            else: i.default_value=hexlin(color)
        for k,v in kw.items():
            s=b.inputs[k.replace('_',' ')]
            for l in list(s.links): m.node_tree.links.remove(l)
            s.default_value=v
# Krem yuzeyler: saf beyaz patliyordu, isigi kisinca oda karardi, renk kreme cekildi
tint('wall',o.get('wall','#d9c8a9')); tint('ceil',o.get('ceil','#dfd2b9')); tint('upper',o.get('upper','#d8cbb2'))
if 'stone' in o: tint('stone',o['stone'])
for n in ('sink','x_dededa'):                          # saten paslanmaz: kendi tonu, yumusak yansima
    tint(n,o.get('steel','#b3aca0') if n=='sink' else '#c9c3b8',Metallic=1.)
tint('kettle',o.get('kettle','#862619'))
tint('x_0c0c0c','#0a0a0a',Roughness=.6)
for m in bpy.data.materials:
    if m.name.split('.')[0] in ('sink','steel'):
        t=m.node_tree; b=bsdf(m); r=b.inputs['Roughness']
        if r.is_linked:                                # firca izi dokusunu .24-.42 arasina sikistir
            src=r.links[0].from_socket; n=t.nodes.new('ShaderNodeMapRange'); n.inputs[3].default_value=F('rmin',.22); n.inputs[4].default_value=F('rmax',.42)
            t.links.new(src,n.inputs[0]); t.links.new(n.outputs[0],r)
        b.inputs['Anisotropic'].default_value=.45
# Batarya govdesinin ustu acik gorunuyordu: ince kapak
bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=1.62*K,depth=.3*K,location=P(152,118.02,-533)); cap=bpy.context.object
cap.data.materials.append(next(m for m in bpy.data.materials if m.name.split('.')[0]=='dark'))
bv=cap.modifiers.new('b','BEVEL'); bv.width=.08*K; bv.segments=3
if F('yasam',1):
    sys.path.insert(0,HERE); import yasam; yasam.add()
# Isiklar
for line in open(lights):
    kind,js=line.split(' ',1); d=json.loads(js)
    if kind=='ENV': env=d; continue
    if d['t']=='HemisphereLight': continue
    if d['t']=='DirectionalLight':
        l=bpy.data.lights.new('sun','SUN'); ob=bpy.data.objects.new('sun',l); S.collection.objects.link(ob)
        ob.rotation_mode='QUATERNION'; ob.rotation_quaternion=(P(*d['g'])-P(*d['p'])).to_track_quat('-Z','Y')
        l.energy=d['i']*(F('sun',1) if d['i']>1 else F('soft',1)); l.angle=math.radians(F('sunsize',1.2) if d['i']>1 else 12)
    else:
        l=bpy.data.lights.new('area','AREA'); l.shape='RECTANGLE'; l.size=d['w']*K; l.size_y=d['h']*K
        ob=bpy.data.objects.new('area',l); S.collection.objects.link(ob); ob.location=P(*d['p'])
        q=d['q']; ob.rotation_mode='QUATERNION'; ob.rotation_quaternion=UP@Quaternion((q[3],q[0],q[1],q[2]))
        key='led' if d['w']<3 else 'lamp' if d['w']==36 else 'win' if d['w']>100 else 'drum'
        l.energy=d['i']*math.pi*l.size*l.size_y*F(key,1); ob.visible_camera=False
        if key=='win': ob.visible_glossy=False
    l.color=d['c']
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; t=w.node_tree; N=t.nodes; bg=N['Background']
tex=N.new('ShaderNodeTexEnvironment'); tex.image=bpy.data.images.load(os.path.abspath(exr))
mp=N.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value[2]=-env['rot']; tc=N.new('ShaderNodeTexCoord')
clampn=N.new('ShaderNodeVectorMath'); clampn.operation='MINIMUM'; clampn.inputs[1].default_value=(12,12,12)   # gunes ayri isik, gokteki tepe kirpilir
t.links.new(tc.outputs['Generated'],mp.inputs['Vector']); t.links.new(mp.outputs[0],tex.inputs[0]); t.links.new(tex.outputs[0],clampn.inputs[0]); t.links.new(clampn.outputs[0],bg.inputs[0])
lp=N.new('ShaderNodeLightPath'); mx=N.new('ShaderNodeMix'); mx.inputs[2].default_value=env['env']*F('env',1); mx.inputs[3].default_value=env['bg']*F('view',.55)
t.links.new(lp.outputs['Is Camera Ray'],mx.inputs[0]); t.links.new(mx.outputs[0],bg.inputs[1])
# Kameralar: (konum cm three.js, sola aci, egim, dikey fov, en/boy)
f,az0=None,None
u=25/179; u=.3*u+.7*u*u*(3-2*u); mix=lambda a,b:a+(b-a)*u
bx,bz=mix(248,203),-mix(310,202); by=math.atan2(mix(124,75)-bx,-mix(502,443)-bz)
def ark(fov,eye,dx,dz,yaw): return dict(p=(bx+dx,eye,bz+dz),yaw=by+math.radians(yaw),pitch=0,fov=fov)
def free(fov,eye,cx,cy,az): return dict(p=(cx,eye,-cy),yaw=math.pi+math.radians(az),pitch=0,fov=fov)
def look(fov,p,g):
    p=(p[0],p[2],-p[1]); g=(g[0],g[2],-g[1]); d=[g[i]-p[i] for i in range(3)]
    return dict(p=p,yaw=math.atan2(d[0],d[2]),pitch=math.atan2(d[1],math.hypot(d[0],d[2])),fov=fov)
C={'02':ark(77,134,-32,-40,4),'03':ark(80,155,-3,79,11),'01':ark(78,149,-87,49,-30),'genis':free(84,150,222,60,17),
   'cm':free(40,62,205,392,-16),
   'evye':look(F('fov',46),(F('cx',96),F('cy',424),F('cz',152)),(F('gx',150),F('gy',513),F('gz',92)))}[cam]
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); S.collection.objects.link(co); S.camera=co
co.location=P(*C['p']); d=Vector((math.sin(C['yaw'])*math.cos(C['pitch']),-math.cos(C['yaw'])*math.cos(C['pitch']),math.sin(C['pitch'])))
co.rotation_mode='QUATERNION'; co.rotation_quaternion=d.to_track_quat('-Z','Y')
H=round(W*16/9); c.sensor_fit='VERTICAL'; c.angle=math.radians(C['fov']); c.clip_start=.02; c.clip_end=100
if 'fstop' in o: c.dof.use_dof=True; c.dof.aperture_fstop=F('fstop',4); c.dof.focus_distance=(P(150,F('fz',88),-510)-co.location).length
R=S.render; R.resolution_x=W; R.resolution_y=H; R.resolution_percentage=100
R.image_settings.file_format='PNG'; R.image_settings.color_depth='16'; R.filepath=out
cy=S.cycles; cy.device='CPU'; cy.samples=SPP; cy.use_adaptive_sampling=True; cy.adaptive_threshold=F('noise',.015); cy.adaptive_min_samples=24
cy.use_denoising=True; cy.denoiser='OPENIMAGEDENOISE'; cy.denoising_input_passes='RGB_ALBEDO_NORMAL'; cy.denoising_prefilter='ACCURATE'
cy.max_bounces=10; cy.diffuse_bounces=6; cy.glossy_bounces=6; cy.transmission_bounces=8; cy.sample_clamp_indirect=F('clamp',6); cy.caustics_reflective=False; cy.caustics_refractive=False; cy.blur_glossy=.5
cy.use_auto_tile=False; R.use_persistent_data=False
V=S.view_settings; V.view_transform='AgX'; V.look=o.get('look','AgX - Medium High Contrast'); V.exposure=F('exp',0); V.gamma=1
bpy.ops.render.render(write_still=True)
