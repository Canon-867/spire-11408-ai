"""Unit tests for Math-I staged Mini-Mock builder, stem library, and Blue/Red route exam modifiers."""

from __future__ import annotations

import unittest
from pathlib import Path

from spire_sim.exam.judge import NodeMasteryInput
from spire_sim.exam.math1_mock import (
    MATH1_STEM_LIBRARY,
    build_math1_mini_mock,
    get_math1_stem,
    judge_math1_exam,
)
from spire_sim.exam.models import QuestionType
from spire_sim.knowledge import load_knowledge_base
from spire_sim.schemas import Subject

DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "cards"


class TestMath1MiniMock(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.kb = load_knowledge_base(DATA_DIR)

    def test_stem_library_covers_all_26_math1_nodes(self) -> None:
        math_nodes = self.kb.by_subject(Subject.MATH1)
        self.assertEqual(len(math_nodes), 26)
        for node in math_nodes:
            self.assertIn(node.node_id, MATH1_STEM_LIBRARY)
            for qt in (QuestionType.MCQ, QuestionType.FILL, QuestionType.BIG):
                stem = get_math1_stem(node.node_id, qt)
                self.assertGreater(len(stem), 10)

    def test_staged_mini_mock_scores_and_durations(self) -> None:
        p1 = build_math1_mini_mock(self.kb, "act1", week=8, seed=101)
        self.assertEqual(p1.total_max_score, 100.0)
        self.assertEqual(p1.duration_minutes, 90.0)
        self.assertEqual(len(p1.questions), 13)
        # Act I focuses strictly on single-variable calculus
        for q in p1.questions:
            self.assertEqual(self.kb.get_node(q.node_id).sub_domain.value, "calculus")

        p2 = build_math1_mini_mock(self.kb, "act2", week=22, seed=102)
        self.assertEqual(p2.total_max_score, 120.0)
        self.assertEqual(p2.duration_minutes, 120.0)
        self.assertEqual(len(p2.questions), 16)

        p3 = build_math1_mini_mock(self.kb, "act3", week=34, seed=103)
        self.assertEqual(p3.total_max_score, 150.0)
        self.assertEqual(p3.duration_minutes, 180.0)
        self.assertEqual(len(p3.questions), 22)

    def test_blue_vs_red_route_judge_execution_and_reproducibility(self) -> None:
        paper = build_math1_mini_mock(self.kb, "final", seed=2026)
        mastery = {
            n.node_id: NodeMasteryInput(unlocked=True, retrievability=0.84, depth=0.76, proficiency=0.76)
            for n in self.kb.by_subject(Subject.MATH1)
        }
        t_blue_1 = judge_math1_exam(paper, self.kb, mastery, "steady", route_id="math1_blue_zhangyu", seed=77)
        t_blue_2 = judge_math1_exam(paper, self.kb, mastery, "steady", route_id="math1_blue_zhangyu", seed=77)
        t_red = judge_math1_exam(paper, self.kb, mastery, "steady", route_id="math1_red_wuzhongxiang", seed=77)

        self.assertEqual(t_blue_1, t_blue_2)
        self.assertEqual(t_blue_1.total_max_score, 150.0)
        self.assertGreater(t_blue_1.total_awarded_score, 70.0)
        self.assertGreater(t_red.total_awarded_score, 70.0)


if __name__ == "__main__":
    unittest.main()
