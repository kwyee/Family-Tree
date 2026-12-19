'use client';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  displayName,
  type Person,
  type Relationship,
  type Tree,
  type TreeMember,
  type HonorificOverride,
} from '@/lib/types';
import {
  peopleToCsv,
  relationshipsToCsv,
  parsePeopleCsv,
  parseRelationshipsCsv,
  downloadText,
} from '@/lib/csv';
import { DisplaySettings } from '@/components/DisplaySettings';

function pickerName(p: Person): string {
  return p.birth_date ? `${displayName(p)} (b. ${p.birth_date.slice(0, 4)})` : displayName(p);
}

export default function TreeSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: treeId } = use(params);
  const supabase = useRef(createClient()).current;
  const router = useRouter();
  const [tree, setTree] = useState<Tree | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [members, setMembers] = useState<TreeMember[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [overrides, setOverrides] = useState<HonorificOverride[]>([]);
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePersonId, setInvitePersonId] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [renameTo, setRenameTo] = useState('');
  const [status, setStatus] = useState('');
  const peopleFile = useRef<HTMLInputElement>(null);
  const relsFile = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    setMyUserId(user?.id ?? null);
    const [{ data: t }, { data }, { data: ppl }, { data: ovr }] = await Promise.all([
      supabase.from('trees').select('*').eq('id', treeId).maybeSingle(),
      supabase.from('tree_members').select('*').eq('tree_id', treeId).order('created_at'),
      supabase.from('people').select('*').eq('tree_id', treeId).order('name_en'),
      supabase.from('honorific_overrides').select('*').eq('tree_id', treeId).order('term_key'),
    ]);
    if (!t) {
      setNotFound(true);
      return;
    }
    const loaded = t as Tree;
    setTree(loaded);
    setRenameTo((cur) => cur || loaded.name);
    setMembers((data as TreeMember[]) ?? []);
    setPeople((ppl as Person[]) ?? []);
    setOverrides((ovr as HonorificOverride[]) ?? []);
  }, [supabase, treeId]);

  useEffect(() => {
    load();
  }, [load]);

  const isOwner = members.some((m) => m.user_id === myUserId && m.role === 'owner');
  const canEdit =
    isOwner || members.some((m) => m.user_id === myUserId && m.role === 'editor');

  const claimedPersonIds = new Set(members.map((m) => m.me_person_id).filter(Boolean));
  const invitablePeople = people.filter((p) => !claimedPersonIds.has(p.id));

  const invite = async () => {
    const email = inviteEmail.trim().toLowerCase();
    if (!email.includes('@')) return;
    if (!invitePersonId) {
      alert('Pick which person in the tree this invite is for — members are permanently linked to their person.');
      return;
    }
    const { error } = await supabase.from('tree_members').insert({
      tree_id: treeId,
      invited_email: email,
      role: inviteRole,
      me_person_id: invitePersonId,
    });
    if (error) alert(error.message);
    else {
      setInviteEmail('');
      setInvitePersonId('');
      setStatus(`Invited ${email} — when they sign in they'll be linked to their person in the tree.`);
      load();
    }
  };

  const removeMember = async (m: TreeMember) => {
    if (!confirm('Remove this member?')) return;
    await supabase.from('tree_members').delete().eq('id', m.id);
    load();
  };

  /** Who a person-specific override is for; null when it applies to everyone. */
  const overrideFor = (o: HonorificOverride): string | null => {
    if (!o.person_id) return null;
    const p = people.find((x) => x.id === o.person_id);
    return p ? pickerName(p) : 'one person';
  };

  const removeOverride = async (o: HonorificOverride) => {
    const who = overrideFor(o);
    if (
      !confirm(
        `Remove the override for ${o.term_key} (shown as ${o.traditional}${who ? `, only for ${who}` : ''})?`
      )
    )
      return;
    const { error } = await supabase.from('honorific_overrides').delete().eq('id', o.id);
    if (error) alert(error.message);
    else load();
  };

  const renameTree = async () => {
    const name = renameTo.trim();
    if (!name || !tree || name === tree.name) return;
    const { error } = await supabase.from('trees').update({ name }).eq('id', treeId);
    if (error) alert(error.message);
    else {
      setStatus(`Renamed to "${name}".`);
      load();
    }
  };

  const deleteTree = async () => {
    if (!tree) return;
    const typed = prompt(
      `This permanently deletes "${tree.name}" — every person, relationship, recording, and member. This cannot be undone.\n\nType the family name to confirm:`
    );
    if (typed === null) return;
    if (typed.trim() !== tree.name) {
      alert('The name did not match — nothing was deleted.');
      return;
    }
    const { error } = await supabase.from('trees').delete().eq('id', treeId);
    if (error) alert(error.message);
    else router.push('/');
  };

  const exportCsv = async () => {
    const [{ data: ppl }, { data: rels }] = await Promise.all([
      supabase.from('people').select('*').eq('tree_id', treeId),
      supabase.from('relationships').select('*').eq('tree_id', treeId),
    ]);
    downloadText('people.csv', peopleToCsv((ppl as Person[]) ?? []));
    downloadText('relationships.csv', relationshipsToCsv((rels as Relationship[]) ?? []));
    setStatus('Exported people.csv and relationships.csv');
  };

  const readFile = (f: File): Promise<string> =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = rej;
      r.readAsText(f);
    });

  const importPeople = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await readFile(f);
    const rows = parsePeopleCsv(text, treeId);
    if (!rows.length) {
      setStatus('people.csv: no rows found');
      return;
    }
    const { error } = await supabase.from('people').upsert(rows, { onConflict: 'id' });
    if (error) alert(error.message);
    else {
      setStatus(`Imported ${rows.length} people. Now import relationships.csv.`);
      await load();
    }
    e.target.value = '';
  };

  const importRels = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await readFile(f);
    const { data: existing } = await supabase.from('people').select('id').eq('tree_id', treeId);
    const valid = new Set((existing ?? []).map((p: { id: string }) => p.id));
    const { rows, errors } = parseRelationshipsCsv(text, treeId, valid);
    if (rows.length) {
      const { error } = await supabase.from('relationships').upsert(rows, { onConflict: 'id' });
      if (error) errors.push(error.message);
    }
    setStatus(
      `Imported ${rows.length} relationships.` + (errors.length ? ` Issues: ${errors.join('; ')}` : '')
    );
    await load();
    e.target.value = '';
  };

  const section = 'rounded-2xl border border-stone-200 bg-white p-5';

  if (notFound) {
    return (
      <main className="mx-auto max-w-2xl p-6 sm:p-10">
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <h1 className="mb-2 text-xl font-semibold">Family not found</h1>
          <p className="mb-4 text-sm text-stone-500">
            This family tree doesn&apos;t exist, or you&apos;re not a member of it.
          </p>
          <Link href="/" className="text-sm underline">
            ← Back to your trees
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6 sm:p-10">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          Family settings{tree ? ` · ${tree.name}` : ''}
        </h1>
        <Link href={`/tree/${treeId}`} className="text-sm text-stone-600 underline">
          ← Back to tree
        </Link>
      </header>

      <section className={section}>
        <h2 className="mb-3 font-semibold">Members</h2>
        <ul className="mb-4 divide-y divide-stone-100 text-sm">
          {members.map((m) => {
            const linked = people.find((p) => p.id === m.me_person_id);
            return (
            <li key={m.id} className="flex items-center justify-between py-2">
              <span>
                {m.invited_email ?? (m.user_id === myUserId ? 'You' : m.user_id?.slice(0, 8))}
                {linked && <span className="ml-1 text-stone-400">is {displayName(linked)}</span>}
                <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-500">
                  {m.invited_email ? `invited · ${m.role}` : m.role}
                </span>
              </span>
              {isOwner && m.role !== 'owner' && (
                <button
                  onClick={() => removeMember(m)}
                  className="text-xs text-red-600 hover:underline"
                >
                  Remove
                </button>
              )}
            </li>
            );
          })}
        </ul>
        {isOwner && (
          <>
            <div className="flex flex-wrap gap-2">
              <input
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="family@gmail.com"
                className="min-w-0 flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
              <select
                value={invitePersonId}
                onChange={(e) => setInvitePersonId(e.target.value)}
                className="max-w-[200px] rounded-lg border border-stone-300 bg-white px-2 py-2 text-sm"
              >
                <option value="">Who are they?</option>
                {invitablePeople.map((p) => (
                  <option key={p.id} value={p.id}>
                    {pickerName(p)}
                  </option>
                ))}
              </select>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'editor' | 'viewer')}
                className="rounded-lg border border-stone-300 bg-white px-2 py-2 text-sm"
              >
                <option value="editor">Can edit</option>
                <option value="viewer">View only</option>
              </select>
              <button
                onClick={invite}
                className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white"
              >
                Invite
              </button>
            </div>
            <p className="mt-2 text-xs text-stone-400">
              Every member is permanently linked to a person in the tree — that link determines
              which side of the family they can see. Add them as a person first if they’re not in
              the tree yet.
            </p>
          </>
        )}
      </section>

      {overrides.length > 0 && (
        <section className={section}>
          <h2 className="mb-1 font-semibold">Honorific overrides</h2>
          <p className="mb-3 text-sm text-stone-500">
            Words this family says differently. Set them from any person&apos;s panel (the ✎ next
            to an honorific), for that person or for everyone with the same honorific; recordings
            and playback follow the custom word.
          </p>
          <ul className="divide-y divide-stone-100 text-sm">
            {overrides.map((o) => {
              const who = overrideFor(o);
              return (
              <li key={o.id} className="flex items-center justify-between py-2">
                <span>
                  <span className="text-stone-400">{o.term_key} →</span>{' '}
                  <b>{o.traditional}</b>
                  {o.simplified !== o.traditional && ` · ${o.simplified}`}
                  <span className="ml-2 text-xs text-stone-400">
                    {o.pinyin}
                    {o.jyutping && ` · ${o.jyutping}`}
                  </span>
                  <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-500">
                    {who ? `only ${who}` : 'everyone'}
                  </span>
                </span>
                {canEdit && (
                  <button
                    onClick={() => removeOverride(o)}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className={section}>
        <h2 className="mb-1 font-semibold">Import / export CSV</h2>
        <p className="mb-3 text-sm text-stone-500">
          Two files: <code>people.csv</code> and <code>relationships.csv</code>, linked by person
          ids. Import people first, then relationships. Re-importing an export updates rows in
          place.
        </p>
        <div className="flex flex-wrap gap-2 text-sm">
          <button
            onClick={exportCsv}
            className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white"
          >
            ⬇ Export both
          </button>
          <button
            onClick={() => peopleFile.current?.click()}
            className="rounded-lg bg-stone-200 px-4 py-2 font-medium hover:bg-stone-300"
          >
            ⬆ Import people.csv
          </button>
          <button
            onClick={() => relsFile.current?.click()}
            className="rounded-lg bg-stone-200 px-4 py-2 font-medium hover:bg-stone-300"
          >
            ⬆ Import relationships.csv
          </button>
          <input ref={peopleFile} type="file" accept=".csv,text/csv" className="hidden" onChange={importPeople} />
          <input ref={relsFile} type="file" accept=".csv,text/csv" className="hidden" onChange={importRels} />
        </div>
      </section>

      {status && <p className="text-sm text-emerald-700">{status}</p>}

      {isOwner && tree && (
        <section className={section}>
          <h2 className="mb-3 font-semibold">This family</h2>
          <div className="mb-4 flex flex-wrap gap-2">
            <input
              value={renameTo}
              onChange={(e) => setRenameTo(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
            <button
              onClick={renameTree}
              disabled={!renameTo.trim() || renameTo.trim() === tree.name}
              className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              Rename
            </button>
          </div>
          <button onClick={deleteTree} className="text-sm text-red-600 underline hover:text-red-800">
            Delete this family tree…
          </button>
          <p className="mt-1 text-xs text-stone-400">
            Deletes every person, relationship, recording, and member. You&apos;ll be asked to type
            the family name to confirm.
          </p>
        </section>
      )}

      <section className={section}>
        <h2 className="mb-1 font-semibold">Your display settings</h2>
        <p className="mb-3 text-sm text-stone-500">
          Personal to you — how honorifics are shown to <em>you</em>, in this family and
          every other one you belong to. Other members choose their own. Also editable in{' '}
          <Link href="/settings" className="underline">
            Settings
          </Link>
          .
        </p>
        <DisplaySettings />
      </section>
    </main>
  );
}
