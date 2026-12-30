import type { BayesEvidence, BayesInferenceResult, BayesNodeDef, BayesNodeId } from '../types/aegis';

export const BAYES_NODES: BayesNodeDef[] = [
  // Layer 0 — Observable Weather / Environmental Evidence
  {
    id: 'HeavyRain',
    label: 'Heavy Rainfall',
    shortLabel: 'Heavy Rain',
    layer: 0,
    x: 130,
    y: 78,
    parents: [],
    description: 'Sustained rainfall exceeding 40 mm/hr detected by city weather stations.',
    cpt: { '': 0.30 },
  },
  {
    id: 'HighWind',
    label: 'High Wind Gusts',
    shortLabel: 'High Wind',
    layer: 0,
    x: 345,
    y: 78,
    parents: [],
    description: 'Surface winds above 55 km/h increasing ember transport and debris risk.',
    cpt: { '': 0.25 },
  },
  {
    id: 'SeismicActivity',
    label: 'Seismic Activity',
    shortLabel: 'Seismic Wave',
    layer: 0,
    x: 565,
    y: 78,
    parents: [],
    description: 'Ground acceleration tremor detected by regional seismograph array.',
    cpt: { '': 0.12 },
  },
  {
    id: 'PeakTraffic',
    label: 'Peak Traffic Load',
    shortLabel: 'Peak Traffic',
    layer: 0,
    x: 780,
    y: 78,
    parents: [],
    description: 'Rush-hour congestion raising baseline corridor travel delay.',
    cpt: { '': 0.50 },
  },

  // Layer 1 — Intermediate Infrastructure Failure States
  {
    id: 'DrainageOverflow',
    label: 'Drainage Overflow',
    shortLabel: 'Drain Overflow',
    layer: 1,
    x: 205,
    y: 222,
    parents: ['HeavyRain'],
    description: 'Stormwater culverts exceed discharge capacity near river embankments.',
    cpt: { T: 0.78, F: 0.08 },
  },
  {
    id: 'StructuralDamage',
    label: 'Structural Damage',
    shortLabel: 'Struct. Damage',
    layer: 1,
    x: 455,
    y: 222,
    parents: ['SeismicActivity', 'HighWind'],
    description: 'Compromised masonry, scaffolding, or bridge approach integrity.',
    cpt: {
      TT: 0.90,
      TF: 0.72,
      FT: 0.24,
      FF: 0.03,
    },
  },
  {
    id: 'PowerOutage',
    label: 'Grid Power Outage',
    shortLabel: 'Power Outage',
    layer: 1,
    x: 705,
    y: 222,
    parents: ['HighWind', 'SeismicActivity'],
    description: 'Substation trips affecting traffic signals, pumps, and lighting.',
    cpt: {
      TT: 0.84,
      TF: 0.58,
      FT: 0.34,
      FF: 0.05,
    },
  },

  // Layer 2 — Actionable Emergency Risk Targets
  {
    id: 'FloodRisk',
    label: 'Urban Flood Risk',
    shortLabel: 'Flood Risk',
    layer: 2,
    x: 205,
    y: 368,
    parents: ['DrainageOverflow', 'HeavyRain'],
    description: 'Probability of surface flooding along low-lying riverfront corridors.',
    cpt: {
      TT: 0.93,
      TF: 0.62,
      FT: 0.38,
      FF: 0.04,
    },
  },
  {
    id: 'FireSpreadRisk',
    label: 'Fire Spread Risk',
    shortLabel: 'Fire Spread',
    layer: 2,
    x: 455,
    y: 368,
    parents: ['HighWind', 'PowerOutage'],
    description: 'Probability that an ignition escalates rapidly to adjacent structures.',
    cpt: {
      TT: 0.86,
      TF: 0.64,
      FT: 0.30,
      FF: 0.07,
    },
  },
  {
    id: 'RoadBlockageProb',
    label: 'Road Blockage Prob.',
    shortLabel: 'Road Blockage',
    layer: 2,
    x: 705,
    y: 368,
    parents: ['DrainageOverflow', 'StructuralDamage', 'PeakTraffic'],
    description: 'Probability that one or more arterial segments become impassable.',
    cpt: {
      TTT: 0.96,
      TTF: 0.88,
      TFT: 0.72,
      TFF: 0.48,
      FTT: 0.89,
      FTF: 0.74,
      FFT: 0.28,
      FFF: 0.05,
    },
  },
];

// Topological order guaranteed: layer 0 → layer 1 → layer 2
const TOPO_ORDER: BayesNodeId[] = BAYES_NODES.map((n) => n.id);
const NODE_DEF_MAP: Record<BayesNodeId, BayesNodeDef> = Object.fromEntries(
  BAYES_NODES.map((n) => [n.id, n]),
) as Record<BayesNodeId, BayesNodeDef>;

function getConditionalProb(nodeId: BayesNodeId, value: boolean, assignment: Record<BayesNodeId, boolean>): number {
  const def = NODE_DEF_MAP[nodeId];
  const key = def.parents.map((p) => (assignment[p] ? 'T' : 'F')).join('');
  const pTrue = def.cpt[key] ?? 0.5;
  return value ? pTrue : 1 - pTrue;
}

// Exact joint probability enumeration over all 2^10 = 1024 assignments (instant & exact!)
export function inferBayesianNetwork(evidence: BayesEvidence): BayesInferenceResult {
  const priors = computeAllMarginals({});
  const posteriors = computeAllMarginals(evidence);
  const evidenceCount = Object.values(evidence).filter((v) => v !== undefined).length;

  const overallRiskScore = Math.round(
    (posteriors.FloodRisk * 0.36 +
      posteriors.FireSpreadRisk * 0.30 +
      posteriors.RoadBlockageProb * 0.34) *
      100,
  );

  const riskLevel =
    overallRiskScore >= 70
      ? 'Critical'
      : overallRiskScore >= 48
        ? 'High'
        : overallRiskScore >= 25
          ? 'Moderate'
          : 'Low';

  return {
    posteriors,
    priors,
    evidenceCount,
    overallRiskScore,
    riskLevel,
  };
}

function computeAllMarginals(evidence: BayesEvidence): Record<BayesNodeId, number> {
  const numNodes = TOPO_ORDER.length;
  const totalStates = 1 << numNodes;
  const trueMass: Record<string, number> = {};
  for (const id of TOPO_ORDER) trueMass[id] = 0;
  let totalMass = 0;

  const assignment = {} as Record<BayesNodeId, boolean>;

  for (let mask = 0; mask < totalStates; mask++) {
    let consistent = true;
    for (let i = 0; i < numNodes; i++) {
      const id = TOPO_ORDER[i];
      const val = ((mask >> i) & 1) === 1;
      if (evidence[id] !== undefined && evidence[id] !== val) {
        consistent = false;
        break;
      }
      assignment[id] = val;
    }
    if (!consistent) continue;

    let joint = 1;
    for (let i = 0; i < numNodes; i++) {
      const id = TOPO_ORDER[i];
      joint *= getConditionalProb(id, assignment[id], assignment);
    }

    totalMass += joint;
    for (let i = 0; i < numNodes; i++) {
      const id = TOPO_ORDER[i];
      if (assignment[id]) trueMass[id] += joint;
    }
  }

  const marginals = {} as Record<BayesNodeId, number>;
  for (const id of TOPO_ORDER) {
    if (evidence[id] !== undefined) {
      marginals[id] = evidence[id] ? 1 : 0;
    } else {
      marginals[id] = totalMass > 0 ? Number((trueMass[id] / totalMass).toFixed(4)) : 0;
    }
  }
  return marginals;
}
