"""Yasanmislik katmani: olculu kusur, tekrar etmeyen doku, gelisiguzel esya, kose golgeleri.
Olculu 369 parcaya dokunmaz. Koordinatlar cizim santimi (x, y, z)."""
import bpy, math, os, random
from mathutils import Vector, Euler
K=.01; D=lambda x,y,z: Vector((x*K,y*K,z*K))
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]
    return tuple([v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in c]+[1])
def bsdf(m): return next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
class G:
    """Kisa dugum yazimi."""
    def __init__(s,m): s.t=m.node_tree; s.b=bsdf(m); s.pos=s.n('ShaderNodeNewGeometry').outputs['Position']
    def n(s,k,**p):
        x=s.t.nodes.new(k)
        for a,v in p.items(): setattr(x,a,v)
        return x
    def put(s,sock,v):
        if hasattr(v,'is_output'): s.t.links.new(v,sock)
        else: sock.default_value=v
    def math(s,op,a,b=0.,c=None,clamp=False):
        x=s.n('ShaderNodeMath',operation=op,use_clamp=clamp); s.put(x.inputs[0],a); s.put(x.inputs[1],b)
        if c is not None: s.put(x.inputs[2],c)
        return x.outputs[0]
    def noise(s,scale,detail=4,rough=.55,seed=0,stretch=None):
        m=s.n('ShaderNodeMapping'); s.put(m.inputs[0],s.pos); m.inputs['Location'].default_value=(seed*3.1,seed*1.7,seed*.9)
        if stretch: m.inputs['Scale'].default_value=stretch
        x=s.n('ShaderNodeTexNoise'); s.put(x.inputs['Vector'],m.outputs[0]); x.inputs['Scale'].default_value=scale; x.inputs['Detail'].default_value=detail; x.inputs['Roughness'].default_value=rough
        return x.outputs[0]
    def rng(s,v,a,b,c,d):
        x=s.n('ShaderNodeMapRange',interpolation_type='SMOOTHSTEP'); s.put(x.inputs[0],v)
        for i,q in enumerate((a,b,c,d)): x.inputs[i+1].default_value=q
        return x.outputs[0]
    def cur(s,name):
        i=s.b.inputs[name]; return i.links[0].from_socket if i.is_linked else i.default_value
    def mul(s,fac):                                  # rengi gri carpanla carp
        x=s.n('ShaderNodeMix',data_type='RGBA',blend_type='MULTIPLY'); x.inputs[0].default_value=1
        c=s.cur('Base Color'); s.put(x.inputs[6],c if hasattr(c,'is_output') else tuple(c)); s.put(x.inputs[7],fac); s.put(s.b.inputs['Base Color'],x.outputs[2])
    def mixc(s,fac,col):
        x=s.n('ShaderNodeMix',data_type='RGBA'); s.put(x.inputs[0],fac); c=s.cur('Base Color'); s.put(x.inputs[6],c if hasattr(c,'is_output') else tuple(c)); x.inputs[7].default_value=col; s.put(s.b.inputs['Base Color'],x.outputs[2])
    def rough(s,add): s.put(s.b.inputs['Roughness'],s.math('ADD',s.cur('Roughness'),add,clamp=True))
    def bump(s,h,dist,strength=1.):
        x=s.n('ShaderNodeBump'); x.inputs['Distance'].default_value=dist; x.inputs['Strength'].default_value=strength; s.put(x.inputs['Height'],h)
        i=s.b.inputs['Normal']
        if i.is_linked: s.put(x.inputs['Normal'],i.links[0].from_socket)
        s.put(i,x.outputs[0])
    def ao(s,dist,low):
        x=s.n('ShaderNodeAmbientOcclusion',samples=6); x.inputs['Distance'].default_value=dist; s.mul(s.rng(x.outputs['AO'],.25,.95,low,1.))
    def ring(s,cx,cy,r,w,seed):
        p=s.n('ShaderNodeSeparateXYZ'); s.put(p.inputs[0],s.pos)
        dx=s.math('SUBTRACT',p.outputs[0],cx*K); dy=s.math('SUBTRACT',p.outputs[1],cy*K)
        d=s.math('SQRT',s.math('ADD',s.math('MULTIPLY',dx,dx),s.math('MULTIPLY',dy,dy)))
        e=s.math('ABSOLUTE',s.math('SUBTRACT',d,r*K)); a=s.rng(e,0,w*K,1.,0.)
        return s.math('MULTIPLY',a,s.rng(s.noise(28,3,seed=seed),.38,.62,0.,1.))
def mats(name): return [m for m in bpy.data.materials if m.name.split('.')[0]==name and m.use_nodes]
def surfaces():
    for m in mats('wall')+mats('ceil'):
        g=G(m); g.mul(g.rng(g.noise(1.6,3,seed=1),.3,.7,.93,1.02)); g.bump(g.noise(3.2,3,seed=2),.006,.35); g.bump(g.noise(260,2,seed=3),.0006,.45); g.ao(.22,.80)
    for m in mats('stone'):
        g=G(m); g.mul(g.rng(g.noise(2.3,4,seed=4),.28,.72,.86,1.04)); g.ao(.07,.60)
        s=g.math('MULTIPLY',g.ring(84.5,488,3.1,.28,5),.42); g.mixc(s,lin('#7a5636'))                       # kurumus kahve halkasi
        g.mixc(g.math('MULTIPLY',g.ring(121,519,3.7,.35,6),.30),lin('#a08d70')); g.mixc(g.math('MULTIPLY',g.rng(g.noise(7,5,.65,seed=7),.60,.74,0.,1.),.16),lin('#8d7452'))   # su izi, hafif lekeler
        g.rough(g.rng(g.noise(9,5,.6,seed=8),.3,.7,-.24,.08))
    for m in mats('lower'):
        g=G(m); g.mul(g.rng(g.noise(2.1,3,seed=9),.3,.7,.92,1.05)); g.rough(g.rng(g.noise(13,5,.65,seed=10,stretch=(1,1,.5)),.35,.68,-.17,.07)); g.bump(g.noise(5,2,seed=11),.003,.25); g.ao(.05,.62)
    for n in ('upper','oak'):
        for m in mats(n):
            g=G(m); g.mul(g.rng(g.noise(2.7,3,seed=12),.3,.7,.90,1.05)); g.ao(.06,.68)
    for m in mats('floor'):
        g=G(m); g.mul(g.rng(g.noise(1.4,4,seed=13),.3,.7,.84,1.07)); g.rough(g.rng(g.noise(4.5,6,.65,seed=14),.35,.7,-.16,.10)); g.ao(.12,.60)
    for m in mats('sink'):
        g=G(m); v=g.n('ShaderNodeTexVoronoi'); g.put(v.inputs['Vector'],g.pos); v.inputs['Scale'].default_value=95; v.inputs['Randomness'].default_value=1
        spot=g.math('MULTIPLY',g.rng(v.outputs[0],.20,.30,1.,0.),g.rng(g.noise(14,3,seed=15),.50,.64,0.,1.))                 # kurumus su lekesi
        g.mixc(g.math('MULTIPLY',spot,.13),lin('#e4e0d6')); g.rough(g.math('ADD',g.math('MULTIPLY',spot,.10),g.rng(g.noise(18,5,.65,seed=16),.35,.7,-.03,.045))); g.ao(.05,.62)
    for n in ('steel','enamel','dark'):
        for m in mats(n):
            g=G(m); g.rough(g.rng(g.noise(22,5,.65,seed=17),.42,.7,0.,.14))
    for n in ('rug','towel'):
        for m in mats(n): G(m).ao(.03,.7)
def mat(name,color,rough=.5,metal=0.,**kw):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=bsdf(m); b.inputs['Base Color'].default_value=lin(color); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    for k,v in kw.items(): b.inputs[k.replace('_',' ')].default_value=v
    return m
def mesh(name,v,f,m,smooth=True,uv=None):
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.materials.append(m)
    for p in me.polygons: p.use_smooth=smooth
    if uv:
        l=me.uv_layers.new()
        for p in me.polygons:
            for i in p.loop_indices: l.data[i].uv=uv[me.loops[i].vertex_index]
    ob=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(ob); return ob
def ball(name,m,prof,seg=48,rings=32):
    """prof(theta,phi) -> (x,y,z) cm"""
    v,f=[],[]
    for i in range(rings+1):
        for j in range(seg): v.append([c*K for c in prof(math.pi*i/rings,2*math.pi*j/seg)])
    for i in range(rings):
        for j in range(seg): a=i*seg+j; b=i*seg+(j+1)%seg; f.append((a,a+seg,b+seg,b))
    return mesh(name,v,f,m)
def box(name,m,size,loc,rot=0,bev=.3,seg=4):
    bpy.ops.mesh.primitive_cube_add(size=1); o=bpy.context.object; o.name=name; o.scale=[s*K for s in size]; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.location=D(*loc); o.rotation_euler[2]=math.radians(rot); o.data.materials.append(m); b=o.modifiers.new('b','BEVEL'); b.width=bev*K; b.segments=seg
    for p in o.data.polygons: p.use_smooth=True
    return o
def cloth():
    """Tezgahin kenarindan sarkan bez: gercek kumas benzetimi."""
    S=bpy.context.scene; dep=[]
    for lo,hi in (((60,478.9,85.6),(131,545,90.12)),((60,480.9,8),(131,545,86.5))):
        o=box('carpis',mat('gec','#ffffff'),[hi[i]-lo[i] for i in range(3)],[(hi[i]+lo[i])/2 for i in range(3)],bev=.35); o.modifiers.new('c','COLLISION'); o.collision.thickness_outer=.003; o.collision.cloth_friction=60; o.hide_render=True; dep.append(o)
    nx,ny,w,h=70,92,27,40; v,f,uv=[],[],[]; rnd=random.Random(4); a=math.radians(11); c0=(111,489.5)
    for j in range(ny+1):
        for i in range(nx+1):
            x=(i/nx-.5)*w; y=(j/ny-.5)*h; z=93.6+2.0*math.sin(x*.80+y*.21+.8*math.sin(y*.17))+1.5*math.sin(y*.52-x*.33)+1.0*math.sin(x*.31+y*.62)+rnd.random()*.05
            v.append(D(c0[0]+x*math.cos(a)-y*math.sin(a),c0[1]+x*math.sin(a)+y*math.cos(a),z+1.6)); uv.append((i/nx,j/ny))
    for j in range(ny):
        for i in range(nx): q=j*(nx+1)+i; f.append((q,q+1,q+nx+2,q+nx+1))
    m=mat('bez','#a5654c',.95); b=bsdf(m); b.inputs['Sheen Weight'].default_value=.3; t=m.node_tree
    u=t.nodes.new('ShaderNodeTexCoord'); wv=[]
    sx=t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(u.outputs['UV'],sx.inputs[0]); g=G(m)
    strip=0.
    for c,wd in ((.10,.012),(.135,.006),(.90,.012),(.865,.006)): strip=g.math('ADD',strip,g.rng(g.math('ABSOLUTE',g.math('SUBTRACT',sx.outputs[1],c)),wd*.8,wd,1.,0.))
    g.mixc(g.math('MULTIPLY',strip,.85,clamp=True),lin('#e0d3ba')); g.mul(g.rng(g.noise(30,4,seed=20),.3,.7,.88,1.04))
    weave=g.math('MULTIPLY',g.math('SINE',g.math('MULTIPLY',sx.outputs[0],1100.)),g.math('SINE',g.math('MULTIPLY',sx.outputs[1],1600.))); g.bump(weave,.0004,.5)
    o=mesh('bez',v,f,m,uv=uv); c=o.modifiers.new('k','CLOTH'); s=c.settings; s.quality=8; s.mass=.25; s.tension_stiffness=18; s.compression_stiffness=18; s.shear_stiffness=6; s.bending_stiffness=.6; s.air_damping=2
    c.collision_settings.collision_quality=4; c.collision_settings.distance_min=.002; c.collision_settings.use_self_collision=True; c.collision_settings.self_distance_min=.002; c.point_cache.frame_end=46
    for fr in range(1,47): S.frame_set(fr)
    dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data=me
    s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.0014; s=o.modifiers.new('d','SUBSURF'); s.render_levels=1; s.levels=0
    zs=[p.co.z/K for p in me.vertices]; print('BEZ z',round(min(zs),1),round(max(zs),1))
    for d in dep: bpy.data.objects.remove(d)
def props():
    rnd=random.Random(11)
    # Sunger, bataryanin saginda
    m=mat('sunger','#c9a23f',.95); g=G(m); g.bump(g.noise(420,3,.7,seed=21),.0016,1.); g.mul(g.rng(g.noise(300,2,seed=22),.35,.6,.55,1.05)); o=box('sunger',m,(9.4,6,2.1),(164.5,534.2,91.15),-9,.45)
    m=mat('sunger2','#4c5a3a',.98); g=G(m); g.bump(g.noise(700,3,.7,seed=23),.001,1.); box('sunger2',m,(9.4,6,.75),(164.5,534.2,92.55),-9,.2)
    # Limon: biri butun, biri kesik; kesme tahtasinda bicak
    peel=mat('limon','#d9ad28',.42,Subsurface_Weight=.12); peel.node_tree.nodes; g=G(peel); g.bump(g.noise(520,2,seed=24),.0008,.8); g.mul(g.rng(g.noise(45,3,seed=25),.3,.7,.88,1.05))
    def lem(t,p,sx=3.7,r=2.65):
        c=math.cos(t); nip=.55*math.exp(-((abs(c)-1)/.06)**2); rr=r*math.sin(t)**.92 if 0<t<math.pi else 0
        return (c*sx*(1+nip*.35),rr*math.cos(p),rr*math.sin(p))
    o=ball('limon1',peel,lem); o.location=D(203.5,506.5,94.4); o.rotation_euler=(.3,.06,.7)
    v,f=[],[]; seg,rings=48,16
    for i in range(rings+1):
        for j in range(seg): v.append([c*K for c in lem(math.pi/2*i/rings,2*math.pi*j/seg)])
    for i in range(rings):
        for j in range(seg): a=i*seg+j; b=i*seg+(j+1)%seg; f.append((a,a+seg,b+seg,b))
    h=mesh('limon2',v,f,peel)
    for _ in range(2169): rnd.random()                # limon.png eskiden burada ciziliyordu; asagidaki kirintilar yerinde kalsin
    m=mat('limonic','#ffffff',.16,Subsurface_Weight=.2); t=m.node_tree; x=t.nodes.new('ShaderNodeTexImage'); x.image=bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)),'limon.png'),check_existing=True); t.links.new(x.outputs[0],bsdf(m).inputs['Base Color'])
    n=48; v=[(0,0,0)]+[(0,2.64*K*math.cos(2*math.pi*j/n),2.64*K*math.sin(2*math.pi*j/n)) for j in range(n)]; uv=[(.5,.5)]+[(.5+.49*math.cos(2*math.pi*j/n),.5+.49*math.sin(2*math.pi*j/n)) for j in range(n)]
    c=mesh('limon3',v,[(0,1+(j+1)%n,1+j) for j in range(n)],m,False,uv); c.parent=h
    h.location=D(193,499,93.95); h.rotation_euler=Euler((.2,.30,math.radians(77)),'XYZ')
    st=mat('bicak','#c9c7c2',.2,1.); g=G(st); g.rough(g.rng(g.noise(60,4,seed=26),.4,.7,0.,.15))
    v=[(0,0,0),(11,-.1,0),(13,.9,0),(0,1.9,0),(0,0,.14),(11,.1,.06),(13,.95,.05),(0,1.9,.16)]; o=mesh('bicak',[[q*K for q in p] for p in v],[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],st,False); o.location=D(196,494.2,91.95); o.rotation_euler[2]=math.radians(9)
    wd=mat('sap','#4a2f1f',.5); o=box('sap',wd,(9.6,2,1.5),(191.4,494.4,92.55),9,.5)
    # Cay kasigi, kahve fincaninin yaninda
    sp=mat('kasik','#cfccc6',.14,1.)
    o=ball('kasik',sp,lambda t,p:(2.1*math.cos(t),1.4*math.sin(t)*math.cos(p),.28*math.sin(t)*math.sin(p)+.10*math.cos(t)**2),40,20); o.location=D(88.6,498.6,90.35); o.rotation_euler[2]=.62
    cu=bpy.data.curves.new('sapk','CURVE'); cu.dimensions='3D'; cu.bevel_depth=.0014; s=cu.splines.new('BEZIER'); s.bezier_points.add(2)
    for bp,(x,z,r) in zip(s.bezier_points,((-1.9,.3,.9),(-6,1.05,.8),(-10.6,.35,1.7))): bp.co=(x*K,0,z*K); bp.radius=r; bp.handle_left_type=bp.handle_right_type='AUTO'
    cu.materials.append(sp); k=bpy.data.objects.new('sapk',cu); bpy.context.scene.collection.objects.link(k); k.location=D(88.6,498.6,90.12); k.rotation_euler[2]=.62
    # Kirintilar
    cr=mat('kirinti','#a9834f',.9); v,f=[],[]
    for _ in range(70):
        x,y=rnd.gauss(186,9),rnd.gauss(487,3.4); r=rnd.uniform(.05,.17); z=91.85 if 180<x<216 and y>490 else 90.02
        if y<480.5 or (y>489.2 and y<490.6): continue
        b=len(v); v+=[[(x+r*rnd.uniform(.6,1.3)*sx)*K,(y+r*rnd.uniform(.6,1.3)*sy)*K,(z+r*sz)*K] for sx,sy,sz in ((1,0,.2),(0,1,.2),(-1,0,.2),(0,-1,.2),(.1,.1,1),(0,0,0))]
        f+=[(b+i,b+(i+1)%4,b+4) for i in range(4)]+[(b+(i+1)%4,b+i,b+5) for i in range(4)]
    mesh('kirinti',v,f,cr,False)
def drops():
    """Su damlalari: evye cevresinde kumelenmis, hepsi farkli boyda; isinla yuzeye oturur."""
    rnd=random.Random(5); S=bpy.context.scene; bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); v,f=[],[]; n=0
    seeds=[(140,484.5,4,1.4,26),(171,484.8,4,1.3,16),(160,531,5,2.2,20),(144,531,3,2,14),(176.5,503,1.6,6,18),(150,508,9,9,60),(128.8,500,1.4,6,16)]
    for cx,cy,sx,sy,c in seeds:
        for _ in range(c):
            x,y=rnd.gauss(cx,sx),rnd.gauss(cy,sy); r=min(.55,.10*math.exp(rnd.gauss(.35,.55)))
            ok,p,nn,_i,ob,_m=S.ray_cast(dg,D(x,y,108),Vector((0,0,-1)))
            if not ok or nn.z<.93 or p.z>.905 or p.z<.70: continue
            e=rnd.uniform(.8,1.25); a=rnd.random()*3.14; hgt=r*rnd.uniform(.32,.5); b=len(v); A=14
            for i in range(5):
                t=math.pi/2*i/5; q=math.cos(t)
                for j in range(A):
                    w=2*math.pi*j/A; rr=r*q*(1+.10*math.sin(2*w+a)+.06*math.sin(3*w+2*a)); X,Y=rr*e*math.cos(w),rr/e*math.sin(w)
                    v.append((p.x+(X*math.cos(a)-Y*math.sin(a))*K,p.y+(X*math.sin(a)+Y*math.cos(a))*K,p.z+hgt*math.sin(t)*K-.00004))
            v.append((p.x,p.y,p.z+hgt*K))
            for i in range(4):
                for j in range(A): f.append((b+i*A+j,b+i*A+(j+1)%A,b+(i+1)*A+(j+1)%A,b+(i+1)*A+j))
            f+=[(b+4*A+j,b+4*A+(j+1)%A,b+5*A) for j in range(A)]; n+=1
    m=mat('su','#ffffff',.0,0.,Transmission_Weight=1.,IOR=1.33); t=m.node_tree; o=next(q for q in t.nodes if q.type=='OUTPUT_MATERIAL'); mx=t.nodes.new('ShaderNodeMixShader'); tr=t.nodes.new('ShaderNodeBsdfTransparent'); lp=t.nodes.new('ShaderNodeLightPath'); tr.inputs[0].default_value=(.8,.8,.8,1)
    t.links.new(lp.outputs['Is Shadow Ray'],mx.inputs[0]); t.links.new(bsdf(m).outputs[0],mx.inputs[1]); t.links.new(tr.outputs[0],mx.inputs[2]); t.links.new(mx.outputs[0],o.inputs[0])
    mesh('damla',v,f,m); print('DAMLA',n)
def add():
    surfaces(); cloth(); props(); drops()
