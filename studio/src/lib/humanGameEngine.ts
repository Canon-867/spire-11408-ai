import type {
  Act,
  CompactRunLog,
  EventChoiceDef,
  ExamYearDifficulty,
  KaoyanRouteDef,
  RandomEventDef,
  SchoolCutoff,
  Subject,
  WeekEventRecord,
  WeekRunRecord,
} from '../types/schema';

export type HumanBackgroundId = 'cs_steady' | 'cross_major_sprint' | 'parttime_grind';

export interface HumanBackgroundPreset {
  id: HumanBackgroundId;
  name: string;
  tagline: string;
  startingSan: number;
  startingHealth: number;
  baseHoursPerWeek: number;
  startingMastery: Record<Subject, number>;
}

export const HUMAN_BACKGROUNDS: HumanBackgroundPreset[] = [
  {
    id: 'cs_steady',
    name: '科班脱产稳健型',
    tagline: '有数据结构与高数底子，时间充裕，容错率较高',
    startingSan: 84,
    startingHealth: 90,
    baseHoursPerWeek: 48,
    startingMastery: { math1: 24, cs408: 26, eng1: 36, politics: 14 },
  },
  {
    id: 'cross_major_sprint',
    name: '跨考逆袭冲刺型',
    tagline: '408 零基础起步压力大，但英语与执行力较强',
    startingSan: 78,
    startingHealth: 88,
    baseHoursPerWeek: 52,
    startingMastery: { math1: 20, cs408: 12, eng1: 42, politics: 16 },
  },
  {
    id: 'parttime_grind',
    name: '极限高压二战/在职型',
    tagline: '高数与真题有旧底子，但心态与健康消耗更快',
    startingSan: 68,
    startingHealth: 78,
    baseHoursPerWeek: 42,
    startingMastery: { math1: 32, cs408: 28, eng1: 38, politics: 20 },
  },
];

export const MOCK_EXAM_WEEKS = new Set([8, 16, 22, 28, 34, 38]);

export const MOCK_EXAM_TITLES: Record<number, string> = {
  8: 'W08 阶段一 · 基础摸底联考',
  16: 'W16 Act I 结课 · 暑期前全科阶段考',
  22: 'W22 暑期强化 · 半程高强度模考',
  28: 'W28 Act II 结课 · 十月真题仿真模考',
  34: 'W34 冲刺一模 · 李林/张宇押题全真模拟',
  38: 'W38 考前终极全真模拟（考场节奏彩排）',
};

export type EventPolarity = 'negative' | 'low_yield' | 'neutral' | 'positive';

const NEGATIVE_TAGS = new Set([
  'burnout',
  'health',
  'illness',
  'anxiety',
  'distraction',
  'setback',
  'insomnia',
  'noise',
  'weather',
  'pressure',
  'cutoff',
  'conflict',
]);

export function classifyEventPolarity(ev: RandomEventDef): EventPolarity {
  if (!ev.choices || ev.choices.length === 0) return 'neutral';
  const n = ev.choices.length;
  const avgSan = ev.choices.reduce((s, c) => s + (c.san_delta ?? 0), 0) / n;
  const avgHours = ev.choices.reduce((s, c) => s + (c.hours_delta ?? 0), 0) / n;
  const avgGain =
    ev.choices.reduce((s, c) => s + (c.depth_boost ?? 0) + (c.prof_boost ?? 0), 0) / n;
  const hasNegTag = (ev.tags ?? []).some((t) => NEGATIVE_TAGS.has(t.toLowerCase()));

  if (avgSan <= -2.0 || (hasNegTag && avgHours < 0)) return 'negative';
  if (avgHours <= -0.5 || avgGain <= 0.008) return 'low_yield';
  if (avgSan >= 1.0 && avgGain >= 0.025) return 'positive';
  return 'neutral';
}

export interface SanHealthEventRisk {
  negativeWeightMult: number;
  lowYieldWeightMult: number;
  positiveWeightMult: number;
  reboundSanRecovery: number;
  riskLabel: '稳定' | '偏高' | '高压预警';
  riskPctLabel: string;
}

export function computeSanHealthRisk(san: number, health: number): SanHealthEventRisk {
  const sanDeficit = Math.max(0, 68 - san) / 68;
  const healthDeficit = Math.max(0, 72 - health) / 72;
  const negativeWeightMult = Math.min(2.8, 1 + sanDeficit * 1.15 + healthDeficit * 0.95);
  const lowYieldWeightMult = Math.min(2.2, 1 + sanDeficit * 0.75 + healthDeficit * 0.7);
  const positiveWeightMult = Math.max(0.45, 1 - sanDeficit * 0.35 - healthDeficit * 0.25);
  const reboundSanRecovery =
    san < 65 || health < 68 ? Math.round((4 + sanDeficit * 10) * 10) / 10 : 2.0;

  const extraPct = Math.round((negativeWeightMult - 1) * 100);
  const riskLabel: SanHealthEventRisk['riskLabel'] =
    extraPct >= 55 ? '高压预警' : extraPct >= 20 ? '偏高' : '稳定';

  return {
    negativeWeightMult: Number(negativeWeightMult.toFixed(2)),
    lowYieldWeightMult: Number(lowYieldWeightMult.toFixed(2)),
    positiveWeightMult: Number(positiveWeightMult.toFixed(2)),
    reboundSanRecovery,
    riskLabel,
    riskPctLabel: extraPct > 0 ? `+${extraPct}%` : '基准',
  };
}

// ---------------------------------------------------------------------------
// Fixed W1-W3 Onboarding Events (考研信息搜集 + 流派选择)
// ---------------------------------------------------------------------------

export const FIXED_ONBOARDING_EVENTS: Record<1 | 2, RandomEventDef> = {
  1: {
    event_id: 'evt_onboard_w1_school_intel',
    title: '考研信息搜集① · 择校报录比与真题摸底',
    act: 'act1_foundation',
    min_week: 1,
    max_week: 1,
    period_id: 'p0_onboarding_intel',
    period_label: '3月初 · 考研信息搜集（固定）',
    calendar_month: '3月上旬',
    event_tier: 'milestone',
    weight: 5,
    condition_hint: '第1周固定触发：开局信息搜集阶段',
    description:
      '备考第一周，你打开目标院校研招网、王道论坛与知乎经验贴。摸清近三年 11408 实录分位与自身底子，决定你全年的战略重心。',
    tags: ['onboarding', 'intel', 'school_choice'],
    choices: [
      {
        choice_id: 'deep_cutoff_research',
        label: '深挖近五年复试线与大小年规律',
        description: '整理目标校单科线、刷人比例与真题命题侧重，形成清晰全年倒排表。',
        hours_delta: -2,
        san_delta: 4,
        fatigue_delta: -2,
        depth_boost: 0.025,
        prof_boost: 0.015,
        target_subject: 'math1',
      },
      {
        choice_id: 'connect_senior_mentor',
        label: '联系直系上岸学长学姐取经避坑',
        description: '请教去年高分上岸学长学姐，拿到真实时间分配与 408 复习避坑清单。',
        hours_delta: 0,
        san_delta: 6,
        fatigue_delta: -3,
        depth_boost: 0.02,
        prof_boost: 0.02,
        target_subject: 'cs408',
      },
      {
        choice_id: 'diagnostic_baseline_paper',
        label: '闭卷做一套往年真题摸底测底子',
        description: '直接限时摸底数一与 408，虽然受挫但立刻暴露薄弱章节。',
        hours_delta: 3,
        san_delta: -4,
        fatigue_delta: 5,
        depth_boost: 0.03,
        prof_boost: 0.035,
        target_subject: 'math1',
      },
    ],
  },
  2: {
    event_id: 'evt_onboard_w2_resource_audit',
    title: '考研信息搜集② · 名师试听与教材口碑排雷',
    act: 'act1_foundation',
    min_week: 2,
    max_week: 2,
    period_id: 'p0_onboarding_intel',
    period_label: '3月中旬 · 考研信息搜集（固定）',
    calendar_month: '3月中旬',
    event_tier: 'milestone',
    weight: 5,
    condition_hint: '第2周固定触发：开局资料选型阶段',
    description:
      'B站和论坛里名师与习题集推荐眼花缭乱：张宇30讲、武忠祥讲义、李林880、王道四件套……下周就要正式定轨流派，这周先把资料口碑摸透。',
    tags: ['onboarding', 'intel', 'resources'],
    choices: [
      {
        choice_id: 'audit_top_teachers',
        label: '逐科试听 T0 名师找最合拍节奏',
        description: '各听两节高数、线代与 408 试听课，筛选真正听得懂且不催眠的主讲。',
        hours_delta: 0,
        san_delta: 4,
        fatigue_delta: -1,
        depth_boost: 0.03,
        prof_boost: 0.015,
        target_subject: 'math1',
      },
      {
        choice_id: 'minimalist_t0_books',
        label: '只购 T0 核心教材习题，拒绝囤课',
        description: '直接锁死核心讲义与口碑题集（880/660/王道/黄皮书），省下大量试错时间。',
        hours_delta: 2,
        san_delta: 2,
        fatigue_delta: -2,
        depth_boost: 0.02,
        prof_boost: 0.03,
        target_subject: 'cs408',
      },
      {
        choice_id: 'health_and_rhythm_first',
        label: '建立固定作息与每周运动底盘',
        description: '参考二战学姐血泪教训：先稳住睡眠、体能与心态，防止中后期崩盘。',
        hours_delta: -2,
        san_delta: 7,
        fatigue_delta: -6,
        depth_boost: 0.01,
        prof_boost: 0.01,
        target_subject: 'eng1',
      },
    ],
  },
};

export interface HumanStudyCard {
  id: string;
  slotIndex: number;
  title: string;
  shortTag: string;
  subject: Subject | 'rest';
  headline: string;
  summary: string;
  effects: {
    subjectDelta: Partial<Record<Subject, number>>;
    sanDelta: number;
    healthDelta: number;
    fatigueDelta: number;
    hours: number;
    unlockDelta: number;
  };
  effectBadges: Array<{ text: string; tone: 'pos' | 'neg' | 'neutral' }>;
}

export interface HumanExamSnapshot {
  week: number;
  title: string;
  isFinal: boolean;
  subjectScores: Record<Subject, number>;
  totalScore: number;
  targetCutoff: number;
  singleCutoffs: Record<Subject, number>;
  passedSingleCutoffs: boolean;
  admitted: boolean;
  winRateAfter: number;
  weakestSubject: Subject;
  diagnosis: string;
  sanDelta: number;
  healthDelta: number;
}

export type HumanTurnPhase =
  | 'onboarding_event'
  | 'route_selection'
  | 'weekly_decision'
  | 'random_event'
  | 'mock_exam'
  | 'final_exam';

export interface HumanGameState {
  runId: string;
  seed: number;
  school: SchoolCutoff;
  yearDifficulty: ExamYearDifficulty;
  backgroundId: HumanBackgroundId;
  week: number; // 1..40, 41 = final
  phase: HumanTurnPhase;
  chosenRoute: KaoyanRouteDef | null;
  san: number;
  health: number;
  fatigue: number;
  hoursCumulative: number;
  unlockedCards: number;
  subjectMastery: Record<Subject, number>; // 0..100
  triggeredEventIds: string[];
  lastEventWeek: number;
  activeEvent: RandomEventDef | null;
  activeStudyCards: HumanStudyCard[];
  activeExam: HumanExamSnapshot | null;
  lastFeedback: string | null;
  weeksHistory: WeekRunRecord[];
  finalExam: HumanExamSnapshot | null;
}

const STORAGE_KEY = 'spire_11408_human_save_v1';

export function saveHumanGame(state: HumanGameState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedHumanGame(): HumanGameState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HumanGameState;
    if (!parsed || typeof parsed.week !== 'number' || !parsed.school) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearSavedHumanGame(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function actForWeek(week: number): Act {
  if (week <= 16) return 'act1_foundation';
  if (week <= 30) return 'act2_reinforcement';
  if (week <= 40) return 'act3_sprint';
  return 'final_exam';
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

const SUBJECT_MAX_SCORES: Record<Subject, number> = {
  math1: 150,
  cs408: 150,
  eng1: 100,
  politics: 100,
};

const SUBJECT_NAMES: Record<Subject, string> = {
  math1: '数学一',
  cs408: '计算机 408',
  eng1: '英语一',
  politics: '政治',
};

export function estimateScoresAndWinRate(
  mastery: Record<Subject, number>,
  san: number,
  health: number,
  school: SchoolCutoff,
  yearDifficulty: ExamYearDifficulty,
  week: number,
  chosenRoute: KaoyanRouteDef | null
): {
  subjectMeans: Record<Subject, number>;
  p10: number;
  p50: number;
  p90: number;
  winRate: number;
  singlePassRates: Record<Subject, number>;
} {
  const diffShift = yearDifficulty === 'hard' ? -10 : yearDifficulty === 'easy' ? 7 : 0;
  const stateFactor = 0.88 + (clamp(san, 20, 100) / 100) * 0.08 + (clamp(health, 20, 100) / 100) * 0.05;
  const routeMathBonus = chosenRoute
    ? (chosenRoute.gameplay_modifiers.math_depth_mult + chosenRoute.gameplay_modifiers.math_prof_mult - 2) * 18
    : 0;
  const route408Bonus = chosenRoute ? (chosenRoute.gameplay_modifiers.cs408_mult - 1) * 24 : 0;

  // Project expected final exam score if continuing from current week's mastery
  const progressRatio = clamp(week / 40, 0.05, 1);
  const projectionBoost = (1 - progressRatio) * 18;

  const mathMean = clamp(
    (mastery.math1 + projectionBoost * 0.95) * 1.46 * stateFactor + routeMathBonus + diffShift * 0.55,
    38,
    144
  );
  const cs408Mean = clamp(
    (mastery.cs408 + projectionBoost * 0.95) * 1.44 * stateFactor + route408Bonus + diffShift * 0.35,
    40,
    142
  );
  const engMean = clamp(
    (mastery.eng1 + projectionBoost * 0.55) * 0.94 * stateFactor + diffShift * 0.1,
    35,
    88
  );
  const polMean = clamp(
    (mastery.politics + projectionBoost * 0.85) * 0.92 * stateFactor,
    38,
    84
  );

  const p50 = mathMean + cs408Mean + engMean + polMean;
  const spread = 16 + (100 - san) * 0.12 + (100 - health) * 0.08;
  const p10 = clamp(p50 - spread * 1.28, 180, 480);
  const p90 = clamp(p50 + spread * 1.28, 220, 490);

  const cutoff = school.cutoff_model.total_mean;
  const sigma = Math.max(12, school.cutoff_model.total_std + spread * 0.55);
  const z = (p50 - cutoff) / sigma;
  const winRate = clamp(1 / (1 + Math.exp(-1.7 * z)), 0.02, 0.98);

  const singlePassRates: Record<Subject, number> = {
    math1: clamp(1 / (1 + Math.exp(-(mathMean - school.cutoff_model.single_cutoffs.math1) / 8)), 0.05, 0.99),
    cs408: clamp(1 / (1 + Math.exp(-(cs408Mean - school.cutoff_model.single_cutoffs.cs408) / 8)), 0.05, 0.99),
    eng1: clamp(1 / (1 + Math.exp(-(engMean - school.cutoff_model.single_cutoffs.eng1) / 5)), 0.05, 0.99),
    politics: clamp(1 / (1 + Math.exp(-(polMean - school.cutoff_model.single_cutoffs.politics) / 5)), 0.05, 0.99),
  };

  return {
    subjectMeans: {
      math1: Number(mathMean.toFixed(1)),
      cs408: Number(cs408Mean.toFixed(1)),
      eng1: Number(engMean.toFixed(1)),
      politics: Number(polMean.toFixed(1)),
    },
    p10: Number(p10.toFixed(1)),
    p50: Number(p50.toFixed(1)),
    p90: Number(p90.toFixed(1)),
    winRate: Number(winRate.toFixed(3)),
    singlePassRates,
  };
}

export function createNewHumanGame(params: {
  school: SchoolCutoff;
  yearDifficulty: ExamYearDifficulty;
  backgroundId: HumanBackgroundId;
  seed?: number;
}): HumanGameState {
  const bg =
    HUMAN_BACKGROUNDS.find((b) => b.id === params.backgroundId) ?? HUMAN_BACKGROUNDS[0];
  const seed = params.seed ?? Math.floor(Date.now() % 100000);
  const state: HumanGameState = {
    runId: `human_${params.school.school_id}_${seed}`,
    seed,
    school: params.school,
    yearDifficulty: params.yearDifficulty,
    backgroundId: bg.id,
    week: 1,
    phase: 'onboarding_event',
    chosenRoute: null,
    san: bg.startingSan,
    health: bg.startingHealth,
    fatigue: 10,
    hoursCumulative: 0,
    unlockedCards: 4,
    subjectMastery: { ...bg.startingMastery },
    triggeredEventIds: [],
    lastEventWeek: 0,
    activeEvent: FIXED_ONBOARDING_EVENTS[1],
    activeStudyCards: [],
    activeExam: null,
    lastFeedback: null,
    weeksHistory: [],
    finalExam: null,
  };
  saveHumanGame(state);
  return state;
}

function generateStudyCardsForWeek(state: HumanGameState): HumanStudyCard[] {
  const act = actForWeek(state.week);
  const route = state.chosenRoute;
  const mathMult = route
    ? (route.gameplay_modifiers.math_depth_mult + route.gameplay_modifiers.math_prof_mult) / 2
    : 1;
  const csMult = route ? route.gameplay_modifiers.cs408_mult : 1;
  const epMult = route ? route.gameplay_modifiers.eng_pol_mult : 1;
  const sanDrainMult = route ? route.gameplay_modifiers.san_drain_mult : 1;
  const healthDrainMult = route ? route.gameplay_modifiers.health_drain_mult : 1;

  // Identify weakest core subject
  const coreSubjects: Subject[] =
    state.week >= 25
      ? ['math1', 'cs408', 'eng1', 'politics']
      : ['math1', 'cs408', 'eng1'];
  const sortedByWeakest = [...coreSubjects].sort(
    (a, b) => state.subjectMastery[a] - state.subjectMastery[b]
  );
  const weakest = sortedByWeakest[0];
  const second = sortedByWeakest[1] ?? 'cs408';

  const stageLabel =
    act === 'act1_foundation' ? '基础夯实' : act === 'act2_reinforcement' ? '强化攻坚' : '冲刺提分';

  const card1Gain = Number(
    (
      (weakest === 'math1' ? 4.2 * mathMult : weakest === 'cs408' ? 4.4 * csMult : 3.8 * epMult) *
      (state.san < 50 ? 0.85 : 1)
    ).toFixed(1)
  );
  const card1San = Math.round(-5 * sanDrainMult);
  const card1Health = Math.round(-4 * healthDrainMult);

  const card2GainMain = Number(
    (
      (second === 'math1' ? 3.5 * mathMult : second === 'cs408' ? 3.6 * csMult : 3.2 * epMult) *
      (state.san < 50 ? 0.88 : 1)
    ).toFixed(1)
  );
  const card2GainSide = Number(
    ((act === 'act3_sprint' ? 3.6 : 2.1) * epMult).toFixed(1)
  );
  const sideSubj: Subject = act === 'act3_sprint' ? 'politics' : 'eng1';

  const needRecovery = state.san < 65 || state.health < 70;
  const restSanGain = needRecovery ? 14 : 9;
  const restHealthGain = needRecovery ? 12 : 8;

  const cards: HumanStudyCard[] = [
    {
      id: `w${state.week}_deep_${weakest}`,
      slotIndex: 0,
      title: `${SUBJECT_NAMES[weakest]} · ${stageLabel}重仓`,
      shortTag: '主科攻坚',
      subject: weakest,
      headline: `本周重兵投入${SUBJECT_NAMES[weakest]}核心考点与闭卷刷题`,
      summary: `当前${SUBJECT_NAMES[weakest]}掌握度 ${Math.round(state.subjectMastery[weakest])}%，趁势啃下高频压轴块。`,
      effects: {
        subjectDelta: { [weakest]: card1Gain, [second]: 0.8 },
        sanDelta: card1San,
        healthDelta: card1Health,
        fatigueDelta: 6,
        hours: 52,
        unlockDelta: 2,
      },
      effectBadges: [
        { text: `${SUBJECT_NAMES[weakest]} +${card1Gain}`, tone: 'pos' },
        { text: `SAN ${card1San}`, tone: 'neg' },
        { text: `健康 ${card1Health}`, tone: 'neg' },
      ],
    },
    {
      id: `w${state.week}_balanced_${second}`,
      slotIndex: 1,
      title: `${SUBJECT_NAMES[second]} + ${SUBJECT_NAMES[sideSubj]}双线推进`,
      shortTag: '均衡推进',
      subject: second,
      headline: `稳步推进${SUBJECT_NAMES[second]}题集，同步保住${SUBJECT_NAMES[sideSubj]}日常手感`,
      summary: `控制疲劳不过载，兼顾公共课与专业课的边际收益。`,
      effects: {
        subjectDelta: { [second]: card2GainMain, [sideSubj]: card2GainSide },
        sanDelta: Math.round(-2 * sanDrainMult),
        healthDelta: Math.round(-2 * healthDrainMult),
        fatigueDelta: 3,
        hours: 46,
        unlockDelta: 2,
      },
      effectBadges: [
        { text: `${SUBJECT_NAMES[second]} +${card2GainMain}`, tone: 'pos' },
        { text: `${SUBJECT_NAMES[sideSubj]} +${card2GainSide}`, tone: 'pos' },
        { text: `SAN ${Math.round(-2 * sanDrainMult)}`, tone: 'neutral' },
      ],
    },
    {
      id: `w${state.week}_recover_review`,
      slotIndex: 2,
      title: needRecovery ? '休整回血 · 错题复盘与睡眠修复' : '轻载复盘 · FSRS错题巩固与锻炼',
      shortTag: needRecovery ? '心态/健康修复' : '巩固休整',
      subject: 'rest',
      headline: needRecovery
        ? '立刻减负休息并跑步调整，显著回复心态(SAN)与健康，压低负面事件风险'
        : '抽出一整天休整锻炼，其余时间专做错题本复盘巩固记忆',
      summary: `学时略减，但能回复 SAN +${restSanGain}、健康 +${restHealthGain}，防止后续刷出崩盘事件。`,
      effects: {
        subjectDelta: { math1: 1.1, cs408: 1.1, eng1: 0.9, politics: 0.8 },
        sanDelta: restSanGain,
        healthDelta: restHealthGain,
        fatigueDelta: -12,
        hours: 34,
        unlockDelta: 1,
      },
      effectBadges: [
        { text: `SAN +${restSanGain}`, tone: 'pos' },
        { text: `健康 +${restHealthGain}`, tone: 'pos' },
        { text: '全科复盘 +1', tone: 'neutral' },
      ],
    },
  ];

  return cards;
}

function drawDynamicEventForWeek(
  state: HumanGameState,
  eventsCatalog: RandomEventDef[]
): RandomEventDef | null {
  const eligible = eventsCatalog.filter(
    (ev) =>
      !state.triggeredEventIds.includes(ev.event_id) &&
      (ev.min_week ?? 1) <= state.week &&
      (ev.max_week ?? 40) >= state.week
  );
  if (eligible.length === 0) return null;

  const risk = computeSanHealthRisk(state.san, state.health);
  const weights = eligible.map((ev) => {
    let w = ev.weight ?? 1.0;
    if (ev.event_tier === 'milestone') w *= 1.3;
    const pol = classifyEventPolarity(ev);
    if (pol === 'negative') w *= risk.negativeWeightMult;
    else if (pol === 'low_yield') w *= risk.lowYieldWeightMult;
    else if (pol === 'positive') w *= risk.positiveWeightMult;
    return Math.max(0.05, w);
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let u = seededRand(state.seed + state.week * 197 + Math.round(state.san * 3)) * total;
  for (let i = 0; i < eligible.length; i++) {
    u -= weights[i];
    if (u <= 0) return eligible[i];
  }
  return eligible[eligible.length - 1];
}

function runAutoSimulatedExam(state: HumanGameState, isFinal: boolean): HumanExamSnapshot {
  const est = estimateScoresAndWinRate(
    state.subjectMastery,
    state.san,
    state.health,
    state.school,
    state.yearDifficulty,
    isFinal ? 40 : state.week,
    state.chosenRoute
  );

  // Add realistic exam-day variance (higher variance when SAN or Health is low)
  const noiseScale = 1 + Math.max(0, 70 - state.san) * 0.012 + Math.max(0, 72 - state.health) * 0.01;
  const jitter = (salt: number, maxAmp: number) =>
    (seededRand(state.seed + state.week * 313 + salt) * 2 - 1) * maxAmp * noiseScale;

  const stageCap = isFinal ? 1.0 : clamp(0.55 + (state.week / 40) * 0.45, 0.55, 0.96);

  const mathScore = clamp(
    Number((est.subjectMeans.math1 * stageCap + jitter(11, 7)).toFixed(1)),
    25,
    SUBJECT_MAX_SCORES.math1
  );
  const cs408Score = clamp(
    Number((est.subjectMeans.cs408 * stageCap + jitter(23, 6.5)).toFixed(1)),
    28,
    SUBJECT_MAX_SCORES.cs408
  );
  const engScore = clamp(
    Number((est.subjectMeans.eng1 * stageCap + jitter(37, 4)).toFixed(1)),
    28,
    SUBJECT_MAX_SCORES.eng1
  );
  const polScore = clamp(
    Number((est.subjectMeans.politics * stageCap + jitter(53, 4.5)).toFixed(1)),
    30,
    SUBJECT_MAX_SCORES.politics
  );

  const totalScore = Number((mathScore + cs408Score + engScore + polScore).toFixed(1));
  const singleCutoffs = state.school.cutoff_model.single_cutoffs;
  const targetCutoff = state.school.cutoff_model.total_mean;

  const passedSingleCutoffs =
    mathScore >= singleCutoffs.math1 &&
    cs408Score >= singleCutoffs.cs408 &&
    engScore >= singleCutoffs.eng1 &&
    polScore >= singleCutoffs.politics;
  const admitted = passedSingleCutoffs && totalScore >= targetCutoff;

  const ratios: Array<{ s: Subject; r: number }> = [
    { s: 'math1', r: mathScore / SUBJECT_MAX_SCORES.math1 },
    { s: 'cs408', r: cs408Score / SUBJECT_MAX_SCORES.cs408 },
    { s: 'eng1', r: engScore / SUBJECT_MAX_SCORES.eng1 },
    { s: 'politics', r: polScore / SUBJECT_MAX_SCORES.politics },
  ];
  ratios.sort((a, b) => a.r - b.r);
  const weakestSubject = ratios[0].s;

  const sanDelta = isFinal
    ? 0
    : totalScore >= targetCutoff * stageCap
      ? 4
      : totalScore >= targetCutoff * stageCap - 22
        ? -2
        : -6;
  const healthDelta = isFinal ? 0 : -3;

  const diagnosis = isFinal
    ? admitted
      ? `总分 ${totalScore.toFixed(1)} 稳过 ${state.school.school_name} 复试线（${targetCutoff.toFixed(0)}），四科单科线全过！`
      : !passedSingleCutoffs
        ? `总分 ${totalScore.toFixed(1)}，但单科存在短板（最弱科：${SUBJECT_NAMES[weakestSubject]}），未能通过单科线。`
        : `总分 ${totalScore.toFixed(1)} 距离 ${state.school.school_name} 均线（${targetCutoff.toFixed(0)}）尚差 ${(targetCutoff - totalScore).toFixed(1)} 分。`
    : `自动阅卷完成：本阶段最薄弱科目为「${SUBJECT_NAMES[weakestSubject]}」，建议下阶段优先补齐该科核心考点。`;

  return {
    week: isFinal ? 41 : state.week,
    title: isFinal ? '11408 全国硕士研究生招生初试（自动阅卷）' : MOCK_EXAM_TITLES[state.week] ?? `W${state.week} 阶段全真模考`,
    isFinal,
    subjectScores: {
      math1: mathScore,
      cs408: cs408Score,
      eng1: engScore,
      politics: polScore,
    },
    totalScore,
    targetCutoff,
    singleCutoffs,
    passedSingleCutoffs,
    admitted,
    winRateAfter: est.winRate,
    weakestSubject,
    diagnosis,
    sanDelta,
    healthDelta,
  };
}

function recordWeekHistory(
  state: HumanGameState,
  hoursAllocated: number,
  monologue: string,
  eventRecord: WeekEventRecord | null,
  actionType: string,
  actionNote: string
): WeekRunRecord {
  const est = estimateScoresAndWinRate(
    state.subjectMastery,
    state.san,
    state.health,
    state.school,
    state.yearDifficulty,
    state.week,
    state.chosenRoute
  );
  return {
    week: state.week,
    act: actForWeek(state.week),
    active_math1_route: state.chosenRoute?.math1_base_route ?? 'red',
    hours_allocated: hoursAllocated,
    hours_cumulative: Number(state.hoursCumulative.toFixed(1)),
    san: Number(state.san.toFixed(1)),
    health: Number(state.health.toFixed(1)),
    fatigue: Number(state.fatigue.toFixed(1)),
    unlocked_count: state.unlockedCards,
    mean_r_unlocked: Number(
      clamp(
        (state.subjectMastery.math1 + state.subjectMastery.cs408 + state.subjectMastery.eng1 + state.subjectMastery.politics) / 400,
        0.15,
        0.95
      ).toFixed(3)
    ),
    actions: [
      {
        action_type: actionType,
        hours: hoursAllocated,
        note: actionNote,
      },
    ],
    route_switch: null,
    event: eventRecord,
    monologue,
    node_states: {},
    mock_exam: null,
    monte_carlo: {
      samples: 5000,
      win_rate: est.winRate,
      p10: est.p10,
      p50: est.p50,
      p90: est.p90,
      subject_means: est.subjectMeans,
      single_pass_rates: est.singlePassRates,
    },
  };
}

function advanceToNextWeek(
  next: HumanGameState,
  eventsCatalog: RandomEventDef[]
): HumanGameState {
  const nextWeek = next.week + 1;
  if (nextWeek > 40) {
    const finalExam = runAutoSimulatedExam({ ...next, week: 41 }, true);
    const done: HumanGameState = {
      ...next,
      week: 41,
      phase: 'final_exam',
      activeEvent: null,
      activeStudyCards: [],
      activeExam: finalExam,
      finalExam,
    };
    saveHumanGame(done);
    return done;
  }

  const updated: HumanGameState = {
    ...next,
    week: nextWeek,
    activeEvent: null,
    activeStudyCards: [],
    activeExam: null,
  };

  // Fixed W2 onboarding event
  if (nextWeek === 2) {
    updated.phase = 'onboarding_event';
    updated.activeEvent = FIXED_ONBOARDING_EVENTS[2];
    saveHumanGame(updated);
    return updated;
  }

  // Fixed W3 route selection
  if (nextWeek === 3) {
    updated.phase = 'route_selection';
    saveHumanGame(updated);
    return updated;
  }

  // Auto-simulated Mock Exam weeks (no manual paper solving)
  if (MOCK_EXAM_WEEKS.has(nextWeek)) {
    const exam = runAutoSimulatedExam(updated, false);
    updated.phase = 'mock_exam';
    updated.activeExam = exam;
    saveHumanGame(updated);
    return updated;
  }

  // Dynamic Random Event check (every 3-5 weeks; higher chance if SAN/Health is low)
  const weeksSinceEvent = nextWeek - updated.lastEventWeek;
  const risk = computeSanHealthRisk(updated.san, updated.health);
  const baseEventChance = weeksSinceEvent >= 5 ? 0.85 : weeksSinceEvent >= 3 ? 0.36 : 0;
  const adjustedChance = clamp(baseEventChance * (0.9 + (risk.negativeWeightMult - 1) * 0.25), 0, 0.92);

  if (
    eventsCatalog.length > 0 &&
    weeksSinceEvent >= 3 &&
    seededRand(updated.seed + nextWeek * 71) < adjustedChance
  ) {
    const drawn = drawDynamicEventForWeek(updated, eventsCatalog);
    if (drawn) {
      updated.phase = 'random_event';
      updated.activeEvent = drawn;
      saveHumanGame(updated);
      return updated;
    }
  }

  // Default: 3-choice weekly study decision
  updated.phase = 'weekly_decision';
  updated.activeStudyCards = generateStudyCardsForWeek(updated);
  saveHumanGame(updated);
  return updated;
}

export function applyHumanEventChoice(
  state: HumanGameState,
  choice: EventChoiceDef,
  eventsCatalog: RandomEventDef[]
): HumanGameState {
  const ev = state.activeEvent;
  if (!ev) return state;

  const hours = clamp(44 + (choice.hours_delta ?? 0), 20, 62);
  let san = clamp(state.san + (choice.san_delta ?? 0), 15, 100);
  const fatigue = clamp(state.fatigue + (choice.fatigue_delta ?? 0), 0, 100);
  const healthDelta =
    choice.choice_id === 'health_and_rhythm_first'
      ? 10
      : -(choice.fatigue_delta ?? 0) * 0.55 + (choice.san_delta && choice.san_delta > 0 ? 1.5 : 0);
  const health = clamp(state.health + healthDelta, 20, 100);

  // SAN rebound recovery when a negative/low-yield event resolves while SAN or Health is low
  const polarity = classifyEventPolarity(ev);
  let reboundSan = 0;
  if (
    (polarity === 'negative' || polarity === 'low_yield') &&
    (state.san < 65 || state.health < 68)
  ) {
    reboundSan = computeSanHealthRisk(state.san, state.health).reboundSanRecovery;
    san = clamp(san + reboundSan, 15, 100);
  }

  const nextMastery = { ...state.subjectMastery };
  const gainPts = Number((((choice.depth_boost ?? 0) + (choice.prof_boost ?? 0)) * 65 + 1.4).toFixed(1));
  if (choice.target_subject) {
    nextMastery[choice.target_subject] = clamp(nextMastery[choice.target_subject] + gainPts, 5, 99);
  } else {
    (['math1', 'cs408', 'eng1', 'politics'] as Subject[]).forEach((s) => {
      nextMastery[s] = clamp(nextMastery[s] + gainPts * 0.45, 5, 99);
    });
  }

  const feedbackParts = [
    `「${choice.label}」`,
    choice.san_delta ? `SAN ${choice.san_delta > 0 ? '+' : ''}${choice.san_delta}` : '',
    reboundSan > 0 ? `情绪缓冲回复 SAN +${reboundSan}` : '',
    Math.abs(healthDelta) >= 1 ? `健康 ${healthDelta > 0 ? '+' : ''}${Math.round(healthDelta)}` : '',
  ].filter(Boolean);

  const eventRec: WeekEventRecord = {
    event_id: ev.event_id,
    title: ev.title,
    act: ev.act ?? actForWeek(state.week),
    period_id: ev.period_id ?? null,
    period_label: ev.period_label ?? null,
    calendar_month: ev.calendar_month ?? null,
    event_tier: ev.event_tier ?? 'seasonal',
    description: ev.description,
    choice_id: choice.choice_id,
    choice_label: choice.label,
    choice_description: choice.description ?? '',
    hours_delta: choice.hours_delta ?? 0,
    san_delta: (choice.san_delta ?? 0) + reboundSan,
    fatigue_delta: choice.fatigue_delta ?? 0,
    target_subject: choice.target_subject ?? null,
    effect_summary: feedbackParts.join(' · '),
  };

  const nextState: HumanGameState = {
    ...state,
    san,
    health,
    fatigue,
    hoursCumulative: state.hoursCumulative + hours,
    unlockedCards: Math.min(78, state.unlockedCards + 1),
    subjectMastery: nextMastery,
    triggeredEventIds: [...state.triggeredEventIds, ev.event_id],
    lastEventWeek: state.week,
    lastFeedback: feedbackParts.join(' · '),
  };

  const weekRec = recordWeekHistory(
    nextState,
    hours,
    `W${state.week} 事件抉择：${feedbackParts.join(' · ')}`,
    eventRec,
    'random_event',
    `${ev.title}:${choice.label}`
  );
  nextState.weeksHistory = [...state.weeksHistory, weekRec];

  return advanceToNextWeek(nextState, eventsCatalog);
}

export function applyHumanRouteSelection(
  state: HumanGameState,
  route: KaoyanRouteDef,
  eventsCatalog: RandomEventDef[]
): HumanGameState {
  const san = clamp(state.san + 5, 15, 100);
  const health = clamp(state.health + 2, 20, 100);
  const nextMastery = { ...state.subjectMastery };
  nextMastery.math1 = clamp(nextMastery.math1 + 2.5 * route.gameplay_modifiers.math_depth_mult, 5, 99);
  nextMastery.cs408 = clamp(nextMastery.cs408 + 2.5 * route.gameplay_modifiers.cs408_mult, 5, 99);

  const feedback = `已定轨流派「${route.name}」· ${route.gameplay_modifiers.summary}`;
  const eventRec: WeekEventRecord = {
    event_id: 'evt_onboard_w3_route_choice',
    title: '考研信息搜集③ · 学长学姐路线定轨',
    act: 'act1_foundation',
    period_id: 'p0_onboarding_intel',
    period_label: '3月下旬 · 考研流派定轨（固定）',
    calendar_month: '3月下旬',
    event_tier: 'milestone',
    description: route.tagline,
    choice_id: route.route_id,
    choice_label: route.name,
    choice_description: route.senior_quote,
    san_delta: 5,
    effect_summary: feedback,
  };

  const nextState: HumanGameState = {
    ...state,
    chosenRoute: route,
    san,
    health,
    hoursCumulative: state.hoursCumulative + 46,
    unlockedCards: Math.min(78, state.unlockedCards + 2),
    subjectMastery: nextMastery,
    triggeredEventIds: [...state.triggeredEventIds, 'evt_onboard_w3_route_choice'],
    lastEventWeek: state.week,
    lastFeedback: feedback,
  };

  const weekRec = recordWeekHistory(
    nextState,
    46,
    feedback,
    eventRec,
    'route_switch',
    `定轨:${route.name}`
  );
  nextState.weeksHistory = [...state.weeksHistory, weekRec];

  return advanceToNextWeek(nextState, eventsCatalog);
}

export function applyHumanStudyCard(
  state: HumanGameState,
  card: HumanStudyCard,
  eventsCatalog: RandomEventDef[]
): HumanGameState {
  const nextMastery = { ...state.subjectMastery };
  (['math1', 'cs408', 'eng1', 'politics'] as Subject[]).forEach((s) => {
    const delta = card.effects.subjectDelta[s] ?? 0;
    if (delta !== 0) {
      nextMastery[s] = clamp(Number((nextMastery[s] + delta).toFixed(1)), 5, 99);
    }
  });

  const san = clamp(state.san + card.effects.sanDelta, 15, 100);
  const health = clamp(state.health + card.effects.healthDelta, 20, 100);
  const fatigue = clamp(state.fatigue + card.effects.fatigueDelta, 0, 100);
  const feedback = `W${state.week} 执行「${card.title}」· ${card.effectBadges.map((b) => b.text).join(' · ')}`;

  const nextState: HumanGameState = {
    ...state,
    san,
    health,
    fatigue,
    hoursCumulative: state.hoursCumulative + card.effects.hours,
    unlockedCards: Math.min(78, state.unlockedCards + card.effects.unlockDelta),
    subjectMastery: nextMastery,
    lastFeedback: feedback,
  };

  const weekRec = recordWeekHistory(
    nextState,
    card.effects.hours,
    feedback,
    null,
    card.subject === 'rest' ? 'rest_recover' : 'learn_new',
    card.title
  );
  nextState.weeksHistory = [...state.weeksHistory, weekRec];

  return advanceToNextWeek(nextState, eventsCatalog);
}

export function acknowledgeHumanMockExam(
  state: HumanGameState,
  eventsCatalog: RandomEventDef[]
): HumanGameState {
  const exam = state.activeExam;
  if (!exam || exam.isFinal) return state;

  const san = clamp(state.san + exam.sanDelta, 15, 100);
  const health = clamp(state.health + exam.healthDelta, 20, 100);
  const nextMastery = { ...state.subjectMastery };
  // Post-mock review boosts weakest subject slightly
  nextMastery[exam.weakestSubject] = clamp(nextMastery[exam.weakestSubject] + 2.2, 5, 99);

  const feedback = `${exam.title} 自动阅卷 ${exam.totalScore.toFixed(1)} 分 · 最弱科 ${SUBJECT_NAMES[exam.weakestSubject]} 复盘 +2.2`;

  const nextState: HumanGameState = {
    ...state,
    san,
    health,
    fatigue: clamp(state.fatigue + 4, 0, 100),
    hoursCumulative: state.hoursCumulative + 44,
    unlockedCards: Math.min(78, state.unlockedCards + 1),
    subjectMastery: nextMastery,
    lastFeedback: feedback,
  };

  const weekRec = recordWeekHistory(
    nextState,
    44,
    feedback,
    null,
    'mini_mock',
    `${exam.title} (${exam.totalScore.toFixed(1)}分)`
  );
  nextState.weeksHistory = [...state.weeksHistory, weekRec];

  return advanceToNextWeek(nextState, eventsCatalog);
}

/**
 * Project a HumanGameState into a CompactRunLog so SpireTopHud, LinearProgressMapView,
 * WinRateChartPopover, and BattleReportView work natively with the human player's run.
 */
export function buildHumanRunLog(state: HumanGameState): CompactRunLog {
  const est = estimateScoresAndWinRate(
    state.subjectMastery,
    state.san,
    state.health,
    state.school,
    state.yearDifficulty,
    Math.min(40, state.week),
    state.chosenRoute
  );

  const currentLiveWeek: WeekRunRecord = {
    week: Math.min(40, state.week),
    act: actForWeek(Math.min(40, state.week)),
    active_math1_route: state.chosenRoute?.math1_base_route ?? 'red',
    hours_allocated: 46,
    hours_cumulative: Number(state.hoursCumulative.toFixed(1)),
    san: Number(state.san.toFixed(1)),
    health: Number(state.health.toFixed(1)),
    fatigue: Number(state.fatigue.toFixed(1)),
    unlocked_count: state.unlockedCards,
    mean_r_unlocked: Number(
      clamp(
        (state.subjectMastery.math1 + state.subjectMastery.cs408 + state.subjectMastery.eng1 + state.subjectMastery.politics) / 400,
        0.15,
        0.95
      ).toFixed(3)
    ),
    actions: [],
    route_switch: null,
    event: null,
    monologue: state.lastFeedback ?? '正在推进本周备考决策...',
    node_states: {},
    mock_exam: null,
    monte_carlo: {
      samples: 5000,
      win_rate: est.winRate,
      p10: est.p10,
      p50: est.p50,
      p90: est.p90,
      subject_means: est.subjectMeans,
      single_pass_rates: est.singlePassRates,
    },
  };

  const weeks =
    state.weeksHistory.length > 0
      ? state.week <= 40
        ? [...state.weeksHistory, currentLiveWeek]
        : state.weeksHistory
      : [currentLiveWeek];

  const finalSnap = state.finalExam;
  const emptyTrace = (subject: Subject) => ({
    exam_id: `human_final_${subject}`,
    subject,
    archetype: 'human',
    seed: state.seed,
    duration_minutes: 180,
    total_max_score: SUBJECT_MAX_SCORES[subject],
    total_awarded_score: finalSnap?.subjectScores[subject] ?? est.subjectMeans[subject],
    san_start: state.san,
    san_end: state.san,
    time_exhausted_questions: 0,
    loss_breakdown: {},
    attempts: [],
  });

  return {
    schema_version: '0.5.0',
    run_id: state.runId,
    profile_id: state.chosenRoute?.route_id ?? 'human_player',
    profile_name: state.chosenRoute
      ? `玩家 · ${state.chosenRoute.short_label}`
      : '人类玩家 · 待定轨',
    archetype: 'steady',
    initial_math1_route: state.chosenRoute?.math1_base_route ?? 'red',
    target_school_id: state.school.school_id,
    target_school_name: state.school.school_name,
    seed: state.seed,
    exam_year_difficulty: state.yearDifficulty,
    budget_hours_total: 1850,
    weeks,
    final_exam: {
      subject_scores: finalSnap?.subjectScores ?? est.subjectMeans,
      total_score: finalSnap?.totalScore ?? est.p50,
      single_cutoffs: state.school.cutoff_model.single_cutoffs,
      target_total_cutoff: state.school.cutoff_model.total_mean,
      passed_single_cutoffs: finalSnap?.passedSingleCutoffs ?? false,
      admitted: finalSnap?.admitted ?? false,
      math1_trace: emptyTrace('math1'),
      cs408_trace: emptyTrace('cs408'),
      math1_stems: {},
    },
    summary: {
      total_hours_spent: Number(state.hoursCumulative.toFixed(1)),
      cards_unlocked: state.unlockedCards,
      math1_cards_unlocked: Math.round(state.unlockedCards * 0.34),
      final_san: Number(state.san.toFixed(1)),
      route_switches: state.chosenRoute ? 1 : 0,
      math1_mock_trajectory: [],
      events_triggered: state.triggeredEventIds.length,
      final_total_score: finalSnap?.totalScore ?? est.p50,
      final_math1_score: finalSnap?.subjectScores.math1 ?? est.subjectMeans.math1,
      final_cs408_score: finalSnap?.subjectScores.cs408 ?? est.subjectMeans.cs408,
      pre_exam_win_rate: est.winRate,
      admitted: finalSnap?.admitted ?? false,
      highlights: state.lastFeedback ? [state.lastFeedback] : [],
    },
  };
}
