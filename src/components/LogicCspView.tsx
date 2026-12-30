import { useMemo, useState } from 'react';
import {
  LOGIC_RULES,
  ONTOLOGY_TREE,
  buildKnowledgeFrames,
  extractObservedFacts,
  runBackwardChaining,
  runForwardChaining,
} from '../ai/logic';
import { COMPATIBILITY_MATRIX } from '../ai/csp';
import type {
  BayesInferenceResult,
  CspResult,
  EmergencyUnit,
  EnvironmentConditions,
  Incident,
  ProofNode,
} from '../types/aegis';
import { INCIDENT_META, UNIT_TYPE_META } from './uiHelpers';

interface LogicCspViewProps {
  incidents: Incident[];
  units: EmergencyUnit[];
  blockedEdgeIds: string[];
  env: EnvironmentConditions;
  bayes: BayesInferenceResult;
  csp: CspResult;
  onToggleUnitDisabled: (unitId: string) => void;
  onReSolveCsp: () => void;
}

function ProofTreeView({ node, depth = 0 }: { node: ProofNode; depth?: number }) {
  return (
    <div className={depth > 0 ? 'ml-5 mt-2 pl-3 border-l border-slate-200' : ''}>
      <div className="flex flex-wrap items-baseline gap-2 text-xs">
        <span
          className={`font-semibold ${
            node.proven ? 'text-emerald-700' : 'text-red-700'
          }`}
        >
          {node.proven ? 'PROVEN' : 'NOT PROVEN'}
        </span>
        <span className="font-mono text-slate-900">{node.goal}</span>
        {node.via === 'fact' && <span className="text-slate-500">· observed fact</span>}
        {node.via === 'rule' && (
          <span className="text-sky-700">
            · via {node.ruleId} ({node.ruleName})
          </span>
        )}
      </div>
      {node.children.length > 0 && (
        <div>
          {node.children.map((child, idx) => (
            <ProofTreeView key={`${child.goal}-${idx}`} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function LogicCspView({
  incidents,
  units,
  blockedEdgeIds,
  env,
  bayes,
  csp,
  onToggleUnitDisabled,
  onReSolveCsp,
}: LogicCspViewProps) {
  const [subTab, setSubTab] = useState<'csp' | 'logic' | 'knowledge'>('csp');
  const firstActive = incidents.find((i) => i.status !== 'resolved') ?? incidents[0];
  const [queryPreset, setQueryPreset] = useState<string>(`EvacuateZone:${firstActive?.id ?? 'INC-101'}`);
  const [selectedFrameId, setSelectedFrameId] = useState<string>(firstActive?.id ?? '');
  const [frameCategory, setFrameCategory] = useState<'All' | 'Incident' | 'Vehicle' | 'Location'>('All');

  const observedFacts = useMemo(
    () => extractObservedFacts(incidents, units, blockedEdgeIds, env),
    [incidents, units, blockedEdgeIds, env],
  );
  const forwardResult = useMemo(() => runForwardChaining(observedFacts), [observedFacts]);

  const queryOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string; pred: string; args: string[] }> = [];
    for (const inc of incidents.filter((i) => i.status !== 'resolved').slice(0, 4)) {
      opts.push({
        value: `EvacuateZone:${inc.id}`,
        label: `EvacuateZone(${inc.id})`,
        pred: 'EvacuateZone',
        args: [inc.id],
      });
      opts.push({
        value: `PriorityDispatch:${inc.id}`,
        label: `PriorityDispatch(${inc.id}, P1)`,
        pred: 'PriorityDispatch',
        args: [inc.id, 'P1'],
      });
      opts.push({
        value: `ShelterAlert:${inc.id}`,
        label: `ShelterAlert(${inc.id})`,
        pred: 'ShelterAlert',
        args: [inc.id],
      });
    }
    for (const u of units.slice(0, 2)) {
      opts.push({
        value: `TriggerReplan:${u.id}`,
        label: `TriggerReplan(${u.id})`,
        pred: 'TriggerReplan',
        args: [u.id],
      });
    }
    return opts;
  }, [incidents, units]);

  const activeQuery = queryOptions.find((q) => q.value === queryPreset) ?? queryOptions[0];
  const proofTree = useMemo(() => {
    if (!activeQuery) return null;
    return runBackwardChaining(activeQuery.pred, activeQuery.args, observedFacts);
  }, [activeQuery, observedFacts]);

  const frames = useMemo(
    () => buildKnowledgeFrames(incidents, units, bayes),
    [incidents, units, bayes],
  );
  const filteredFrames =
    frameCategory === 'All' ? frames : frames.filter((f) => f.category === frameCategory);
  const selectedFrame =
    filteredFrames.find((f) => f.id === selectedFrameId) ?? filteredFrames[0] ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Allocation, Logic & Knowledge
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Modules IV, V & VI · CSP backtracking resource allocation, FOL inference proofs, and Minsky frame ontology.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="Reasoning module tabs">
          {(
            [
              { id: 'csp', label: 'CSP Allocation' },
              { id: 'logic', label: 'Logic Inference' },
              { id: 'knowledge', label: 'Ontology & Frames' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={subTab === t.id}
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* MODULE IV: CSP Resource Allocation */}
      {subTab === 'csp' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    CSP Solution (MRV + Forward Checking)
                  </h2>
                  <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                    {csp.satisfied ? 'All constraints satisfied' : 'Partial allocation'}
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    {csp.nodesVisited} nodes visited
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    {csp.backtracks} backtrack{csp.backtracks === 1 ? '' : 's'}
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    Total ETA {csp.totalEtaMinutes} min
                  </p>
                </div>
                <button
                  onClick={onReSolveCsp}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
                >
                  Re-solve CSP
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Incident (Variable)</th>
                      <th className="py-2.5 px-4 font-medium">Assigned Unit (Value)</th>
                      <th className="py-2.5 px-4 font-medium text-right">Domain Size</th>
                      <th className="py-2.5 px-4 font-medium text-right">ETA</th>
                      <th className="py-2.5 px-4 font-medium text-right">Utility</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {incidents
                      .filter((i) => i.status !== 'resolved')
                      .map((inc) => {
                        const a = csp.assignments.find((x) => x.incidentId === inc.id);
                        const u = units.find((unit) => unit.id === (a?.unitId ?? inc.assignedUnitId));
                        const domCount = csp.domainCounts[inc.id]?.length ?? 0;
                        return (
                          <tr key={inc.id}>
                            <td className="py-2.5 px-4">
                              <span className="font-medium text-slate-900">{inc.id}</span>
                              <span className="text-slate-500 ml-1.5">{INCIDENT_META[inc.type].label}</span>
                            </td>
                            <td className="py-2.5 px-4">
                              {u ? (
                                <span className="text-slate-900 font-medium">
                                  {u.callsign}{' '}
                                  <span className="font-normal text-slate-500">({UNIT_TYPE_META[u.type].label})</span>
                                </span>
                              ) : (
                                <span className="text-amber-700 font-medium">Unassigned</span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono">{domCount}</td>
                            <td className="py-2.5 px-4 text-right font-mono">{a ? `${a.etaMinutes} min` : '—'}</td>
                            <td className="py-2.5 px-4 text-right font-mono font-medium text-sky-800">
                              {a ? a.utilityScore.toFixed(1) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Hard Constraint Rules */}
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">Active Constraints</h3>
              <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                <li>
                  <strong className="text-slate-900">AllDiff:</strong> Each emergency unit may be assigned to at most one active incident simultaneously.
                </li>
                <li>
                  <strong className="text-slate-900">Compatibility:</strong> Flood →{' '}
                  {COMPATIBILITY_MATRIX.flood.map((t) => UNIT_TYPE_META[t].label).join(', ')} · Fire →{' '}
                  {COMPATIBILITY_MATRIX.fire.map((t) => UNIT_TYPE_META[t].label).join(', ')}.
                </li>
                <li>
                  <strong className="text-slate-900">Reachability & Fuel:</strong> Unit must have an unblocked A* path and fuel above 10%.
                </li>
              </ul>

              <div className="mt-3 pt-3 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-700 mb-2">Test Disruption — Toggle Unit Availability</p>
                <div className="flex flex-wrap gap-2">
                  {units.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => onToggleUnitDisabled(u.id)}
                      className={`px-2.5 py-1 text-xs rounded border font-medium transition-colors whitespace-nowrap ${
                        u.status === 'disabled'
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {u.callsign}: {u.status === 'disabled' ? 'Off' : 'Active'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Backtracking Trace */}
          <aside className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Backtracking Search Trace</h2>
            </div>
            <div className="max-h-[420px] overflow-y-auto aegis-scroll divide-y divide-slate-100">
              {csp.trace.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">No active incidents to allocate.</p>
              ) : (
                csp.trace.map((t) => (
                  <div key={t.step} className="px-4 py-2.5 text-xs flex items-start gap-2.5">
                    <span className="font-mono text-slate-400 tabular-nums w-6 shrink-0">#{t.step}</span>
                    <div>
                      <span
                        className={`font-semibold uppercase text-[10px] mr-1.5 ${
                          t.action === 'solution'
                            ? 'text-emerald-700'
                            : t.action === 'backtrack'
                              ? 'text-red-700'
                              : t.action === 'prune'
                                ? 'text-amber-700'
                                : 'text-sky-700'
                        }`}
                      >
                        {t.action}
                      </span>
                      <span className="text-slate-700">{t.detail}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* MODULE V: Logical Inference Engine */}
      {subTab === 'logic' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Forward Chaining */}
          <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Forward Chaining Derivation Trace
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {observedFacts.length} observed facts → {forwardResult.inferred.length} inferred conclusions using {LOGIC_RULES.length} Horn-clause rules
              </p>
            </div>
            <div className="max-h-[430px] overflow-y-auto aegis-scroll divide-y divide-slate-100">
              {forwardResult.trace.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">
                  No new conclusions triggered under current environment signals. Toggle Heavy Rain or High Wind on the Command view.
                </p>
              ) : (
                forwardResult.trace.map((item) => (
                  <div key={item.step} className="px-4 py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {item.ruleId}. {item.ruleName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {Object.entries(item.bindings)
                          .map(([k, v]) => `${k}=${v}`)
                          .join(', ')}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-500">
                      Premises: {item.matchedFacts.join(' ∧ ')}
                    </p>
                    <p className="font-mono text-xs text-sky-800 font-medium">
                      ⇒ {item.derivedFact}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Backward Chaining Proof Goal */}
          <section className="xl:col-span-6 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Backward Chaining Goal Prover</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Select a target conclusion and inspect the recursive unification proof tree.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="bc-query" className="text-xs text-slate-600">
                  Goal Query:
                </label>
                <select
                  id="bc-query"
                  value={queryPreset}
                  onChange={(e) => setQueryPreset(e.target.value)}
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900"
                >
                  {queryOptions.map((q) => (
                    <option key={q.value} value={q.value}>
                      {q.label}
                    </option>
                  ))}
                </select>
              </div>
              {proofTree && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md overflow-x-auto">
                  <ProofTreeView node={proofTree} />
                </div>
              )}
            </div>

            {/* Rule Knowledge Base Reference */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200">
                <h3 className="text-xs font-semibold text-slate-900">First-Order Rule Base ({LOGIC_RULES.length} rules)</h3>
              </div>
              <div className="max-h-[210px] overflow-y-auto aegis-scroll divide-y divide-slate-100">
                {LOGIC_RULES.map((r) => (
                  <div key={r.id} className="px-4 py-2 text-xs">
                    <span className="font-semibold text-slate-800 mr-1.5">{r.id}:</span>
                    <span className="font-mono text-[11px] text-slate-600">
                      {r.premises.map((p) => `${p.predicate}(${p.args.join(',')})`).join(' ∧ ')} →{' '}
                      <strong className="text-slate-900">
                        {r.conclusion.predicate}({r.conclusion.args.join(',')})
                      </strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* MODULE VI: Knowledge Representation — Ontology & Minsky Frames */}
      {subTab === 'knowledge' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Ontology Class Hierarchy */}
          <section className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Domain Ontology Hierarchy</h2>
            <div className="text-xs space-y-3">
              <p className="font-semibold text-slate-900">{ONTOLOGY_TREE.label}</p>
              {ONTOLOGY_TREE.children.map((branch) => (
                <div key={branch.label} className="ml-4 pl-3 border-l border-slate-200 space-y-1.5">
                  <p className="font-medium text-sky-900">{branch.label} <span className="text-slate-400 font-normal">is-a Entity</span></p>
                  {branch.children.map((leaf) => (
                    <div key={leaf.label} className="ml-3 pl-2.5 border-l border-slate-100 flex flex-col">
                      <span className="text-slate-800 font-medium">{leaf.label}</span>
                      <span className="text-[11px] text-slate-500 font-mono">{leaf.note}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>

          {/* Frame Browser */}
          <section className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Knowledge Frames Inspector</h2>
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
                {(['All', 'Incident', 'Vehicle', 'Location'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setFrameCategory(cat)}
                    className={`px-2.5 py-1 text-xs rounded transition-colors ${
                      frameCategory === cat ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-200">
              <div className="md:col-span-5 max-h-[380px] overflow-y-auto aegis-scroll divide-y divide-slate-100">
                {filteredFrames.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSelectedFrameId(f.id)}
                    className={`w-full text-left px-4 py-2.5 text-xs transition-colors ${
                      selectedFrame?.id === f.id ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-medium text-slate-900 truncate">{f.label}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{f.parentClass}</p>
                  </button>
                ))}
              </div>

              <div className="md:col-span-7 p-4">
                {selectedFrame ? (
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{selectedFrame.label}</h3>
                    <p className="text-xs text-slate-500 mt-0.5 mb-3">Frame Class: {selectedFrame.parentClass}</p>
                    <table className="w-full text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-1.5 text-left font-medium">Slot</th>
                          <th className="py-1.5 text-left font-medium">Value</th>
                          <th className="py-1.5 text-left font-medium">Type / Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedFrame.slots.map((s) => (
                          <tr key={s.name}>
                            <td className="py-2 font-mono text-slate-700">{s.name}</td>
                            <td className="py-2 font-medium text-slate-900">{s.value}</td>
                            <td className="py-2 text-slate-500">
                              {s.type}
                              {s.inheritedFrom && ` · from ${s.inheritedFrom}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">Select a knowledge frame to inspect its slots.</p>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
