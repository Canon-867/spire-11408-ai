import {
  evaluatePriorTrust,
  loadTrainingPriors,
  type AiDataAccessMode,
  type TrainingPriorBundle,
} from './aiPolicyPriors';
import {
  classifyEventPolarity,
  computeSanHealthRisk,
  estimateScoresAndWinRate,
  evaluateSchoolsForCandidate,
  getEnglishStrategySpec,
  getPoliticsStrategySpec,
  getSchoolRegionalBias,
  type HumanGameState,
  type HumanStudyCard,
} from './humanGameEngine';
import type { EventChoiceDef, KaoyanRouteDef, SchoolCutoff, Subject } from '../types/schema';

export type AiProviderMode = 'builtin' | 'openai_compatible';
export type AiPersonaStyle =
  | 'steady'
  | 'balanced'
  | 'ambitious'
  | 'cs408_specialist'
  | 'health_longrunner'
  | 'pragmatic_switch';

export interface AiAgentConfig {
  provider: AiProviderMode;
  persona: AiPersonaStyle;
  dataAccessMode: AiDataAccessMode;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface AiPresetEndpoint {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
  note: string;
}

export const AI_ENDPOINT_PRESETS: AiPresetEndpoint[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    note: '性价比高，中文考研语境自然',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    note: 'OpenAI 官方兼容接口',
  },
  {
    id: 'ollama',
    label: '本地 Ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:14b',
    note: '无需 API Key，本地直接推理',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash',
    note: '聚合多厂商大模型',
  },
];

export const AI_PERSONA_ORDER: AiPersonaStyle[] = [
  'balanced',
  'steady',
  'ambitious',
  'cs408_specialist',
  'health_longrunner',
  'pragmatic_switch',
];

export const AI_PERSONA_META: Record<
  AiPersonaStyle,
  { label: string; badge: string; desc: string }
> = {
  balanced: {
    label: '科学均衡派',
    badge: '过程奖励最优',
    desc: '动态权衡总分估分、单科线安全垫与心态健康，是最标准的理性基准线',
  },
  steady: {
    label: '稳健保底派',
    badge: '高下限防崩盘',
    desc: '偏爱红开/均衡路线与稳妥志愿，绝不赌小概率奇迹，优先保住单科线',
  },
  ambitious: {
    label: '名校冲顶派',
    badge: 'C9高上限倾向',
    desc: '偏好蓝基红强/高深度路线与名校排名，但仍在心态/健康触及红线前理性止损',
  },
  cs408_specialist: {
    label: '408硬核拉分派',
    badge: '专业课倾斜',
    desc: '侧重把 408 做成绝对拉分长板，前期少耗公共课精力，后期集中收口',
  },
  health_longrunner: {
    label: '长期主义养生派',
    badge: '低方差稳复利',
    desc: '严格守住健康≥75与SAN≥70以压低负面事件概率，靠稳定出勤与复盘取胜',
  },
  pragmatic_switch: {
    label: '务实捡漏派',
    badge: '水区高ROI定校',
    desc: '10月定校极度务实，善用适中区/水区压分红利，优先最大化上岸概率而非盲目追名校',
  },
};

const AI_CONFIG_STORAGE_KEY = 'spire_11408_ai_agent_config_v1';

export const DEFAULT_AI_CONFIG: AiAgentConfig = {
  provider: 'builtin',
  persona: 'balanced',
  dataAccessMode: 'hybrid_verified',
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  apiKey: '',
};

const VALID_PERSONAS = new Set<string>(AI_PERSONA_ORDER);

export function loadAiAgentConfig(): AiAgentConfig {
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_AI_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AiAgentConfig>;
    return {
      provider: parsed.provider === 'openai_compatible' ? 'openai_compatible' : 'builtin',
      persona:
        typeof parsed.persona === 'string' && VALID_PERSONAS.has(parsed.persona)
          ? (parsed.persona as AiPersonaStyle)
          : 'balanced',
      dataAccessMode:
        parsed.dataAccessMode === 'no_data_blind' ? 'no_data_blind' : 'hybrid_verified',
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
        ? parsed.baseUrl.trim()
        : DEFAULT_AI_CONFIG.baseUrl,
      model: typeof parsed.model === 'string' && parsed.model.trim()
        ? parsed.model.trim()
        : DEFAULT_AI_CONFIG.model,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    };
  } catch {
    return DEFAULT_AI_CONFIG;
  }
}

export function saveAiAgentConfig(config: AiAgentConfig): void {
  try {
    window.localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export interface AiDecisionOutput {
  choiceIndex: number;
  choiceTitle: string;
  reason: string;
  source: 'llm' | 'builtin';
  modelLabel: string;
  usedPriorWeight?: number;
  fallbackNote?: string;
}

export interface AiEvalOptions {
  dataAccessMode?: AiDataAccessMode;
  rulesFingerprint?: string;
  priors?: TrainingPriorBundle | null;
}

const SUBJECT_NAMES: Record<Subject, string> = {
  math1: '数学一',
  cs408: '计算机408',
  eng1: '英语一',
  politics: '政治',
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function getPersonaWeights(persona: AiPersonaStyle) {
  switch (persona) {
    case 'steady':
      return {
        scoreWeight: 1.05,
        riskPenalty: 1.55,
        sanWeight: 1.35,
        cutoffWeight: 1.45,
        cs408Bias: 1.0,
        prestigeWeight: 0.75,
        minWinTarget: 0.62,
        restSanTrigger: 66,
        restHealthTrigger: 70,
        lenientZoneBonus: 3.0,
      };
    case 'ambitious':
      return {
        scoreWeight: 1.38,
        riskPenalty: 0.88,
        sanWeight: 0.82,
        cutoffWeight: 1.15,
        cs408Bias: 1.05,
        prestigeWeight: 1.55,
        minWinTarget: 0.36,
        restSanTrigger: 54,
        restHealthTrigger: 58,
        lenientZoneBonus: 0.0,
      };
    case 'cs408_specialist':
      return {
        scoreWeight: 1.25,
        riskPenalty: 1.1,
        sanWeight: 0.95,
        cutoffWeight: 1.25,
        cs408Bias: 1.35,
        prestigeWeight: 1.1,
        minWinTarget: 0.5,
        restSanTrigger: 58,
        restHealthTrigger: 62,
        lenientZoneBonus: 1.0,
      };
    case 'health_longrunner':
      return {
        scoreWeight: 1.08,
        riskPenalty: 1.8,
        sanWeight: 1.55,
        cutoffWeight: 1.3,
        cs408Bias: 1.0,
        prestigeWeight: 0.9,
        minWinTarget: 0.56,
        restSanTrigger: 72,
        restHealthTrigger: 76,
        lenientZoneBonus: 2.0,
      };
    case 'pragmatic_switch':
      return {
        scoreWeight: 1.15,
        riskPenalty: 1.35,
        sanWeight: 1.15,
        cutoffWeight: 1.5,
        cs408Bias: 1.05,
        prestigeWeight: 0.45,
        minWinTarget: 0.68,
        restSanTrigger: 62,
        restHealthTrigger: 66,
        lenientZoneBonus: 8.5,
      };
    case 'balanced':
    default:
      return {
        scoreWeight: 1.2,
        riskPenalty: 1.18,
        sanWeight: 1.05,
        cutoffWeight: 1.3,
        cs408Bias: 1.05,
        prestigeWeight: 1.0,
        minWinTarget: 0.48,
        restSanTrigger: 60,
        restHealthTrigger: 65,
        lenientZoneBonus: 2.0,
      };
  }
}

function computeSingleCutoffGap(
  subjectMeans: Record<Subject, number>,
  cutoffs: Record<Subject, number>
): { weakest: Subject; worstGap: number } {
  const subjects: Subject[] = ['math1', 'cs408', 'eng1', 'politics'];
  let weakest: Subject = 'math1';
  let worstGap = Infinity;
  for (const s of subjects) {
    const gap = subjectMeans[s] - cutoffs[s];
    if (gap < worstGap) {
      worstGap = gap;
      weakest = s;
    }
  }
  return { weakest, worstGap };
}

/**
 * Built-in state-aware lookahead AI (Process Reward + Rational Guardrails + Version-Verified Priors):
 * - Personas ONLY tilt preference weights within rational bounds (never suicidal).
 * - If dataAccessMode === 'no_data_blind' OR rulesFingerprint mismatches cached training priors,
 *   empirical prior weight is strictly 0 (100% live forward search).
 */
export function decideWithBuiltinAi(
  game: HumanGameState,
  routes: KaoyanRouteDef[],
  persona: AiPersonaStyle = 'balanced',
  schools: SchoolCutoff[] = [],
  options?: AiEvalOptions
): AiDecisionOutput {
  const pw = getPersonaWeights(persona);
  const dataAccessMode = options?.dataAccessMode ?? 'hybrid_verified';
  const activePriors =
    options?.priors !== undefined
      ? options.priors
      : dataAccessMode === 'hybrid_verified'
        ? loadTrainingPriors()
        : null;
  const trust =
    options?.rulesFingerprint
      ? evaluatePriorTrust(activePriors, options.rulesFingerprint, dataAccessMode)
      : {
          trustWeight: 0,
          status: dataAccessMode === 'no_data_blind' ? ('blind_mode' as const) : ('none' as const),
          label: dataAccessMode === 'no_data_blind' ? '无数据纯推演' : '纯实时推演',
          note: '',
        };

  const totalWeeks = game.totalWeeks ?? 48;
  const baseEst = estimateScoresAndWinRate(
    game.subjectMastery,
    game.san,
    game.health,
    game.school,
    game.yearDifficulty,
    Math.min(totalWeeks, game.week),
    game.chosenRoute,
    game.politicsStrategy,
    totalWeeks
  );
  const baseRisk = computeSanHealthRisk(game.san, game.health);
  const modeSuffix =
    dataAccessMode === 'no_data_blind'
      ? '·无数据'
      : trust.trustWeight > 0
        ? `·先验${Math.round(trust.trustWeight * 100)}%`
        : '·纯推演';
  const modelLabel = `${AI_PERSONA_META[persona].label}${modeSuffix}`;

  // 1. Mock Exam acknowledgement
  if (game.phase === 'mock_exam' && game.activeExam) {
    const weakName = SUBJECT_NAMES[game.activeExam.weakestSubject];
    return {
      choiceIndex: 0,
      choiceTitle: `收卷复盘 · 补强${weakName}`,
      reason: `本次模考总分 ${game.activeExam.totalScore.toFixed(1)}，最薄弱科为${weakName}，立刻收卷复盘定向补漏进入下周。`,
      source: 'builtin',
      modelLabel,
      usedPriorWeight: trust.trustWeight,
    };
  }

  // 1b. W29 Fixed Official October School Registration (10月正式报名定校)
  if (game.phase === 'school_registration') {
    const pool = schools.length > 0 ? schools : [game.dreamSchool];
    const evals = evaluateSchoolsForCandidate(game, pool);
    const dreamIdx = Math.max(
      0,
      pool.findIndex((s) => s.school_id === game.dreamSchool.school_id)
    );
    const dreamEval = evals[dreamIdx];
    const hasViableSchool = evals.some((e) => e.winRate >= 0.45);

    let bestIdx = dreamIdx;
    let bestUtility = -Infinity;

    evals.forEach((ev, idx) => {
      const rankPrestige = Math.max(1, 26 - (ev.school.cs_rank ?? 12));
      const bias = getSchoolRegionalBias(ev.school);
      const zoneBonus =
        bias.zone === 'lenient'
          ? pw.lenientZoneBonus
          : bias.zone === 'moderate'
            ? pw.lenientZoneBonus * 0.45
            : 0;
      const winPenalty =
        ev.winRate < pw.minWinTarget ? (pw.minWinTarget - ev.winRate) * 95 : 0;
      // Rational guardrail: never register for a hopeless <18% school if a viable >=45% school exists
      const hopelessPenalty = hasViableSchool && ev.winRate < 0.18 ? 120 : 0;
      const dreamBonus = ev.school.school_id === game.dreamSchool.school_id ? 4.5 : 0;
      const utility =
        ev.winRate * 42 +
        rankPrestige * pw.prestigeWeight +
        zoneBonus +
        dreamBonus -
        winPenalty -
        hopelessPenalty;
      if (utility > bestUtility) {
        bestUtility = utility;
        bestIdx = idx;
      }
    });

    const chosen = evals[bestIdx];
    const keptDream = chosen.school.school_id === game.dreamSchool.school_id;
    const reason = keptDream
      ? `十月摸底后预计总分 ${chosen.projectedP50.toFixed(1)}（计入${chosen.zoneLabel}压分），对梦想校预测线 ${chosen.predictedCutoff} 胜率 ${(chosen.winRate * 100).toFixed(0)}%，决定坚守梦想院校！`
      : `原梦想校「${dreamEval.school.school_name}」在${dreamEval.zoneLabel}下胜率仅 ${(dreamEval.winRate * 100).toFixed(0)}%，按「${AI_PERSONA_META[persona].label}」思路改报「${chosen.school.school_name}」（${chosen.zoneLabel}，预测线 ${chosen.predictedCutoff}，胜率 ${(chosen.winRate * 100).toFixed(0)}%）。`;

    return {
      choiceIndex: bestIdx,
      choiceTitle: chosen.school.school_name,
      reason,
      source: 'builtin',
      modelLabel,
      usedPriorWeight: trust.trustWeight,
    };
  }

  // 2. W3 Fixed Senior Route Selection (pick among 6 Kaoyan routes)
  if (game.phase === 'route_selection' && routes.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;
    let bestReason = '';

    routes.forEach((rt, idx) => {
      const m = rt.gameplay_modifiers;
      let score =
        (m.math_depth_mult - 1) * 40 * pw.scoreWeight +
        (m.math_prof_mult - 1) * 38 * pw.scoreWeight +
        (m.cs408_mult - 1) * 42 * pw.scoreWeight * pw.cs408Bias +
        (m.eng_pol_mult - 1) * 26 * pw.scoreWeight -
        (m.san_drain_mult - 1) * 35 * pw.sanWeight -
        (m.health_drain_mult - 1) * 30 * pw.riskPenalty;

      // Persona preference nudges (rational, never extreme)
      if (game.backgroundId === 'cross_major_sprint' && rt.route_id === 'cs408_hardcore') {
        score += 9.5;
      }
      if (game.yearDifficulty === 'hard' && rt.route_id === 'blue_base_red_reinforce') {
        score += 8.0;
      }
      if (persona === 'cs408_specialist' && rt.route_id === 'cs408_hardcore') {
        score += 11.0;
      }
      if ((persona === 'steady' || persona === 'health_longrunner') && (rt.route_id === 'red_steady_wu_li' || rt.route_id === 'balanced_high_roi')) {
        score += 8.5;
      }
      if (persona === 'balanced' && rt.route_id === 'blue_base_red_reinforce') {
        score += 6.5;
      }
      if (persona === 'ambitious' && (rt.route_id === 'blue_zhangyu_all' || rt.route_id === 'blue_base_red_reinforce')) {
        score += 7.0;
      }
      if (persona === 'pragmatic_switch' && rt.route_id === 'balanced_high_roi') {
        score += 7.5;
      }

      // Version-verified empirical prior blending (strictly 0 in blind mode or stale version)
      const routePrior =
        trust.trustWeight > 0 && activePriors?.routeStats[rt.route_id]
          ? activePriors.routeStats[rt.route_id]
          : null;
      if (routePrior && routePrior.runs >= 3) {
        score += (routePrior.winRate - 0.5) * 35 * trust.trustWeight;
      }

      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
        const priorNote =
          routePrior && routePrior.runs >= 3
            ? `（同版本训练胜率 ${(routePrior.winRate * 100).toFixed(0)}%）`
            : '';
        if (rt.route_id === 'blue_base_red_reinforce') {
          bestReason = `结合${AI_PERSONA_META[persona].label}偏好与${game.yearDifficulty === 'hard' ? '偶数年偏难命题' : '目标校分数线'}，选「${rt.name}」兼顾数一概念深度与计算落地${priorNote}。`;
        } else if (rt.route_id === 'cs408_hardcore') {
          bestReason = `优先把 408 做成核心拉分项，定轨「${rt.name}」最大化专业课边际收益${priorNote}。`;
        } else if (rt.route_id === 'red_steady_wu_li' || rt.route_id === 'balanced_high_roi') {
          bestReason = `遵循「${AI_PERSONA_META[persona].label}」思路，选「${rt.name}」稳住心态健康底盘与全科下限${priorNote}。`;
        } else {
          bestReason = `综合当前底盘与「${AI_PERSONA_META[persona].label}」倾向，定轨「${rt.name}」预期综合收益最高${priorNote}。`;
        }
      }
    });

    return {
      choiceIndex: bestIdx,
      choiceTitle: routes[bestIdx].name,
      reason: bestReason,
      source: 'builtin',
      modelLabel,
      usedPriorWeight: trust.trustWeight,
    };
  }

  // 3. Onboarding Event (W1-W2) or Period Random Event
  if (
    (game.phase === 'onboarding_event' || game.phase === 'random_event') &&
    game.activeEvent &&
    game.activeEvent.choices.length > 0
  ) {
    const ev = game.activeEvent;
    const polarity = classifyEventPolarity(ev);
    let bestIdx = 0;
    let bestScore = -Infinity;
    let bestChoice: EventChoiceDef = ev.choices[0];
    let bestSummary = '';

    ev.choices.forEach((ch, idx) => {
      const nextSan = clamp(game.san + (ch.san_delta ?? 0), 15, 100);
      const healthDelta =
        ch.choice_id === 'health_and_rhythm_first'
          ? 10
          : -(ch.fatigue_delta ?? 0) * 0.55 + (ch.san_delta && ch.san_delta > 0 ? 1.5 : 0);
      const nextHealth = clamp(game.health + healthDelta, 20, 100);
      const nextMastery = { ...game.subjectMastery };
      const gainPts = ((ch.depth_boost ?? 0) + (ch.prof_boost ?? 0)) * 65 + 1.4;
      if (ch.target_subject) {
        nextMastery[ch.target_subject] = clamp(nextMastery[ch.target_subject] + gainPts, 5, 99);
      } else {
        (['math1', 'cs408', 'eng1', 'politics'] as Subject[]).forEach((s) => {
          nextMastery[s] = clamp(nextMastery[s] + gainPts * 0.45, 5, 99);
        });
      }

      const nextEst = estimateScoresAndWinRate(
        nextMastery,
        nextSan,
        nextHealth,
        game.school,
        game.yearDifficulty,
        game.week,
        game.chosenRoute,
        game.politicsStrategy
      );
      const nextRisk = computeSanHealthRisk(nextSan, nextHealth);

      const winDelta = (nextEst.winRate - baseEst.winRate) * 100;
      const scoreDelta = nextEst.p50 - baseEst.p50;
      const riskChange = nextRisk.negativeWeightMult - baseRisk.negativeWeightMult;
      const sanUrgency = game.san < pw.restSanTrigger ? 1.85 : 0.7;
      const healthUrgency = game.health < pw.restHealthTrigger ? 1.75 : 0.6;
      // Rational survival guardrail: if SAN < 45 or Health < 48, heavily penalize further drain
      const survivalPenalty =
        (game.san < 45 && (ch.san_delta ?? 0) < 0 ? Math.abs(ch.san_delta ?? 0) * 1.8 : 0) +
        (game.health < 48 && healthDelta < 0 ? Math.abs(healthDelta) * 1.6 : 0);

      // Version-verified event-choice empirical prior (strictly 0 in blind mode or stale version)
      const evKey = `${ev.event_id}:${ch.choice_id}`;
      const evPrior =
        trust.trustWeight > 0 && activePriors?.eventChoiceStats[evKey]
          ? activePriors.eventChoiceStats[evKey]
          : null;
      const priorBonus =
        evPrior && evPrior.picks >= 3 ? (evPrior.winRate - 0.5) * 18 * trust.trustWeight : 0;

      const utility =
        scoreDelta * 1.4 * pw.scoreWeight +
        winDelta * 2.6 * pw.cutoffWeight -
        riskChange * 14 * pw.riskPenalty +
        (ch.san_delta ?? 0) * 0.42 * sanUrgency * pw.sanWeight +
        healthDelta * 0.35 * healthUrgency -
        Math.max(0, (ch.fatigue_delta ?? 0) - 4) * 0.45 -
        survivalPenalty +
        priorBonus;

      if (utility > bestScore) {
        bestScore = utility;
        bestIdx = idx;
        bestChoice = ch;

        if ((game.san < pw.restSanTrigger || game.health < pw.restHealthTrigger) && ((ch.san_delta ?? 0) > 0 || healthDelta > 2)) {
          bestSummary = `当前 SAN ${Math.round(game.san)} / 健康 ${Math.round(game.health)} 偏低，选「${ch.label}」止损稳心态，把负面事件概率压下去。`;
        } else if (ch.target_subject) {
          bestSummary = `评估三项收益后，「${ch.label}」能直接补强${SUBJECT_NAMES[ch.target_subject]}且代价可控，${scoreDelta >= 0 ? `估分预计 +${scoreDelta.toFixed(1)}` : '整体损失最小'}。`;
        } else if (polarity === 'negative' || polarity === 'low_yield') {
          bestSummary = `面对高压事件，选「${ch.label}」能在保住复习节奏的同时最小化 SAN 与工时损耗。`;
        } else {
          bestSummary = `综合估分变化与心态负载，选「${ch.label}」的长期上岸期望收益最高。`;
        }
      }
    });

    return {
      choiceIndex: bestIdx,
      choiceTitle: bestChoice.label,
      reason: bestSummary,
      source: 'builtin',
      modelLabel,
      usedPriorWeight: trust.trustWeight,
    };
  }

  // 4. Weekly 3-Choice Study Cards
  if (game.phase === 'weekly_decision' && game.activeStudyCards.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;
    let bestCard: HumanStudyCard = game.activeStudyCards[0];
    let bestReason = '';

    const gapInfo = computeSingleCutoffGap(
      baseEst.subjectMeans,
      game.school.cutoff_model.single_cutoffs
    );

    game.activeStudyCards.forEach((card, idx) => {
      const nextMastery = { ...game.subjectMastery };
      (['math1', 'cs408', 'eng1', 'politics'] as Subject[]).forEach((s) => {
        const d = card.effects.subjectDelta[s] ?? 0;
        if (d !== 0) nextMastery[s] = clamp(nextMastery[s] + d, 5, 99);
      });
      const nextSan = clamp(game.san + card.effects.sanDelta, 15, 100);
      const nextHealth = clamp(game.health + card.effects.healthDelta, 20, 100);

      const nextEst = estimateScoresAndWinRate(
        nextMastery,
        nextSan,
        nextHealth,
        game.school,
        game.yearDifficulty,
        game.week,
        game.chosenRoute,
        game.politicsStrategy
      );
      const nextRisk = computeSanHealthRisk(nextSan, nextHealth);

      const scoreGain = nextEst.p50 - baseEst.p50;
      const winGainPct = (nextEst.winRate - baseEst.winRate) * 100;
      const riskDelta = nextRisk.negativeWeightMult - baseRisk.negativeWeightMult;

      // Persona-modulated recovery pull + hard rational survival guardrail below SAN 45 / Health 48
      const recoveryNeed =
        (game.san < pw.restSanTrigger ? (pw.restSanTrigger - game.san) * 0.45 : 0) +
        (game.health < pw.restHealthTrigger ? (pw.restHealthTrigger - game.health) * 0.4 : 0) +
        (game.san < 45 ? 14 : 0) +
        (game.health < 48 ? 12 : 0);
      const restBonus =
        card.subject === 'rest'
          ? recoveryNeed * pw.sanWeight + (game.week >= 38 ? -8 : 0)
          : 0;

      // Bonus for attacking the subject with worst cutoff gap or persona's specialty subject
      const weakSubjectBonus =
        card.subject !== 'rest' && card.subject === gapInfo.weakest
          ? 2.2 * pw.cutoffWeight
          : 0;
      const specialtyBonus =
        card.subject === 'cs408' ? (pw.cs408Bias - 1) * 6.0 : 0;

      const utility =
        scoreGain * 1.45 * pw.scoreWeight +
        winGainPct * 2.4 * pw.cutoffWeight -
        riskDelta * 16 * pw.riskPenalty +
        restBonus +
        weakSubjectBonus +
        specialtyBonus;

      if (utility > bestScore) {
        bestScore = utility;
        bestIdx = idx;
        bestCard = card;

        if (card.subject === 'rest') {
          bestReason = `当前 SAN ${Math.round(game.san)}、健康 ${Math.round(game.health)}（负面事件风险 ${baseRisk.riskPctLabel}），按「${AI_PERSONA_META[persona].label}」先休整回血防崩盘。`;
        } else if (card.subject === gapInfo.weakest) {
          bestReason = `${SUBJECT_NAMES[card.subject]}目前离目标单科线压力最大，重仓推进预计抬升 P50 估分 +${Math.max(0.4, scoreGain).toFixed(1)} 分。`;
        } else {
          bestReason = `目前 SAN ${Math.round(game.san)} / 健康 ${Math.round(game.health)} 状态良好，选「${card.shortTag}」兼顾提分效率与防疲劳过载。`;
        }
      }
    });

    return {
      choiceIndex: bestIdx,
      choiceTitle: bestCard.title,
      reason: bestReason,
      source: 'builtin',
      modelLabel,
      usedPriorWeight: trust.trustWeight,
    };
  }

  return {
    choiceIndex: 0,
    choiceTitle: '继续推进',
    reason: '按当前节奏稳步推进备考计划。',
    source: 'builtin',
    modelLabel,
    usedPriorWeight: trust.trustWeight,
  };
}

function buildLlmPromptPayload(
  game: HumanGameState,
  routes: KaoyanRouteDef[],
  persona: AiPersonaStyle,
  schools: SchoolCutoff[] = []
): { system: string; user: string; optionTitles: string[]; schoolIndexMap?: number[] } {
  const totalWeeks = game.totalWeeks ?? 48;
  const est = estimateScoresAndWinRate(
    game.subjectMastery,
    game.san,
    game.health,
    game.school,
    game.yearDifficulty,
    Math.min(totalWeeks, game.week),
    game.chosenRoute,
    game.politicsStrategy,
    totalWeeks
  );
  const risk = computeSanHealthRisk(game.san, game.health);
  const engSpec = getEnglishStrategySpec(game.englishStrategy);
  const polSpec = getPoliticsStrategySpec(game.politicsStrategy);

  const optionLines: string[] = [];
  const optionTitles: string[] = [];
  let schoolIndexMap: number[] | undefined;

  if (game.phase === 'school_registration') {
    const pool = schools.length > 0 ? schools : [game.dreamSchool];
    const evals = evaluateSchoolsForCandidate(game, pool);
    // Present top 8 most relevant schools (Dream School + best matches around current P50) to keep LLM tokens compact
    const indexed = evals.map((ev, origIdx) => ({ ev, origIdx }));
    const dreamItem = indexed.find((x) => x.ev.school.school_id === game.dreamSchool.school_id);
    const others = indexed
      .filter((x) => x.ev.school.school_id !== game.dreamSchool.school_id)
      .sort((a, b) => Math.abs(a.ev.margin - 4) - Math.abs(b.ev.margin - 4))
      .slice(0, 7);
    const shortlisted = dreamItem ? [dreamItem, ...others] : others.slice(0, 8);
    schoolIndexMap = shortlisted.map((x) => x.origIdx);

    shortlisted.forEach(({ ev }, idx) => {
      optionTitles.push(ev.school.school_name);
      optionLines.push(
        `[${idx}] ${ev.school.school_name} (${ev.school.tier}, #${ev.school.cs_rank ?? '-'}, ${ev.zoneLabel}, 英${ev.eng1Bias >= 0 ? '+' : ''}${ev.eng1Bias}/政${ev.politicsBias >= 0 ? '+' : ''}${ev.politicsBias}) | 预测线${ev.predictedCutoff} | 你估分${ev.projectedP50} | 胜率${(ev.winRate * 100).toFixed(0)}%`
      );
    });
  } else if (game.phase === 'route_selection') {
    routes.forEach((rt, idx) => {
      optionTitles.push(rt.name);
      optionLines.push(
        `[${idx}] ${rt.name}：${rt.tagline} | 加成：${rt.gameplay_modifiers.summary}`
      );
    });
  } else if (
    (game.phase === 'onboarding_event' || game.phase === 'random_event') &&
    game.activeEvent
  ) {
    game.activeEvent.choices.forEach((ch, idx) => {
      optionTitles.push(ch.label);
      optionLines.push(
        `[${idx}] ${ch.label}：${ch.description ?? ''} (SAN${ch.san_delta ?? 0}, 工时${ch.hours_delta ?? 0}h, 疲劳${ch.fatigue_delta ?? 0})`
      );
    });
  } else if (game.phase === 'weekly_decision') {
    game.activeStudyCards.forEach((c, idx) => {
      optionTitles.push(c.title);
      optionLines.push(
        `[${idx}] ${c.title} (${c.shortTag})：${c.headline} | 效果：${c.effectBadges.map((b) => b.text).join('，')}`
      );
    });
  }

  const system =
    '你是正在替人类玩家代打《考研11408·尖塔书桌》的AI军师。请根据当前局面从候选项中选出最优的一项，并用一句简洁自然的中文（20~50字）解释为什么这么选。必须只输出合法JSON：{"choiceIndex": 0, "reason": "一句话理由"}。';

  const user = [
    `风格：${AI_PERSONA_META[persona].label}（${AI_PERSONA_META[persona].desc}）`,
    `进度：第 ${game.week}/${totalWeeks} 周 | ${game.registeredSchoolLocked ? '已锁定报考校' : '当前梦想校'}：${game.school.school_name}（预测线${est.predictedCutoff}，${est.regionalBias.zoneLabel}：英一${est.regionalBias.eng1 >= 0 ? '+' : ''}${est.regionalBias.eng1}/政治${est.regionalBias.politics >= 0 ? '+' : ''}${est.regionalBias.politics}）| 难度：${game.yearDifficulty}`,
    `备考策略：英语=${engSpec.shortLabel}，政治=${polSpec.shortLabel}`,
    `状态：SAN=${Math.round(game.san)}/100，健康=${Math.round(game.health)}/100，负面事件概率=${risk.riskPctLabel}，预测胜率=${(est.winRate * 100).toFixed(1)}%，P50估分=${est.p50}`,
    `四科掌握度：数一 ${Math.round(game.subjectMastery.math1)}%，408 ${Math.round(game.subjectMastery.cs408)}%，英一 ${Math.round(game.subjectMastery.eng1)}%，政治 ${Math.round(game.subjectMastery.politics)}%`,
    game.chosenRoute ? `当前流派：${game.chosenRoute.name}` : '当前流派：尚未定轨',
    game.phase === 'school_registration'
      ? '当前阶段：10月研招网正式报名定校（请从以下候选院校中选择最终报考志愿！）'
      : game.activeEvent
        ? `当前事件：${game.activeEvent.title} — ${game.activeEvent.description}`
        : '当前阶段：常规周三选一学习决策',
    '候选项：',
    ...optionLines,
  ].join('\n');

  return { system, user, optionTitles, schoolIndexMap };
}

function parseLlmJsonReply(rawText: string, maxChoices: number): { choiceIndex: number; reason: string } | null {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const braceStart = candidate.indexOf('{');
  const braceEnd = candidate.lastIndexOf('}');
  if (braceStart === -1 || braceEnd <= braceStart) return null;

  try {
    const obj = JSON.parse(candidate.slice(braceStart, braceEnd + 1)) as {
      choiceIndex?: number;
      choice_index?: number;
      reason?: string;
    };
    const idxRaw = typeof obj.choiceIndex === 'number' ? obj.choiceIndex : obj.choice_index;
    const reason = typeof obj.reason === 'string' ? obj.reason.trim() : '';
    if (typeof idxRaw !== 'number' || !Number.isInteger(idxRaw)) return null;
    if (idxRaw < 0 || idxRaw >= maxChoices || !reason) return null;
    return { choiceIndex: idxRaw, reason };
  } catch {
    return null;
  }
}

/**
 * Unified AI decision entrypoint: uses real OpenAI-compatible LLM API when configured,
 * otherwise runs the built-in state-aware lookahead AI (and cleanly falls back on network/API errors).
 */
export async function decideNextHumanTurnWithAi(
  game: HumanGameState,
  routes: KaoyanRouteDef[],
  config: AiAgentConfig,
  signal?: AbortSignal,
  schools: SchoolCutoff[] = [],
  evalOptions?: Omit<AiEvalOptions, 'dataAccessMode'>
): Promise<AiDecisionOutput> {
  const fullEvalOptions: AiEvalOptions = {
    dataAccessMode: config.dataAccessMode ?? 'hybrid_verified',
    rulesFingerprint: evalOptions?.rulesFingerprint,
    priors: evalOptions?.priors,
  };

  // Mock exams don't need an external LLM call — acknowledge directly with instant diagnosis
  if (game.phase === 'mock_exam' || game.phase === 'final_exam') {
    return decideWithBuiltinAi(game, routes, config.persona, schools, fullEvalOptions);
  }

  const isLocalOllama =
    config.baseUrl.includes('127.0.0.1') || config.baseUrl.includes('localhost');

  if (
    config.provider !== 'openai_compatible' ||
    (!config.apiKey.trim() && !isLocalOllama)
  ) {
    return decideWithBuiltinAi(game, routes, config.persona, schools, fullEvalOptions);
  }

  const { system, user, optionTitles, schoolIndexMap } = buildLlmPromptPayload(
    game,
    routes,
    config.persona,
    schools
  );
  if (optionTitles.length === 0) {
    return decideWithBuiltinAi(game, routes, config.persona, schools, fullEvalOptions);
  }

  try {
    const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        model: config.model || 'deepseek-chat',
        temperature: 0.35,
        max_tokens: 180,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    const parsed = parseLlmJsonReply(content, optionTitles.length);
    if (!parsed) {
      throw new Error('模型返回格式无法解析');
    }

    const mappedChoiceIndex =
      schoolIndexMap && schoolIndexMap[parsed.choiceIndex] !== undefined
        ? schoolIndexMap[parsed.choiceIndex]
        : parsed.choiceIndex;

    return {
      choiceIndex: mappedChoiceIndex,
      choiceTitle: optionTitles[parsed.choiceIndex],
      reason: parsed.reason,
      source: 'llm',
      modelLabel: `${config.model || 'LLM'}${config.dataAccessMode === 'no_data_blind' ? '·无数据' : ''}`,
      usedPriorWeight: 0,
    };
  } catch (err) {
    const fallback = decideWithBuiltinAi(game, routes, config.persona, schools, fullEvalOptions);
    return {
      ...fallback,
      fallbackNote: `外部模型调用失败(${err instanceof Error ? err.message : '网络异常'})，已平滑降级至内置策略AI`,
    };
  }
}
