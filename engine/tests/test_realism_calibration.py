"""Real-world calibration redline tests for FSRS-5, CandidateProfile realism, and Human What-If."""

from __future__ import annotations

import unittest

from spire_sim.dynamics import (
    ExamYearDifficulty,
    fsrs5_initial_stability,
    fsrs5_next_difficulty,
    fsrs5_next_stability,
    fsrs5_retrievability,
    get_candidate_preset,
)
from spire_sim.runner import RealisticPlanSpec, RealisticSimulator
from spire_sim.schemas import Subject


class TestRealismCalibration(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.sim = RealisticSimulator()
        cls.red_plan = RealisticPlanSpec(
            plan_id="red", title="红开", math1_route_id="math1_red_wuzhongxiang"
        )
        cls.blue_plan = RealisticPlanSpec(
            plan_id="blue", title="蓝开", math1_route_id="math1_blue_zhangyu"
        )

    def test_fsrs5_academic_monotonicity_and_spacing_effect(self) -> None:
        # Initial stability strictly increases with rating 1 < 2 < 3 < 4
        s_vals = [fsrs5_initial_stability(g) for g in (1, 2, 3, 4)]
        self.assertEqual(s_vals, sorted(s_vals))
        self.assertLess(s_vals[0], s_vals[3])

        # Lapse (G=1) reduces stability; recall (G=3/4) increases stability
        s_lapse = fsrs5_next_stability(5.0, 20.0, 0.45, rating=1)
        s_good_high_r = fsrs5_next_stability(5.0, 20.0, 0.92, rating=3)
        s_good_med_r = fsrs5_next_stability(5.0, 20.0, 0.72, rating=3)
        self.assertLess(s_lapse, 20.0)
        self.assertGreater(s_good_high_r, 20.0)
        # Spacing effect: recalling at lower R (0.72) yields bigger stability jump than at R=0.92
        self.assertGreater(s_good_med_r, s_good_high_r)

        # Difficulty stays bounded in [1, 10]
        self.assertGreaterEqual(fsrs5_next_difficulty(1.0, 4), 1.0)
        self.assertLessEqual(fsrs5_next_difficulty(10.0, 1), 10.0)
        self.assertAlmostEqual(fsrs5_retrievability(0.0, 10.0), 1.0)

    def test_no_score_inflation_for_ordinary_fulltime_candidate(self) -> None:
        cand = get_candidate_preset("ordinary_fulltime")
        out_red, _ = self.sim.run_range(cand, self.red_plan, school_id="zju_cs_11408", seed=2026)
        out_blue, _ = self.sim.run_range(cand, self.blue_plan, school_id="zju_cs_11408", seed=2026)

        # Realistic 2300h ordinary student lands in authentic 11408 bands (NOT inflated 418+!)
        self.assertGreaterEqual(out_red.math1_expected_score, 102.0)
        self.assertLessEqual(out_red.math1_expected_score, 128.0)
        self.assertGreaterEqual(out_red.p50_total, 345.0)
        self.assertLessEqual(out_red.p50_total, 392.0)

        self.assertGreaterEqual(out_blue.math1_expected_score, 100.0)
        self.assertLessEqual(out_blue.math1_expected_score, 128.0)

    def test_passive_video_trap_heavily_underperforms_active_practice(self) -> None:
        normal = get_candidate_preset("ordinary_fulltime")
        trapped = get_candidate_preset("passive_video_trap")
        out_norm, _ = self.sim.run_range(normal, self.red_plan, school_id="hust_cs_11408", seed=2026)
        out_trap, _ = self.sim.run_range(trapped, self.red_plan, school_id="hust_cs_11408", seed=2026)

        # Same hours & foundation, 75% video vs 35% video must produce a stark realistic score gap!
        self.assertGreater(out_norm.math1_expected_score - out_trap.math1_expected_score, 14.0)
        self.assertGreater(out_norm.p50_total - out_trap.p50_total, 28.0)

    def test_foundation_by_route_fit_red_for_weak_blue_for_strong_hard_year(self) -> None:
        # Weak foundation: Red route beats Blue route clearly
        weak = get_candidate_preset("weak_cross_major")
        weak_red, _ = self.sim.run_range(
            weak, self.red_plan, exam_year_difficulty=ExamYearDifficulty.NORMAL, seed=2026
        )
        weak_blue, _ = self.sim.run_range(
            weak, self.blue_plan, exam_year_difficulty=ExamYearDifficulty.NORMAL, seed=2026
        )
        self.assertGreater(weak_red.math1_expected_score, weak_blue.math1_expected_score + 2.0)

        # Strong math foundation in a HARD even year: Blue route's depth advantage beats Red!
        strong = get_candidate_preset("strong_math_985")
        strong_red_hard, _ = self.sim.run_range(
            strong, self.red_plan, exam_year_difficulty=ExamYearDifficulty.HARD, seed=2026
        )
        strong_blue_hard, _ = self.sim.run_range(
            strong, self.blue_plan, exam_year_difficulty=ExamYearDifficulty.HARD, seed=2026
        )
        self.assertGreater(strong_blue_hard.math1_mean_depth, strong_red_hard.math1_mean_depth)
        self.assertGreaterEqual(strong_blue_hard.math1_expected_score, strong_red_hard.math1_expected_score)

    def test_human_copilot_what_if_quantifies_habit_fix_gain(self) -> None:
        trapped = get_candidate_preset("passive_video_trap")
        _, snap_w24 = self.sim.run_range(
            trapped, self.red_plan, school_id="hust_cs_11408", start_week=1, end_week=24, seed=2026
        )
        report = self.sim.run_what_if(
            candidate=trapped,
            current_snapshot=snap_w24,
            school_id="hust_cs_11408",
            past_mock_observations=[(Subject.MATH1, 74.0, 88.0, 120.0)],
            plans=[
                RealisticPlanSpec(
                    plan_id="keep_video",
                    title="继续看课",
                    math1_route_id="math1_red_wuzhongxiang",
                    override_passive_video_ratio=0.75,
                ),
                RealisticPlanSpec(
                    plan_id="switch_active",
                    title="改为75%刷题",
                    math1_route_id="math1_red_wuzhongxiang",
                    override_passive_video_ratio=0.25,
                ),
            ],
            seed=2026,
        )
        self.assertLess(report.calibrated_biases[Subject.MATH1], 0.0)
        self.assertEqual(len(report.urgent_math1_reviews), 5)
        self.assertEqual(report.recommended_plan_id, "switch_active")
        by_id = {o.plan_id: o for o in report.plan_outcomes}
        self.assertGreater(
            by_id["switch_active"].p50_total - by_id["keep_video"].p50_total,
            15.0,
        )


if __name__ == "__main__":
    unittest.main()
