"""Unit tests for WS-2 FSRS forgetting dynamics and 5000x Monte Carlo engine."""

from __future__ import annotations

import time
import unittest
from pathlib import Path

from spire_sim.dynamics import (
    REFERENCE_SCHOOLS,
    NodeState,
    StrategyPreset,
    compute_retrievability,
    run_monte_carlo,
    san_efficiency_multiplier,
    simulate_40_weeks,
)
from spire_sim.knowledge import load_knowledge_base

DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "cards"


class TestDynamicsAndMonteCarlo(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.kb = load_knowledge_base(DATA_DIR)

    def test_fsrs_retrievability_monotonicity_and_bounds(self) -> None:
        self.assertEqual(compute_retrievability(0.0, 20.0), 1.0)
        self.assertEqual(compute_retrievability(10.0, 0.0), 0.0)
        r7 = compute_retrievability(7.0, 20.0)
        r28 = compute_retrievability(28.0, 20.0)
        r90 = compute_retrievability(90.0, 20.0)
        self.assertGreater(r7, r28)
        self.assertGreater(r28, r90)
        self.assertGreater(r90, 0.0)

    def test_san_efficiency_decreases_under_burnout(self) -> None:
        self.assertGreater(san_efficiency_multiplier(90.0), san_efficiency_multiplier(50.0))
        self.assertGreater(san_efficiency_multiplier(50.0), san_efficiency_multiplier(20.0))

    def test_monte_carlo_reproducibility_and_latency(self) -> None:
        states = {
            n.node_id: NodeState(
                node_id=n.node_id,
                unlocked=True,
                stability_days=40.0,
                retrievability=0.80,
                depth=0.75,
                proficiency=0.78,
            )
            for n in self.kb.nodes
        }
        school = REFERENCE_SCHOOLS["zju_cs_11408"]
        t0 = time.perf_counter()
        res1 = run_monte_carlo(self.kb, states, school, san=82.0, samples=5000, seed=1234)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        res2 = run_monte_carlo(self.kb, states, school, san=82.0, samples=5000, seed=1234)

        self.assertEqual(res1, res2)
        self.assertLess(elapsed_ms, 50.0, f"5000x MC took {elapsed_ms:.2f}ms >= 50ms")
        self.assertLessEqual(res1.p10, res1.p50)
        self.assertLessEqual(res1.p50, res1.p90)

    def test_spaced_review_beats_no_review_rush(self) -> None:
        rush = simulate_40_weeks(self.kb, StrategyPreset.NO_REVIEW_RUSH, seed=42)
        steady = simulate_40_weeks(self.kb, StrategyPreset.STEADY_RED, seed=42)
        gambler = simulate_40_weeks(self.kb, StrategyPreset.GAMBLER_CRAM, seed=42)

        self.assertEqual(len(steady.weeks), 40)
        self.assertLessEqual(steady.total_hours, 2500.0 + 1e-6)
        self.assertGreater(steady.final_mean_r, rush.final_mean_r + 0.10)
        self.assertGreater(steady.final_p50, rush.final_p50 + 25.0)
        self.assertGreater(steady.final_win_rate_zju, rush.final_win_rate_zju)
        # Gambler burns significantly more SAN than Steady
        self.assertLess(gambler.final_san, steady.final_san - 10.0)


if __name__ == "__main__":
    unittest.main()
