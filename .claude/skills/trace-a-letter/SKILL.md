---
name: trace-a-letter
description: How to add or correct a letterform in this repository, from finding a real example to merging. Use when drawing a new form, line, aside or lost letter, when a form looks wrong, or when someone reports a glitch in a shape or in a morph.
---

# Trace a letter

Memory is wrong about letterforms more often than not. No form is drawn until there is a real example of it to look at,
and a date, place or claim that the example does not support is checked or marked as a guess.

Everything runs from the root of the repository. Python tools need `python3 -m venv specimens/.venv` and
`specimens/.venv/bin/pip install -r tools/requirements.txt`; `$P` below is that Python. Pictures you make go to
`specimens/v1.png`, which git ignores, like all of `specimens/`.

## 1. Find an original

- Look in `docs/sources.md` first: "Specimens for every letter" and "Where to find specimens". Many plates hold a whole alphabet.
- `$P tools/find.py commons "…"`, `category`, `archive`; then `get` or `leaf` to download. One at a time: Commons blocks haste.
- Check the date and place of the object, and the licence of the photograph itself.
- May we show it? Then cut it small into `letters/photos/`, describe it in `photos.yaml` (`light: true` for pale ink on dark), and give the form `seen`.
  If not (fonts, book figures, no licence), it stays in `specimens/`, and its place goes in `letters/seen.yaml`, with a line there on how to get it back.
- Write the source in `docs/sources.md` now: what it shows, whether it was read or only seen in a search, and what it does not settle.

## 2. Measure and draw

First ask how it was made, not only where the ink lies. A close fit can still be a thing nobody would have written:
our Æ of 970 covered the ink well enough, with a bar of even width that no quill could make.

- What tool, on what? A quill, reed or brush gets a `hand`; type, stone and scratches do not; a coloured-in initial is `painted`.
- Which strokes, in what order and direction? Where does the pen's angle make them thick or thin, and does it turn? The slant of a stroke's tip shows the angle.
- How does this scribe, cutter or typeface end a stroke? Look at the other letters of the same line: they share their habits.
- Draw that, with one nib. If only a lot of `swell`, or an odd `width`, makes it fit, the strokes are probably wrong. Then check it against the ink.

- `$P tools/rule.py specimens/v1.png 900 20 photo:x,y,W,H` lays a pixel ruler over a cut. Read off the baseline and the letter's middle (`at`) and its height (`scale` = units per pixel; capitals are 700 high, x-height is about 470).
- One impression can be a freak. `$P tools/alike.py specimens/v1.png photo` puts every letter traced from a photograph beside the places in it that look most like it: trace the form that most of them share.
  If what it finds is another letter, what tells the two apart is worth drawing, and perhaps a note: the dash of the blackletter x.
- In print, do better: `$P tools/stack.py specimens/v1.png venice "r small 1471"` is lucky imaging. It finds every copy of the letter on the page, lines them up, drops the blotted ones and
  averages the rest (24 worn r's give one clean r), lays our outline over it and names the widest difference. Draw to the average, and give `at` the best copy it names, since that is what "The real one" shows.
  Look at the copies it used: a rare letter gathers strangers. Never for handwriting: the average of written letters is a letter nobody wrote.
- For print, `$P tools/stack.py specimens/v1.png photo grid "g small 1470"` averages the copies on the page and draws a ruler in letter units over them, with our outline in green: draw from `specimens/stack/…-grid.png`.
  Keep whole pages in `letters/photos/`, not small cuts, so that there are many copies. After any change to a printed letter or its `at`, run it for the photograph with `save`.
- `$P tools/ink.py` prints the centre line and the width of the ink; `$P tools/font.py` draws a typeface large.
- A whole new letter can start as a draft, `specimens/drafts/x.txt`: `$P tools/draft.py x measure`, then `$P tools/draft.py x`. Never run it again over a letter that has been fitted.
- Change one form with `setstage` in `tools/stage.py`, or by hand. The README explains the format.
- Draw a strand in the same direction in every form. Let strokes that touch share a point. Pull a broad nib, do not push it: nothing goes up, seen square to the nib's edge. A stem starts at its very top, in its own colour, not half way with another stroke for a head. `$P tools/ways.py specimens/v1.png "s long 1457"` draws the order and direction over the photograph.

- Print with hairlines and drops (Didot) wants a round pen with pressure, not a flat nib: `$P tools/pressure.py "a small 1784" 86 "x,y x,y …"` follows
  the ink along a rough path and prints `d` and `swell`. The drop is the end of the stroke, not a stroke of its own. Smooth out the dents where another
  stroke joins, and do not cut a stroke in two where its width is changing fast, unless `swell` has many steps there.

## 3. Fit

- `scripts/fit-all.sh x "small 510" "capital 113 place" "small 1457 pen"` moves the drawing onto the ink. `place` moves the photograph instead; `pen` fits the nib too.
- Look at the result large: `$P tools/fitsheet.py x-small-510`. A low number is not enough, and a high one may only mean faint ink.

- `fit … check` also names ink we LEFT OUT (a serif, a thickened stem top) and fails from 60 units on. `HOW=missed SHEET=sheet scripts/check-seen.sh x` draws the spots, numbered, into `proofs/missed/`.
  It names thin parts too, such as a wedge, a fork or a tick, by how far they REACH OUT of our drawing: draw them, or, if a neighbour, a stain or a crack is to blame, add the spot to `scripts/looked.yaml`, saying what the ink is: an entry without a reason does not count.
  `past the END of a stroke` is nearly always the rest of that stroke (a curl, a hook, a foot): follow it to its tip. An excuse for it only counts if it says what the ink is: `[x, y, the next letter]`.
  If the ink belongs to a neighbouring letter, mask it: `seen: { …, not: [[left, top, right, bottom]] }`, in letter units. Stone, leather and metal are `rough: true` in `photos.yaml`: there only the eye can judge.

- Forms measured from fonts have no photograph for `merge.sh` to check: `npx vite-node tools/off.ts` (or `-- a g`) lists them all, worst first, and draws
  the worst into `specimens/off.png`. Run it after changing one; from about 20 units on, look. The Egyptian signs are single lines on purpose.

## 4. Look, and look at what moves

- `npm run proof -- x`: read `x-large.png` for the joints and `x-morphs.png` for the in-betweens.
- `npx vite-node tools/zoom.ts -- J,small,1457,.5,tail,25,144,2` shows one spot of one in-between close up.
- Open `http://localhost:5199/#X/year` (`npx vite --port 5199`), press "The real one", and check that the caption, the timeline and the map have room. `tools/overlap.js` checks the map for every letter, `tools/captions.js` whether captions and buttons touch on a desktop screen, `tools/phones.js` the layout on phones, `tools/glance.cjs` whether "The real one" is there at once on a slow line, `tools/jumps.js` whether anything jumps as the years go by, `tools/safari.cjs` the letter sheet and the swipe in Safari. After a change to how photographs are shown: `tools/late.sh` (a photograph that arrives late, in this Mac's real WebKit) and `tools/glance.cjs`.
- `HOW=added SHEET=sheet scripts/check-seen.sh x` marks ink of ours where the letter has none, such as a stem's corner beside a pointed diagonal.
- In Didot and other print, compare the ends: does the hairline run into its ball, does the stem stay thick as far down as in the original?

## 5. Merge

- `npx vitest run`, then `scripts/merge.sh branch "message"`. It stops if a test fails or a photograph lies out of place, and it commits **everything** in the working tree: look at `git status` first.
- It checks photographs only for the letter files that changed. After a change in `src/engine/`, run `scripts/check-seen.sh` over all letters yourself (four minutes).

## When someone finds a fault

Fix it, then ask how it could have been caught without them. Measure that kind of fault in every letter and in the
in-betweens, not only where it was seen, fix what turns up, and keep the measure as a test (`test/faults.ts`,
`test/letters.ts`). Check that the new test fails on the old code. A long list of findings may mean that the measure is wrong: look at the
worst ones before believing it. If many letters share the fault, the cause is probably in `src/engine/`, not in the drawings.
