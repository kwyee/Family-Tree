'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Edge } from '@xyflow/react';
import type { PersonFlowNode } from './PersonNode';

type Pos = { readonly x: number; readonly y: number };

interface Exiting {
  readonly node: PersonFlowNode;
  readonly from: Pos;
  readonly to: Pos;
  readonly delay: number;
}

interface Plan {
  readonly start: number;
  readonly total: number;
  /** where each node in the final layout starts from */
  readonly from: ReadonlyMap<string, Pos>;
  /** stagger per entering node (ms); staying nodes start at once */
  readonly delay: ReadonlyMap<string, number>;
  readonly entering: ReadonlySet<string>;
  readonly exiting: readonly Exiting[];
  /** cards that relatives fold into / out of: drawn on top while animating */
  readonly owners: ReadonlySet<string>;
}

interface Shown {
  readonly node: PersonFlowNode;
  readonly pos: Pos;
  readonly exiting: boolean;
}

const DURATION = 450;
const STAGGER = 30;
const MAX_STAGGER = 180;
const ENTER_AFTER = 120; // let the owner start settling before relatives emerge

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const easeOut = (t: number): number => 1 - (1 - t) ** 3;
const lerp = (a: Pos, b: Pos, t: number): Pos => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const progress = (elapsed: number, delay: number): number =>
  easeOut(clamp01((elapsed - delay) / DURATION));

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size === b.size && [...a].every((x) => b.has(x));

/** The visible fold owner whose fold hides (or hid) `id`. */
const ownerOf = (
  hiddenBy: ReadonlyMap<string, ReadonlySet<string>>,
  id: string,
  visible: ReadonlySet<string>
): string | undefined => {
  for (const [owner, set] of hiddenBy) if (set.has(id) && visible.has(owner)) return owner;
  return undefined;
};

/**
 * Animates fold changes: relatives shrink into the folded person's card and
 * fade, or emerge from it in a short cascade, while everyone else glides to
 * their new place. Positions are interpolated in JS (not CSS) because React
 * Flow draws edges from node positions, so edges follow along.
 * Only fold changes animate; data reloads and the first render snap.
 */
export function useFoldAnimation(
  nodes: readonly PersonFlowNode[],
  edges: readonly Edge[],
  folds: ReadonlySet<string>,
  hiddenBy: ReadonlyMap<string, ReadonlySet<string>>
): { nodes: PersonFlowNode[]; edges: Edge[] } {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const shown = useRef<ReadonlyMap<string, Shown>>(new Map());
  const prev = useRef({ folds, hiddenBy });

  // Before paint, so the final layout never flashes ahead of the animation.
  useLayoutEffect(() => {
    const before = shown.current;
    const { folds: oldFolds, hiddenBy: oldHiddenBy } = prev.current;
    prev.current = { folds, hiddenBy };
    if (sameSet(oldFolds, folds) || before.size === 0) return;
    // Reduced motion: snap. Background tab: rAF is paused, so snap rather than
    // freeze mid-fold until the tab comes back.
    if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const finalIds = new Set(nodes.map((n) => n.id));
    const finalPos = new Map(nodes.map((n) => [n.id, n.position]));
    const from = new Map<string, Pos>();
    const delay = new Map<string, number>();
    const entering = new Set<string>();
    const owners = new Set<string>();

    let ei = 0;
    for (const n of nodes) {
      const b = before.get(n.id);
      if (b && !b.exiting) {
        from.set(n.id, b.pos);
        continue;
      }
      entering.add(n.id);
      const owner = ownerOf(oldHiddenBy, n.id, finalIds);
      if (owner) owners.add(owner);
      const ownerStart = owner ? (before.get(owner)?.pos ?? finalPos.get(owner)) : undefined;
      from.set(n.id, b?.pos ?? ownerStart ?? n.position);
      delay.set(n.id, ENTER_AFTER + Math.min(ei++ * STAGGER, MAX_STAGGER));
    }

    const exiting: Exiting[] = [];
    let xi = 0;
    for (const [id, b] of before) {
      if (finalIds.has(id)) continue;
      const owner = ownerOf(hiddenBy, id, finalIds);
      const to = owner ? finalPos.get(owner) : undefined;
      if (owner && to) owners.add(owner);
      exiting.push({ node: b.node, from: b.pos, to: to ?? b.pos, delay: Math.min(xi++ * STAGGER, MAX_STAGGER) });
    }

    const maxDelay = Math.max(0, ...delay.values(), ...exiting.map((x) => x.delay));
    setPlan({ start: performance.now(), total: maxDelay + DURATION, from, delay, entering, exiting, owners });
    setElapsed(0);
  }, [nodes, folds, hiddenBy]);

  useEffect(() => {
    if (!plan) return;
    let id = requestAnimationFrame(function tick(now) {
      const e = now - plan.start;
      if (e >= plan.total) {
        setPlan(null);
        return;
      }
      setElapsed(e);
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [plan]);

  const result = useMemo(() => {
    if (!plan) return { nodes: [...nodes], edges: [...edges] };
    const animated: PersonFlowNode[] = nodes.map((n) => {
      const d = plan.delay.get(n.id) ?? 0;
      const k = progress(elapsed, d);
      const start = plan.from.get(n.id) ?? n.position;
      return {
        ...n,
        position: lerp(start, n.position, k),
        zIndex: plan.owners.has(n.id) ? 1000 : n.zIndex,
        style: plan.entering.has(n.id) ? { ...n.style, opacity: k } : n.style,
      };
    });
    for (const x of plan.exiting) {
      const k = progress(elapsed, x.delay);
      animated.push({
        ...x.node,
        position: lerp(x.from, x.to, k),
        selected: false,
        selectable: false,
        zIndex: 0,
        style: { ...x.node.style, opacity: 1 - k, pointerEvents: 'none' },
      });
    }
    // Couple and child-to-union lines are drawn from the final layout's union
    // points, not live card positions, so they'd sit still while cards move:
    // keep them hidden until the cards land, then fade them in.
    const settle = clamp01((elapsed - (plan.total - DURATION * 0.3)) / (DURATION * 0.3));
    // Edges to arriving relatives fade in once their card has mostly arrived.
    const fadedEdges = edges.map((e) => {
      if (e.type === 'couple' || e.type === 'unionChild')
        return { ...e, style: { ...e.style, opacity: settle * Number(e.style?.opacity ?? 1) } };
      if (!plan.entering.has(e.source) && !plan.entering.has(e.target)) return e;
      const d = Math.max(plan.delay.get(e.source) ?? 0, plan.delay.get(e.target) ?? 0);
      const k = clamp01((elapsed - d - DURATION * 0.6) / (DURATION * 0.4));
      return { ...e, style: { ...e.style, opacity: k * Number(e.style?.opacity ?? 1) } };
    });
    return { nodes: animated, edges: fadedEdges };
  }, [plan, elapsed, nodes, edges]);

  // Remember what's on screen, so an interrupted animation picks up from there.
  useLayoutEffect(() => {
    const exitingIds = new Set(plan?.exiting.map((x) => x.node.id) ?? []);
    shown.current = new Map(
      result.nodes.map((n) => [n.id, { node: n, pos: n.position, exiting: exitingIds.has(n.id) }])
    );
  }, [result, plan]);

  return result;
}
