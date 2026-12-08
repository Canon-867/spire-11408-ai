"""WS-3 (Math-I Deep Exam-Solving Mechanics): Pure problem-solving engine without emotion gimmicks.

Models authentic 180-minute Math-I answering mechanics for both AI simulation & human exam-strategy training:
1. Two-Pass Solving + Third-Pass Verification (stop-loss defer -> harvest easy marks -> second-pass comeback -> arithmetic error check)
2. Configurable Question Order (standard / big-first / lin-alg & prob first)
3. Distinct MCQ (direct solve vs special-value/elimination vs 25% blind guess) vs Fill-in-the-blank (zero-tolerance exact arithmetic)
4. Authentic 4-step Grading Rubrics for Math-I Big Questions (17-22) with prerequisite step cascading
5. Detailed per-pass timeline trace for both strategy benchmarking and photorealistic exam-desk playback
"""

from __future__ import annotations

import math
import random
from collections.abc import Callable, Mapping
from enum import StrEnum
from typing import Final

from pydantic import BaseModel, Field

from spire_sim.exam.judge import NodeMasteryInput, _clamp
from spire_sim.exam.math1_mock import build_math1_mini_mock, get_math1_stem
from spire_sim.exam.models import ExamPaper, ExamQuestionSlot, QuestionType
from spire_sim.knowledge import KnowledgeBase

# Logistic IRT discrimination slope on [0, 1] skill scale and cross-chapter prerequisite blend weight
IRT_STEP_SLOPE: Final[float] = 8.0
LINKED_NODE_BLEND: Final[float] = 0.35


class SolvingOrder(StrEnum):
    STANDARD = "standard"               # 顺序做：选择(1-10) -> 填空(11-16) -> 大题(17-22)
    BIG_FIRST = "big_first"             # 先大题后选填：17-22 -> 11-16 -> 1-10
    STABLE_MODULES_FIRST = "stable_first"  # 先稳拿线代/概率与基础选择，高数压轴放后


class AnswerMethod(StrEnum):
    DIRECT_SOLVE = "direct_solve"           # 正面完整推导
    ELIMINATION_TRICK = "elimination_trick" # 选择题特值/排除/极限试探法
    BLIND_GUESS = "blind_guess"             # 选择题盲蒙 (25%)
    PARTIAL_RUBRIC = "partial_rubric"       # 大题按采分点抢步骤分
    DEFERRED_UNSOLVED = "deferred_unsolved" # 跳过且未及回马枪
    TIMEOUT_BLANK = "timeout_blank"         # 超时未做交白卷


class RubricStepSpec(BaseModel):
    step_index: int
    label: str
    points: float
    depth_weight: float = Field(ge=0.0, le=1.0)
    prof_weight: float = Field(ge=0.0, le=1.0)
    step_difficulty: float = Field(default=0.50, ge=0.15, le=0.95)  # IRT threshold b
    memory_weight: float = Field(default=0.50, ge=0.0, le=1.0)      # How strongly FSRS R gates this step
    linked_node_id: str | None = None                               # Cross-chapter prerequisite/linked node
    depends_on_prev: bool = True
    is_arithmetic_final: bool = False  # Vulnerable to calculation slip, catchable in Pass-3 check!


class RubricStepResult(BaseModel):
    step_index: int
    label: str
    max_points: float
    awarded_points: float
    passed: bool
    step_difficulty: float = 0.50
    effective_theta: float = 0.0
    pass_prob: float = 0.0
    linked_node_id: str | None = None
    arithmetic_slip: bool = False
    fixed_in_review: bool = False
    note: str = ""


class Math1ExamStrategy(BaseModel):
    """Pure exam-answering policy (zero emotion/SAN parameters — pure test-taking craft)."""

    strategy_id: str
    name: str
    order: SolvingOrder = SolvingOrder.STANDARD
    enable_two_pass: bool = True
    # Pass-1 stop-loss time caps before deferring a stuck question
    mcq_stop_loss_min: float = Field(default=5.0, gt=1.0, le=20.0)
    fill_stop_loss_min: float = Field(default=5.5, gt=1.0, le=20.0)
    big_stop_loss_min: float = Field(default=15.0, gt=3.0, le=45.0)
    # Use special-value / elimination shortcuts on stuck MCQs instead of burning time on full proofs
    use_mcq_tricks: bool = True
    mcq_trick_skill: float = Field(default=0.65, ge=0.0, le=1.0)
    # Reserve remaining time after Pass-2 for Pass-3 arithmetic/boundary verification
    enable_review_pass: bool = True
    hand_speed_mult: float = Field(default=1.0, gt=0.6, le=1.5)


EXAM_STRATEGIES: Final[dict[str, Math1ExamStrategy]] = {
    "linear_stubborn": Math1ExamStrategy(
        strategy_id="linear_stubborn",
        name="1. 顺序死磕流（不跳题、不留复查）",
        order=SolvingOrder.STANDARD,
        enable_two_pass=False,
        mcq_stop_loss_min=14.0,
        fill_stop_loss_min=14.0,
        big_stop_loss_min=36.0,
        use_mcq_tricks=False,
        mcq_trick_skill=0.25,
        enable_review_pass=False,
        hand_speed_mult=0.96,
    ),
    "two_pass_disciplined": Math1ExamStrategy(
        strategy_id="two_pass_disciplined",
        name="2. 两轮止损回马枪流（5m/15m止损 + 回马枪 + 复查）",
        order=SolvingOrder.STANDARD,
        enable_two_pass=True,
        mcq_stop_loss_min=5.0,
        fill_stop_loss_min=5.5,
        big_stop_loss_min=15.0,
        use_mcq_tricks=True,
        mcq_trick_skill=0.68,
        enable_review_pass=True,
        hand_speed_mult=1.02,
    ),
    "big_first_attack": Math1ExamStrategy(
        strategy_id="big_first_attack",
        name="3. 先大题后选填流（先收70分大题再扫选填）",
        order=SolvingOrder.BIG_FIRST,
        enable_two_pass=True,
        mcq_stop_loss_min=4.5,
        fill_stop_loss_min=5.0,
        big_stop_loss_min=16.0,
        use_mcq_tricks=True,
        mcq_trick_skill=0.65,
        enable_review_pass=True,
        hand_speed_mult=1.00,
    ),
    "red_tricks_review": Math1ExamStrategy(
        strategy_id="red_tricks_review",
        name="4. 红开特值速扫 + 终场验算流（极致选填特值与复查）",
        order=SolvingOrder.STABLE_MODULES_FIRST,
        enable_two_pass=True,
        mcq_stop_loss_min=4.2,
        fill_stop_loss_min=4.8,
        big_stop_loss_min=14.5,
        use_mcq_tricks=True,
        mcq_trick_skill=0.82,
        enable_review_pass=True,
        hand_speed_mult=1.06,
    ),
}


# Authentic 4-step grading rubrics for Math-I Big Question families (points normalized to slot.max_score)
# Tuple schema:
#   (label, weight_frac, depth_w, prof_w, step_diff_b, mem_w, linked_node_id, depends_prev, is_arithmetic_final)
_RubricRow = tuple[str, float, float, float, float, float, str | None, bool, bool]

_RUBRIC_TEMPLATES: Final[dict[str, list[_RubricRow]]] = {
    "math1.calculus.ode_methods": [
        ("① 判别方程类型并列出特征方程", 0.20, 0.45, 0.55, 0.30, 0.65, None, False, False),
        ("② 写出齐次方程通解", 0.20, 0.30, 0.70, 0.38, 0.55, None, True, False),
        ("③ 正确设出特解形式并求待定系数", 0.40, 0.45, 0.55, 0.58, 0.50, "math1.calculus.indefinite_integral", True, False),
        ("④ 代入初值条件定出常数并化简", 0.20, 0.20, 0.80, 0.40, 0.25, None, True, True),
    ],
    "math1.calculus.multivar_diff_extrema": [
        ("① 准确应用偏导链式法则建立方程", 0.25, 0.45, 0.55, 0.38, 0.55, "math1.calculus.diff_concept_calc", False, False),
        ("② 求解区域内部全部驻点", 0.25, 0.35, 0.65, 0.48, 0.35, "math1.calculus.diff_geometry_extrema", True, False),
        ("③ 构造拉格朗日函数求边界条件极值点", 0.35, 0.50, 0.50, 0.60, 0.50, None, False, False),
        ("④ 代回原函数比较数值确定最值", 0.15, 0.20, 0.80, 0.34, 0.20, None, True, True),
    ],
    "math1.calculus.mean_value_theorems": [
        ("① 构造关键辅助函数 / 确定泰勒展开点", 0.35, 0.80, 0.20, 0.78, 0.45, "math1.calculus.limit_equiv", False, False),
        ("② 写全闭区间连续、开区间可导等定理前提", 0.15, 0.40, 0.60, 0.34, 0.80, "math1.calculus.sequence_limit_continuity", False, False),
        ("③ 准确套用罗尔/拉格朗日/泰勒中值展开", 0.35, 0.75, 0.25, 0.70, 0.55, "math1.calculus.diff_concept_calc", True, False),
        ("④ 完成不等式放缩与边界收尾", 0.15, 0.60, 0.40, 0.68, 0.30, None, True, True),
    ],
    "math1.calculus.line_surface_integral": [
        ("① 检查奇点挖洞并合理补面封闭区域", 0.25, 0.70, 0.30, 0.70, 0.60, "math1.calculus.vector_analytic_geometry", False, False),
        ("② 准确应用高斯/格林/斯托克斯公式转化", 0.35, 0.60, 0.40, 0.58, 0.70, None, True, False),
        ("③ 核对补面法向量正负定向与符号", 0.20, 0.50, 0.50, 0.56, 0.45, "math1.calculus.vector_analytic_geometry", True, True),
        ("④ 计算最终重积分/定积分数值结果", 0.20, 0.30, 0.70, 0.48, 0.30, "math1.calculus.double_triple_integral", True, True),
    ],
    "math1.calculus.power_fourier_series": [
        ("① 求收敛半径并逐一检验两端点敛散性", 0.30, 0.50, 0.50, 0.46, 0.65, "math1.calculus.numerical_series", False, False),
        ("② 通过逐项求导/积分构造微分方程或拆项", 0.35, 0.70, 0.30, 0.70, 0.50, "math1.calculus.ode_methods", True, False),
        ("③ 求出和函数表达式并注明定义域", 0.20, 0.50, 0.50, 0.54, 0.50, None, True, False),
        ("④ 代入特定 x 值求数项级数精确和", 0.15, 0.25, 0.75, 0.38, 0.25, None, True, True),
    ],
    "math1.linear_algebra.eigen_diagonalization": [
        ("① 展开特征多项式求出参数与全部特征值", 0.25, 0.40, 0.60, 0.38, 0.40, "math1.linear_algebra.determinants", False, False),
        ("② 求解各特征值对应的线性无关特征向量", 0.25, 0.35, 0.65, 0.46, 0.45, "math1.linear_algebra.linear_systems", True, False),
        ("③ 对重特征向量执行施密特正交化与单位化", 0.35, 0.35, 0.65, 0.54, 0.60, "math1.linear_algebra.vector_space", True, True),
        ("④ 写出正交矩阵 Q 并使列序严格对齐 Λ", 0.15, 0.25, 0.75, 0.32, 0.35, None, True, True),
    ],
    "math1.linear_algebra.quadratic_forms": [
        ("① 准确写出二次型对应的实对称矩阵 A", 0.20, 0.30, 0.70, 0.28, 0.50, None, False, False),
        ("② 求出全部特征值与正交特征向量", 0.35, 0.40, 0.60, 0.50, 0.45, "math1.linear_algebra.eigen_diagonalization", True, False),
        ("③ 完成施密特正交单位化构造正交矩阵 Q", 0.30, 0.35, 0.65, 0.54, 0.55, "math1.linear_algebra.vector_space", True, True),
        ("④ 写出正交变换、标准形与正负惯性指数", 0.15, 0.25, 0.75, 0.34, 0.45, None, True, True),
    ],
    "math1.probability.parameter_est_hypothesis": [
        ("① 正确写出样本似然函数 L(θ) 与范围", 0.25, 0.45, 0.55, 0.36, 0.65, "math1.probability.rv_1d_dist", False, False),
        ("② 取对数求导（或单调边界）解出 MLE/矩估计", 0.35, 0.50, 0.50, 0.52, 0.45, "math1.calculus.diff_geometry_extrema", True, False),
        ("③ 求解期望验证无偏性并计算方差", 0.25, 0.45, 0.55, 0.54, 0.50, "math1.probability.numerical_characteristics", True, True),
        ("④ 化简最终估计量/置信区间表达式", 0.15, 0.25, 0.75, 0.40, 0.50, "math1.probability.sampling_distributions", True, True),
    ],
    "math1.probability.rv_2d_dist": [
        ("① 画出联合密度非零区域并求归一化常数", 0.25, 0.45, 0.55, 0.38, 0.45, "math1.calculus.double_triple_integral", False, False),
        ("② 正确定积分限求出边缘密度 f_X, f_Y", 0.30, 0.45, 0.55, 0.52, 0.45, "math1.calculus.definite_improper_integral", True, False),
        ("③ 求条件密度并判定 X 与 Y 独立性", 0.20, 0.45, 0.55, 0.46, 0.65, None, True, False),
        ("④ 卷积公式/分布函数法求出 Z=X+Y 分布", 0.25, 0.50, 0.50, 0.64, 0.55, "math1.calculus.double_triple_integral", True, True),
    ],
}

_DEFAULT_RUBRIC_TEMPLATE: Final[list[_RubricRow]] = [
    ("① 审题转化与核心公式建立", 0.25, 0.55, 0.45, 0.38, 0.60, None, False, False),
    ("② 主体推导与中间变换", 0.35, 0.55, 0.45, 0.56, 0.45, None, True, False),
    ("③ 关键边界与细节计算", 0.25, 0.40, 0.60, 0.60, 0.40, None, True, True),
    ("④ 最终数值化简与结论", 0.15, 0.25, 0.75, 0.40, 0.25, None, True, True),
]


def build_rubric_for_slot(slot: ExamQuestionSlot) -> list[RubricStepSpec]:
    """Instantiate exact point-summed 4-step rubric for a Math-I Big Question."""
    tmpl = _RUBRIC_TEMPLATES.get(slot.node_id, _DEFAULT_RUBRIC_TEMPLATE)
    raw_pts = [round(slot.max_score * frac) for _, frac, *_ in tmpl]
    # Guarantee exact sum == slot.max_score
    diff = round(slot.max_score) - sum(raw_pts)
    raw_pts[2] += diff

    return [
        RubricStepSpec(
            step_index=i + 1,
            label=label,
            points=float(raw_pts[i]),
            depth_weight=dw,
            prof_weight=pw,
            step_difficulty=step_b,
            memory_weight=mem_w,
            linked_node_id=linked_nid,
            depends_on_prev=dep,
            is_arithmetic_final=arith,
        )
        for i, (label, _, dw, pw, step_b, mem_w, linked_nid, dep, arith) in enumerate(tmpl)
    ]


def evaluate_rubric_step_prob(
    step: RubricStepSpec,
    main_mastery: NodeMasteryInput,
    linked_mastery: NodeMasteryInput | None = None,
    *,
    time_coverage: float = 1.0,
    prev_passed: bool = True,
    exam_year_difficulty: str = "normal",
    pass_num: int = 1,
) -> tuple[float, float, float, str | None]:
    """Evaluate a single Big-Question rubric step using an IRT logistic curve.

    Returns ``(effective_theta, effective_b, pass_prob, linked_drag_note)``:
    1. Blends main node mastery with ``linked_node_id`` mastery (65% / 35%) for cross-chapter steps.
    2. Applies step-specific ``memory_weight`` so formula/condition steps are sensitive to FSRS ``R``
       while pure algebra steps rely primarily on ``proficiency``.
    3. Evaluates logistic IRT curve ``1 / (1 + exp(-a * (theta - b_eff)))`` where hard even years
       disproportionately raise ``b_eff`` on high-difficulty steps while leaving giveaways accessible.
    """
    if not main_mastery.unlocked:
        return 0.0, step.step_difficulty, 0.0, None

    eff_depth = main_mastery.depth
    eff_prof = main_mastery.proficiency
    eff_r = main_mastery.retrievability
    linked_drag_note: str | None = None

    if step.linked_node_id is not None and linked_mastery is not None:
        l_d = linked_mastery.depth if linked_mastery.unlocked else 0.0
        l_p = linked_mastery.proficiency if linked_mastery.unlocked else 0.0
        l_r = linked_mastery.retrievability if linked_mastery.unlocked else 0.0
        w_l = LINKED_NODE_BLEND
        eff_depth = (1.0 - w_l) * eff_depth + w_l * l_d
        eff_prof = (1.0 - w_l) * eff_prof + w_l * l_p
        eff_r = (1.0 - w_l) * eff_r + w_l * l_r
        if not linked_mastery.unlocked:
            linked_drag_note = f"跨章关联考点 {step.linked_node_id} 未学，步骤能力受拖累"
        elif (l_d * step.depth_weight + l_p * step.prof_weight) * max(0.3, l_r) + 0.15 < (
            main_mastery.depth * step.depth_weight + main_mastery.proficiency * step.prof_weight
        ) * max(0.3, main_mastery.retrievability):
            linked_drag_note = f"跨章关联考点 {step.linked_node_id} 薄弱/遗忘拖累本题步骤"

    step_skill = step.depth_weight * eff_depth + step.prof_weight * eff_prof
    # Per-step memory gate: formula/condition steps (high memory_weight) depend strongly on R,
    # while pure algebraic simplification (low memory_weight) is resilient to mild R decay.
    recall_signal = 0.20 * eff_depth + 0.80 * eff_r
    recall_gate = (1.0 - step.memory_weight) + step.memory_weight * recall_signal
    theta = _clamp(step_skill * recall_gate, 0.0, 1.0)

    # Effective IRT difficulty threshold b_eff: hard even years push difficult steps up sharply
    # while keeping giveaway steps nearly unchanged.
    if exam_year_difficulty == "hard":
        year_b_shift = 0.03 + 0.09 * max(0.0, step.step_difficulty - 0.35)
    elif exam_year_difficulty == "easy":
        year_b_shift = -0.05
    else:
        year_b_shift = 0.0
    comeback_relief = -0.04 if pass_num == 2 else 0.0
    eff_b = _clamp(step.step_difficulty + year_b_shift + comeback_relief, 0.15, 0.95)

    p_irt = 1.0 / (1.0 + math.exp(-IRT_STEP_SLOPE * (theta - eff_b)))
    p_step = _clamp(p_irt * time_coverage, 0.02, 0.98)
    if step.depends_on_prev and not prev_passed:
        p_step *= 0.25

    return round(theta, 4), round(eff_b, 4), round(p_step, 4), linked_drag_note


class PassActionEvent(BaseModel):
    pass_num: int  # 1=First Pass, 2=Second Pass Comeback, 3=Verification Review
    q_num: int
    q_type: QuestionType
    node_id: str
    start_min: float
    end_min: float
    action: str  # "solved" | "deferred" | "comeback_solved" | "review_fixed" | "review_checked" | "timeout"
    score_before: float
    score_after: float
    method: AnswerMethod
    note: str = ""


class QuestionSolvingResult(BaseModel):
    num: int
    q_type: QuestionType
    node_id: str
    stem: str
    max_score: float
    awarded_score: float
    method: AnswerMethod
    deferred_in_pass1: bool = False
    comeback_gain: float = 0.0
    review_fixed_gain: float = 0.0
    arithmetic_slip_occurred: bool = False
    total_time_min: float = 0.0
    rubric_steps: list[RubricStepResult] = Field(default_factory=list)
    trap_note: str | None = None


class Math1SolvingTrace(BaseModel):
    """Pure problem-solving exam trace detailing Pass 1, Pass 2 comeback, and Pass 3 review."""

    exam_id: str
    strategy_id: str
    strategy_name: str
    seed: int
    duration_minutes: float
    time_used_minutes: float
    mcq_score: float
    fill_score: float
    big_score: float
    total_score: float
    total_max_score: float
    deferred_count: int
    comeback_recovered_points: float
    review_recovered_points: float
    timeout_blank_count: int
    mcq_trick_hits: int
    questions: list[QuestionSolvingResult]
    pass_events: list[PassActionEvent]


class Math1ExamSolver:
    """Pure answering-mechanics simulator for 180-minute Math-I exams (zero emotion noise)."""

    @staticmethod
    def _order_questions(
        paper: ExamPaper, kb: KnowledgeBase, order: SolvingOrder
    ) -> list[ExamQuestionSlot]:
        qs = list(paper.questions)
        if order == SolvingOrder.STANDARD:
            return qs
        if order == SolvingOrder.BIG_FIRST:
            bigs = [q for q in qs if q.q_type == QuestionType.BIG]
            fills = [q for q in qs if q.q_type == QuestionType.FILL]
            mcqs = [q for q in qs if q.q_type == QuestionType.MCQ]
            return bigs + fills + mcqs
        # STABLE_MODULES_FIRST: LinAlg & Prob & standard calculus before high-difficulty proofs/integrals
        def _rank(q: ExamQuestionSlot) -> tuple[int, int]:
            node = kb.get_node(q.node_id)
            if q.q_type == QuestionType.MCQ:
                return (0 if node.difficulty_base < 8.2 else 2, q.num)
            if q.q_type == QuestionType.FILL:
                return (1 if node.difficulty_base < 8.2 else 2, q.num)
            # Big questions: ODE / LinAlg / Prob first, hard proofs & surface integrals last
            return (3 if node.difficulty_base < 8.6 else 4, q.num)

        return sorted(qs, key=_rank)

    def solve_exam(
        self,
        paper: ExamPaper,
        kb: KnowledgeBase,
        mastery_map: Mapping[str, NodeMasteryInput],
        strategy: Math1ExamStrategy | str = "two_pass_disciplined",
        *,
        exam_year_difficulty: str = "normal",
        seed: int = 2026,
    ) -> Math1SolvingTrace:
        strat = EXAM_STRATEGIES[strategy] if isinstance(strategy, str) else strategy
        rng = random.Random(seed)
        year_drag = -0.07 if exam_year_difficulty == "hard" else (0.04 if exam_year_difficulty == "easy" else 0.0)

        ordered = self._order_questions(paper, kb, strat.order)
        clock = 0.0
        dur = paper.duration_minutes

        results: dict[int, QuestionSolvingResult] = {}
        events: list[PassActionEvent] = []
        deferred_slots: list[ExamQuestionSlot] = []
        review_candidates: list[tuple[ExamQuestionSlot, float]] = []  # (slot, potential_fix_points)

        mcq_trick_hits = 0
        comeback_recovered = 0.0
        review_recovered = 0.0

        def get_mastery(nid: str) -> NodeMasteryInput:
            return mastery_map.get(nid, NodeMasteryInput())

        # =====================================================================
        # PASS 1: Main sweep with optional stop-loss deferral
        # =====================================================================
        for slot in ordered:
            rem = dur - clock
            node = kb.get_node(slot.node_id)
            m = get_mastery(slot.node_id)
            stem = get_math1_stem(slot.node_id, slot.q_type)

            if rem < 1.2:
                results[slot.num] = QuestionSolvingResult(
                    num=slot.num,
                    q_type=slot.q_type,
                    node_id=slot.node_id,
                    stem=stem,
                    max_score=slot.max_score,
                    awarded_score=0.0,
                    method=AnswerMethod.TIMEOUT_BLANK,
                    total_time_min=0.0,
                    trap_note="时间耗尽，未能落笔交白卷",
                )
                events.append(
                    PassActionEvent(
                        pass_num=1, q_num=slot.num, q_type=slot.q_type, node_id=slot.node_id,
                        start_min=round(clock, 1), end_min=round(clock, 1),
                        action="timeout", score_before=0.0, score_after=0.0,
                        method=AnswerMethod.TIMEOUT_BLANK, note="剩余时间不足，交白卷",
                    )
                )
                continue

            # Effective readiness on this question
            skill = (
                node.dimension_weights.depth * m.depth
                + node.dimension_weights.proficiency * m.proficiency
            )
            recall = 0.22 * m.depth + 0.78 * m.retrievability
            readiness = _clamp(skill * recall + year_drag, 0.0, 1.0) if m.unlocked else 0.0

            # Does the student get stuck early on this question?
            stuck_prob = _clamp(0.78 - 0.88 * readiness + 0.03 * (node.difficulty_base - 6.0), 0.04, 0.88)
            is_stuck = (not m.unlocked) or (rng.random() < stuck_prob)

            if slot.q_type == QuestionType.MCQ:
                res, spent, did_defer, trick_hit, slip_fix = self._attempt_mcq(
                    slot, node, m, readiness, is_stuck, rem, strat, rng, pass_num=1
                )
            elif slot.q_type == QuestionType.FILL:
                res, spent, did_defer, trick_hit, slip_fix = self._attempt_fill(
                    slot, node, m, readiness, is_stuck, rem, strat, rng, pass_num=1
                )
            else:
                res, spent, did_defer, trick_hit, slip_fix = self._attempt_big(
                    slot,
                    node,
                    m,
                    readiness,
                    is_stuck,
                    rem,
                    strat,
                    rng,
                    pass_num=1,
                    get_mastery=get_mastery,
                    exam_year_difficulty=exam_year_difficulty,
                )

            start_t = clock
            clock = min(dur, clock + spent)
            if trick_hit:
                mcq_trick_hits += 1
            results[slot.num] = res

            if did_defer:
                deferred_slots.append(slot)
                events.append(
                    PassActionEvent(
                        pass_num=1, q_num=slot.num, q_type=slot.q_type, node_id=slot.node_id,
                        start_min=round(start_t, 1), end_min=round(clock, 1),
                        action="deferred", score_before=0.0, score_after=res.awarded_score,
                        method=res.method, note=f"卡壳达止损线({spent:.1f}m)，标星跳过待二轮回马枪",
                    )
                )
            else:
                if slip_fix > 0.0:
                    review_candidates.append((slot, slip_fix))
                events.append(
                    PassActionEvent(
                        pass_num=1, q_num=slot.num, q_type=slot.q_type, node_id=slot.node_id,
                        start_min=round(start_t, 1), end_min=round(clock, 1),
                        action="solved", score_before=0.0, score_after=res.awarded_score,
                        method=res.method, note=f"一轮作答得分 {res.awarded_score:.0f}/{slot.max_score:.0f}",
                    )
                )

        # =====================================================================
        # PASS 2: Comeback sweep on deferred questions (sorted by highest ROI)
        # =====================================================================
        if strat.enable_two_pass and deferred_slots and (dur - clock) >= 2.0:
            # Reserve ~8-12 min for Pass 3 review if review pass is enabled and plenty of time remains
            review_reserve = 10.0 if strat.enable_review_pass else 0.0
            # Prioritize high-score big questions (for partial rubric points) and MCQs (for trick points)
            deferred_slots.sort(
                key=lambda s: (
                    (s.max_score * (0.70 if s.q_type == QuestionType.BIG else 0.85))
                    / max(2.0, s.ideal_minutes)
                ),
                reverse=True,
            )
            for slot in deferred_slots:
                avail = (dur - clock) - (review_reserve if review_candidates else 0.0)
                if avail < 2.0:
                    # For leftover deferred MCQs, at least fill a blind/trick bubble in 0.4 min!
                    if slot.q_type == QuestionType.MCQ and (dur - clock) >= 0.4:
                        avail = 0.5
                    else:
                        continue
                node = kb.get_node(slot.node_id)
                m = get_mastery(slot.node_id)
                prev = results[slot.num]
                skill = (
                    node.dimension_weights.depth * m.depth
                    + node.dimension_weights.proficiency * m.proficiency
                )
                recall = 0.22 * m.depth + 0.78 * m.retrievability
                # Fresh perspective on second pass slightly improves breakthrough probability!
                readiness = _clamp(skill * recall + year_drag + 0.08, 0.0, 1.0) if m.unlocked else 0.0

                if slot.q_type == QuestionType.MCQ:
                    res2, spent2, _, trick_hit, slip_fix = self._attempt_mcq(
                        slot, node, m, readiness, True, avail, strat, rng, pass_num=2
                    )
                elif slot.q_type == QuestionType.FILL:
                    res2, spent2, _, trick_hit, slip_fix = self._attempt_fill(
                        slot, node, m, readiness, True, avail, strat, rng, pass_num=2
                    )
                else:
                    res2, spent2, _, trick_hit, slip_fix = self._attempt_big(
                        slot,
                        node,
                        m,
                        readiness,
                        False,
                        avail,
                        strat,
                        rng,
                        pass_num=2,
                        get_mastery=get_mastery,
                        exam_year_difficulty=exam_year_difficulty,
                    )

                start_t = clock
                clock = min(dur, clock + spent2)
                if trick_hit:
                    mcq_trick_hits += 1
                gain = max(0.0, res2.awarded_score - prev.awarded_score)
                comeback_recovered += gain
                res2.deferred_in_pass1 = True
                res2.comeback_gain = round(gain, 1)
                res2.total_time_min = round(prev.total_time_min + spent2, 1)
                results[slot.num] = res2
                if slip_fix > 0.0:
                    review_candidates.append((slot, slip_fix))
                events.append(
                    PassActionEvent(
                        pass_num=2, q_num=slot.num, q_type=slot.q_type, node_id=slot.node_id,
                        start_min=round(start_t, 1), end_min=round(clock, 1),
                        action="comeback_solved",
                        score_before=prev.awarded_score,
                        score_after=res2.awarded_score,
                        method=res2.method,
                        note=f"二轮回马枪挽回 +{gain:.0f} 分（共 {res2.awarded_score:.0f}/{slot.max_score:.0f}）",
                    )
                )

        # =====================================================================
        # PASS 3: Verification Pass — catch & fix arithmetic slips on Fills & Big Qs!
        # =====================================================================
        if strat.enable_review_pass and (dur - clock) >= 2.5:
            # Check highest-value arithmetic-slip candidates first (Fills & Big Qs)
            review_candidates.sort(key=lambda pair: pair[1], reverse=True)
            for slot, _ in review_candidates:
                if (dur - clock) < 2.2:
                    break
                cur = results[slot.num]
                if cur.awarded_score >= cur.max_score:
                    continue
                m = get_mastery(slot.node_id)
                check_time = min(dur - clock, 3.2 if slot.q_type == QuestionType.FILL else 4.2)
                start_t = clock
                clock = min(dur, clock + check_time)

                # Probability of catching an arithmetic slip scales with proficiency & verification discipline
                catch_prob = _clamp(0.42 + 0.45 * m.proficiency, 0.25, 0.88)
                if rng.random() < catch_prob:
                    old_score = cur.awarded_score
                    if slot.q_type == QuestionType.FILL:
                        cur.awarded_score = cur.max_score
                        cur.trap_note = None
                    elif slot.q_type == QuestionType.BIG:
                        reclaimed = 0.0
                        for st in cur.rubric_steps:
                            if st.arithmetic_slip and not st.passed:
                                st.passed = True
                                st.fixed_in_review = True
                                st.awarded_points = st.max_points
                                st.note = "终场复查验算抓出算术失误并修正"
                                reclaimed += st.max_points
                        cur.awarded_score = min(cur.max_score, cur.awarded_score + reclaimed)
                    gain = cur.awarded_score - old_score
                    if gain > 0.0:
                        review_recovered += gain
                        cur.review_fixed_gain = round(cur.review_fixed_gain + gain, 1)
                        cur.total_time_min = round(cur.total_time_min + check_time, 1)
                        events.append(
                            PassActionEvent(
                                pass_num=3, q_num=slot.num, q_type=slot.q_type, node_id=slot.node_id,
                                start_min=round(start_t, 1), end_min=round(clock, 1),
                                action="review_fixed",
                                score_before=old_score,
                                score_after=cur.awarded_score,
                                method=cur.method,
                                note=f"终场验算抓出计算失误，成功捡回 +{gain:.0f} 分！",
                            )
                        )

        # Aggregate final score breakdown
        q_list = [results[q.num] for q in paper.questions]
        mcq_s = sum(q.awarded_score for q in q_list if q.q_type == QuestionType.MCQ)
        fill_s = sum(q.awarded_score for q in q_list if q.q_type == QuestionType.FILL)
        big_s = sum(q.awarded_score for q in q_list if q.q_type == QuestionType.BIG)
        timeouts = sum(1 for q in q_list if q.method == AnswerMethod.TIMEOUT_BLANK)

        return Math1SolvingTrace(
            exam_id=paper.exam_id,
            strategy_id=strat.strategy_id,
            strategy_name=strat.name,
            seed=seed,
            duration_minutes=dur,
            time_used_minutes=round(clock, 1),
            mcq_score=round(mcq_s, 1),
            fill_score=round(fill_s, 1),
            big_score=round(big_s, 1),
            total_score=round(mcq_s + fill_s + big_s, 1),
            total_max_score=paper.total_max_score,
            deferred_count=len(deferred_slots),
            comeback_recovered_points=round(comeback_recovered, 1),
            review_recovered_points=round(review_recovered, 1),
            timeout_blank_count=timeouts,
            mcq_trick_hits=mcq_trick_hits,
            questions=q_list,
            pass_events=events,
        )

    def _attempt_mcq(
        self,
        slot: ExamQuestionSlot,
        node,
        m: NodeMasteryInput,
        readiness: float,
        is_stuck: bool,
        rem_min: float,
        strat: Math1ExamStrategy,
        rng: random.Random,
        *,
        pass_num: int,
    ) -> tuple[QuestionSolvingResult, float, bool, bool, float]:
        stem = get_math1_stem(slot.node_id, slot.q_type)
        base_t = slot.ideal_minutes / strat.hand_speed_mult

        if not is_stuck:
            spent = min(rem_min, round(base_t * rng.uniform(0.75, 1.15), 1))
            # Direct solve: high accuracy, slight arithmetic/trap risk
            p_correct = _clamp(0.68 + 0.30 * readiness, 0.25, 0.97)
            correct = rng.random() < p_correct
            trap = None if correct else (node.common_traps[0] if node.common_traps else "审题或边界失误")
            return (
                QuestionSolvingResult(
                    num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                    max_score=slot.max_score, awarded_score=slot.max_score if correct else 0.0,
                    method=AnswerMethod.DIRECT_SOLVE, total_time_min=spent, trap_note=trap,
                ),
                spent,
                False,
                False,
                0.0,
            )

        # Stuck on MCQ: Pass 1 with two-pass enabled can either apply quick elimination trick or defer!
        if pass_num == 1 and strat.enable_two_pass and not strat.use_mcq_tricks:
            spent = min(rem_min, round(strat.mcq_stop_loss_min * rng.uniform(0.75, 1.0), 1))
            return (
                QuestionSolvingResult(
                    num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                    max_score=slot.max_score, awarded_score=0.0,
                    method=AnswerMethod.DEFERRED_UNSOLVED, deferred_in_pass1=True, total_time_min=spent,
                ),
                spent,
                True,
                False,
                0.0,
            )

        if strat.use_mcq_tricks and m.unlocked and rem_min >= 1.5:
            # Special-value / elimination trick: faster than stubborn grinding, boosts guess prob from 25% -> 50-75%!
            spent = min(rem_min, round(min(strat.mcq_stop_loss_min, base_t * 1.12), 1))
            p_trick = _clamp(0.32 + 0.34 * strat.mcq_trick_skill + 0.24 * readiness, 0.25, 0.80)
            hit = rng.random() < p_trick
            trap = None if hit else (node.common_traps[0] if node.common_traps else "排除法二选一落入干扰项")
            return (
                QuestionSolvingResult(
                    num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                    max_score=slot.max_score, awarded_score=slot.max_score if hit else 0.0,
                    method=AnswerMethod.ELIMINATION_TRICK, total_time_min=spent, trap_note=trap,
                ),
                spent,
                False,
                hit,
                0.0,
            )

        if pass_num == 1 and strat.enable_two_pass:
            spent = min(rem_min, round(strat.mcq_stop_loss_min * 0.85, 1))
            return (
                QuestionSolvingResult(
                    num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                    max_score=slot.max_score, awarded_score=0.0,
                    method=AnswerMethod.DEFERRED_UNSOLVED, deferred_in_pass1=True, total_time_min=spent,
                ),
                spent,
                True,
                False,
                0.0,
            )

        # Stubborn linear grind or Pass-2 final guess
        spent = min(rem_min, round(min(strat.mcq_stop_loss_min, base_t * (2.1 if not strat.enable_two_pass else 0.7)), 1))
        p_guess = 0.25 if (not m.unlocked or spent < 1.0) else _clamp(0.28 + 0.42 * readiness, 0.25, 0.72)
        hit = rng.random() < p_guess
        return (
            QuestionSolvingResult(
                num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                max_score=slot.max_score, awarded_score=slot.max_score if hit else 0.0,
                method=AnswerMethod.BLIND_GUESS if p_guess <= 0.26 else AnswerMethod.DIRECT_SOLVE,
                total_time_min=spent,
                trap_note=None if hit else (node.common_traps[0] if node.common_traps else "盲蒙未中"),
            ),
            spent,
            False,
            False,
            0.0,
        )

    def _attempt_fill(
        self,
        slot: ExamQuestionSlot,
        node,
        m: NodeMasteryInput,
        readiness: float,
        is_stuck: bool,
        rem_min: float,
        strat: Math1ExamStrategy,
        rng: random.Random,
        *,
        pass_num: int,
    ) -> tuple[QuestionSolvingResult, float, bool, bool, float]:
        """Fill-in-the-blank (5 pts): ZERO guessing tolerance — any sign/constant slip = 0 pts (unless caught in Pass 3!)."""
        stem = get_math1_stem(slot.node_id, slot.q_type)
        base_t = slot.ideal_minutes / strat.hand_speed_mult

        if pass_num == 1 and is_stuck and strat.enable_two_pass:
            spent = min(rem_min, round(strat.fill_stop_loss_min * rng.uniform(0.75, 1.0), 1))
            return (
                QuestionSolvingResult(
                    num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                    max_score=slot.max_score, awarded_score=0.0,
                    method=AnswerMethod.DEFERRED_UNSOLVED, deferred_in_pass1=True, total_time_min=spent,
                ),
                spent,
                True,
                False,
                0.0,
            )

        spent = min(rem_min, round(base_t * (rng.uniform(1.5, 2.3) if is_stuck else rng.uniform(0.8, 1.2)), 1))
        if not m.unlocked:
            return (
                QuestionSolvingResult(
                    num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                    max_score=slot.max_score, awarded_score=0.0,
                    method=AnswerMethod.DIRECT_SOLVE, total_time_min=spent,
                    trap_note="未学习该考点，填空题零容错得 0 分",
                ),
                spent,
                False,
                False,
                0.0,
            )

        # Two gates for Fill: (1) conceptual formula right, (2) exact arithmetic with ZERO sign/factor slip!
        p_concept = _clamp(0.18 + 0.80 * readiness - (0.22 if is_stuck else 0.0), 0.05, 0.96)
        concept_ok = rng.random() < p_concept
        if not concept_ok:
            return (
                QuestionSolvingResult(
                    num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                    max_score=slot.max_score, awarded_score=0.0,
                    method=AnswerMethod.DIRECT_SOLVE, total_time_min=spent,
                    trap_note=node.common_traps[0] if node.common_traps else "公式/思路错误",
                ),
                spent,
                False,
                False,
                0.0,
            )

        # Concept is right, now test exact arithmetic slip (vulnerable -> fixable in Pass 3!)
        p_slip = _clamp(0.32 - 0.28 * m.proficiency, 0.04, 0.34)
        slipped = rng.random() < p_slip
        if slipped:
            return (
                QuestionSolvingResult(
                    num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                    max_score=slot.max_score, awarded_score=0.0,
                    method=AnswerMethod.DIRECT_SOLVE, arithmetic_slip_occurred=True,
                    total_time_min=spent,
                    trap_note="思路正确但最终计算出现正负号/系数失误（填空题零容错判 0 分，复查可挽回）",
                ),
                spent,
                False,
                False,
                slot.max_score,  # High-value candidate for Pass 3 verification!
            )

        return (
            QuestionSolvingResult(
                num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                max_score=slot.max_score, awarded_score=slot.max_score,
                method=AnswerMethod.DIRECT_SOLVE, total_time_min=spent,
            ),
            spent,
            False,
            False,
            0.0,
        )

    def _attempt_big(
        self,
        slot: ExamQuestionSlot,
        node,
        m: NodeMasteryInput,
        readiness: float,
        is_stuck: bool,
        rem_min: float,
        strat: Math1ExamStrategy,
        rng: random.Random,
        *,
        pass_num: int,
        get_mastery: Callable[[str], NodeMasteryInput] | None = None,
        exam_year_difficulty: str = "normal",
    ) -> tuple[QuestionSolvingResult, float, bool, bool, float]:
        """Big Question (10-12 pts): Authentic 4-step IRT cascading grading rubric."""
        stem = get_math1_stem(slot.node_id, slot.q_type)
        base_t = slot.ideal_minutes / strat.hand_speed_mult
        rubric = build_rubric_for_slot(slot)

        # Pass 1 stop-loss on severe stall (save 15-20m for easier LinAlg/Prob big questions!)
        if pass_num == 1 and is_stuck and strat.enable_two_pass and readiness < 0.62:
            spent = min(rem_min, round(min(strat.big_stop_loss_min * 0.55, base_t * 0.60), 1))
            return (
                QuestionSolvingResult(
                    num=slot.num, q_type=slot.q_type, node_id=slot.node_id, stem=stem,
                    max_score=slot.max_score, awarded_score=0.0,
                    method=AnswerMethod.DEFERRED_UNSOLVED, deferred_in_pass1=True, total_time_min=spent,
                ),
                spent,
                True,
                False,
                0.0,
            )

        # Compute time spent (stubborn linear strategy burns huge time on stuck big questions!)
        if is_stuck and not strat.enable_two_pass:
            target_t = min(strat.big_stop_loss_min, base_t * rng.uniform(1.6, 2.3))
        elif pass_num == 2:
            target_t = min(rem_min, base_t * rng.uniform(0.70, 1.05))
        else:
            target_t = min(strat.big_stop_loss_min * 1.15, base_t * rng.uniform(0.82, 1.22))
        spent = min(rem_min, round(target_t, 1))
        time_coverage = _clamp(spent / max(base_t * 0.80, 1.0), 0.15, 1.0)

        step_results: list[RubricStepResult] = []
        prev_passed = True
        total_awarded = 0.0
        slip_potential = 0.0
        any_slip = False
        trap_note: str | None = None

        for step in rubric:
            if not m.unlocked:
                step_results.append(
                    RubricStepResult(
                        step_index=step.step_index,
                        label=step.label,
                        max_points=step.points,
                        awarded_points=0.0,
                        passed=False,
                        step_difficulty=step.step_difficulty,
                        effective_theta=0.0,
                        pass_prob=0.0,
                        linked_node_id=step.linked_node_id,
                        note="未学考点",
                    )
                )
                prev_passed = False
                continue

            linked_m = (
                get_mastery(step.linked_node_id)
                if (step.linked_node_id is not None and get_mastery is not None)
                else None
            )
            theta, eff_b, p_step, linked_drag_note = evaluate_rubric_step_prob(
                step,
                m,
                linked_m,
                time_coverage=time_coverage,
                prev_passed=prev_passed,
                exam_year_difficulty=exam_year_difficulty,
                pass_num=pass_num,
            )

            passed = rng.random() < p_step
            slipped = False
            if passed and step.is_arithmetic_final:
                # Final arithmetic/sign step can suffer a pure calculation slip (fixable in Pass 3!)
                p_slip = _clamp(0.24 - 0.20 * m.proficiency, 0.03, 0.24)
                if rng.random() < p_slip:
                    passed = False
                    slipped = True
                    any_slip = True
                    slip_potential += step.points

            awarded = step.points if passed else 0.0
            total_awarded += awarded
            if not passed and trap_note is None:
                if slipped:
                    reason = "计算粗心（复查可挽回）"
                elif linked_drag_note is not None:
                    reason = linked_drag_note
                else:
                    reason = node.common_traps[0] if node.common_traps else "推导受阻"
                trap_note = f"{step.label}失分：{reason}"

            if passed:
                step_note = f"✓ 得分 (θ={theta:.2f} vs b={eff_b:.2f}, P={p_step:.0%})"
            elif slipped:
                step_note = f"算术失误(可复查, θ={theta:.2f} vs b={eff_b:.2f})"
            elif linked_drag_note is not None:
                step_note = f"✗ {linked_drag_note} (θ={theta:.2f} vs b={eff_b:.2f}, P={p_step:.0%})"
            else:
                step_note = f"✗ 未过采分点 (θ={theta:.2f} vs b={eff_b:.2f}, P={p_step:.0%})"

            step_results.append(
                RubricStepResult(
                    step_index=step.step_index,
                    label=step.label,
                    max_points=step.points,
                    awarded_points=awarded,
                    passed=passed,
                    step_difficulty=eff_b,
                    effective_theta=theta,
                    pass_prob=p_step,
                    linked_node_id=step.linked_node_id,
                    arithmetic_slip=slipped,
                    note=step_note,
                )
            )
            if step.step_index == 1 or step.depends_on_prev:
                prev_passed = passed

        method = (
            AnswerMethod.DIRECT_SOLVE
            if total_awarded >= slot.max_score
            else AnswerMethod.PARTIAL_RUBRIC
        )
        return (
            QuestionSolvingResult(
                num=slot.num,
                q_type=slot.q_type,
                node_id=slot.node_id,
                stem=stem,
                max_score=slot.max_score,
                awarded_score=round(total_awarded, 1),
                method=method,
                arithmetic_slip_occurred=any_slip,
                total_time_min=spent,
                rubric_steps=step_results,
                trap_note=trap_note,
            ),
            spent,
            False,
            False,
            slip_potential,
        )


def benchmark_math1_strategies(
    kb: KnowledgeBase,
    mastery_map: Mapping[str, NodeMasteryInput],
    *,
    exam_year_difficulty: str = "normal",
    n_exams: int = 100,
    base_seed: int = 2026,
) -> dict[str, dict[str, float]]:
    """Run N full 180-minute Math-I exams across all 4 answering strategies on the exact same papers."""
    solver = Math1ExamSolver()
    papers = [build_math1_mini_mock(kb, "final", seed=base_seed + i) for i in range(n_exams)]
    summary: dict[str, dict[str, float]] = {}

    for sid, strat in EXAM_STRATEGIES.items():
        totals, mcqs, fills, bigs, comebacks, reviews, blanks = [], [], [], [], [], [], []
        for i, paper in enumerate(papers):
            tr = solver.solve_exam(
                paper,
                kb,
                mastery_map,
                strat,
                exam_year_difficulty=exam_year_difficulty,
                seed=base_seed + i * 13,
            )
            totals.append(tr.total_score)
            mcqs.append(tr.mcq_score)
            fills.append(tr.fill_score)
            bigs.append(tr.big_score)
            comebacks.append(tr.comeback_recovered_points)
            reviews.append(tr.review_recovered_points)
            blanks.append(tr.timeout_blank_count)

        mean_t = sum(totals) / n_exams
        std_t = (sum((x - mean_t) ** 2 for x in totals) / n_exams) ** 0.5
        summary[sid] = {
            "mean_total": round(mean_t, 1),
            "std_total": round(std_t, 1),
            "mean_mcq": round(sum(mcqs) / n_exams, 1),
            "mean_fill": round(sum(fills) / n_exams, 1),
            "mean_big": round(sum(bigs) / n_exams, 1),
            "mean_comeback": round(sum(comebacks) / n_exams, 1),
            "mean_review_fix": round(sum(reviews) / n_exams, 1),
            "blank_exam_rate": round(sum(1 for b in blanks if b > 0) / n_exams * 100.0, 1),
        }
    return summary
