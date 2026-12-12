"""WS-4 Issue #14: Authentic 11408 Kaoyan Random Events (`?` encounters) loader & scheduler.

Models 24+ authentic 40-week Kaoyan study events spanning Act I, II, and III with
archetype-weighted tactical choices and zero relics/potions.
"""

from __future__ import annotations

import json
import random
from functools import lru_cache
from pathlib import Path
from typing import Any, Final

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


class EventValidationError(ValueError):
    """Raised when the random events catalog violates schema or domain invariants."""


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

    schema_version: str = "0.3.0"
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


def schedule_run_events(
    catalog: EventCatalog,
    seed: int,
    exclude_weeks: set[int] | frozenset[int] | None = None,
    count: int | None = None,
) -> dict[int, RandomEventDef]:
    """Deterministically schedule 5-7 unique random events across Act I / II / III.

    Uses only `seed` so all archetypes on the exact same seed encounter the exact
    same weekly `?` events (while making archetype-specific tactical decisions).
    """
    rng = random.Random(seed + 7919)
    blocked = set(_DEFAULT_EXCLUDE_WEEKS if exclude_weeks is None else exclude_weeks)

    target_total = count if count is not None else rng.choice([5, 6, 6, 7])
    target_total = max(3, min(9, target_total))

    # Balanced distribution across the 3 Acts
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

    scheduled: dict[int, RandomEventDef] = {}
    used_events: set[str] = set()

    for act in (Act.ACT1_FOUNDATION, Act.ACT2_REINFORCEMENT, Act.ACT3_SPRINT):
        need = quotas[act]
        pool = [ev for ev in catalog.events_for_act(act) if ev.event_id not in used_events]
        rng.shuffle(pool)
        placed = 0
        for ev in pool:
            if placed >= need:
                break
            valid_weeks = [
                w
                for w in range(ev.min_week, ev.max_week + 1)
                if w not in blocked and w not in scheduled
            ]
            if not valid_weeks:
                continue
            chosen_week = rng.choice(valid_weeks)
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
