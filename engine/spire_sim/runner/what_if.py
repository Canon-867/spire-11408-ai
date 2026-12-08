"""WS-4 + Human Copilot: Realistic FSRS-5 Candidate Simulator & Mid-Year What-If Counterfactual Engine.

Supports BOTH:
1. Calibrated realistic simulation decoupling `CandidateProfile` (human foundation, real calendar,
   passive-vs-active study habits) from `math1_route_id` (Blue / Red / Hybrid) and `exam_year_difficulty`.
2. Human Copilot "What-If" mode: start from any week W (e.g., September W24) with real mock scores
   and current node mastery, apply Bayesian calibration, detect Top-5 urgent FSRS forgetting alerts,
   and compare concrete strategic plans from Week W to Week 40!
"""

from __future__ import annotations

import copy
from dataclasses import dataclass

from pydantic import BaseModel, Field

from spire_sim.dynamics import (
    BayesianCalibrator,
    CandidateProfile,
    ExamYearDifficulty,
    NodeState,
    advance_one_week_decay,
    apply_realistic_study_hours,
    get_school_spec,
    run_monte_carlo,
)
from spire_sim.dynamics.fsrs import update_san_and_fatigue
from spire_sim.knowledge import (
    CurriculumCatalog,
    CurriculumStage,
    KnowledgeBase,
    KnowledgeNode,
    load_knowledge_base,
    load_math1_curricula,
)
from spire_sim.schemas import Act, Subject


class RealisticPlanSpec(BaseModel):
    """A concrete study plan that either an AI agent or a human candidate can follow."""

    plan_id: str
    title: str
    math1_route_id: str = "math1_red_wuzhongxiang"
    review_share: float = Field(default=0.36, ge=0.0, le=0.70)
    review_trigger_r: float = Field(default=0.78, ge=0.0, le=0.95)
    respect_prereqs: bool = True
    # Optional habit override (e.g. "What if I cut passive video from 75% down to 30%?")
    override_passive_video_ratio: float | None = Field(default=None, ge=0.05, le=0.90)
    # Optional strategic trade-off: drop very hard low-ROI Math-I rare nodes and shift hours to 408
    abandon_hard_math_nodes: bool = False
    math1_learn_share: float = Field(default=0.44, ge=0.15, le=0.75)
    planned_switch_week: int | None = None
    planned_switch_route: str | None = None


class UrgentReviewAlert(BaseModel):
    node_id: str
    title: str
    subject: Subject
    exam_weight: float
    retrievability: float
    urgency_score: float


class PlanOutcome(BaseModel):
    plan_id: str
    title: str
    candidate_id: str
    math1_route_final: str
    exam_year_difficulty: ExamYearDifficulty
    school_id: str
    total_hours_spent: float
    final_san: float
    unlocked_count: int
    math1_mean_r: float
    math1_mean_depth: float
    math1_mean_prof: float
    math1_expected_score: float
    cs408_expected_score: float
    eng1_expected_score: float
    politics_expected_score: float
    p10_total: float
    p50_total: float
    p90_total: float
    win_rate: float


class WhatIfReport(BaseModel):
    """Actionable Human Copilot comparison report from week `start_week` to W40."""

    start_week: int
    school_id: str
    exam_year_difficulty: ExamYearDifficulty
    baseline_win_rate_at_start: float
    calibrated_biases: dict[Subject, float]
    urgent_math1_reviews: list[UrgentReviewAlert]
    plan_outcomes: list[PlanOutcome]
    recommended_plan_id: str


@dataclass
class RealisticSimSnapshot:
    week: int
    states: dict[str, NodeState]
    san: float
    fatigue: float
    hours_cumulative: float
    active_math1_route: str


def _act_for_week(week: int) -> Act:
    if week <= 16:
        return Act.ACT1_FOUNDATION
    if week <= 30:
        return Act.ACT2_REINFORCEMENT
    return Act.ACT3_SPRINT


def _stage_for_act(act: Act) -> CurriculumStage:
    if act == Act.ACT1_FOUNDATION:
        return CurriculumStage.FOUNDATION
    if act == Act.ACT2_REINFORCEMENT:
        return CurriculumStage.REINFORCEMENT
    return CurriculumStage.SPRINT


class RealisticSimulator:
    """Calibrated FSRS-5 simulator supporting full 40-week backtesting and mid-year Human What-Ifs."""

    def __init__(
        self,
        kb: KnowledgeBase | None = None,
        math1_catalog: CurriculumCatalog | None = None,
    ) -> None:
        self.kb = kb or load_knowledge_base()
        self.math1_catalog = math1_catalog or load_math1_curricula(kb=self.kb)

    def run_range(
        self,
        candidate: CandidateProfile,
        plan: RealisticPlanSpec,
        *,
        school_id: str = "zju_cs_11408",
        exam_year_difficulty: ExamYearDifficulty | str = ExamYearDifficulty.NORMAL,
        start_week: int = 1,
        end_week: int = 40,
        initial_snapshot: RealisticSimSnapshot | None = None,
        calibrator: BayesianCalibrator | None = None,
        seed: int = 2026,
    ) -> tuple[PlanOutcome, RealisticSimSnapshot]:
        """Simulate from `start_week` through `end_week` using FSRS-5 + CandidateProfile."""
        year_diff = ExamYearDifficulty(exam_year_difficulty)
        eff_candidate = (
            candidate.model_copy(update={"passive_video_ratio": plan.override_passive_video_ratio})
            if plan.override_passive_video_ratio is not None
            else candidate
        )
        school_spec = get_school_spec(school_id)
        topo_nodes = self.kb.topological_nodes()

        if initial_snapshot is not None:
            states = copy.deepcopy(initial_snapshot.states)
            san = initial_snapshot.san
            fatigue = initial_snapshot.fatigue
            hours_cum = initial_snapshot.hours_cumulative
            active_route_id = plan.math1_route_id or initial_snapshot.active_math1_route
        else:
            states = {n.node_id: NodeState(node_id=n.node_id) for n in self.kb.nodes}
            san = 86.0
            fatigue = 10.0
            hours_cum = 0.0
            active_route_id = plan.math1_route_id

        for week in range(start_week, end_week + 1):
            act = _act_for_week(week)
            stage = _stage_for_act(act)
            week_eff_mult = 1.0

            if week > 1:
                advance_one_week_decay(states, self.kb, days=7.0)

            # Optional planned switch (e.g. Red -> Hybrid at W17)
            if (
                plan.planned_switch_week == week
                and plan.planned_switch_route
                and active_route_id != plan.planned_switch_route
            ):
                week_eff_mult *= self.math1_catalog.compute_switch_penalty(
                    active_route_id, plan.planned_switch_route
                )
                active_route_id = plan.planned_switch_route

            route = self.math1_catalog.get_route(active_route_id)
            gp = route.gain_profile

            week_hours = eff_candidate.hours_for_week(week)
            is_rest = san < 54.0 and week < 38
            if is_rest:
                week_hours = min(week_hours, 42.0)

            hours_cum += week_hours
            # Adjust fatigue load by candidate resilience & route difficulty load
            load = (week_hours / eff_candidate.stress_resilience) * (
                0.78 + 0.22 * gp.san_drain_mult
            )
            san, fatigue = update_san_and_fatigue(san, fatigue, load, is_rest)

            review_budget = week_hours * plan.review_share
            learn_budget = week_hours - review_budget

            # 1. Spaced review across unlocked nodes due under FSRS-5
            due_nodes = [
                n
                for n in self.kb.nodes
                if states[n.node_id].unlocked
                and states[n.node_id].retrievability < plan.review_trigger_r
            ]
            due_nodes.sort(
                key=lambda n: n.exam_weight * (1.0 - states[n.node_id].retrievability),
                reverse=True,
            )
            for n in due_nodes:
                if review_budget <= 0.25:
                    break
                need = max(1.2, min(4.5, n.estimated_learn_hours * 0.16))
                alloc = min(review_budget, need)
                apply_realistic_study_hours(
                    n,
                    states[n.node_id],
                    alloc * week_eff_mult,
                    states,
                    candidate=eff_candidate,
                    san=san,
                    route=route,
                    is_review=True,
                )
                review_budget -= alloc

            learn_budget += review_budget

            # 2. Unlock & learn new cards following Math-I route + other subject DAG
            unlocked_ids = {nid for nid, st in states.items() if st.unlocked}
            math_items = self.math1_catalog.get_next_nodes(
                active_route_id,
                unlocked_ids,
                stage=stage,
                kb=self.kb,
                require_prereqs=plan.respect_prereqs,
                include_unlocked=False,
            )
            if not math_items:
                math_items = self.math1_catalog.get_next_nodes(
                    active_route_id,
                    unlocked_ids,
                    stage=None,
                    kb=self.kb,
                    require_prereqs=plan.respect_prereqs,
                    include_unlocked=False,
                )
            math_candidates = [self.kb.get_node(item.node_id) for item in math_items]
            if plan.abandon_hard_math_nodes:
                math_candidates = [
                    n for n in math_candidates if n.difficulty_base < 8.6
                ]

            other_candidates: list[KnowledgeNode] = [
                n
                for n in topo_nodes
                if n.subject != Subject.MATH1
                and (not states[n.node_id].unlocked)
                and n.unlock_week <= week
                and (
                    (not plan.respect_prereqs)
                    or all(
                        states[pid].unlocked and states[pid].retrievability >= 0.40
                        for pid in n.prereq_ids
                    )
                )
            ]
            if week < 18:
                other_candidates = [n for n in other_candidates if n.subject != Subject.POLITICS]
            other_candidates.sort(
                key=lambda n: (
                    n.unlock_week >= 30,
                    1 if n.subject == Subject.CS408 else 0,
                    n.exam_weight / n.estimated_learn_hours,
                ),
                reverse=True,
            )

            math_share = plan.math1_learn_share * (0.78 if plan.abandon_hard_math_nodes else 1.0)
            math_budget = learn_budget * math_share if math_candidates else 0.0
            other_budget = learn_budget - math_budget

            for n in math_candidates:
                if math_budget <= 0.5:
                    break
                scaled_need = n.estimated_learn_hours * gp.hours_mult
                alloc = min(math_budget, scaled_need)
                if alloc < scaled_need * 0.35 and len(math_candidates) > 1:
                    continue
                apply_realistic_study_hours(
                    n,
                    states[n.node_id],
                    alloc * week_eff_mult,
                    states,
                    candidate=eff_candidate,
                    san=san,
                    route=route,
                    is_review=False,
                )
                math_budget -= alloc

            other_budget += math_budget
            for n in other_candidates:
                if other_budget <= 0.5:
                    break
                alloc = min(other_budget, n.estimated_learn_hours)
                if alloc < n.estimated_learn_hours * 0.40 and len(other_candidates) > 1:
                    continue
                apply_realistic_study_hours(
                    n,
                    states[n.node_id],
                    alloc * week_eff_mult,
                    states,
                    candidate=eff_candidate,
                    san=san,
                    route=None,
                    is_review=False,
                )
                other_budget -= alloc

            # 3. Deepen unlocked high-weight cards with leftover hours
            leftover = other_budget
            if leftover > 0.5:
                deepen_pool = [n for n in self.kb.nodes if states[n.node_id].unlocked]
                if plan.abandon_hard_math_nodes:
                    deepen_pool = [
                        n
                        for n in deepen_pool
                        if not (n.subject == Subject.MATH1 and n.difficulty_base >= 8.6)
                    ]
                deepen_pool.sort(
                    key=lambda n: (
                        (1.45 if n.subject == Subject.CS408 else 1.15)
                        if plan.abandon_hard_math_nodes
                        else (1.35 if n.subject in (Subject.MATH1, Subject.CS408) else 0.75)
                    )
                    * n.exam_weight
                    * (1.0 - states[n.node_id].effective_mastery(n)),
                    reverse=True,
                )
                for n in deepen_pool:
                    if leftover <= 0.5:
                        break
                    alloc = min(leftover, max(2.0, n.estimated_learn_hours * 0.25))
                    apply_realistic_study_hours(
                        n,
                        states[n.node_id],
                        alloc * week_eff_mult,
                        states,
                        candidate=eff_candidate,
                        san=san,
                        route=route if n.subject == Subject.MATH1 else None,
                        is_review=False,
                    )
                    leftover -= alloc

        # Final 5000x Monte Carlo evaluation under target school + exam year difficulty + Bayesian bias
        biases = calibrator.get_subject_biases() if calibrator is not None else None
        mc = run_monte_carlo(
            self.kb,
            states,
            school_spec,
            san=san,
            samples=5000,
            seed=seed + end_week * 29,
            subject_bias=biases,
            exam_year_difficulty=year_diff.value,
        )

        math_nodes = self.kb.by_subject(Subject.MATH1)
        math_unlocked = [states[n.node_id] for n in math_nodes if states[n.node_id].unlocked]
        m_r = sum(s.retrievability for s in math_unlocked) / len(math_unlocked) if math_unlocked else 0.0
        m_d = sum(s.depth for s in math_unlocked) / len(math_unlocked) if math_unlocked else 0.0
        m_p = sum(s.proficiency for s in math_unlocked) / len(math_unlocked) if math_unlocked else 0.0

        outcome = PlanOutcome(
            plan_id=plan.plan_id,
            title=plan.title,
            candidate_id=eff_candidate.profile_id,
            math1_route_final=active_route_id,
            exam_year_difficulty=year_diff,
            school_id=school_id,
            total_hours_spent=round(hours_cum, 1),
            final_san=round(san, 1),
            unlocked_count=sum(1 for s in states.values() if s.unlocked),
            math1_mean_r=round(m_r, 3),
            math1_mean_depth=round(m_d, 3),
            math1_mean_prof=round(m_p, 3),
            math1_expected_score=mc.subject_means[Subject.MATH1],
            cs408_expected_score=mc.subject_means[Subject.CS408],
            eng1_expected_score=mc.subject_means[Subject.ENG1],
            politics_expected_score=mc.subject_means[Subject.POLITICS],
            p10_total=mc.p10,
            p50_total=mc.p50,
            p90_total=mc.p90,
            win_rate=mc.win_rate,
        )
        snapshot = RealisticSimSnapshot(
            week=end_week,
            states=states,
            san=san,
            fatigue=fatigue,
            hours_cumulative=hours_cum,
            active_math1_route=active_route_id,
        )
        return outcome, snapshot

    def urgent_reviews(
        self,
        states: dict[str, NodeState],
        *,
        subject: Subject | None = Subject.MATH1,
        top_k: int = 5,
    ) -> list[UrgentReviewAlert]:
        """Return Top-K unlocked nodes with highest forgetting risk weighted by exam score weight."""
        nodes = self.kb.by_subject(subject) if subject is not None else self.kb.nodes
        alerts: list[UrgentReviewAlert] = []
        for n in nodes:
            st = states[n.node_id]
            if not st.unlocked:
                continue
            urgency = round(n.exam_weight * (1.0 - st.retrievability), 3)
            alerts.append(
                UrgentReviewAlert(
                    node_id=n.node_id,
                    title=n.title,
                    subject=n.subject,
                    exam_weight=n.exam_weight,
                    retrievability=round(st.retrievability, 3),
                    urgency_score=urgency,
                )
            )
        alerts.sort(key=lambda a: a.urgency_score, reverse=True)
        return alerts[:top_k]

    def run_what_if(
        self,
        candidate: CandidateProfile,
        current_snapshot: RealisticSimSnapshot,
        plans: list[RealisticPlanSpec],
        *,
        school_id: str = "zju_cs_11408",
        exam_year_difficulty: ExamYearDifficulty | str = ExamYearDifficulty.NORMAL,
        past_mock_observations: list[tuple[Subject, float, float, float]] | None = None,
        seed: int = 2026,
    ) -> WhatIfReport:
        """Human Copilot What-If engine: calibrate from real mock scores, then branch counterfactual plans."""
        year_diff = ExamYearDifficulty(exam_year_difficulty)
        school_spec = get_school_spec(school_id)
        calibrator = BayesianCalibrator()
        if past_mock_observations:
            for idx, (subj, obs, exp, max_s) in enumerate(past_mock_observations, start=1):
                calibrator.update_from_mock(
                    subject=subj,
                    observed_score=obs,
                    expected_score=exp,
                    exam_max_score=max_s,
                    week=current_snapshot.week,
                    exam_id=f"human_mock_{idx}",
                )

        # Baseline win rate right now (before future weeks)
        mc_now = run_monte_carlo(
            self.kb,
            current_snapshot.states,
            school_spec,
            san=current_snapshot.san,
            samples=5000,
            seed=seed,
            subject_bias=calibrator.get_subject_biases(),
            exam_year_difficulty=year_diff.value,
        )

        outcomes: list[PlanOutcome] = []
        for plan in plans:
            # Each counterfactual branches cleanly from the exact same snapshot & calibrator
            out, _ = self.run_range(
                candidate=candidate,
                plan=plan,
                school_id=school_id,
                exam_year_difficulty=year_diff,
                start_week=current_snapshot.week + 1,
                end_week=40,
                initial_snapshot=current_snapshot,
                calibrator=copy.deepcopy(calibrator),
                seed=seed,
            )
            outcomes.append(out)

        outcomes.sort(key=lambda o: (o.win_rate, o.p50_total), reverse=True)
        return WhatIfReport(
            start_week=current_snapshot.week,
            school_id=school_id,
            exam_year_difficulty=year_diff,
            baseline_win_rate_at_start=mc_now.win_rate,
            calibrated_biases=calibrator.get_subject_biases(),
            urgent_math1_reviews=self.urgent_reviews(current_snapshot.states, subject=Subject.MATH1, top_k=5),
            plan_outcomes=outcomes,
            recommended_plan_id=outcomes[0].plan_id,
        )
