import type {
  CspAssignment,
  CspResult,
  CspTraceEntry,
  EmergencyUnit,
  Incident,
  IncidentType,
  UnitType,
} from '../types/aegis';
import { runGraphSearch, type RouteCostOptions } from './search';

// Hard compatibility constraint: unit capabilities per incident type
export const COMPATIBILITY_MATRIX: Record<IncidentType, UnitType[]> = {
  flood: ['rescue_boat', 'sar_unit', 'ambulance'],
  fire: ['fire_truck', 'sar_unit', 'ambulance'],
  earthquake: ['sar_unit', 'ambulance', 'fire_truck'],
  accident: ['ambulance', 'fire_truck', 'sar_unit'],
};

// Soft preference bonus (higher = stronger domain match)
export const PREFERRED_UNIT_BONUS: Record<IncidentType, Partial<Record<UnitType, number>>> = {
  flood: { rescue_boat: 35, sar_unit: 22, ambulance: 10 },
  fire: { fire_truck: 38, sar_unit: 20, ambulance: 12 },
  earthquake: { sar_unit: 38, ambulance: 24, fire_truck: 18 },
  accident: { ambulance: 36, fire_truck: 24, sar_unit: 18 },
};

export function isUnitCompatible(unit: EmergencyUnit, incident: Incident): boolean {
  return COMPATIBILITY_MATRIX[incident.type].includes(unit.type);
}

interface CandidateEval {
  unitId: string;
  etaMinutes: number;
  path: string[];
  edgeIds: string[];
  pathCost: number;
  utilityScore: number;
}

export function solveResourceAllocationCsp(
  incidents: Incident[],
  units: EmergencyUnit[],
  routeOptions: RouteCostOptions,
): CspResult {
  const activeIncidents = incidents
    .filter((inc) => inc.status !== 'resolved')
    .sort((a, b) => {
      const pOrder = { P1: 0, P2: 1, P3: 2 };
      if (pOrder[a.priority] !== pOrder[b.priority]) return pOrder[a.priority] - pOrder[b.priority];
      return b.severity - a.severity;
    });

  const availableUnits = units.filter((u) => u.status !== 'disabled' && u.fuelPct > 10);

  // Precompute legal domain for every incident using A* reachability + hard constraints
  const domainMap = new Map<string, CandidateEval[]>();
  const domainCounts: Record<string, string[]> = {};

  for (const inc of activeIncidents) {
    const candidates: CandidateEval[] = [];
    for (const unit of availableUnits) {
      if (!isUnitCompatible(unit, inc)) continue;
      const route = runGraphSearch(unit.currentNodeId, inc.nodeId, 'astar', routeOptions);
      if (!route.found) continue;
      const etaMinutes = Number(Math.max(1.2, (route.totalCost / unit.speedKmh) * 60).toFixed(1));
      const bonus = PREFERRED_UNIT_BONUS[inc.type][unit.type] ?? 0;
      const severityWeight = inc.priority === 'P1' ? 1.5 : inc.priority === 'P2' ? 1.15 : 0.85;
      const utilityScore = Number((bonus * severityWeight - etaMinutes * 2.1).toFixed(2));
      candidates.push({
        unitId: unit.id,
        etaMinutes,
        path: route.path,
        edgeIds: route.edgeIds,
        pathCost: route.totalCost,
        utilityScore,
      });
    }
    candidates.sort((a, b) => b.utilityScore - a.utilityScore);
    domainMap.set(inc.id, candidates);
    domainCounts[inc.id] = candidates.map((c) => c.unitId);
  }

  const trace: CspTraceEntry[] = [];
  let backtracks = 0;
  let nodesVisited = 0;
  let bestSolution: Map<string, CandidateEval> = new Map();
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestCount = -1;

  // Backtracking with MRV (Minimum Remaining Values) + Forward Checking (AllDiff constraint)
  const workingDomains = new Map<string, CandidateEval[]>();
  for (const inc of activeIncidents) {
    workingDomains.set(inc.id, [...(domainMap.get(inc.id) ?? [])]);
  }

  const currentAssignment = new Map<string, CandidateEval>();
  const usedUnits = new Set<string>();
  const MAX_SEARCH_NODES = 160;

  function scoreAssignment(assignment: Map<string, CandidateEval>): number {
    let total = 0;
    for (const val of assignment.values()) total += val.utilityScore;
    return total;
  }

  function recordTrace(entry: Omit<CspTraceEntry, 'step'>) {
    if (trace.length < 40) {
      trace.push({ step: trace.length + 1, ...entry });
    }
  }

  function backtrack(unassignedIds: string[]) {
    if (nodesVisited >= MAX_SEARCH_NODES) return;
    nodesVisited++;

    // Keep track of best partial/complete solution maximizing assigned count then utility
    const assignedCount = currentAssignment.size;
    const score = scoreAssignment(currentAssignment);
    if (assignedCount > bestCount || (assignedCount === bestCount && score > bestScore)) {
      bestCount = assignedCount;
      bestScore = score;
      bestSolution = new Map(currentAssignment);
    }

    if (unassignedIds.length === 0) {
      recordTrace({
        action: 'solution',
        detail: `Complete valid assignment found (${assignedCount} incidents, utility ${score.toFixed(1)}).`,
      });
      return;
    }

    // MRV heuristic: select incident with fewest remaining available compatible units
    let pickId = unassignedIds[0];
    let minLen = Number.POSITIVE_INFINITY;
    for (const id of unassignedIds) {
      const rem = (workingDomains.get(id) ?? []).filter((c) => !usedUnits.has(c.unitId));
      if (rem.length < minLen) {
        minLen = rem.length;
        pickId = id;
      }
    }

    const candidates = (workingDomains.get(pickId) ?? []).filter((c) => !usedUnits.has(c.unitId));
    const remaining = unassignedIds.filter((id) => id !== pickId);

    if (candidates.length === 0) {
      backtracks++;
      recordTrace({
        action: 'backtrack',
        incidentId: pickId,
        detail: `Empty domain for ${pickId} after AllDiff constraint check; backtracking.`,
      });
      // Still allow partial allocation if no complete solution is possible
      backtrack(remaining);
      return;
    }

    // Try up to top 3 candidates per variable for responsive branching
    for (const cand of candidates.slice(0, 3)) {
      if (nodesVisited >= MAX_SEARCH_NODES) break;
      currentAssignment.set(pickId, cand);
      usedUnits.add(cand.unitId);

      // Forward check: does picking this unit wipe out another unassigned incident's domain?
      let prunedEmpty = false;
      for (const otherId of remaining) {
        const otherAvail = (workingDomains.get(otherId) ?? []).filter((c) => !usedUnits.has(c.unitId));
        if (otherAvail.length === 0) {
          prunedEmpty = true;
          recordTrace({
            action: 'prune',
            incidentId: otherId,
            unitId: cand.unitId,
            detail: `Assigning ${cand.unitId} to ${pickId} leaves ${otherId} with 0 legal units.`,
          });
          break;
        }
      }

      recordTrace({
        action: 'assign',
        incidentId: pickId,
        unitId: cand.unitId,
        detail: `Assigned ${cand.unitId} -> ${pickId} (ETA ${cand.etaMinutes} min, utility ${cand.utilityScore}).`,
      });

      if (!prunedEmpty || bestCount < activeIncidents.length) {
        backtrack(remaining);
      } else {
        backtracks++;
        recordTrace({
          action: 'backtrack',
          incidentId: pickId,
          unitId: cand.unitId,
          detail: `Forward check rejected ${cand.unitId} -> ${pickId}; trying next candidate.`,
        });
      }

      usedUnits.delete(cand.unitId);
      currentAssignment.delete(pickId);
    }
  }

  backtrack(activeIncidents.map((i) => i.id));

  const assignments: CspAssignment[] = [];
  const unassignedIncidents: string[] = [];
  let totalEtaMinutes = 0;

  for (const inc of activeIncidents) {
    const evalChoice = bestSolution.get(inc.id);
    if (evalChoice) {
      totalEtaMinutes += evalChoice.etaMinutes;
      assignments.push({
        incidentId: inc.id,
        unitId: evalChoice.unitId,
        etaMinutes: evalChoice.etaMinutes,
        path: evalChoice.path,
        edgeIds: evalChoice.edgeIds,
        pathCost: evalChoice.pathCost,
        utilityScore: evalChoice.utilityScore,
        compatible: true,
      });
    } else {
      unassignedIncidents.push(inc.id);
    }
  }

  return {
    assignments,
    unassignedIncidents,
    backtracks,
    nodesVisited,
    totalEtaMinutes: Number(totalEtaMinutes.toFixed(1)),
    domainCounts,
    trace,
    satisfied: unassignedIncidents.length === 0,
  };
}
