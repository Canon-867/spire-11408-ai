"""M0 Issue #2 (WS-2) PoC: 40-Week FSRS Forgetting + 2500h/SAN + 5000x Monte Carlo 985 Win-Rate.

Run:
    PYTHONPATH=engine python3 poc/poc1_fsrs_mc.py
"""

from __future__ import annotations

import time
from pathlib import Path

from spire_sim.dynamics import (
    REFERENCE_SCHOOLS,
    NodeState,
    StrategyPreset,
    run_monte_carlo,
    simulate_40_weeks,
)
from spire_sim.knowledge import load_knowledge_base
from spire_sim.schemas import Subject


def main() -> None:
    repo_root = Path(__file__).resolve().parents[1]
    kb = load_knowledge_base(repo_root / "data" / "cards")

    print("=" * 88)
    print("Spire-11408-AI · M0 验证①（#2）40周 FSRS + 2500h/SAN + 5000次蒙特卡洛胜率 PoC")
    print("=" * 88)
    print(
        f"加载真实地基知识库: {len(kb.nodes)} 节点 | "
        f"总分 {sum(n.exam_weight for n in kb.nodes):.1f} | "
        f"一轮开荒总工时 {sum(n.estimated_learn_hours for n in kb.nodes):.1f}h | "
        f"40周总预算上限 2500.0h"
    )
    print()

    # 1. Benchmark single 5000-sample Monte Carlo call
    sample_states = {
        n.node_id: NodeState(
            node_id=n.node_id,
            unlocked=True,
            stability_days=45.0,
            retrievability=0.82,
            depth=0.78,
            proficiency=0.80,
        )
        for n in kb.nodes
    }
    t0 = time.perf_counter()
    for i in range(10):
        run_monte_carlo(kb, sample_states, REFERENCE_SCHOOLS["zju_cs_11408"], samples=5000, seed=100 + i)
    avg_ms = (time.perf_counter() - t0) * 1000.0 / 10.0
    print(f"[性能基准] 单次 5000 次蒙特卡洛抽样平均耗时: {avg_ms:.2f} ms (目标 < 50 ms)\n")

    # 2. Simulate all 4 strategies over 40 weeks
    results = []
    for preset in (
        StrategyPreset.NO_REVIEW_RUSH,
        StrategyPreset.STEADY_RED,
        StrategyPreset.AGGRESSIVE_BLUE,
        StrategyPreset.GAMBLER_CRAM,
    ):
        results.append(simulate_40_weeks(kb, preset, seed=42, budget_hours_cap=2500.0))

    # 3. Print final comparison table
    print(
        f"{'策略流派':<22} {'工时':>6} {'解锁':>5} {'均R':>5} {'终SAN':>5} "
        f"{'P10/P50/P90':>17} {'浙大(372)':>9} {'华科(348)':>9}"
    )
    print("-" * 88)
    for r in results:
        band = f"{r.final_p10:.0f}/{r.final_p50:.0f}/{r.final_p90:.0f}"
        print(
            f"{r.config_name:<20} {r.total_hours:>6.0f} {r.final_unlocked:>4}/78 "
            f"{r.final_mean_r:>5.2f} {r.final_san:>5.1f} {band:>17} "
            f"{r.final_win_rate_zju * 100:>8.1f}% {r.final_win_rate_hust * 100:>8.1f}%"
        )

    print("\n[四科终局预测均值对比（政治/英一/数一/408）]")
    for r in results:
        sm = r.final_subject_means
        print(
            f"  - {r.config_name:<20}: "
            f"政治 {sm[Subject.POLITICS]:>5.1f} | 英一 {sm[Subject.ENG1]:>5.1f} | "
            f"数一 {sm[Subject.MATH1]:>5.1f} | 408 {sm[Subject.CS408]:>5.1f}  "
            f"(合计 {sum(sm.values()):>5.1f})"
        )

    print("\n[关键周次浙大胜率轨迹（W8 / W16 / W24 / W32 / W40）]")
    checkpoints = [8, 16, 24, 32, 40]
    header = f"{'策略流派':<22}" + "".join(f"{f'W{w}':>10}" for w in checkpoints)
    print(header)
    print("-" * len(header))
    for r in results:
        row = f"{r.config_name:<20}"
        for w in checkpoints:
            wt = r.weeks[w - 1]
            row += f"{wt.win_rate_zju * 100:>9.1f}%"
        print(row)


if __name__ == "__main__":
    main()
