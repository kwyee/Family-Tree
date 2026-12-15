'use client';
import { useState } from 'react';
import type { TreeOps } from '@/lib/ops';
import type { Person, Relationship, RelationshipType } from '@/lib/types';
import { displayName } from '@/lib/types';
import { formatPartialDate } from '@/lib/partialDate';

export function RelationshipPanel({
  relationship: r,
  people,
  canEdit,
  ops,
  onClose,
  onChanged,
  onDirtyChange,
}: {
  relationship: Relationship;
  people: Person[];
  canEdit: boolean;
  ops: TreeOps;
  onClose: () => void;
  onChanged: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [f, setF] = useState({
    type: r.type as RelationshipType,
    start_date: r.start_date ?? '',
    ended: r.ended,
    end_date: r.end_date ?? '',
    desc_short: r.desc_short,
    desc_md: r.desc_md,
  });
  const [busy, setBusy] = useState(false);
  const upd = (patch: Partial<typeof f>) => {
    setF((prev) => ({ ...prev, ...patch }));
    onDirtyChange?.(true);
  };
  const a = people.find((p) => p.id === r.person_a);
  const b = people.find((p) => p.id === r.person_b);

  const save = async () => {
    setBusy(true);
    const parental = f.type === 'parent' || f.type === 'adoptive_parent';
    const ok = await ops.updateRelationship(r, {
      type: f.type,
      // Parent-child relationships have no date of their own — they begin at
      // the child's birth, which lives on the child's record.
      start_date: parental ? null : f.start_date || null,
      ended: f.ended,
      // An end date only makes sense on an ended relationship.
      end_date: f.ended ? f.end_date || null : null,
      desc_short: f.desc_short.slice(0, 140),
      desc_md: f.desc_md,
    });
    setBusy(false);
    if (ok) {
      onDirtyChange?.(false);
      onChanged();
      onClose();
    }
  };

  const remove = async () => {
    if (!confirm('Delete this relationship?')) return;
    if (await ops.deleteRelationship(r)) {
      onDirtyChange?.(false);
      onChanged();
      onClose();
    }
  };

  // A parent link entered backwards can be flipped instead of delete + re-add.
  const swapDirection = async () => {
    if (await ops.updateRelationship(r, { person_a: r.person_b, person_b: r.person_a })) {
      onDirtyChange?.(false);
      onChanged();
      onClose();
    }
  };

  const cancel = () => {
    onDirtyChange?.(false);
    onClose();
  };

  const input = 'w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm';
  const label = 'block text-[11px] uppercase tracking-wide text-stone-400 mb-0.5';
  const isParental = f.type === 'parent' || f.type === 'adoptive_parent';

  return (
    <div className="pointer-events-auto fixed inset-x-0 bottom-0 z-20 max-h-[70dvh] overflow-y-auto rounded-t-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:inset-x-auto sm:right-4 sm:top-16 sm:bottom-auto sm:w-[380px] sm:rounded-2xl">
      <div className="mb-3 flex items-start justify-between">
        <h2 className="text-base font-semibold">
          {a ? displayName(a) : '?'}{' '}
          <span className="text-stone-400 font-normal">
            {isParental ? '→' : '⇄'}
          </span>{' '}
          {b ? displayName(b) : '?'}
        </h2>
        <button onClick={onClose} className="rounded-full px-2 text-stone-400 hover:text-stone-700">
          ✕
        </button>
      </div>

      <div className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className={label}>Type</span>
            <select
              className={input}
              disabled={!canEdit}
              value={f.type}
              onChange={(e) => upd({ type: e.target.value as RelationshipType })}
            >
              <option value="marriage">Marriage 婚姻</option>
              <option value="partner">Partner 伴侶</option>
              <option value="parent">Parent → child 親生</option>
              <option value="adoptive_parent">Adoptive parent → child 領養</option>
            </select>
            {isParental && (
              <p className="mt-0.5 text-[10px] text-stone-400">
                {a ? displayName(a) : '?'} is the parent
                {canEdit && (
                  <>
                    {' · '}
                    <button
                      onClick={swapDirection}
                      className="underline hover:text-stone-600"
                      title={`Entered backwards? Make ${b ? displayName(b) : '?'} the parent instead`}
                    >
                      swap
                    </button>
                  </>
                )}
              </p>
            )}
          </div>
          <div>
            <span className={label}>Date</span>
            {isParental ? (
              <>
                {/* text, not a date input: a year-only birth date must not show as Jan 1 */}
                <input
                  className={`${input} bg-stone-50 text-stone-500`}
                  disabled
                  value={b?.birth_date ? formatPartialDate(b.birth_date, b.birth_date_precision) : ''}
                />
                <p className="mt-0.5 text-[10px] text-stone-400">
                  Fixed to {b ? displayName(b) : 'the child'}&apos;s birth date
                </p>
              </>
            ) : (
              <input
                type="date"
                className={input}
                disabled={!canEdit}
                value={f.start_date}
                onChange={(e) => upd({ start_date: e.target.value })}
              />
            )}
          </div>
        </div>

        {!isParental && (
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={f.ended}
                onChange={(e) => upd({ ended: e.target.checked })}
                className="h-4 w-4 accent-stone-900"
              />
              Ended (e.g. divorce — shown as a faded line)
            </label>
            {f.ended && (
              <input
                type="date"
                className="rounded-lg border border-stone-300 px-2 py-1 text-xs"
                disabled={!canEdit}
                value={f.end_date}
                onChange={(e) => upd({ end_date: e.target.value })}
              />
            )}
          </div>
        )}

        <div>
          <span className={label}>Short description ({f.desc_short.length}/140)</span>
          <textarea
            className={input}
            rows={2}
            maxLength={140}
            disabled={!canEdit}
            value={f.desc_short}
            onChange={(e) => upd({ desc_short: e.target.value })}
          />
        </div>
        <div>
          <span className={label}>Story (markdown)</span>
          <textarea
            className={input}
            rows={4}
            disabled={!canEdit}
            value={f.desc_md}
            onChange={(e) => upd({ desc_md: e.target.value })}
          />
        </div>

        {canEdit && (
          <div className="flex gap-2">
            <button
              onClick={save}
              disabled={busy}
              className="rounded-full bg-stone-900 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button
              onClick={cancel}
              className="rounded-full bg-stone-200 px-3 py-1.5 text-xs font-medium hover:bg-stone-300"
            >
              Cancel
            </button>
            <button
              onClick={remove}
              className="rounded-full px-3 py-1.5 text-xs text-red-600 hover:bg-red-50"
            >
              Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
