'use client';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { createClient } from '@/lib/supabase/client';
import type { TreeOps } from '@/lib/ops';
import type { Person, Relationship, Profile, Gender } from '@/lib/types';
import { displayName } from '@/lib/types';
import { fillHonorificForms, type DisplayHonorific } from '@/lib/kinship/honorific';
import { findOverrides, type OverrideIndex, type TermOverrides } from '@/lib/kinship/overrides';
import { formatHonorific } from '@/lib/format';
import { romanizeName } from '@/lib/nameRomanization';
import { mergePeople } from '@/lib/merge';
import { normalizeFacebookUrl, facebookLabel } from '@/lib/social';
import { formatPartialDate, toPartialDateFields, toStoredPartialDate } from '@/lib/partialDate';
import { PartialDateInput } from './PartialDateInput';
import { AudioButton } from './AudioButton';
import { Recorder } from './Recorder';

/** Names disambiguated with a birth year for pickers ("Debbie (b. 1961)"). */
function pickerName(p: Person): string {
  return p.birth_date ? `${displayName(p)} (b. ${p.birth_date.slice(0, 4)})` : displayName(p);
}

/** AI short-bio generation is hidden unless explicitly enabled (needs ANTHROPIC_API_KEY server-side). */
const AI_SUMMARY_ENABLED = process.env.NEXT_PUBLIC_ENABLE_AI_SUMMARY === 'true';

const REL_LABEL: Record<Relationship['type'], string> = {
  parent: 'Parent of',
  adoptive_parent: 'Adoptive parent of',
  marriage: 'Married to',
  partner: 'Partner of',
};

interface PersonPanelProps {
  treeId: string;
  person: Person;
  people: Person[];
  /** people outside the viewer's horizon — offered in "Add relative" to prevent duplicates */
  hiddenPeople: Person[];
  relationships: Relationship[];
  honorifics: DisplayHonorific[];
  /** the tree's honorific word overrides, tree-wide and per person */
  overrides: OverrideIndex;
  english: string | null;
  profile: Pick<Profile, 'show_pinyin' | 'show_traditional' | 'show_simplified' | 'show_cousin_removed'>;
  canEdit: boolean;
  isMe: boolean;
  /** someone is (or a pending invite is) linked to this person — cannot delete */
  isClaimed: boolean;
  /** signed URL for this person's profile photo, if any */
  photoUrl: string | null;
  /** gender of the current perspective person — matches the TTS voice */
  voiceGender: Gender | null;
  /** speak honorifics with a Cantonese voice */
  cantonese: boolean;
  ops: TreeOps;
  recordings: Map<string, string>; // 'person:<id>' | 'term:<simplified>' -> storage_path
  onClose: () => void;
  onChanged: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onViewAs: (personId: string) => void;
  onSelectPerson: (id: string) => void;
  onSelectRelationship: (id: string) => void;
  /** merge completed: history was invalidated, select the merge target */
  onMerged: (targetId: string) => void;
}

export function PersonPanel(props: PersonPanelProps) {
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  // Chinese name pronunciation, revealed by tapping the name; starts closed so
  // the honorific stays the first thing you see (the panel is keyed by person).
  const [nameOpen, setNameOpen] = useState(false);
  const { person: p, onClose } = props;

  return (
    <div className="pointer-events-auto fixed inset-x-0 bottom-0 z-20 max-h-[70dvh] overflow-y-auto rounded-t-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:inset-x-auto sm:right-4 sm:top-16 sm:bottom-4 sm:w-[380px] sm:max-h-none sm:rounded-2xl">
      <div className="mb-3 flex items-start justify-between">
        <div className="flex items-start gap-3">
          {props.photoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={props.photoUrl}
              alt={displayName(p)}
              className="h-14 w-14 rounded-lg object-cover ring-1 ring-stone-200"
            />
          )}
          <div>
            <h2 className="text-lg font-semibold leading-tight">
              {p.name_zh && (
                <button
                  type="button"
                  onClick={() => setNameOpen((o) => !o)}
                  aria-expanded={nameOpen}
                  aria-controls="person-name-zh"
                  title={nameOpen ? 'Hide pronunciation' : 'Show pronunciation'}
                  className="font-semibold underline decoration-stone-400 decoration-dotted underline-offset-4 hover:decoration-stone-700"
                >
                  {p.name_zh}
                </button>
              )}{' '}
              {p.name_en && <span className="text-stone-500 font-normal">{p.name_en}</span>}
            </h2>
            {p.nicknames.length > 0 && (
              <p className="text-xs text-stone-500">“{p.nicknames.join('” “')}”</p>
            )}
          </div>
        </div>
        <button onClick={onClose} className="rounded-full px-2 text-stone-400 hover:text-stone-700">
          ✕
        </button>
      </div>
      {nameOpen && p.name_zh && (
        <NamePronunciation
          person={p}
          cantonese={props.cantonese}
          showRomanization={props.profile.show_pinyin}
          recordingPath={props.recordings.get(`person:${p.id}`) ?? null}
          canEdit={props.canEdit}
          treeId={props.treeId}
          onChanged={props.onChanged}
        />
      )}
      {mode === 'view' ? (
        <ViewMode {...props} startEdit={() => setMode('edit')} />
      ) : (
        <PersonForm
          treeId={props.treeId}
          person={p}
          photoUrl={props.photoUrl}
          ops={props.ops}
          onDirtyChange={props.onDirtyChange}
          onDone={() => {
            setMode('view');
            props.onChanged();
          }}
          onCancel={() => setMode('view')}
        />
      )}
    </div>
  );
}

/**
 * The Chinese name with its romanization over each character (pinyin, or
 * jyutping in Cantonese mode; hidden when romanization is off), a speaker
 * (recording if any, else TTS) and, for editors, a recorder. Shown under the
 * header when the name is tapped. The name is shown as typed, never converted.
 */
function NamePronunciation({
  person,
  cantonese,
  showRomanization,
  recordingPath,
  canEdit,
  treeId,
  onChanged,
}: {
  person: Person;
  cantonese: boolean;
  showRomanization: boolean;
  recordingPath: string | null;
  canEdit: boolean;
  treeId: string;
  onChanged: () => void;
}) {
  const segments = romanizeName(person.name_zh, cantonese);
  return (
    <div
      id="person-name-zh"
      className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2"
    >
      <span lang="zh" className="text-xl leading-loose">
        {showRomanization
          ? segments.map((s, i) =>
              s.reading ? (
                <ruby key={i} className="mx-0.5">
                  {s.text}
                  <rt className="text-[11px] font-normal text-stone-500">{s.reading}</rt>
                </ruby>
              ) : (
                <span key={i}>{s.text}</span>
              )
            )
          : person.name_zh}
      </span>
      <AudioButton
        text={person.name_zh}
        recordingPath={recordingPath}
        voiceGender={person.gender}
        cantonese={cantonese}
        size="sm"
      />
      {canEdit && (
        <Recorder
          treeId={treeId}
          subject={{ kind: 'person', personId: person.id }}
          label={person.name_zh}
          onSaved={onChanged}
        />
      )}
    </div>
  );
}

function ViewMode(props: PersonPanelProps & { startEdit: () => void }) {
  const { person: p, honorifics, english, profile, canEdit, isMe, recordings, treeId } = props;
  const [showAddRelative, setShowAddRelative] = useState(false);
  const [overrideEditing, setOverrideEditing] = useState<string | null>(null);
  const [showMerge, setShowMerge] = useState(false);

  // Group: who they're a child of, then spouses/partners, then their children.
  const relOrder = (r: Relationship) =>
    r.type === 'parent' || r.type === 'adoptive_parent' ? (r.person_b === p.id ? 0 : 2) : 1;
  const myRels = props.relationships
    .filter((r) => r.person_a === p.id || r.person_b === p.id)
    .sort((a, b) => relOrder(a) - relOrder(b));

  const deletePerson = async () => {
    if (props.isClaimed) {
      alert('This person is linked to a member account and cannot be deleted.');
      return;
    }
    if (!confirm(`Delete ${displayName(p)} and all their relationships?`)) return;
    if (await props.ops.deletePerson(p, props.relationships)) {
      props.onChanged();
      props.onClose();
    }
  };

  return (
    <div className="space-y-4 text-sm">
      {p.placeholder && (
        <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-3 text-xs text-amber-700">
          <span className="font-semibold">Placeholder</span> — added automatically to link
          siblings. Edit ✎ to fill in the real parent&apos;s details; saving makes them a
          normal person.
        </div>
      )}
      {/* Honorifics from "me" perspective */}
      {honorifics.length > 0 && (
        <div className="rounded-xl bg-rose-50 p-3">
          <p className="mb-1 text-[11px] uppercase tracking-wide text-rose-400">
            You call them
          </p>
          {honorifics.map((h) => {
            const d = formatHonorific(h, profile);
            const existing = findOverrides(props.overrides, h.origKey, p.id);
            const overridden = !!(existing.person ?? existing.tree);
            return (
              <div key={h.origKey} className="py-0.5">
                <div className="flex items-center gap-2">
                  <span
                    className="text-xl font-semibold text-rose-700"
                    title={d.full ? `Full title: ${d.full}` : undefined}
                  >
                    {d.hanzi}
                  </span>
                  {d.pinyin && <span className="text-rose-500">{d.pinyin}</span>}
                  <AudioButton
                    text={d.speak}
                    recordingPath={recordings.get(`term:${d.termKey}`) ?? null}
                    voiceGender={props.voiceGender}
                    cantonese={props.cantonese}
                    size="sm"
                  />
                  {canEdit && (
                    <Recorder
                      treeId={treeId}
                      subject={{ kind: 'term', termKey: d.termKey }}
                      label={d.hanzi}
                      onSaved={props.onChanged}
                    />
                  )}
                  {canEdit && (
                    <button
                      onClick={() =>
                        setOverrideEditing((cur) => (cur === h.origKey ? null : h.origKey))
                      }
                      title={
                        existing.person
                          ? `${displayName(p)} has a custom word — edit it`
                          : existing.tree
                            ? 'This family uses a custom word — edit it'
                            : 'Use a different word for this in your family'
                      }
                      className={`text-xs underline decoration-dotted ${
                        overridden ? 'text-amber-600' : 'text-rose-400 hover:text-rose-600'
                      }`}
                    >
                      {overridden ? 'custom ✎' : '✎'}
                    </button>
                  )}
                </div>
                {overrideEditing === h.origKey && (
                  <OverrideEditor
                    treeId={treeId}
                    person={p}
                    honorific={h}
                    existing={existing}
                    onDone={() => {
                      setOverrideEditing(null);
                      props.onChanged();
                    }}
                    onCancel={() => setOverrideEditing(null)}
                  />
                )}
              </div>
            );
          })}
          {profile.show_cousin_removed && english && (
            <p className="mt-1 text-xs text-stone-500">Your {english.replace(/^your /, '')}</p>
          )}
        </div>
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-stone-700">
        {p.birth_date && (
          <>
            <dt className="text-stone-400">Born</dt>
            <dd>
              {p.birth_date_estimated
                ? `~${p.birth_date.slice(0, 4)} (estimated)`
                : formatPartialDate(p.birth_date, p.birth_date_precision)}
              {p.birth_place && ` · ${p.birth_place}`}
            </dd>
          </>
        )}
        {p.death_date && (
          <>
            <dt className="text-stone-400">Died</dt>
            <dd>
              {formatPartialDate(p.death_date, p.death_date_precision)}
              {p.death_place && ` · ${p.death_place}`}
            </dd>
          </>
        )}
        {p.occupations.length > 0 && (
          <>
            <dt className="text-stone-400">Work</dt>
            <dd>{p.occupations.join(', ')}</dd>
          </>
        )}
        {p.phone && (
          <>
            <dt className="text-stone-400">Phone</dt>
            <dd>
              <a className="underline" href={`tel:${p.phone}`}>
                {p.phone}
              </a>
            </dd>
          </>
        )}
        {p.email && (
          <>
            <dt className="text-stone-400">Email</dt>
            <dd>
              <a className="underline" href={`mailto:${p.email}`}>
                {p.email}
              </a>
            </dd>
          </>
        )}
        {p.facebook_url && (
          <>
            <dt className="text-stone-400">Facebook</dt>
            <dd>
              <a
                className="underline"
                href={p.facebook_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {facebookLabel(p.facebook_url)}
              </a>
            </dd>
          </>
        )}
      </dl>

      {p.bio_short && <p className="italic text-stone-600">{p.bio_short}</p>}
      {p.bio_md && (
        <details className="rounded-lg border border-stone-200 p-2">
          <summary className="cursor-pointer text-stone-500">Biography</summary>
          <div className="prose prose-sm prose-stone mt-2 max-w-none">
            <ReactMarkdown>{p.bio_md}</ReactMarkdown>
          </div>
        </details>
      )}

      {/* Relationships */}
      <div>
        <p className="mb-1 text-[11px] uppercase tracking-wide text-stone-400">Relationships</p>
        <ul className="space-y-1">
          {myRels.map((r) => {
            const otherId = r.person_a === p.id ? r.person_b : r.person_a;
            const other = props.people.find((x) => x.id === otherId);
            // Gender-specific labels for the panel person's side when known.
            const gendered = (male: string, female: string, neutral: string) =>
              p.gender === 'male' ? male : p.gender === 'female' ? female : neutral;
            const label =
              r.type === 'parent' || r.type === 'adoptive_parent'
                ? r.person_a === p.id
                  ? r.type === 'adoptive_parent'
                    ? gendered('Adoptive father of', 'Adoptive mother of', 'Adoptive parent of')
                    : gendered('Father of', 'Mother of', 'Parent of')
                  : r.type === 'adoptive_parent'
                    ? gendered('Adopted son of', 'Adopted daughter of', 'Adopted child of')
                    : gendered('Son of', 'Daughter of', 'Child of')
                : REL_LABEL[r.type];
            return (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <button
                  className="truncate text-left underline decoration-stone-300 hover:decoration-stone-600"
                  onClick={() => other && props.onSelectPerson(other.id)}
                >
                  <span className="text-stone-400">{label} </span>
                  {other ? displayName(other) : '?'}
                  {r.ended && <span className="text-stone-400"> (ended)</span>}
                </button>
                <button
                  onClick={() => props.onSelectRelationship(r.id)}
                  className="shrink-0 text-xs text-stone-400 hover:text-stone-700"
                  title="Edit relationship"
                >
                  Edit
                </button>
              </li>
            );
          })}
          {myRels.length === 0 && <li className="text-stone-400">None yet</li>}
        </ul>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-3">
        {!isMe && (
          <button
            onClick={() => props.onViewAs(p.id)}
            className="rounded-full bg-amber-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-600"
            title="Temporarily show honorifics from this person's perspective (does not change who you are)"
          >
            View tree as {displayName(p)}
          </button>
        )}
        {canEdit && (
          <>
            <button
              onClick={() => setShowAddRelative((v) => !v)}
              className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-700"
            >
              + Add relative
            </button>
            <button
              onClick={props.startEdit}
              className="rounded-full bg-stone-200 px-3 py-1.5 text-xs font-medium hover:bg-stone-300"
            >
              Edit
            </button>
            {!props.isClaimed && (
              <>
                <button
                  onClick={deletePerson}
                  className="rounded-full px-3 py-1.5 text-xs text-red-600 hover:bg-red-50"
                >
                  Delete
                </button>
                <button
                  onClick={() => setShowMerge((v) => !v)}
                  title="This person is a duplicate — fold them into another person"
                  className="rounded-full px-3 py-1.5 text-xs text-stone-500 hover:bg-stone-100"
                >
                  Merge…
                </button>
              </>
            )}
          </>
        )}
      </div>

      {showMerge && (
        <MergeForm
          source={p}
          people={props.people}
          hiddenPeople={props.hiddenPeople}
          relationships={props.relationships}
          onMerged={props.onMerged}
          onCancel={() => setShowMerge(false)}
        />
      )}

      {showAddRelative && (
        <AddRelativeForm
          treeId={treeId}
          anchor={p}
          people={props.people}
          hiddenPeople={props.hiddenPeople}
          relationships={props.relationships}
          ops={props.ops}
          onDone={(newPersonId) => {
            setShowAddRelative(false);
            props.onChanged();
            if (newPersonId) props.onSelectPerson(newPersonId);
          }}
        />
      )}
    </div>
  );
}

/** Fold a duplicate person into another: relationships and recordings move over. */
function MergeForm({
  source,
  people,
  hiddenPeople,
  relationships,
  onMerged,
  onCancel,
}: {
  source: Person;
  people: Person[];
  hiddenPeople: Person[];
  relationships: Relationship[];
  onMerged: (targetId: string) => void;
  onCancel: () => void;
}) {
  const [targetId, setTargetId] = useState('');
  const [busy, setBusy] = useState(false);
  const candidates = [...people, ...hiddenPeople].filter((x) => x.id !== source.id);

  const run = async () => {
    const target = candidates.find((x) => x.id === targetId);
    if (!target) return;
    if (
      !confirm(
        `Merge ${displayName(source)} into ${pickerName(target)}?\n\n` +
          `Their relationships and recordings move to ${displayName(target)}; ` +
          `${displayName(target)}'s own details (names, dates, photo) are kept unchanged. `
        + `${displayName(source)} is then deleted. This cannot be undone.`
      )
    )
      return;
    setBusy(true);
    const err = await mergePeople(createClient(), source, target, relationships);
    setBusy(false);
    if (err) alert(`Merge failed: ${err}`);
    else onMerged(target.id);
  };

  return (
    <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
      <p className="text-xs text-stone-500">
        Added twice by accident? Pick who this duplicate really is — their relationships and
        recordings move over, then the duplicate is removed. Not undoable.
      </p>
      <div className="flex gap-2">
        <select
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
        >
          <option value="">Merge {displayName(source)} into…</option>
          {candidates.map((x) => (
            <option key={x.id} value={x.id}>
              {pickerName(x)}
            </option>
          ))}
        </select>
        <button
          onClick={run}
          disabled={!targetId || busy}
          className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
        >
          {busy ? 'Merging…' : 'Merge'}
        </button>
        <button onClick={onCancel} className="rounded-full px-2 text-xs text-stone-500">
          Cancel
        </button>
      </div>
    </div>
  );
}

type OverrideForm = ReturnType<typeof fillHonorificForms>;
type OverrideScope = 'person' | 'tree';

/** The words the editor starts from for a scope, until the user types. */
function initialOverrideForm(
  scope: OverrideScope,
  honorific: DisplayHonorific,
  existing: TermOverrides
): OverrideForm {
  const row = scope === 'person' ? (existing.person ?? existing.tree) : existing.tree;
  if (row) {
    const { traditional, simplified, pinyin, jyutping } = row;
    return { traditional, simplified, pinyin, jyutping };
  }
  // `honorific` already shows this person's own word, which isn't the family's.
  if (existing.person) return fillHonorificForms({ simplified: honorific.origKey });
  const { traditional, simplified } = honorific;
  return { traditional, simplified, pinyin: '', jyutping: '' };
}

/**
 * Editor for an honorific word override, for this person or for everyone with
 * the same computed term. Type either hanzi form and the other script plus
 * pinyin and jyutping fill in automatically (still editable). Recordings and
 * TTS follow the new word.
 */
function OverrideEditor({
  treeId,
  person,
  honorific,
  existing,
  onDone,
  onCancel,
}: {
  treeId: string;
  person: Person;
  honorific: DisplayHonorific;
  existing: TermOverrides;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [scope, setScope] = useState<OverrideScope>('person');
  // null until the user types, so switching scope shows that scope's saved word
  // but never discards typing.
  const [draft, setDraft] = useState<OverrideForm | null>(null);
  const f = draft ?? initialOverrideForm(scope, honorific, existing);
  const saved = existing[scope];
  const name = displayName(person);
  const [busy, setBusy] = useState(false);

  // Editing a hanzi field re-derives the other script and both romanizations.
  const setHanzi = (which: 'traditional' | 'simplified', value: string) => {
    const filled = fillHonorificForms(
      which === 'traditional' ? { traditional: value } : { simplified: value }
    );
    setDraft({ ...filled, [which]: value });
  };

  const save = async () => {
    const filled = fillHonorificForms({
      traditional: f.traditional,
      simplified: f.simplified,
    });
    const row = {
      tree_id: treeId,
      person_id: scope === 'person' ? person.id : null,
      term_key: honorific.origKey,
      traditional: f.traditional.trim() || filled.traditional,
      simplified: f.simplified.trim() || filled.simplified,
      pinyin: f.pinyin.trim() || filled.pinyin,
      jyutping: f.jyutping.trim() || filled.jyutping,
    };
    if (!row.traditional && !row.simplified) {
      alert('Enter the word in traditional or simplified characters.');
      return;
    }
    setBusy(true);
    const { error } = await createClient()
      .from('honorific_overrides')
      .upsert(row, { onConflict: 'tree_id,term_key,person_id' });
    setBusy(false);
    if (error) alert(error.message);
    else onDone();
  };

  const remove = async () => {
    if (!saved) return onCancel();
    setBusy(true);
    const { error } = await createClient()
      .from('honorific_overrides')
      .delete()
      .eq('id', saved.id);
    setBusy(false);
    if (error) alert(error.message);
    else onDone();
  };

  const input = 'w-full rounded-lg border border-stone-300 px-2 py-1 text-xs';
  const lbl = 'block text-[10px] uppercase tracking-wide text-stone-400';

  return (
    <div className="mt-1 space-y-2 rounded-lg border border-rose-200 bg-white p-2">
      <p className="text-[11px] text-stone-500">
        Your family says it differently? Type the characters — the rest fills in automatically.
        Recordings and playback follow the new word.
      </p>
      <fieldset className="space-y-1 text-xs text-stone-700">
        <legend className={lbl}>Use it for</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="override-scope"
            checked={scope === 'person'}
            onChange={() => setScope('person')}
          />
          <span>Just {name}</span>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="override-scope"
            checked={scope === 'tree'}
            onChange={() => setScope('tree')}
          />
          <span>
            Everyone called <b>{honorific.origKey}</b>
          </span>
        </label>
        {scope === 'tree' && existing.person && (
          <p className="text-[11px] text-amber-700">
            {name} keeps their own word, {existing.person.traditional}, until you remove it.
          </p>
        )}
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={lbl}>Traditional 繁</span>
          <input
            className={input}
            value={f.traditional}
            onChange={(e) => setHanzi('traditional', e.target.value)}
          />
        </label>
        <label>
          <span className={lbl}>Simplified 简</span>
          <input
            className={input}
            value={f.simplified}
            onChange={(e) => setHanzi('simplified', e.target.value)}
          />
        </label>
        <label>
          <span className={lbl}>Pinyin</span>
          <input
            className={input}
            value={f.pinyin}
            onChange={(e) => setDraft({ ...f, pinyin: e.target.value })}
          />
        </label>
        <label>
          <span className={lbl}>Jyutping 粵拼</span>
          <input
            className={input}
            value={f.jyutping}
            onChange={(e) => setDraft({ ...f, jyutping: e.target.value })}
          />
        </label>
      </div>
      <div className="flex gap-2">
        <button
          onClick={save}
          disabled={busy}
          className="rounded-full bg-stone-900 px-3 py-1 text-xs font-medium text-white disabled:opacity-40"
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        {saved && (
          <button onClick={remove} disabled={busy} className="rounded-full px-2 text-xs text-red-600">
            Remove override
          </button>
        )}
        <button onClick={onCancel} className="rounded-full px-2 text-xs text-stone-500">
          Cancel
        </button>
      </div>
    </div>
  );
}

type RelKind = 'child' | 'parent' | 'spouse' | 'partner' | 'sibling';

const opposite = (g: Gender | null): Gender | '' =>
  g === 'male' ? 'female' : g === 'female' ? 'male' : '';

function AddRelativeForm({
  treeId,
  anchor,
  people,
  hiddenPeople,
  relationships,
  ops,
  onDone,
}: {
  treeId: string;
  anchor: Person;
  people: Person[];
  hiddenPeople: Person[];
  relationships: Relationship[];
  ops: TreeOps;
  /** called with the created person's id (null when linking an existing person) */
  onDone: (newPersonId: string | null) => void;
}) {
  const [kind, setKindState] = useState<RelKind>('child');
  const [existingId, setExistingId] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameZh, setNameZh] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [genderTouched, setGenderTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  // Anchor's spouses/partners — offered as co-parents when adding a child, so
  // both parents get linked in one step. A sole current spouse/partner is
  // pre-checked; with several (current or former) none are, so the user picks.
  const spouseLinks = relationships
    .filter(
      (r) =>
        (r.type === 'marriage' || r.type === 'partner') &&
        (r.person_a === anchor.id || r.person_b === anchor.id)
    )
    .map((r) => ({
      id: r.person_a === anchor.id ? r.person_b : r.person_a,
      ended: r.ended,
    }));
  const [coParentIds, setCoParentIds] = useState<Set<string>>(
    () =>
      new Set(spouseLinks.length === 1 ? spouseLinks.filter((s) => !s.ended).map((s) => s.id) : [])
  );
  const toggleCoParent = (id: string) =>
    setCoParentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // For a spouse/partner, assume the opposite gender of the anchor (editable).
  const setKind = (k: RelKind) => {
    setKindState(k);
    if (!genderTouched) {
      setGender(k === 'spouse' || k === 'partner' ? opposite(anchor.gender) : '');
    }
  };

  const anchorParentIds = relationships
    .filter(
      (r) => (r.type === 'parent' || r.type === 'adoptive_parent') && r.person_b === anchor.id
    )
    .map((r) => r.person_a);

  // Sibling with no parent on record: a placeholder parent is auto-created to link them.
  const needsPlaceholderParent = kind === 'sibling' && anchorParentIds.length === 0;

  const relRowsFor = (otherId: string, helperIds: string[] = []): Record<string, unknown>[] => {
    if (kind === 'sibling') {
      if (anchorParentIds.length) {
        return anchorParentIds.map((pid) => ({
          tree_id: treeId,
          type: 'parent',
          person_a: pid,
          person_b: otherId,
        }));
      }
      return helperIds.flatMap((pid) => [
        { tree_id: treeId, type: 'parent', person_a: pid, person_b: anchor.id },
        { tree_id: treeId, type: 'parent', person_a: pid, person_b: otherId },
      ]);
    }
    if (kind === 'child') {
      return [
        { tree_id: treeId, type: 'parent', person_a: anchor.id, person_b: otherId },
        ...[...coParentIds].map((pid) => ({
          tree_id: treeId,
          type: 'parent',
          person_a: pid,
          person_b: otherId,
        })),
      ];
    }
    const rel =
      kind === 'parent'
        ? { type: 'parent', person_a: otherId, person_b: anchor.id }
        : {
            type: kind === 'spouse' ? 'marriage' : 'partner',
            person_a: anchor.id,
            person_b: otherId,
          };
    return [{ tree_id: treeId, ...rel }];
  };

  const duplicateExists = (otherId: string): boolean =>
    relRowsFor(otherId).some((row) =>
      relationships.some(
        (r) =>
          r.type === row.type &&
          ((r.person_a === row.person_a && r.person_b === row.person_b) ||
            ((r.type === 'marriage' || r.type === 'partner') &&
              r.person_a === row.person_b &&
              r.person_b === row.person_a))
      )
    );

  const save = async () => {
    if (!existingId && !nameEn.trim() && !nameZh.trim()) {
      alert('Give the new person a name.');
      return;
    }
    if (existingId && duplicateExists(existingId)) {
      alert('That relationship already exists.');
      return;
    }
    if (!existingId) {
      const en = nameEn.trim().toLowerCase();
      const zh = nameZh.trim();
      const dupe = [...people, ...hiddenPeople].find(
        (x) => (en && x.name_en.trim().toLowerCase() === en) || (zh && x.name_zh.trim() === zh)
      );
      if (
        dupe &&
        !confirm(
          `${pickerName(dupe)} is already in this tree. Add a second person with the same name anyway?\n\nIf this is the same person, cancel and pick them from the "existing person" list instead.`
        )
      )
        return;
    }
    setBusy(true);
    const newPersonRow = existingId
      ? null
      : {
          tree_id: treeId,
          name_en: nameEn.trim(),
          name_zh: nameZh.trim(),
          gender: gender || null,
        };
    let helperRows: Record<string, unknown>[] | undefined;
    if (needsPlaceholderParent) {
      const sibling = existingId
        ? [...people, ...hiddenPeople].find((x) => x.id === existingId)
        : null;
      const siblingName = sibling ? displayName(sibling) : nameEn.trim() || nameZh.trim();
      helperRows = [
        {
          tree_id: treeId,
          name_en: `Parent of ${displayName(anchor)} and ${siblingName}`,
          placeholder: true,
        },
      ];
    }
    const { ok, newPersonId } = await ops.addRelative(
      newPersonRow,
      relRowsFor,
      existingId || undefined,
      helperRows
    );
    setBusy(false);
    if (ok) onDone(newPersonId);
  };

  return (
    <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
      <div className="space-y-2">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as RelKind)}
          className="w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
        >
          <option value="child">Child of {displayName(anchor)}</option>
          <option value="parent">Parent of {displayName(anchor)}</option>
          <option value="sibling">Sibling of {displayName(anchor)}</option>
          <option value="spouse">Spouse of {displayName(anchor)}</option>
          <option value="partner">Partner (unmarried 伴侶) of {displayName(anchor)}</option>
        </select>
        <select
          value={existingId}
          onChange={(e) => setExistingId(e.target.value)}
          className="w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
        >
          <option value="">➕ New person…</option>
          {people
            .filter((x) => x.id !== anchor.id)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {pickerName(x)}
              </option>
            ))}
          {hiddenPeople.length > 0 && (
            <optgroup label="In tree, outside your view — link instead of re-adding">
              {hiddenPeople.map((x) => (
                <option key={x.id} value={x.id}>
                  {pickerName(x)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>
      <div className="space-y-2 pl-3 empty:hidden">
        {kind === 'child' && spouseLinks.length > 0 && (
          <div className="space-y-1 text-xs text-stone-600">
            {spouseLinks.map((s) => {
              const sp = people.find((x) => x.id === s.id) ?? hiddenPeople.find((x) => x.id === s.id);
              if (!sp) return null;
              return (
                <label key={s.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={coParentIds.has(s.id)}
                    onChange={() => toggleCoParent(s.id)}
                    className="h-3.5 w-3.5 accent-stone-900"
                  />
                  Also add {displayName(sp)}
                  {s.ended ? ' (former spouse)' : ''} as a parent
                </label>
              );
            })}
          </div>
        )}
        {needsPlaceholderParent && (
          <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-700">
            {displayName(anchor)} has no parent on record, so a placeholder parent (“Parent of
            … and …”) will be added to link the siblings. Edit it later to fill in the real
            parent.
          </p>
        )}
        {!existingId && (
          <div className="flex gap-2">
            <input
              placeholder="中文名"
              value={nameZh}
              onChange={(e) => setNameZh(e.target.value)}
              className="w-24 rounded-lg border border-stone-300 px-2 py-1.5 text-xs"
            />
            <input
              placeholder="English name"
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-stone-300 px-2 py-1.5 text-xs"
            />
            <select
              value={gender}
              onChange={(e) => {
                setGender(e.target.value as Gender | '');
                setGenderTouched(true);
              }}
              className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
            >
              <option value="">Gender?</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </div>
        )}
      </div>
      <button
        onClick={save}
        disabled={busy}
        className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
      >
        {busy ? 'Saving…' : 'Add'}
      </button>
      <p className="text-[10px] text-stone-400">
        Gender is used to compute Chinese honorifics (爸爸 vs 妈妈, 哥哥 vs 姐姐).
      </p>
    </div>
  );
}

export function PersonForm({
  treeId,
  person,
  photoUrl,
  others,
  ops,
  onDone,
  onCancel,
  onDirtyChange,
}: {
  treeId: string;
  person: Person | null; // null = create standalone
  /** signed URL of the person's current photo, if any */
  photoUrl?: string | null;
  /** existing people, for a same-name warning when creating (create mode only) */
  others?: Person[];
  ops: TreeOps;
  onDone: (personId: string | null) => void;
  onCancel: () => void;
  /** reports whether the form has unsaved changes (for close-confirmation) */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [f, setF] = useState({
    name_en: person?.name_en ?? '',
    name_zh: person?.name_zh ?? '',
    gender: (person?.gender ?? '') as Gender | '',
    nicknames: person?.nicknames.join(', ') ?? '',
    occupations: person?.occupations.join(', ') ?? '',
    phone: person?.phone ?? '',
    email: person?.email ?? '',
    facebook_url: person?.facebook_url ?? '',
    birth: toPartialDateFields(person?.birth_date ?? null, person?.birth_date_precision ?? 'day'),
    birth_place: person?.birth_place ?? '',
    death: toPartialDateFields(person?.death_date ?? null, person?.death_date_precision ?? 'day'),
    death_place: person?.death_place ?? '',
    bio_short: person?.bio_short ?? '',
    bio_md: person?.bio_md ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [preview, setPreview] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<Blob | null>(null);
  const [pendingPhotoUrl, setPendingPhotoUrl] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const supabase = createClient();

  const onPhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { processProfilePhoto } = await import('@/lib/photo');
      const blob = await processProfilePhoto(file);
      if (pendingPhotoUrl) URL.revokeObjectURL(pendingPhotoUrl);
      setPendingPhoto(blob);
      setPendingPhotoUrl(URL.createObjectURL(blob));
      setRemovePhoto(false);
      onDirtyChange?.(true);
    } catch {
      alert('Could not read that image — try a JPEG or PNG.');
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setF({ ...f, [k]: e.target.value });
    onDirtyChange?.(true);
  };

  const generateShort = async () => {
    if (!f.bio_md.trim()) {
      alert('Write the biography first, then generate a summary from it.');
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch('/api/short-bio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bio: f.bio_md }),
      });
      const json = await res.json();
      if (res.ok) setF((prev) => ({ ...prev, bio_short: json.short }));
      else alert(json.error ?? 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const facebookUrl = normalizeFacebookUrl(f.facebook_url);
  const birth = toStoredPartialDate(f.birth);
  const death = toStoredPartialDate(f.death);

  const save = async () => {
    if (facebookUrl === null || birth === 'invalid' || death === 'invalid') return;
    if (!person && others) {
      const en = f.name_en.trim().toLowerCase();
      const zh = f.name_zh.trim();
      const dupe = others.find(
        (x) => (en && x.name_en.trim().toLowerCase() === en) || (zh && x.name_zh.trim() === zh)
      );
      if (
        dupe &&
        !confirm(
          `${displayName(dupe)} is already in this tree. Add a second person with the same name anyway?`
        )
      )
        return;
    }
    setBusy(true);
    let photo_path = person?.photo_path ?? null;
    if (pendingPhoto) {
      const path = `${treeId}/${crypto.randomUUID()}.jpg`;
      const { error: upErr } = await supabase.storage
        .from('photos')
        .upload(path, pendingPhoto, { contentType: 'image/jpeg' });
      if (upErr) {
        alert(`Photo upload failed: ${upErr.message}`);
        setBusy(false);
        return;
      }
      photo_path = path;
    } else if (removePhoto) {
      photo_path = null;
    }
    // Old photo files are kept (like recording history) so undo can restore them.
    const row = {
      photo_path,
      tree_id: treeId,
      name_en: f.name_en.trim(),
      name_zh: f.name_zh.trim(),
      gender: f.gender || null,
      nicknames: f.nicknames.split(',').map((s) => s.trim()).filter(Boolean),
      occupations: f.occupations.split(',').map((s) => s.trim()).filter(Boolean),
      phone: f.phone.trim(),
      email: f.email.trim(),
      facebook_url: facebookUrl,
      birth_date: birth?.date ?? null,
      birth_date_precision: birth?.precision ?? 'day',
      // No form control (by design): kept from the record or CSV, cleared with the date.
      birth_date_estimated: !!birth && (person?.birth_date_estimated ?? false),
      birth_place: f.birth_place.trim(),
      death_date: death?.date ?? null,
      death_date_precision: death?.precision ?? 'day',
      death_place: f.death_place.trim(),
      bio_short: f.bio_short.slice(0, 140),
      bio_md: f.bio_md,
      // Editing a placeholder promotes it to a normal person.
      placeholder: false,
      updated_at: new Date().toISOString(),
    };
    if (person) {
      const patch = { ...row } as Partial<typeof row>;
      delete patch.tree_id;
      const ok = await ops.updatePerson(person, patch);
      setBusy(false);
      if (ok) {
        onDirtyChange?.(false);
        onDone(person.id);
      }
    } else {
      const id = await ops.insertPerson(row);
      setBusy(false);
      if (id) {
        onDirtyChange?.(false);
        onDone(id);
      }
    }
  };

  const input = 'w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm';
  const label = 'block text-[11px] uppercase tracking-wide text-stone-400 mb-0.5';

  const shownPhoto = pendingPhotoUrl ?? (removePhoto ? null : (photoUrl ?? null));

  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-3">
        {shownPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={shownPhoto}
            alt="Profile photo"
            className="h-16 w-16 rounded-lg object-cover ring-1 ring-stone-200"
          />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-stone-100 text-2xl text-stone-400">
            👤
          </div>
        )}
        <div className="space-y-1">
          <div className="flex gap-2">
            <label className="cursor-pointer rounded-full bg-stone-200 px-3 py-1.5 text-xs font-medium hover:bg-stone-300">
              {shownPhoto ? 'Replace photo' : 'Add photo'}
              <input type="file" accept="image/*" className="hidden" onChange={onPhotoPick} />
            </label>
            {shownPhoto && (
              <button
                onClick={() => {
                  if (pendingPhotoUrl) URL.revokeObjectURL(pendingPhotoUrl);
                  setPendingPhoto(null);
                  setPendingPhotoUrl(null);
                  setRemovePhoto(true);
                  onDirtyChange?.(true);
                }}
                className="rounded-full px-3 py-1.5 text-xs text-red-600 hover:bg-red-50"
              >
                Remove
              </button>
            )}
          </div>
          <p className="text-[10px] leading-snug text-stone-400">
            Passport-photo style: front-facing, head and shoulders, plain background.
            Cropped to a square automatically.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <span className={label}>中文名 Chinese name</span>
          <input className={input} value={f.name_zh} onChange={set('name_zh')} />
        </div>
        <div>
          <span className={label}>English name</span>
          <input className={input} value={f.name_en} onChange={set('name_en')} />
        </div>
        <div>
          <span className={label}>Gender (for honorifics)</span>
          <select className={input} value={f.gender} onChange={set('gender')}>
            <option value="">—</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </div>
        <div>
          <span className={label}>Nicknames (comma-sep)</span>
          <input className={input} value={f.nicknames} onChange={set('nicknames')} />
        </div>
        <div>
          <span className={label}>Phone</span>
          <input className={input} value={f.phone} onChange={set('phone')} />
        </div>
        <div>
          <span className={label}>Email</span>
          <input className={input} value={f.email} onChange={set('email')} />
        </div>
        <div className="col-span-2">
          <span className={label}>Facebook profile</span>
          <input
            className={input}
            value={f.facebook_url}
            onChange={set('facebook_url')}
            placeholder="facebook.com/jane.doe or profile link"
            aria-invalid={facebookUrl === null}
            aria-describedby="facebook-url-error"
          />
          {facebookUrl === null && (
            <p id="facebook-url-error" className="mt-0.5 text-[11px] text-red-600">
              Paste a facebook.com profile link or username.
            </p>
          )}
        </div>
        <div className="col-span-2">
          <span className={label}>Birth date (year, month and day optional)</span>
          <PartialDateInput
            label="Birth"
            value={f.birth}
            invalid={birth === 'invalid'}
            onChange={(v) => {
              setF({ ...f, birth: v });
              onDirtyChange?.(true);
            }}
          />
        </div>
        <div className="col-span-2">
          <span className={label}>Birth place</span>
          <input className={input} value={f.birth_place} onChange={set('birth_place')} />
        </div>
        <div className="col-span-2">
          <span className={label}>Occupations (comma-sep)</span>
          <input
            className={input}
            value={f.occupations}
            onChange={set('occupations')}
            placeholder="e.g. chef, restaurant owner"
          />
        </div>
        <div className="col-span-2">
          <span className={label}>Death date (year, month and day optional)</span>
          <PartialDateInput
            label="Death"
            value={f.death}
            invalid={death === 'invalid'}
            onChange={(v) => {
              setF({ ...f, death: v });
              onDirtyChange?.(true);
            }}
          />
        </div>
        <div className="col-span-2">
          <span className={label}>Death place</span>
          <input className={input} value={f.death_place} onChange={set('death_place')} />
        </div>
      </div>

      <div>
        <span className={label}>
          Short bio ({f.bio_short.length}/140){' '}
          {AI_SUMMARY_ENABLED && (
            <button
              onClick={generateShort}
              disabled={generating}
              className="ml-1 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 hover:bg-violet-200 disabled:opacity-40"
            >
              {generating ? 'Generating…' : '✨ AI generate from biography'}
            </button>
          )}
        </span>
        <textarea
          className={input}
          rows={2}
          maxLength={140}
          value={f.bio_short}
          onChange={set('bio_short')}
        />
      </div>

      <div>
        <span className={label}>
          Biography (markdown){' '}
          <button
            onClick={() => setPreview((v) => !v)}
            className="ml-1 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600 hover:bg-stone-200"
          >
            {preview ? 'Edit' : 'Preview'}
          </button>
        </span>
        {preview ? (
          <div className="prose prose-sm prose-stone max-w-none rounded-lg border border-stone-200 p-2">
            <ReactMarkdown>{f.bio_md || '*Nothing yet*'}</ReactMarkdown>
          </div>
        ) : (
          <textarea className={input} rows={6} value={f.bio_md} onChange={set('bio_md')} />
        )}
      </div>

      <div className="flex gap-2">
        <button
          onClick={save}
          disabled={busy || facebookUrl === null || birth === 'invalid' || death === 'invalid'}
          className="rounded-full bg-stone-900 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button
          onClick={() => {
            onDirtyChange?.(false);
            onCancel();
          }}
          className="rounded-full bg-stone-200 px-4 py-1.5 text-xs"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
