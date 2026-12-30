import { useMemo } from 'react';
import {
  CITY_EDGES,
  CITY_NODES,
  DISTRICT_ZONES,
  MAP_HEIGHT,
  MAP_WIDTH,
  NODE_BY_ID,
  PARK_POLYGONS,
  RIVER_PATH_D,
} from '../data/cityGraph';
import type {
  CityEdge,
  EmergencyUnit,
  Incident,
  SearchExpansionStep,
} from '../types/aegis';
import { INCIDENT_META, UNIT_TYPE_META } from './uiHelpers';

interface CityMapProps {
  incidents: Incident[];
  units: EmergencyUnit[];
  blockedEdgeIds: string[];
  selectedIncidentId?: string | null;
  selectedNodeId?: string | null;
  highlightRouteEdgeIds?: string[];
  highlightRouteNodes?: string[];
  highlightRouteColor?: string;
  searchStep?: SearchExpansionStep | null;
  startNodeId?: string | null;
  goalNodeId?: string | null;
  showLabels?: boolean;
  showHazards?: boolean;
  showRiskOverlay?: boolean;
  floodRisk?: number;
  fireRisk?: number;
  interactionMode?: 'inspect' | 'block_road' | 'spawn_incident';
  onToggleEdgeBlock?: (edgeId: string) => void;
  onSelectNode?: (nodeId: string) => void;
  onSelectIncident?: (incidentId: string) => void;
  onSelectUnit?: (unitId: string) => void;
  compact?: boolean;
}

// Deterministic architectural city blocks drawn softly in background for realistic smart-city craft
const CITY_BLOCKS = [
  { x: 185, y: 58, w: 46, h: 24 }, { x: 242, y: 60, w: 38, h: 20 }, { x: 356, y: 56, w: 48, h: 22 },
  { x: 642, y: 60, w: 44, h: 24 }, { x: 785, y: 60, w: 54, h: 22 }, { x: 848, y: 64, w: 36, h: 26 },
  { x: 158, y: 128, w: 52, h: 28 }, { x: 325, y: 124, w: 62, h: 26 }, { x: 412, y: 124, w: 44, h: 24 },
  { x: 566, y: 126, w: 46, h: 24 }, { x: 678, y: 128, w: 48, h: 26 }, { x: 742, y: 132, w: 52, h: 22 },
  { x: 162, y: 224, w: 48, h: 28 }, { x: 312, y: 226, w: 56, h: 26 }, { x: 472, y: 222, w: 56, h: 26 },
  { x: 660, y: 224, w: 54, h: 26 }, { x: 838, y: 228, w: 46, h: 24 },
  { x: 96, y: 422, w: 44, h: 28 }, { x: 210, y: 432, w: 46, h: 26 }, { x: 314, y: 436, w: 44, h: 28 },
  { x: 426, y: 432, w: 52, h: 26 }, { x: 518, y: 434, w: 48, h: 26 }, { x: 616, y: 430, w: 44, h: 22 },
  { x: 706, y: 434, w: 42, h: 26 }, { x: 814, y: 432, w: 56, h: 28 }, { x: 146, y: 536, w: 54, h: 22 },
  { x: 356, y: 536, w: 56, h: 24 }, { x: 534, y: 536, w: 52, h: 22 }, { x: 736, y: 536, w: 54, h: 22 },
];

export default function CityMap({
  incidents,
  units,
  blockedEdgeIds,
  selectedIncidentId = null,
  selectedNodeId = null,
  highlightRouteEdgeIds = [],
  highlightRouteNodes = [],
  highlightRouteColor = '#0369A1',
  searchStep = null,
  startNodeId = null,
  goalNodeId = null,
  showLabels = true,
  showHazards = true,
  showRiskOverlay = false,
  floodRisk = 0,
  fireRisk = 0,
  interactionMode = 'inspect',
  onToggleEdgeBlock,
  onSelectNode,
  onSelectIncident,
  onSelectUnit,
  compact = false,
}: CityMapProps) {
  const blockedSet = useMemo(() => new Set(blockedEdgeIds), [blockedEdgeIds]);
  const highlightEdgeSet = useMemo(() => new Set(highlightRouteEdgeIds), [highlightRouteEdgeIds]);
  const highlightNodeSet = useMemo(() => new Set(highlightRouteNodes), [highlightRouteNodes]);

  const activeRouteEdges = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of units) {
      if (u.status === 'en_route' && u.assignedIncidentId) {
        const inc = incidents.find((i) => i.id === u.assignedIncidentId);
        const col = inc ? INCIDENT_META[inc.type].color : UNIT_TYPE_META[u.type].color;
        for (const eId of u.routeEdges) {
          map.set(eId, col);
        }
      }
    }
    return map;
  }, [units, incidents]);

  const visitedSet = useMemo(() => new Set(searchStep?.visitedIds ?? []), [searchStep]);
  const frontierSet = useMemo(() => new Set(searchStep?.frontierIds ?? []), [searchStep]);

  const incidentByNode = useMemo(() => {
    const map = new Map<string, Incident[]>();
    for (const inc of incidents) {
      if (inc.status === 'resolved') continue;
      const list = map.get(inc.nodeId) ?? [];
      list.push(inc);
      map.set(inc.nodeId, list);
    }
    return map;
  }, [incidents]);

  const handleEdgeClick = (edge: CityEdge) => {
    if (onToggleEdgeBlock) {
      onToggleEdgeBlock(edge.id);
    }
  };

  return (
    <div className="relative w-full bg-[#EEF2F6] border border-slate-200 rounded-lg overflow-hidden select-none">
      <svg
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        className={`w-full block ${compact ? 'max-h-[430px]' : 'max-h-[540px]'}`}
        role="img"
        aria-label="Nexus Smart City interactive disaster response map"
        data-testid="nexus-city-map"
      >
        <defs>
          <pattern id="draftGrid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#DCE3EC" strokeWidth="0.6" />
          </pattern>
          <pattern id="waterStripe" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-12)">
            <line x1="0" y1="8" x2="16" y2="8" stroke="#93C5FD" strokeWidth="1" opacity="0.45" />
          </pattern>
        </defs>

        {/* Base drafted paper canvas */}
        <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="#F1F5F9" />
        <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#draftGrid)" />

        {/* Subtle District Zones */}
        {DISTRICT_ZONES.map((z) => (
          <g key={z.name}>
            <rect
              x={z.x}
              y={z.y}
              width={z.w}
              height={z.h}
              rx={10}
              fill={
                showRiskOverlay && floodRisk > 0.45 && (z.name === 'Harborfront' || z.name === 'Southbank')
                  ? 'rgba(14, 165, 233, 0.08)'
                  : showRiskOverlay && fireRisk > 0.45 && (z.name === 'Old Quarter' || z.name === 'Civic Core')
                    ? 'rgba(220, 38, 38, 0.06)'
                    : 'rgba(255, 255, 255, 0.42)'
              }
              stroke="#DCE3EC"
              strokeWidth="0.8"
            />
            {showLabels && (
              <text
                x={z.x + 12}
                y={z.y + 16}
                fill="#94A3B8"
                fontSize="10"
                fontWeight="600"
                fontFamily="Plus Jakarta Sans, sans-serif"
                letterSpacing="0.06em"
              >
                {z.name.toUpperCase()}
              </text>
            )}
          </g>
        ))}

        {/* Parks */}
        {PARK_POLYGONS.map((park) => (
          <polygon
            key={park.name}
            points={park.points}
            fill="#DCEFE2"
            stroke="#B6DFC2"
            strokeWidth="1"
          />
        ))}

        {/* Subtle architectural building blocks */}
        {CITY_BLOCKS.map((b, i) => (
          <rect
            key={i}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx={2}
            fill="#E2E8F0"
            stroke="#CBD5E1"
            strokeWidth="0.6"
          />
        ))}

        {/* Azure River */}
        <path
          d={RIVER_PATH_D}
          fill="none"
          stroke="#BFDBFE"
          strokeWidth="62"
          strokeLinecap="round"
        />
        <path
          d={RIVER_PATH_D}
          fill="none"
          stroke="#93C5FD"
          strokeWidth="48"
          strokeLinecap="round"
          opacity="0.72"
        />
        <path
          d={RIVER_PATH_D}
          fill="none"
          stroke="#DBEAFE"
          strokeWidth="2"
          strokeDasharray="18 22"
          opacity="0.85"
        />
        {showLabels && (
          <text
            x="488"
            y="335"
            textAnchor="middle"
            fill="#1D4ED8"
            opacity="0.55"
            fontSize="11"
            fontWeight="600"
            letterSpacing="0.16em"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            AZURE RIVER
          </text>
        )}

        {/* Active Hazard Radius Zones */}
        {showHazards &&
          incidents
            .filter((i) => i.status !== 'resolved')
            .map((inc) => {
              const node = NODE_BY_ID[inc.nodeId];
              if (!node) return null;
              const meta = INCIDENT_META[inc.type];
              const radius = 26 + inc.severity * 3.4;
              return (
                <circle
                  key={`hz-${inc.id}`}
                  cx={node.x}
                  cy={node.y}
                  r={radius}
                  fill={meta.color}
                  fillOpacity={selectedIncidentId === inc.id ? 0.14 : 0.08}
                  stroke={meta.color}
                  strokeOpacity={selectedIncidentId === inc.id ? 0.55 : 0.28}
                  strokeWidth={selectedIncidentId === inc.id ? 1.6 : 1}
                  strokeDasharray="4 4"
                />
              );
            })}

        {/* Roads / Edges */}
        {CITY_EDGES.map((edge) => {
          const a = NODE_BY_ID[edge.from];
          const b = NODE_BY_ID[edge.to];
          if (!a || !b) return null;
          const isBlocked = blockedSet.has(edge.id);
          const isHighlighted = highlightEdgeSet.has(edge.id);
          const activeColor = activeRouteEdges.get(edge.id);
          const floodWarning = showRiskOverlay && edge.lowLying && floodRisk > 0.45;
          const roadWidth = edge.widthLanes >= 6 ? 9 : edge.widthLanes >= 4 ? 7 : 4.5;
          const midX = (a.x + b.x) / 2;
          const midY = (a.y + b.y) / 2;

          return (
            <g
              key={edge.id}
              onClick={() => handleEdgeClick(edge)}
              className="cursor-pointer group"
              role="button"
              tabIndex={0}
              aria-label={`${edge.name} (${edge.id}), ${isBlocked ? 'blocked — click to reopen' : 'open — click to block'}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleEdgeClick(edge);
                }
              }}
            >
              {/* Generous invisible hit area for effortless clicking */}
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={18} />

              {/* Bridge deck abutment casing */}
              {edge.isBridge && (
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#475569"
                  strokeWidth={roadWidth + 6}
                  strokeLinecap="butt"
                />
              )}

              {/* Outer road curb */}
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={isBlocked ? '#991B1B' : floodWarning ? '#0284C7' : '#CBD5E1'}
                strokeWidth={roadWidth + 2}
                strokeLinecap="round"
                className="group-hover:stroke-amber-500 transition-colors"
              />

              {/* Road surface */}
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={isBlocked ? '#FEE2E2' : floodWarning ? '#E0F2FE' : '#FFFFFF'}
                strokeWidth={roadWidth}
                strokeLinecap="round"
              />

              {/* Blocked barricade pattern */}
              {isBlocked && (
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#DC2626"
                  strokeWidth={3}
                  strokeDasharray="6 6"
                  strokeLinecap="round"
                />
              )}

              {/* Active unit route highlight */}
              {!isBlocked && activeColor && !highlightEdgeSet.size && (
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={activeColor}
                  strokeWidth={3.6}
                  strokeLinecap="round"
                  opacity={0.85}
                />
              )}

              {/* Explicit selected/search route highlight */}
              {!isBlocked && isHighlighted && (
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={highlightRouteColor}
                  strokeWidth={5}
                  strokeLinecap="round"
                />
              )}

              {/* Blocked X marker */}
              {isBlocked && (
                <g transform={`translate(${midX}, ${midY})`}>
                  <circle r={8.5} fill="#DC2626" stroke="#FFFFFF" strokeWidth={1.6} />
                  <path d="M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" />
                </g>
              )}

              {/* Subtle bridge label on major crossings */}
              {edge.isBridge && showLabels && !isBlocked && (
                <g transform={`translate(${midX}, ${midY})`}>
                  <rect x={-32} y={-8} width={64} height={15} rx={3} fill="rgba(255,255,255,0.9)" stroke="#CBD5E1" strokeWidth="0.6" />
                  <text
                    y={3}
                    textAnchor="middle"
                    fill="#334155"
                    fontSize="8.2"
                    fontWeight="600"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {edge.name.replace(' Bridge', ' Br.').replace(' Viaduct', '').replace(' Causeway', '')}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Search parent tree edges (for Pathfinding replay) */}
        {searchStep &&
          Object.entries(searchStep.parentMap).map(([childId, parentId]) => {
            if (!parentId) return null;
            const c = NODE_BY_ID[childId];
            const p = NODE_BY_ID[parentId];
            if (!c || !p) return null;
            return (
              <line
                key={`tree-${parentId}-${childId}`}
                x1={p.x}
                y1={p.y}
                x2={c.x}
                y2={c.y}
                stroke="#0EA5E9"
                strokeWidth="2.2"
                strokeDasharray="4 4"
                opacity="0.7"
                pointerEvents="none"
              />
            );
          })}

        {/* City Nodes / Intersections / Landmarks */}
        {CITY_NODES.map((node) => {
          const isVisited = visitedSet.has(node.id);
          const isFrontier = frontierSet.has(node.id);
          const isCurrent = searchStep?.currentNodeId === node.id;
          const isStart = startNodeId === node.id;
          const isGoal = goalNodeId === node.id;
          const isOnPath = highlightNodeSet.has(node.id);
          const isSelected = selectedNodeId === node.id;
          const nodeIncidents = incidentByNode.get(node.id) ?? [];

          let fill = '#FFFFFF';
          let stroke = '#475569';
          let radius = node.kind === 'intersection' ? 5.5 : 8;

          if (node.kind === 'hospital') {
            fill = '#ECFDF5';
            stroke = '#059669';
            radius = 10.5;
          } else if (node.kind === 'depot') {
            fill = '#F8FAFC';
            stroke = '#1E293B';
            radius = 9.5;
          } else if (node.kind === 'shelter') {
            fill = '#EFF6FF';
            stroke = '#1D4ED8';
            radius = 9.5;
          }

          if (isVisited) {
            fill = '#BAE6FD';
            stroke = '#0369A1';
          }
          if (isFrontier) {
            fill = '#FEF3C7';
            stroke = '#D97706';
          }
          if (isCurrent) {
            fill = '#F59E0B';
            stroke = '#78350F';
            radius = 10;
          }
          if (isStart) {
            fill = '#059669';
            stroke = '#FFFFFF';
            radius = 11;
          }
          if (isGoal) {
            fill = '#DC2626';
            stroke = '#FFFFFF';
            radius = 11;
          }

          return (
            <g
              key={node.id}
              transform={`translate(${node.x}, ${node.y})`}
              onClick={() => onSelectNode?.(node.id)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`${node.name} (${node.id})${nodeIncidents.length ? `, ${nodeIncidents.length} active incident` : ''}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectNode?.(node.id);
                }
              }}
            >
              {(isSelected || isOnPath) && (
                <circle r={radius + 4} fill="none" stroke={highlightRouteColor} strokeWidth={1.8} opacity={0.75} />
              )}

              {/* Distinct geometric shape per landmark type */}
              {node.kind === 'depot' && !isStart && !isGoal ? (
                <rect
                  x={-radius + 1}
                  y={-radius + 1}
                  width={(radius - 1) * 2}
                  height={(radius - 1) * 2}
                  rx={2.5}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={2}
                />
              ) : (
                <circle r={radius} fill={fill} stroke={stroke} strokeWidth={isStart || isGoal ? 2.4 : 1.7} />
              )}

              {/* Iconic glyph inside key landmarks */}
              {node.kind === 'hospital' && !isStart && !isGoal && (
                <path d="M -4 0 H 4 M 0 -4 V 4" stroke="#059669" strokeWidth={2.2} strokeLinecap="round" />
              )}
              {node.kind === 'depot' && !isStart && !isGoal && (
                <text y={3.2} textAnchor="middle" fill="#0F172A" fontSize="8.5" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
                  D
                </text>
              )}
              {node.kind === 'shelter' && !isStart && !isGoal && (
                <path d="M -4 2 L 0 -3.5 L 4 2 Z" fill="#1D4ED8" />
              )}
              {isStart && (
                <text y={3.5} textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
                  S
                </text>
              )}
              {isGoal && (
                <text y={3.5} textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
                  G
                </text>
              )}

              {/* Node label */}
              {showLabels && (
                <text
                  y={
                    nodeIncidents.length > 0
                      ? 25
                      : node.y > 470
                        ? radius + 13
                        : -radius - 6
                  }
                  textAnchor="middle"
                  fill={isStart || isGoal || isSelected ? '#0F172A' : '#334155'}
                  fontSize="9.5"
                  fontWeight={node.kind !== 'intersection' || isStart || isGoal ? '700' : '500'}
                  fontFamily="DM Sans, sans-serif"
                  paintOrder="stroke"
                  stroke="#F1F5F9"
                  strokeWidth="3.5"
                >
                  {node.shortLabel}
                </text>
              )}
            </g>
          );
        })}

        {/* Active Incident Markers (drawn above nodes for instant salience) */}
        {incidents
          .filter((i) => i.status !== 'resolved')
          .map((inc) => {
            const node = NODE_BY_ID[inc.nodeId];
            if (!node) return null;
            const meta = INCIDENT_META[inc.type];
            const isSelected = selectedIncidentId === inc.id;
            return (
              <g
                key={inc.id}
                transform={`translate(${node.x}, ${node.y - 2})`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectIncident?.(inc.id);
                }}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={`Incident ${inc.id}: ${inc.title}, priority ${inc.priority}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectIncident?.(inc.id);
                  }
                }}
              >
                {isSelected && (
                  <polygon
                    points="0,-19 19,0 0,19 -19,0"
                    fill="none"
                    stroke={meta.color}
                    strokeWidth="2"
                  />
                )}
                <polygon
                  points="0,-14 14,0 0,14 -14,0"
                  fill={meta.color}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <text
                  y={3.2}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="8.2"
                  fontWeight="700"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {meta.shortCode}
                </text>
                {/* Explicit Priority Tag beside diamond (non hue-only) */}
                <g transform="translate(15, -13)">
                  <rect width="20" height="12" rx={2} fill="#0F172A" />
                  <text x="10" y="8.8" textAnchor="middle" fill="#FFFFFF" fontSize="7.4" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
                    {inc.priority}
                  </text>
                </g>
              </g>
            );
          })}

        {/* Animated Emergency Units */}
        {units.map((u, idx) => {
          if (u.status === 'disabled') {
            return (
              <g
                key={u.id}
                transform={`translate(${u.x + 14}, ${u.y + 12})`}
                onClick={() => onSelectUnit?.(u.id)}
                className="cursor-pointer opacity-60"
              >
                <rect x={-11} y={-8} width={22} height={16} rx={3} fill="#64748B" stroke="#FFFFFF" strokeWidth={1.5} />
                <text y={3} textAnchor="middle" fill="#FFFFFF" fontSize="7.5" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
                  OFF
                </text>
              </g>
            );
          }

          const parts = u.callsign.split(' ');
          const label = `${parts[0][0]}${parts[1] ?? ''}`;
          const offsetX = u.status === 'standby' ? ((idx % 2) * 16 - 8) : 14;
          const offsetY = u.status === 'standby' ? 16 : 12;
          const color = UNIT_TYPE_META[u.type].color;

          return (
            <g
              key={u.id}
              transform={`translate(${u.x + offsetX}, ${u.y + offsetY})`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectUnit?.(u.id);
              }}
              className="cursor-pointer"
              style={{ transition: 'transform 180ms linear' }}
            >
              <rect
                x={-12}
                y={-8.5}
                width={24}
                height={17}
                rx={4}
                fill={u.status === 'operating' ? '#059669' : '#0F172A'}
                stroke={color}
                strokeWidth={2}
              />
              <text
                y={3}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="8.2"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                {label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Quiet Integrated Map Legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-2 bg-white border-t border-slate-200 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rotate-45 bg-sky-700" />
            Flood (FL)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rotate-45 bg-red-600" />
            Fire (FR)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rotate-45 bg-amber-600" />
            Quake (EQ)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 rotate-45 bg-teal-700" />
            Accident (RA)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 bg-red-600 border-t border-dashed border-red-700" />
            Blocked Road
          </span>
        </div>
        <span className="text-slate-500 whitespace-nowrap">
          {interactionMode === 'block_road'
            ? 'Click any road to block or reopen'
            : interactionMode === 'spawn_incident'
              ? 'Click any intersection to spawn incident'
              : 'Click a road to block · Click an intersection to inspect'}
        </span>
      </div>
    </div>
  );
}
