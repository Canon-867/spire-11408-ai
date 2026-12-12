"""WS-1 Issue #13: 150~200 Full Knowledge Card Pool loader and structural DAG validator.

Extends the canonical 78-node 11408 knowledge graph (`data/cards/*.json`) with
sub-topic granular `FullKnowledgeCard` entries stored in `data/cards_full/*.json`.
Every canonical node in `load_knowledge_base()` must appear as `parent_node_id`
at least once while preserving exact 500.0 exam weights and strict DAG acyclicity.
"""

from __future__ import annotations

import heapq
import json
import math
from pathlib import Path
from typing import Any, Final

from pydantic import BaseModel, Field, PrivateAttr, model_validator

from spire_sim.knowledge.loader import SUBJECT_FILE_ORDER, load_knowledge_base
from spire_sim.knowledge.models import (
    EXPECTED_CS408_SUBDOMAIN_WEIGHTS,
    EXPECTED_SUBJECT_WEIGHTS,
    SUBJECT_SUBDOMAINS,
    KnowledgeBase,
    KnowledgeValidationError,
)
from spire_sim.schemas import KnowledgeCard, SubDomain, Subject

DEFAULT_CARDS_FULL_DIR: Final[Path] = Path(__file__).resolve().parents[3] / "data" / "cards_full"

FULL_POOL_MIN_CARDS: Final[int] = 150
FULL_POOL_MAX_CARDS: Final[int] = 200
FULL_POOL_MIN_HOURS: Final[float] = 1400.0
FULL_POOL_MAX_HOURS: Final[float] = 1600.0
MIN_CS408_CROSS_SUBDOMAIN_EDGES: Final[int] = 12

EXPECTED_MATH1_SUBDOMAIN_WEIGHTS: Final[dict[SubDomain, float]] = {
    SubDomain.CALCULUS: 90.0,
    SubDomain.LINEAR_ALGEBRA: 30.0,
    SubDomain.PROBABILITY: 30.0,
}


class FullPoolValidationError(KnowledgeValidationError):
    """Raised when the expanded full card pool violates structural, weight, or DAG invariants."""


class FullKnowledgeCard(KnowledgeCard):
    """Granular 11408 knowledge card anchored to a canonical 78-node parent."""

    parent_node_id: str = Field(pattern=r"^[a-z0-9_]+\.[a-z0-9_]+\.[a-z0-9_]+$")
    chapter: str = Field(min_length=1)
    unlock_week: int = Field(default=1, ge=1, le=40)
    key_points: list[str] = Field(min_length=2)
    common_traps: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def _validate_card_consistency(self) -> FullKnowledgeCard:
        if not self.title.strip():
            raise ValueError(f"Card '{self.card_id}': title must not be blank")

        allowed_subdomains = SUBJECT_SUBDOMAINS[self.subject]
        if self.sub_domain not in allowed_subdomains:
            raise ValueError(
                f"Card '{self.card_id}': sub_domain '{self.sub_domain.value}' "
                f"does not belong to subject '{self.subject.value}'"
            )

        expected_prefix = f"{self.subject.value}.{self.sub_domain.value}."
        if not self.card_id.startswith(expected_prefix):
            raise ValueError(
                f"Card '{self.card_id}' must start with '{expected_prefix}'"
            )

        if self.card_id in self.prereq_ids:
            raise ValueError(f"Card '{self.card_id}' cannot list itself as a prerequisite")

        if len(set(self.prereq_ids)) != len(self.prereq_ids):
            raise ValueError(f"Card '{self.card_id}' contains duplicate prereq_ids")

        return self


def compute_full_pool_topological_order(cards: list[FullKnowledgeCard]) -> list[str]:
    """Validate card uniqueness, prereq references, unlock_week monotonicity, and DAG acyclicity."""
    card_map: dict[str, FullKnowledgeCard] = {}
    for card in cards:
        if card.card_id in card_map:
            raise FullPoolValidationError(f"Duplicate card_id detected: '{card.card_id}'")
        card_map[card.card_id] = card

    dependents: dict[str, list[str]] = {cid: [] for cid in card_map}
    in_degree: dict[str, int] = {cid: 0 for cid in card_map}

    for card in cards:
        for prereq_id in card.prereq_ids:
            if prereq_id not in card_map:
                raise FullPoolValidationError(
                    f"Dangling prerequisite '{prereq_id}' referenced by '{card.card_id}'"
                )
            prereq_card = card_map[prereq_id]
            if prereq_card.unlock_week > card.unlock_week:
                raise FullPoolValidationError(
                    f"Unlock-week inversion: '{card.card_id}' (week {card.unlock_week}) "
                    f"depends on '{prereq_id}' (week {prereq_card.unlock_week})"
                )
            dependents[prereq_id].append(card.card_id)
            in_degree[card.card_id] += 1

    ready: list[tuple[int, str]] = [
        (card_map[cid].unlock_week, cid)
        for cid, deg in in_degree.items()
        if deg == 0
    ]
    heapq.heapify(ready)

    order: list[str] = []
    while ready:
        _, current = heapq.heappop(ready)
        order.append(current)
        for nxt in dependents[current]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                heapq.heappush(ready, (card_map[nxt].unlock_week, nxt))

    if len(order) != len(card_map):
        cycle_cards = sorted(cid for cid, deg in in_degree.items() if deg > 0)
        raise FullPoolValidationError(
            f"Cycle detected in full card pool prerequisite graph involving cards: {cycle_cards}"
        )

    return order


class FullCardPool(BaseModel):
    """Validated expanded 11408 knowledge card pool anchored to the 78-node canonical KB."""

    cards: list[FullKnowledgeCard] = Field(min_length=1)
    base_kb: KnowledgeBase | None = Field(default=None, exclude=True)
    strict_weights: bool = Field(default=True, exclude=True)
    strict_coverage: bool = Field(default=True, exclude=True)

    _card_index: dict[str, FullKnowledgeCard] = PrivateAttr(default_factory=dict)
    _topo_order: list[str] = PrivateAttr(default_factory=list)
    _dependents_index: dict[str, list[str]] = PrivateAttr(default_factory=dict)
    _resolved_kb: KnowledgeBase | None = PrivateAttr(default=None)

    @model_validator(mode="after")
    def _validate_pool(self) -> FullCardPool:
        topo_order = compute_full_pool_topological_order(self.cards)
        card_index = {c.card_id: c for c in self.cards}
        dependents_index: dict[str, list[str]] = {c.card_id: [] for c in self.cards}
        for card in self.cards:
            for prereq_id in card.prereq_ids:
                dependents_index[prereq_id].append(card.card_id)
        for dep_list in dependents_index.values():
            dep_list.sort()

        kb = self.base_kb if self.base_kb is not None else load_knowledge_base()
        for card in self.cards:
            try:
                parent_node = kb.get_node(card.parent_node_id)
            except KeyError as exc:
                raise FullPoolValidationError(
                    f"Card '{card.card_id}' references unknown parent_node_id '{card.parent_node_id}'"
                ) from exc
            if card.subject != parent_node.subject:
                raise FullPoolValidationError(
                    f"Card '{card.card_id}' subject '{card.subject.value}' does not match "
                    f"parent_node_id '{card.parent_node_id}' subject '{parent_node.subject.value}'"
                )
            if card.sub_domain == SubDomain.POL_SPRINT and card.unlock_week < 30:
                raise FullPoolValidationError(
                    f"Politics sprint card '{card.card_id}' must have unlock_week >= 30, "
                    f"got {card.unlock_week}"
                )

        if self.strict_coverage:
            self._validate_coverage_and_bounds(self.cards, kb, card_index)

        if self.strict_weights:
            self._validate_syllabus_weights(self.cards)

        self._card_index = card_index
        self._topo_order = topo_order
        self._dependents_index = dependents_index
        self._resolved_kb = kb
        return self

    @staticmethod
    def _validate_coverage_and_bounds(
        cards: list[FullKnowledgeCard],
        kb: KnowledgeBase,
        card_index: dict[str, FullKnowledgeCard],
    ) -> None:
        if not (FULL_POOL_MIN_CARDS <= len(cards) <= FULL_POOL_MAX_CARDS):
            raise FullPoolValidationError(
                f"FullCardPool total cards must be in [{FULL_POOL_MIN_CARDS}, {FULL_POOL_MAX_CARDS}], "
                f"got {len(cards)}"
            )

        covered = {c.parent_node_id for c in cards}
        canonical_ids = {n.node_id for n in kb.nodes}
        missing = sorted(canonical_ids - covered)
        if missing:
            raise FullPoolValidationError(
                f"FullCardPool does not cover all {len(canonical_ids)} canonical parent nodes; "
                f"missing {len(missing)}: {missing[:5]}"
            )

        total_hours = sum(c.estimated_learn_hours for c in cards)
        if not (FULL_POOL_MIN_HOURS <= total_hours <= FULL_POOL_MAX_HOURS):
            raise FullPoolValidationError(
                f"FullCardPool total estimated_learn_hours must be in "
                f"[{FULL_POOL_MIN_HOURS:.1f}, {FULL_POOL_MAX_HOURS:.1f}], got {total_hours:.2f}"
            )

        cs408_cross = [
            (prereq_id, card.card_id)
            for card in cards
            if card.subject == Subject.CS408
            for prereq_id in card.prereq_ids
            if card_index[prereq_id].sub_domain != card.sub_domain
        ]
        if len(cs408_cross) < MIN_CS408_CROSS_SUBDOMAIN_EDGES:
            raise FullPoolValidationError(
                f"CS408 requires at least {MIN_CS408_CROSS_SUBDOMAIN_EDGES} cross-subdomain edges, "
                f"got {len(cs408_cross)}"
            )

    @staticmethod
    def _validate_syllabus_weights(cards: list[FullKnowledgeCard]) -> None:
        subject_totals: dict[Subject, float] = {subj: 0.0 for subj in Subject}
        math1_subdomain_totals: dict[SubDomain, float] = {
            sd: 0.0 for sd in EXPECTED_MATH1_SUBDOMAIN_WEIGHTS
        }
        cs408_subdomain_totals: dict[SubDomain, float] = {
            sd: 0.0 for sd in EXPECTED_CS408_SUBDOMAIN_WEIGHTS
        }

        for card in cards:
            subject_totals[card.subject] += card.exam_weight
            if card.subject == Subject.MATH1:
                math1_subdomain_totals[card.sub_domain] += card.exam_weight
            elif card.subject == Subject.CS408:
                cs408_subdomain_totals[card.sub_domain] += card.exam_weight

        for subj, expected in EXPECTED_SUBJECT_WEIGHTS.items():
            actual = subject_totals[subj]
            if not math.isclose(actual, expected, abs_tol=1e-6):
                raise FullPoolValidationError(
                    f"Subject '{subj.value}' exam_weight sum must equal {expected:.1f}, "
                    f"got {actual:.4f}"
                )

        for sd, expected in EXPECTED_MATH1_SUBDOMAIN_WEIGHTS.items():
            actual = math1_subdomain_totals[sd]
            if not math.isclose(actual, expected, abs_tol=1e-6):
                raise FullPoolValidationError(
                    f"Math-I sub_domain '{sd.value}' exam_weight sum must equal {expected:.1f}, "
                    f"got {actual:.4f}"
                )

        for sd, expected in EXPECTED_CS408_SUBDOMAIN_WEIGHTS.items():
            actual = cs408_subdomain_totals[sd]
            if not math.isclose(actual, expected, abs_tol=1e-6):
                raise FullPoolValidationError(
                    f"CS408 sub_domain '{sd.value}' exam_weight sum must equal {expected:.1f}, "
                    f"got {actual:.4f}"
                )

    def __len__(self) -> int:
        return len(self.cards)

    def get_card(self, card_id: str) -> FullKnowledgeCard:
        try:
            return self._card_index[card_id]
        except KeyError as exc:
            raise KeyError(f"Unknown full card_id: '{card_id}'") from exc

    def by_subject(self, subject: Subject | str) -> list[FullKnowledgeCard]:
        target = Subject(subject)
        return [c for c in self.cards if c.subject == target]

    def by_sub_domain(self, sub_domain: SubDomain | str) -> list[FullKnowledgeCard]:
        target = SubDomain(sub_domain)
        return [c for c in self.cards if c.sub_domain == target]

    def by_parent_node(self, parent_node_id: str) -> list[FullKnowledgeCard]:
        return [c for c in self.cards if c.parent_node_id == parent_node_id]

    def quantitative_cards(self) -> list[FullKnowledgeCard]:
        return [c for c in self.cards if c.canonical_formula is not None]

    def topological_order(self) -> list[str]:
        return list(self._topo_order)

    def topological_cards(self) -> list[FullKnowledgeCard]:
        return [self._card_index[cid] for cid in self._topo_order]

    def prereqs_of(self, card_id: str) -> list[str]:
        return list(self.get_card(card_id).prereq_ids)

    def dependents_of(self, card_id: str) -> list[str]:
        self.get_card(card_id)
        return list(self._dependents_index[card_id])

    def edge_count(self) -> int:
        return sum(len(c.prereq_ids) for c in self.cards)

    def cross_subdomain_edges(
        self, subject: Subject | str | None = None
    ) -> list[tuple[str, str]]:
        target_subject = Subject(subject) if subject is not None else None
        edges: list[tuple[str, str]] = []
        for card in self.cards:
            if target_subject is not None and card.subject != target_subject:
                continue
            for prereq_id in card.prereq_ids:
                prereq = self._card_index[prereq_id]
                if prereq.sub_domain != card.sub_domain:
                    edges.append((prereq_id, card.card_id))
        return edges

    def subject_weight_summary(self) -> dict[Subject, float]:
        totals: dict[Subject, float] = {subj: 0.0 for subj in Subject}
        for card in self.cards:
            totals[card.subject] = round(totals[card.subject] + card.exam_weight, 6)
        return totals

    def sub_domain_weight_summary(self) -> dict[SubDomain, float]:
        totals: dict[SubDomain, float] = {}
        for card in self.cards:
            totals[card.sub_domain] = round(
                totals.get(card.sub_domain, 0.0) + card.exam_weight, 6
            )
        return totals

    def total_learn_hours(self) -> float:
        return round(sum(c.estimated_learn_hours for c in self.cards), 4)

    def learn_hours_by_subject(self) -> dict[Subject, float]:
        totals: dict[Subject, float] = {subj: 0.0 for subj in Subject}
        for card in self.cards:
            totals[card.subject] = round(
                totals[card.subject] + card.estimated_learn_hours, 4
            )
        return totals

    def covered_parent_nodes(self) -> set[str]:
        return {c.parent_node_id for c in self.cards}

    def missing_parent_nodes(self) -> list[str]:
        kb = self._resolved_kb if self._resolved_kb is not None else load_knowledge_base()
        covered = self.covered_parent_nodes()
        return sorted(n.node_id for n in kb.nodes if n.node_id not in covered)


def load_subject_full_cards(path: Path | str) -> list[FullKnowledgeCard]:
    """Load and parse a single subject JSON file into FullKnowledgeCard objects."""
    file_path = Path(path)
    if not file_path.is_file():
        raise FileNotFoundError(f"Full knowledge card file not found: {file_path}")

    raw_data: Any = json.loads(file_path.read_text(encoding="utf-8"))
    if isinstance(raw_data, dict) and "cards" in raw_data:
        items = raw_data["cards"]
    elif isinstance(raw_data, list):
        items = raw_data
    else:
        raise FullPoolValidationError(
            f"Expected JSON array or {{'cards': [...]}} in {file_path}"
        )

    return [FullKnowledgeCard.model_validate(item) for item in items]


def load_full_card_pool(
    cards_full_dir: Path | str | None = None,
    base_kb: KnowledgeBase | None = None,
    *,
    strict_weights: bool = True,
    strict_coverage: bool = True,
) -> FullCardPool:
    """Load data/cards_full/*.json and enforce coverage, weights, and DAG invariants."""
    directory = Path(cards_full_dir) if cards_full_dir is not None else DEFAULT_CARDS_FULL_DIR
    if not directory.is_dir():
        raise FileNotFoundError(f"Full knowledge cards directory not found: {directory}")

    json_files = sorted(directory.glob("*.json"))
    if not json_files:
        raise FullPoolValidationError(
            f"No full knowledge card *.json files found in {directory}"
        )

    order_rank = {name: idx for idx, name in enumerate(SUBJECT_FILE_ORDER)}
    json_files.sort(key=lambda p: (order_rank.get(p.name, len(order_rank)), p.name))

    all_cards: list[FullKnowledgeCard] = []
    for json_file in json_files:
        all_cards.extend(load_subject_full_cards(json_file))

    return FullCardPool(
        cards=all_cards,
        base_kb=base_kb,
        strict_weights=strict_weights,
        strict_coverage=strict_coverage,
    )
