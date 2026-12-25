"""draft.py x [measure|over]: specimens/drafts/x.txt -> letters/x.yaml, or a sheet of its specimens on our grid (specimens/v1.png) with centre lines.
  A draft starts a letter. Once fitted, the letter file is the truth: a second run is refused unless told `over`.
  letter F / strand stem crimson story / line small from=capital until=.. size=..
  @preset [year=N] | name | note | x y scale [photo=..]      strokes:  key: M.. L.. ; {yaml options}     hand: a b -c / pace     pen: {...}     more: {...}"""
import sys,os,re,json,subprocess
from PIL import Image
S='/System/Library/Fonts/Supplemental/'
R='circa: true'
P={
 'egypt':(-2000,R,'Egypt',[32.6,25.7],'papyrus','{ width: 30 }',6,'{ round: true }',None,None),
 'sinai':(-1850,R,'Serabit el-Khadim, Sinai',[33.46,29.04],'sandstone','{ width: 60 }',10,'{ round: true }',None,None),
 'mesha':(-840,R,'Stele of Mesha, Moab',[35.78,31.5],'basalt','{ width: 90 }',8,'{ round: true }','mesha',None),
 'marsiliana':(-650,R,'Marsiliana, Etruria',[11.35,42.53],'ivory','{ width: 54 }',6,'{ round: true }','marsiliana',None),
 'formello':(-620,R,'Formello, near Veii',[12.4,42.08],'pottery','{ width: 74 }',6,'{ round: true }','formello',None),
 'trajan':(113,'','Trajan’s Column, Rome',[12.48,41.89],'marble','{ width: 64 }',1,'{ cut: 0 }','trajan','{ slab: 4, bracket: 70 }'),
 'jensoncap':(1471,'','Venice',[12.33,45.44],'paper','{ width: 80, thin: 0.5, angle: 18 }',4,'{ round: true }','venice',None),
 'didotcap':(1784,'','Didot, Paris',[2.35,48.86],'smooth','{ width: 128 }',None,'{ cut: 0 }','didot','{ slab: 13, bracket: 150 }'),
 'caslon':(1816,'','Caslon, London',[-0.12,51.51],'poster','{ width: 146 }',None,'{ cut: 0 }','caslon',None),
 'akzcap':(1898,'','Akzidenz, Berlin',[13.40,52.52],'handbill','{ width: 78 }',None,'{ cut: 0 }','!specimens/ag48.jpg',None),
 'futuracap':(1927,'','Futura, Frankfurt',[8.68,50.11],'modern','{ width: 106 }',None,'{ cut: 0 }','!F',None),
 'plaster':(79,'','Pompeii',[14.49,40.75],'marble','{ width: 44 }',5,None,'wax',None),
 'ink':(103,'','Oxyrhynchus, Egypt',[30.66,28.53],'papyrus','{ width: 62, thin: 0.72, angle: 40 }',6,None,'ink',None),
 'hermopolis':(350,R,'Hermopolis, Egypt',[30.8,27.78],'papyrus','{ width: 40, thin: 0.55, angle: 35 }',6,None,'hermopolis',None),
 'hilary':(510,R,'Cagliari, Sardinia',[9.12,39.22],'vellum','{ width: 104, thin: 0.36, angle: 12 }',5,None,'hilary',None),
 'corbie':(777,R,'Corbie, Francia',[2.51,49.91],'vellum','{ width: 106, thin: 0.26, angle: 30 }',5,None,'corbie',None),
 'jenson':(1471,'','Venice',[12.33,45.44],'paper','{ width: 92, thin: 0.42, angle: 22 }',4,'{ round: true }','venice',None),
 'didot':(1784,'','Didot, Paris',[2.35,48.86],'smooth','{ width: 98 }',None,'{ cut: 0 }','!D','{ slab: 12, bracket: 90 }'),
 'akz':(1898,'','Akzidenz, Berlin',[13.40,52.52],'handbill','{ width: 72 }',None,'{ cut: 0 }','!specimens/ag48.jpg',None),
 'futura':(1927,'','Futura, Frankfurt',[8.68,50.11],'modern','{ width: 104 }',None,'{ cut: 0 }','!F',None),
 'amiatinus':(700,R,'Wearmouth–Jarrow, Northumbria',[-1.47,54.98],'vellum','{ width: 114, thin: 0.2, angle: 12 }',4,None,'amiatinus',None),
 'beowulf':(1000,R,'England',[-1.5,52.2],'vellum','{ width: 84, thin: 0.3, angle: 30 }',4,None,'beowulf',None),
 'yogh':(1400,R,'England',[-1.1,52.6],'vellum','{ width: 90, thin: 0.35, angle: 40 }',4,None,'yogh',None),
 'hengwrt':(1400,R,'London',[-0.12,51.51],'vellum','{ width: 100 }',2,'{ cut: 0 }','hengwrt',None),
 'caxton':(1477,'','Caxton, Westminster',[-0.13,51.5],'paper','{ width: 110, thin: 0.2, angle: 40 }',5,'{ cut: 40 }','caxton',None),
 'herbal':(1250,R,'Italy?',[9.19,45.46],'vellum','{ width: 128, thin: 0.1, angle: 40 }',5,None,'herbal',None),
 'malmesbury':(1457,'','Herne, near Brussels',[4.02,50.72],'vellum','{ width: 128, thin: 0.1, angle: 40 }',3,None,'malmesbury',None),
}
TOOL={'plaster':'Iron stylus','ink':'Reed pen','hermopolis':'Reed pen','hilary':'Broad pen','corbie':'Quill','amiatinus':'Broad pen','herbal':'Broad quill','malmesbury':'Broad quill','beowulf':'Quill','yogh':'Quill'}
NAME={'trajan':'Roman capital','jensoncap':'Humanist capital','didotcap':'Modern face','didot':'Modern face','caslon':'First sans serif','akzcap':'Grotesque','akz':'Grotesque','futuracap':'Geometric','futura':'Geometric','plaster':'Scratched in plaster','ink':'Roman handwriting','hermopolis':'Later Roman cursive','hilary':'Half-uncial','corbie':'Carolingian','jenson':'Humanist small letter','amiatinus':'Uncial','herbal':'Early Gothic','malmesbury':'Blackletter','beowulf':'Old English script','yogh':'Middle English script','hengwrt':'Chaucer’s W','caxton':'First English print'}
def glyph(kind,ch):
    f={'F':'Futura','D':'Didot'}[kind]; out=f'specimens/faces/{f.lower()}_{"cap" if ch.isupper() else "low"}_{ch.lower()}.png' if ch.isalpha() and ch.isascii() else f'specimens/faces/{f.lower()}_u{ord(ch):x}.png'
    if not os.path.exists(out): subprocess.run([sys.executable,'tools/font.py',out,f'{S}{f}.ttc:0',ch],check=True,capture_output=True)
    im=Image.open(out).convert('L'); bb=im.point(lambda v:255*(v<128)).getbbox()
    return out,im.size,(bb[0]+bb[2])/2,1.326 if kind=='F' else 1.4
L=sys.argv[1]; mode=sys.argv[2:]; src=open(f'specimens/drafts/{L}.txt').read().split('\n')
photos=open('letters/photos/photos.yaml').read()
size=lambda p:json.loads(re.search(rf'^{p}:\n(?:  .*\n)*?  size: (\[.*?\])',photos,re.M)[1])
out=[];seen={};sheet=[];line='';st=None
def flush():
    global st
    if st: out.extend(st['head']); st['hand'] and out.append(st['hand']); out.append('')
    st=None
letter=''
strands=[]
for raw in src:
    t=raw.strip()
    if not t or t.startswith('#'): continue
    if t.startswith('letter '): letter=t[7:]; out+= [f'letter: {letter}','']; continue
    if t.startswith('title '): out+=['# '+t[6:]]; continue
    if t.startswith('strand '):
        _,k,ink,story=t.split(' ',3)
        if not strands: out.append('strands:')
        assert k not in ('hand','pen','ends','serif','soft','line'), f'a strand cannot be called {k}'
        strands.append(k); out.append(f'  {k}: {{ ink: {ink}, story: "{story}" }}'); continue
    if t.startswith('line '):
        flush(); _,line,*o=t.split()
        if 'lines:' not in out: out+=['','lines:']
        out.append(f'  - id: {line}')
        for x in o: k,v=x.split('=',1); out.append(f'    {k}: {v}')
        out.append('    stages:'); continue
    if t.startswith('@'):
        flush(); a=[x.strip() for x in t.split('|')]+['','','']
        pre,*o=a[0][1:].split(); o=dict((x+'=').split('=')[:2] for x in o); y,circa,place,at,ground,pen,soft,ends,photo,serif=P[pre]
        if y in(50,61): circa=R
        photo=o.get('photo',photo); y=int(o.get('year',y)); name=a[1] or NAME.get(pre,'?'); note=a[2]; pos=a[3].split()
        if photo in('!F','!D'):
            f,sz,cx,k=glyph(photo[1],letter if pre.endswith('cap') else o.get('glyph',letter.lower())); seen[f'{L} {line} {y}']=dict(file=f,size=list(sz),at=[round(cx),910],scale=k); where=(f,round(cx),910,k); sv=None
        elif pos:
            if pos[0]=='auto':
                im=Image.open(pos[1][1:]).convert('L'); W=im.size[0]//2; side=next((p for p in pos if p in('L','R')),''); im=im.crop((W*(side=='R'),0,W*(1+(side!='L')),im.size[1])); bb=im.point(lambda v:255*(v<128)).getbbox(); bb=(bb[0]+W*(side=='R'),bb[1],bb[2]+W*(side=='R'),bb[3]); pos=[p for p in pos if p not in('L','R')]; H=float(pos[2]) if len(pos)>2 else 700
                k=min(H/(bb[3]-bb[1]),860/(bb[2]-bb[0])); pos=[round((bb[0]+bb[2])/2),bb[3],round(k,2),pos[1]]
            X,Y,k=map(float,pos[:3]); ph=pos[3] if len(pos)>3 else photo
            if ph.startswith('!'): f=ph[1:]; seen[f'{L} {line} {y}']=dict(file=f,size=list(Image.open(f).size),at=[X,Y],scale=k); where=(f,X,Y,k); sv=None
            else: where=(f'letters/photos/{ph}.jpg',X,Y,k); sv=f'        seen: {{ photo: {ph}, at: [{X:g}, {Y:g}], scale: {k:g}{", eye: true" if "eye" in o else ""} }}'
        else: where=None; sv=None
        if where: sheet.append((f'{line} {y}',where))
        h=[f'      - year: {y}']+(['        '+circa] if circa and 'exact' not in o else [])+[f'        name: {name}',f'        place: {place}',f'        at: {json.dumps(at)}',f'        ground: {ground}']
        if note: h.append(f'        note: {note}')
        h.append(f'        pen: {pen}'); st=dict(head=h,hand=None,tool=TOOL.get(pre))
        if soft: h.append(f'        soft: {soft}')
        if ends: h.append(f'        ends: {ends}')
        if serif: h.append(f'        serif: {serif}')
        if sv: h.append(sv)
        h.append('        strokes:'); continue
    k,v=t.split(':',1); v=v.strip(); h=st['head']; i=h.index('        strokes:')
    if k=='hand':
        a=v.split('/'); st['hand']=f"        hand: {{ tool: {a[2].strip() if len(a)>2 else st['tool']}, order: [{', '.join(a[0].split())}]{', pace: '+a[1].strip() if len(a)>1 and a[1].strip() else ''} }}"
    elif k in('pen','ends','serif','soft','note','name','place','at','ground','link'):
        j=next((n for n,x in enumerate(h) if x.startswith(f'        {k}: ')),None)
        if j is None: h.insert(i,f'        {k}: {v}')
        elif v=='none': h.pop(j)
        else: h[j]=f'        {k}: {v}'
    else:
        d,_,o=v.partition(';'); h.append(f"          {k}: {{ d: {d.strip()}{', '+o.strip().strip('{}').strip() if o.strip() else ''} }}")
flush()
if 'measure' in mode:
    only=[m for m in mode if m!='measure']; a=[]
    for lab,(f,X,Y,k) in sheet:
        if only and not any(m in lab for m in only): continue
        w,h,dx,dy=960/k,1250/k,480/k,900/k; W,H=Image.open(f).size
        x0,y0=max(0,X-dx),max(0,Y-dy); x1,y1=min(W,X-dx+w),min(H,Y-dy+h); x0,y0,x1,y1=map(round,(x0,y0,x1,y1))
        a+=[f,f'{x0},{y0},{x1-x0},{y1-y0}',str(Y-y0),str(X-x0),str(k)]; 
    r=subprocess.run([sys.executable,'tools/ink.py','specimens/v1.png',*a],capture_output=True,text=True); lines=r.stdout.split('\n'); print(r.stderr[-600:])
    labs=[l for l,_ in sheet if not only or any(m in l for m in only)]; n=-1; o=[]
    for l in lines:
        if l.startswith('##'): n+=1; o.append('## '+labs[n]+l[l.rfind('widest')-1:])
        elif re.match(r' [0-4]:',l): o.append(re.sub(r'\((\d+)\)',r'(\1)',l)[:200])
    print('\n'.join(o)); im=Image.open('specimens/v1.png'); print(im.size)
else:
    if os.path.exists(f'letters/{L}.yaml') and 'over' not in mode: sys.exit(f'letters/{L}.yaml exists, and may have been fitted since: say `over` to replace it')
    open(f'letters/{L}.yaml','w').write('\n'.join(out).rstrip()+'\n')
    p='letters/seen.yaml'; s=[x for x in open(p).read().split('\n') if x and not x.startswith(f'{L} ')]
    for k,v in seen.items(): s.append(f'{k}: {json.dumps(v)}')
    open(p,'w').write('\n'.join(s)+'\n'); print(len(sheet),'placed')
