"""Math-I Realism Calibration Backtest & Human Copilot What-If Demo.

Run:
    PYTHONPATH=engine python3 poc/poc3_math1_realism_backtest.py
"""

from __future__ import annotations

from spire_sim.dynamics import ExamYearDifficulty, get_candidate_preset
from spire_sim.runner import RealisticPlanSpec, RealisticSimulator
from spire_sim.schemas import Subject


def main() -> None:
    sim = RealisticSimulator()

    red_plan = RealisticPlanSpec(
        plan_id="red_wu", title="武忠祥红开", math1_route_id="math1_red_wuzhongxiang"
    )
    blue_plan = RealisticPlanSpec(
        plan_id="blue_zy", title="张宇30讲蓝开", math1_route_id="math1_blue_zhangyu"
    )
    hybrid_plan = RealisticPlanSpec(
        plan_id="hybrid_wz",
        title="武基张强(W17切换)",
        math1_route_id="math1_red_wuzhongxiang",
        planned_switch_week=17,
        planned_switch_route="math1_hybrid_wu_zhang_reinforce",
    )

    print("=" * 98)
    print("Spire-11408-AI · 数学一真实性回测校验（CandidateProfile 解耦 + 标准 FSRS-5 + 大小年）")
    print("=" * 98)
    print(
        f"{'考生画像 × 路线 × 年份难度':<40} {'总工时':>6} {'数一(D/P)':>11} "
        f"{'数一均':>6} {'408均':>6} {'P50总分':>7} {'浙大':>7} {'华科':>7}"
    )
    print("-" * 98)

    cases = [
        ("ordinary_fulltime", red_plan, ExamYearDifficulty.NORMAL, "普通脱产 × 红开 × 常规年"),
        ("ordinary_fulltime", blue_plan, ExamYearDifficulty.NORMAL, "普通脱产 × 蓝开 × 常规年"),
        ("ordinary_fulltime", hybrid_plan, ExamYearDifficulty.NORMAL, "普通脱产 × 武基张强 × 常规年"),
        ("passive_video_trap", red_plan, ExamYearDifficulty.NORMAL, "虚假努力(75%看课) × 红开 × 常规年"),
        ("weak_cross_major", red_plan, ExamYearDifficulty.NORMAL, "跨考弱基础 × 红开 × 常规年"),
        ("weak_cross_major", blue_plan, ExamYearDifficulty.NORMAL, "跨考弱基础 × 蓝开 × 常规年"),
        ("strong_math_985", red_plan, ExamYearDifficulty.HARD, "985强数学 × 红开 × 偶数年难题"),
        ("strong_math_985", blue_plan, ExamYearDifficulty.HARD, "985强数学 × 蓝开 × 偶数年难题"),
        ("campus_junior_busy", red_plan, ExamYearDifficulty.NORMAL, "在校大三(含期末周) × 红开 × 常规年"),
    ]

    for cand_id, plan, ydiff, label in cases:
        cand = get_candidate_preset(cand_id)
        out_zju, _ = sim.run_range(
            cand, plan, school_id="zju_cs_11408", exam_year_difficulty=ydiff, seed=2026
        )
        out_hust, _ = sim.run_range(
            cand, plan, school_id="hust_cs_11408", exam_year_difficulty=ydiff, seed=2026
        )
        dp = f"{out_zju.math1_mean_depth:.2f}/{out_zju.math1_mean_prof:.2f}"
        print(
            f"{label:<36} {out_zju.total_hours_spent:>6.0f}h {dp:>11} "
            f"{out_zju.math1_expected_score:>6.1f} {out_zju.cs408_expected_score:>6.1f} "
            f"{out_zju.p50_total:>7.1f} {out_zju.win_rate*100:>6.1f}% {out_hust.win_rate*100:>6.1f}%"
        )

    # Human Copilot What-If Demo: A video-heavy student wakes up at W24 (September)!
    print("\n" + "=" * 98)
    print("Human Copilot 真人沙盘推演示例：W24（9月）虚假努力考生醒悟后的 What-If 分叉对比（目标：华科）")
    print("=" * 98)
    trapped = get_candidate_preset("passive_video_trap")
    _, snap_w24 = sim.run_range(
        trapped, red_plan, school_id="hust_cs_11408", start_week=1, end_week=24, seed=2026
    )
    report = sim.run_what_if(
        candidate=trapped,
        current_snapshot=snap_w24,
        school_id="hust_cs_11408",
        exam_year_difficulty=ExamYearDifficulty.NORMAL,
        past_mock_observations=[(Subject.MATH1, 74.0, 88.0, 120.0)],  # 9月真题模考被现实打脸
        plans=[
            RealisticPlanSpec(
                plan_id="keep_watching",
                title="A. 维持原状（继续 75% 倍速看网课）",
                math1_route_id="math1_red_wuzhongxiang",
                override_passive_video_ratio=0.75,
            ),
            RealisticPlanSpec(
                plan_id="switch_active_drill",
                title="B. 痛改前非（压到 25% 看课 + 75% 独立刷题复盘）",
                math1_route_id="math1_red_wuzhongxiang",
                override_passive_video_ratio=0.25,
            ),
            RealisticPlanSpec(
                plan_id="active_plus_drop_rare",
                title="C. 75% 刷题 + 战略放弃数一极难压轴转保 408",
                math1_route_id="math1_red_wuzhongxiang",
                override_passive_video_ratio=0.25,
                abandon_hard_math_nodes=True,
            ),
        ],
        seed=2026,
    )
    print(
        f"W24 贝叶斯模考校准后数学偏移: {report.calibrated_biases[Subject.MATH1]:+.1f} 分 | "
        f"当前 Top-3 最急需复习数一节点:"
    )
    for a in report.urgent_math1_reviews[:3]:
        print(f"  - {a.title} (权重 {a.exam_weight:.1f}, 当前 R={a.retrievability:.2f})")
    print()
    for o in report.plan_outcomes:
        tag = "★ 推荐" if o.plan_id == report.recommended_plan_id else "      "
        print(
            f"  {tag} {o.title:<44} | 数一 {o.math1_expected_score:>5.1f} | "
            f"408 {o.cs408_expected_score:>5.1f} | P50 {o.p50_total:>5.1f} | 华科胜率 {o.win_rate*100:>5.1f}%"
        )


if __name__ == "__main__":
    main()
