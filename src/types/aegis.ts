export type IncidentType = 'flood' | 'fire' | 'earthquake' | 'accident';
export type PriorityLevel = 'P1' | 'P2' | 'P3';
export type UnitType = 'fire_truck' | 'ambulance' | 'rescue_boat' | 'sar_unit';
export type UnitStatus = 'standby' | 'en_route' | 'operating' | 'returning' | 'disabled';
export type IncidentStatus = 'detected' | 'assigned' | 'in_progress' | 'resolved';
export type NodeKind = 'intersection' | 'hospital' | 'depot' | 'shelter' | 'landmark' | 'bridge';
export type SearchAlgorithm = 'astar' | 'ucs' | 'greedy' | 'dls';
export type NavView =
  | 'command'
  | 'pathfinding'
  | 'logic'
  | 'planning'
  | 'learning'
  | 'city3d'
  | 'livemap'
  | 'research';

export interface CityNode {
  id: string;
  name: string;
  shortLabel: string;
  district: string;
  x: number;
  y: number;
  kind: NodeKind;
  elevation: number; // meters above river; low = flood-prone
  density: 'low' | 'medium' | 'high';
  vulnerablePop: boolean;
}

export interface CityEdge {
  id: string;
  from: string;
  to: string;
  name: string;
  distance: number; // km * 10 scaled units for clean math (actually real km)
  trafficFactor: number; // 1.0 = clear, 1.5 = busy, 2.2 = congested
  isBridge?: boolean;
  lowLying?: boolean;
  widthLanes: number;
}

export interface Incident {
  id: string;
  title: string;
  type: IncidentType;
  nodeId: string;
  severity: number; // 1–10
  affectedPeople: number;
  priority: PriorityLevel;
  status: IncidentStatus;
  reportedAt: number; // sim seconds
  progress: number; // 0..100 when in_progress
  assignedUnitId: string | null;
  weatherSeverity: 'low' | 'moderate' | 'high';
  infrastructureImpact: 'low' | 'moderate' | 'high';
  casualtyRisk: 'low' | 'moderate' | 'high';
  responseDelay: 'short' | 'moderate' | 'long';
  nearRiver: boolean;
  trappedVictims: boolean;
  smokeDetected: boolean;
  heatSpike: boolean;
  description: string;
}

export interface EmergencyUnit {
  id: string;
  callsign: string;
  type: UnitType;
  homeNodeId: string;
  currentNodeId: string;
  x: number;
  y: number;
  status: UnitStatus;
  speedKmh: number;
  capacity: number;
  fuelPct: number;
  assignedIncidentId: string | null;
  route: string[]; // node IDs remaining including current target
  routeEdges: string[];
  routeSegmentIndex: number;
  segmentProgress: number; // 0..1 between route[idx] and route[idx+1]
  routeCost: number;
  etaMinutes: number;
}

export interface SearchExpansionStep {
  step: number;
  currentNodeId: string;
  g: number;
  h: number;
  f: number;
  depth: number;
  frontierIds: string[];
  visitedIds: string[];
  parentMap: Record<string, string | null>;
}

export interface SearchResult {
  algorithm: SearchAlgorithm;
  found: boolean;
  path: string[];
  edgeIds: string[];
  totalCost: number;
  totalDistanceKm: number;
  nodesExpanded: number;
  maxFrontierSize: number;
  optimal: boolean;
  heuristicAdmissible: boolean;
  depthLimit?: number;
  steps: SearchExpansionStep[];
  reason: string;
}

export interface CspAssignment {
  incidentId: string;
  unitId: string;
  etaMinutes: number;
  path: string[];
  edgeIds: string[];
  pathCost: number;
  utilityScore: number;
  compatible: boolean;
}

export interface CspTraceEntry {
  step: number;
  action: 'assign' | 'prune' | 'backtrack' | 'solution';
  incidentId?: string;
  unitId?: string;
  detail: string;
}

export interface CspResult {
  assignments: CspAssignment[];
  unassignedIncidents: string[];
  backtracks: number;
  nodesVisited: number;
  totalEtaMinutes: number;
  domainCounts: Record<string, string[]>;
  trace: CspTraceEntry[];
  satisfied: boolean;
}

export interface LogicFact {
  predicate: string;
  args: string[];
  source: 'observed' | 'inferred';
  ruleId?: string;
  label: string;
}

export interface LogicRule {
  id: string;
  name: string;
  premises: Array<{ predicate: string; args: string[] }>;
  conclusion: { predicate: string; args: string[] };
  explanation: string;
}

export interface InferenceTraceItem {
  step: number;
  ruleId: string;
  ruleName: string;
  bindings: Record<string, string>;
  matchedFacts: string[];
  derivedFact: string;
}

export interface ProofNode {
  goal: string;
  proven: boolean;
  via: 'fact' | 'rule' | 'failed';
  ruleId?: string;
  ruleName?: string;
  bindings?: Record<string, string>;
  children: ProofNode[];
}

export interface FrameSlot {
  name: string;
  value: string;
  type: string;
  inheritedFrom?: string;
}

export interface KnowledgeFrame {
  id: string;
  label: string;
  category: 'Incident' | 'Vehicle' | 'Location' | 'HazardZone';
  parentClass: string;
  slots: FrameSlot[];
}

export interface StripsAction {
  id: string;
  phase: 'Assess & Secure' | 'Mobilize & Route' | 'Rescue & Stabilize' | 'Transport & Recover';
  name: string;
  detail: string;
  preconditions: string[];
  addEffects: string[];
  deleteEffects: string[];
  costMinutes: number;
  status: 'pending' | 'active' | 'completed' | 'replanned';
  adaptedForDisruption?: boolean;
}

export interface MissionPlan {
  incidentId: string;
  incidentTitle: string;
  unitId: string | null;
  unitCallsign: string;
  goal: string;
  initialState: string[];
  goalState: string[];
  actions: StripsAction[];
  totalEstimatedMinutes: number;
  replanned: boolean;
  replanReason?: string;
  destinationNodeId: string;
  destinationName: string;
}

export type BayesNodeId =
  | 'HeavyRain'
  | 'HighWind'
  | 'SeismicActivity'
  | 'PeakTraffic'
  | 'DrainageOverflow'
  | 'StructuralDamage'
  | 'PowerOutage'
  | 'FloodRisk'
  | 'FireSpreadRisk'
  | 'RoadBlockageProb';

export interface BayesNodeDef {
  id: BayesNodeId;
  label: string;
  shortLabel: string;
  layer: 0 | 1 | 2;
  x: number;
  y: number;
  parents: BayesNodeId[];
  description: string;
  // CPT indexed by parent boolean bitstring (e.g. 'T', 'TF', '')
  cpt: Record<string, number>;
}

export type BayesEvidence = Partial<Record<BayesNodeId, boolean>>;

export interface BayesInferenceResult {
  posteriors: Record<BayesNodeId, number>;
  priors: Record<BayesNodeId, number>;
  evidenceCount: number;
  overallRiskScore: number; // 0..100
  riskLevel: 'Low' | 'Moderate' | 'High' | 'Critical';
}

export interface TrainingRecord {
  id: string;
  incidentType: IncidentType;
  casualtyRisk: 'low' | 'moderate' | 'high';
  weatherSeverity: 'low' | 'moderate' | 'high';
  infrastructureImpact: 'low' | 'moderate' | 'high';
  responseDelay: 'short' | 'moderate' | 'long';
  label: PriorityLevel;
}

export type TreeFeature =
  | 'incidentType'
  | 'casualtyRisk'
  | 'weatherSeverity'
  | 'infrastructureImpact'
  | 'responseDelay';

export interface DecisionTreeNode {
  id: string;
  isLeaf: boolean;
  label?: PriorityLevel;
  confidence?: number;
  feature?: TreeFeature;
  entropy: number;
  infoGain?: number;
  sampleCount: number;
  distribution: Record<PriorityLevel, number>;
  children?: Record<string, DecisionTreeNode>;
}

export interface ConfusionMetrics {
  accuracy: number;
  matrix: Record<PriorityLevel, Record<PriorityLevel, number>>;
  perClass: Record<PriorityLevel, { precision: number; recall: number; f1: number; support: number }>;
  trainSize: number;
  testSize: number;
}

export interface KnnNeighbor {
  record: TrainingRecord;
  distance: number;
}

export interface AgentLogEntry {
  id: string;
  timestamp: number;
  stage: 'Perceive' | 'Risk' | 'Classify' | 'Infer' | 'Allocate' | 'Route' | 'Plan' | 'Replan' | 'Act';
  moduleRef: string;
  message: string;
}

export interface ScenarioPreset {
  id: 'baseline' | 'flood' | 'earthquake' | 'fire';
  name: string;
  subtitle: string;
  evidence: BayesEvidence;
  blockedEdgeIds: string[];
  incidents: Incident[];
}

export interface EnvironmentConditions {
  heavyRain: boolean;
  highWind: boolean;
  seismicActivity: boolean;
  peakTraffic: boolean;
}
