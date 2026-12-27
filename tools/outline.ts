// Prints the outlines of every form traced from one photograph, as JSON, for tools/stack.py: npx vite-node tools/outline.ts venice
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { inkStage, unfold } from '../src/engine/ribbon';
import { windowKey } from '../src/engine/window';
import type { LetterFile } from '../src/engine/types';

const photo = process.argv.at(-1);
const forms = readdirSync('letters').filter((f) => /^(?!palette|seen)[a-z]+\.yaml$/.test(f)).flatMap((f) => {
  const file = parse(readFileSync(`letters/${f}`, 'utf8')) as LetterFile;
  return file.lines.flatMap((l) => (l.stages ?? []).filter((s) => s.seen?.photo === photo).map((s) => ({
    name: `${f.slice(0, -5)} ${l.id} ${s.year}`, at: s.seen!.at, scale: s.seen!.scale, hand: !!s.hand, key: windowKey(s.seen!), copies: s.seen!.copies, not: s.seen!.not,
    outlines: [...inkStage(s).values()].map((r) => [Array.from(unfold(r.a, r.fold)), Array.from(unfold(r.b, r.fold))]),
  })));
});
console.log(JSON.stringify(forms));
