"""PYTHONPATH=tools python3 -c "from stage import setstage; …"
setstage('letters/a.yaml', 'capital', -840, pen=…, strokes=[('right', 'd: M…'), …]): replaces keys of one stage; to= changes its year"""
import re
def setstage(p, line, year, to=None, **kw):
    t = open(p).read(); i = t.index(f'  - id: {line}\n'); m = re.compile(rf'      - year: {year}\n').search(t, i); a = m.start()
    n = re.compile(r'\n(?=      - year: |  - id: |  # )').search(t, m.end()); b = n.start() + 1 if n else len(t)
    s = t[a:b].rstrip('\n') + '\n'
    if to is not None: s = s.replace(f'year: {year}\n', f'year: {to}\n', 1)
    for k, v in kw.items():
        if k == 'strokes': continue
        pat = re.compile(rf'        {k}: .*\n')
        if v is None: s = pat.sub('', s, count=1); continue
        new = f'        {k}: {v}\n'
        s = pat.sub(lambda _: new, s, count=1) if pat.search(s) else s.replace('        strokes:\n', new + '        strokes:\n', 1)
    if 'strokes' in kw:
        q = re.compile(r'        strokes:\n(?:          .*\n)+').search(s)
        s = s[:q.start()] + '        strokes:\n' + ''.join(f'          {k}: {{ {v} }}\n' for k, v in kw['strokes']) + s[q.end():]
    open(p, 'w').write(t[:a] + s + ('\n' + t[b:].lstrip('\n') if b < len(t) else ''))
