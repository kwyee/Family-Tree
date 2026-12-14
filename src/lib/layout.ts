import type { Person, Relationship } from './types';

export const NODE_W = 190;
export const NODE_H = 96;
const UNIT_GAP = 48;
const GEN_GAP = 140;
const COMPONENT_GAP = 160;

export interface LayoutResult {
  positions: Map<string, { x: number; y: number }>;
  hidden: Set<string>;
}

interface Unit {
  members: [string, ...string[]]; // spouses laid out side by side (never empty)
  gen: number;
  x: number; // left edge
  order: number;
}

/**
 * Layered family-tree layout: spouses grouped into units, generations stacked
 * vertically, units ordered by barycenter sweeps, children pulled under parents.
 * `collapsed` hides all descendants of those people (and the descendants' spouses).
 */
export function computeLayout(
  people: Person[],
  relationships: Relationship[],
  collapsed: Set<string>
): LayoutResult {
  const ids = people.map((p) => p.id);
  const idSet = new Set(ids);
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const spousesOf = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) =>
    m.set(k, [...(m.get(k) ?? []), v]);

  for (const r of relationships) {
    if (!idSet.has(r.person_a) || !idSet.has(r.person_b)) continue;
    if (r.type === 'parent' || r.type === 'adoptive_parent') {
      push(parentsOf, r.person_b, r.person_a);
      push(childrenOf, r.person_a, r.person_b);
    } else {
      push(spousesOf, r.person_a, r.person_b);
      push(spousesOf, r.person_b, r.person_a);
    }
  }

  // Hide descendants of collapsed nodes (+ their spouses).
  const hidden = new Set<string>();
  for (const root of collapsed) {
    const stack = [...(childrenOf.get(root) ?? [])];
    while (stack.length) {
      const n = stack.pop()!;
      if (hidden.has(n)) continue;
      hidden.add(n);
      for (const s of spousesOf.get(n) ?? []) hidden.add(s);
      stack.push(...(childrenOf.get(n) ?? []));
    }
  }
  collapsed.forEach((c) => hidden.delete(c));

  const visible = ids.filter((id) => !hidden.has(id));
  const visSet = new Set(visible);

  // Generation assignment via constraint propagation per connected component.
  const gen = new Map<string, number>();
  const componentOf = new Map<string, number>();
  let componentCount = 0;
  for (const start of visible) {
    if (gen.has(start)) continue;
    const comp = componentCount++;
    gen.set(start, 0);
    componentOf.set(start, comp);
    const queue = [start];
    while (queue.length) {
      const n = queue.shift()!;
      const gn = gen.get(n)!;
      const visit = (m: string, gm: number) => {
        if (!visSet.has(m)) return;
        if (!gen.has(m)) {
          gen.set(m, gm);
          componentOf.set(m, comp);
          queue.push(m);
        }
      };
      for (const p of parentsOf.get(n) ?? []) visit(p, gn - 1);
      for (const c of childrenOf.get(n) ?? []) visit(c, gn + 1);
      for (const s of spousesOf.get(n) ?? []) visit(s, gn);
    }
  }

  // Couple units (union-find over spouse edges within same generation).
  const unitOf = new Map<string, Unit>();
  const units: Unit[] = [];
  const personIndex = new Map(people.map((p) => [p.id, p]));
  const byBirth = (a: string, b: string) => {
    const pa = personIndex.get(a)?.birth_date ?? '9999';
    const pb = personIndex.get(b)?.birth_date ?? '9999';
    return pa < pb ? -1 : pa > pb ? 1 : a.localeCompare(b);
  };

  for (const id of visible) {
    if (unitOf.has(id)) continue;
    const members: Unit['members'] = [id];
    for (const s of spousesOf.get(id) ?? []) {
      if (visSet.has(s) && !unitOf.has(s) && gen.get(s) === gen.get(id)) members.push(s);
    }
    members.sort(byBirth);
    const unit: Unit = { members, gen: gen.get(id)!, x: 0, order: units.length };
    units.push(unit);
    members.forEach((m) => unitOf.set(m, unit));
  }

  // Order units per generation within each component via barycenter sweeps.
  const compUnits = new Map<number, Map<number, Unit[]>>();
  for (const u of units) {
    const comp = componentOf.get(u.members[0])!;
    const gens = compUnits.get(comp) ?? new Map<number, Unit[]>();
    gens.set(u.gen, [...(gens.get(u.gen) ?? []), u]);
    compUnits.set(comp, gens);
  }

  const positions = new Map<string, { x: number; y: number }>();
  let componentOffset = 0;

  for (const gens of compUnits.values()) {
    const genKeys = [...gens.keys()].sort((a, b) => a - b);
    const unitWidth = (u: Unit) => u.members.length * NODE_W + (u.members.length - 1) * 8;

    // Initial in-generation order: by birth of first member.
    for (const k of genKeys) gens.get(k)!.sort((a, b) => byBirth(a.members[0], b.members[0]));

    const center = (u: Unit) => u.x + unitWidth(u) / 2;
    const assignX = (row: Unit[]) => {
      let x = 0;
      for (const u of row) {
        u.x = x;
        x += unitWidth(u) + UNIT_GAP;
      }
    };
    genKeys.forEach((k) => assignX(gens.get(k)!));

    const neighborsCenters = (u: Unit, dir: 'up' | 'down'): number[] => {
      const cs: number[] = [];
      for (const m of u.members) {
        const rel = dir === 'up' ? parentsOf.get(m) : childrenOf.get(m);
        for (const n of rel ?? []) {
          const nu = unitOf.get(n);
          if (nu) cs.push(center(nu));
        }
      }
      return cs;
    };

    for (let iter = 0; iter < 4; iter++) {
      const sweep = (keys: number[], dir: 'up' | 'down') => {
        for (const k of keys) {
          const row = gens.get(k)!;
          const scores = new Map<Unit, number>();
          row.forEach((u) => {
            const cs = neighborsCenters(u, dir);
            scores.set(u, cs.length ? cs.reduce((a, b) => a + b, 0) / cs.length : center(u));
          });
          row.sort((a, b) => scores.get(a)! - scores.get(b)!);
          assignX(row);
        }
      };
      sweep(genKeys.slice(1), 'up'); // order by parents, top to bottom
      sweep([...genKeys].reverse().slice(1), 'down'); // order by children, bottom to top
    }

    // Alignment pass: nudge each unit toward the mean of its parents/children
    // with a left-to-right non-overlap sweep.
    for (let iter = 0; iter < 3; iter++) {
      for (const k of genKeys) {
        const row = gens.get(k)!;
        for (const u of row) {
          const cs = [...neighborsCenters(u, 'up'), ...neighborsCenters(u, 'down')];
          if (cs.length) u.x = cs.reduce((a, b) => a + b, 0) / cs.length - unitWidth(u) / 2;
        }
        row.sort((a, b) => a.x - b.x);
        for (let i = 1; i < row.length; i++) {
          const prev = row[i - 1];
          const cur = row[i];
          if (!prev || !cur) continue;
          const minX = prev.x + unitWidth(prev) + UNIT_GAP;
          if (cur.x < minX) cur.x = minX;
        }
      }
    }

    // Emit positions, offset per component.
    let minX = Infinity;
    let maxX = -Infinity;
    for (const k of genKeys) {
      for (const u of gens.get(k)!) {
        minX = Math.min(minX, u.x);
        maxX = Math.max(maxX, u.x + unitWidth(u));
      }
    }
    const minGen = genKeys[0] ?? 0;
    for (const k of genKeys) {
      for (const u of gens.get(k)!) {
        u.members.forEach((m, i) => {
          positions.set(m, {
            x: componentOffset + u.x - minX + i * (NODE_W + 8),
            y: (k - minGen) * (NODE_H + GEN_GAP),
          });
        });
      }
    }
    componentOffset += maxX - minX + COMPONENT_GAP;
  }

  return { positions, hidden };
}
