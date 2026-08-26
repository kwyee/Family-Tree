import type { Honorific } from './kinship/honorific';
import type { Profile } from './types';

export interface HonorificDisplay {
  /** Chinese line, e.g. "外婆" or "外婆 · 外婆" when both scripts differ */
  hanzi: string;
  /** pinyin line (empty if disabled) */
  pinyin: string;
  /** what to feed TTS */
  speak: string;
  /** stable key for recordings, always the simplified form */
  termKey: string;
}

export function formatHonorific(
  h: Honorific,
  profile: Pick<Profile, 'show_pinyin' | 'show_traditional' | 'show_simplified'>
): HonorificDisplay {
  const parts: string[] = [];
  if (profile.show_traditional) parts.push(h.traditional);
  if (profile.show_simplified && h.simplified !== (profile.show_traditional ? h.traditional : ''))
    parts.push(h.simplified);
  const unique = [...new Set(parts)];
  // If neither script is enabled, still show one so the honorific isn't invisible.
  const hanzi = unique.length ? unique.join(' · ') : h.traditional;
  return {
    hanzi,
    pinyin: profile.show_pinyin ? h.pinyin : '',
    speak: h.traditional,
    termKey: h.simplified,
  };
}

/** Sentence-case a kinship phrase for standalone display ("aunt" → "Aunt"). */
export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Localized full date for panels ("Jan 1, 1982"); falls back to the raw string. */
export function formatFullDate(d: string): string {
  const date = new Date(`${d}T00:00:00`);
  if (isNaN(date.getTime())) return d;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDates(birth: string | null, death: string | null): string {
  if (!birth && !death) return '';
  const y = (d: string | null) => (d ? d.slice(0, 4) : '');
  return death ? `${y(birth) || '?'} – ${y(death)}` : y(birth);
}
