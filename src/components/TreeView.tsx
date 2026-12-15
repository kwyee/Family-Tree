'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ReactFlowProvider, type Edge } from '@xyflow/react';
import { createClient } from '@/lib/supabase/client';
import type {
  Person,
  Relationship,
  TreeMember,
  Profile,
  Recording,
  HonorificOverride,
} from '@/lib/types';
import { DEFAULT_PROFILE, displayName } from '@/lib/types';
import { createOps, type HistoryEntry } from '@/lib/ops';
import { buildGraph, findPathsFrom } from '@/lib/kinship/graph';
import { computeHorizon } from '@/lib/kinship/horizon';
import {
  computeHonorifics,
  applyHonorificOverride,
  type DisplayHonorific,
} from '@/lib/kinship/honorific';
import { englishKinship } from '@/lib/kinship/english';
import { buildFamilyGraph, computeLayout, NODE_H, NODE_W } from '@/lib/layout';
import {
  addFold,
  canFold,
  foldsHiding,
  foldsStorageKey,
  parseFolds,
  sanitizeFolds,
  serializeFolds,
} from '@/lib/folds';
import { buildSearchIndex } from '@/lib/search';
import { formatHonorific } from '@/lib/format';
import { TreeCanvas, type Focus } from './TreeCanvas';
import type { PersonFlowNode } from './PersonNode';
import { PersonPanel, PersonForm } from './PersonPanel';
import { RelationshipPanel } from './RelationshipPanel';
import { SearchBar } from './SearchBar';
import { useFoldAnimation } from './useFoldAnimation';

type Selection =
  | { kind: 'person'; id: string }
  | { kind: 'rel'; id: string }
  | { kind: 'new-person' }
  | null;

export function TreeView({ treeId, treeName }: { treeId: string; treeName: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [people, setPeople] = useState<Person[]>([]);
  const [rels, setRels] = useState<Relationship[]>([]);
  const [members, setMembers] = useState<TreeMember[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [viewAsId, setViewAsId] = useState<string | null>(null); // local lens only, never widens visibility
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);
  // Unsaved-changes guard: forms report dirty state; selection changes confirm first.
  const dirtyRef = useRef(false);
  const setDirty = useCallback((d: boolean) => {
    dirtyRef.current = d;
  }, []);
  const [profile, setProfile] = useState<Omit<Profile, 'user_id'>>(DEFAULT_PROFILE);
  const [recordingRows, setRecordingRows] = useState<Recording[]>([]);
  const [loading, setLoading] = useState(true);
  // Folded cards (parents, siblings and descendants hidden), saved per tree and user.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const foldsLoaded = useRef(false);
  const [toast, setToast] = useState<{ message: string; undo: () => void } | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  // Returns false when the user keeps their unsaved changes (callers skip focus etc).
  const changeSelection = useCallback((next: Selection): boolean => {
    if (dirtyRef.current && !confirm('Discard unsaved changes?')) return false;
    dirtyRef.current = false;
    setSelection(next);
    return true;
  }, []);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [overrides, setOverrides] = useState<Map<string, HonorificOverride>>(new Map());

  const reload = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    setUserId(user?.id ?? null);
    if (user && !foldsLoaded.current) {
      foldsLoaded.current = true;
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(foldsStorageKey(treeId, user.id));
      } catch {
        // storage unavailable (private mode, blocked): start unfolded
      }
      setCollapsed(new Set(parseFolds(raw)));
    }
    const [p, r, m, prof, rec, ovr] = await Promise.all([
      supabase.from('people').select('*').eq('tree_id', treeId).order('birth_date'),
      supabase.from('relationships').select('*').eq('tree_id', treeId),
      supabase.from('tree_members').select('*').eq('tree_id', treeId),
      user
        ? supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('recordings')
        .select('*')
        .eq('tree_id', treeId)
        .order('created_at', { ascending: false }),
      supabase.from('honorific_overrides').select('*').eq('tree_id', treeId),
    ]);
    setPeople((p.data as Person[]) ?? []);
    setRels((r.data as Relationship[]) ?? []);
    setMembers((m.data as TreeMember[]) ?? []);
    if (prof.data) {
      const rest = { ...(prof.data as Profile) } as Partial<Profile>;
      delete rest.user_id;
      setProfile(rest as Omit<Profile, 'user_id'>);
    }
    setRecordingRows((rec.data as Recording[]) ?? []);
    setOverrides(
      new Map(((ovr.data as HonorificOverride[]) ?? []).map((o) => [o.term_key, o]))
    );
    setLoading(false);
  }, [supabase, treeId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data fetch on mount
    reload();
  }, [reload]);

  // Live collaboration: other members' edits refresh this view automatically.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleReload = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(reload, 400);
    };
    const channel = supabase.channel(`tree-${treeId}`);
    for (const table of [
      'people',
      'relationships',
      'recordings',
      'tree_members',
      'honorific_overrides',
    ]) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `tree_id=eq.${treeId}` },
        scheduleReload
      );
    }
    channel.subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [supabase, treeId, reload]);

  const myMember = useMemo(
    () => members.find((m) => m.user_id === userId) ?? null,
    [members, userId]
  );
  const canEdit = myMember?.role === 'owner' || myMember?.role === 'editor';
  const myMeId = myMember?.me_person_id ?? null;
  // People someone is (or will be, via pending invite) linked to — cannot be deleted.
  const claimedIds = useMemo(
    () => new Set(members.map((m) => m.me_person_id).filter(Boolean) as string[]),
    [members]
  );

  // Latest recording per subject ('person:<id>' / 'term:<simplified>'); rows are newest-first.
  const latestRecordings = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of recordingRows) {
      const key = r.subject_kind === 'person' ? `person:${r.person_id}` : `term:${r.term_key}`;
      if (!map.has(key)) map.set(key, r.storage_path);
    }
    return map;
  }, [recordingRows]);

  // Visibility: my kinship horizon plus anyone I added myself. No horizon yet
  // (owner bootstrapping their first person) → see everything.
  const fullGraph = useMemo(() => buildGraph(people, rels), [people, rels]);
  const visibleIds = useMemo(() => {
    if (!myMeId || !fullGraph.people.has(myMeId)) return null;
    const h = computeHorizon(fullGraph, myMeId);
    for (const p of people) {
      if (p.created_by && p.created_by === userId) h.add(p.id);
    }
    return h;
  }, [fullGraph, myMeId, people, userId]);

  const visiblePeople = useMemo(
    () => (visibleIds ? people.filter((p) => visibleIds.has(p.id)) : people),
    [people, visibleIds]
  );
  const hiddenPeople = useMemo(
    () => (visibleIds ? people.filter((p) => !visibleIds.has(p.id)) : []),
    [people, visibleIds]
  );
  const visibleRels = useMemo(
    () =>
      visibleIds
        ? rels.filter((r) => visibleIds.has(r.person_a) && visibleIds.has(r.person_b))
        : rels,
    [rels, visibleIds]
  );

  const graph = useMemo(() => buildGraph(visiblePeople, visibleRels), [visiblePeople, visibleRels]);

  // Signed URLs for the profile photos of visible people (photos bucket is private).
  const [photoUrls, setPhotoUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    const paths = visiblePeople.map((p) => p.photo_path).filter(Boolean) as string[];
    if (!paths.length) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- no-op unless clearing stale URLs
      setPhotoUrls((prev) => (prev.size ? new Map() : prev));
      return;
    }
    let cancelled = false;
    supabase.storage
      .from('photos')
      .createSignedUrls(paths, 3600)
      .then(({ data }) => {
        if (cancelled || !data) return;
        const m = new Map<string, string>();
        for (const d of data) if (d.path && d.signedUrl) m.set(d.path, d.signedUrl);
        setPhotoUrls(m);
      });
    return () => {
      cancelled = true;
    };
  }, [visiblePeople, supabase]);

  const photoUrlFor = useCallback(
    (p: Person) => (p.photo_path ? (photoUrls.get(p.photo_path) ?? null) : null),
    [photoUrls]
  );

  // Honorific perspective: my own person, or a temporary "view as" lens.
  // The lens never widens visibility — it only recomputes titles.
  const perspectiveId =
    viewAsId && graph.people.has(viewAsId) ? viewAsId : myMeId;
  // TTS speaks as the perspective person, so match the voice to their gender.
  const voiceGender = (perspectiveId && graph.people.get(perspectiveId)?.gender) || null;

  const { honorifics, english } = useMemo(() => {
    const hon = new Map<string, DisplayHonorific[]>();
    const eng = new Map<string, string | null>();
    if (perspectiveId && graph.people.has(perspectiveId)) {
      const paths = findPathsFrom(graph, perspectiveId);
      for (const p of visiblePeople) {
        if (p.id === perspectiveId) continue;
        const path = paths.get(p.id);
        if (!path) continue;
        hon.set(
          p.id,
          computeHonorifics(graph, perspectiveId, p.id, path, profile.use_cantonese).map((h) =>
            applyHonorificOverride(h, overrides.get(h.simplified), profile.use_cantonese)
          )
        );
        eng.set(p.id, englishKinship(graph, perspectiveId, p.id, path));
      }
    }
    return { honorifics: hon, english: eng };
  }, [graph, perspectiveId, visiblePeople, profile.use_cantonese, overrides]);

  // First frame: center on "you" so the tree opens with your own honorific
  // context instead of a zoomed-out (or clipped) whole-tree fit.
  const didInitialFocus = useRef(false);
  const meIdRef = useRef<string | null>(null);
  meIdRef.current = myMeId && visiblePeople.some((p) => p.id === myMeId) ? myMeId : null;
  // After the canvas initializes (its fitView has applied), glide in to "you".
  const onCanvasReady = useCallback(() => {
    if (didInitialFocus.current) return;
    didInitialFocus.current = true;
    const id = meIdRef.current;
    if (id) setTimeout(() => setFocus({ id, nonce: 1, mode: 'center' }), 250);
  }, []);

  const searchIndex = useMemo(
    () => buildSearchIndex(visiblePeople, honorifics, english),
    [visiblePeople, honorifics, english]
  );

  const familyGraph = useMemo(
    () => buildFamilyGraph(visiblePeople, visibleRels),
    [visiblePeople, visibleRels]
  );
  // Stored folds can name people who are gone or nested in another fold.
  const activeFolds = useMemo(
    () => sanitizeFolds(familyGraph, collapsed, perspectiveId),
    [familyGraph, collapsed, perspectiveId]
  );

  const layout = useMemo(
    () => computeLayout(visiblePeople, visibleRels, activeFolds, activeFolds, perspectiveId),
    [visiblePeople, visibleRels, activeFolds, perspectiveId]
  );

  useEffect(() => {
    if (!userId || !foldsLoaded.current) return;
    try {
      localStorage.setItem(foldsStorageKey(treeId, userId), serializeFolds(collapsed));
    } catch {
      // storage full or unavailable: folds just won't survive a reload
    }
  }, [collapsed, treeId, userId]);

  const toggleCollapse = useCallback(
    (id: string) => {
      setCollapsed((prev) => {
        if (!prev.has(id)) return addFold(familyGraph, prev, id, perspectiveId);
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    },
    [familyGraph, perspectiveId]
  );

  // Cards currently showing a "+N" bubble.
  const foldedCards = useMemo(
    () =>
      [...activeFolds].filter(
        (id) => layout.positions.has(id) && (layout.hiddenBy.get(id)?.size ?? 0) > 0
      ),
    [activeFolds, layout]
  );

  const showAll = useCallback(() => {
    const n = layout.hidden.size;
    // Unfolding several cards at once is easy to regret: ask first.
    if (
      foldedCards.length >= 2 &&
      !confirm(
        `Show everyone? This opens ${foldedCards.length} folded cards (${n} hidden ${n === 1 ? 'person' : 'people'}).`
      )
    )
      return;
    const before = collapsed;
    setCollapsed(new Set());
    setToast({ message: 'Showing everyone', undo: () => setCollapsed(before) });
  }, [collapsed, foldedCards, layout.hidden]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  // Open whichever folds hide `id`, then bring it into view.
  const revealAndFocus = useCallback(
    (id: string, mode: Focus['mode']) => {
      const owners = foldsHiding(layout.hiddenBy, id);
      if (owners.length)
        setCollapsed((prev) => new Set([...prev].filter((f) => !owners.includes(f))));
      setFocus((f) => ({ id, nonce: (f?.nonce ?? 0) + 1, mode }));
    },
    [layout.hiddenBy]
  );

  const nodes: PersonFlowNode[] = useMemo(() => {
    return visiblePeople
      .filter((p) => layout.positions.has(p.id))
      .map((p) => {
        const h = honorifics.get(p.id)?.[0] ?? null;
        return {
          id: p.id,
          type: 'person' as const,
          position: layout.positions.get(p.id)!,
          // Cards are a fixed size. Passing it keeps React Flow's measurements
          // (and so the edges) across new node objects, e.g. every animation
          // frame; without it each update re-measures and edges blink out.
          measured: { width: NODE_W, height: NODE_H },
          data: {
            person: p,
            honorific: h ? formatHonorific(h, profile) : null,
            english: profile.show_cousin_removed ? (english.get(p.id) ?? null) : null,
            isMe: p.id === perspectiveId,
            canCollapse: canFold(familyGraph, p.id),
            isCollapsed: activeFolds.has(p.id),
            hiddenCount: activeFolds.has(p.id) ? (layout.hiddenBy.get(p.id)?.size ?? 0) : 0,
            recordingPath: h ? (latestRecordings.get(`term:${h.simplified}`) ?? null) : null,
            photoUrl: photoUrlFor(p),
            voiceGender,
            cantonese: profile.use_cantonese,
            onToggleCollapse: toggleCollapse,
          },
          selected: selection?.kind === 'person' && selection.id === p.id,
        };
      });
  }, [visiblePeople, familyGraph, layout, honorifics, english, profile, perspectiveId, activeFolds, latestRecordings, selection, toggleCollapse, photoUrlFor, voiceGender]);

  const edges: Edge[] = useMemo(() => {
    const out: Edge[] = [];
    for (const r of visibleRels) {
      const pa = layout.positions.get(r.person_a);
      const pb = layout.positions.get(r.person_b);
      if (!pa || !pb) continue;
      if (r.type === 'parent' || r.type === 'adoptive_parent') {
        out.push({
          id: r.id,
          source: r.person_a,
          target: r.person_b,
          sourceHandle: 'b',
          targetHandle: 't',
          type: 'smoothstep',
          style: {
            stroke: 'var(--tree-edge)',
            strokeWidth: 1.5,
            strokeDasharray: r.type === 'adoptive_parent' ? '3 4' : undefined,
          },
        });
      } else {
        const [left, right] = pa.x <= pb.x ? [r.person_a, r.person_b] : [r.person_b, r.person_a];
        out.push({
          id: r.id,
          source: left,
          target: right,
          sourceHandle: 'rs',
          targetHandle: 'lt',
          type: 'straight',
          style: {
            stroke: 'var(--tree-spouse-edge)',
            strokeWidth: 2,
            opacity: r.ended ? 0.3 : 0.9,
            strokeDasharray: r.ended ? '6 5' : undefined,
          },
        });
      }
    }
    return out;
  }, [visibleRels, layout]);

  const animated = useFoldAnimation(nodes, edges, activeFolds, layout.hiddenBy);

  // Undo/redo: every tree mutation records its inverse (see lib/ops.ts).
  const recordHistory = useCallback((entry: HistoryEntry) => {
    setUndoStack((s) => [...s.slice(-49), entry]);
    setRedoStack([]);
  }, []);
  const ops = useMemo(() => createOps(supabase, recordHistory), [supabase, recordHistory]);

  const undo = useCallback(async () => {
    const entry = undoStack[undoStack.length - 1];
    if (!entry) return;
    setUndoStack((s) => s.slice(0, -1));
    await entry.undo();
    setRedoStack((s) => [...s, entry]);
    reload();
  }, [undoStack, reload]);

  const redo = useCallback(async () => {
    const entry = redoStack[redoStack.length - 1];
    if (!entry) return;
    setRedoStack((s) => s.slice(0, -1));
    await entry.redo();
    setUndoStack((s) => [...s, entry]);
    reload();
  }, [redoStack, reload]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
        return; // leave text-field undo alone
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // Temporary lens: recompute honorifics from another person's seat.
  // "Me" itself is fixed at invite time and never changes.
  const viewAs = useCallback(
    (personId: string) => setViewAsId(personId === myMeId ? null : personId),
    [myMeId]
  );

  // Owner bootstrap: the first person you create becomes "you" (permanently).
  const onPersonCreated = useCallback(
    async (personId: string | null) => {
      if (personId && myMember && !myMember.me_person_id) {
        await supabase
          .from('tree_members')
          .update({ me_person_id: personId })
          .eq('id', myMember.id);
      }
      changeSelection(personId ? { kind: 'person', id: personId } : null);
      await reload();
      if (personId) revealAndFocus(personId, 'ensure');
    },
    [myMember, supabase, reload, changeSelection, revealAndFocus]
  );

  // Merging is not undoable (relationships get re-pointed in place), so the
  // history stacks are cleared to avoid replaying stale inverses.
  const onMerged = useCallback(
    (targetId: string) => {
      setUndoStack([]);
      setRedoStack([]);
      dirtyRef.current = false;
      setSelection({ kind: 'person', id: targetId });
      reload();
      setFocus((f) => ({ id: targetId, nonce: (f?.nonce ?? 0) + 1, mode: 'ensure' }));
    },
    [reload]
  );

  const selectedPerson =
    selection?.kind === 'person'
      ? (visiblePeople.find((p) => p.id === selection.id) ?? null)
      : null;
  const selectedRel =
    selection?.kind === 'rel' ? (visibleRels.find((r) => r.id === selection.id) ?? null) : null;
  const mePerson = myMeId ? people.find((p) => p.id === myMeId) : null;
  const viewAsPerson =
    perspectiveId && perspectiveId !== myMeId
      ? people.find((p) => p.id === perspectiveId)
      : null;

  const lastUndo = undoStack.at(-1);
  const lastRedo = redoStack.at(-1);

  return (
    <div className="h-dvh w-full overflow-hidden">
      {/* Header */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-center gap-2 p-3">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 shadow-sm backdrop-blur">
          <Link href="/" className="text-stone-400 hover:text-stone-700" title="All trees">
            ←
          </Link>
          <span className="text-sm font-semibold">{treeName}</span>
          <Link
            href={`/tree/${treeId}/settings`}
            className="text-xs text-stone-400 underline hover:text-stone-700"
          >
            Family settings
          </Link>
        </div>
        <div className="pointer-events-auto">
          <SearchBar
            index={searchIndex}
            people={visiblePeople}
            honorifics={honorifics}
            hiddenIds={layout.hidden}
            onPick={(id) => {
              if (changeSelection({ kind: 'person', id })) revealAndFocus(id, 'center');
            }}
          />
        </div>
        {canEdit && (
          <button
            onClick={() => changeSelection({ kind: 'new-person' })}
            className="pointer-events-auto rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-stone-700"
          >
            +<span className="hidden sm:inline"> Person</span>
          </button>
        )}
        {canEdit && (
          <span className="pointer-events-auto flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 shadow-sm">
            <button
              onClick={undo}
              disabled={!undoStack.length}
              title={lastUndo ? `Undo ${lastUndo.label} (⌘Z)` : 'Nothing to undo'}
              className="rounded-full px-2 py-0.5 text-sm text-stone-600 hover:bg-stone-100 disabled:opacity-30"
            >
              ↶
            </button>
            <button
              onClick={redo}
              disabled={!redoStack.length}
              title={lastRedo ? `Redo ${lastRedo.label} (⇧⌘Z)` : 'Nothing to redo'}
              className="rounded-full px-2 py-0.5 text-sm text-stone-600 hover:bg-stone-100 disabled:opacity-30"
            >
              ↷
            </button>
          </span>
        )}
        {layout.hidden.size > 0 && (
          <button
            onClick={showAll}
            className="pointer-events-auto rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium text-stone-700 shadow-sm hover:bg-stone-100"
            title="Unfold every collapsed card"
          >
            Show all ({layout.hidden.size} hidden)
          </button>
        )}
        {viewAsPerson ? (
          <span className="pointer-events-auto flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1.5 text-xs text-amber-800 shadow-sm">
            Viewing as <b>{displayName(viewAsPerson)}</b>
            <button
              onClick={() => setViewAsId(null)}
              className="rounded-full bg-amber-200 px-2 py-0.5 font-medium hover:bg-amber-300"
              title="Back to your own perspective"
            >
              ↩ me
            </button>
          </span>
        ) : mePerson ? (
          <span className="pointer-events-auto rounded-full bg-amber-100 px-3 py-1.5 text-xs text-amber-800 shadow-sm">
            You are <b>{displayName(mePerson)}</b>
          </span>
        ) : (
          people.length > 0 && (
            <span className="pointer-events-auto rounded-full bg-white/95 px-3 py-1.5 text-xs text-stone-500 shadow-sm">
              Add yourself to see honorifics
            </span>
          )
        )}
      </header>

      {/* Canvas */}
      {loading ? (
        <div className="flex h-full items-center justify-center text-stone-400">Loading…</div>
      ) : visiblePeople.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-stone-500">
            {people.length === 0
              ? 'This tree is empty. Start by adding yourself — you will be permanently linked to that person.'
              : 'No one in the tree is within your family horizon yet.'}
          </p>
          {canEdit && people.length === 0 && (
            <button
              onClick={() => changeSelection({ kind: 'new-person' })}
              className="rounded-full bg-stone-900 px-5 py-2 text-sm font-medium text-white"
            >
              + Add yourself
            </button>
          )}
        </div>
      ) : (
        <ReactFlowProvider>
          <TreeCanvas
            nodes={animated.nodes}
            edges={animated.edges}
            positions={layout.positions}
            focus={focus}
            onReady={onCanvasReady}
            onSelectPerson={(id) => {
              if (changeSelection({ kind: 'person', id }))
                setFocus((f) => ({ id, nonce: (f?.nonce ?? 0) + 1, mode: 'ensure' }));
            }}
            onSelectRelationship={(id) => changeSelection({ kind: 'rel', id })}
            onClearSelection={() => changeSelection(null)}
          />
        </ReactFlowProvider>
      )}

      {/* Panels */}
      {selectedPerson && (
        <PersonPanel
          key={selectedPerson.id}
          treeId={treeId}
          person={selectedPerson}
          people={visiblePeople}
          hiddenPeople={hiddenPeople}
          relationships={visibleRels}
          honorifics={honorifics.get(selectedPerson.id) ?? []}
          overrides={overrides}
          onMerged={onMerged}
          english={english.get(selectedPerson.id) ?? null}
          profile={profile}
          canEdit={!!canEdit}
          isMe={selectedPerson.id === perspectiveId}
          isClaimed={claimedIds.has(selectedPerson.id)}
          photoUrl={photoUrlFor(selectedPerson)}
          voiceGender={voiceGender}
          cantonese={profile.use_cantonese}
          ops={ops}
          onDirtyChange={setDirty}
          recordings={latestRecordings}
          onClose={() => changeSelection(null)}
          onChanged={reload}
          onViewAs={viewAs}
          onSelectPerson={(id) => {
            if (changeSelection({ kind: 'person', id })) revealAndFocus(id, 'ensure');
          }}
          onSelectRelationship={(id) => changeSelection({ kind: 'rel', id })}
        />
      )}
      {selectedRel && (
        <RelationshipPanel
          key={selectedRel.id}
          relationship={selectedRel}
          people={visiblePeople}
          canEdit={!!canEdit}
          ops={ops}
          onDirtyChange={setDirty}
          onClose={() => changeSelection(null)}
          onChanged={reload}
        />
      )}
      {selection?.kind === 'new-person' && (
        <div className="pointer-events-auto fixed inset-x-0 bottom-0 z-20 max-h-[80dvh] overflow-y-auto rounded-t-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:inset-x-auto sm:right-4 sm:top-16 sm:bottom-4 sm:w-[380px] sm:max-h-none sm:rounded-2xl">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">New person</h2>
            <button
              onClick={() => changeSelection(null)}
              className="rounded-full px-2 text-stone-400 hover:text-stone-700"
            >
              ✕
            </button>
          </div>
          <PersonForm
            treeId={treeId}
            person={null}
            others={people}
            ops={ops}
            onDirtyChange={setDirty}
            onDone={onPersonCreated}
            onCancel={() => changeSelection(null)}
          />
          <p className="mt-2 text-[10px] text-stone-400">
            {!myMeId
              ? 'This person will be permanently linked as you.'
              : 'After saving, open the person and use “+ Add relative” to connect them. Unconnected people are visible only to you until linked.'}
          </p>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="pointer-events-auto fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full bg-stone-900 px-4 py-2 text-sm text-white shadow-lg"
        >
          {toast.message}
          <button
            onClick={() => {
              toast.undo();
              setToast(null);
            }}
            className="font-semibold text-amber-300 hover:text-amber-200"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
