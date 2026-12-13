"""WS-4 Issue #14: Authentic 11408 Kaoyan Random Events (`?` encounters) loader & scheduler.

Models 24+ authentic 40-week Kaoyan study events spanning Act I, II, and III with
archetype-weighted tactical choices and zero relics/potions.
"""

from __future__ import annotations

import json
import random
from functools import lru_cache
from pathlib import Path
from typing import Any, Final, Literal

from pydantic import BaseModel, Field, PrivateAttr, model_validator

from spire_sim.schemas import Act, Archetype, Subject

DEFAULT_EVENTS_PATH: Final[Path] = (
    Path(__file__).resolve().parents[3] / "data" / "events" / "events.json"
)

_ACT_WEEK_BOUNDS: Final[dict[Act, tuple[int, int]]] = {
    Act.ACT1_FOUNDATION: (2, 16),
    Act.ACT2_REINFORCEMENT: (17, 30),
    Act.ACT3_SPRINT: (31, 40),
}

_DEFAULT_EXCLUDE_WEEKS: Final[frozenset[int]] = frozenset({1, 8, 16, 17, 22, 28, 34, 38})

EventTier = Literal["milestone", "seasonal", "campus"]


class EventValidationError(ValueError):
    """Raised when the random events catalog violates schema or domain invariants."""


class EventTriggerConditions(BaseModel):
    """Context boosters for period-specific Kaoyan random events."""

    year_difficulties: list[Literal["easy", "normal", "hard"]] | None = None
    candidate_ids: list[str] | None = None
    boost_multiplier: float = Field(default=2.2, ge=1.0, le=5.0)


class RandomEventChoice(BaseModel):
    """A tactical response choice for a 40-week Kaoyan random event."""

    choice_id: str = Field(pattern=r"^[a-z0-9_]+$")
    label: str = Field(min_length=1)
    description: str = Field(min_length=1)
    archetype_weights: dict[Archetype, float]
    hours_delta: float = Field(default=0.0, ge=-15.0, le=15.0)
    san_delta: float = Field(default=0.0, ge=-25.0, le=25.0)
    fatigue_delta: float = Field(default=0.0, ge=-25.0, le=25.0)
    review_boost: float = Field(default=0.0, ge=0.0, le=12.0)
    depth_boost: float = Field(default=0.0, ge=-0.10, le=0.10)
    prof_boost: float = Field(default=0.0, ge=-0.10, le=0.10)
    target_subject: Subject | None = None

    @model_validator(mode="after")
    def _validate_weights(self) -> RandomEventChoice:
        for arch in (Archetype.STEADY, Archetype.GAMBLER, Archetype.ANXIOUS):
            if arch not in self.archetype_weights:
                raise ValueError(
                    f"Choice '{self.choice_id}' missing archetype_weights for '{arch.value}'"
                )
            if self.archetype_weights[arch] < 0.0:
                raise ValueError(
                    f"Choice '{self.choice_id}' has negative weight for '{arch.value}'"
                )
        return self


class RandomEventDef(BaseModel):
    """Definition of a single authentic 11408 Kaoyan random event."""

    event_id: str = Field(pattern=r"^[a-z0-9_]+$")
    title: str = Field(min_length=1)
    act: Act
    min_week: int = Field(ge=1, le=40)
    max_week: int = Field(ge=1, le=40)
    period_id: str | None = None
    period_label: str | None = None
    calendar_month: str | None = None
    event_tier: EventTier = "seasonal"
    weight: float = Field(default=1.0, gt=0.0, le=5.0)
    condition_hint: str | None = None
    trigger_conditions: EventTriggerConditions | None = None
    description: str = Field(min_length=1)
    tags: list[str] = Field(default_factory=list)
    choices: list[RandomEventChoice] = Field(min_length=2, max_length=3)

    @model_validator(mode="after")
    def _validate_event_structure(self) -> RandomEventDef:
        if self.act not in _ACT_WEEK_BOUNDS:
            raise ValueError(f"Event '{self.event_id}' cannot use act '{self.act.value}'")
        lo, hi = _ACT_WEEK_BOUNDS[self.act]
        if self.min_week > self.max_week:
            raise ValueError(
                f"Event '{self.event_id}' min_week ({self.min_week}) > max_week ({self.max_week})"
            )
        if self.min_week < lo or self.max_week > hi:
            raise ValueError(
                f"Event '{self.event_id}' window [{self.min_week}, {self.max_week}] "
                f"must fall inside {self.act.value} [{lo}, {hi}]"
            )

        seen_choices: set[str] = set()
        for ch in self.choices:
            if ch.choice_id in seen_choices:
                raise ValueError(
                    f"Event '{self.event_id}' has duplicate choice_id '{ch.choice_id}'"
                )
            seen_choices.add(ch.choice_id)

        for arch in (Archetype.STEADY, Archetype.GAMBLER, Archetype.ANXIOUS):
            total_w = sum(ch.archetype_weights[arch] for ch in self.choices)
            if total_w <= 0.0:
                raise ValueError(
                    f"Event '{self.event_id}' has zero total weight for archetype '{arch.value}'"
                )
        return self


class EventCatalog(BaseModel):
    """Validated collection of 11408 Kaoyan random events."""

    schema_version: str = "0.4.0"
    events: list[RandomEventDef] = Field(min_length=1)

    _event_index: dict[str, RandomEventDef] = PrivateAttr(default_factory=dict)

    @model_validator(mode="after")
    def _build_index(self) -> EventCatalog:
        idx: dict[str, RandomEventDef] = {}
        for ev in self.events:
            if ev.event_id in idx:
                raise EventValidationError(f"Duplicate event_id detected: '{ev.event_id}'")
            idx[ev.event_id] = ev
        self._event_index = idx
        return self

    def __len__(self) -> int:
        return len(self.events)

    def get_event(self, event_id: str) -> RandomEventDef:
        if event_id not in self._event_index:
            raise KeyError(f"Unknown event_id: '{event_id}'")
        return self._event_index[event_id]

    def events_for_act(self, act: Act | str) -> list[RandomEventDef]:
        target = Act(act)
        return [ev for ev in self.events if ev.act == target]

    def events_for_period(self, period_id: str) -> list[RandomEventDef]:
        return [ev for ev in self.events if ev.period_id == period_id]

    def period_ids(self) -> list[str]:
        seen: list[str] = []
        for ev in self.events:
            if ev.period_id and ev.period_id not in seen:
                seen.append(ev.period_id)
        return seen

    def eligible_events(self, week: int, act: Act | str | None = None) -> list[RandomEventDef]:
        target_act = Act(act) if act is not None else None
        return [
            ev
            for ev in self.events
            if (target_act is None or ev.act == target_act)
            and ev.min_week <= week <= ev.max_week
        ]


@lru_cache(maxsize=4)
def _load_cached_events(resolved_path: Path) -> EventCatalog:
    raw: Any = json.loads(resolved_path.read_text(encoding="utf-8"))
    return EventCatalog.model_validate(raw)


def load_events(path: Path | str | None = None) -> EventCatalog:
    """Load and strictly validate Kaoyan random events catalog from JSON."""
    file_path = Path(path) if path is not None else DEFAULT_EVENTS_PATH
    if not file_path.is_file():
        raise FileNotFoundError(f"Events catalog not found: {file_path}")
    if path is None:
        return _load_cached_events(file_path.resolve())
    raw: Any = json.loads(file_path.read_text(encoding="utf-8"))
    return EventCatalog.model_validate(raw)


_NEGATIVE_EVENT_TAGS: Final[frozenset[str]] = frozenset({
    "burnout",
    "health",
    "illness",
    "anxiety",
    "distraction",
    "setback",
    "insomnia",
    "noise",
    "weather",
    "pressure",
    "cutoff",
    "conflict",
})

EventPolarity = Literal["negative", "low_yield", "neutral", "positive"]


def classify_event_polarity(ev: RandomEventDef) -> EventPolarity:
    """Classify an event as negative, low_yield, neutral, or positive from its choices and tags."""
    if not ev.choices:
        return "neutral"
    avg_san = sum(ch.san_delta for ch in ev.choices) / len(ev.choices)
    avg_hours = sum(ch.hours_delta for ch in ev.choices) / len(ev.choices)
    avg_gain = sum(ch.depth_boost + ch.prof_boost for ch in ev.choices) / len(ev.choices)
    has_neg_tag = any(t.lower() in _NEGATIVE_EVENT_TAGS for t in ev.tags)

    if avg_san <= -2.0 or (has_neg_tag and avg_hours < 0.0):
        return "negative"
    if avg_hours <= -0.5 or avg_gain <= 0.008:
        return "low_yield"
    if avg_san >= 1.0 and avg_gain >= 0.025:
        return "positive"
    return "neutral"


def compute_san_health_risk(
    san: float,
    health: float,
) -> dict[str, float]:
    """Compute how SAN (心态) and Health (健康) shift negative/low-yield event weights and SAN recovery.

    Lower SAN or lower Health increases the probability of rolling negative or low-yield events;
    when such an event resolves under low SAN, a rebound SAN recovery bonus helps stabilize mindset.
    """
    san_deficit = max(0.0, 68.0 - san) / 68.0
    health_deficit = max(0.0, 72.0 - health) / 72.0
    neg_mult = round(min(2.8, 1.0 + san_deficit * 1.15 + health_deficit * 0.95), 3)
    low_yield_mult = round(min(2.2, 1.0 + san_deficit * 0.75 + health_deficit * 0.70), 3)
    pos_mult = round(max(0.45, 1.0 - san_deficit * 0.35 - health_deficit * 0.25), 3)
    # Rebound SAN recovery after enduring a negative/low-yield event while心态偏低
    rebound_san_recovery = round(
        4.0 + san_deficit * 10.0 if (san < 65.0 or health < 68.0) else 2.0, 1
    )
    return {
        "negative_weight_mult": neg_mult,
        "low_yield_weight_mult": low_yield_mult,
        "positive_weight_mult": pos_mult,
        "rebound_san_recovery": rebound_san_recovery,
    }


def _effective_event_weight(
    ev: RandomEventDef,
    diff_val: str | None,
    candidate_id: str | None,
    san: float | None = None,
    health: float | None = None,
) -> float:
    tier_mult = 1.35 if ev.event_tier == "milestone" else 1.0
    cond_mult = 1.0
    tc = ev.trigger_conditions
    if tc is not None and (tc.year_difficulties is not None or tc.candidate_ids is not None):
        matches_diff = tc.year_difficulties is None or (
            diff_val is not None and diff_val in tc.year_difficulties
        )
        matches_cand = tc.candidate_ids is None or (
            candidate_id is not None and candidate_id in tc.candidate_ids
        )
        if matches_diff and matches_cand:
            cond_mult = tc.boost_multiplier

    state_mult = 1.0
    if san is not None or health is not None:
        risk = compute_san_health_risk(
            san if san is not None else 80.0,
            health if health is not None else 85.0,
        )
        polarity = classify_event_polarity(ev)
        if polarity == "negative":
            state_mult = risk["negative_weight_mult"]
        elif polarity == "low_yield":
            state_mult = risk["low_yield_weight_mult"]
        elif polarity == "positive":
            state_mult = risk["positive_weight_mult"]

    return max(0.01, ev.weight * tier_mult * cond_mult * state_mult)


def _weighted_shuffle(
    pool: list[RandomEventDef],
    rng: random.Random,
    diff_val: str | None,
    candidate_id: str | None,
) -> list[RandomEventDef]:
    remaining = list(pool)
    ordered: list[RandomEventDef] = []
    while remaining:
        weights = [_effective_event_weight(ev, diff_val, candidate_id) for ev in remaining]
        total = sum(weights)
        u = rng.random() * total
        acc = 0.0
        chosen_idx = len(remaining) - 1
        for idx, w in enumerate(weights):
            acc += w
            if u <= acc:
                chosen_idx = idx
                break
        ordered.append(remaining.pop(chosen_idx))
    return ordered


def _pick_week_for_event(
    ev: RandomEventDef,
    blocked: set[int],
    scheduled: dict[int, RandomEventDef],
    rng: random.Random,
    min_week_gap: int,
) -> int | None:
    valid_weeks = [
        w
        for w in range(ev.min_week, ev.max_week + 1)
        if w not in blocked and w not in scheduled
    ]
    if not valid_weeks:
        return None
    if min_week_gap > 1 and scheduled:
        spaced = [w for w in valid_weeks if all(abs(w - prev) >= min_week_gap for prev in scheduled)]
        if spaced:
            return rng.choice(spaced)
    return rng.choice(valid_weeks)


def schedule_run_events(
    catalog: EventCatalog,
    seed: int,
    exclude_weeks: set[int] | frozenset[int] | None = None,
    count: int | None = None,
    exam_year_difficulty: Any = None,
    candidate_id: str | None = None,
    min_week_gap: int = 2,
) -> dict[int, RandomEventDef]:
    """Deterministically schedule 5-7 unique period-stratified random events across Act I / II / III.

    Uses only `(seed, exam_year_difficulty, candidate_id)` so all archetypes on the exact
    same Arena configuration encounter identical weekly `?` events.
    """
    diff_val = (
        str(exam_year_difficulty.value)
        if hasattr(exam_year_difficulty, "value")
        else (str(exam_year_difficulty) if exam_year_difficulty is not None else None)
    )
    rng = random.Random(seed + 7919)
    blocked = set(_DEFAULT_EXCLUDE_WEEKS if exclude_weeks is None else exclude_weeks)

    target_total = count if count is not None else rng.choice([6, 6, 7])
    target_total = max(3, min(9, target_total))

    scheduled: dict[int, RandomEventDef] = {}
    used_events: set[str] = set()

    has_periods = len(catalog.period_ids()) >= 6
    if has_periods:
        # Stratify across the 8 calendar periods across March -> December
        sept_or_oct = (
            ["p4_sept_syllabus_prereg"] if rng.random() < 0.5 else ["p5_oct_reg_past_papers"]
        )
        dec_slot = (
            ["p8_final_week_eve"] if rng.random() < 0.55 else ["p7_early_dec_cram"]
        )

        if target_total <= 4:
            slot_groups: list[tuple[str, ...]] = [
                ("p1_march_launch", "p2_late_spring_finals"),
                ("p3_summer_heat", "p4_sept_syllabus_prereg", "p5_oct_reg_past_papers"),
                ("p6_nov_confirm_mocks",),
                ("p7_early_dec_cram", "p8_final_week_eve"),
            ][:target_total]
        elif target_total == 5:
            slot_groups = [
                ("p1_march_launch",),
                ("p2_late_spring_finals",),
                ("p3_summer_heat",) if rng.random() < 0.5 else tuple(sept_or_oct),
                ("p4_sept_syllabus_prereg", "p5_oct_reg_past_papers"),
                ("p6_nov_confirm_mocks", "p7_early_dec_cram", "p8_final_week_eve"),
            ]
        elif target_total == 6:
            slot_groups = [
                ("p1_march_launch",),
                ("p2_late_spring_finals",),
                ("p3_summer_heat",),
                tuple(sept_or_oct),
                ("p6_nov_confirm_mocks",),
                tuple(dec_slot),
            ]
        elif target_total == 7:
            slot_groups = [
                ("p1_march_launch",),
                ("p2_late_spring_finals",),
                ("p3_summer_heat",),
                ("p4_sept_syllabus_prereg",),
                ("p5_oct_reg_past_papers",),
                ("p6_nov_confirm_mocks",),
                tuple(dec_slot),
            ]
        else:
            slot_groups = [
                ("p1_march_launch",),
                ("p2_late_spring_finals",),
                ("p3_summer_heat",),
                ("p4_sept_syllabus_prereg",),
                ("p5_oct_reg_past_papers",),
                ("p6_nov_confirm_mocks",),
                ("p7_early_dec_cram",),
                ("p8_final_week_eve",),
            ]
            while len(slot_groups) < target_total:
                slot_groups.append(tuple(catalog.period_ids()))

        for period_group in slot_groups:
            if len(scheduled) >= target_total:
                break
            pool = [
                ev
                for ev in catalog.events
                if ev.period_id in period_group and ev.event_id not in used_events
            ]
            # Fallback to adjacent periods in the group or same Act if strict group exhausted
            for ev in _weighted_shuffle(pool, rng, diff_val, candidate_id):
                chosen_week = _pick_week_for_event(ev, blocked, scheduled, rng, min_week_gap)
                if chosen_week is not None:
                    scheduled[chosen_week] = ev
                    used_events.add(ev.event_id)
                    break

        if len(scheduled) >= target_total:
            return dict(sorted(scheduled.items()))

    # Legacy act-level scheduling fallback or fill-up for any remaining slots
    if target_total == 5:
        quotas = {
            Act.ACT1_FOUNDATION: 2,
            Act.ACT2_REINFORCEMENT: 2,
            Act.ACT3_SPRINT: 1,
        }
        if rng.random() < 0.5:
            quotas[Act.ACT2_REINFORCEMENT] = 1
            quotas[Act.ACT3_SPRINT] = 2
    elif target_total == 6:
        quotas = {
            Act.ACT1_FOUNDATION: 2,
            Act.ACT2_REINFORCEMENT: 2,
            Act.ACT3_SPRINT: 2,
        }
    elif target_total >= 7:
        quotas = {
            Act.ACT1_FOUNDATION: 2,
            Act.ACT2_REINFORCEMENT: 3,
            Act.ACT3_SPRINT: target_total - 5,
        }
    else:
        quotas = {
            Act.ACT1_FOUNDATION: 1,
            Act.ACT2_REINFORCEMENT: 1,
            Act.ACT3_SPRINT: target_total - 2,
        }

    for act in (Act.ACT1_FOUNDATION, Act.ACT2_REINFORCEMENT, Act.ACT3_SPRINT):
        already_in_act = sum(1 for ev in scheduled.values() if ev.act == act)
        need = max(0, quotas[act] - already_in_act)
        if need == 0:
            continue
        pool = [ev for ev in catalog.events_for_act(act) if ev.event_id not in used_events]
        placed = 0
        for ev in _weighted_shuffle(pool, rng, diff_val, candidate_id):
            if placed >= need or len(scheduled) >= target_total:
                break
            chosen_week = _pick_week_for_event(ev, blocked, scheduled, rng, min_week_gap)
            if chosen_week is None:
                continue
            scheduled[chosen_week] = ev
            used_events.add(ev.event_id)
            placed += 1

    return dict(sorted(scheduled.items()))


def choose_event_option(
    event: RandomEventDef,
    archetype: Archetype | str,
    rng: random.Random,
) -> RandomEventChoice:
    """Pick a tactical choice via deterministic inverse-transform sampling over `archetype_weights`."""
    arch = Archetype(archetype)
    weights = [ch.archetype_weights[arch] ** 1.4 for ch in event.choices]
    total = sum(weights)
    if total <= 0.0:
        return event.choices[0]

    u = rng.random() * total
    acc = 0.0
    for ch, w in zip(event.choices, weights, strict=True):
        acc += w
        if u <= acc:
            return ch
    return event.choices[-1]
