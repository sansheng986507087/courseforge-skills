"""莲蓬标本。运行于 Python 3.10+，建模时使用 scipy，成品只需浏览器。"""
from pathlib import Path
from math import *
from scipy.spatial import Delaunay
from collections import Counter
import random, json
rng=random.Random(106)
def j(x): return round(float(x),5)
def xyz(row): return [j(x) for x in row]
def polar(r,a): return r*cos(a),r*sin(a)
def make_mesh(pts,faces,color,origin=(0,0,0),finish='grain'):
    return dict(shape='mesh',points=[xyz([x-u,y-v,z-w]) for x,y,z in pts for u,v,w in [origin]],faces=faces,color=color,center=xyz(origin),finish=finish)
def loop(pts,n,fn):
    row=[]
    for i in range(n): row.append(len(pts));pts.append(fn(i*tau/n))
    return row
def strip(faces,a,b,rev=False):
    for i in range(len(a)):
        h=(i+1)%len(a)
        f,g=[a[i],a[h],b[i]],[b[i],a[h],b[h]]
        faces.extend([f[::-1],g[::-1]] if rev else [f,g])
def close(pts,faces,last,center,rev):
    c=len(pts);pts.append(center)
    for a,b in zip(last,last[1:]+last[:1]):faces.append([b,a,c] if rev else [a,b,c])
def loft(rings,color,n=32,finish='grain',center=[0,0,0]):
    return dict(shape='loft',center=xyz(center),rings=[xyz(x) for x in rings],color=color,segments=n,finish=finish)
def ell(center,size,color,finish='matte',n=18):
    return dict(shape='ellipsoid',center=xyz(center),size=xyz(size),color=color,segments=n,finish=finish)
# The crown is a single triangulated skin. Perimeter rings remain open for deep sockets.
def skin(x,z):return .99-.017*(x*x+z*z)+.015*sin(4*x-3*z)+.009*sin(8*z+2*x)+.045*x+.022*z
N=144; M=36; R=2.13
centers=[]
for count,radius,phi in [(10,1.608,1.41),(5,.800,.375),(1,0,0)]:
    for i in range(count):
        a=phi+tau*i/count+rng.uniform(-.045,.045)
        x,z=polar(radius*rng.uniform(.988,1.012),a)
        centers.append((x,z,rng.uniform(.94,1.017)))
min_gap=min(hypot(x-u,z-w)-.365*(s+t) for i,(x,z,s) in enumerate(centers) for u,w,t in centers[i+1:])
assert min_gap>0, min_gap
pts=[];faces=[]
def disc(x,z):return x,skin(x,z),z
rim=loop(pts,N,lambda a:disc(*polar(R,a)))
holes=[]
for x,z,s in centers: holes.append(loop(pts,M,lambda a:disc(x+s*.365*cos(a),z+s*.365*sin(a))))
for k in range(-24,25):
    for h in range(-24,25):
        x=(h+.5*(k%2))*.096+rng.uniform(-.012,.012);z=k*.086+rng.uniform(-.012,.012)
        if hypot(x,z)<R-.055 and all(hypot(x-u,z-w)>.365*s+.042 for u,w,s in centers):
            pts.append(disc(x,z))
for tri in Delaunay([(x,z) for x,y,z in pts]).simplices.tolist():
    x=sum(pts[i][0] for i in tri)/3;z=sum(pts[i][2] for i in tri)/3
    if all(hypot(x-u,z-w)>.365*s-.0001 for u,w,s in centers):faces.append(tri[::-1])
# Topological test at every lip, including all lone edges and all triangle directions.
edges=Counter((min(i,j),max(i,j)) for f in faces for i,j in zip(f,f[1:]+f[:1]))
assert {edge for edge,k in edges.items() if k==1}=={(min(i,j),max(i,j)) for ring in [rim]+holes for i,j in zip(ring,ring[1:]+ring[:1])}
def wall(a,r,h,v):
    flare=(sin(10*a+.6)+.35*sin(21*a)+.15*cos(41*a))*.029 + .020*cos(4*a+.3)
    x,z=polar(r+flare*v,a)
    return x-.025*(1-h),h+v*(skin(*polar(R,a))-.91),z+.04*(1-h)
row=rim
for r,h,v in [(2.185,.894,.99),(2.229,.86,1),(2.244,.814,1),(2.255,.755,1),(2.24,.69,1),(2.199,.56,1),(2.14,.4,.96),(2.06,.23,.92),(1.967,.06,.95),(1.838,-.12,1),(1.665,-.32,1.1),(1.464,-.486,1.2),(1.216,-.655,1.2),(.921,-.798,.97),(.63,-.895,.73),(.43,-.967,.42),(.31,-1.012,.16),(.204,-1.082,.04),(.161,-1.145,0)]:
    new=loop(pts,N,lambda a:wall(a,r,h,v));strip(faces,row,new);row=new
close(pts,faces,row,(-.055,-1.145,.085),False)
crown=make_mesh(pts,faces,'#799B43',origin=(.72,.51,2.017))
cups=[];fruits=[]
for index,(x,z,s) in enumerate(centers):
    y=skin(x,z)
    pts=[];faces=[];row=None
    for r,h,blend in [(.365,0,1),(.348,.016,.96),(.329,.035,.88),(.315,.045,.77),(.299,.044,.67),(.287,.025,.54),(.283,-.013,.44),(.286,-.063,.35),(.292,-.15,.2),(.294,-.262,.1),(.276,-.42,0),(.233,-.55,0),(.164,-.635,0),(.091,-.68,0),(.035,-.697,0)]:
        def pt(a):
            u=x+s*r*cos(a); w=z+s*r*sin(a)
            return u,y+h*s+(skin(u,w)-y)*blend,w
        new=loop(pts,M,pt)
        if row:strip(faces,row,new,True)
        row=new
    close(pts,faces,row,(x,y-.703*s,z),True)
    cups.append(make_mesh(pts,faces,'#A8AD51',origin=pts[3*M+26]))
    if index==0:continue
    # A slightly oblong nut with a coloured apical scar. The widest waist clears the narrowest lip.
    w=rng.uniform(.954,1);a=rng.uniform(.007,.017);b=rng.uniform(-.014,.014)
    outline=[(-.648,.014),(-.635,.053),(-.603,.104),(-.54,.162),(-.455,.208),(-.346,.239),(-.246,.253),(-.141,.258),(-.031,.253),(.054,.234),(.112,.204),(.16,.168),(.19,.132),(.213,.092),(.218,.065),(.22,.036),(.221,.014)]
    lift=rng.uniform(-.025,.044)
    rings=[[h*s,s*r,s*w*r,h*a,h*b,0] for h,r in outline]
    nut=loft(rings,rng.choice(['#CBD562','#BBCA58','#AECC4D','#C5D061','#B7C350']),36,'leaf')
    fruit=dict(shape='group',center=xyz([x,y+lift,z]),pieces=[nut,ell([.003,.22*s,0],[.051*s,.017,.044*s],'#AE8743','grain'),ell([.006,.235*s,0],[.022*s,.012,.017*s],'#633D27','matte',12)])
    fruits.append(fruit)
# Stalk flares towards the junction and carries sparse low prickles.
stalk=[]
def stalk_pt(y):
    t=-1.078-y
    return -.055-.087*t-.091*t*t,.085+.091*t-.039*t*t,.122+.021*exp(-3*t)
rings=[]
for y in [-3.29,-3.24,-3.1,-2.95,-2.835,-2.81,-2.69,-2.5,-2.3,-2.1,-1.9,-1.7,-1.5,-1.34,-1.23,-1.18,-1.14,-1.09,-1.025]:
    x,z,r=stalk_pt(y);r+=.079*max(0,(y+1.22)/.195)**2
    rings.append([y+1.6,r,r*.996,x+.137,z-.122,0])
stalk.append(loft(rings,'#6A903F',40,'grain',[-.137,-1.6,.122]))
x,z,r=stalk_pt(-3.29)
stalk.append(ell([x,-3.291,z],[r*.98,.006,r*.98],'#D8CF89',n=28))
for i in range(41):
    y=-3.21+1.97*i/40;a=i*2.4
    x,z,r=stalk_pt(y)
    stalk.append(dict(shape='cone',size=[.015,.042],center=xyz([x+(r+.004)*cos(a),y,z+(r+.004)*sin(a)]),rotate=[j(degrees(asin(.98*sin(a)))),0,j(degrees(atan2(-.98*cos(a),-.199)))],segments=8,color='#9FAD53'))
def part(key,name,desc,pieces,focus,delta=0):
    yaw,pitch,span,offset=focus
    return dict(id=key,name=name,description=desc,pieces=pieces,center=[0,0,0],explode=[0,delta,0],focus=dict(yaw=yaw,pitch=pitch,span=span,offset=offset))
parts=[
   part('cup','花托','顶面宽，下面逐渐收拢，最窄的地方连着花梗。转到侧面，能看出花托的厚度。',[crown],[-20,10,3.75,[-.35,-.45,-1.15]]),
   part('pockets','花托上的小穴','顺着浅绿色的孔口往里看，能看到弯曲的内壁。原视角前排留了一个空穴，方便和旁边装着果实的小穴对照。',cups,[-14,57,2.08,[-.08,-.036,.2]]),
   part('nut','小坚果组','这一组小坚果只露出圆头。点“拆开看”，再切到正面，能看到整颗小坚果。莲子藏在果皮里，这里保留了外壳。',fruits,[-19,23,2.61,[.18,-.12,-.16]],1.37),
   part('stalk','花梗','从细长的花梗向上看，连接处逐渐变粗。转到背面，还能看到花梗表面散布的小刺。',stalk,[12,-17,2.48,[0,.07,0]])
]
data=dict(id='lotus-pod',title='莲蓬里的小房间',grade='小学高年级',task='点前排的空穴，凑近看看弯曲的内壁。再点“拆开看”，从侧面观察整颗小坚果，最后合起来看它们各自回到哪里。',note='以莲蓬的外形、果实和花托的位置关系为造型依据。小穴数量、排列、颜色与比例为举例。抬起的距离仅用于展示，不代表生长过程。',unit='示意单位',view={'yaw':-21,'pitch':32},stage=dict(surface='none',light=[-.73,1,.43],palette=dict(sky='#7EA6A3',horizon='#FFF5E5',sun='#FFF0CE',fill='#BCD6E9',accent='#EB8A4F')),parts=parts)
Path(__file__).resolve().with_name('work.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf8')
print('Holes',len(cups),'nuts',len(fruits),'min clearance',j(min_gap))
