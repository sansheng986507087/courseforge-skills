"""Project the bridge, supports, cup and end view from centimetre coordinates."""
from pathlib import Path
S=Path(__file__).parent
def point(x,y,z):
    return f"{279+14*x-8.1*y:g},{118+7.4*y-9.1*z:g}"
def polygon(coords,fill,line="#325e59",width=1.8):
    return f'<polygon points="{" ".join(point(*c) for c in coords)}" fill="{fill}" stroke="{line}" stroke-width="{width}" stroke-linejoin="round"/>'
def line(coords,color="#365b56",width=1.6,dash=""):
    return f'<polyline points="{" ".join(point(*c) for c in coords)}" fill="none" stroke="{color}" stroke-width="{width}" stroke-dasharray="{dash or "none"}" stroke-linejoin="round" stroke-linecap="round"/>'
def path(d,color="#305d57",width=2,fill="none"):
    return f'<path d="{d}" fill="{fill}" stroke="{color}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"/>'
def label(x,y,t,size=22,weight=600,color="#204f48",anchor="start"):
    return f'<text x="{x}" y="{y}" text-anchor="{anchor}" fill="{color}" font-size="{size}" font-weight="{weight}">{t}</text>'
def book(l,r,bottom,top,depth,cover,shade):
    back,front=-depth,depth
    gap=.22
    side=r
    body=polygon([(l,back,bottom),(r,back,bottom),(r,front,bottom),(l,front,bottom)],shade)
    body+=polygon([(side,back,bottom),(side,back,top),(side,front,top),(side,front,bottom)],shade)
    body+=polygon([(l,front,bottom),(r,front,bottom),(r,front,top),(l,front,top)],cover)
    body+=polygon([(l+.35,front,bottom+gap),(r-.35,front,bottom+gap),(r-.35,front,top-gap),(l+.35,front,top-gap)],"#fff9e7","#446960",1)
    for delta in [.58,.98]:
        body+=line([(l+.7,front,bottom+delta),(r-.72,front,bottom+delta)],"#c5c3a9",.9)
    body+=polygon([(l,back,top),(r,back,top),(r,front,top),(l,front,top)],cover)
    return body
def scene(folded):
    base='<g font-family="Microsoft YaHei, Noto Sans SC, sans-serif">'
    base+='<rect width="558" height="288" rx="16" fill="#f2f6ee"/>'
    base+='<rect width="558" height="288" rx="16" fill="url(#grid)"/>'
    base+=label(20,35,("乙  折边桥" if folded else "甲  平纸桥"),25,700)
    for sign in [-1,1]:
        l,r=(-16.4,-7) if sign<0 else (7,16.4)
        base+=polygon([(l+.2,-5.35,-5.3),(r+.6,-5.35,-5.3),(r+.6,5.6,-5.3),(l+.2,5.6,-5.3)],"#cedbcc","none",0)
        base+=book(l-.12,r+.12,-5.1,-3.4,5.35,"#67928a","#3f756d")
        base+=book(l+.12,r-.12,-3.4,-1.7,5.20,"#e6956b","#b46545")
        base+=book(l,r,-1.7,0,5.25,"#a8cec1","#6a9f92")
    depth=3 if folded else 5
    if folded:
        base+=polygon([(-10,-3,0),(10,-3,0),(10,-3,2),(-10,-3,2)],"#f6d49c","#805734",2)
        base+=line([(-10,-3,2),(10,-3,2)],"#c7632c",3)
    base+=polygon([(-10,-depth,0),(10,-depth,0),(10,depth,0),(-10,depth,0)],"#fff8e4","#765534",2)
    base+=line([(-10,depth,0),(10,depth,0)],"#ae7139",3)
    for x in [-7,7]:
        base+=line([(x,-depth,0),(x,depth,0)],"#ba9b74",1.6,"6 5")
    base+='<ellipse cx="279" cy="118" rx="15" ry="5.5" fill="#f9d0a8" stroke="#b04e1e" stroke-width="1.5"/><ellipse cx="279" cy="118" rx="5" ry="2.2" fill="#b04e1e"/>'
    if folded:
        base+=polygon([(-10,3,0),(10,3,0),(10,3,2),(-10,3,2)],"#ffdfa1","#79532c",2)
        base+=line([(-10,3,2),(10,3,2)],"#c7632c",3)
        base+=line([(-10,3,.18),(10,3,.18)],"#b88242",1.5,"5 4")
    base+='<path d="M279 84V107" stroke="#b64f22" stroke-dasharray="5 4" stroke-width="2.4"/>'
    base+=path("M274 103l5 6 5-6","#b64f22",2.6)
    base+=path("M246 29L256 75Q279 87 302 75L312 29Z","#345d55",2.1,"#fffef6")
    base+=path("M248 39Q279 54 310 39L306 56Q279 70 252 56Z","#618079",1.2,"#87b5a7")
    base+='<ellipse cx="279" cy="29" rx="34" ry="10" fill="#ffffff" stroke="#345d55" stroke-width="2.2"/><ellipse cx="279" cy="29" rx="30" ry="7" fill="#e6eee9"/>'
    base+=path("M323 47H340L354 34H374","#58776e",1.8)
    base+=label(383,41,"对准正中",21,500)
    base+=path("M139 209v16m196-16v16M139 217h196M148 212l-9 5 9 5m178-10 9 5-9 5","#37645a",1.8)
    base+='<rect x="188" y="203" width="98" height="27" fill="#f2f6ee"/>'
    base+=label(237,224,"14 厘米",21,650,"#27554f","middle")
    base+=path("M22 242H536","#b6cabb",1.2)
    base+=label(28,273,"从短边看",20,500)
    if folded:
        base+=path("M165 253v20h77v-20","#b85c2b",4.8)
        base+=label(275,273,"两侧各向上折 2 厘米",20,650)
    else:
        base+=path("M143 266H267","#b85c2b",4.8)
        base+=label(295,273,"保持平整，不折边",20,650)
    return base+'</g>'
pattern='<defs><pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#d4e0d4"/></pattern></defs>'
def render(folder):
    for i in range(2):
        svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 558 288" width="558" height="288">{pattern.replace("grid","grid"+str(i))}{scene(i).replace("#grid","#grid"+str(i))}</svg>'
        (folder/("folded.svg" if i else "flat.svg")).write_text(svg,encoding='utf-8')
if __name__=='__main__':render(S/'assets')
