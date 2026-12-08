"""WS-4: Compact, token-free RunLog schemas optimized for <300KB JSON playback in WS-5 Studio."""

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, Field

from spire_sim.exam.models import ExamTrace, QuestionAttempt
from spire_sim.schemas import Act, Archetype, Subject


class RunProfileId(StrEnum):
    STEADY_RED = "steady_red"                  # 稳健派 · 武忠祥红开
    BLUE_ZHANGYU = "blue_zhangyu"              # 激进派 · 张宇30讲蓝开
    RED_TO_HYBRID = "red_to_hybrid"            # 实战派 · 武基张强（W17 主动切强化混搭）
    GAMBLER_TILT_SWITCH = "gambler_tilt_switch"  # 赌狗派 · 蓝开跳前置（W16 破防自动转红开）


class WeekActionRecord(BaseModel):
    action_type: str  # learn_new | review_card | drill_pack | rest_recover | route_switch | mini_mock
    target_id: str | None = None
    hours: float = Field(default=0.0, ge=0.0)
    note: str = ""


class RouteSwitchRecord(BaseModel):
    week: int = Field(ge=1, le=40)
    from_route: str
    to_route: str
    efficiency_multiplier: float = Field(gt=0.0, le=1.0)
    reason: str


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
    (omitting locked nodes and static text to keep 40-week JSON < 250 KB).
    """

    week: int = Field(ge=1, le=40)
    act: Act
    active_math1_route: str
    hours_allocated: float
    hours_cumulative: float
    san: float
    fatigue: float
    unlocked_count: int
    mean_r_unlocked: float
    actions: list[WeekActionRecord] = Field(default_factory=list)
    route_switch: RouteSwitchRecord | None = None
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
    highlights: list[str] = Field(default_factory=list)


class CompactRunLog(BaseModel):
    """Top-level 40-week + Final Exam replay log consumed by WS-5 Studio."""

    schema_version: str = "0.2.0"
    run_id: str
    profile_id: RunProfileId
    profile_name: str
    archetype: Archetype
    seed: int
    initial_math1_route: str
    target_school_id: str
    target_school_name: str
    budget_hours_total: float = 2500.0
    weeks: list[WeekRunRecord] = Field(default_factory=list)
    final_exam: FinalExamBundle
    summary: RunLogSummary
