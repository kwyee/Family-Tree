import type { Person, Relationship } from './types';

export const NODE_W = 190;
export const NODE_H = 96;
const UNIT_GAP = 48;
const GEN_GAP = 140;
const COMPONENT_GAP = 160;
/** Gap between a plain couple: room for the union point the children hang from. */
export const COUPLE_GAP = 32;
/** Gap that carries a label: divorce, remarriage, or a far spouse's union point. */
export const LABELLED_GAP = 104;

/**
 * Where a couple's line meets and their children hang from: the middle of the gap
 * between them. `adjacent` is false when other spouses sit between the two (a third
 * marriage); the line then runs over the cards in between to reach this point, which
 * sits in the gap next to the farther spouse.
 */
export interface UnionPoint {
  x: number;
  y: number;
  adjacent: boolean;
}

export interface LayoutResult {
  positions: Map<string, { x: number; y: number }>;
  hidden: Set<string>;
  /** keyed by the marriage/partner relationship id */
  unions: Map<string, UnionPoint>;
}

interface Unit {
  members: [string, ...string[]]; // spouses laid out side by side (never empty)
  offsets: number[]; // left edge of each member, relative to the unit
  width: number;
  /** union point x relative to the unit, keyed by relationship id */
  unionOffsets: Map<string, { x: number; adjacent: boolean }>;
  gen: number;
  x: number; // left edge
  order: number;
}

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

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
  const spouseRel = new Map<string, Relationship>(); // by pairKey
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
      spouseRel.set(pairKey(r.person_a, r.person_b), r);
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
    // Everyone linked by marriage on this row (a widow's second husband, his first
    // wife, …) shares one unit so their lines never cross other people.
    const g = gen.get(id)!;
    const comp = new Set([id]);
    const stack = [id];
    while (stack.length) {
      const n = stack.pop()!;
      for (const s of spousesOf.get(n) ?? []) {
        if (visSet.has(s) && !unitOf.has(s) && !comp.has(s) && gen.get(s) === g) {
          comp.add(s);
          stack.push(s);
        }
      }
    }
    const members = orderSpouseChain(comp, spousesOf, spouseRel, byBirth);
    const unit = buildUnit(members, g, spousesOf, spouseRel, comp);
    unit.order = units.length;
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
  const unions = new Map<string, UnionPoint>();
  let componentOffset = 0;

  for (const gens of compUnits.values()) {
    const genKeys = [...gens.keys()].sort((a, b) => a - b);
    const unitWidth = (u: Unit) => u.width;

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

    const memberCenter = (id: string): number | null => {
      const nu = unitOf.get(id);
      if (!nu) return null;
      return nu.x + (nu.offsets[nu.members.indexOf(id)] ?? 0) + NODE_W / 2;
    };
    // Children line up under their parents' union point (so each marriage's children
    // sit under that marriage), parents over their children.
    const neighborsCenters = (u: Unit, dir: 'up' | 'down'): number[] => {
      const cs: number[] = [];
      for (const m of u.members) {
        const rel = (dir === 'up' ? parentsOf.get(m) : childrenOf.get(m)) ?? [];
        const [p1, p2] = rel;
        const union =
          dir === 'up' && rel.length === 2 && p1 && p2
            ? spouseRel.get(pairKey(p1, p2))
            : undefined;
        const pu = union ? unitOf.get(union.person_a) : undefined;
        const off = union && pu ? pu.unionOffsets.get(union.id) : undefined;
        if (pu && off) {
          cs.push(pu.x + off.x);
          continue;
        }
        for (const n of rel) {
          const c = memberCenter(n);
          if (c !== null) cs.push(c);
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
        const y = (k - minGen) * (NODE_H + GEN_GAP);
        u.members.forEach((m, i) => {
          positions.set(m, { x: componentOffset + u.x - minX + (u.offsets[i] ?? 0), y });
        });
        for (const [relId, off] of u.unionOffsets) {
          unions.set(relId, {
            x: componentOffset + u.x - minX + off.x,
            y: y + NODE_H / 2,
            adjacent: off.adjacent,
          });
        }
      }
    }
    componentOffset += maxX - minX + COMPONENT_GAP;
  }

  return { positions, hidden, unions };
}

/**
 * Order one row of spouses ("middle seat"): the person with the most marriages sits in
 * the middle, their first marriage to the left and later ones to the right. Each
 * spouse's own other marriages continue outward on their side, so a chain like
 * first husband – widow – second husband – his second wife reads left to right.
 * Marriages are ordered by start date, falling back to the spouse's birth date.
 */
function orderSpouseChain(
  comp: ReadonlySet<string>,
  spousesOf: ReadonlyMap<string, string[]>,
  spouseRel: ReadonlyMap<string, Relationship>,
  byBirth: (a: string, b: string) => number
): [string, ...string[]] {
  const ids = [...comp];
  const spousesIn = (m: string): string[] => (spousesOf.get(m) ?? []).filter((s) => comp.has(s));
  const sortedRoots = [...ids].sort(
    (a, b) => spousesIn(b).length - spousesIn(a).length || byBirth(a, b)
  );
  const root = sortedRoots[0];
  if (!root) throw new Error('empty spouse unit');
  if (ids.length === 1) return [root];

  const marriageKey = (m: string, s: string): string =>
    spouseRel.get(pairKey(m, s))?.start_date ?? '';
  const byMarriage = (m: string) => (a: string, b: string): number => {
    const ka = marriageKey(m, a);
    const kb = marriageKey(m, b);
    // Undated marriages fall back to birth order, after dated ones.
    if (ka && kb && ka !== kb) return ka < kb ? -1 : 1;
    if (ka && !kb) return -1;
    if (!ka && kb) return 1;
    return byBirth(a, b);
  };

  const placed = new Set<string>([root]);
  const take = (m: string): string[] => {
    const next = spousesIn(m).filter((s) => !placed.has(s)).sort(byMarriage(m));
    next.forEach((s) => placed.add(s));
    return next;
  };
  // Outward sequence from m on one side (m itself excluded).
  const outward = (m: string): string[] => take(m).flatMap((s) => [s, ...outward(s)]);

  const rootSpouses = take(root);
  const [first, ...later] = rootSpouses;
  const left = rootSpouses.length >= 2 && first ? [first, ...outward(first)].reverse() : [];
  const right = (rootSpouses.length >= 2 ? later : rootSpouses).flatMap((s) => [
    s,
    ...outward(s),
  ]);
  const order = [...left, root, ...right];
  // Anything unreachable (shouldn't happen: comp is spouse-connected) goes last.
  for (const id of ids) if (!order.includes(id)) order.push(id);
  return order as [string, ...string[]];
}

function buildUnit(
  members: [string, ...string[]],
  gen: number,
  spousesOf: ReadonlyMap<string, string[]>,
  spouseRel: ReadonlyMap<string, Relationship>,
  comp: ReadonlySet<string>
): Unit {
  const spouseCount = (m: string): number =>
    (spousesOf.get(m) ?? []).filter((s) => comp.has(s)).length;
  const gaps: number[] = [];
  for (let i = 0; i + 1 < members.length; i++) {
    const a = members[i]!;
    const b = members[i + 1]!;
    const r = spouseRel.get(pairKey(a, b));
    const plain = !!r && !r.ended && spouseCount(a) === 1 && spouseCount(b) === 1;
    gaps.push(plain ? COUPLE_GAP : LABELLED_GAP);
  }
  const offsets: number[] = [0];
  gaps.forEach((g, i) => offsets.push((offsets[i] ?? 0) + NODE_W + g));
  const width = (offsets[offsets.length - 1] ?? 0) + NODE_W;

  // Union point of each marriage in this row.
  const root = members.reduce((best, m) => (spouseCount(m) > spouseCount(best) ? m : best));
  const rootIdx = members.indexOf(root);
  const gapMid = (left: number): number =>
    (offsets[left] ?? 0) + NODE_W + (gaps[left] ?? 0) / 2;
  const unionOffsets = new Map<string, { x: number; adjacent: boolean }>();
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const r = spouseRel.get(pairKey(members[i]!, members[j]!));
      if (!r) continue;
      if (j === i + 1) {
        unionOffsets.set(r.id, { x: gapMid(i), adjacent: true });
      } else {
        // Sit next to whichever spouse is farther from the middle seat.
        const farIsLeft = Math.abs(i - rootIdx) > Math.abs(j - rootIdx);
        unionOffsets.set(r.id, { x: gapMid(farIsLeft ? i : j - 1), adjacent: false });
      }
    }
  }
  return { members, offsets, width, unionOffsets, gen, x: 0, order: 0 };
}
