'use client';
import { useEffect } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  useReactFlow,
  type Edge,
  type NodeMouseHandler,
  type EdgeMouseHandler,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { PersonNode, type PersonFlowNode } from './PersonNode';

const nodeTypes = { person: PersonNode };

export interface Focus {
  id: string;
  nonce: number;
  /**
   * 'center' pans+zooms the node to the middle (search picks, initial "me").
   * 'ensure' only pans (keeping zoom) when the node is off-screen or hidden
   * behind the detail panel — so browsing clicks don't yank the viewport.
   */
  mode?: 'center' | 'ensure';
}

export function TreeCanvas({
  nodes,
  edges,
  positions,
  focus,
  onReady,
  onSelectPerson,
  onSelectRelationship,
  onClearSelection,
}: {
  nodes: PersonFlowNode[];
  edges: Edge[];
  /** final layout positions; focus aims here even while cards are animating */
  positions: ReadonlyMap<string, { x: number; y: number }>;
  focus: Focus | null;
  /** fires once the canvas is initialized (after the initial fitView) */
  onReady?: () => void;
  onSelectPerson: (id: string) => void;
  onSelectRelationship: (id: string) => void;
  onClearSelection: () => void;
}) {
  const onNodeClick: NodeMouseHandler = (_, node) => onSelectPerson(node.id);
  const onEdgeClick: EdgeMouseHandler = (_, edge) => onSelectRelationship(edge.id);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodeClick={onNodeClick}
      onEdgeClick={onEdgeClick}
      onPaneClick={onClearSelection}
      onInit={() => onReady?.()}
      fitView
      fitViewOptions={{ padding: 0.15 }}
      minZoom={0.1}
      maxZoom={2}
      nodesDraggable={false}
      nodesConnectable={false}
      zoomOnPinch
      panOnDrag
      proOptions={{ hideAttribution: true }}
      colorMode="system"
    >
      <FocusHandler focus={focus} positions={positions} />
      <Background gap={24} color="var(--tree-grid)" />
      <Controls showInteractive={false} position="bottom-right" />
    </ReactFlow>
  );
}

function FocusHandler({
  focus,
  positions,
}: {
  focus: Focus | null;
  positions: ReadonlyMap<string, { x: number; y: number }>;
}) {
  const { setCenter, getZoom, flowToScreenPosition } = useReactFlow();
  useEffect(() => {
    if (!focus) return;
    const pos = positions.get(focus.id);
    if (!pos) return;
    const cx = pos.x + 95;
    const cy = pos.y + 48;
    if (focus.mode === 'ensure') {
      // Skip the pan when the node is already comfortably visible and not
      // covered by the header or the detail panel (right on desktop, bottom
      // sheet on mobile).
      const { x, y } = flowToScreenPosition({ x: cx, y: cy });
      const w = window.innerWidth;
      const h = window.innerHeight;
      const desktop = w >= 640;
      const safeLeft = 40;
      const safeRight = desktop ? w - 420 : w - 40;
      const safeTop = 130;
      const safeBottom = desktop ? h - 40 : h * 0.5;
      if (x >= safeLeft && x <= safeRight && y >= safeTop && y <= safeBottom) return;
      setCenter(cx, cy, { zoom: Math.max(getZoom(), 0.6), duration: 400 });
      return;
    }
    setCenter(cx, cy, { zoom: 1, duration: 500 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.id, focus?.nonce]);
  return null;
}
