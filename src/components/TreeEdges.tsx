'use client';
import { memo } from 'react';
import { BaseEdge, getSmoothStepPath, Position, type Edge, type EdgeProps } from '@xyflow/react';
import type { CoupleEdgeData, ParentChildEdgeData, UnionChildEdgeData } from '@/lib/treeEdges';

type CoupleFlowEdge = Edge<CoupleEdgeData, 'couple'>;
type UnionChildFlowEdge = Edge<UnionChildEdgeData, 'unionChild'>;
type ParentChildFlowEdge = Edge<ParentChildEdgeData, 'parentChild'>;

const LABEL_FILL = 'var(--color-stone-500)';

/** Couple line through its union point; divorce gets a grey line and the genogram //. */
function CoupleEdgeInner({ id, data, selected }: EdgeProps<CoupleFlowEdge>) {
  if (!data) return null;
  const { path, status, unionX: x, unionY: y, labels } = data;
  const stroke = status === 'current' ? 'var(--tree-spouse-edge)' : 'var(--tree-edge)';
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={16}
        style={{ stroke, strokeWidth: selected ? 3 : 2 }}
      />
      <circle cx={x} cy={y} r={3} fill={stroke} />
      {status === 'divorced' && (
        <path
          d={`M ${x - 8} ${y + 7} L ${x - 2} ${y - 7} M ${x + 2} ${y + 7} L ${x + 8} ${y - 7}`}
          stroke={LABEL_FILL}
          strokeWidth={2}
          strokeLinecap="round"
          fill="none"
        />
      )}
      {labels.map((t, i) => (
        <text
          key={t}
          x={x}
          y={y - 14 - (labels.length - 1 - i) * 13}
          textAnchor="middle"
          fontSize={10}
          fill={LABEL_FILL}
          style={{ pointerEvents: 'none' }}
        >
          {t}
        </text>
      ))}
    </>
  );
}

/** A child's line, hanging from their parents' union point. */
function UnionChildEdgeInner({ id, data, targetX, targetY, selected }: EdgeProps<UnionChildFlowEdge>) {
  if (!data) return null;
  const [path] = getSmoothStepPath({
    sourceX: data.unionX,
    sourceY: data.unionY,
    sourcePosition: Position.Bottom,
    targetX,
    targetY,
    targetPosition: Position.Top,
    centerY: data.busY,
  });
  return (
    <BaseEdge
      id={id}
      path={path}
      style={{
        stroke: 'var(--tree-edge)',
        strokeWidth: selected ? 2.5 : 1.5,
        strokeDasharray: data.adoptive ? '3 4' : undefined,
      }}
    />
  );
}

/** A child's line from a single parent's card, its run raised by `lift` when it shares a row. */
function ParentChildEdgeInner({
  id,
  data,
  sourceX,
  sourceY,
  targetX,
  targetY,
  selected,
}: EdgeProps<ParentChildFlowEdge>) {
  if (!data) return null;
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition: Position.Bottom,
    targetX,
    targetY,
    targetPosition: Position.Top,
    centerY: (sourceY + targetY) / 2 - data.lift,
  });
  return (
    <BaseEdge
      id={id}
      path={path}
      style={{
        stroke: 'var(--tree-edge)',
        strokeWidth: selected ? 2.5 : 1.5,
        strokeDasharray: data.adoptive ? '3 4' : undefined,
      }}
    />
  );
}

export const CoupleEdge = memo(CoupleEdgeInner);
export const UnionChildEdge = memo(UnionChildEdgeInner);
export const ParentChildEdge = memo(ParentChildEdgeInner);
