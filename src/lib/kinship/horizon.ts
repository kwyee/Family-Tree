import type { KinGraph } from './graph';

/**
 * The set of people relevant to (and visible to) `meId`:
 *
 *   - my blood relatives (anyone reachable via parent/child edges only)
 *   - their spouses (terminal marriage hop — my aunt's husband, incl. divorced)
 *   - my own spouse's blood relatives (in-laws) and their spouses
 *
 * A marriage hop is only "transparent" as the first hop (my own marriage) or the
 * last hop (a relative's spouse) — never mid-path. So my aunt's husband is in the
 * horizon, but his blood family is not. The relation is symmetric: if they can't
 * see me, I can't see them.
 */
export function computeHorizon(g: KinGraph, meId: string): Set<string> {
  const out = new Set<string>([meId]);

  const closure = (starts: Iterable<string>, next: (id: string) => string[]): Set<string> => {
    const seen = new Set<string>(starts);
    const stack = [...seen];
    while (stack.length) {
      const n = stack.pop()!;
      for (const m of next(n)) {
        if (!seen.has(m)) {
          seen.add(m);
          stack.push(m);
        }
      }
    }
    return seen;
  };

  // Blood = share a common ancestor: climb up to all ancestors, then take all
  // their descendants. Never up-after-down — that's what would leak through a
  // blood relative's other parent into their side of the family.
  const blood = (start: string): Set<string> => {
    const ancestors = closure([start], (id) => g.parents.get(id) ?? []);
    return closure(ancestors, (id) => g.children.get(id) ?? []);
  };

  const addWithTerminalHops = (set: Set<string>) => {
    for (const id of set) {
      out.add(id);
      // Terminal hops: spouses (incl. divorced) and co-parents of blood relatives.
      for (const s of g.spouses.get(id) ?? []) out.add(s.id);
      for (const p of g.parents.get(id) ?? []) out.add(p);
    }
  };

  addWithTerminalHops(blood(meId));
  for (const s of g.spouses.get(meId) ?? []) {
    addWithTerminalHops(blood(s.id));
  }
  return out;
}
