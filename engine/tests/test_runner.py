"""Unit & end-to-end tests for WS-4 40-week runner, route switching, Bayesian mocks, and compact run_log.json."""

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
        self.assertEqual(len(log.weeks), 40)
        self.assertEqual(len(log.summary.math1_mock_trajectory), 6)
        self.assertEqual(log.summary.math1_cards_unlocked, 26)
        self.assertEqual(log.final_exam.math1_trace.total_max_score, 150.0)
        self.assertEqual(log.final_exam.cs408_trace.total_max_score, 150.0)
        self.assertEqual(len(log.final_exam.math1_stems), 22)

        with tempfile.TemporaryDirectory() as tmpdir:
            out = save_run_log(log, Path(tmpdir) / "steady.run_log.json")
            size_kb = out.stat().st_size / 1024.0
            self.assertLess(size_kb, 300.0, f"Compact run_log.json should stay <300KB, got {size_kb:.1f}KB")
            restored = CompactRunLog.model_validate_json(out.read_text(encoding="utf-8"))
            self.assertEqual(restored.run_id, log.run_id)
            self.assertEqual(restored.summary.final_total_score, log.summary.final_total_score)

    def test_deterministic_reproducibility(self) -> None:
        log1 = self.runner.run(RunProfileId.BLUE_ZHANGYU, "hust_cs_11408", seed=777)
        log2 = self.runner.run(RunProfileId.BLUE_ZHANGYU, "hust_cs_11408", seed=777)
        self.assertEqual(log1.model_dump(), log2.model_dump())

    def test_planned_red_to_hybrid_route_switch(self) -> None:
        log = self.runner.run(RunProfileId.RED_TO_HYBRID, "zju_cs_11408", seed=2026)
        self.assertEqual(log.summary.route_switches, 1)
        w17 = log.weeks[16]
        self.assertIsNotNone(w17.route_switch)
        self.assertEqual(w17.route_switch.from_route, "math1_red_wuzhongxiang")
        self.assertEqual(w17.route_switch.to_route, "math1_hybrid_wu_zhang_reinforce")
        self.assertEqual(w17.active_math1_route, "math1_hybrid_wu_zhang_reinforce")

    def test_bayesian_calibration_fires_on_all_math1_mocks(self) -> None:
        log = self.runner.run(RunProfileId.GAMBLER_TILT_SWITCH, "zju_cs_11408", seed=2026)
        mock_weeks = [w for w in log.weeks if w.mock_exam is not None]
        self.assertEqual(len(mock_weeks), 6)
        for w in mock_weeks:
            self.assertIsNotNone(w.mock_exam.calibration)
            self.assertGreater(len(w.mock_exam.highlights), 0)
            self.assertGreater(len(w.mock_exam.sheet_slots), 0)


if __name__ == "__main__":
    unittest.main()
