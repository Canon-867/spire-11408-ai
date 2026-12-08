"""WS-2: 985 CS 11408 admission cutoff library loader and Monte Carlo adapter."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from spire_sim.dynamics.monte_carlo import SUBJECT_MAX_SCORES, SchoolCutoffSpec
from spire_sim.schemas import SchoolCutoff, Subject

DEFAULT_SCHOOLS_PATH = Path(__file__).resolve().parents[3] / "data" / "schools" / "schools_985.json"
REQUIRED_SUBJECTS: frozenset[Subject] = frozenset(
    {Subject.POLITICS, Subject.ENG1, Subject.MATH1, Subject.CS408}
)


class SchoolValidationError(ValueError):
    """Raised when a school cutoff library file violates schema or domain invariants."""


def _validate_single_cutoffs(
    school_id: str,
    context: str,
    single_cutoffs: dict[Subject, float],
    total_line: float,
) -> None:
    missing = REQUIRED_SUBJECTS - set(single_cutoffs.keys())
    if missing:
        missing_names = sorted(s.value for s in missing)
        raise SchoolValidationError(
            f"School '{school_id}' ({context}) missing single_cutoffs for: {missing_names}"
        )

    for subj, line in single_cutoffs.items():
        max_score = SUBJECT_MAX_SCORES[subj]
        if line < 0.0 or line > max_score:
            raise SchoolValidationError(
                f"School '{school_id}' ({context}) single_cutoff for '{subj.value}' "
                f"out of range [0, {max_score}]: {line}"
            )

    if sum(single_cutoffs.values()) > total_line:
        raise SchoolValidationError(
            f"School '{school_id}' ({context}) sum of single_cutoffs "
            f"({sum(single_cutoffs.values()):.1f}) exceeds total cutoff ({total_line:.1f})"
        )


def load_schools(path: Path | str | None = None) -> list[SchoolCutoff]:
    """Load and validate 985 CS 11408 school cutoff entries from JSON."""
    file_path = Path(path) if path is not None else DEFAULT_SCHOOLS_PATH
    if not file_path.is_file():
        raise FileNotFoundError(f"School cutoff library not found: {file_path}")

    raw_data: Any = json.loads(file_path.read_text(encoding="utf-8"))
    if isinstance(raw_data, dict) and "schools" in raw_data:
        items = raw_data["schools"]
    elif isinstance(raw_data, list):
        items = raw_data
    else:
        raise SchoolValidationError(
            f"Expected JSON array or {{'schools': [...]}} in {file_path}"
        )

    if not items:
        raise SchoolValidationError(f"School cutoff library is empty: {file_path}")

    schools: list[SchoolCutoff] = []
    seen_ids: set[str] = set()
    for item in items:
        school = SchoolCutoff.model_validate(item)
        if school.school_id in seen_ids:
            raise SchoolValidationError(f"Duplicate school_id detected: '{school.school_id}'")
        seen_ids.add(school.school_id)

        _validate_single_cutoffs(
            school.school_id,
            "cutoff_model",
            school.cutoff_model.single_cutoffs,
            school.cutoff_model.total_mean,
        )
        for hist in school.history:
            _validate_single_cutoffs(
                school.school_id,
                f"history[{hist.year}]",
                hist.single_cutoffs,
                hist.total_cutoff,
            )

        schools.append(school)

    return schools


@lru_cache(maxsize=4)
def _load_default_school_index(resolved_path: Path) -> dict[str, SchoolCutoff]:
    return {s.school_id: s for s in load_schools(resolved_path)}


def load_school_index(path: Path | str | None = None) -> dict[str, SchoolCutoff]:
    """Return a dict mapping school_id -> SchoolCutoff."""
    if path is None:
        return dict(_load_default_school_index(DEFAULT_SCHOOLS_PATH.resolve()))
    return {s.school_id: s for s in load_schools(path)}


def list_school_ids(path: Path | str | None = None) -> list[str]:
    """Return school_ids in library order."""
    return list(load_school_index(path).keys())


def get_school(school_id: str, path: Path | str | None = None) -> SchoolCutoff:
    """Look up a validated SchoolCutoff by school_id."""
    index = load_school_index(path)
    try:
        return index[school_id]
    except KeyError as exc:
        available = ", ".join(index.keys())
        raise KeyError(
            f"Unknown school_id: '{school_id}'. Available schools: [{available}]"
        ) from exc


def to_cutoff_spec(school: SchoolCutoff) -> SchoolCutoffSpec:
    """Convert a schema SchoolCutoff into a Monte Carlo SchoolCutoffSpec."""
    return SchoolCutoffSpec(
        school_id=school.school_id,
        school_name=school.school_name,
        tier=school.tier,
        total_mean=school.cutoff_model.total_mean,
        total_std=school.cutoff_model.total_std,
        single_cutoffs=dict(school.cutoff_model.single_cutoffs),
    )


def get_school_spec(school_id: str, path: Path | str | None = None) -> SchoolCutoffSpec:
    """Convenience helper: load a school by ID and convert it to SchoolCutoffSpec."""
    return to_cutoff_spec(get_school(school_id, path=path))
