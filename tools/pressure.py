"""Follow a stroke of a printed letter and give its centre line and pressure, for a round pen (thin: 1).
pressure.py "a small 1784" width "x,y x,y x,y …" [knots] [swells] [at=0.6,…] [keep=n,m]
The original comes from letters/seen.yaml. The guide is a rough path in letter units, inside the ink. The stroke is laid midway between
the two edges of the ink. Stretches that run inside another stroke have no edges of their own: keep=n,m leaves the first n and
last m guide points alone there (their width is that of the nearest free place). at= cuts it into strands that share their points and widths."""
import sys, numpy as np, yaml
from PIL import Image
from scipy.interpolate import splprep, splev
from scipy.ndimage import map_coordinates, gaussian_filter1d
name,W,guide=sys.argv[1],float(sys.argv[2]),np.array([[float(v) for v in p.split(',')] for p in sys.argv[3].split()])
opt=dict(a.split('=') for a in sys.argv[4:] if '=' in a); num=[int(a) for a in sys.argv[4:] if '=' not in a]
knots,swells=(num+[5,13][len(num):])[:2]; k0,k1=map(int,opt.get('keep','0,0').split(','))
v=yaml.safe_load(open('letters/seen.yaml'))[name]; im=np.asarray(Image.open(v['file']).convert('L')).astype(float)
ink=lambda x,y:map_coordinates(im,[np.asarray(y)/v['scale']+v['at'][1]-.5,np.asarray(x)/v['scale']+v['at'][0]-.5],order=1,mode='nearest')<128
N=241
def even(p,n=N):
    s=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; t=np.linspace(0,s[-1],n); return np.c_[np.interp(t,s,p[:,0]),np.interp(t,s,p[:,1])]
tck,u=splprep(guide.T,s=0,k=min(3,len(guide)-1)); p=np.array(splev(np.linspace(0,1,2000),tck)).T
ends=[p[int(u[k0]*1999)],p[int(u[len(u)-1-k1]*1999)]]; p=even(p); r=np.arange(0,W*.75,.5); w=np.full(N,np.nan)
for it in range(60):
    i0=np.argmin(np.hypot(*(p-ends[0]).T)) if k0 else 0; i1=np.argmin(np.hypot(*(p-ends[1]).T)) if k1 else N-1
    t=np.gradient(gaussian_filter1d(p,3,axis=0,mode='nearest'),axis=0); t/=np.hypot(*t.T)[:,None]; n=np.c_[-t[:,1],t[:,0]]
    L=[]
    for sg in (1,-1):
        g=ink(p[:,:1]+sg*n[:,:1]*r,p[:,1:]+sg*n[:,1:]*r); L.append(np.where(g.all(1),np.nan,r[np.argmin(g,axis=1)]))
    m=(L[0]-L[1])/2; w=L[0]+L[1]; free=np.zeros(N,bool); free[i0:i1+1]=True; ok=free&~np.isnan(w)&(w>1)
    if ok.sum()<9: sys.exit('the guide leaves the ink')
    m=np.where(free,np.interp(range(N),np.flatnonzero(ok),m[ok]),0); w=np.interp(range(N),np.flatnonzero(ok),w[ok])
    p=even(p+n*gaussian_filter1d(m,2,mode='nearest')[:,None]*.6)
w=gaussian_filter1d(w,2,mode='nearest')
def bez(q,n):                       # least squares: smooth cubic pieces through n+1 even knots
    ks=np.linspace(0,len(q)-1,n+1).round().astype(int); tg=np.gradient(gaussian_filter1d(q,2,axis=0,mode='nearest'),axis=0); tg/=np.hypot(*tg.T)[:,None]
    d='M%.1f %.1f'%tuple(q[0]); worst=0
    for a,b in zip(ks,ks[1:]):
        s=q[a:b+1]; P,Q=s[0],s[-1]; u=np.linspace(0,1,len(s)); B=[(1-u)**3,3*u*(1-u)**2,3*u*u*(1-u),u**3]
        for _ in range(30):
            B=[(1-u)**3,3*u*(1-u)**2,3*u*u*(1-u),u**3]; A=np.r_[np.c_[B[1]*tg[a,0],-B[2]*tg[b,0]],np.c_[B[1]*tg[a,1],-B[2]*tg[b,1]]]
            rhs=(s-np.outer(B[0]+B[1],P)-np.outer(B[2]+B[3],Q)).T.ravel(); l=np.clip(np.linalg.lstsq(A,rhs,rcond=None)[0],1,None)
            C=[P,P+l[0]*tg[a],Q-l[1]*tg[b],Q]; z=np.linspace(0,1,400); Z=[(1-z)**3,3*z*(1-z)**2,3*z*z*(1-z),z**3]; c=sum(np.outer(f,g) for f,g in zip(Z,C))
            D=np.hypot(s[:,None,0]-c[None,:,0],s[:,None,1]-c[None,:,1]); u=np.maximum.accumulate(z[D.argmin(1)]); u[0],u[-1]=0,1
        worst=max(worst,D.min(1).max()); d+=' C%.1f %.1f %.1f %.1f %.1f %.1f'%(*C[1],*C[2],*Q)
    return d,worst
cuts=[0,*[round(float(a)*(N-1)) for a in opt.get('at','').split(',') if a],N-1]
for a,b in zip(cuts,cuts[1:]):
    f=(b-a)/(N-1); kn=max(1,round(knots*f)); sw=max(3,round(swells*f)); d,e=bez(p[a:b+1],kn)
    print(f"d: {d}, swell: [{', '.join('%.2f'%x for x in np.interp(np.linspace(a,b,sw),range(N),w)/W)}]   # off by {e:.1f}")
