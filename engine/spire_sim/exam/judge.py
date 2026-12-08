"""WS-3 Phase 1: Deterministic/reproducible Exam Judge & authentic 408 / Math I papers.

Simulates a full 180-minute Kaoyan exam over canonical 11408 knowledge nodes using
three cognitive checkpoints per question (``scan_keywords`` -> ``recall_memory`` ->
``execute_solution``), FSRS retrievability & 2D mastery ``(depth, proficiency)``,
archetype-specific stop-loss behavior, real ``common_traps`` failures, and SAN dynamics.
"""

from __future__ import annotations

import random
import re
from collections.abc import Mapping, Sequence
from typing import Final

from pydantic import BaseModel, Field

from spire_sim.exam.models import (
    CheckpointOutcome,
    ExamPaper,
    ExamQuestionSlot,
    ExamTrace,
    LossAttribution,
    QuestionAttempt,
    QuestionStatus,
    QuestionType,
)
from spire_sim.knowledge import KnowledgeBase, KnowledgeNode
from spire_sim.schemas import Archetype, Subject


class NodeMasteryInput(BaseModel):
    """Pre-exam mastery snapshot for a single canonical knowledge node."""

    unlocked: bool = False
    retrievability: float = Field(default=0.0, ge=0.0, le=1.0)
    depth: float = Field(default=0.0, ge=0.0, le=1.0)
    proficiency: float = Field(default=0.0, ge=0.0, le=1.0)


class ExamBehaviorProfile(BaseModel):
    """Archetype-specific exam-room decision and temperament parameters."""

    archetype: str = Field(min_length=1)
    display_name: str = ""
    max_time_ratio: float = Field(
        gt=0.5,
        le=3.5,
        description="Single-question stop-loss cap as a multiple of ideal_minutes.",
    )
    speed_multiplier: float = Field(
        gt=0.4,
        le=2.0,
        description="Hand/solving speed multiplier (>1 faster, <1 slower).",
    )
    san_sensitivity: float = Field(
        ge=0.2,
        le=2.5,
        description="Sensitivity of SAN swings and tilt penalty under stress.",
    )
    skip_willingness: float = Field(
        ge=0.0,
        le=1.0,
        description="Willingness to decisively skip unlearned or dead-end questions.",
    )
    risk_appetite: float = Field(
        default=0.5,
        ge=0.0,
        le=1.0,
        description="Propensity for high-variance grinding and clutch breakthroughs.",
    )


STEADY_PROFILE: Final[ExamBehaviorProfile] = ExamBehaviorProfile(
    archetype=Archetype.STEADY.value,
    display_name="稳健派（时间铁律）",
    max_time_ratio=1.22,
    speed_multiplier=1.08,
    san_sensitivity=0.75,
    skip_willingness=0.85,
    risk_appetite=0.30,
)

GAMBLER_PROFILE: Final[ExamBehaviorProfile] = ExamBehaviorProfile(
    archetype=Archetype.GAMBLER.value,
    display_name="赌狗派（死磕博弈）",
    max_time_ratio=2.15,
    speed_multiplier=0.97,
    san_sensitivity=1.05,
    skip_willingness=0.20,
    risk_appetite=0.88,
)

ANXIOUS_PROFILE: Final[ExamBehaviorProfile] = ExamBehaviorProfile(
    archetype=Archetype.ANXIOUS.value,
    display_name="焦虑派（高压敏感）",
    max_time_ratio=1.55,
    speed_multiplier=0.92,
    san_sensitivity=1.50,
    skip_willingness=0.45,
    risk_appetite=0.25,
)

BEHAVIOR_PROFILES: Final[dict[str, ExamBehaviorProfile]] = {
    STEADY_PROFILE.archetype: STEADY_PROFILE,
    GAMBLER_PROFILE.archetype: GAMBLER_PROFILE,
    ANXIOUS_PROFILE.archetype: ANXIOUS_PROFILE,
}


def get_behavior_profile(archetype: str | Archetype | ExamBehaviorProfile) -> ExamBehaviorProfile:
    """Resolve an archetype name, enum, or profile instance into an ExamBehaviorProfile."""
    if isinstance(archetype, ExamBehaviorProfile):
        return archetype
    key = archetype.value if isinstance(archetype, Archetype) else str(archetype).lower()
    if key not in BEHAVIOR_PROFILES:
        raise KeyError(
            f"Unknown exam behavior archetype '{key}'. Available: {sorted(BEHAVIOR_PROFILES)}"
        )
    return BEHAVIOR_PROFILES[key]


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _extract_keywords_from_node(node: KnowledgeNode, limit: int = 3) -> list[str]:
    """Extract clean, human-readable exam condition keywords from a node's key_points."""
    keywords: list[str] = []
    for kp in node.key_points:
        # Prefer the conceptual header before '：' or '；' so math/code expressions stay intact.
        segment = re.split(r"[：；]", kp, maxsplit=1)[0].strip()
        if len(segment) > 26:
            # Trim gracefully at a top-level comma or space without slicing inside parentheses.
            depth = 0
            cut = -1
            for idx, ch in enumerate(segment):
                if ch in "（([":
                    depth += 1
                elif ch in "）)]":
                    depth = max(0, depth - 1)
                elif depth == 0 and ch in "，,、" and idx >= 8:
                    cut = idx
                    break
            segment = segment[:cut].strip() if cut != -1 else segment[:24].strip()
        if segment and segment not in keywords:
            keywords.append(segment)
        if len(keywords) >= limit:
            break
    if not keywords:
        keywords.append(node.title[:22])
    return keywords


# Authentic 408 blueprint:
# 40 MCQs * 2 pts = 80 pts (DS 11 / CO 11 / OS 10 / CN 8)
# 7 BIGs = 70 pts ([15, 8, 11, 12, 8, 7, 9]) -> DS 23 / CO 23 / OS 15 / CN 9
# Sub-domain totals: DS 45, CO 45, OS 35, CN 25 -> Grand total = 150 pts.
_CS408_MCQ_NODE_IDS: Final[tuple[str, ...]] = (
    # Q1 - Q11: DS (11 questions, 22 pts)
    "cs408.ds.complexity_linear_list",
    "cs408.ds.stack_queue_matrix",
    "cs408.ds.kmp_string_matching",
    "cs408.ds.binary_tree_traversal",
    "cs408.ds.binary_tree_traversal",
    "cs408.ds.tree_forest_huffman_uf",
    "cs408.ds.graph_storage_traversal",
    "cs408.ds.graph_mst_shortest_dag",
    "cs408.ds.search_bst_avl_rb_btree",
    "cs408.ds.hashing_asl",
    "cs408.ds.sorting_algorithms",
    # Q12 - Q22: CO (11 questions, 22 pts)
    "cs408.co.perf_metrics",
    "cs408.co.fixed_point_alu",
    "cs408.co.ieee754_float",
    "cs408.co.main_memory_dram",
    "cs408.co.cache_mapping",
    "cs408.co.cache_eat",
    "cs408.co.isa_addressing_asm",
    "cs408.co.isa_addressing_asm",
    "cs408.co.cpu_datapath_cu",
    "cs408.co.pipeline_hazards",
    "cs408.co.bus_interrupt_dma",
    # Q23 - Q32: OS (10 questions, 20 pts)
    "cs408.os.kernel_syscall_trap",
    "cs408.os.process_thread_ipc",
    "cs408.os.cpu_scheduling",
    "cs408.os.sync_pv_semaphores",
    "cs408.os.deadlock_banker",
    "cs408.os.paging_address_trans",
    "cs408.os.paging_address_trans",
    "cs408.os.virtual_mem_replacement",
    "cs408.os.file_system_inode",
    "cs408.os.io_spooling_disk",
    # Q33 - Q40: CN (8 questions, 16 pts)
    "cs408.cn.osi_tcpip_physical",
    "cs408.cn.dll_arq_crc",
    "cs408.cn.lan_csma_switch_vlan",
    "cs408.cn.ipv4_cidr_subnet_nat",
    "cs408.cn.routing_rip_ospf_bgp",
    "cs408.cn.tcp_reliable_congestion",
    "cs408.cn.tcp_reliable_congestion",
    "cs408.cn.app_dns_http_email",
)

_CS408_BIG_SPECS: Final[tuple[tuple[str, float, float, list[str]], ...]] = (
    (
        "cs408.ds.complexity_linear_list",
        15.0,
        18.0,
        ["时间复杂度最优 O(n)", "空间复杂度控制", "原地指针改链不丢后继", "空表/单结点边界"],
    ),
    (
        "cs408.ds.graph_mst_shortest_dag",
        8.0,
        10.0,
        ["有向无环图拓扑序", "最短路径松弛条件", "关键路径事件最早/最迟时间"],
    ),
    (
        "cs408.co.cache_mapping",
        11.0,
        14.0,
        ["Tag/Index/Offset 位数划分", "k路组相联组数=行数/k", "写回法脏位与有效位", "Cache总SRAM容量"],
    ),
    (
        "cs408.co.pipeline_hazards",
        12.0,
        15.0,
        ["五级流水线时空图", "RAW数据冒险与转发旁路", "Load-Use停顿周期", "控制冒险分支惩罚"],
    ),
    (
        "cs408.os.sync_pv_semaphores",
        8.0,
        11.0,
        ["互斥信号量初值=1", "同步P操作先于互斥P", "缓冲区空/满资源计数", "并发前驱关系无死锁"],
    ),
    (
        "cs408.os.virtual_mem_replacement",
        7.0,
        10.0,
        ["虚拟地址页号/页内偏移", "TLB命中与缺页中断流程", "LRU/Clock置换淘汰页", "有效访存时间EAT"],
    ),
    (
        "cs408.cn.tcp_reliable_congestion",
        9.0,
        12.0,
        ["SYN/FIN序号各消耗1", "发送窗口=min(rwnd,cwnd)", "3个冗余ACK触发快恢复", "超时重传cwnd重置为1"],
    ),
)

# Authentic Math I (post-2021 reform) blueprint:
# 10 MCQs * 5 pts = 50 pts (Calculus 4 / LinAlg 3 / Prob 3)
# 6 Fills * 5 pts = 30 pts (Calculus 4 / LinAlg 1 / Prob 1)
# 6 BIGs = 70 pts ([10, 12, 12, 12, 12, 12]) (Calculus 4 / LinAlg 1 / Prob 1)
# Grand total = 22 questions, 150.0 pts.
_MATH1_MCQ_NODE_IDS: Final[tuple[str, ...]] = (
    # Q1 - Q4: Calculus
    "math1.calculus.limit_equiv",
    "math1.calculus.sequence_limit_continuity",
    "math1.calculus.diff_geometry_extrema",
    "math1.calculus.numerical_series",
    # Q5 - Q7: Linear Algebra
    "math1.linear_algebra.matrix_rank",
    "math1.linear_algebra.vector_space",
    "math1.linear_algebra.linear_systems",
    # Q8 - Q10: Probability
    "math1.probability.events_bayes",
    "math1.probability.rv_1d_dist",
    "math1.probability.sampling_distributions",
)

_MATH1_FILL_NODE_IDS: Final[tuple[str, ...]] = (
    # Q11 - Q14: Calculus
    "math1.calculus.diff_concept_calc",
    "math1.calculus.indefinite_integral",
    "math1.calculus.vector_analytic_geometry",
    "math1.calculus.double_triple_integral",
    # Q15: Linear Algebra
    "math1.linear_algebra.determinants",
    # Q16: Probability
    "math1.probability.numerical_characteristics",
)

_MATH1_BIG_SPECS: Final[tuple[tuple[str, float, float, list[str]], ...]] = (
    (
        "math1.calculus.ode_methods",
        10.0,
        12.0,
        ["微分方程类型判别", "特解形式与重根次数", "初值条件定常数"],
    ),
    (
        "math1.calculus.multivar_diff_extrema",
        12.0,
        15.0,
        ["二阶偏导链式法则", "拉格朗日乘数法驻点", "边界最值与二阶判别式"],
    ),
    (
        "math1.calculus.mean_value_theorems",
        12.0,
        18.0,
        ["辅助函数构造", "罗尔/拉格朗日中值定理", "泰勒展开余项放缩", "闭区间端点连续可导"],
    ),
    (
        "math1.calculus.line_surface_integral",
        12.0,
        18.0,
        ["奇点挖洞检查", "高斯/格林公式补面", "曲面法向量正负定向", "散度/旋度化简计算"],
    ),
    (
        "math1.linear_algebra.eigen_diagonalization",
        12.0,
        15.0,
        ["特征多项式求解", "重特征值施密特正交化", "正交矩阵Q列序对齐Λ", "相似对角化充要条件"],
    ),
    (
        "math1.probability.parameter_est_hypothesis",
        12.0,
        15.0,
        ["似然函数与对数求导", "无偏性与方差检验", "分布边界与单调区间", "统计量抽样分布"],
    ),
)


def build_cs408_paper(kb: KnowledgeBase, exam_id: str = "2026_cs408_real") -> ExamPaper:
    """Build an authentic 150-point 408 exam paper bound to real ``cs408.json`` nodes."""
    slots: list[ExamQuestionSlot] = []

    for idx, node_id in enumerate(_CS408_MCQ_NODE_IDS, start=1):
        node = kb.get_node(node_id)
        if node.subject != Subject.CS408:
            raise ValueError(f"Expected CS408 node, got '{node_id}' ({node.subject})")
        # Scale MCQ ideal time subtly by node difficulty (~1.5 - 1.8 min, sum ~68 min).
        ideal_min = round(1.30 + 0.06 * node.difficulty_base, 2)
        slots.append(
            ExamQuestionSlot(
                num=idx,
                max_score=2.0,
                q_type=QuestionType.MCQ,
                node_id=node_id,
                ideal_minutes=ideal_min,
                keywords=_extract_keywords_from_node(node, limit=2),
            )
        )

    for offset, (node_id, score, ideal_min, keywords) in enumerate(_CS408_BIG_SPECS, start=41):
        node = kb.get_node(node_id)
        if node.subject != Subject.CS408:
            raise ValueError(f"Expected CS408 node, got '{node_id}' ({node.subject})")
        slots.append(
            ExamQuestionSlot(
                num=offset,
                max_score=score,
                q_type=QuestionType.BIG,
                node_id=node_id,
                ideal_minutes=ideal_min,
                keywords=list(keywords),
            )
        )

    return ExamPaper(
        exam_id=exam_id,
        subject=Subject.CS408,
        title="2026 全国硕士研究生招生考试 计算机学科专业基础（408）",
        duration_minutes=180.0,
        questions=slots,
    )


def build_math1_paper(kb: KnowledgeBase, exam_id: str = "2026_math1_real") -> ExamPaper:
    """Build an authentic 150-point Math I exam paper bound to real ``math1.json`` nodes."""
    slots: list[ExamQuestionSlot] = []

    for idx, node_id in enumerate(_MATH1_MCQ_NODE_IDS, start=1):
        node = kb.get_node(node_id)
        if node.subject != Subject.MATH1:
            raise ValueError(f"Expected MATH1 node, got '{node_id}' ({node.subject})")
        ideal_min = round(3.6 + 0.16 * node.difficulty_base, 2)
        slots.append(
            ExamQuestionSlot(
                num=idx,
                max_score=5.0,
                q_type=QuestionType.MCQ,
                node_id=node_id,
                ideal_minutes=ideal_min,
                keywords=_extract_keywords_from_node(node, limit=3),
            )
        )

    for offset, node_id in enumerate(_MATH1_FILL_NODE_IDS, start=11):
        node = kb.get_node(node_id)
        if node.subject != Subject.MATH1:
            raise ValueError(f"Expected MATH1 node, got '{node_id}' ({node.subject})")
        ideal_min = round(4.0 + 0.18 * node.difficulty_base, 2)
        slots.append(
            ExamQuestionSlot(
                num=offset,
                max_score=5.0,
                q_type=QuestionType.FILL,
                node_id=node_id,
                ideal_minutes=ideal_min,
                keywords=_extract_keywords_from_node(node, limit=3),
            )
        )

    for offset, (node_id, score, ideal_min, keywords) in enumerate(_MATH1_BIG_SPECS, start=17):
        node = kb.get_node(node_id)
        if node.subject != Subject.MATH1:
            raise ValueError(f"Expected MATH1 node, got '{node_id}' ({node.subject})")
        slots.append(
            ExamQuestionSlot(
                num=offset,
                max_score=score,
                q_type=QuestionType.BIG,
                node_id=node_id,
                ideal_minutes=ideal_min,
                keywords=list(keywords),
            )
        )

    return ExamPaper(
        exam_id=exam_id,
        subject=Subject.MATH1,
        title="2026 全国硕士研究生招生考试 数学（一）",
        duration_minutes=180.0,
        questions=slots,
    )


class ExamJudge:
    """Deterministic multi-checkpoint Exam Judge producing standardized ExamTrace logs."""

    @staticmethod
    def _quantize_big_score(raw_score: float, max_score: float) -> float:
        """Round big-question partial credit to realistic integer/half-point grades."""
        clamped = _clamp(raw_score, 0.0, max_score)
        if max_score >= 7.0:
            return float(round(clamped))
        return round(clamped * 2.0) / 2.0

    @staticmethod
    def _compute_san_penalty(san: float, profile: ExamBehaviorProfile) -> float:
        if san >= 70.0:
            return round((100.0 - san) / 100.0 * 0.04, 4)
        deficit = (70.0 - san) / 70.0
        return _clamp((deficit**1.35) * 0.34 * profile.san_sensitivity, 0.0, 0.48)

    @staticmethod
    def _compute_time_pressure(
        remaining_min: float,
        remaining_ideal_min: float,
        slot_ideal_min: float,
    ) -> float:
        if remaining_min <= 0.0:
            return 1.0
        pace_ratio = remaining_min / max(remaining_ideal_min, 1e-6)
        local_ratio = remaining_min / max(slot_ideal_min, 1e-6)
        pace_pressure = 0.0 if pace_ratio >= 1.08 else _clamp((1.08 - pace_ratio) / 0.68, 0.0, 1.0)
        local_pressure = 0.0 if local_ratio >= 1.35 else _clamp((1.35 - local_ratio) / 1.05, 0.0, 1.0)
        return max(pace_pressure, local_pressure)

    @staticmethod
    def _choose_loss_attribution(
        *,
        mastery: NodeMasteryInput,
        status: QuestionStatus,
        was_time_clamped: bool,
        time_pressure: float,
        san_before: float,
        san_penalty: float,
        scan_passed: bool,
        recall_passed: bool,
        exec_passed: bool,
    ) -> LossAttribution:
        if not mastery.unlocked:
            return LossAttribution.UNLEARNED
        if status == QuestionStatus.TIMEOUT or was_time_clamped:
            return LossAttribution.TIME_PRESSURE
        if san_before < 52.0 and san_penalty >= 0.14 and (not scan_passed or not exec_passed):
            return LossAttribution.SAN_TILT
        if time_pressure >= 0.58 and (not scan_passed or not exec_passed):
            return LossAttribution.TIME_PRESSURE
        if not recall_passed:
            if mastery.retrievability < 0.58 or mastery.retrievability <= mastery.depth:
                return LossAttribution.FORGOTTEN
            return LossAttribution.LOW_DEPTH
        if mastery.proficiency <= mastery.depth + 0.05:
            return LossAttribution.LOW_PROFICIENCY
        return LossAttribution.LOW_DEPTH

    @staticmethod
    def _compute_drama_score(
        *,
        slot: ExamQuestionSlot,
        node: KnowledgeNode,
        status: QuestionStatus,
        awarded_score: float,
        time_spent_min: float,
        trap_note: str | None,
        clutch_breakthrough: bool,
        loss_attribution: LossAttribution | None,
        san_after: float,
    ) -> int:
        if slot.q_type == QuestionType.BIG:
            drama = 5
        elif slot.q_type == QuestionType.FILL:
            drama = 3
        else:
            drama = 2

        if slot.max_score >= 10.0:
            drama += 1

        if status == QuestionStatus.TIMEOUT:
            drama += 4 if slot.q_type == QuestionType.BIG else 3
        elif status == QuestionStatus.TRAPPED:
            if slot.q_type == QuestionType.BIG:
                drama += 3 if trap_note else 2
            else:
                drama += 2 if trap_note else 1
        elif status == QuestionStatus.SOLVED:
            if clutch_breakthrough:
                drama += 4
            elif slot.q_type == QuestionType.BIG and (
                node.difficulty_base >= 7.4 or awarded_score >= slot.max_score - 1e-6
            ):
                drama += 2
            elif slot.q_type == QuestionType.MCQ and time_spent_min <= slot.ideal_minutes * 1.15:
                drama = 1
        elif status == QuestionStatus.PARTIAL and slot.q_type == QuestionType.BIG:
            drama += 1

        if time_spent_min >= slot.ideal_minutes * 1.60 and slot.q_type == QuestionType.BIG:
            drama += 2
        if loss_attribution == LossAttribution.SAN_TILT or san_after < 45.0:
            drama += 1

        return int(_clamp(drama, 1, 10))

    @staticmethod
    def _update_san(
        *,
        san: float,
        slot: ExamQuestionSlot,
        node: KnowledgeNode,
        status: QuestionStatus,
        profile: ExamBehaviorProfile,
        clutch_breakthrough: bool,
        was_stuck: bool,
    ) -> float:
        is_big = slot.q_type == QuestionType.BIG
        delta = 0.0
        if status == QuestionStatus.SOLVED:
            if clutch_breakthrough:
                delta = 5.5
            elif is_big:
                delta = 2.4 + 0.20 * node.difficulty_base
            else:
                delta = 0.35
        elif status == QuestionStatus.PARTIAL:
            delta = -(1.8 if is_big else 0.5) * profile.san_sensitivity
        elif status == QuestionStatus.SKIPPED:
            base_drop = 1.0 if profile.skip_willingness >= 0.7 else 2.2
            delta = -(base_drop * (1.5 if is_big else 0.35)) * profile.san_sensitivity
        elif status == QuestionStatus.TRAPPED:
            base_drop = 5.8 if is_big else 0.90
            if was_stuck:
                base_drop += 1.4 if is_big else 0.25
            delta = -base_drop * profile.san_sensitivity
        elif status == QuestionStatus.TIMEOUT:
            base_drop = 8.5 if is_big else 2.0
            delta = -base_drop * profile.san_sensitivity

        return round(_clamp(san + delta, 0.0, 100.0), 2)

    @staticmethod
    def run_exam(
        paper: ExamPaper | Sequence[ExamQuestionSlot],
        kb: KnowledgeBase,
        mastery_map: Mapping[str, NodeMasteryInput],
        profile: ExamBehaviorProfile | str | Archetype,
        initial_san: float = 85.0,
        seed: int = 42,
    ) -> ExamTrace:
        """Simulate a full 180-minute exam and emit a reproducible ``ExamTrace``."""
        resolved_profile = get_behavior_profile(profile)
        rng = random.Random(seed)

        if isinstance(paper, ExamPaper):
            slots = list(paper.questions)
            exam_id = paper.exam_id
            subject = paper.subject
            duration_minutes = paper.duration_minutes
        else:
            slots = list(paper)
            if not slots:
                raise ValueError("Exam paper must contain at least one question slot")
            first_node = kb.get_node(slots[0].node_id)
            subject = first_node.subject
            exam_id = f"{subject.value}_custom_exam"
            duration_minutes = 180.0

        san = round(_clamp(initial_san, 0.0, 100.0), 2)
        san_start = san
        t_now = 0.0

        # Precompute suffix sums of remaining ideal minutes for accurate pacing perception.
        n_slots = len(slots)
        suffix_ideal = [0.0] * (n_slots + 1)
        for i in range(n_slots - 1, -1, -1):
            suffix_ideal[i] = suffix_ideal[i + 1] + slots[i].ideal_minutes

        attempts: list[QuestionAttempt] = []
        loss_breakdown: dict[LossAttribution, float] = {}
        time_exhausted_questions = 0

        for idx, slot in enumerate(slots):
            node = kb.get_node(slot.node_id)
            mastery = mastery_map.get(slot.node_id, NodeMasteryInput(unlocked=False))
            remaining_min = max(0.0, duration_minutes - t_now)
            remaining_ideal = suffix_ideal[idx]
            time_pressure = ExamJudge._compute_time_pressure(
                remaining_min, remaining_ideal, slot.ideal_minutes
            )
            san_before = san
            san_penalty = ExamJudge._compute_san_penalty(san_before, resolved_profile)

            # Case 0: Clock already exhausted -> instant blank timeout.
            if remaining_min <= 0.15:
                time_exhausted_questions += 1
                san = ExamJudge._update_san(
                    san=san_before,
                    slot=slot,
                    node=node,
                    status=QuestionStatus.TIMEOUT,
                    profile=resolved_profile,
                    clutch_breakthrough=False,
                    was_stuck=False,
                )
                drama = ExamJudge._compute_drama_score(
                    slot=slot,
                    node=node,
                    status=QuestionStatus.TIMEOUT,
                    awarded_score=0.0,
                    time_spent_min=0.0,
                    trap_note=None,
                    clutch_breakthrough=False,
                    loss_attribution=LossAttribution.TIME_PRESSURE,
                    san_after=san,
                )
                loss_breakdown[LossAttribution.TIME_PRESSURE] = round(
                    loss_breakdown.get(LossAttribution.TIME_PRESSURE, 0.0) + slot.max_score, 4
                )
                attempts.append(
                    QuestionAttempt(
                        num=slot.num,
                        node_id=slot.node_id,
                        max_score=slot.max_score,
                        awarded_score=0.0,
                        status=QuestionStatus.TIMEOUT,
                        start_min=round(t_now, 2),
                        end_min=round(t_now, 2),
                        time_spent_min=0.0,
                        drama_score=drama,
                        seen_keywords=[],
                        missed_keywords=list(slot.keywords),
                        checkpoints=[],
                        loss_attribution=LossAttribution.TIME_PRESSURE,
                        trap_note="终场铃响，时间彻底耗尽未能落笔（交白卷）",
                        san_after=san,
                        q_type=slot.q_type,
                    )
                )
                continue

            diff_norm = (node.difficulty_base - 1.0) / 9.0
            dw = node.dimension_weights
            weighted_skill = dw.depth * mastery.depth + dw.proficiency * mastery.proficiency

            checkpoints: list[CheckpointOutcome] = []
            trap_note: str | None = None
            clutch_breakthrough = False
            was_stuck = False
            was_time_clamped = False

            is_mcq = slot.q_type == QuestionType.MCQ
            mcq_bonus = 0.08 if is_mcq else 0.0

            # --- Checkpoint 1: scan_keywords ---
            eff_prof = mastery.proficiency if mastery.unlocked else 0.15
            p_scan = _clamp(
                0.86
                + mcq_bonus * 0.75
                + 0.12 * eff_prof
                - (0.07 if is_mcq else 0.12) * diff_norm
                - 0.24 * time_pressure
                - 0.28 * san_penalty,
                0.28,
                0.985,
            )
            scan_passed = rng.random() < p_scan
            if scan_passed or not slot.keywords:
                seen_keywords = list(slot.keywords)
                missed_keywords: list[str] = []
                checkpoints.append(
                    CheckpointOutcome(
                        phase="scan_keywords",
                        passed=True,
                        note="完整圈画出题干核心条件与边界约束",
                        trap_triggered=None,
                    )
                )
            else:
                miss_count = (
                    2
                    if len(slot.keywords) >= 3 and (time_pressure > 0.65 or san_penalty > 0.18)
                    else 1
                )
                missed_set = set(rng.sample(slot.keywords, k=min(miss_count, len(slot.keywords))))
                seen_keywords = [kw for kw in slot.keywords if kw not in missed_set]
                missed_keywords = [kw for kw in slot.keywords if kw in missed_set]
                checkpoints.append(
                    CheckpointOutcome(
                        phase="scan_keywords",
                        passed=False,
                        note=f"审题遗漏关键条件：{'、'.join(missed_keywords)}",
                        trap_triggered=None,
                    )
                )

            # --- Checkpoint 2: recall_memory ---
            if not mastery.unlocked:
                recall_passed = False
                trap_note = rng.choice(node.common_traps)
                checkpoints.append(
                    CheckpointOutcome(
                        phase="recall_memory",
                        passed=False,
                        note=f"考点「{node.title}」未解锁，大脑检索空白",
                        trap_triggered=trap_note,
                    )
                )
            else:
                mem_strength = 0.68 * mastery.retrievability + 0.32 * mastery.depth
                diff_drag = (0.11 if is_mcq else 0.17) * diff_norm + 0.08 * node.volatility * (
                    1.0 - mastery.retrievability
                )
                p_recall = _clamp(
                    0.15
                    + mcq_bonus
                    + 0.96 * mem_strength
                    - diff_drag
                    - 0.20 * san_penalty
                    - 0.07 * time_pressure,
                    0.04,
                    0.985,
                )
                recall_passed = rng.random() < p_recall
                if recall_passed:
                    checkpoints.append(
                        CheckpointOutcome(
                            phase="recall_memory",
                            passed=True,
                            note=(
                                f"清晰提取核心定理与模板（R={mastery.retrievability:.2f}, "
                                f"depth={mastery.depth:.2f}）"
                            ),
                            trap_triggered=None,
                        )
                    )
                else:
                    trap_note = rng.choice(node.common_traps)
                    reason = (
                        "FSRS 记忆衰减导致公式/边界残缺"
                        if mastery.retrievability < 0.60
                        else "概念深度不足引发条件误套"
                    )
                    checkpoints.append(
                        CheckpointOutcome(
                            phase="recall_memory",
                            passed=False,
                            note=f"{reason}，触发真实翻车点：{trap_note}",
                            trap_triggered=trap_note,
                        )
                    )

            # --- Checkpoint 3: execute_solution ---
            if not mastery.unlocked:
                exec_passed = False
                checkpoints.append(
                    CheckpointOutcome(
                        phase="execute_solution",
                        passed=False,
                        note="缺乏基本知识框架，无法完成有效推导",
                        trap_triggered=trap_note,
                    )
                )
            else:
                exec_skill = 0.70 * weighted_skill + 0.30 * mastery.proficiency
                p_exec = _clamp(
                    0.18
                    + mcq_bonus * 1.1
                    + 0.94 * exec_skill
                    - (0.14 if is_mcq else 0.21) * diff_norm
                    - 0.26 * san_penalty
                    - 0.20 * time_pressure,
                    0.05,
                    0.98,
                )
                if not scan_passed:
                    p_exec *= 0.48
                if not recall_passed:
                    if slot.q_type == QuestionType.BIG:
                        p_exec *= (
                            0.24
                            if (resolved_profile.risk_appetite >= 0.7 and mastery.depth >= 0.65)
                            else 0.10
                        )
                    else:
                        p_exec *= 0.22

                exec_passed = rng.random() < p_exec
                if exec_passed:
                    checkpoints.append(
                        CheckpointOutcome(
                            phase="execute_solution",
                            passed=True,
                            note="推导路径清晰，计算与步骤落笔完整",
                            trap_triggered=None,
                        )
                    )
                else:
                    exec_trap = trap_note
                    if exec_trap is None and (not scan_passed or rng.random() < 0.72):
                        exec_trap = rng.choice(node.common_traps)
                        trap_note = exec_trap
                    checkpoints.append(
                        CheckpointOutcome(
                            phase="execute_solution",
                            passed=False,
                            note=(
                                f"执行阶段踩坑中断：{exec_trap}"
                                if exec_trap
                                else "草稿计算卡壳或步骤推导失误"
                            ),
                            trap_triggered=exec_trap,
                        )
                    )

            # --- Time Spent & Archetype Stop-Loss / Grind Dynamics ---
            skill_speed = 1.24 - 0.46 * (mastery.proficiency if mastery.unlocked else 0.20)
            base_time = (
                slot.ideal_minutes
                * skill_speed
                / resolved_profile.speed_multiplier
                * rng.uniform(0.90, 1.12)
            )
            stop_loss_cap = slot.ideal_minutes * resolved_profile.max_time_ratio

            decided_skip = False
            if not mastery.unlocked:
                was_stuck = True
                if rng.random() < resolved_profile.skip_willingness:
                    decided_skip = True
                    desired_time = slot.ideal_minutes * rng.uniform(0.22, 0.42)
                else:
                    # Stubbornly stares/hacks at an unlearned problem before giving up.
                    desired_time = min(
                        base_time * rng.uniform(0.95, 1.45),
                        stop_loss_cap * 0.85,
                    )
            elif not recall_passed or not exec_passed:
                was_stuck = True
                if (
                    slot.q_type == QuestionType.BIG
                    and not recall_passed
                    and rng.random() < resolved_profile.skip_willingness * 0.62
                ):
                    decided_skip = True
                    desired_time = min(
                        slot.ideal_minutes * rng.uniform(0.45, 0.75),
                        stop_loss_cap,
                    )
                else:
                    grind_mult = (
                        rng.uniform(1.45, 2.35)
                        if slot.q_type == QuestionType.BIG
                        else rng.uniform(1.18, 1.75)
                    )
                    desired_time = min(base_time * grind_mult, stop_loss_cap)

                    # High-risk overtime breakthrough mechanic: burning >1.5x ideal time on a BIG
                    # question gives a genuine chance to clutch-solve it at steep clock cost!
                    if (
                        slot.q_type == QuestionType.BIG
                        and desired_time >= slot.ideal_minutes * 1.50
                        and mastery.depth >= 0.52
                        and desired_time <= remaining_min
                    ):
                        clutch_prob = (
                            0.26 if recall_passed else 0.14
                        ) * (0.6 + 0.5 * resolved_profile.risk_appetite)
                        if rng.random() < clutch_prob:
                            clutch_breakthrough = True
                            exec_passed = True
                            checkpoints[-1] = CheckpointOutcome(
                                phase="execute_solution",
                                passed=True,
                                note="超时死磕后灵光乍现，逆境破局绝杀该大题！",
                                trap_triggered=None,
                            )
            else:
                desired_time = min(base_time, stop_loss_cap)

            # Enforce strict 180-minute ceiling.
            actual_time = min(desired_time, remaining_min)
            if desired_time > remaining_min + 1e-6:
                was_time_clamped = True

            start_min = round(t_now, 2)
            t_now = min(duration_minutes, t_now + actual_time)
            end_min = round(t_now, 2)
            time_spent_min = round(max(0.0, end_min - start_min), 2)

            # --- Steep Score & Status Adjudication ---
            awarded_score = 0.0
            status = QuestionStatus.TRAPPED

            if was_time_clamped:
                avail_ratio = remaining_min / max(desired_time, 1e-6)
                if avail_ratio < 0.30 or not mastery.unlocked:
                    status = QuestionStatus.TIMEOUT
                    awarded_score = 0.0
                    time_exhausted_questions += 1
                elif slot.q_type == QuestionType.BIG and recall_passed:
                    # Frantic last-minute partial step salvage!
                    status = QuestionStatus.PARTIAL
                    raw = slot.max_score * _clamp(avail_ratio * 0.65, 0.15, 0.55)
                    awarded_score = ExamJudge._quantize_big_score(raw, slot.max_score)
                else:
                    status = QuestionStatus.TIMEOUT
                    awarded_score = 0.0
                    time_exhausted_questions += 1
            elif not mastery.unlocked:
                status = QuestionStatus.SKIPPED if decided_skip else QuestionStatus.TRAPPED
                awarded_score = 0.0
            elif slot.q_type == QuestionType.MCQ:
                if scan_passed and recall_passed and exec_passed:
                    status = QuestionStatus.SOLVED
                    awarded_score = slot.max_score
                elif recall_passed and rng.random() < (0.30 if scan_passed else 0.18):
                    # Eliminated distractors via recalled concept and picked right option.
                    status = QuestionStatus.SOLVED
                    awarded_score = slot.max_score
                else:
                    status = QuestionStatus.SKIPPED if decided_skip else QuestionStatus.TRAPPED
                    awarded_score = 0.0
            elif slot.q_type == QuestionType.FILL:
                if scan_passed and recall_passed and exec_passed:
                    status = QuestionStatus.SOLVED
                    awarded_score = slot.max_score
                else:
                    status = QuestionStatus.SKIPPED if decided_skip else QuestionStatus.TRAPPED
                    awarded_score = 0.0
            else:
                # BIG question: deliberately steep grading distribution (avoid mediocre averages).
                if clutch_breakthrough:
                    status = QuestionStatus.SOLVED
                    ratio = 1.0 if scan_passed else rng.uniform(0.85, 0.92)
                    awarded_score = ExamJudge._quantize_big_score(
                        slot.max_score * ratio, slot.max_score
                    )
                elif scan_passed and recall_passed and exec_passed:
                    status = QuestionStatus.SOLVED
                    # Full marks ~80% of the time; slight 1-pt polish deduction ~20%.
                    ratio = 1.0 if rng.random() < 0.80 else rng.uniform(0.86, 0.93)
                    awarded_score = ExamJudge._quantize_big_score(
                        slot.max_score * ratio, slot.max_score
                    )
                elif (not scan_passed) and recall_passed and exec_passed:
                    # Strong method, missed a subtle boundary/condition -> high partial credit.
                    status = QuestionStatus.PARTIAL
                    awarded_score = ExamJudge._quantize_big_score(
                        slot.max_score * rng.uniform(0.68, 0.82), slot.max_score
                    )
                elif recall_passed and (not exec_passed):
                    # Right formula/idea, slipped in execution.
                    if trap_note is not None and rng.random() < 0.55:
                        status = QuestionStatus.TRAPPED
                        awarded_score = ExamJudge._quantize_big_score(
                            slot.max_score * rng.uniform(0.22, 0.38), slot.max_score
                        )
                    else:
                        status = QuestionStatus.PARTIAL
                        awarded_score = ExamJudge._quantize_big_score(
                            slot.max_score * rng.uniform(0.45, 0.65), slot.max_score
                        )
                elif decided_skip:
                    status = QuestionStatus.SKIPPED
                    awarded_score = 0.0
                else:
                    # Recall failed -> stepped directly into a real common_trap!
                    status = QuestionStatus.TRAPPED
                    awarded_score = ExamJudge._quantize_big_score(
                        slot.max_score * rng.uniform(0.0, 0.18), slot.max_score
                    )

            awarded_score = round(_clamp(awarded_score, 0.0, slot.max_score), 2)
            lost_points = round(max(0.0, slot.max_score - awarded_score), 4)

            loss_attribution: LossAttribution | None = None
            if lost_points > 1e-6:
                loss_attribution = ExamJudge._choose_loss_attribution(
                    mastery=mastery,
                    status=status,
                    was_time_clamped=was_time_clamped,
                    time_pressure=time_pressure,
                    san_before=san_before,
                    san_penalty=san_penalty,
                    scan_passed=scan_passed,
                    recall_passed=recall_passed,
                    exec_passed=exec_passed,
                )
                loss_breakdown[loss_attribution] = round(
                    loss_breakdown.get(loss_attribution, 0.0) + lost_points, 4
                )

            san = ExamJudge._update_san(
                san=san_before,
                slot=slot,
                node=node,
                status=status,
                profile=resolved_profile,
                clutch_breakthrough=clutch_breakthrough,
                was_stuck=was_stuck,
            )

            drama_score = ExamJudge._compute_drama_score(
                slot=slot,
                node=node,
                status=status,
                awarded_score=awarded_score,
                time_spent_min=time_spent_min,
                trap_note=trap_note if status != QuestionStatus.SOLVED else None,
                clutch_breakthrough=clutch_breakthrough,
                loss_attribution=loss_attribution,
                san_after=san,
            )

            attempts.append(
                QuestionAttempt(
                    num=slot.num,
                    node_id=slot.node_id,
                    max_score=slot.max_score,
                    awarded_score=awarded_score,
                    status=status,
                    start_min=start_min,
                    end_min=end_min,
                    time_spent_min=time_spent_min,
                    drama_score=drama_score,
                    seen_keywords=seen_keywords,
                    missed_keywords=missed_keywords,
                    checkpoints=checkpoints,
                    loss_attribution=loss_attribution,
                    trap_note=trap_note if status != QuestionStatus.SOLVED else None,
                    san_after=san,
                    q_type=slot.q_type,
                )
            )

        total_max_score = round(sum(s.max_score for s in slots), 2)
        total_awarded_score = round(sum(a.awarded_score for a in attempts), 2)

        return ExamTrace(
            exam_id=exam_id,
            subject=subject,
            archetype=resolved_profile.archetype,
            seed=seed,
            duration_minutes=duration_minutes,
            total_max_score=total_max_score,
            total_awarded_score=total_awarded_score,
            san_start=san_start,
            san_end=san,
            time_exhausted_questions=time_exhausted_questions,
            loss_breakdown=loss_breakdown,
            attempts=attempts,
        )
