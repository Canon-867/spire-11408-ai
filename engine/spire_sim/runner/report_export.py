"""WS-4 Issue #14: Chinese Markdown Battle Report (战报) Exporter for Single Runs & Same-Seed Arenas."""

from __future__ import annotations

from spire_sim.exam.models import QuestionType
from spire_sim.runner.arena import ArenaComparisonBundle
from spire_sim.runner.models import CompactRunLog
from spire_sim.schemas import Subject


def _verdict_badge(admitted: bool) -> str:
    return "✅ 强势过线录取" if admitted else "❌ 遗憾止步复试线"


def render_markdown_battle_report(log: CompactRunLog) -> str:
    """Render a clean, comprehensive Chinese Markdown battle report (战报) for a single 40-week run."""
    s = log.summary
    fe = log.final_exam
    scores = fe.subject_scores
    cutoffs = fe.single_cutoffs

    lines: list[str] = []
    lines.append(f"# Spire-11408-AI 考研战报 · {log.profile_name}")
    lines.append("")
    lines.append(
        f"> **Run ID**: `{log.run_id}` | **Schema**: `{log.schema_version}` | "
        f"**目标院校**: {log.target_school_name} | **年份难度**: `{log.exam_year_difficulty}` | **Seed**: `{log.seed}`"
    )
    lines.append("")

    # 1. Profile & Final Verdict Summary
    lines.append("## 一、档案配置与终局裁决")
    lines.append("")
    lines.append(f"- **策略流派**：{log.profile_name}（性格 `{log.archetype.value}`）")
    lines.append(f"- **考生画像**：`{log.candidate_id}` | **初始数一主线**：`{log.initial_math1_route}`")
    lines.append(f"- **考场解题策略**：`{log.math1_exam_strategy}` | **累计有效学时**：{s.total_hours_spent:.1f} h")
    lines.append(
        f"- **知识图谱解锁**：总计 {s.cards_unlocked}/78 卡（数一 {s.math1_cards_unlocked}/26 卡） | "
        f"**终局 SAN**：{s.final_san:.1f} | **考前 5000x 胜率**：{s.pre_exam_win_rate * 100:.1f}%"
    )
    lines.append(
        f"- **录取结论**：**{_verdict_badge(s.admitted)}**（初试总分 **{s.final_total_score:.1f}** vs 当年抽取线 **{fe.target_total_cutoff:.1f}**）"
    )
    lines.append("")

    # 2. 4-Subject Final Exam Scores
    lines.append("## 二、11408 四科初试成绩单")
    lines.append("")
    lines.append("| 科目 | 初试得分 | 单科复试线 | 状态 |")
    lines.append("| :--- | :---: | :---: | :---: |")
    subj_labels = [
        (Subject.POLITICS, "思想政治理论"),
        (Subject.ENG1, "英语（一）"),
        (Subject.MATH1, "数学（一）"),
        (Subject.CS408, "408 计算机专业基础"),
    ]
    for subj, label in subj_labels:
        sc = scores[subj]
        line = cutoffs[subj]
        mark = "✓ 过线" if sc >= line else "✗ 未过线"
        lines.append(f"| {label} | **{sc:.1f}** | {line:.1f} | {mark} |")
    lines.append(
        f"| **初试总分** | **{fe.total_score:.1f}** | **{fe.target_total_cutoff:.1f}** | **{_verdict_badge(fe.admitted)}** |"
    )
    lines.append("")

    # 3. Route Switches
    lines.append("## 三、数学一课程路线切换记录")
    lines.append("")
    switches = [w.route_switch for w in log.weeks if w.route_switch is not None]
    if switches:
        for sw in switches:
            lines.append(
                f"- **W{sw.week}**：`{sw.from_route}` → `{sw.to_route}`（衔接效率 `{sw.efficiency_multiplier:.2f}`）— {sw.reason}"
            )
    else:
        lines.append(f"- 全程坚守初始路线 `{log.initial_math1_route}`（无中途换轨）。")
    lines.append("")

    # 4. 6 Staged Math-I Mini-Mocks
    lines.append("## 四、数学一六阶段 Mini-Mock 演进与贝叶斯校准")
    lines.append("")
    lines.append("| 周次 | 模考阶段 | 实得 / 满分 | 预期分 | 残差 | 跳题 / 回马枪 / 复查修正 / 蒙特值 |")
    lines.append("| :---: | :--- | :---: | :---: | :---: | :---: |")
    for w in log.weeks:
        if w.mock_exam is None:
            continue
        m = w.mock_exam
        res = f"{m.calibration.residual:+.1f}" if m.calibration else "-"
        if m.pass_summary:
            ps = m.pass_summary
            craft = (
                f"跳{ps.deferred_count} / +{ps.comeback_recovered:.0f} / "
                f"+{ps.review_recovered:.0f} / 特值{ps.mcq_trick_hits}"
            )
        else:
            craft = "-"
        lines.append(
            f"| W{w.week} | {m.title} | **{m.awarded_score:.0f}** / {m.max_score:.0f} | "
            f"{m.expected_score:.1f} | {res} | {craft} |"
        )
    lines.append("")

    # 5. Random Events Highlights
    lines.append("## 五、40 周随机事件（`?`）遭遇与抉择")
    lines.append("")
    event_weeks = [w for w in log.weeks if w.event is not None]
    if event_weeks:
        for w in event_weeks:
            ev = w.event
            assert ev is not None
            lines.append(
                f"- **W{w.week} [{ev.title}]**：选择「**{ev.choice_label}**」（{ev.effect_summary}）"
            )
            lines.append(f"  - *{ev.choice_description}*")
    else:
        lines.append("- 本局未触发随机事件。")
    lines.append("")

    # 6. Math-I Big Question 4-Step IRT Rubric Breakdown
    lines.append("## 六、数一终局大题 4 步 IRT 采分点拆解")
    lines.append("")
    st = fe.math1_solving_trace
    if st is not None:
        lines.append(
            f"- **答题分布**：选择 **{st.mcq_score:.0f}**/50 · 填空 **{st.fill_score:.0f}**/30 · "
            f"大题 **{st.big_score:.0f}**/70 · 总分 **{st.total_score:.0f}**/150（用时 {st.time_used_minutes:.1f}/{st.duration_minutes:.0f} min）"
        )
        lines.append(
            f"- **考场微操**：Pass-1 止损跳过 {st.deferred_count} 题 · "
            f"二轮回马枪挽回 **+{st.comeback_recovered_points:.0f}** 分 · "
            f"终场三轮验算抓出算术失误 **+{st.review_recovered_points:.0f}** 分 · "
            f"特值排除命中 {st.mcq_trick_hits} 题 · 超时白卷 {st.timeout_blank_count} 题"
        )
        lines.append("")
        big_qs = [q for q in st.questions if q.q_type == QuestionType.BIG]
        for q in big_qs:
            lines.append(
                f"### Q{q.num} `{q.node_id}` — **{q.awarded_score:.0f}/{q.max_score:.0f} 分**（策略 `{q.method.value}`，耗时 {q.total_time_min:.1f}m）"
            )
            if q.rubric_steps:
                lines.append("| 步骤 | 采分点 | 得分 | IRT 能力 θ / 门槛 b | 过关概率 |")
                lines.append("| :---: | :--- | :---: | :---: | :---: |")
                for step in q.rubric_steps:
                    mark = "✓" if step.passed else "✗"
                    fix_tag = " *(复查修正)*" if step.fixed_in_review else ""
                    lines.append(
                        f"| {step.step_index} | {step.label}{fix_tag} | "
                        f"{mark} {step.awarded_points:.0f}/{step.max_points:.0f} | "
                        f"`{step.effective_theta:.2f}` / `{step.step_difficulty:.2f}` | "
                        f"{step.pass_prob * 100:.0f}% |"
                    )
            else:
                lines.append(f"- 备注：{q.trap_note or '未完成作答'}")
            lines.append("")
    else:
        lines.append("- （未记录 `math1_solving_trace`，跳过大题逐题拆解。）")
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def render_arena_markdown_report(arena: ArenaComparisonBundle) -> str:
    """Render a Chinese Markdown comparative battle report for a same-seed multi-archetype Arena."""
    lines: list[str] = []
    lines.append("# Spire-11408-AI 同种子多流派竞技战报")
    lines.append("")
    lines.append(
        f"> **Arena ID**: `{arena.bundle_id}` | **目标院校**: {arena.school_name} | "
        f"**年份难度**: `{arena.exam_year_difficulty}` | **考生画像**: `{arena.candidate_id}` | "
        f"**Seed**: `{arena.seed}` | **同卷同线当年线**: **{arena.target_total_cutoff:.1f}**"
    )
    lines.append("")

    # 1. Leaderboard
    lines.append("## 一、同种子总榜排名")
    lines.append("")
    lines.append(
        "| 排名 | 流派 | 性格 | 数学一策略 | 换轨 | 政治 | 英语 | 数一 | 408 | 总分 | 考前胜率 | 终局 SAN | 结论 |"
    )
    lines.append(
        "| :---: | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |"
    )
    for row in arena.leaderboard:
        badge = "录取✓" if row.admitted else "落榜✗"
        lines.append(
            f"| **#{row.rank}** | {row.profile_name} | `{row.archetype.value}` | "
            f"`{row.math1_exam_strategy}` | {row.route_switches} | "
            f"{row.final_politics_score:.1f} | {row.final_eng1_score:.1f} | "
            f"**{row.final_math1_score:.0f}** | **{row.final_cs408_score:.0f}** | "
            f"**{row.final_total_score:.1f}** | {row.pre_exam_win_rate * 100:.1f}% | "
            f"{row.final_san:.0f} | {badge} |"
        )
    lines.append("")

    # 2. 6 Mini-Mock Progression Comparison
    lines.append("## 二、六阶段数学一 Mini-Mock 轨迹对比")
    lines.append("")
    mock_weeks = [w for w, _, _ in arena.runs[0].summary.math1_mock_trajectory] if arena.runs else []
    if mock_weeks:
        header = "| 流派 | " + " | ".join(f"W{w}" for w in mock_weeks) + " | 终局数一 |"
        sep = "| :--- | " + " | ".join(":---:" for _ in mock_weeks) + " | :---: |"
        lines.append(header)
        lines.append(sep)
        for run in arena.runs:
            m_map = {w: f"{sc:.0f}/{mx:.0f}" for w, sc, mx in run.summary.math1_mock_trajectory}
            cells = " | ".join(m_map.get(w, "-") for w in mock_weeks)
            lines.append(f"| {run.profile_name} | {cells} | **{run.summary.final_math1_score:.0f}/150** |")
        lines.append("")

    # 3. Same-Seed Random Event Divergence
    lines.append("## 三、同局随机事件（`?`）流派决策分歧")
    lines.append("")
    if arena.runs:
        ev_weeks = [w.week for w in arena.runs[0].weeks if w.event is not None]
        if ev_weeks:
            lines.append("| 周次 | 随机事件 | " + " | ".join(r.profile_name for r in arena.runs) + " |")
            lines.append("| :---: | :--- | " + " | ".join(":---" for _ in arena.runs) + " |")
            for wk in ev_weeks:
                ev_title = arena.runs[0].weeks[wk - 1].event.title  # type: ignore[union-attr]
                picks = " | ".join(
                    (
                        f"{r.weeks[wk - 1].event.choice_label} ({r.weeks[wk - 1].event.effect_summary})"  # type: ignore[union-attr]
                        if r.weeks[wk - 1].event is not None
                        else "-"
                    )
                    for r in arena.runs
                )
                lines.append(f"| W{wk} | {ev_title} | {picks} |")
            lines.append("")

    # 4. Math-I Exam Craft Metrics
    lines.append("## 四、数学一考场解题机制与 Big Question 表现")
    lines.append("")
    lines.append("| 流派 | 解题策略 | 止损跳题 | 回马枪挽回 | 终场复查修正 | 特值命中 | 超时白卷 | 大题得分/70 |")
    lines.append("| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |")
    for run in arena.runs:
        st = run.final_exam.math1_solving_trace
        if st:
            lines.append(
                f"| {run.profile_name} | `{st.strategy_id}` | {st.deferred_count} | "
                f"+{st.comeback_recovered_points:.0f} | +{st.review_recovered_points:.0f} | "
                f"{st.mcq_trick_hits} | {st.timeout_blank_count} | **{st.big_score:.0f}** |"
            )
    lines.append("")

    # 5. Analytical Insights
    lines.append("## 五、竞技复盘结论")
    lines.append("")
    for note in arena.comparison_notes:
        lines.append(f"- {note}")
    lines.append("")

    return "\n".join(lines).rstrip() + "\n"
