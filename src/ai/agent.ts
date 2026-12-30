import { NODE_BY_ID } from '../data/cityGraph';
import type {
  AgentLogEntry,
  BayesEvidence,
  BayesInferenceResult,
  CspResult,
  DecisionTreeNode,
  EmergencyUnit,
  EnvironmentConditions,
  Incident,
  MissionPlan,
  TrainingRecord,
} from '../types/aegis';
import { inferBayesianNetwork } from './bayesian';
import { solveResourceAllocationCsp } from './csp';
import { classifyWithTree } from './learning';
import { extractObservedFacts, runForwardChaining } from './logic';
import { generateMissionPlan } from './planning';
import type { RouteCostOptions } from './search';

export const PEAS_SPEC = {
  agentName: 'AEGIS Command Agent',
  agentType: 'Model-Based, Utility-Based Knowledge Agent',
  environmentProps: [
    'Partially Observable (sensor noise & delayed reports)',
    'Dynamic (new incidents & road closures mid-mission)',
    'Stochastic (weather, traffic & structural damage uncertainty)',
    'Multi-Agent (coordinating 6 heterogeneous rescue vehicles)',
    'Discrete Graph State Space (28 intersections, 55 corridors)',
  ],
  performance: 'Minimize average response ETA & casualties; maximize safe coverage, route optimality, and fairness across vulnerable districts.',
  environment: 'Nexus Smart City road network, Azure River bridges, districts, hospitals, shelters, depots, and active disaster zones.',
  actuators: 'Unit dispatch commands, A* route assignment, road detour advisories, evacuation alerts, and HTN mission plan updates.',
  sensors: 'Flood gauges, thermal/smoke detectors, seismographs, traffic cameras, citizen reports, and vehicle GPS/fuel telemetry.',
  ethics: [
    'Transparent priority scoring via interpretable ID3 trees & FOL proofs — never black-box triage.',
    'Explicit vulnerable-population weighting protects hospitals, schools, and dense housing districts.',
    'Human-in-the-loop override lets operators manually block corridors, spawn events, or disable units.',
  ],
};

export interface AgentCycleOutput {
  bayes: BayesInferenceResult;
  csp: CspResult;
  updatedIncidents: Incident[];
  updatedUnits: EmergencyUnit[];
  plans: Record<string, MissionPlan>;
  inferredCount: number;
  logEntries: AgentLogEntry[];
}

let logSequence = 0;

export function runAutonomousAgentCycle(params: {
  incidents: Incident[];
  units: EmergencyUnit[];
  blockedEdgeIds: string[];
  evidence: BayesEvidence;
  env: EnvironmentConditions;
  tree: DecisionTreeNode;
  trainingData: TrainingRecord[];
  simTime: number;
  isReplan?: boolean;
  replanReason?: string;
}): AgentCycleOutput {
  const {
    incidents,
    units,
    blockedEdgeIds,
    evidence,
    env,
    tree,
    trainingData,
    simTime,
    isReplan = false,
    replanReason,
  } = params;

  const logEntries: AgentLogEntry[] = [];
  const cycleId = ++logSequence;
  const mkLog = (stage: AgentLogEntry['stage'], moduleRef: string, message: string) => {
    logEntries.push({
      id: `LOG-${cycleId}-${simTime}-${logEntries.length}-${stage}`,
      timestamp: simTime,
      stage,
      moduleRef,
      message,
    });
  };

  // 1. Perceive
  const activeCount = incidents.filter((i) => i.status !== 'resolved').length;
  mkLog(
    'Perceive',
    'Module I',
    `Scanned ${activeCount} active incident${activeCount === 1 ? '' : 's'}, ${units.filter((u) => u.status !== 'disabled').length} available units, ${blockedEdgeIds.length} blocked road${blockedEdgeIds.length === 1 ? '' : 's'}.`,
  );

  // 2. Risk Assessment (Module VIII — Bayesian Network)
  const bayes = inferBayesianNetwork(evidence);
  mkLog(
    'Risk',
    'Module VIII',
    `Bayesian posteriors: Flood ${Math.round(bayes.posteriors.FloodRisk * 100)}%, Fire ${Math.round(bayes.posteriors.FireSpreadRisk * 100)}%, Blockage ${Math.round(bayes.posteriors.RoadBlockageProb * 100)}% (${bayes.riskLevel} risk).`,
  );

  // 3. Classify Priority (Module IX — ID3 Decision Tree)
  const classifiedIncidents: Incident[] = incidents.map((inc) => {
    if (inc.status === 'resolved') return inc;
    const pred = classifyWithTree(
      tree,
      {
        incidentType: inc.type,
        casualtyRisk: inc.casualtyRisk,
        weatherSeverity: inc.weatherSeverity,
        infrastructureImpact: inc.infrastructureImpact,
        responseDelay: inc.responseDelay,
      },
      trainingData,
    );
    return { ...inc, priority: pred.label };
  });
  const p1Count = classifiedIncidents.filter((i) => i.status !== 'resolved' && i.priority === 'P1').length;
  mkLog(
    'Classify',
    'Module IX',
    `ID3 Decision Tree prioritized ${p1Count} critical (P1) incident${p1Count === 1 ? '' : 's'} using entropy-based splits.`,
  );

  // 4. Route Options integrating Bayesian Risk penalties
  const routeOptions: RouteCostOptions = {
    blockedEdgeIds,
    floodRisk: bayes.posteriors.FloodRisk,
    fireRisk: bayes.posteriors.FireSpreadRisk,
    peakTraffic: env.peakTraffic,
  };

  // 5. Resource Allocation (Module IV — CSP Backtracking + Forward Checking)
  // Reset non-disabled units' temporary assignments before global re-optimization
  const resetUnits: EmergencyUnit[] = units.map((u) => {
    if (u.status === 'disabled') return { ...u, assignedIncidentId: null, route: [], routeEdges: [] };
    if (u.status === 'operating') return u; // Keep unit actively working on scene if already arrived
    return { ...u };
  });

  // Only solve CSP for incidents not already actively operating on scene
  const operatingIds = new Set(
    classifiedIncidents
      .filter((i) => i.status === 'in_progress' && i.assignedUnitId)
      .map((i) => i.id),
  );
  const busyUnitIds = new Set(
    resetUnits.filter((u) => u.status === 'operating' && u.assignedIncidentId).map((u) => u.id),
  );

  const incidentsToAssign = classifiedIncidents.filter(
    (i) => i.status !== 'resolved' && !operatingIds.has(i.id),
  );
  const unitsForCsp = resetUnits.filter((u) => u.status !== 'disabled' && !busyUnitIds.has(u.id));

  const csp = solveResourceAllocationCsp(incidentsToAssign, unitsForCsp, routeOptions);
  mkLog(
    isReplan ? 'Replan' : 'Allocate',
    'Module IV',
    isReplan
      ? `${replanReason ?? 'Disruption detected'}. CSP reassigned ${csp.assignments.length} unit${csp.assignments.length === 1 ? '' : 's'} (${csp.backtracks} backtrack${csp.backtracks === 1 ? '' : 's'}).`
      : `CSP assigned ${csp.assignments.length}/${incidentsToAssign.length} incidents in ${csp.nodesVisited} search nodes (${csp.backtracks} backtrack${csp.backtracks === 1 ? '' : 's'}).`,
  );

  // Apply assignments & A* routes
  const assignmentByInc = new Map(csp.assignments.map((a) => [a.incidentId, a]));
  const assignmentByUnit = new Map(csp.assignments.map((a) => [a.unitId, a]));

  const updatedUnits: EmergencyUnit[] = resetUnits.map((u) => {
    if (u.status === 'disabled' || u.status === 'operating') return u;
    const assign = assignmentByUnit.get(u.id);
    if (!assign) {
      return {
        ...u,
        status: 'standby',
        assignedIncidentId: null,
        route: [],
        routeEdges: [],
        routeSegmentIndex: 0,
        segmentProgress: 0,
        routeCost: 0,
        etaMinutes: 0,
      };
    }
    const startNode = NODE_BY_ID[assign.path[0]];
    return {
      ...u,
      status: assign.path.length <= 1 ? 'operating' : 'en_route',
      assignedIncidentId: assign.incidentId,
      route: assign.path,
      routeEdges: assign.edgeIds,
      routeSegmentIndex: 0,
      segmentProgress: 0,
      routeCost: assign.pathCost,
      etaMinutes: assign.etaMinutes,
      currentNodeId: assign.path[0] ?? u.currentNodeId,
      x: startNode ? startNode.x : u.x,
      y: startNode ? startNode.y : u.y,
    };
  });

  const updatedIncidents: Incident[] = classifiedIncidents.map((inc) => {
    if (inc.status === 'resolved' || operatingIds.has(inc.id)) return inc;
    const assign = assignmentByInc.get(inc.id);
    if (!assign) return { ...inc, assignedUnitId: null, status: 'detected' };
    const unitAtScene = assign.path.length <= 1;
    return {
      ...inc,
      assignedUnitId: assign.unitId,
      status: unitAtScene ? 'in_progress' : 'assigned',
    };
  });

  if (csp.assignments.length > 0) {
    mkLog(
      'Route',
      'Modules II & III',
      `A* Search locked optimal routes (avg ETA ${(csp.totalEtaMinutes / csp.assignments.length).toFixed(1)} min) avoiding ${blockedEdgeIds.length} closure${blockedEdgeIds.length === 1 ? '' : 's'}.`,
    );
  }

  // 6. Logical Inference (Module V — Forward Chaining)
  const observed = extractObservedFacts(updatedIncidents, updatedUnits, blockedEdgeIds, env);
  const fc = runForwardChaining(observed);
  mkLog(
    'Infer',
    'Module V',
    `Forward chaining derived ${fc.inferred.length} new logical fact${fc.inferred.length === 1 ? '' : 's'} from ${observed.length} observations.`,
  );

  // 7. Hierarchical Mission Planning (Module VII — HTN / STRIPS)
  const plans: Record<string, MissionPlan> = {};
  for (const inc of updatedIncidents) {
    if (inc.status === 'resolved') continue;
    const u = updatedUnits.find((unit) => unit.id === inc.assignedUnitId) ?? null;
    plans[inc.id] = generateMissionPlan(inc, u, blockedEdgeIds, routeOptions, isReplan);
  }
  mkLog(
    'Plan',
    'Module VII',
    `Generated ${Object.keys(plans).length} hierarchical STRIPS mission plan${Object.keys(plans).length === 1 ? '' : 's'} with hospital/shelter transfer.`,
  );

  return {
    bayes,
    csp,
    updatedIncidents,
    updatedUnits,
    plans,
    inferredCount: fc.inferred.length,
    logEntries,
  };
}
