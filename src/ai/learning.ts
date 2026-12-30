import type {
  ConfusionMetrics,
  DecisionTreeNode,
  KnnNeighbor,
  PriorityLevel,
  TrainingRecord,
  TreeFeature,
} from '../types/aegis';

export const TREE_FEATURES: TreeFeature[] = [
  'casualtyRisk',
  'infrastructureImpact',
  'weatherSeverity',
  'incidentType',
  'responseDelay',
];

export const FEATURE_LABELS: Record<TreeFeature, string> = {
  incidentType: 'Incident Type',
  casualtyRisk: 'Casualty Risk',
  weatherSeverity: 'Weather Severity',
  infrastructureImpact: 'Infrastructure Impact',
  responseDelay: 'Response Delay',
};

export const INITIAL_TRAINING_DATA: TrainingRecord[] = [
  // P1 Critical patterns (16 records)
  { id: 'H-01', incidentType: 'fire', casualtyRisk: 'high', weatherSeverity: 'high', infrastructureImpact: 'high', responseDelay: 'long', label: 'P1' },
  { id: 'H-02', incidentType: 'fire', casualtyRisk: 'high', weatherSeverity: 'moderate', infrastructureImpact: 'high', responseDelay: 'short', label: 'P1' },
  { id: 'H-03', incidentType: 'flood', casualtyRisk: 'high', weatherSeverity: 'high', infrastructureImpact: 'high', responseDelay: 'moderate', label: 'P1' },
  { id: 'H-04', incidentType: 'earthquake', casualtyRisk: 'high', weatherSeverity: 'low', infrastructureImpact: 'high', responseDelay: 'moderate', label: 'P1' },
  { id: 'H-05', incidentType: 'earthquake', casualtyRisk: 'high', weatherSeverity: 'moderate', infrastructureImpact: 'high', responseDelay: 'long', label: 'P1' },
  { id: 'H-06', incidentType: 'flood', casualtyRisk: 'high', weatherSeverity: 'high', infrastructureImpact: 'moderate', responseDelay: 'long', label: 'P1' },
  { id: 'H-07', incidentType: 'fire', casualtyRisk: 'high', weatherSeverity: 'high', infrastructureImpact: 'moderate', responseDelay: 'short', label: 'P1' },
  { id: 'H-08', incidentType: 'accident', casualtyRisk: 'high', weatherSeverity: 'moderate', infrastructureImpact: 'high', responseDelay: 'short', label: 'P1' },
  { id: 'H-09', incidentType: 'earthquake', casualtyRisk: 'moderate', weatherSeverity: 'high', infrastructureImpact: 'high', responseDelay: 'long', label: 'P1' },
  { id: 'H-10', incidentType: 'flood', casualtyRisk: 'high', weatherSeverity: 'moderate', infrastructureImpact: 'high', responseDelay: 'short', label: 'P1' },
  { id: 'H-11', incidentType: 'fire', casualtyRisk: 'high', weatherSeverity: 'low', infrastructureImpact: 'high', responseDelay: 'moderate', label: 'P1' },
  { id: 'H-12', incidentType: 'earthquake', casualtyRisk: 'high', weatherSeverity: 'high', infrastructureImpact: 'high', responseDelay: 'short', label: 'P1' },
  { id: 'H-13', incidentType: 'accident', casualtyRisk: 'high', weatherSeverity: 'high', infrastructureImpact: 'moderate', responseDelay: 'long', label: 'P1' },
  { id: 'H-14', incidentType: 'flood', casualtyRisk: 'moderate', weatherSeverity: 'high', infrastructureImpact: 'high', responseDelay: 'long', label: 'P1' },
  { id: 'H-15', incidentType: 'fire', casualtyRisk: 'moderate', weatherSeverity: 'high', infrastructureImpact: 'high', responseDelay: 'long', label: 'P1' },
  { id: 'H-16', incidentType: 'earthquake', casualtyRisk: 'high', weatherSeverity: 'low', infrastructureImpact: 'moderate', responseDelay: 'long', label: 'P1' },

  // P2 High patterns (16 records)
  { id: 'H-17', incidentType: 'accident', casualtyRisk: 'moderate', weatherSeverity: 'moderate', infrastructureImpact: 'moderate', responseDelay: 'short', label: 'P2' },
  { id: 'H-18', incidentType: 'fire', casualtyRisk: 'moderate', weatherSeverity: 'low', infrastructureImpact: 'moderate', responseDelay: 'short', label: 'P2' },
  { id: 'H-19', incidentType: 'flood', casualtyRisk: 'moderate', weatherSeverity: 'moderate', infrastructureImpact: 'high', responseDelay: 'short', label: 'P2' },
  { id: 'H-20', incidentType: 'earthquake', casualtyRisk: 'moderate', weatherSeverity: 'low', infrastructureImpact: 'high', responseDelay: 'moderate', label: 'P2' },
  { id: 'H-21', incidentType: 'fire', casualtyRisk: 'low', weatherSeverity: 'high', infrastructureImpact: 'moderate', responseDelay: 'short', label: 'P2' },
  { id: 'H-22', incidentType: 'accident', casualtyRisk: 'moderate', weatherSeverity: 'high', infrastructureImpact: 'moderate', responseDelay: 'moderate', label: 'P2' },
  { id: 'H-23', incidentType: 'flood', casualtyRisk: 'low', weatherSeverity: 'high', infrastructureImpact: 'high', responseDelay: 'moderate', label: 'P2' },
  { id: 'H-24', incidentType: 'earthquake', casualtyRisk: 'moderate', weatherSeverity: 'low', infrastructureImpact: 'moderate', responseDelay: 'short', label: 'P2' },
  { id: 'H-25', incidentType: 'fire', casualtyRisk: 'moderate', weatherSeverity: 'moderate', infrastructureImpact: 'low', responseDelay: 'moderate', label: 'P2' },
  { id: 'H-26', incidentType: 'accident', casualtyRisk: 'high', weatherSeverity: 'low', infrastructureImpact: 'low', responseDelay: 'short', label: 'P2' },
  { id: 'H-27', incidentType: 'flood', casualtyRisk: 'moderate', weatherSeverity: 'moderate', infrastructureImpact: 'moderate', responseDelay: 'moderate', label: 'P2' },
  { id: 'H-28', incidentType: 'earthquake', casualtyRisk: 'low', weatherSeverity: 'moderate', infrastructureImpact: 'high', responseDelay: 'short', label: 'P2' },
  { id: 'H-29', incidentType: 'fire', casualtyRisk: 'moderate', weatherSeverity: 'high', infrastructureImpact: 'low', responseDelay: 'short', label: 'P2' },
  { id: 'H-30', incidentType: 'accident', casualtyRisk: 'moderate', weatherSeverity: 'low', infrastructureImpact: 'high', responseDelay: 'moderate', label: 'P2' },
  { id: 'H-31', incidentType: 'flood', casualtyRisk: 'low', weatherSeverity: 'high', infrastructureImpact: 'moderate', responseDelay: 'short', label: 'P2' },
  { id: 'H-32', incidentType: 'fire', casualtyRisk: 'high', weatherSeverity: 'low', infrastructureImpact: 'low', responseDelay: 'short', label: 'P2' },

  // P3 Moderate patterns (16 records)
  { id: 'H-33', incidentType: 'accident', casualtyRisk: 'low', weatherSeverity: 'low', infrastructureImpact: 'low', responseDelay: 'short', label: 'P3' },
  { id: 'H-34', incidentType: 'accident', casualtyRisk: 'low', weatherSeverity: 'moderate', infrastructureImpact: 'low', responseDelay: 'short', label: 'P3' },
  { id: 'H-35', incidentType: 'flood', casualtyRisk: 'low', weatherSeverity: 'low', infrastructureImpact: 'low', responseDelay: 'short', label: 'P3' },
  { id: 'H-36', incidentType: 'flood', casualtyRisk: 'low', weatherSeverity: 'moderate', infrastructureImpact: 'low', responseDelay: 'short', label: 'P3' },
  { id: 'H-37', incidentType: 'fire', casualtyRisk: 'low', weatherSeverity: 'low', infrastructureImpact: 'low', responseDelay: 'short', label: 'P3' },
  { id: 'H-38', incidentType: 'earthquake', casualtyRisk: 'low', weatherSeverity: 'low', infrastructureImpact: 'low', responseDelay: 'short', label: 'P3' },
  { id: 'H-39', incidentType: 'accident', casualtyRisk: 'low', weatherSeverity: 'low', infrastructureImpact: 'moderate', responseDelay: 'short', label: 'P3' },
  { id: 'H-40', incidentType: 'flood', casualtyRisk: 'low', weatherSeverity: 'low', infrastructureImpact: 'moderate', responseDelay: 'moderate', label: 'P3' },
  { id: 'H-41', incidentType: 'earthquake', casualtyRisk: 'low', weatherSeverity: 'low', infrastructureImpact: 'low', responseDelay: 'moderate', label: 'P3' },
  { id: 'H-42', incidentType: 'accident', casualtyRisk: 'moderate', weatherSeverity: 'low', infrastructureImpact: 'low', responseDelay: 'short', label: 'P3' },
  { id: 'H-43', incidentType: 'fire', casualtyRisk: 'low', weatherSeverity: 'low', infrastructureImpact: 'moderate', responseDelay: 'short', label: 'P3' },
  { id: 'H-44', incidentType: 'accident', casualtyRisk: 'low', weatherSeverity: 'moderate', infrastructureImpact: 'moderate', responseDelay: 'short', label: 'P3' },
  { id: 'H-45', incidentType: 'flood', casualtyRisk: 'low', weatherSeverity: 'moderate', infrastructureImpact: 'low', responseDelay: 'moderate', label: 'P3' },
  { id: 'H-46', incidentType: 'accident', casualtyRisk: 'low', weatherSeverity: 'low', infrastructureImpact: 'low', responseDelay: 'moderate', label: 'P3' },
  { id: 'H-47', incidentType: 'earthquake', casualtyRisk: 'low', weatherSeverity: 'moderate', infrastructureImpact: 'low', responseDelay: 'short', label: 'P3' },
  { id: 'H-48', incidentType: 'fire', casualtyRisk: 'low', weatherSeverity: 'moderate', infrastructureImpact: 'low', responseDelay: 'short', label: 'P3' },
];

function getDistribution(records: TrainingRecord[]): Record<PriorityLevel, number> {
  const dist: Record<PriorityLevel, number> = { P1: 0, P2: 0, P3: 0 };
  for (const r of records) dist[r.label]++;
  return dist;
}

export function computeEntropy(records: TrainingRecord[]): number {
  if (records.length === 0) return 0;
  const dist = getDistribution(records);
  let entropy = 0;
  for (const count of Object.values(dist)) {
    if (count === 0) continue;
    const p = count / records.length;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(6));
}

export function computeInfoGain(records: TrainingRecord[], feature: TreeFeature): number {
  if (records.length === 0) return 0;
  const baseEntropy = computeEntropy(records);
  const groups = new Map<string, TrainingRecord[]>();
  for (const r of records) {
    const val = String(r[feature]);
    const list = groups.get(val) ?? [];
    list.push(r);
    groups.set(val, list);
  }
  let weighted = 0;
  for (const subset of groups.values()) {
    weighted += (subset.length / records.length) * computeEntropy(subset);
  }
  return Number((baseEntropy - weighted).toFixed(6));
}

function majorityLabel(dist: Record<PriorityLevel, number>): { label: PriorityLevel; confidence: number } {
  const total = dist.P1 + dist.P2 + dist.P3;
  const ordered: PriorityLevel[] = ['P1', 'P2', 'P3'];
  let best: PriorityLevel = 'P2';
  let bestCount = -1;
  for (const lvl of ordered) {
    if (dist[lvl] > bestCount) {
      bestCount = dist[lvl];
      best = lvl;
    }
  }
  return {
    label: best,
    confidence: total > 0 ? Number((bestCount / total).toFixed(3)) : 0,
  };
}

let nodeSeq = 0;

export function trainDecisionTree(
  records: TrainingRecord[],
  availableFeatures: TreeFeature[] = [...TREE_FEATURES],
  maxDepth = 3,
): DecisionTreeNode {
  nodeSeq = 0;
  return buildNode(records, availableFeatures, 0, maxDepth);
}

function buildNode(
  records: TrainingRecord[],
  availableFeatures: TreeFeature[],
  depth: number,
  maxDepth: number,
): DecisionTreeNode {
  const id = `DT-${++nodeSeq}`;
  const dist = getDistribution(records);
  const entropy = computeEntropy(records);
  const maj = majorityLabel(dist);

  // Stop if pure, max depth reached, too few samples, or no features left
  if (entropy === 0 || depth >= maxDepth || availableFeatures.length === 0 || records.length <= 2) {
    return {
      id,
      isLeaf: true,
      label: maj.label,
      confidence: maj.confidence,
      entropy,
      sampleCount: records.length,
      distribution: dist,
    };
  }

  let bestFeature: TreeFeature = availableFeatures[0];
  let bestGain = -1;
  for (const f of availableFeatures) {
    const gain = computeInfoGain(records, f);
    if (gain > bestGain) {
      bestGain = gain;
      bestFeature = f;
    }
  }

  if (bestGain <= 0.001) {
    return {
      id,
      isLeaf: true,
      label: maj.label,
      confidence: maj.confidence,
      entropy,
      sampleCount: records.length,
      distribution: dist,
    };
  }

  const groups: Record<string, TrainingRecord[]> = {};
  for (const r of records) {
    const key = String(r[bestFeature]);
    if (!groups[key]) groups[key] = [];
    groups[key].push(r);
  }

  const nextFeatures = availableFeatures.filter((f) => f !== bestFeature);
  const children: Record<string, DecisionTreeNode> = {};
  for (const [val, subset] of Object.entries(groups)) {
    children[val] = buildNode(subset, nextFeatures, depth + 1, maxDepth);
  }

  return {
    id,
    isLeaf: false,
    feature: bestFeature,
    label: maj.label,
    confidence: maj.confidence,
    entropy,
    infoGain: bestGain,
    sampleCount: records.length,
    distribution: dist,
    children,
  };
}

export interface ClassificationOutput {
  label: PriorityLevel;
  confidence: number;
  trace: Array<{ nodeId: string; question: string; answer: string; entropy: number }>;
  knnPrediction: PriorityLevel;
  neighbors: KnnNeighbor[];
}

export function classifyWithTree(
  tree: DecisionTreeNode,
  sample: Omit<TrainingRecord, 'id' | 'label'>,
  trainingData: TrainingRecord[] = INITIAL_TRAINING_DATA,
): ClassificationOutput {
  const trace: ClassificationOutput['trace'] = [];
  let cursor = tree;
  while (!cursor.isLeaf && cursor.feature && cursor.children) {
    const val = String(sample[cursor.feature]);
    trace.push({
      nodeId: cursor.id,
      question: FEATURE_LABELS[cursor.feature],
      answer: val,
      entropy: cursor.entropy,
    });
    const next = cursor.children[val];
    if (!next) break;
    cursor = next;
  }

  const neighbors = findNearestNeighbors(sample, trainingData, 5);
  const votes: Record<PriorityLevel, number> = { P1: 0, P2: 0, P3: 0 };
  for (const n of neighbors) votes[n.record.label]++;
  const knnPrediction = majorityLabel(votes).label;

  return {
    label: cursor.label ?? 'P2',
    confidence: cursor.confidence ?? 0.5,
    trace,
    knnPrediction,
    neighbors,
  };
}

function ordVal(val: string): number {
  if (val === 'low' || val === 'short') return 0;
  if (val === 'moderate') return 1;
  if (val === 'high' || val === 'long') return 2;
  return 0;
}

export function findNearestNeighbors(
  sample: Omit<TrainingRecord, 'id' | 'label'>,
  data: TrainingRecord[],
  k = 5,
): KnnNeighbor[] {
  const scored = data.map((record) => {
    const dCasualty = (ordVal(sample.casualtyRisk) - ordVal(record.casualtyRisk)) * 1.4;
    const dInfra = (ordVal(sample.infrastructureImpact) - ordVal(record.infrastructureImpact)) * 1.2;
    const dWeather = (ordVal(sample.weatherSeverity) - ordVal(record.weatherSeverity)) * 0.9;
    const dDelay = (ordVal(sample.responseDelay) - ordVal(record.responseDelay)) * 0.8;
    const dType = sample.incidentType === record.incidentType ? 0 : 0.9;
    const distance = Math.sqrt(
      dCasualty ** 2 + dInfra ** 2 + dWeather ** 2 + dDelay ** 2 + dType ** 2,
    );
    return { record, distance: Number(distance.toFixed(3)) };
  });
  scored.sort((a, b) => a.distance - b.distance);
  return scored.slice(0, k);
}

export function evaluateModel(records: TrainingRecord[]): ConfusionMetrics {
  // Deterministic stratified-like 75/25 split (every 4th record in test set)
  const train: TrainingRecord[] = [];
  const test: TrainingRecord[] = [];
  records.forEach((r, idx) => {
    if (idx % 4 === 3) test.push(r);
    else train.push(r);
  });

  const tree = trainDecisionTree(train, [...TREE_FEATURES], 3);
  const levels: PriorityLevel[] = ['P1', 'P2', 'P3'];
  const matrix: Record<PriorityLevel, Record<PriorityLevel, number>> = {
    P1: { P1: 0, P2: 0, P3: 0 },
    P2: { P1: 0, P2: 0, P3: 0 },
    P3: { P1: 0, P2: 0, P3: 0 },
  };

  let correct = 0;
  for (const row of test) {
    const pred = classifyWithTree(tree, row, train).label;
    matrix[row.label][pred]++;
    if (pred === row.label) correct++;
  }

  const perClass = {} as ConfusionMetrics['perClass'];
  for (const lvl of levels) {
    const tp = matrix[lvl][lvl];
    const predictedTotal = levels.reduce((s, a) => s + matrix[a][lvl], 0);
    const support = levels.reduce((s, p) => s + matrix[lvl][p], 0);
    const precision = predictedTotal > 0 ? tp / predictedTotal : 0;
    const recall = support > 0 ? tp / support : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    perClass[lvl] = {
      precision: Number(precision.toFixed(2)),
      recall: Number(recall.toFixed(2)),
      f1: Number(f1.toFixed(2)),
      support,
    };
  }

  return {
    accuracy: test.length > 0 ? Number((correct / test.length).toFixed(3)) : 0,
    matrix,
    perClass,
    trainSize: train.length,
    testSize: test.length,
  };
}
