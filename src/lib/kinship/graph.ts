import type { Person, Relationship } from '../types';

export type StepType = 'parent' | 'child' | 'spouse';

export interface Step {
  type: StepType;
  to: string;
}

export interface KinGraph {
  people: Map<string, Person>;
  parents: Map<string, string[]>; // child -> parents
  children: Map<string, string[]>; // parent -> children
  spouses: Map<string, { id: string; ended: boolean }[]>;
}

export function buildGraph(people: Person[], relationships: Relationship[]): KinGraph {
  const g: KinGraph = {
    people: new Map(people.map((p) => [p.id, p])),
    parents: new Map(),
    children: new Map(),
    spouses: new Map(),
  };
  const push = <T>(m: Map<string, T[]>, k: string, v: T) => {
    const arr = m.get(k) ?? [];
    arr.push(v);
    m.set(k, arr);
  };
  for (const r of relationships) {
    if (!g.people.has(r.person_a) || !g.people.has(r.person_b)) continue;
    if (r.type === 'parent' || r.type === 'adoptive_parent') {
      push(g.parents, r.person_b, r.person_a);
      push(g.children, r.person_a, r.person_b);
    } else {
      push(g.spouses, r.person_a, { id: r.person_b, ended: r.ended });
      push(g.spouses, r.person_b, { id: r.person_a, ended: r.ended });
    }
  }
  return g;
}

/**
 * Dijkstra shortest path from `from` to `to`. Blood edges (parent/child) cost 1,
 * spouse edges cost 1.5 (2.5 if ended) so blood paths are preferred when available.
 */
export function findPath(g: KinGraph, from: string, to: string, maxSteps = 8): Step[] | null {
  if (from === to) return [];
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, Step & { from: string }>();
  const visited = new Set<string>();
  const queue: [number, string][] = [[0, from]];

  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, node] = queue.shift()!;
    if (visited.has(node)) continue;
    visited.add(node);
    if (node === to) break;
    if (d >= maxSteps) continue;

    const neighbors: { step: Step; cost: number }[] = [];
    for (const p of g.parents.get(node) ?? [])
      neighbors.push({ step: { type: 'parent', to: p }, cost: 1 });
    for (const c of g.children.get(node) ?? [])
      neighbors.push({ step: { type: 'child', to: c }, cost: 1 });
    for (const s of g.spouses.get(node) ?? [])
      neighbors.push({ step: { type: 'spouse', to: s.id }, cost: s.ended ? 2.5 : 1.5 });

    for (const { step, cost } of neighbors) {
      const nd = d + cost;
      if (nd < (dist.get(step.to) ?? Infinity)) {
        dist.set(step.to, nd);
        prev.set(step.to, { ...step, from: node });
        queue.push([nd, step.to]);
      }
    }
  }

  if (!prev.has(to)) return null;
  const path: Step[] = [];
  let cur = to;
  while (cur !== from) {
    const p = prev.get(cur)!;
    path.unshift({ type: p.type, to: cur });
    cur = p.from;
  }
  return path.length <= maxSteps ? path : null;
}

/** Single-source shortest paths from `from` to every reachable person (same costs as findPath). */
export function findPathsFrom(g: KinGraph, from: string, maxSteps = 8): Map<string, Step[]> {
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, Step & { from: string }>();
  const visited = new Set<string>();
  const queue: [number, string][] = [[0, from]];

  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, node] = queue.shift()!;
    if (visited.has(node)) continue;
    visited.add(node);
    if (d >= maxSteps) continue;

    const neighbors: { step: Step; cost: number }[] = [];
    for (const p of g.parents.get(node) ?? [])
      neighbors.push({ step: { type: 'parent', to: p }, cost: 1 });
    for (const c of g.children.get(node) ?? [])
      neighbors.push({ step: { type: 'child', to: c }, cost: 1 });
    for (const s of g.spouses.get(node) ?? [])
      neighbors.push({ step: { type: 'spouse', to: s.id }, cost: s.ended ? 2.5 : 1.5 });

    for (const { step, cost } of neighbors) {
      const nd = d + cost;
      if (nd < (dist.get(step.to) ?? Infinity)) {
        dist.set(step.to, nd);
        prev.set(step.to, { ...step, from: node });
        queue.push([nd, step.to]);
      }
    }
  }

  const out = new Map<string, Step[]>();
  for (const id of prev.keys()) {
    const path: Step[] = [];
    let cur = id;
    let ok = true;
    while (cur !== from) {
      const p = prev.get(cur);
      if (!p || path.length > maxSteps) {
        ok = false;
        break;
      }
      path.unshift({ type: p.type, to: cur });
      cur = p.from;
    }
    if (ok) out.set(id, path);
  }
  return out;
}

/** Ancestors of a person mapped to their depth (parent = 1, grandparent = 2, ...). */
export function ancestorDepths(g: KinGraph, id: string, maxDepth = 10): Map<string, number> {
  const out = new Map<string, number>();
  let frontier = [id];
  for (let d = 1; d <= maxDepth && frontier.length; d++) {
    const next: string[] = [];
    for (const n of frontier) {
      for (const p of g.parents.get(n) ?? []) {
        if (!out.has(p)) {
          out.set(p, d);
          next.push(p);
        }
      }
    }
    frontier = next;
  }
  return out;
}
