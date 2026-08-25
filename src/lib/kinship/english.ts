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
  if (!path || !path.length) return null;

  const first = path[0];
  const last = path[path.length - 1];

  // My own spouse: "your husband/wife" (not "husband's you")
  if (path.length === 1 && first.type === 'spouse') {
    const base = byGender(target.gender, 'husband', 'wife', 'spouse');
    const ended = g.spouses.get(meId)?.find((s) => s.id === targetId)?.ended;
    return ended ? `your ex-${base}` : `your ${base}`;
  }

  // Relative's spouse: "<blood term>'s husband/wife"
  if (last.type === 'spouse' && path.length >= 2) {
    const viaId = pathEndBefore(path, meId);
    const via = bloodTerm(g, meId, viaId, g.people.get(viaId)?.gender ?? null);
    if (via) return `${via}'s ${byGender(target.gender, 'husband', 'wife', 'spouse')}`;
  }

  // Spouse's relative: "husband's/wife's <blood term>"
  if (first.type === 'spouse') {
    const spouse = g.people.get(first.to);
    const rest = bloodTerm(g, first.to, targetId, target.gender);
    if (rest && spouse) {
      return `${byGender(spouse.gender, 'husband', 'wife', 'spouse')}'s ${rest}`;
    }
  }

  return null;
}

function pathEndBefore(path: Step[], startId: string): string {
  return path.length >= 2 ? path[path.length - 2].to : startId;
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
