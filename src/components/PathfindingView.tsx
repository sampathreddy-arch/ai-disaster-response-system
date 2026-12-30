import { useEffect, useMemo, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { compareAllAlgorithms, computeHeuristic, getMinKmPerPixel } from '../ai/search';
import { CITY_NODES, NODE_BY_ID } from '../data/cityGraph';
import type {
  BayesInferenceResult,
  EmergencyUnit,
  EnvironmentConditions,
  Incident,
  SearchAlgorithm,
} from '../types/aegis';
import CityMap from './CityMap';

interface PathfindingViewProps {
  incidents: Incident[];
  units: EmergencyUnit[];
  blockedEdgeIds: string[];
  bayes: BayesInferenceResult;
  env: EnvironmentConditions;
  onToggleEdgeBlock: (edgeId: string) => void;
}

const ALGO_META: Record<SearchAlgorithm, { name: string; module: string; formula: string; color: string }> = {
  astar: { name: 'A* Search', module: 'Module III · Informed', formula: 'f(n) = g(n) + h(n)', color: '#0369A1' },
  ucs: { name: 'Uniform Cost Search', module: 'Module II · Uninformed', formula: 'f(n) = g(n)', color: '#0F766E' },
  greedy: { name: 'Greedy Best-First', module: 'Module III · Informed', formula: 'f(n) = h(n)', color: '#D97706' },
  dls: { name: 'Depth-Limited Search', module: 'Module II · Blind', formula: 'DFS depth ≤ L', color: '#7C3AED' },
};

export default function PathfindingView({
  incidents,
  units,
  blockedEdgeIds,
  bayes,
  env,
  onToggleEdgeBlock,
}: PathfindingViewProps) {
  const [startNodeId, setStartNodeId] = useState('M4');
  const [goalNodeId, setGoalNodeId] = useState('S1');
  const [algorithm, setAlgorithm] = useState<SearchAlgorithm>('astar');
  const [depthLimit, setDepthLimit] = useState(8);
  const [includeRiskPenalty, setIncludeRiskPenalty] = useState(true);
  const [stepIdx, setStepIdx] = useState<number>(-1); // -1 means show final result
  const [animating, setAnimating] = useState(false);

  const comparison = useMemo(() => {
    return compareAllAlgorithms(
      startNodeId,
      goalNodeId,
      {
        blockedEdgeIds,
        floodRisk: includeRiskPenalty ? bayes.posteriors.FloodRisk : 0,
        fireRisk: includeRiskPenalty ? bayes.posteriors.FireSpreadRisk : 0,
        peakTraffic: env.peakTraffic,
      },
      depthLimit,
    );
  }, [startNodeId, goalNodeId, blockedEdgeIds, bayes, env.peakTraffic, includeRiskPenalty, depthLimit]);

  const activeResult = comparison[algorithm];
  const maxStep = Math.max(0, activeResult.steps.length - 1);
  const currentStepIdx = stepIdx === -1 ? maxStep : Math.min(stepIdx, maxStep);
  const currentStep = activeResult.steps[currentStepIdx] ?? null;
  const hStraight = computeHeuristic(startNodeId, goalNodeId);

  useEffect(() => {
    if (!animating) return;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => {
        const cur = prev === -1 ? 0 : prev;
        if (cur >= maxStep) {
          setAnimating(false);
          return maxStep;
        }
        return cur + 1;
      });
    }, 340);
    return () => window.clearInterval(timer);
  }, [animating, maxStep]);

  const handleSelectAlgorithm = (alg: SearchAlgorithm) => {
    setAlgorithm(alg);
    setAnimating(false);
    setStepIdx(-1);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Pathfinding & Search Comparison
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Modules II & III · Compare Uninformed (UCS, DLS) and Informed (A*, Greedy Best-First) graph search step by step.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="Search algorithm selector">
          {(['astar', 'ucs', 'greedy', 'dls'] as SearchAlgorithm[]).map((alg) => (
            <button
              key={alg}
              role="tab"
              aria-selected={algorithm === alg}
              onClick={() => handleSelectAlgorithm(alg)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                algorithm === alg ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {alg === 'astar' ? 'A*' : alg.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-3">
          <CityMap
            incidents={incidents}
            units={units}
            blockedEdgeIds={blockedEdgeIds}
            highlightRouteEdgeIds={currentStepIdx === maxStep && activeResult.found ? activeResult.edgeIds : []}
            highlightRouteNodes={currentStepIdx === maxStep && activeResult.found ? activeResult.path : []}
            highlightRouteColor={ALGO_META[algorithm].color}
            searchStep={currentStep}
            startNodeId={startNodeId}
            goalNodeId={goalNodeId}
            showHazards={false}
            showRiskOverlay={includeRiskPenalty}
            floodRisk={bayes.posteriors.FloodRisk}
            fireRisk={bayes.posteriors.FireSpreadRisk}
            onToggleEdgeBlock={onToggleEdgeBlock}
            compact={true}
          />

          {/* Step-by-Step Expansion Replay Control */}
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => {
                  if (currentStepIdx >= maxStep) setStepIdx(0);
                  setAnimating((a) => !a);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
              >
                {animating ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {animating ? 'Pause' : 'Replay'}
              </button>
              <button
                onClick={() => {
                  setAnimating(false);
                  setStepIdx(0);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                aria-label="Reset replay to step 1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>

            <div className="flex-1 flex items-center gap-3">
              <label htmlFor="expansion-slider" className="text-xs text-slate-600 whitespace-nowrap tabular-nums">
                Step {currentStepIdx + 1} / {Math.max(1, activeResult.steps.length)}
              </label>
              <input
                id="expansion-slider"
                type="range"
                min={0}
                max={maxStep}
                value={currentStepIdx}
                onChange={(e) => {
                  setAnimating(false);
                  setStepIdx(Number(e.target.value));
                }}
                className="flex-1 accent-sky-700"
              />
            </div>

            {currentStep && (
              <div className="text-xs font-mono text-slate-700 tabular-nums shrink-0">
                Node {currentStep.currentNodeId} · g={currentStep.g} h={currentStep.h} f={currentStep.f}
              </div>
            )}
          </div>
        </div>

        {/* Right Controls & Benchmark */}
        <aside className="xl:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Route Parameters</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="start-node" className="block text-xs text-slate-600 mb-1">
                  Start Location
                </label>
                <select
                  id="start-node"
                  value={startNodeId}
                  onChange={(e) => {
                    setStartNodeId(e.target.value);
                    setStepIdx(-1);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900"
                >
                  {CITY_NODES.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id} · {n.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="goal-node" className="block text-xs text-slate-600 mb-1">
                  Destination
                </label>
                <select
                  id="goal-node"
                  value={goalNodeId}
                  onChange={(e) => {
                    setGoalNodeId(e.target.value);
                    setStepIdx(-1);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900"
                >
                  {CITY_NODES.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id} · {n.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeRiskPenalty}
                  onChange={(e) => setIncludeRiskPenalty(e.target.checked)}
                  className="accent-sky-700"
                />
                Apply Bayesian flood/fire road penalties
              </label>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
                <label htmlFor="dls-limit">DLS Depth Limit (L)</label>
                <span className="font-mono tabular-nums text-slate-900">{depthLimit}</span>
              </div>
              <input
                id="dls-limit"
                type="range"
                min={2}
                max={14}
                value={depthLimit}
                onChange={(e) => setDepthLimit(Number(e.target.value))}
                className="w-full accent-sky-700"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Algorithm Formula</span>
                <span className="font-mono text-slate-900">{ALGO_META[algorithm].formula}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Initial Heuristic h(start)</span>
                <span className="font-mono tabular-nums text-slate-900">{hStraight.toFixed(3)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Admissibility Scale</span>
                <span className="font-mono tabular-nums text-slate-900">{getMinKmPerPixel().toFixed(5)} km/px</span>
              </div>
              <p className="text-slate-600 leading-relaxed pt-1">{activeResult.reason}</p>
            </div>
          </div>

          {/* Active Route Breakdown */}
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <h2 className="text-sm font-semibold text-slate-900 mb-2">Selected Path</h2>
            {activeResult.found ? (
              <div className="space-y-2 text-xs">
                <p className="font-mono text-slate-800 leading-relaxed">
                  {activeResult.path.map((id) => NODE_BY_ID[id]?.shortLabel ?? id).join(' → ')}
                </p>
                <div className="flex items-center gap-3 text-slate-600 tabular-nums pt-1 border-t border-slate-100">
                  <span>{activeResult.totalDistanceKm} km</span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span>Cost {activeResult.totalCost}</span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span>{activeResult.path.length - 1} hops</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-red-700">{activeResult.reason}</p>
            )}
          </div>
        </aside>
      </div>

      {/* Side-by-Side Algorithm Benchmark Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Algorithm Comparison ({NODE_BY_ID[startNodeId]?.shortLabel} → {NODE_BY_ID[goalNodeId]?.shortLabel})
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {blockedEdgeIds.length} road closure{blockedEdgeIds.length === 1 ? '' : 's'} active
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-medium">Algorithm</th>
                <th className="py-2.5 px-4 font-medium">Module</th>
                <th className="py-2.5 px-4 font-medium text-right">Nodes Expanded</th>
                <th className="py-2.5 px-4 font-medium text-right">Max Frontier</th>
                <th className="py-2.5 px-4 font-medium text-right">Distance (km)</th>
                <th className="py-2.5 px-4 font-medium text-right">Total Cost</th>
                <th className="py-2.5 px-4 font-medium">Optimal?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {(['astar', 'ucs', 'greedy', 'dls'] as SearchAlgorithm[]).map((alg) => {
                const r = comparison[alg];
                const meta = ALGO_META[alg];
                const isSelected = alg === algorithm;
                return (
                  <tr
                    key={alg}
                    onClick={() => handleSelectAlgorithm(alg)}
                    className={`cursor-pointer transition-colors ${isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'}`}
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900">{meta.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{meta.module}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{r.nodesExpanded}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{r.maxFrontierSize}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{r.found ? r.totalDistanceKm.toFixed(2) : '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                      {r.found ? r.totalCost.toFixed(2) : 'Not found'}
                    </td>
                    <td className="py-2.5 px-4">
                      {!r.found ? (
                        <span className="text-red-700 font-medium">No path</span>
                      ) : r.optimal ? (
                        <span className="text-emerald-700 font-medium">Yes (guaranteed)</span>
                      ) : (
                        <span className="text-amber-700">Not guaranteed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
