import { CITY_EDGES, NODE_BY_ID } from '../data/cityGraph';
import type {
  CityEdge,
  SearchAlgorithm,
  SearchExpansionStep,
  SearchResult,
} from '../types/aegis';

export interface RouteCostOptions {
  blockedEdgeIds: string[];
  floodRisk?: number; // 0..1
  fireRisk?: number; // 0..1
  peakTraffic?: boolean;
  hazardNodeIds?: Array<{ nodeId: string; type: 'flood' | 'fire' | 'earthquake' | 'accident'; severity: number }>;
}

// Compute consistent scale factor between pixel distance and edge km so Euclidean heuristic is strictly admissible!
// Empirically across our graph, min(edge.distance / pixelDist) ≈ 0.0061 km/px.
// We derive it dynamically from CITY_EDGES to guarantee mathematical admissibility (h(n) <= h*(n)).
const MIN_KM_PER_PIXEL = CITY_EDGES.reduce((minRatio, edge) => {
  const a = NODE_BY_ID[edge.from];
  const b = NODE_BY_ID[edge.to];
  if (!a || !b) return minRatio;
  const px = Math.hypot(b.x - a.x, b.y - a.y);
  if (px <= 0) return minRatio;
  return Math.min(minRatio, edge.distance / px);
}, Number.POSITIVE_INFINITY);

export function computeHeuristic(fromNodeId: string, goalNodeId: string): number {
  const a = NODE_BY_ID[fromNodeId];
  const b = NODE_BY_ID[goalNodeId];
  if (!a || !b || fromNodeId === goalNodeId) return 0;
  const px = Math.hypot(b.x - a.x, b.y - a.y);
  // Multiply by 0.999 guard for IEEE-754 safety so h(n) never exceeds true min edge cost
  return Number((px * MIN_KM_PER_PIXEL * 0.999).toFixed(4));
}

export function getEdgeTraversalCost(edge: CityEdge, options: RouteCostOptions): number {
  let traffic = options.peakTraffic ? edge.trafficFactor * 1.18 : edge.trafficFactor;
  let hazardPenalty = 0;

  // Flood probability penalizes low-lying edges and river embankments
  if (edge.lowLying && (options.floodRisk ?? 0) > 0.35) {
    hazardPenalty += (options.floodRisk ?? 0) * 1.8;
  }
  // Fire spread risk slightly penalizes dense narrow corridors near fires
  if ((options.fireRisk ?? 0) > 0.45 && edge.widthLanes <= 2) {
    hazardPenalty += (options.fireRisk ?? 0) * 0.7;
  }

  return Number((edge.distance * traffic + hazardPenalty).toFixed(3));
}

interface Neighbor {
  nodeId: string;
  edge: CityEdge;
  cost: number;
}

export function buildAdjacencyList(options: RouteCostOptions): Record<string, Neighbor[]> {
  const blocked = new Set(options.blockedEdgeIds);
  const adj: Record<string, Neighbor[]> = {};
  for (const edge of CITY_EDGES) {
    if (blocked.has(edge.id)) continue;
    const cost = getEdgeTraversalCost(edge, options);
    if (!adj[edge.from]) adj[edge.from] = [];
    if (!adj[edge.to]) adj[edge.to] = [];
    adj[edge.from].push({ nodeId: edge.to, edge, cost });
    adj[edge.to].push({ nodeId: edge.from, edge, cost });
  }
  // Deterministic ordering by nodeId for reproducible traces
  for (const key of Object.keys(adj)) {
    adj[key].sort((a, b) => a.nodeId.localeCompare(b.nodeId));
  }
  return adj;
}

function reconstructPath(
  goalId: string,
  parentMap: Record<string, string | null>,
  parentEdgeMap: Record<string, string | null>,
): { path: string[]; edgeIds: string[]; distanceKm: number } {
  const path: string[] = [];
  const edgeIds: string[] = [];
  let cursor: string | null = goalId;
  while (cursor !== null) {
    path.push(cursor);
    const eId = parentEdgeMap[cursor];
    if (eId) edgeIds.push(eId);
    cursor = parentMap[cursor] ?? null;
  }
  path.reverse();
  edgeIds.reverse();
  const edgeLookup = new Map(CITY_EDGES.map((e) => [e.id, e]));
  const distanceKm = edgeIds.reduce((sum, id) => sum + (edgeLookup.get(id)?.distance ?? 0), 0);
  return { path, edgeIds, distanceKm: Number(distanceKm.toFixed(2)) };
}

export function runGraphSearch(
  startNodeId: string,
  goalNodeId: string,
  algorithm: SearchAlgorithm,
  options: RouteCostOptions,
  depthLimit = 7,
): SearchResult {
  const adj = buildAdjacencyList(options);

  if (!NODE_BY_ID[startNodeId] || !NODE_BY_ID[goalNodeId]) {
    return {
      algorithm,
      found: false,
      path: [],
      edgeIds: [],
      totalCost: 0,
      totalDistanceKm: 0,
      nodesExpanded: 0,
      maxFrontierSize: 0,
      optimal: false,
      heuristicAdmissible: true,
      steps: [],
      reason: 'Invalid start or goal node.',
    };
  }

  if (startNodeId === goalNodeId) {
    return {
      algorithm,
      found: true,
      path: [startNodeId],
      edgeIds: [],
      totalCost: 0,
      totalDistanceKm: 0,
      nodesExpanded: 1,
      maxFrontierSize: 1,
      optimal: true,
      heuristicAdmissible: true,
      steps: [
        {
          step: 1,
          currentNodeId: startNodeId,
          g: 0,
          h: 0,
          f: 0,
          depth: 0,
          frontierIds: [],
          visitedIds: [startNodeId],
          parentMap: { [startNodeId]: null },
        },
      ],
      reason: 'Start node is already at the destination.',
    };
  }

  if (algorithm === 'dls') {
    // Depth-Limited Search (Module II — Uninformed Blind Search)
    const visitedOrder: string[] = [];
    const steps: SearchExpansionStep[] = [];
    let maxFrontier = 1;
    let found = false;
    let finalParent: Record<string, string | null> = { [startNodeId]: null };
    let finalParentEdge: Record<string, string | null> = { [startNodeId]: null };
    let finalCost = 0;

    interface StackItem {
      nodeId: string;
      depth: number;
      g: number;
      pathSet: Set<string>;
      parentMap: Record<string, string | null>;
      parentEdgeMap: Record<string, string | null>;
    }

    const stack: StackItem[] = [
      {
        nodeId: startNodeId,
        depth: 0,
        g: 0,
        pathSet: new Set([startNodeId]),
        parentMap: { [startNodeId]: null },
        parentEdgeMap: { [startNodeId]: null },
      },
    ];
    const seenAtDepth = new Map<string, number>();

    while (stack.length > 0 && steps.length < 180) {
      maxFrontier = Math.max(maxFrontier, stack.length);
      const current = stack.pop()!;
      const prevBestDepth = seenAtDepth.get(current.nodeId);
      if (prevBestDepth !== undefined && prevBestDepth <= current.depth && current.nodeId !== goalNodeId) {
        continue;
      }
      seenAtDepth.set(current.nodeId, current.depth);

      if (!visitedOrder.includes(current.nodeId)) {
        visitedOrder.push(current.nodeId);
      }

      steps.push({
        step: steps.length + 1,
        currentNodeId: current.nodeId,
        g: Number(current.g.toFixed(2)),
        h: 0,
        f: Number(current.g.toFixed(2)),
        depth: current.depth,
        frontierIds: Array.from(new Set(stack.map((s) => s.nodeId))),
        visitedIds: [...visitedOrder],
        parentMap: { ...current.parentMap },
      });

      if (current.nodeId === goalNodeId) {
        found = true;
        finalParent = current.parentMap;
        finalParentEdge = current.parentEdgeMap;
        finalCost = current.g;
        break;
      }

      if (current.depth < depthLimit) {
        const neighbors = [...(adj[current.nodeId] ?? [])].reverse();
        for (const n of neighbors) {
          if (current.pathSet.has(n.nodeId)) continue;
          const nextSet = new Set(current.pathSet);
          nextSet.add(n.nodeId);
          stack.push({
            nodeId: n.nodeId,
            depth: current.depth + 1,
            g: current.g + n.cost,
            pathSet: nextSet,
            parentMap: { ...current.parentMap, [n.nodeId]: current.nodeId },
            parentEdgeMap: { ...current.parentEdgeMap, [n.nodeId]: n.edge.id },
          });
        }
      }
    }

    if (!found) {
      return {
        algorithm: 'dls',
        found: false,
        path: [],
        edgeIds: [],
        totalCost: 0,
        totalDistanceKm: 0,
        nodesExpanded: steps.length,
        maxFrontierSize: maxFrontier,
        optimal: false,
        heuristicAdmissible: true,
        depthLimit,
        steps,
        reason: `No path found within depth limit ${depthLimit} (roads may be blocked or require deeper search).`,
      };
    }

    const { path, edgeIds, distanceKm } = reconstructPath(goalNodeId, finalParent, finalParentEdge);
    return {
      algorithm: 'dls',
      found: true,
      path,
      edgeIds,
      totalCost: Number(finalCost.toFixed(2)),
      totalDistanceKm: distanceKm,
      nodesExpanded: steps.length,
      maxFrontierSize: maxFrontier,
      optimal: false,
      heuristicAdmissible: true,
      depthLimit,
      steps,
      reason: `Depth-Limited Search (limit=${depthLimit}) found a valid path but does not guarantee minimum cost.`,
    };
  }

  // Priority-queue based search: UCS, A*, Greedy Best-First
  interface QueueNode {
    nodeId: string;
    g: number;
    h: number;
    f: number;
    depth: number;
  }

  const startH = algorithm === 'ucs' ? 0 : computeHeuristic(startNodeId, goalNodeId);
  const open: QueueNode[] = [
    {
      nodeId: startNodeId,
      g: 0,
      h: startH,
      f: algorithm === 'greedy' ? startH : startH,
      depth: 0,
    },
  ];
  const bestG: Record<string, number> = { [startNodeId]: 0 };
  const parentMap: Record<string, string | null> = { [startNodeId]: null };
  const parentEdgeMap: Record<string, string | null> = { [startNodeId]: null };
  const closed = new Set<string>();
  const visitedOrder: string[] = [];
  const steps: SearchExpansionStep[] = [];
  let maxFrontier = 1;

  while (open.length > 0) {
    maxFrontier = Math.max(maxFrontier, open.length);
    // Deterministic min extraction by (f, h, nodeId)
    open.sort((a, b) => {
      if (a.f !== b.f) return a.f - b.f;
      if (a.h !== b.h) return a.h - b.h;
      return a.nodeId.localeCompare(b.nodeId);
    });
    const current = open.shift()!;
    if (closed.has(current.nodeId)) continue;
    closed.add(current.nodeId);
    visitedOrder.push(current.nodeId);

    steps.push({
      step: steps.length + 1,
      currentNodeId: current.nodeId,
      g: Number(current.g.toFixed(2)),
      h: Number(current.h.toFixed(2)),
      f: Number(current.f.toFixed(2)),
      depth: current.depth,
      frontierIds: Array.from(new Set(open.map((o) => o.nodeId).filter((id) => !closed.has(id)))),
      visitedIds: [...visitedOrder],
      parentMap: { ...parentMap },
    });

    if (current.nodeId === goalNodeId) {
      const { path, edgeIds, distanceKm } = reconstructPath(goalNodeId, parentMap, parentEdgeMap);
      const isOptimal = algorithm === 'ucs' || algorithm === 'astar';
      const reasons: Record<Exclude<SearchAlgorithm, 'dls'>, string> = {
        ucs: 'Uniform Cost Search expands lowest cumulative cost g(n) first, guaranteeing optimal route cost without a heuristic.',
        astar: 'A* Search minimizes f(n) = g(n) + h(n) with an admissible Euclidean heuristic, guaranteeing optimality with fewer expanded nodes.',
        greedy: 'Greedy Best-First expands lowest h(n) toward the goal; fast but does not account for path cost or traffic.',
      };
      return {
        algorithm,
        found: true,
        path,
        edgeIds,
        totalCost: Number(current.g.toFixed(2)),
        totalDistanceKm: distanceKm,
        nodesExpanded: steps.length,
        maxFrontierSize: maxFrontier,
        optimal: isOptimal,
        heuristicAdmissible: true,
        steps,
        reason: reasons[algorithm],
      };
    }

    for (const neighbor of adj[current.nodeId] ?? []) {
      if (closed.has(neighbor.nodeId)) continue;
      const tentativeG = current.g + neighbor.cost;
      if (bestG[neighbor.nodeId] === undefined || tentativeG < bestG[neighbor.nodeId]) {
        bestG[neighbor.nodeId] = tentativeG;
        parentMap[neighbor.nodeId] = current.nodeId;
        parentEdgeMap[neighbor.nodeId] = neighbor.edge.id;
        const h = algorithm === 'ucs' ? 0 : computeHeuristic(neighbor.nodeId, goalNodeId);
        const f =
          algorithm === 'ucs'
            ? tentativeG
            : algorithm === 'greedy'
              ? h
              : tentativeG + h;
        open.push({
          nodeId: neighbor.nodeId,
          g: tentativeG,
          h,
          f,
          depth: current.depth + 1,
        });
      }
    }
  }

  return {
    algorithm,
    found: false,
    path: [],
    edgeIds: [],
    totalCost: 0,
    totalDistanceKm: 0,
    nodesExpanded: steps.length,
    maxFrontierSize: maxFrontier,
    optimal: false,
    heuristicAdmissible: true,
    steps,
    reason: 'Destination is unreachable due to blocked road segments disconnecting the graph.',
  };
}

export function compareAllAlgorithms(
  startNodeId: string,
  goalNodeId: string,
  options: RouteCostOptions,
  depthLimit = 7,
): Record<SearchAlgorithm, SearchResult> {
  return {
    astar: runGraphSearch(startNodeId, goalNodeId, 'astar', options),
    ucs: runGraphSearch(startNodeId, goalNodeId, 'ucs', options),
    greedy: runGraphSearch(startNodeId, goalNodeId, 'greedy', options),
    dls: runGraphSearch(startNodeId, goalNodeId, 'dls', options, depthLimit),
  };
}

export function getMinKmPerPixel(): number {
  return MIN_KM_PER_PIXEL;
}
