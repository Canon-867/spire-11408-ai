"""Unit tests for WS-3 Math-I pure exam-solving mechanics (Two-Pass, MCQ vs Fill, 4-Step Rubrics, Pass-3 Review)."""

from __future__ import annotations

import unittest
from pathlib import Path

from spire_sim.exam import (
    ExamQuestionSlot,
    Math1ExamSolver,
    NodeMasteryInput,
    QuestionType,
    benchmark_math1_strategies,
    build_math1_mini_mock,
    build_rubric_for_slot,
    evaluate_rubric_step_prob,
)
from spire_sim.exam.math1_solver import _RUBRIC_TEMPLATES
from spire_sim.knowledge import load_knowledge_base
from spire_sim.schemas import Subject

DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "cards"


class TestMath1ExamSolver(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.kb = load_knowledge_base(DATA_DIR)
        cls.solver = Math1ExamSolver()
        cls.paper = build_math1_mini_mock(cls.kb, "final", seed=2026)

    def test_big_question_rubrics_sum_exactly_to_max_score(self) -> None:
        for slot in self.paper.questions:
            if slot.q_type == QuestionType.BIG:
                rubric = build_rubric_for_slot(slot)
                self.assertEqual(len(rubric), 4)
                self.assertAlmostEqual(sum(s.points for s in rubric), slot.max_score, places=6)

    def test_all_linked_nodes_in_rubric_templates_exist_in_kb(self) -> None:
        valid_ids = {n.node_id for n in self.kb.by_subject(Subject.MATH1)}
        for main_id, rows in _RUBRIC_TEMPLATES.items():
            self.assertIn(main_id, valid_ids)
            for row in rows:
                linked_id = row[6]
                if linked_id is not None:
                    self.assertIn(linked_id, valid_ids, f"Invalid linked_node_id {linked_id} in {main_id}")

    def test_irt_difficulty_threshold_separates_giveaway_from_killer_step(self) -> None:
        mid_student = NodeMasteryInput(unlocked=True, retrievability=0.90, depth=0.50, proficiency=0.50)

        qf_slot = ExamQuestionSlot(
            num=21, q_type=QuestionType.BIG, node_id="math1.linear_algebra.quadratic_forms",
            max_score=12.0, ideal_minutes=15.0,
        )
        mvt_slot = ExamQuestionSlot(
            num=19, q_type=QuestionType.BIG, node_id="math1.calculus.mean_value_theorems",
            max_score=12.0, ideal_minutes=18.0,
        )
        giveaway_step = build_rubric_for_slot(qf_slot)[0]   # ① 写出实对称矩阵 A (b=0.28)
        killer_step = build_rubric_for_slot(mvt_slot)[0]    # ① 构造关键辅助函数 (b=0.78)

        _, _, p_giveaway, _ = evaluate_rubric_step_prob(giveaway_step, mid_student, mid_student)
        _, _, p_killer, _ = evaluate_rubric_step_prob(killer_step, mid_student, mid_student)

        self.assertGreater(p_giveaway, 0.72)
        self.assertLess(p_killer, 0.15)
        self.assertGreater(p_giveaway - p_killer, 0.60)

    def test_memory_weight_separates_formula_recall_from_algebra_step(self) -> None:
        # Student has good skill but forgot formulas (low R=0.25)
        fresh = NodeMasteryInput(unlocked=True, retrievability=0.95, depth=0.65, proficiency=0.70)
        faded = NodeMasteryInput(unlocked=True, retrievability=0.25, depth=0.65, proficiency=0.70)

        mvt_slot = ExamQuestionSlot(
            num=19, q_type=QuestionType.BIG, node_id="math1.calculus.mean_value_theorems",
            max_score=12.0, ideal_minutes=18.0,
        )
        ode_slot = ExamQuestionSlot(
            num=17, q_type=QuestionType.BIG, node_id="math1.calculus.ode_methods",
            max_score=10.0, ideal_minutes=14.0,
        )
        theorem_cond_step = build_rubric_for_slot(mvt_slot)[1]  # ② 定理前提 (mem_w=0.80)
        algebra_step = build_rubric_for_slot(ode_slot)[3]       # ④ 代入初值化简 (mem_w=0.25)

        _, _, p_cond_fresh, _ = evaluate_rubric_step_prob(theorem_cond_step, fresh, fresh)
        _, _, p_cond_faded, _ = evaluate_rubric_step_prob(theorem_cond_step, faded, faded)
        _, _, p_alg_fresh, _ = evaluate_rubric_step_prob(algebra_step, fresh, fresh)
        _, _, p_alg_faded, _ = evaluate_rubric_step_prob(algebra_step, faded, faded)

        cond_drop = p_cond_fresh - p_cond_faded
        alg_drop = p_alg_fresh - p_alg_faded
        self.assertGreater(cond_drop, alg_drop + 0.15)

    def test_cross_chapter_linked_node_drags_step_when_missing(self) -> None:
        surface_slot = ExamQuestionSlot(
            num=20, q_type=QuestionType.BIG, node_id="math1.calculus.line_surface_integral",
            max_score=12.0, ideal_minutes=18.0,
        )
        step4_double_int = build_rubric_for_slot(surface_slot)[3]
        self.assertEqual(step4_double_int.linked_node_id, "math1.calculus.double_triple_integral")

        strong_main = NodeMasteryInput(unlocked=True, retrievability=0.92, depth=0.80, proficiency=0.80)
        missing_linked = NodeMasteryInput(unlocked=False, retrievability=0.0, depth=0.0, proficiency=0.0)

        theta_ok, _, p_ok, note_ok = evaluate_rubric_step_prob(step4_double_int, strong_main, strong_main)
        theta_miss, _, p_miss, note_miss = evaluate_rubric_step_prob(step4_double_int, strong_main, missing_linked)

        self.assertIsNone(note_ok)
        self.assertIsNotNone(note_miss)
        self.assertGreater(theta_ok - theta_miss, 0.20)
        self.assertGreater(p_ok - p_miss, 0.30)

    def test_even_year_hard_shifts_killer_threshold_more_than_giveaway(self) -> None:
        qf_slot = ExamQuestionSlot(
            num=21, q_type=QuestionType.BIG, node_id="math1.linear_algebra.quadratic_forms",
            max_score=12.0, ideal_minutes=15.0,
        )
        mvt_slot = ExamQuestionSlot(
            num=19, q_type=QuestionType.BIG, node_id="math1.calculus.mean_value_theorems",
            max_score=12.0, ideal_minutes=18.0,
        )
        student = NodeMasteryInput(unlocked=True, retrievability=0.92, depth=0.78, proficiency=0.75)

        _, b_give_norm, _, _ = evaluate_rubric_step_prob(build_rubric_for_slot(qf_slot)[0], student, student, exam_year_difficulty="normal")
        _, b_give_hard, _, _ = evaluate_rubric_step_prob(build_rubric_for_slot(qf_slot)[0], student, student, exam_year_difficulty="hard")
        _, b_kill_norm, _, _ = evaluate_rubric_step_prob(build_rubric_for_slot(mvt_slot)[0], student, student, exam_year_difficulty="normal")
        _, b_kill_hard, _, _ = evaluate_rubric_step_prob(build_rubric_for_slot(mvt_slot)[0], student, student, exam_year_difficulty="hard")

        self.assertGreater((b_kill_hard - b_kill_norm), (b_give_hard - b_give_norm) + 0.02)

    def test_deterministic_reproducibility_and_time_cap(self) -> None:
        mastery = {
            n.node_id: NodeMasteryInput(unlocked=True, retrievability=0.82, depth=0.72, proficiency=0.72)
            for n in self.kb.by_subject(Subject.MATH1)
        }
        t1 = self.solver.solve_exam(self.paper, self.kb, mastery, "two_pass_disciplined", seed=99)
        t2 = self.solver.solve_exam(self.paper, self.kb, mastery, "two_pass_disciplined", seed=99)
        self.assertEqual(t1, t2)
        self.assertLessEqual(t1.time_used_minutes, 180.0 + 1e-6)
        self.assertAlmostEqual(t1.mcq_score + t1.fill_score + t1.big_score, t1.total_score, places=4)

    def test_two_pass_with_tricks_and_review_beats_linear_stubborn(self) -> None:
        # Moderate realistic mastery where stop-loss, tricks, comeback, and Pass-3 review matter most
        mastery = {
            n.node_id: NodeMasteryInput(
                unlocked=True,
                retrievability=0.84,
                depth=0.74,
                proficiency=0.70,
            )
            for n in self.kb.by_subject(Subject.MATH1)
        }
        stats = benchmark_math1_strategies(self.kb, mastery, n_exams=60, base_seed=2026)
        stubborn = stats["linear_stubborn"]
        two_pass = stats["two_pass_disciplined"]
        red_tricks = stats["red_tricks_review"]

        self.assertGreater(two_pass["mean_total"], stubborn["mean_total"] + 5.0)
        self.assertGreater(red_tricks["mean_total"], stubborn["mean_total"] + 8.0)
        self.assertLessEqual(two_pass["blank_exam_rate"], stubborn["blank_exam_rate"])
        self.assertGreater(two_pass["mean_review_fix"], 0.5)

    def test_mcq_has_guessing_floor_while_unlearned_fill_is_strictly_zero(self) -> None:
        # Completely unlearned candidate: Fills must score 0.0 (zero tolerance), MCQs average ~25%
        empty_mastery: dict[str, NodeMasteryInput] = {}
        fill_total = 0.0
        mcq_total = 0.0
        for s in range(30):
            tr = self.solver.solve_exam(self.paper, self.kb, empty_mastery, "two_pass_disciplined", seed=s)
            fill_total += tr.fill_score
            mcq_total += tr.mcq_score
        self.assertEqual(fill_total, 0.0)
        self.assertGreater(mcq_total / 30.0, 5.0)


if __name__ == "__main__":
    unittest.main()
