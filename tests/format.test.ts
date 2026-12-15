import { describe, expect, it } from 'vitest';
import { formatHonorific, scriptOf } from '../src/lib/format';
import type { Honorific } from '../src/lib/kinship/honorific';

const auntInLaw: Honorific = { simplified: '舅妈', traditional: '舅媽', pinyin: 'jiù mā' };

describe('scriptOf', () => {
  it('shows exactly one script', () => {
    expect(scriptOf({ show_traditional: true, show_simplified: false })).toBe('traditional');
    expect(scriptOf({ show_traditional: false, show_simplified: true })).toBe('simplified');
  });

  it('reads older profiles with both or neither flag as Traditional', () => {
    expect(scriptOf({ show_traditional: true, show_simplified: true })).toBe('traditional');
    expect(scriptOf({ show_traditional: false, show_simplified: false })).toBe('traditional');
  });
});

describe('formatHonorific', () => {
  it('never joins both scripts on one card', () => {
    const both = { show_pinyin: false, show_traditional: true, show_simplified: true };
    expect(formatHonorific(auntInLaw, both).hanzi).toBe('舅媽');
    const simplified = { show_pinyin: true, show_traditional: false, show_simplified: true };
    expect(formatHonorific(auntInLaw, simplified)).toMatchObject({ hanzi: '舅妈', pinyin: 'jiù mā' });
  });
});
