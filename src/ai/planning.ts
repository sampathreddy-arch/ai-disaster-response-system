import { CITY_NODES, NODE_BY_ID } from '../data/cityGraph';
import type { EmergencyUnit, Incident, MissionPlan, StripsAction } from '../types/aegis';
import { runGraphSearch, type RouteCostOptions } from './search';

function findNearestDestination(
  fromNodeId: string,
  kind: 'hospital' | 'shelter',
  options: RouteCostOptions,
): { nodeId: string; name: string; travelMinutes: number } {
  const targets = CITY_NODES.filter((n) => n.kind === kind);
  let best = { nodeId: targets[0].id, name: targets[0].name, travelMinutes: 8 };
  let bestCost = Number.POSITIVE_INFINITY;

  for (const t of targets) {
    const res = runGraphSearch(fromNodeId, t.id, 'astar', options);
    if (res.found && res.totalCost < bestCost) {
      bestCost = res.totalCost;
      best = {
        nodeId: t.id,
        name: t.name,
        travelMinutes: Number(Math.max(2, (res.totalCost / 58) * 60).toFixed(1)),
      };
    }
  }
  return best;
}

export function generateMissionPlan(
  incident: Incident,
  unit: EmergencyUnit | null,
  blockedEdgeIds: string[],
  routeOptions: RouteCostOptions,
  previouslyBlockedOnRoute = false,
): MissionPlan {
  const destKind = incident.type === 'flood' ? 'shelter' : 'hospital';
  const dest = findNearestDestination(incident.nodeId, destKind, routeOptions);
  const nodeName = NODE_BY_ID[incident.nodeId]?.name ?? incident.nodeId;

  const routeBlocked =
    previouslyBlockedOnRoute ||
    (unit !== null && unit.routeEdges.some((eId) => blockedEdgeIds.includes(eId)));

  const typeStabilizeMap: Record<Incident['type'], { name: string; detail: string; effect: string }> = {
    flood: {
      name: 'Deploy Flood Pumps & Rafts',
      detail: `Extract trapped civilians at ${nodeName} and deploy perimeter barriers.`,
      effect: `FloodStabilized(${incident.id})`,
    },
    fire: {
      name: 'Establish Suppression Lines',
      detail: `Contain thermal spread at ${nodeName} and ventilate affected floors.`,
      effect: `FireExtinguished(${incident.id})`,
    },
    earthquake: {
      name: 'Shore Structure & Search Debris',
      detail: `Run thermal sweep inside ${nodeName} and stabilize damaged masonry.`,
      effect: `StructureSecured(${incident.id})`,
    },
    accident: {
      name: 'Secure Scene & Extract Passengers',
      detail: `Isolate traffic lane at ${nodeName} and perform hydraulic extrication.`,
      effect: `RoadwayCleared(${incident.id})`,
    },
  };

  const spec = typeStabilizeMap[incident.type];
  const eta = unit?.etaMinutes ? Math.max(1.5, unit.etaMinutes) : 4.5;
  const unitTag = unit?.id ?? 'STANDBY_RESERVE';
  const callsign = unit?.callsign ?? 'Reserve Unit';

  const isStarted = incident.status === 'assigned' || incident.status === 'in_progress' || incident.status === 'resolved';
  const isOperating = incident.status === 'in_progress' || incident.status === 'resolved';
  const isDone = incident.status === 'resolved';

  const actions: StripsAction[] = [
    // Phase 1: Assess & Secure
    {
      id: `${incident.id}-A1`,
      phase: 'Assess & Secure',
      name: 'Fuse Sensor & Crowd Alerts',
      detail: `Verify severity ${incident.severity}/10 and ${incident.affectedPeople} affected residents at ${nodeName}.`,
      preconditions: [`Reported(${incident.id})`],
      addEffects: [`Verified(${incident.id})`, `PrioritySet(${incident.id}, ${incident.priority})`],
      deleteEffects: [`Unverified(${incident.id})`],
      costMinutes: 0.5,
      status: isStarted ? 'completed' : 'active',
    },
    {
      id: `${incident.id}-A2`,
      phase: 'Assess & Secure',
      name: 'Establish Hazard Perimeter',
      detail: `Publish automated avoidance zone around ${nodeName} to city traffic feeds.`,
      preconditions: [`Verified(${incident.id})`],
      addEffects: [`PerimeterSet(${incident.nodeId})`],
      deleteEffects: [],
      costMinutes: 1.0,
      status: isStarted ? 'completed' : 'pending',
    },

    // Phase 2: Mobilize & Route (HTN adapts dynamically if roads are blocked!)
    {
      id: `${incident.id}-A3`,
      phase: 'Mobilize & Route',
      name: routeBlocked ? 'Recalculate Safe Detour (A*)' : 'Compute Optimal Rescue Route (A*)',
      detail: routeBlocked
        ? `Primary corridor blocked (${blockedEdgeIds.length} active closure${blockedEdgeIds.length === 1 ? '' : 's'}); switched to verified detour.`
        : `Locked optimal lowest-cost path avoiding elevated flood and traffic penalties.`,
      preconditions: [`UnitAvailable(${unitTag})`, `Verified(${incident.id})`],
      addEffects: [routeBlocked ? `DetourActive(${unitTag})` : `RouteLocked(${unitTag})`],
      deleteEffects: routeBlocked ? [`RouteInvalid(${unitTag})`] : [],
      costMinutes: 0.4,
      status: isOperating ? 'completed' : routeBlocked ? 'replanned' : isStarted ? 'completed' : 'pending',
      adaptedForDisruption: routeBlocked,
    },
    {
      id: `${incident.id}-A4`,
      phase: 'Mobilize & Route',
      name: `Dispatch ${callsign}`,
      detail: `Navigate ${unit?.route.length ? unit.route.map((id) => NODE_BY_ID[id]?.shortLabel ?? id).join(' → ') : `to ${nodeName}`}.`,
      preconditions: [routeBlocked ? `DetourActive(${unitTag})` : `RouteLocked(${unitTag})`],
      addEffects: [`AtScene(${unitTag}, ${incident.nodeId})`],
      deleteEffects: [`AtBase(${unitTag})`],
      costMinutes: Number(eta.toFixed(1)),
      status: isOperating ? 'completed' : isStarted ? 'active' : 'pending',
      adaptedForDisruption: routeBlocked,
    },

    // Phase 3: Rescue & Stabilize
    {
      id: `${incident.id}-A5`,
      phase: 'Rescue & Stabilize',
      name: spec.name,
      detail: spec.detail,
      preconditions: [`AtScene(${unitTag}, ${incident.nodeId})`, `PerimeterSet(${incident.nodeId})`],
      addEffects: [spec.effect],
      deleteEffects: [`ActiveHazard(${incident.id})`],
      costMinutes: Math.max(3, Math.round(incident.severity * 0.7)),
      status: isDone ? 'completed' : isOperating ? 'active' : 'pending',
    },
    {
      id: `${incident.id}-A6`,
      phase: 'Rescue & Stabilize',
      name: 'Triage & First-Aid Stabilization',
      detail: `Prioritize critical patients among ${incident.affectedPeople} affected individuals.`,
      preconditions: [spec.effect],
      addEffects: [`VictimsStabilized(${incident.id})`],
      deleteEffects: [`TrappedVictims(${incident.id})`],
      costMinutes: 2.5,
      status: isDone ? 'completed' : 'pending',
    },

    // Phase 4: Transport & Recover
    {
      id: `${incident.id}-A7`,
      phase: 'Transport & Recover',
      name: `Transfer to ${dest.name}`,
      detail: `Escort evacuees along clear corridor to nearest ${destKind}.`,
      preconditions: [`VictimsStabilized(${incident.id})`],
      addEffects: [`VictimsSafe(${incident.id})`],
      deleteEffects: [`NeedsTransport(${incident.id})`],
      costMinutes: dest.travelMinutes,
      status: isDone ? 'completed' : 'pending',
    },
    {
      id: `${incident.id}-A8`,
      phase: 'Transport & Recover',
      name: 'Close Incident & Return to Standby',
      detail: `Log response metrics for ID3 learning feedback and free ${callsign}.`,
      preconditions: [`VictimsSafe(${incident.id})`],
      addEffects: [`Resolved(${incident.id})`, `UnitAvailable(${unitTag})`],
      deleteEffects: [`Assigned(${unitTag}, ${incident.id})`],
      costMinutes: 0.5,
      status: isDone ? 'completed' : 'pending',
    },
  ];

  const totalEstimatedMinutes = Number(
    actions.reduce((sum, a) => sum + a.costMinutes, 0).toFixed(1),
  );

  return {
    incidentId: incident.id,
    incidentTitle: incident.title,
    unitId: unit?.id ?? null,
    unitCallsign: callsign,
    goal: `Resolved(${incident.id}) ∧ VictimsSafe(${incident.id})`,
    initialState: [
      `Reported(${incident.id})`,
      `ActiveHazard(${incident.id})`,
      `UnitAvailable(${unitTag})`,
      ...(routeBlocked ? [`RoadBlocked(${blockedEdgeIds.join(',') || 'sector'})`] : []),
    ],
    goalState: [`Resolved(${incident.id})`, `VictimsSafe(${incident.id})`, `UnitAvailable(${unitTag})`],
    actions,
    totalEstimatedMinutes,
    replanned: routeBlocked,
    replanReason: routeBlocked
      ? `Blocked road segment detected; HTN replaced nominal transit with A* detour and updated ETA.`
      : undefined,
    destinationNodeId: dest.nodeId,
    destinationName: dest.name,
  };
}
