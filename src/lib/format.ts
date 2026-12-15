import type { Honorific } from './kinship/honorific';
import type { Person, Profile } from './types';
import { birthYearLabel } from './partialDate';

export interface HonorificDisplay {
  /** Chinese line in the chosen script, e.g. "舅媽" or "舅妈" */
  hanzi: string;
  /** pinyin line (empty if disabled) */
  pinyin: string;
  /** what to feed TTS */
  speak: string;
  /** stable key for recordings, always the simplified form */
  termKey: string;
  /** for a short title, the full term(s) it stands for, e.g. "舅表哥 jiù biǎo gē"; else null */
  full: string | null;
}

type ScriptPrefs = Pick<Profile, 'show_pinyin' | 'show_traditional' | 'show_simplified'>;

export type Script = 'traditional' | 'simplified';

/**
 * The one script to show. Settings write exactly one of the two flags, but
 * profiles saved before that rule may have both or neither set (no migration,
 * by decision): those read as Traditional, the default.
 */
export function scriptOf(profile: Pick<Profile, 'show_traditional' | 'show_simplified'>): Script {
  return profile.show_simplified && !profile.show_traditional ? 'simplified' : 'traditional';
}

function hanziLine(h: Honorific, profile: ScriptPrefs): string {
  return scriptOf(profile) === 'simplified' ? h.simplified : h.traditional;
}

export function formatHonorific(h: Honorific, profile: ScriptPrefs): HonorificDisplay {
  const full = h.full?.length
    ? h.full
        .map((f) =>
          [hanziLine(f, profile), profile.show_pinyin ? f.pinyin : ''].filter(Boolean).join(' ')
        )
        .join(' / ')
    : null;
  return {
    hanzi: hanziLine(h, profile),
    pinyin: profile.show_pinyin ? h.pinyin : '',
    speak: h.traditional,
    termKey: h.simplified,
    full,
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

/** Card lifespan: "1920 – 1990", "~1920 – 1990" (estimated birth), "? – 1990", "1985". */
export function formatDates(
  p: Pick<Person, 'birth_date' | 'birth_date_estimated' | 'death_date'>
): string {
  const born = birthYearLabel(p.birth_date, p.birth_date_estimated);
  if (!p.death_date) return born;
  return `${born || '?'} – ${p.death_date.slice(0, 4)}`;
}
