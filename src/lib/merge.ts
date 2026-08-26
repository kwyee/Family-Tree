import type { SupabaseClient } from '@supabase/supabase-js';
import type { Person, Relationship } from './types';

/**
 * Merge a duplicate person into another: re-point the duplicate's relationships
 * and recordings to the target, drop links that would duplicate an existing one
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

  const { error } = await supabase.from('people').delete().eq('id', source.id);
  return error?.message ?? null;
}
