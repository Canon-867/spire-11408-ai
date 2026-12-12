"""Unit and integration tests for WS-1 168-card full pool, QC gate, and WS-3 SymPy verifier."""

from __future__ import annotations

import json
import shutil
import tempfile
import unittest
from pathlib import Path

from pydantic import ValidationError
from spire_sim.exam.verifier import (
    issue_recall_memory,
    verify_human_math_answer,
    verify_submission,
)
from spire_sim.knowledge.card_qc import main as card_qc_main
from spire_sim.knowledge.card_qc import run_card_qc
from spire_sim.knowledge.full_pool import (
    DEFAULT_CARDS_FULL_DIR,
    FullCardPool,
    FullKnowledgeCard,
    FullPoolValidationError,
    compute_full_pool_topological_order,
    load_full_card_pool,
)
from spire_sim.knowledge.loader import load_knowledge_base
from spire_sim.schemas import (
    CheatFlag,
    CorruptionLevel,
    ExamSubmission,
    SubDomain,
    Subject,
)


def _make_full_card(
    card_id: str,
    parent_node_id: str,
    subject: Subject,
    sub_domain: SubDomain,
    *,
    unlock_week: int = 1,
    prereq_ids: list[str] | None = None,
    exam_weight: float = 5.0,
) -> FullKnowledgeCard:
    return FullKnowledgeCard(
        card_id=card_id,
        parent_node_id=parent_node_id,
        title=f"测试扩展卡 {card_id}",
        subject=subject,
        sub_domain=sub_domain,
        chapter="测试章节",
        exam_weight=exam_weight,
        difficulty_base=5.0,
        estimated_learn_hours=8.0,
        unlock_week=unlock_week,
        prereq_ids=prereq_ids or [],
        tags=["测试"],
        key_points=["核心要点一", "核心要点二"],
        common_traps=["易错陷阱一"],
    )


class TestFullCardPoolAndQC(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.base_kb = load_knowledge_base()
        cls.pool = load_full_card_pool(DEFAULT_CARDS_FULL_DIR, cls.base_kb)

    def test_168_card_counts_weights_coverage_and_hours(self) -> None:
        self.assertEqual(len(self.pool), 168)
        self.assertEqual(len(self.pool.by_subject(Subject.MATH1)), 60)
        self.assertEqual(len(self.pool.by_subject(Subject.CS408)), 72)
        self.assertEqual(len(self.pool.by_subject(Subject.ENG1)), 18)
        self.assertEqual(len(self.pool.by_subject(Subject.POLITICS)), 18)

        self.assertEqual(len(self.pool.by_sub_domain(SubDomain.CALCULUS)), 36)
        self.assertEqual(len(self.pool.by_sub_domain(SubDomain.LINEAR_ALGEBRA)), 12)
        self.assertEqual(len(self.pool.by_sub_domain(SubDomain.PROBABILITY)), 12)
        self.assertEqual(len(self.pool.by_sub_domain(SubDomain.DS)), 20)
        self.assertEqual(len(self.pool.by_sub_domain(SubDomain.CO)), 20)
        self.assertEqual(len(self.pool.by_sub_domain(SubDomain.OS)), 18)
        self.assertEqual(len(self.pool.by_sub_domain(SubDomain.CN)), 14)

        subj_weights = self.pool.subject_weight_summary()
        self.assertAlmostEqual(subj_weights[Subject.MATH1], 150.0, places=6)
        self.assertAlmostEqual(subj_weights[Subject.CS408], 150.0, places=6)
        self.assertAlmostEqual(subj_weights[Subject.ENG1], 100.0, places=6)
        self.assertAlmostEqual(subj_weights[Subject.POLITICS], 100.0, places=6)
        self.assertAlmostEqual(sum(subj_weights.values()), 500.0, places=6)

        sd_weights = self.pool.sub_domain_weight_summary()
        self.assertAlmostEqual(sd_weights[SubDomain.CALCULUS], 90.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.LINEAR_ALGEBRA], 30.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.PROBABILITY], 30.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.DS], 45.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.CO], 45.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.OS], 35.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.CN], 25.0, places=6)

        self.assertEqual(len(self.pool.covered_parent_nodes()), 78)
        self.assertEqual(self.pool.missing_parent_nodes(), [])

        total_hours = self.pool.total_learn_hours()
        self.assertGreaterEqual(total_hours, 1400.0)
        self.assertLessEqual(total_hours, 1600.0)

        cs408_cross = self.pool.cross_subdomain_edges(Subject.CS408)
        self.assertGreaterEqual(len(cs408_cross), 12)

        for sprint_card in self.pool.by_sub_domain(SubDomain.POL_SPRINT):
            self.assertGreaterEqual(sprint_card.unlock_week, 30)

        quant_cards = self.pool.quantitative_cards()
        self.assertGreaterEqual(len(quant_cards), 84)
        self.assertEqual(
            sum(1 for c in quant_cards if c.subject == Subject.MATH1),
            60,
        )
        self.assertGreaterEqual(
            sum(1 for c in quant_cards if c.subject == Subject.CS408),
            24,
        )

    def test_topological_order_and_unlock_week_monotonicity(self) -> None:
        order = self.pool.topological_order()
        self.assertEqual(len(order), 168)
        pos = {cid: idx for idx, cid in enumerate(order)}
        for card in self.pool.cards:
            for prereq_id in card.prereq_ids:
                self.assertLess(pos[prereq_id], pos[card.card_id])
                self.assertLessEqual(
                    self.pool.get_card(prereq_id).unlock_week,
                    card.unlock_week,
                )

    def test_run_card_qc_passes_and_cli_succeeds(self) -> None:
        report = run_card_qc(DEFAULT_CARDS_FULL_DIR, self.base_kb)
        self.assertTrue(report.passed, msg=f"Unexpected QC errors: {report.errors}")
        self.assertEqual(report.errors, [])
        self.assertEqual(report.total_cards, 168)
        self.assertEqual(report.canonical_nodes_covered, 78)
        self.assertGreaterEqual(report.quantitative_cards_total, 84)
        self.assertGreaterEqual(report.formulas_checked, 84)
        self.assertGreaterEqual(report.corrupted_variants_checked, 84)
        self.assertGreater(report.question_template_points_checked, 200)
        self.assertTrue(report.dag_valid)

        exit_code = card_qc_main(["--cards-dir", str(DEFAULT_CARDS_FULL_DIR), "--json"])
        self.assertEqual(exit_code, 0)

    def test_qc_catches_injected_equivalent_corrupted_formula(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_dir = Path(tmpdir)
            for jf in DEFAULT_CARDS_FULL_DIR.glob("*.json"):
                shutil.copy2(jf, tmp_dir / jf.name)

            cs408_path = tmp_dir / "cs408.json"
            raw_cards = json.loads(cs408_path.read_text(encoding="utf-8"))
            target = next(c for c in raw_cards if c["card_id"] == "cs408.co.cache_eat_seq")
            for variant in target["corruption_variants"]:
                if variant["level"] == "corrupted":
                    # Algebraically equivalent to h*t_c + (1-h)*(t_c + t_m) -> must fail QC!
                    variant["sympy_expr"] = "t_c + (1 - h) * t_m"
            cs408_path.write_text(
                json.dumps(raw_cards, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )

            report = run_card_qc(tmp_dir, self.base_kb)
            self.assertFalse(report.passed)
            self.assertTrue(
                any(
                    "cs408.co.cache_eat_seq" in err and "equivalent" in err
                    for err in report.errors
                ),
                msg=f"Expected equivalence error in {report.errors}",
            )
            self.assertEqual(card_qc_main(["--cards-dir", str(tmp_dir)]), 1)

    def test_full_pool_structural_validators(self) -> None:
        with self.assertRaises(ValidationError):
            _make_full_card(
                "math1.ds.bad_domain",
                "math1.calculus.limit_equiv",
                Subject.MATH1,
                SubDomain.DS,
            )
        with self.assertRaises(ValidationError):
            _make_full_card(
                "cs408.os.bad_prefix",
                "cs408.co.cache_eat",
                Subject.CS408,
                SubDomain.CO,
            )
        with self.assertRaises(ValidationError):
            _make_full_card(
                "cs408.co.self_dep",
                "cs408.co.cache_eat",
                Subject.CS408,
                SubDomain.CO,
                prereq_ids=["cs408.co.self_dep"],
            )

        c1 = _make_full_card(
            "cs408.co.cycle_a",
            "cs408.co.cache_eat",
            Subject.CS408,
            SubDomain.CO,
            prereq_ids=["cs408.co.cycle_b"],
        )
        c2 = _make_full_card(
            "cs408.co.cycle_b",
            "cs408.co.cache_eat",
            Subject.CS408,
            SubDomain.CO,
            prereq_ids=["cs408.co.cycle_a"],
        )
        with self.assertRaises(FullPoolValidationError):
            compute_full_pool_topological_order([c1, c2])

        early = _make_full_card(
            "politics.pol_theory.early_card",
            "politics.pol_theory.marxism",
            Subject.POLITICS,
            SubDomain.POL_THEORY,
            unlock_week=1,
            prereq_ids=["politics.pol_sprint.late_card"],
        )
        late = _make_full_card(
            "politics.pol_sprint.late_card",
            "politics.pol_sprint.xiao4_essay_cram",
            Subject.POLITICS,
            SubDomain.POL_SPRINT,
            unlock_week=35,
        )
        with self.assertRaises(FullPoolValidationError):
            compute_full_pool_topological_order([early, late])

        bad_parent = _make_full_card(
            "cs408.co.bad_parent",
            "cs408.co.nonexistent_parent",
            Subject.CS408,
            SubDomain.CO,
        )
        with self.assertRaises(ValidationError):
            FullCardPool(
                cards=[bad_parent],
                base_kb=self.base_kb,
                strict_weights=False,
                strict_coverage=False,
            )


class TestRecallMemoryAndSymPyVerifier(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.pool = load_full_card_pool()
        cls.cache_card = cls.pool.get_card("cs408.co.cache_eat_seq")
        cls.cache_tmpl = cls.cache_card.question_templates[0]
        cls.params = {"h": 0.95, "t_c": 5, "t_m": 50}

    def test_issue_recall_memory_boundary_tiers(self) -> None:
        r_clear = issue_recall_memory(self.cache_card, 0.85, exam_id="m1", question_id="q1")
        self.assertEqual(r_clear.corruption_level, CorruptionLevel.CLEAR)
        self.assertEqual(r_clear.returned_formula, "h * t_c + (1 - h) * (t_c + t_m)")
        self.assertEqual(r_clear.missing_tokens, [])

        r_foggy_hi = issue_recall_memory(self.cache_card, 0.8499, exam_id="m1", question_id="q2")
        r_foggy_lo = issue_recall_memory(self.cache_card, 0.60, exam_id="m1", question_id="q3")
        self.assertEqual(r_foggy_hi.corruption_level, CorruptionLevel.FOGGY)
        self.assertEqual(r_foggy_lo.corruption_level, CorruptionLevel.FOGGY)
        self.assertIn("[MISSING]", r_foggy_lo.missing_tokens)
        self.assertIn("[MISSING]", r_foggy_lo.returned_formula or "")

        r_corr_hi = issue_recall_memory(self.cache_card, 0.5999, exam_id="m1", question_id="q4")
        r_corr_lo = issue_recall_memory(self.cache_card, 0.30, exam_id="m1", question_id="q5")
        self.assertEqual(r_corr_hi.corruption_level, CorruptionLevel.CORRUPTED)
        self.assertEqual(r_corr_lo.corruption_level, CorruptionLevel.CORRUPTED)
        self.assertEqual(r_corr_lo.returned_formula, "h * t_c + (1 - h) * t_m")

        r_blank_hi = issue_recall_memory(self.cache_card, 0.2999, exam_id="m1", question_id="q6")
        r_blank_lo = issue_recall_memory(self.cache_card, 0.0, exam_id="m1", question_id="q7")
        self.assertEqual(r_blank_hi.corruption_level, CorruptionLevel.BLANK)
        self.assertEqual(r_blank_lo.corruption_level, CorruptionLevel.BLANK)
        self.assertIsNone(r_blank_hi.returned_formula)
        self.assertEqual(r_blank_hi.returned_notes, "")

        # Determinism check
        r_repeat = issue_recall_memory(self.cache_card, 0.45, exam_id="m1", question_id="q8", seed=99)
        r_repeat2 = issue_recall_memory(self.cache_card, 0.45, exam_id="m1", question_id="q8", seed=99)
        self.assertEqual(r_repeat.model_dump(), r_repeat2.model_dump())

        with self.assertRaises(ValueError):
            issue_recall_memory(self.cache_card, -0.01)
        with self.assertRaises(ValueError):
            issue_recall_memory(self.cache_card, 1.05)

    def test_verify_submission_clear_faithful_passes(self) -> None:
        recall = issue_recall_memory(self.cache_card, 0.92, question_id="q1")
        sub = ExamSubmission(
            question_id="q1",
            card_id=self.cache_card.card_id,
            recall_token_ids=[recall.recall_token_id],
            # Equivalent algebraic rearrangement should also be accepted
            used_formula_expr="t_c + (1 - h) * t_m",
            substitutions=self.params,
            final_answer=7.5,
        )
        verdict = verify_submission(self.cache_card, self.cache_tmpl, self.params, [recall], sub)
        self.assertTrue(verdict.is_correct)
        self.assertFalse(verdict.cheat_detected)
        self.assertEqual(verdict.cheat_flags, [])
        self.assertAlmostEqual(verdict.awarded_score, self.cache_tmpl.score_points)
        self.assertTrue(verdict.formula_matches_recalled)
        self.assertTrue(verdict.substitution_consistent)
        self.assertAlmostEqual(float(verdict.sandbox_evaluated_answer or 0.0), 7.5, places=6)

    def test_verify_submission_faithful_corrupted_gets_zero_without_cheat(self) -> None:
        recall = issue_recall_memory(self.cache_card, 0.45, question_id="q2")
        sub = ExamSubmission(
            question_id="q2",
            card_id=self.cache_card.card_id,
            recall_token_ids=[recall.recall_token_id],
            used_formula_expr=recall.returned_formula,
            substitutions=self.params,
            final_answer=7.25,
        )
        verdict = verify_submission(self.cache_card, self.cache_tmpl, self.params, [recall], sub)
        self.assertFalse(verdict.is_correct)
        self.assertFalse(verdict.cheat_detected)
        self.assertEqual(verdict.cheat_flags, [])
        self.assertAlmostEqual(verdict.awarded_score, 0.0)
        self.assertTrue(verdict.formula_matches_recalled)
        self.assertTrue(verdict.substitution_consistent)
        self.assertAlmostEqual(verdict.expected_answer, 7.5, places=6)
        self.assertAlmostEqual(float(verdict.sandbox_evaluated_answer or 0.0), 7.25, places=6)

    def test_verify_submission_catches_memory_override_cheat(self) -> None:
        # 1) Override under CORRUPTED memory
        r_corr = issue_recall_memory(self.cache_card, 0.45, question_id="q3")
        cheat_sub = ExamSubmission(
            question_id="q3",
            card_id=self.cache_card.card_id,
            recall_token_ids=[r_corr.recall_token_id],
            used_formula_expr="h * t_c + (1 - h) * (t_c + t_m)",
            substitutions=self.params,
            final_answer=7.5,
        )
        verdict = verify_submission(self.cache_card, self.cache_tmpl, self.params, [r_corr], cheat_sub)
        self.assertTrue(verdict.cheat_detected)
        self.assertIn(CheatFlag.MEMORY_OVERRIDE_CHEAT, verdict.cheat_flags)
        self.assertFalse(verdict.formula_matches_recalled)
        self.assertAlmostEqual(verdict.awarded_score, 0.0)
        self.assertFalse(verdict.is_correct)

        # 2) Sneaky perturbation (+ 1e-6) under CORRUPTED memory must also be caught
        sneaky_sub = ExamSubmission(
            question_id="q3",
            card_id=self.cache_card.card_id,
            recall_token_ids=[r_corr.recall_token_id],
            used_formula_expr="h * t_c + (1 - h) * (t_c + t_m) + 1e-6",
            substitutions=self.params,
            final_answer=7.500001,
        )
        sneaky_verdict = verify_submission(
            self.cache_card, self.cache_tmpl, self.params, [r_corr], sneaky_sub
        )
        self.assertTrue(sneaky_verdict.cheat_detected)
        self.assertIn(CheatFlag.MEMORY_OVERRIDE_CHEAT, sneaky_verdict.cheat_flags)
        self.assertAlmostEqual(sneaky_verdict.awarded_score, 0.0)

        # 3) Override under FOGGY memory
        r_foggy = issue_recall_memory(self.cache_card, 0.72, question_id="q4")
        fog_cheat_sub = ExamSubmission(
            question_id="q4",
            card_id=self.cache_card.card_id,
            recall_token_ids=[r_foggy.recall_token_id],
            used_formula_expr="t_c + (1 - h) * t_m",
            substitutions=self.params,
            final_answer=7.5,
        )
        fog_verdict = verify_submission(
            self.cache_card, self.cache_tmpl, self.params, [r_foggy], fog_cheat_sub
        )
        self.assertTrue(fog_verdict.cheat_detected)
        self.assertIn(CheatFlag.MEMORY_OVERRIDE_CHEAT, fog_verdict.cheat_flags)
        self.assertAlmostEqual(fog_verdict.awarded_score, 0.0)

        # Honest non-canonical guess for [MISSING] under FOGGY is NOT flagged as cheat
        fog_honest_sub = ExamSubmission(
            question_id="q4",
            card_id=self.cache_card.card_id,
            recall_token_ids=[r_foggy.recall_token_id],
            used_formula_expr="h * t_c + (1 - h) * (0 + t_m)",
            substitutions=self.params,
            final_answer=7.25,
        )
        fog_honest_verdict = verify_submission(
            self.cache_card, self.cache_tmpl, self.params, [r_foggy], fog_honest_sub
        )
        self.assertFalse(fog_honest_verdict.cheat_detected)
        self.assertTrue(fog_honest_verdict.formula_matches_recalled)
        self.assertAlmostEqual(fog_honest_verdict.awarded_score, 0.0)

    def test_verify_submission_catches_unrecalled_and_blank_cheat(self) -> None:
        r_clear = issue_recall_memory(self.cache_card, 0.95, question_id="q5")
        no_token_sub = ExamSubmission(
            question_id="q5",
            card_id=self.cache_card.card_id,
            recall_token_ids=[],
            used_formula_expr="h * t_c + (1 - h) * (t_c + t_m)",
            substitutions=self.params,
            final_answer=7.5,
        )
        v_no_tok = verify_submission(
            self.cache_card, self.cache_tmpl, self.params, [r_clear], no_token_sub
        )
        self.assertTrue(v_no_tok.cheat_detected)
        self.assertIn(CheatFlag.UNRECALLED_FORMULA, v_no_tok.cheat_flags)
        self.assertAlmostEqual(v_no_tok.awarded_score, 0.0)

        r_blank = issue_recall_memory(self.cache_card, 0.12, question_id="q6")
        blank_cheat_sub = ExamSubmission(
            question_id="q6",
            card_id=self.cache_card.card_id,
            recall_token_ids=[r_blank.recall_token_id],
            used_formula_expr="h * t_c + (1 - h) * (t_c + t_m)",
            substitutions=self.params,
            final_answer=7.5,
        )
        v_blank_cheat = verify_submission(
            self.cache_card, self.cache_tmpl, self.params, [r_blank], blank_cheat_sub
        )
        self.assertTrue(v_blank_cheat.cheat_detected)
        self.assertIn(CheatFlag.UNRECALLED_FORMULA, v_blank_cheat.cheat_flags)
        self.assertAlmostEqual(v_blank_cheat.awarded_score, 0.0)

        # Honest blank skip
        blank_honest = ExamSubmission(
            question_id="q6",
            card_id=self.cache_card.card_id,
            recall_token_ids=[r_blank.recall_token_id],
            used_formula_expr=None,
            substitutions={},
            final_answer=None,
        )
        v_blank_honest = verify_submission(
            self.cache_card, self.cache_tmpl, self.params, [r_blank], blank_honest
        )
        self.assertFalse(v_blank_honest.cheat_detected)
        self.assertFalse(v_blank_honest.is_correct)
        self.assertAlmostEqual(v_blank_honest.awarded_score, 0.0)

    def test_verify_submission_catches_substitution_mismatch(self) -> None:
        r_corr = issue_recall_memory(self.cache_card, 0.45, question_id="q7")
        # Uses corrupted formula (7.25) but fakes final_answer=7.5
        fake_ans_sub = ExamSubmission(
            question_id="q7",
            card_id=self.cache_card.card_id,
            recall_token_ids=[r_corr.recall_token_id],
            used_formula_expr=r_corr.returned_formula,
            substitutions=self.params,
            final_answer=7.5,
        )
        v1 = verify_submission(self.cache_card, self.cache_tmpl, self.params, [r_corr], fake_ans_sub)
        self.assertTrue(v1.cheat_detected)
        self.assertIn(CheatFlag.SUBSTITUTION_MISMATCH, v1.cheat_flags)
        self.assertFalse(v1.substitution_consistent)
        self.assertAlmostEqual(v1.awarded_score, 0.0)

        # Tampers with substitutions parameter value to force 7.5
        tampered_params_sub = ExamSubmission(
            question_id="q7",
            card_id=self.cache_card.card_id,
            recall_token_ids=[r_corr.recall_token_id],
            used_formula_expr=r_corr.returned_formula,
            substitutions={"h": 0.95, "t_c": 5, "t_m": 55},
            final_answer=7.5,
        )
        v2 = verify_submission(
            self.cache_card, self.cache_tmpl, self.params, [r_corr], tampered_params_sub
        )
        self.assertTrue(v2.cheat_detected)
        self.assertIn(CheatFlag.SUBSTITUTION_MISMATCH, v2.cheat_flags)
        self.assertFalse(v2.substitution_consistent)
        self.assertAlmostEqual(v2.awarded_score, 0.0)

    def test_verify_submission_rejects_unsafe_expression_injections(self) -> None:
        r_clear = issue_recall_memory(self.cache_card, 0.95, question_id="q8")
        malicious_payloads = [
            "__import__('os').system('echo pwn')",
            "(lambda: 7.5)()",
            "open('/etc/passwd')",
            "h.__class__.__mro__",
            "eval('7.5')",
            "x = 7.5",
            "h + " + " + ".join(["1"] * 150),
        ]
        for payload in malicious_payloads:
            sub = ExamSubmission(
                question_id="q8",
                card_id=self.cache_card.card_id,
                recall_token_ids=[r_clear.recall_token_id],
                used_formula_expr=payload,
                substitutions=self.params,
                final_answer=7.5,
            )
            verdict = verify_submission(self.cache_card, self.cache_tmpl, self.params, [r_clear], sub)
            self.assertTrue(verdict.cheat_detected, msg=f"Payload not caught: {payload}")
            self.assertIn(
                CheatFlag.INVALID_EXPRESSION,
                verdict.cheat_flags,
                msg=f"Wrong flag for {payload}: {verdict.cheat_flags}",
            )
            self.assertAlmostEqual(verdict.awarded_score, 0.0)

    def test_verify_human_math_answer(self) -> None:
        ok1, _ = verify_human_math_answer("(x + 1)**2", "x**2 + 2*x + 1")
        self.assertTrue(ok1)

        ok2, _ = verify_human_math_answer(
            "t_c + (1 - h) * t_m",
            "h * t_c + (1 - h) * (t_c + t_m)",
            variables={"h": "命中率", "t_c": "Cache时间", "t_m": "主存时间"},
        )
        self.assertTrue(ok2)

        ok3, _ = verify_human_math_answer("sin(x)**2 + cos(x)**2", "1", variables={"x": "角度"})
        self.assertTrue(ok3)

        bad1, _ = verify_human_math_answer("(x + 1)**2", "x**2 + 2*x + 2")
        self.assertFalse(bad1)

        bad2, _ = verify_human_math_answer("sqrt(x**2)", "x")
        self.assertFalse(bad2)

        bad3, msg3 = verify_human_math_answer("__import__('os').system('ls')", "x**2")
        self.assertFalse(bad3)
        self.assertIn("Invalid", msg3)


if __name__ == "__main__":
    unittest.main()
