"""fitsheet.py a-capital-113 …: the fit pictures side by side in specimens/v1.png"""
import sys
from PIL import Image
f=sys.argv[1:]; c=4; w,h=480,320
S=Image.new('RGB',(w*c,h*-(-len(f)//c)),'white')
for n,k in enumerate(f):
    try: x=Image.open(f'proofs/fit/{k}.png').convert('RGB')
    except Exception as e: print(e); continue
    x.thumbnail((w-6,h-6)); S.paste(x,(n%c*w,n//c*h))
S.save('specimens/v1.png')
