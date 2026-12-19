'use client';
import { memo } from 'react';
import { Handle, Position, useStore, type NodeProps, type Node } from '@xyflow/react';
import type { Person } from '@/lib/types';
import type { HonorificDisplay } from '@/lib/format';
import { capitalize, formatDates } from '@/lib/format';
import { AudioButton } from './AudioButton';
import { NODE_H } from '@/lib/layout';
import { isDeceased } from '@/lib/partialDate';

export type PersonNodeData = {
  person: Person;
  honorific: HonorificDisplay | null;
  english: string | null;
  isMe: boolean;
  /** collapsing would hide someone (has parents or children) */
  canCollapse: boolean;
  isCollapsed: boolean;
  /** people this card's fold hides; drives the "+N" bubble */
  hiddenCount: number;
  recordingPath: string | null; // latest recording for the honorific term
  photoUrl: string | null;
  voiceGender: 'male' | 'female' | null;
  cantonese: boolean;
  onToggleCollapse: (id: string) => void;
  /** 前夫 / 前妻 / 前任 when all this person's marriages ended in divorce */
  exBadge: string | null;
};

export type PersonFlowNode = Node<PersonNodeData, 'person'>;

/** Middle of a card at its minimum height (NODE_H). */
const SPOUSE_HANDLE_TOP = NODE_H / 2;

/** Memorial ring (echoes 黑框 photos): dark in light mode, light in dark mode. */
const MEMORIAL_RING = 'ring-[3px] ring-stone-800';

/**
 * Mid zoom: the photo and a large honorific. The name would be too small to read
 * here, so it moves to the tooltip, unless there is no honorific to show instead.
 */
function CompactBody({ data, deceased }: { data: PersonNodeData; deceased: boolean }) {
  const { person: p, honorific: h, isMe, photoUrl } = data;
  const name = [p.name_zh, p.name_en].filter(Boolean).join(' ');
  const text = h?.hanzi ?? (isMe ? '我 me' : p.name_zh || p.name_en);
  const color = h
    ? 'font-medium text-rose-700'
    : isMe
      ? 'font-medium text-amber-600'
      : p.placeholder
        ? 'italic text-stone-400'
        : 'font-semibold';
  return (
    <div
      className="flex flex-1 items-center justify-center gap-2"
      title={h ? `${name}\n${h.full ? `Full title: ${h.full}` : h.hanzi}` : name}
    >
      {photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl}
          alt=""
          className={`h-14 w-14 shrink-0 rounded-lg object-cover ${
            deceased ? `opacity-70 grayscale ${MEMORIAL_RING}` : 'ring-1 ring-stone-200'
          }`}
        />
      )}
      {/* Two lines at most, so a long name or term never grows the card. */}
      <div
        className={`line-clamp-2 min-w-0 break-keep wrap-anywhere text-2xl leading-tight ${
          photoUrl ? 'flex-1' : 'text-center'
        } ${color}`}
      >
        {text}
      </div>
    </div>
  );
}

function PersonNodeInner({ data, selected }: NodeProps<PersonFlowNode>) {
  const zoom = useStore((s) => s.transform[2]);
  const { person: p, honorific: h, english, isMe } = data;
  const deceased = isDeceased(p);

  const handles = (
    <>
      <Handle type="target" position={Position.Top} id="t" className="!opacity-0" />
      <Handle type="source" position={Position.Bottom} id="b" className="!opacity-0" />
      {/* Spouse handles sit at a fixed height, not 50%: cards grow to fit their text,
          and a taller card would otherwise tilt the straight spouse line. */}
      <Handle type="source" position={Position.Right} id="rs" className="!opacity-0" style={{ top: SPOUSE_HANDLE_TOP }} />
      <Handle type="target" position={Position.Left} id="lt" className="!opacity-0" style={{ top: SPOUSE_HANDLE_TOP }} />
    </>
  );

  const folded = data.isCollapsed && data.hiddenCount > 0;

  // Far zoom: just a dot — the photo if there is one, else an initial.
  if (zoom < 0.3) {
    const initial = (p.name_zh || p.name_en || '?').slice(0, 1);
    return (
      <div
        className={`flex h-[96px] w-[190px] items-center justify-center`}
      >
        {handles}
        {folded && (
          // Large type: at this zoom 11px text would be a couple of pixels tall.
          <button
            onClick={(e) => {
              e.stopPropagation();
              data.onToggleCollapse(p.id);
            }}
            className="absolute right-6 top-0 z-10 rounded-full bg-stone-900 px-2 text-xl font-semibold text-white"
            title={`Show ${data.hiddenCount} hidden ${data.hiddenCount === 1 ? 'relative' : 'relatives'}`}
          >
            +{data.hiddenCount}
          </button>
        )}
        {data.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={data.photoUrl}
            alt={initial}
            className={`h-16 w-16 rounded-full object-cover ${deceased ? `opacity-60 grayscale ${MEMORIAL_RING}` : ''} ${
              isMe ? 'ring-4 ring-amber-400' : ''
            } ${selected ? 'ring-4 ring-amber-300' : ''}`}
          />
        ) : p.placeholder ? (
          <div
            className={`flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-stone-400 bg-white text-2xl font-semibold text-stone-400 ${
              selected ? 'ring-4 ring-amber-300' : ''
            }`}
          >
            ?
          </div>
        ) : (
          <div
            className={`flex h-16 w-16 items-center justify-center rounded-full text-2xl font-semibold ${
              isMe ? 'bg-amber-400 text-white' : deceased ? 'bg-stone-300 text-stone-600' : 'bg-stone-700 text-white'
            } ${deceased ? MEMORIAL_RING : ''} ${selected ? 'ring-4 ring-amber-300' : ''}`}
          >
            {initial}
          </div>
        )}
      </div>
    );
  }

  const compact = zoom < 0.6;

  return (
    <div
      className={`flex min-h-[96px] w-[190px] flex-col rounded-xl border bg-white px-3 pt-2 pb-1.5 shadow-sm transition-shadow ${
        selected ? 'border-amber-500 ring-2 ring-amber-300' : 'border-stone-300'
      } ${isMe ? 'outline outline-2 outline-amber-400' : ''} ${deceased ? 'bg-stone-100' : ''} ${
        p.placeholder ? 'border-dashed bg-stone-50' : ''
      }`}
    >
      {handles}
      {folded && (
        <>
          {/* Faded deck: the folded relatives tucked behind this card. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 translate-x-2 -translate-y-2 rounded-xl border border-stone-300 bg-white opacity-40"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 translate-x-1 -translate-y-1 rounded-xl border border-stone-300 bg-white opacity-70"
          />
          <button
            onClick={(e) => {
              e.stopPropagation();
              data.onToggleCollapse(p.id);
            }}
            className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-stone-900 px-2 py-0.5 text-[11px] font-medium leading-tight text-white shadow-sm hover:bg-stone-700"
            title={`Show ${data.hiddenCount} hidden ${data.hiddenCount === 1 ? 'relative' : 'relatives'}`}
          >
            +{data.hiddenCount}
          </button>
        </>
      )}
      {p.placeholder && (
        <span className="absolute -top-2 left-3 rounded-full border border-dashed border-stone-400 bg-white px-1.5 text-[9px] uppercase tracking-wide text-stone-400">
          placeholder
        </span>
      )}
      {data.exBadge && !p.placeholder && (
        <span className="absolute -top-2 left-3 rounded-full border border-stone-300 bg-stone-100 px-1.5 text-[10px] leading-4 text-stone-600">
          {data.exBadge}
        </span>
      )}
      {deceased && (
        <span
          className="absolute -top-2 right-3 rounded-full bg-stone-600 px-1.5 text-[10px] leading-4 text-white"
          title="Deceased"
        >
          已故
        </span>
      )}
      {compact ? (
        <CompactBody data={data} deceased={deceased} />
      ) : (
        <>
          <div className="flex items-start justify-between gap-1">
            {data.photoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.photoUrl}
                alt=""
                className={`mt-0.5 h-11 w-11 shrink-0 rounded-lg object-cover ${
                  deceased ? `opacity-70 grayscale ${MEMORIAL_RING}` : 'ring-1 ring-stone-200'
                }`}
              />
            )}
            <div className="min-w-0 flex-1">
              <div
                title={[p.name_zh, p.name_en].filter(Boolean).join(' ')}
                className={`truncate text-sm leading-tight ${
                  p.placeholder ? 'italic font-normal text-stone-400' : 'font-semibold'
                }`}
              >
                {p.name_zh && <span className="mr-1">{p.name_zh}</span>}
                <span className={p.placeholder ? '' : 'text-stone-600 font-normal'}>{p.name_en}</span>
              </div>
              {h ? (
                <div className="mt-0.5 leading-tight">
                  {/* keep-all: wrap only at the spaces around "·", never mid-term;
                      wrap-anywhere still breaks a single term too wide for the card. */}
                  <span
                    className="break-keep wrap-anywhere text-base font-medium text-rose-700"
                    title={h.full ? `Full title: ${h.full}` : undefined}
                  >
                    {h.hanzi}
                  </span>
                  {h.pinyin && (
                    <span className="ml-1 text-xs text-rose-500">{h.pinyin}</span>
                  )}
                  {english && (
                    <div className="truncate text-[10px] text-stone-500" title={capitalize(english)}>
                      {capitalize(english)}
                    </div>
                  )}
                </div>
              ) : isMe ? (
                <div className="mt-0.5 text-base font-medium text-amber-600">我 me</div>
              ) : null}
            </div>
            {h && (
              <AudioButton
                text={h.speak}
                recordingPath={data.recordingPath}
                voiceGender={data.voiceGender}
                cantonese={data.cantonese}
                size="sm"
              />
            )}
          </div>
          <div className="mt-auto flex items-center justify-between pt-0.5 text-[10px] text-stone-400">
            <span>{formatDates(p)}</span>
            {data.canCollapse && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  data.onToggleCollapse(p.id);
                }}
                className="rounded bg-stone-100 px-1.5 py-0.5 text-stone-600 hover:bg-stone-200"
                title={
                  data.isCollapsed
                    ? 'Show hidden family'
                    : 'Hide parents, siblings and descendants'
                }
              >
                {data.isCollapsed ? '▸ Expand' : '▾ Collapse'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export const PersonNode = memo(PersonNodeInner);
