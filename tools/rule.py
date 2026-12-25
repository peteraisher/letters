"""rule.py out.png width step photo[:x,y,WIDTH,HEIGHT] ...  photographs with a pixel ruler over them"""
import sys
from PIL import Image, ImageDraw, ImageFont
out,cw,st=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); ims=[]
F=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',13)
for a in sys.argv[4:]:
    f,_,b=a.partition(':'); im=Image.open(f if '/' in f or '.' in f else f'letters/photos/{f}.jpg').convert('RGB')
    x,y,w,h=map(int,b.split(',')) if b else (0,0,*im.size)
    im=im.crop((x,y,x+w,y+h)); k=cw/w; im=im.resize((cw,round(h*k)),Image.LANCZOS); D=ImageDraw.Draw(im)
    for u in range((x//st+1)*st,x+w,st): D.line([((u-x)*k,0),((u-x)*k,im.height)],fill='#00b0d0'); D.text(((u-x)*k+2,1),str(u),fill='#d00060',font=F)
    for v in range((y//st+1)*st,y+h,st): D.line([(0,(v-y)*k),(cw,(v-y)*k)],fill='#00b0d0'); D.text((2,(v-y)*k+1),str(v),fill='#d00060',font=F)
    ims.append(im)
S=Image.new('RGB',(cw,sum(i.height+6 for i in ims)),'black'); y=0
for i in ims: S.paste(i,(0,y)); y+=i.height+6
S.save(out); print(S.size)
