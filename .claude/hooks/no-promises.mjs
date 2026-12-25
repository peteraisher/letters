// Stop hook: a reply may not end by announcing work that was not done.
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8'));
// Ask once per turn: a second reply always gets through, so this cannot loop.
if (input.stop_hook_active) process.exit(0);

const lastText = (path) => readFileSync(path, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  .findLast((e) => e.type === 'assistant' && e.message.content.some((c) => c.type === 'text'))
  ?.message.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
const reply = input.last_assistant_message ?? lastText(input.transcript_path) ?? '';

const prose = reply.replace(/```[\s\S]*?```/g, '').replace(/^>.*$/gm, '').replace(/[“"][^”"\n]*[”"]/g, '').replace(/’/g, "'");
const promise = /\b(I'll|I will|I'm going to|I am going to|I'm about to|(next|now|then)( up)?,? I'm \w+ing)\b/i;
// What depends on the user, or is offered or asked, is no promise.
const open = /\b(if|once|when|unless|until|after|before) (you|that|it)\b|\bwant me to\b|\?$/i;
const found = prose.split(/(?<=[.!?:])\s+|\n+/).filter((s) => promise.test(s) && !open.test(s.trim()));

if (found.length) {
  console.log(JSON.stringify({
    decision: 'block',
    reason: `Your reply announces work:\n${found.map((s) => `- ${s.trim()}`).join('\n')}\n`
      + 'Do it now, then report what was done. If it cannot be done now, say what is still open and why, without promising it. '
      + 'If it is already done or running in the background, say so plainly.',
  }));
}
