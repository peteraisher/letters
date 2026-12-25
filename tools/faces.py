"""faces.py: draws every font picture that letters/seen.yaml names and specimens/faces/ lacks"""
import os,re,subprocess,sys,unicodedata
S='/System/Library/Fonts/Supplemental/'
os.makedirs('specimens/faces',exist_ok=True)
for f in sorted(set(re.findall(r'specimens/faces/([\w.]+)\.png',open('letters/seen.yaml').read()))):
    out=f'specimens/faces/{f}.png'
    if os.path.exists(out): continue
    if f.startswith('hi_'): font,text,size=S+'NotoSansEgyptianHieroglyphs-Regular.ttf',unicodedata.lookup(f'EGYPTIAN HIEROGLYPH {f[3]}{f[4:].zfill(3)}'),'500'
    else:
        face,*how=f.split('_'); font,size=f'{S}{face.title()}.ttc:0','700'
        text='Ee' if not how else chr(int(how[0][1:],16)) if len(how)==1 else how[1].upper() if how[0]=='cap' else how[1]
    subprocess.run([sys.executable,'tools/font.py',out,font,text,size],check=True,capture_output=True); print(out)
