"""alike.py out.png photo [n]  every letter traced from a photograph (first in its row), and the n places in it that look most like it.
One impression can be a freak: trace the form that most of them share."""
import sys, glob, os, yaml, numpy as np
from PIL import Image, ImageDraw
from skimage.feature import match_template, peak_local_max
out, photo, n = sys.argv[1], sys.argv[2], int((sys.argv[3:] or [6])[0])
meta = yaml.safe_load(open('letters/photos/photos.yaml'))[photo]
im = Image.open('letters/photos/' + meta['file']).convert('RGB'); g = np.asarray(im.convert('L')).astype(float)
C, rows = 150, []
for f in sorted(glob.glob('letters/*.yaml')):
    for line in (yaml.safe_load(open(f)) or {}).get('lines', []) if not f.endswith(('seen.yaml', 'palette.yaml')) else []:
        for s in line.get('stages', []):
            if (s.get('seen') or {}).get('photo') == photo: rows.append((f"{os.path.basename(f)[:-5]} {line['id']} {s['year']}", s['seen']))
S = Image.new('RGB', (2 * ((n + 1) * C + 20), (len(rows) + 1) // 2 * (C + 4)), 'black'); D = ImageDraw.Draw(S)
for r, (name, seen) in enumerate(rows):
    (x, y), k = seen['at'], seen['scale']
    x, y = x + 20 / k, y - 220 / k; w, h = 200 / k, 300 / k      # the middle of an x-height letter, and half a window around it
    if name.split()[1] == 'capital': y -= 130 / k; w, h = 330 / k, 400 / k
    x0, y0, x1, y1 = [int(max(0, v)) for v in (x - w, y - h, x + w, y + h)]
    t = g[y0:y1, x0:x1]; m = match_template(g, t)
    p = [q for q in peak_local_max(m, min_distance=int(w * .7), num_peaks=n + 1, exclude_border=False) if m[tuple(q)] > .5]
    X, Y = r % 2 * ((n + 1) * C + 20), r // 2 * (C + 4)
    for i, (v, u) in enumerate(p):
        c = im.crop((u, v, u + t.shape[1], v + t.shape[0])); c.thumbnail((C, C)) if c.height > C else None
        z = min((C - 4) / c.width, (C - 4) / c.height); S.paste(c.resize((int(c.width * z), int(c.height * z)), Image.BICUBIC), (X + i * C, Y))
        D.text((X + i * C + 3, Y + 2), name if i == 0 else f'{m[v, u]:.2f}', fill='#d00060')
S.save(out); print(len(rows), 'forms')
