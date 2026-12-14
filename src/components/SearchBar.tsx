'use client';
import { useMemo, useState } from 'react';
import type { Person } from '@/lib/types';
import { displayName } from '@/lib/types';
import type { Honorific } from '@/lib/kinship/honorific';
import type { SearchEntry } from '@/lib/search';
import { search } from '@/lib/search';

export function SearchBar({
  index,
  people,
  honorifics,
  hiddenIds,
  onPick,
}: {
  index: SearchEntry[];
  people: Person[];
  honorifics: Map<string, Honorific[]>;
  /** people inside a folded card; picking one unfolds it */
  hiddenIds: ReadonlySet<string>;
  onPick: (personId: string) => void;
}) {
  const [q, setQ] = useState('');
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const results = useMemo(() => search(index, q).slice(0, 8), [index, q]);

  return (
    <div className="relative w-full max-w-xs">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search name, pinyin, 稱謂…"
        className="w-full rounded-full border border-stone-300 bg-white/95 px-4 py-2 text-sm shadow-sm backdrop-blur"
      />
      {q && (
        <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-xl border border-stone-200 bg-white shadow-lg">
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-stone-400">No matches</li>
          )}
          {results.map((id) => {
            const p = byId.get(id);
            if (!p) return null;
            const h = honorifics.get(id)?.[0];
            const hidden = hiddenIds.has(id);
            return (
              <li key={id}>
                <button
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-stone-50 ${
                    hidden ? 'opacity-80' : ''
                  }`}
                  title={hidden ? 'In a folded card — selecting unfolds it' : undefined}
                  onClick={() => {
                    onPick(id);
                    setQ('');
                  }}
                >
                  <span className="truncate">{displayName(p)}{p.name_zh && p.name_en ? ` ${p.name_zh}` : ''}</span>
                  <span className="ml-2 flex shrink-0 items-center gap-2">
                    {hidden && (
                      <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500">
                        hidden
                      </span>
                    )}
                    {h && <span className="text-rose-600">{h.traditional}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
