import { useMemo, useState } from 'react';
import { PEAS_SPEC } from '../ai/agent';
import {
  FEATURE_LABELS,
  TREE_FEATURES,
  classifyWithTree,
  computeEntropy,
  computeInfoGain,
  evaluateModel,
} from '../ai/learning';
import type {
  DecisionTreeNode,
  IncidentType,
  PriorityLevel,
  TrainingRecord,
} from '../types/aegis';
import { PRIORITY_META } from './uiHelpers';

interface LearningLabViewProps {
  trainingData: TrainingRecord[];
  tree: DecisionTreeNode;
  onAddTrainingRecord: (record: Omit<TrainingRecord, 'id'>) => void;
  onResetTrainingData: () => void;
}

const MODULE_MAPPING = [
  { mod: 'Module I', title: 'Introduction to AI', tech: 'Model-Based Utility Agent (PEAS)', where: 'Command Center & Agent Trace' },
  { mod: 'Module II', title: 'Uninformed Search', tech: 'Uniform Cost Search (UCS) & DLS', where: 'Pathfinding Lab (live comparison)' },
  { mod: 'Module III', title: 'Informed Search', tech: 'A* Search (admissible h) & Greedy Best-First', where: 'City Map Routes & Pathfinding Lab' },
  { mod: 'Module IV', title: 'Optimal Decisions', tech: 'CSP Backtracking, MRV & Forward Checking', where: 'Allocation & Logic → CSP Tab' },
  { mod: 'Module V', title: 'Logical Inferences', tech: 'FOL Forward & Backward Chaining with Unification', where: 'Allocation & Logic → Logic Tab' },
  { mod: 'Module VI', title: 'Knowledge Representation', tech: 'Domain Ontology & Minsky Frames', where: 'Allocation & Logic → Frames Tab' },
  { mod: 'Module VII', title: 'State Space Planning', tech: 'HTN / STRIPS Actions & Dynamic Replanning', where: 'Planning & Risk → Mission Plan' },
  { mod: 'Module VIII', title: 'Uncertainty in AI', tech: '10-Node Bayesian Network (Exact Inference)', where: 'Planning & Risk → Risk DAG' },
  { mod: 'Module IX', title: 'Learning Agents', tech: 'ID3 Decision Tree (Entropy / IG) & k-NN', where: 'Learning & Lab (active view)' },
];

function TreeNodeBranch({
  node,
  edgeLabel,
  activeIds,
  depth = 0,
}: {
  node: DecisionTreeNode;
  edgeLabel?: string;
  activeIds: Set<string>;
  depth?: number;
}) {
  const isActive = activeIds.has(node.id);
  const children = node.children ? Object.entries(node.children) : [];

  return (
    <div className={depth > 0 ? 'relative pl-6 pt-1.5' : ''}>
      {depth > 0 && (
        <span
          aria-hidden="true"
          className="absolute left-2 top-0 bottom-0 w-px bg-slate-200"
        />
      )}
      {depth > 0 && (
        <span
          aria-hidden="true"
          className="absolute left-2 top-5 w-4 h-px bg-slate-200"
        />
      )}

      <div className="flex flex-wrap items-center gap-2 py-1">
        {edgeLabel && (
          <span
            className={`text-[11px] font-mono px-1.5 py-0.5 rounded border ${
              isActive
                ? 'bg-sky-100 border-sky-300 text-sky-900 font-semibold'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            = {edgeLabel}
          </span>
        )}
        <div
          className={`inline-flex flex-wrap items-baseline gap-2.5 px-3 py-1.5 rounded-md border text-xs transition-colors ${
            isActive
              ? 'border-sky-600 bg-sky-50'
              : node.isLeaf
                ? 'border-slate-200 bg-white'
                : 'border-slate-300 bg-slate-50'
          }`}
        >
          {node.isLeaf ? (
            <>
              <span className={`font-semibold ${PRIORITY_META[node.label ?? 'P2'].textClass}`}>
                Predict {node.label}
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                n={node.sampleCount} · {Math.round((node.confidence ?? 0) * 100)}% conf
              </span>
            </>
          ) : (
            <>
              <span className="font-semibold text-slate-900">
                {node.feature ? FEATURE_LABELS[node.feature] : 'Split'}
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                H={node.entropy.toFixed(2)} · IG={(node.infoGain ?? 0).toFixed(2)} · n={node.sampleCount}
              </span>
            </>
          )}
        </div>
      </div>

      {!node.isLeaf && children.length > 0 && (
        <div className="mt-0.5">
          {children.map(([val, child]) => (
            <TreeNodeBranch
              key={child.id}
              node={child}
              edgeLabel={val}
              activeIds={activeIds}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function LearningLabView({
  trainingData,
  tree,
  onAddTrainingRecord,
  onResetTrainingData,
}: LearningLabViewProps) {
  const [sample, setSample] = useState<Omit<TrainingRecord, 'id' | 'label'>>({
    incidentType: 'fire',
    casualtyRisk: 'high',
    weatherSeverity: 'moderate',
    infrastructureImpact: 'high',
    responseDelay: 'moderate',
  });
  const [feedbackLabel, setFeedbackLabel] = useState<PriorityLevel>('P1');
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const rootEntropy = useMemo(() => computeEntropy(trainingData), [trainingData]);
  const featureGains = useMemo(
    () =>
      TREE_FEATURES.map((f) => ({
        feature: f,
        label: FEATURE_LABELS[f],
        gain: computeInfoGain(trainingData, f),
      })).sort((a, b) => b.gain - a.gain),
    [trainingData],
  );
  const metrics = useMemo(() => evaluateModel(trainingData), [trainingData]);
  const prediction = useMemo(
    () => classifyWithTree(tree, sample, trainingData),
    [tree, sample, trainingData],
  );
  const activeNodeIds = useMemo(
    () => new Set(prediction.trace.map((t) => t.nodeId)),
    [prediction],
  );

  const handleRetrainAdd = () => {
    onAddTrainingRecord({ ...sample, label: feedbackLabel });
    setSavedNote(`Added example labeled ${feedbackLabel}. Tree retrained on ${trainingData.length + 1} records.`);
    window.setTimeout(() => setSavedNote(null), 4000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Learning Agents & Curriculum Map
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Module IX · ID3 Decision Tree ({trainingData.length} records, H={rootEntropy.toFixed(3)}) & k-NN classifier + Modules I–IX reference.
          </p>
        </div>

        <button
          onClick={onResetTrainingData}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap self-start md:self-auto"
        >
          Reset Training Dataset
        </button>
      </div>

      {/* Classifier Tester + Information Gain */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Live Priority Classifier</h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label htmlFor="cls-type" className="block text-slate-600 mb-1">Incident Type</label>
              <select
                id="cls-type"
                value={sample.incidentType}
                onChange={(e) => setSample({ ...sample, incidentType: e.target.value as IncidentType })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                <option value="fire">Fire</option>
                <option value="flood">Flood</option>
                <option value="earthquake">Earthquake</option>
                <option value="accident">Road Accident</option>
              </select>
            </div>
            <div>
              <label htmlFor="cls-casualty" className="block text-slate-600 mb-1">Casualty Risk</label>
              <select
                id="cls-casualty"
                value={sample.casualtyRisk}
                onChange={(e) => setSample({ ...sample, casualtyRisk: e.target.value as TrainingRecord['casualtyRisk'] })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label htmlFor="cls-infra" className="block text-slate-600 mb-1">Infrastructure Impact</label>
              <select
                id="cls-infra"
                value={sample.infrastructureImpact}
                onChange={(e) => setSample({ ...sample, infrastructureImpact: e.target.value as TrainingRecord['infrastructureImpact'] })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label htmlFor="cls-weather" className="block text-slate-600 mb-1">Weather Severity</label>
              <select
                id="cls-weather"
                value={sample.weatherSeverity}
                onChange={(e) => setSample({ ...sample, weatherSeverity: e.target.value as TrainingRecord['weatherSeverity'] })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
              </select>
            </div>
            <div className="col-span-2">
              <label htmlFor="cls-delay" className="block text-slate-600 mb-1">Response Delay</label>
              <select
                id="cls-delay"
                value={sample.responseDelay}
                onChange={(e) => setSample({ ...sample, responseDelay: e.target.value as TrainingRecord['responseDelay'] })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                <option value="short">Short</option>
                <option value="moderate">Moderate</option>
                <option value="long">Long</option>
              </select>
            </div>
          </div>

          {/* Prediction Result */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-slate-500">ID3 Prediction</span>
              <span className={`text-sm font-semibold ${PRIORITY_META[prediction.label].textClass}`} data-testid="id3-prediction">
                {PRIORITY_META[prediction.label].label} ({Math.round(prediction.confidence * 100)}%)
              </span>
            </div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-slate-500">k-NN (k=5) Cross-Check</span>
              <span className="font-medium text-slate-800">{PRIORITY_META[prediction.knnPrediction].label}</span>
            </div>
            <div className="text-[11px] font-mono text-slate-600 pt-1">
              Path: {prediction.trace.map((t) => `${t.question}=${t.answer}`).join(' → ') || 'Root'}
            </div>
          </div>

          {/* Human-in-the-loop Feedback Retraining */}
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <p className="text-xs font-medium text-slate-700">Add Labeled Example & Retrain</p>
            <div className="flex items-center gap-2">
              <select
                aria-label="Correct priority label"
                value={feedbackLabel}
                onChange={(e) => setFeedbackLabel(e.target.value as PriorityLevel)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="P1">P1 Critical</option>
                <option value="P2">P2 High</option>
                <option value="P3">P3 Moderate</option>
              </select>
              <button
                onClick={handleRetrainAdd}
                className="flex-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
              >
                Retrain Model
              </button>
            </div>
            {savedNote && <p className="text-xs text-emerald-700 font-medium">{savedNote}</p>}
          </div>
        </section>

        {/* Information Gain & Evaluation Matrix */}
        <section className="xl:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">
              Information Gain per Attribute (Root Entropy H = {rootEntropy.toFixed(3)})
            </h2>
            <div className="space-y-2.5">
              {featureGains.map((fg) => (
                <div key={fg.feature} className="text-xs">
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-slate-800">{fg.label}</span>
                    <span className="font-mono tabular-nums text-slate-600">{fg.gain.toFixed(4)} bits</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-700 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, (fg.gain / Math.max(0.01, rootEntropy)) * 100 * 1.4)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900">Holdout Confusion Matrix</h2>
              <span className="text-xs font-mono text-slate-700 tabular-nums">
                Accuracy <strong>{(metrics.accuracy * 100).toFixed(1)}%</strong> ({metrics.trainSize} train / {metrics.testSize} test)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-center tabular-nums">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-1.5 text-left font-medium">Actual \ Pred</th>
                    <th className="py-1.5 font-medium">P1</th>
                    <th className="py-1.5 font-medium">P2</th>
                    <th className="py-1.5 font-medium">P3</th>
                    <th className="py-1.5 text-right font-medium">Precision</th>
                    <th className="py-1.5 text-right font-medium">Recall</th>
                    <th className="py-1.5 text-right font-medium">F1</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(['P1', 'P2', 'P3'] as PriorityLevel[]).map((lvl) => (
                    <tr key={lvl}>
                      <td className="py-2 text-left font-semibold text-slate-900">{lvl}</td>
                      {(['P1', 'P2', 'P3'] as PriorityLevel[]).map((pred) => (
                        <td
                          key={pred}
                          className={`py-2 font-mono ${
                            lvl === pred ? 'font-bold text-emerald-700 bg-emerald-50/50' : 'text-slate-600'
                          }`}
                        >
                          {metrics.matrix[lvl][pred]}
                        </td>
                      ))}
                      <td className="py-2 text-right font-mono">{metrics.perClass[lvl].precision.toFixed(2)}</td>
                      <td className="py-2 text-right font-mono">{metrics.perClass[lvl].recall.toFixed(2)}</td>
                      <td className="py-2 text-right font-mono font-medium">{metrics.perClass[lvl].f1.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* Rendered Decision Tree Structure */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Learned ID3 Decision Tree (depth ≤ 3)</h2>
          <span className="text-xs text-slate-500">Highlighted nodes trace current test sample</span>
        </div>
        <div className="p-4 overflow-x-auto aegis-scroll">
          <TreeNodeBranch node={tree} activeIds={activeNodeIds} />
        </div>
      </section>

      {/* Module I PEAS Specification + Full Modules I-IX Mapping */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs">
          <h2 className="text-sm font-semibold text-slate-900">Module I · PEAS Agent Specification</h2>
          <p className="text-slate-600">
            <strong className="text-slate-900">Architecture:</strong> {PEAS_SPEC.agentType}
          </p>
          <p className="text-slate-600">
            <strong className="text-slate-900">Performance:</strong> {PEAS_SPEC.performance}
          </p>
          <p className="text-slate-600">
            <strong className="text-slate-900">Environment:</strong> {PEAS_SPEC.environment}
          </p>
          <p className="text-slate-600">
            <strong className="text-slate-900">Actuators:</strong> {PEAS_SPEC.actuators}
          </p>
          <p className="text-slate-600">
            <strong className="text-slate-900">Sensors:</strong> {PEAS_SPEC.sensors}
          </p>
          <div className="pt-2 border-t border-slate-100">
            <p className="font-semibold text-slate-900 mb-1">Ethical Safeguards</p>
            <ul className="list-disc list-inside space-y-1 text-slate-600">
              {PEAS_SPEC.ethics.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Modules I–IX Integration Matrix</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-4 font-medium">Module</th>
                  <th className="py-2 px-4 font-medium">Implemented Technique</th>
                  <th className="py-2 px-4 font-medium">Where Demonstrated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {MODULE_MAPPING.map((m) => (
                  <tr key={m.mod}>
                    <td className="py-2 px-4 font-medium text-slate-900 whitespace-nowrap">{m.mod}</td>
                    <td className="py-2 px-4 text-slate-700">{m.tech}</td>
                    <td className="py-2 px-4 text-slate-500">{m.where}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
