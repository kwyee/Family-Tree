import type { SupabaseClient } from '@supabase/supabase-js';
import type { HonorificOverride, Person, Relationship } from './types';

/**
 * Undoable tree mutations. Every operation applies its change and records an
 * inverse on the history stack. Membership changes ("me" links, invites) and
 * media files are intentionally NOT undoable.
 */
export interface HistoryEntry {
  label: string;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

export type RecordFn = (entry: HistoryEntry) => void;

type PersonPatch = Partial<Omit<Person, 'id' | 'tree_id' | 'created_at' | 'created_by'>>;
type RelPatch = Partial<Omit<Relationship, 'id' | 'tree_id' | 'created_at'>>;

function inverseOf<T extends object>(before: T, patch: Partial<T>): Partial<T> {
  const inv: Record<string, unknown> = {};
  for (const k of Object.keys(patch)) inv[k] = (before as Record<string, unknown>)[k];
  return inv as Partial<T>;
}

export interface TreeOps {
  insertPerson(row: Record<string, unknown>): Promise<string | null>;
  updatePerson(before: Person, patch: PersonPatch): Promise<boolean>;
  deletePerson(person: Person, relationships: Relationship[]): Promise<boolean>;
  insertRelationship(row: Record<string, unknown>): Promise<boolean>;
  updateRelationship(before: Relationship, patch: RelPatch): Promise<boolean>;
  deleteRelationship(rel: Relationship): Promise<boolean>;
  /**
   * Create a new person (optional) and relationship row(s) to them as one undoable step.
   * `helperPersonRows` are extra people created alongside (e.g. a placeholder parent
   * linking new siblings); their ids are passed to `relRowsFor`.
   * Resolves to { ok, newPersonId } — newPersonId is set when a person was created.
   */
  addRelative(
    newPersonRow: Record<string, unknown> | null,
    relRowsFor: (otherId: string, helperIds: string[]) => Record<string, unknown>[],
    existingOtherId?: string,
    helperPersonRows?: Record<string, unknown>[]
  ): Promise<{ ok: boolean; newPersonId: string | null }>;
}

export function createOps(supabase: SupabaseClient, record: RecordFn): TreeOps {
  const fail = (msg?: string) => {
    if (msg) alert(msg);
    return false;
  };

  const reinsertPerson = async (p: Person) => {
    await supabase.from('people').insert(p);
  };

  return {
    async insertPerson(row) {
      const { data, error } = await supabase.from('people').insert(row).select('*').single();
      if (error || !data) {
        fail(error?.message);
        return null;
      }
      const saved = data as Person;
      record({
        label: 'add person',
        undo: async () => {
          await supabase.from('people').delete().eq('id', saved.id);
        },
        redo: async () => reinsertPerson(saved),
      });
      return saved.id;
    },

    async updatePerson(before, patch) {
      const { error } = await supabase.from('people').update(patch).eq('id', before.id);
      if (error) return fail(error.message);
      const inverse = inverseOf(before, patch);
      record({
        label: 'edit person',
        undo: async () => {
          await supabase.from('people').update(inverse).eq('id', before.id);
        },
        redo: async () => {
          await supabase.from('people').update(patch).eq('id', before.id);
        },
      });
      return true;
    },

    async deletePerson(person, relationships) {
      const rels = relationships.filter(
        (r) => r.person_a === person.id || r.person_b === person.id
      );
      // Deleting a person cascades to their own honorific overrides; keep them for undo.
      const { data: ovr, error: ovrError } = await supabase
        .from('honorific_overrides')
        .select('*')
        .eq('person_id', person.id);
      if (ovrError) return fail(ovrError.message);
      const overrides = (ovr as HonorificOverride[] | null) ?? [];
      const { error } = await supabase.from('people').delete().eq('id', person.id);
      if (error) return fail(error.message);
      record({
        label: 'delete person',
        undo: async () => {
          await reinsertPerson(person);
          if (rels.length) await supabase.from('relationships').insert(rels);
          if (overrides.length) await supabase.from('honorific_overrides').insert(overrides);
        },
        redo: async () => {
          await supabase.from('people').delete().eq('id', person.id);
        },
      });
      return true;
    },

    async insertRelationship(row) {
      const { data, error } = await supabase
        .from('relationships')
        .insert(row)
        .select('*')
        .single();
      if (error || !data) return fail(error?.message);
      const saved = data as Relationship;
      record({
        label: 'add relationship',
        undo: async () => {
          await supabase.from('relationships').delete().eq('id', saved.id);
        },
        redo: async () => {
          await supabase.from('relationships').insert(saved);
        },
      });
      return true;
    },

    async updateRelationship(before, patch) {
      const { error } = await supabase.from('relationships').update(patch).eq('id', before.id);
      if (error) return fail(error.message);
      const inverse = inverseOf(before, patch);
      record({
        label: 'edit relationship',
        undo: async () => {
          await supabase.from('relationships').update(inverse).eq('id', before.id);
        },
        redo: async () => {
          await supabase.from('relationships').update(patch).eq('id', before.id);
        },
      });
      return true;
    },

    async deleteRelationship(rel) {
      const { error } = await supabase.from('relationships').delete().eq('id', rel.id);
      if (error) return fail(error.message);
      record({
        label: 'delete relationship',
        undo: async () => {
          await supabase.from('relationships').insert(rel);
        },
        redo: async () => {
          await supabase.from('relationships').delete().eq('id', rel.id);
        },
      });
      return true;
    },

    async addRelative(newPersonRow, relRowsFor, existingOtherId, helperPersonRows) {
      const no = { ok: false, newPersonId: null };
      const createdPeople: Person[] = [];
      const rollbackPeople = async () => {
        if (createdPeople.length)
          await supabase
            .from('people')
            .delete()
            .in('id', createdPeople.map((p) => p.id));
      };
      const helperIds: string[] = [];
      for (const row of helperPersonRows ?? []) {
        const { data, error } = await supabase.from('people').insert(row).select('*').single();
        if (error || !data) {
          await rollbackPeople();
          fail(error?.message);
          return no;
        }
        createdPeople.push(data as Person);
        helperIds.push((data as Person).id);
      }
      let otherId = existingOtherId ?? null;
      let newPersonId: string | null = null;
      if (newPersonRow) {
        const { data, error } = await supabase
          .from('people')
          .insert(newPersonRow)
          .select('*')
          .single();
        if (error || !data) {
          await rollbackPeople();
          fail(error?.message);
          return no;
        }
        createdPeople.push(data as Person);
        otherId = (data as Person).id;
        newPersonId = otherId;
      }
      if (!otherId) {
        await rollbackPeople();
        fail('No person selected');
        return no;
      }
      const rows = relRowsFor(otherId, helperIds);
      let savedRels: Relationship[] = [];
      if (rows.length) {
        const { data: relData, error: relErr } = await supabase
          .from('relationships')
          .insert(rows)
          .select('*');
        if (relErr || !relData) {
          await rollbackPeople();
          fail(
            relErr?.message.includes('relationships_unique_pair')
              ? 'That relationship already exists.'
              : relErr?.message
          );
          return no;
        }
        savedRels = relData as Relationship[];
      }
      const relIds = savedRels.map((r) => r.id);
      record({
        label: 'add relative',
        undo: async () => {
          if (relIds.length) await supabase.from('relationships').delete().in('id', relIds);
          await rollbackPeople();
        },
        redo: async () => {
          for (const p of createdPeople) await reinsertPerson(p);
          if (savedRels.length) await supabase.from('relationships').insert(savedRels);
        },
      });
      return { ok: true, newPersonId };
    },
  };
}
