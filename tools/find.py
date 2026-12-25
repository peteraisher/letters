"""Find and fetch originals, one at a time and politely. Downloads go to specimens/orig/ (not in git).
  find.py commons "query" …          big pictures on Wikimedia Commons, with their licence
  find.py category "Name" …          the files of a Commons category
  find.py archive "query" …          books at the Internet Archive
  find.py get out.jpg "File name on Commons" [page width]
  find.py leaf out.jpg ARCHIVE_ID leaf [width]"""
import json,os,sys,time,urllib.parse as up,urllib.request as ur
API='https://commons.wikimedia.org/w/api.php?'
def fetch(url):
    for wait in (15,30,60,0):
        try:
            b=ur.urlopen(ur.Request(url,headers={'User-Agent':'letterform-study/1.0'}),timeout=200).read()
            if not b.startswith(b'{"error"'): return b
            err=b[:200]
        except Exception as e: err=e
        time.sleep(wait)
    sys.exit(f'gave up: {err}')
def files(**how):
    d=json.loads(fetch(API+up.urlencode(dict(action='query',format='json',prop='imageinfo',iiprop='size|extmetadata',iiextmetadatafilter='LicenseShortName',**how))))
    for p in d.get('query',{}).get('pages',{}).values():
        i=p.get('imageinfo',[{}])[0]
        if i.get('width',0)>900: print('  ',p['title'][5:],i['width'],i['height'],i.get('extmetadata',{}).get('LicenseShortName',{}).get('value'))
def save(out,url):
    os.makedirs('specimens/orig',exist_ok=True); b=fetch(url)
    if b[:4] not in (b'\x89PNG',b'II*\0',b'MM\0*') and b[:3]!=b'\xff\xd8\xff' and b'<svg' not in b[:2000]: sys.exit(f'not a picture: {b[:80]}')
    open(f'specimens/orig/{out}','wb').write(b); print(f'specimens/orig/{out}',len(b))
if len(sys.argv)<3: sys.exit(__doc__)
what,*a=sys.argv[1:]
if what=='get': save(a[0],'https://commons.wikimedia.org/w/thumb.php?'+up.urlencode(dict(f=a[1],p=a[2],w=a[3])) if len(a)>3 else 'https://commons.wikimedia.org/wiki/Special:FilePath/'+up.quote(a[1]))
elif what=='leaf': save(a[0],f'https://archive.org/download/{a[1]}/page/leaf{a[2]}{"_w"+a[3] if len(a)>3 else ""}.jpg')
else:
    for n,q in enumerate(a):
        if n: time.sleep(5)
        print('==',q)
        if what=='commons': files(generator='search',gsrsearch=q,gsrnamespace=6,gsrlimit=14)
        elif what=='category': files(generator='categorymembers',gcmtitle='Category:'+q,gcmlimit=60)
        elif what=='archive':
            for d in json.loads(fetch('https://archive.org/advancedsearch.php?'+up.urlencode([('q',q),('fl[]','identifier'),('fl[]','title'),('fl[]','date'),('rows',12),('output','json')])))['response']['docs']: print('  ',d['identifier'],'|',str(d.get('title'))[:80],'|',str(d.get('date'))[:4])
        else: sys.exit(__doc__)
