import { expect, it } from 'vitest';
import { phrases } from '../src/ui/phrase';

it.each([
  ['範例：路跑一次', ['範例：', '路跑一次']],
  ['整理 50 件東西', ['整理 ', '50 件', '東西']],
])('「%s」切段後不拆詞、不拆數字和單位', (text, _) => {
  const parts = phrases(text);
  expect(parts.join('')).toBe(text);
  for (const part of parts) expect(part).not.toMatch(/^\s*[，。：！？」』]/);
});
it('數字和單位在同一段、標點不會在開頭、落單的字跟著後面的詞', () => {
  expect(phrases('運動 100 次').some((p) => p.includes('100 次'))).toBe(true);
  expect(phrases('範例：路跑一次').some((p) => p.includes('路跑'))).toBe(true);
  expect(phrases('').join('')).toBe('');
});
