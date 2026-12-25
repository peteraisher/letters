import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { check, checkExamples, PARTS } from './letters';

check(0);
checkExamples();
it('leaves no letter out', () => {
  expect(readdirSync('test').filter((f) => /^letters\.\d+\.test\.ts$/.test(f))).toHaveLength(PARTS);
});
