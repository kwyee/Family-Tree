import type { DatePrecision } from './partialDate';

export type Gender = 'male' | 'female';

export interface Tree {
  id: string;
  name: string;
  owner_id: string;
  created_at: string;
}

export interface Person {
  id: string;
  tree_id: string;
  name_en: string;
  name_zh: string;
  gender: Gender | null;
  nicknames: string[];
  occupations: string[];
  phone: string;
  email: string;
  /** canonical https://www.facebook.com/... profile link (src/lib/social.ts), '' = none */
  facebook_url: string;
  /** normalized to the 1st of the known period */
  birth_date: string | null;
  /** how much of birth_date is known (src/lib/partialDate.ts) */
  birth_date_precision: DatePrecision;
  /** birth date is a guess; cards show "~1920" (src/lib/partialDate.ts) */
  birth_date_estimated: boolean;
  birth_place: string;
  /** normalized to the 1st of the known period; any value means deceased */
  death_date: string | null;
  /** how much of death_date is known (src/lib/partialDate.ts) */
  death_date_precision: DatePrecision;
  death_place: string;
  bio_md: string;
  bio_short: string;
  photo_path: string | null;
  /** auto-created connector (e.g. unknown shared parent of siblings); cleared on edit */
  placeholder: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type RelationshipType = 'parent' | 'adoptive_parent' | 'marriage' | 'partner';

export interface Relationship {
  id: string;
  tree_id: string;
  /** for parent types: person_a is the parent, person_b the child */
  person_a: string;
  person_b: string;
  type: RelationshipType;
  start_date: string | null;
  ended: boolean;
  end_date: string | null;
  desc_short: string;
  desc_md: string;
  created_at: string;
}

export interface TreeMember {
  id: string;
  tree_id: string;
  user_id: string | null;
  invited_email: string | null;
  role: 'owner' | 'editor' | 'viewer';
  me_person_id: string | null;
  created_at: string;
}

export interface Recording {
  id: string;
  tree_id: string;
  subject_kind: 'person' | 'term';
  person_id: string | null;
  term_key: string | null;
  storage_path: string;
  uploaded_by: string | null;
  created_at: string;
}

/** Replacement for a computed honorific term (e.g. 外公 → 阿公), tree-wide or for one person. */
export interface HonorificOverride {
  id: string;
  tree_id: string;
  /** the one person this applies to; null = everyone with that term */
  person_id: string | null;
  /** simplified form of the computed term being overridden */
  term_key: string;
  traditional: string;
  simplified: string;
  pinyin: string;
  jyutping: string;
  created_by: string | null;
  created_at: string;
}

export interface Profile {
  user_id: string;
  show_pinyin: boolean;
  show_traditional: boolean;
  show_simplified: boolean;
  show_cousin_removed: boolean;
  /** use Cantonese (广东话) kinship terms with jyutping romanization */
  use_cantonese: boolean;
  /** everyday short titles (舅舅, 表哥) instead of full terms (大舅, 舅表哥) */
  short_titles: boolean;
}

export const DEFAULT_PROFILE: Omit<Profile, 'user_id'> = {
  show_pinyin: true,
  show_traditional: true,
  show_simplified: false,
  show_cousin_removed: true,
  use_cantonese: false,
  short_titles: true,
};

export function displayName(p: Person): string {
  return p.name_en || p.name_zh || p.nicknames[0] || 'Unnamed';
}
