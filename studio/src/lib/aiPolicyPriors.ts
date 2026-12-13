import type { KaoyanRouteDef, RandomEventDef, SchoolCutoff } from '../types/schema';

export type AiDataAccessMode = 'hybrid_verified' | 'no_data_blind';

export interface RouteEmpiricalStat {
  runs: number;
  wins: number;
  winRate: number;
  avgScore: number;
}

export interface PersonaEmpiricalStat {
  runs: number;
  wins: number;
  winRate: number;
  avgScore: number;
  avgEndSan: number;
  avgEndHealth: number;
}

export interface EventChoiceEmpiricalStat {
  picks: number;
  wins: number;
  winRate: number;
}

export interface TrainingAbBenchmark {
  episodesPerArm: number;
  blindWinRate: number;
  hybridWinRate: number;
  blindAvgScore: number;
  hybridAvgScore: number;
}

export interface TrainingPriorBundle {
  schemaVersion: string;
  rulesFingerprint: string;
  trainedAt: string;
  episodesCount: number;
  routeStats: Record<string, RouteEmpiricalStat>;
  personaStats: Record<string, PersonaEmpiricalStat>;
  eventChoiceStats: Record<string, EventChoiceEmpiricalStat>;
  abBenchmark?: TrainingAbBenchmark;
}

export interface PriorTrustStatus {
  trustWeight: number; // 0..0.32 (capped so live forward search always stays primary >= 68%)
  status: 'none' | 'blind_mode' | 'stale_invalidated' | 'verified';
  label: string;
  note: string;
}

const PRIORS_STORAGE_KEY = 'spire_11408_training_priors_v1';
const ENGINE_RULES_EPOCH = 'v0.6.2';

/**
 * Deterministic FNV-1a 32-bit hash over active routes, events, and school cutoffs/regional biases.
 * Whenever any balance number, route buff, event effect, or school cutoff changes across versions,
 * this fingerprint changes automatically and invalidates stale empirical priors.
 */
export function computeRulesFingerprint(
  routes: KaoyanRouteDef[],
  events: RandomEventDef[],
  schools: SchoolCutoff[]
): string {
  const payload = JSON.stringify({
    epoch: ENGINE_RULES_EPOCH,
    routes: routes.map((r) => [
      r.route_id,
      r.gameplay_modifiers.math_depth_mult,
      r.gameplay_modifiers.math_prof_mult,
      r.gameplay_modifiers.cs408_mult,
      r.gameplay_modifiers.eng_pol_mult,
      r.gameplay_modifiers.san_drain_mult,
      r.gameplay_modifiers.health_drain_mult,
    ]),
    eventsCount: events.length,
    eventsSig: events.map((e) => [e.event_id, e.weight ?? 1, e.choices.length]),
    schoolsSig: schools.map((s) => [
      s.school_id,
      s.cutoff_model.total_mean,
      s.eng1_grading_bias ?? 0,
      s.politics_grading_bias ?? 0,
    ]),
  });

  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `${ENGINE_RULES_EPOCH}-${hex}`;
}

/**
 * Evaluate how much (if at all) cached training data may influence live AI decisions.
 * - If user enables "不看历史数据 (no_data_blind)", trustWeight is strictly 0.
 * - If rulesFingerprint mismatches (game version/balance changed), stale data is auto-invalidated (trustWeight = 0).
 * - Even when verified, trustWeight is capped at 0.32 so live forward lookahead always dominates.
 */
export function evaluatePriorTrust(
  priors: TrainingPriorBundle | null,
  currentFingerprint: string,
  dataAccessMode: AiDataAccessMode
): PriorTrustStatus {
  if (dataAccessMode === 'no_data_blind') {
    return {
      trustWeight: 0,
      status: 'blind_mode',
      label: '无数据纯推演模式',
      note: '已开启「不看历史数据」，AI 严格仅凭当前盘面与实时前瞻搜索决策。',
    };
  }
  if (!priors || priors.episodesCount <= 0) {
    return {
      trustWeight: 0,
      status: 'none',
      label: '尚未训练先验',
      note: '当前无历史训练数据，AI 自动采用纯实时前瞻推演；可前往「快速训练实验室」采集数据。',
    };
  }
  if (priors.rulesFingerprint !== currentFingerprint) {
    return {
      trustWeight: 0,
      status: 'stale_invalidated',
      label: '旧版数据已隔离',
      note: `旧数据指纹 ${priors.rulesFingerprint} ≠ 当前规则指纹 ${currentFingerprint}，已自动归零旧数据权重，防版本漂移过拟合！`,
    };
  }

  const trustWeight = Number(Math.min(0.32, (priors.episodesCount / 160) * 0.32).toFixed(2));
  return {
    trustWeight,
    status: 'verified',
    label: `版本校验通过 (权重 ${Math.round(trustWeight * 100)}%)`,
    note: `规则指纹 ${currentFingerprint} 匹配（${priors.episodesCount} 局训练数据），与实时前瞻搜索按 ${Math.round(trustWeight * 100)}:${Math.round((1 - trustWeight) * 100)} 融合。`,
  };
}

export function loadTrainingPriors(): TrainingPriorBundle | null {
  try {
    const raw = window.localStorage.getItem(PRIORS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TrainingPriorBundle;
    if (!parsed || typeof parsed.rulesFingerprint !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveTrainingPriors(priors: TrainingPriorBundle): void {
  try {
    window.localStorage.setItem(PRIORS_STORAGE_KEY, JSON.stringify(priors));
  } catch {
    // ignore
  }
}

export function clearTrainingPriors(): void {
  try {
    window.localStorage.removeItem(PRIORS_STORAGE_KEY);
  } catch {
    // ignore
  }
}
