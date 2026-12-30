import test from 'node:test';
import assert from 'node:assert/strict';
import { clonePreset, createInitialUnits } from '../data/cityGraph';
import { inferBayesianNetwork } from './bayesian';
import { solveResourceAllocationCsp } from './csp';
import {
  INITIAL_TRAINING_DATA,
  classifyWithTree,
  computeEntropy,
  evaluateModel,
  trainDecisionTree,
} from './learning';
import { extractObservedFacts, runBackwardChaining, runForwardChaining } from './logic';
import { generateMissionPlan } from './planning';
import { runAutonomousAgentCycle } from './agent';

test('Bayesian Network returns valid normalized probabilities and reacts to evidence', () => {
  const dry = inferBayesianNetwork({ HeavyRain: false, HighWind: false, SeismicActivity: false });
  const storm = inferBayesianNetwork({ HeavyRain: true, HighWind: true, SeismicActivity: false });

  for (const val of Object.values(storm.posteriors)) {
    assert.ok(val >= 0 && val <= 1, `Probability out of bounds: ${val}`);
  }
  assert.ok(
    storm.posteriors.FloodRisk > dry.posteriors.FloodRisk + 0.4,
    'HeavyRain should dramatically elevate FloodRisk',
  );
  assert.ok(
    storm.posteriors.FireSpreadRisk > dry.posteriors.FireSpreadRisk + 0.3,
    'HighWind should elevate FireSpreadRisk',
  );
  assert.equal(storm.posteriors.HeavyRain, 1);
  assert.equal(dry.posteriors.HeavyRain, 0);
});

test('CSP solver allocates unique compatible units to all baseline incidents', () => {
  const { incidents } = clonePreset('baseline');
  const units = createInitialUnits();
  const res = solveResourceAllocationCsp(incidents, units, { blockedEdgeIds: [] });

  assert.equal(res.satisfied, true);
  assert.equal(res.assignments.length, incidents.length);
  const usedUnits = new Set(res.assignments.map((a) => a.unitId));
  assert.equal(usedUnits.size, res.assignments.length, 'AllDiff violated: duplicate unit assigned');
});

test('Forward and Backward chaining infer expected disaster rules with unification', () => {
  const { incidents } = clonePreset('baseline');
  const units = createInitialUnits();
  const observed = extractObservedFacts(incidents, units, ['E34'], {
    heavyRain: true,
    highWind: false,
    seismicActivity: false,
    peakTraffic: true,
  });
  const fc = runForwardChaining(observed);
  assert.ok(
    fc.inferred.some((f) => f.label === 'SurgeHazard(INC-101)'),
    'Expected SurgeHazard(INC-101) to be inferred under heavy rain + river flood',
  );
  assert.ok(
    fc.inferred.some((f) => f.label === 'ActiveFire(INC-102)'),
    'Expected ActiveFire(INC-102) from smoke + heat spike',
  );

  const proof = runBackwardChaining('EvacuateZone', ['INC-101'], observed);
  assert.equal(proof.proven, true);
  assert.equal(proof.ruleId, 'R5');
});

test('ID3 Decision Tree computes valid entropy, classifies incidents, and evaluates accuracy', () => {
  const rootEntropy = computeEntropy(INITIAL_TRAINING_DATA);
  assert.ok(rootEntropy > 1.5 && rootEntropy <= Math.log2(3) + 1e-6);

  const tree = trainDecisionTree(INITIAL_TRAINING_DATA);
  assert.equal(tree.isLeaf, false);
  assert.ok((tree.infoGain ?? 0) > 0.2);

  const critical = classifyWithTree(tree, {
    incidentType: 'fire',
    casualtyRisk: 'high',
    weatherSeverity: 'high',
    infrastructureImpact: 'high',
    responseDelay: 'long',
  });
  assert.equal(critical.label, 'P1');

  const minor = classifyWithTree(tree, {
    incidentType: 'accident',
    casualtyRisk: 'low',
    weatherSeverity: 'low',
    infrastructureImpact: 'low',
    responseDelay: 'short',
  });
  assert.equal(minor.label, 'P3');

  const metrics = evaluateModel(INITIAL_TRAINING_DATA);
  assert.ok(metrics.accuracy >= 0.7, `Expected accuracy >= 0.7, got ${metrics.accuracy}`);
});

test('HTN/STRIPS planner marks detour actions when route edge is blocked', () => {
  const { incidents } = clonePreset('baseline');
  const units = createInitialUnits();
  const inc = incidents[0];
  const unit = { ...units[4], routeEdges: ['E34'] };
  const plan = generateMissionPlan(inc, unit, ['E34'], { blockedEdgeIds: ['E34'] });

  assert.equal(plan.replanned, true);
  assert.ok(plan.actions.some((a) => a.status === 'replanned'));
});

test('Full autonomous agent cycle orchestrates all AI modules end-to-end', () => {
  const { incidents, evidence, blockedEdgeIds } = clonePreset('baseline');
  const units = createInitialUnits();
  const tree = trainDecisionTree(INITIAL_TRAINING_DATA);

  const output = runAutonomousAgentCycle({
    incidents,
    units,
    blockedEdgeIds,
    evidence,
    env: { heavyRain: true, highWind: false, seismicActivity: false, peakTraffic: true },
    tree,
    trainingData: INITIAL_TRAINING_DATA,
    simTime: 0,
  });

  assert.equal(output.csp.assignments.length, 4);
  assert.equal(Object.keys(output.plans).length, 4);
  assert.ok(output.inferredCount > 0);
  assert.ok(output.logEntries.length >= 5);
});
