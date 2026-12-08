"""WS-4: 40-Week 3-Act + Final Exam Simulation Runner (Math-I Blue/Red/Hybrid + Bayesian + 5000x MC).

Zero-token deterministic engine that runs a full 40-week 11408 simulation (including
6 staged Math-I Mini-Mocks, dynamic Blue/Red/Hybrid route switching, Bayesian mock
calibration, weekly 5000x Monte Carlo win rates, and Final 11408 4-subject exams) in <0.5s,
exporting compact <250KB run_log.json files for WS-5 Studio playback.
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from pathlib import Path

from spire_sim.dynamics import (
    BayesianCalibrator,
    NodeState,
    advance_one_week_decay,
    apply_study_hours,
    get_school,
    run_monte_carlo,
    to_cutoff_spec,
)
from spire_sim.dynamics.fsrs import update_san_and_fatigue
from spire_sim.exam import (
    ExamJudge,
    ExamPaper,
    NodeMasteryInput,
    build_cs408_paper,
    build_math1_mini_mock,
    get_behavior_profile,
    get_math1_stem,
    judge_math1_exam,
)
from spire_sim.knowledge import (
    CurriculumCatalog,
    CurriculumStage,
    KnowledgeBase,
    KnowledgeNode,
    load_knowledge_base,
    load_math1_curricula,
)
from spire_sim.runner.models import (
    CompactMonteCarlo,
    CompactRunLog,
    CompactSheetSlot,
    FinalExamBundle,
    HighlightQuestionItem,
    MockCalibrationRecord,
    MockExamRecord,
    RouteSwitchRecord,
    RunLogSummary,
    RunProfileId,
    WeekActionRecord,
    WeekRunRecord,
)
from spire_sim.schemas import Act, Archetype, Subject

# Scheduled Math-I Mini-Mock weeks across Act I / II / III
MATH1_MOCK_SCHEDULE: dict[int, str] = {
    8: "act1",
    16: "act1",
    22: "act2",
    28: "act2",
    34: "act3",
    38: "act3",
}


@dataclass(frozen=True)
class RunProfileSpec:
    profile_id: RunProfileId
    display_name: str
    archetype: Archetype
    initial_math1_route: str
    weekly_hours_base: float
    review_share: float
    review_trigger_r: float
    respect_prereqs: bool
    rest_san_threshold: float
    late_sprint_boost: float
    preferred_drills: dict[Act, str]
    planned_switch_week: int | None = None
    planned_switch_route: str | None = None
    tilt_switch_to_route: str | None = None


RUN_PROFILES: dict[RunProfileId, RunProfileSpec] = {
    RunProfileId.STEADY_RED: RunProfileSpec(
        profile_id=RunProfileId.STEADY_RED,
        display_name="稳健派 · 武忠祥红开",
        archetype=Archetype.STEADY,
        initial_math1_route="math1_red_wuzhongxiang",
        weekly_hours_base=62.0,
        review_share=0.38,
        review_trigger_r=0.80,
        respect_prereqs=True,
        rest_san_threshold=64.0,
        late_sprint_boost=2.5,
        preferred_drills={
            Act.ACT1_FOUNDATION: "drill_660",
            Act.ACT2_REINFORCEMENT: "drill_880",
            Act.ACT3_SPRINT: "drill_past_papers",
        },
    ),
    RunProfileId.BLUE_ZHANGYU: RunProfileSpec(
        profile_id=RunProfileId.BLUE_ZHANGYU,
        display_name="激进派 · 张宇30讲蓝开",
        archetype=Archetype.ANXIOUS,
        initial_math1_route="math1_blue_zhangyu",
        weekly_hours_base=64.5,
        review_share=0.34,
        review_trigger_r=0.76,
        respect_prereqs=True,
        rest_san_threshold=52.0,
        late_sprint_boost=4.5,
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
        weekly_hours_base=63.0,
        review_share=0.37,
        review_trigger_r=0.79,
        respect_prereqs=True,
        rest_san_threshold=60.0,
        late_sprint_boost=3.5,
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
        weekly_hours_base=66.5,
        review_share=0.24,
        review_trigger_r=0.66,
        respect_prereqs=False,
        rest_san_threshold=36.0,
        late_sprint_boost=7.5,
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
) -> float:
    """Compute theoretical pre-exam expected score on a specific paper from current FSRS + 2D mastery."""
    total = 0.0
    for q in paper.questions:
        node = kb.get_node(q.node_id)
        m = states[q.node_id].effective_mastery(node)
        floor = 0.14 if q.q_type.value == "mcq" else 0.04
        total += q.max_score * (floor + (0.96 - floor) * m)
    return round(total, 1)


def _compact_node_states(states: dict[str, NodeState]) -> dict[str, list[float]]:
    """Serialize only unlocked nodes as compact 4-element numeric lists [R, D, P, S]."""
    return {
        nid: [
            round(st.retrievability, 3),
            round(st.depth, 3),
            round(st.proficiency, 3),
            round(st.stability_days, 1),
        ]
        for nid, st in states.items()
        if st.unlocked
    }


class FortyWeekRunner:
    """End-to-end 40-week 11408 simulation engine with Math-I curriculum overlays and Bayesian calibration."""

    def __init__(
        self,
        kb: KnowledgeBase | None = None,
        math1_catalog: CurriculumCatalog | None = None,
    ) -> None:
        self.kb = kb or load_knowledge_base()
        self.math1_catalog = math1_catalog or load_math1_curricula(kb=self.kb)

    def run(
        self,
        profile_id: RunProfileId | str = RunProfileId.STEADY_RED,
        school_id: str = "zju_cs_11408",
        seed: int = 2026,
        budget_hours_total: float = 2500.0,
    ) -> CompactRunLog:
        pid = RunProfileId(profile_id)
        spec = RUN_PROFILES[pid]
        school = get_school(school_id)
        school_spec = to_cutoff_spec(school)
        calibrator = BayesianCalibrator()
        rng = random.Random(seed)

        states: dict[str, NodeState] = {
            n.node_id: NodeState(node_id=n.node_id) for n in self.kb.nodes
        }
        topo_nodes = self.kb.topological_nodes()
        active_route_id = spec.initial_math1_route

        san = 88.0
        fatigue = 10.0
        hours_cum = 0.0
        weeks: list[WeekRunRecord] = []
        highlights: list[str] = []
        mock_trajectory: list[tuple[int, float, float]] = []
        route_switch_count = 0

        for week in range(1, 41):
            act = _act_for_week(week)
            stage = _stage_for_act(act)
            actions: list[WeekActionRecord] = []
            switch_record: RouteSwitchRecord | None = None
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
                        note=f"切换路线至 {active_route_id}（当周衔接效率 {eff_pen:.2f}）",
                    )
                )
                highlights.append(f"W{week} 主动换轨：{switch_record.from_route} → {switch_record.to_route}")

            active_route = self.math1_catalog.get_route(active_route_id)
            gp = active_route.gain_profile

            # 3. Determine weekly hours & SAN update
            remaining_budget = max(0.0, budget_hours_total - hours_cum)
            is_rest = san < spec.rest_san_threshold and week < 38
            if is_rest:
                week_hours = min(remaining_budget, 46.0)
                actions.append(
                    WeekActionRecord(
                        action_type="rest_recover",
                        hours=round(week_hours, 1),
                        note="SAN 偏低，本周减负调整并轻度复盘回血",
                    )
                )
            else:
                sprint = spec.late_sprint_boost if week >= 31 else 0.0
                week_hours = min(remaining_budget, spec.weekly_hours_base + sprint)

            hours_cum += week_hours
            # Route san_drain_mult subtly scales fatigue load when studying hard Math-I material
            effective_load = week_hours * (0.65 + 0.35 * gp.san_drain_mult) if not is_rest else week_hours
            san, fatigue = update_san_and_fatigue(san, fatigue, effective_load, is_rest)

            # Reserve 3-4h if this week has a scheduled Math-I Mini-Mock
            mock_stage = MATH1_MOCK_SCHEDULE.get(week)
            mock_hours = 3.5 if mock_stage else 0.0
            study_budget = max(0.0, week_hours - mock_hours)

            review_budget = study_budget * spec.review_share
            drill_budget = study_budget * (0.14 if week >= 10 else 0.0)
            learn_budget = max(0.0, study_budget - review_budget - drill_budget)

            # 4a. Spaced Review across all 4 subjects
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
                need = max(1.5, min(5.0, n.estimated_learn_hours * 0.18))
                alloc = min(review_budget, need)
                d_bias = gp.depth_mult if n.subject == Subject.MATH1 else 1.0
                p_bias = gp.proficiency_mult if n.subject == Subject.MATH1 else 1.0
                apply_study_hours(
                    n,
                    states[n.node_id],
                    alloc * week_eff_mult,
                    states,
                    san=san,
                    depth_bias=d_bias,
                    proficiency_bias=p_bias,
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
                        note=f"间隔复习 {reviewed_count} 张到期卡（优先 {due_nodes[0].title}）",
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
                    # Target weakest high-weight unlocked Math-I nodes
                    unlocked_math.sort(
                        key=lambda n: n.exam_weight * (1.0 - states[n.node_id].effective_mastery(n)),
                        reverse=True,
                    )
                    drill_spent = 0.0
                    for n in unlocked_math[:4]:
                        if drill_budget <= 0.5:
                            break
                        alloc = min(drill_budget, 3.0)
                        apply_study_hours(
                            n,
                            states[n.node_id],
                            alloc * week_eff_mult,
                            states,
                            san=san,
                            depth_bias=drill.depth_mult,
                            proficiency_bias=drill.proficiency_mult,
                            is_review=False,
                        )
                        drill_budget -= alloc
                        drill_spent += alloc
                    # Extra SAN cost for tough drill packs like 1000-题
                    if drill.san_cost > 1.05:
                        san = max(18.0, san - (drill.san_cost - 1.0) * 8.0)
                    actions.append(
                        WeekActionRecord(
                            action_type="drill_pack",
                            target_id=drill.drill_id,
                            hours=round(drill_spent, 1),
                            note=f"刷题强化：{drill.title}",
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
                # Pull remaining unlocked Math-I nodes across all stages of the route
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
                    or all(states[pid].unlocked and states[pid].retrievability >= 0.40 for pid in n.prereq_ids)
                )
            ]
            # Defer political theory until Act II (W18+)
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

            # Allocate ~42% of learn budget to Math-I route progression, ~58% to 408/Eng/Pol
            math_learn_budget = learn_budget * 0.45 if math_candidates else 0.0
            other_learn_budget = learn_budget - math_learn_budget

            for n in math_candidates:
                if math_learn_budget <= 0.5:
                    break
                scaled_need = n.estimated_learn_hours * gp.hours_mult
                alloc = min(math_learn_budget, scaled_need)
                if alloc < scaled_need * 0.35 and len(math_candidates) > 1:
                    continue
                apply_study_hours(
                    n,
                    states[n.node_id],
                    alloc * week_eff_mult,
                    states,
                    san=san,
                    depth_bias=gp.depth_mult,
                    proficiency_bias=gp.proficiency_mult,
                    is_review=False,
                )
                math_learn_budget -= alloc
                actions.append(
                    WeekActionRecord(
                        action_type="learn_new",
                        target_id=n.node_id,
                        hours=round(alloc, 1),
                        note=f"[{active_route.short_name}] 开荒：{n.title}",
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
                apply_study_hours(
                    n,
                    states[n.node_id],
                    alloc * week_eff_mult,
                    states,
                    san=san,
                    is_review=False,
                )
                other_learn_budget -= alloc
                actions.append(
                    WeekActionRecord(
                        action_type="learn_new",
                        target_id=n.node_id,
                        hours=round(alloc, 1),
                        note=f"开荒：{n.title}",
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
                    d_bias = gp.depth_mult if n.subject == Subject.MATH1 else 1.0
                    p_bias = gp.proficiency_mult if n.subject == Subject.MATH1 else 1.0
                    apply_study_hours(
                        n,
                        states[n.node_id],
                        alloc * week_eff_mult,
                        states,
                        san=san,
                        depth_bias=d_bias,
                        proficiency_bias=p_bias,
                        is_review=False,
                    )
                    leftover -= alloc

            # 5. Scheduled Math-I Mini-Mock + Bayesian Residual Calibration!
            mock_record: MockExamRecord | None = None
            if mock_stage:
                paper = build_math1_mini_mock(
                    self.kb, mock_stage, week=week, seed=seed + week * 31
                )
                expected = _expected_paper_score(paper, self.kb, states)
                san_before = san
                trace = judge_math1_exam(
                    paper=paper,
                    kb=self.kb,
                    mastery_map=_to_mastery_map(states),
                    archetype=spec.archetype,
                    route_id=active_route_id,
                    initial_san=san,
                    seed=seed + week * 97,
                )
                cal_upd = calibrator.update_from_mock(
                    subject=Subject.MATH1,
                    observed_score=trace.total_awarded_score,
                    expected_score=expected,
                    exam_max_score=paper.total_max_score,
                    reliability=0.75 if mock_stage == "act1" else (0.90 if mock_stage == "act2" else 1.0),
                    exam_id=paper.exam_id,
                    week=week,
                )
                # Exam shock feeds back subtly into weekly SAN
                san = max(18.0, min(100.0, 0.72 * san + 0.28 * trace.san_end))
                mock_trajectory.append((week, trace.total_awarded_score, paper.total_max_score))

                # Compact answer sheet + bullet-time highlight questions with authentic stems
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
                highlight_items = [
                    HighlightQuestionItem(
                        stem=get_math1_stem(att.node_id, slot_map[att.num].q_type),
                        attempt=att,
                    )
                    for att in trace.attempts
                    if slot_map[att.num].q_type.value == "big" or att.drama_score >= 8
                ]
                time_used = trace.attempts[-1].end_min if trace.attempts else 0.0
                mock_record = MockExamRecord(
                    exam_id=paper.exam_id,
                    subject=Subject.MATH1,
                    title=paper.title,
                    duration_minutes=paper.duration_minutes,
                    max_score=paper.total_max_score,
                    awarded_score=trace.total_awarded_score,
                    expected_score=expected,
                    san_before=round(san_before, 1),
                    san_after=round(trace.san_end, 1),
                    time_remaining_min=round(max(0.0, paper.duration_minutes - time_used), 1),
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
                )
                actions.append(
                    WeekActionRecord(
                        action_type="mini_mock",
                        target_id=paper.exam_id,
                        hours=mock_hours,
                        note=f"{paper.title}：{trace.total_awarded_score:.0f}/{paper.total_max_score:.0f} 分（预期 {expected:.0f}）",
                    )
                )

                # Dynamic tilt-switch for GAMBLER_TILT_SWITCH if Act I/II mock underperforms or SAN crashes!
                if (
                    spec.tilt_switch_to_route
                    and active_route_id != spec.tilt_switch_to_route
                    and week in (16, 22)
                    and (cal_upd.residual < -5.0 or san < 55.0)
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

            # 6. Weekly 5000x Monte Carlo with live Bayesian posterior biases!
            mc = run_monte_carlo(
                self.kb,
                states,
                school_spec,
                san=san,
                samples=5000,
                seed=seed + week * 19,
                subject_bias=calibrator.get_subject_biases(),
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
                is_rest=is_rest,
                rng=rng,
            )

            weeks.append(
                WeekRunRecord(
                    week=week,
                    act=act,
                    active_math1_route=active_route_id,
                    hours_allocated=round(week_hours, 1),
                    hours_cumulative=round(hours_cum, 1),
                    san=round(san, 1),
                    fatigue=round(fatigue, 1),
                    unlocked_count=len(unlocked_list),
                    mean_r_unlocked=round(mean_r, 3),
                    actions=actions,
                    route_switch=switch_record,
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
        math1_trace = judge_math1_exam(
            paper=math1_final_paper,
            kb=self.kb,
            mastery_map=mastery_final,
            archetype=spec.archetype,
            route_id=active_route_id,
            initial_san=san,
            seed=seed + 4101,
        )
        cs408_final_paper = build_cs408_paper(self.kb, exam_id="2026_cs408_final")
        cs408_trace = ExamJudge().run_exam(
            paper=cs408_final_paper,
            kb=self.kb,
            mastery_map=mastery_final,
            profile=get_behavior_profile(spec.archetype),
            initial_san=san,
            seed=seed + 4102,
        )

        # Politics & English I final scores sampled deterministically around calibrated MC distribution
        final_mc = weeks[-1].monte_carlo
        pol_score = round(
            max(0.0, min(100.0, rng.gauss(final_mc.subject_means[Subject.POLITICS], 3.8))),
            1,
        )
        eng_score = round(
            max(0.0, min(100.0, rng.gauss(final_mc.subject_means[Subject.ENG1], 4.2))),
            1,
        )
        subject_scores = {
            Subject.POLITICS: pol_score,
            Subject.ENG1: eng_score,
            Subject.MATH1: math1_trace.total_awarded_score,
            Subject.CS408: cs408_trace.total_awarded_score,
        }
        total_score = round(sum(subject_scores.values()), 1)

        # Sample actual admission cutoff for this exam year
        actual_cutoff = round(rng.gauss(school_spec.total_mean, school_spec.total_std * 0.5), 1)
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
            highlights=highlights,
        )

        return CompactRunLog(
            run_id=f"run_{pid.value}_{school_id}_s{seed}",
            profile_id=pid,
            profile_name=spec.display_name,
            archetype=spec.archetype,
            seed=seed,
            initial_math1_route=spec.initial_math1_route,
            target_school_id=school.school_id,
            target_school_name=school.school_name,
            budget_hours_total=budget_hours_total,
            weeks=weeks,
            final_exam=final_bundle,
            summary=summary,
        )

    @staticmethod
    def _compose_monologue(
        *,
        week: int,
        active_route,
        san: float,
        win_rate: float,
        mock_record: MockExamRecord | None,
        switch_record: RouteSwitchRecord | None,
        is_rest: bool,
        rng: random.Random,
    ) -> str:
        if switch_record is not None:
            return switch_record.reason
        if mock_record is not None:
            cal = mock_record.calibration
            delta = (cal.residual if cal else 0.0)
            if delta <= -8.0:
                return f"W{week} 数学一模考只拿了 {mock_record.awarded_score:.0f}/{mock_record.max_score:.0f}，比预期低了一截，胜率掉到 {win_rate*100:.1f}%，下周必须死磕错因补洞！"
            if delta >= 6.0:
                return f"W{week} 数学一模考超常拿下 {mock_record.awarded_score:.0f}/{mock_record.max_score:.0f}！贝叶斯校准把胜率拉到了 {win_rate*100:.1f}%，稳住节奏！"
            return f"W{week} 数学一模考 {mock_record.awarded_score:.0f}/{mock_record.max_score:.0f} 基本符合预期，继续按 [{active_route.short_name}] 推进。"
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
