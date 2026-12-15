/**
 * Partial dates (birth and death dates known only to the year or month) and estimated
 * birth dates.
 *
 * Storage (supabase/migrations/0014_partial_dates.sql, 0016_birth_date_precision.sql):
 * a real `date` normalized to the
 * first day of the known period, plus a precision. 1990 → ('1990-01-01', 'year');
 * May 1990 → ('1990-05-01', 'month'). Display must always go through these helpers so
 * the made-up day/month never shows.
 */

export const DATE_PRECISIONS = ['year', 'month', 'day'] as const;
export type DatePrecision = (typeof DATE_PRECISIONS)[number];

export function isDatePrecision(v: unknown): v is DatePrecision {
  return typeof v === 'string' && (DATE_PRECISIONS as readonly string[]).includes(v);
}

/** Form fields as typed; month and day may be ''. */
export interface PartialDateFields {
  readonly year: string;
  readonly month: string;
  readonly day: string;
}

export interface StoredPartialDate {
  readonly date: string;
  readonly precision: DatePrecision;
}

export const EMPTY_PARTIAL_DATE: PartialDateFields = { year: '', month: '', day: '' };

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

/** Days in a month (month 1–12), Gregorian. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Form fields → stored value. '' year → null (no date). Returns 'invalid' when the
 * fields don't make a real date (bad year, day without month, Feb 30, …).
 */
export function toStoredPartialDate(f: PartialDateFields): StoredPartialDate | null | 'invalid' {
  const y = f.year.trim();
  const m = f.month.trim();
  const d = f.day.trim();
  if (!y && !m && !d) return null;
  if (!/^\d{4}$/.test(y)) return 'invalid';
  const year = Number(y);
  if (year < 1) return 'invalid';
  if (!m) return d ? 'invalid' : { date: `${pad(year, 4)}-01-01`, precision: 'year' };
  const month = Number(m);
  if (!Number.isInteger(month) || month < 1 || month > 12) return 'invalid';
  if (!d) return { date: `${pad(year, 4)}-${pad(month)}-01`, precision: 'month' };
  const day = Number(d);
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth(year, month)) return 'invalid';
  return { date: `${pad(year, 4)}-${pad(month)}-${pad(day)}`, precision: 'day' };
}

/** Stored value → form fields, dropping the parts the precision says are unknown. */
export function toPartialDateFields(
  date: string | null,
  precision: DatePrecision
): PartialDateFields {
  const m = date ? /^(\d{4})-(\d{2})-(\d{2})/.exec(date) : null;
  if (!m) return EMPTY_PARTIAL_DATE;
  const [, y = '', mo = '', d = ''] = m;
  return {
    year: y,
    month: precision === 'year' ? '' : String(Number(mo)),
    day: precision === 'day' ? String(Number(d)) : '',
  };
}

/**
 * Free text (CSV import) → stored value. Accepts 'YYYY', 'YYYY-MM', 'YYYY-MM-DD'.
 * A full date with an explicit coarser precision is truncated to that precision.
 */
export function parsePartialDate(
  text: string,
  explicitPrecision?: DatePrecision
): StoredPartialDate | null | 'invalid' {
  const t = text.trim();
  if (!t) return null;
  const m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(t);
  if (!m) return 'invalid';
  const [, year = '', month = '', day = ''] = m;
  const order = DATE_PRECISIONS;
  const given: DatePrecision = day ? 'day' : month ? 'month' : 'year';
  const precision =
    explicitPrecision && order.indexOf(explicitPrecision) < order.indexOf(given)
      ? explicitPrecision
      : given;
  return toStoredPartialDate({
    year,
    month: precision === 'year' ? '' : month,
    day: precision === 'day' ? day : '',
  });
}

/** Panel text: "1990", "May 1990", "May 3, 1990" (locale-formatted). */
export function formatPartialDate(date: string, precision: DatePrecision): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00`);
  if (isNaN(d.getTime())) return date;
  if (precision === 'year') return date.slice(0, 4);
  if (precision === 'month') return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short' });
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Any death date, even year-only, means deceased. */
export function isDeceased(p: { readonly death_date: string | null }): boolean {
  return !!p.death_date;
}

const PRECISION_LENGTH: Record<DatePrecision, number> = { year: 4, month: 7, day: 10 };

/**
 * Was a born before b, as far as both precisions tell? true / false, or null when the
 * dates are missing or share the coarser known period (1982 vs May 3, 1982). Two exact
 * dates that are equal give false, as a plain string comparison would.
 */
export function bornBefore(
  a: { readonly birth_date: string | null; readonly birth_date_precision: DatePrecision },
  b: { readonly birth_date: string | null; readonly birth_date_precision: DatePrecision }
): boolean | null {
  if (!a.birth_date || !b.birth_date) return null;
  const len = Math.min(
    PRECISION_LENGTH[a.birth_date_precision],
    PRECISION_LENGTH[b.birth_date_precision]
  );
  const x = a.birth_date.slice(0, len);
  const y = b.birth_date.slice(0, len);
  if (x === y) return len === PRECISION_LENGTH.day ? false : null;
  return x < y;
}

/** Year shown on cards for a birth date: "1920", or "~1920" when it's a guess. */
export function birthYearLabel(birth: string | null, estimated: boolean): string {
  if (!birth) return '';
  return `${estimated ? '~' : ''}${birth.slice(0, 4)}`;
}
