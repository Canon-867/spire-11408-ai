"""Unit tests for the 11408 canonical knowledge graph and strict loader."""

from __future__ import annotations

import itertools
import json
import tempfile
import unittest
from pathlib import Path

from pydantic import ValidationError
from spire_sim.knowledge import (
    DEFAULT_CARDS_DIR,
    DecayProfile,
    DimensionWeights,
    Frequency,
    KnowledgeBase,
    KnowledgeNode,
    KnowledgeValidationError,
    load_knowledge_base,
    topological_sort,
)
from spire_sim.schemas import SubDomain, Subject


def _make_node(
    node_id: str,
    subject: Subject,
    sub_domain: SubDomain,
    *,
    exam_weight: float = 5.0,
    prereq_ids: list[str] | None = None,
    unlock_week: int = 1,
    depth: float = 0.5,
    proficiency: float = 0.5,
) -> KnowledgeNode:
    return KnowledgeNode(
        node_id=node_id,
        title=f"测试考点 {node_id}",
        subject=subject,
        sub_domain=sub_domain,
        chapter="测试章节",
        exam_weight=exam_weight,
        frequency=Frequency.HIGH,
        difficulty_base=5.0,
        estimated_learn_hours=10.0,
        decay_profile=DecayProfile.SKILL_STEADY,
        volatility=0.4,
        unlock_week=unlock_week,
        prereq_ids=prereq_ids or [],
        dimension_weights=DimensionWeights(depth=depth, proficiency=proficiency),
        question_types=["选择题"],
        key_points=["核心结论一", "核心结论二", "核心结论三"],
        common_traps=["高频翻车点一", "高频翻车点二"],
    )


class TestCanonicalKnowledgeBase(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.kb = load_knowledge_base(DEFAULT_CARDS_DIR)

    def test_subject_node_counts_and_files(self) -> None:
        self.assertGreaterEqual(len(self.kb.by_subject(Subject.MATH1)), 24)
        self.assertLessEqual(len(self.kb.by_subject(Subject.MATH1)), 28)

        self.assertGreaterEqual(len(self.kb.by_subject(Subject.CS408)), 32)
        self.assertLessEqual(len(self.kb.by_subject(Subject.CS408)), 38)

        self.assertGreaterEqual(len(self.kb.by_subject(Subject.ENG1)), 7)
        self.assertLessEqual(len(self.kb.by_subject(Subject.ENG1)), 8)

        self.assertGreaterEqual(len(self.kb.by_subject(Subject.POLITICS)), 7)
        self.assertLessEqual(len(self.kb.by_subject(Subject.POLITICS)), 8)

    def test_exact_exam_weights(self) -> None:
        subject_weights = self.kb.subject_weight_summary()
        self.assertAlmostEqual(subject_weights[Subject.MATH1], 150.0, places=6)
        self.assertAlmostEqual(subject_weights[Subject.CS408], 150.0, places=6)
        self.assertAlmostEqual(subject_weights[Subject.ENG1], 100.0, places=6)
        self.assertAlmostEqual(subject_weights[Subject.POLITICS], 100.0, places=6)

        sd_weights = self.kb.sub_domain_weight_summary()
        self.assertAlmostEqual(sd_weights[SubDomain.CALCULUS], 90.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.LINEAR_ALGEBRA], 30.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.PROBABILITY], 30.0, places=6)

        self.assertAlmostEqual(sd_weights[SubDomain.DS], 45.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.CO], 45.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.OS], 35.0, places=6)
        self.assertAlmostEqual(sd_weights[SubDomain.CN], 25.0, places=6)

    def test_total_learn_hours_calibration(self) -> None:
        total_hours = self.kb.total_learn_hours()
        self.assertGreaterEqual(total_hours, 1350.0)
        self.assertLessEqual(total_hours, 1650.0)

    def test_topological_order_is_valid_dag(self) -> None:
        order = self.kb.topological_order()
        self.assertEqual(len(order), len(self.kb))
        self.assertEqual(len(set(order)), len(self.kb))

        position = {nid: idx for idx, nid in enumerate(order)}
        for node in self.kb.nodes:
            for prereq_id in node.prereq_ids:
                self.assertLess(
                    position[prereq_id],
                    position[node.node_id],
                    f"{prereq_id} must precede {node.node_id} in topological order",
                )

    def test_cross_subdomain_dependencies_present(self) -> None:
        cross_edges = set(self.kb.cross_subdomain_edges())
        # Authentic 408 cross-subject prerequisites
        self.assertIn(("cs408.co.cache_eat", "cs408.os.paging_address_trans"), cross_edges)
        self.assertIn(("cs408.ds.binary_tree_traversal", "cs408.os.file_system_inode"), cross_edges)
        self.assertIn(("cs408.ds.graph_mst_shortest_dag", "cs408.cn.routing_rip_ospf_bgp"), cross_edges)
        self.assertIn(("cs408.co.bus_interrupt_dma", "cs408.os.kernel_syscall_trap"), cross_edges)
        self.assertIn(("cs408.ds.stack_queue_matrix", "cs408.co.isa_addressing_asm"), cross_edges)

    def test_politics_sprint_unlock_weeks(self) -> None:
        self.assertEqual(self.kb.get_node("politics.pol_sprint.current_affairs").unlock_week, 30)
        self.assertEqual(self.kb.get_node("politics.pol_sprint.xiao8_mock_sprint").unlock_week, 31)
        self.assertEqual(self.kb.get_node("politics.pol_sprint.xiao4_essay_cram").unlock_week, 35)

    def test_longest_dependency_chain_is_valid(self) -> None:
        chain = self.kb.longest_dependency_chain()
        self.assertGreaterEqual(len(chain), 5)
        for prev_id, next_id in itertools.pairwise(chain):
            self.assertIn(prev_id, self.kb.get_node(next_id).prereq_ids)


class TestKnowledgeBaseValidators(unittest.TestCase):
    def test_dimension_weights_must_sum_to_one(self) -> None:
        with self.assertRaises(ValidationError):
            DimensionWeights(depth=0.6, proficiency=0.5)

    def test_subdomain_must_match_subject(self) -> None:
        with self.assertRaises(ValidationError):
            _make_node("math1.ds.bad_node", Subject.MATH1, SubDomain.DS)

    def test_node_id_prefix_must_match_subject_and_subdomain(self) -> None:
        with self.assertRaises(ValidationError):
            _make_node("cs408.os.wrong_prefix", Subject.CS408, SubDomain.CO)

    def test_self_loop_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            _make_node(
                "cs408.co.self_loop",
                Subject.CS408,
                SubDomain.CO,
                prereq_ids=["cs408.co.self_loop"],
            )

    def test_duplicate_node_id_rejected(self) -> None:
        n1 = _make_node("cs408.co.dup", Subject.CS408, SubDomain.CO)
        n2 = _make_node("cs408.co.dup", Subject.CS408, SubDomain.CO)
        with self.assertRaises(KnowledgeValidationError):
            topological_sort([n1, n2])

    def test_dangling_prereq_rejected(self) -> None:
        n1 = _make_node(
            "cs408.co.dangling",
            Subject.CS408,
            SubDomain.CO,
            prereq_ids=["cs408.co.nonexistent"],
        )
        with self.assertRaises(KnowledgeValidationError):
            topological_sort([n1])

    def test_cycle_rejected(self) -> None:
        a = _make_node(
            "cs408.co.node_a", Subject.CS408, SubDomain.CO, prereq_ids=["cs408.co.node_c"]
        )
        b = _make_node(
            "cs408.co.node_b", Subject.CS408, SubDomain.CO, prereq_ids=["cs408.co.node_a"]
        )
        c = _make_node(
            "cs408.co.node_c", Subject.CS408, SubDomain.CO, prereq_ids=["cs408.co.node_b"]
        )
        with self.assertRaises(KnowledgeValidationError) as ctx:
            topological_sort([a, b, c])
        self.assertIn("Cycle detected", str(ctx.exception))

        with self.assertRaises(ValidationError):
            KnowledgeBase(nodes=[a, b, c], strict_weights=False)

    def test_unlock_week_inversion_rejected(self) -> None:
        late = _make_node(
            "politics.pol_sprint.late",
            Subject.POLITICS,
            SubDomain.POL_SPRINT,
            unlock_week=35,
        )
        early = _make_node(
            "politics.pol_theory.early",
            Subject.POLITICS,
            SubDomain.POL_THEORY,
            unlock_week=1,
            prereq_ids=["politics.pol_sprint.late"],
        )
        with self.assertRaises(KnowledgeValidationError):
            topological_sort([late, early])

    def test_strict_weight_mismatch_rejected(self) -> None:
        kb = load_knowledge_base(DEFAULT_CARDS_DIR)
        mutated = [n.model_copy(deep=True) for n in kb.nodes]
        # Shift 1.0 point from DS to CO -> CS408 total still 150, but DS=44 / CO=46 must fail
        ds_node = next(n for n in mutated if n.sub_domain == SubDomain.DS)
        co_node = next(n for n in mutated if n.sub_domain == SubDomain.CO)
        ds_node.exam_weight -= 1.0
        co_node.exam_weight += 1.0

        with self.assertRaises(ValidationError) as ctx:
            KnowledgeBase(nodes=mutated, strict_weights=True)
        self.assertIn("CS408 sub_domain", str(ctx.exception))

    def test_loader_rejects_broken_directory(self) -> None:
        kb = load_knowledge_base(DEFAULT_CARDS_DIR)
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            # Only write math1.json -> missing cs408/eng1/politics weights
            math_nodes = [n.model_dump(mode="json") for n in kb.by_subject(Subject.MATH1)]
            (tmp_path / "math1.json").write_text(
                json.dumps(math_nodes, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            with self.assertRaises(ValidationError):
                load_knowledge_base(tmp_path, strict_weights=True)

            # Non-strict mode still parses and validates DAG
            partial_kb = load_knowledge_base(tmp_path, strict_weights=False)
            self.assertEqual(len(partial_kb), len(math_nodes))


if __name__ == "__main__":
    unittest.main()
