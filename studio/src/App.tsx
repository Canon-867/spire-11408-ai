import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DeskStage,
  type DeskCameraPreset,
  type DeskInteractiveTarget,
  type DeskLightingMode,
} from './components/desk/DeskStage';
import {
  AdmissionCardSurface,
  ScratchPadSurface,
  StopwatchLcdSurface,
  WeeklyPaperSurface,
} from './components/desk/ReplayDeskSurfaces';
import { SpireTopHud } from './components/hud/SpireTopHud';
import { TimelineDock, type PlaybackSpeed } from './components/hud/TimelineDock';
import { ArenaComparisonView } from './components/arena/ArenaComparisonView';
import { ArtAssetsModal } from './components/art/ArtAssetsModal';
import { CodexModal, type CodexTabId } from './components/codex/CodexModal';
import { HumanCopilotView } from './components/copilot/HumanCopilotView';
import { useExamDeskController } from './components/exam/useExamDeskController';
import { KnowledgeStarMapModal } from './components/knowledge/KnowledgeStarMapModal';
import { LinearProgressMapView } from './components/map/LinearProgressMapView';
import { KnowledgeDeckDrawer } from './components/modals/KnowledgeDeckDrawer';
import { WeekDecisionModal } from './components/modals/WeekDecisionModal';
import { AiConfigModal } from './components/play/AiConfigModal';
import { HumanPlayOverlay } from './components/play/HumanPlayOverlay';
import { TrainingLabModal } from './components/play/TrainingLabModal';
import { BattleReportView } from './components/report/BattleReportView';
import { StartScreen } from './components/start/StartScreen';
import {
  decideNextHumanTurnWithAi,
  loadAiAgentConfig,
  saveAiAgentConfig,
  type AiAgentConfig,
  type AiDecisionOutput,
} from './lib/aiAutoPlayer';
import { computeRulesFingerprint } from './lib/aiPolicyPriors';
import {
  acknowledgeHumanMockExam,
  applyHumanEventChoice,
  applyHumanRouteSelection,
  applyHumanSchoolRegistration,
  applyHumanStudyCard,
  archiveHumanRun,
  buildHumanRunLog,
  createNewHumanGame,
  downloadRunLogJson,
  loadArchivedRuns,
  loadSavedHumanGame,
  type ArchivedRunEntry,
  type HumanGameState,
} from './lib/humanGameEngine';
import type { UnifiedExamPayload, UnifiedExamQuestion } from './lib/irtEngine';
import {
  createFallbackRunLog,
  getSchoolCutoffOrFallback,
  loadAllStaticCatalogs,
  loadRunLogFromManifestEntry,
  loadRunManifest,
  parseAndValidateRunLog,
} from './lib/logLoader';
import { isWebGLAvailable } from './lib/webglDetect';
import type {
  CompactRunLog,
  RunManifestEntry,
  SchoolCutoff,
  StaticCatalogsBundle,
  StudioViewMode,
  WeekRunRecord,
} from './types/schema';

export interface StudioSlotContext {
  run: CompactRunLog;
  currentStep: number;
  isFinal: boolean;
  currentWeek: WeekRunRecord;
  catalogs: StaticCatalogsBundle;
  schoolCutoff: SchoolCutoff;
  manifestRuns: RunManifestEntry[];
  focusedMockWeek: number | null;
  onSelectStep: (step: number) => void;
  onSelectRunId: (runId: string) => void;
  onChangeViewMode: (mode: StudioViewMode) => void;
  onCloseStarMap: () => void;
}

export interface ExamDeskSlotRenderResult {
  paperSlot?: React.ReactNode;
  cardSlot?: React.ReactNode;
  scratchSlot?: React.ReactNode;
  lcdSlot?: React.ReactNode;
  modalOverlay?: React.ReactNode;
  bottomDock?: React.ReactNode;
  examPayload?: UnifiedExamPayload;
  activeQuestion?: UnifiedExamQuestion | null;
  desk3dOverlay?: React.ReactNode;
}

export interface StudioAppProps {
  initialRun?: CompactRunLog;
  renderExamView?: (ctx: StudioSlotContext) => ExamDeskSlotRenderResult;
  renderArenaView?: (ctx: StudioSlotContext) => React.ReactNode;
  renderCopilotView?: (ctx: StudioSlotContext) => React.ReactNode;
  renderReportView?: (ctx: StudioSlotContext) => React.ReactNode;
  renderStarMapView?: (ctx: StudioSlotContext) => React.ReactNode;
}

const SPEED_INTERVAL_MS: Record<PlaybackSpeed, number> = {
  1: 1100,
  2: 550,
  4: 260,
};

export const App: React.FC<StudioAppProps> = ({
  initialRun,
  renderExamView,
  renderArenaView,
  renderCopilotView,
  renderReportView,
  renderStarMapView,
}) => {
  const [appMode, setAppMode] = useState<'start' | 'human_play' | 'ai_studio'>(() =>
    initialRun ? 'ai_studio' : 'start'
  );
  const [humanGame, setHumanGame] = useState<HumanGameState | null>(() => loadSavedHumanGame());
  const [archivedRuns, setArchivedRuns] = useState<ArchivedRunEntry[]>(() => loadArchivedRuns());
  const [aiConfig, setAiConfig] = useState<AiAgentConfig>(() => loadAiAgentConfig());
  const [isAiConfigOpen, setIsAiConfigOpen] = useState<boolean>(false);
  const [isTrainingLabOpen, setIsTrainingLabOpen] = useState<boolean>(false);
  const [isAiAutoPlay, setIsAiAutoPlay] = useState<boolean>(false);
  const [aiSpeed, setAiSpeed] = useState<'normal' | 'fast'>('normal');
  const [isAiThinking, setIsAiThinking] = useState<boolean>(false);
  const [pendingAiDecision, setPendingAiDecision] = useState<AiDecisionOutput | null>(null);
  const [codexState, setCodexState] = useState<{ open: boolean; tab: CodexTabId }>({
    open: false,
    tab: 'events',
  });

  const [aiRun, setRun] = useState<CompactRunLog>(() => initialRun ?? createFallbackRunLog());
  const [manifestRuns, setManifestRuns] = useState<RunManifestEntry[]>([]);
  const [importedRuns, setImportedRuns] = useState<Record<string, CompactRunLog>>({});
  const [catalogs, setCatalogs] = useState<StaticCatalogsBundle>({
    cards: [],
    fullCards: [],
    schools: [],
    math1Routes: null,
    events: [],
    kaoyanGuide: null,
  });

  const [aiCurrentStep, setCurrentStep] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [viewMode, setViewMode] = useState<StudioViewMode>('replay');
  const [focusedMockWeek, setFocusedMockWeek] = useState<number | null>(null);

  const [isDeckOpen, setIsDeckOpen] = useState<boolean>(false);
  const [isStarMapOpen, setIsStarMapOpen] = useState<boolean>(false);
  const [isArtModalOpen, setIsArtModalOpen] = useState<boolean>(false);
  const [focusedStarMapNodeId, setFocusedStarMapNodeId] = useState<string | null>(null);
  const [isWinRateOpen, setIsWinRateOpen] = useState<boolean>(false);
  const [isDecisionCollapsed, setIsDecisionCollapsed] = useState<boolean>(false);

  const [renderMode, setRenderMode] = useState<'3d' | 'photo'>(() =>
    isWebGLAvailable() ? '3d' : 'photo'
  );
  const [cameraPreset, setCameraPreset] = useState<DeskCameraPreset>('overview');
  const [lightingMode, setLightingMode] = useState<DeskLightingMode>('lamp');
  const [exposure, setExposure] = useState<number>(1.0);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const isHumanMode = appMode === 'human_play' && humanGame !== null;
  const run = useMemo(
    () => (isHumanMode && humanGame ? buildHumanRunLog(humanGame) : aiRun),
    [isHumanMode, humanGame, aiRun]
  );
  const currentStep = isHumanMode && humanGame ? humanGame.week : aiCurrentStep;

  const finalStep = run.weeks.length + 1;
  const isFinal =
    isHumanMode && humanGame
      ? humanGame.week > (humanGame.totalWeeks ?? 48)
      : currentStep > run.weeks.length;
  const currentWeek =
    run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];

  // Bootstrap manifest, initial run log, and static data catalogs
  useEffect(() => {
    let cancelled = false;

    void loadAllStaticCatalogs().then((bundle) => {
      if (!cancelled) setCatalogs(bundle);
    });

    if (initialRun) {
      setManifestRuns([
        {
          run_id: initialRun.run_id,
          filename: `${initialRun.run_id}.run_log.json`,
          profile_id: initialRun.profile_id,
          profile_name: initialRun.profile_name,
          archetype: initialRun.archetype,
          target_school_id: initialRun.target_school_id,
          target_school_name: initialRun.target_school_name,
          seed: initialRun.seed,
        },
      ]);
      return () => {
        cancelled = true;
      };
    }

    void loadRunManifest().then(async (manifest) => {
      if (cancelled) return;
      setManifestRuns(manifest.runs);
      if (manifest.runs.length > 0) {
        const loaded = await loadRunLogFromManifestEntry(manifest.runs[0]);
        if (!cancelled) {
          setRun(loaded);
          setCurrentStep(1);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [initialRun]);

  // Playback loop across W1 -> W40 -> Final
  useEffect(() => {
    if (!isPlaying || viewMode !== 'replay') return;
    if (currentStep >= finalStep) {
      setIsPlaying(false);
      return;
    }

    const timer = window.setInterval(() => {
      setCurrentStep((prev) => {
        if (prev >= finalStep) {
          setIsPlaying(false);
          return finalStep;
        }
        const next = prev + 1;
        if (next >= finalStep) {
          setIsPlaying(false);
        }
        return next;
      });
    }, SPEED_INTERVAL_MS[speed]);

    return () => window.clearInterval(timer);
  }, [isPlaying, speed, viewMode, currentStep, finalStep]);

  // Auto-dismiss transient status notices
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Sync 3D camera preset automatically with viewMode transitions
  useEffect(() => {
    if (viewMode === 'exam') {
      setCameraPreset('paper');
    } else if (viewMode === 'map') {
      setCameraPreset('map');
    } else if (viewMode === 'replay') {
      setCameraPreset('overview');
    }
  }, [viewMode]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        setIsWinRateOpen(false);
        setIsStarMapOpen(false);
        setIsArtModalOpen(false);
        setIsDeckOpen(false);
        return;
      }

      if (viewMode !== 'replay') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => {
          if (!p && currentStep >= finalStep) {
            setCurrentStep(1);
          }
          return !p;
        });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentStep((s) => Math.max(1, s - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentStep((s) => Math.min(finalStep, s + 1));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, currentStep, finalStep]);

  const handleSelectRunId = useCallback(
    async (runId: string) => {
      setIsPlaying(false);
      if (importedRuns[runId]) {
        setRun(importedRuns[runId]);
        setCurrentStep(1);
        setFocusedMockWeek(null);
        return;
      }
      const entry = manifestRuns.find((r) => r.run_id === runId);
      if (!entry) return;
      const loaded = await loadRunLogFromManifestEntry(entry);
      setRun(loaded);
      setCurrentStep(1);
      setFocusedMockWeek(null);
    },
    [importedRuns, manifestRuns]
  );

  const handleImportRunFile = useCallback((jsonText: string, filename: string) => {
    try {
      const parsed = parseAndValidateRunLog(jsonText);
      const uniqueId = parsed.run_id || filename.replace(/\.json$/, '');
      const normalizedRun: CompactRunLog = { ...parsed, run_id: uniqueId };
      setImportedRuns((prev) => ({ ...prev, [uniqueId]: normalizedRun }));
      setManifestRuns((prev) => {
        const entry: RunManifestEntry = {
          run_id: uniqueId,
          filename,
          schema_version: normalizedRun.schema_version,
          profile_id: normalizedRun.profile_id,
          profile_name: `${normalizedRun.profile_name} (导入)`,
          archetype: normalizedRun.archetype,
          target_school_id: normalizedRun.target_school_id,
          target_school_name: normalizedRun.target_school_name,
          seed: normalizedRun.seed,
          candidate_id: normalizedRun.candidate_id,
          exam_year_difficulty: normalizedRun.exam_year_difficulty,
          admitted: normalizedRun.summary.admitted,
          final_total_score: normalizedRun.summary.final_total_score,
          pre_exam_win_rate: normalizedRun.summary.pre_exam_win_rate,
        };
        const rest = prev.filter((item) => item.run_id !== uniqueId);
        return [entry, ...rest];
      });
      setRun(normalizedRun);
      setCurrentStep(1);
      setIsPlaying(false);
      setFocusedMockWeek(null);
      setViewMode('replay');
      setNotice({ kind: 'ok', text: `已导入实况日志：${filename}` });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : '导入 .run_log.json 失败',
      });
    }
  }, []);

  const schoolCutoff = useMemo(
    () =>
      getSchoolCutoffOrFallback(
        catalogs.schools,
        run.target_school_id,
        run.target_school_name
      ),
    [catalogs.schools, run.target_school_id, run.target_school_name]
  );

  const slotContext: StudioSlotContext = useMemo(
    () => ({
      run,
      currentStep,
      isFinal,
      currentWeek,
      catalogs,
      schoolCutoff,
      manifestRuns,
      focusedMockWeek,
      onSelectStep: (step: number) => {
        setIsPlaying(false);
        setCurrentStep(Math.max(1, Math.min(finalStep, step)));
      },
      onSelectRunId: handleSelectRunId,
      onChangeViewMode: (mode: StudioViewMode) => {
        setIsPlaying(false);
        setViewMode(mode);
      },
      onCloseStarMap: () => setIsStarMapOpen(false),
    }),
    [
      run,
      currentStep,
      isFinal,
      currentWeek,
      catalogs,
      schoolCutoff,
      manifestRuns,
      focusedMockWeek,
      finalStep,
      handleSelectRunId,
    ]
  );

  // Unconditional hook call for React hooks safety; returns {} when viewMode !== 'exam'
  const builtInExamSlotResult = useExamDeskController(
    slotContext,
    viewMode === 'exam' && !renderExamView
  );

  // Resolve desk surface slots & overlays by active viewMode
  const examSlotResult =
    viewMode === 'exam'
      ? renderExamView
        ? renderExamView(slotContext)
        : builtInExamSlotResult
      : null;

  const cardSlot =
    viewMode === 'exam' && examSlotResult?.cardSlot ? (
      examSlotResult.cardSlot
    ) : (
      <AdmissionCardSurface run={run} currentStep={currentStep} />
    );

  const scratchSlot =
    viewMode === 'exam' && examSlotResult?.scratchSlot ? (
      examSlotResult.scratchSlot
    ) : (
      <ScratchPadSurface run={run} currentStep={currentStep} />
    );

  const lcdSlot =
    viewMode === 'exam' && examSlotResult?.lcdSlot ? (
      examSlotResult.lcdSlot
    ) : (
      <StopwatchLcdSurface run={run} currentStep={currentStep} />
    );

  const paperSlot =
    viewMode === 'exam' && examSlotResult?.paperSlot ? (
      examSlotResult.paperSlot
    ) : (
      <WeeklyPaperSurface run={run} currentStep={currentStep} />
    );

  const handleSelectDeskObject = useCallback((target: DeskInteractiveTarget) => {
    setIsPlaying(false);
    if (target === 'paper') {
      setFocusedMockWeek(null);
      setViewMode('exam');
    } else if (target === 'map') {
      setViewMode('map');
    } else if (target === 'deck') {
      setIsDeckOpen(true);
    } else if (target === 'stopwatch') {
      setViewMode('replay');
    }
  }, []);

  const openCodex = useCallback((tab: CodexTabId = 'events') => {
    setCodexState({ open: true, tab });
  }, []);

  const handleReplayRunLog = useCallback((runLog: CompactRunLog, labelPrefix?: string) => {
    setIsAiAutoPlay(false);
    setPendingAiDecision(null);
    setIsPlaying(false);
    const uniqueId = runLog.run_id;
    setImportedRuns((prev) => ({ ...prev, [uniqueId]: runLog }));
    setManifestRuns((prev) => {
      const entry: RunManifestEntry = {
        run_id: uniqueId,
        filename: `${uniqueId}.run_log.json`,
        schema_version: runLog.schema_version,
        profile_id: runLog.profile_id,
        profile_name: labelPrefix ? `${labelPrefix} · ${runLog.profile_name}` : runLog.profile_name,
        archetype: runLog.archetype,
        target_school_id: runLog.target_school_id,
        target_school_name: runLog.target_school_name,
        seed: runLog.seed,
        exam_year_difficulty: runLog.exam_year_difficulty,
        admitted: runLog.summary.admitted,
        final_total_score: runLog.summary.final_total_score,
        pre_exam_win_rate: runLog.summary.pre_exam_win_rate,
      };
      return [entry, ...prev.filter((item) => item.run_id !== uniqueId)];
    });
    setRun(runLog);
    setCurrentStep(1);
    setFocusedMockWeek(null);
    setAppMode('ai_studio');
    setViewMode('replay');
    setNotice({
      kind: 'ok',
      text: `已进入 40 周复盘回放：${runLog.profile_name}（按空格自动播放或拖动底部周次条逐周查看）`,
    });
  }, []);

  const applyAiDecisionToState = useCallback(
    (state: HumanGameState, decision: AiDecisionOutput): HumanGameState => {
      const meta = {
        reason: decision.reason,
        source: decision.source,
        modelLabel: decision.modelLabel,
        fallbackNote: decision.fallbackNote,
      };
      if (
        (state.phase === 'onboarding_event' || state.phase === 'random_event') &&
        state.activeEvent &&
        state.activeEvent.choices.length > 0
      ) {
        const idx = Math.min(
          state.activeEvent.choices.length - 1,
          Math.max(0, decision.choiceIndex)
        );
        return applyHumanEventChoice(state, state.activeEvent.choices[idx], catalogs.events, meta);
      }
      if (state.phase === 'route_selection') {
        const routes = catalogs.kaoyanGuide?.routes ?? [];
        if (routes.length > 0) {
          const idx = Math.min(routes.length - 1, Math.max(0, decision.choiceIndex));
          return applyHumanRouteSelection(state, routes[idx], catalogs.events, meta);
        }
      }
      if (state.phase === 'school_registration') {
        const pool = catalogs.schools.length > 0 ? catalogs.schools : [state.dreamSchool];
        const idx = Math.min(pool.length - 1, Math.max(0, decision.choiceIndex));
        return applyHumanSchoolRegistration(state, pool[idx], catalogs.events, meta);
      }
      if (state.phase === 'weekly_decision' && state.activeStudyCards.length > 0) {
        const idx = Math.min(
          state.activeStudyCards.length - 1,
          Math.max(0, decision.choiceIndex)
        );
        return applyHumanStudyCard(state, state.activeStudyCards[idx], catalogs.events, meta);
      }
      if (state.phase === 'mock_exam') {
        return acknowledgeHumanMockExam(state, catalogs.events, meta);
      }
      return state;
    },
    [catalogs.events, catalogs.kaoyanGuide?.routes, catalogs.schools]
  );

  // Sync archivedRuns whenever humanGame finishes W40 -> W41
  useEffect(() => {
    if (humanGame?.phase === 'final_exam') {
      setIsAiAutoPlay(false);
      setPendingAiDecision(null);
      setArchivedRuns(loadArchivedRuns());
    }
  }, [humanGame?.phase, humanGame?.runId]);

  const rulesFingerprint = useMemo(
    () =>
      computeRulesFingerprint(
        catalogs.kaoyanGuide?.routes ?? [],
        catalogs.events,
        catalogs.schools
      ),
    [catalogs.kaoyanGuide?.routes, catalogs.events, catalogs.schools]
  );

  const aiStepInFlightRef = useRef<boolean>(false);

  const executeSingleAiStep = useCallback(async () => {
    if (!humanGame || humanGame.phase === 'final_exam' || aiStepInFlightRef.current) return;
    aiStepInFlightRef.current = true;
    setIsAiThinking(true);
    try {
      const decision = await decideNextHumanTurnWithAi(
        humanGame,
        catalogs.kaoyanGuide?.routes ?? [],
        aiConfig,
        undefined,
        catalogs.schools,
        { rulesFingerprint }
      );
      setPendingAiDecision(decision);
      await new Promise((r) => window.setTimeout(r, aiSpeed === 'fast' ? 160 : 650));
      setHumanGame((prev) => {
        if (!prev || prev.week !== humanGame.week || prev.phase !== humanGame.phase) {
          return prev;
        }
        return applyAiDecisionToState(prev, decision);
      });
    } finally {
      aiStepInFlightRef.current = false;
      setPendingAiDecision(null);
      setIsAiThinking(false);
    }
  }, [
    humanGame,
    catalogs.kaoyanGuide?.routes,
    catalogs.schools,
    aiConfig,
    aiSpeed,
    rulesFingerprint,
    applyAiDecisionToState,
  ]);

  // Continuous Real AI Auto-Play Loop when isAiAutoPlay is enabled
  useEffect(() => {
    if (
      appMode !== 'human_play' ||
      !isAiAutoPlay ||
      !humanGame ||
      humanGame.phase === 'final_exam' ||
      isAiConfigOpen ||
      isTrainingLabOpen
    ) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const delayMs = aiSpeed === 'fast' ? 180 : 850;
    const timer = window.setTimeout(async () => {
      if (cancelled || aiStepInFlightRef.current) return;
      aiStepInFlightRef.current = true;
      setIsAiThinking(true);
      try {
        const decision = await decideNextHumanTurnWithAi(
          humanGame,
          catalogs.kaoyanGuide?.routes ?? [],
          aiConfig,
          controller.signal,
          catalogs.schools,
          { rulesFingerprint }
        );
        if (cancelled) return;
        setPendingAiDecision(decision);
        await new Promise((r) => window.setTimeout(r, aiSpeed === 'fast' ? 160 : 720));
        if (cancelled) return;
        setHumanGame((prev) => {
          if (!prev || prev.week !== humanGame.week || prev.phase !== humanGame.phase) {
            return prev;
          }
          return applyAiDecisionToState(prev, decision);
        });
      } finally {
        aiStepInFlightRef.current = false;
        setPendingAiDecision(null);
        setIsAiThinking(false);
      }
    }, delayMs);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
      aiStepInFlightRef.current = false;
      setPendingAiDecision(null);
      setIsAiThinking(false);
    };
  }, [
    appMode,
    isAiAutoPlay,
    humanGame,
    isAiConfigOpen,
    isTrainingLabOpen,
    aiSpeed,
    aiConfig,
    rulesFingerprint,
    catalogs.kaoyanGuide?.routes,
    catalogs.schools,
    applyAiDecisionToState,
  ]);

  const encounteredEventIds = useMemo(() => {
    if (isHumanMode && humanGame) return humanGame.triggeredEventIds;
    return run.weeks.map((w) => w.event?.event_id).filter((id): id is string => Boolean(id));
  }, [isHumanMode, humanGame, run.weeks]);

  let activeModalOverlay: React.ReactNode = null;
  if (appMode === 'start') {
    activeModalOverlay = (
      <StartScreen
        schools={catalogs.schools}
        savedHumanGame={humanGame}
        archivedRuns={archivedRuns}
        aiConfig={aiConfig}
        onStartNewHumanGame={(params) => {
          const fresh = createNewHumanGame({
            ...params,
            playedBy: params.startWithAiAutoPlay ? 'ai' : 'human',
          });
          setHumanGame(fresh);
          setPendingAiDecision(null);
          setIsAiThinking(false);
          setIsAiAutoPlay(Boolean(params.startWithAiAutoPlay));
          setAppMode('human_play');
          setViewMode('replay');
          setIsPlaying(false);
        }}
        onContinueHumanGame={() => {
          if (humanGame) {
            setIsAiAutoPlay(false);
            setAppMode('human_play');
            setViewMode('replay');
            setIsPlaying(false);
          }
        }}
        onReplayArchivedRun={(entry) => handleReplayRunLog(entry.runLog, '复盘')}
        onEnterAiStudio={() => {
          setIsAiAutoPlay(false);
          setAppMode('ai_studio');
          setViewMode('replay');
        }}
        onOpenCodex={(tab) => openCodex(tab)}
        onOpenAiConfig={() => setIsAiConfigOpen(true)}
        onOpenTrainingLab={() => setIsTrainingLabOpen(true)}
        onOpenSettings={() => {
          setAppMode('ai_studio');
          setIsArtModalOpen(false);
          setNotice({ kind: 'ok', text: '已进入桌面，点击右上角齿轮图标可调整光源、机位与美术资产' });
        }}
      />
    );
  } else if (isArtModalOpen) {
    activeModalOverlay = <ArtAssetsModal onClose={() => setIsArtModalOpen(false)} />;
  } else if (isStarMapOpen) {
    activeModalOverlay = renderStarMapView ? (
      renderStarMapView(slotContext)
    ) : (
      <KnowledgeStarMapModal
        run={run}
        currentStep={currentStep}
        catalogs={catalogs}
        initialNodeId={focusedStarMapNodeId}
        onClose={() => setIsStarMapOpen(false)}
      />
    );
  } else if (viewMode === 'map') {
    activeModalOverlay = (
      <LinearProgressMapView
        ctx={slotContext}
        onInspectMock={(wk) => {
          if (isHumanMode) return;
          setIsPlaying(false);
          setFocusedMockWeek(wk);
          setViewMode('exam');
        }}
        onInspectFinal={() => {
          if (isHumanMode) return;
          setIsPlaying(false);
          setFocusedMockWeek(null);
          setViewMode('exam');
        }}
      />
    );
  } else if (viewMode === 'replay' && isHumanMode && humanGame) {
    activeModalOverlay = (
      <HumanPlayOverlay
        game={humanGame}
        routes={catalogs.kaoyanGuide?.routes ?? []}
        schools={catalogs.schools}
        aiConfig={aiConfig}
        isAiAutoPlay={isAiAutoPlay}
        aiSpeed={aiSpeed}
        isAiThinking={isAiThinking}
        pendingAiDecision={pendingAiDecision}
        onToggleAiAutoPlay={() => setIsAiAutoPlay((v) => !v)}
        onStepWithAi={() => {
          void executeSingleAiStep();
        }}
        onToggleAiSpeed={() => setAiSpeed((s) => (s === 'normal' ? 'fast' : 'normal'))}
        onOpenAiConfig={() => {
          setIsAiAutoPlay(false);
          setIsAiConfigOpen(true);
        }}
        onOpenTrainingLab={() => {
          setIsAiAutoPlay(false);
          setIsTrainingLabOpen(true);
        }}
        onPickEventChoice={(choice) => {
          setIsAiAutoPlay(false);
          setHumanGame((prev) => (prev ? applyHumanEventChoice(prev, choice, catalogs.events) : prev));
        }}
        onPickRoute={(route) => {
          setIsAiAutoPlay(false);
          setHumanGame((prev) => (prev ? applyHumanRouteSelection(prev, route, catalogs.events) : prev));
        }}
        onSelectOfficialSchool={(selectedSchool) => {
          setIsAiAutoPlay(false);
          setHumanGame((prev) =>
            prev ? applyHumanSchoolRegistration(prev, selectedSchool, catalogs.events) : prev
          );
        }}
        onPickStudyCard={(card) => {
          setIsAiAutoPlay(false);
          setHumanGame((prev) => (prev ? applyHumanStudyCard(prev, card, catalogs.events) : prev));
        }}
        onAcknowledgeMockExam={() => {
          setIsAiAutoPlay(false);
          setHumanGame((prev) => (prev ? acknowledgeHumanMockExam(prev, catalogs.events) : prev));
        }}
        onOpenCodex={(tab) => openCodex(tab)}
        onReplayCurrentRun={() => {
          const archived = archiveHumanRun(humanGame);
          setArchivedRuns(loadArchivedRuns());
          handleReplayRunLog(archived.runLog, '本局复盘');
        }}
        onExportCurrentRun={() => {
          const archived = archiveHumanRun(humanGame);
          setArchivedRuns(loadArchivedRuns());
          downloadRunLogJson(archived.runLog);
          setNotice({ kind: 'ok', text: `已导出对局复盘文件：${archived.runLog.run_id}.run_log.json` });
        }}
        onRestartNewGame={() => {
          setIsAiAutoPlay(false);
          setAppMode('start');
          setViewMode('replay');
        }}
        onViewBattleReport={() => {
          setIsAiAutoPlay(false);
          setViewMode('report');
        }}
      />
    );
  } else if (viewMode === 'replay') {
    activeModalOverlay = (
      <WeekDecisionModal
        run={run}
        currentStep={currentStep}
        events={catalogs.events}
        cards={catalogs.cards}
        collapsed={isDecisionCollapsed}
        onToggleCollapsed={() => setIsDecisionCollapsed((c) => !c)}
        onInspectMock={(wk) => {
          setIsPlaying(false);
          setFocusedMockWeek(wk);
          setViewMode('exam');
        }}
        onInspectFinal={() => {
          setIsPlaying(false);
          setFocusedMockWeek(null);
          setViewMode('exam');
        }}
      />
    );
  } else if (viewMode === 'exam') {
    activeModalOverlay = examSlotResult?.modalOverlay ?? null;
  } else if (viewMode === 'arena') {
    activeModalOverlay = renderArenaView ? (
      renderArenaView(slotContext)
    ) : (
      <ArenaComparisonView ctx={slotContext} />
    );
  } else if (viewMode === 'copilot') {
    activeModalOverlay = renderCopilotView ? (
      renderCopilotView(slotContext)
    ) : (
      <HumanCopilotView ctx={slotContext} />
    );
  } else if (viewMode === 'report') {
    activeModalOverlay = renderReportView ? (
      renderReportView(slotContext)
    ) : (
      <BattleReportView ctx={slotContext} />
    );
  }

  const bottomDock =
    appMode === 'start' || isHumanMode ? null : viewMode === 'exam' && examSlotResult?.bottomDock ? (
      examSlotResult.bottomDock
    ) : (
      <TimelineDock
        run={run}
        currentStep={currentStep}
        isPlaying={isPlaying}
        speed={speed}
        hideMonologuePill={
          viewMode === 'replay' && !isDecisionCollapsed && currentStep <= run.weeks.length
        }
        onTogglePlay={() => {
          if (viewMode !== 'replay') {
            setViewMode('replay');
          }
          setIsPlaying((p) => {
            if (!p && currentStep >= finalStep) {
              setCurrentStep(1);
            }
            return !p;
          });
        }}
        onChangeSpeed={setSpeed}
        onSelectStep={(step) => {
          setIsPlaying(false);
          setCurrentStep(Math.max(1, Math.min(finalStep, step)));
        }}
        onPrevStep={() => {
          setIsPlaying(false);
          setCurrentStep((s) => Math.max(1, s - 1));
        }}
        onNextStep={() => {
          setIsPlaying(false);
          setCurrentStep((s) => Math.min(finalStep, s + 1));
        }}
      />
    );

  const drawerOverlay =
    appMode !== 'start' && isDeckOpen ? (
      <KnowledgeDeckDrawer
        run={run}
        currentStep={currentStep}
        cards={catalogs.cards}
        onOpenStarMap={() => {
          setFocusedStarMapNodeId(null);
          setIsStarMapOpen(true);
        }}
        onSelectNode={(nodeId) => {
          setFocusedStarMapNodeId(nodeId);
          setIsStarMapOpen(true);
        }}
        onClose={() => setIsDeckOpen(false)}
      />
    ) : null;

  const topHud =
    appMode === 'start' ? null : (
      <SpireTopHud
        run={run}
        currentStep={currentStep}
        schoolCutoff={schoolCutoff}
        viewMode={viewMode}
        isHumanMode={isHumanMode}
        totalWeeks={isHumanMode && humanGame ? humanGame.totalWeeks : run.weeks.length}
        onChangeViewMode={(mode) => {
          setIsPlaying(false);
          setIsArtModalOpen(false);
          setViewMode(mode);
        }}
        isDeckOpen={isDeckOpen}
        onToggleDeck={() => setIsDeckOpen((d) => !d)}
        isWinRateOpen={isWinRateOpen}
        onToggleWinRate={() => setIsWinRateOpen((o) => !o)}
        onCloseWinRate={() => setIsWinRateOpen(false)}
        onSelectWeek={(wk) => {
          if (isHumanMode) return;
          setIsPlaying(false);
          setCurrentStep(wk);
          setViewMode('replay');
        }}
        lightingMode={lightingMode}
        onChangeLightingMode={setLightingMode}
        exposure={exposure}
        onChangeExposure={setExposure}
        cameraPreset={cameraPreset}
        onChangeCameraPreset={setCameraPreset}
        renderMode={renderMode}
        onToggleRenderMode={() => setRenderMode((m) => (m === '3d' ? 'photo' : '3d'))}
        onOpenArtModal={() => setIsArtModalOpen((o) => !o)}
        onOpenCodex={(tab) => openCodex(tab ?? 'events')}
        onReturnToStart={() => {
          setIsAiAutoPlay(false);
          setIsPlaying(false);
          setIsDeckOpen(false);
          setIsWinRateOpen(false);
          setIsArtModalOpen(false);
          setArchivedRuns(loadArchivedRuns());
          setAppMode('start');
        }}
        manifestRuns={manifestRuns}
        activeRunId={run.run_id}
        onSelectRunId={handleSelectRunId}
        onImportRunFile={handleImportRunFile}
      />
    );

  const pause3D =
    isArtModalOpen ||
    isStarMapOpen ||
    codexState.open ||
    isAiConfigOpen ||
    isTrainingLabOpen ||
    viewMode === 'map' ||
    viewMode === 'arena' ||
    viewMode === 'copilot' ||
    viewMode === 'report';

  return (
    <DeskStage
      lightingMode={lightingMode}
      exposure={exposure}
      renderMode={renderMode}
      pause3D={pause3D}
      cameraPreset={cameraPreset}
      onChangeCameraPreset={setCameraPreset}
      run={run}
      currentStep={currentStep}
      viewMode={viewMode}
      examPayload={examSlotResult?.examPayload ?? null}
      activeExamQuestion={examSlotResult?.activeQuestion ?? null}
      onSelectDeskObject={handleSelectDeskObject}
      desk3dOverlay={viewMode === 'exam' ? examSlotResult?.desk3dOverlay : null}
      cardSlot={cardSlot}
      scratchSlot={scratchSlot}
      lcdSlot={lcdSlot}
      paperSlot={paperSlot}
      topHud={topHud}
      bottomDock={bottomDock}
      modalOverlay={activeModalOverlay}
      drawerOverlay={drawerOverlay}
      onDropJsonText={handleImportRunFile}
    >
      {codexState.open && (
        <CodexModal
          initialTab={codexState.tab}
          events={catalogs.events}
          kaoyanGuide={catalogs.kaoyanGuide}
          schools={catalogs.schools}
          liveGame={isHumanMode ? humanGame : null}
          encounteredEventIds={encounteredEventIds}
          onClose={() => setCodexState((s) => ({ ...s, open: false }))}
        />
      )}

      {isAiConfigOpen && (
        <AiConfigModal
          config={aiConfig}
          rulesFingerprint={rulesFingerprint}
          onSave={(next) => {
            setAiConfig(next);
            saveAiAgentConfig(next);
            setNotice({
              kind: 'ok',
              text:
                next.provider === 'openai_compatible'
                  ? `已切换真实大模型代打：${next.model}`
                  : `已切换内置策略 AI（${next.dataAccessMode === 'no_data_blind' ? '不看历史数据 · 纯实时推演' : '融合版本校验先验'}）`,
            });
          }}
          onOpenTrainingLab={() => setIsTrainingLabOpen(true)}
          onClose={() => setIsAiConfigOpen(false)}
        />
      )}

      {isTrainingLabOpen && (
        <TrainingLabModal
          routes={catalogs.kaoyanGuide?.routes ?? []}
          events={catalogs.events}
          schools={catalogs.schools}
          rulesFingerprint={rulesFingerprint}
          aiConfig={aiConfig}
          onChangeDataAccessMode={(mode) => {
            const next = { ...aiConfig, dataAccessMode: mode };
            setAiConfig(next);
            saveAiAgentConfig(next);
            setNotice({
              kind: 'ok',
              text:
                mode === 'no_data_blind'
                  ? '已切换为「不看历史数据 · 纯实时推演」模式'
                  : '已切换为「融合版本校验先验」模式（旧版数据自动隔离）',
            });
          }}
          onClose={() => setIsTrainingLabOpen(false)}
        />
      )}

      {notice && (
        <div
          role="status"
          className={`absolute top-20 right-3 z-50 px-3 py-1.5 rounded-md border text-xs shadow-lg ${
            notice.kind === 'ok'
              ? 'bg-[#0e1b14]/95 border-emerald-500/50 text-emerald-200'
              : 'bg-[#1f0d0d]/95 border-[#dc2626]/60 text-red-200'
          }`}
        >
          {notice.text}
        </div>
      )}
    </DeskStage>
  );
};

export default App;
