"""Unit & end-to-end tests for WS-4 40-week runner (v0.3.0), FSRS-5 calibration, Math1ExamSolver, and compact run_log.json."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from spire_sim.runner import (
    CompactRunLog,
    FortyWeekRunner,
    RunProfileId,
    save_run_log,
)


class TestFortyWeekRunner(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.runner = FortyWeekRunner()

    def test_steady_red_40_weeks_roundtrip_and_compact_size(self) -> None:
        log = self.runner.run(
            profile_id=RunProfileId.STEADY_RED,
            school_id="zju_cs_11408",
            seed=2026,
        )
        self.assertEqual(log.schema_version, "0.3.0")
        self.assertEqual(log.candidate_id, "ordinary_fulltime")
        self.assertEqual(log.exam_year_difficulty, "normal")
        self.assertEqual(log.math1_exam_strategy, "two_pass_disciplined")
        self.assertEqual(len(log.weeks), 40)
        self.assertEqual(len(log.summary.math1_mock_trajectory), 6)
        self.assertEqual(log.summary.math1_cards_unlocked, 26)
        self.assertEqual(log.final_exam.math1_trace.total_max_score, 150.0)
        self.assertEqual(log.final_exam.cs408_trace.total_max_score, 150.0)
        self.assertEqual(len(log.final_exam.math1_stems), 22)

        # Calibrated FSRS-5 realistic score band (NO 418+ inflation!)
        self.assertLess(log.summary.final_total_score, 405.0)
        self.assertGreaterEqual(log.summary.final_math1_score, 85.0)
        self.assertLessEqual(log.summary.final_math1_score, 140.0)

        # Math1SolvingTrace populated & synced with ExamTrace
        st = log.final_exam.math1_solving_trace
        self.assertIsNotNone(st)
        assert st is not None
        self.assertEqual(st.strategy_id, "two_pass_disciplined")
        self.assertAlmostEqual(
            log.final_exam.math1_trace.total_awarded_score,
            st.total_score,
            places=2,
        )
        self.assertAlmostEqual(
            sum(a.awarded_score for a in log.final_exam.math1_trace.attempts),
            log.final_exam.math1_trace.total_awarded_score,
            places=1,
        )
        self.assertLessEqual(st.time_used_minutes, 180.0 + 1e-6)

        with tempfile.TemporaryDirectory() as tmpdir:
            out = save_run_log(log, Path(tmpdir) / "steady.run_log.json")
            size_kb = out.stat().st_size / 1024.0
            self.assertLess(size_kb, 285.0, f"Compact run_log.json must stay <285KB, got {size_kb:.1f}KB")
            restored = CompactRunLog.model_validate_json(out.read_text(encoding="utf-8"))
            self.assertEqual(restored.run_id, log.run_id)
            self.assertEqual(restored.schema_version, "0.3.0")
            self.assertEqual(restored.summary.final_total_score, log.summary.final_total_score)

    def test_deterministic_reproducibility(self) -> None:
        log1 = self.runner.run(RunProfileId.BLUE_ZHANGYU, "hust_cs_11408", seed=777)
        log2 = self.runner.run(RunProfileId.BLUE_ZHANGYU, "hust_cs_11408", seed=777)
        self.assertEqual(log1.model_dump(), log2.model_dump())
        self.assertEqual(log1.math1_exam_strategy, "linear_stubborn")

    def test_planned_red_to_hybrid_route_switch(self) -> None:
        log = self.runner.run(RunProfileId.RED_TO_HYBRID, "zju_cs_11408", seed=2026)
        self.assertEqual(log.summary.route_switches, 1)
        self.assertEqual(log.math1_exam_strategy, "red_tricks_review")
        self.assertLess(log.summary.final_total_score, 405.0)
        w17 = log.weeks[16]
        self.assertIsNotNone(w17.route_switch)
        assert w17.route_switch is not None
        self.assertEqual(w17.route_switch.from_route, "math1_red_wuzhongxiang")
        self.assertEqual(w17.route_switch.to_route, "math1_hybrid_wu_zhang_reinforce")
        self.assertEqual(w17.active_math1_route, "math1_hybrid_wu_zhang_reinforce")

    def test_bayesian_calibration_and_pass_summary_on_all_math1_mocks(self) -> None:
        log = self.runner.run(RunProfileId.GAMBLER_TILT_SWITCH, "zju_cs_11408", seed=2026)
        self.assertEqual(log.math1_exam_strategy, "big_first_attack")
        mock_weeks = [w for w in log.weeks if w.mock_exam is not None]
        self.assertEqual(len(mock_weeks), 6)
        for w in mock_weeks:
            assert w.mock_exam is not None
            self.assertIsNotNone(w.mock_exam.calibration)
            self.assertGreater(len(w.mock_exam.highlights), 0)
            self.assertGreater(len(w.mock_exam.sheet_slots), 0)
            self.assertIsNotNone(w.mock_exam.pass_summary)
            assert w.mock_exam.pass_summary is not None
            self.assertEqual(w.mock_exam.pass_summary.strategy_id, "big_first_attack")
            self.assertGreaterEqual(len(w.mock_exam.pass_summary.big_rubrics), 3)
            for br in w.mock_exam.pass_summary.big_rubrics:
                if br.method in ("deferred_unsolved", "timeout_blank"):
                    self.assertEqual(len(br.steps), 0)
                else:
                    self.assertEqual(len(br.steps), 4)

    def test_year_difficulty_and_candidate_preset_support(self) -> None:
        log_hard = self.runner.run(
            RunProfileId.STEADY_RED,
            school_id="zju_cs_11408",
            seed=2026,
            exam_year_difficulty="hard",
            candidate_id="strong_math_985",
        )
        self.assertEqual(log_hard.exam_year_difficulty, "hard")
        self.assertEqual(log_hard.candidate_id, "strong_math_985")
        self.assertEqual(log_hard.summary.math1_cards_unlocked, 26)


if __name__ == "__main__":
    unittest.main()
