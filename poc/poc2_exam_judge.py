"""M0 PoC #3 (WS-3): Deterministic Exam Judge + Standardized ExamTrace PoC.

Run directly via:
    PYTHONPATH=engine python3 poc/poc2_exam_judge.py
"""

from __future__ import annotations

import statistics

from spire_sim.exam import (
    ANXIOUS_PROFILE,
    GAMBLER_PROFILE,
    STEADY_PROFILE,
    ExamBehaviorProfile,
    ExamJudge,
    ExamPaper,
    ExamTrace,
    NodeMasteryInput,
    QuestionStatus,
    QuestionType,
    build_cs408_paper,
    build_math1_paper,
)
from spire_sim.knowledge import DecayProfile, KnowledgeBase, load_knowledge_base
from spire_sim.schemas import Subject


def build_typical_steady_mastery(kb: KnowledgeBase) -> dict[str, NodeMasteryInput]:
    """Typical pre-exam mastery of a disciplined Steady examinee (broad, high-R coverage)."""
    mastery: dict[str, NodeMasteryInput] = {}
    for node in kb.by_subject(Subject.CS408):
        hard_drag = max(0.0, (node.difficulty_base - 6.0) * 0.03)
        rote_drag = 0.05 if node.decay_profile == DecayProfile.ROTE_FAST else 0.0
        mastery[node.node_id] = NodeMasteryInput(
            unlocked=True,
            retrievability=round(max(0.68, 0.90 - hard_drag - rote_drag), 2),
            depth=round(max(0.66, 0.82 - hard_drag), 2),
            proficiency=round(max(0.70, 0.84 - hard_drag * 0.8), 2),
        )
    return mastery


def build_typical_gambler_mastery(kb: KnowledgeBase) -> dict[str, NodeMasteryInput]:
    """Typical pre-exam mastery of a high-variance Gambler (skips minor cards, bets on bigs)."""
    skipped_nodes = {
        "cs408.ds.kmp_string_matching",
        "cs408.co.bus_interrupt_dma",
        "cs408.os.io_spooling_disk",
        "cs408.cn.app_dns_http_email",
    }
    pet_big_nodes = {
        "cs408.ds.complexity_linear_list",
        "cs408.co.pipeline_hazards",
        "cs408.os.sync_pv_semaphores",
        "cs408.cn.tcp_reliable_congestion",
    }
    mastery: dict[str, NodeMasteryInput] = {}
    for node in kb.by_subject(Subject.CS408):
        if node.node_id in skipped_nodes:
            mastery[node.node_id] = NodeMasteryInput(
                unlocked=False, retrievability=0.0, depth=0.0, proficiency=0.0
            )
        elif node.node_id in pet_big_nodes:
            mastery[node.node_id] = NodeMasteryInput(
                unlocked=True, retrievability=0.80, depth=0.88, proficiency=0.82
            )
        else:
            # Crammed unevenly without spaced FSRS review -> lower R and uneven proficiency.
            rote_drop = 0.14 if node.decay_profile == DecayProfile.ROTE_FAST else 0.05
            mastery[node.node_id] = NodeMasteryInput(
                unlocked=True,
                retrievability=round(max(0.42, 0.68 - rote_drop), 2),
                depth=0.66,
                proficiency=0.64,
            )
    return mastery


def build_typical_anxious_mastery(kb: KnowledgeBase) -> dict[str, NodeMasteryInput]:
    """Typical pre-exam mastery of an Anxious examinee (decent review, lower test proficiency)."""
    mastery: dict[str, NodeMasteryInput] = {}
    for node in kb.by_subject(Subject.CS408):
        hard_drag = max(0.0, (node.difficulty_base - 5.5) * 0.035)
        mastery[node.node_id] = NodeMasteryInput(
            unlocked=True,
            retrievability=round(max(0.60, 0.84 - hard_drag), 2),
            depth=round(max(0.58, 0.76 - hard_drag), 2),
            proficiency=round(max(0.52, 0.68 - hard_drag), 2),
        )
    return mastery


def print_single_exam_report(
    trace: ExamTrace,
    kb: KnowledgeBase,
    profile: ExamBehaviorProfile,
) -> None:
    """Print an authentic exam-room play-by-play report highlighting big questions & traps."""
    mcq_attempts = [a for a in trace.attempts if a.q_type == QuestionType.MCQ]
    big_attempts = [a for a in trace.attempts if a.q_type == QuestionType.BIG]
    mcq_score = sum(a.awarded_score for a in mcq_attempts)
    big_score = sum(a.awarded_score for a in big_attempts)
    last_end = trace.attempts[-1].end_min if trace.attempts else 0.0
    remaining_min = max(0.0, trace.duration_minutes - last_end)

    print("=" * 88)
    print(
        f"[{profile.display_name}] 考场实况回放 | 试卷={trace.exam_id} | seed={trace.seed}"
    )
    print(
        f"总分: {trace.total_awarded_score:5.1f} / {trace.total_max_score:.0f} "
        f"(选择 {mcq_score:.0f}/80, 大题 {big_score:.0f}/70) | "
        f"剩余时间: {remaining_min:5.1f} min | "
        f"SAN: {trace.san_start:.1f} -> {trace.san_end:.1f} | "
        f"超时交白卷题数: {trace.time_exhausted_questions}"
    )
    print("-" * 88)
    print("高光大题实况（Q41 ~ Q47）：")
    for att in big_attempts:
        node = kb.get_node(att.node_id)
        ckpt_str = (
            " -> ".join(
                f"{c.phase}:{'PASS' if c.passed else 'FAIL'}" for c in att.checkpoints
            )
            if att.checkpoints
            else "未及动笔(TIMEOUT)"
        )
        attr_str = att.loss_attribution.value if att.loss_attribution else "none"
        print(
            f"  Q{att.num:02d} [{att.status.value.upper():7s}] "
            f"{att.awarded_score:4.1f}/{att.max_score:4.1f} 分 | "
            f"{att.start_min:5.1f}~{att.end_min:5.1f}m (用时 {att.time_spent_min:4.1f}m) | "
            f"Drama={att.drama_score:2d}/10 | SAN={att.san_after:5.1f} | "
            f"归因={attr_str}"
        )
        print(f"      考点: {node.node_id} ({node.title})")
        print(f"      检查点: {ckpt_str}")
        if att.missed_keywords:
            print(f"      漏看关键词: {', '.join(att.missed_keywords)}")
        if att.trap_note:
            print(f"      真实翻车点: {att.trap_note}")

    trapped_mcqs = [a for a in mcq_attempts if a.trap_note]
    if trapped_mcqs:
        print("-" * 88)
        print(f"选择题踩坑摘录（共 {len(trapped_mcqs)} 题触发真实 common_traps，展示前 3 题）：")
        for att in trapped_mcqs[:3]:
            print(
                f"  Q{att.num:02d} ({att.node_id}) [{att.status.value}] "
                f"归因={att.loss_attribution.value if att.loss_attribution else 'none'} | "
                f"翻车: {att.trap_note}"
            )

    print("-" * 88)
    loss_summary = ", ".join(
        f"{attr.value}={pts:.1f}分"
        for attr, pts in sorted(
            trace.loss_breakdown.items(), key=lambda kv: kv[1], reverse=True
        )
    )
    print(f"失分归因拆解: {loss_summary or '满分零失分'}")


def run_batch_benchmark(
    paper: ExamPaper,
    kb: KnowledgeBase,
    mastery_map: dict[str, NodeMasteryInput],
    profile: ExamBehaviorProfile,
    initial_san: float,
    seeds: range,
) -> dict[str, float]:
    """Run N seeds and summarize score distribution, timeout rate, and trap rate."""
    scores: list[float] = []
    big_scores: list[float] = []
    timeout_runs = 0
    total_timeout_qs = 0
    trapped_big_count = 0
    total_big_count = 0
    san_ends: list[float] = []

    for seed in seeds:
        trace = ExamJudge.run_exam(
            paper=paper,
            kb=kb,
            mastery_map=mastery_map,
            profile=profile,
            initial_san=initial_san,
            seed=seed,
        )
        scores.append(trace.total_awarded_score)
        san_ends.append(trace.san_end)
        if trace.time_exhausted_questions > 0:
            timeout_runs += 1
            total_timeout_qs += trace.time_exhausted_questions

        bigs = [a for a in trace.attempts if a.q_type == QuestionType.BIG]
        big_scores.append(sum(a.awarded_score for a in bigs))
        total_big_count += len(bigs)
        trapped_big_count += sum(1 for a in bigs if a.status == QuestionStatus.TRAPPED)

    n = len(scores)
    return {
        "mean": statistics.mean(scores),
        "std": statistics.stdev(scores) if n > 1 else 0.0,
        "min": min(scores),
        "max": max(scores),
        "big_mean": statistics.mean(big_scores),
        "timeout_run_rate": timeout_runs / n * 100.0,
        "avg_timeout_qs": total_timeout_qs / n,
        "big_trap_rate": trapped_big_count / max(total_big_count, 1) * 100.0,
        "san_end_mean": statistics.mean(san_ends),
    }


def main() -> None:
    kb = load_knowledge_base()
    cs408_paper = build_cs408_paper(kb)
    math1_paper = build_math1_paper(kb)

    print(
        f"已加载真实地基知识库: {len(kb)} 节点 | "
        f"408真卷: {len(cs408_paper)} 题 / {cs408_paper.total_max_score:.0f} 分 | "
        f"数一真卷: {len(math1_paper)} 题 / {math1_paper.total_max_score:.0f} 分"
    )

    steady_mastery = build_typical_steady_mastery(kb)
    gambler_mastery = build_typical_gambler_mastery(kb)
    anxious_mastery = build_typical_anxious_mastery(kb)

    # 1. Single-seed detailed exam replay logs (steady vs gambler)
    steady_trace = ExamJudge.run_exam(
        paper=cs408_paper,
        kb=kb,
        mastery_map=steady_mastery,
        profile=STEADY_PROFILE,
        initial_san=86.0,
        seed=2026,
    )
    gambler_trace = ExamJudge.run_exam(
        paper=cs408_paper,
        kb=kb,
        mastery_map=gambler_mastery,
        profile=GAMBLER_PROFILE,
        initial_san=82.0,
        seed=2026,
    )

    print_single_exam_report(steady_trace, kb, STEADY_PROFILE)
    print_single_exam_report(gambler_trace, kb, GAMBLER_PROFILE)

    # 2. 100-seed statistical comparison
    seeds = range(1000, 1100)
    rows = [
        ("steady", STEADY_PROFILE, steady_mastery, 86.0),
        ("gambler", GAMBLER_PROFILE, gambler_mastery, 82.0),
        ("anxious", ANXIOUS_PROFILE, anxious_mastery, 76.0),
    ]

    print("\n" + "=" * 96)
    print("100 个随机种子对比统计（2026 408 真卷 / 47 题 / 150 分 / 180 分钟）")
    print("=" * 96)
    header = (
        f"{'流派':<10} | {'均分':>6} | {'标准差':>6} | {'区间(Min~Max)':>15} | "
        f"{'大题均分':>8} | {'超时场次率':>10} | {'大题踩坑率':>10} | {'终场SAN':>7}"
    )
    print(header)
    print("-" * 96)
    for label, profile, mastery, init_san in rows:
        stats = run_batch_benchmark(cs408_paper, kb, mastery, profile, init_san, seeds)
        span = f"{stats['min']:.1f}~{stats['max']:.1f}"
        print(
            f"{label:<10} | {stats['mean']:6.2f} | {stats['std']:6.2f} | {span:>15} | "
            f"{stats['big_mean']:8.2f} | {stats['timeout_run_rate']:9.1f}% | "
            f"{stats['big_trap_rate']:9.1f}% | {stats['san_end_mean']:7.1f}"
        )
    print("=" * 96)


if __name__ == "__main__":
    main()
