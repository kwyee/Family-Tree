import type { Edge } from '@xyflow/react';
import type { Gender, Person, Relationship } from './types';
import { LABELLED_GAP, NODE_H, NODE_W, type LayoutResult } from './layout';
import { isDeceased } from './partialDate';

/**
 * Tree lines as React Flow edges. Couples get one 'couple' edge through their union
 * point; children whose two parents share a union get one 'unionChild' edge hanging
 * from it, so each marriage's children read as theirs. Everything else keeps the
 * plain per-parent lines.
 */

export type CoupleStatus = 'current' | 'divorced' | 'widowed';

export type CoupleEdgeData = {
  path: string;
  status: CoupleStatus;
  unionX: number;
  unionY: number;
  /** stacked above the union point, top first; empty in a plain couple's narrow gap */
  labels: string[];
};

export type UnionChildEdgeData = {
  unionX: number;
  unionY: number;
  /** height of the horizontal run; staggered so two families' runs never share one */
  busY: number;
  adoptive: boolean;
};

/**
 * A line from one parent (not part of a couple on record) down to a child. Drawn
 * from the live card positions, so it follows cards as they move; `lift` raises its
 * horizontal run above the middle of the gap, staggered like a union's run.
 */
export type ParentChildEdgeData = {
  lift: number;
  adoptive: boolean;
};

const BUS_STEP = 22;

const isCouple = (r: Relationship): boolean => r.type === 'marriage' || r.type === 'partner';
const year = (d: string | null): string => (d ? d.slice(0, 4) : '');

/**
 * Widowed only when it explains something: the spouse who outlived the other went on
 * to another marriage. Otherwise (e.g. grandparents who both died) the line stays a
 * normal marriage line.
 */
export function coupleStatus(
  r: Relationship,
  a: Person,
  b: Person,
  coupleCount: (id: string) => number
): { status: CoupleStatus; widowedYear: string } {
  if (r.ended) return { status: 'divorced', widowedYear: '' };
  const deadA = isDeceased(a);
  const deadB = isDeceased(b);
  if (!deadA && !deadB) return { status: 'current', widowedYear: '' };
  // The first to die; with both deceased, compare dates (unknown order → no label).
  let first: Person;
  if (deadA && deadB) {
    if (a.death_date === b.death_date) return { status: 'current', widowedYear: '' };
    first = (a.death_date ?? '') < (b.death_date ?? '') ? a : b;
  } else {
    first = deadA ? a : b;
  }
  const survivor = first === a ? b : a;
  return coupleCount(survivor.id) > 1
    ? { status: 'widowed', widowedYear: year(first.death_date) }
    : { status: 'current', widowedYear: '' };
}

function exLabel(gender: Gender | null, type: Relationship['type']): string {
  if (type === 'partner' || !gender) return '前任';
  return gender === 'male' ? '前夫' : '前妻';
}

/** "前夫"/"前妻" for people whose only marriages ended (divorce), keyed by person id. */
export function exBadges(
  people: readonly Person[],
  rels: readonly Relationship[]
): Map<string, string> {
  const byId = new Map(people.map((p) => [p.id, p]));
  const ended = new Map<string, Relationship>();
  const current = new Set<string>();
  for (const r of rels) {
    if (!isCouple(r) || !byId.has(r.person_a) || !byId.has(r.person_b)) continue;
    for (const id of [r.person_a, r.person_b]) {
      if (r.ended) ended.set(id, r);
      else current.add(id);
    }
  }
  const out = new Map<string, string>();
  for (const [id, r] of ended) {
    const p = byId.get(id);
    if (p && !current.has(id)) out.set(id, exLabel(p.gender, r.type));
  }
  return out;
}

export function buildEdges(
  people: readonly Person[],
  rels: readonly Relationship[],
  layout: Pick<LayoutResult, 'positions' | 'unions'>
): Edge[] {
  const byId = new Map(people.map((p) => [p.id, p]));
  const pos = layout.positions;
  const out: Edge[] = [];

  const coupleCount = new Map<string, number>();
  for (const r of rels) {
    if (!isCouple(r)) continue;
    for (const id of [r.person_a, r.person_b]) coupleCount.set(id, (coupleCount.get(id) ?? 0) + 1);
  }
  const unionByPair = new Map<string, { rel: Relationship; x: number; y: number }>();
  const pk = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

  for (const r of rels) {
    if (!isCouple(r)) continue;
    const a = byId.get(r.person_a);
    const b = byId.get(r.person_b);
    const pa = pos.get(r.person_a);
    const pb = pos.get(r.person_b);
    if (!a || !b || !pa || !pb) continue;
    const [left, right] = pa.x <= pb.x ? [r.person_a, r.person_b] : [r.person_b, r.person_a];
    const pl = pos.get(left)!;
    const pr = pos.get(right)!;
    const u = layout.unions.get(r.id);
    const { status, widowedYear } = coupleStatus(r, a, b, (id) => coupleCount.get(id) ?? 0);

    if (!u) {
      // Spouses on different rows (unusual data): a plain straight line, as before.
      out.push({
        id: r.id,
        source: left,
        target: right,
        sourceHandle: 'rs',
        targetHandle: 'lt',
        type: 'straight',
        style: {
          stroke: status === 'current' ? 'var(--tree-spouse-edge)' : 'var(--tree-edge)',
          strokeWidth: 2,
        },
      });
      continue;
    }
    unionByPair.set(pk(r.person_a, r.person_b), { rel: r, x: u.x, y: u.y });

    const cy = pl.y + NODE_H / 2;
    let path: string;
    if (u.adjacent) {
      path = `M ${pl.x + NODE_W} ${cy} H ${pr.x}`;
    } else {
      // The farther spouse is the one whose card edge borders the union point's gap.
      const farIsRight = pr.x > u.x;
      const far = farIsRight ? pr : pl;
      const near = farIsRight ? pl : pr;
      // Leave the near card from its top, off-centre so it doesn't meet its parent line.
      const startX = near.x + NODE_W * (farIsRight ? 0.75 : 0.25);
      const overY = near.y - 18;
      const endX = farIsRight ? far.x : far.x + NODE_W;
      path = `M ${startX} ${near.y} V ${overY} H ${u.x} V ${u.y} H ${endX}`;
    }

    const gap = pr.x - (pl.x + NODE_W);
    const roomy = !u.adjacent || gap >= LABELLED_GAP;
    const labels: string[] = [];
    if (roomy) {
      if (r.start_date) labels.push(`m. ${year(r.start_date)}`);
      if (status === 'divorced') labels.push(`离婚 div.${r.end_date ? ` ${year(r.end_date)}` : ''}`);
      if (status === 'widowed') labels.push(`widowed${widowedYear ? ` ${widowedYear}` : ''}`);
    }
    const data: CoupleEdgeData = { path, status, unionX: u.x, unionY: u.y, labels };
    out.push({ id: r.id, source: left, target: right, type: 'couple', data });
  }

  // Parent lines: one per child from the union when both parents share one.
  const parentRels = new Map<string, Relationship[]>();
  for (const r of rels) {
    if (r.type !== 'parent' && r.type !== 'adoptive_parent') continue;
    if (!pos.has(r.person_a) || !pos.has(r.person_b)) continue;
    parentRels.set(r.person_b, [...(parentRels.get(r.person_b) ?? []), r]);
  }
  const unionKids = new Map<string, KidGroup>();
  const soloKids = new Map<string, KidGroup>(); // keyed by parent id
  for (const [child, prs] of parentRels) {
    const [r1, r2] = prs;
    const union =
      prs.length === 2 && r1 && r2 && r1.type === r2.type
        ? unionByPair.get(pk(r1.person_a, r2.person_a))
        : undefined;
    if (union && r1) {
      const entry = unionKids.get(union.rel.id) ?? {
        kind: 'union',
        x: union.x,
        y: union.y,
        rowY: union.y - NODE_H / 2,
        kids: [],
      };
      entry.kids.push([r1, child]);
      unionKids.set(union.rel.id, entry);
      continue;
    }
    for (const r of prs) {
      const p = pos.get(r.person_a)!;
      const entry = soloKids.get(r.person_a) ?? {
        kind: 'solo',
        x: p.x + NODE_W / 2,
        y: p.y + NODE_H,
        rowY: p.y,
        kids: [],
      };
      entry.kids.push([r, child]);
      soloKids.set(r.person_a, entry);
    }
  }
  out.push(...childEdges([...unionKids.values(), ...soloKids.values()], pos));
  return out;
}

/**
 * Children hanging from one point: a couple's union point, or a single parent's
 * card bottom when the other parent isn't on record as their partner.
 */
type KidGroup = {
  kind: 'union' | 'solo';
  x: number;
  y: number;
  /** top of the parents' cards; groups on the same row share height tracks */
  rowY: number;
  kids: [Relationship, string][];
};

/**
 * One line per child from their group's point. Each group's horizontal run gets its
 * own height (greedy interval tracks per row) so two families' runs never overlap and
 * read as one: a first and a second marriage, or two single parents whose children
 * sit side by side.
 */
function childEdges(groups: readonly KidGroup[], pos: LayoutResult['positions']): Edge[] {
  const spans = groups.map((g) => {
    const xs = [g.x, ...g.kids.map(([, c]) => (pos.get(c)?.x ?? 0) + NODE_W / 2)];
    return { g, lo: Math.min(...xs), hi: Math.max(...xs) };
  });
  const rows = new Map<number, typeof spans>();
  for (const s of spans) rows.set(s.g.rowY, [...(rows.get(s.g.rowY) ?? []), s]);

  const out: Edge[] = [];
  for (const row of rows.values()) {
    row.sort((a, b) => a.lo - b.lo);
    const trackEnds: number[] = [];
    for (const { g, lo, hi } of row) {
      let track = trackEnds.findIndex((end) => end < lo - 8);
      if (track === -1) track = trackEnds.length;
      trackEnds[track] = hi;
      const lift = track * BUS_STEP;
      for (const [r, child] of g.kids) {
        const adoptive = r.type === 'adoptive_parent';
        if (g.kind === 'solo') {
          const data: ParentChildEdgeData = { lift, adoptive };
          out.push({
            id: r.id,
            source: r.person_a,
            target: child,
            sourceHandle: 'b',
            targetHandle: 't',
            type: 'parentChild',
            data,
          });
          continue;
        }
        // Halfway down the gap between the rows, where a single parent's run sits
        // too, so both kinds share one set of tracks.
        const childTop = pos.get(child)?.y ?? g.y;
        const data: UnionChildEdgeData = {
          unionX: g.x,
          unionY: g.y,
          busY: (g.rowY + NODE_H + childTop) / 2 - lift,
          adoptive,
        };
        out.push({ id: r.id, source: r.person_a, target: child, targetHandle: 't', type: 'unionChild', data });
      }
    }
  }
  return out;
}
