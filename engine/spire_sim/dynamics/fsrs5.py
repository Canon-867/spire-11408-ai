"""Standard FSRS-5 cognitive memory equations and realistic dual-mode (passive video vs active recall)
mastery dynamics with diminishing high-score plateau and foundation × route interaction.

Reference: FSRS-5 (Free Spaced Repetition Scheduler v5) published default 19-parameter model.
"""

from __future__ import annotations

import math
from typing import Final

from spire_sim.dynamics.candidate import CandidateProfile
from spire_sim.dynamics.fsrs import (
    DECAY_STABILITY_MULT,
    NodeState,
    _prereq_readiness,
    san_efficiency_multiplier,
)
from spire_sim.knowledge.curriculum import CurriculumRoute
from spire_sim.knowledge.models import KnowledgeNode
from spire_sim.schemas import Subject

# Official FSRS-5 default 19 parameters w[0..18]
FSRS5_W: Final[tuple[float, ...]] = (
    0.40255,  # w0: initial stability for Again (G=1)
    1.18385,  # w1: initial stability for Hard (G=2)
    3.173,    # w2: initial stability for Good (G=3)
    15.69105, # w3: initial stability for Easy (G=4)
    7.1949,   # w4: initial difficulty anchor
    0.5345,   # w5: initial difficulty grade slope
    1.4604,   # w6: difficulty update delta
    0.0046,   # w7: difficulty mean reversion weight
    1.54575,  # w8: recall stability exp factor
    0.1192,   # w9: stability saturation exponent
    1.01925,  # w10: retrievability spacing bonus factor
    1.9395,   # w11: lapse stability multiplier
    0.11,     # w12: lapse difficulty exponent
    0.29605,  # w13: lapse prior stability exponent
    2.2698,   # w14: lapse retrievability bonus
    0.2315,   # w15: Hard penalty on recall stability
    2.9898,   # w16: Easy bonus on recall stability
    0.51655,  # w17: same-day review factor
    0.6621,   # w18: same-day review grade shift
)

FSRS5_FACTOR: Final[float] = 19.0 / 81.0
FSRS5_DECAY: Final[float] = -0.5


def fsrs5_retrievability(days_elapsed: float, stability_days: float) -> float:
    """Standard FSRS-5 power-law forgetting curve R(t, S) in [0, 1]."""
    if stability_days <= 0.0:
        return 0.0
    if days_elapsed <= 0.0:
        return 1.0
    r = (1.0 + FSRS5_FACTOR * (days_elapsed / stability_days)) ** FSRS5_DECAY
    return max(0.0, min(1.0, r))


def fsrs5_initial_stability(rating: int, w: tuple[float, ...] = FSRS5_W) -> float:
    """Initial stability S0(G) in days for FSRS-5 rating G in {1=Again, 2=Hard, 3=Good, 4=Easy}."""
    g = max(1, min(4, int(rating)))
    return max(0.1, w[g - 1])


def fsrs5_initial_difficulty(rating: int, w: tuple[float, ...] = FSRS5_W) -> float:
    """Initial difficulty D0(G) clamped to [1.0, 10.0]."""
    g = max(1, min(4, int(rating)))
    d0 = w[4] - math.exp(w[5] * (g - 1)) + 1.0
    return max(1.0, min(10.0, d0))


def fsrs5_next_difficulty(difficulty: float, rating: int, w: tuple[float, ...] = FSRS5_W) -> float:
    """Standard FSRS-5 difficulty update with mean reversion toward D0(4)."""
    g = max(1, min(4, int(rating)))
    d0_easy = fsrs5_initial_difficulty(4, w)
    delta_d = -w[6] * (g - 3)
    # Linear damping near bounds + mean reversion
    next_d = difficulty + delta_d * ((10.0 - difficulty) / 9.0)
    next_d = w[7] * d0_easy + (1.0 - w[7]) * next_d
    return max(1.0, min(10.0, next_d))


def fsrs5_next_stability(
    difficulty: float,
    stability: float,
    retrievability: float,
    rating: int,
    w: tuple[float, ...] = FSRS5_W,
) -> float:
    """Standard FSRS-5 stability transition S'(D, S, R, G) for both recall (G>=2) and lapse (G=1)."""
    g = max(1, min(4, int(rating)))
    s = max(0.1, stability)
    d = max(1.0, min(10.0, difficulty))
    r = max(0.0, min(1.0, retrievability))

    if g == 1:
        # Lapse / relearning stability
        new_s = (
            w[11]
            * (d ** (-w[12]))
            * (((s + 1.0) ** w[13]) - 1.0)
            * math.exp(w[14] * (1.0 - r))
        )
        return max(0.5, min(s, new_s))

    hard_penalty = w[15] if g == 2 else 1.0
    easy_bonus = w[16] if g == 4 else 1.0
    gain = (
        math.exp(w[8])
        * (11.0 - d)
        * (s ** (-w[9]))
        * (math.exp(w[10] * (1.0 - r)) - 1.0)
        * hard_penalty
        * easy_bonus
    )
    new_s = s * (1.0 + max(0.0, gain))
    return max(0.5, min(365.0, new_s))


def compute_node_plateau(
    node: KnowledgeNode,
    candidate: CandidateProfile,
    active_recall_share: float,
    route_depth_mult: float = 1.0,
    route_prof_mult: float = 1.0,
) -> tuple[float, float]:
    """Compute realistic diminishing-return ceilings (depth_cap, proficiency_cap) for a node.

    Calibrated to real 11408 empirical bands:
    - Ordinary fulltime (~2300h, 65% active): Math-I ~112-122, Total ~360-380 (NOT inflated 418+)
    - Passive video trap (75% video): capped sharply lower on exam proficiency (-18 to -30 pts Math-I)
    - Strong foundation + Blue route: pushes depth_cap to ~0.95 for even-year resilience
    """
    foundation = candidate.foundation_for(node.subject)
    diff_drag = max(0.0, (node.difficulty_base - 4.5) / 5.5) * 0.12
    # Healthy active_share (0.65) -> ~0.95 factor; passive trap (0.25) -> ~0.68 factor
    active_prof_factor = min(1.04, 0.50 + 0.68 * active_recall_share)
    active_depth_factor = min(1.02, 0.72 + 0.42 * active_recall_share)

    depth_cap = (
        (0.84 + 0.18 * foundation - diff_drag * 0.80)
        * active_depth_factor
        * (0.86 + 0.14 * min(1.35, route_depth_mult))
    )
    prof_cap = (
        (0.84 + 0.16 * foundation - diff_drag * 0.65)
        * active_prof_factor
        * (0.90 + 0.10 * min(1.30, route_prof_mult))
    )

    return (
        max(0.42, min(0.96, depth_cap)),
        max(0.35, min(0.95, prof_cap)),
    )


def compute_route_foundation_fit(
    route: CurriculumRoute | None,
    candidate: CandidateProfile,
    node: KnowledgeNode,
) -> tuple[float, float, float]:
    """Compute authentic (efficiency_mult, depth_bias, proficiency_bias) for foundation × route fit.

    - Blue (Zhang Yu): steeper conceptual threshold for weak foundations (<0.26), zero friction
      and superior depth ceiling for strong foundations (>=0.50).
    - Red (Wu Zhongxiang): smooth on-ramp for weak/ordinary foundations, strong proficiency gain.
    """
    if route is None or node.subject != Subject.MATH1:
        return 1.0, 1.0, 1.0

    gp = route.gain_profile
    rid = route.route_id.lower()
    f = candidate.math_foundation

    if "blue" in rid or "zhangyu" in rid:
        if f < 0.28:
            # Weak foundation struggles with Blue's steep conceptual jump early on
            fit_eff = 0.76 + 0.75 * max(0.0, f - 0.10)
        elif f >= 0.50:
            # Strong foundation unlocks Blue's full conceptual power smoothly
            fit_eff = 1.08 + 0.18 * (f - 0.50)
        else:
            fit_eff = 0.95 + 0.45 * (f - 0.28)
        return fit_eff, gp.depth_mult, gp.proficiency_mult

    if "red" in rid or "wuzhongxiang" in rid:
        fit_eff = 1.05 if f < 0.45 else 1.00
        return fit_eff, gp.depth_mult, gp.proficiency_mult

    # Hybrid route (武基张强)
    fit_eff = 1.02 if f >= 0.30 else 0.94
    return fit_eff, gp.depth_mult, gp.proficiency_mult


def apply_realistic_study_hours(
    node: KnowledgeNode,
    st: NodeState,
    hours: float,
    states: dict[str, NodeState],
    *,
    candidate: CandidateProfile,
    san: float,
    route: CurriculumRoute | None = None,
    is_review: bool = False,
    drill_depth_mult: float = 1.0,
    drill_prof_mult: float = 1.0,
    force_active_ratio: float | None = None,
) -> None:
    """Apply study/review hours using FSRS-5 transitions, passive-vs-active recall split,
    prerequisite readiness, foundation × route fit, and high-score diminishing plateaus.
    """
    if hours <= 0.0:
        return

    prereq_ready = _prereq_readiness(node, states)
    prereq_mult = 0.62 + 0.38 * prereq_ready
    fit_eff, route_d, route_p = compute_route_foundation_fit(route, candidate, node)

    if force_active_ratio is not None:
        active_share = max(0.05, min(1.0, force_active_ratio))
    elif is_review:
        active_share = max(0.35, min(0.95, 1.0 - 0.65 * candidate.passive_video_ratio))
    else:
        active_share = max(0.10, min(0.95, 1.0 - candidate.passive_video_ratio))
    passive_share = 1.0 - active_share

    eff_base = san_efficiency_multiplier(san) * prereq_mult * fit_eff
    foundation = candidate.foundation_for(node.subject)
    foundation_speed = 0.88 + 0.55 * foundation

    # Active practice strongly drives exam proficiency & retention; passive video yields illusion of depth
    depth_eff_hours = hours * eff_base * foundation_speed * (active_share * 1.15 + passive_share * 0.62)
    prof_eff_hours = hours * eff_base * foundation_speed * (active_share * 1.32 + passive_share * 0.24)
    st.hours_spent += hours

    eng_damp = 1.0
    if node.subject == Subject.ENG1:
        cur_skill = 0.5 * (st.depth + st.proficiency)
        if cur_skill > 0.70:
            eng_damp = max(0.28, 1.0 - 2.0 * (cur_skill - 0.70))

    frac_d = (depth_eff_hours / node.estimated_learn_hours) * eng_damp
    frac_p = (prof_eff_hours / node.estimated_learn_hours) * eng_damp

    depth_cap, prof_cap = compute_node_plateau(
        node,
        candidate,
        active_recall_share=active_share,
        route_depth_mult=route_d * drill_depth_mult,
        route_prof_mult=route_p * drill_prof_mult,
    )
    profile_mult = DECAY_STABILITY_MULT[node.decay_profile]
    retention_quality = 0.58 + 0.75 * active_share

    if not st.unlocked:
        st.unlocked = True
        st.reps = 1
        st.days_since_review = 0.0
        quality_score = min(1.3, 0.5 * (frac_d + frac_p)) * retention_quality
        rating = 4 if quality_score >= 1.05 else (3 if quality_score >= 0.55 else 2)
        base_s = fsrs5_initial_stability(rating) * 4.8 * profile_mult * prereq_mult * retention_quality
        st.stability_days = max(4.0, min(50.0, base_s))
        st.difficulty = max(
            1.0,
            min(10.0, 0.55 * node.difficulty_base + 0.45 * fsrs5_initial_difficulty(rating)),
        )
        st.retrievability = 1.0

        init_d = min(depth_cap, (0.24 * foundation + 0.62 * min(1.15, frac_d)) * route_d * drill_depth_mult)
        init_p = min(prof_cap, (0.20 * foundation + 0.60 * min(1.15, frac_p)) * route_p * drill_prof_mult)
        st.depth = max(0.05, init_d)
        st.proficiency = max(0.05, init_p)
    else:
        prior_r = st.retrievability
        st.reps += 1
        if prior_r < 0.38:
            st.lapses += 1
            rating = 1
        elif active_share >= 0.62 and prior_r >= 0.68 and (frac_p >= 0.14):
            rating = 4
        elif active_share >= 0.42 and (frac_d + frac_p) >= 0.14:
            rating = 3
        else:
            rating = 2

        s_next = fsrs5_next_stability(st.difficulty, st.stability_days, prior_r, rating)
        if rating >= 2:
            s_delta = (s_next - st.stability_days) * profile_mult * retention_quality
            st.stability_days = max(4.0, min(320.0, st.stability_days + s_delta))
        else:
            st.stability_days = max(4.0, s_next * profile_mult)

        st.difficulty = fsrs5_next_difficulty(st.difficulty, rating)
        st.days_since_review = 0.0
        st.retrievability = 1.0

        # Asymptotic approach toward realistic (depth_cap, prof_cap) — never exceeds plateau!
        gain_d = max(0.0, depth_cap - st.depth) * (1.0 - math.exp(-1.75 * frac_d * route_d * drill_depth_mult))
        gain_p = max(0.0, prof_cap - st.proficiency) * (1.0 - math.exp(-1.85 * frac_p * route_p * drill_prof_mult))
        st.depth = min(depth_cap, st.depth + gain_d)
        st.proficiency = min(prof_cap, st.proficiency + gain_p)
