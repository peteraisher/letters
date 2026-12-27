"""stack.py out.png photo [save] [grid] ["n small 1471" …]   lucky imaging: every letter traced from a printed page, averaged over its best copies on that page.
A rare letter gathers strangers (the f that of long s and p): name its `copies` in its `seen`.
Only for type: each copy comes from one mould, so what differs is ink and paper. Written letters differ in shape, and their average is a letter nobody wrote.
Each row: the copy we traced; the average, with the number of copies; the average under the outline of our drawing; and the copies used, best first: look for strangers among them.
A copy that is no good to start from gathers strangers: give the form a better `at` first, such as the best one named here.
With save, what is shown as "Average of 24" goes to letters/photos/averages.yaml: each point called ink or paper, and the outline of that, for letters with 4 copies or more.
The averages themselves go to specimens/stack/, 1 pixel = 2 units."""
import sys, os, json, subprocess, yaml, numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
from scipy.ndimage import label, distance_transform_edt, map_coordinates, spline_filter, gaussian_filter, zoom
from skimage.feature import match_template, peak_local_max
from skimage.measure import find_contours, approximate_polygon
from skimage.registration import phase_cross_correlation
out, photo, only = sys.argv[1], sys.argv[2], [a for a in sys.argv[3:] if a not in ('save', 'grid')]
U, KEEP = 2, 24                                     # units to a pixel of the average; the most copies in it
meta = yaml.safe_load(open('letters/photos/photos.yaml'))[photo]
im = Image.open('letters/photos/' + meta['file']).convert('L'); g = np.asarray(im).astype(float)
if meta.get('light'): g = 255 - g
# Paper is 0 and ink about 1, whatever the page's shade there.
paper = zoom(gaussian_filter(np.asarray(im.resize((im.width // 8, im.height // 8), Image.BOX)).astype(float).clip(np.percentile(g, 40)), 12), 8, order=1)
paper = np.pad(paper, ((0, max(0, g.shape[0] - paper.shape[0])), (0, max(0, g.shape[1] - paper.shape[1]))), 'edge')[:g.shape[0], :g.shape[1]]
ink = ((paper - g) / (np.percentile(paper - g, 99) or 1)).clip(-.2, 1.5)
smooth = spline_filter(ink)                          # once for the whole page: it is slow
forms = [f for f in json.loads(subprocess.run(['npx', 'vite-node', 'tools/outline.ts', photo], capture_output=True, text=True, check=True).stdout) if not only or f['name'] in only]

def stack(f):
    k = f['scale']; pts = np.concatenate([np.reshape(e, (-1, 2)) for o in f['outlines'] for e in o]); (x0, y0), (x1, y1) = pts.min(0) - 50, pts.max(0) + 50
    X, Y = np.meshgrid(np.arange(x0, x1, U), np.arange(y0, y1, U))
    cut = lambda ax, ay: map_coordinates(smooth, [Y / k + ay - .5, X / k + ax - .5], order=3, mode='nearest', prefilter=False)
    # Only what lies on or near our letter counts: the neighbours are others each time.
    m = Image.new('L', X.shape[::-1]); d = ImageDraw.Draw(m); at = lambda e: [tuple(p) for p in (np.reshape(e, (-1, 2)) - (x0, y0)) / U]
    for a, b in f['outlines']: d.polygon(at(a) + at(b)[::-1], fill=255)
    w = gaussian_filter((gaussian_filter(np.asarray(m) / 255., 12) > .05).astype(float), 4)
    def like(a, b):
        a, b = a - (a * w).sum() / w.sum(), b - (b * w).sum() / w.sum()
        return (a * b * w).sum() / np.sqrt((a * a * w).sum() * (b * b * w).sum())
    def worst(a, b):
        b = b * (a * b * w).sum() / ((b * b * w).sum() or 1)                   # as dark as the other
        return np.abs(gaussian_filter(a - b, 7 / U) * w).max() / np.percentile(a[w > .5], 97)
    ax, ay = f['at']; l, t, r, b = [int(round(v)) for v in (ax + x0 / k, ay + y0 / k, ax + x1 / k, ay + y1 / k)]; l, t = max(l, 0), max(t, 0)
    match = match_template(ink, ink[t:b, l:r])
    places = [(ax + c - l, ay + v - t) for v, c in peak_local_max(match, min_distance=int(120 / k), num_peaks=90, threshold_abs=.35, exclude_border=False)]
    picked = [tuple(p) for p in f.get('copies') or []]; places = picked or places
    mean = first = cut(ax, ay); got = []
    for turn in range(4):
        got = []
        for px, py in places:
            c = cut(px, py)
            (dy, dx), *_ = phase_cross_correlation(mean * w, c * w, upsample_factor=10, normalization=None)
            if np.hypot(dx, dy) * U < 60: px, py = px - dx * U / k, py - dy * U / k; c = cut(px, py)
            got.append((like(mean, c) - .4 * worst(mean, c), px, py, c))
        got.sort(key=lambda q: -q[0])
        # A stranger falls off steeply, and so does a copy that is badly blotted: f from long s, which only lacks the bar.
        got = [q for q in got if q[0] > got[min(2, len(got) - 1)][0] - (.12, .15, .2, .2)[turn] and q[0] > .3 or picked][:(6, 12, KEEP, KEEP)[turn]] or got[:1]
        mean = np.average([q[3] for q in got], 0, [max(q[0], .1) ** 2 for q in got])
    # The average must lie where the copy we traced lies, or the outline would be off.
    (dy, dx), *_ = phase_cross_correlation(first * w, mean * w, upsample_factor=10, normalization=None)
    # Where the drawing and the average part ways: the thickest patch of ink on either side that the other lacks.
    lay = Image.new('L', X.shape[::-1]); d = ImageDraw.Draw(lay)
    for a, b in f['outlines']: d.polygon([(x - dx, y - dy) for x, y in at(a) + at(b)[::-1]], fill=255)
    ours, theirs, faults = np.asarray(lay) > 127, (mean > np.percentile(mean[w > .5], 97) / 2), []
    for what, patch in (('LEFT OUT', theirs & ~ours & (w > .3)), ('ADDED', ours & ~theirs)):
        deep = distance_transform_edt(np.pad(patch, 1))[1:-1, 1:-1]; v, c = np.unravel_index(deep.argmax(), deep.shape)
        faults.append((2 * U * deep[v, c], what, x0 + c * U + dx * U, y0 + v * U + dy * U))
    # What is shown: ink or paper, no neighbours, and none of the specks that touch nothing of ours.
    bare = np.where(distance_transform_edt(~ours) * U < 60, mean, 0)
    for l, t, r, b in f.get('not') or []: bare[(X + dx * U > l) & (X + dx * U < r) & (Y + dy * U > t) & (Y + dy * U < b)] = 0
    fine = zoom(bare, 2, order=3); clear = fine > np.percentile(mean[w > .5], 97) / 2
    parts, _ = label(clear); all_, on = np.bincount(parts.ravel()), np.bincount(parts[zoom(ours, 2, order=0)], minlength=parts.max() + 1); own = [i for i in range(1, len(all_)) if on[i] > .4 * all_[i]]
    fine = np.where(np.isin(parts, own) | ~clear, fine, 0); s = [(n - 1) / (2 * n - 1) for n in mean.shape]
    d = ''
    for line in find_contours(np.pad(fine, 1), np.percentile(mean[w > .5], 97) / 2):
        line = approximate_polygon(line - 1, .5)
        if len(line) > 8: d += 'M' + 'L'.join(f'{x0 + dx + c * s[1] * U:.0f} {y0 + dy + v * s[0] * U:.0f}' for v, c in line[:-1]) + 'Z'
    return dict(f, d=d, faults=sorted(faults, reverse=True), mean=mean, first=first, got=got, at=at, x0=x0, y0=y0, off=(dx * U, dy * U))

H = 300
with ThreadPoolExecutor(6) as pool: done = list(pool.map(stack, forms))
sheet = Image.new('RGB', (2100, H * len(done)), 'white'); D = ImageDraw.Draw(sheet); os.makedirs('specimens/stack', exist_ok=True)
pic = lambda a: Image.fromarray((255 * (1 - a.clip(0, 1))).astype('uint8')).convert('RGB')
for n, f in enumerate(done):
    big = pic(f['mean']); big.save(f"specimens/stack/{f['name'].replace(' ', '-')}.png")
    if 'grid' in sys.argv:                          # large, with a ruler in letter units and the edge we show: to draw from
        z = 900 / max(f['mean'].shape); G = pic(f['mean']).resize([int(v * z) for v in f['mean'].shape[::-1]], 3); R = ImageDraw.Draw(G); ox, oy = f['x0'] + f['off'][0], f['y0'] + f['off'][1]
        for v in range(-1000, 1001, 50):
            for a, b in (((v - ox) / U * z, None), (None, (v - oy) / U * z)):
                c = '#07f' if v % 100 == 0 else '#9cb'; R.line((a, 0, a, 900) if b is None else (0, b, 900, b), fill=c); R.text((a + 2, 2) if b is None else (2, b + 1), str(v), fill=c)
        for loop in f['d'].split('M')[1:]: q = [tuple(map(float, p.split())) for p in loop[:-1].split('L')]; R.line([((x - ox) / U * z, (y - oy) / U * z) for x, y in q + q[:1]], fill='#e0004c', width=2)
        for a, b in f['outlines']: R.polygon([((x - ox) / U * z, (y - oy) / U * z) for x, y in np.concatenate([np.reshape(a, (-1, 2)), np.reshape(b, (-1, 2))[::-1]])], outline='#0a0')
        G.save(f"specimens/stack/{f['name'].replace(' ', '-')}-grid.png")
    lined = big.copy(); L = ImageDraw.Draw(lined); dx, dy = f['off']
    for a, b in f['outlines']: L.polygon([(x - dx / U, y - dy / U) for x, y in f['at'](a) + f['at'](b)[::-1]], outline='#e0004c')
    x = 0
    for p in (pic(f['first']), big, lined):
        p = p.resize((round(p.width * (H - 6) / p.height), H - 6), 3); sheet.paste(p, (x, n * H)); x += p.width + 8
    D.text((4, n * H + 2), f"{f['name']}  × {len(f['got'])}", fill='#d00060')
    for i, q in enumerate(f['got']):
        p = pic(q[3]); p = p.resize((round(p.width * 96 / p.height), 96), 3); c, r = divmod(i, 3)
        if x + c * (p.width + 2) + p.width < 2100: sheet.paste(p, (x + c * (p.width + 2), n * H + r * 98)); 
    print(f"{f['name']}: {len(f['got'])} copies, the traced one is {next((i + 1 for i, q in enumerate(f['got']) if np.hypot((q[1] - forms[n]['at'][0]), q[2] - forms[n]['at'][1]) < 6), 'not')} in rank, beside it by {f['off'][0]:.0f}, {f['off'][1]:.0f}, the best is at [{f['got'][0][1]:.0f}, {f['got'][0][2]:.0f}]; {', '.join(f'{what} {wide:.0f} wide at {a:.0f} {b:.0f}' for wide, what, a, b in f['faults'])}")
sheet.save(out)
if 'save' in sys.argv:
    path = 'letters/photos/averages.yaml'; book = (yaml.safe_load(open(path)) or {}) if os.path.exists(path) else {}
    for f in done:
        book = {k: v for k, v in book.items() if v['form'] != f['name']}
        if len(f['got']) > 3 and not f['hand']: book[f['key']] = dict(form=f['name'], copies=len(f['got']), scale=f['scale'], d=f['d'])
    with open(path, 'w') as o:
        o.write('# Made by tools/stack.py with save. A key is a photograph and the place of the letter in it: when that moves, make it again.\n')
        for k, v in sorted(book.items(), key=lambda q: q[1]['form']): o.write(f"{k}: {{ form: {v['form']}, copies: {v['copies']}, scale: {v['scale']}, d: {v['d']} }}\n")
