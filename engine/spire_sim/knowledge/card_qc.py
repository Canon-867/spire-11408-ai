"""WS-1 Issue #13: Automated Quality Gate & SymPy formula validator for the full card pool.

CLI usage:
    PYTHONPATH=engine python3 -m spire_sim.knowledge.card_qc
"""

from __future__ import annotations

import argparse
import ast
import itertools
import json
import keyword
import math
import random
import re
import sys
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path
from typing import Any, Final

import sympy as sp
from pydantic import BaseModel, Field, ValidationError
from sympy.parsing.sympy_parser import parse_expr

from spire_sim.knowledge.full_pool import (
    DEFAULT_CARDS_FULL_DIR,
    EXPECTED_MATH1_SUBDOMAIN_WEIGHTS,
    FULL_POOL_MAX_CARDS,
    FULL_POOL_MAX_HOURS,
    FULL_POOL_MIN_CARDS,
    FULL_POOL_MIN_HOURS,
    MIN_CS408_CROSS_SUBDOMAIN_EDGES,
    FullKnowledgeCard,
    FullPoolValidationError,
    compute_full_pool_topological_order,
    load_subject_full_cards,
)
from spire_sim.knowledge.loader import SUBJECT_FILE_ORDER, load_knowledge_base
from spire_sim.knowledge.models import (
    EXPECTED_CS408_SUBDOMAIN_WEIGHTS,
    EXPECTED_SUBJECT_WEIGHTS,
    KnowledgeBase,
)
from spire_sim.schemas import CorruptionLevel, QuestionTemplate, SubDomain, Subject

MIN_QUANTITATIVE_CARDS: Final[int] = 84
MIN_MATH1_QUANTITATIVE_CARDS: Final[int] = 60
MIN_CS408_QUANTITATIVE_CARDS: Final[int] = 24
MAX_CARTESIAN_POINTS_PER_TEMPLATE: Final[int] = 64

RESERVED_VARIABLE_NAMES: Final[frozenset[str]] = frozenset(
    {
        "I",
        "E",
        "S",
        "N",
        "O",
        "Q",
        "pi",
        "oo",
        "zoo",
        "nan",
        "sin",
        "cos",
        "tan",
        "asin",
        "acos",
        "atan",
        "exp",
        "log",
        "sqrt",
        "Abs",
        "Rational",
        "Min",
        "Max",
        "floor",
        "ceiling",
        "factorial",
        "binomial",
        "lambda",
    }
)

QC_SAFE_FUNCTIONS: Final[dict[str, Any]] = {
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "asin": sp.asin,
    "acos": sp.acos,
    "atan": sp.atan,
    "exp": sp.exp,
    "log": sp.log,
    "sqrt": sp.sqrt,
    "Abs": sp.Abs,
    "Rational": sp.Rational,
    "Min": sp.Min,
    "Max": sp.Max,
    "floor": sp.floor,
    "ceiling": sp.ceiling,
    "factorial": sp.factorial,
    "binomial": sp.binomial,
}

QC_SAFE_CONSTANTS: Final[dict[str, Any]] = {
    "pi": sp.pi,
}

QC_SAFE_NAMESPACE: Final[dict[str, Any]] = {
    **QC_SAFE_FUNCTIONS,
    **QC_SAFE_CONSTANTS,
}

QC_GLOBAL_DICT: Final[dict[str, Any]] = {
    "__builtins__": {},
    "Integer": sp.Integer,
    "Float": sp.Float,
    "Rational": sp.Rational,
    "Symbol": sp.Symbol,
}

ALLOWED_QC_AST_NODES: Final[tuple[type[ast.AST], ...]] = (
    ast.Expression,
    ast.BinOp,
    ast.UnaryOp,
    ast.Constant,
    ast.Name,
    ast.Call,
    ast.Load,
    ast.Add,
    ast.Sub,
    ast.Mult,
    ast.Div,
    ast.Pow,
    ast.Mod,
    ast.FloorDiv,
    ast.UAdd,
    ast.USub,
)

_MISSING_TOKEN_RE = re.compile(r"\[MISSING(?:_[A-Za-z0-9]+)?\]")


class QCFormulaError(ValueError):
    """Raised when a formula fails safe AST or SymPy parsing checks during QC."""


class CardQCReport(BaseModel):
    """Structured automated quality gate report for the full knowledge card pool."""

    passed: bool
    total_cards: int = 0
    cards_by_subject: dict[Subject, int] = Field(default_factory=dict)
    cards_by_sub_domain: dict[SubDomain, int] = Field(default_factory=dict)
    canonical_nodes_total: int = 0
    canonical_nodes_covered: int = 0
    missing_parent_nodes: list[str] = Field(default_factory=list)
    subject_weights: dict[Subject, float] = Field(default_factory=dict)
    sub_domain_weights: dict[SubDomain, float] = Field(default_factory=dict)
    total_weight: float = 0.0
    total_learn_hours: float = 0.0
    cs408_cross_subdomain_edges: int = 0
    quantitative_cards_total: int = 0
    quantitative_cards_by_subject: dict[Subject, int] = Field(default_factory=dict)
    formulas_checked: int = 0
    corrupted_variants_checked: int = 0
    question_template_points_checked: int = 0
    dag_valid: bool = False
    errors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


def _validate_qc_ast(node: ast.AST, allowed_vars: set[str]) -> None:
    if not isinstance(node, ALLOWED_QC_AST_NODES):
        raise QCFormulaError(f"Disallowed AST node: {type(node).__name__}")
    if isinstance(node, ast.Constant):
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise QCFormulaError("Only finite numeric literals are permitted")
        if not math.isfinite(float(node.value)):
            raise QCFormulaError("Non-finite numeric literal")
        return
    if isinstance(node, ast.Name):
        if node.id.startswith("_"):
            raise QCFormulaError(f"Forbidden underscore identifier '{node.id}'")
        if node.id not in allowed_vars and node.id not in QC_SAFE_NAMESPACE:
            raise QCFormulaError(f"Undeclared or forbidden symbol '{node.id}'")
        return
    if isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name) or node.func.id not in QC_SAFE_FUNCTIONS:
            func_name = getattr(node.func, "id", type(node.func).__name__)
            raise QCFormulaError(f"Disallowed function call '{func_name}'")
        if node.keywords or any(isinstance(arg, ast.Starred) for arg in node.args):
            raise QCFormulaError("Only positional arguments are permitted in calls")
    for child in ast.iter_child_nodes(node):
        _validate_qc_ast(child, allowed_vars)


def safe_parse_qc_expr(expr_str: str, allowed_vars: Iterable[str]) -> sp.Expr:
    """Safely parse a formula expression with explicit SymPy function namespace (no raw eval)."""
    if not isinstance(expr_str, str) or not expr_str.strip():
        raise QCFormulaError("Expression must be a non-empty string")
    cleaned = expr_str.strip()
    if len(cleaned) > 400:
        raise QCFormulaError(f"Expression exceeds 400 characters ({len(cleaned)})")
    for bad in ("__", ";", "\n", "\r", "import", "lambda", "="):
        if bad in cleaned.lower():
            raise QCFormulaError(f"Forbidden token '{bad}' in expression")

    allowed_set = set(allowed_vars)
    try:
        tree = ast.parse(cleaned, mode="eval")
    except SyntaxError as exc:
        raise QCFormulaError(f"Syntax error in '{cleaned}': {exc.msg}") from exc
    _validate_qc_ast(tree, allowed_set)

    local_dict: dict[str, Any] = dict(QC_SAFE_NAMESPACE)
    for var_name in allowed_set:
        if var_name not in QC_SAFE_NAMESPACE:
            local_dict[var_name] = sp.Symbol(var_name)

    try:
        expr = parse_expr(
            cleaned,
            local_dict=local_dict,
            global_dict=QC_GLOBAL_DICT,
            evaluate=True,
        )
    except Exception as exc:
        raise QCFormulaError(f"SymPy parse failure on '{cleaned}': {exc}") from exc

    if not isinstance(expr, sp.Basic):
        raise QCFormulaError("Parsed result is not a SymPy expression")

    free_names = {s.name for s in expr.free_symbols}
    extra = free_names - allowed_set
    if extra:
        raise QCFormulaError(f"Expression uses undeclared variables: {sorted(extra)}")
    return expr


def _eval_qc_real(expr: sp.Expr, params: Mapping[str, Any]) -> float:
    subs_map: dict[sp.Symbol, sp.Basic] = {}
    for sym in expr.free_symbols:
        if sym.name not in params:
            raise QCFormulaError(f"Missing parameter '{sym.name}' in param_space")
        val = params[sym.name]
        if isinstance(val, bool) or not isinstance(val, (int, float)):
            raise QCFormulaError(f"Parameter '{sym.name}' must be int/float, got {val!r}")
        fval = float(val)
        if not math.isfinite(fval):
            raise QCFormulaError(f"Parameter '{sym.name}' is not finite")
        subs_map[sym] = sp.Integer(val) if isinstance(val, int) else sp.Float(fval)

    numeric = expr.subs(subs_map).evalf()
    if numeric in (sp.nan, sp.oo, -sp.oo, sp.zoo) or numeric.has(sp.nan, sp.oo, sp.zoo):
        raise QCFormulaError(f"Expression evaluated to non-finite result {numeric} at {dict(params)}")
    try:
        cval = complex(numeric)
    except (TypeError, ValueError) as exc:
        raise QCFormulaError(f"Non-numeric evaluation result {numeric} at {dict(params)}") from exc
    if abs(cval.imag) > 1e-8 or not math.isfinite(cval.real):
        raise QCFormulaError(f"Expression produced non-real/non-finite float {cval} at {dict(params)}")
    return float(cval.real)


def _sample_param_points(template: QuestionTemplate) -> list[dict[str, Any]]:
    if not template.param_space:
        return []
    keys = sorted(template.param_space.keys())
    lists = [template.param_space[k] for k in keys]
    if any(not vals for vals in lists):
        return []

    total = 1
    for vals in lists:
        total *= len(vals)

    if total <= MAX_CARTESIAN_POINTS_PER_TEMPLATE:
        return [dict(zip(keys, combo, strict=True)) for combo in itertools.product(*lists)]

    # Deterministic representative sample capped at MAX_CARTESIAN_POINTS_PER_TEMPLATE
    rng = random.Random(2026)
    seen: set[tuple[Any, ...]] = set()
    points: list[dict[str, Any]] = []
    # Include boundary combinations first
    for idx in (0, -1):
        combo = tuple(vals[idx] for vals in lists)
        if combo not in seen:
            seen.add(combo)
            points.append(dict(zip(keys, combo, strict=True)))
    while len(points) < MAX_CARTESIAN_POINTS_PER_TEMPLATE:
        combo = tuple(rng.choice(vals) for vals in lists)
        if combo not in seen:
            seen.add(combo)
            points.append(dict(zip(keys, combo, strict=True)))
    return points


def _check_card_formulas(
    card: FullKnowledgeCard,
) -> tuple[list[str], int, int, int]:
    """Validate canonical formula, foggy/corrupted variants, and question_templates for one card."""
    errors: list[str] = []
    formulas_checked = 0
    corrupted_checked = 0
    points_checked = 0

    if card.canonical_formula is None:
        return errors, formulas_checked, corrupted_checked, points_checked

    formula = card.canonical_formula
    declared_vars = set(formula.variables.keys())
    for var_name in sorted(declared_vars):
        if (
            var_name in RESERVED_VARIABLE_NAMES
            or keyword.iskeyword(var_name)
            or not var_name.isidentifier()
            or var_name.startswith("_")
        ):
            errors.append(
                f"{card.card_id}: invalid or SymPy-reserved variable name '{var_name}'"
            )

    try:
        truth_expr = safe_parse_qc_expr(formula.sympy_expr, declared_vars)
        formulas_checked += 1
    except QCFormulaError as exc:
        errors.append(f"{card.card_id}: canonical_formula parse failed: {exc}")
        return errors, formulas_checked, corrupted_checked, points_checked

    foggy_variants = [v for v in card.corruption_variants if v.level == CorruptionLevel.FOGGY]
    corrupted_variants = [
        v for v in card.corruption_variants if v.level == CorruptionLevel.CORRUPTED
    ]
    if not foggy_variants:
        errors.append(f"{card.card_id}: quantitative card missing 'foggy' corruption variant")
    if not corrupted_variants:
        errors.append(f"{card.card_id}: quantitative card missing 'corrupted' corruption variant")
    if not card.question_templates:
        errors.append(f"{card.card_id}: quantitative card missing question_templates")
        return errors, formulas_checked, corrupted_checked, points_checked

    for fv in foggy_variants:
        placeholder = "missingqctok"
        while placeholder in declared_vars:
            placeholder += "x"
        masked_expr = _MISSING_TOKEN_RE.sub(placeholder, fv.sympy_expr)
        try:
            safe_parse_qc_expr(masked_expr, declared_vars | {placeholder})
        except QCFormulaError as exc:
            errors.append(f"{card.card_id}: foggy variant '{fv.sympy_expr}' parse failed: {exc}")

    # Validate every question_template across Cartesian/sampled param points
    first_template_points: list[dict[str, Any]] = []
    first_template_tol = card.question_templates[0].tolerance
    for t_idx, tmpl in enumerate(card.question_templates):
        if not tmpl.param_space:
            errors.append(f"{card.card_id}/{tmpl.template_id}: param_space must not be empty")
            continue
        missing_params = {s.name for s in truth_expr.free_symbols} - set(tmpl.param_space.keys())
        if missing_params:
            errors.append(
                f"{card.card_id}/{tmpl.template_id}: param_space missing symbols {sorted(missing_params)}"
            )
            continue

        points = _sample_param_points(tmpl)
        if not points:
            errors.append(f"{card.card_id}/{tmpl.template_id}: param_space produced 0 points")
            continue

        if t_idx == 0:
            first_template_points = points

        for pt in points:
            try:
                _eval_qc_real(truth_expr, pt)
                points_checked += 1
            except QCFormulaError as exc:
                errors.append(f"{card.card_id}/{tmpl.template_id}: evaluation failed: {exc}")
                break

    # Validate every corrupted variant: must parse cleanly AND be strictly non-equivalent
    for cv in corrupted_variants:
        corrupted_checked += 1
        try:
            cand_expr = safe_parse_qc_expr(cv.sympy_expr, declared_vars)
        except QCFormulaError as exc:
            errors.append(f"{card.card_id}: corrupted variant '{cv.sympy_expr}' parse failed: {exc}")
            continue

        try:
            diff_simplified = sp.simplify(cand_expr - truth_expr)
        except (TypeError, ValueError, ArithmeticError, NotImplementedError, sp.SympifyError) as exc:
            errors.append(
                f"{card.card_id}: sympy.simplify failed on corrupted variant '{cv.sympy_expr}': {exc}"
            )
            continue

        if diff_simplified == 0:
            errors.append(
                f"{card.card_id}: corrupted variant '{cv.sympy_expr}' is algebraically "
                f"equivalent to canonical_formula '{formula.sympy_expr}'"
            )
            continue

        if first_template_points:
            differs_numerically = False
            for pt in first_template_points:
                try:
                    truth_val = _eval_qc_real(truth_expr, pt)
                    cand_val = _eval_qc_real(cand_expr, pt)
                except QCFormulaError:
                    # A domain/pole divergence on a param point also differs, keep searching for finite diff too
                    differs_numerically = True
                    continue
                if abs(cand_val - truth_val) > max(first_template_tol, 1e-9):
                    differs_numerically = True
                    break

            if not differs_numerically:
                errors.append(
                    f"{card.card_id}: corrupted variant '{cv.sympy_expr}' does not differ "
                    f"numerically from canonical formula on any param_space point"
                )

    return errors, formulas_checked, corrupted_checked, points_checked


def run_card_qc(
    cards_full_dir: Path | str | None = None,
    base_kb: KnowledgeBase | None = None,
) -> CardQCReport:
    """Run all automated quality gates on data/cards_full/*.json and return CardQCReport."""
    directory = Path(cards_full_dir) if cards_full_dir is not None else DEFAULT_CARDS_FULL_DIR
    kb = base_kb if base_kb is not None else load_knowledge_base()

    errors: list[str] = []
    warnings: list[str] = []

    if not directory.is_dir():
        return CardQCReport(
            passed=False,
            canonical_nodes_total=len(kb),
            errors=[f"Full card pool directory not found: {directory}"],
        )

    json_files = sorted(directory.glob("*.json"))
    if not json_files:
        return CardQCReport(
            passed=False,
            canonical_nodes_total=len(kb),
            errors=[f"No *.json files found in {directory}"],
        )

    order_rank = {name: idx for idx, name in enumerate(SUBJECT_FILE_ORDER)}
    json_files.sort(key=lambda p: (order_rank.get(p.name, len(order_rank)), p.name))

    cards: list[FullKnowledgeCard] = []
    for jf in json_files:
        try:
            cards.extend(load_subject_full_cards(jf))
        except (ValidationError, FullPoolValidationError, json.JSONDecodeError) as exc:
            errors.append(f"Failed loading {jf.name}: {exc}")

    if not cards and errors:
        return CardQCReport(
            passed=False,
            canonical_nodes_total=len(kb),
            errors=errors,
        )

    cards_by_subject: dict[Subject, int] = {subj: 0 for subj in Subject}
    cards_by_sub_domain: dict[SubDomain, int] = {}
    subject_weights: dict[Subject, float] = {subj: 0.0 for subj in Subject}
    sub_domain_weights: dict[SubDomain, float] = {}
    quant_by_subject: dict[Subject, int] = {subj: 0 for subj in Subject}

    for c in cards:
        cards_by_subject[c.subject] += 1
        cards_by_sub_domain[c.sub_domain] = cards_by_sub_domain.get(c.sub_domain, 0) + 1
        subject_weights[c.subject] = round(subject_weights[c.subject] + c.exam_weight, 6)
        sub_domain_weights[c.sub_domain] = round(
            sub_domain_weights.get(c.sub_domain, 0.0) + c.exam_weight, 6
        )
        if c.canonical_formula is not None:
            quant_by_subject[c.subject] += 1

    total_weight = round(sum(subject_weights.values()), 6)
    total_hours = round(sum(c.estimated_learn_hours for c in cards), 4)

    # 1) Card count & 78 parent node coverage
    if not (FULL_POOL_MIN_CARDS <= len(cards) <= FULL_POOL_MAX_CARDS):
        errors.append(
            f"Total card count {len(cards)} outside [{FULL_POOL_MIN_CARDS}, {FULL_POOL_MAX_CARDS}]"
        )

    canonical_ids = {n.node_id for n in kb.nodes}
    covered_parents = {c.parent_node_id for c in cards if c.parent_node_id in canonical_ids}
    missing_parents = sorted(canonical_ids - covered_parents)
    if missing_parents:
        errors.append(
            f"Missing coverage for {len(missing_parents)} canonical parent nodes: {missing_parents[:5]}"
        )

    for c in cards:
        if c.parent_node_id not in canonical_ids:
            errors.append(
                f"{c.card_id}: unknown parent_node_id '{c.parent_node_id}'"
            )
        else:
            parent_node = kb.get_node(c.parent_node_id)
            if c.subject != parent_node.subject:
                errors.append(
                    f"{c.card_id}: subject '{c.subject.value}' mismatches parent '{c.parent_node_id}'"
                )
        if c.sub_domain == SubDomain.POL_SPRINT and c.unlock_week < 30:
            errors.append(
                f"{c.card_id}: pol_sprint card must have unlock_week >= 30, got {c.unlock_week}"
            )

    if not (FULL_POOL_MIN_HOURS <= total_hours <= FULL_POOL_MAX_HOURS):
        errors.append(
            f"Total estimated_learn_hours {total_hours:.2f} outside "
            f"[{FULL_POOL_MIN_HOURS:.1f}, {FULL_POOL_MAX_HOURS:.1f}]"
        )

    # 2) Syllabus weights check (500.0 total + Math-I & CS408 subdomains)
    for subj, expected in EXPECTED_SUBJECT_WEIGHTS.items():
        actual = subject_weights.get(subj, 0.0)
        if not math.isclose(actual, expected, abs_tol=1e-6):
            errors.append(
                f"Subject '{subj.value}' exam_weight sum must equal {expected:.1f}, got {actual:.4f}"
            )
    for sd, expected in EXPECTED_MATH1_SUBDOMAIN_WEIGHTS.items():
        actual = sub_domain_weights.get(sd, 0.0)
        if not math.isclose(actual, expected, abs_tol=1e-6):
            errors.append(
                f"Math-I sub_domain '{sd.value}' exam_weight sum must equal {expected:.1f}, got {actual:.4f}"
            )
    for sd, expected in EXPECTED_CS408_SUBDOMAIN_WEIGHTS.items():
        actual = sub_domain_weights.get(sd, 0.0)
        if not math.isclose(actual, expected, abs_tol=1e-6):
            errors.append(
                f"CS408 sub_domain '{sd.value}' exam_weight sum must equal {expected:.1f}, got {actual:.4f}"
            )

    # 3) DAG topological sort + CS408 cross-subdomain edges
    dag_valid = False
    cs408_cross_edges = 0
    try:
        compute_full_pool_topological_order(cards)
        dag_valid = True
        card_index = {c.card_id: c for c in cards}
        cs408_cross_edges = sum(
            1
            for c in cards
            if c.subject == Subject.CS408
            for pid in c.prereq_ids
            if card_index[pid].sub_domain != c.sub_domain
        )
        if cs408_cross_edges < MIN_CS408_CROSS_SUBDOMAIN_EDGES:
            errors.append(
                f"CS408 cross-subdomain edges ({cs408_cross_edges}) < {MIN_CS408_CROSS_SUBDOMAIN_EDGES}"
            )
    except FullPoolValidationError as exc:
        errors.append(f"DAG validation failed: {exc}")

    # 4) Quantitative formula counts & SymPy verification
    quant_total = sum(quant_by_subject.values())
    if quant_total < MIN_QUANTITATIVE_CARDS:
        errors.append(
            f"Quantitative formula cards ({quant_total}) < {MIN_QUANTITATIVE_CARDS}"
        )
    if quant_by_subject[Subject.MATH1] < cards_by_subject[Subject.MATH1]:
        errors.append(
            f"All Math-I cards must be quantitative ({quant_by_subject[Subject.MATH1]}/"
            f"{cards_by_subject[Subject.MATH1]})"
        )
    if quant_by_subject[Subject.MATH1] < MIN_MATH1_QUANTITATIVE_CARDS:
        errors.append(
            f"Math-I quantitative cards ({quant_by_subject[Subject.MATH1]}) < "
            f"{MIN_MATH1_QUANTITATIVE_CARDS}"
        )
    if quant_by_subject[Subject.CS408] < MIN_CS408_QUANTITATIVE_CARDS:
        errors.append(
            f"CS408 quantitative cards ({quant_by_subject[Subject.CS408]}) < "
            f"{MIN_CS408_QUANTITATIVE_CARDS}"
        )

    formulas_checked = 0
    corrupted_checked = 0
    points_checked = 0
    for c in cards:
        c_errs, f_cnt, cv_cnt, pt_cnt = _check_card_formulas(c)
        errors.extend(c_errs)
        formulas_checked += f_cnt
        corrupted_checked += cv_cnt
        points_checked += pt_cnt

    return CardQCReport(
        passed=len(errors) == 0,
        total_cards=len(cards),
        cards_by_subject=cards_by_subject,
        cards_by_sub_domain=cards_by_sub_domain,
        canonical_nodes_total=len(kb),
        canonical_nodes_covered=len(covered_parents),
        missing_parent_nodes=missing_parents,
        subject_weights=subject_weights,
        sub_domain_weights=sub_domain_weights,
        total_weight=total_weight,
        total_learn_hours=total_hours,
        cs408_cross_subdomain_edges=cs408_cross_edges,
        quantitative_cards_total=quant_total,
        quantitative_cards_by_subject=quant_by_subject,
        formulas_checked=formulas_checked,
        corrupted_variants_checked=corrupted_checked,
        question_template_points_checked=points_checked,
        dag_valid=dag_valid,
        errors=errors,
        warnings=warnings,
    )


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Automated QC gate for Spire-11408-AI full knowledge card pool."
    )
    parser.add_argument(
        "--cards-dir",
        type=Path,
        default=DEFAULT_CARDS_FULL_DIR,
        help="Path to data/cards_full directory.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit full CardQCReport as JSON.",
    )
    args = parser.parse_args(list(argv) if argv is not None else None)

    report = run_card_qc(cards_full_dir=args.cards_dir)
    if args.json:
        print(report.model_dump_json(indent=2))
    else:
        status = "PASS" if report.passed else "FAIL"
        print(f"=== Spire-11408-AI Full Card Pool QC: {status} ===")
        print(
            f"Cards: {report.total_cards} "
            f"(math1={report.cards_by_subject.get(Subject.MATH1, 0)}, "
            f"cs408={report.cards_by_subject.get(Subject.CS408, 0)}, "
            f"eng1={report.cards_by_subject.get(Subject.ENG1, 0)}, "
            f"politics={report.cards_by_subject.get(Subject.POLITICS, 0)})"
        )
        print(
            f"Canonical Coverage: {report.canonical_nodes_covered}/{report.canonical_nodes_total} nodes"
        )
        print(
            f"Weights Total: {report.total_weight:.1f} "
            f"| Hours: {report.total_learn_hours:.1f}h "
            f"| CS408 Cross-Edges: {report.cs408_cross_subdomain_edges} "
            f"| DAG: {'OK' if report.dag_valid else 'FAIL'}"
        )
        print(
            f"Quantitative Cards: {report.quantitative_cards_total} "
            f"(math1={report.quantitative_cards_by_subject.get(Subject.MATH1, 0)}, "
            f"cs408={report.quantitative_cards_by_subject.get(Subject.CS408, 0)})"
        )
        print(
            f"SymPy Checked: {report.formulas_checked} canonical formulas, "
            f"{report.corrupted_variants_checked} corrupted variants, "
            f"{report.question_template_points_checked} template parameter points"
        )
        if report.errors:
            print(f"Errors ({len(report.errors)}):")
            for err in report.errors:
                print(f"  - {err}")

    return 0 if report.passed else 1


if __name__ == "__main__":
    sys.exit(main())
