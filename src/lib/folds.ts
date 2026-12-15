import { type FamilyGraph, foldDownSet, foldUpSet } from './layout';

/**
 * Card folds: collapsing a person hides their family of origin (ancestors,
 * siblings and their lines) and their descendants, in one step. Folds are a
 * local view preference saved per tree and per signed-in user; they never
 * touch the database and are not part of undo/redo.
 */

const STORAGE_VERSION = 1;

export function foldsStorageKey(treeId: string, userId: string): string {
  return `familytree:folds:v${STORAGE_VERSION}:${treeId}:${userId}`;
}

/** Reads a stored fold list; anything malformed yields no folds. */
export function parseFolds(raw: string | null): string[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (typeof data !== 'object' || data === null) return [];
  const { v, ids } = data as { v?: unknown; ids?: unknown };
  if (v !== STORAGE_VERSION || !Array.isArray(ids)) return [];
  return ids.filter((id): id is string => typeof id === 'string');
}

export function serializeFolds(ids: Iterable<string>): string {
  return JSON.stringify({ v: STORAGE_VERSION, ids: [...ids] });
}

/**
 * Everyone a fold on `id` hides, both directions, as seen by `viewer`; the
 * viewer's own line through the fold stays visible.
 */
export function foldSet(g: FamilyGraph, id: string, viewer: string | null = null): Set<string> {
  const out = foldUpSet(g, id, viewer);
  foldDownSet(g, id, viewer).forEach((n) => out.add(n));
  return out;
}

/**
 * Whether collapsing `id` would hide anyone, as seen by `viewer` (whose line
 * a fold never hides). If not, the card shows no Collapse.
 */
export function canFold(g: FamilyGraph, id: string, viewer: string | null = null): boolean {
  if (!(g.parentsOf.get(id)?.length ?? 0) && !(g.childrenOf.get(id)?.length ?? 0)) return false;
  return foldDownSet(g, id, viewer).size > 0 || foldUpSet(g, id, viewer).size > 0;
}

/**
 * Adds a fold on `id`. Folds owned by people the new fold hides are dropped,
 * so no two folds ever hide each other's owner.
 */
export function addFold(
  g: FamilyGraph,
  folds: ReadonlySet<string>,
  id: string,
  viewer: string | null = null
): Set<string> {
  const hides = foldSet(g, id, viewer);
  const next = new Set([...folds].filter((f) => !hides.has(f)));
  next.add(id);
  return next;
}

/**
 * Cleans folds read from storage against the current tree: drops people who
 * are gone or whose fold would hide no one from where `viewer` stands, then replays them in order with addFold so the
 * no-mutual-hiding rule holds.
 */
export function sanitizeFolds(
  g: FamilyGraph,
  ids: Iterable<string>,
  viewer: string | null = null
): Set<string> {
  let out = new Set<string>();
  for (const id of ids) {
    if (!canFold(g, id, viewer) || out.has(id)) continue;
    // Skip a fold whose owner an earlier fold already hides.
    if ([...out].some((f) => foldSet(g, f, viewer).has(id))) continue;
    out = addFold(g, out, id, viewer);
  }
  return out;
}

/** The folds to open so that `id` becomes visible. */
export function foldsHiding(
  hiddenBy: ReadonlyMap<string, ReadonlySet<string>>,
  id: string
): string[] {
  return [...hiddenBy].filter(([, set]) => set.has(id)).map(([owner]) => owner);
}
