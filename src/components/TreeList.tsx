'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import type { Tree } from '@/lib/types';

export function TreeList({ userEmail }: { userEmail: string }) {
  const [trees, setTrees] = useState<Tree[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const supabase = createClient();

  const load = async () => {
    await supabase.rpc('claim_invites'); // pick up invites sent to this email
    const { data } = await supabase.from('trees').select('*').order('created_at');
    setTrees(data ?? []);
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data fetch on mount
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createTree = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error } = await supabase
      .from('trees')
      .insert({ name: name.trim(), owner_id: user!.id });
    setBusy(false);
    if (!error) {
      setName('');
      load();
    } else {
      alert(error.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && createTree()}
          placeholder="New tree name, e.g. 陳家 The Chens"
          className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm bg-white"
        />
        <button
          onClick={createTree}
          disabled={busy || !name.trim()}
          className="rounded-lg bg-stone-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-40"
        >
          Create
        </button>
      </div>

      {trees === null ? (
        <p className="text-stone-500 text-sm">Loading…</p>
      ) : trees.length === 0 ? (
        <p className="text-stone-500 text-sm">
          No trees yet. Create one above — you can invite family members later.
        </p>
      ) : (
        <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
          {trees.map((t) => (
            <li key={t.id}>
              <Link
                href={`/tree/${t.id}`}
                className="flex items-center justify-between px-4 py-3 hover:bg-stone-50"
              >
                <span className="font-medium">{t.name}</span>
                <span className="text-stone-400 text-sm">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-stone-400">Signed in as {userEmail}</p>
    </div>
  );
}
