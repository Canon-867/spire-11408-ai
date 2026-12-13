"""WS-4: 40-Week 3-Act + Final Exam Simulation Runner (v0.3.0).

Unifies the 40-week simulation onto:
- Calibrated FSRS-5 (`apply_realistic_study_hours`) + `CandidateProfile`
- 24+ Authentic 11408 Kaoyan Random Events (`EventCatalog`)
- Pure exam-solving craft via `Math1ExamSolver` (Two-Pass + Pass-3 Review + 4-Step IRT Rubrics)
  across all 6 staged Mini-Mocks (W8, W16, W22, W28, W34, W38) AND Final 180m Math-I
- Conjugate Bayesian residual calibration + weekly 5000x Monte Carlo (`exam_year_difficulty`)
- Compact <285KB minified `run_log.json` serialization
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from spire_sim.dynamics import (
    BayesianCalibrator,
    CandidateProfile,
    ExamYearDifficulty,
    NodeState,
    advance_one_week_decay,
    apply_realistic_study_hours,
    get_candidate_preset,
    get_school,
    run_monte_carlo,
    to_cutoff_spec,
)
from spire_sim.dynamics.fsrs import update_san_and_fatigue
from spire_sim.exam import (
    AnswerMethod,
    CheckpointOutcome,
    ExamJudge,
    ExamPaper,
    ExamTrace,
    LossAttribution,
    Math1ExamSolver,
    Math1SolvingTrace,
    NodeMasteryInput,
    QuestionAttempt,
    QuestionStatus,
    QuestionType,
    build_cs408_paper,
    build_math1_mini_mock,
    get_behavior_profile,
    get_math1_stem,
)
from spire_sim.knowledge import (
    CurriculumCatalog,
    CurriculumStage,
    KnowledgeBase,
    KnowledgeNode,
    load_knowledge_base,
    load_math1_curricula,
)
from spire_sim.runner.events import (
    EventCatalog,
    RandomEventChoice,
    RandomEventDef,
    choose_event_option,
    classify_event_polarity,
    compute_san_health_risk,
    load_events,
    schedule_run_events,
)
from spire_sim.runner.models import (
    CompactBigRubric,
    CompactMonteCarlo,
    CompactRubricStep,
    CompactRunLog,
    CompactSheetSlot,
    FinalExamBundle,
    HighlightQuestionItem,
    Math1PassSummary,
    MockCalibrationRecord,
    MockExamRecord,
    RouteSwitchRecord,
    RunLogSummary,
    RunProfileId,
    WeekActionRecord,
    WeekEventRecord,
    WeekRunRecord,
)
from spire_sim.schemas import Act, Archetype, Subject

# Scheduled Math-I Mini-Mock weeks across Act I / II / III
MATH1_MOCK_SCHEDULE: Final[dict[int, str]] = {
    8: "act1",
    16: "act1",
    22: "act2",
    28: "act2",
    34: "act3",
    38: "act3",
}

_ARCH_CHOICE_SALTS: Final[dict[Archetype, int]] = {
    Archetype.STEADY: 11,
    Archetype.GAMBLER: 29,
    Archetype.ANXIOUS: 53,
}


@dataclass(frozen=True)
class RunProfileSpec:
    profile_id: RunProfileId
    display_name: str
    archetype: Archetype
    initial_math1_route: str
    math1_exam_strategy: str
    weekly_hours_mult: float
    review_share: float
    review_trigger_r: float
    respect_prereqs: bool
    rest_san_threshold: float
    late_sprint_boost: float
    preferred_drills: dict[Act, str]
    san_load_mult: float = 1.0
    planned_switch_week: int | None = None
    planned_switch_route: str | None = None
    tilt_switch_to_route: str | None = None


RUN_PROFILES: dict[RunProfileId, RunProfileSpec] = {
    RunProfileId.STEADY_RED: RunProfileSpec(
        profile_id=RunProfileId.STEADY_RED,
        display_name="稳健派 · 武忠祥红开",
        archetype=Archetype.STEADY,
        initial_math1_route="math1_red_wuzhongxiang",
        math1_exam_strategy="two_pass_disciplined",
        weekly_hours_mult=1.00,
        review_share=0.38,
        review_trigger_r=0.80,
        respect_prereqs=True,
        rest_san_threshold=62.0,
        late_sprint_boost=2.5,
        san_load_mult=0.96,
        preferred_drills={
            Act.ACT1_FOUNDATION: "drill_660",
            Act.ACT2_REINFORCEMENT: "drill_880",
            Act.ACT3_SPRINT: "drill_past_papers",
        },
    ),
    RunProfileId.BLUE_ZHANGYU: RunProfileSpec(
        profile_id=RunProfileId.BLUE_ZHANGYU,
        display_name="焦虑派 · 张宇30讲蓝开",
        archetype=Archetype.ANXIOUS,
        initial_math1_route="math1_blue_zhangyu",
        math1_exam_strategy="linear_stubborn",
        weekly_hours_mult=1.03,
        review_share=0.33,
        review_trigger_r=0.75,
        respect_prereqs=True,
        rest_san_threshold=50.0,
        late_sprint_boost=4.0,
        san_load_mult=1.10,
        preferred_drills={
            Act.ACT1_FOUNDATION: "drill_1000",
            Act.ACT2_REINFORCEMENT: "drill_880",
            Act.ACT3_SPRINT: "drill_past_papers",
        },
    ),
    RunProfileId.RED_TO_HYBRID: RunProfileSpec(
        profile_id=RunProfileId.RED_TO_HYBRID,
        display_name="实战派 · 武基张强混搭流",
        archetype=Archetype.STEADY,
        initial_math1_route="math1_red_wuzhongxiang",
        math1_exam_strategy="red_tricks_review",
        weekly_hours_mult=1.02,
        review_share=0.37,
        review_trigger_r=0.79,
        respect_prereqs=True,
        rest_san_threshold=60.0,
        late_sprint_boost=3.0,
        san_load_mult=0.98,
        preferred_drills={
            Act.ACT1_FOUNDATION: "drill_660",
            Act.ACT2_REINFORCEMENT: "drill_880",
            Act.ACT3_SPRINT: "drill_past_papers",
        },
        planned_switch_week=17,
        planned_switch_route="math1_hybrid_wu_zhang_reinforce",
    ),
    RunProfileId.GAMBLER_TILT_SWITCH: RunProfileSpec(
        profile_id=RunProfileId.GAMBLER_TILT_SWITCH,
        display_name="赌狗派 · 蓝开破防转红开",
        archetype=Archetype.GAMBLER,
        initial_math1_route="math1_blue_zhangyu",
        math1_exam_strategy="big_first_attack",
        weekly_hours_mult=1.07,
        review_share=0.22,
        review_trigger_r=0.64,
        respect_prereqs=False,
        rest_san_threshold=34.0,
        late_sprint_boost=7.5,
        san_load_mult=1.14,
        preferred_drills={
            Act.ACT1_FOUNDATION: "drill_1000",
            Act.ACT2_REINFORCEMENT: "drill_1000",
            Act.ACT3_SPRINT: "drill_past_papers",
        },
        tilt_switch_to_route="math1_red_wuzhongxiang",
    ),
}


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


def _to_mastery_map(states: dict[str, NodeState]) -> dict[str, NodeMasteryInput]:
    return {
        nid: NodeMasteryInput(
            unlocked=st.unlocked,
            retrievability=st.retrievability,
            depth=st.depth,
            proficiency=st.proficiency,
        )
        for nid, st in states.items()
    }


def _expected_paper_score(
    paper: ExamPaper,
    kb: KnowledgeBase,
    states: dict[str, NodeState],
    exam_year_difficulty: str = "normal",
) -> float:
    """Compute theoretical pre-exam expected score on a specific paper from current FSRS-5 mastery."""
    diff_scale = 0.93 if exam_year_difficulty == "hard" else (1.04 if exam_year_difficulty == "easy" else 1.0)
    total = 0.0
    for q in paper.questions:
        node = kb.get_node(q.node_id)
        m = states[q.node_id].effective_mastery(node)
        floor = 0.14 if q.q_type == QuestionType.MCQ else 0.04
        total += q.max_score * (floor + (0.94 - floor) * m * diff_scale)
    return round(min(paper.total_max_score, max(0.0, total)), 1)


def _compact_node_states(states: dict[str, NodeState]) -> dict[str, list[float]]:
    """Serialize only unlocked nodes as compact 4-element numeric lists [R, D, P, S]."""
    return {
        nid: [
            round(st.retrievability, 2),
            round(st.depth, 2),
            round(st.proficiency, 2),
            round(st.stability_days, 1),
        ]
        for nid, st in states.items()
        if st.unlocked
    }


def _build_pass_summary(solving_trace: Math1SolvingTrace) -> Math1PassSummary:
    """Build compact pass summary + 4-step IRT rubrics for Mini-Mocks without JSON bloat."""
    big_rubrics: list[CompactBigRubric] = []
    for q in solving_trace.questions:
        if q.q_type != QuestionType.BIG:
            continue
        steps = [
            CompactRubricStep(
                step=st.step_index,
                label=st.label,
                awarded=st.awarded_points,
                max_pts=st.max_points,
                passed=st.passed,
                theta=round(st.effective_theta, 3),
                b=round(st.step_difficulty, 2),
                slip_fixed=st.fixed_in_review,
            )
            for st in q.rubric_steps
        ]
        big_rubrics.append(
            CompactBigRubric(
                num=q.num,
                node_id=q.node_id,
                awarded=q.awarded_score,
                max_score=q.max_score,
                method=q.method.value,
                steps=steps,
            )
        )
    return Math1PassSummary(
        strategy_id=solving_trace.strategy_id,
        deferred_count=solving_trace.deferred_count,
        comeback_recovered=solving_trace.comeback_recovered_points,
        review_recovered=solving_trace.review_recovered_points,
        mcq_trick_hits=solving_trace.mcq_trick_hits,
        timeout_blanks=solving_trace.timeout_blank_count,
        big_rubrics=big_rubrics,
    )


def _solving_trace_to_exam_trace(
    solving_trace: Math1SolvingTrace,
    paper: ExamPaper,
    kb: KnowledgeBase,
    mastery_map: dict[str, NodeMasteryInput],
    archetype: Archetype,
    initial_san: float,
    *,
    compact_checkpoints: bool = False,
) -> ExamTrace:
    """Convert `Math1SolvingTrace` into a strict-invariant `ExamTrace` synced to `total_score`."""
    slot_map = {q.num: q for q in paper.questions}
    events_by_q: dict[int, list] = {}
    for ev in solving_trace.pass_events:
        events_by_q.setdefault(ev.q_num, []).append(ev)

    san_sens = 0.75 if archetype == Archetype.STEADY else (1.45 if archetype == Archetype.ANXIOUS else 1.05)
    san_cur = max(0.0, min(100.0, initial_san))
    san_start = round(san_cur, 2)
    dur = paper.duration_minutes

    attempts: list[QuestionAttempt] = []
    loss_breakdown: dict[LossAttribution, float] = {}

    for q in solving_trace.questions:
        slot = slot_map[q.num]
        m = mastery_map.get(q.node_id, NodeMasteryInput())

        # Determine timestamp bounds strictly inside [0, dur]
        q_events = events_by_q.get(q.num, [])
        if q.method == AnswerMethod.TIMEOUT_BLANK:
            t_cap = min(dur, solving_trace.time_used_minutes)
            start_min = round(t_cap, 2)
            end_min = round(t_cap, 2)
            time_spent = 0.0
        elif q_events:
            primary_ev = next(
                (ev for ev in reversed(q_events) if ev.action in ("comeback_solved", "solved", "deferred")),
                q_events[-1],
            )
            s_val = max(0.0, min(dur, primary_ev.start_min))
            e_val = max(s_val, min(dur, primary_ev.end_min))
            start_min = round(s_val, 2)
            end_min = round(e_val, 2)
            time_spent = round(max(0.0, q.total_time_min), 2)
        else:
            start_min = 0.0
            end_min = round(min(dur, max(0.0, q.total_time_min)), 2)
            time_spent = round(max(0.0, q.total_time_min), 2)

        # Status adjudication
        if q.method == AnswerMethod.TIMEOUT_BLANK:
            status = QuestionStatus.TIMEOUT
        elif q.method == AnswerMethod.DEFERRED_UNSOLVED and q.awarded_score <= 1e-6:
            status = QuestionStatus.SKIPPED
        elif q.awarded_score >= q.max_score - 1e-6:
            status = QuestionStatus.SOLVED
        elif q.awarded_score > 1e-6:
            status = (
                QuestionStatus.TRAPPED
                if (q.trap_note and q.awarded_score < q.max_score * 0.35)
                else QuestionStatus.PARTIAL
            )
        else:
            status = QuestionStatus.TRAPPED

        # Loss attribution
        lost = round(max(0.0, q.max_score - q.awarded_score), 4)
        loss_attr: LossAttribution | None = None
        if lost > 1e-6:
            if q.method in (AnswerMethod.TIMEOUT_BLANK, AnswerMethod.DEFERRED_UNSOLVED):
                loss_attr = LossAttribution.TIME_PRESSURE
            elif not m.unlocked:
                loss_attr = LossAttribution.UNLEARNED
            elif q.arithmetic_slip_occurred or m.proficiency <= m.depth + 0.05:
                loss_attr = LossAttribution.LOW_PROFICIENCY
            elif m.retrievability < 0.60:
                loss_attr = LossAttribution.FORGOTTEN
            else:
                loss_attr = LossAttribution.LOW_DEPTH
            loss_breakdown[loss_attr] = round(loss_breakdown.get(loss_attr, 0.0) + lost, 4)

        # SAN update
        is_big = q.q_type == QuestionType.BIG
        if status == QuestionStatus.SOLVED:
            san_cur += 2.2 if (is_big or q.comeback_gain > 0) else 0.35
        elif status == QuestionStatus.PARTIAL:
            san_cur -= 1.2 * san_sens
        elif status == QuestionStatus.SKIPPED:
            san_cur -= 0.8 * san_sens
        elif status == QuestionStatus.TRAPPED:
            san_cur -= (4.2 if is_big else 0.9) * san_sens
        elif status == QuestionStatus.TIMEOUT:
            san_cur -= (6.5 if is_big else 1.8) * san_sens
        san_cur = round(max(0.0, min(100.0, san_cur)), 2)

        # Drama score (1..10)
        drama = 5 if is_big else (3 if q.q_type == QuestionType.FILL else 2)
        if status == QuestionStatus.TIMEOUT:
            drama += 4
        elif q.comeback_gain > 0 or q.review_fixed_gain > 0:
            drama += 3
        elif status == QuestionStatus.TRAPPED:
            drama += 3 if is_big else 2
        elif status == QuestionStatus.SOLVED and q.q_type == QuestionType.MCQ and time_spent <= slot.ideal_minutes * 1.15:
            drama = 1
        drama = max(1, min(10, drama))

        # Checkpoints (concise single entry on notable questions to stay comfortably <285KB)
        checkpoints: list[CheckpointOutcome] = []
        is_notable = (
            is_big
            or status in (QuestionStatus.TRAPPED, QuestionStatus.TIMEOUT, QuestionStatus.PARTIAL)
            or q.comeback_gain > 0
            or q.review_fixed_gain > 0
        )
        if (not compact_checkpoints) or is_notable:
            if q.method == AnswerMethod.TIMEOUT_BLANK:
                checkpoints.append(
                    CheckpointOutcome(
                        phase="execute_solution",
                        passed=False,
                        note="终场超时交白卷",
                        trap_triggered=q.trap_note,
                    )
                )
            elif q.method == AnswerMethod.ELIMINATION_TRICK:
                checkpoints.append(
                    CheckpointOutcome(
                        phase="execute_solution",
                        passed=status == QuestionStatus.SOLVED,
                        note="特值排除命中" if status == QuestionStatus.SOLVED else "排除落入陷阱",
                        trap_triggered=q.trap_note,
                    )
                )
            else:
                exec_note = (
                    f"二轮挽回+{q.comeback_gain:.0f}分"
                    if q.comeback_gain > 0
                    else (
                        f"复查修正+{q.review_fixed_gain:.0f}分"
                        if q.review_fixed_gain > 0
                        else ("完整解出" if status == QuestionStatus.SOLVED else (q.trap_note or "推导受阻"))
                    )
                )
                checkpoints.append(
                    CheckpointOutcome(
                        phase="execute_solution",
                        passed=status == QuestionStatus.SOLVED,
                        note=exec_note,
                        trap_triggered=q.trap_note if status != QuestionStatus.SOLVED else None,
                    )
                )

        seen_kw = list(slot.keywords) if not compact_checkpoints else []
        missed_kw = [] if (compact_checkpoints or status == QuestionStatus.SOLVED) else list(slot.keywords[:1])

        attempts.append(
            QuestionAttempt(
                num=q.num,
                node_id=q.node_id,
                max_score=q.max_score,
                awarded_score=q.awarded_score,
                status=status,
                start_min=start_min,
                end_min=end_min,
                time_spent_min=time_spent,
                drama_score=drama,
                seen_keywords=seen_kw,
                missed_keywords=missed_kw,
                checkpoints=checkpoints,
                loss_attribution=loss_attr,
                trap_note=q.trap_note if status != QuestionStatus.SOLVED else None,
                san_after=san_cur,
                q_type=q.q_type,
            )
        )

    total_max = round(sum(s.max_score for s in paper.questions), 2)
    total_awarded = round(sum(a.awarded_score for a in attempts), 1)
    # Guarantee exact sync with Math1SolvingTrace.total_score
    if abs(total_awarded - solving_trace.total_score) > 1e-6:
        total_awarded = solving_trace.total_score

    return ExamTrace(
        exam_id=solving_trace.exam_id,
        subject=paper.subject,
        archetype=archetype.value,
        seed=solving_trace.seed,
        duration_minutes=dur,
        total_max_score=total_max,
        total_awarded_score=total_awarded,
        san_start=san_start,
        san_end=san_cur,
        time_exhausted_questions=solving_trace.timeout_blank_count,
        loss_breakdown=loss_breakdown,
        attempts=attempts,
    )


def _compact_cs408_trace(trace: ExamTrace) -> ExamTrace:
    """Keep full detail on CS408 Big Questions while compacting routine MCQ boilerplate to stay <285KB."""
    compact_attempts: list[QuestionAttempt] = []
    for att in trace.attempts:
        if att.q_type == QuestionType.BIG:
            compact_attempts.append(
                att.model_copy(update={"seen_keywords": [], "checkpoints": att.checkpoints[-1:]})
            )
        elif att.status == QuestionStatus.SOLVED and att.drama_score <= 3:
            compact_attempts.append(
                att.model_copy(update={"checkpoints": [], "seen_keywords": [], "missed_keywords": []})
            )
        else:
            short_ckpts = att.checkpoints[-1:] if att.checkpoints else []
            compact_attempts.append(
                att.model_copy(update={"checkpoints": short_ckpts, "seen_keywords": []})
            )
    return trace.model_copy(update={"attempts": compact_attempts})


class FortyWeekRunner:
    """End-to-end 40-week 11408 simulation engine on calibrated FSRS-5 + Math1ExamSolver."""

    def __init__(
        self,
        kb: KnowledgeBase | None = None,
        math1_catalog: CurriculumCatalog | None = None,
        events_catalog: EventCatalog | None = None,
    ) -> None:
        self.kb = kb or load_knowledge_base()
        self.math1_catalog = math1_catalog or load_math1_curricula(kb=self.kb)
        self.events_catalog = events_catalog or load_events()
        self.math1_solver = Math1ExamSolver()

    def run(
        self,
        profile_id: RunProfileId | str = RunProfileId.STEADY_RED,
        school_id: str = "zju_cs_11408",
        seed: int = 2026,
        budget_hours_total: float = 2500.0,
        exam_year_difficulty: ExamYearDifficulty | str = "normal",
        candidate_id: str | None = None,
    ) -> CompactRunLog:
        pid = RunProfileId(profile_id)
        spec = RUN_PROFILES[pid]
        cand_id = candidate_id or "ordinary_fulltime"
        candidate: CandidateProfile = get_candidate_preset(cand_id)
        year_diff = ExamYearDifficulty(exam_year_difficulty)

        school = get_school(school_id)
        school_spec = to_cutoff_spec(school)
        calibrator = BayesianCalibrator()

        # Dedicated independent RNG streams so same-seed runs share identical environment & event cadence
        monologue_rng = random.Random(seed + 3571)
        exam_env_rng = random.Random(seed + 9001)
        scheduled_events = schedule_run_events(
            self.events_catalog,
            seed=seed,
            exam_year_difficulty=year_diff,
            candidate_id=cand_id,
        )

        states: dict[str, NodeState] = {
            n.node_id: NodeState(node_id=n.node_id) for n in self.kb.nodes
        }
        topo_nodes = self.kb.topological_nodes()
        active_route_id = spec.initial_math1_route

        san = 86.0
        health = 90.0
        fatigue = 10.0
        hours_cum = 0.0
        weeks: list[WeekRunRecord] = []
        highlights: list[str] = []
        mock_trajectory: list[tuple[int, float, float]] = []
        route_switch_count = 0
        events_triggered_count = 0

        for week in range(1, 41):
            act = _act_for_week(week)
            stage = _stage_for_act(act)
            actions: list[WeekActionRecord] = []
            switch_record: RouteSwitchRecord | None = None
            week_event_rec: WeekEventRecord | None = None
            week_eff_mult = 1.0

            # 1. Advance FSRS forgetting by 7 days
            if week > 1:
                advance_one_week_decay(states, self.kb, days=7.0)

            # 2. Check planned Act II route switch (e.g., Red -> Hybrid 武基张强)
            if (
                spec.planned_switch_week == week
                and spec.planned_switch_route
                and active_route_id != spec.planned_switch_route
            ):
                eff_pen = self.math1_catalog.compute_switch_penalty(
                    active_route_id, spec.planned_switch_route
                )
                switch_record = RouteSwitchRecord(
                    week=week,
                    from_route=active_route_id,
                    to_route=spec.planned_switch_route,
                    efficiency_multiplier=eff_pen,
                    reason="进入 Act II 强化阶段，按计划切换至「武基张强」混搭强化路线，兼顾选填稳态与压轴深度。",
                )
                active_route_id = spec.planned_switch_route
                week_eff_mult *= eff_pen
                route_switch_count += 1
                actions.append(
                    WeekActionRecord(
                        action_type="route_switch",
                        target_id=active_route_id,
                        hours=0.0,
                        note=f"换轨:{active_route_id}({eff_pen:.2f})",
                    )
                )
                highlights.append(f"W{week} 主动换轨：{switch_record.from_route} → {switch_record.to_route}")

            active_route = self.math1_catalog.get_route(active_route_id)
            gp = active_route.gain_profile

            # 2b. Check scheduled `?` Random Event for this week
            chosen_choice: RandomEventChoice | None = None
            scheduled_ev: RandomEventDef | None = scheduled_events.get(week)
            if scheduled_ev is not None:
                choice_rng = random.Random(seed + week * 131 + _ARCH_CHOICE_SALTS[spec.archetype])
                chosen_choice = choose_event_option(scheduled_ev, spec.archetype, choice_rng)
                events_triggered_count += 1
                san = max(18.0, min(100.0, san + chosen_choice.san_delta))
                fatigue = max(0.0, min(100.0, fatigue + chosen_choice.fatigue_delta))
                health = max(20.0, min(100.0, health - chosen_choice.fatigue_delta * 0.45))

                polarity = classify_event_polarity(scheduled_ev)
                rebound_bonus = 0.0
                if polarity in ("negative", "low_yield") and (san < 65.0 or health < 68.0):
                    risk = compute_san_health_risk(san, health)
                    rebound_bonus = risk["rebound_san_recovery"]
                    san = min(100.0, san + rebound_bonus)

                effect_parts: list[str] = []
                if chosen_choice.hours_delta:
                    effect_parts.append(f"工时{chosen_choice.hours_delta:+.1f}h")
                if chosen_choice.san_delta:
                    effect_parts.append(f"SAN{chosen_choice.san_delta:+.1f}")
                if rebound_bonus > 0:
                    effect_parts.append(f"情绪缓冲回复SAN+{rebound_bonus:.1f}")
                if chosen_choice.fatigue_delta:
                    effect_parts.append(f"疲劳{chosen_choice.fatigue_delta:+.1f}")
                if chosen_choice.review_boost > 0:
                    effect_parts.append(f"复盘+{chosen_choice.review_boost:.1f}h")
                if chosen_choice.depth_boost:
                    effect_parts.append(f"深度{chosen_choice.depth_boost:+.3f}")
                if chosen_choice.prof_boost:
                    effect_parts.append(f"熟练{chosen_choice.prof_boost:+.3f}")
                effect_summary = "、".join(effect_parts) if effect_parts else "平稳应对"

                week_event_rec = WeekEventRecord(
                    event_id=scheduled_ev.event_id,
                    title=scheduled_ev.title,
                    act=scheduled_ev.act,
                    period_id=scheduled_ev.period_id,
                    period_label=scheduled_ev.period_label,
                    calendar_month=scheduled_ev.calendar_month,
                    event_tier=scheduled_ev.event_tier,
                    description=scheduled_ev.description,
                    choice_id=chosen_choice.choice_id,
                    choice_label=chosen_choice.label,
                    choice_description=chosen_choice.description,
                    hours_delta=chosen_choice.hours_delta,
                    san_delta=chosen_choice.san_delta,
                    fatigue_delta=chosen_choice.fatigue_delta,
                    review_boost=chosen_choice.review_boost,
                    depth_boost=chosen_choice.depth_boost,
                    prof_boost=chosen_choice.prof_boost,
                    target_subject=chosen_choice.target_subject,
                    effect_summary=effect_summary,
                )
                actions.append(
                    WeekActionRecord(
                        action_type="random_event",
                        target_id=scheduled_ev.event_id,
                        hours=0.0,
                        note=f"{scheduled_ev.title}:{chosen_choice.label}",
                    )
                )
                highlights.append(f"W{week} 事件「{scheduled_ev.title}」：{chosen_choice.label}")

            # 3. Determine weekly hours from CandidateProfile + archetype pacing + event delta
            remaining_budget = max(0.0, budget_hours_total - hours_cum)
            base_cal_hours = candidate.hours_for_week(week) * spec.weekly_hours_mult
            sprint_add = spec.late_sprint_boost if week >= 31 else 0.0
            is_rest = san < spec.rest_san_threshold and week < 38

            if is_rest:
                raw_hours = min(base_cal_hours, 44.0)
                actions.append(
                    WeekActionRecord(
                        action_type="rest_recover",
                        hours=round(min(remaining_budget, raw_hours), 1),
                        note="SAN偏低减负回血",
                    )
                )
            else:
                raw_hours = base_cal_hours + sprint_add

            if chosen_choice is not None:
                raw_hours = max(18.0, raw_hours + chosen_choice.hours_delta)

            week_hours = min(remaining_budget, raw_hours)
            hours_cum += week_hours

            # SAN & fatigue update scaled by CandidateProfile resilience + route drain + archetype load
            effective_load = (
                (week_hours / candidate.stress_resilience)
                * spec.san_load_mult
                * (0.76 + 0.24 * gp.san_drain_mult)
                if not is_rest
                else week_hours
            )
            san, fatigue = update_san_and_fatigue(san, fatigue, effective_load, is_rest)
            if is_rest:
                health = min(100.0, health + 7.5)
            else:
                health_delta = -max(0.0, (effective_load - 46.0) * 0.22) - max(0.0, (fatigue - 55.0) * 0.06) + 1.1
                health = max(22.0, min(100.0, health + health_delta))

            # Apply event review_boost / depth_boost / prof_boost onto unlocked nodes
            if chosen_choice is not None:
                self._apply_event_mastery_effects(
                    chosen_choice, states, candidate, san, active_route, week_eff_mult
                )

            # Reserve 3.5h if this week has a scheduled Math-I Mini-Mock
            mock_stage = MATH1_MOCK_SCHEDULE.get(week)
            mock_hours = 3.5 if mock_stage else 0.0
            study_budget = max(0.0, week_hours - mock_hours)

            review_budget = study_budget * spec.review_share
            drill_budget = study_budget * (0.10 if week >= 10 else 0.0)
            learn_budget = max(0.0, study_budget - review_budget - drill_budget)

            # 4a. Spaced Review across all 4 subjects via calibrated FSRS-5
            due_nodes = [
                n
                for n in self.kb.nodes
                if states[n.node_id].unlocked and states[n.node_id].retrievability < spec.review_trigger_r
            ]
            due_nodes.sort(
                key=lambda n: n.exam_weight * (1.0 - states[n.node_id].retrievability),
                reverse=True,
            )
            reviewed_count = 0
            reviewed_hours = 0.0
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
                    candidate=candidate,
                    san=san,
                    route=active_route if n.subject == Subject.MATH1 else None,
                    is_review=True,
                )
                review_budget -= alloc
                reviewed_count += 1
                reviewed_hours += alloc
            if reviewed_count > 0:
                actions.append(
                    WeekActionRecord(
                        action_type="review_card",
                        target_id=due_nodes[0].node_id,
                        hours=round(reviewed_hours, 1),
                        note=f"复习{reviewed_count}卡",
                    )
                )

            learn_budget += review_budget

            # 4b. Math-I Drill Pack execution (660 / 880 / 1000 / past_papers)
            if drill_budget >= 2.0:
                drill_id = spec.preferred_drills[act]
                drill = self.math1_catalog.get_drill_pack(drill_id)
                unlocked_math = [
                    n for n in self.kb.by_subject(Subject.MATH1) if states[n.node_id].unlocked
                ]
                if unlocked_math:
                    unlocked_math.sort(
                        key=lambda n: n.exam_weight * (1.0 - states[n.node_id].effective_mastery(n)),
                        reverse=True,
                    )
                    drill_spent = 0.0
                    d_mult = 1.0 + 0.30 * (drill.depth_mult - 1.0)
                    p_mult = 1.0 + 0.30 * (drill.proficiency_mult - 1.0)
                    for n in unlocked_math[:3]:
                        if drill_budget <= 0.5:
                            break
                        alloc = min(drill_budget, 2.2)
                        apply_realistic_study_hours(
                            n,
                            states[n.node_id],
                            alloc * week_eff_mult,
                            states,
                            candidate=candidate,
                            san=san,
                            route=active_route,
                            is_review=False,
                            drill_depth_mult=d_mult,
                            drill_prof_mult=p_mult,
                        )
                        drill_budget -= alloc
                        drill_spent += alloc
                    if drill.san_cost > 1.05:
                        san = max(18.0, san - (drill.san_cost - 1.0) * 7.0)
                    actions.append(
                        WeekActionRecord(
                            action_type="drill_pack",
                            target_id=drill.drill_id,
                            hours=round(drill_spent, 1),
                            note=drill.title,
                        )
                    )
            learn_budget += drill_budget

            # 4c. Learn New Cards: Math-I follows active Blue/Red/Hybrid sequence; other subjects follow DAG
            unlocked_ids = {nid for nid, st in states.items() if st.unlocked}
            math_route_items = self.math1_catalog.get_next_nodes(
                active_route_id,
                unlocked_ids,
                stage=stage,
                kb=self.kb,
                require_prereqs=spec.respect_prereqs,
                include_unlocked=False,
            )
            if not math_route_items:
                math_route_items = self.math1_catalog.get_next_nodes(
                    active_route_id,
                    unlocked_ids,
                    stage=None,
                    kb=self.kb,
                    require_prereqs=spec.respect_prereqs,
                    include_unlocked=False,
                )
            math_candidates = [self.kb.get_node(item.node_id) for item in math_route_items]

            other_candidates: list[KnowledgeNode] = [
                n
                for n in topo_nodes
                if n.subject != Subject.MATH1
                and (not states[n.node_id].unlocked)
                and n.unlock_week <= week
                and (
                    (not spec.respect_prereqs)
                    or all(states[p_id].unlocked and states[p_id].retrievability >= 0.40 for p_id in n.prereq_ids)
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

            math_learn_budget = learn_budget * 0.43 if math_candidates else 0.0
            other_learn_budget = learn_budget - math_learn_budget

            for n in math_candidates:
                if math_learn_budget <= 0.5:
                    break
                scaled_need = n.estimated_learn_hours * gp.hours_mult
                alloc = min(math_learn_budget, scaled_need)
                if alloc < scaled_need * 0.35 and len(math_candidates) > 1:
                    continue
                apply_realistic_study_hours(
                    n,
                    states[n.node_id],
                    alloc * week_eff_mult,
                    states,
                    candidate=candidate,
                    san=san,
                    route=active_route,
                    is_review=False,
                )
                math_learn_budget -= alloc
                actions.append(
                    WeekActionRecord(
                        action_type="learn_new",
                        target_id=n.node_id,
                        hours=round(alloc, 1),
                        note=n.title,
                    )
                )

            other_learn_budget += math_learn_budget
            for n in other_candidates:
                if other_learn_budget <= 0.5:
                    break
                if pid == RunProfileId.GAMBLER_TILT_SWITCH and n.subject == Subject.CS408 and n.exam_weight <= 3.0:
                    continue
                alloc = min(other_learn_budget, n.estimated_learn_hours)
                if alloc < n.estimated_learn_hours * 0.40 and len(other_candidates) > 1:
                    continue
                apply_realistic_study_hours(
                    n,
                    states[n.node_id],
                    alloc * week_eff_mult,
                    states,
                    candidate=candidate,
                    san=san,
                    route=None,
                    is_review=False,
                )
                other_learn_budget -= alloc
                actions.append(
                    WeekActionRecord(
                        action_type="learn_new",
                        target_id=n.node_id,
                        hours=round(alloc, 1),
                        note=n.title,
                    )
                )

            # Leftover budget deepens weakest high-weight unlocked nodes
            leftover = other_learn_budget
            if leftover > 0.5:
                deepen_pool = [n for n in self.kb.nodes if states[n.node_id].unlocked]
                deepen_pool.sort(
                    key=lambda n: (1.35 if n.subject in (Subject.MATH1, Subject.CS408) else 0.75)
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
                        candidate=candidate,
                        san=san,
                        route=active_route if n.subject == Subject.MATH1 else None,
                        is_review=False,
                    )
                    leftover -= alloc

            # 5. Scheduled Math-I Mini-Mock via Math1ExamSolver (IRT + Two-Pass + Pass-3 Review) + Bayesian Calibration!
            mock_record: MockExamRecord | None = None
            if mock_stage:
                paper = build_math1_mini_mock(
                    self.kb, mock_stage, week=week, seed=seed + week * 31
                )
                expected = _expected_paper_score(
                    paper, self.kb, states, exam_year_difficulty=year_diff.value
                )
                san_before = san
                mastery_map_now = _to_mastery_map(states)
                solving_trace = self.math1_solver.solve_exam(
                    paper=paper,
                    kb=self.kb,
                    mastery_map=mastery_map_now,
                    strategy=spec.math1_exam_strategy,
                    exam_year_difficulty=year_diff.value,
                    seed=seed + week * 97,
                )
                trace = _solving_trace_to_exam_trace(
                    solving_trace,
                    paper,
                    self.kb,
                    mastery_map_now,
                    spec.archetype,
                    san_before,
                    compact_checkpoints=True,
                )
                cal_upd = calibrator.update_from_mock(
                    subject=Subject.MATH1,
                    observed_score=solving_trace.total_score,
                    expected_score=expected,
                    exam_max_score=paper.total_max_score,
                    reliability=0.75 if mock_stage == "act1" else (0.90 if mock_stage == "act2" else 1.0),
                    exam_id=paper.exam_id,
                    week=week,
                )
                # Mock exam shock feeds back into weekly SAN (anxious students feel negative shocks harder)
                san_feedback = trace.san_end
                if spec.archetype == Archetype.ANXIOUS and cal_upd.residual < -4.0:
                    san_feedback = max(18.0, san_feedback - 4.0)
                san = max(18.0, min(100.0, 0.72 * san + 0.28 * san_feedback))
                mock_trajectory.append((week, solving_trace.total_score, paper.total_max_score))

                slot_map = {q.num: q for q in paper.questions}
                sheet_slots = [
                    CompactSheetSlot(
                        num=att.num,
                        q_type=slot_map[att.num].q_type.value,
                        node_id=att.node_id,
                        awarded=att.awarded_score,
                        max_score=att.max_score,
                        status=att.status.value,
                        drama=att.drama_score,
                    )
                    for att in trace.attempts
                ]
                # Keep top-2 highest-drama highlight items per mock (all 4-step rubrics live in pass_summary)
                notable_atts = sorted(
                    trace.attempts,
                    key=lambda a: (a.drama_score, 1 if slot_map[a.num].q_type == QuestionType.BIG else 0, a.max_score - a.awarded_score),
                    reverse=True,
                )[:2]
                highlight_items = [
                    HighlightQuestionItem(
                        stem=get_math1_stem(att.node_id, slot_map[att.num].q_type),
                        attempt=att,
                    )
                    for att in notable_atts
                ]
                mock_record = MockExamRecord(
                    exam_id=paper.exam_id,
                    subject=Subject.MATH1,
                    title=paper.title,
                    duration_minutes=paper.duration_minutes,
                    max_score=paper.total_max_score,
                    awarded_score=solving_trace.total_score,
                    expected_score=expected,
                    san_before=round(san_before, 1),
                    san_after=round(trace.san_end, 1),
                    time_remaining_min=round(max(0.0, paper.duration_minutes - solving_trace.time_used_minutes), 1),
                    loss_breakdown={k.value: v for k, v in trace.loss_breakdown.items()},
                    calibration=MockCalibrationRecord(
                        subject=Subject.MATH1,
                        prior_bias=cal_upd.prior_mean,
                        posterior_bias=cal_upd.posterior_mean,
                        residual=cal_upd.residual,
                        posterior_std=cal_upd.posterior_std,
                        summary=cal_upd.summary,
                    ),
                    sheet_slots=sheet_slots,
                    highlights=highlight_items,
                    pass_summary=_build_pass_summary(solving_trace),
                )
                actions.append(
                    WeekActionRecord(
                        action_type="mini_mock",
                        target_id=paper.exam_id,
                        hours=mock_hours,
                        note=f"{paper.title}：{solving_trace.total_score:.0f}/{paper.total_max_score:.0f} 分（预期 {expected:.0f}）",
                    )
                )

                # Dynamic tilt-switch for GAMBLER_TILT_SWITCH if Act I/II mock underperforms or SAN crashes
                if (
                    spec.tilt_switch_to_route
                    and active_route_id != spec.tilt_switch_to_route
                    and week in (16, 22)
                    and (cal_upd.residual < -3.0 or san < 62.0)
                ):
                    eff_pen = self.math1_catalog.compute_switch_penalty(
                        active_route_id, spec.tilt_switch_to_route
                    )
                    switch_record = RouteSwitchRecord(
                        week=week,
                        from_route=active_route_id,
                        to_route=spec.tilt_switch_to_route,
                        efficiency_multiplier=eff_pen,
                        reason=f"W{week} 数学一模考残差 {cal_upd.residual:+.1f} 且 SAN={san:.0f}，蓝开破防紧急切换武忠祥红开保下限！",
                    )
                    active_route_id = spec.tilt_switch_to_route
                    route_switch_count += 1
                    highlights.append(f"W{week} 破防换轨：{switch_record.reason}")

            # 6. Weekly 5000x Monte Carlo with live Bayesian posterior biases & year difficulty!
            mc = run_monte_carlo(
                self.kb,
                states,
                school_spec,
                san=san,
                samples=5000,
                seed=seed + week * 19,
                subject_bias=calibrator.get_subject_biases(),
                exam_year_difficulty=year_diff.value,
            )

            unlocked_list = [st for st in states.values() if st.unlocked]
            mean_r = (
                sum(st.retrievability for st in unlocked_list) / len(unlocked_list)
                if unlocked_list
                else 0.0
            )

            # 7. Zero-token authentic Chinese inner monologue
            monologue = self._compose_monologue(
                week=week,
                active_route=self.math1_catalog.get_route(active_route_id),
                san=san,
                win_rate=mc.win_rate,
                mock_record=mock_record,
                switch_record=switch_record,
                event_record=week_event_rec,
                is_rest=is_rest,
                rng=monologue_rng,
            )

            weeks.append(
                WeekRunRecord(
                    week=week,
                    act=act,
                    active_math1_route=active_route_id,
                    hours_allocated=round(week_hours, 1),
                    hours_cumulative=round(hours_cum, 1),
                    san=round(san, 1),
                    health=round(health, 1),
                    fatigue=round(fatigue, 1),
                    unlocked_count=len(unlocked_list),
                    mean_r_unlocked=round(mean_r, 3),
                    actions=actions,
                    route_switch=switch_record,
                    event=week_event_rec,
                    monologue=monologue,
                    node_states=_compact_node_states(states),
                    mock_exam=mock_record,
                    monte_carlo=CompactMonteCarlo(
                        samples=mc.samples,
                        win_rate=mc.win_rate,
                        p10=mc.p10,
                        p50=mc.p50,
                        p90=mc.p90,
                        subject_means=mc.subject_means,
                        single_pass_rates=mc.single_pass_rates,
                    ),
                )
            )

        # 8. Final 11408 4-Subject Boss Exam!
        mastery_final = _to_mastery_map(states)
        math1_final_paper = build_math1_mini_mock(self.kb, "final", seed=seed + 4101)
        math1_solving_trace = self.math1_solver.solve_exam(
            paper=math1_final_paper,
            kb=self.kb,
            mastery_map=mastery_final,
            strategy=spec.math1_exam_strategy,
            exam_year_difficulty=year_diff.value,
            seed=seed + 4101,
        )
        math1_trace = _solving_trace_to_exam_trace(
            math1_solving_trace,
            math1_final_paper,
            self.kb,
            mastery_final,
            spec.archetype,
            san,
            compact_checkpoints=True,
        )

        cs408_final_paper = build_cs408_paper(self.kb, exam_id="2026_cs408_final")
        cs408_raw_trace = ExamJudge().run_exam(
            paper=cs408_final_paper,
            kb=self.kb,
            mastery_map=mastery_final,
            profile=get_behavior_profile(spec.archetype),
            initial_san=san,
            seed=seed + 4102,
        )
        cs408_trace = _compact_cs408_trace(cs408_raw_trace)

        # Shared same-seed Politics, English I & cutoff z-scores so same-seed Arena compares apples-to-apples!
        pol_z = exam_env_rng.gauss(0.0, 1.0)
        eng_z = exam_env_rng.gauss(0.0, 1.0)
        cutoff_z = exam_env_rng.gauss(0.0, 1.0)

        final_mc = weeks[-1].monte_carlo
        pol_score = round(
            max(0.0, min(100.0, final_mc.subject_means[Subject.POLITICS] + 3.8 * pol_z)),
            1,
        )
        eng_score = round(
            max(0.0, min(100.0, final_mc.subject_means[Subject.ENG1] + 4.2 * eng_z)),
            1,
        )
        subject_scores = {
            Subject.POLITICS: pol_score,
            Subject.ENG1: eng_score,
            Subject.MATH1: math1_trace.total_awarded_score,
            Subject.CS408: cs408_trace.total_awarded_score,
        }
        total_score = round(sum(subject_scores.values()), 1)

        actual_cutoff = round(school_spec.total_mean + school_spec.total_std * 0.5 * cutoff_z, 1)
        passed_singles = all(
            subject_scores[s] >= line for s, line in school_spec.single_cutoffs.items()
        )
        admitted = passed_singles and (total_score >= actual_cutoff)

        math1_stems = {
            q.num: get_math1_stem(q.node_id, q.q_type) for q in math1_final_paper.questions
        }
        final_bundle = FinalExamBundle(
            subject_scores=subject_scores,
            total_score=total_score,
            single_cutoffs=school_spec.single_cutoffs,
            target_total_cutoff=actual_cutoff,
            passed_single_cutoffs=passed_singles,
            admitted=admitted,
            math1_trace=math1_trace,
            cs408_trace=cs408_trace,
            math1_stems=math1_stems,
            math1_solving_trace=math1_solving_trace,
        )

        if admitted:
            highlights.append(
                f"终局初试总分 {total_score:.1f}（数一 {math1_trace.total_awarded_score:.0f} / 408 {cs408_trace.total_awarded_score:.0f}），强势过线 {school.school_name}（当年线 {actual_cutoff:.1f}）！"
            )
        else:
            reason_str = "单科未过线" if not passed_singles else f"总分差 {actual_cutoff - total_score:.1f} 分"
            highlights.append(
                f"终局初试总分 {total_score:.1f}（数一 {math1_trace.total_awarded_score:.0f} / 408 {cs408_trace.total_awarded_score:.0f}），遗憾止步 {school.school_name}（{reason_str}）。"
            )

        math1_unlocked = sum(
            1 for n in self.kb.by_subject(Subject.MATH1) if states[n.node_id].unlocked
        )
        summary = RunLogSummary(
            total_hours_spent=round(hours_cum, 1),
            cards_unlocked=weeks[-1].unlocked_count,
            math1_cards_unlocked=math1_unlocked,
            final_san=weeks[-1].san,
            route_switches=route_switch_count,
            math1_mock_trajectory=mock_trajectory,
            pre_exam_win_rate=weeks[-1].monte_carlo.win_rate,
            final_total_score=total_score,
            final_math1_score=math1_trace.total_awarded_score,
            final_cs408_score=cs408_trace.total_awarded_score,
            admitted=admitted,
            events_triggered=events_triggered_count,
            highlights=highlights,
        )

        return CompactRunLog(
            schema_version="0.3.0",
            run_id=f"run_{pid.value}_{school_id}_s{seed}",
            profile_id=pid,
            profile_name=spec.display_name,
            archetype=spec.archetype,
            seed=seed,
            initial_math1_route=spec.initial_math1_route,
            target_school_id=school.school_id,
            target_school_name=school.school_name,
            budget_hours_total=budget_hours_total,
            candidate_id=cand_id,
            exam_year_difficulty=year_diff.value,
            math1_exam_strategy=spec.math1_exam_strategy,
            weeks=weeks,
            final_exam=final_bundle,
            summary=summary,
        )

    def _apply_event_mastery_effects(
        self,
        choice: RandomEventChoice,
        states: dict[str, NodeState],
        candidate: CandidateProfile,
        san: float,
        active_route,
        week_eff_mult: float,
    ) -> None:
        """Apply random event review_boost / depth_boost / prof_boost onto unlocked nodes."""
        target_nodes = [
            n
            for n in self.kb.nodes
            if states[n.node_id].unlocked
            and (choice.target_subject is None or n.subject == choice.target_subject)
        ]
        if not target_nodes:
            return

        if choice.review_boost > 0.0:
            rem = choice.review_boost
            review_pool = sorted(
                target_nodes,
                key=lambda n: n.exam_weight * (1.0 - states[n.node_id].retrievability),
                reverse=True,
            )
            for n in review_pool[:3]:
                if rem <= 0.1:
                    break
                alloc = min(rem, max(1.0, choice.review_boost * 0.5))
                apply_realistic_study_hours(
                    n,
                    states[n.node_id],
                    alloc * week_eff_mult,
                    states,
                    candidate=candidate,
                    san=san,
                    route=active_route if n.subject == Subject.MATH1 else None,
                    is_review=True,
                    force_active_ratio=0.86,
                )
                rem -= alloc

        if abs(choice.depth_boost) > 1e-6 or abs(choice.prof_boost) > 1e-6:
            # Apply subtle bounded nudge to top high-weight unlocked nodes of target_subject
            focus_pool = sorted(target_nodes, key=lambda n: n.exam_weight, reverse=True)[:5]
            for n in focus_pool:
                st = states[n.node_id]
                if abs(choice.depth_boost) > 1e-6:
                    st.depth = max(0.05, min(0.96, st.depth + choice.depth_boost))
                if abs(choice.prof_boost) > 1e-6:
                    st.proficiency = max(0.05, min(0.95, st.proficiency + choice.prof_boost))

    @staticmethod
    def _compose_monologue(
        *,
        week: int,
        active_route,
        san: float,
        win_rate: float,
        mock_record: MockExamRecord | None,
        switch_record: RouteSwitchRecord | None,
        event_record: WeekEventRecord | None,
        is_rest: bool,
        rng: random.Random,
    ) -> str:
        if switch_record is not None:
            return switch_record.reason
        if mock_record is not None:
            cal = mock_record.calibration
            delta = cal.residual if cal else 0.0
            if delta <= -8.0:
                return f"W{week} 数学一模考只拿了 {mock_record.awarded_score:.0f}/{mock_record.max_score:.0f}，比预期低了一截，胜率掉到 {win_rate*100:.1f}%，下周必须死磕错因补洞！"
            if delta >= 6.0:
                return f"W{week} 数学一模考超常拿下 {mock_record.awarded_score:.0f}/{mock_record.max_score:.0f}！贝叶斯校准把胜率拉到了 {win_rate*100:.1f}%，稳住节奏！"
            return f"W{week} 数学一模考 {mock_record.awarded_score:.0f}/{mock_record.max_score:.0f} 基本符合预期，继续按 [{active_route.short_name}] 推进。"
        if event_record is not None:
            return f"W{week} 遭遇「{event_record.title}」，选择「{event_record.choice_label}」（{event_record.effect_summary}）。"
        if is_rest:
            return f"W{week} 心态 SAN 掉到 {san:.0f}，这周主动减负缓口气，别在冲刺前先把自己熬崩。"
        phrases = active_route.monologue_style.signature_lines
        pick = phrases[(week + rng.randint(0, len(phrases) - 1)) % len(phrases)]
        return f"W{week} [{active_route.short_name}] {pick}"


def save_run_log(log: CompactRunLog, out_path: Path | str) -> Path:
    """Serialize CompactRunLog to minified UTF-8 JSON for minimal file size."""
    path = Path(out_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(log.model_dump_json(indent=None), encoding="utf-8")
    return path
