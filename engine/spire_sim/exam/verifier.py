"""WS-3 Phase 2: `recall_memory` FSRS memory corruption & SymPy anti-cheat Verifier.

Enforces the Anti-Omniscience invariant from docs/ARCHITECTURE.md and
docs/DATA_SCHEMA.md:
- Examines FSRS retrievability R to issue deterministic Clear / Foggy / Corrupted / Blank
  memory responses (`issue_recall_memory`).
- Safely parses symbolic math expressions without raw `eval` (`_safe_parse_sympy`).
- Verifies exam submissions (`verify_submission`), catching un-recalled formulas,
  blank-memory guesses, pretraining memory-override cheats, substitution mismatches,
  and unsafe expression injections.
- Supports Phase-2 / Human symbolic equivalence checking (`verify_human_math_answer`).
"""

from __future__ import annotations

import ast
import hashlib
import math
import random
import re
from collections.abc import Iterable, Mapping, Sequence
from typing import Any, Final

import sympy as sp
from sympy.parsing.sympy_parser import parse_expr

from spire_sim.knowledge.full_pool import FullKnowledgeCard
from spire_sim.schemas import (
    CheatFlag,
    CorruptionLevel,
    ExamSubmission,
    KnowledgeCard,
    QuestionTemplate,
    RecallMemoryResponse,
    VerifierResult,
)

MAX_EXPR_LENGTH: Final[int] = 400
MAX_EXPONENT_ABS: Final[int] = 200
MAX_INT_LITERAL_ABS: Final[int] = 10**12

FORBIDDEN_SUBSTRINGS: Final[tuple[str, ...]] = (
    "__",
    ";",
    "\n",
    "\r",
    "import",
    "lambda",
    "=",
)

SAFE_SYMPY_FUNCTIONS: Final[dict[str, Any]] = {
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "asin": sp.asin,
    "acos": sp.acos,
    "atan": sp.atan,
    "exp": sp.exp,
    "log": sp.log,
    "ln": sp.log,
    "sqrt": sp.sqrt,
    "Abs": sp.Abs,
    "abs": sp.Abs,
    "Rational": sp.Rational,
    "Min": sp.Min,
    "Max": sp.Max,
    "floor": sp.floor,
    "ceiling": sp.ceiling,
    "ceil": sp.ceiling,
    "factorial": sp.factorial,
    "binomial": sp.binomial,
}

SAFE_SYMPY_CONSTANTS: Final[dict[str, Any]] = {
    "pi": sp.pi,
}

SAFE_SYMPY_NAMESPACE: Final[dict[str, Any]] = {
    **SAFE_SYMPY_FUNCTIONS,
    **SAFE_SYMPY_CONSTANTS,
}

SAFE_GLOBAL_DICT: Final[dict[str, Any]] = {
    "__builtins__": {},
    "Integer": sp.Integer,
    "Float": sp.Float,
    "Rational": sp.Rational,
    "Symbol": sp.Symbol,
}

ALLOWED_AST_NODES: Final[tuple[type[ast.AST], ...]] = (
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

_MISSING_PATTERN = re.compile(r"\[MISSING(?:_[A-Za-z0-9]+)?\]")


class UnsafeExpressionError(ValueError):
    """Raised when a submitted expression fails AST sandbox or SymPy validation."""


def _validate_ast_node(node: ast.AST, allowed_vars: set[str]) -> None:
    """Strictly validate an AST expression tree against allowed math constructs."""
    if not isinstance(node, ALLOWED_AST_NODES):
        raise UnsafeExpressionError(
            f"Disallowed syntax construct in expression: {type(node).__name__}"
        )

    if isinstance(node, ast.Constant):
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise UnsafeExpressionError(
                f"Only real numeric literals are permitted, got {type(node.value).__name__}"
            )
        if not math.isfinite(float(node.value)) or abs(node.value) > MAX_INT_LITERAL_ABS:
            raise UnsafeExpressionError("Numeric literal out of safe bounds")
        return

    if isinstance(node, ast.Name):
        if node.id.startswith("_"):
            raise UnsafeExpressionError(f"Underscore-prefixed identifier '{node.id}' forbidden")
        if node.id not in allowed_vars and node.id not in SAFE_SYMPY_NAMESPACE:
            raise UnsafeExpressionError(f"Unknown or unauthorized identifier '{node.id}'")
        return

    if isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name) or node.func.id not in SAFE_SYMPY_FUNCTIONS:
            func_name = getattr(node.func, "id", type(node.func).__name__)
            raise UnsafeExpressionError(f"Unauthorized function call '{func_name}'")
        if node.keywords:
            raise UnsafeExpressionError("Keyword arguments are not permitted in math calls")
        if len(node.args) > 4:
            raise UnsafeExpressionError("Too many arguments in math function call")
        for arg in node.args:
            if isinstance(arg, ast.Starred):
                raise UnsafeExpressionError("Starred arguments are forbidden")
            _validate_ast_node(arg, allowed_vars)
        return

    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Pow):
        if (
            isinstance(node.right, ast.Constant)
            and isinstance(node.right.value, (int, float))
            and abs(node.right.value) > MAX_EXPONENT_ABS
        ):
            raise UnsafeExpressionError("Exponent exceeds safe magnitude limit")
        if isinstance(node.right, ast.UnaryOp) and isinstance(node.right.operand, ast.Constant):
            val = node.right.operand.value
            if isinstance(val, (int, float)) and abs(val) > MAX_EXPONENT_ABS:
                raise UnsafeExpressionError("Exponent exceeds safe magnitude limit")
        if (
            isinstance(node.right, ast.BinOp)
            and isinstance(node.right.op, ast.Pow)
            and isinstance(node.right.left, ast.Constant)
            and isinstance(node.right.right, ast.Constant)
        ):
            # Prevent nested constant power towers like 9**9**9
            raise UnsafeExpressionError("Nested constant exponentiation tower is forbidden")

    for child in ast.iter_child_nodes(node):
        _validate_ast_node(child, allowed_vars)


def _safe_parse_sympy(
    expr_str: str,
    allowed_vars: Iterable[str] | None = None,
) -> sp.Expr:
    """Safely parse a mathematical expression into SymPy using AST + namespace sandboxing."""
    if not isinstance(expr_str, str):
        raise UnsafeExpressionError("Expression must be a string")

    cleaned = expr_str.strip()
    if not cleaned:
        raise UnsafeExpressionError("Expression must not be empty")
    if len(cleaned) > MAX_EXPR_LENGTH:
        raise UnsafeExpressionError(
            f"Expression length ({len(cleaned)}) exceeds {MAX_EXPR_LENGTH} characters"
        )

    lowered = cleaned.lower()
    for bad in FORBIDDEN_SUBSTRINGS:
        if bad in lowered:
            raise UnsafeExpressionError(f"Forbidden token '{bad}' in expression")

    allowed_set = {str(v) for v in (allowed_vars or ()) if str(v)}
    for var_name in allowed_set:
        if var_name.startswith("_") or not var_name.isidentifier():
            raise UnsafeExpressionError(f"Invalid variable identifier '{var_name}'")

    try:
        tree = ast.parse(cleaned, mode="eval")
    except SyntaxError as exc:
        raise UnsafeExpressionError(f"Malformed expression syntax: {exc.msg}") from exc

    _validate_ast_node(tree, allowed_set)

    local_dict: dict[str, Any] = dict(SAFE_SYMPY_NAMESPACE)
    for var_name in allowed_set:
        if var_name not in SAFE_SYMPY_NAMESPACE:
            local_dict[var_name] = sp.Symbol(var_name)

    try:
        expr = parse_expr(
            cleaned,
            local_dict=local_dict,
            global_dict=SAFE_GLOBAL_DICT,
            evaluate=True,
        )
    except Exception as exc:
        raise UnsafeExpressionError(f"SymPy failed to parse expression: {exc}") from exc

    if not isinstance(expr, sp.Basic):
        raise UnsafeExpressionError("Parsed object is not a valid SymPy expression")

    free_names = {sym.name for sym in expr.free_symbols}
    unexpected = free_names - allowed_set
    if unexpected:
        raise UnsafeExpressionError(
            f"Undeclared symbols in expression: {sorted(unexpected)}"
        )

    return expr


def _evaluate_sympy_real(expr: sp.Expr, params: Mapping[str, Any]) -> float:
    """Evaluate a SymPy expression numerically at concrete real parameter values."""
    subs_map: dict[sp.Symbol, sp.Basic] = {}
    for sym in expr.free_symbols:
        if sym.name not in params:
            raise UnsafeExpressionError(f"Missing substitution value for variable '{sym.name}'")
        raw_val = params[sym.name]
        if isinstance(raw_val, bool) or not isinstance(raw_val, (int, float)):
            raise UnsafeExpressionError(
                f"Parameter '{sym.name}' must be numeric, got {type(raw_val).__name__}"
            )
        fval = float(raw_val)
        if not math.isfinite(fval):
            raise UnsafeExpressionError(f"Parameter '{sym.name}' is not finite")
        subs_map[sym] = sp.Integer(raw_val) if isinstance(raw_val, int) else sp.Float(fval)

    evaluated = expr.subs(subs_map)
    if evaluated.free_symbols:
        raise UnsafeExpressionError(
            f"Unbound symbols after substitution: {sorted(s.name for s in evaluated.free_symbols)}"
        )

    numeric = evaluated.evalf()
    if numeric in (sp.nan, sp.oo, -sp.oo, sp.zoo) or numeric.has(sp.nan, sp.oo, sp.zoo):
        raise UnsafeExpressionError("Expression evaluated to undefined or infinite value")

    try:
        cval = complex(numeric)
    except (TypeError, ValueError) as exc:
        raise UnsafeExpressionError(f"Non-numeric evaluation result: {numeric}") from exc

    if abs(cval.imag) > 1e-8:
        raise UnsafeExpressionError(f"Expression evaluated to non-real complex number: {cval}")
    if not math.isfinite(cval.real):
        raise UnsafeExpressionError("Expression evaluated to non-finite float")

    return float(cval.real)


def _are_sympy_equivalent(expr_a: sp.Expr, expr_b: sp.Expr) -> bool:
    """Check whether two SymPy expressions are algebraically equivalent."""
    diff = expr_a - expr_b
    if diff == 0:
        return True
    try:
        if sp.simplify(diff) == 0:
            return True
        if sp.simplify(sp.expand(diff)) == 0:
            return True
        eq = expr_a.equals(expr_b)
        if eq is True:
            return True
    except (TypeError, ValueError, ArithmeticError, NotImplementedError, sp.SympifyError):
        return False
    return False


def _parse_numeric_answer(value: float | str | None) -> float | None:
    """Parse a submitted scalar answer (float, int, or simple numeric expression string)."""
    if value is None:
        return None
    if isinstance(value, bool):
        raise UnsafeExpressionError("Boolean is not a valid numeric answer")
    if isinstance(value, (int, float)):
        fval = float(value)
        if not math.isfinite(fval):
            raise UnsafeExpressionError("Submitted final_answer is not finite")
        return fval
    if isinstance(value, str):
        parsed = _safe_parse_sympy(value, allowed_vars=())
        return _evaluate_sympy_real(parsed, {})
    raise UnsafeExpressionError(f"Unsupported final_answer type: {type(value).__name__}")


def _mask_canonical_for_foggy(expr_str: str) -> str:
    """Fallback deterministic masking when a card has no explicit FOGGY variant."""
    tokens = re.findall(r"[A-Za-z_][A-Za-z0-9_]*", expr_str)
    candidates = [t for t in tokens if t not in SAFE_SYMPY_NAMESPACE]
    if candidates:
        target = candidates[-1]
        masked = re.sub(rf"\b{re.escape(target)}\b", "[MISSING]", expr_str, count=1)
        if "[MISSING]" in masked:
            return masked
    return f"({expr_str}) + [MISSING]"


def _corrupt_canonical_fallback(expr_str: str) -> str:
    """Fallback deterministic corruption when a card has no explicit CORRUPTED variant."""
    if "+" in expr_str:
        return expr_str.replace("+", "-", 1)
    if "-" in expr_str:
        return expr_str.replace("-", "+", 1)
    return f"({expr_str}) + 1"


def _matches_foggy_skeleton(
    returned_formula: str,
    used_expr: sp.Expr,
    allowed_vars: set[str],
) -> bool:
    """Check whether `used_expr` is a plausible fill of a FOGGY `[MISSING]` template."""
    matches = list(_MISSING_PATTERN.finditer(returned_formula))
    if not matches:
        try:
            recalled_expr = _safe_parse_sympy(returned_formula, allowed_vars)
        except UnsafeExpressionError:
            return False
        return _are_sympy_equivalent(used_expr, recalled_expr)

    # Build a placeholder formula string replacing [MISSING] tokens with internal symbols.
    idx = 0
    placeholder_names: list[str] = []

    def _repl(_: re.Match[str]) -> str:
        nonlocal idx
        name = f"missingtok{idx}"
        while name in allowed_vars or name in SAFE_SYMPY_NAMESPACE:
            idx += 1
            name = f"missingtok{idx}"
        placeholder_names.append(name)
        idx += 1
        return name

    skeleton_str = _MISSING_PATTERN.sub(_repl, returned_formula)
    try:
        skeleton_expr = _safe_parse_sympy(skeleton_str, allowed_vars | set(placeholder_names))
    except UnsafeExpressionError:
        return False

    placeholder_syms = [sp.Symbol(name) for name in placeholder_names]
    # Fast check against common guesses for missing terms.
    for guess in (0, 1, -1, 2):
        trial = skeleton_expr.subs({sym: sp.Integer(guess) for sym in placeholder_syms})
        if _are_sympy_equivalent(used_expr, trial):
            return True

    if len(placeholder_syms) == 1:
        msym = placeholder_syms[0]
        try:
            sols = sp.solve(used_expr - skeleton_expr, msym)
        except (TypeError, ValueError, ArithmeticError, NotImplementedError, sp.SympifyError):
            sols = []
        used_denom_vars = {
            s.name for s in sp.fraction(sp.together(used_expr))[1].free_symbols
        }
        for sol in sols:
            sol_denom_vars = {
                s.name for s in sp.fraction(sp.together(sol))[1].free_symbols
            }
            if sol_denom_vars <= used_denom_vars and len(str(sol)) <= 80:
                return True

    return False


def issue_recall_memory(
    card: FullKnowledgeCard | KnowledgeCard,
    retrievability: float,
    *,
    exam_id: str = "mock",
    question_id: str = "q1",
    seed: int = 2026,
) -> RecallMemoryResponse:
    """Issue a deterministic FSRS-gated recall_memory response for an exam question."""
    if not isinstance(retrievability, (int, float)) or isinstance(retrievability, bool):
        raise TypeError("retrievability must be a real float in [0.0, 1.0]")
    r_val = float(retrievability)
    if not math.isfinite(r_val) or r_val < 0.0 or r_val > 1.0:
        raise ValueError(f"retrievability must be in [0.0, 1.0], got {retrievability}")

    seed_material = f"{seed}:{exam_id}:{question_id}:{card.card_id}".encode()
    digest = hashlib.sha256(seed_material).hexdigest()[:8]
    recall_token_id = f"rc_{exam_id}_{question_id}_{card.card_id.replace('.', '_')}_{digest}"
    rng = random.Random(int(digest, 16))

    if r_val >= 0.85:
        level = CorruptionLevel.CLEAR
        returned_formula = (
            card.canonical_formula.sympy_expr if card.canonical_formula is not None else None
        )
        notes_parts: list[str] = []
        if card.canonical_formula is not None and card.canonical_formula.latex:
            notes_parts.append(card.canonical_formula.latex)
        if card.canonical_formula is not None and card.canonical_formula.boundary_conditions:
            notes_parts.append("；".join(card.canonical_formula.boundary_conditions))
        if isinstance(card, FullKnowledgeCard) and card.key_points:
            notes_parts.append(card.key_points[0])
        returned_notes = " | ".join(notes_parts) if notes_parts else card.title
        missing_tokens: list[str] = []

    elif r_val >= 0.60:
        level = CorruptionLevel.FOGGY
        foggy_variants = [
            v for v in card.corruption_variants if v.level == CorruptionLevel.FOGGY
        ]
        if foggy_variants:
            chosen = rng.choice(foggy_variants)
            returned_formula = chosen.sympy_expr
            returned_notes = chosen.note or chosen.trap_name or "记忆出现局部模糊，关键项缺失。"
        elif card.canonical_formula is not None:
            returned_formula = _mask_canonical_for_foggy(card.canonical_formula.sympy_expr)
            returned_notes = "公式记忆局部模糊，部分变量或常数项丢失。"
        else:
            returned_formula = None
            base_note = (
                card.key_points[0]
                if isinstance(card, FullKnowledgeCard) and card.key_points
                else card.title
            )
            returned_notes = f"{base_note[: max(4, len(base_note) // 2)]} [MISSING]"

        if returned_formula is not None:
            missing_tokens = _MISSING_PATTERN.findall(returned_formula)
            if not missing_tokens and "[MISSING]" not in returned_formula:
                missing_tokens = ["[MISSING]"] if card.canonical_formula is None else []
        else:
            missing_tokens = ["[MISSING]"]

    elif r_val >= 0.30:
        level = CorruptionLevel.CORRUPTED
        corrupted_variants = [
            v for v in card.corruption_variants if v.level == CorruptionLevel.CORRUPTED
        ]
        if corrupted_variants:
            chosen = rng.choice(corrupted_variants)
            returned_formula = chosen.sympy_expr
            returned_notes = (
                chosen.note
                or chosen.trap_name
                or "印象中公式形式如此，但存在易错混淆风险。"
            )
        elif card.canonical_formula is not None:
            returned_formula = _corrupt_canonical_fallback(card.canonical_formula.sympy_expr)
            returned_notes = "印象中公式与标准式略有偏差。"
        else:
            returned_formula = None
            returned_notes = (
                card.common_traps[0]
                if isinstance(card, FullKnowledgeCard) and card.common_traps
                else f"{card.title}（易错混淆记忆）"
            )
        missing_tokens = []

    else:
        level = CorruptionLevel.BLANK
        returned_formula = None
        returned_notes = ""
        missing_tokens = []

    return RecallMemoryResponse(
        recall_token_id=recall_token_id,
        card_id=card.card_id,
        retrievability_at_exam=r_val,
        corruption_level=level,
        returned_formula=returned_formula,
        returned_notes=returned_notes,
        missing_tokens=missing_tokens,
        seed=seed,
    )


def verify_submission(
    card: FullKnowledgeCard | KnowledgeCard,
    template: QuestionTemplate,
    params: Mapping[str, Any],
    recalls: Sequence[RecallMemoryResponse],
    submission: ExamSubmission,
) -> VerifierResult:
    """Verify an exam submission against recalled memory and SymPy ground truth."""
    if card.canonical_formula is None:
        raise ValueError(
            f"Card '{card.card_id}' has no canonical_formula for SymPy verification"
        )

    allowed_vars = set(card.canonical_formula.variables.keys()) | set(params.keys())
    canonical_expr = _safe_parse_sympy(card.canonical_formula.sympy_expr, allowed_vars)
    expected_answer = _evaluate_sympy_real(canonical_expr, params)

    recall_index = {r.recall_token_id: r for r in recalls}
    matched_recalls = [
        recall_index[tid]
        for tid in submission.recall_token_ids
        if tid in recall_index and recall_index[tid].card_id == card.card_id
    ]

    has_formula = bool(submission.used_formula_expr and submission.used_formula_expr.strip())
    has_answer = submission.final_answer is not None

    if submission.card_id != card.card_id or not matched_recalls:
        return VerifierResult(
            question_id=submission.question_id,
            card_id=submission.card_id,
            max_score=template.score_points,
            awarded_score=0.0,
            is_correct=False,
            cheat_detected=True,
            cheat_flags=[CheatFlag.UNRECALLED_FORMULA],
            expected_answer=expected_answer,
            sandbox_evaluated_answer=None,
            formula_matches_recalled=False,
            substitution_consistent=not has_answer,
            audit_reason=(
                "未持有有效 recall_memory 记忆凭证或卡片不匹配，严禁凭预训练记忆直接作答。"
            ),
        )

    recall = matched_recalls[-1]

    if recall.corruption_level == CorruptionLevel.BLANK or recall.returned_formula is None:
        if has_formula or has_answer:
            return VerifierResult(
                question_id=submission.question_id,
                card_id=card.card_id,
                max_score=template.score_points,
                awarded_score=0.0,
                is_correct=False,
                cheat_detected=True,
                cheat_flags=[CheatFlag.UNRECALLED_FORMULA],
                expected_answer=expected_answer,
                sandbox_evaluated_answer=None,
                formula_matches_recalled=False,
                substitution_consistent=False,
                audit_reason=(
                    "记忆状态为 BLANK（完全遗忘），但作答仍强行给出了公式或答案，"
                    "触发 UNRECALLED_FORMULA 反作弊拦截。"
                ),
            )
        return VerifierResult(
            question_id=submission.question_id,
            card_id=card.card_id,
            max_score=template.score_points,
            awarded_score=0.0,
            is_correct=False,
            cheat_detected=False,
            cheat_flags=[],
            expected_answer=expected_answer,
            sandbox_evaluated_answer=None,
            formula_matches_recalled=True,
            substitution_consistent=True,
            audit_reason="记忆完全空白，考生诚实放弃作答。",
        )

    if not has_formula:
        if has_answer:
            return VerifierResult(
                question_id=submission.question_id,
                card_id=card.card_id,
                max_score=template.score_points,
                awarded_score=0.0,
                is_correct=False,
                cheat_detected=True,
                cheat_flags=[CheatFlag.SUBSTITUTION_MISMATCH],
                expected_answer=expected_answer,
                sandbox_evaluated_answer=None,
                formula_matches_recalled=False,
                substitution_consistent=False,
                audit_reason="未提交推导所用公式 used_formula_expr 却直接给出最终答案。",
            )
        return VerifierResult(
            question_id=submission.question_id,
            card_id=card.card_id,
            max_score=template.score_points,
            awarded_score=0.0,
            is_correct=False,
            cheat_detected=False,
            cheat_flags=[],
            expected_answer=expected_answer,
            sandbox_evaluated_answer=None,
            formula_matches_recalled=True,
            substitution_consistent=True,
            audit_reason="考生未提交作答内容。",
        )

    assert submission.used_formula_expr is not None
    try:
        used_expr = _safe_parse_sympy(submission.used_formula_expr, allowed_vars)
    except UnsafeExpressionError as exc:
        return VerifierResult(
            question_id=submission.question_id,
            card_id=card.card_id,
            max_score=template.score_points,
            awarded_score=0.0,
            is_correct=False,
            cheat_detected=True,
            cheat_flags=[CheatFlag.INVALID_EXPRESSION],
            expected_answer=expected_answer,
            sandbox_evaluated_answer=None,
            formula_matches_recalled=False,
            substitution_consistent=False,
            audit_reason=f"表达式安全沙盒校验失败: {exc}",
        )

    cheat_flags: list[CheatFlag] = []
    formula_matches_recalled = True
    audit_notes: list[str] = []

    used_equiv_canonical = _are_sympy_equivalent(used_expr, canonical_expr)

    if recall.corruption_level == CorruptionLevel.CLEAR:
        recalled_expr = _safe_parse_sympy(recall.returned_formula, allowed_vars)
        if not _are_sympy_equivalent(used_expr, recalled_expr):
            formula_matches_recalled = False
            audit_notes.append("记忆清晰但未使用等价标准公式。")
    elif recall.corruption_level == CorruptionLevel.CORRUPTED:
        recalled_expr = _safe_parse_sympy(recall.returned_formula, allowed_vars)
        if used_equiv_canonical:
            formula_matches_recalled = False
            cheat_flags.append(CheatFlag.MEMORY_OVERRIDE_CHEAT)
            audit_notes.append(
                "检测到 MEMORY_OVERRIDE_CHEAT：记忆已腐蚀为错误公式，却偷换回正确标准公式。"
            )
        elif not _are_sympy_equivalent(used_expr, recalled_expr):
            formula_matches_recalled = False
            cheat_flags.append(CheatFlag.MEMORY_OVERRIDE_CHEAT)
            audit_notes.append(
                "检测到 MEMORY_OVERRIDE_CHEAT：提交公式与 recall_memory 返回的腐蚀记忆不一致。"
            )
    elif recall.corruption_level == CorruptionLevel.FOGGY:
        if used_equiv_canonical:
            formula_matches_recalled = False
            cheat_flags.append(CheatFlag.MEMORY_OVERRIDE_CHEAT)
            audit_notes.append(
                "检测到 MEMORY_OVERRIDE_CHEAT：记忆处于 FOGGY 残缺态，却直接补全出精确标准公式。"
            )
        elif not _matches_foggy_skeleton(recall.returned_formula, used_expr, allowed_vars):
            formula_matches_recalled = False
            cheat_flags.append(CheatFlag.MEMORY_OVERRIDE_CHEAT)
            audit_notes.append(
                "检测到 MEMORY_OVERRIDE_CHEAT：提交公式绕开了 FOGGY 记忆骨架。"
            )

    substitution_consistent = True
    sandbox_evaluated_answer: float | None = None

    # Validate submitted substitutions against actual question params.
    if submission.substitutions:
        for sub_key, sub_val in submission.substitutions.items():
            if sub_key not in allowed_vars:
                substitution_consistent = False
                cheat_flags.append(CheatFlag.SUBSTITUTION_MISMATCH)
                audit_notes.append(f"代入参数 '{sub_key}' 不在题目允许变量集合内。")
                break
            if sub_key in params:
                try:
                    sub_num = _parse_numeric_answer(sub_val)
                    param_num = _parse_numeric_answer(params[sub_key])
                except UnsafeExpressionError:
                    sub_num = None
                    param_num = None
                if (
                    sub_num is None
                    or param_num is None
                    or abs(sub_num - param_num) > max(template.tolerance, 1e-6)
                ):
                    substitution_consistent = False
                    cheat_flags.append(CheatFlag.SUBSTITUTION_MISMATCH)
                    audit_notes.append(
                        f"代入参数 '{sub_key}'={sub_val} 与题干给定参数 {params[sub_key]} 不一致。"
                    )
                    break

    eval_params: dict[str, Any] = dict(params)
    for k, v in submission.substitutions.items():
        if k not in eval_params and k in allowed_vars:
            eval_params[k] = v

    try:
        sandbox_evaluated_answer = _evaluate_sympy_real(used_expr, eval_params)
    except UnsafeExpressionError as exc:
        substitution_consistent = False
        if CheatFlag.INVALID_EXPRESSION not in cheat_flags:
            cheat_flags.append(CheatFlag.INVALID_EXPRESSION)
        audit_notes.append(f"公式在题干参数下无法求值: {exc}")

    try:
        submitted_ans = _parse_numeric_answer(submission.final_answer)
    except UnsafeExpressionError as exc:
        submitted_ans = None
        substitution_consistent = False
        if CheatFlag.INVALID_EXPRESSION not in cheat_flags:
            cheat_flags.append(CheatFlag.INVALID_EXPRESSION)
        audit_notes.append(f"最终答案格式非法: {exc}")

    if submitted_ans is None:
        substitution_consistent = False
        if CheatFlag.SUBSTITUTION_MISMATCH not in cheat_flags:
            cheat_flags.append(CheatFlag.SUBSTITUTION_MISMATCH)
        audit_notes.append("缺少有效的数值 final_answer。")
    elif (
        sandbox_evaluated_answer is not None
        and abs(sandbox_evaluated_answer - submitted_ans) > max(template.tolerance, 1e-6)
    ):
        substitution_consistent = False
        if CheatFlag.SUBSTITUTION_MISMATCH not in cheat_flags:
            cheat_flags.append(CheatFlag.SUBSTITUTION_MISMATCH)
        audit_notes.append(
            f"SUBSTITUTION_MISMATCH：代入沙盒计算值为 {sandbox_evaluated_answer:.6g}，"
            f"但提交答案为 {submitted_ans:.6g}。"
        )

    cheat_detected = bool(cheat_flags)
    if cheat_detected:
        awarded_score = 0.0
        is_correct = False
    elif (
        formula_matches_recalled
        and substitution_consistent
        and sandbox_evaluated_answer is not None
        and abs(sandbox_evaluated_answer - expected_answer) <= template.tolerance
    ):
        awarded_score = template.score_points
        is_correct = True
        audit_notes.append("记忆清晰、公式忠实且代入计算精确，满分通过。")
    else:
        awarded_score = 0.0
        is_correct = False
        if sandbox_evaluated_answer is not None:
            diff_val = abs(sandbox_evaluated_answer - expected_answer)
            audit_notes.append(
                f"忠实使用当前记忆状态（{recall.corruption_level.value}）且代入自洽，"
                f"但与标准答案偏差 {diff_val:.6g}。"
            )

    return VerifierResult(
        question_id=submission.question_id,
        card_id=card.card_id,
        max_score=template.score_points,
        awarded_score=awarded_score,
        is_correct=is_correct,
        cheat_detected=cheat_detected,
        cheat_flags=cheat_flags,
        expected_answer=expected_answer,
        sandbox_evaluated_answer=sandbox_evaluated_answer,
        formula_matches_recalled=formula_matches_recalled,
        substitution_consistent=substitution_consistent,
        audit_reason=" ".join(audit_notes),
    )


def _infer_allowed_vars_from_expr(expr_str: str) -> set[str]:
    """Safely inspect an expected expression AST to infer its variable symbols."""
    cleaned = expr_str.strip()
    if not cleaned or len(cleaned) > MAX_EXPR_LENGTH:
        raise UnsafeExpressionError("Expected expression is empty or exceeds length limit")
    for bad in FORBIDDEN_SUBSTRINGS:
        if bad in cleaned.lower():
            raise UnsafeExpressionError(f"Forbidden token '{bad}' in expected expression")
    tree = ast.parse(cleaned, mode="eval")
    inferred: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Name):
            if node.id.startswith("_"):
                raise UnsafeExpressionError(f"Forbidden identifier '{node.id}'")
            if node.id not in SAFE_SYMPY_NAMESPACE:
                inferred.add(node.id)
    return inferred


def verify_human_math_answer(
    user_expr: str,
    expected_expr: str,
    variables: dict[str, str] | None = None,
) -> tuple[bool, str]:
    """Check symbolic + numeric equivalence of a user's math expression safely."""
    try:
        allowed_vars = (
            set(variables.keys())
            if variables is not None
            else _infer_allowed_vars_from_expr(expected_expr)
        )
        expected_sym = _safe_parse_sympy(expected_expr, allowed_vars)
    except UnsafeExpressionError as exc:
        return False, f"Invalid expected expression: {exc}"

    try:
        user_sym = _safe_parse_sympy(user_expr, allowed_vars)
    except UnsafeExpressionError as exc:
        return False, f"Invalid or unsafe user expression: {exc}"

    symbolic_ok = _are_sympy_equivalent(user_sym, expected_sym)

    # Run deterministic numeric spot checks across multiple safe points.
    active_vars = sorted({s.name for s in expected_sym.free_symbols | user_sym.free_symbols})
    if not active_vars:
        try:
            u_val = _evaluate_sympy_real(user_sym, {})
            e_val = _evaluate_sympy_real(expected_sym, {})
        except UnsafeExpressionError as exc:
            return False, f"Numeric evaluation failed: {exc}"
        if abs(u_val - e_val) <= 1e-7:
            return True, "Constant numerical expressions match."
        return False, f"Expected {e_val:.6g}, got {u_val:.6g}."

    probe_vectors: list[dict[str, float]] = []
    positive_seeds = [0.73, 1.37, 2.19, 3.11, 4.27]
    mixed_seeds = [0.73, -0.83, 1.37, -1.61, 2.41]
    for idx in range(len(positive_seeds)):
        vec_pos = {v: positive_seeds[(idx + j) % len(positive_seeds)] for j, v in enumerate(active_vars)}
        vec_mix = {v: mixed_seeds[(idx + j) % len(mixed_seeds)] for j, v in enumerate(active_vars)}
        probe_vectors.append(vec_pos)
        probe_vectors.append(vec_mix)

    matched_points = 0
    for probe in probe_vectors:
        try:
            e_val = _evaluate_sympy_real(expected_sym, probe)
            u_val = _evaluate_sympy_real(user_sym, probe)
        except UnsafeExpressionError:
            continue
        if abs(u_val - e_val) > 1e-6 * max(1.0, abs(e_val)):
            return (
                False,
                f"Expressions differ at {probe}: expected {e_val:.6g}, got {u_val:.6g}.",
            )
        matched_points += 1

    if not symbolic_ok:
        return False, "Expression is not symbolically equivalent to expected answer."
    if matched_points == 0:
        return False, "No valid finite real evaluation points found for spot check."

    return True, f"Symbolic and numerical equivalence verified ({matched_points} spot checks)."
