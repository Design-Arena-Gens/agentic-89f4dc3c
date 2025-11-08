'use client';

import { memo, useMemo, type MouseEvent } from 'react';
import type { FloorPlan, NetworkNode, PipeSegment } from '../lib/types';

function projectNode(node: NetworkNode, width: number, height: number) {
  return {
    x: node.x * width,
    y: node.y * height
  };
}

type Props = {
  floorPlan?: FloorPlan;
  nodes: NetworkNode[];
  pipes: PipeSegment[];
  onCanvasClick: (x: number, y: number) => void;
};

function FloorPlanCanvas({ floorPlan, nodes, pipes, onCanvasClick }: Props) {
  const dimensions = useMemo(() => {
    if (!floorPlan) {
      return { width: 1000, height: 600 };
    }
    return {
      width: Math.max(floorPlan.width, 200),
      height: Math.max(floorPlan.height, 200)
    };
  }, [floorPlan]);

  const handleClick = (event: MouseEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    onCanvasClick(Math.min(Math.max(x, 0), 1), Math.min(Math.max(y, 0), 1));
  };

  const nodeMap = useMemo(() => {
    return new Map(nodes.map((node) => [node.id, projectNode(node, dimensions.width, dimensions.height)]));
  }, [nodes, dimensions.width, dimensions.height]);

  return (
    <svg
      role="presentation"
      className="h-full w-full"
      viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
      onClick={handleClick}
    >
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <rect width="40" height="40" fill="rgba(7, 19, 39, 0.02)" />
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(7, 19, 39, 0.04)" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x="0" y="0" width={dimensions.width} height={dimensions.height} fill="url(#grid)" />
      {floorPlan && (
        <g stroke="#94a3b8" strokeWidth={2}>
          {floorPlan.lines.map((line, index) => (
            <line key={index} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />
          ))}
        </g>
      )}

      <g strokeLinecap="round">
        {pipes.map((pipe) => {
          const start = nodeMap.get(pipe.start);
          const end = nodeMap.get(pipe.end);
          if (!start || !end) return null;
          return (
            <line
              key={pipe.id}
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke={pipe.level === 'main' ? '#1d4ed8' : '#0ea5e9'}
              strokeWidth={pipe.level === 'main' ? 6 : 4}
              opacity={0.8}
            />
          );
        })}
      </g>

      {nodes.map((node) => {
        const point = nodeMap.get(node.id);
        if (!point) return null;
        const radius = node.type === 'boiler' ? 12 : node.type === 'collector' ? 10 : 8;
        const fillColor =
          node.type === 'boiler'
            ? '#dc2626'
            : node.type === 'collector'
            ? '#f97316'
            : node.type === 'radiator'
            ? '#22c55e'
            : '#0ea5e9';
        return (
          <g key={node.id} transform={`translate(${point.x},${point.y})`}>
            <circle r={radius} fill={fillColor} stroke="#0f172a" strokeWidth={1.5} />
            <text
              x={radius + 4}
              y={4}
              fontSize={14}
              fontFamily="Inter, sans-serif"
              fill="#0f172a"
            >
              {node.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default memo(FloorPlanCanvas);
