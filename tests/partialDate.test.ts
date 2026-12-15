import { describe, it, expect } from 'vitest';
import {
  toStoredPartialDate,
  toPartialDateFields,
  parsePartialDate,
  formatPartialDate,
  birthYearLabel,
  isDeceased,
  bornBefore,
} from '../src/lib/partialDate';
import { formatDates } from '../src/lib/format';

describe('toStoredPartialDate', () => {
  it('normalizes year and month precision to the 1st', () => {
    expect(toStoredPartialDate({ year: '1990', month: '', day: '' })).toEqual({
      date: '1990-01-01',
      precision: 'year',
    });
    expect(toStoredPartialDate({ year: '1990', month: '5', day: '' })).toEqual({
      date: '1990-05-01',
      precision: 'month',
    });
    expect(toStoredPartialDate({ year: '1990', month: '5', day: '3' })).toEqual({
      date: '1990-05-03',
      precision: 'day',
    });
  });

  it('treats all-empty as no date', () => {
    expect(toStoredPartialDate({ year: '', month: '', day: '' })).toBeNull();
  });

  it('rejects impossible or incomplete dates', () => {
    expect(toStoredPartialDate({ year: '90', month: '', day: '' })).toBe('invalid');
    expect(toStoredPartialDate({ year: '1990', month: '', day: '3' })).toBe('invalid');
    expect(toStoredPartialDate({ year: '1990', month: '2', day: '30' })).toBe('invalid');
    expect(toStoredPartialDate({ year: '1900', month: '2', day: '29' })).toBe('invalid');
    expect(toStoredPartialDate({ year: '2000', month: '2', day: '29' })).not.toBe('invalid');
    expect(toStoredPartialDate({ year: '', month: '5', day: '' })).toBe('invalid');
  });
});

describe('toPartialDateFields', () => {
  it('hides the parts the precision says are unknown', () => {
    expect(toPartialDateFields('1990-01-01', 'year')).toEqual({ year: '1990', month: '', day: '' });
    expect(toPartialDateFields('1990-05-01', 'month')).toEqual({ year: '1990', month: '5', day: '' });
    expect(toPartialDateFields('1990-05-03', 'day')).toEqual({ year: '1990', month: '5', day: '3' });
    expect(toPartialDateFields(null, 'day')).toEqual({ year: '', month: '', day: '' });
  });
});

describe('parsePartialDate (CSV)', () => {
  it('infers precision from the text', () => {
    expect(parsePartialDate('1990')).toEqual({ date: '1990-01-01', precision: 'year' });
    expect(parsePartialDate('1990-05')).toEqual({ date: '1990-05-01', precision: 'month' });
    expect(parsePartialDate('1990-05-03')).toEqual({ date: '1990-05-03', precision: 'day' });
    expect(parsePartialDate('  ')).toBeNull();
    expect(parsePartialDate('May 1990')).toBe('invalid');
  });

  it('lets an explicit column coarsen a full date (round-trips our own export)', () => {
    expect(parsePartialDate('1990-01-01', 'year')).toEqual({ date: '1990-01-01', precision: 'year' });
    expect(parsePartialDate('1990-05-01', 'month')).toEqual({ date: '1990-05-01', precision: 'month' });
    // a column can't invent precision the text doesn't have
    expect(parsePartialDate('1990', 'day')).toEqual({ date: '1990-01-01', precision: 'year' });
  });
});

describe('display', () => {
  it('never shows the made-up day or month', () => {
    expect(formatPartialDate('1990-01-01', 'year')).toBe('1990');
    expect(formatPartialDate('1990-05-01', 'month')).not.toMatch(/\b1\b/);
  });

  it('marks estimated births with ~', () => {
    expect(birthYearLabel('1920-06-01', true)).toBe('~1920');
    expect(birthYearLabel('1920-06-01', false)).toBe('1920');
    expect(birthYearLabel(null, true)).toBe('');
  });

  it('formats card lifespans', () => {
    const p = { birth_date: '1920-06-01', birth_date_estimated: true, death_date: '1990-01-01' };
    expect(formatDates(p)).toBe('~1920 – 1990');
    expect(formatDates({ ...p, birth_date: null })).toBe('? – 1990');
    expect(formatDates({ ...p, death_date: null, birth_date_estimated: false })).toBe('1920');
  });

  it('counts any death date as deceased, even year-only', () => {
    expect(isDeceased({ death_date: '1990-01-01' })).toBe(true);
    expect(isDeceased({ death_date: null })).toBe(false);
  });
});

describe('bornBefore', () => {
  const b = (birth_date: string | null, birth_date_precision: 'year' | 'month' | 'day' = 'day') => ({
    birth_date,
    birth_date_precision,
  });

  it('compares at the coarser of the two precisions', () => {
    expect(bornBefore(b('1988-01-01', 'year'), b('1990-05-03'))).toBe(true);
    expect(bornBefore(b('1990-05-03'), b('1988-01-01', 'year'))).toBe(false);
    expect(bornBefore(b('1990-01-01', 'year'), b('1990-05-03'))).toBeNull();
    expect(bornBefore(b('1990-05-01', 'month'), b('1990-05-20'))).toBeNull();
    expect(bornBefore(b('1990-04-01', 'month'), b('1990-05-20'))).toBe(true);
  });

  it('exact dates behave like the old string comparison; missing dates are unknown', () => {
    expect(bornBefore(b('1990-05-03'), b('1990-05-04'))).toBe(true);
    expect(bornBefore(b('1990-05-03'), b('1990-05-03'))).toBe(false);
    expect(bornBefore(b(null), b('1990-05-03'))).toBeNull();
  });
});
