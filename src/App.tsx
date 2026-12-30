import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { runAutonomousAgentCycle } from './ai/agent';
import { inferBayesianNetwork } from './ai/bayesian';
import { INITIAL_TRAINING_DATA, trainDecisionTree } from './ai/learning';
import { clonePreset, createInitialUnits, EDGE_BY_ID, NODE_BY_ID } from './data/cityGraph';
import type {
  AgentLogEntry,
  BayesEvidence,
  BayesNodeId,
  CspResult,
  EmergencyUnit,
  EnvironmentConditions,
  Incident,
  IncidentType,
  MissionPlan,
  NavView,
  ScenarioPreset,
  TrainingRecord,
} from './types/aegis';
import CommandView from './components/CommandView';
import PathfindingView from './components/PathfindingView';
import LogicCspView from './components/LogicCspView';
import PlanningRiskView from './components/PlanningRiskView';
import LearningLabView from './components/LearningLabView';
import City3DView from './components/City3DView';
import RealMapView from './components/RealMapView';
import DeepResearchView from './components/DeepResearchView';

const STORAGE_KEY = 'aegis_training_data_v1';

const NAV_ITEMS: Array<{ id: NavView; label: string }> = [
  { id: 'command', label: 'Command' },
  { id: 'pathfinding', label: 'Pathfinding' },
  { id: 'logic', label: 'Allocation' },
  { id: 'planning', label: 'Planning' },
  { id: 'learning', label: 'Learning' },
  { id: 'city3d', label: '3D Twin' },
  { id: 'livemap', label: 'Live Map' },
  { id: 'research', label: 'Research' },
];

function loadTrainingData(): TrainingRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_TRAINING_DATA;
    const parsed = JSON.parse(raw) as TrainingRecord[];
    if (Array.isArray(parsed) && parsed.length >= INITIAL_TRAINING_DATA.length) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return INITIAL_TRAINING_DATA;
}

function getInitialView(): NavView {
  const params = new URLSearchParams(window.location.search);
  const v = params.get('view') as NavView | null;
  if (v && NAV_ITEMS.some((n) => n.id === v)) return v;
  return 'command';
}

export default function App() {
  const [activeView, setActiveView] = useState<NavView>(getInitialView);
  const [activePreset, setActivePreset] = useState<ScenarioPreset['id']>('baseline');
  const [trainingData, setTrainingData] = useState<TrainingRecord[]>(loadTrainingData);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [cycleNotice, setCycleNotice] = useState<string | null>(null);
  const cycleNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuota);
      if (cycleNoticeTimerRef.current) window.clearTimeout(cycleNoticeTimerRef.current);
    };
  }, []);

  const tree = useMemo(() => trainDecisionTree(trainingData), [trainingData]);

  // Core simulation state initialized synchronously from Baseline preset
  const initialScenario = useMemo(() => clonePreset('baseline'), []);
  const [incidents, setIncidents] = useState<Incident[]>(initialScenario.incidents);
  const [units, setUnits] = useState<EmergencyUnit[]>(() => createInitialUnits());
  const [blockedEdgeIds, setBlockedEdgeIds] = useState<string[]>(initialScenario.blockedEdgeIds);
  const [evidence, setEvidence] = useState<BayesEvidence>(initialScenario.evidence);
  const [simTime, setSimTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(
    initialScenario.incidents[0]?.id ?? null,
  );
  const [agentLogs, setAgentLogs] = useState<AgentLogEntry[]>([]);
  const [plans, setPlans] = useState<Record<string, MissionPlan>>({});
  const [csp, setCsp] = useState<CspResult>({
    assignments: [],
    unassignedIncidents: [],
    backtracks: 0,
    nodesVisited: 0,
    totalEtaMinutes: 0,
    domainCounts: {},
    trace: [],
    satisfied: true,
  });

  const env: EnvironmentConditions = useMemo(
    () => ({
      heavyRain: evidence.HeavyRain === true,
      highWind: evidence.HighWind === true,
      seismicActivity: evidence.SeismicActivity === true,
      peakTraffic: evidence.PeakTraffic === true,
    }),
    [evidence],
  );

  const bayes = useMemo(() => inferBayesianNetwork(evidence), [evidence]);

  const executeAgentCycle = useCallback(
    (overrides?: {
      incidents?: Incident[];
      units?: EmergencyUnit[];
      blockedEdgeIds?: string[];
      evidence?: BayesEvidence;
      simTime?: number;
      isReplan?: boolean;
      replanReason?: string;
    }) => {
      const nextInc = overrides?.incidents ?? incidents;
      const nextUnits = overrides?.units ?? units;
      const nextBlocked = overrides?.blockedEdgeIds ?? blockedEdgeIds;
      const nextEv = overrides?.evidence ?? evidence;
      const nextTime = overrides?.simTime ?? simTime;
      const nextEnv: EnvironmentConditions = {
        heavyRain: nextEv.HeavyRain === true,
        highWind: nextEv.HighWind === true,
        seismicActivity: nextEv.SeismicActivity === true,
        peakTraffic: nextEv.PeakTraffic === true,
      };

      const output = runAutonomousAgentCycle({
        incidents: nextInc,
        units: nextUnits,
        blockedEdgeIds: nextBlocked,
        evidence: nextEv,
        env: nextEnv,
        tree,
        trainingData,
        simTime: nextTime,
        isReplan: overrides?.isReplan,
        replanReason: overrides?.replanReason,
      });

      setIncidents(output.updatedIncidents);
      setUnits(output.updatedUnits);
      setPlans(output.plans);
      setCsp(output.csp);
      setAgentLogs((prev) => [...output.logEntries, ...prev].slice(0, 60));
      return output;
    },
    [incidents, units, blockedEdgeIds, evidence, simTime, tree, trainingData],
  );

  const handleManualAiCycle = useCallback(() => {
    const output = executeAgentCycle({
      replanReason: 'Manual full AI optimization requested',
    });
    const activeTotal = output.updatedIncidents.filter((i) => i.status !== 'resolved').length;
    setCycleNotice(`Updated · ${output.csp.assignments.length}/${activeTotal} routed`);
    if (cycleNoticeTimerRef.current) window.clearTimeout(cycleNoticeTimerRef.current);
    cycleNoticeTimerRef.current = window.setTimeout(() => setCycleNotice(null), 2600);
  }, [executeAgentCycle]);

  // Run initial AI cycle once on mount so the Command Center is immediately populated and live
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    executeAgentCycle({
      incidents: initialScenario.incidents,
      units: createInitialUnits(),
      blockedEdgeIds: initialScenario.blockedEdgeIds,
      evidence: initialScenario.evidence,
      simTime: 0,
    });
  }, [executeAgentCycle, initialScenario]);

  // Persist training data feedback
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trainingData));
    } catch {
      // ignore storage errors
    }
  }, [trainingData]);

  // Simulation step advancing moving units and on-scene operations
  const stepSimulation = useCallback(() => {
    setSimTime((t) => t + 2);

    const completedIncidentIds = new Set<string>();

    setUnits((prevUnits) =>
      prevUnits.map((u) => {
        if (u.status === 'en_route' && u.route.length >= 2) {
          const segIdx = u.routeSegmentIndex;
          const fromId = u.route[segIdx];
          const toId = u.route[segIdx + 1];
          const fromNode = NODE_BY_ID[fromId];
          const toNode = NODE_BY_ID[toId];
          if (!fromNode || !toNode) return u;

          const nextProg = u.segmentProgress + 0.34;
          const nextFuel = Math.max(12, u.fuelPct - 0.15);
          if (nextProg >= 1) {
            // Reached next node in route
            if (segIdx + 1 >= u.route.length - 1) {
              return {
                ...u,
                currentNodeId: toId,
                x: toNode.x,
                y: toNode.y,
                routeSegmentIndex: segIdx + 1,
                segmentProgress: 0,
                status: 'operating',
                etaMinutes: 0,
                fuelPct: nextFuel,
              };
            }
            return {
              ...u,
              currentNodeId: toId,
              x: toNode.x,
              y: toNode.y,
              routeSegmentIndex: segIdx + 1,
              segmentProgress: 0,
              etaMinutes: Number(Math.max(0.5, u.etaMinutes - 0.6).toFixed(1)),
              fuelPct: nextFuel,
            };
          }

          return {
            ...u,
            x: fromNode.x + (toNode.x - fromNode.x) * nextProg,
            y: fromNode.y + (toNode.y - fromNode.y) * nextProg,
            segmentProgress: nextProg,
            etaMinutes: Number(Math.max(0.4, u.etaMinutes - 0.2).toFixed(1)),
            fuelPct: nextFuel,
          };
        }
        return u;
      }),
    );

    setIncidents((prevInc) =>
      prevInc.map((inc) => {
        if (inc.status === 'resolved') return inc;
        const unit = units.find((u) => u.id === inc.assignedUnitId);
        if (!unit) return inc;
        if (unit.status === 'operating' || (unit.status === 'en_route' && unit.currentNodeId === inc.nodeId)) {
          const nextProgress = Math.min(100, inc.progress + 12);
          if (nextProgress >= 100) {
            completedIncidentIds.add(inc.id);
            return { ...inc, progress: 100, status: 'resolved' };
          }
          return { ...inc, status: 'in_progress', progress: nextProgress };
        }
        return inc;
      }),
    );

    if (completedIncidentIds.size > 0) {
      setUnits((prev) =>
        prev.map((u) =>
          u.assignedIncidentId && completedIncidentIds.has(u.assignedIncidentId)
            ? { ...u, status: 'standby', assignedIncidentId: null, route: [], routeEdges: [], etaMinutes: 0 }
            : u,
        ),
      );
      setAgentLogs((prev) => [
        {
          id: `LOG-DONE-${Date.now()}`,
          timestamp: simTime + 2,
          stage: 'Act' as const,
          moduleRef: 'Module VII',
          message: `Completed rescue mission for ${Array.from(completedIncidentIds).join(', ')}. Unit returned to standby.`,
        },
        ...prev,
      ].slice(0, 60));
    }
  }, [units, simTime]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(stepSimulation, 600);
    return () => window.clearInterval(timer);
  }, [isPlaying, stepSimulation]);

  // Handlers
  const handleSelectPreset = (presetId: ScenarioPreset['id']) => {
    setIsPlaying(false);
    setActivePreset(presetId);
    const loaded = clonePreset(presetId);
    const freshUnits = createInitialUnits();
    setSimTime(0);
    setBlockedEdgeIds(loaded.blockedEdgeIds);
    setEvidence(loaded.evidence);
    setSelectedIncidentId(loaded.incidents[0]?.id ?? null);
    executeAgentCycle({
      incidents: loaded.incidents,
      units: freshUnits,
      blockedEdgeIds: loaded.blockedEdgeIds,
      evidence: loaded.evidence,
      simTime: 0,
      replanReason: `Loaded scenario: ${loaded.preset.name}`,
    });
  };

  const handleToggleEdgeBlock = (edgeId: string) => {
    const isCurrentlyBlocked = blockedEdgeIds.includes(edgeId);
    const nextBlocked = isCurrentlyBlocked
      ? blockedEdgeIds.filter((id) => id !== edgeId)
      : [...blockedEdgeIds, edgeId];
    setBlockedEdgeIds(nextBlocked);

    const edgeName = EDGE_BY_ID[edgeId]?.name ?? edgeId;
    const affectsActive = units.some((u) => u.routeEdges.includes(edgeId));
    executeAgentCycle({
      blockedEdgeIds: nextBlocked,
      isReplan: !isCurrentlyBlocked,
      replanReason: isCurrentlyBlocked
        ? `Reopened ${edgeName} (${edgeId})`
        : `${edgeName} (${edgeId}) blocked${affectsActive ? ' — rerouting active mission' : ''}`,
    });
  };

  const handleToggleUnitDisabled = (unitId: string) => {
    const target = units.find((u) => u.id === unitId);
    if (!target) return;
    const disabling = target.status !== 'disabled';
    const nextUnits: EmergencyUnit[] = units.map((u) =>
      u.id === unitId
        ? {
            ...u,
            status: disabling ? 'disabled' : 'standby',
            assignedIncidentId: disabling ? null : u.assignedIncidentId,
            route: disabling ? [] : u.route,
            routeEdges: disabling ? [] : u.routeEdges,
          }
        : u,
    );
    executeAgentCycle({
      units: nextUnits,
      isReplan: true,
      replanReason: `${target.callsign} marked ${disabling ? 'unavailable' : 'restored'}`,
    });
  };

  const handleSpawnIncident = (nodeId: string, type: IncidentType, severity: number) => {
    const node = NODE_BY_ID[nodeId];
    const id = `INC-${500 + incidents.length + 1}`;
    const titles: Record<IncidentType, string> = {
      fire: `${node?.shortLabel ?? nodeId} Structure Fire`,
      flood: `${node?.shortLabel ?? nodeId} Flash Flood`,
      earthquake: `${node?.shortLabel ?? nodeId} Structural Quake`,
      accident: `${node?.shortLabel ?? nodeId} Traffic Collision`,
    };
    const newInc: Incident = {
      id,
      title: titles[type],
      type,
      nodeId,
      severity,
      affectedPeople: severity * 4 + 6,
      priority: severity >= 8 ? 'P1' : 'P2',
      status: 'detected',
      reportedAt: simTime,
      progress: 0,
      assignedUnitId: null,
      weatherSeverity: env.heavyRain || env.highWind ? 'high' : 'moderate',
      infrastructureImpact: severity >= 7 ? 'high' : 'moderate',
      casualtyRisk: severity >= 8 ? 'high' : 'moderate',
      responseDelay: 'short',
      nearRiver: (node?.elevation ?? 15) <= 8,
      trappedVictims: severity >= 7,
      smokeDetected: type === 'fire',
      heatSpike: type === 'fire',
      description: `Operator-injected ${type} emergency at ${node?.name ?? nodeId}.`,
    };
    const nextInc = [newInc, ...incidents];
    setSelectedIncidentId(id);
    executeAgentCycle({
      incidents: nextInc,
      isReplan: true,
      replanReason: `New incident ${id} spawned at ${node?.shortLabel ?? nodeId}`,
    });
  };

  const handleToggleEnv = (key: keyof EnvironmentConditions) => {
    const mapKey: Record<keyof EnvironmentConditions, BayesNodeId> = {
      heavyRain: 'HeavyRain',
      highWind: 'HighWind',
      seismicActivity: 'SeismicActivity',
      peakTraffic: 'PeakTraffic',
    };
    const bId = mapKey[key];
    const nextEv: BayesEvidence = { ...evidence, [bId]: !(evidence[bId] === true) };
    setEvidence(nextEv);
    executeAgentCycle({ evidence: nextEv });
  };

  const handleSetEvidence = (nodeId: BayesNodeId, value: boolean | undefined) => {
    const nextEv: BayesEvidence = { ...evidence };
    if (value === undefined) delete nextEv[nodeId];
    else nextEv[nodeId] = value;
    setEvidence(nextEv);
    executeAgentCycle({ evidence: nextEv });
  };

  const handleSimulateRoadClosure = () => {
    // Pick an edge actively used by an en-route unit, or Civic Bridge E34
    const activeEdge =
      units.find((u) => u.routeEdges.length > 0)?.routeEdges.find((e) => !blockedEdgeIds.includes(e)) ??
      (['E34', 'E33', 'E32', 'E35'].find((e) => !blockedEdgeIds.includes(e)) ?? 'E34');
    if (!blockedEdgeIds.includes(activeEdge)) {
      handleToggleEdgeBlock(activeEdge);
    } else {
      executeAgentCycle({ isReplan: true, replanReason: 'Triggered manual HTN plan verification' });
    }
  };

  const handleAddTrainingRecord = (record: Omit<TrainingRecord, 'id'>) => {
    const id = `H-${String(trainingData.length + 1).padStart(2, '0')}`;
    const next = [...trainingData, { id, ...record }];
    setTrainingData(next);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9] text-slate-900">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-6">
          {/* Zone 1: Single text element wordmark */}
          <button
            onClick={() => setActiveView('command')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            AEGIS
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden lg:flex items-center gap-5 text-[13px]" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                className={`py-1 font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeView === item.id
                    ? 'border-sky-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action + transient confirmation */}
          <div className="flex items-center gap-2 shrink-0">
            {cycleNotice && (
              <span className="hidden sm:inline-block text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-md whitespace-nowrap">
                {cycleNotice}
              </span>
            )}
            <button
              onClick={handleManualAiCycle}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-sky-700 rounded-md hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
            >
              Run AI Cycle
            </button>
          </div>
        </div>

        {/* Compact Mobile/Tablet 4x2 Navigation Grid (zero clipping on 390px) */}
        <nav
          className="lg:hidden grid grid-cols-4 gap-1 px-2 py-1.5 border-t border-slate-100"
          aria-label="Mobile navigation"
        >
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveView(item.id)}
              className={`px-1.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap text-center truncate ${
                activeView === item.id
                  ? 'bg-sky-50 text-sky-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content Stage */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
        {activeView === 'command' && (
          <CommandView
            incidents={incidents}
            units={units}
            blockedEdgeIds={blockedEdgeIds}
            bayes={bayes}
            env={env}
            plans={plans}
            agentLogs={agentLogs}
            activePreset={activePreset}
            simTime={simTime}
            isPlaying={isPlaying}
            selectedIncidentId={selectedIncidentId}
            onSelectIncident={setSelectedIncidentId}
            onSelectPreset={handleSelectPreset}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onStepSim={stepSimulation}
            onReset={() => handleSelectPreset(activePreset)}
            onToggleEdgeBlock={handleToggleEdgeBlock}
            onToggleUnitDisabled={handleToggleUnitDisabled}
            onSpawnIncident={handleSpawnIncident}
            onRunAgentCycle={() => executeAgentCycle({ isReplan: true, replanReason: 'Operator re-optimization' })}
            onToggleEnv={handleToggleEnv}
            onJumpToView={(v) => setActiveView(v)}
          />
        )}

        {activeView === 'pathfinding' && (
          <PathfindingView
            incidents={incidents}
            units={units}
            blockedEdgeIds={blockedEdgeIds}
            bayes={bayes}
            env={env}
            onToggleEdgeBlock={handleToggleEdgeBlock}
          />
        )}

        {activeView === 'logic' && (
          <LogicCspView
            incidents={incidents}
            units={units}
            blockedEdgeIds={blockedEdgeIds}
            env={env}
            bayes={bayes}
            csp={csp}
            onToggleUnitDisabled={handleToggleUnitDisabled}
            onReSolveCsp={() => executeAgentCycle({ isReplan: true, replanReason: 'Re-solved CSP resource allocation' })}
          />
        )}

        {activeView === 'planning' && (
          <PlanningRiskView
            incidents={incidents}
            plans={plans}
            bayes={bayes}
            evidence={evidence}
            blockedEdgeIds={blockedEdgeIds}
            onSetEvidence={handleSetEvidence}
            onResetEvidence={() => {
              setEvidence({});
              executeAgentCycle({ evidence: {} });
            }}
            onSimulateRoadClosure={handleSimulateRoadClosure}
          />
        )}

        {activeView === 'learning' && (
          <LearningLabView
            trainingData={trainingData}
            tree={tree}
            onAddTrainingRecord={handleAddTrainingRecord}
            onResetTrainingData={() => setTrainingData(INITIAL_TRAINING_DATA)}
          />
        )}

        {activeView === 'city3d' && (
          <City3DView
            incidents={incidents}
            units={units}
            blockedEdgeIds={blockedEdgeIds}
            activePreset={activePreset}
            isPlaying={isPlaying}
            simTime={simTime}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onStepSim={stepSimulation}
            onReset={() => handleSelectPreset(activePreset)}
            onSelectPreset={handleSelectPreset}
            onToggleEdgeBlock={handleToggleEdgeBlock}
          />
        )}

        {activeView === 'livemap' && <RealMapView />}

        {activeView === 'research' && <DeepResearchView />}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>AEGIS · Nexus Smart City Disaster Response Simulation</span>
          <span>Modules I–IX Integrated AI Architecture</span>
        </div>
      </footer>
    </div>
  );
}
