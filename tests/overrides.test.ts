import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildGraph } from '../src/lib/kinship/graph';
import { computeHonorifics, applyHonorificOverride, overrideKey } from '../src/lib/kinship/honorific';
import { effectiveOverride, findOverrides, indexOverrides } from '../src/lib/kinship/overrides';
import { mergePeople } from '../src/lib/merge';
import { createOps, type HistoryEntry } from '../src/lib/ops';
import type { HonorificOverride, Person, Relationship } from '../src/lib/types';

function person(id: string, gender: 'male' | 'female', birth: string): Person {
  return {
    id,
    tree_id: 't',
    name_en: id,
    name_zh: '',
    gender,
    nicknames: [],
    occupations: [],
    photo_path: null,
    placeholder: false,
    created_by: null,
    phone: '',
    email: '',
    facebook_url: '',
    birth_date: birth,
    birth_place: '',
    death_date: null,
    death_date_precision: 'day',
    birth_date_estimated: false,
    birth_date_precision: 'day',
    death_place: '',
    bio_md: '',
    bio_short: '',
    created_at: '',
    updated_at: '',
  };
}

function parent(a: string, b: string): Relationship {
  return {
    id: `${a}-${b}`,
    tree_id: 't',
    person_a: a,
    person_b: b,
    type: 'parent',
    ended: false,
    start_date: null,
    end_date: null,
    created_at: '',
  } as Relationship;
}

function override(termKey: string, personId: string | null, word: string): HonorificOverride {
  return {
    id: `${termKey}-${personId ?? 'all'}`,
    tree_id: 't',
    person_id: personId,
    term_key: termKey,
    traditional: word,
    simplified: word,
    pinyin: '',
    jyutping: '',
    created_by: null,
    created_at: '',
  };
}

// Mom's father has two younger sisters, who compute to the same honorific.
const g = buildGraph(
  [
    person('great', 'female', '1905-01-01'),
    person('grandpa', 'male', '1930-01-01'),
    person('aunt1', 'female', '1932-01-01'),
    person('aunt2', 'female', '1934-01-01'),
    person('mom', 'female', '1960-01-01'),
    person('me', 'male', '1990-01-01'),
  ],
  [
    parent('great', 'grandpa'),
    parent('great', 'aunt1'),
    parent('great', 'aunt2'),
    parent('grandpa', 'mom'),
    parent('mom', 'me'),
  ]
);

const shown = (rows: HonorificOverride[], me: string, target: string): string[] => {
  const index = indexOverrides(rows);
  return computeHonorifics(g, me, target).map(
    (h) =>
      applyHonorificOverride(h, effectiveOverride(index, overrideKey(h), target), false).traditional
  );
};

describe('honorific overrides', () => {
  it('two great-aunts share a computed term', () => {
    expect(shown([], 'me', 'aunt1')).toEqual(['姑外婆']);
    expect(shown([], 'me', 'aunt2')).toEqual(['姑外婆']);
  });

  it("a person's override leaves others with the same term alone", () => {
    const rows = [override('姑外婆', 'aunt1', '大姑婆')];
    expect(shown(rows, 'me', 'aunt1')).toEqual(['大姑婆']);
    expect(shown(rows, 'me', 'aunt2')).toEqual(['姑外婆']);
  });

  it('a tree-wide override applies to everyone with the term', () => {
    const rows = [override('姑外婆', null, '姑婆')];
    expect(shown(rows, 'me', 'aunt1')).toEqual(['姑婆']);
    expect(shown(rows, 'me', 'aunt2')).toEqual(['姑婆']);
  });

  it("a person's override wins over the tree-wide one, in either row order", () => {
    const rows = [override('姑外婆', null, '姑婆'), override('姑外婆', 'aunt1', '大姑婆')];
    for (const r of [rows, [...rows].reverse()]) {
      expect(shown(r, 'me', 'aunt1')).toEqual(['大姑婆']);
      expect(shown(r, 'me', 'aunt2')).toEqual(['姑婆']);
    }
  });

  it("doesn't change what relatives with a different term for them see", () => {
    const rows = [override('姑外婆', 'aunt1', '大姑婆')];
    expect(shown(rows, 'mom', 'aunt1')).toEqual(shown([], 'mom', 'aunt1'));
  });

  it('rows read before the person_id column exists count as tree-wide', () => {
    const legacy: Partial<HonorificOverride> = override('姑外婆', null, '姑婆');
    delete legacy.person_id;
    const found = findOverrides(indexOverrides([legacy as HonorificOverride]), '姑外婆', 'aunt1');
    expect(found.person).toBeNull();
    expect(found.tree?.traditional).toBe('姑婆');
  });
});

describe('undoing a person delete', () => {
  it("restores the person's own overrides", async () => {
    const rows = [override('姑外婆', 'aunt1', '大姑婆')];
    const inserted: [string, unknown][] = [];
    const supabase = {
      from: (table: string) => ({
        select: () => ({ eq: async () => ({ data: rows, error: null }) }),
        delete: () => ({ eq: async () => ({ error: null }) }),
        insert: async (row: unknown) => {
          inserted.push([table, row]);
          return { error: null };
        },
      }),
    } as unknown as SupabaseClient;
    const history: HistoryEntry[] = [];
    const aunt1 = person('aunt1', 'female', '1932-01-01');
    await createOps(supabase, (e) => history.push(e)).deletePerson(aunt1, []);
    await history[0]?.undo();
    expect(inserted).toEqual([
      ['people', aunt1],
      ['honorific_overrides', rows],
    ]);
  });
});

describe('merging a duplicate person', () => {
  const merge = async (moveError: { code: string; message: string } | null) => {
    const calls: string[] = [];
    const supabase = {
      from: (table: string) => ({
        select: () => ({ eq: async () => ({ data: [{ id: 'o1' }], error: null }) }),
        update: (patch: { person_id: string }) => ({
          eq: async (_col: string, id: string) => {
            calls.push(`${table} ${id} -> ${patch.person_id}`);
            return { error: table === 'honorific_overrides' ? moveError : null };
          },
        }),
        delete: () => ({
          eq: async (_col: string, id: string) => {
            calls.push(`${table} delete ${id}`);
            return { error: null };
          },
        }),
      }),
    } as unknown as SupabaseClient;
    const dup = person('dup', 'female', '1932-01-01');
    const aunt1 = person('aunt1', 'female', '1932-01-01');
    return { result: await mergePeople(supabase, dup, aunt1, []), calls };
  };

  it('moves their overrides to the target before deleting them', async () => {
    const { result, calls } = await merge(null);
    expect(result).toBeNull();
    expect(calls).toEqual([
      'recordings dup -> aunt1',
      'honorific_overrides o1 -> aunt1',
      'people delete dup',
    ]);
  });

  it("keeps the target's word when both have one for the same term", async () => {
    const { result, calls } = await merge({ code: '23505', message: 'duplicate key' });
    expect(result).toBeNull();
    expect(calls.at(-1)).toBe('people delete dup');
  });

  it('stops without deleting anyone on any other error', async () => {
    const { result, calls } = await merge({ code: '42501', message: 'not allowed' });
    expect(result).toBe('not allowed');
    expect(calls).not.toContain('people delete dup');
  });
});
