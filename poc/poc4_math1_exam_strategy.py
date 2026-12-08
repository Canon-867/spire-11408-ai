"""Math-I Pure Exam-Solving Mechanics Benchmark & Single-Exam Stepwise Rubric Trace.

Run:
    PYTHONPATH=engine python3 poc/poc4_math1_exam_strategy.py
"""

from __future__ import annotations

from spire_sim.dynamics import ExamYearDifficulty, get_candidate_preset
from spire_sim.exam import (
    EXAM_STRATEGIES,
    ExamQuestionSlot,
    Math1ExamSolver,
    NodeMasteryInput,
    QuestionType,
    benchmark_math1_strategies,
    build_math1_mini_mock,
    build_rubric_for_slot,
    evaluate_rubric_step_prob,
)
from spire_sim.knowledge import load_knowledge_base
from spire_sim.runner import RealisticPlanSpec, RealisticSimulator


def _print_irt_diagnostic_table() -> None:
    print("=" * 106)
    print("Spire-11408-AI · 大题采分点 IRT 步骤能力判定验证（难度门槛 b × 独立记忆权重 × 跨章关联节点）")
    print("=" * 106)

    qf_step1 = build_rubric_for_slot(
        ExamQuestionSlot(num=21, q_type=QuestionType.BIG, node_id="math1.linear_algebra.quadratic_forms", max_score=12.0, ideal_minutes=15.0)
    )[0]  # 送分步 b=0.28
    ode_step3 = build_rubric_for_slot(
        ExamQuestionSlot(num=17, q_type=QuestionType.BIG, node_id="math1.calculus.ode_methods", max_score=10.0, ideal_minutes=14.0)
    )[2]  # 常规步 b=0.58, linked=indefinite_integral
    mvt_step1 = build_rubric_for_slot(
        ExamQuestionSlot(num=19, q_type=QuestionType.BIG, node_id="math1.calculus.mean_value_theorems", max_score=12.0, ideal_minutes=18.0)
    )[0]  # 压轴构造步 b=0.78, depth_w=0.80
    mvt_step2 = build_rubric_for_slot(
        ExamQuestionSlot(num=19, q_type=QuestionType.BIG, node_id="math1.calculus.mean_value_theorems", max_score=12.0, ideal_minutes=18.0)
    )[1]  # 高记忆步 b=0.34, mem_w=0.80
    surf_step4 = build_rubric_for_slot(
        ExamQuestionSlot(num=20, q_type=QuestionType.BIG, node_id="math1.calculus.line_surface_integral", max_score=12.0, ideal_minutes=18.0)
    )[3]  # 跨章步 b=0.48, linked=double_triple_integral

    profiles = [
        ("中等复习期 (D=0.50, P=0.50, R=0.90)", NodeMasteryInput(unlocked=True, depth=0.50, proficiency=0.50, retrievability=0.90), None),
        ("全职红开40周 (D=0.78, P=0.75, R=0.98)", NodeMasteryInput(unlocked=True, depth=0.78, proficiency=0.75, retrievability=0.98), None),
        ("强基蓝开40周 (D=0.92, P=0.72, R=0.98)", NodeMasteryInput(unlocked=True, depth=0.92, proficiency=0.72, retrievability=0.98), None),
        ("久未复习遗忘 (D=0.70, P=0.70, R=0.25)", NodeMasteryInput(unlocked=True, depth=0.70, proficiency=0.70, retrievability=0.25), None),
        ("重积分前置未学 (主D=0.80, 关联未学)", NodeMasteryInput(unlocked=True, depth=0.80, proficiency=0.80, retrievability=0.95), NodeMasteryInput(unlocked=False)),
    ]

    print(
        f"{'考生画像':<34} {'送分(b=.28)':>11} {'常规(b=.58)':>11} "
        f"{'压轴常规年':>10} {'压轴偶数年':>10} {'前提记忆步':>10} {'曲面积分④':>10}"
    )
    print("-" * 106)
    for name, main_m, linked_override in profiles:
        lm = linked_override if linked_override is not None else main_m
        _, _, p_give, _ = evaluate_rubric_step_prob(qf_step1, main_m, lm)
        _, _, p_mid, _ = evaluate_rubric_step_prob(ode_step3, main_m, lm)
        _, _, p_kill_n, _ = evaluate_rubric_step_prob(mvt_step1, main_m, lm, exam_year_difficulty="normal")
        _, _, p_kill_h, _ = evaluate_rubric_step_prob(mvt_step1, main_m, lm, exam_year_difficulty="hard")
        _, _, p_mem, _ = evaluate_rubric_step_prob(mvt_step2, main_m, lm)
        _, _, p_link, _ = evaluate_rubric_step_prob(surf_step4, main_m, lm)
        print(
            f"{name:<32} {p_give:>10.1%} {p_mid:>10.1%} "
            f"{p_kill_n:>10.1%} {p_kill_h:>10.1%} {p_mem:>10.1%} {p_link:>10.1%}"
        )


def main() -> None:
    _print_irt_diagnostic_table()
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

    print("\n" + "=" * 106)
    print("Spire-11408-AI · 数学一「考试时」纯答题机制对比（同一考生 × 100 套全真卷 × IRT 采分）")
    print("=" * 106)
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
        print("-" * 106)
        for sid, s in stats.items():
            name = EXAM_STRATEGIES[sid].name
            band = f"{s['mean_total']:5.1f}±{s['std_total']:4.1f}"
            print(
                f"{name:<32} {band:>11} {s['mean_mcq']:>8.1f} {s['mean_fill']:>8.1f} "
                f"{s['mean_big']:>8.1f} {s['mean_comeback']:>+7.1f} {s['mean_review_fix']:>+8.1f} "
                f"{s['blank_exam_rate']:>6.1f}%"
            )

    # Single-Exam Detailed Walkthrough (Two-Pass + IRT Rubric Steps + Pass 3 Verification)
    solver = Math1ExamSolver()
    paper = build_math1_mini_mock(kb, "final", seed=2026)
    trace = solver.solve_exam(paper, kb, mastery_map, "two_pass_disciplined", seed=2026)
    print("\n" + "=" * 106)
    print(
        f"单场实况拆解：{trace.strategy_name} | 总分 {trace.total_score:.0f}/150 "
        f"(选{trace.mcq_score:.0f} / 填{trace.fill_score:.0f} / 大{trace.big_score:.0f}) | "
        f"用时 {trace.time_used_minutes:.1f}/180m | 跳过 {trace.deferred_count} 题 | "
        f"回马枪 +{trace.comeback_recovered_points:.0f} | 复查捡回 +{trace.review_recovered_points:.0f}"
    )
    print("=" * 106)
    print("[解答大题 17-22 真实 4 步 IRT 采分点明细]")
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
            link = f" [联:{st.linked_node_id.split('.')[-1]}]" if st.linked_node_id else ""
            print(f"      {mark} {st.label:<26} {st.awarded_points:.0f}/{st.max_points:.0f}分{link:<22} {st.note}{fix}")


if __name__ == "__main__":
    main()
