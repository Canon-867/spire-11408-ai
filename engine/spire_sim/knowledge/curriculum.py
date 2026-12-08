"""WS-1 Layer 2: Lightweight Math 1 textbook curriculum overlays and drill packs.

Overlays sit cleanly on top of the canonical 11408 knowledge graph (`data/cards/*.json`)
without duplicating syllabus nodes. Each route encodes:
- stage-ordered study progression (`foundation` / `reinforcement` / `sprint`)
- conversion multipliers over `(depth, proficiency, hours, san_drain)`
- methodology passive `meta_traits` (no relics/potions)
- mid-run route-switching efficiency penalty
- narrative monologue flavor
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from enum import StrEnum
from pathlib import Path
from typing import Any, Final

from pydantic import BaseModel, Field, PrivateAttr, model_validator

from spire_sim.knowledge.loader import load_knowledge_base
from spire_sim.knowledge.models import KnowledgeBase, KnowledgeValidationError
from spire_sim.schemas import Act, SubDomain, Subject

DEFAULT_CURRICULA_DIR: Final[Path] = Path(__file__).resolve().parents[3] / "data" / "curricula"
DEFAULT_MATH1_CURRICULA_PATH: Final[Path] = DEFAULT_CURRICULA_DIR / "math1_routes.json"


class CurriculumStage(StrEnum):
    """Canonical three-stage progression aligned with Act I / II / III."""

    FOUNDATION = "foundation"
    REINFORCEMENT = "reinforcement"
    SPRINT = "sprint"


STAGE_SEQUENCE: Final[tuple[CurriculumStage, ...]] = (
    CurriculumStage.FOUNDATION,
    CurriculumStage.REINFORCEMENT,
    CurriculumStage.SPRINT,
)


class RouteKind(StrEnum):
    """Distinguishes full-syllabus main routes from mid-run hybrid overlays."""

    MAIN = "main"
    HYBRID = "hybrid"


class CurriculumValidationError(KnowledgeValidationError):
    """Raised when a curriculum overlay violates canonical KB or structural invariants."""


class GainProfile(BaseModel):
    """Route conversion multipliers over conceptual depth, proficiency, time, and SAN drain."""

    depth_mult: float = Field(gt=0.0, le=3.0)
    proficiency_mult: float = Field(gt=0.0, le=3.0)
    hours_mult: float = Field(gt=0.0, le=3.0)
    san_drain_mult: float = Field(gt=0.0, le=3.0)


class MetaTrait(BaseModel):
    """Methodology passive trait associated with an instructor/textbook system."""

    trait_id: str = Field(pattern=r"^[a-z0-9_]+$")
    name: str = Field(min_length=1)
    description: str = Field(min_length=1)
    target_sub_domains: list[SubDomain] = Field(default_factory=list)
    modifiers: dict[str, float] = Field(default_factory=dict)


class MonologueStyle(BaseModel):
    """Narrative tone and signature study lines for a curriculum route."""

    style_tag: str = Field(min_length=1)
    tone: str = Field(min_length=1)
    signature_lines: list[str] = Field(min_length=3, max_length=6)


class CurriculumStageItem(BaseModel):
    """A canonical knowledge node scheduled at a specific order inside a curriculum stage."""

    node_id: str = Field(pattern=r"^[a-z0-9_]+\.[a-z0-9_]+\.[a-z0-9_]+$")
    stage: CurriculumStage
    order: int = Field(ge=1)
    emphasis: float = Field(default=1.0, gt=0.0, le=2.0)
    study_note: str = Field(default="")


class CurriculumRoute(BaseModel):
    """Lightweight textbook/instructor overlay mapped onto canonical subject nodes."""

    route_id: str = Field(pattern=r"^[a-z0-9_]+$")
    title: str = Field(min_length=1)
    short_name: str = Field(min_length=1)
    subject: Subject = Subject.MATH1
    route_kind: RouteKind = RouteKind.MAIN
    is_main_route: bool = True
    color_tag: str = Field(min_length=1)
    instructors: list[str] = Field(min_length=1)
    textbooks: list[str] = Field(min_length=1)
    description: str = Field(min_length=1)
    recommended_entry_stage: CurriculumStage = CurriculumStage.FOUNDATION
    gain_profile: GainProfile
    meta_traits: list[MetaTrait] = Field(min_length=1)
    switch_cost_efficiency: float = Field(gt=0.0, le=1.0)
    monologue_style: MonologueStyle
    stages: dict[CurriculumStage, list[CurriculumStageItem]]

    @model_validator(mode="after")
    def _validate_route_structure(self) -> CurriculumRoute:
        expected_main = self.route_kind == RouteKind.MAIN
        if self.is_main_route != expected_main:
            raise ValueError(
                f"Route '{self.route_id}': is_main_route ({self.is_main_route}) "
                f"must match route_kind ('{self.route_kind.value}')"
            )

        seen_traits: set[str] = set()
        for trait in self.meta_traits:
            if trait.trait_id in seen_traits:
                raise ValueError(
                    f"Route '{self.route_id}' has duplicate meta_trait '{trait.trait_id}'"
                )
            seen_traits.add(trait.trait_id)

        normalized_stages: dict[CurriculumStage, list[CurriculumStageItem]] = {}
        total_items = 0
        for stage in STAGE_SEQUENCE:
            raw_items = self.stages.get(stage, [])
            seen_nodes: set[str] = set()
            seen_orders: set[int] = set()
            for item in raw_items:
                if item.stage != stage:
                    raise ValueError(
                        f"Route '{self.route_id}': item '{item.node_id}' declares stage "
                        f"'{item.stage.value}' inside '{stage.value}' bucket"
                    )
                if item.node_id in seen_nodes:
                    raise ValueError(
                        f"Route '{self.route_id}': duplicate node_id '{item.node_id}' "
                        f"in stage '{stage.value}'"
                    )
                if item.order in seen_orders:
                    raise ValueError(
                        f"Route '{self.route_id}': duplicate order {item.order} "
                        f"in stage '{stage.value}'"
                    )
                seen_nodes.add(item.node_id)
                seen_orders.add(item.order)

            sorted_items = sorted(raw_items, key=lambda entry: entry.order)
            normalized_stages[stage] = sorted_items
            total_items += len(sorted_items)

        if total_items == 0:
            raise ValueError(f"Route '{self.route_id}' must schedule at least one stage item")

        self.stages = normalized_stages
        return self

    def stage_items(self, stage: CurriculumStage | str) -> list[CurriculumStageItem]:
        """Return ordered items belonging to a single curriculum stage."""
        return list(self.stages[CurriculumStage(stage)])

    def stage_node_ids(self, stage: CurriculumStage | str) -> list[str]:
        """Return ordered node_ids belonging to a single curriculum stage."""
        return [item.node_id for item in self.stages[CurriculumStage(stage)]]

    def ordered_node_ids(self) -> list[str]:
        """Return deterministic first-appearance node_id order across all stages."""
        ordered: list[str] = []
        seen: set[str] = set()
        for stage in STAGE_SEQUENCE:
            for item in self.stages[stage]:
                if item.node_id not in seen:
                    seen.add(item.node_id)
                    ordered.append(item.node_id)
        return ordered

    def covered_node_ids(self) -> set[str]:
        """Return the set of all unique node_ids referenced across all stages."""
        return set(self.ordered_node_ids())

    def first_stage_of(self, node_id: str) -> CurriculumStage | None:
        """Return the earliest stage in which `node_id` appears, or None."""
        for stage in STAGE_SEQUENCE:
            if any(item.node_id == node_id for item in self.stages[stage]):
                return stage
        return None


class DrillPack(BaseModel):
    """Classic exercise book / timed past-paper action pack."""

    drill_id: str = Field(pattern=r"^[a-z0-9_]+$")
    title: str = Field(min_length=1)
    subject: Subject = Subject.MATH1
    author: str = Field(min_length=1)
    description: str = Field(min_length=1)
    focus_question_types: list[str] = Field(min_length=1)
    unlocked_acts: list[Act] = Field(min_length=1)
    recommended_stages: list[CurriculumStage] = Field(min_length=1)
    depth_mult: float = Field(gt=0.0, le=3.0)
    proficiency_mult: float = Field(gt=0.0, le=3.0)
    san_cost: float = Field(gt=0.0, le=3.0)
    hours_per_session: float = Field(default=6.0, gt=0.0)
    exam_variance_mult: float = Field(default=1.0, gt=0.0, le=2.0)
    synergy_route_ids: list[str] = Field(default_factory=list)

    def is_unlocked_in(self, act: Act | str) -> bool:
        """Check whether this drill pack is available in the given simulation Act."""
        return Act(act) in self.unlocked_acts


class CurriculumCatalog(BaseModel):
    """Validated collection of curriculum routes and drill packs for a single subject."""

    schema_version: str = "0.1.0"
    subject: Subject = Subject.MATH1
    routes: list[CurriculumRoute] = Field(min_length=1)
    drill_packs: list[DrillPack] = Field(min_length=1)

    _route_index: dict[str, CurriculumRoute] = PrivateAttr(default_factory=dict)
    _drill_index: dict[str, DrillPack] = PrivateAttr(default_factory=dict)
    _kb: KnowledgeBase | None = PrivateAttr(default=None)

    @model_validator(mode="after")
    def _validate_catalog_uniqueness(self) -> CurriculumCatalog:
        route_index: dict[str, CurriculumRoute] = {}
        for route in self.routes:
            if route.subject != self.subject:
                raise ValueError(
                    f"Route '{route.route_id}' has subject '{route.subject.value}', "
                    f"expected '{self.subject.value}'"
                )
            if route.route_id in route_index:
                raise ValueError(f"Duplicate route_id detected: '{route.route_id}'")
            route_index[route.route_id] = route

        drill_index: dict[str, DrillPack] = {}
        for drill in self.drill_packs:
            if drill.subject != self.subject:
                raise ValueError(
                    f"DrillPack '{drill.drill_id}' has subject '{drill.subject.value}', "
                    f"expected '{self.subject.value}'"
                )
            if drill.drill_id in drill_index:
                raise ValueError(f"Duplicate drill_id detected: '{drill.drill_id}'")
            for synergy_route_id in drill.synergy_route_ids:
                if synergy_route_id not in route_index:
                    raise ValueError(
                        f"DrillPack '{drill.drill_id}' references unknown synergy "
                        f"route_id '{synergy_route_id}'"
                    )
            drill_index[drill.drill_id] = drill

        self._route_index = route_index
        self._drill_index = drill_index
        return self

    def validate_against_kb(self, kb: KnowledgeBase) -> None:
        """Strictly validate all route node references and full main-route coverage against `kb`."""
        expected_subject_ids = {node.node_id for node in kb.by_subject(self.subject)}
        if not expected_subject_ids:
            raise CurriculumValidationError(
                f"KnowledgeBase contains no nodes for subject '{self.subject.value}'"
            )

        for route in self.routes:
            for stage in STAGE_SEQUENCE:
                for item in route.stages[stage]:
                    try:
                        kb_node = kb.get_node(item.node_id)
                    except KeyError as exc:
                        raise CurriculumValidationError(
                            f"Route '{route.route_id}' (stage '{stage.value}') references "
                            f"unknown node_id '{item.node_id}'"
                        ) from exc

                    if kb_node.subject != self.subject:
                        raise CurriculumValidationError(
                            f"Route '{route.route_id}' (stage '{stage.value}') references "
                            f"node '{item.node_id}' of subject '{kb_node.subject.value}', "
                            f"expected '{self.subject.value}'"
                        )

            if route.is_main_route:
                missing = sorted(expected_subject_ids - route.covered_node_ids())
                if missing:
                    raise CurriculumValidationError(
                        f"Main route '{route.route_id}' is missing {len(missing)} "
                        f"'{self.subject.value}' node(s): {missing}"
                    )

        self._kb = kb

    def get_route(self, route_id: str) -> CurriculumRoute:
        """Fetch a CurriculumRoute by `route_id`, raising KeyError if unknown."""
        try:
            return self._route_index[route_id]
        except KeyError as exc:
            raise KeyError(f"Unknown curriculum route_id: '{route_id}'") from exc

    def get_drill_pack(self, drill_id: str) -> DrillPack:
        """Fetch a DrillPack by `drill_id`, raising KeyError if unknown."""
        try:
            return self._drill_index[drill_id]
        except KeyError as exc:
            raise KeyError(f"Unknown drill_id: '{drill_id}'") from exc

    def main_routes(self) -> list[CurriculumRoute]:
        """Return all full-syllabus main routes in declaration order."""
        return [route for route in self.routes if route.is_main_route]

    def hybrid_routes(self) -> list[CurriculumRoute]:
        """Return all hybrid/reinforcement routes in declaration order."""
        return [route for route in self.routes if not route.is_main_route]

    def available_drills(self, act: Act | str) -> list[DrillPack]:
        """Return drill packs unlocked during the specified Act."""
        target_act = Act(act)
        return [drill for drill in self.drill_packs if drill.is_unlocked_in(target_act)]

    def get_next_nodes(
        self,
        route_id: str,
        unlocked_ids: Iterable[str],
        stage: CurriculumStage | str | None = None,
        *,
        kb: KnowledgeBase | None = None,
        require_prereqs: bool = True,
        include_unlocked: bool = False,
        limit: int | None = None,
    ) -> list[CurriculumStageItem]:
        """Return the next ordered stage items to study on `route_id`.

        - Filters out nodes already in `unlocked_ids` unless `include_unlocked=True`.
        - When `require_prereqs=True` and a KnowledgeBase is available (attached at load time
          or passed explicitly via `kb`), only returns nodes whose canonical `prereq_ids` are
          already satisfied by `unlocked_ids`.
        - If `stage` is None, scans `foundation -> reinforcement -> sprint` in order without
          repeating a `node_id`.
        """
        route = self.get_route(route_id)
        unlocked_set = set(unlocked_ids)
        active_kb = kb if kb is not None else self._kb

        target_stages = (
            (CurriculumStage(stage),) if stage is not None else STAGE_SEQUENCE
        )

        candidates: list[CurriculumStageItem] = []
        seen: set[str] = set()
        for target_stage in target_stages:
            for item in route.stages[target_stage]:
                if item.node_id in seen:
                    continue
                if not include_unlocked and item.node_id in unlocked_set:
                    continue
                if require_prereqs and active_kb is not None:
                    prereqs = active_kb.prereqs_of(item.node_id)
                    if not all(pid in unlocked_set for pid in prereqs):
                        continue
                seen.add(item.node_id)
                candidates.append(item)
                if limit is not None and len(candidates) >= limit:
                    return candidates

        return candidates

    def get_next_node_ids(
        self,
        route_id: str,
        unlocked_ids: Iterable[str],
        stage: CurriculumStage | str | None = None,
        *,
        kb: KnowledgeBase | None = None,
        require_prereqs: bool = True,
        include_unlocked: bool = False,
        limit: int | None = None,
    ) -> list[str]:
        """Convenience wrapper returning just the `node_id` strings from `get_next_nodes`."""
        return [
            item.node_id
            for item in self.get_next_nodes(
                route_id,
                unlocked_ids,
                stage,
                kb=kb,
                require_prereqs=require_prereqs,
                include_unlocked=include_unlocked,
                limit=limit,
            )
        ]

    def compute_switch_penalty(
        self,
        from_route_id: str | None,
        to_route_id: str,
    ) -> float:
        """Compute the weekly learning efficiency multiplier when switching routes.

        Returns:
            `1.0` if selecting an initial route (`from_route_id is None`) or staying on
            the same route (`from_route_id == to_route_id`).
            Otherwise validates both route IDs and returns `to_route.switch_cost_efficiency`
            (e.g. `0.88` represents a 12% adaptation efficiency drop during the switch week).
        """
        target = self.get_route(to_route_id)
        if from_route_id is None:
            return 1.0
        # Validate source route exists even if caller passes a bogus ID.
        self.get_route(from_route_id)
        if from_route_id == to_route_id:
            return 1.0
        return target.switch_cost_efficiency


def load_math1_curricula(
    path: Path | str | None = None,
    kb: KnowledgeBase | None = None,
) -> CurriculumCatalog:
    """Load and strictly validate Math 1 curriculum routes and drill packs against `kb`."""
    file_path = Path(path) if path is not None else DEFAULT_MATH1_CURRICULA_PATH
    if not file_path.is_file():
        raise FileNotFoundError(f"Curriculum file not found: {file_path}")

    raw_data: Any = json.loads(file_path.read_text(encoding="utf-8"))
    catalog = CurriculumCatalog.model_validate(raw_data)
    if catalog.subject != Subject.MATH1:
        raise CurriculumValidationError(
            f"Expected subject 'math1' in {file_path}, got '{catalog.subject.value}'"
        )

    active_kb = kb if kb is not None else load_knowledge_base()
    catalog.validate_against_kb(active_kb)
    return catalog
