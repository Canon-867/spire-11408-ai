"""Unit tests for WS-3 Math-I pure exam-solving mechanics (Two-Pass, MCQ vs Fill, 4-Step Rubrics, Pass-3 Review)."""

from __future__ import annotations

import unittest
from pathlib import Path

from spire_sim.exam import (
    EXAM_STRATEGIES,
    Math1ExamSolver,
    NodeMasteryInput,
    QuestionType,
    benchmark_math1_strategies,
    build_math1_mini_mock,
    build_rubric_for_slot,
)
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
