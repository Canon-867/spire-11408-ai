"""Unit and integration tests for WS-3 Exam Judge and standardized ExamTrace."""

from __future__ import annotations

import statistics

import pytest
from spire_sim.exam import (
    ANXIOUS_PROFILE,
    BEHAVIOR_PROFILES,
    GAMBLER_PROFILE,
    STEADY_PROFILE,
    ExamBehaviorProfile,
    ExamJudge,
    ExamQuestionSlot,
    ExamTrace,
    LossAttribution,
    NodeMasteryInput,
    QuestionStatus,
    QuestionType,
    build_cs408_paper,
    build_math1_paper,
    get_behavior_profile,
)
from spire_sim.knowledge import KnowledgeBase, load_knowledge_base
from spire_sim.schemas import Archetype, SubDomain, Subject


@pytest.fixture(scope="module")
def kb() -> KnowledgeBase:
    return load_knowledge_base()


def _uniform_mastery(
    kb: KnowledgeBase,
    subject: Subject,
    *,
    unlocked: bool = True,
    retrievability: float = 0.85,
    depth: float = 0.80,
    proficiency: float = 0.80,
) -> dict[str, NodeMasteryInput]:
    return {
        node.node_id: NodeMasteryInput(
            unlocked=unlocked,
            retrievability=retrievability,
            depth=depth,
            proficiency=proficiency,
        )
        for node in kb.by_subject(subject)
    }


def test_cs408_paper_structure_weights_and_real_nodes(kb: KnowledgeBase) -> None:
    paper = build_cs408_paper(kb)
    assert paper.subject == Subject.CS408
    assert paper.duration_minutes == 180.0
    assert len(paper) == 47
    assert paper.total_max_score == pytest.approx(150.0)

    mcqs = [q for q in paper.questions if q.q_type == QuestionType.MCQ]
    bigs = [q for q in paper.questions if q.q_type == QuestionType.BIG]
    assert len(mcqs) == 40
    assert sum(q.max_score for q in mcqs) == pytest.approx(80.0)
    assert len(bigs) == 7
    assert [q.max_score for q in bigs] == [15.0, 8.0, 11.0, 12.0, 8.0, 7.0, 9.0]
    assert sum(q.max_score for q in bigs) == pytest.approx(70.0)

    # Verify exact 408 MCQ counts per sub-domain (DS 11 / CO 11 / OS 10 / CN 8)
    mcq_sd_counts: dict[SubDomain, int] = {}
    total_sd_scores: dict[SubDomain, float] = {}
    for slot in paper.questions:
        node = kb.get_node(slot.node_id)
        assert node.subject == Subject.CS408
        assert len(slot.keywords) >= 1
        total_sd_scores[node.sub_domain] = total_sd_scores.get(node.sub_domain, 0.0) + slot.max_score
        if slot.q_type == QuestionType.MCQ:
            mcq_sd_counts[node.sub_domain] = mcq_sd_counts.get(node.sub_domain, 0) + 1

    assert mcq_sd_counts == {
        SubDomain.DS: 11,
        SubDomain.CO: 11,
        SubDomain.OS: 10,
        SubDomain.CN: 8,
    }
    assert total_sd_scores == {
        SubDomain.DS: 45.0,
        SubDomain.CO: 45.0,
        SubDomain.OS: 35.0,
        SubDomain.CN: 25.0,
    }


def test_math1_paper_structure_weights_and_real_nodes(kb: KnowledgeBase) -> None:
    paper = build_math1_paper(kb)
    assert paper.subject == Subject.MATH1
    assert paper.duration_minutes == 180.0
    assert len(paper) == 22
    assert paper.total_max_score == pytest.approx(150.0)

    mcqs = [q for q in paper.questions if q.q_type == QuestionType.MCQ]
    fills = [q for q in paper.questions if q.q_type == QuestionType.FILL]
    bigs = [q for q in paper.questions if q.q_type == QuestionType.BIG]

    assert len(mcqs) == 10
    assert sum(q.max_score for q in mcqs) == pytest.approx(50.0)
    assert len(fills) == 6
    assert sum(q.max_score for q in fills) == pytest.approx(30.0)
    assert len(bigs) == 6
    assert sum(q.max_score for q in bigs) == pytest.approx(70.0)

    for slot in paper.questions:
        node = kb.get_node(slot.node_id)
        assert node.subject == Subject.MATH1
        assert len(slot.keywords) >= 1


def test_fixed_seed_strict_reproducibility(kb: KnowledgeBase) -> None:
    cs408_paper = build_cs408_paper(kb)
    math1_paper = build_math1_paper(kb)
    cs_mastery = _uniform_mastery(kb, Subject.CS408, retrievability=0.72, depth=0.70, proficiency=0.70)
    m1_mastery = _uniform_mastery(kb, Subject.MATH1, retrievability=0.75, depth=0.72, proficiency=0.68)

    trace_a = ExamJudge.run_exam(cs408_paper, kb, cs_mastery, STEADY_PROFILE, initial_san=85.0, seed=1337)
    trace_b = ExamJudge.run_exam(cs408_paper, kb, cs_mastery, STEADY_PROFILE, initial_san=85.0, seed=1337)
    trace_c = ExamJudge.run_exam(cs408_paper, kb, cs_mastery, STEADY_PROFILE, initial_san=85.0, seed=1338)

    assert trace_a.model_dump_json() == trace_b.model_dump_json()
    assert trace_a.model_dump_json() != trace_c.model_dump_json()

    m1_a = ExamJudge.run_exam(math1_paper, kb, m1_mastery, "gambler", initial_san=80.0, seed=99)
    m1_b = ExamJudge.run_exam(math1_paper, kb, m1_mastery, Archetype.GAMBLER, initial_san=80.0, seed=99)
    assert m1_a.model_dump_json() == m1_b.model_dump_json()


def test_high_mastery_and_retrievability_strongly_outperforms_low_r(kb: KnowledgeBase) -> None:
    paper = build_cs408_paper(kb)
    high_mastery = _uniform_mastery(
        kb, Subject.CS408, retrievability=0.92, depth=0.86, proficiency=0.86
    )
    low_r_mastery = _uniform_mastery(
        kb, Subject.CS408, retrievability=0.28, depth=0.70, proficiency=0.70
    )

    high_scores: list[float] = []
    low_r_scores: list[float] = []
    high_forgotten_loss = 0.0
    low_r_forgotten_loss = 0.0

    for seed in range(200, 230):
        t_high = ExamJudge.run_exam(paper, kb, high_mastery, STEADY_PROFILE, seed=seed)
        t_low = ExamJudge.run_exam(paper, kb, low_r_mastery, STEADY_PROFILE, seed=seed)
        high_scores.append(t_high.total_awarded_score)
        low_r_scores.append(t_low.total_awarded_score)
        high_forgotten_loss += t_high.loss_breakdown.get(LossAttribution.FORGOTTEN, 0.0)
        low_r_forgotten_loss += t_low.loss_breakdown.get(LossAttribution.FORGOTTEN, 0.0)

    assert statistics.mean(high_scores) > statistics.mean(low_r_scores) + 35.0
    assert low_r_forgotten_loss > high_forgotten_loss * 3.0


def test_unlearned_nodes_attributed_to_unlearned(kb: KnowledgeBase) -> None:
    paper = build_cs408_paper(kb)
    mastery = _uniform_mastery(kb, Subject.CS408, retrievability=0.90, depth=0.85, proficiency=0.85)
    unlearned_ids = {
        "cs408.ds.kmp_string_matching",
        "cs408.co.cache_mapping",
        "cs408.os.sync_pv_semaphores",
    }
    for nid in unlearned_ids:
        mastery[nid] = NodeMasteryInput(unlocked=False, retrievability=0.0, depth=0.0, proficiency=0.0)

    # Also drop one node completely from mastery_map to verify default-locked behavior.
    missing_id = "cs408.cn.app_dns_http_email"
    del mastery[missing_id]
    all_locked = unlearned_ids | {missing_id}

    trace = ExamJudge.run_exam(paper, kb, mastery, STEADY_PROFILE, initial_san=90.0, seed=42)
    assert trace.time_exhausted_questions == 0

    expected_unlearned_loss = 0.0
    for att in trace.attempts:
        if att.node_id in all_locked:
            assert att.awarded_score == 0.0
            assert att.status in {QuestionStatus.SKIPPED, QuestionStatus.TRAPPED}
            assert att.loss_attribution == LossAttribution.UNLEARNED
            recall_ckpt = next(c for c in att.checkpoints if c.phase == "recall_memory")
            assert recall_ckpt.passed is False
            expected_unlearned_loss += att.max_score

    assert expected_unlearned_loss > 0.0
    assert trace.loss_breakdown.get(LossAttribution.UNLEARNED, 0.0) == pytest.approx(
        expected_unlearned_loss
    )


def test_recall_failure_draws_real_common_traps(kb: KnowledgeBase) -> None:
    paper = build_cs408_paper(kb)
    low_r = _uniform_mastery(kb, Subject.CS408, retrievability=0.20, depth=0.40, proficiency=0.55)
    trace = ExamJudge.run_exam(paper, kb, low_r, STEADY_PROFILE, initial_san=85.0, seed=77)

    recall_failures = 0
    for att in trace.attempts:
        node = kb.get_node(att.node_id)
        for ckpt in att.checkpoints:
            if ckpt.phase == "recall_memory" and not ckpt.passed:
                recall_failures += 1
                assert ckpt.trap_triggered in node.common_traps
                if att.status != QuestionStatus.SOLVED:
                    assert att.trap_note in node.common_traps

    assert recall_failures >= 10


def test_timeout_protection_never_exceeds_180_minutes(kb: KnowledgeBase) -> None:
    paper = build_cs408_paper(kb)
    weak_mastery = _uniform_mastery(kb, Subject.CS408, retrievability=0.45, depth=0.45, proficiency=0.35)
    ultra_slow_profile = ExamBehaviorProfile(
        archetype="slow_grinder",
        display_name="超慢死磕测试",
        max_time_ratio=2.8,
        speed_multiplier=0.55,
        san_sensitivity=1.0,
        skip_willingness=0.05,
        risk_appetite=0.6,
    )

    trace = ExamJudge.run_exam(paper, kb, weak_mastery, ultra_slow_profile, initial_san=85.0, seed=123)
    assert trace.time_exhausted_questions > 0
    assert trace.loss_breakdown.get(LossAttribution.TIME_PRESSURE, 0.0) > 0.0

    prev_end = 0.0
    timeout_count = 0
    for att in trace.attempts:
        assert att.start_min >= prev_end - 1e-6
        assert att.end_min >= att.start_min - 1e-6
        assert att.end_min <= trace.duration_minutes + 1e-6
        assert att.time_spent_min == pytest.approx(att.end_min - att.start_min, abs=0.02)
        prev_end = att.end_min
        if att.status == QuestionStatus.TIMEOUT:
            timeout_count += 1

    assert timeout_count == trace.time_exhausted_questions


def test_archetype_profiles_and_behavioral_differentiation(kb: KnowledgeBase) -> None:
    assert set(BEHAVIOR_PROFILES.keys()) >= {"steady", "gambler", "anxious"}
    assert get_behavior_profile("steady") == STEADY_PROFILE
    assert get_behavior_profile(Archetype.GAMBLER) == GAMBLER_PROFILE
    assert get_behavior_profile(ANXIOUS_PROFILE) == ANXIOUS_PROFILE
    assert STEADY_PROFILE.max_time_ratio < ANXIOUS_PROFILE.max_time_ratio < GAMBLER_PROFILE.max_time_ratio

    paper = build_cs408_paper(kb)
    mid_mastery = _uniform_mastery(kb, Subject.CS408, retrievability=0.68, depth=0.66, proficiency=0.65)

    steady_timeouts = 0
    gambler_timeouts = 0
    steady_san_ends: list[float] = []
    anxious_san_ends: list[float] = []

    for seed in range(300, 350):
        t_s = ExamJudge.run_exam(paper, kb, mid_mastery, STEADY_PROFILE, initial_san=80.0, seed=seed)
        t_g = ExamJudge.run_exam(paper, kb, mid_mastery, GAMBLER_PROFILE, initial_san=80.0, seed=seed)
        t_a = ExamJudge.run_exam(paper, kb, mid_mastery, ANXIOUS_PROFILE, initial_san=80.0, seed=seed)
        steady_timeouts += int(t_s.time_exhausted_questions > 0)
        gambler_timeouts += int(t_g.time_exhausted_questions > 0)
        steady_san_ends.append(t_s.san_end)
        anxious_san_ends.append(t_a.san_end)

    assert gambler_timeouts > steady_timeouts
    assert statistics.mean(anxious_san_ends) < statistics.mean(steady_san_ends)


def test_exam_trace_json_roundtrip_and_accounting_invariants(kb: KnowledgeBase) -> None:
    paper = build_math1_paper(kb)
    mastery = _uniform_mastery(kb, Subject.MATH1, retrievability=0.72, depth=0.68, proficiency=0.70)
    trace = ExamJudge.run_exam(paper, kb, mastery, GAMBLER_PROFILE, initial_san=82.0, seed=2026)

    serialized = trace.model_dump_json()
    restored = ExamTrace.model_validate_json(serialized)
    assert restored == trace

    assert restored.total_max_score == pytest.approx(150.0)
    assert restored.total_awarded_score == pytest.approx(
        sum(a.awarded_score for a in restored.attempts), abs=1e-4
    )
    total_lost = restored.total_max_score - restored.total_awarded_score
    assert sum(restored.loss_breakdown.values()) == pytest.approx(total_lost, abs=1e-3)

    for att in restored.attempts:
        assert 1 <= att.drama_score <= 10
        assert 0.0 <= att.san_after <= 100.0
        assert 0.0 <= att.awarded_score <= att.max_score


def test_run_exam_accepts_raw_question_slot_list(kb: KnowledgeBase) -> None:
    slots = [
        ExamQuestionSlot(
            num=1,
            max_score=15.0,
            q_type=QuestionType.BIG,
            node_id="cs408.ds.complexity_linear_list",
            ideal_minutes=18.0,
            keywords=["时间复杂度 O(n)", "原地修改"],
        ),
        ExamQuestionSlot(
            num=2,
            max_score=12.0,
            q_type=QuestionType.BIG,
            node_id="cs408.co.pipeline_hazards",
            ideal_minutes=15.0,
            keywords=["RAW冒险", "Load-Use停顿"],
        ),
    ]
    mastery = {
        "cs408.ds.complexity_linear_list": NodeMasteryInput(
            unlocked=True, retrievability=0.90, depth=0.85, proficiency=0.88
        ),
        "cs408.co.pipeline_hazards": NodeMasteryInput(
            unlocked=False, retrievability=0.0, depth=0.0, proficiency=0.0
        ),
    }

    trace = ExamJudge.run_exam(slots, kb, mastery, STEADY_PROFILE, initial_san=85.0, seed=7)
    assert isinstance(trace, ExamTrace)
    assert trace.subject == Subject.CS408
    assert trace.total_max_score == pytest.approx(27.0)
    assert len(trace.attempts) == 2
    assert trace.attempts[1].loss_attribution == LossAttribution.UNLEARNED
