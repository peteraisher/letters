"""stack.py out.png photo ["n small 1471" …]   lucky imaging: every letter traced from a printed page, averaged over its best copies on that page.
A rare letter gathers strangers (the f that of long s and p): name its copies yourself, "f small 1471@2836,148;492,148".
Only for type: each copy comes from one mould, so what differs is ink and paper. Written letters differ in shape, and their average is a letter nobody wrote.
Each row: the copy we traced; the average, with the number of copies; the average under the outline of our drawing; and the copies used, best first: look for strangers among them.
A copy that is no good to start from gathers strangers: give the form a better `at` first, such as the best one named here.
The averages go to specimens/stack/, 1 pixel = 2 units."""
import sys, os, json, subprocess, yaml, numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, map_coordinates, spline_filter, gaussian_filter, zoom
from skimage.feature import match_template, peak_local_max
from skimage.registration import phase_cross_correlation
out, photo, only = sys.argv[1], sys.argv[2], dict((a + '@').split('@')[:2] for a in sys.argv[3:])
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
    cut = lambda ax, ay: map_coordinates(smooth, [Y / k + ay, X / k + ax], order=3, mode='nearest', prefilter=False)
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
    picked = [tuple(map(float, p.split(','))) for p in only.get(f['name'], '').split(';') if p]; places = picked or places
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
    return dict(f, faults=sorted(faults, reverse=True), mean=mean, first=first, got=got, at=at, x0=x0, y0=y0, off=(dx * U, dy * U))

H = 300
with ThreadPoolExecutor(6) as pool: done = list(pool.map(stack, forms))
sheet = Image.new('RGB', (2100, H * len(done)), 'white'); D = ImageDraw.Draw(sheet); os.makedirs('specimens/stack', exist_ok=True)
pic = lambda a: Image.fromarray((255 * (1 - a.clip(0, 1))).astype('uint8')).convert('RGB')
for n, f in enumerate(done):
    big = pic(f['mean']); big.save(f"specimens/stack/{f['name'].replace(' ', '-')}.png")
    np.save(f"specimens/stack/{f['name'].replace(' ', '-')}.npy", dict(mean=f['mean'], x=f['x0'] + f['off'][0], y=f['y0'] + f['off'][1])) if 'keep' in os.environ else None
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
