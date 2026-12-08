"""CLI entry point for running 40-week 11408 simulations and exporting compact run_log.json files.

Usage:
    PYTHONPATH=engine python3 -m spire_sim.runner.cli --school zju_cs_11408 --seed 2026
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path

from spire_sim.runner.engine import FortyWeekRunner, save_run_log
from spire_sim.runner.models import RunProfileId


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run 40-week 11408 Kaoyan AI simulations.")
    parser.add_argument("--school", default="zju_cs_11408", help="Target 985 school_id")
    parser.add_argument("--seed", type=int, default=2026, help="Deterministic RNG seed")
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
    parser.add_argument("--out", default="runs", help="Output directory for *.run_log.json")
    args = parser.parse_args(argv)

    runner = FortyWeekRunner()
    out_dir = Path(args.out)

    print("=" * 94)
    print(f"Spire-11408-AI · 40周三幕主循环跑局（优先数学一闭环）| 目标: {args.school} | seed={args.seed}")
    print("=" * 94)
    print(
        f"{'路线流派':<22} {'耗时':>6} {'换轨':>4} {'考前胜率':>8} "
        f"{'数一初试':>8} {'408初试':>8} {'总分':>7} {'结果':>6} {'日志体积':>9}"
    )
    print("-" * 94)

    for pid_str in args.profiles:
        t0 = time.perf_counter()
        log = runner.run(profile_id=pid_str, school_id=args.school, seed=args.seed)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        out_path = save_run_log(log, out_dir / f"{log.run_id}.run_log.json")
        size_kb = out_path.stat().st_size / 1024.0
        s = log.summary
        verdict = "录取✓" if s.admitted else "落榜✗"
        print(
            f"{log.profile_name:<20} {elapsed_ms:>5.0f}ms {s.route_switches:>4} "
            f"{s.pre_exam_win_rate*100:>7.1f}% {s.final_math1_score:>7.0f} "
            f"{s.final_cs408_score:>7.0f} {s.final_total_score:>7.1f} {verdict:>6} {size_kb:>7.1f} KB"
        )
        traj = " -> ".join(f"W{w}:{sc:.0f}/{mx:.0f}" for w, sc, mx in s.math1_mock_trajectory)
        print(f"   数学一模考轨迹: {traj}")
        for hl in s.highlights:
            print(f"   高光: {hl}")
    print("=" * 94)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
