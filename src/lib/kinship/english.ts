import type { KinGraph, Step } from './graph';
import { ancestorDepths, findPath } from './graph';
import type { Gender } from '../types';

const ORDINALS = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times'];

function greats(n: number, base: string): string {
  return 'great-'.repeat(Math.max(0, n)) + base;
}

function byGender(g: Gender | null, male: string, female: string, neutral: string): string {
  return g === 'male' ? male : g === 'female' ? female : neutral;
}

/**
 * English kinship phrase from `me` to `target` using blood relationship terminology,
 * including "Nth cousin M times removed" for collateral relatives.
 */
export function englishKinship(
  g: KinGraph,
  meId: string,
  targetId: string,
  precomputedPath?: Step[]
): string | null {
  if (meId === targetId) return 'you';
  const target = g.people.get(targetId);
  if (!target) return null;

  const blood = bloodTerm(g, meId, targetId, target.gender);
  if (blood) return blood;

  // Not pure blood — analyze the path for spouse hops.
  const path = precomputedPath ?? findPath(g, meId, targetId);
  const first = path?.[0];
  if (!path || !first) return null;

  // My own spouse: "your husband/wife" (not "husband's you")
  if (path.length === 1 && first.type === 'spouse') {
    const base = byGender(target.gender, 'husband', 'wife', 'spouse');
    const ended = g.spouses.get(meId)?.find((s) => s.id === targetId)?.ended;
    return ended ? `your ex-${base}` : `your ${base}`;
  }

  // General affinal phrasing: split the path at spouse hops and name each
  // blood run relative to the segment start, e.g. aunt + husband + father
  // → "aunt's husband's father". Covers "uncle's wife", "wife's mother",
  // "father's wife" and deeper chains alike.
  const parts: string[] = [];
  let cur = meId;
  let i = 0;
  while (i < path.length) {
    let j = i;
    while (j < path.length && path[j]?.type !== 'spouse') j++;
    const endId = j > i ? path[j - 1]?.to : undefined;
    if (endId) {
      const term = bloodTerm(g, cur, endId, g.people.get(endId)?.gender ?? null);
      if (!term) return null;
      parts.push(term);
      cur = endId;
    }
    const hop = path[j];
    if (hop) {
      const spouse = g.people.get(hop.to);
      parts.push(byGender(spouse?.gender ?? null, 'husband', 'wife', 'spouse'));
      cur = hop.to;
      j++;
    }
    i = j;
  }
  // Beyond three segments the phrase stops being useful ("aunt's husband's
  // father's brother" territory) — show nothing instead.
  if (parts.length === 0 || parts.length > 3) return null;
  return parts.join("'s ");
}

/** Blood-only English term (null when not blood-related within reach). */
function bloodTerm(g: KinGraph, meId: string, targetId: string, gender: Gender | null): string | null {
  if (meId === targetId) return 'you';
  const myAnc = ancestorDepths(g, meId);
  const targetAnc = ancestorDepths(g, targetId);

  // Direct line
  if (myAnc.has(targetId)) {
    const d = myAnc.get(targetId)!;
    if (d === 1) return byGender(gender, 'father', 'mother', 'parent');
    return greats(d - 2, byGender(gender, 'grandfather', 'grandmother', 'grandparent'));
  }
  if (targetAnc.has(meId)) {
    const d = targetAnc.get(meId)!;
    if (d === 1) return byGender(gender, 'son', 'daughter', 'child');
    return greats(d - 2, byGender(gender, 'grandson', 'granddaughter', 'grandchild'));
  }

  // Common ancestor
  let best: { d1: number; d2: number } | null = null;
  for (const [anc, d1] of myAnc) {
    const d2 = targetAnc.get(anc);
    if (d2 === undefined) continue;
    if (!best || d1 + d2 < best.d1 + best.d2) best = { d1, d2 };
  }
  if (!best) return null;
  const { d1, d2 } = best;

  if (d1 === 1 && d2 === 1) return byGender(gender, 'brother', 'sister', 'sibling');
  if (d2 === 1) {
    // target is a sibling of an ancestor
    const base = byGender(gender, 'uncle', 'aunt', 'pibling');
    return d1 === 2 ? base : greats(d1 - 2, base);
  }
  if (d1 === 1) {
    // target descends from my sibling
    const base = byGender(gender, 'nephew', 'niece', 'nibling');
    return d2 === 2 ? base : greats(d2 - 2, base);
  }

  const degree = Math.min(d1, d2) - 1;
  const removed = Math.abs(d1 - d2);
  const cousin = `${ORDINALS[Math.min(degree, ORDINALS.length - 1)]} cousin`;
  return removed === 0 ? cousin : `${cousin} ${TIMES[Math.min(removed, TIMES.length - 1)]} removed`;
}
