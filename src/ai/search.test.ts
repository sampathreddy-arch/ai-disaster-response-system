import test from 'node:test';
import assert from 'node:assert/strict';
import { compareAllAlgorithms, computeHeuristic, runGraphSearch } from './search';
import { CITY_NODES } from '../data/cityGraph';

test('A* heuristic is strictly admissible against UCS optimal cost across diverse pairs', () => {
  const pairs: Array<[string, string]> = [
    ['N1', 'L5'],
    ['M4', 'S1'],
    ['L1', 'N5'],
    ['M2', 'S4'],
    ['N3', 'L3'],
  ];
  for (const [start, goal] of pairs) {
    const h = computeHeuristic(start, goal);
    const ucs = runGraphSearch(start, goal, 'ucs', { blockedEdgeIds: [] });
    assert.equal(ucs.found, true, `UCS should find path ${start} -> ${goal}`);
    assert.ok(h <= ucs.totalCost + 1e-6, `Heuristic ${h} must not exceed optimal cost ${ucs.totalCost}`);
  }
});

test('A* finds exact same optimal cost as UCS while expanding fewer or equal nodes', () => {
  const res = compareAllAlgorithms('N1', 'L4', { blockedEdgeIds: [], peakTraffic: true }, 9);
  assert.equal(res.ucs.found, true);
  assert.equal(res.astar.found, true);
  assert.equal(res.astar.totalCost, res.ucs.totalCost);
  assert.ok(
    res.astar.nodesExpanded <= res.ucs.nodesExpanded,
    `A* (${res.astar.nodesExpanded}) should expand <= UCS (${res.ucs.nodesExpanded})`,
  );
  assert.equal(res.greedy.found, true);
  assert.equal(res.dls.found, true);
});

test('Blocking a bridge forces dynamic rerouting avoiding the closed edge', () => {
  const base = runGraphSearch('M4', 'S3', 'astar', { blockedEdgeIds: [] });
  assert.equal(base.found, true);
  assert.ok(base.edgeIds.includes('E34'), 'Expected Civic Bridge E34 in baseline optimal path');

  const rerouted = runGraphSearch('M4', 'S3', 'astar', { blockedEdgeIds: ['E34'] });
  assert.equal(rerouted.found, true);
  assert.equal(rerouted.edgeIds.includes('E34'), false, 'Rerouted path must avoid blocked E34');
  assert.ok(rerouted.totalCost >= base.totalCost, 'Detour cost must be >= baseline optimal cost');
});

test('DLS respects depth limit and reports failure gracefully when too shallow', () => {
  const res = runGraphSearch('N1', 'L5', 'dls', { blockedEdgeIds: [] }, 2);
  assert.equal(res.found, false);
  assert.equal(res.depthLimit, 2);
});

test('Blocking all bridges disconnects north and south banks', () => {
  const res = runGraphSearch('M3', 'L3', 'ucs', {
    blockedEdgeIds: ['E32', 'E33', 'E34', 'E35', 'E42'],
  });
  assert.equal(res.found, false);
  assert.ok(CITY_NODES.length >= 25);
});
