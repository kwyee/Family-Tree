import { pinyin } from 'pinyin-pro';
import type { Person } from './types';
import type { Honorific } from './kinship/honorific';
import { toTraditional, toSimplified } from './kinship/honorific';

export interface SearchEntry {
  personId: string;
  haystack: string[]; // lowercased strings to substring-match against
}

const strip = (s: string) => s.toLowerCase().replace(/\s+/g, '');

function pinyinForms(zh: string): string[] {
  if (!zh) return [];
  return [
    strip(pinyin(zh)), // with tone marks
    strip(pinyin(zh, { toneType: 'none' })), // plain letters
  ];
}

function hanziForms(zh: string): string[] {
  if (!zh) return [];
  return [...new Set([zh, toTraditional(zh), toSimplified(zh)])];
}

/** Build the search index: names (en/trad/simp/pinyin), nicknames, and honorifics in all forms. */
export function buildSearchIndex(
  people: Person[],
  honorifics: Map<string, Honorific[]>,
  english?: Map<string, string | null>
): SearchEntry[] {
  return people.map((p) => {
    const hay = new Set<string>();
    if (p.name_en) hay.add(strip(p.name_en));
    for (const nick of p.nicknames) {
      hay.add(strip(nick));
      for (const f of hanziForms(nick)) hay.add(f);
      for (const f of pinyinForms(nick)) hay.add(f);
    }
    for (const f of hanziForms(p.name_zh)) hay.add(f);
    for (const f of pinyinForms(p.name_zh)) hay.add(f);
    for (const shown of honorifics.get(p.id) ?? []) {
      // a short title is also findable by the full term it stands for
      for (const h of [shown, ...(shown.full ?? [])]) {
        hay.add(h.simplified);
        hay.add(h.traditional);
        hay.add(strip(h.pinyin));
        hay.add(strip(pinyin(h.simplified, { toneType: 'none' })));
      }
    }
    const en = english?.get(p.id);
    if (en) hay.add(strip(en));
    return { personId: p.id, haystack: [...hay].filter(Boolean) };
  });
}

export function search(index: SearchEntry[], query: string): string[] {
  const q = strip(query);
  if (!q) return [];
  return index
    .filter((e) => e.haystack.some((h) => h.includes(q)))
    .map((e) => e.personId);
}
