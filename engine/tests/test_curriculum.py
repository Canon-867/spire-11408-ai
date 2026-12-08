"""Unit tests for WS-1 Math 1 lightweight curriculum overlays and drill packs."""

from __future__ import annotations

import copy
import json
import tempfile
import unittest
from pathlib import Path

from pydantic import ValidationError
from spire_sim.knowledge import (
    DEFAULT_CARDS_DIR,
    DEFAULT_MATH1_CURRICULA_PATH,
    STAGE_SEQUENCE,
    CurriculumCatalog,
    CurriculumStage,
    CurriculumValidationError,
    RouteKind,
    load_knowledge_base,
    load_math1_curricula,
)
from spire_sim.schemas import Act, SubDomain, Subject


class TestMath1CanonicalCurricula(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.kb = load_knowledge_base(DEFAULT_CARDS_DIR)
        cls.catalog = load_math1_curricula(DEFAULT_MATH1_CURRICULA_PATH, cls.kb)
        cls.math1_node_ids = {n.node_id for n in cls.kb.by_subject(Subject.MATH1)}

    def test_catalog_structure_and_route_counts(self) -> None:
        self.assertEqual(self.catalog.subject, Subject.MATH1)
        self.assertEqual(len(self.math1_node_ids), 26)
        self.assertGreaterEqual(len(self.catalog.main_routes()), 2)
        self.assertGreaterEqual(len(self.catalog.hybrid_routes()), 1)

        route_ids = {r.route_id for r in self.catalog.routes}
        self.assertIn("math1_blue_zhangyu", route_ids)
        self.assertIn("math1_red_wuzhongxiang", route_ids)
        self.assertIn("math1_hybrid_wu_zhang_reinforce", route_ids)

    def test_main_routes_cover_all_26_math1_nodes_with_no_stage_duplicates(self) -> None:
        for route in self.catalog.main_routes():
            covered = route.covered_node_ids()
            self.assertEqual(
                covered,
                self.math1_node_ids,
                f"Main route '{route.route_id}' must cover all 26 math1 nodes exactly",
            )
            for stage in STAGE_SEQUENCE:
                stage_ids = route.stage_node_ids(stage)
                self.assertEqual(
                    len(stage_ids),
                    len(set(stage_ids)),
                    f"Duplicate node_id found in {route.route_id}.{stage.value}",
                )

    def test_all_routes_respect_canonical_math1_prereq_dag(self) -> None:
        for route in self.catalog.routes:
            ordered = route.ordered_node_ids()
            position = {nid: idx for idx, nid in enumerate(ordered)}
            for nid in ordered:
                node = self.kb.get_node(nid)
                self.assertEqual(node.subject, Subject.MATH1)
                for prereq_id in node.prereq_ids:
                    self.assertIn(
                        prereq_id,
                        position,
                        f"{route.route_id} includes {nid} without prereq {prereq_id}",
                    )
                    self.assertLess(
                        position[prereq_id],
                        position[nid],
                        f"{route.route_id} schedules {nid} before its prereq {prereq_id}",
                    )

    def test_blue_vs_red_authentic_ordering_differences(self) -> None:
        blue = self.catalog.get_route("math1_blue_zhangyu")
        red = self.catalog.get_route("math1_red_wuzhongxiang")

        blue_order = blue.ordered_node_ids()
        red_order = red.ordered_node_ids()
        self.assertNotEqual(blue_order, red_order)

        # Zhang Yu introduces Mean Value Theorems early in Foundation;
        # Wu Zhongxiang defers hard proof MVT to Reinforcement.
        self.assertEqual(
            blue.first_stage_of("math1.calculus.mean_value_theorems"),
            CurriculumStage.FOUNDATION,
        )
        self.assertEqual(
            red.first_stage_of("math1.calculus.mean_value_theorems"),
            CurriculumStage.REINFORCEMENT,
        )
        self.assertLess(
            blue_order.index("math1.calculus.mean_value_theorems"),
            red_order.index("math1.calculus.mean_value_theorems"),
        )

        # Zhang Yu tackles sequence limits right after function limits;
        # Wu Zhongxiang puts conventional derivative calculation first.
        self.assertLess(
            blue_order.index("math1.calculus.sequence_limit_continuity"),
            blue_order.index("math1.calculus.diff_concept_calc"),
        )
        self.assertLess(
            red_order.index("math1.calculus.diff_concept_calc"),
            red_order.index("math1.calculus.sequence_limit_continuity"),
        )

        # Wu Zhongxiang locks in ODE right after definite integrals;
        # Zhang Yu introduces multivariable geometric intuition before ODE.
        self.assertLess(
            red_order.index("math1.calculus.ode_methods"),
            red_order.index("math1.calculus.multivar_diff_extrema"),
        )
        self.assertLess(
            blue_order.index("math1.calculus.multivar_diff_extrema"),
            blue_order.index("math1.calculus.ode_methods"),
        )

        # Li Yongle's Linear Algebra spine completes all 6 chapters contiguously in Foundation.
        red_la_nodes = [
            nid
            for nid in red.stage_node_ids(CurriculumStage.FOUNDATION)
            if self.kb.get_node(nid).sub_domain == SubDomain.LINEAR_ALGEBRA
        ]
        self.assertEqual(len(red_la_nodes), 6)
        self.assertEqual(
            blue.first_stage_of("math1.linear_algebra.eigen_diagonalization"),
            CurriculumStage.REINFORCEMENT,
        )

    def test_gain_profiles_meta_traits_and_monologue_styles(self) -> None:
        blue = self.catalog.get_route("math1_blue_zhangyu")
        red = self.catalog.get_route("math1_red_wuzhongxiang")
        hybrid = self.catalog.get_route("math1_hybrid_wu_zhang_reinforce")

        # Exact requested profiles for Blue and Red
        self.assertAlmostEqual(blue.gain_profile.depth_mult, 1.28)
        self.assertAlmostEqual(blue.gain_profile.proficiency_mult, 0.96)
        self.assertAlmostEqual(blue.gain_profile.hours_mult, 1.06)
        self.assertAlmostEqual(blue.gain_profile.san_drain_mult, 1.12)

        self.assertAlmostEqual(red.gain_profile.depth_mult, 0.98)
        self.assertAlmostEqual(red.gain_profile.proficiency_mult, 1.26)
        self.assertAlmostEqual(red.gain_profile.hours_mult, 0.96)
        self.assertAlmostEqual(red.gain_profile.san_drain_mult, 0.88)

        # Directional trade-offs: Blue -> depth/SAN heavy; Red -> proficiency/SAN-friendly
        self.assertGreater(blue.gain_profile.depth_mult, red.gain_profile.depth_mult)
        self.assertGreater(red.gain_profile.proficiency_mult, blue.gain_profile.proficiency_mult)
        self.assertGreater(blue.gain_profile.san_drain_mult, red.gain_profile.san_drain_mult)
        self.assertGreater(blue.gain_profile.hours_mult, red.gain_profile.hours_mult)

        # Hybrid sits balanced between Blue and Red
        self.assertEqual(hybrid.route_kind, RouteKind.HYBRID)
        self.assertFalse(hybrid.is_main_route)
        self.assertEqual(hybrid.recommended_entry_stage, CurriculumStage.REINFORCEMENT)
        self.assertGreater(hybrid.gain_profile.depth_mult, red.gain_profile.depth_mult)
        self.assertGreater(hybrid.gain_profile.proficiency_mult, blue.gain_profile.proficiency_mult)

        # Meta traits and monologue lines
        blue_traits = {t.trait_id for t in blue.meta_traits}
        self.assertTrue(
            {"ignition_formula", "counterexample_intuition", "hard_problem_ceiling"} <= blue_traits
        )
        red_traits = {t.trait_id for t in red.meta_traits}
        self.assertTrue(
            {
                "seventeen_lessons_templates",
                "mcq_special_value_trick",
                "exam_stability_anchor",
            }
            <= red_traits
        )

        for route in self.catalog.routes:
            self.assertGreaterEqual(len(route.monologue_style.signature_lines), 3)
            self.assertLessEqual(len(route.monologue_style.signature_lines), 4)

    def test_drill_packs_calibration_and_act_unlocks(self) -> None:
        d660 = self.catalog.get_drill_pack("drill_660")
        d880 = self.catalog.get_drill_pack("drill_880")
        d1000 = self.catalog.get_drill_pack("drill_1000")
        past = self.catalog.get_drill_pack("drill_past_papers")

        self.assertAlmostEqual(d660.depth_mult, 1.30)
        self.assertAlmostEqual(d660.proficiency_mult, 1.10)
        self.assertAlmostEqual(d660.san_cost, 1.08)

        self.assertAlmostEqual(d880.depth_mult, 1.12)
        self.assertAlmostEqual(d880.proficiency_mult, 1.22)
        self.assertAlmostEqual(d880.san_cost, 1.00)

        self.assertAlmostEqual(d1000.depth_mult, 1.35)
        self.assertAlmostEqual(d1000.proficiency_mult, 1.08)
        self.assertAlmostEqual(d1000.san_cost, 1.28)

        self.assertAlmostEqual(past.depth_mult, 1.10)
        self.assertAlmostEqual(past.proficiency_mult, 1.28)
        self.assertAlmostEqual(past.san_cost, 0.95)
        self.assertLess(past.exam_variance_mult, 0.95)

        # Past papers only unlock in Act II and Act III
        act1_ids = {d.drill_id for d in self.catalog.available_drills(Act.ACT1_FOUNDATION)}
        act2_ids = {d.drill_id for d in self.catalog.available_drills(Act.ACT2_REINFORCEMENT)}
        act3_ids = {d.drill_id for d in self.catalog.available_drills(Act.ACT3_SPRINT)}
        self.assertNotIn("drill_past_papers", act1_ids)
        self.assertIn("drill_past_papers", act2_ids)
        self.assertIn("drill_past_papers", act3_ids)

    def test_get_next_nodes_query_and_prereq_gating(self) -> None:
        # At start, only zero-prereq nodes are returned, ordered by route priority
        blue_start = self.catalog.get_next_nodes("math1_blue_zhangyu", set(), "foundation")
        self.assertEqual(blue_start[0].node_id, "math1.calculus.limit_equiv")
        self.assertTrue(all(len(self.kb.prereqs_of(item.node_id)) == 0 for item in blue_start))

        # After unlocking limit_equiv, Blue prioritizes sequence_limit_continuity while Red
        # prioritizes diff_concept_calc
        after_limit = {"math1.calculus.limit_equiv"}
        blue_next = self.catalog.get_next_node_ids("math1_blue_zhangyu", after_limit, "foundation")
        red_next = self.catalog.get_next_node_ids(
            "math1_red_wuzhongxiang", after_limit, "foundation"
        )
        self.assertEqual(blue_next[0], "math1.calculus.sequence_limit_continuity")
        self.assertEqual(red_next[0], "math1.calculus.diff_concept_calc")

        # After unlocking limit + sequence + diff_concept, Blue immediately unlocks MVT
        # whereas Red offers diff_geometry_extrema next
        early_set = {
            "math1.calculus.limit_equiv",
            "math1.calculus.sequence_limit_continuity",
            "math1.calculus.diff_concept_calc",
        }
        self.assertEqual(
            self.catalog.get_next_node_ids("math1_blue_zhangyu", early_set, "foundation", limit=1),
            ["math1.calculus.mean_value_theorems"],
        )
        self.assertEqual(
            self.catalog.get_next_node_ids(
                "math1_red_wuzhongxiang", early_set, "foundation", limit=1
            ),
            ["math1.calculus.diff_geometry_extrema"],
        )

        # Gambler / prereq-ignoring mode returns strict raw stage sequence
        raw_next = self.catalog.get_next_node_ids(
            "math1_blue_zhangyu",
            set(),
            "foundation",
            require_prereqs=False,
            limit=4,
        )
        self.assertEqual(
            raw_next,
            [
                "math1.calculus.limit_equiv",
                "math1.calculus.sequence_limit_continuity",
                "math1.calculus.diff_concept_calc",
                "math1.calculus.mean_value_theorems",
            ],
        )

        # Unknown route / drill IDs raise KeyError
        with self.assertRaises(KeyError):
            self.catalog.get_route("math1_nonexistent")
        with self.assertRaises(KeyError):
            self.catalog.get_drill_pack("drill_nonexistent")

    def test_compute_switch_penalty(self) -> None:
        # Initial pick or staying on same route incurs zero loss (efficiency = 1.0)
        self.assertAlmostEqual(
            self.catalog.compute_switch_penalty(None, "math1_blue_zhangyu"), 1.0
        )
        self.assertAlmostEqual(
            self.catalog.compute_switch_penalty("math1_blue_zhangyu", "math1_blue_zhangyu"), 1.0
        )
        self.assertAlmostEqual(
            self.catalog.compute_switch_penalty(
                "math1_red_wuzhongxiang", "math1_red_wuzhongxiang"
            ),
            1.0,
        )

        # Mid-run switches return target route's switch_cost_efficiency
        self.assertAlmostEqual(
            self.catalog.compute_switch_penalty("math1_red_wuzhongxiang", "math1_blue_zhangyu"),
            0.88,
        )
        self.assertAlmostEqual(
            self.catalog.compute_switch_penalty("math1_blue_zhangyu", "math1_red_wuzhongxiang"),
            0.90,
        )
        self.assertAlmostEqual(
            self.catalog.compute_switch_penalty(
                "math1_red_wuzhongxiang", "math1_hybrid_wu_zhang_reinforce"
            ),
            0.94,
        )

        # Unknown source or target route must fail fast
        with self.assertRaises(KeyError):
            self.catalog.compute_switch_penalty("unknown_route", "math1_blue_zhangyu")
        with self.assertRaises(KeyError):
            self.catalog.compute_switch_penalty("math1_blue_zhangyu", "unknown_route")


class TestCurriculumValidators(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.kb = load_knowledge_base(DEFAULT_CARDS_DIR)
        cls.raw_catalog = json.loads(DEFAULT_MATH1_CURRICULA_PATH.read_text(encoding="utf-8"))

    def _load_mutated(self, payload: dict) -> CurriculumCatalog:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_file = Path(tmpdir) / "math1_routes.json"
            tmp_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            return load_math1_curricula(tmp_file, self.kb)

    def test_rejects_fabricated_node_id(self) -> None:
        bad = copy.deepcopy(self.raw_catalog)
        bad["routes"][0]["stages"]["foundation"][0]["node_id"] = "math1.calculus.fake_node_xyz"
        with self.assertRaises(CurriculumValidationError) as ctx:
            self._load_mutated(bad)
        self.assertIn("unknown node_id", str(ctx.exception))

    def test_rejects_non_math1_subject_node_id(self) -> None:
        bad = copy.deepcopy(self.raw_catalog)
        bad["routes"][0]["stages"]["sprint"][0]["node_id"] = "cs408.co.cache_eat"
        with self.assertRaises(CurriculumValidationError) as ctx:
            self._load_mutated(bad)
        self.assertIn("subject 'cs408'", str(ctx.exception))

    def test_rejects_main_route_missing_math1_node(self) -> None:
        bad = copy.deepcopy(self.raw_catalog)
        # Remove quadratic_forms (only appears once in blue reinforcement)
        bad["routes"][0]["stages"]["reinforcement"] = [
            item
            for item in bad["routes"][0]["stages"]["reinforcement"]
            if item["node_id"] != "math1.linear_algebra.quadratic_forms"
        ]
        with self.assertRaises(CurriculumValidationError) as ctx:
            self._load_mutated(bad)
        self.assertIn("math1.linear_algebra.quadratic_forms", str(ctx.exception))

    def test_rejects_duplicate_node_in_same_stage(self) -> None:
        bad = copy.deepcopy(self.raw_catalog)
        dup_item = copy.deepcopy(bad["routes"][0]["stages"]["foundation"][0])
        dup_item["order"] = 99
        bad["routes"][0]["stages"]["foundation"].append(dup_item)
        with self.assertRaises(ValidationError) as ctx:
            self._load_mutated(bad)
        self.assertIn("duplicate node_id", str(ctx.exception))

    def test_rejects_duplicate_route_id(self) -> None:
        bad = copy.deepcopy(self.raw_catalog)
        dup_route = copy.deepcopy(bad["routes"][0])
        bad["routes"].append(dup_route)
        with self.assertRaises(ValidationError) as ctx:
            self._load_mutated(bad)
        self.assertIn("Duplicate route_id", str(ctx.exception))

    def test_rejects_duplicate_drill_id(self) -> None:
        bad = copy.deepcopy(self.raw_catalog)
        dup_drill = copy.deepcopy(bad["drill_packs"][0])
        bad["drill_packs"].append(dup_drill)
        with self.assertRaises(ValidationError) as ctx:
            self._load_mutated(bad)
        self.assertIn("Duplicate drill_id", str(ctx.exception))

    def test_rejects_unknown_synergy_route_in_drill_pack(self) -> None:
        bad = copy.deepcopy(self.raw_catalog)
        bad["drill_packs"][0]["synergy_route_ids"].append("math1_ghost_route")
        with self.assertRaises(ValidationError) as ctx:
            self._load_mutated(bad)
        self.assertIn("unknown synergy route_id", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
