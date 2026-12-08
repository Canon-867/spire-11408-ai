"""Loader and strict validator for the 11408 canonical knowledge base JSON files."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from spire_sim.knowledge.models import (
    KnowledgeBase,
    KnowledgeNode,
    KnowledgeValidationError,
    compute_topological_order,
)

DEFAULT_CARDS_DIR = Path(__file__).resolve().parents[3] / "data" / "cards"
SUBJECT_FILE_ORDER = ("math1.json", "cs408.json", "eng1.json", "politics.json")


def load_subject_cards(path: Path | str) -> list[KnowledgeNode]:
    """Load and parse a single subject JSON file into KnowledgeNode objects."""
    file_path = Path(path)
    if not file_path.is_file():
        raise FileNotFoundError(f"Knowledge card file not found: {file_path}")

    raw_data: Any = json.loads(file_path.read_text(encoding="utf-8"))
    if isinstance(raw_data, dict) and "nodes" in raw_data:
        items = raw_data["nodes"]
    elif isinstance(raw_data, list):
        items = raw_data
    else:
        raise KnowledgeValidationError(
            f"Expected JSON array or {{'nodes': [...]}} in {file_path}"
        )

    return [KnowledgeNode.model_validate(item) for item in items]


def load_knowledge_base(
    cards_dir: Path | str | None = None,
    *,
    strict_weights: bool = True,
) -> KnowledgeBase:
    """Load all data/cards/*.json files and enforce full DAG + syllabus weight invariants."""
    directory = Path(cards_dir) if cards_dir is not None else DEFAULT_CARDS_DIR
    if not directory.is_dir():
        raise FileNotFoundError(f"Knowledge cards directory not found: {directory}")

    json_files = sorted(directory.glob("*.json"))
    if not json_files:
        raise KnowledgeValidationError(
            f"No knowledge base *.json files found in {directory}"
        )

    # Load canonical subject files in deterministic order first, then any extra json files
    order_rank = {name: idx for idx, name in enumerate(SUBJECT_FILE_ORDER)}
    json_files.sort(key=lambda p: (order_rank.get(p.name, len(order_rank)), p.name))

    all_nodes: list[KnowledgeNode] = []
    for json_file in json_files:
        all_nodes.extend(load_subject_cards(json_file))

    return KnowledgeBase(nodes=all_nodes, strict_weights=strict_weights)


def topological_sort(nodes: list[KnowledgeNode]) -> list[str]:
    """Return a deterministic topological ordering of node_ids or raise on cycle/dangling ref."""
    return compute_topological_order(nodes)
