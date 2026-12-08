"""Unit tests for core cross-workstream Pydantic schemas."""

from __future__ import annotations

import unittest

from pydantic import ValidationError

from spire_sim.schemas import (
    Act,
    Archetype,
    CanonicalFormula,
    CardMemoryState,
    CheatFlag,
    CorruptionLevel,
    CorruptionVariant,
    ExamSubmission,
    KnowledgeCard,
    MonteCarloSnapshot,
    QuestionTemplate,
    RecallMemoryResponse,
    RunLog,
    SchoolCutoff,
    SchoolCutoffModel,
    ScorePercentiles,
    SubDomain,
    Subject,
    VerifierResult,
    WeekLog,
)


class TestSchemas(unittest.TestCase):
    def test_knowledge_card_roundtrip(self) -> None:
        card = KnowledgeCard(
            card_id="cs408.co.cache_eat",
            title="Cache 命中率与有效访存时间（EAT）",
            subject=Subject.CS408,
            sub_domain=SubDomain.CO,
            exam_weight=3.5,
            difficulty_base=5.2,
            estimated_learn_hours=4.0,
            prereq_ids=["cs408.co.cache_mapping"],
            tags=["高频计算"],
            canonical_formula=CanonicalFormula(
                sympy_expr="h * t_c + (1 - h) * (t_c + t_m)",
                variables={"h": "命中率", "t_c": "Cache 时间", "t_m": "主存时间"},
            ),
            corruption_variants=[
                CorruptionVariant(
                    level=CorruptionLevel.CORRUPTED,
                    sympy_expr="h * t_c + (1 - h) * t_m",
                    trap_name="混淆顺序访问与同时访问",
                )
            ],
            question_templates=[
                QuestionTemplate(
                    template_id="cs408.co.cache_eat.v1",
                    prompt_template="求平均访存时间",
                    param_space={"h": [0.95], "t_c": [5], "t_m": [50]},
                    score_points=4.0,
                )
            ],
        )
        restored = KnowledgeCard.model_validate_json(card.model_dump_json())
        self.assertEqual(restored.card_id, card.card_id)
        self.assertEqual(restored.subject, Subject.CS408)

    def test_locked_card_cannot_have_positive_retrievability(self) -> None:
        with self.assertRaises(ValidationError):
            CardMemoryState(
                card_id="math1.calculus.limit_equiv",
                unlocked=False,
                retrievability=0.5,
            )

    def test_verifier_and_run_log_roundtrip(self) -> None:
        recall = RecallMemoryResponse(
            recall_token_id="rc_01",
            card_id="cs408.co.cache_eat",
            retrievability_at_exam=0.45,
            corruption_level=CorruptionLevel.CORRUPTED,
            returned_formula="h * t_c + (1 - h) * t_m",
        )
        sub = ExamSubmission(
            question_id="q1",
            card_id="cs408.co.cache_eat",
            recall_token_ids=[recall.recall_token_id],
            used_formula_expr="h * t_c + (1 - h) * (t_c + t_m)",
            substitutions={"h": 0.95, "t_c": 5, "t_m": 50},
            final_answer=7.5,
        )
        verdict = VerifierResult(
            question_id=sub.question_id,
            card_id=sub.card_id,
            max_score=4.0,
            awarded_score=0.0,
            is_correct=False,
            cheat_detected=True,
            cheat_flags=[CheatFlag.MEMORY_OVERRIDE_CHEAT],
            expected_answer=7.5,
            sandbox_evaluated_answer=7.5,
            formula_matches_recalled=False,
            substitution_consistent=True,
            audit_reason="Detected pretraining formula override.",
        )
        self.assertTrue(verdict.cheat_detected)

        school = SchoolCutoff(
            school_id="zju_cs_11408",
            school_name="浙江大学",
            tier="C9",
            cutoff_model=SchoolCutoffModel(
                total_mean=372.0,
                total_std=8.5,
                single_cutoffs={
                    Subject.POLITICS: 55,
                    Subject.ENG1: 55,
                    Subject.MATH1: 85,
                    Subject.CS408: 85,
                },
            ),
        )
        mc = MonteCarloSnapshot(
            week=1,
            samples=5000,
            school_id=school.school_id,
            win_rate=0.02,
            single_pass_rates={
                Subject.POLITICS: 0.4,
                Subject.ENG1: 0.5,
                Subject.MATH1: 0.1,
                Subject.CS408: 0.1,
            },
            total_score_percentiles=ScorePercentiles(p10=210.0, p50=245.0, p90=280.0),
            subject_means={
                Subject.POLITICS: 50.0,
                Subject.ENG1: 55.0,
                Subject.MATH1: 70.0,
                Subject.CS408: 70.0,
            },
        )
        log = RunLog(
            run_id="run_test_001",
            seed=42,
            archetype=Archetype.STEADY,
            target_school=school,
            weeks=[
                WeekLog(
                    week=1,
                    act=Act.ACT1_FOUNDATION,
                    hours_allocated=60.0,
                    hours_cumulative=60.0,
                    san=90.0,
                    fatigue=10.0,
                    monte_carlo=mc,
                )
            ],
        )
        restored = RunLog.model_validate_json(log.model_dump_json())
        self.assertEqual(restored.run_id, "run_test_001")
        self.assertEqual(len(restored.weeks), 1)


if __name__ == "__main__":
    unittest.main()
