"""Math-I Pure Exam-Solving Mechanics Benchmark & Single-Exam Stepwise Rubric Trace.

Run:
    PYTHONPATH=engine python3 poc/poc4_math1_exam_strategy.py
"""

from __future__ import annotations

from spire_sim.dynamics import ExamYearDifficulty, get_candidate_preset
from spire_sim.exam import (
    EXAM_STRATEGIES,
    Math1ExamSolver,
    NodeMasteryInput,
    QuestionType,
    benchmark_math1_strategies,
    build_math1_mini_mock,
)
from spire_sim.knowledge import load_knowledge_base
from spire_sim.runner import RealisticPlanSpec, RealisticSimulator


def main() -> None:
    kb = load_knowledge_base()
    sim = RealisticSimulator(kb=kb)
    cand = get_candidate_preset("ordinary_fulltime")
    plan = RealisticPlanSpec(
        plan_id="red", title="武忠祥红开", math1_route_id="math1_red_wuzhongxiang"
    )
    _, snap = sim.run_range(cand, plan, school_id="zju_cs_11408", seed=2026)
    mastery_map = {
        nid: NodeMasteryInput(
            unlocked=st.unlocked,
            retrievability=st.retrievability,
            depth=st.depth,
            proficiency=st.proficiency,
        )
        for nid, st in snap.states.items()
    }

    print("=" * 102)
    print("Spire-11408-AI · 数学一「考试时」纯答题机制对比（同一考生 × 100 套全真卷 × 零情绪干扰）")
    print("=" * 102)
    for ydiff, label in (
        (ExamYearDifficulty.NORMAL.value, "常规难度年份"),
        (ExamYearDifficulty.HARD.value, "偶数年难题年"),
    ):
        stats = benchmark_math1_strategies(
            kb, mastery_map, exam_year_difficulty=ydiff, n_exams=100, base_seed=2026
        )
        print(f"\n[{label} · 100 场统计]")
        print(
            f"{'考场答题策略':<36} {'总均分±σ':>11} {'选择/50':>8} {'填空/30':>8} "
            f"{'大题/70':>8} {'回马枪+':>7} {'复查捡回+':>8} {'白卷场率':>7}"
        )
        print("-" * 102)
        for sid, s in stats.items():
            name = EXAM_STRATEGIES[sid].name
            band = f"{s['mean_total']:5.1f}±{s['std_total']:4.1f}"
            print(
                f"{name:<32} {band:>11} {s['mean_mcq']:>8.1f} {s['mean_fill']:>8.1f} "
                f"{s['mean_big']:>8.1f} {s['mean_comeback']:>+7.1f} {s['mean_review_fix']:>+8.1f} "
                f"{s['blank_exam_rate']:>6.1f}%"
            )

    # Single-Exam Detailed Walkthrough (Two-Pass + Rubric Steps + Pass 3 Verification)
    solver = Math1ExamSolver()
    paper = build_math1_mini_mock(kb, "final", seed=2026)
    trace = solver.solve_exam(paper, kb, mastery_map, "two_pass_disciplined", seed=2026)
    print("\n" + "=" * 102)
    print(
        f"单场实况拆解：{trace.strategy_name} | 总分 {trace.total_score:.0f}/150 "
        f"(选{trace.mcq_score:.0f} / 填{trace.fill_score:.0f} / 大{trace.big_score:.0f}) | "
        f"用时 {trace.time_used_minutes:.1f}/180m | 跳过 {trace.deferred_count} 题 | "
        f"回马枪 +{trace.comeback_recovered_points:.0f} | 复查捡回 +{trace.review_recovered_points:.0f}"
    )
    print("=" * 102)
    print("[解答大题 17-22 真实 4 步采分点明细]")
    for q in trace.questions:
        if q.q_type != QuestionType.BIG:
            continue
        tags = []
        if q.deferred_in_pass1:
            tags.append(f"二轮回马枪+{q.comeback_gain:.0f}")
        if q.review_fixed_gain > 0:
            tags.append(f"终场复查+{q.review_fixed_gain:.0f}")
        tag_str = f" [{' | '.join(tags)}]" if tags else ""
        print(f"  Q{q.num} ({q.node_id}) {q.awarded_score:.0f}/{q.max_score:.0f}分 | 耗时 {q.total_time_min:.1f}m{tag_str}")
        for st in q.rubric_steps:
            mark = "✓" if st.passed else "✗"
            fix = " [复查修正!]" if st.fixed_in_review else ""
            print(f"      {mark} {st.label:<26} {st.awarded_points:.0f}/{st.max_points:.0f}分  {st.note}{fix}")


if __name__ == "__main__":
    main()
