"""Pydantic v2 models for the 11408 Canonical Knowledge Graph."""

from __future__ import annotations

import heapq
import math
from enum import StrEnum
from typing import Final

from pydantic import BaseModel, Field, PrivateAttr, model_validator

from spire_sim.schemas import SubDomain, Subject


class Frequency(StrEnum):
    VERY_HIGH = "very_high"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class DecayProfile(StrEnum):
    CONCEPT_SLOW = "concept_slow"
    ROTE_FAST = "rote_fast"
    SKILL_STEADY = "skill_steady"


SUBJECT_SUBDOMAINS: Final[dict[Subject, frozenset[SubDomain]]] = {
    Subject.MATH1: frozenset(
        {SubDomain.CALCULUS, SubDomain.LINEAR_ALGEBRA, SubDomain.PROBABILITY}
    ),
    Subject.CS408: frozenset(
        {SubDomain.DS, SubDomain.CO, SubDomain.OS, SubDomain.CN}
    ),
    Subject.ENG1: frozenset({SubDomain.ENG_READING, SubDomain.ENG_WRITING}),
    Subject.POLITICS: frozenset({SubDomain.POL_THEORY, SubDomain.POL_SPRINT}),
}

EXPECTED_SUBJECT_WEIGHTS: Final[dict[Subject, float]] = {
    Subject.MATH1: 150.0,
    Subject.CS408: 150.0,
    Subject.ENG1: 100.0,
    Subject.POLITICS: 100.0,
}

EXPECTED_CS408_SUBDOMAIN_WEIGHTS: Final[dict[SubDomain, float]] = {
    SubDomain.DS: 45.0,
    SubDomain.CO: 45.0,
    SubDomain.OS: 35.0,
    SubDomain.CN: 25.0,
}


class KnowledgeValidationError(ValueError):
    """Raised when the 11408 knowledge graph violates structural or syllabus invariants."""


class DimensionWeights(BaseModel):
    """Relative exam emphasis between conceptual depth and problem-solving proficiency."""

    depth: float = Field(ge=0.0, le=1.0)
    proficiency: float = Field(ge=0.0, le=1.0)

    @model_validator(mode="after")
    def _validate_unit_sum(self) -> DimensionWeights:
        total = self.depth + self.proficiency
        if not math.isclose(total, 1.0, abs_tol=1e-6):
            raise ValueError(
                f"dimension_weights.depth + dimension_weights.proficiency must equal 1.0, got {total:.6f}"
            )
        return self


class KnowledgeNode(BaseModel):
    """A single canonical syllabus knowledge node in the 11408 knowledge graph."""

    node_id: str = Field(pattern=r"^[a-z0-9_]+\.[a-z0-9_]+\.[a-z0-9_]+$")
    title: str = Field(min_length=1)
    subject: Subject
    sub_domain: SubDomain
    chapter: str = Field(min_length=1)
    exam_weight: float = Field(gt=0.0)
    frequency: Frequency
    difficulty_base: float = Field(ge=1.0, le=10.0)
    estimated_learn_hours: float = Field(gt=0.0)
    decay_profile: DecayProfile
    volatility: float = Field(ge=0.0, le=1.0)
    unlock_week: int = Field(default=1, ge=1, le=40)
    prereq_ids: list[str] = Field(default_factory=list)
    dimension_weights: DimensionWeights
    question_types: list[str] = Field(min_length=1)
    key_points: list[str] = Field(min_length=3, max_length=5)
    common_traps: list[str] = Field(min_length=2, max_length=3)

    @model_validator(mode="after")
    def _validate_node_consistency(self) -> KnowledgeNode:
        allowed_subdomains = SUBJECT_SUBDOMAINS[self.subject]
        if self.sub_domain not in allowed_subdomains:
            raise ValueError(
                f"Node '{self.node_id}': sub_domain '{self.sub_domain.value}' "
                f"does not belong to subject '{self.subject.value}'"
            )

        expected_prefix = f"{self.subject.value}.{self.sub_domain.value}."
        if not self.node_id.startswith(expected_prefix):
            raise ValueError(
                f"Node '{self.node_id}' must start with '{expected_prefix}'"
            )

        if self.node_id in self.prereq_ids:
            raise ValueError(f"Node '{self.node_id}' cannot list itself as a prerequisite")

        if len(set(self.prereq_ids)) != len(self.prereq_ids):
            raise ValueError(f"Node '{self.node_id}' contains duplicate prereq_ids")

        return self


def compute_topological_order(nodes: list[KnowledgeNode]) -> list[str]:
    """Validate uniqueness, references, and DAG acyclicity; return deterministic topo order."""
    node_map: dict[str, KnowledgeNode] = {}
    for node in nodes:
        if node.node_id in node_map:
            raise KnowledgeValidationError(f"Duplicate node_id detected: '{node.node_id}'")
        node_map[node.node_id] = node

    dependents: dict[str, list[str]] = {nid: [] for nid in node_map}
    in_degree: dict[str, int] = {nid: 0 for nid in node_map}

    for node in nodes:
        for prereq_id in node.prereq_ids:
            if prereq_id not in node_map:
                raise KnowledgeValidationError(
                    f"Dangling prerequisite '{prereq_id}' referenced by '{node.node_id}'"
                )
            prereq_node = node_map[prereq_id]
            if prereq_node.unlock_week > node.unlock_week:
                raise KnowledgeValidationError(
                    f"Unlock-week inversion: '{node.node_id}' (week {node.unlock_week}) "
                    f"depends on '{prereq_id}' (week {prereq_node.unlock_week})"
                )
            dependents[prereq_id].append(node.node_id)
            in_degree[node.node_id] += 1

    # Deterministic Kahn's algorithm ordered by (unlock_week, node_id)
    ready: list[tuple[int, str]] = [
        (node_map[nid].unlock_week, nid)
        for nid, deg in in_degree.items()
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
                heapq.heappush(ready, (node_map[nxt].unlock_week, nxt))

    if len(order) != len(node_map):
        cycle_nodes = sorted(nid for nid, deg in in_degree.items() if deg > 0)
        raise KnowledgeValidationError(
            f"Cycle detected in prerequisite graph involving nodes: {cycle_nodes}"
        )

    return order


class KnowledgeBase(BaseModel):
    """Validated canonical 11408 knowledge graph container."""

    nodes: list[KnowledgeNode] = Field(min_length=1)
    strict_weights: bool = Field(default=True, exclude=True)

    _node_index: dict[str, KnowledgeNode] = PrivateAttr(default_factory=dict)
    _topo_order: list[str] = PrivateAttr(default_factory=list)
    _dependents_index: dict[str, list[str]] = PrivateAttr(default_factory=dict)

    @model_validator(mode="after")
    def _validate_graph_and_weights(self) -> KnowledgeBase:
        topo_order = compute_topological_order(self.nodes)
        node_index = {n.node_id: n for n in self.nodes}
        dependents_index: dict[str, list[str]] = {n.node_id: [] for n in self.nodes}
        for node in self.nodes:
            for prereq_id in node.prereq_ids:
                dependents_index[prereq_id].append(node.node_id)
        for dep_list in dependents_index.values():
            dep_list.sort()

        if self.strict_weights:
            self._validate_syllabus_weights(self.nodes)

        self._node_index = node_index
        self._topo_order = topo_order
        self._dependents_index = dependents_index
        return self

    @staticmethod
    def _validate_syllabus_weights(nodes: list[KnowledgeNode]) -> None:
        subject_totals: dict[Subject, float] = {subj: 0.0 for subj in Subject}
        cs408_subdomain_totals: dict[SubDomain, float] = {
            sd: 0.0 for sd in EXPECTED_CS408_SUBDOMAIN_WEIGHTS
        }

        for node in nodes:
            subject_totals[node.subject] += node.exam_weight
            if node.subject == Subject.CS408:
                cs408_subdomain_totals[node.sub_domain] += node.exam_weight

        for subj, expected in EXPECTED_SUBJECT_WEIGHTS.items():
            actual = subject_totals[subj]
            if not math.isclose(actual, expected, abs_tol=1e-6):
                raise KnowledgeValidationError(
                    f"Subject '{subj.value}' exam_weight sum must equal {expected:.1f}, "
                    f"got {actual:.4f}"
                )

        for sd, expected in EXPECTED_CS408_SUBDOMAIN_WEIGHTS.items():
            actual = cs408_subdomain_totals[sd]
            if not math.isclose(actual, expected, abs_tol=1e-6):
                raise KnowledgeValidationError(
                    f"CS408 sub_domain '{sd.value}' exam_weight sum must equal {expected:.1f}, "
                    f"got {actual:.4f}"
                )

    def __len__(self) -> int:
        return len(self.nodes)

    def get_node(self, node_id: str) -> KnowledgeNode:
        try:
            return self._node_index[node_id]
        except KeyError as exc:
            raise KeyError(f"Unknown knowledge node_id: '{node_id}'") from exc

    def by_subject(self, subject: Subject | str) -> list[KnowledgeNode]:
        target = Subject(subject)
        return [n for n in self.nodes if n.subject == target]

    def by_sub_domain(self, sub_domain: SubDomain | str) -> list[KnowledgeNode]:
        target = SubDomain(sub_domain)
        return [n for n in self.nodes if n.sub_domain == target]

    def topological_order(self) -> list[str]:
        return list(self._topo_order)

    def topological_nodes(self) -> list[KnowledgeNode]:
        return [self._node_index[nid] for nid in self._topo_order]

    def prereqs_of(self, node_id: str) -> list[str]:
        return list(self.get_node(node_id).prereq_ids)

    def dependents_of(self, node_id: str) -> list[str]:
        self.get_node(node_id)
        return list(self._dependents_index[node_id])

    def edge_count(self) -> int:
        return sum(len(n.prereq_ids) for n in self.nodes)

    def cross_subdomain_edges(self) -> list[tuple[str, str]]:
        edges: list[tuple[str, str]] = []
        for node in self.nodes:
            for prereq_id in node.prereq_ids:
                prereq = self._node_index[prereq_id]
                if prereq.sub_domain != node.sub_domain:
                    edges.append((prereq_id, node.node_id))
        return edges

    def longest_dependency_chain(self) -> list[str]:
        """Return a longest directed path (list of node_ids) from root to leaf."""
        best_len: dict[str, int] = {}
        best_prev: dict[str, str | None] = {}

        for nid in self._topo_order:
            node = self._node_index[nid]
            if not node.prereq_ids:
                best_len[nid] = 1
                best_prev[nid] = None
            else:
                prev_id = max(node.prereq_ids, key=lambda pid: (best_len[pid], pid))
                best_len[nid] = best_len[prev_id] + 1
                best_prev[nid] = prev_id

        end_node = max(self._topo_order, key=lambda nid: (best_len[nid], nid))
        path: list[str] = []
        cursor: str | None = end_node
        while cursor is not None:
            path.append(cursor)
            cursor = best_prev[cursor]
        path.reverse()
        return path

    def subject_weight_summary(self) -> dict[Subject, float]:
        totals: dict[Subject, float] = {subj: 0.0 for subj in Subject}
        for node in self.nodes:
            totals[node.subject] = round(totals[node.subject] + node.exam_weight, 6)
        return totals

    def sub_domain_weight_summary(self) -> dict[SubDomain, float]:
        totals: dict[SubDomain, float] = {}
        for node in self.nodes:
            totals[node.sub_domain] = round(
                totals.get(node.sub_domain, 0.0) + node.exam_weight, 6
            )
        return totals

    def total_learn_hours(self) -> float:
        return round(sum(n.estimated_learn_hours for n in self.nodes), 4)

    def learn_hours_by_subject(self) -> dict[Subject, float]:
        totals: dict[Subject, float] = {subj: 0.0 for subj in Subject}
        for node in self.nodes:
            totals[node.subject] = round(
                totals[node.subject] + node.estimated_learn_hours, 4
            )
        return totals
