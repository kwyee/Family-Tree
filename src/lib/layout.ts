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
  /**
   * For each person with an active fold (either direction): everyone that
   * person's folds hide, whether or not another fold hides them too. The size
   * is the card's "+N" count; membership tells search which folds to open.
   */
  hiddenBy: Map<string, Set<string>>;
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

export interface FamilyGraph {
  readonly parentsOf: ReadonlyMap<string, readonly string[]>;
  readonly childrenOf: ReadonlyMap<string, readonly string[]>;
  readonly spousesOf: ReadonlyMap<string, readonly string[]>;
  /** people recorded as male; breaks ties toward the father's side (see viewerChain) */
  readonly males?: ReadonlySet<string>;
  /** pairKey of every partnership that ended (divorce, separation) */
  readonly endedPairs?: ReadonlySet<string>;
}

export function buildFamilyGraph(
  people: readonly Person[],
  relationships: readonly Relationship[]
): FamilyGraph {
  const idSet = new Set(people.map((p) => p.id));
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const spousesOf = new Map<string, string[]>();
  const endedPairs = new Set<string>();
  const push = (m: Map<string, string[]>, k: string, v: string): void => {
    m.set(k, [...(m.get(k) ?? []), v]);
  };
  for (const r of relationships) {
    if (!idSet.has(r.person_a) || !idSet.has(r.person_b)) continue;
    if (r.type === 'parent' || r.type === 'adoptive_parent') {
      push(parentsOf, r.person_b, r.person_a);
      push(childrenOf, r.person_a, r.person_b);
    } else {
      push(spousesOf, r.person_a, r.person_b);
      push(spousesOf, r.person_b, r.person_a);
      if (r.ended) endedPairs.add(pairKey(r.person_a, r.person_b));
    }
  }
  const males = new Set(people.filter((p) => p.gender === 'male').map((p) => p.id));
  return { parentsOf, childrenOf, spousesOf, males, endedPairs };
}

const neighbours = (g: FamilyGraph, id: string): string[] => [
  ...(g.parentsOf.get(id) ?? []),
  ...(g.childrenOf.get(id) ?? []),
  ...(g.spousesOf.get(id) ?? []),
];

/** Strict descendants of `roots`, plus every descendant's spouses. */
function descendantsWithSpouses(g: FamilyGraph, roots: Iterable<string>): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  const stack = [...roots].flatMap((r) => g.childrenOf.get(r) ?? []);
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    out.add(n);
    for (const s of g.spousesOf.get(n) ?? []) out.add(s);
    stack.push(...(g.childrenOf.get(n) ?? []));
  }
  return out;
}

/** Smallest-first queue; equal keys come out in the order they went in. */
class MinHeap<T> {
  private items: { key: readonly number[]; seq: number; value: T }[] = [];
  private seq = 0;
  get size(): number {
    return this.items.length;
  }
  private before(i: number, j: number): boolean {
    const a = this.items[i]!;
    const b = this.items[j]!;
    for (let k = 0; k < a.key.length; k++) {
      if (a.key[k] !== b.key[k]) return a.key[k]! < b.key[k]!;
    }
    return a.seq < b.seq;
  }
  private swap(i: number, j: number): void {
    [this.items[i], this.items[j]] = [this.items[j]!, this.items[i]!];
  }
  push(key: readonly number[], value: T): void {
    this.items.push({ key, seq: this.seq++, value });
    for (let i = this.items.length - 1; i > 0; ) {
      const up = (i - 1) >> 1;
      if (!this.before(i, up)) break;
      this.swap(i, up);
      i = up;
    }
  }
  pop(): T | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (!top || !last || this.items.length === 0) return top?.value;
    this.items[0] = last;
    for (let i = 0; ; ) {
      const [l, r] = [2 * i + 1, 2 * i + 2];
      let best = i;
      if (l < this.items.length && this.before(l, best)) best = l;
      if (r < this.items.length && this.before(r, best)) best = r;
      if (best === i) break;
      this.swap(i, best);
      i = best;
    }
    return top.value;
  }
}

/**
 * The people a fold must leave visible so the viewer's line is never cut,
 * out of those in `hidden`:
 * - the path from the fold's owner to `viewer` that crosses the fewest hidden
 *   people (then the fewest spouse links, then the fewest steps); equal paths
 *   go through the father;
 * - both parents of every child on that path, so ancestors show as couples;
 * - the viewer's current spouses (not ex-spouses or ended partnerships).
 * Empty when there's no viewer, or none of these is hidden.
 */
export function viewerChain(
  g: FamilyGraph,
  owner: string,
  viewer: string | null | undefined,
  hidden: ReadonlySet<string>
): Set<string> {
  if (!viewer || hidden.size === 0) return new Set();
  const keep = new Set<string>();
  const finish = (): Set<string> => {
    for (const s of g.spousesOf.get(viewer) ?? []) {
      if (!g.endedPairs?.has(pairKey(viewer, s))) keep.add(s);
    }
    keep.delete(owner); // never part of its own fold
    return new Set([...keep].filter((n) => hidden.has(n)));
  };

  // Quick check: if the viewer is reachable without crossing anyone hidden,
  // the fold doesn't cut their line (the common case for most cards).
  if (!hidden.has(viewer)) {
    const seen = new Set([owner]);
    const stack = [owner];
    while (stack.length && !seen.has(viewer)) {
      for (const m of neighbours(g, stack.pop()!)) {
        if (seen.has(m) || hidden.has(m)) continue;
        seen.add(m);
        stack.push(m);
      }
    }
    if (seen.has(viewer)) return finish();
  }

  type Cost = readonly [number, number, number]; // hidden crossed, spouse links, steps
  const less = (a: Cost, b: Cost): boolean =>
    a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] < b[1] : a[2] < b[2];
  const fatherFirst = (ids: readonly string[]): string[] =>
    [...ids].sort((a, b) => Number(g.males?.has(b) ?? false) - Number(g.males?.has(a) ?? false));

  // Dijkstra; the queue breaks ties by insertion order, so fathers go first.
  const cost = new Map<string, Cost>([[owner, [0, 0, 0]]]);
  const prev = new Map<string, string>();
  const done = new Set<string>();
  const open = new MinHeap<string>();
  open.push([0, 0, 0], owner);
  while (open.size) {
    const n = open.pop()!;
    if (done.has(n)) continue;
    done.add(n);
    if (n === viewer) break;
    const c = cost.get(n)!;
    const steps: [string, boolean][] = [
      ...fatherFirst(g.parentsOf.get(n) ?? []).map((m): [string, boolean] => [m, false]),
      ...(g.childrenOf.get(n) ?? []).map((m): [string, boolean] => [m, false]),
      ...(g.spousesOf.get(n) ?? []).map((m): [string, boolean] => [m, true]),
    ];
    for (const [m, spouse] of steps) {
      if (done.has(m)) continue;
      const next: Cost = [c[0] + (hidden.has(m) ? 1 : 0), c[1] + (spouse ? 1 : 0), c[2] + 1];
      const cur = cost.get(m);
      if (cur && !less(next, cur)) continue;
      cost.set(m, next);
      prev.set(m, n);
      open.push(next, m);
    }
  }
  if (!done.has(viewer)) return finish(); // not connected to the owner at all

  const path = [viewer];
  for (let n = viewer; prev.has(n); ) {
    n = prev.get(n)!;
    path.push(n);
  }
  path.forEach((n) => keep.add(n));
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i]!, path[i + 1]!];
    // On a parent–child link, bring the child's other parent along too.
    const child = g.parentsOf.get(a)?.includes(b) ? a : g.parentsOf.get(b)?.includes(a) ? b : null;
    if (child) for (const par of g.parentsOf.get(child) ?? []) keep.add(par);
  }
  return finish();
}

/**
 * Descendants (and their spouses) hidden when `id` is collapsed downward,
 * except the line down to `viewer` (see viewerChain).
 */
export function foldDownSet(g: FamilyGraph, id: string, viewer?: string | null): Set<string> {
  const out = descendantsWithSpouses(g, [id]);
  out.delete(id);
  for (const n of viewerChain(g, id, viewer, out)) out.delete(n);
  return out;
}

/**
 * Who folding `p` upward hides: p's ancestors, everyone descended from them
 * (siblings, nieces, aunts, cousins) and all their spouses — but never p,
 * p's spouses, or p's own descendants and their spouses.
 *
 * Two refinements keep the rest of the tree intact:
 * - Linked elsewhere: someone stays visible if a spouse or parent of theirs is
 *   outside the folded family (e.g. p's sister married to p's husband's
 *   brother stays, with their children). It never runs upward, so her
 *   parents still fold.
 * - Stranded: if the fold splits the tree into pieces, the piece holding p
 *   and the piece holding `viewer` (whoever is looking) stay; other pieces,
 *   like an aunt's in-laws, fold too. With no viewer in view, the largest
 *   piece stands in for the rest of the tree.
 * - Viewer's line: the chain from p to the viewer stays (see viewerChain).
 */
export function foldUpSet(g: FamilyGraph, p: string, viewer?: string | null): Set<string> {
  const ancestors = new Set<string>();
  const up = [...(g.parentsOf.get(p) ?? [])];
  while (up.length) {
    const n = up.pop()!;
    if (ancestors.has(n)) continue;
    ancestors.add(n);
    up.push(...(g.parentsOf.get(n) ?? []));
  }
  if (ancestors.size === 0) return new Set();

  const keep = new Set([p, ...(g.spousesOf.get(p) ?? []), ...descendantsWithSpouses(g, [p])]);
  const folded = new Set<string>();
  for (const a of ancestors) {
    folded.add(a);
    for (const s of g.spousesOf.get(a) ?? []) folded.add(s);
  }
  for (const d of descendantsWithSpouses(g, ancestors)) folded.add(d);
  for (const k of keep) folded.delete(k);

  // Linked elsewhere: release anyone with a spouse or parent outside the fold.
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of folded) {
      const links = [...(g.spousesOf.get(n) ?? []), ...(g.parentsOf.get(n) ?? [])];
      if (links.some((m) => !folded.has(m))) {
        folded.delete(n);
        changed = true;
      }
    }
  }

  // Stranded: split what's left of p's component into pieces and keep only
  // p's piece and the viewer's (or, with no viewer there, the largest other).
  const reach = (start: string, blocked: ReadonlySet<string>): Set<string> => {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const n = queue.pop()!;
      for (const m of neighbours(g, n)) {
        if (seen.has(m) || blocked.has(m)) continue;
        seen.add(m);
        queue.push(m);
      }
    }
    return seen;
  };
  const pieces: Set<string>[] = [];
  const placed = new Set<string>();
  for (const n of reach(p, new Set())) {
    if (folded.has(n) || placed.has(n)) continue;
    const piece = reach(n, folded);
    piece.forEach((m) => placed.add(m));
    pieces.push(piece);
  }
  const largest = pieces.reduce<Set<string> | undefined>(
    (best, piece) => (!best || piece.size > best.size ? piece : best),
    undefined
  );
  const anchor = (viewer && pieces.find((piece) => piece.has(viewer))) || largest;
  for (const piece of pieces) {
    if (piece.has(p) || piece === anchor) continue;
    piece.forEach((n) => folded.add(n));
  }

  // Viewer's line: never fold away the path from p to whoever is looking.
  // Applied last, without re-running the rules above, so it adds only that.
  for (const n of viewerChain(g, p, viewer, folded)) folded.delete(n);
  return folded;
}

/**
 * Layered family-tree layout: spouses grouped into units, generations stacked
 * vertically, units ordered by barycenter sweeps, children pulled under parents.
 * `collapsed` hides all descendants of those people (and the descendants' spouses);
 * `foldedUp` hides their family of origin (see foldUpSet).
 */
export function computeLayout(
  people: Person[],
  relationships: Relationship[],
  collapsed: ReadonlySet<string>,
  foldedUp: ReadonlySet<string> = new Set(),
  /** whose view this is: their line never folds (see viewerChain), and it anchors
   *  which side of a split fold stays (see foldUpSet) */
  viewer: string | null = null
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

  const males = new Set(people.filter((p) => p.gender === 'male').map((p) => p.id));
  const endedPairs = new Set(
    [...spouseRel].filter(([, r]) => r.ended).map(([key]) => key)
  );
  const graph: FamilyGraph = { parentsOf, childrenOf, spousesOf, males, endedPairs };
  const hiddenBy = new Map<string, Set<string>>();
  const addHidden = (owner: string, set: ReadonlySet<string>): void => {
    const cur = hiddenBy.get(owner) ?? new Set<string>();
    set.forEach((n) => cur.add(n));
    hiddenBy.set(owner, cur);
  };

  // Downward: hide descendants (+ spouses). A collapsed person stays visible
  // even inside another downward collapse, so its Expand control is reachable.
  const hidden = new Set<string>();
  for (const root of collapsed) {
    const set = foldDownSet(graph, root, viewer);
    addHidden(root, set);
    set.forEach((n) => hidden.add(n));
  }
  collapsed.forEach((c) => hidden.delete(c));

  // Upward: hide family of origin. No exemption for fold owners here — a
  // folded sister inside her sibling's fold would otherwise float on her own.
  for (const p of foldedUp) {
    const set = foldUpSet(graph, p, viewer);
    addHidden(p, set);
    set.forEach((n) => hidden.add(n));
  }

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
    // Where m's line comes down from: their parents' union point when the parents
    // are a couple, otherwise each visible parent's centre.
    const parentCenters = (m: string): number[] => {
      const rel = parentsOf.get(m) ?? [];
      const [p1, p2] = rel;
      const union = rel.length === 2 && p1 && p2 ? spouseRel.get(pairKey(p1, p2)) : undefined;
      const pu = union ? unitOf.get(union.person_a) : undefined;
      const off = union && pu ? pu.unionOffsets.get(union.id) : undefined;
      if (pu && off) return [pu.x + off.x];
      return rel.map(memberCenter).filter((c): c is number => c !== null);
    };
    // Children line up under their parents' union point (so each marriage's children
    // sit under that marriage), parents over their children.
    const neighborsCenters = (u: Unit, dir: 'up' | 'down'): number[] =>
      u.members.flatMap((m) =>
        dir === 'up'
          ? parentCenters(m)
          : (childrenOf.get(m) ?? []).map(memberCenter).filter((c): c is number => c !== null)
      );
    // A plain couple sits with each spouse on their own family's side, so the two
    // families' lines come down from opposite sides instead of crossing over the
    // couple. Rows with remarriages keep their left-to-right marriage order.
    const orientCouple = (u: Unit): void => {
      const [a, b] = u.members;
      if (!b || u.members.length !== 2) return;
      const pull = (m: string, at: number): number =>
        parentCenters(m).reduce((sum, c) => sum + Math.abs(c - at), 0);
      const left = u.x + (u.offsets[0] ?? 0) + NODE_W / 2;
      const right = u.x + (u.offsets[1] ?? 0) + NODE_W / 2;
      // Both seats mirror each other and the union point stays in the middle,
      // so swapping the two members is the whole flip.
      if (pull(b, left) + pull(a, right) < pull(a, left) + pull(b, right)) u.members = [b, a];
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
          row.forEach(orientCouple);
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
        row.forEach(orientCouple);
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

  return { positions, hidden, unions, hiddenBy };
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
