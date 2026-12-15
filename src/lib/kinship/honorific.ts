import relationship from 'relationship.js';
import modes from 'relationship.js/mode';
import { pinyin } from 'pinyin-pro';
import ToJyutping from 'to-jyutping';
import * as OpenCC from 'opencc-js';
import type { KinGraph, Step } from './graph';
import { findPath } from './graph';
import { shortTitle } from './short';
import { bornBefore } from '../partialDate';

// Cantonese (广东/香港) kinship terms: 老窦, 阿爺, 阿嫲, 阿公, 阿婆, 舅父…
relationship.setMode('guangdong', modes.guangdong.data);

export const toTraditional = OpenCC.Converter({ from: 'cn', to: 'tw' });
export const toSimplified = OpenCC.Converter({ from: 'tw', to: 'cn' });

export interface Honorific {
  simplified: string;
  traditional: string;
  /** romanization: pinyin (Mandarin) or jyutping (Cantonese) */
  pinyin: string;
  /**
   * Set when this is a short title: the full term(s) it stands for, e.g. 表哥 ← 舅表哥.
   * Usually one; two when an unknown birth order made both 大舅 and 小舅 into 舅舅.
   */
  full?: readonly Honorific[];
}

/**
 * Convert a graph path into simplified-Chinese relationship chains like 爸爸的哥哥的儿子.
 *
 * Consecutive parent→child hops through a shared parent are collapsed into an explicit
 * sibling segment (哥哥/妹妹...) so relationship.js doesn't treat e.g.
 * 爸爸的爸爸的儿子的儿子 as possibly "my own brother". When relative age between the
 * siblings is unknown, both older/younger variants are produced (results get unioned).
 *
 * Returns [] if a gender needed along the path is unknown.
 */
export function pathToChains(g: KinGraph, meId: string, path: Step[]): string[] {
  // Options per segment; chains are the cartesian product.
  const segOptions: string[][] = [];
  let prevId = meId;
  for (let i = 0; i < path.length; i++) {
    const step = path[i];
    if (!step) break;
    const next = path[i + 1];
    // p --parent--> A --child--> B (B != p): B is p's sibling.
    if (step.type === 'parent' && next?.type === 'child' && next.to !== prevId) {
      const sib = g.people.get(next.to);
      const before = g.people.get(prevId);
      if (!sib?.gender) return [];
      const older = sib.gender === 'male' ? '哥哥' : '姐姐';
      const younger = sib.gender === 'male' ? '弟弟' : '妹妹';
      const sibOlder = before ? bornBefore(sib, before) : null;
      if (sibOlder !== null) {
        segOptions.push([sibOlder ? older : younger]);
      } else {
        segOptions.push([older, younger]);
      }
      prevId = next.to;
      i++; // consumed two steps
      continue;
    }
    const person = g.people.get(step.to);
    if (!person?.gender) return [];
    if (step.type === 'parent') segOptions.push([person.gender === 'male' ? '爸爸' : '妈妈']);
    else if (step.type === 'child') segOptions.push([person.gender === 'male' ? '儿子' : '女儿']);
    else segOptions.push([person.gender === 'male' ? '丈夫' : '妻子']);
    prevId = step.to;
  }

  let chains: string[] = [''];
  for (const options of segOptions) {
    const next: string[] = [];
    for (const c of chains)
      for (const o of options) next.push(c ? `${c}的${o}` : o);
    chains = next.slice(0, 8); // cap combinatorial growth
  }
  return chains;
}

const OLDER_YOUNGER_PAIRS: [string, string][] = [
  ['哥', '弟'],
  ['姐', '妹'],
  ['兄', '弟'],
  ['姊', '妹'],
];

/**
 * When results include both older/younger variants of the same term (e.g. 堂哥/堂弟)
 * and we know both birth dates for a same-generation relative, keep the right one.
 */
function disambiguateByAge(
  terms: string[],
  /** bornBefore(target, me): null when the birth dates can't tell */
  targetOlder: boolean | null,
  sameGeneration: boolean
): string[] {
  if (!sameGeneration || targetOlder === null || terms.length < 2) return terms;
  const drop = new Set<string>();
  for (const a of terms) {
    for (const b of terms) {
      if (a === b || a.length !== b.length) continue;
      const diff: number[] = [];
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff.push(i);
      if (diff.length !== 1) continue;
      const i = diff[0];
      if (i === undefined) continue;
      for (const [older, younger] of OLDER_YOUNGER_PAIRS) {
        if (a[i] === older && b[i] === younger) drop.add(targetOlder ? b : a);
      }
    }
  }
  const filtered = terms.filter((t) => !drop.has(t));
  return filtered.length ? filtered : terms;
}

/** A computed honorific plus the pre-override term key (for storage/lookups). */
export type DisplayHonorific = Honorific & { origKey: string };

/**
 * Given at least one hanzi form, derive the other script plus pinyin and jyutping.
 * Used by the per-tree override editor to auto-fill the remaining forms.
 */
export function fillHonorificForms(input: { traditional?: string; simplified?: string }): {
  traditional: string;
  simplified: string;
  pinyin: string;
  jyutping: string;
} {
  const traditional =
    input.traditional?.trim() || (input.simplified ? toTraditional(input.simplified.trim()) : '');
  const simplified =
    input.simplified?.trim() || (input.traditional ? toSimplified(input.traditional.trim()) : '');
  return {
    traditional,
    simplified,
    pinyin: simplified ? pinyin(simplified) : '',
    jyutping: traditional ? ToJyutping.getJyutpingText(traditional) : '',
  };
}

/**
 * The key a tree's overrides are stored under: the computed full term, so a family's
 * custom word keeps working whether short titles are on or off.
 */
export function overrideKey(h: Honorific): string {
  return h.full?.[0]?.simplified ?? h.simplified;
}

/** Replace a computed honorific with a tree's override, keeping the original key. */
export function applyHonorificOverride(
  h: Honorific,
  o: { traditional: string; simplified: string; pinyin: string; jyutping: string } | undefined,
  cantonese: boolean
): DisplayHonorific {
  const origKey = overrideKey(h);
  if (!o) return { ...h, origKey };
  return {
    simplified: o.simplified || h.simplified,
    traditional: o.traditional || h.traditional,
    pinyin: (cantonese ? o.jyutping : o.pinyin) || h.pinyin,
    ...(h.full ? { full: h.full } : {}),
    origKey,
  };
}

/**
 * Swap computed terms for their everyday short titles (see ./short.ts), keeping the
 * full term on `full`. Terms that shorten to the same word merge into one entry.
 */
export function shortenHonorifics(hs: readonly Honorific[], cantonese: boolean): Honorific[] {
  const out: Honorific[] = [];
  for (const h of hs) {
    const short = shortTitle(h.simplified, cantonese);
    const existing = out.findIndex((o) => o.simplified === short);
    if (short === h.simplified) {
      if (existing === -1) out.push(h);
      continue;
    }
    const prev = existing === -1 ? undefined : out[existing];
    if (prev) {
      // A term that is already its own short title covers this one as is.
      if (prev.full) out[existing] = { ...prev, full: [...prev.full, h] };
    } else {
      out.push({ ...toHonorific(short, cantonese), full: [h] });
    }
  }
  return out;
}

export function toHonorific(simplified: string, cantonese = false): Honorific {
  const traditional = toTraditional(simplified);
  return {
    simplified,
    traditional,
    pinyin: cantonese ? ToJyutping.getJyutpingText(traditional) : pinyin(simplified),
  };
}

/** Run relationship.js over each chain and union the resulting terms. */
function chainsToTerms(
  chains: string[],
  meGender: 'male' | 'female' | null,
  cantonese: boolean
): string[] {
  const sex = meGender === 'female' ? 0 : 1;
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const chain of chains) {
    let result: string[] = [];
    try {
      result = relationship({ text: chain, sex, mode: cantonese ? 'guangdong' : 'default' }) ?? [];
    } catch {
      // ignore malformed chains
    }
    for (const t of result) {
      if (t !== '自己' && !seen.has(t)) {
        seen.add(t);
        terms.push(t);
      }
    }
  }
  return terms;
}

/** Compute the Chinese honorific(s) "me" uses to address `target`. Pass `precomputedPath` (from findPathsFrom) to skip path-finding. `cantonese` switches to Cantonese (广东话) terms with jyutping. */
export function computeHonorifics(
  g: KinGraph,
  meId: string,
  targetId: string,
  precomputedPath?: Step[],
  cantonese = false
): Honorific[] {
  const me = g.people.get(meId);
  const target = g.people.get(targetId);
  if (!me || !target) return [];
  if (meId === targetId) return [toHonorific('自己', cantonese)];

  const path = precomputedPath ?? findPath(g, meId, targetId);
  if (!path) return [];

  // Step-parent: relationship.js labels 爸爸的妻子 as plain 妈妈, which is wrong
  // when she isn't actually my parent. Detect "reached only as my parent's spouse"
  // and use 继母/继父 instead (deeper generations just drop the false blood term).
  const last = path[path.length - 1];
  if (last?.type === 'spouse' && path.at(-2)?.type === 'parent') {
    const prevId = path.at(-3)?.to ?? meId;
    const isRealParent = (g.parents.get(prevId) ?? []).includes(targetId);
    if (!isRealParent && path.length === 2) {
      const t = target.gender === 'female' ? '继母' : target.gender === 'male' ? '继父' : null;
      return t ? [toHonorific(t, cantonese)] : [];
    }
    if (!isRealParent) {
      const chains = pathToChains(g, meId, path);
      const filtered = chainsToTerms(chains, me.gender, cantonese).filter(
        (x) => !['妈妈', '爸爸', '母亲', '父亲'].includes(x)
      );
      return filtered.slice(0, 3).map((t) => toHonorific(t, cantonese));
    }
  }

  const chains = pathToChains(g, meId, path);
  if (!chains.length) return [];

  let terms = chainsToTerms(chains, me.gender, cantonese);
  if (!terms.length) return [];

  const ups = path.filter((s) => s.type === 'parent').length;
  const downs = path.filter((s) => s.type === 'child').length;
  terms = disambiguateByAge(terms, bornBefore(target, me), ups === downs);

  return terms.slice(0, 3).map((t) => toHonorific(t, cantonese));
}
