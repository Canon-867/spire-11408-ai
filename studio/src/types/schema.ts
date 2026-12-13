// Core shared TypeScript schemas for Spire-11408-AI Broadcast Studio (WS-5)
// Supports both backend 0.2.0 and 0.3.0 RunLogs as well as static knowledge/school/curriculum/event catalogs.

export type Subject = 'math1' | 'cs408' | 'eng1' | 'politics';

export type SubDomain =
  | 'calculus'
  | 'linear_algebra'
  | 'probability'
  | 'ds'
  | 'co'
  | 'os'
  | 'cn'
  | 'eng_reading'
  | 'eng_writing'
  | 'pol_theory'
  | 'pol_sprint';

export type Archetype = 'steady' | 'gambler' | 'anxious';

export type Act = 'act1_foundation' | 'act2_reinforcement' | 'act3_sprint' | 'final_exam';

export type StudioViewMode = 'map' | 'replay' | 'exam' | 'arena' | 'copilot' | 'report';

export type ExamYearDifficulty = 'easy' | 'normal' | 'hard';

export type RunProfileId =
  | 'steady_red'
  | 'blue_zhangyu'
  | 'red_to_hybrid'
  | 'gambler_tilt_switch'
  | (string & {});

export type QuestionType = 'mcq' | 'fill' | 'big';

export type QuestionStatus = 'solved' | 'partial' | 'trapped' | 'skipped' | 'timeout';

export type LossAttribution =
  | 'unlearned'
  | 'forgotten'
  | 'low_depth'
  | 'low_proficiency'
  | 'time_pressure'
  | 'san_tilt';

export type CheckpointPhase = 'scan_keywords' | 'recall_memory' | 'execute_solution';

export type CorruptionLevel = 'clear' | 'foggy' | 'corrupted' | 'blank';

export type Frequency = 'very_high' | 'high' | 'medium' | 'low';

export type DecayProfile = 'concept_slow' | 'rote_fast' | 'skill_steady';

/** Compact per-node snapshot tuple: [retrievability, depth, proficiency, stability_days] */
export type NodeStateTuple = [number, number, number, number];

// ---------------------------------------------------------------------------
// Exam Traces & Two-Pass / Three-Pass Math-I Solver Records
// ---------------------------------------------------------------------------

export interface CheckpointOutcome {
  phase: CheckpointPhase;
  passed: boolean;
  note: string;
  trap_triggered?: string | null;
}

export interface QuestionAttempt {
  num: number;
  node_id: string;
  max_score: number;
  awarded_score: number;
  status: QuestionStatus;
  start_min: number;
  end_min: number;
  time_spent_min: number;
  drama_score: number;
  seen_keywords: string[];
  missed_keywords: string[];
  checkpoints: CheckpointOutcome[];
  loss_attribution?: LossAttribution | null;
  trap_note?: string | null;
  san_after: number;
  q_type?: QuestionType | null;
}

export interface ExamTrace {
  exam_id: string;
  subject: Subject;
  archetype: string;
  seed: number;
  duration_minutes: number;
  total_max_score: number;
  total_awarded_score: number;
  san_start: number;
  san_end: number;
  time_exhausted_questions: number;
  loss_breakdown: Partial<Record<LossAttribution, number>> & Record<string, number>;
  attempts: QuestionAttempt[];
}

export interface RubricStepResult {
  step_index: number;
  label: string;
  max_points: number;
  awarded_points: number;
  passed: boolean;
  step_difficulty: number;
  effective_theta: number;
  pass_prob: number;
  linked_node_id?: string | null;
  arithmetic_slip: boolean;
  fixed_in_review: boolean;
  note: string;
}

export interface PassActionEvent {
  pass_num: number;
  q_num: number;
  q_type: QuestionType;
  node_id: string;
  start_min: number;
  end_min: number;
  action:
    | 'solved'
    | 'deferred'
    | 'comeback_solved'
    | 'review_fixed'
    | 'review_checked'
    | 'timeout'
    | string;
  score_before: number;
  score_after: number;
  method: string;
  note: string;
}

export interface QuestionSolvingResult {
  num: number;
  q_type: QuestionType;
  node_id: string;
  stem: string;
  max_score: number;
  awarded_score: number;
  method: string;
  deferred_in_pass1: boolean;
  comeback_gain: number;
  review_fixed_gain: number;
  arithmetic_slip_occurred: boolean;
  total_time_min: number;
  rubric_steps: RubricStepResult[];
  trap_note?: string | null;
}

export interface Math1SolvingTrace {
  exam_id: string;
  strategy_id: string;
  strategy_name: string;
  seed: number;
  duration_minutes: number;
  time_used_minutes: number;
  mcq_score: number;
  fill_score: number;
  big_score: number;
  total_score: number;
  total_max_score: number;
  deferred_count: number;
  comeback_recovered_points: number;
  review_recovered_points: number;
  timeout_blank_count: number;
  mcq_trick_hits: number;
  questions: QuestionSolvingResult[];
  pass_events: PassActionEvent[];
}

export interface CompactRubricStep {
  step: number;
  label: string;
  awarded: number;
  max_pts: number;
  passed: boolean;
  theta: number;
  b: number;
  slip_fixed?: boolean;
}

export interface CompactBigRubric {
  num: number;
  node_id: string;
  awarded: number;
  max_score: number;
  method: string;
  steps: CompactRubricStep[];
}

export interface Math1PassSummary {
  strategy_id: string;
  deferred_count: number;
  comeback_recovered: number;
  review_recovered: number;
  mcq_trick_hits: number;
  timeout_blanks: number;
  big_rubrics?: CompactBigRubric[];
}

// ---------------------------------------------------------------------------
// 40-Week RunLog (0.2.0 & 0.3.0)
// ---------------------------------------------------------------------------

export interface WeekActionRecord {
  action_type: string; // learn_new | review_card | drill_pack | rest_recover | route_switch | mini_mock | random_event
  target_id?: string | null;
  hours: number;
  note: string;
  subject?: Subject;
}

export interface RouteSwitchRecord {
  week: number;
  from_route: string;
  to_route: string;
  efficiency_multiplier: number;
  reason: string;
}

export interface WeekEventRecord {
  event_id: string;
  title: string;
  act?: Act;
  period_id?: string | null;
  period_label?: string | null;
  calendar_month?: string | null;
  event_tier?: 'milestone' | 'seasonal' | 'campus' | string | null;
  description?: string;
  narrative?: string;
  category?: string;
  choice_id?: string;
  choice_label?: string;
  choice_description?: string;
  hours_delta?: number;
  san_delta?: number;
  fatigue_delta?: number;
  review_boost?: number;
  depth_boost?: number;
  prof_boost?: number;
  target_subject?: Subject | null;
  effect_summary?: string;
  effects?: Record<string, number | string | boolean>;
  r_delta?: number;
  notes?: string;
}

export interface CompactSheetSlot {
  num: number;
  q_type: QuestionType | string;
  node_id: string;
  awarded: number;
  max_score: number;
  status: QuestionStatus | string;
  drama: number;
}

export interface HighlightQuestionItem {
  stem: string;
  attempt: QuestionAttempt;
}

export interface MockCalibrationRecord {
  subject: Subject;
  prior_bias: number;
  posterior_bias: number;
  residual: number;
  posterior_std: number;
  summary: string;
}

export interface MockExamRecord {
  exam_id: string;
  subject: Subject;
  title: string;
  duration_minutes: number;
  max_score: number;
  awarded_score: number;
  expected_score: number;
  san_before: number;
  san_after: number;
  time_remaining_min: number;
  loss_breakdown: Partial<Record<LossAttribution, number>> & Record<string, number>;
  calibration: MockCalibrationRecord | null;
  sheet_slots: CompactSheetSlot[];
  highlights: HighlightQuestionItem[];
  // 0.3.0 extensions
  pass_summary?: Math1PassSummary | null;
  math1_pass_summary?: Math1PassSummary | null;
  math1_solving_trace?: Math1SolvingTrace | null;
}

export interface CompactMonteCarlo {
  samples: number;
  win_rate: number;
  p10: number;
  p50: number;
  p90: number;
  subject_means: Record<Subject, number>;
  single_pass_rates: Record<Subject, number>;
}

export interface WeekRunRecord {
  week: number;
  act: Act;
  active_math1_route: string;
  hours_allocated: number;
  hours_cumulative: number;
  san: number;
  health?: number;
  fatigue: number;
  unlocked_count: number;
  mean_r_unlocked: number;
  actions: WeekActionRecord[];
  route_switch: RouteSwitchRecord | null;
  event?: WeekEventRecord | null;
  events?: WeekEventRecord[];
  monologue: string;
  node_states: Record<string, NodeStateTuple>;
  mock_exam: MockExamRecord | null;
  monte_carlo: CompactMonteCarlo;
}

export interface FinalExamBundle {
  subject_scores: Record<Subject, number>;
  total_score: number;
  single_cutoffs: Record<Subject, number>;
  target_total_cutoff: number;
  passed_single_cutoffs: boolean;
  admitted: boolean;
  math1_trace: ExamTrace;
  cs408_trace: ExamTrace;
  math1_stems: Record<string, string>;
  // 0.3.0 extensions
  math1_solving_trace?: Math1SolvingTrace | null;
  math1_pass_summary?: Math1PassSummary | null;
}

export interface RunLogSummary {
  total_hours_spent: number;
  cards_unlocked: number;
  math1_cards_unlocked: number;
  final_san: number;
  route_switches: number;
  math1_mock_trajectory: Array<[number, number, number]>;
  pre_exam_win_rate: number;
  final_total_score: number;
  final_math1_score: number;
  final_cs408_score: number;
  admitted: boolean;
  events_triggered?: number;
  highlights: string[];
}

export interface CompactRunLog {
  schema_version: string;
  run_id: string;
  profile_id: RunProfileId;
  profile_name: string;
  archetype: Archetype;
  seed: number;
  initial_math1_route: string;
  target_school_id: string;
  target_school_name: string;
  budget_hours_total: number;
  // 0.3.0 candidate / difficulty / strategy metadata
  candidate_id?: string;
  candidate_name?: string;
  exam_year_difficulty?: ExamYearDifficulty;
  math1_exam_strategy?: string;
  weeks: WeekRunRecord[];
  final_exam: FinalExamBundle;
  summary: RunLogSummary;
}

// ---------------------------------------------------------------------------
// Static Catalogs (cards, cards_full, schools_985, math1_routes, events)
// ---------------------------------------------------------------------------

export interface DimensionWeights {
  depth: number;
  proficiency: number;
}

export interface KnowledgeNode {
  node_id: string;
  title: string;
  subject: Subject;
  sub_domain: SubDomain;
  chapter: string;
  exam_weight: number;
  frequency: Frequency;
  difficulty_base: number;
  estimated_learn_hours: number;
  decay_profile: DecayProfile;
  volatility: number;
  unlock_week: number;
  prereq_ids: string[];
  dimension_weights: DimensionWeights;
  question_types: string[];
  key_points: string[];
  common_traps: string[];
}

export interface CanonicalFormula {
  sympy_expr: string;
  latex?: string;
  variables?: Record<string, string>;
  boundary_conditions?: string[];
}

export interface CorruptionVariant {
  level: CorruptionLevel;
  sympy_expr: string;
  trap_name?: string;
  note?: string;
}

export interface QuestionTemplate {
  template_id: string;
  prompt_template: string;
  param_space?: Record<string, unknown[]>;
  score_points: number;
  tolerance?: number;
}

export interface FullKnowledgeCard {
  card_id: string;
  parent_node_id: string;
  title: string;
  subject: Subject;
  sub_domain: SubDomain;
  chapter: string;
  exam_weight: number;
  difficulty_base: number;
  estimated_learn_hours: number;
  unlock_week: number;
  prereq_ids: string[];
  tags?: string[];
  key_points: string[];
  common_traps: string[];
  canonical_formula?: CanonicalFormula | null;
  corruption_variants?: CorruptionVariant[];
  question_templates?: QuestionTemplate[];
  // Optional fields when falling back to 78-node KnowledgeNode
  node_id?: string;
  frequency?: Frequency;
  decay_profile?: DecayProfile;
  volatility?: number;
  dimension_weights?: DimensionWeights;
  question_types?: string[];
}

export interface SchoolHistoryEntry {
  year: number;
  total_cutoff: number;
  single_cutoffs: Record<Subject, number>;
}

export interface SchoolCutoffModel {
  total_mean: number;
  total_std: number;
  single_cutoffs: Record<Subject, number>;
}

export type GradingZone = 'drought' | 'moderate' | 'lenient';

export interface SchoolCutoff {
  school_id: string;
  school_name: string;
  tier: string;
  cs_rank?: number;
  discipline_grade?: string;
  province?: string;
  region_area?: 'A区' | 'B区' | string;
  grading_zone?: GradingZone;
  grading_zone_label?: string;
  eng1_grading_bias?: number;
  politics_grading_bias?: number;
  competition_note?: string;
  trend_tag?: string;
  reexam_ratio?: string;
  predicted_cutoffs?: Record<ExamYearDifficulty, number>;
  history: SchoolHistoryEntry[];
  cutoff_model: SchoolCutoffModel;
}

export type CurriculumStage = 'foundation' | 'reinforcement' | 'sprint';

export interface GainProfile {
  depth_mult: number;
  proficiency_mult: number;
  hours_mult: number;
  san_drain_mult: number;
}

export interface MetaTrait {
  trait_id: string;
  name: string;
  description: string;
  target_sub_domains: SubDomain[];
  modifiers: Record<string, number>;
}

export interface MonologueStyle {
  style_tag: string;
  tone: string;
  signature_lines: string[];
}

export interface CurriculumStageItem {
  node_id: string;
  stage: CurriculumStage;
  order: number;
  emphasis: number;
  study_note: string;
}

export interface CurriculumRoute {
  route_id: string;
  title: string;
  short_name: string;
  subject: Subject;
  route_kind: 'main' | 'hybrid';
  is_main_route: boolean;
  color_tag: string;
  instructors: string[];
  textbooks: string[];
  description: string;
  recommended_entry_stage: CurriculumStage;
  gain_profile: GainProfile;
  meta_traits: MetaTrait[];
  switch_cost_efficiency: number;
  monologue_style: MonologueStyle;
  stages: Record<CurriculumStage, CurriculumStageItem[]>;
}

export interface DrillPack {
  drill_id: string;
  title: string;
  subject: Subject;
  author: string;
  description: string;
  focus_question_types: string[];
  unlocked_acts: Act[];
  recommended_stages: CurriculumStage[];
  depth_mult: number;
  proficiency_mult: number;
  san_cost: number;
  hours_per_session: number;
  exam_variance_mult: number;
  synergy_route_ids: string[];
}

export interface Math1RoutesCatalog {
  schema_version: string;
  subject: Subject;
  routes: CurriculumRoute[];
  drill_packs: DrillPack[];
}

export interface EventChoiceDef {
  choice_id: string;
  label: string;
  description?: string;
  archetype_weights?: Partial<Record<Archetype, number>>;
  hours_delta?: number;
  san_delta?: number;
  fatigue_delta?: number;
  review_boost?: number;
  depth_boost?: number;
  prof_boost?: number;
  target_subject?: Subject | null;
  effects?: Record<string, number | string | boolean>;
  note?: string;
}

export interface EventTriggerConditions {
  year_difficulties?: ExamYearDifficulty[] | null;
  candidate_ids?: string[] | null;
  boost_multiplier?: number;
}

export interface RandomEventDef {
  event_id: string;
  title: string;
  act?: Act;
  min_week?: number;
  max_week?: number;
  period_id?: string | null;
  period_label?: string | null;
  calendar_month?: string | null;
  event_tier?: 'milestone' | 'seasonal' | 'campus' | string | null;
  weight?: number;
  condition_hint?: string | null;
  trigger_conditions?: EventTriggerConditions | null;
  category?: string;
  description: string;
  tags?: string[];
  choices: EventChoiceDef[];
}

// ---------------------------------------------------------------------------
// Manifest & Multi-Run Arena Comparison Bundle
// ---------------------------------------------------------------------------

export interface RunManifestEntry {
  run_id: string;
  filename: string;
  url?: string;
  schema_version?: string;
  profile_id: RunProfileId;
  profile_name: string;
  archetype: Archetype;
  target_school_id: string;
  target_school_name: string;
  seed: number;
  candidate_id?: string;
  exam_year_difficulty?: ExamYearDifficulty;
  admitted?: boolean;
  final_total_score?: number;
  pre_exam_win_rate?: number;
}

export interface RunManifest {
  schema_version: string;
  generated_by?: string;
  runs: RunManifestEntry[];
}

export interface ArenaComparisonBundle {
  bundle_id?: string;
  school_id: string;
  school_name?: string;
  seed: number;
  exam_year_difficulty?: ExamYearDifficulty;
  runs: CompactRunLog[];
  comparison_notes?: string[];
}

export type KaoyanResourceTier = 'T0' | 'T1' | 'T2' | 'T3';

export type KaoyanResourceCategory = 'video_course' | 'textbook' | 'problem_set' | 'mock_paper';

export interface KaoyanRouteGameplayModifiers {
  math_depth_mult: number;
  math_prof_mult: number;
  cs408_mult: number;
  eng_pol_mult: number;
  san_drain_mult: number;
  health_drain_mult: number;
  summary: string;
}

export interface KaoyanRouteDef {
  route_id: string;
  name: string;
  short_label: string;
  tag_color: 'blue' | 'red' | 'hybrid' | 'emerald' | 'amber' | string;
  math1_base_route: 'blue' | 'red' | 'hybrid';
  tagline: string;
  senior_quote: string;
  recommended_for: string;
  pros: string[];
  cons: string[];
  stage_plan: {
    foundation: string;
    reinforcement: string;
    sprint: string;
  };
  recommended_resource_ids: string[];
  gameplay_modifiers: KaoyanRouteGameplayModifiers;
}

export interface KaoyanResourceDef {
  resource_id: string;
  name: string;
  author: string;
  subject: Subject;
  category: KaoyanResourceCategory;
  stage: string;
  tier: KaoyanResourceTier;
  tier_reason: string;
  pros: string[];
  cons: string[];
  knowledge_covered: string[];
  recommended_hours: number;
}

export interface KaoyanRoutesAndResourcesCatalog {
  schema_version: string;
  updated_note: string;
  routes: KaoyanRouteDef[];
  resources: KaoyanResourceDef[];
}

export interface StaticCatalogsBundle {
  cards: KnowledgeNode[];
  fullCards: FullKnowledgeCard[];
  schools: SchoolCutoff[];
  math1Routes: Math1RoutesCatalog | null;
  events: RandomEventDef[];
  kaoyanGuide?: KaoyanRoutesAndResourcesCatalog | null;
}
