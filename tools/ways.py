"""ways.py out.png "s long 1457" …   the photograph under each form, with the path of every stroke and its number in the order; a dot marks where the pen sets down"""
import sys, re, yaml, math
from PIL import Image, ImageDraw, ImageFont
def walk(d):
    """points along a path of M, L and C: handwriting uses no others"""
    out,pen=[],None
    for c,a in re.findall(r'([A-Za-z])([^A-Za-z]*)',d):
        v=[float(x) for x in re.findall(r'-?\d*\.?\d+',a)]; p=[complex(*v[i:i+2]) for i in range(0,len(v),2)]
        if c=='M': pen=p[0]; out.append(pen); p=p[1:]; c='L'
        if c=='L':
            for q in p: out+=[pen+(q-pen)*t/20 for t in range(1,21)]; pen=q
        elif c=='C':
            for i in range(0,len(p),3):
                a,b,e=p[i:i+3]; out+=[pen*(1-t)**3+3*a*t*(1-t)**2+3*b*t*t*(1-t)+e*t**3 for t in [j/20 for j in range(1,21)]]; pen=e
        else: sys.exit(f'{c} in a path')
    return out
C=['#e0203a','#2060ff','#109060','#c07000','#8020c0','#008090','#604020']; N=480
photos=yaml.safe_load(open('letters/photos/photos.yaml')); names=sys.argv[2:]; W=4
S=Image.new('RGB',(W*N,math.ceil(len(names)/W)*N),'white'); F=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',20)
for n,name in enumerate(names):
    f,line,year=name.split(); L=yaml.safe_load(open(f'letters/{f}.yaml'))
    s=next(s for l in L['lines'] if l['id']==line for s in l['stages'] if s['year']==int(year)); see=s.get('seen')
    P={k:walk(v['d']) for k,v in s['strokes'].items()}
    z=sum(P.values(),[]); x0,x1,y0,y1=min(v.real for v in z)-90,max(v.real for v in z)+90,min(v.imag for v in z)-90,max(v.imag for v in z)+90
    size=max(x1-x0,y1-y0); k=N/size; im=Image.new('RGB',(N,N),'white')
    if see:
        ph=Image.open('letters/photos/'+photos[see['photo']]['file']).convert('RGB'); u=see['scale']; ax,ay=see['at']
        im=ph.crop((round(ax+x0/u),round(ay+y0/u),round(ax+(x0+size)/u),round(ay+(y0+size)/u))).resize((N,N),3)
    D=ImageDraw.Draw(im); at=lambda z:((z.real-x0)*k,(z.imag-y0)*k)
    order=s.get('hand',{}).get('order') or list(P)
    for i,e in enumerate(order):
        q=P[re.sub(r"^-|/\d$","",e)]; q=q[::-1] if e[0]=='-' else q; c=C[i%7]
        D.line([at(z) for z in q],fill=c,width=3); X,Y=at(q[0]); D.ellipse((X-7,Y-7,X+7,Y+7),fill=c); D.text((X+9,Y-20),str(i+1),fill=c,font=F)
        a,b_=at(q[-6]),at(q[-1]); g=math.atan2(b_[1]-a[1],b_[0]-a[0]); D.polygon([b_]+[(b_[0]-14*math.cos(g+d),b_[1]-14*math.sin(g+d)) for d in(.45,-.45)],fill=c)
    p=s['pen']; D.text((4,4),f"{name}  nib {p.get('angle',0)}°",fill='#d0f',font=F); S.paste(im,(n%W*N,n//W*N))
S.save(sys.argv[1])
