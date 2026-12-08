"""Core Pydantic v2 data contracts shared across WS-1 ~ WS-5.

Canonical specification: docs/DATA_SCHEMA.md (schema_version: 0.1.0).
"""

from __future__ import annotations

from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field, model_validator


class Subject(StrEnum):
    MATH1 = "math1"
    CS408 = "cs408"
    ENG1 = "eng1"
    POLITICS = "politics"


class SubDomain(StrEnum):
    CALCULUS = "calculus"
    LINEAR_ALGEBRA = "linear_algebra"
    PROBABILITY = "probability"
    DS = "ds"
    CO = "co"
    OS = "os"
    CN = "cn"
    ENG_READING = "eng_reading"
    ENG_WRITING = "eng_writing"
    POL_THEORY = "pol_theory"
    POL_SPRINT = "pol_sprint"


class Archetype(StrEnum):
    STEADY = "steady"
    GAMBLER = "gambler"
    ANXIOUS = "anxious"


class Act(StrEnum):
    ACT1_FOUNDATION = "act1_foundation"
    ACT2_REINFORCEMENT = "act2_reinforcement"
    ACT3_SPRINT = "act3_sprint"
    FINAL_EXAM = "final_exam"


class CorruptionLevel(StrEnum):
    CLEAR = "clear"
    FOGGY = "foggy"
    CORRUPTED = "corrupted"
    BLANK = "blank"


class CheatFlag(StrEnum):
    UNRECALLED_FORMULA = "UNRECALLED_FORMULA"
    MEMORY_OVERRIDE_CHEAT = "MEMORY_OVERRIDE_CHEAT"
    SUBSTITUTION_MISMATCH = "SUBSTITUTION_MISMATCH"
    SANDBOX_TIMEOUT = "SANDBOX_TIMEOUT"
    INVALID_EXPRESSION = "INVALID_EXPRESSION"


class StudyActionType(StrEnum):
    LEARN_NEW = "learn_new"
    REVIEW_CARD = "review_card"
    DRILL_PROBLEMS = "drill_problems"
    MINI_MOCK = "mini_mock"
    REST_RECOVER = "rest_recover"
    CRAM_GUESS = "cram_guess"


# --- WS-1: Knowledge Card Pool ---


class CanonicalFormula(BaseModel):
    sympy_expr: str
    latex: str = ""
    variables: dict[str, str] = Field(default_factory=dict)
    boundary_conditions: list[str] = Field(default_factory=list)


class CorruptionVariant(BaseModel):
    level: CorruptionLevel
    sympy_expr: str
    trap_name: str = ""
    note: str = ""


class QuestionTemplate(BaseModel):
    template_id: str
    prompt_template: str
    param_space: dict[str, list[Any]] = Field(default_factory=dict)
    score_points: float = Field(gt=0.0)
    tolerance: float = Field(default=1e-3, ge=0.0)


class KnowledgeCard(BaseModel):
    card_id: str = Field(pattern=r"^[a-z0-9_]+\.[a-z0-9_]+\.[a-z0-9_]+$")
    title: str
    subject: Subject
    sub_domain: SubDomain
    exam_weight: float = Field(gt=0.0)
    difficulty_base: float = Field(ge=1.0, le=10.0)
    estimated_learn_hours: float = Field(gt=0.0)
    prereq_ids: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    canonical_formula: CanonicalFormula | None = None
    corruption_variants: list[CorruptionVariant] = Field(default_factory=list)
    question_templates: list[QuestionTemplate] = Field(default_factory=list)


# --- WS-2: FSRS Dynamics & Monte Carlo ---


class CardMemoryState(BaseModel):
    card_id: str
    unlocked: bool = False
    stability_days: float = Field(default=0.0, ge=0.0)
    difficulty: float = Field(default=5.0, ge=1.0, le=10.0)
    retrievability: float = Field(default=0.0, ge=0.0, le=1.0)
    reps: int = Field(default=0, ge=0)
    lapses: int = Field(default=0, ge=0)
    last_review_week: int | None = Field(default=None, ge=1)
    total_hours_spent: float = Field(default=0.0, ge=0.0)

    @model_validator(mode="after")
    def _validate_locked_state(self) -> CardMemoryState:
        if not self.unlocked and self.retrievability > 0.0:
            raise ValueError("Locked card must have retrievability == 0.0")
        return self


class SchoolHistoryEntry(BaseModel):
    year: int = Field(ge=2015, le=2035)
    total_cutoff: float = Field(ge=0.0, le=500.0)
    single_cutoffs: dict[Subject, float]


class SchoolCutoffModel(BaseModel):
    total_mean: float = Field(ge=0.0, le=500.0)
    total_std: float = Field(ge=0.0)
    single_cutoffs: dict[Subject, float]


class SchoolCutoff(BaseModel):
    school_id: str
    school_name: str
    tier: str = "985"
    history: list[SchoolHistoryEntry] = Field(default_factory=list)
    cutoff_model: SchoolCutoffModel


class ScorePercentiles(BaseModel):
    p10: float
    p50: float
    p90: float


class MonteCarloSnapshot(BaseModel):
    week: int = Field(ge=0, le=41)
    samples: int = Field(default=5000, ge=1)
    school_id: str
    win_rate: float = Field(ge=0.0, le=1.0)
    single_pass_rates: dict[Subject, float]
    total_score_percentiles: ScorePercentiles
    subject_means: dict[Subject, float]


# --- WS-3: Exam, Recall Memory & Anti-Cheat Verifier ---


class RecallMemoryRequest(BaseModel):
    card_id: str
    exam_id: str
    question_id: str


class RecallMemoryResponse(BaseModel):
    recall_token_id: str
    card_id: str
    retrievability_at_exam: float = Field(ge=0.0, le=1.0)
    corruption_level: CorruptionLevel
    returned_formula: str | None = None
    returned_notes: str = ""
    missing_tokens: list[str] = Field(default_factory=list)
    seed: int = 0


class ExamQuestion(BaseModel):
    question_id: str
    card_id: str
    subject: Subject
    prompt: str
    params: dict[str, Any] = Field(default_factory=dict)
    score_points: float = Field(gt=0.0)
    expected_answer: float | str


class ExamSubmission(BaseModel):
    question_id: str
    card_id: str
    recall_token_ids: list[str] = Field(default_factory=list)
    used_formula_expr: str | None = None
    substitutions: dict[str, Any] = Field(default_factory=dict)
    derivation_text: str = ""
    final_answer: float | str | None = None


class VerifierResult(BaseModel):
    question_id: str
    card_id: str
    max_score: float = Field(gt=0.0)
    awarded_score: float = Field(ge=0.0)
    is_correct: bool
    cheat_detected: bool = False
    cheat_flags: list[CheatFlag] = Field(default_factory=list)
    expected_answer: float | str
    sandbox_evaluated_answer: float | str | None = None
    formula_matches_recalled: bool = True
    substitution_consistent: bool = True
    audit_reason: str = ""


class ExamRecord(BaseModel):
    exam_id: str
    subject_scores: dict[Subject, float]
    total_score: float = Field(ge=0.0, le=500.0)
    admitted: bool | None = None
    cheat_incidents: int = Field(default=0, ge=0)
    questions: list[ExamQuestion] = Field(default_factory=list)
    recalls: list[RecallMemoryResponse] = Field(default_factory=list)
    submissions: list[ExamSubmission] = Field(default_factory=list)
    verifier_results: list[VerifierResult] = Field(default_factory=list)


# --- WS-4 -> WS-5: 40-Week RunLog ---


class StudyAction(BaseModel):
    action_type: StudyActionType
    card_id: str | None = None
    hours: float = Field(ge=0.0)
    rating: int | None = Field(default=None, ge=1, le=4)
    note: str = ""


class RandomEventRecord(BaseModel):
    event_id: str
    title: str
    description: str
    effects: dict[str, Any] = Field(default_factory=dict)


class WeekLog(BaseModel):
    week: int = Field(ge=1, le=40)
    act: Act
    hours_allocated: float = Field(ge=0.0)
    hours_cumulative: float = Field(ge=0.0)
    san: float = Field(ge=0.0, le=100.0)
    fatigue: float = Field(ge=0.0, le=100.0)
    actions: list[StudyAction] = Field(default_factory=list)
    events: list[RandomEventRecord] = Field(default_factory=list)
    monologue: str = ""
    card_states: list[CardMemoryState] = Field(default_factory=list)
    mock_exam: ExamRecord | None = None
    monte_carlo: MonteCarloSnapshot | None = None


class RunSummary(BaseModel):
    total_hours_spent: float = Field(ge=0.0)
    cards_unlocked: int = Field(ge=0)
    final_win_rate_before_exam: float = Field(ge=0.0, le=1.0)
    admitted: bool
    highlights: list[str] = Field(default_factory=list)


class RunLog(BaseModel):
    schema_version: str = "0.1.0"
    run_id: str
    seed: int
    archetype: Archetype
    target_school: SchoolCutoff
    budget_hours_total: float = Field(default=2500.0, gt=0.0)
    weeks: list[WeekLog] = Field(default_factory=list)
    final_exam: ExamRecord | None = None
    summary: RunSummary | None = None
