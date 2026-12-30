import { CITY_EDGES, CITY_NODES, NODE_BY_ID } from '../data/cityGraph';
import type {
  BayesInferenceResult,
  EmergencyUnit,
  EnvironmentConditions,
  Incident,
  InferenceTraceItem,
  KnowledgeFrame,
  LogicFact,
  LogicRule,
  ProofNode,
} from '../types/aegis';

// Module V: First-Order Horn-clause rules for emergency reasoning
export const LOGIC_RULES: LogicRule[] = [
  {
    id: 'R1',
    name: 'Riverine Flood Surge',
    premises: [
      { predicate: 'IncidentType', args: ['?x', 'flood'] },
      { predicate: 'NearRiver', args: ['?x'] },
      { predicate: 'Weather', args: ['heavy_rain'] },
    ],
    conclusion: { predicate: 'SurgeHazard', args: ['?x'] },
    explanation: 'A flood near the river during heavy rainfall escalates into a surge hazard.',
  },
  {
    id: 'R2',
    name: 'Wind-Driven Fire Spread',
    premises: [
      { predicate: 'IncidentType', args: ['?x', 'fire'] },
      { predicate: 'HighDensity', args: ['?x'] },
      { predicate: 'Weather', args: ['high_wind'] },
    ],
    conclusion: { predicate: 'SpreadRisk', args: ['?x'] },
    explanation: 'Urban fires in dense districts spread rapidly under high wind gusts.',
  },
  {
    id: 'R3',
    name: 'Confirmed Active Fire',
    premises: [
      { predicate: 'SmokeDetected', args: ['?x'] },
      { predicate: 'HeatSpike', args: ['?x'] },
    ],
    conclusion: { predicate: 'ActiveFire', args: ['?x'] },
    explanation: 'Corroborating smoke and thermal sensors confirm an active structural fire.',
  },
  {
    id: 'R4',
    name: 'Critical Priority Escalation',
    premises: [
      { predicate: 'TrappedVictims', args: ['?x'] },
      { predicate: 'HighSeverity', args: ['?x'] },
    ],
    conclusion: { predicate: 'PriorityDispatch', args: ['?x', 'P1'] },
    explanation: 'Incidents with trapped victims and high severity trigger mandatory P1 dispatch.',
  },
  {
    id: 'R5',
    name: 'Evacuation Advisory',
    premises: [
      { predicate: 'SurgeHazard', args: ['?x'] },
      { predicate: 'VulnerablePop', args: ['?x'] },
    ],
    conclusion: { predicate: 'EvacuateZone', args: ['?x'] },
    explanation: 'Surge hazards impacting vulnerable population areas require immediate evacuation.',
  },
  {
    id: 'R6',
    name: 'Fire Evacuation Advisory',
    premises: [
      { predicate: 'SpreadRisk', args: ['?x'] },
      { predicate: 'ActiveFire', args: ['?x'] },
    ],
    conclusion: { predicate: 'EvacuateZone', args: ['?x'] },
    explanation: 'Confirmed active fires with high spread risk require perimeter evacuation.',
  },
  {
    id: 'R7',
    name: 'Seismic Structural Check',
    premises: [
      { predicate: 'IncidentType', args: ['?x', 'earthquake'] },
      { predicate: 'Weather', args: ['seismic_wave'] },
    ],
    conclusion: { predicate: 'CollapseRisk', args: ['?x'] },
    explanation: 'Structural incidents coinciding with seismic waves require collapse inspection.',
  },
  {
    id: 'R8',
    name: 'Dynamic Route Replan Trigger',
    premises: [
      { predicate: 'RoadBlocked', args: ['?r'] },
      { predicate: 'RouteUses', args: ['?u', '?r'] },
    ],
    conclusion: { predicate: 'TriggerReplan', args: ['?u'] },
    explanation: 'Any active rescue unit whose planned path crosses a blocked edge must reroute.',
  },
  {
    id: 'R9',
    name: 'Mutual Aid Request',
    premises: [
      { predicate: 'PriorityDispatch', args: ['?x', 'P1'] },
      { predicate: 'EvacuateZone', args: ['?x'] },
    ],
    conclusion: { predicate: 'ShelterAlert', args: ['?x'] },
    explanation: 'P1 evacuation events automatically alert the nearest municipal shelter.',
  },
];

export function formatFact(predicate: string, args: string[]): string {
  return `${predicate}(${args.join(', ')})`;
}

function isVariable(term: string): boolean {
  return term.startsWith('?');
}

function unifyTerms(
  pattern: { predicate: string; args: string[] },
  fact: { predicate: string; args: string[] },
  bindings: Record<string, string>,
): Record<string, string> | null {
  if (pattern.predicate !== fact.predicate || pattern.args.length !== fact.args.length) return null;
  const next = { ...bindings };
  for (let i = 0; i < pattern.args.length; i++) {
    const p = pattern.args[i];
    const f = fact.args[i];
    if (isVariable(p)) {
      if (next[p] !== undefined && next[p] !== f) return null;
      next[p] = f;
    } else if (p !== f) {
      return null;
    }
  }
  return next;
}

function applyBindings(
  atom: { predicate: string; args: string[] },
  bindings: Record<string, string>,
): { predicate: string; args: string[] } {
  return {
    predicate: atom.predicate,
    args: atom.args.map((a) => (isVariable(a) && bindings[a] !== undefined ? bindings[a] : a)),
  };
}

export function extractObservedFacts(
  incidents: Incident[],
  units: EmergencyUnit[],
  blockedEdgeIds: string[],
  env: EnvironmentConditions,
): LogicFact[] {
  const facts: LogicFact[] = [];
  const push = (predicate: string, args: string[]) => {
    facts.push({ predicate, args, source: 'observed', label: formatFact(predicate, args) });
  };

  if (env.heavyRain) push('Weather', ['heavy_rain']);
  if (env.highWind) push('Weather', ['high_wind']);
  if (env.seismicActivity) push('Weather', ['seismic_wave']);
  if (env.peakTraffic) push('Traffic', ['peak']);

  for (const edgeId of blockedEdgeIds) {
    push('RoadBlocked', [edgeId]);
  }

  for (const u of units) {
    if (u.status === 'disabled') push('UnitUnavailable', [u.id]);
    for (const edgeId of u.routeEdges) {
      push('RouteUses', [u.id, edgeId]);
    }
  }

  for (const inc of incidents) {
    if (inc.status === 'resolved') continue;
    const node = NODE_BY_ID[inc.nodeId];
    push('IncidentType', [inc.id, inc.type]);
    if (inc.nearRiver) push('NearRiver', [inc.id]);
    if (inc.trappedVictims) push('TrappedVictims', [inc.id]);
    if (inc.severity >= 7) push('HighSeverity', [inc.id]);
    if (inc.smokeDetected) push('SmokeDetected', [inc.id]);
    if (inc.heatSpike) push('HeatSpike', [inc.id]);
    if (node?.density === 'high') push('HighDensity', [inc.id]);
    if (node?.vulnerablePop) push('VulnerablePop', [inc.id]);
  }

  return facts;
}

export function runForwardChaining(observedFacts: LogicFact[]): {
  facts: LogicFact[];
  inferred: LogicFact[];
  trace: InferenceTraceItem[];
} {
  const kb: LogicFact[] = [...observedFacts];
  const seen = new Set(kb.map((f) => f.label));
  const inferred: LogicFact[] = [];
  const trace: InferenceTraceItem[] = [];

  function findAllBindings(
    premises: Array<{ predicate: string; args: string[] }>,
    idx: number,
    currentBindings: Record<string, string>,
    matchedLabels: string[],
  ): Array<{ bindings: Record<string, string>; matchedLabels: string[] }> {
    if (idx === premises.length) {
      return [{ bindings: currentBindings, matchedLabels }];
    }
    const results: Array<{ bindings: Record<string, string>; matchedLabels: string[] }> = [];
    for (const fact of kb) {
      const next = unifyTerms(premises[idx], fact, currentBindings);
      if (next) {
        results.push(
          ...findAllBindings(premises, idx + 1, next, [...matchedLabels, fact.label]),
        );
      }
    }
    return results;
  }

  let changed = true;
  let guard = 0;
  while (changed && guard < 12) {
    changed = false;
    guard++;
    for (const rule of LOGIC_RULES) {
      const matches = findAllBindings(rule.premises, 0, {}, []);
      for (const m of matches) {
        const conc = applyBindings(rule.conclusion, m.bindings);
        const label = formatFact(conc.predicate, conc.args);
        if (!seen.has(label)) {
          seen.add(label);
          const derived: LogicFact = {
            predicate: conc.predicate,
            args: conc.args,
            source: 'inferred',
            ruleId: rule.id,
            label,
          };
          kb.push(derived);
          inferred.push(derived);
          trace.push({
            step: trace.length + 1,
            ruleId: rule.id,
            ruleName: rule.name,
            bindings: m.bindings,
            matchedFacts: m.matchedLabels,
            derivedFact: label,
          });
          changed = true;
        }
      }
    }
  }

  return { facts: kb, inferred, trace };
}

export function runBackwardChaining(
  goalPredicate: string,
  goalArgs: string[],
  observedFacts: LogicFact[],
  depth = 0,
  visited = new Set<string>(),
): ProofNode {
  const goalLabel = formatFact(goalPredicate, goalArgs);
  if (depth > 4 || visited.has(goalLabel)) {
    return { goal: goalLabel, proven: false, via: 'failed', children: [] };
  }

  // Direct fact match
  const direct = observedFacts.find(
    (f) => f.predicate === goalPredicate && f.args.length === goalArgs.length && f.args.every((a, i) => a === goalArgs[i]),
  );
  if (direct) {
    return { goal: goalLabel, proven: true, via: 'fact', children: [] };
  }

  const nextVisited = new Set(visited);
  nextVisited.add(goalLabel);

  // Try matching rules whose conclusion unifies with goal
  for (const rule of LOGIC_RULES) {
    const bindings = unifyTerms(rule.conclusion, { predicate: goalPredicate, args: goalArgs }, {});
    if (!bindings) continue;

    // Collect possible substitutions for any remaining free variables in premises
    const groundPremises = (
      idx: number,
      curBindings: Record<string, string>,
      accChildren: ProofNode[],
    ): ProofNode[] | null => {
      if (idx === rule.premises.length) return accChildren;
      const prem = applyBindings(rule.premises[idx], curBindings);
      const hasFreeVar = prem.args.some(isVariable);
      if (hasFreeVar) {
        // Bind against observed facts
        for (const f of observedFacts) {
          const unified = unifyTerms(prem, f, curBindings);
          if (!unified) continue;
          const child = runBackwardChaining(f.predicate, f.args, observedFacts, depth + 1, nextVisited);
          if (child.proven) {
            const rest = groundPremises(idx + 1, unified, [...accChildren, child]);
            if (rest) return rest;
          }
        }
        return null;
      }
      const child = runBackwardChaining(prem.predicate, prem.args, observedFacts, depth + 1, nextVisited);
      if (!child.proven) return null;
      return groundPremises(idx + 1, curBindings, [...accChildren, child]);
    };

    const provenChildren = groundPremises(0, bindings, []);
    if (provenChildren) {
      return {
        goal: goalLabel,
        proven: true,
        via: 'rule',
        ruleId: rule.id,
        ruleName: rule.name,
        bindings,
        children: provenChildren,
      };
    }
  }

  return { goal: goalLabel, proven: false, via: 'failed', children: [] };
}

// Module VI: Structured Knowledge Representation — Ontology & Minsky Frames
export const ONTOLOGY_TREE = {
  label: 'EmergencyEntity',
  children: [
    {
      label: 'Incident',
      children: [
        { label: 'Flood', note: 'requires: RescueBoat | SAR' },
        { label: 'Fire', note: 'requires: FireTruck | SAR' },
        { label: 'Earthquake', note: 'requires: SAR | Ambulance' },
        { label: 'RoadAccident', note: 'requires: Ambulance | FireTruck' },
      ],
    },
    {
      label: 'ResponseVehicle',
      children: [
        { label: 'FireTruck', note: 'equipment: pump, ladder' },
        { label: 'Ambulance', note: 'equipment: trauma kit, stretcher' },
        { label: 'RescueBoat', note: 'equipment: sonar, lifejackets' },
        { label: 'SearchRescueUnit', note: 'equipment: thermal cam, cutters' },
      ],
    },
    {
      label: 'CityLocation',
      children: [
        { label: 'Hospital', note: 'role: medical destination' },
        { label: 'Depot', note: 'role: unit origin base' },
        { label: 'Shelter', note: 'role: evacuation staging' },
        { label: 'Bridge', note: 'critical river crossing' },
      ],
    },
  ],
};

export function buildKnowledgeFrames(
  incidents: Incident[],
  units: EmergencyUnit[],
  bayes: BayesInferenceResult,
): KnowledgeFrame[] {
  const frames: KnowledgeFrame[] = [];

  for (const inc of incidents) {
    const node = NODE_BY_ID[inc.nodeId];
    const parentClass =
      inc.type === 'flood'
        ? 'Flood (is-a Incident)'
        : inc.type === 'fire'
          ? 'Fire (is-a Incident)'
          : inc.type === 'earthquake'
            ? 'Earthquake (is-a Incident)'
            : 'RoadAccident (is-a Incident)';
    frames.push({
      id: inc.id,
      label: `${inc.id} · ${inc.title}`,
      category: 'Incident',
      parentClass,
      slots: [
        { name: 'located-at', value: node?.name ?? inc.nodeId, type: 'CityLocation' },
        { name: 'district', value: node?.district ?? 'Unknown', type: 'string', inheritedFrom: 'CityLocation' },
        { name: 'severity', value: `${inc.severity} / 10`, type: 'integer' },
        { name: 'priority', value: inc.priority, type: 'PriorityLevel' },
        { name: 'affected-people', value: String(inc.affectedPeople), type: 'integer' },
        { name: 'assigned-to', value: inc.assignedUnitId ?? 'Unassigned', type: 'ResponseVehicle' },
        {
          name: 'contextual-risk',
          value: `${Math.round((inc.type === 'flood' ? bayes.posteriors.FloodRisk : inc.type === 'fire' ? bayes.posteriors.FireSpreadRisk : bayes.posteriors.RoadBlockageProb) * 100)}%`,
          type: 'Probability',
          inheritedFrom: 'BayesianNetwork',
        },
        { name: 'status', value: inc.status, type: 'IncidentStatus' },
      ],
    });
  }

  for (const u of units) {
    const cur = NODE_BY_ID[u.currentNodeId];
    frames.push({
      id: u.id,
      label: `${u.callsign} (${u.id})`,
      category: 'Vehicle',
      parentClass: `${u.type} (is-a ResponseVehicle)`,
      slots: [
        { name: 'current-node', value: cur?.name ?? u.currentNodeId, type: 'CityLocation' },
        { name: 'speed', value: `${u.speedKmh} km/h`, type: 'number', inheritedFrom: 'ResponseVehicle' },
        { name: 'capacity', value: `${u.capacity} persons`, type: 'integer' },
        { name: 'fuel-level', value: `${Math.round(u.fuelPct)}%`, type: 'percent' },
        { name: 'status', value: u.status, type: 'UnitStatus' },
        { name: 'mission', value: u.assignedIncidentId ?? 'Standby', type: 'Incident' },
      ],
    });
  }

  for (const n of CITY_NODES.filter((node) => node.kind === 'hospital' || node.kind === 'shelter' || node.kind === 'bridge').slice(0, 8)) {
    const edges = CITY_EDGES.filter((e) => e.from === n.id || e.to === n.id).length;
    frames.push({
      id: n.id,
      label: n.name,
      category: 'Location',
      parentClass: `${n.kind} (is-a CityLocation)`,
      slots: [
        { name: 'district', value: n.district, type: 'string' },
        { name: 'elevation', value: `${n.elevation} m`, type: 'number' },
        { name: 'density', value: n.density, type: 'enum' },
        { name: 'vulnerable-pop', value: n.vulnerablePop ? 'Yes' : 'No', type: 'boolean' },
        { name: 'connected-roads', value: `${edges} segments`, type: 'integer' },
      ],
    });
  }

  return frames;
}
