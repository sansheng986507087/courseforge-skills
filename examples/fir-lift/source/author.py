"""雪松湖吊厢。Python 标准库原稿生成程序。"""
import json,math
from math import pi,cos,sin,dist
from pathlib import Path
root=Path(__file__).resolve().parent
ink='#183647';metal='#42707B';blue='#306675';ice='#C7E8EE';snow='#E1EDF0';coral='#F7442D';gold='#FFBE39';amber='#EE7C14';light='#FFF2CA';glass='#265374';accent='#63BFCB'
def geo(shape,col,c=(0,0,0),finish='matte',**k):
    return dict(shape=shape,color=col,center=c,finish=finish,**k)
def box(c,size,col,b=0,f='matte',**k):
    if b:k['bevel']=b
    return geo('box',col,c,f,size=size,**k)
def cyl(c,r,h,col,f='metal',n=24,**k):
    return geo('cylinder',col,c,f,size=[r,h],segments=n,**k)
def pin(c,r,h,col,f='metal',n=24):
    return cyl(c,r,h,col,f,n,rotate=[90,0,0])
def tube(path,r,col,f='metal',n=12,**k):
    return geo('tube',col,finish=f,size=[r],path=path,segments=n,**k)
def group(pieces,c=(0,0,0),**k):
    return dict(shape='group',pieces=pieces,center=c,**k)
def part(id,name,desc,c,pieces,focus,**k):
    parts.append(dict(id=id,name=name,description=desc,center=c,pieces=pieces,focus=focus,**k))
def lens(yaw,pitch,span,dy=0,dx=0,dz=0):
    return dict(yaw=yaw,pitch=pitch,span=span,offset=[dx,dy,dz])
def rim(c,R,r,col,n=60):
    return geo('torus',col,c,'metal',size=[R,r],segments=n,rotate=[90,0,0])
def frustum(c,r0,r1,h,col,n=16,f='matte'):
    return geo('frustum',col,c,f,size=[r0,r1,h],segments=n)
parts=[];world=[];shots=[]
L=4.5;R=1.78;low=4.3;rise=2.85;high=low+rise;P=32
path=[];N=24
def grade(u):
    a=.20
    if u<a:return .5*u*u/(a*(1-a))
    if u>1-a:return 1-grade(1-u)
    return (u-a*.5)/(1-a)
for i in range(N):
    u=i/N;path.append([-L+2*L*u,low+rise*grade(u),R])
for i in range(N):
    a=i*pi/N;path.append([L+R*sin(a),high,R*cos(a)])
for i in range(N):
    u=i/N;path.append([L-2*L*u,high-rise*grade(u),-R])
for i in range(N):
    a=i*pi/N;path.append([-L-R*sin(a),low,-R*cos(a)])
length=sum(dist(a,b) for a,b in zip(path,path[1:]+path[:1]))
wperiod=P*2*pi*R/length
def route(start):
    c=path[start];d=path[start:]+path[:start]
    return dict(kind='route',period=P,follow=True,path=[[a-b for a,b in zip(q,c)] for q in d])
def body(color):
    o=[box((0,0,0),(2.12,1.62,1.54),color,.29,'enamel'),
       box((0,.177,0),(2.145,.99,1.565),ink,.165,'enamel'),
       box((0,.756,0),(2.16,.18,1.6),snow,.077,'ceramic'),
       box((0,.625,0),(2.175,.079,1.62),color,.038,'enamel'),
       box((0,-.717,0),(2.,.21,1.405),ink,.095,'metal'),
       box((0,-.815,0),(1.68,.103,1.12),blue,.038,'metal'),
       box((0,.87,0),(.93,.112,.66),blue,.04,'metal'),
       box((0,.947,0),(.52,.08,.48),gold,.03,'metal')]
    for side in (1,-1):
        for s in (-1,1):
            o.extend([box((s*.464,.148,side*.79),(.817,.796,.04),glass,.018,'enamel'),
                box((s*.465,.5,side*.816),(.726,.026,.015),accent,0,'ceramic'),
                box((s*.464,.145,side*.815),(.047,.56,.009),blue,0,'enamel',rotate=(0,0,-28)),
                box((s*.113,-.128,side*.84),(.056,.21,.062),gold,.021,'metal'),
                box((s*.83,-.474,side*.766),(.14,.059,.038),light,.018,'lamp')])
        o.extend([box((0,.157,side*.803),(.075,.862,.073),snow,.025,'metal'),
                  box((0,-.343,side*.785),(1.805,.06,.05),light,.022,'ceramic'),
                  box((0,-.523,side*.771),(.023,.29,.022),ink),
                  box((side*1.071,.136,0),(.046,.774,1.13),glass,.02,'enamel'),
                  box((side*1.105,.148,0),(.037,.815,.056),snow,.015,'metal'),
                  box((side*1.042,-.35,0),(.052,.066,1.125),light,.023,'ceramic'),
                  pin((side*.568,-.538,.774),.112,.027,light,'ceramic',20),
                  pin((side*.568,-.538,.799),.068,.029,color,'enamel',20)])
    return o
def grip():
    return [pin((0,-.222,.265),.164,.20,gold,'enamel',36),
       pin((0,-.222,.386),.102,.06,ink),pin((0,-.222,.425),.067,.034,light,'metal',6),
       box((0,-.091,.108),(.242,.43,.118),metal,.041,'metal'),
       box((0,.065,.101),(.34,.13,.142),ink,.045,'metal'),
       pin((0,-.222,.148),.11,.155,ink),
       tube([[0,-.223,.27],[0,-.39,.27],[0,-.6,.27],[0,-.695,.239],[0,-.78,.03],[0,-.955,0]],.082,light,'metal',32),
       cyl((0,-.963,0),.136,.16,ink),cyl((0,-1.05,0),.19,.1,gold),
       tube([[-.06,-.71,.20],[-.19,-.828,.1],[-.315,-1.138,0]],.035,blue),
       tube([[.06,-.71,.20],[.19,-.828,.1],[.315,-1.138,0]],.035,blue)]
start=6
part('cab','朱红车厢','找一找车门中间的白边。缆车爬坡时，钢索是斜的，门边仍然竖直。把它和站里的立柱比一比。',path[start],[group(body(coral),(0,-2.08,0))],lens(17,7,3.68,.43),motion=route(start))
part('pin','吊臂和转轴','黄色转轴能让吊臂相对夹头转动。车厢的重心在转轴下方，重力让它有回到下方的趋势。这里省略了摇晃。',path[start],grip(),lens(-15,8,2.08,-.34),motion=route(start))
other=start+2*N
part('return','湖蓝车厢','这辆车挂在另一侧的钢索上。转到上面看，两辆车沿同一个圈前进，经过斜坡的方向却相反。',path[other],[group(body('#00A6B4'),(0,-2.08,0),rotate=(0,180,0)),group(grip(),rotate=(0,180,0))],lens(166,8,3.75,.5),motion=route(other))
c=path[N//2]
part('rope','环形钢索','从两座站之间看，钢索像两条斜线。再看俯视图，顺着任意一条走，绕过大轮就接到了另一边。',c,[tube(route(N//2)['path'],.053,ink,n=96,closed=True)],lens(19,34,9.8,0,0,-R))

def drive():
    pieces=[cyl((0,0,0),.365,.315,blue),cyl((0,.194,0),.286,.113,gold,'enamel'),
      cyl((0,.262,0),.167,.077,ink,'metal',12),
      cyl((0,.302,0),.103,.031,snow,'metal',6)]
    profile=[[R-.26,-.127],[R-.018,-.127],[R-.007,-.083],[R-.031,-.051],[R-.053,-.02],[R-.053,.019],[R-.031,.051],[R-.007,.083],[R-.018,.127],[R-.26,.127],[R-.26,-.127]]
    pieces.append(geo('lathe',gold,finish='enamel',profile=profile,segments=96))
    pieces.extend([rim((0,.13,0),R-.214,.022,light),rim((0,-.13,0),R-.214,.022,light)])
    spoke=[box((.91,0,0),(1.313,.136,.156),amber,.032,'metal'),
           box((.935,.07,0),(1.285,.036,.105),gold,.015,'metal'),
           cyl((1.614,.143,0),.046,.042,ink,'metal',10),
           cyl((.44,.096,0),.034,.032,ink,'metal',10)]
    pieces.append(group(spoke,repeat=dict(count=10,angle=36,axis=[0,1,0])))
    pieces.append(box((1.11,.105,0),(.54,.044,.148),coral,.021,'enamel'))
    return pieces
for sign,y in ((1,high),(-1,low)):
    part('topWheel' if sign==1 else 'lowWheel','山顶轮' if sign==1 else '湖畔轮','看金色轮缘中间的凹槽。钢索贴着轮槽走过半圈，方向也就掉了个头。轮辐上有一小段红色，记住它就能看出轮子在转。',(sign*L,y,0),drive(),lens(-24,54,5.3),motion=dict(kind='spin',period=wperiod,axis=[0,1,0]))
    h=3.67
    tower=[frustum((0,-1.97,0),.434,.275,2.93,snow,24,'metal'),
      cyl((0,-.25,0),.19,.4,ink),cyl((0,-.435,0),.461,.167,blue),
      cyl((0,-.615,0),.43,.201,ink),cyl((0,-.81,0),.347,.13,gold),
      cyl((0,-3.398,0),.54,.46,blue),cyl((0,-3.61,0),.713,.182,ink),
      cyl((0,-3.133,0),.435,.103,gold)]
    tower.extend([group([cyl((.607,-3.5,0),.043,.084,light,'metal',6)],repeat=dict(count=8,axis=[0,1,0],angle=45)),
       group([box((0,-1.14,.358),(.435,.03,.054),blue)],repeat=dict(count=9,step=[0,-.211,.012]))])
    for s in (-1,1):
        for y0,z0 in [(-1.14,.358),(-2.828,.454)]:tower.append(tube([[.186*s,y0,.16],[.186*s,y0,z0]],.024,metal))
        tower.append(tube([[.186*s,-1.038,.352],[.186*s,-2.845,.455]],.022,metal))
    part('summit' if sign==1 else 'foot','山顶立柱' if sign==1 else '湖畔立柱','站里的立柱固定在地面上，托住大轮的轴。轮子可以转，柱子一直竖直。转到正面，看看它和车门边是否平行。',(sign*L,y,0),tower,lens(-27,13,5.33,.29))
def fir(x,y,z,q):
    p=[cyl((0,.206*q,0),.082*q,.447*q,'#795638','grain',9)]
    for i,(b,r,h) in enumerate(((.22,.46,.75),(.544,.383,.713),(.87,.268,.683))):
        p.append(frustum((0,(b+h/2)*q,0),r*q,.012*q,h*q,['#1F655D','#247F74','#289081'][i],9,'leaf'))
        p.append(frustum((0,(b+.65*h)*q,0),.758*r*q,.009*q,.767*h*q,ice if i==0 else snow,9,'grain'))
    world.append(group(p,(x,y,z)))
def island(x,y,z,rx,rz):
    rings=[[-.32,rx,rz,0,0,0],[.01,rx,rz,0,0,0],[.1+y*.31,rx*.942,rz*.94,.02,0,2],[y*.77,rx*.85,rz*.914,-.04,0,1],[y-.07,rx*.831,rz*.84,0,0,0]]
    world.append(geo('loft','#7AA3AA',(x,0,z),'grain',rings=rings,segments=15))
    rings=[[y-.225,.836*rx,.88*rz,0,0,0],[y-.135,.859*rx,.889*rz,0,0,0],[y-.044,.844*rx,.872*rz,0,0,0],[y,.8*rx,.814*rz,0,0,0]]
    world.append(geo('loft',snow,(x,0,z),'grain',rings=rings,segments=22))
for sign,y in [(-1,low),(1,high)]:
    x=sign*L;base=y-3.694
    island(x,base,0,3.66,3.91)
    for i,j,q in [(1.95,-2.24,1.15),(1.32,-2.5,.82),(2.668,-.55,.757),(2.47,1.25,.746),(-1.87,-2.2,.53),(-1.58,2.178,.552),(1.5,2.122,.44)]:
        # Trees growing close to the running gear stay far below floor level.
        if .8<math.hypot(i,j)<2.65:q=min(q,.4)
        if math.hypot(i,j)<2.88 and q>.4:q=.43
        fir(x+i*sign,base,j,q)
    for a in [112,134,157,39,12,-18,-46,-69]:
        dx=math.cos(math.radians(a))*2.812;dz=math.sin(math.radians(a))*2.865
        world.append(geo('ellipsoid',ice,(x+dx,base+.028,dz),'grain',size=[.22,.133,.17],segments=9))
    for a in (3.72,3.875):
        world.append(rim((x,.017,0),a,.017,'#B2F7F2',80))
# Two off-axis groves as depth references, low enough to leave the back view clear.
for x,z,h in ((-2.3,-7.7,.67),(5.75,-8.2,.96),(-9.24,-3.61,.62),(9.77,-2.79,.84)):
    island(x,h,z,1.78,1.375)
    for j,k,q in ((-.66,.02,1.04),(.36,-.36,1.72),(.735,.24,.78),(-.324,.556,.62)):
        fir(x+j,h,z+k,q)
def shot(title,part,yaw,pitch,span,move,hold,dy=0,dx=0,dz=0):
    opts=lens(yaw,pitch,span,dy,dx,dz)
    shots.append(dict(label=title,part=part,move=move,hold=hold,**opts))
# Red car reaches the high terminal near 7.6 s, goes around it by 13.5 s.
shot('跟上红车，找一找门中间的白边。','cab',14,8,4.65,1.8,1.5,.82)
shot('钢索向上斜。重力把车厢往下拉，吊臂能绕黄轴转。','pin',10,5,2.62,1.3,2.2,-.405)
shot('看大轮的边缘，钢索正贴着凹槽走。','topWheel',-32,26,6.35,1.85,1.12,-1.19)
shot('从上面看，绕过半圈，红车就驶向另一边。','topWheel',-77,70,6.63,1.8,2.56,-.38)
shot('下坡了！再看白边，它也跟着钢索斜了吗？','cab',-167,7,4.65,2.9,4.15,.73)
shot('湖边也有一个大轮。看红车怎样转回来。','lowWheel',-224,45,7.47,2.5,2.95,-1.28)
shots.append(dict(label='暂停后点「从此处探索」，转一转，再点车厢看一看。',yaw=-349,pitch=17,move=4.1,hold=1.27))
work=dict(id='fir-lift',title='雪松湖的空中缆车',grade='小学科学',unit='模型格',
task='点「随镜头看」，跟红车去山顶。上坡时车门会歪吗？到山顶找找钢索在哪里掉头。想自己看看，暂停后点「从此处探索」，再点车厢或部件图鉴，选「凑近看」。',
note='教学示意，比例有夸张。车厢按平稳悬挂时的姿态展示，忽略摆动。钢索沿预设曲线运行，省略张紧、驱动和过渡托轮。导览每次从同一车位出发。',
view=dict(yaw=18,pitch=17),stage=dict(surface='water',height=0,play=False,tourStart=0,light=[-.62,1,.81],
palette=dict(sky='#8BCBEA',horizon='#F5FAF1',floor='#3BAEB5',sun='#FBE2BA',fill='#DAEEFF',accent='#F5B738',glow=.32),
scenery=world,tour=shots),parts=parts)
def clean(x):
    if isinstance(x,float):return round(x,7)
    if isinstance(x,(tuple,list)):return [clean(i) for i in x]
    if isinstance(x,dict):return {k:clean(v) for k,v in x.items()}
    return x
(root/'work.json').write_text(json.dumps(clean(work),ensure_ascii=False,indent=1),encoding='utf-8')
print('loop',length,'wheel seconds',wperiod,'tour seconds',sum(s['move']+s['hold'] for s in shots))
