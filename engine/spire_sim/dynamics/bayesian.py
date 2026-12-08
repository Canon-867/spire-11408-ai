"""WS-2: Conjugate Normal-Normal Bayesian Mock-Exam Residual Calibrator.

Maintains per-subject posterior beliefs over systematic exam-score bias
(observed minus FSRS-expected score on the canonical 150/100 exam scale),
producing subject_bias vectors directly consumable by run_monte_carlo().
"""

from __future__ import annotations

import math
from typing import Any, Final

from pydantic import BaseModel, Field

from spire_sim.dynamics.monte_carlo import SUBJECT_MAX_SCORES
from spire_sim.schemas import Subject

DEFAULT_PRIOR_STDS: Final[dict[Subject, float]] = {
    Subject.MATH1: 12.0,
    Subject.CS408: 12.0,
    Subject.ENG1: 8.0,
    Subject.POLITICS: 8.0,
}

DEFAULT_OBS_STDS: Final[dict[Subject, float]] = {
    Subject.MATH1: 10.0,
    Subject.CS408: 10.0,
    Subject.ENG1: 7.0,
    Subject.POLITICS: 7.0,
}

DEFAULT_MAX_ABS_BIAS: Final[dict[Subject, float]] = {
    Subject.MATH1: 35.0,
    Subject.CS408: 35.0,
    Subject.ENG1: 25.0,
    Subject.POLITICS: 25.0,
}


class SubjectBelief(BaseModel):
    """Posterior Gaussian belief for a single 11408 subject's score bias."""

    subject: Subject
    mean_bias: float = 0.0
    std: float = Field(gt=0.0)
    initial_std: float = Field(gt=0.0)
    obs_count: int = Field(default=0, ge=0)

    @property
    def prior_std(self) -> float:
        """Current working prior std for the next sequential Bayesian update."""
        return self.std

    @property
    def uncertainty_scale(self) -> float:
        """Relative uncertainty ratio (posterior_std / initial_prior_std) in (0, 1]."""
        return self.std / self.initial_std


class CalibrationUpdate(BaseModel):
    """Audit record of a single mock-exam Bayesian calibration update."""

    subject: Subject
    obs_index: int = Field(ge=1)
    exam_id: str | None = None
    week: int | None = None
    observed_score: float = Field(ge=0.0)
    expected_score: float = Field(ge=0.0)
    exam_max_score: float = Field(gt=0.0)
    full_max_score: float = Field(gt=0.0)
    scale_factor: float = Field(gt=0.0)
    scaled_observed: float
    scaled_expected: float
    residual: float
    reliability: float = Field(gt=0.0)
    prior_mean: float
    prior_std: float = Field(gt=0.0)
    obs_std: float = Field(gt=0.0)
    kalman_gain: float = Field(gt=0.0, lt=1.0)
    posterior_mean_unclamped: float
    posterior_mean: float
    posterior_std: float = Field(gt=0.0)
    clamped: bool = False
    summary: str = ""


class BayesianCalibrator:
    """Conjugate Normal-Normal Bayesian calibrator for 11408 mock exam residuals."""

    def __init__(
        self,
        prior_stds: dict[Subject, float] | None = None,
        obs_stds: dict[Subject, float] | None = None,
        max_abs_bias: dict[Subject, float] | float | None = None,
        min_std: float = 0.5,
    ) -> None:
        if min_std <= 0.0:
            raise ValueError(f"min_std must be positive, got {min_std}")
        self._min_std = float(min_std)

        self._prior_stds: dict[Subject, float] = dict(DEFAULT_PRIOR_STDS)
        if prior_stds is not None:
            for subj, val in prior_stds.items():
                s = Subject(subj)
                if val <= 0.0:
                    raise ValueError(f"prior_std for {s.value} must be positive, got {val}")
                self._prior_stds[s] = float(val)

        self._obs_stds: dict[Subject, float] = dict(DEFAULT_OBS_STDS)
        if obs_stds is not None:
            for subj, val in obs_stds.items():
                s = Subject(subj)
                if val <= 0.0:
                    raise ValueError(f"obs_std for {s.value} must be positive, got {val}")
                self._obs_stds[s] = float(val)

        self._max_abs_bias: dict[Subject, float] = dict(DEFAULT_MAX_ABS_BIAS)
        if isinstance(max_abs_bias, (int, float)):
            if max_abs_bias <= 0.0:
                raise ValueError(f"max_abs_bias must be positive, got {max_abs_bias}")
            for subj in Subject:
                self._max_abs_bias[subj] = float(max_abs_bias)
        elif max_abs_bias is not None:
            for subj, val in max_abs_bias.items():
                s = Subject(subj)
                if val <= 0.0:
                    raise ValueError(f"max_abs_bias for {s.value} must be positive, got {val}")
                self._max_abs_bias[s] = float(val)

        self._beliefs: dict[Subject, SubjectBelief] = {}
        self._history: list[CalibrationUpdate] = []
        self.reset()

    def reset(self) -> None:
        """Reset all subject beliefs to initial zero-bias priors and clear history."""
        self._beliefs = {
            subj: SubjectBelief(
                subject=subj,
                mean_bias=0.0,
                std=self._prior_stds[subj],
                initial_std=self._prior_stds[subj],
                obs_count=0,
            )
            for subj in Subject
        }
        self._history = []

    def update_from_mock(
        self,
        subject: Subject | str,
        observed_score: float,
        expected_score: float,
        exam_max_score: float | None = None,
        reliability: float = 1.0,
        *,
        exam_id: str | None = None,
        week: int | None = None,
    ) -> CalibrationUpdate:
        """Update posterior bias belief for a subject from a mock exam result.

        Automatically rescales mini-mock scores (e.g., 100-pt Act I Math mock)
        proportionally onto the canonical full-exam scale (150 for Math I / CS 408,
        100 for English I / Politics) before applying conjugate Normal-Normal updating.
        """
        subj = Subject(subject)
        full_max = SUBJECT_MAX_SCORES[subj]
        effective_max = full_max if exam_max_score is None else float(exam_max_score)

        if effective_max <= 0.0:
            raise ValueError(f"exam_max_score must be positive, got {effective_max}")
        if reliability <= 0.0:
            raise ValueError(f"reliability must be positive, got {reliability}")
        if observed_score < 0.0 or observed_score > effective_max + 1e-6:
            raise ValueError(
                f"observed_score ({observed_score}) out of [0, {effective_max}] "
                f"for subject '{subj.value}'"
            )
        if expected_score < 0.0 or expected_score > effective_max + 1e-6:
            raise ValueError(
                f"expected_score ({expected_score}) out of [0, {effective_max}] "
                f"for subject '{subj.value}'"
            )

        scale_factor = full_max / effective_max
        scaled_observed = float(observed_score) * scale_factor
        scaled_expected = float(expected_score) * scale_factor
        residual = scaled_observed - scaled_expected

        belief = self._beliefs[subj]
        prior_mean = belief.mean_bias
        prior_std = belief.std
        prior_var = prior_std * prior_std

        base_obs_std = self._obs_stds[subj]
        obs_var = (base_obs_std * base_obs_std) / float(reliability)
        obs_std = math.sqrt(obs_var)

        prior_precision = 1.0 / prior_var
        obs_precision = 1.0 / obs_var
        post_precision = prior_precision + obs_precision

        kalman_gain = obs_precision / post_precision
        post_mean_unclamped = (prior_precision * prior_mean + obs_precision * residual) / post_precision

        bias_limit = self._max_abs_bias[subj]
        post_mean = max(-bias_limit, min(bias_limit, post_mean_unclamped))
        clamped = not math.isclose(post_mean, post_mean_unclamped, abs_tol=1e-12)

        post_std = max(self._min_std, math.sqrt(1.0 / post_precision))
        new_obs_count = belief.obs_count + 1

        self._beliefs[subj] = SubjectBelief(
            subject=subj,
            mean_bias=post_mean,
            std=post_std,
            initial_std=belief.initial_std,
            obs_count=new_obs_count,
        )

        scale_note = (
            f"（{effective_max:.0f}分制折算{full_max:.0f}分制）"
            if not math.isclose(effective_max, full_max, abs_tol=1e-6)
            else f"（{full_max:.0f}分制）"
        )
        clamp_note = f"，触发±{bias_limit:.0f}分限幅" if clamped else ""
        summary = (
            f"{subj.value} 模考残差 {residual:+.1f} 分{scale_note}，"
            f"后验偏差 {prior_mean:+.2f} -> {post_mean:+.2f}，"
            f"不确定性标准差 {prior_std:.2f} -> {post_std:.2f}{clamp_note}"
        )

        record = CalibrationUpdate(
            subject=subj,
            obs_index=new_obs_count,
            exam_id=exam_id,
            week=week,
            observed_score=float(observed_score),
            expected_score=float(expected_score),
            exam_max_score=effective_max,
            full_max_score=full_max,
            scale_factor=scale_factor,
            scaled_observed=scaled_observed,
            scaled_expected=scaled_expected,
            residual=residual,
            reliability=float(reliability),
            prior_mean=prior_mean,
            prior_std=prior_std,
            obs_std=obs_std,
            kalman_gain=kalman_gain,
            posterior_mean_unclamped=post_mean_unclamped,
            posterior_mean=post_mean,
            posterior_std=post_std,
            clamped=clamped,
            summary=summary,
        )
        self._history.append(record)
        return record

    def get_belief(self, subject: Subject | str) -> SubjectBelief:
        """Return the current posterior belief for a subject."""
        return self._beliefs[Subject(subject)]

    def get_all_beliefs(self) -> dict[Subject, SubjectBelief]:
        """Return a copy of all four subject posterior beliefs."""
        return dict(self._beliefs)

    def get_subject_biases(self) -> dict[Subject, float]:
        """Return per-subject posterior mean bias dict for run_monte_carlo(subject_bias=...)."""
        return {subj: self._beliefs[subj].mean_bias for subj in Subject}

    def get_uncertainty_scale(self) -> dict[Subject, float]:
        """Return per-subject relative uncertainty scaling factor (posterior_std / initial_std)."""
        return {subj: self._beliefs[subj].uncertainty_scale for subj in Subject}

    @property
    def history(self) -> list[CalibrationUpdate]:
        """Audit trail of all calibration updates performed so far."""
        return list(self._history)

    def to_dict(self) -> dict[str, Any]:
        """Serialize current calibrator beliefs and audit history for run_log.json."""
        return {
            "beliefs": {
                subj.value: self._beliefs[subj].model_dump(mode="json")
                for subj in Subject
            },
            "subject_biases": {
                subj.value: round(self._beliefs[subj].mean_bias, 4)
                for subj in Subject
            },
            "uncertainty_scale": {
                subj.value: round(self._beliefs[subj].uncertainty_scale, 4)
                for subj in Subject
            },
            "history": [entry.model_dump(mode="json") for entry in self._history],
        }
