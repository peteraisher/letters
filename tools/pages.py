"""pages.py out.png cell_w cols file[:x,y,w,h] ...   contact sheet, optionally of cuts"""
import sys
from PIL import Image, ImageDraw
out,cw,cols=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); ims=[]
for a in sys.argv[4:]:
    f,_,b=a.partition(':'); im=Image.open(f).convert('RGB')
    if b: x,y,w,h=map(int,b.split(',')); im=im.crop((x,y,x+w,y+h))
    im=im.resize((cw,round(im.height*cw/im.width)),Image.LANCZOS); ImageDraw.Draw(im).text((4,4),a.split('/')[-1],fill='red'); ims.append(im)
rows=[ims[i:i+cols] for i in range(0,len(ims),cols)]
S=Image.new('RGB',(cw*cols,sum(max(i.height for i in r) for r in rows)),'grey'); y=0
for r in rows:
    for k,i in enumerate(r): S.paste(i,(k*cw,y))
    y+=max(i.height for i in r)
S.save(out)
