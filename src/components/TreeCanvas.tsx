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

export function TreeCanvas({
  nodes,
  edges,
  focus,
  onSelectPerson,
  onSelectRelationship,
  onClearSelection,
}: {
  nodes: PersonFlowNode[];
  edges: Edge[];
  focus: { id: string; nonce: number } | null;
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
      fitView
      minZoom={0.1}
      maxZoom={2}
      nodesDraggable={false}
      nodesConnectable={false}
      zoomOnPinch
      panOnDrag
      proOptions={{ hideAttribution: true }}
    >
      <FocusHandler focus={focus} nodes={nodes} />
      <Background gap={24} color="#e7e5e4" />
      <Controls showInteractive={false} position="bottom-right" />
    </ReactFlow>
  );
}

function FocusHandler({
  focus,
  nodes,
}: {
  focus: { id: string; nonce: number } | null;
  nodes: PersonFlowNode[];
}) {
  const { setCenter } = useReactFlow();
  useEffect(() => {
    if (!focus) return;
    const node = nodes.find((n) => n.id === focus.id);
    if (node) {
      setCenter(node.position.x + 95, node.position.y + 48, { zoom: 1, duration: 500 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.id, focus?.nonce]);
  return null;
}
