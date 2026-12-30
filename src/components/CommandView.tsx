import { useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Plus,
  Ban,
  CheckCircle2,
  AlertTriangle,
  FastForward,
} from 'lucide-react';
import { CITY_EDGES, NODE_BY_ID, SCENARIO_PRESETS } from '../data/cityGraph';
import type {
  AgentLogEntry,
  BayesInferenceResult,
  EmergencyUnit,
  EnvironmentConditions,
  Incident,
  IncidentType,
  MissionPlan,
  ScenarioPreset,
} from '../types/aegis';
import CityMap from './CityMap';
import {
  INCIDENT_META,
  PRIORITY_META,
  UNIT_STATUS_LABEL,
  UNIT_TYPE_META,
  formatSimClock,
} from './uiHelpers';

interface CommandViewProps {
  incidents: Incident[];
  units: EmergencyUnit[];
  blockedEdgeIds: string[];
  bayes: BayesInferenceResult;
  env: EnvironmentConditions;
  plans: Record<string, MissionPlan>;
  agentLogs: AgentLogEntry[];
  activePreset: ScenarioPreset['id'];
  simTime: number;
  isPlaying: boolean;
  selectedIncidentId: string | null;
  onSelectIncident: (id: string | null) => void;
  onSelectPreset: (id: ScenarioPreset['id']) => void;
  onTogglePlay: () => void;
  onStepSim: () => void;
  onReset: () => void;
  onToggleEdgeBlock: (edgeId: string) => void;
  onToggleUnitDisabled: (unitId: string) => void;
  onSpawnIncident: (nodeId: string, type: IncidentType, severity: number) => void;
  onRunAgentCycle: () => void;
  onToggleEnv: (key: keyof EnvironmentConditions) => void;
  onJumpToView: (view: 'pathfinding' | 'logic' | 'planning' | 'learning') => void;
}

export default function CommandView({
  incidents,
  units,
  blockedEdgeIds,
  bayes,
  env,
  plans,
  agentLogs,
  activePreset,
  simTime,
  isPlaying,
  selectedIncidentId,
  onSelectIncident,
  onSelectPreset,
  onTogglePlay,
  onStepSim,
  onReset,
  onToggleEdgeBlock,
  onToggleUnitDisabled,
  onSpawnIncident,
  onRunAgentCycle,
  onToggleEnv,
  onJumpToView,
}: CommandViewProps) {
  const [rightTab, setRightTab] = useState<'incidents' | 'fleet' | 'log'>('incidents');
  const [interactionMode, setInteractionMode] = useState<'inspect' | 'block_road' | 'spawn_incident'>('inspect');
  const [spawnType, setSpawnType] = useState<IncidentType>('fire');
  const [showRiskOverlay, setShowRiskOverlay] = useState(true);
  const [showHazards, setShowHazards] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const activeIncidents = incidents.filter((i) => i.status !== 'resolved');
  const resolvedCount = incidents.length - activeIncidents.length;
  const livesStabilized = incidents
    .filter((i) => i.status === 'resolved')
    .reduce((sum, i) => sum + i.affectedPeople, 0);
  const enRouteUnits = units.filter((u) => u.etaMinutes > 0 && u.status !== 'disabled');
  const avgEta =
    enRouteUnits.length > 0
      ? (enRouteUnits.reduce((s, u) => s + u.etaMinutes, 0) / enRouteUnits.length).toFixed(1)
      : '—';

  const selectedIncident = incidents.find((i) => i.id === selectedIncidentId) ?? activeIncidents[0] ?? null;
  const selectedUnit = selectedIncident
    ? units.find((u) => u.id === selectedIncident.assignedUnitId) ?? null
    : null;
  const selectedPlan = selectedIncident ? plans[selectedIncident.id] ?? null : null;

  const handleNodeClick = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    if (interactionMode === 'spawn_incident') {
      onSpawnIncident(nodeId, spawnType, spawnType === 'earthquake' ? 8 : 7);
      setInteractionMode('inspect');
      setRightTab('incidents');
    } else {
      const existing = incidents.find((i) => i.nodeId === nodeId && i.status !== 'resolved');
      if (existing) onSelectIncident(existing.id);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Context & Scenario Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Nexus Smart City Command
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            One Intelligence. Many Emergencies. Smarter Responses.
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            Clock {formatSimClock(simTime)}
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            Overall Risk {bayes.overallRiskScore}% ({bayes.riskLevel})
          </p>
        </div>

        {/* Scenario Segmented Selector */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="Emergency scenarios">
            {SCENARIO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                role="tab"
                aria-selected={activePreset === preset.id}
                onClick={() => onSelectPreset(preset.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activePreset === preset.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1.5">
            <button
              onClick={onTogglePlay}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              aria-label={isPlaying ? 'Pause simulation' : 'Start simulation'}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              onClick={onStepSim}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              aria-label="Advance simulation step"
            >
              <FastForward className="w-3.5 h-3.5" />
              Step
            </button>
            <button
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              aria-label="Reset scenario"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Main Two-Zone Command Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Interactive City Map Stage (8 cols) */}
        <div className="xl:col-span-8 space-y-3">
          {/* Map Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setInteractionMode(interactionMode === 'block_road' ? 'inspect' : 'block_road')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  interactionMode === 'block_road'
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Ban className="w-3.5 h-3.5" />
                {interactionMode === 'block_road' ? 'Blocking Roads' : 'Block Road'}
              </button>

              <button
                onClick={() => setInteractionMode(interactionMode === 'spawn_incident' ? 'inspect' : 'spawn_incident')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  interactionMode === 'spawn_incident'
                    ? 'bg-sky-700 text-white border-sky-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                {interactionMode === 'spawn_incident' ? 'Click Map to Spawn' : 'Add Incident'}
              </button>

              {interactionMode === 'spawn_incident' && (
                <select
                  aria-label="Incident type to spawn"
                  value={spawnType}
                  onChange={(e) => setSpawnType(e.target.value as IncidentType)}
                  className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
                >
                  <option value="fire">Fire</option>
                  <option value="flood">Flood</option>
                  <option value="earthquake">Earthquake</option>
                  <option value="accident">Road Accident</option>
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-slate-600">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showRiskOverlay}
                  onChange={(e) => setShowRiskOverlay(e.target.checked)}
                  className="accent-sky-700"
                />
                Risk Layer
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showHazards}
                  onChange={(e) => setShowHazards(e.target.checked)}
                  className="accent-sky-700"
                />
                Hazards
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="accent-sky-700"
                />
                Labels
              </label>
            </div>
          </div>

          <CityMap
            incidents={incidents}
            units={units}
            blockedEdgeIds={blockedEdgeIds}
            selectedIncidentId={selectedIncident?.id ?? null}
            selectedNodeId={selectedNodeId}
            highlightRouteEdgeIds={selectedUnit?.routeEdges ?? []}
            highlightRouteNodes={selectedUnit?.route ?? []}
            highlightRouteColor={selectedIncident ? INCIDENT_META[selectedIncident.type].color : '#0369A1'}
            showLabels={showLabels}
            showHazards={showHazards}
            showRiskOverlay={showRiskOverlay}
            floodRisk={bayes.posteriors.FloodRisk}
            fireRisk={bayes.posteriors.FireSpreadRisk}
            interactionMode={interactionMode}
            onToggleEdgeBlock={onToggleEdgeBlock}
            onSelectNode={handleNodeClick}
            onSelectIncident={(id) => {
              onSelectIncident(id);
              setRightTab('incidents');
            }}
            onSelectUnit={() => setRightTab('fleet')}
          />

          {/* Clean 4-Metric Horizontal KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="px-4 py-3">
              <p className="text-xs text-slate-500">Active Incidents</p>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-0.5" data-testid="metric-active-incidents">
                {activeIncidents.length}
                <span className="text-xs font-normal text-slate-500 ml-1.5">
                  {resolvedCount} resolved
                </span>
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-slate-500">Avg Response ETA</p>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-0.5" data-testid="metric-avg-eta">
                {avgEta}
                {avgEta !== '—' && <span className="text-xs font-normal text-slate-500 ml-1">min</span>}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-slate-500">Road Network</p>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-0.5" data-testid="metric-roads-blocked">
                {CITY_EDGES.length - blockedEdgeIds.length}
                <span className="text-xs font-normal text-slate-500 ml-1.5">
                  open · {blockedEdgeIds.length} blocked
                </span>
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-slate-500">Residents Stabilized</p>
              <p className="text-2xl font-semibold text-emerald-700 tabular-nums mt-0.5">
                {livesStabilized}
                <span className="text-xs font-normal text-slate-500 ml-1.5">
                  of {incidents.reduce((s, i) => s + i.affectedPeople, 0)}
                </span>
              </p>
            </div>
          </div>

          {/* Explainable AI Decision Summary */}
          {selectedIncident && (
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  Decision Rationale: {selectedIncident.title}
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {selectedIncident.id}
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  {PRIORITY_META[selectedIncident.priority].label}
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  {selectedUnit ? `${selectedUnit.callsign} (${selectedUnit.etaMinutes} min)` : 'Pending unit'}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                ID3 Decision Tree classified this event as <strong>{selectedIncident.priority}</strong> from casualty risk ({selectedIncident.casualtyRisk}) and infrastructure impact ({selectedIncident.infrastructureImpact}).{' '}
                {selectedUnit ? (
                  <>
                    CSP assigned <strong>{selectedUnit.callsign}</strong> along an A* optimal route via{' '}
                    <span className="font-mono text-slate-800">
                      {selectedUnit.route.map((id) => NODE_BY_ID[id]?.shortLabel ?? id).join(' → ') || NODE_BY_ID[selectedIncident.nodeId]?.shortLabel}
                    </span>{' '}
                    (cost {selectedUnit.routeCost}).
                  </>
                ) : (
                  'No compatible standby unit is currently reachable; disable fewer units or wait for completion.'
                )}{' '}
                {selectedPlan?.replanned && (
                  <span className="text-amber-800 font-medium">
                    Route dynamically replanned around active road closures.
                  </span>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-4 mt-2.5 pt-2.5 border-t border-slate-100 text-xs">
                <button
                  onClick={() => onJumpToView('pathfinding')}
                  className="text-sky-700 hover:text-sky-900 font-medium whitespace-nowrap"
                >
                  Inspect A* vs UCS search →
                </button>
                <button
                  onClick={() => onJumpToView('logic')}
                  className="text-sky-700 hover:text-sky-900 font-medium whitespace-nowrap"
                >
                  View CSP & logic proof →
                </button>
                <button
                  onClick={() => onJumpToView('planning')}
                  className="text-sky-700 hover:text-sky-900 font-medium whitespace-nowrap"
                >
                  Open mission plan & risk DAG →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Operational Console (4 cols) */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex border-b border-slate-200" role="tablist" aria-label="Operations panel">
            {(
              [
                { id: 'incidents', label: `Incidents (${activeIncidents.length})` },
                { id: 'fleet', label: `Units (${units.filter((u) => u.status !== 'disabled').length})` },
                { id: 'log', label: `Trace (${agentLogs.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={rightTab === tab.id}
                onClick={() => setRightTab(tab.id)}
                className={`flex-1 py-2.5 px-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  rightTab === tab.id
                    ? 'border-sky-700 text-sky-900 bg-sky-50/40'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Environment Condition Quick Toggles */}
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
            <p className="text-[11px] font-medium text-slate-500 mb-1.5">Live Environment Signals</p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              {(
                [
                  ['heavyRain', 'Heavy Rain'],
                  ['highWind', 'High Wind'],
                  ['seismicActivity', 'Seismic Wave'],
                  ['peakTraffic', 'Peak Traffic'],
                ] as Array<[keyof EnvironmentConditions, string]>
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={env[key]}
                    onChange={() => onToggleEnv(key)}
                    className="accent-sky-700"
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          {/* Tab Panels */}
          <div className="max-h-[455px] overflow-y-auto aegis-scroll divide-y divide-slate-100">
            {rightTab === 'incidents' &&
              (incidents.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No incidents reported. Click Add Incident to simulate a new emergency.
                </div>
              ) : (
                incidents.map((inc) => {
                  const meta = INCIDENT_META[inc.type];
                  const node = NODE_BY_ID[inc.nodeId];
                  const assignedUnit = units.find((u) => u.id === inc.assignedUnitId);
                  const isSelected = selectedIncident?.id === inc.id;
                  return (
                    <button
                      key={inc.id}
                      onClick={() => onSelectIncident(inc.id)}
                      className={`w-full text-left px-3.5 py-3 transition-colors ${
                        isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900 leading-snug">
                          {inc.title}
                        </span>
                        <span className={`text-xs shrink-0 tabular-nums ${PRIORITY_META[inc.priority].textClass}`}>
                          {inc.priority}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 tabular-nums">
                        {meta.label}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        {node?.shortLabel ?? inc.nodeId}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        {inc.affectedPeople} affected
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        Sev {inc.severity}/10
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-2 text-xs">
                        {inc.status === 'resolved' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Resolved
                          </span>
                        ) : assignedUnit ? (
                          <span className="text-slate-700 tabular-nums">
                            {assignedUnit.callsign} · {UNIT_STATUS_LABEL[assignedUnit.status]}
                            {assignedUnit.status === 'en_route' && ` · ${assignedUnit.etaMinutes} min`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Awaiting dispatch
                          </span>
                        )}
                        {inc.status === 'in_progress' && (
                          <span className="font-mono text-[11px] text-emerald-700 tabular-nums">
                            {Math.round(inc.progress)}%
                          </span>
                        )}
                      </div>
                      {inc.status === 'in_progress' && (
                        <div className="w-full h-1 bg-slate-100 rounded-full mt-1.5 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 transition-all duration-200"
                            style={{ width: `${Math.min(100, inc.progress)}%` }}
                          />
                        </div>
                      )}
                    </button>
                  );
                })
              ))}

            {rightTab === 'fleet' &&
              units.map((u) => {
                const tMeta = UNIT_TYPE_META[u.type];
                const node = NODE_BY_ID[u.currentNodeId];
                const isDisabled = u.status === 'disabled';
                return (
                  <div key={u.id} className="px-3.5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">{u.callsign}</span>
                        <span className="text-xs text-slate-500">{tMeta.label}</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                        {UNIT_STATUS_LABEL[u.status]}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        {node?.shortLabel ?? u.currentNodeId}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        Fuel {Math.round(u.fuelPct)}%
                      </p>
                    </div>
                    <button
                      onClick={() => onToggleUnitDisabled(u.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                        isDisabled
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {isDisabled ? 'Restore' : 'Disable'}
                    </button>
                  </div>
                );
              })}

            {rightTab === 'log' &&
              (agentLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Run an AI Cycle to observe Perceive, Risk, Classify, Infer, Allocate, Route, and Plan decisions.
                </div>
              ) : (
                agentLogs.map((entry) => (
                  <div key={entry.id} className="px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-800">
                        {entry.stage}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        <span className="font-normal text-sky-700">{entry.moduleRef}</span>
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {formatSimClock(entry.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{entry.message}</p>
                  </div>
                ))
              ))}
          </div>

          {/* Quick Blocked Roads Summary Footer */}
          <div className="px-3.5 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 tabular-nums">
              {blockedEdgeIds.length === 0
                ? 'All corridors open'
                : `${blockedEdgeIds.length} road${blockedEdgeIds.length === 1 ? '' : 's'} closed`}
            </span>
            <div className="flex items-center gap-3">
              {blockedEdgeIds.length > 0 && (
                <button
                  onClick={() => blockedEdgeIds.forEach((id) => onToggleEdgeBlock(id))}
                  className="text-sky-700 hover:text-sky-900 font-medium whitespace-nowrap"
                >
                  Reopen all
                </button>
              )}
              <button
                onClick={onRunAgentCycle}
                className="text-slate-900 hover:text-sky-800 font-medium whitespace-nowrap"
              >
                Re-optimize
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
