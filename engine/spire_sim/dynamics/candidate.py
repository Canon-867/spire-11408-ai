"""WS-2: Real Candidate Profile (decoupling student baseline & real schedule from teacher routes).

Designed for BOTH AI strategy agents and real human 11408 candidates ("Human Copilot" mode).
"""

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, Field

from spire_sim.schemas import Subject


class ExamYearDifficulty(StrEnum):
    EASY = "easy"        # 奇数年偏易（如 2021/2023，常规计算偏多）
    NORMAL = "normal"    # 标准难度年份
    HARD = "hard"        # 偶数年难题年（如 2020/2024，深概念/新题型拉分极狠）


class CandidateProfile(BaseModel):
    """Real-world cognitive baseline, calendar constraints, and study-method profile."""

    profile_id: str
    name: str
    description: str = ""
    # Initial undergraduate foundation per subject [0.05 = near-zero, 0.35 = ordinary, 0.65 = strong]
    math_foundation: float = Field(default=0.36, ge=0.05, le=0.80)
    cs408_foundation: float = Field(default=0.34, ge=0.05, le=0.80)
    eng1_foundation: float = Field(default=0.45, ge=0.10, le=0.85)
    politics_foundation: float = Field(default=0.25, ge=0.05, le=0.70)

    # Weekly effective focused hours (excluding phone distractions / meals)
    weekly_hours_default: float = Field(default=58.0, ge=10.0, le=80.0)
    # Optional per-week overrides (e.g. finals weeks W13-W16 drop to 26h, summer W19-W26 rise to 64h)
    weekly_hours_overrides: dict[int, float] = Field(default_factory=dict)

    # Study habit: fraction of study time spent passively watching lectures vs active problem solving
    # Healthy range: 0.25 ~ 0.40; "虚假努力" trap: >= 0.65
    passive_video_ratio: float = Field(default=0.35, ge=0.05, le=0.90)

    # Cognitive ceiling / resilience
    stress_resilience: float = Field(default=1.0, ge=0.6, le=1.4)

    def foundation_for(self, subject: Subject) -> float:
        if subject == Subject.MATH1:
            return self.math_foundation
        if subject == Subject.CS408:
            return self.cs408_foundation
        if subject == Subject.ENG1:
            return self.eng1_foundation
        return self.politics_foundation

    def hours_for_week(self, week: int) -> float:
        return self.weekly_hours_overrides.get(week, self.weekly_hours_default)

    def total_calendar_budget(self, start_week: int = 1, end_week: int = 40) -> float:
        return round(sum(self.hours_for_week(w) for w in range(start_week, end_week + 1)), 1)


def _build_campus_schedule() -> dict[int, float]:
    """Realistic junior-year college student calendar (finals dip in May-Jun, summer surge Jul-Aug)."""
    sched: dict[int, float] = {}
    # W13-W16: Spring semester finals & course projects
    for w in range(13, 17):
        sched[w] = 28.0
    # W19-W26: Summer vacation full-time sprint
    for w in range(19, 27):
        sched[w] = 62.0
    # W31-W40: Autumn final stretch
    for w in range(31, 41):
        sched[w] = 56.0
    return sched


CANDIDATE_PRESETS: dict[str, CandidateProfile] = {
    "ordinary_fulltime": CandidateProfile(
        profile_id="ordinary_fulltime",
        name="普通工科脱产考生（基准画像）",
        description="双非/普通211工科背景，本科高数线代基础一般（0.36），全职脱产日均8.3h有效专注，听课35%+刷题复盘65%。",
        math_foundation=0.36,
        cs408_foundation=0.34,
        eng1_foundation=0.46,
        politics_foundation=0.25,
        weekly_hours_default=58.0,
        passive_video_ratio=0.35,
        stress_resilience=1.0,
    ),
    "strong_math_985": CandidateProfile(
        profile_id="strong_math_985",
        name="强数学基础考生（985理工/竞赛底子）",
        description="本科数学功底扎实（0.62），理解抽象概念快、自学刷题比例高（75%），适合蓝开深挖冲刺偶数年高分。",
        math_foundation=0.62,
        cs408_foundation=0.45,
        eng1_foundation=0.55,
        politics_foundation=0.25,
        weekly_hours_default=56.0,
        passive_video_ratio=0.25,
        stress_resilience=1.12,
    ),
    "weak_cross_major": CandidateProfile(
        profile_id="weak_cross_major",
        name="跨考弱数学基础考生",
        description="跨考计算机且数学底子薄弱（0.16），直接啃高难概念易受挫，需稳扎稳打循序渐进。",
        math_foundation=0.16,
        cs408_foundation=0.18,
        eng1_foundation=0.48,
        politics_foundation=0.28,
        weekly_hours_default=60.0,
        passive_video_ratio=0.40,
        stress_resilience=0.92,
    ),
    "passive_video_trap": CandidateProfile(
        profile_id="passive_video_trap",
        name="虚假努力考生（75%看网课不动笔）",
        description="与基准考生同等底子和工时（58h/周），但 75% 时间都在倍速看网课“听懂了”，仅 25% 独立闭卷做题复盘。",
        math_foundation=0.36,
        cs408_foundation=0.34,
        eng1_foundation=0.46,
        politics_foundation=0.25,
        weekly_hours_default=58.0,
        passive_video_ratio=0.75,
        stress_resilience=1.0,
    ),
    "campus_junior_busy": CandidateProfile(
        profile_id="campus_junior_busy",
        name="在校大三考生（含期末周降额 + 暑假爆发）",
        description="平时周有效工时 46h，W13-W16 期末周跌至 28h，暑假 W19-W26 拉满 62h，总工时约 2020h。",
        math_foundation=0.36,
        cs408_foundation=0.35,
        eng1_foundation=0.48,
        politics_foundation=0.25,
        weekly_hours_default=46.0,
        weekly_hours_overrides=_build_campus_schedule(),
        passive_video_ratio=0.35,
        stress_resilience=0.98,
    ),
}


def get_candidate_preset(profile_id: str) -> CandidateProfile:
    if profile_id not in CANDIDATE_PRESETS:
        raise KeyError(
            f"Unknown candidate preset '{profile_id}'. Available: {sorted(CANDIDATE_PRESETS)}"
        )
    return CANDIDATE_PRESETS[profile_id]
