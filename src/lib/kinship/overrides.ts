import type { HonorificOverride } from '../types';

/** A tree's honorific overrides, indexed for lookup by term and person. */
export type OverrideIndex = ReadonlyMap<string, HonorificOverride>;

/** The overrides that could apply to one person's term; `person` wins over `tree`. */
export interface TermOverrides {
  readonly person: HonorificOverride | null;
  readonly tree: HonorificOverride | null;
}

// Person ids are uuids, so '*' can't collide with one.
const indexKey = (termKey: string, personId: string | null): string =>
  `${personId ?? '*'}:${termKey}`;

export function indexOverrides(rows: readonly HonorificOverride[]): OverrideIndex {
  return new Map(rows.map((o) => [indexKey(o.term_key, o.person_id ?? null), o]));
}

export function findOverrides(
  index: OverrideIndex,
  termKey: string,
  personId: string
): TermOverrides {
  return {
    person: index.get(indexKey(termKey, personId)) ?? null,
    tree: index.get(indexKey(termKey, null)) ?? null,
  };
}

/** The override to display for a person's term: their own, else the tree-wide one. */
export function effectiveOverride(
  index: OverrideIndex,
  termKey: string,
  personId: string
): HonorificOverride | undefined {
  const { person, tree } = findOverrides(index, termKey, personId);
  return person ?? tree ?? undefined;
}
