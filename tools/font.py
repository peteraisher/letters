"""font.py out.png FONT[:index] text [px]   a typeface drawn large, black on white; prints where each letter starts and the baseline"""
import sys
from PIL import Image, ImageDraw, ImageFont
f,_,i=sys.argv[2].partition(':'); px=int(sys.argv[4]) if len(sys.argv)>4 else 700
F=ImageFont.truetype(f,px,index=int(i or 0)); x=60; T=sys.argv[3]; W=sum(int(F.getlength(c))+80 for c in T)+120
im=Image.new('L',(W,px*2),255); D=ImageDraw.Draw(im); B=round(px*1.3)
print(F.getname(),'baseline',B)
for c in T: D.text((x,B),c,font=F,fill=0,anchor='ls'); print(c,x,int(F.getlength(c)),F.getbbox(c,anchor='ls')); x+=int(F.getlength(c))+80
im.save(sys.argv[1])
