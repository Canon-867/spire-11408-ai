"""WS-2: Vectorized 5000x Monte Carlo 985 Admission Win-Rate Engine."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from spire_sim.dynamics.fsrs import NodeState
from spire_sim.knowledge.models import KnowledgeBase, Subject


@dataclass(frozen=True)
class SchoolCutoffSpec:
    school_id: str
    school_name: str
    tier: str
    total_mean: float
    total_std: float
    single_cutoffs: dict[Subject, float]


# Reference 985 schools for M0 PoC #2 (expanded to full library in M1 #6)
REFERENCE_SCHOOLS: dict[str, SchoolCutoffSpec] = {
    "zju_cs_11408": SchoolCutoffSpec(
        school_id="zju_cs_11408",
        school_name="浙江大学（计算机 11408）",
        tier="C9",
        total_mean=372.0,
        total_std=8.5,
        single_cutoffs={
            Subject.POLITICS: 55.0,
            Subject.ENG1: 55.0,
            Subject.MATH1: 85.0,
            Subject.CS408: 85.0,
        },
    ),
    "hust_cs_11408": SchoolCutoffSpec(
        school_id="hust_cs_11408",
        school_name="华中科技大学（计算机 11408）",
        tier="985-中高梯队",
        total_mean=348.0,
        total_std=8.0,
        single_cutoffs={
            Subject.POLITICS: 50.0,
            Subject.ENG1: 50.0,
            Subject.MATH1: 80.0,
            Subject.CS408: 80.0,
        },
    ),
}

SUBJECT_MAX_SCORES: dict[Subject, float] = {
    Subject.POLITICS: 100.0,
    Subject.ENG1: 100.0,
    Subject.MATH1: 150.0,
    Subject.CS408: 150.0,
}

# Realistic floor (educated guessing/baseline) and practical scoring ceiling per subject
# (In real 11408, Politics/English I rarely exceed ~82 even for top scorers, while Math I/408 differentiate up to 135+)
SUBJECT_GUESS_FLOOR: dict[Subject, float] = {
    Subject.POLITICS: 0.28,
    Subject.ENG1: 0.34,
    Subject.MATH1: 0.08,
    Subject.CS408: 0.12,
}

SUBJECT_SCORE_CEILING: dict[Subject, float] = {
    Subject.POLITICS: 0.82,
    Subject.ENG1: 0.84,
    Subject.MATH1: 0.96,
    Subject.CS408: 0.95,
}


@dataclass
class MonteCarloResult:
    school_id: str
    samples: int
    win_rate: float
    single_pass_rates: dict[Subject, float]
    p10: float
    p50: float
    p90: float
    subject_means: dict[Subject, float]


def run_monte_carlo(
    kb: KnowledgeBase,
    states: dict[str, NodeState],
    school: SchoolCutoffSpec,
    san: float = 80.0,
    samples: int = 5000,
    seed: int = 42,
    subject_bias: dict[Subject, float] | None = None,
    exam_year_difficulty: str = "normal",
) -> MonteCarloResult:
    """Run N=5000 vectorized Monte Carlo exam simulations against a target 985 school cutoff.

    Supports `exam_year_difficulty` in {"easy", "normal", "hard"} to model odd/even-year
    Math-I & 408 difficulty swings (hard years heavily reward conceptual `depth`).
    Target latency: < 15ms per 5000-sample evaluation on CPU.
    """
    rng = np.random.default_rng(seed)
    year_diff = str(exam_year_difficulty).lower().strip()

    # Low SAN increases exam-day volatility and induces a slight downward performance drag.
    san_clamped = max(10.0, min(100.0, san))
    san_drag = -0.06 * max(0.0, (60.0 - san_clamped) / 50.0)
    san_vol_mult = 1.0 + 0.55 * max(0.0, (68.0 - san_clamped) / 58.0)

    subject_arrays: dict[Subject, np.ndarray] = {}
    subject_means: dict[Subject, float] = {}
    single_pass_rates: dict[Subject, float] = {}

    # Shared exam-day paper difficulty & personal condition shock per trial
    day_condition = rng.normal(loc=san_drag, scale=0.022 * san_vol_mult, size=samples)

    for subj in (Subject.POLITICS, Subject.ENG1, Subject.MATH1, Subject.CS408):
        nodes = kb.by_subject(subj)
        weights = np.array([n.exam_weight for n in nodes], dtype=np.float64)
        volatilities = np.array([n.volatility for n in nodes], dtype=np.float64)

        # In hard (even) years, Math-I & 408 shift toward conceptual depth & novel variants
        mastery_vals: list[float] = []
        for n in nodes:
            st = states[n.node_id]
            if not st.unlocked:
                mastery_vals.append(0.0)
                continue
            if year_diff == "hard" and subj == Subject.MATH1:
                w_d = min(0.85, n.dimension_weights.depth + 0.24)
                w_p = 1.0 - w_d
                skill = w_d * st.depth + w_p * st.proficiency
                recall_factor = 0.24 * st.depth + 0.76 * st.retrievability
                # Nonlinear penalty when depth is shallow on hard even-year problems
                depth_gate = 0.80 + 0.20 * min(1.0, st.depth / 0.75)
                mastery_vals.append(max(0.0, min(1.0, skill * recall_factor * depth_gate * 0.91)))
            elif year_diff == "easy" and subj == Subject.MATH1:
                w_p = min(0.80, n.dimension_weights.proficiency + 0.14)
                w_d = 1.0 - w_p
                skill = w_d * st.depth + w_p * st.proficiency
                recall_factor = 0.18 * st.depth + 0.82 * st.retrievability
                mastery_vals.append(max(0.0, min(1.0, skill * recall_factor * 1.05)))
            elif year_diff == "hard" and subj == Subject.CS408:
                mastery_vals.append(max(0.0, min(1.0, st.effective_mastery(n) * 0.95)))
            else:
                mastery_vals.append(st.effective_mastery(n))

        masteries = np.array(mastery_vals, dtype=np.float64)
        floor = SUBJECT_GUESS_FLOOR[subj]
        ceiling = SUBJECT_SCORE_CEILING[subj]
        expected_frac = floor + (ceiling - floor) * masteries
        # Node-level mean and variance aggregated analytically into subject score distribution,
        # plus correlated exam-day shock (keeps 5000 samples ultra-fast ~2ms!).
        mean_score = float(np.dot(weights, expected_frac))
        if subject_bias and subj in subject_bias:
            mean_score += subject_bias[subj]

        # Per-node binomial-like + volatility variance (peaks around mastery ~0.5, lower near 0 or 1)
        node_var = (weights ** 2) * (0.04 + 0.22 * volatilities) * (0.20 + expected_frac * (1.0 - expected_frac))
        subj_std = float(np.sqrt(np.sum(node_var))) * san_vol_mult

        max_s = SUBJECT_MAX_SCORES[subj]
        draws = rng.normal(loc=mean_score, scale=max(1.5, subj_std), size=samples)
        draws = draws + day_condition * max_s
        draws = np.clip(draws, 0.0, max_s)

        subject_arrays[subj] = draws
        subject_means[subj] = round(float(np.mean(draws)), 1)
        single_pass_rates[subj] = round(
            float(np.mean(draws >= school.single_cutoffs[subj])), 4
        )

    total_scores = (
        subject_arrays[Subject.POLITICS]
        + subject_arrays[Subject.ENG1]
        + subject_arrays[Subject.MATH1]
        + subject_arrays[Subject.CS408]
    )

    # Sample target school cutoff fluctuation (year-to-year exam difficulty & applicant pool)
    cutoff_draws = rng.normal(loc=school.total_mean, scale=school.total_std, size=samples)

    passed_all_singles = np.ones(samples, dtype=bool)
    for subj, line in school.single_cutoffs.items():
        passed_all_singles &= subject_arrays[subj] >= line

    admitted = passed_all_singles & (total_scores >= cutoff_draws)
    win_rate = round(float(np.mean(admitted)), 4)
    p10, p50, p90 = np.percentile(total_scores, [10, 50, 90])

    return MonteCarloResult(
        school_id=school.school_id,
        samples=samples,
        win_rate=win_rate,
        single_pass_rates=single_pass_rates,
        p10=round(float(p10), 1),
        p50=round(float(p50), 1),
        p90=round(float(p90), 1),
        subject_means=subject_means,
    )
