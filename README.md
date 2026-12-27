# Letters

**See it: <https://peteraisher.github.io/letters/>**

The life of each letter of the Latin alphabet, drawn as living strokes. Scrub through time and an
ox's horns become the legs of an A; then the A divides, and one half becomes a.

    npm install
    npm run dev

Drag the timeline, pick a form, use the arrow keys, or scroll. Space plays the whole history. Point at a
stroke to follow it everywhere it ever appeared. Click a handwritten form to watch the pen write it.

With no letter in the address you get the front page (`src/door.ts`): the alphabet, where one letter at a time, in shuffled order, grows like a drop cap (`src/engine/dropcap.ts`) and goes back to what it was. `npm run icon` draws the tab's icon.

## How it works

A letter is one file: `letters/a.yaml`. Everything else (family tree, spacing of time, map frame, morphs,
colours, pen movement) is worked out from it. Add `letters/b.yaml` and B lights up in the alphabet.
Letters that English lost have files too (`thorn.yaml`, `eth.yaml` …) and stand after Z. A line may show one form of another letter with `visits`, and links to it.

Forms are drawn as **strokes, not outlines**: a centre line, and the pen that moved along it.

| Field | Meaning |
| --- | --- |
| `strands` | A stroke followed through its whole life. The same strand is the same ink everywhere. `with` names another strand that it makes one thing with, like the two arms of the first v in w: they share ink and story, and light up together. |
| `was` | Ends the sentence “A was …” on the front page: `what`, and the `year` it looked like that if not the first. Say “perhaps” where the sources do. `quiet: true` keeps a letter from taking a turn by itself: its origin is unsure or dull, or few readers know the letter. |
| `lines` | A lineage. `from` names the line it grows out of; it divides on the way to its first form. `until` marks it as lost. |
| `begins` | The other letter a line began as. Its early forms are borrowed, both pages show the parting, and each links to the other. If the form that parts is not our first, `at` gives its year. |
| `note` | At most 45 characters: it is read while the letters move. Playback waits long enough to read what is new. |
| `d` | Centre line, as SVG path data. Baseline `y=0`, x-height about `-470`, cap height `-700`, centred on `x=0`. |
| `pen` | `width`; `thin` (1 round point, 0.2 broad nib); `angle` in degrees; `swell` for pressure along the stroke. |
| `ends`, `start`, `end` | `round`, `cut` (angle of the end), `serif` (reach to left and right), `point` (trim to a point along this angle), `flat` (with `point`: leave this much of the end blunt). |
| `seen` | The real letter this was traced from: `photo` (in `letters/photos/photos.yaml`; `light: true` there means pale ink on dark), `at` (pixel under the origin) and `scale` (units to a pixel). `npm run seen` draws every such letter over its photograph. |
| `hand` | The tool, stroke `order` (a leading `-` means drawn from end to start). A broad nib is only pulled: where a stroke would go up against the nib's edge, the pen lifts and pulls that part from its top. `top/1` is the first of these pulls on its own, for when another stroke comes in between; `pace`. A stroke with `sweep: true` is written without that lift, where the original shows one movement. |
| `painted` | A grand initial, drawn and coloured in instead of written. Anything else on parchment needs a `hand`. |

To keep a morph clean, draw a strand in the same direction in every stage, and let strokes that touch share a point.
Where a stroke ends on another, carry it to the far edge and `cut` it along that edge; for a pointed top, run both
strokes to one height and trim them with `point`; if the top is blunt, give both the same `flat`, the distance between their outer corners.
Each form holds until the last step before the next one, so every year marked on the timeline shows documented forms.
Grounds and inks are in `letters/palette.yaml`. On a dark screen the strokes are light instead of ink, and brighten where they cross: `lights` holds those colours, and the dark grounds are worked out from the pale ones (`src/engine/night.ts`). Photographs keep the inks.

To trace a real letter, draw it roughly, give it `seen`, and run `npm run fit -- e small 510`: it nudges the points until our ink covers the scribe's, and leaves a picture in `proofs/fit/`. `scripts/fit-all.sh e "small 510" "small 777 pen"` does several at once. If the drawing is right but the photograph sits badly under it, add `place`. `scripts/check-seen.sh e` measures every overlay of a letter and says which photograph is out of place: run it after any change, since setting bars level by hand moves them off the ink.

`npm run proof -- a` draws contact sheets of every form and every in-between into `proofs/`. Look closely at `a-large.png`, where faults at the joints show, and draw one line (`npm run proof -- a small`) to see its in-betweens large; `npm run proof -- a small` draws one line, larger.
`npm test` checks every letter file.

The whole way from finding an original to merging is in [.claude/skills/trace-a-letter](.claude/skills/trace-a-letter/SKILL.md); `tools/` has what it uses.
Letters we traced but may not show are listed in `letters/seen.yaml`, with how to get their pictures back into `specimens/`, which is not in git.

## On a phone

One caption shows at a time: that of the letter touched last, or else the newest. The letter stands by the year. A–Z opens a sheet with every letter as it looked in the year on screen, capital and small together where both exist (`src/ui/picker.ts`). Sideways is time, everywhere: a finger pulls it along on the letters as on the timeline, whose playhead stays in the middle of a narrow screen (`src/ui/pull.ts`). `tools/phones.js` looks for collisions, for every letter at five screen sizes.

Every letter and every documented year has an address of its own, such as `K/61/` (`src/address.ts`). The build writes a page for each, with its own title and picture, so that a shared link shows what it leads to (`scripts/pages.ts`).

Going from letter to letter changes the page in place (`src/main.ts`): `open` in `src/page.ts` and `src/door.ts` gives back how to leave. Listeners outside a page's own elements take its `gone` signal. `tools/turns.cjs` checks that nothing stays behind, stalls or is loaded again.

The page never loads a whole photograph. The build cuts out the window round each letter (`scripts/windows.ts`), and opening a letter fetches its windows; `tools/real.cjs` times that on a slow line. A printed letter with four copies or more on its page also has "Average of 24": `tools/stack.py out.png photo save` lays the copies over each other, calls each point ink or paper, and keeps the outline in `letters/photos/averages.yaml`. `faint: true` in `photos.yaml` raises the contrast of what is shown, never of what we measure.

Publishing removes the files of the version before, while a browser may keep the old page for ten minutes. A page that misses a file fetches itself afresh, once (`index.html`); `tools/stale.cjs` tries it.

## Pen movement

Thick and thin are not drawn: a nib is swept along the path at its angle, and the ink is what it covers, ends
included. In handwriting a broad nib (`thin` below 0.5) has a straight edge. One form is written with one pen,
which may turn (`angle` on a stroke) but not change size. Speed follows the two-thirds power law of handwriting (slower where the path bends), times `pace`,
slowed down for looking. A broad nib is pulled, down or to the right, and hardly ever pushed; the tests check
this. Stroke orders are reconstructions from the letter shapes, not records.

Sources, and what is still unproven, are in [docs/sources.md](docs/sources.md). What is still to come is in [docs/plan.md](docs/plan.md).

## Git

`npm install` points git at `.githooks/`. Merging into local `main` pushes it to `origin` in the background
(log: `.git/mirror.log`). `scripts/merge.sh branch "message"` tests, commits everything and merges. `scripts/mirror.sh` pushes again; `--check` compares. GitHub then tests, builds and publishes it (`.github/workflows/pages.yml`).

## Licence

- **Code:** [MIT](LICENSE).
- **Drawings and text** (`letters/*.yaml`, `docs/`): [CC BY-SA 4.0](letters/LICENSE), © 2026 Peter Aisher. Some forms are traced from CC BY-SA photographs, so all are shared on the same terms.
- **Photographs** (`letters/photos/`): not ours. Each keeps its own licence, given with its credit and source in [photos.yaml](letters/photos/photos.yaml).
