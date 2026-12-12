"""WS-4 Issue #12: Same-Seed Multi-Archetype Arena Comparison Engine.

Executes STEADY / ANXIOUS / HYBRID / GAMBLER profiles on the EXACT same RNG seed,
target 985 school cutoff draw, random event cadence, and Math-I/408 exam papers,
computing trajectory comparison metrics and final leaderboard rankings.
"""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path

from pydantic import BaseModel, Field

from spire_sim.dynamics import ExamYearDifficulty
from spire_sim.runner.engine import FortyWeekRunner
from spire_sim.runner.models import CompactRunLog, RunProfileId
from spire_sim.schemas import Archetype, Subject

DEFAULT_ARENA_PROFILES: tuple[RunProfileId, ...] = (
    RunProfileId.STEADY_RED,
    RunProfileId.BLUE_ZHANGYU,
    RunProfileId.RED_TO_HYBRID,
    RunProfileId.GAMBLER_TILT_SWITCH,
)


class ArenaLeaderboardEntry(BaseModel):
    """Ranked outcome row for a single strategy/archetype inside a same-seed Arena."""

    rank: int = Field(ge=1)
    profile_id: RunProfileId
    profile_name: str
    archetype: Archetype
    initial_math1_route: str
    final_math1_route: str
    math1_exam_strategy: str
    final_total_score: float
    final_math1_score: float
    final_cs408_score: float
    final_eng1_score: float
    final_politics_score: float
    pre_exam_win_rate: float
    final_san: float
    total_hours_spent: float
    math1_cards_unlocked: int
    cards_unlocked: int
    route_switches: int
    events_triggered: int
    admitted: bool
    math1_mock_trajectory: list[tuple[int, float, float]] = Field(default_factory=list)


class ArenaTrajectorySummary(BaseModel):
    """40-week trajectory curves & stress/recovery metrics for cross-archetype plotting."""

    profile_id: str
    weekly_win_rates: list[float]
    weekly_san: list[float]
    weekly_unlocked: list[int]
    weekly_mean_r: list[float]
    min_san: float
    max_win_rate: float
    mock_scores: list[tuple[int, float, float]]


class ArenaComparisonBundle(BaseModel):
    """Same-seed multi-archetype Arena bundle consumed by CLI, Markdown reports, and Studio."""

    bundle_id: str
    school_id: str
    school_name: str
    seed: int
    exam_year_difficulty: str
    candidate_id: str
    target_total_cutoff: float
    runs: list[CompactRunLog] = Field(default_factory=list)
    leaderboard: list[ArenaLeaderboardEntry] = Field(default_factory=list)
    trajectories: dict[str, ArenaTrajectorySummary] = Field(default_factory=dict)
    comparison_notes: list[str] = Field(default_factory=list)


def run_arena_comparison(
    school_id: str = "zju_cs_11408",
    seed: int = 2026,
    exam_year_difficulty: ExamYearDifficulty | str = "normal",
    profiles: Sequence[RunProfileId | str] | None = None,
    *,
    candidate_id: str | None = None,
    budget_hours_total: float = 2500.0,
    runner: FortyWeekRunner | None = None,
) -> ArenaComparisonBundle:
    """Run multiple archetypes on the exact same seed, paper, events, and cutoff draw."""
    engine = runner or FortyWeekRunner()
    year_diff = ExamYearDifficulty(exam_year_difficulty)
    cand_id = candidate_id or "ordinary_fulltime"
    profile_list = [RunProfileId(p) for p in (profiles if profiles is not None else DEFAULT_ARENA_PROFILES)]
    if not profile_list:
        raise ValueError("Arena comparison requires at least one profile.")

    runs: list[CompactRunLog] = []
    trajectories: dict[str, ArenaTrajectorySummary] = {}
    entries: list[ArenaLeaderboardEntry] = []

    for pid in profile_list:
        log = engine.run(
            profile_id=pid,
            school_id=school_id,
            seed=seed,
            budget_hours_total=budget_hours_total,
            exam_year_difficulty=year_diff.value,
            candidate_id=cand_id,
        )
        runs.append(log)

        win_rates = [w.monte_carlo.win_rate for w in log.weeks]
        sans = [w.san for w in log.weeks]
        unlocked = [w.unlocked_count for w in log.weeks]
        mean_rs = [w.mean_r_unlocked for w in log.weeks]
        trajectories[pid.value] = ArenaTrajectorySummary(
            profile_id=pid.value,
            weekly_win_rates=win_rates,
            weekly_san=sans,
            weekly_unlocked=unlocked,
            weekly_mean_r=mean_rs,
            min_san=round(min(sans), 1) if sans else log.summary.final_san,
            max_win_rate=round(max(win_rates), 4) if win_rates else log.summary.pre_exam_win_rate,
            mock_scores=list(log.summary.math1_mock_trajectory),
        )

        scores = log.final_exam.subject_scores
        entries.append(
            ArenaLeaderboardEntry(
                rank=1,
                profile_id=log.profile_id,
                profile_name=log.profile_name,
                archetype=log.archetype,
                initial_math1_route=log.initial_math1_route,
                final_math1_route=log.weeks[-1].active_math1_route if log.weeks else log.initial_math1_route,
                math1_exam_strategy=log.math1_exam_strategy,
                final_total_score=log.summary.final_total_score,
                final_math1_score=log.summary.final_math1_score,
                final_cs408_score=log.summary.final_cs408_score,
                final_eng1_score=scores[Subject.ENG1],
                final_politics_score=scores[Subject.POLITICS],
                pre_exam_win_rate=log.summary.pre_exam_win_rate,
                final_san=log.summary.final_san,
                total_hours_spent=log.summary.total_hours_spent,
                math1_cards_unlocked=log.summary.math1_cards_unlocked,
                cards_unlocked=log.summary.cards_unlocked,
                route_switches=log.summary.route_switches,
                events_triggered=log.summary.events_triggered,
                admitted=log.summary.admitted,
                math1_mock_trajectory=list(log.summary.math1_mock_trajectory),
            )
        )

    entries.sort(
        key=lambda e: (e.admitted, e.final_total_score, e.pre_exam_win_rate),
        reverse=True,
    )
    leaderboard = [entry.model_copy(update={"rank": idx}) for idx, entry in enumerate(entries, start=1)]

    first = runs[0]
    notes = _build_comparison_notes(runs, leaderboard)
    return ArenaComparisonBundle(
        bundle_id=f"arena_{school_id}_{year_diff.value}_s{seed}",
        school_id=first.target_school_id,
        school_name=first.target_school_name,
        seed=seed,
        exam_year_difficulty=year_diff.value,
        candidate_id=cand_id,
        target_total_cutoff=first.final_exam.target_total_cutoff,
        runs=runs,
        leaderboard=leaderboard,
        trajectories=trajectories,
        comparison_notes=notes,
    )


def _build_comparison_notes(
    runs: list[CompactRunLog],
    leaderboard: list[ArenaLeaderboardEntry],
) -> list[str]:
    notes: list[str] = []
    if not leaderboard:
        return notes
    top = leaderboard[0]
    bot = leaderboard[-1]
    spread = round(top.final_total_score - bot.final_total_score, 1)
    notes.append(
        f"同种子({runs[0].seed})同卷同线竞技：{top.profile_name} 以 {top.final_total_score:.1f} 分夺魁，"
        f"领先末位 {bot.profile_name}（{bot.final_total_score:.1f} 分）达 {spread:.1f} 分。"
    )

    by_id = {r.profile_id: r for r in runs}
    if RunProfileId.STEADY_RED in by_id and RunProfileId.BLUE_ZHANGYU in by_id:
        st = by_id[RunProfileId.STEADY_RED]
        bl = by_id[RunProfileId.BLUE_ZHANGYU]
        st_to = st.final_exam.math1_solving_trace.timeout_blank_count if st.final_exam.math1_solving_trace else 0
        bl_to = bl.final_exam.math1_solving_trace.timeout_blank_count if bl.final_exam.math1_solving_trace else 0
        notes.append(
            f"考场作答策略对比：{st.profile_name}（{st.math1_exam_strategy}）数一 {st.summary.final_math1_score:.0f} 分 / 超时白卷 {st_to} 题；"
            f"{bl.profile_name}（{bl.math1_exam_strategy}）数一 {bl.summary.final_math1_score:.0f} 分 / 超时白卷 {bl_to} 题，终局 SAN {bl.summary.final_san:.0f}。"
        )

    if RunProfileId.GAMBLER_TILT_SWITCH in by_id:
        gm = by_id[RunProfileId.GAMBLER_TILT_SWITCH]
        sw_note = f"触发 {gm.summary.route_switches} 次破防换轨" if gm.summary.route_switches > 0 else "未触发换轨"
        notes.append(
            f"赌狗跳前置风险：{gm.profile_name} {sw_note}，408 解锁仅 {gm.summary.cards_unlocked - gm.summary.math1_cards_unlocked} 节点，"
            f"408 终局 {gm.summary.final_cs408_score:.0f} 分，SAN 跌至 {gm.summary.final_san:.0f}。"
        )

    # Highlight most divergent random-event choices across runs
    event_weeks = [w.week for w in runs[0].weeks if w.event is not None]
    if event_weeks:
        best_wk = max(
            event_weeks,
            key=lambda wk: (
                len({r.weeks[wk - 1].event.choice_id for r in runs if r.weeks[wk - 1].event is not None}),
                -wk,
            ),
        )
        ev_title = runs[0].weeks[best_wk - 1].event.title  # type: ignore[union-attr]
        choices_str = " / ".join(
            f"{r.archetype.value}→{r.weeks[best_wk - 1].event.choice_label}"  # type: ignore[union-attr]
            for r in runs
            if r.weeks[best_wk - 1].event is not None
        )
        notes.append(f"同局 W{best_wk} 随机事件「{ev_title}」流派分歧：{choices_str}。")
    return notes


def save_arena_bundle(arena: ArenaComparisonBundle, out_path: Path | str) -> Path:
    """Serialize ArenaComparisonBundle to UTF-8 JSON."""
    path = Path(out_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(arena.model_dump_json(indent=None), encoding="utf-8")
    return path
