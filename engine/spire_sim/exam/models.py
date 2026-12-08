"""Pydantic v2 data models for the WS-3 Exam Judge and standardized ExamTrace stream.

Phase 1 uses a deterministic/reproducible Exam Judge that produces a frontend-ready
``ExamTrace`` event stream. Phase 2 can swap in an LLM examinee with ``recall_memory``
corruption and a SymPy/sandbox verifier while preserving this trace contract.
"""

from __future__ import annotations

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from spire_sim.schemas import Subject


class LossAttribution(StrEnum):
    """Primary root cause explaining lost points on a question."""

    UNLEARNED = "unlearned"
    FORGOTTEN = "forgotten"
    LOW_DEPTH = "low_depth"
    LOW_PROFICIENCY = "low_proficiency"
    TIME_PRESSURE = "time_pressure"
    SAN_TILT = "san_tilt"


class QuestionType(StrEnum):
    """Canonical Kaoyan exam question types."""

    MCQ = "mcq"
    FILL = "fill"
    BIG = "big"


class QuestionStatus(StrEnum):
    """Terminal outcome status of a single question attempt."""

    SOLVED = "solved"
    PARTIAL = "partial"
    TRAPPED = "trapped"
    SKIPPED = "skipped"
    TIMEOUT = "timeout"


CheckpointPhase = Literal["scan_keywords", "recall_memory", "execute_solution"]


class ExamQuestionSlot(BaseModel):
    """A single exam paper slot bound to a canonical 11408 knowledge node."""

    num: int = Field(ge=1)
    max_score: float = Field(gt=0.0)
    q_type: QuestionType
    node_id: str = Field(min_length=1)
    ideal_minutes: float = Field(gt=0.0)
    keywords: list[str] = Field(default_factory=list)


class ExamPaper(BaseModel):
    """A structured full-length exam paper composed of canonical question slots."""

    exam_id: str = Field(min_length=1)
    subject: Subject
    title: str = ""
    duration_minutes: float = Field(default=180.0, gt=0.0)
    questions: list[ExamQuestionSlot] = Field(min_length=1)

    @property
    def total_max_score(self) -> float:
        return round(sum(q.max_score for q in self.questions), 4)

    def __len__(self) -> int:
        return len(self.questions)

    @model_validator(mode="after")
    def _validate_unique_question_numbers(self) -> ExamPaper:
        nums = [q.num for q in self.questions]
        if len(set(nums)) != len(nums):
            raise ValueError("ExamPaper contains duplicate question numbers")
        return self


class CheckpointOutcome(BaseModel):
    """Outcome of one cognitive gate during a question attempt."""

    phase: CheckpointPhase
    passed: bool
    note: str = ""
    trap_triggered: str | None = None


class QuestionAttempt(BaseModel):
    """Complete judge adjudication record for a single question slot."""

    num: int = Field(ge=1)
    node_id: str = Field(min_length=1)
    max_score: float = Field(gt=0.0)
    awarded_score: float = Field(ge=0.0)
    status: QuestionStatus
    start_min: float = Field(ge=0.0)
    end_min: float = Field(ge=0.0)
    time_spent_min: float = Field(ge=0.0)
    drama_score: int = Field(ge=1, le=10)
    seen_keywords: list[str] = Field(default_factory=list)
    missed_keywords: list[str] = Field(default_factory=list)
    checkpoints: list[CheckpointOutcome] = Field(default_factory=list)
    loss_attribution: LossAttribution | None = None
    trap_note: str | None = None
    san_after: float = Field(ge=0.0, le=100.0)
    q_type: QuestionType | None = None

    @model_validator(mode="after")
    def _validate_attempt_bounds(self) -> QuestionAttempt:
        if self.awarded_score > self.max_score + 1e-6:
            raise ValueError(
                f"Q{self.num}: awarded_score ({self.awarded_score}) exceeds max_score ({self.max_score})"
            )
        if self.end_min + 1e-6 < self.start_min:
            raise ValueError(
                f"Q{self.num}: end_min ({self.end_min}) cannot precede start_min ({self.start_min})"
            )
        return self


class ExamTrace(BaseModel):
    """Standardized 180-minute exam replay trace consumed by Studio and analytics."""

    exam_id: str = Field(min_length=1)
    subject: Subject
    archetype: str = Field(min_length=1)
    seed: int
    duration_minutes: float = Field(default=180.0, gt=0.0)
    total_max_score: float = Field(gt=0.0)
    total_awarded_score: float = Field(ge=0.0)
    san_start: float = Field(ge=0.0, le=100.0)
    san_end: float = Field(ge=0.0, le=100.0)
    time_exhausted_questions: int = Field(default=0, ge=0)
    loss_breakdown: dict[LossAttribution, float] = Field(default_factory=dict)
    attempts: list[QuestionAttempt] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_trace_invariants(self) -> ExamTrace:
        if self.total_awarded_score > self.total_max_score + 1e-6:
            raise ValueError(
                f"total_awarded_score ({self.total_awarded_score}) exceeds "
                f"total_max_score ({self.total_max_score})"
            )
        for attempt in self.attempts:
            if attempt.end_min > self.duration_minutes + 1e-6:
                raise ValueError(
                    f"Q{attempt.num} end_min ({attempt.end_min}) exceeds "
                    f"duration_minutes ({self.duration_minutes})"
                )
        return self
