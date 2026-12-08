"""WS-2: FSRS forgetting dynamics, 2D mastery (depth/proficiency), and 2500h/SAN resource model."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from enum import StrEnum

from spire_sim.knowledge.models import DecayProfile, KnowledgeBase, KnowledgeNode, Subject


class StrategyPreset(StrEnum):
    NO_REVIEW_RUSH = "no_review_rush"     # 只开新卡几乎不复习（验证遗忘惩罚）
    STEADY_RED = "steady_red"             # 稳健红开：严守 DAG、均衡间隔复习、重熟练度与心态
    AGGRESSIVE_BLUE = "aggressive_blue"   # 激进蓝开：高强度深挖概念深度、前期略吃力、上限高
    GAMBLER_CRAM = "gambler_cram"         # 赌狗押题：跳低权重前置、透支熬夜冲高频卡与后期突击


@dataclass
class NodeState:
    """Per-node cognitive state tracked across the 40-week simulation."""

    node_id: str
    unlocked: bool = False
    stability_days: float = 0.0
    difficulty: float = 5.0
    retrievability: float = 0.0
    depth: float = 0.0         # Conceptual depth / theorem intuition [0, 1]
    proficiency: float = 0.0   # Problem-solving speed & accuracy [0, 1]
    reps: int = 0
    lapses: int = 0
    days_since_review: float = 0.0
    hours_spent: float = 0.0

    def effective_mastery(self, node: KnowledgeNode) -> float:
        """Combine FSRS retrievability with 2D mastery weighted by the node's exam focus."""
        if not self.unlocked:
            return 0.0
        skill = (
            node.dimension_weights.depth * self.depth
            + node.dimension_weights.proficiency * self.proficiency
        )
        # Retrievability gates recall; conceptual depth retains partial floor even when details fade.
        recall_factor = 0.20 * self.depth + 0.80 * self.retrievability
        return max(0.0, min(1.0, skill * recall_factor))


@dataclass
class AgentConfig:
    """Behavioral parameters for a 40-week study archetype."""

    name: str
    weekly_hours_base: float        # Baseline weekly study hours (40w * 62.5h = 2500h)
    review_share: float             # Fraction of weekly hours allocated to spaced review [0, 1]
    review_trigger_r: float         # Retrievability threshold below which a card needs review
    depth_bias: float               # Multiplier on depth gain (>1 for Blue/ZhangYu style)
    proficiency_bias: float         # Multiplier on proficiency gain (>1 for Red/WuZhongxiang style)
    respect_prereqs: bool           # Whether agent strictly finishes prereqs before unlocking
    rest_san_threshold: float       # SAN below which agent takes a lighter recovery week
    late_sprint_boost: float = 0.0  # Extra hours/week in Act III (W31-W40) at higher fatigue cost
    subject_focus: dict[Subject, float] = field(default_factory=dict)


STRATEGY_CONFIGS: dict[StrategyPreset, AgentConfig] = {
    StrategyPreset.NO_REVIEW_RUSH: AgentConfig(
        name="不复习莽夫（对照基线）",
        weekly_hours_base=62.5,
        review_share=0.0,
        review_trigger_r=0.0,
        depth_bias=1.0,
        proficiency_bias=1.0,
        respect_prereqs=True,
        rest_san_threshold=20.0,
        late_sprint_boost=0.0,
    ),
    StrategyPreset.STEADY_RED: AgentConfig(
        name="稳健派 · 红开王道流",
        weekly_hours_base=62.0,
        review_share=0.38,
        review_trigger_r=0.80,
        depth_bias=0.98,
        proficiency_bias=1.18,
        respect_prereqs=True,
        rest_san_threshold=64.0,
        late_sprint_boost=2.5,
    ),
    StrategyPreset.AGGRESSIVE_BLUE: AgentConfig(
        name="激进派 · 蓝开深挖流",
        weekly_hours_base=64.5,
        review_share=0.34,
        review_trigger_r=0.76,
        depth_bias=1.24,
        proficiency_bias=1.02,
        respect_prereqs=True,
        rest_san_threshold=52.0,
        late_sprint_boost=4.5,
    ),
    StrategyPreset.GAMBLER_CRAM: AgentConfig(
        name="赌狗派 · 跳前置押题流",
        weekly_hours_base=66.5,
        review_share=0.22,
        review_trigger_r=0.64,
        depth_bias=1.16,
        proficiency_bias=0.92,
        respect_prereqs=False,
        rest_san_threshold=34.0,
        late_sprint_boost=8.5,
    ),
}


# FSRS v4.5/v5 power-law forgetting curve constants: R(t, S) = (1 + F * t / S)^C
FSRS_FACTOR = 19.0 / 81.0
FSRS_DECAY = -0.5

# Decay profile multipliers affecting memory stability longevity
DECAY_STABILITY_MULT: dict[DecayProfile, float] = {
    DecayProfile.CONCEPT_SLOW: 1.25,
    DecayProfile.ROTE_FAST: 0.62,
    DecayProfile.SKILL_STEADY: 1.85,
}


def compute_retrievability(days_elapsed: float, stability_days: float) -> float:
    """Compute FSRS retrievability R(t, S) in [0, 1]."""
    if stability_days <= 0.0:
        return 0.0
    if days_elapsed <= 0.0:
        return 1.0
    r = (1.0 + FSRS_FACTOR * (days_elapsed / stability_days)) ** FSRS_DECAY
    return max(0.0, min(1.0, r))


def san_efficiency_multiplier(san: float) -> float:
    """Cognitive absorption efficiency as a function of SAN (0..100)."""
    # Healthy SAN (65..100) gives ~0.95..1.05x; burnout (<40) sharply drops absorption.
    if san >= 65.0:
        return 0.95 + 0.10 * ((san - 65.0) / 35.0)
    if san >= 35.0:
        return 0.68 + 0.27 * ((san - 35.0) / 30.0)
    return max(0.35, 0.35 + 0.33 * (san / 35.0))


def _prereq_readiness(node: KnowledgeNode, states: dict[str, NodeState]) -> float:
    """Return average retrievability of prerequisites in [0, 1] (1.0 if no prereqs)."""
    if not node.prereq_ids:
        return 1.0
    total = 0.0
    for pid in node.prereq_ids:
        st = states[pid]
        total += st.retrievability if st.unlocked else 0.0
    return total / len(node.prereq_ids)


def advance_one_week_decay(
    states: dict[str, NodeState],
    kb: KnowledgeBase,
    days: float = 7.0,
) -> None:
    """Advance forgetting clock by `days` (default 1 week) for all unlocked nodes."""
    for nid, st in states.items():
        if not st.unlocked:
            continue
        st.days_since_review += days
        st.retrievability = compute_retrievability(st.days_since_review, st.stability_days)
        # Proficiency erodes slightly faster than conceptual depth if untouched for weeks.
        node = kb.get_node(nid)
        if st.days_since_review > 14.0:
            prof_erosion = 0.012 if node.decay_profile == DecayProfile.ROTE_FAST else 0.006
            st.proficiency = max(0.15, st.proficiency - prof_erosion)


def apply_study_hours(
    node: KnowledgeNode,
    st: NodeState,
    hours: float,
    states: dict[str, NodeState],
    san: float,
    depth_bias: float = 1.0,
    proficiency_bias: float = 1.0,
    is_review: bool = False,
) -> None:
    """Apply `hours` of learning or spaced review to a single node, updating FSRS & 2D mastery."""
    if hours <= 0.0:
        return

    prereq_ready = _prereq_readiness(node, states)
    # Skipping prerequisites imposes a real learning efficiency & stability penalty without making Gambler unplayable.
    prereq_mult = 0.62 + 0.38 * prereq_ready
    eff = san_efficiency_multiplier(san) * prereq_mult
    effective_hours = hours * eff
    st.hours_spent += hours

    # English high-score diminishing returns (authentic 11408 asymmetry)
    eng_damp = 1.0
    if node.subject == Subject.ENG1:
        cur_skill = 0.5 * (st.depth + st.proficiency)
        if cur_skill > 0.72:
            eng_damp = max(0.30, 1.0 - 2.0 * (cur_skill - 0.72))

    frac = (effective_hours / node.estimated_learn_hours) * eng_damp
    profile_mult = DECAY_STABILITY_MULT[node.decay_profile]

    if not st.unlocked:
        # Unlock card once meaningful initial effort is invested
        st.unlocked = True
        st.reps = 1
        st.difficulty = node.difficulty_base
        st.days_since_review = 0.0
        base_s = (20.0 - 0.85 * node.difficulty_base) * profile_mult * (0.45 + 0.55 * min(1.2, frac))
        st.stability_days = max(5.0, base_s * prereq_mult)
        st.retrievability = 1.0
        st.depth = min(0.95, 0.62 * min(1.15, frac) * depth_bias)
        st.proficiency = min(0.95, 0.60 * min(1.15, frac) * proficiency_bias)
    else:
        prior_r = st.retrievability
        st.reps += 1
        if prior_r < 0.42:
            st.lapses += 1
        spacing_bonus = 1.0 + 1.35 * (1.0 - prior_r) if prior_r >= 0.35 else 0.75
        diff_factor = max(0.45, (11.5 - st.difficulty) / 6.5)
        dose = min(1.30, 0.40 + 1.7 * frac)
        if is_review:
            new_s = st.stability_days * (1.0 + 0.72 * diff_factor * spacing_bonus * dose * profile_mult)
        else:
            new_s = st.stability_days * (1.0 + 0.50 * diff_factor * dose * profile_mult)
        st.stability_days = min(360.0, max(5.0, new_s))
        st.difficulty = max(1.0, min(10.0, st.difficulty - 0.18 * dose + (0.35 if prior_r < 0.42 else 0.0)))
        st.days_since_review = 0.0
        st.retrievability = 1.0

        # Asymptotic approach toward 1.0 for 2D mastery
        gain_d = (1.0 - st.depth) * (1.0 - math.exp(-1.55 * frac * depth_bias))
        gain_p = (1.0 - st.proficiency) * (1.0 - math.exp(-1.65 * frac * proficiency_bias))
        st.depth = min(0.99, st.depth + gain_d)
        st.proficiency = min(0.99, st.proficiency + gain_p)


@dataclass
class WeekTelemetry:
    week: int
    hours_this_week: float
    hours_cumulative: float
    san: float
    fatigue: float
    unlocked_count: int
    mean_r_unlocked: float
    mean_mastery_all: float
    subject_expected_scores: dict[Subject, float]
    win_rate_zju: float
    win_rate_hust: float
    p50_total: float
    p10_total: float
    p90_total: float


@dataclass
class SimulationResult:
    preset: StrategyPreset
    config_name: str
    seed: int
    total_hours: float
    final_san: float
    final_unlocked: int
    final_mean_r: float
    final_win_rate_zju: float
    final_win_rate_hust: float
    final_p10: float
    final_p50: float
    final_p90: float
    final_subject_means: dict[Subject, float]
    weeks: list[WeekTelemetry]


def update_san_and_fatigue(
    san: float,
    fatigue: float,
    hours_this_week: float,
    is_rest_week: bool,
) -> tuple[float, float]:
    """Update SAN (0..100) and fatigue (0..100) based on weekly workload."""
    if is_rest_week:
        fatigue = max(0.0, fatigue - 24.0)
        san = min(98.0, san + 15.0)
        return san, fatigue

    # Sustainable Kaoyan grind ~64h/week (~9.1h/day); pushing 68-76h accumulates fatigue & drains SAN.
    overload = max(0.0, hours_this_week - 64.0)
    fatigue = min(100.0, max(0.0, fatigue * 0.85 + 2.5 + overload * 1.15))
    san_drain = max(0.0, overload * 0.45 + max(0.0, fatigue - 50.0) * 0.10)
    san_recover = 1.4 if hours_this_week <= 64.0 else 0.0
    san = max(18.0, min(100.0, san - san_drain + san_recover))
    return san, fatigue


def simulate_40_weeks(
    kb: KnowledgeBase,
    preset: StrategyPreset,
    seed: int = 42,
    budget_hours_cap: float = 2500.0,
) -> SimulationResult:
    """Run a deterministic 40-week simulation on the 78-node KB with weekly 5000x Monte Carlo."""
    from spire_sim.dynamics.monte_carlo import (
        REFERENCE_SCHOOLS,
        run_monte_carlo,
    )

    cfg = STRATEGY_CONFIGS[preset]
    states: dict[str, NodeState] = {n.node_id: NodeState(node_id=n.node_id) for n in kb.nodes}
    topo_order = kb.topological_nodes()

    san = 88.0
    fatigue = 10.0
    hours_cum = 0.0
    weekly_log: list[WeekTelemetry] = []

    for week in range(1, 41):
        # 1. Advance forgetting by 7 days for all already unlocked nodes
        if week > 1:
            advance_one_week_decay(states, kb, days=7.0)

        # 2. Decide weekly hours budget (capped by 2500h total budget)
        remaining_budget = max(0.0, budget_hours_cap - hours_cum)
        is_rest = san < cfg.rest_san_threshold and week < 38
        if is_rest:
            week_hours = min(remaining_budget, 46.0)
        else:
            sprint = cfg.late_sprint_boost if week >= 31 else 0.0
            week_hours = min(remaining_budget, cfg.weekly_hours_base + sprint)

        hours_cum += week_hours
        san, fatigue = update_san_and_fatigue(san, fatigue, week_hours, is_rest)

        # 3. Split weekly hours into spaced review vs learning/deepening
        review_budget = week_hours * cfg.review_share
        learn_budget = week_hours - review_budget

        # 3a. Spaced Review: prioritize unlocked cards with highest (exam_weight * (1 - R))
        due_nodes = [
            n
            for n in kb.nodes
            if states[n.node_id].unlocked and states[n.node_id].retrievability < cfg.review_trigger_r
        ]
        due_nodes.sort(
            key=lambda n: n.exam_weight * (1.0 - states[n.node_id].retrievability),
            reverse=True,
        )
        for n in due_nodes:
            if review_budget <= 0.25:
                break
            need = max(1.5, min(5.0, n.estimated_learn_hours * 0.18))
            alloc = min(review_budget, need)
            apply_study_hours(
                n,
                states[n.node_id],
                alloc,
                states,
                san=san,
                depth_bias=cfg.depth_bias,
                proficiency_bias=cfg.proficiency_bias,
                is_review=True,
            )
            review_budget -= alloc

        learn_budget += review_budget

        # 3b. Learn New Cards (respecting unlock_week; Gambler skips low-ROI cold nodes)
        available_new = [
            n
            for n in topo_order
            if (not states[n.node_id].unlocked)
            and n.unlock_week <= week
            and (
                (not cfg.respect_prereqs)
                or all(states[pid].unlocked and states[pid].retrievability >= 0.40 for pid in n.prereq_ids)
            )
        ]

        if preset == StrategyPreset.GAMBLER_CRAM:
            # Gambler strategically abandons low-frequency / low-weight Math1 & 408 cold nodes
            available_new = [
                n for n in available_new
                if not (n.subject in (Subject.MATH1, Subject.CS408) and n.exam_weight <= 3.0)
            ]

        # Political theory early pacing: steady/blue/gambler defer politics theory until W18+
        if preset != StrategyPreset.NO_REVIEW_RUSH and week < 18:
            non_pol = [n for n in available_new if n.subject != Subject.POLITICS]
            if non_pol:
                available_new = non_pol

        if preset == StrategyPreset.GAMBLER_CRAM:
            available_new.sort(
                key=lambda n: (n.unlock_week >= 30, n.exam_weight / n.estimated_learn_hours),
                reverse=True,
            )
        elif preset == StrategyPreset.AGGRESSIVE_BLUE:
            available_new.sort(
                key=lambda n: (
                    n.unlock_week >= 30,
                    n.exam_weight * (0.6 + n.dimension_weights.depth) / n.estimated_learn_hours,
                ),
                reverse=True,
            )
        else:
            available_new.sort(
                key=lambda n: (
                    n.unlock_week >= 30,
                    1 if n.subject in (Subject.MATH1, Subject.CS408) else 0,
                    n.exam_weight / n.estimated_learn_hours,
                ),
                reverse=True,
            )

        for n in available_new:
            if learn_budget <= 0.5:
                break
            alloc = min(learn_budget, n.estimated_learn_hours)
            if alloc < n.estimated_learn_hours * 0.40 and len(available_new) > 1:
                continue
            apply_study_hours(
                n,
                states[n.node_id],
                alloc,
                states,
                san=san,
                depth_bias=cfg.depth_bias,
                proficiency_bias=cfg.proficiency_bias,
                is_review=False,
            )
            learn_budget -= alloc

        # 3c. Deepen unlocked cards if learn budget remains (except NO_REVIEW_RUSH which never revisits old cards!)
        if learn_budget > 0.5 and preset != StrategyPreset.NO_REVIEW_RUSH:
            deepen_pool = [n for n in kb.nodes if states[n.node_id].unlocked]
            deepen_pool.sort(
                key=lambda n: (
                    1.35 if n.subject in (Subject.MATH1, Subject.CS408) else 0.75
                )
                * n.exam_weight
                * (1.0 - states[n.node_id].effective_mastery(n)),
                reverse=True,
            )
            for n in deepen_pool:
                if learn_budget <= 0.5:
                    break
                alloc = min(learn_budget, max(2.0, n.estimated_learn_hours * 0.25))
                apply_study_hours(
                    n,
                    states[n.node_id],
                    alloc,
                    states,
                    san=san,
                    depth_bias=cfg.depth_bias,
                    proficiency_bias=cfg.proficiency_bias,
                    is_review=False,
                )
                learn_budget -= alloc

        # 4. Run 5000x Monte Carlo against ZJU (top C9) and HUST (mid-high 985)
        mc_zju = run_monte_carlo(
            kb, states, REFERENCE_SCHOOLS["zju_cs_11408"], san=san, samples=5000, seed=seed + week * 17
        )
        mc_hust = run_monte_carlo(
            kb, states, REFERENCE_SCHOOLS["hust_cs_11408"], san=san, samples=5000, seed=seed + week * 17
        )

        unlocked = [st for st in states.values() if st.unlocked]
        mean_r = sum(st.retrievability for st in unlocked) / len(unlocked) if unlocked else 0.0
        mean_m = sum(states[n.node_id].effective_mastery(n) for n in kb.nodes) / len(kb.nodes)

        weekly_log.append(
            WeekTelemetry(
                week=week,
                hours_this_week=round(week_hours, 1),
                hours_cumulative=round(hours_cum, 1),
                san=round(san, 1),
                fatigue=round(fatigue, 1),
                unlocked_count=len(unlocked),
                mean_r_unlocked=round(mean_r, 3),
                mean_mastery_all=round(mean_m, 3),
                subject_expected_scores=mc_zju.subject_means,
                win_rate_zju=mc_zju.win_rate,
                win_rate_hust=mc_hust.win_rate,
                p50_total=mc_zju.p50,
                p10_total=mc_zju.p10,
                p90_total=mc_zju.p90,
            )
        )

    last = weekly_log[-1]
    return SimulationResult(
        preset=preset,
        config_name=cfg.name,
        seed=seed,
        total_hours=last.hours_cumulative,
        final_san=last.san,
        final_unlocked=last.unlocked_count,
        final_mean_r=last.mean_r_unlocked,
        final_win_rate_zju=last.win_rate_zju,
        final_win_rate_hust=last.win_rate_hust,
        final_p10=last.p10_total,
        final_p50=last.p50_total,
        final_p90=last.p90_total,
        final_subject_means=last.subject_expected_scores,
        weeks=weekly_log,
    )
