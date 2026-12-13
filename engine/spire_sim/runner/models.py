"""WS-4: Compact, token-free RunLog schemas (v0.3.0) optimized for <285KB JSON playback."""

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, Field

from spire_sim.exam.math1_solver import Math1SolvingTrace
from spire_sim.exam.models import ExamTrace, QuestionAttempt
from spire_sim.schemas import Act, Archetype, Subject


class RunProfileId(StrEnum):
    STEADY_RED = "steady_red"                  # 稳健派 · 武忠祥红开
    BLUE_ZHANGYU = "blue_zhangyu"              # 焦虑/激进派 · 张宇30讲蓝开
    RED_TO_HYBRID = "red_to_hybrid"            # 实战派 · 武基张强（W17 主动切强化混搭）
    GAMBLER_TILT_SWITCH = "gambler_tilt_switch"  # 赌狗派 · 蓝开跳前置（W16 破防自动转红开）


class WeekActionRecord(BaseModel):
    action_type: str  # learn_new | review_card | drill_pack | rest_recover | route_switch | mini_mock | random_event
    target_id: str | None = None
    hours: float = Field(default=0.0, ge=0.0)
    note: str = ""


class RouteSwitchRecord(BaseModel):
    week: int = Field(ge=1, le=40)
    from_route: str
    to_route: str
    efficiency_multiplier: float = Field(gt=0.0, le=1.0)
    reason: str


class WeekEventRecord(BaseModel):
    """Triggered random event encounter & chosen tactical decision for a week."""

    event_id: str
    title: str
    act: Act
    period_id: str | None = None
    period_label: str | None = None
    calendar_month: str | None = None
    event_tier: str | None = None
    description: str
    choice_id: str
    choice_label: str
    choice_description: str
    hours_delta: float = 0.0
    san_delta: float = 0.0
    fatigue_delta: float = 0.0
    review_boost: float = 0.0
    depth_boost: float = 0.0
    prof_boost: float = 0.0
    target_subject: Subject | None = None
    effect_summary: str = ""


class CompactRubricStep(BaseModel):
    """Compact single grading-rubric step from IRT Math-I Big Question evaluation."""

    step: int
    label: str
    awarded: float
    max_pts: float
    passed: bool
    theta: float
    b: float
    slip_fixed: bool = False


class CompactBigRubric(BaseModel):
    """Compact 4-step IRT rubric breakdown for one Math-I Big Question."""

    num: int
    node_id: str
    awarded: float
    max_score: float
    method: str
    steps: list[CompactRubricStep] = Field(default_factory=list)


class Math1PassSummary(BaseModel):
    """Compact multi-pass solving summary & 4-step Big Question rubrics for Mini-Mocks."""

    strategy_id: str
    deferred_count: int = 0
    comeback_recovered: float = 0.0
    review_recovered: float = 0.0
    mcq_trick_hits: int = 0
    timeout_blanks: int = 0
    big_rubrics: list[CompactBigRubric] = Field(default_factory=list)


class CompactSheetSlot(BaseModel):
    """Compact answer-sheet slot for fast 22/47-grid rendering without bloating JSON."""

    num: int
    q_type: str
    node_id: str
    awarded: float
    max_score: float
    status: str
    drama: int


class HighlightQuestionItem(BaseModel):
    """Full bullet-time question detail + printed Chinese stem for photorealistic exam desk."""

    stem: str
    attempt: QuestionAttempt


class MockCalibrationRecord(BaseModel):
    subject: Subject
    prior_bias: float
    posterior_bias: float
    residual: float
    posterior_std: float
    summary: str


class MockExamRecord(BaseModel):
    exam_id: str
    subject: Subject
    title: str
    duration_minutes: float
    max_score: float
    awarded_score: float
    expected_score: float
    san_before: float
    san_after: float
    time_remaining_min: float
    loss_breakdown: dict[str, float] = Field(default_factory=dict)
    calibration: MockCalibrationRecord | None = None
    sheet_slots: list[CompactSheetSlot] = Field(default_factory=list)
    highlights: list[HighlightQuestionItem] = Field(default_factory=list)
    pass_summary: Math1PassSummary | None = None


class CompactMonteCarlo(BaseModel):
    samples: int = 5000
    win_rate: float = Field(ge=0.0, le=1.0)
    p10: float
    p50: float
    p90: float
    subject_means: dict[Subject, float]
    single_pass_rates: dict[Subject, float]


class WeekRunRecord(BaseModel):
    """Single week snapshot in compact run_log.json.

    `node_states` maps unlocked `node_id -> [R, depth, proficiency, stability_days]`
    (omitting locked nodes and static text to keep 40-week JSON < 285 KB).
    """

    week: int = Field(ge=1, le=40)
    act: Act
    active_math1_route: str
    hours_allocated: float
    hours_cumulative: float
    san: float
    health: float = Field(default=88.0, ge=0.0, le=100.0)
    fatigue: float
    unlocked_count: int
    mean_r_unlocked: float
    actions: list[WeekActionRecord] = Field(default_factory=list)
    route_switch: RouteSwitchRecord | None = None
    event: WeekEventRecord | None = None
    monologue: str = ""
    node_states: dict[str, list[float]] = Field(default_factory=dict)
    mock_exam: MockExamRecord | None = None
    monte_carlo: CompactMonteCarlo


class FinalExamBundle(BaseModel):
    """Final 11408 4-subject exam results with full Math-I & 408 ExamTraces."""

    subject_scores: dict[Subject, float]
    total_score: float
    single_cutoffs: dict[Subject, float]
    target_total_cutoff: float
    passed_single_cutoffs: bool
    admitted: bool
    math1_trace: ExamTrace
    cs408_trace: ExamTrace
    math1_stems: dict[int, str] = Field(default_factory=dict)
    math1_solving_trace: Math1SolvingTrace | None = None


class RunLogSummary(BaseModel):
    total_hours_spent: float
    cards_unlocked: int
    math1_cards_unlocked: int
    final_san: float
    route_switches: int
    math1_mock_trajectory: list[tuple[int, float, float]]  # (week, awarded, max_score)
    pre_exam_win_rate: float
    final_total_score: float
    final_math1_score: float
    final_cs408_score: float
    admitted: bool
    events_triggered: int = 0
    highlights: list[str] = Field(default_factory=list)


class CompactRunLog(BaseModel):
    """Top-level 40-week + Final Exam replay log consumed by WS-5 Studio."""

    schema_version: str = "0.3.0"
    run_id: str
    profile_id: RunProfileId
    profile_name: str
    archetype: Archetype
    seed: int
    initial_math1_route: str
    target_school_id: str
    target_school_name: str
    budget_hours_total: float = 2500.0
    candidate_id: str = "ordinary_fulltime"
    exam_year_difficulty: str = "normal"
    math1_exam_strategy: str = "two_pass_disciplined"
    weeks: list[WeekRunRecord] = Field(default_factory=list)
    final_exam: FinalExamBundle
    summary: RunLogSummary
