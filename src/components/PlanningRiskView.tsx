import { useState } from 'react';
import { BAYES_NODES } from '../ai/bayesian';
import type {
  BayesEvidence,
  BayesInferenceResult,
  BayesNodeId,
  Incident,
  MissionPlan,
} from '../types/aegis';

interface PlanningRiskViewProps {
  incidents: Incident[];
  plans: Record<string, MissionPlan>;
  bayes: BayesInferenceResult;
  evidence: BayesEvidence;
  blockedEdgeIds: string[];
  onSetEvidence: (nodeId: BayesNodeId, value: boolean | undefined) => void;
  onResetEvidence: () => void;
  onSimulateRoadClosure: () => void;
}

const PHASES: Array<MissionPlan['actions'][number]['phase']> = [
  'Assess & Secure',
  'Mobilize & Route',
  'Rescue & Stabilize',
  'Transport & Recover',
];

export default function PlanningRiskView({
  incidents,
  plans,
  bayes,
  evidence,
  blockedEdgeIds,
  onSetEvidence,
  onResetEvidence,
  onSimulateRoadClosure,
}: PlanningRiskViewProps) {
  const activeIncidents = incidents.filter((i) => i.status !== 'resolved');
  const [selectedIncId, setSelectedIncId] = useState<string>(activeIncidents[0]?.id ?? incidents[0]?.id ?? '');
  const selectedPlan = plans[selectedIncId] ?? Object.values(plans)[0] ?? null;

  const nodeById = Object.fromEntries(BAYES_NODES.map((n) => [n.id, n]));

  const cycleEvidence = (id: BayesNodeId) => {
    const cur = evidence[id];
    if (cur === undefined) onSetEvidence(id, true);
    else if (cur === true) onSetEvidence(id, false);
    else onSetEvidence(id, undefined);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Mission Planning & Probabilistic Risk
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Modules VII & VIII · Exact Bayesian Network inference driving STRIPS / HTN hierarchical mission plans.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={onSimulateRoadClosure}
            className="px-3 py-1.5 font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 whitespace-nowrap"
          >
            Simulate Bridge Closure & Replan
          </button>
          <button
            onClick={onResetEvidence}
            className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            Clear Evidence
          </button>
        </div>
      </div>

      {/* MODULE VIII: Interactive Bayesian Network DAG */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Bayesian Risk Network (Exact Inference)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any node to cycle evidence: Unknown → True → False. Joint distribution marginalized over all 1,024 states.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-700 tabular-nums">
              Composite Risk: <strong>{bayes.overallRiskScore}%</strong> ({bayes.riskLevel})
            </span>
          </div>

          <div className="p-2 bg-[#F8FAFC]">
            <svg viewBox="0 0 910 445" className="w-full block" role="img" aria-label="Interactive Bayesian Network DAG">
              <defs>
                <marker id="bayesArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#94A3B8" />
                </marker>
              </defs>

              {/* Layer guide labels */}
              <text x="16" y="34" fill="#64748B" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
                OBSERVED SENSORS
              </text>
              <text x="16" y="176" fill="#64748B" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
                INFRASTRUCTURE STATE
              </text>
              <text x="16" y="322" fill="#64748B" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
                TARGET RISK POSTERIORS
              </text>

              {/* Directed Edges */}
              {BAYES_NODES.map((node) =>
                node.parents.map((parentId) => {
                  const p = nodeById[parentId];
                  if (!p) return null;
                  const x1 = p.x;
                  const y1 = p.y + 30;
                  const x2 = node.x;
                  const y2 = node.y - 34;
                  const dy = Math.max(36, (y2 - y1) * 0.55);
                  const d = `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
                  return (
                    <path
                      key={`${parentId}->${node.id}`}
                      d={d}
                      fill="none"
                      stroke="#94A3B8"
                      strokeWidth="1.5"
                      markerEnd="url(#bayesArrow)"
                    />
                  );
                }),
              )}

              {/* DAG Nodes */}
              {BAYES_NODES.map((node) => {
                const post = bayes.posteriors[node.id];
                const prior = bayes.priors[node.id];
                const ev = evidence[node.id];
                const pct = Math.round(post * 100);
                const delta = Math.round((post - prior) * 100);

                const stroke =
                  ev === true
                    ? '#0369A1'
                    : ev === false
                      ? '#64748B'
                      : post >= 0.65
                        ? '#DC2626'
                        : post >= 0.4
                          ? '#D97706'
                          : '#CBD5E1';

                const fill = ev === true ? '#E0F2FE' : ev === false ? '#F1F5F9' : '#FFFFFF';
                const barColor =
                  ev === false ? '#94A3B8' : post >= 0.65 ? '#DC2626' : post >= 0.4 ? '#D97706' : '#0369A1';

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => cycleEvidence(node.id)}
                    className="cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={`${node.label}: posterior ${pct} percent, evidence ${ev === undefined ? 'unknown' : ev ? 'true' : 'false'}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        cycleEvidence(node.id);
                      }
                    }}
                  >
                    <rect
                      x={-84}
                      y={-30}
                      width={168}
                      height={60}
                      rx={8}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={ev !== undefined ? 2.2 : 1.4}
                    />
                    <text x={-72} y={-11} fill="#0F172A" fontSize="11.5" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
                      {node.shortLabel}
                    </text>
                    <text x={72} y={-11} textAnchor="end" fill={barColor} fontSize="12" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
                      {pct}%
                    </text>

                    {/* Posterior Bar */}
                    <rect x={-72} y={0} width={144} height={6} rx={3} fill="#E2E8F0" />
                    <rect x={-72} y={0} width={Math.max(0, 144 * post)} height={6} rx={3} fill={barColor} />

                    {/* Evidence / Delta Caption */}
                    <text x={-72} y={20} fill="#475569" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">
                      {ev === true ? 'EVIDENCE: TRUE' : ev === false ? 'EVIDENCE: FALSE' : `prior ${Math.round(prior * 100)}%`}
                    </text>
                    {ev === undefined && delta !== 0 && (
                      <text x={72} y={20} textAnchor="end" fill={delta > 0 ? '#B91C1C' : '#059669'} fontSize="9.5" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
                        {delta > 0 ? `+${delta}%` : `${delta}%`}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Posterior Summary Table */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Evidence Controls</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {BAYES_NODES.filter((n) => n.layer === 0).map((node) => {
              const ev = evidence[node.id];
              return (
                <div key={node.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-medium text-slate-900">{node.label}</p>
                    <p className="text-[11px] text-slate-500">Prior {Math.round(bayes.priors[node.id] * 100)}%</p>
                  </div>
                  <div className="inline-flex rounded border border-slate-200 overflow-hidden">
                    <button
                      onClick={() => onSetEvidence(node.id, true)}
                      className={`px-2 py-1 font-medium ${ev === true ? 'bg-sky-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                    >
                      True
                    </button>
                    <button
                      onClick={() => onSetEvidence(node.id, false)}
                      className={`px-2 py-1 font-medium border-l border-slate-200 ${ev === false ? 'bg-slate-700 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                    >
                      False
                    </button>
                    <button
                      onClick={() => onSetEvidence(node.id, undefined)}
                      className={`px-2 py-1 font-medium border-l border-slate-200 ${ev === undefined ? 'bg-slate-100 text-slate-900' : 'bg-white text-slate-500 hover:bg-slate-50'}`}
                    >
                      Auto
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 leading-relaxed">
            Posterior probabilities feed directly into road traversal cost penalties inside A* and UCS routing so rescue units avoid high-risk flood and fire zones.
          </div>
        </aside>
      </section>

      {/* MODULE VII: HTN / STRIPS Mission Planner */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Hierarchical Mission Plan (STRIPS / HTN)</h2>
            {selectedPlan && (
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Goal: <span className="font-mono text-slate-800">{selectedPlan.goal}</span>
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                Est. {selectedPlan.totalEstimatedMinutes} min total
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                Dest: {selectedPlan.destinationName}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="plan-select" className="text-xs text-slate-600 whitespace-nowrap">
              Incident:
            </label>
            <select
              id="plan-select"
              value={selectedPlan?.incidentId ?? ''}
              onChange={(e) => setSelectedIncId(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900"
            >
              {Object.values(plans).map((p) => (
                <option key={p.incidentId} value={p.incidentId}>
                  {p.incidentId} · {p.incidentTitle}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedPlan ? (
          <div className="p-4 space-y-4">
            {selectedPlan.replanned && (
              <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
                <strong>Plan Adapted ({blockedEdgeIds.length} closure{blockedEdgeIds.length === 1 ? '' : 's'}):</strong>{' '}
                {selectedPlan.replanReason}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {PHASES.map((phase) => {
                const phaseActions = selectedPlan.actions.filter((a) => a.phase === phase);
                return (
                  <div key={phase} className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-900 pb-1.5 border-b border-slate-200">
                      {phase}
                    </h3>
                    <div className="space-y-3">
                      {phaseActions.map((act) => (
                        <div key={act.id} className="text-xs space-y-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-medium text-slate-900">{act.name}</span>
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                              {act.costMinutes}m
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">{act.detail}</p>
                          <p className="text-[10.5px] font-mono text-slate-500">
                            Pre: {act.preconditions.join(', ')}
                          </p>
                          <p className="text-[10.5px] font-mono text-emerald-700">
                            +Eff: {act.addEffects.join(', ')}
                          </p>
                          <p
                            className={`text-[10.5px] font-semibold uppercase ${
                              act.status === 'completed'
                                ? 'text-emerald-700'
                                : act.status === 'replanned'
                                  ? 'text-amber-700'
                                  : act.status === 'active'
                                    ? 'text-sky-700'
                                    : 'text-slate-400'
                            }`}
                          >
                            {act.status}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="p-6 text-xs text-slate-500 text-center">
            All incidents are resolved. Switch scenarios or add an incident on the Command view to generate a new plan.
          </p>
        )}
      </section>
    </div>
  );
}
