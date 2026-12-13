import {
  AI_PERSONA_ORDER,
  decideWithBuiltinAi,
  type AiPersonaStyle,
} from './aiAutoPlayer';
import {
  computeRulesFingerprint,
  saveTrainingPriors,
  type AiDataAccessMode,
  type EventChoiceEmpiricalStat,
  type PersonaEmpiricalStat,
  type RouteEmpiricalStat,
  type TrainingAbBenchmark,
  type TrainingPriorBundle,
} from './aiPolicyPriors';
import {
  acknowledgeHumanMockExam,
  applyHumanEventChoice,
  applyHumanRouteSelection,
  applyHumanSchoolRegistration,
  applyHumanStudyCard,
  createNewHumanGame,
  ENGLISH_STRATEGIES,
  estimateScoresAndWinRate,
  HUMAN_BACKGROUNDS,
  POLITICS_STRATEGIES,
  setHeadlessStorageBypass,
  type HumanGameState,
} from './humanGameEngine';
import type {
  ExamYearDifficulty,
  KaoyanRouteDef,
  RandomEventDef,
  SchoolCutoff,
} from '../types/schema';

export interface HeadlessTrajectoryStep {
  episodeId: number;
  rulesFingerprint: string;
  persona: AiPersonaStyle;
  dataAccessMode: AiDataAccessMode;
  week: number;
  phase: HumanGameState['phase'];
  san: number;
  health: number;
  p50Before: number;
  winRateBefore: number;
  chosenIndex: number;
  chosenTitle: string;
  reason: string;
  processReward: number; // Amber-Eye style dense reward: ΔP50 + ΔWinRate*40 + survival signal
  finalAdmitted?: boolean;
  finalScore?: number;
}

export interface HeadlessEpisodeSummary {
  episodeId: number;
  persona: AiPersonaStyle;
  routeId: string;
  dreamSchoolId: string;
  finalSchoolId: string;
  finalSchoolName: string;
  yearDifficulty: ExamYearDifficulty;
  totalScore: number;
  targetCutoff: number;
  admitted: boolean;
  finalSan: number;
  finalHealth: number;
}

export interface HeadlessTrainingResult {
  priors: TrainingPriorBundle;
  elapsedMs: number;
  episodesPerSec: number;
  sampleTrajectories: HeadlessTrajectoryStep[];
  episodes: HeadlessEpisodeSummary[];
}

export interface RunHeadlessTrainingParams {
  episodes: number;
  routes: KaoyanRouteDef[];
  events: RandomEventDef[];
  schools: SchoolCutoff[];
  personas?: AiPersonaStyle[];
  includeAbBenchmark?: boolean;
  baseSeed?: number;
  saveToStorage?: boolean;
  collectSampleTrajectories?: number;
}

const DIFFICULTIES: ExamYearDifficulty[] = ['normal', 'hard', 'easy'];

function runSingleHeadlessEpisode(params: {
  episodeId: number;
  seed: number;
  persona: AiPersonaStyle;
  dataAccessMode: AiDataAccessMode;
  rulesFingerprint: string;
  priors: TrainingPriorBundle | null;
  routes: KaoyanRouteDef[];
  events: RandomEventDef[];
  schools: SchoolCutoff[];
  recordTrajectory: boolean;
}): {
  summary: HeadlessEpisodeSummary;
  eventPicks: Array<{ key: string }>;
  trajectory: HeadlessTrajectoryStep[];
} {
  const {
    episodeId,
    seed,
    persona,
    dataAccessMode,
    rulesFingerprint,
    priors,
    routes,
    events,
    schools,
    recordTrajectory,
  } = params;

  const school = schools[seed % schools.length];
  const bg = HUMAN_BACKGROUNDS[seed % HUMAN_BACKGROUNDS.length];
  const diff = DIFFICULTIES[seed % DIFFICULTIES.length];
  const engStrat = ENGLISH_STRATEGIES[seed % ENGLISH_STRATEGIES.length];
  const polStrat = POLITICS_STRATEGIES[seed % POLITICS_STRATEGIES.length];

  let state = createNewHumanGame({
    school,
    yearDifficulty: diff,
    backgroundId: bg.id,
    englishStrategy: engStrat.id,
    politicsStrategy: polStrat.id,
    seed,
    playedBy: 'ai',
  });

  const eventPicks: Array<{ key: string }> = [];
  const trajectory: HeadlessTrajectoryStep[] = [];
  const totalWeeks = state.totalWeeks ?? 48;
  let safety = 0;

  while (state.phase !== 'final_exam' && safety < totalWeeks + 30) {
    safety += 1;
    const estBefore = recordTrajectory
      ? estimateScoresAndWinRate(
          state.subjectMastery,
          state.san,
          state.health,
          state.school,
          state.yearDifficulty,
          Math.min(totalWeeks, state.week),
          state.chosenRoute,
          state.politicsStrategy,
          totalWeeks
        )
      : null;

    const decision = decideWithBuiltinAi(state, routes, persona, schools, {
      dataAccessMode,
      rulesFingerprint,
      priors,
    });

    const meta = {
      reason: decision.reason,
      source: decision.source,
      modelLabel: decision.modelLabel,
    };

    const prevSan = state.san;
    const prevHealth = state.health;
    const prevPhase = state.phase;
    const prevWeek = state.week;

    if (
      (state.phase === 'onboarding_event' || state.phase === 'random_event') &&
      state.activeEvent &&
      state.activeEvent.choices.length > 0
    ) {
      const idx = Math.min(state.activeEvent.choices.length - 1, Math.max(0, decision.choiceIndex));
      const chosenCh = state.activeEvent.choices[idx];
      eventPicks.push({ key: `${state.activeEvent.event_id}:${chosenCh.choice_id}` });
      state = applyHumanEventChoice(state, chosenCh, events, meta);
    } else if (state.phase === 'route_selection' && routes.length > 0) {
      const idx = Math.min(routes.length - 1, Math.max(0, decision.choiceIndex));
      state = applyHumanRouteSelection(state, routes[idx], events, meta);
    } else if (state.phase === 'school_registration') {
      const pool = schools.length > 0 ? schools : [state.dreamSchool];
      const idx = Math.min(pool.length - 1, Math.max(0, decision.choiceIndex));
      state = applyHumanSchoolRegistration(state, pool[idx], events, meta);
    } else if (state.phase === 'weekly_decision' && state.activeStudyCards.length > 0) {
      const idx = Math.min(state.activeStudyCards.length - 1, Math.max(0, decision.choiceIndex));
      state = applyHumanStudyCard(state, state.activeStudyCards[idx], events, meta);
    } else if (state.phase === 'mock_exam') {
      state = acknowledgeHumanMockExam(state, events, meta);
    } else {
      break;
    }

    if (recordTrajectory && estBefore) {
      const estAfter = estimateScoresAndWinRate(
        state.subjectMastery,
        state.san,
        state.health,
        state.school,
        state.yearDifficulty,
        Math.min(totalWeeks, state.week),
        state.chosenRoute,
        state.politicsStrategy,
        totalWeeks
      );
      const deltaP50 = estAfter.p50 - estBefore.p50;
      const deltaWin = (estAfter.winRate - estBefore.winRate) * 40;
      const survivalSignal = (state.san - prevSan) * 0.12 + (state.health - prevHealth) * 0.12;
      const processReward = Number((deltaP50 + deltaWin + survivalSignal).toFixed(2));

      trajectory.push({
        episodeId,
        rulesFingerprint,
        persona,
        dataAccessMode,
        week: prevWeek,
        phase: prevPhase,
        san: Math.round(prevSan),
        health: Math.round(prevHealth),
        p50Before: estBefore.p50,
        winRateBefore: estBefore.winRate,
        chosenIndex: decision.choiceIndex,
        chosenTitle: decision.choiceTitle,
        reason: decision.reason,
        processReward,
      });
    }
  }

  const finalScore = state.finalExam?.totalScore ?? 0;
  const targetCutoff = state.finalExam?.targetCutoff ?? state.school.cutoff_model.total_mean;
  const admitted = Boolean(state.finalExam?.admitted);

  if (recordTrajectory) {
    trajectory.forEach((step) => {
      step.finalAdmitted = admitted;
      step.finalScore = finalScore;
    });
  }

  return {
    summary: {
      episodeId,
      persona,
      routeId: state.chosenRoute?.route_id ?? 'unknown',
      dreamSchoolId: state.dreamSchool.school_id,
      finalSchoolId: state.school.school_id,
      finalSchoolName: state.school.school_name,
      yearDifficulty: state.yearDifficulty,
      totalScore: finalScore,
      targetCutoff,
      admitted,
      finalSan: Math.round(state.san),
      finalHealth: Math.round(state.health),
    },
    eventPicks,
    trajectory,
  };
}

/**
 * High-speed headless batch trainer (zero DOM/localStorage overhead).
 * Generates structured trajectory data, computes version-stamped empirical priors,
 * and optionally runs a paired A/B benchmark (No-Data Blind vs Version-Verified Hybrid).
 */
export function runHeadlessFastTraining(
  params: RunHeadlessTrainingParams
): HeadlessTrainingResult {
  const {
    episodes,
    routes,
    events,
    schools,
    personas = AI_PERSONA_ORDER,
    includeAbBenchmark = true,
    baseSeed = 408001,
    saveToStorage = true,
    collectSampleTrajectories = 8,
  } = params;

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rulesFingerprint = computeRulesFingerprint(routes, events, schools);

  const routeAcc: Record<string, { runs: number; wins: number; scoreSum: number }> = {};
  const personaAcc: Record<
    string,
    { runs: number; wins: number; scoreSum: number; sanSum: number; healthSum: number }
  > = {};
  const eventAcc: Record<string, { picks: number; wins: number }> = {};

  const allEpisodes: HeadlessEpisodeSummary[] = [];
  const sampleTrajectories: HeadlessTrajectoryStep[] = [];

  setHeadlessStorageBypass(true);
  try {
    // Phase 1: Pure Zero-Prior exploration rollouts to collect unbiased data for this rulesFingerprint
    for (let i = 0; i < episodes; i++) {
      const persona = personas[i % personas.length];
      const seed = baseSeed + i * 37;
      const { summary, eventPicks, trajectory } = runSingleHeadlessEpisode({
        episodeId: i + 1,
        seed,
        persona,
        dataAccessMode: 'no_data_blind',
        rulesFingerprint,
        priors: null,
        routes,
        events,
        schools,
        recordTrajectory: i < collectSampleTrajectories,
      });

      allEpisodes.push(summary);
      if (trajectory.length > 0) {
        sampleTrajectories.push(...trajectory);
      }

      const r = (routeAcc[summary.routeId] ??= { runs: 0, wins: 0, scoreSum: 0 });
      r.runs += 1;
      r.wins += summary.admitted ? 1 : 0;
      r.scoreSum += summary.totalScore;

      const p = (personaAcc[summary.persona] ??= {
        runs: 0,
        wins: 0,
        scoreSum: 0,
        sanSum: 0,
        healthSum: 0,
      });
      p.runs += 1;
      p.wins += summary.admitted ? 1 : 0;
      p.scoreSum += summary.totalScore;
      p.sanSum += summary.finalSan;
      p.healthSum += summary.finalHealth;

      for (const ep of eventPicks) {
        const e = (eventAcc[ep.key] ??= { picks: 0, wins: 0 });
        e.picks += 1;
        e.wins += summary.admitted ? 1 : 0;
      }
    }

    const routeStats: Record<string, RouteEmpiricalStat> = {};
    Object.entries(routeAcc).forEach(([rid, st]) => {
      routeStats[rid] = {
        runs: st.runs,
        wins: st.wins,
        winRate: Number((st.wins / Math.max(1, st.runs)).toFixed(3)),
        avgScore: Number((st.scoreSum / Math.max(1, st.runs)).toFixed(1)),
      };
    });

    const personaStats: Record<string, PersonaEmpiricalStat> = {};
    Object.entries(personaAcc).forEach(([pid, st]) => {
      personaStats[pid] = {
        runs: st.runs,
        wins: st.wins,
        winRate: Number((st.wins / Math.max(1, st.runs)).toFixed(3)),
        avgScore: Number((st.scoreSum / Math.max(1, st.runs)).toFixed(1)),
        avgEndSan: Number((st.sanSum / Math.max(1, st.runs)).toFixed(1)),
        avgEndHealth: Number((st.healthSum / Math.max(1, st.runs)).toFixed(1)),
      };
    });

    const eventChoiceStats: Record<string, EventChoiceEmpiricalStat> = {};
    Object.entries(eventAcc).forEach(([key, st]) => {
      eventChoiceStats[key] = {
        picks: st.picks,
        wins: st.wins,
        winRate: Number((st.wins / Math.max(1, st.picks)).toFixed(3)),
      };
    });

    const priors: TrainingPriorBundle = {
      schemaVersion: '0.6.1',
      rulesFingerprint,
      trainedAt: new Date().toISOString(),
      episodesCount: episodes,
      routeStats,
      personaStats,
      eventChoiceStats,
    };

    // Phase 2: Paired A/B Benchmark (Blind No-Data vs Version-Matched Prior Hybrid on identical seeds)
    if (includeAbBenchmark && schools.length > 0) {
      const abCount = Math.min(24, Math.max(12, Math.floor(episodes / 4)));
      let blindWins = 0;
      let hybridWins = 0;
      let blindScoreSum = 0;
      let hybridScoreSum = 0;

      for (let j = 0; j < abCount; j++) {
        const evalSeed = baseSeed + 900000 + j * 53;
        const evalPersona = personas[j % personas.length];
        const blindRes = runSingleHeadlessEpisode({
          episodeId: j,
          seed: evalSeed,
          persona: evalPersona,
          dataAccessMode: 'no_data_blind',
          rulesFingerprint,
          priors: null,
          routes,
          events,
          schools,
          recordTrajectory: false,
        });
        const hybridRes = runSingleHeadlessEpisode({
          episodeId: j,
          seed: evalSeed,
          persona: evalPersona,
          dataAccessMode: 'hybrid_verified',
          rulesFingerprint,
          priors,
          routes,
          events,
          schools,
          recordTrajectory: false,
        });

        blindWins += blindRes.summary.admitted ? 1 : 0;
        hybridWins += hybridRes.summary.admitted ? 1 : 0;
        blindScoreSum += blindRes.summary.totalScore;
        hybridScoreSum += hybridRes.summary.totalScore;
      }

      const abBenchmark: TrainingAbBenchmark = {
        episodesPerArm: abCount,
        blindWinRate: Number((blindWins / abCount).toFixed(3)),
        hybridWinRate: Number((hybridWins / abCount).toFixed(3)),
        blindAvgScore: Number((blindScoreSum / abCount).toFixed(1)),
        hybridAvgScore: Number((hybridScoreSum / abCount).toFixed(1)),
      };
      priors.abBenchmark = abBenchmark;
    }

    if (saveToStorage) {
      saveTrainingPriors(priors);
    }

    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const elapsedMs = Math.max(1, Math.round(t1 - t0));
    const episodesPerSec = Math.round((episodes / elapsedMs) * 1000);

    return {
      priors,
      elapsedMs,
      episodesPerSec,
      sampleTrajectories,
      episodes: allEpisodes,
    };
  } finally {
    setHeadlessStorageBypass(false);
  }
}

export function downloadTrainingJsonl(result: HeadlessTrainingResult): void {
  const lines = [
    JSON.stringify({
      type: 'training_summary',
      rulesFingerprint: result.priors.rulesFingerprint,
      episodesCount: result.priors.episodesCount,
      abBenchmark: result.priors.abBenchmark,
      personaStats: result.priors.personaStats,
      routeStats: result.priors.routeStats,
    }),
    ...result.sampleTrajectories.map((step) => JSON.stringify({ type: 'step', ...step })),
  ];
  const blob = new Blob([lines.join('\n')], {
    type: 'application/x-ndjson;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `spire11408_train_${result.priors.rulesFingerprint}_${result.priors.episodesCount}ep.jsonl`;
  a.click();
  URL.revokeObjectURL(url);
}
