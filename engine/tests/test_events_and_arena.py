"""Tests for WS-4 Issues #12 & #14: 24+ Kaoyan Random Events, Same-Seed Arena, and Markdown Battle Reports."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from spire_sim.runner import (
    DEFAULT_EVENTS_PATH,
    FortyWeekRunner,
    RunProfileId,
    load_events,
    render_arena_markdown_report,
    render_markdown_battle_report,
    run_arena_comparison,
    schedule_run_events,
)
from spire_sim.schemas import Act, Archetype


class TestEventsAndArena(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.catalog = load_events()
        cls.runner = FortyWeekRunner()

    def test_events_catalog_has_36_plus_period_events_and_no_relics_potions(self) -> None:
        self.assertGreaterEqual(len(self.catalog), 36)
        ids = [ev.event_id for ev in self.catalog.events]
        self.assertEqual(len(ids), len(set(ids)), "Duplicate event_id found in events.json")

        # Covers all 3 Acts cleanly
        act_counts = {
            act: len(self.catalog.events_for_act(act))
            for act in (Act.ACT1_FOUNDATION, Act.ACT2_REINFORCEMENT, Act.ACT3_SPRINT)
        }
        self.assertGreaterEqual(act_counts[Act.ACT1_FOUNDATION], 8)
        self.assertGreaterEqual(act_counts[Act.ACT2_REINFORCEMENT], 12)
        self.assertGreaterEqual(act_counts[Act.ACT3_SPRINT], 12)

        # Covers all 8 calendar periods across March -> December
        expected_periods = [
            "p1_march_launch",
            "p2_late_spring_finals",
            "p3_summer_heat",
            "p4_sept_syllabus_prereg",
            "p5_oct_reg_past_papers",
            "p6_nov_confirm_mocks",
            "p7_early_dec_cram",
            "p8_final_week_eve",
        ]
        for pid in expected_periods:
            evs = self.catalog.events_for_period(pid)
            self.assertGreaterEqual(len(evs), 4, f"Period {pid} should have >=4 events")

        # Zero relics / potions / monsters anywhere in events.json
        raw_text = Path(DEFAULT_EVENTS_PATH).read_text(encoding="utf-8").lower()
        for forbidden in ("遗物", "relic", "药水", "potion", "怪物", "卡通人物"):
            self.assertNotIn(forbidden, raw_text, f"Forbidden token '{forbidden}' found in events.json")

        # Check all choices have strictly 3 distinct tactical options and valid archetype weights
        raw_json = json.loads(raw_text)
        self.assertGreaterEqual(len(raw_json["events"]), 36)
        for ev in self.catalog.events:
            self.assertEqual(len(ev.choices), 3, f"{ev.event_id} must have 3 choices")
            self.assertTrue(ev.period_id and ev.period_label and ev.calendar_month)
            for ch in ev.choices:
                for arch in (Archetype.STEADY, Archetype.GAMBLER, Archetype.ANXIOUS):
                    self.assertIn(arch, ch.archetype_weights)

    def test_deterministic_event_schedule_and_per_run_triggers(self) -> None:
        sched1 = schedule_run_events(self.catalog, seed=2026)
        sched2 = schedule_run_events(self.catalog, seed=2026)
        self.assertEqual(list(sched1.keys()), list(sched2.keys()))
        self.assertGreaterEqual(len(sched1), 5)
        self.assertLessEqual(len(sched1), 7)

        # Verify spacing >= 2 weeks and all 3 acts represented cleanly
        for s in (42, 2026, 777):
            sched = schedule_run_events(
                self.catalog,
                seed=s,
                exam_year_difficulty="hard",
                candidate_id="campus_junior_busy",
            )
            weeks = sorted(sched.keys())
            self.assertGreaterEqual(len(weeks), 6)
            for a, b in zip(weeks, weeks[1:]):
                self.assertGreaterEqual(b - a, 2, f"Events too close at seed={s}: W{a}, W{b}")

        log = self.runner.run(RunProfileId.STEADY_RED, "zju_cs_11408", seed=2026)
        week_events = [w.event for w in log.weeks if w.event is not None]
        self.assertGreaterEqual(len(week_events), 5)
        self.assertEqual(len(week_events), log.summary.events_triggered)
        self.assertTrue(all(ev.period_id and ev.period_label and ev.calendar_month for ev in week_events))
        self.assertEqual(
            len({ev.event_id for ev in week_events}),
            len(week_events),
            "Triggered events within a single run must be unique",
        )

    def test_same_seed_arena_produces_clear_archetype_differentiation(self) -> None:
        arena1 = run_arena_comparison(
            school_id="hust_cs_11408",
            seed=2026,
            exam_year_difficulty="normal",
            runner=self.runner,
        )
        arena2 = run_arena_comparison(
            school_id="hust_cs_11408",
            seed=2026,
            exam_year_difficulty="normal",
            runner=self.runner,
        )
        self.assertEqual(arena1.model_dump(), arena2.model_dump())
        self.assertEqual(len(arena1.runs), 4)
        self.assertEqual(len(arena1.leaderboard), 4)
        self.assertEqual([e.rank for e in arena1.leaderboard], [1, 2, 3, 4])

        # Exact same target cutoff, same Math-I final paper stems, and same weekly event IDs
        cutoffs = {r.final_exam.target_total_cutoff for r in arena1.runs}
        self.assertEqual(len(cutoffs), 1)
        stems_list = [r.final_exam.math1_stems for r in arena1.runs]
        for st in stems_list[1:]:
            self.assertEqual(st, stems_list[0])
        ev_schedules = [
            [w.event.event_id if w.event else None for w in r.weeks] for r in arena1.runs
        ]
        for sch in ev_schedules[1:]:
            self.assertEqual(sch, ev_schedules[0])

        # All 4 runs stay < 285 KB when serialized
        for r in arena1.runs:
            kb = len(r.model_dump_json(indent=None).encode("utf-8")) / 1024.0
            self.assertLess(kb, 285.0, f"{r.profile_id.value} exceeded 285KB: {kb:.1f}KB")

        # Archetype differentiation checks
        by_id = {r.profile_id: r for r in arena1.runs}
        steady = by_id[RunProfileId.STEADY_RED]
        hybrid = by_id[RunProfileId.RED_TO_HYBRID]
        anxious = by_id[RunProfileId.BLUE_ZHANGYU]
        gambler = by_id[RunProfileId.GAMBLER_TILT_SWITCH]

        self.assertGreater(steady.summary.final_san, anxious.summary.final_san + 20.0)
        self.assertGreater(steady.summary.final_san, gambler.summary.final_san + 20.0)
        self.assertGreater(hybrid.summary.final_total_score, gambler.summary.final_total_score + 20.0)
        self.assertGreater(hybrid.summary.final_total_score, anxious.summary.final_total_score + 15.0)
        self.assertGreater(steady.summary.pre_exam_win_rate, anxious.summary.pre_exam_win_rate)
        self.assertGreater(steady.summary.pre_exam_win_rate, gambler.summary.pre_exam_win_rate)

        # Distinct tactical choices made across steady vs anxious vs gambler on same-seed events
        steady_picks = {w.week: w.event.choice_id for w in steady.weeks if w.event is not None}
        anxious_picks = {w.week: w.event.choice_id for w in anxious.weeks if w.event is not None}
        gambler_picks = {w.week: w.event.choice_id for w in gambler.weeks if w.event is not None}
        self.assertNotEqual(steady_picks, anxious_picks)
        self.assertNotEqual(steady_picks, gambler_picks)
        self.assertNotEqual(anxious_picks, gambler_picks)

    def test_markdown_battle_reports_render_complete_sections(self) -> None:
        arena = run_arena_comparison(
            school_id="zju_cs_11408",
            seed=2026,
            exam_year_difficulty="hard",
            runner=self.runner,
        )
        hybrid_log = next(r for r in arena.runs if r.profile_id == RunProfileId.RED_TO_HYBRID)

        single_md = render_markdown_battle_report(hybrid_log)
        for expected_fragment in (
            hybrid_log.profile_name,
            "math1_hybrid_wu_zhang_reinforce",
            "W8",
            "W38",
            "数学（一）",
            "408 计算机专业基础",
            "IRT 能力 θ / 门槛 b",
            "Q17",
            "Q22",
        ):
            self.assertIn(expected_fragment, single_md)

        arena_md = render_arena_markdown_report(arena)
        for expected_fragment in (
            "同种子多流派竞技战报",
            "浙江大学",
            "#1",
            "#4",
            "六阶段数学一 Mini-Mock",
            "同局随机事件",
            "竞技复盘结论",
        ):
            self.assertIn(expected_fragment, arena_md)


if __name__ == "__main__":
    unittest.main()
