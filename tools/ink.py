"""Measure real letters. ink.py out.png [-r DEG] [-i] file x,y,w,h base left scale ...
Each letter: a cut of the picture; base = baseline (pixels, in the cut after turning), left = the pixel under x=0,
scale = our units to a pixel. Draws it large on a grid of our units, with the centre line of the ink, and prints that
centre line: every branch as points with the ink's width there. -r turns the page first (90 = anticlockwise)."""
import sys, numpy as np
from PIL import Image, ImageDraw
from skimage.morphology import skeletonize, remove_small_objects
from skimage.filters import threshold_otsu, threshold_sauvola, gaussian
from scipy.ndimage import distance_transform_edt
a=sys.argv[2:]; rot=0; inv=False; loc=False; quiet=False
while a[0].startswith('-') and a[0] in('-r','-i','-l','-q'):
    f=a.pop(0)
    if f=='-r': rot=int(a.pop(0))
    elif f=='-i': inv=True
    elif f=='-q': quiet=True
    else: loc=True
cells=[]
Z=700/1000
for k in range(0,len(a),5):
    f,box,base,left,sc=a[k:k+5]; base,left,sc=float(base),float(left),float(sc)
    im=Image.open(f).convert('L')
    if rot: im=im.rotate(rot,expand=True)
    x,y,w,h=map(int,box.split(',')); g=np.asarray(im.crop((x,y,x+w,y+h))).astype(float)
    m=max(1,int(np.ceil(8/sc*0+ 600/max(w,h))))           # enlarge so the ink is many pixels wide
    big=np.asarray(Image.fromarray(g.astype('uint8')).resize((w*m,h*m),Image.LANCZOS)).astype(float)
    s=gaussian(big,m*0.6)
    t=threshold_sauvola(s,window_size=2*(min(w,h)*m//3)+1,k=.15) if loc else threshold_otsu(s)
    ink=(s>t) if inv else (s<t)
    ink=remove_small_objects(ink,max_size=(3*m)**2)
    d=distance_transform_edt(ink); sk=skeletonize(ink)
    U=lambda px,py:((px/m-left)*sc,(py/m-base)*sc)
    P=set(zip(*np.nonzero(sk)))
    nb=lambda p:[(p[0]+i,p[1]+j) for i in(-1,0,1) for j in(-1,0,1) if (i or j) and (p[0]+i,p[1]+j) in P]
    nodes={p for p in P if len(nb(p))!=2}; seen=set(); br=[]
    for n in nodes:
        for q in nb(n):
            if (n,q) in seen: continue
            path=[n,q]; seen.add((n,q)); 
            while path[-1] not in nodes:
                nx=[r for r in nb(path[-1]) if r!=path[-2] and r not in path[-4:]]
                if not nx: break
                path.append(nx[0])
            seen.add((path[-1],path[-2]))
            if len(path)>m*2.5: br.append(path)
    rest=P-{p for b in br for p in b}
    if not br and rest:                                        # a plain ring
        p=next(iter(rest)); path=[p]
        while True:
            nx=[r for r in nb(path[-1]) if r not in path]
            if not nx: break
            path.append(nx[0])
        br=[path]
    sz=700; zoom=sz/max(w,h); C=Image.fromarray(g.astype('uint8')).convert('RGB').resize((round(w*zoom),round(h*zoom)),Image.LANCZOS); D=ImageDraw.Draw(C)
    X=lambda ux:(ux/sc+left)*zoom; Y=lambda uy:(uy/sc+base)*zoom
    for u in range(-1500,1600,100):
        c='#ff0000' if u==0 else '#00a0b0' 
        if 0<=X(u)<C.width: D.line([(X(u),0),(X(u),C.height)],fill=c); D.text((X(u)+2,2),str(u),fill='#c000c0')
        if 0<=Y(u)<C.height: D.line([(0,Y(u)),(C.width,Y(u))],fill=c); D.text((2,Y(u)+1),str(u),fill='#c000c0')
    print(f'## {f} {box}  widest {2*d.max()/m*sc:.0f}')
    for i,b in enumerate(sorted(br,key=len,reverse=True)):
        L=len(b); idx=[round(j*(L-1)/n) for n in[max(2,min(9,L//(m*3)))] for j in range(n+1)]
        if not quiet: print(f' {i}:',' '.join('%d,%d(%d)'%(*U(b[j][1],b[j][0]),2*d[b[j]]/m*sc) for j in idx))
        D.line([(p[1]/m*zoom,p[0]/m*zoom) for p in b],fill='#ff6000',width=2); q=b[L//2]; D.text((q[1]/m*zoom+4,q[0]/m*zoom),str(i),fill='#0000ff')
    cells.append(C)
n=min(5,len(cells)); rows=[cells[i:i+n] for i in range(0,len(cells),n)]
S=Image.new('RGB',(n*910,sum(max(c.height for c in r)+10 for r in rows)),'black'); y=0
for r in rows:
    for i,c in enumerate(r): S.paste(c,(i*910,y))
    y+=max(c.height for c in r)+10
S.save(sys.argv[1])
