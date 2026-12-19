import type { SupabaseClient } from '@supabase/supabase-js';
import type { Person, Relationship } from './types';

/** Postgres error code for a duplicate key. */
const UNIQUE_VIOLATION = '23505';

/**
 * Merge a duplicate person into another: re-point the duplicate's relationships,
 * recordings and honorific overrides to the target, drop links that would duplicate an existing one
 * (the unique pair index treats a↔b as unordered), then delete the duplicate.
 *
 * NOT undoable — callers must clear the undo history afterwards. Claimed people
 * (linked to a member) must never be merged away; callers enforce that.
 *
 * Returns an error message, or null on success.
 */
export async function mergePeople(
  supabase: SupabaseClient,
  source: Person,
  target: Person,
  relationships: Relationship[]
): Promise<string | null> {
  const samePair = (r: Relationship, a: string, b: string) =>
    (r.person_a === a && r.person_b === b) || (r.person_a === b && r.person_b === a);

  const mine = relationships.filter(
    (r) => r.person_a === source.id || r.person_b === source.id
  );
  for (const r of mine) {
    const a = r.person_a === source.id ? target.id : r.person_a;
    const b = r.person_b === source.id ? target.id : r.person_b;
    const wouldSelfLink = a === b;
    const wouldDuplicate = relationships.some(
      (o) => o.id !== r.id && o.type === r.type && samePair(o, a, b)
    );
    if (wouldSelfLink || wouldDuplicate) {
      const { error } = await supabase.from('relationships').delete().eq('id', r.id);
      if (error) return error.message;
      continue;
    }
    const { error } = await supabase
      .from('relationships')
      .update({ person_a: a, person_b: b })
      .eq('id', r.id);
    if (error) {
      // Unique-pair conflict not visible in our snapshot — drop the redundant link.
      const { error: delErr } = await supabase.from('relationships').delete().eq('id', r.id);
      if (delErr) return delErr.message;
    }
  }

  const { error: recErr } = await supabase
    .from('recordings')
    .update({ person_id: target.id })
    .eq('person_id', source.id);
  if (recErr) return recErr.message;

  // One at a time: where the target already has its own word for a term, the target's
  // wins and the duplicate's is removed with the duplicate (cascade).
  const { data: overrides, error: ovrErr } = await supabase
    .from('honorific_overrides')
    .select('id')
    .eq('person_id', source.id);
  if (ovrErr) return ovrErr.message;
  for (const o of (overrides as { id: string }[] | null) ?? []) {
    const { error: moveErr } = await supabase
      .from('honorific_overrides')
      .update({ person_id: target.id })
      .eq('id', o.id);
    if (moveErr && moveErr.code !== UNIQUE_VIOLATION) return moveErr.message;
  }

  const { error } = await supabase.from('people').delete().eq('id', source.id);
  return error?.message ?? null;
}
