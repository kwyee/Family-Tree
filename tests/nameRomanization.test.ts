import { describe, it, expect } from 'vitest';
import { romanizeName } from '../src/lib/nameRomanization';

const readings = (name: string, cantonese = false): string =>
  romanizeName(name, cantonese)
    .map((s) => s.reading)
    .join(' ');

describe('romanizeName: Mandarin pinyin', () => {
  it('reads polyphonic surnames as surnames', () => {
    expect(readings('曾国藩')).toBe('zēng guó fān'); // not céng
    expect(readings('区志明')).toBe('ōu zhì míng'); // not qū
    expect(readings('单田芳')).toBe('shàn tián fāng'); // not dān
  });

  it('keeps normal readings in the given name', () => {
    // a whole-name surname mode would give jiā yuè
    expect(readings('余家乐')).toBe('yú jiā lè');
  });

  it('handles compound surnames', () => {
    expect(readings('欧阳修')).toBe('ōu yáng xiū');
  });

  it('works on traditional characters', () => {
    expect(readings('曾國藩')).toBe('zēng guó fān');
  });
});

describe('romanizeName: Cantonese jyutping', () => {
  it('uses the surname reading for 曾 and 區 (words.hk)', () => {
    expect(readings('曾家樂', true)).toBe('zang1 gaa1 lok6'); // not cang4
    expect(readings('區志明', true)).toBe('au1 zi3 ming4'); // not keoi1
    expect(readings('区志明', true)).toBe('au1 zi3 ming4');
  });

  it('applies the surname table to the first character only', () => {
    expect(readings('李曾', true)).toBe('lei5 cang4');
  });
});

describe('romanizeName: text handling', () => {
  it('never converts scripts', () => {
    expect(romanizeName('余家乐', false).map((s) => s.text).join('')).toBe('余家乐');
    expect(romanizeName('余家乐', true).map((s) => s.text).join('')).toBe('余家乐');
  });

  it('groups non-hanzi text into one unread segment', () => {
    expect(romanizeName('Ken 余', false)).toEqual([
      { text: 'Ken ', reading: '' },
      { text: '余', reading: 'yú' },
    ]);
  });

  it('returns nothing for a blank name', () => {
    expect(romanizeName('  ', false)).toEqual([]);
  });
});
