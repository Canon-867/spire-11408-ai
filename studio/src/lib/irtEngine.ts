import type {
  CompactBigRubric,
  CompactRunLog,
  ExamYearDifficulty,
  MockExamRecord,
  PassActionEvent,
  QuestionAttempt,
  QuestionSolvingResult,
  QuestionStatus,
  QuestionType,
  RubricStepResult,
} from '../types/schema';

export const IRT_STEP_SLOPE = 8.0;
export const LINKED_NODE_BLEND = 0.35;

export interface IrtMasteryInput {
  unlocked: boolean;
  retrievability: number;
  depth: number;
  proficiency: number;
}

export interface IrtStepInput {
  depthWeight: number;
  profWeight: number;
  stepDifficulty: number;
  memoryWeight: number;
  dependsOnPrev?: boolean;
  linkedNodeId?: string | null;
}

export interface IrtStepEvalOutput {
  effectiveTheta: number;
  effectiveB: number;
  passProb: number;
  linkedDragNote: string | null;
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Exact client-side TypeScript mirror of `spire_sim.exam.math1_solver.evaluate_rubric_step_prob`.
 */
export function evaluateRubricStepProb(
  step: IrtStepInput,
  mainMastery: IrtMasteryInput,
  linkedMastery: IrtMasteryInput | null = null,
  options?: {
    timeCoverage?: number;
    prevPassed?: boolean;
    examYearDifficulty?: ExamYearDifficulty;
    passNum?: number;
  }
): IrtStepEvalOutput {
  if (!mainMastery.unlocked) {
    return {
      effectiveTheta: 0,
      effectiveB: step.stepDifficulty,
      passProb: 0,
      linkedDragNote: null,
    };
  }

  const timeCoverage = options?.timeCoverage ?? 1.0;
  const prevPassed = options?.prevPassed ?? true;
  const examYearDifficulty = options?.examYearDifficulty ?? 'normal';
  const passNum = options?.passNum ?? 1;

  let effDepth = mainMastery.depth;
  let effProf = mainMastery.proficiency;
  let effR = mainMastery.retrievability;
  let linkedDragNote: string | null = null;

  if (step.linkedNodeId && linkedMastery) {
    const lD = linkedMastery.unlocked ? linkedMastery.depth : 0;
    const lP = linkedMastery.unlocked ? linkedMastery.proficiency : 0;
    const lR = linkedMastery.unlocked ? linkedMastery.retrievability : 0;
    effDepth = (1 - LINKED_NODE_BLEND) * effDepth + LINKED_NODE_BLEND * lD;
    effProf = (1 - LINKED_NODE_BLEND) * effProf + LINKED_NODE_BLEND * lP;
    effR = (1 - LINKED_NODE_BLEND) * effR + LINKED_NODE_BLEND * lR;

    if (!linkedMastery.unlocked) {
      linkedDragNote = `跨章关联考点 ${step.linkedNodeId} 未学，步骤能力受拖累`;
    } else if (
      (lD * step.depthWeight + lP * step.profWeight) * Math.max(0.3, lR) + 0.15 <
      (mainMastery.depth * step.depthWeight + mainMastery.proficiency * step.profWeight) *
        Math.max(0.3, mainMastery.retrievability)
    ) {
      linkedDragNote = `跨章关联考点 ${step.linkedNodeId} 薄弱/遗忘拖累本题步骤`;
    }
  }

  const stepSkill = step.depthWeight * effDepth + step.profWeight * effProf;
  const recallSignal = 0.2 * effDepth + 0.8 * effR;
  const recallGate = 1 - step.memoryWeight + step.memoryWeight * recallSignal;
  const theta = clamp(stepSkill * recallGate, 0, 1);

  let yearBShift = 0;
  if (examYearDifficulty === 'hard') {
    yearBShift = 0.03 + 0.09 * Math.max(0, step.stepDifficulty - 0.35);
  } else if (examYearDifficulty === 'easy') {
    yearBShift = -0.05;
  }
  const comebackRelief = passNum === 2 ? -0.04 : 0;
  const effB = clamp(step.stepDifficulty + yearBShift + comebackRelief, 0.15, 0.95);

  const pIrt = 1 / (1 + Math.exp(-IRT_STEP_SLOPE * (theta - effB)));
  let pStep = clamp(pIrt * timeCoverage, 0.02, 0.98);
  if ((step.dependsOnPrev ?? true) && !prevPassed) {
    pStep *= 0.25;
  }

  return {
    effectiveTheta: Number(theta.toFixed(4)),
    effectiveB: Number(effB.toFixed(4)),
    passProb: Number(pStep.toFixed(4)),
    linkedDragNote,
  };
}

// ---------------------------------------------------------------------------
// Unified Exam View Extraction (Works for Final Exam & all 6 Weekly Mocks)
// ---------------------------------------------------------------------------

export interface UnifiedExamQuestion {
  num: number;
  qType: QuestionType;
  nodeId: string;
  stem: string;
  maxScore: number;
  awardedScore: number;
  status: QuestionStatus;
  method: string;
  timeSpentMin: number;
  deferredInPass1: boolean;
  comebackGain: number;
  reviewFixedGain: number;
  arithmeticSlip: boolean;
  trapNote: string | null;
  rubricSteps: RubricStepResult[];
  attempt: QuestionAttempt | null;
}

export interface UnifiedExamPayload {
  id: string;
  title: string;
  subtitle: string;
  isFinal: boolean;
  weekNumber: number | null;
  durationMinutes: number;
  totalAwarded: number;
  totalMax: number;
  strategyName: string;
  deferredCount: number;
  comebackRecovered: number;
  reviewRecovered: number;
  mcqTrickHits: number;
  timeoutBlanks: number;
  questions: UnifiedExamQuestion[];
  passEvents: PassActionEvent[];
}

function normalizeQType(raw?: string | null, maxScore = 5): QuestionType {
  if (raw === 'mcq' || raw === 'fill' || raw === 'big') return raw;
  if (maxScore >= 10) return 'big';
  return 'mcq';
}

function normalizeStatus(raw?: string | null, awarded = 0, maxScore = 5): QuestionStatus {
  if (
    raw === 'solved' ||
    raw === 'partial' ||
    raw === 'trapped' ||
    raw === 'skipped' ||
    raw === 'timeout'
  ) {
    return raw;
  }
  if (awarded >= maxScore && maxScore > 0) return 'solved';
  if (awarded > 0) return 'partial';
  return 'trapped';
}

function compactRubricToSteps(rubric: CompactBigRubric | undefined): RubricStepResult[] {
  if (!rubric) return [];
  return rubric.steps.map((s) => ({
    step_index: s.step,
    label: s.label,
    max_points: s.max_pts,
    awarded_points: s.awarded,
    passed: s.passed,
    step_difficulty: s.b,
    effective_theta: s.theta,
    pass_prob: clamp(1 / (1 + Math.exp(-IRT_STEP_SLOPE * (s.theta - s.b))), 0.02, 0.98),
    linked_node_id: null,
    arithmetic_slip: Boolean(s.slip_fixed),
    fixed_in_review: Boolean(s.slip_fixed),
    note: s.passed
      ? `✓ 得分 (θ=${s.theta.toFixed(2)} vs b=${s.b.toFixed(2)})`
      : `✗ 未过采分点 (θ=${s.theta.toFixed(2)} vs b=${s.b.toFixed(2)})`,
  }));
}

export function extractUnifiedExamPayload(
  run: CompactRunLog,
  focusedMockWeek: number | null
): UnifiedExamPayload {
  const mockWeekRec =
    focusedMockWeek !== null
      ? run.weeks.find((w) => w.week === focusedMockWeek && w.mock_exam !== null) ?? null
      : null;

  if (mockWeekRec && mockWeekRec.mock_exam) {
    return extractFromMockExam(mockWeekRec.week, mockWeekRec.mock_exam);
  }

  return extractFromFinalExam(run);
}

function extractFromFinalExam(run: CompactRunLog): UnifiedExamPayload {
  const fe = run.final_exam;
  const trace = fe.math1_solving_trace;
  const legacyTrace = fe.math1_trace;
  const attemptsByNum = new Map<number, QuestionAttempt>();
  for (const att of legacyTrace.attempts) {
    attemptsByNum.set(att.num, att);
  }

  if (trace && trace.questions.length > 0) {
    const questions: UnifiedExamQuestion[] = trace.questions.map((q: QuestionSolvingResult) => {
      const att = attemptsByNum.get(q.num) ?? null;
      const status: QuestionStatus =
        q.method === 'timeout_blank'
          ? 'timeout'
          : q.method === 'deferred_unsolved'
            ? 'skipped'
            : q.awarded_score >= q.max_score
              ? 'solved'
              : q.awarded_score > 0
                ? 'partial'
                : 'trapped';

      return {
        num: q.num,
        qType: q.q_type,
        nodeId: q.node_id,
        stem: q.stem || fe.math1_stems[String(q.num)] || `第 ${q.num} 题（${q.node_id}）`,
        maxScore: q.max_score,
        awardedScore: q.awarded_score,
        status,
        method: q.method,
        timeSpentMin: q.total_time_min,
        deferredInPass1: q.deferred_in_pass1,
        comebackGain: q.comeback_gain,
        reviewFixedGain: q.review_fixed_gain,
        arithmeticSlip: q.arithmetic_slip_occurred,
        trapNote: q.trap_note ?? att?.trap_note ?? null,
        rubricSteps: q.rubric_steps,
        attempt: att,
      };
    });

    return {
      id: trace.exam_id,
      title: '2026 全国硕士研究生招生考试 · 数学（一）全真卷',
      subtitle: `${run.target_school_name} · ${run.profile_name}`,
      isFinal: true,
      weekNumber: null,
      durationMinutes: trace.duration_minutes,
      totalAwarded: trace.total_score,
      totalMax: trace.total_max_score,
      strategyName: trace.strategy_name,
      deferredCount: trace.deferred_count,
      comebackRecovered: trace.comeback_recovered_points,
      reviewRecovered: trace.review_recovered_points,
      mcqTrickHits: trace.mcq_trick_hits,
      timeoutBlanks: trace.timeout_blank_count,
      questions,
      passEvents: trace.pass_events,
    };
  }

  // Fallback for 0.2.0 or offline fallback logs without math1_solving_trace
  const baseQuestions: UnifiedExamQuestion[] = legacyTrace.attempts.map((att) => ({
    num: att.num,
    qType: normalizeQType(att.q_type, att.max_score),
    nodeId: att.node_id,
    stem: fe.math1_stems[String(att.num)] || `第 ${att.num} 题（${att.node_id}）`,
    maxScore: att.max_score,
    awardedScore: att.awarded_score,
    status: att.status,
    method: att.status === 'solved' ? 'direct_solve' : att.status,
    timeSpentMin: att.time_spent_min,
    deferredInPass1: false,
    comebackGain: 0,
    reviewFixedGain: 0,
    arithmeticSlip: false,
    trapNote: att.trap_note ?? null,
    rubricSteps: [],
    attempt: att,
  }));

  const questions: UnifiedExamQuestion[] =
    baseQuestions.length > 0
      ? baseQuestions
      : HANDPLAY_MATH1_QUESTIONS.map((hq) => ({
          num: hq.num,
          qType: hq.qType,
          nodeId: hq.nodeId,
          stem: hq.stem,
          maxScore: hq.maxScore,
          awardedScore: hq.maxScore,
          status: 'solved',
          method: 'direct_solve',
          timeSpentMin: hq.qType === 'big' ? 11.5 : 4.2,
          deferredInPass1: false,
          comebackGain: 0,
          reviewFixedGain: 0,
          arithmeticSlip: false,
          trapNote: null,
          rubricSteps:
            hq.rubricSteps?.map((s) => ({
              step_index: s.stepIndex,
              label: s.label,
              max_points: s.points,
              awarded_points: s.points,
              passed: true,
              step_difficulty: 0.45,
              effective_theta: 0.82,
              pass_prob: 0.95,
              linked_node_id: null,
              arithmetic_slip: false,
              fixed_in_review: false,
              note: '✓ 得分 (θ=0.82 vs b=0.45, P=95%)',
            })) ?? [],
          attempt: null,
        }));

  return {
    id: legacyTrace.exam_id,
    title: '2026 全国硕士研究生招生考试 · 数学（一）全真卷',
    subtitle: `${run.target_school_name} · ${run.profile_name}`,
    isFinal: true,
    weekNumber: null,
    durationMinutes: legacyTrace.duration_minutes,
    totalAwarded: legacyTrace.total_awarded_score,
    totalMax: legacyTrace.total_max_score,
    strategyName: run.math1_exam_strategy || 'standard',
    deferredCount: 0,
    comebackRecovered: 0,
    reviewRecovered: 0,
    mcqTrickHits: 0,
    timeoutBlanks: legacyTrace.time_exhausted_questions,
    questions,
    passEvents: [],
  };
}

function extractFromMockExam(week: number, mock: MockExamRecord): UnifiedExamPayload {
  const passSummary = mock.pass_summary ?? mock.math1_pass_summary ?? null;
  const rubricByNum = new Map<number, CompactBigRubric>();
  for (const br of passSummary?.big_rubrics ?? []) {
    rubricByNum.set(br.num, br);
  }
  const highlightByNum = new Map<number, { stem: string; attempt: QuestionAttempt }>();
  for (const hl of mock.highlights) {
    highlightByNum.set(hl.attempt.num, hl);
  }

  const questions: UnifiedExamQuestion[] = mock.sheet_slots.map((slot) => {
    const hl = highlightByNum.get(slot.num);
    const rubric = rubricByNum.get(slot.num);
    return {
      num: slot.num,
      qType: normalizeQType(slot.q_type, slot.max_score),
      nodeId: slot.node_id,
      stem: hl?.stem || `W${week} 模考第 ${slot.num} 题（考点：${slot.node_id}）`,
      maxScore: slot.max_score,
      awardedScore: slot.awarded,
      status: normalizeStatus(slot.status, slot.awarded, slot.max_score),
      method: rubric?.method ?? (slot.awarded >= slot.max_score ? 'direct_solve' : String(slot.status)),
      timeSpentMin: hl?.attempt.time_spent_min ?? (slot.max_score >= 10 ? 11 : 4.2),
      deferredInPass1: false,
      comebackGain: 0,
      reviewFixedGain: 0,
      arithmeticSlip: Boolean(rubric?.steps.some((s) => s.slip_fixed)),
      trapNote: hl?.attempt.trap_note ?? null,
      rubricSteps: compactRubricToSteps(rubric),
      attempt: hl?.attempt ?? null,
    };
  });

  return {
    id: mock.exam_id,
    title: `W${week} · ${mock.title}`,
    subtitle: `预期 ${mock.expected_score.toFixed(1)} · 实得 ${mock.awarded_score.toFixed(1)} / ${mock.max_score}`,
    isFinal: false,
    weekNumber: week,
    durationMinutes: mock.duration_minutes,
    totalAwarded: mock.awarded_score,
    totalMax: mock.max_score,
    strategyName: passSummary?.strategy_id ?? 'mock_standard',
    deferredCount: passSummary?.deferred_count ?? 0,
    comebackRecovered: passSummary?.comeback_recovered ?? 0,
    reviewRecovered: passSummary?.review_recovered ?? 0,
    mcqTrickHits: passSummary?.mcq_trick_hits ?? 0,
    timeoutBlanks: passSummary?.timeout_blanks ?? 0,
    questions,
    passEvents: mock.math1_solving_trace?.pass_events ?? [],
  };
}

// ---------------------------------------------------------------------------
// Interactive Human Hand-Play Question Bank (Authentic Math-I Exam Craft)
// ---------------------------------------------------------------------------

export interface HandPlayRubricStep {
  stepIndex: number;
  label: string;
  points: number;
  prompt: string;
  options: Array<{ id: string; text: string; correct: boolean; feedback: string }>;
}

export interface HandPlayQuestion {
  num: number;
  qType: QuestionType;
  nodeId: string;
  chapter: string;
  maxScore: number;
  stem: string;
  scratchHint: string;
  // For MCQ
  choices?: Array<{ key: 'A' | 'B' | 'C' | 'D'; text: string }>;
  correctChoice?: 'A' | 'B' | 'C' | 'D';
  // For Fill-in
  acceptedAnswers?: string[];
  canonicalAnswerDisplay?: string;
  // For Big rubric step solving
  rubricSteps?: HandPlayRubricStep[];
  explanation: string;
}

export const HANDPLAY_MATH1_QUESTIONS: HandPlayQuestion[] = [
  {
    num: 1,
    qType: 'mcq',
    nodeId: 'math1.calculus.limits_continuity',
    chapter: '高数 · 极限与泰勒展开',
    maxScore: 5,
    stem: '当 x → 0 时，若 x − sin(x) 与 a·x^k 为等价无穷小，则常数 a 与 k 分别为（  ）。',
    scratchHint: '泰勒展开：sin(x) = x − x³/6 + o(x³)，相消后主部为 x³/6。',
    choices: [
      { key: 'A', text: 'a = 1/3, k = 3' },
      { key: 'B', text: 'a = 1/6, k = 3' },
      { key: 'C', text: 'a = -1/6, k = 3' },
      { key: 'D', text: 'a = 1/2, k = 2' },
    ],
    correctChoice: 'B',
    explanation: '由 sin(x) = x - x³/6 + o(x³) 得 x - sin(x) ~ (1/6)x³，故 a = 1/6，k = 3。',
  },
  {
    num: 2,
    qType: 'mcq',
    nodeId: 'math1.linear_algebra.eigen_similarity',
    chapter: '线代 · 特征值与相似对角化',
    maxScore: 5,
    stem: '设 3 阶实对称矩阵 A 的特征值为 1, 2, -1，则矩阵 B = A² − 2A + 3E 的行列式 |B| =（  ）。',
    scratchHint: '矩阵多项式特征值：f(λ) = λ² − 2λ + 3，分别代入 λ=1,2,-1 再求乘积。',
    choices: [
      { key: 'A', text: '12' },
      { key: 'B', text: '24' },
      { key: 'C', text: '36' },
      { key: 'D', text: '48' },
    ],
    correctChoice: 'C',
    explanation: 'f(1)=2，f(2)=3，f(-1)=6，故 |B| = 2 × 3 × 6 = 36。',
  },
  {
    num: 3,
    qType: 'mcq',
    nodeId: 'math1.probability.distributions_moments',
    chapter: '概率 · 数字特征与方差',
    maxScore: 5,
    stem: '设随机变量 X ~ N(1, 4)，Y ~ N(2, 9)，且 X 与 Y 相互独立，则 Z = 2X − Y 的方差 D(Z) =（  ）。',
    scratchHint: '独立变量线性组合方差：D(aX + bY) = a²D(X) + b²D(Y)，切忌减号直接相减！',
    choices: [
      { key: 'A', text: '7' },
      { key: 'B', text: '17' },
      { key: 'C', text: '25' },
      { key: 'D', text: '13' },
    ],
    correctChoice: 'C',
    explanation: 'D(2X − Y) = 4·D(X) + (−1)²·D(Y) = 4×4 + 1×9 = 25。',
  },
  {
    num: 11,
    qType: 'fill',
    nodeId: 'math1.calculus.definite_improper_integral',
    chapter: '高数 · 反常积分',
    maxScore: 5,
    stem: '计算反常积分 ∫_0^{+∞} e^{-2x} dx = ______ 。',
    scratchHint: '原函数为 -(1/2)e^{-2x}，代入上限 +∞ 得 0，代入下限 0 得 -1/2。',
    acceptedAnswers: ['1/2', '0.5', '.5', '1 / 2'],
    canonicalAnswerDisplay: '1/2 (或 0.5)',
    explanation: '∫_0^{+∞} e^{-2x} dx = [-(1/2)e^{-2x}]_0^{+∞} = 0 - (-1/2) = 1/2。',
  },
  {
    num: 12,
    qType: 'fill',
    nodeId: 'math1.calculus.multivar_diff',
    chapter: '高数 · 偏导数计算',
    maxScore: 5,
    stem: '设二元函数 z = x²y + e^{xy}，则在点 (1, 0) 处的偏导数 ∂z/∂y = ______ 。',
    scratchHint: '对 y 求偏导时把 x 视为常数：∂z/∂y = x² + x·e^{xy}，再代入 (1, 0)。',
    acceptedAnswers: ['2', '2.0'],
    canonicalAnswerDisplay: '2',
    explanation: '∂z/∂y = x² + x·e^{xy}，在 (1, 0) 处为 1² + 1·e⁰ = 2。',
  },
  {
    num: 17,
    qType: 'big',
    nodeId: 'math1.calculus.ode_methods',
    chapter: '高数 · 二阶常系数非齐次微分方程（10分大题）',
    maxScore: 10,
    stem: '求解初值问题：y\'\' − 3y\' + 2y = 2e^{x}，满足 y(0) = 1，y\'(0) = 0。',
    scratchHint: '注意 λ = 1 是特征方程的单根，设特解时必须乘以 x（resonance 因子）！',
    rubricSteps: [
      {
        stepIndex: 1,
        label: '① 特征方程与齐次通解（3分）',
        points: 3,
        prompt: '列出特征方程 r² − 3r + 2 = 0，写出齐次通解 Y：',
        options: [
          {
            id: 'a',
            text: 'Y = C₁e^{x} + C₂e^{2x}',
            correct: true,
            feedback: '✓ 特征根 r₁=1, r₂=2，齐次通解正确 (+3分)',
          },
          {
            id: 'b',
            text: 'Y = (C₁ + C₂x)e^{x}',
            correct: false,
            feedback: '✗ 特征根为相异实根 1 与 2，非重根',
          },
        ],
      },
      {
        stepIndex: 2,
        label: '② 设出非齐次特解形式（3分）',
        points: 3,
        prompt: '自由项 2e^{x} 中 λ = 1 为特征方程单根，特解 y* 应设为：',
        options: [
          {
            id: 'a',
            text: 'y* = A·e^{x}',
            correct: false,
            feedback: '✗ 落入高频陷阱：λ=1 为特征单根，必须乘以 x 避免与齐次解重合',
          },
          {
            id: 'b',
            text: 'y* = A·x·e^{x}',
            correct: true,
            feedback: '✓ 准确识别单根共振，设 y* = A·x·e^{x} (+3分)',
          },
        ],
      },
      {
        stepIndex: 3,
        label: '③ 代入方程定出特解系数 A（2分）',
        points: 2,
        prompt: '将 y* = A·x·e^{x} 代入原方程 y\'\' − 3y\' + 2y = 2e^{x}，求得 A = ：',
        options: [
          {
            id: 'a',
            text: 'A = -2（即 y* = -2x·e^{x}）',
            correct: true,
            feedback: '✓ (2A - 3A)e^x = -Ae^x = 2e^x ⇒ A = -2 (+2分)',
          },
          {
            id: 'b',
            text: 'A = 2（即 y* = 2x·e^{x}）',
            correct: false,
            feedback: '✗ 符号算术失误：y*\'\' − 3y*\' + 2y* = -A·e^x，应得 A = -2',
          },
        ],
      },
      {
        stepIndex: 4,
        label: '④ 代入初值条件定出常数 C₁, C₂（2分）',
        points: 2,
        prompt: '由 y(0)=1, y\'(0)=0 代入 y = C₁e^x + C₂e^{2x} − 2xe^x，解得：',
        options: [
          {
            id: 'a',
            text: 'C₁ = 0, C₂ = 1 ⇒ y = e^{2x} − 2xe^{x}',
            correct: true,
            feedback: '✓ C₁+C₂=1 且 C₁+2C₂-2=0 ⇒ C₂=1, C₁=0 (+2分)',
          },
          {
            id: 'b',
            text: 'C₁ = 2, C₂ = -1 ⇒ y = 2e^{x} − e^{2x} − 2xe^{x}',
            correct: false,
            feedback: '✗ 求导漏掉了 -2xe^x 在 x=0 处的导数值 -2',
          },
        ],
      },
    ],
    explanation: '完整解答：y = e^{2x} − 2x·e^{x}（特征单根设特解乘 x + 符号验算）。',
  },
];

export function verifyFillAnswer(userInput: string, accepted: string[]): boolean {
  const normalized = userInput.trim().toLowerCase().replace(/\s+/g, '');
  if (!normalized) return false;
  return accepted.some((ans) => ans.trim().toLowerCase().replace(/\s+/g, '') === normalized);
}
