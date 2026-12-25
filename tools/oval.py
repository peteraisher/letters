"""Two halves of an oval, both starting where a nib held at `tilt` runs thinnest: oval(cx,cy,rx,ry,tilt)."""
import math
def oval(cx,cy,rx,ry,tilt=0,a='left',b='right',ea='',eb=''):
    p0=-math.pi/2-math.atan(math.tan(math.radians(tilt))*rx/ry); k=.5523
    P=lambda p:(cx+rx*math.cos(p),cy+ry*math.sin(p)); T=lambda p:(-rx*math.sin(p),ry*math.cos(p))
    def half(way):
        s='M%.0f %.0f'%P(p0); p=p0
        for _ in range(2):
            q=p+way*math.pi/2; (x,y),(u,v),(X,Y),(U,V)=P(p),T(p),P(q),T(q)
            s+=' C%.0f %.0f %.0f %.0f %.0f %.0f'%(x+way*k*u,y+way*k*v,X-way*k*U,Y-way*k*V,X,Y); p=q
        return s
    return f'{a}: {half(-1)}{ea}\n{b}: {half(1)}{eb}'
