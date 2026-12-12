"""CLI entry point for running 40-week 11408 simulations, Same-Seed Arenas, and exporting Markdown reports.

Usage:
    PYTHONPATH=engine python3 -m spire_sim.runner.cli --school zju_cs_11408 --seed 2026 --year-difficulty normal --arena --export-md
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path

from spire_sim.runner.arena import run_arena_comparison, save_arena_bundle
from spire_sim.runner.engine import FortyWeekRunner, save_run_log
from spire_sim.runner.models import RunProfileId
from spire_sim.runner.report_export import (
    render_arena_markdown_report,
    render_markdown_battle_report,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run 40-week 11408 Kaoyan AI simulations and Same-Seed Arenas."
    )
    parser.add_argument("--school", default="zju_cs_11408", help="Target 985 school_id")
    parser.add_argument("--seed", type=int, default=2026, help="Deterministic RNG seed")
    parser.add_argument(
        "--year-difficulty",
        choices=["easy", "normal", "hard"],
        default="normal",
        help="Exam year difficulty (odd=easy, normal, even=hard)",
    )
    parser.add_argument(
        "--candidate",
        default=None,
        help="Candidate preset ID (default: ordinary_fulltime)",
    )
    parser.add_argument(
        "--profiles",
        nargs="+",
        default=[
            RunProfileId.STEADY_RED.value,
            RunProfileId.BLUE_ZHANGYU.value,
            RunProfileId.RED_TO_HYBRID.value,
            RunProfileId.GAMBLER_TILT_SWITCH.value,
        ],
        help="Run profiles to simulate",
    )
    parser.add_argument(
        "--arena",
        action="store_true",
        help="Run Same-Seed Multi-Archetype Arena comparison and save ArenaComparisonBundle JSON",
    )
    parser.add_argument(
        "--export-md",
        action="store_true",
        help="Export Chinese Markdown battle reports (*.report.md)",
    )
    parser.add_argument("--out", default="runs", help="Output directory for *.run_log.json / reports")
    args = parser.parse_args(argv)

    runner = FortyWeekRunner()
    out_dir = Path(args.out)

    print("=" * 100)
    print(
        f"Spire-11408-AI · 40周三幕主循环跑局 | 目标: {args.school} | "
        f"难度: {args.year_difficulty} | seed={args.seed}"
    )
    print("=" * 100)
    print(
        f"{'路线流派':<22} {'耗时':>6} {'换轨':>4} {'事件':>4} {'考前胜率':>8} "
        f"{'数一初试':>8} {'408初试':>8} {'总分':>7} {'结果':>6} {'日志体积':>9}"
    )
    print("-" * 100)

    if args.arena:
        t0 = time.perf_counter()
        arena = run_arena_comparison(
            school_id=args.school,
            seed=args.seed,
            exam_year_difficulty=args.year_difficulty,
            profiles=args.profiles,
            candidate_id=args.candidate,
            runner=runner,
        )
        total_ms = (time.perf_counter() - t0) * 1000.0
        for log in arena.runs:
            out_path = save_run_log(log, out_dir / f"{log.run_id}.run_log.json")
            size_kb = out_path.stat().st_size / 1024.0
            s = log.summary
            verdict = "录取✓" if s.admitted else "落榜✗"
            print(
                f"{log.profile_name:<20} {total_ms / len(arena.runs):>5.0f}ms {s.route_switches:>4} "
                f"{s.events_triggered:>4} {s.pre_exam_win_rate * 100:>7.1f}% {s.final_math1_score:>7.0f} "
                f"{s.final_cs408_score:>7.0f} {s.final_total_score:>7.1f} {verdict:>6} {size_kb:>7.1f} KB"
            )
            traj = " -> ".join(f"W{w}:{sc:.0f}/{mx:.0f}" for w, sc, mx in s.math1_mock_trajectory)
            print(f"   数学一模考轨迹: {traj}")
            if args.export_md:
                md_path = out_dir / f"{log.run_id}.report.md"
                md_path.write_text(render_markdown_battle_report(log), encoding="utf-8")

        arena_path = save_arena_bundle(arena, out_dir / f"{arena.bundle_id}.arena.json")
        print("-" * 100)
        print(f"同种子竞技榜已保存: {arena_path} (当年抽取线: {arena.target_total_cutoff:.1f})")
        for row in arena.leaderboard:
            badge = "录取✓" if row.admitted else "落榜✗"
            print(
                f"  #{row.rank} {row.profile_name:<20} | 总分 {row.final_total_score:>5.1f} "
                f"(数一 {row.final_math1_score:>3.0f} / 408 {row.final_cs408_score:>3.0f}) | "
                f"胜率 {row.pre_exam_win_rate * 100:>5.1f}% | SAN {row.final_san:>5.1f} | {badge}"
            )
        for note in arena.comparison_notes:
            print(f"  * {note}")
        if args.export_md:
            arena_md_path = out_dir / f"{arena.bundle_id}.report.md"
            arena_md_path.write_text(render_arena_markdown_report(arena), encoding="utf-8")
            print(f"竞技战报已导出: {arena_md_path}")
    else:
        for pid_str in args.profiles:
            t0 = time.perf_counter()
            log = runner.run(
                profile_id=pid_str,
                school_id=args.school,
                seed=args.seed,
                exam_year_difficulty=args.year_difficulty,
                candidate_id=args.candidate,
            )
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            out_path = save_run_log(log, out_dir / f"{log.run_id}.run_log.json")
            size_kb = out_path.stat().st_size / 1024.0
            s = log.summary
            verdict = "录取✓" if s.admitted else "落榜✗"
            print(
                f"{log.profile_name:<20} {elapsed_ms:>5.0f}ms {s.route_switches:>4} "
                f"{s.events_triggered:>4} {s.pre_exam_win_rate * 100:>7.1f}% {s.final_math1_score:>7.0f} "
                f"{s.final_cs408_score:>7.0f} {s.final_total_score:>7.1f} {verdict:>6} {size_kb:>7.1f} KB"
            )
            traj = " -> ".join(f"W{w}:{sc:.0f}/{mx:.0f}" for w, sc, mx in s.math1_mock_trajectory)
            print(f"   数学一模考轨迹: {traj}")
            for hl in s.highlights:
                print(f"   高光: {hl}")
            if args.export_md:
                md_path = out_dir / f"{log.run_id}.report.md"
                md_path.write_text(render_markdown_battle_report(log), encoding="utf-8")

    print("=" * 100)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
