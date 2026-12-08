"""WS-3 (Math I Specialist): Staged Math-I Mini-Mock builder, Blue/Red route exam modifiers,
and authentic printed Math-I question stem library (zero-token, deterministic).
"""

from __future__ import annotations

import random
from collections.abc import Mapping
from typing import Final

from spire_sim.exam.judge import (
    ExamBehaviorProfile,
    ExamJudge,
    NodeMasteryInput,
    _clamp,
    _extract_keywords_from_node,
    get_behavior_profile,
)
from spire_sim.exam.models import (
    ExamPaper,
    ExamQuestionSlot,
    ExamTrace,
    QuestionType,
)
from spire_sim.knowledge import KnowledgeBase
from spire_sim.schemas import Archetype, Subject

# Authentic Math-I stem library mapped to all 26 canonical math1.json nodes
# (Used directly by the photorealistic top-down exam desk left booklet with 0 LLM tokens)
MATH1_STEM_LIBRARY: Final[dict[str, dict[str, str]]] = {
    "math1.calculus.limit_equiv": {
        "mcq": "设 x → 0 时，tan x - sin x 与 a·x^k 为等价无穷小，则常数 (a, k) 为（  ）。",
        "fill": "求极限 lim_{x→0} [ln(1 + x) - x + x²/2] / (x - sin x) = ________。",
        "big": "已知函数 f(x) 在 x=0 邻域三阶可导，利用泰勒展开确定参数 a, b 使极限为有限非零值，并求该极限。",
    },
    "math1.calculus.sequence_limit_continuity": {
        "mcq": "设数列 {x_n} 满足 x_1 > 0 且 x_{n+1} = (x_n + 2/x_n)/2，则关于其收敛性与间断点类型的判断正确的是（  ）。",
        "fill": "函数 f(x) = (e^{1/(x-1)} - 1) / (e^{1/(x-1)} + 1) 在 x=1 处的间断点类型为 ________。",
        "big": "证明递推数列 x_{n+1} = √(2 + x_n) 单调有界，并求 lim_{n→∞} x_n。",
    },
    "math1.calculus.diff_concept_calc": {
        "mcq": "设 f(x) 在 x=0 处连续，且 lim_{h→0} [f(h) - f(-h)] / (2h) 存在，则下列结论必成立的是（  ）。",
        "fill": "由方程 y = 1 + x·e^y 确定的隐函数 y(x) 在 x=0 处的二阶导数 y''(0) = ________。",
        "big": "给定参数方程 x = t - sin t, y = 1 - cos t，求 dy/dx 与 d²y/dx² 在 t = π/2 处的值。",
    },
    "math1.calculus.mean_value_theorems": {
        "mcq": "设 f(x) 在 [0,1] 上连续、(0,1) 内二阶可导且 f(0)=f(1)=0，则关于存在 ξ∈(0,1) 使 f''(ξ) 满足不等式的判断正确的是（  ）。",
        "fill": "若 f(x) 在 [a, b] 连续、(a, b) 可导，满足拉格朗日中值定理的辅助函数构造核心为 ________。",
        "big": "设 f(x) 在 [0, 1] 上二阶可导，f(0)=f(1)=0 且 min_{x∈[0,1]} f(x) = -1。证明：存在 ξ∈(0, 1) 使得 f''(ξ) ≥ 8。",
    },
    "math1.calculus.diff_geometry_extrema": {
        "mcq": "曲线 y = x·arctan(x) + e^{-x} 的水平渐近线与斜渐近线条数之和为（  ）。",
        "fill": "曲线 y = ln(sec x) 在点 (0, 0) 处的曲率半径 R = ________。",
        "big": "讨论函数 f(x) = x²·e^{-x} 的单调区间、极值、凹凸性与拐点，并求其全部渐近线。",
    },
    "math1.calculus.indefinite_integral": {
        "mcq": "求不定积分 ∫ dx / [x·√(x² - 1)] (x > 1) 的正确结果是（  ）。",
        "fill": "计算不定积分 ∫ x·arctan(x) dx = ________。",
        "big": "利用有理函数部分分式拆分与第二类换元法计算不定积分 ∫ (2x + 3) / (x³ + x) dx。",
    },
    "math1.calculus.definite_improper_integral": {
        "mcq": "反常积分 ∫_0^{+∞} dx / [x^p · (1 + x)^q] 收敛的充要条件是（  ）。",
        "fill": "利用区间再现与点火公式计算定积分 ∫_0^{π/2} sin^4(x) dx = ________。",
        "big": "设 F(x) = ∫_0^{x²} e^{-t²} dt，求 F'(x) 极值点，并计算平面图形绕 y 轴旋转所得旋转体体积。",
    },
    "math1.calculus.ode_methods": {
        "mcq": "二阶常系数非齐次线性微分方程 y'' - 2y' + y = x·e^x 的特解形式应设为（  ）。",
        "fill": "欧拉方程 x²y'' + xy' - y = 0 经变换 x = e^t 化为常系数方程后的通解为 ________。",
        "big": "求解初值问题 y'' + 2y' + 5y = 4e^{-x}·cos(2x)，y(0)=1, y'(0)=0。",
    },
    "math1.calculus.vector_analytic_geometry": {
        "mcq": "直线 L 与平面 Π: 2x - y + 2z = 5 的夹角正弦值 sin θ 等于（  ）。",
        "fill": "点 P(1, 2, -1) 到直线 (x-1)/2 = y/(-1) = (z+1)/2 的距离 d = ________。",
        "big": "求过点 (1,0,-1) 且同时垂直于两已知平面的平面方程，并求空间曲线绕 z 轴旋转的曲面方程。",
    },
    "math1.calculus.multivar_diff_extrema": {
        "mcq": "二元函数 f(x, y) 在点 (0, 0) 处偏导数存在但不可微的典型反例是（  ）。",
        "fill": "函数 u = x² + 2y² + 3z² 在点 (1, 1, 1) 处沿方向 (1, -2, 2) 的方向导数为 ________。",
        "big": "求函数 f(x, y) = x² + 2y² - x²y² 在闭区域 D = {(x,y) | x² + y² ≤ 4} 上的最大值与最小值。",
    },
    "math1.calculus.double_triple_integral": {
        "mcq": "交换二次积分 ∫_0^1 dy ∫_y^{√y} f(x, y) dx 的积分次序，结果正确的是（  ）。",
        "fill": "计算二重积分 ∬_{x²+y²≤2x} √(x² + y²) dxdy = ________。",
        "big": "利用柱面坐标或球面坐标计算三重积分 ∭_Ω (x² + y²) dv，其中 Ω 由 z = √(x²+y²) 与 z = 1 围成。",
    },
    "math1.calculus.line_surface_integral": {
        "mcq": "设 L 为正向封闭曲线 (x-1)² + y² = 2，利用格林公式计算含奇点 (0,0) 的曲线积分时需特别注意（  ）。",
        "fill": "设 Σ 为球面 x² + y² + z² = R² 外侧，计算 ∯_Σ (x dydz + y dzdx + z dxdy) = ________。",
        "big": "计算第二类曲面积分 ∬_Σ (x³ dydz + y³ dzdx + z² dxdy)，其中 Σ 为锥面 z = √(x²+y²) (0≤z≤1) 的下侧（需补面并检查法向量定向）。",
    },
    "math1.calculus.numerical_series": {
        "mcq": "下列常数项级数中条件收敛的是（  ）。",
        "fill": "级数 ∑_{n=1}^{∞} (-1)^n / n^p 绝对收敛的 p 取值范围是 ________。",
        "big": "判别级数 ∑_{n=1}^{∞} [ln(1 + 1/n) - a/n] 的敛散性（讨论参数 a 的全部取值）。",
    },
    "math1.calculus.power_fourier_series": {
        "mcq": "幂级数 ∑_{n=1}^{∞} (x - 1)^n / (n·2^n) 的收敛域为（  ）。",
        "fill": "将函数 f(x) = 1 / (2 + x - x²) 展开为 x 的幂级数，其收敛半径 R = ________。",
        "big": "求幂级数 ∑_{n=1}^{∞} n(n+1)·x^n 的收敛域与和函数 S(x)，并由此求数项级数 ∑ n(n+1)/2^n 的和。",
    },
    "math1.linear_algebra.determinants": {
        "mcq": "设 4 阶矩阵 A 的特征值为 1, -1, 2, 3，则 |A* - 2A| 等于（  ）。",
        "fill": "计算 n 阶爪形/三对角行列式 D_4 的值为 ________。",
        "big": "利用范德蒙德行列式与拉普拉斯展开计算含参数 a 的 4 阶行列式，并求其为零的全部条件。",
    },
    "math1.linear_algebra.matrix_rank": {
        "mcq": "设 A 为 m×n 矩阵，B 为 n×m 矩阵且 m > n，则关于 r(AB) 与 |AB| 必成立的是（  ）。",
        "fill": "设 3 阶方阵 A 满足 A² - 3A + 2E = O，且 |A| ≠ 0，则 (A + E)^{-1} = ________。",
        "big": "已知矩阵方程 AX + B = X，通过初等行变换验证 (A - E) 可逆并求解未知矩阵 X。",
    },
    "math1.linear_algebra.vector_space": {
        "mcq": "向量组 α₁, α₂, α₃ 线性无关，则下列线性组合向量组必定线性无关的是（  ）。",
        "fill": "求向量组 α₁=(1,2,1)^T, α₂=(2,3,a)^T, α₃=(1,a+2,-2)^T 秩为 2 时的参数 a = ________。",
        "big": "求给定 4 维向量组的一个极大线性无关组，并将剩余向量用该极大无关组线性表出。",
    },
    "math1.linear_algebra.linear_systems": {
        "mcq": "非齐次线性方程组 Ax = b 有无穷多解时，关于其通解结构与基础解系维数的叙述正确的是（  ）。",
        "fill": "若齐次方程组 Ax = 0 的基础解系含 2 个向量且 A 为 4×5 矩阵，则 r(A) = ________。",
        "big": "讨论参数 a, b 取何值时线性方程组无解、有唯一解、有无穷多解，并在有无穷多解时求通解。",
    },
    "math1.linear_algebra.eigen_diagonalization": {
        "mcq": "3 阶实对称矩阵 A 的秩为 2，且满足 A² = 2A，则 A 相似于对角矩阵（  ）。",
        "fill": "已知矩阵 A 与 B = diag(1, 2, a) 相似且 tr(A) = 6，则 |A + E| = ________。",
        "big": "设 3 阶实对称矩阵 A 含未知参数 a，已知特征值 λ₁=6，求参数 a 及正交矩阵 Q 使 Q^T A Q = Λ。",
    },
    "math1.linear_algebra.quadratic_forms": {
        "mcq": "二次型 f(x₁,x₂,x₃) = x₁² + 2x₂² + 5x₃² + 2tx₁x₂ + 2x₁x₃ 正定的充要条件是（  ）。",
        "fill": "二次型 f(x₁,x₂,x₃) = 2x₁x₂ + 2x₁x₃ - 2x₂x₃ 的正惯性指数 p = ________。",
        "big": "用正交变换将二次型 f(x₁,x₂,x₃) 化为标准形，并写出所用正交变换与规范形。",
    },
    "math1.probability.events_bayes": {
        "mcq": "某系统由甲、乙、丙三条产线供货，次品率分别为 1%、2%、3%，已知抽中次品则其来自丙线的后验概率为（  ）。",
        "fill": "设 P(A)=0.5, P(B)=0.4, P(A∪B)=0.7，则条件概率 P(A|B̄) = ________。",
        "big": "利用全概率公式与贝叶斯公式计算多阶段检测场景下的后验故障概率。",
    },
    "math1.probability.rv_1d_dist": {
        "mcq": "设 X ~ N(μ, σ²)，随着 σ 增大，概率 P(|X - μ| < σ) 的变化趋势是（  ）。",
        "fill": "设随机变量 X 服从参数 λ=2 的指数分布，则 Y = 1 - e^{-2X} 的概率密度为 ________。",
        "big": "已知连续型随机变量 X 的概率密度 f(x)，求随机变量函数 Y = X² 的分布函数与概率密度。",
    },
    "math1.probability.rv_2d_dist": {
        "mcq": "设 (X, Y) 在区域 D={(x,y)|0≤x≤1, 0≤y≤x} 上服从均匀分布，则关于 X 与 Y 独立性的判断正确的是（  ）。",
        "fill": "设 X, Y 独立且均服从 N(0, 1)，则 Z = max(X, Y) 的分布函数在 z=0 处的值为 ________。",
        "big": "已知二维随机变量 (X, Y) 的联合概率密度 f(x, y)，求边缘密度 f_X(x)、条件密度 f_{Y|X}(y|x) 及 Z = X + Y 的分布。",
    },
    "math1.probability.numerical_characteristics": {
        "mcq": "设随机变量 X, Y 满足 D(X)=4, D(Y)=9, ρ_{XY}=-0.5，则 D(2X - Y + 3) 等于（  ）。",
        "fill": "设 X ~ B(10, 0.3)，则 E(X²) = ________。",
        "big": "计算二维随机变量的数学期望、方差、协方差 Cov(X, Y) 与相关系数 ρ_{XY}，并判断 X, Y 是否不相关与独立。",
    },
    "math1.probability.sampling_distributions": {
        "mcq": "设 X₁,…,X_n 为来自正态总体 N(μ, σ²) 的简单随机样本，则统计量 (n-1)S²/σ² 服从（  ）。",
        "fill": "设 X ~ t(n)，则 X² 服从自由度为 ________ 的 F 分布。",
        "big": "构造正态总体均值与方差检验所需的 t 统计量与卡方统计量，并求指定置信水平的双侧置信区间。",
    },
    "math1.probability.parameter_est_hypothesis": {
        "mcq": "若 θ̂₁ 与 θ̂₂ 均为参数 θ 的无偏估计且相互独立，方差分别为 2 与 3，则最优线性组合无偏估计的方差为（  ）。",
        "fill": "设总体 X ~ E(λ)，基于样本 x₁,…,x_n 的参数 λ 的最大似然估计量 λ̂ = ________。",
        "big": "设总体 X 的概率密度含未知参数 θ > 0，求 θ 的矩估计量与最大似然估计量，并验证其无偏性。",
    },
}


# Staged Math-I Mini-Mock blueprints (Act I: 100 pts / 90m; Act II: 120 pts / 120m; Act III: 150 pts / 180m)
_ACT1_MCQ_POOL: Final[tuple[str, ...]] = (
    "math1.calculus.limit_equiv",
    "math1.calculus.sequence_limit_continuity",
    "math1.calculus.diff_concept_calc",
    "math1.calculus.diff_geometry_extrema",
    "math1.calculus.indefinite_integral",
    "math1.calculus.definite_improper_integral",
    "math1.calculus.ode_methods",
    "math1.calculus.mean_value_theorems",
)

_ACT1_FILL_POOL: Final[tuple[str, ...]] = (
    "math1.calculus.limit_equiv",
    "math1.calculus.diff_concept_calc",
    "math1.calculus.indefinite_integral",
    "math1.calculus.definite_improper_integral",
    "math1.calculus.diff_geometry_extrema",
    "math1.calculus.ode_methods",
)

_ACT1_BIG_SPECS: Final[tuple[tuple[str, float, float, list[str]], ...]] = (
    (
        "math1.calculus.limit_equiv",
        15.0,
        15.0,
        ["泰勒展开阶数对齐", "加减项禁乱用等价无穷小", "变限积分洛必达求导"],
    ),
    (
        "math1.calculus.mean_value_theorems",
        17.0,
        18.0,
        ["辅助函数构造", "闭区间连续开区间可导前提", "罗尔/泰勒放缩"],
    ),
    (
        "math1.calculus.definite_improper_integral",
        18.0,
        17.0,
        ["变上限积分求导链式法则", "奇偶对称与点火公式", "旋转体体积微元上下限"],
    ),
)

_ACT2_MCQ_POOL: Final[tuple[str, ...]] = (
    "math1.calculus.limit_equiv",
    "math1.calculus.multivar_diff_extrema",
    "math1.calculus.double_triple_integral",
    "math1.calculus.numerical_series",
    "math1.linear_algebra.matrix_rank",
    "math1.linear_algebra.vector_space",
    "math1.linear_algebra.linear_systems",
    "math1.probability.events_bayes",
    "math1.probability.rv_1d_dist",
    "math1.probability.numerical_characteristics",
)

_ACT2_FILL_POOL: Final[tuple[str, ...]] = (
    "math1.calculus.ode_methods",
    "math1.calculus.power_fourier_series",
    "math1.linear_algebra.determinants",
    "math1.probability.rv_2d_dist",
    "math1.calculus.vector_analytic_geometry",
)

_ACT2_BIG_SPECS: Final[tuple[tuple[str, float, float, list[str]], ...]] = (
    (
        "math1.calculus.multivar_diff_extrema",
        15.0,
        16.0,
        ["二阶偏导链式法则", "拉格朗日乘数法驻点", "边界最值比较"],
    ),
    (
        "math1.calculus.double_triple_integral",
        15.0,
        16.0,
        ["极/柱/球坐标雅可比行列式", "积分区域对称性化简", "上下限准确判定"],
    ),
    (
        "math1.linear_algebra.eigen_diagonalization",
        15.0,
        15.0,
        ["特征多项式求解", "重根施密特正交化", "正交矩阵列序与Λ对齐"],
    ),
    (
        "math1.probability.rv_2d_dist",
        15.0,
        15.0,
        ["联合密度归一化常数", "边缘与条件密度积分限", "卷积/分布函数法求Z=X+Y"],
    ),
)

_ACT3_MCQ_CANDIDATES: Final[dict[str, tuple[str, ...]]] = {
    "calculus": (
        "math1.calculus.limit_equiv",
        "math1.calculus.sequence_limit_continuity",
        "math1.calculus.diff_geometry_extrema",
        "math1.calculus.numerical_series",
        "math1.calculus.definite_improper_integral",
        "math1.calculus.power_fourier_series",
    ),
    "linear_algebra": (
        "math1.linear_algebra.matrix_rank",
        "math1.linear_algebra.vector_space",
        "math1.linear_algebra.linear_systems",
        "math1.linear_algebra.quadratic_forms",
    ),
    "probability": (
        "math1.probability.events_bayes",
        "math1.probability.rv_1d_dist",
        "math1.probability.sampling_distributions",
        "math1.probability.numerical_characteristics",
    ),
}

_ACT3_FILL_CANDIDATES: Final[dict[str, tuple[str, ...]]] = {
    "calculus": (
        "math1.calculus.diff_concept_calc",
        "math1.calculus.indefinite_integral",
        "math1.calculus.vector_analytic_geometry",
        "math1.calculus.double_triple_integral",
        "math1.calculus.ode_methods",
    ),
    "linear_algebra": (
        "math1.linear_algebra.determinants",
        "math1.linear_algebra.quadratic_forms",
    ),
    "probability": (
        "math1.probability.numerical_characteristics",
        "math1.probability.events_bayes",
    ),
}


def get_math1_stem(node_id: str, q_type: QuestionType) -> str:
    """Return an authentic printed Chinese Math-I stem for a canonical node and question type."""
    entry = MATH1_STEM_LIBRARY.get(node_id)
    if entry and q_type.value in entry:
        return entry[q_type.value]
    return f"考查考点 {node_id} 的标准数学一题型。"


def build_math1_mini_mock(
    kb: KnowledgeBase,
    stage: str,
    week: int | None = None,
    seed: int = 42,
) -> ExamPaper:
    """Build a stage-appropriate Math-I exam paper (Act I 100pts, Act II 120pts, Act III/Final 150pts)."""
    rng = random.Random(seed)
    stage_norm = stage.lower().strip()
    suffix = f"_w{week}" if week is not None else ""
    slots: list[ExamQuestionSlot] = []

    if stage_norm in ("act1", "act1_foundation", "foundation"):
        mcq_ids = rng.sample(list(_ACT1_MCQ_POOL), 6)
        fill_ids = rng.sample(list(_ACT1_FILL_POOL), 4)
        q_num = 1
        for nid in mcq_ids:
            node = kb.get_node(nid)
            slots.append(
                ExamQuestionSlot(
                    num=q_num,
                    max_score=5.0,
                    q_type=QuestionType.MCQ,
                    node_id=nid,
                    ideal_minutes=round(3.5 + 0.14 * node.difficulty_base, 2),
                    keywords=_extract_keywords_from_node(node, limit=3),
                )
            )
            q_num += 1
        for nid in fill_ids:
            node = kb.get_node(nid)
            slots.append(
                ExamQuestionSlot(
                    num=q_num,
                    max_score=5.0,
                    q_type=QuestionType.FILL,
                    node_id=nid,
                    ideal_minutes=round(4.0 + 0.15 * node.difficulty_base, 2),
                    keywords=_extract_keywords_from_node(node, limit=3),
                )
            )
            q_num += 1
        for nid, score, ideal_m, kws in _ACT1_BIG_SPECS:
            kb.get_node(nid)
            slots.append(
                ExamQuestionSlot(
                    num=q_num,
                    max_score=score,
                    q_type=QuestionType.BIG,
                    node_id=nid,
                    ideal_minutes=ideal_m,
                    keywords=list(kws),
                )
            )
            q_num += 1
        return ExamPaper(
            exam_id=f"math1_mini_act1{suffix}",
            subject=Subject.MATH1,
            title=f"数学（一）基础阶段 Mini-Mock（W{week or 8} · 高数一元专场）",
            duration_minutes=90.0,
            questions=slots,
        )

    if stage_norm in ("act2", "act2_reinforcement", "reinforcement"):
        mcq_ids = rng.sample(list(_ACT2_MCQ_POOL), 8)
        fill_ids = rng.sample(list(_ACT2_FILL_POOL), 4)
        q_num = 1
        for nid in mcq_ids:
            node = kb.get_node(nid)
            slots.append(
                ExamQuestionSlot(
                    num=q_num,
                    max_score=5.0,
                    q_type=QuestionType.MCQ,
                    node_id=nid,
                    ideal_minutes=round(3.6 + 0.15 * node.difficulty_base, 2),
                    keywords=_extract_keywords_from_node(node, limit=3),
                )
            )
            q_num += 1
        for nid in fill_ids:
            node = kb.get_node(nid)
            slots.append(
                ExamQuestionSlot(
                    num=q_num,
                    max_score=5.0,
                    q_type=QuestionType.FILL,
                    node_id=nid,
                    ideal_minutes=round(4.0 + 0.16 * node.difficulty_base, 2),
                    keywords=_extract_keywords_from_node(node, limit=3),
                )
            )
            q_num += 1
        for nid, score, ideal_m, kws in _ACT2_BIG_SPECS:
            kb.get_node(nid)
            slots.append(
                ExamQuestionSlot(
                    num=q_num,
                    max_score=score,
                    q_type=QuestionType.BIG,
                    node_id=nid,
                    ideal_minutes=ideal_m,
                    keywords=list(kws),
                )
            )
            q_num += 1
        return ExamPaper(
            exam_id=f"math1_mini_act2{suffix}",
            subject=Subject.MATH1,
            title=f"数学（一）强化阶段 Mini-Mock（W{week or 22} · 全科综合）",
            duration_minutes=120.0,
            questions=slots,
        )

    # Act III / Final full 150-point / 180-min exam with seed-varied MCQ/Fill rotation
    mcq_ids = (
        rng.sample(list(_ACT3_MCQ_CANDIDATES["calculus"]), 4)
        + rng.sample(list(_ACT3_MCQ_CANDIDATES["linear_algebra"]), 3)
        + rng.sample(list(_ACT3_MCQ_CANDIDATES["probability"]), 3)
    )
    fill_ids = (
        rng.sample(list(_ACT3_FILL_CANDIDATES["calculus"]), 4)
        + rng.sample(list(_ACT3_FILL_CANDIDATES["linear_algebra"]), 1)
        + rng.sample(list(_ACT3_FILL_CANDIDATES["probability"]), 1)
    )
    big_specs: list[tuple[str, float, float, list[str]]] = [
        (
            "math1.calculus.ode_methods",
            10.0,
            12.0,
            ["微分方程类型判别", "特解形式与重根次数", "初值条件定常数"],
        ),
        (
            "math1.calculus.multivar_diff_extrema",
            12.0,
            15.0,
            ["二阶偏导链式法则", "拉格朗日乘数法驻点", "边界最值比较"],
        ),
        (
            rng.choice(["math1.calculus.mean_value_theorems", "math1.calculus.power_fourier_series"]),
            12.0,
            18.0,
            ["辅助函数构造/收敛域端点", "放缩与递推关系", "边界连续可导前提"],
        ),
        (
            "math1.calculus.line_surface_integral",
            12.0,
            18.0,
            ["奇点挖洞检查", "高斯/格林补面", "曲面法向量定向"],
        ),
        (
            rng.choice(["math1.linear_algebra.eigen_diagonalization", "math1.linear_algebra.quadratic_forms"]),
            12.0,
            15.0,
            ["特征值求解", "施密特正交化", "正交矩阵列序对齐Λ"],
        ),
        (
            rng.choice(["math1.probability.parameter_est_hypothesis", "math1.probability.rv_2d_dist"]),
            12.0,
            15.0,
            ["似然函数与对数求导/边缘密度", "无偏性检验", "积分限与边界"],
        ),
    ]

    q_num = 1
    for nid in mcq_ids:
        node = kb.get_node(nid)
        slots.append(
            ExamQuestionSlot(
                num=q_num,
                max_score=5.0,
                q_type=QuestionType.MCQ,
                node_id=nid,
                ideal_minutes=round(3.6 + 0.16 * node.difficulty_base, 2),
                keywords=_extract_keywords_from_node(node, limit=3),
            )
        )
        q_num += 1
    for nid in fill_ids:
        node = kb.get_node(nid)
        slots.append(
            ExamQuestionSlot(
                num=q_num,
                max_score=5.0,
                q_type=QuestionType.FILL,
                node_id=nid,
                ideal_minutes=round(4.0 + 0.18 * node.difficulty_base, 2),
                keywords=_extract_keywords_from_node(node, limit=3),
            )
        )
        q_num += 1
    for nid, score, ideal_m, kws in big_specs:
        kb.get_node(nid)
        slots.append(
            ExamQuestionSlot(
                num=q_num,
                max_score=score,
                q_type=QuestionType.BIG,
                node_id=nid,
                ideal_minutes=ideal_m,
                keywords=list(kws),
            )
        )
        q_num += 1

    is_final = stage_norm == "final"
    return ExamPaper(
        exam_id="2026_math1_final" if is_final else f"math1_full_act3{suffix}",
        subject=Subject.MATH1,
        title=(
            "2026 全国硕士研究生招生考试 数学（一）"
            if is_final
            else f"数学（一）冲刺全真模考（W{week or 34}）"
        ),
        duration_minutes=180.0,
        questions=slots,
    )


def apply_math1_route_modifier(
    base_profile: ExamBehaviorProfile,
    route_id: str | None,
) -> ExamBehaviorProfile:
    """Apply Blue (Zhang Yu) vs Red (Wu Zhongxiang) exam-room temperament modifiers."""
    if not route_id:
        return base_profile
    rid = route_id.lower()
    if "blue" in rid or "zhangyu" in rid:
        # Blue route: higher upside on hard conceptual problems, slightly slower routine pace & bolder risk appetite
        return base_profile.model_copy(
            update={
                "display_name": f"{base_profile.display_name} · 蓝开张宇",
                "speed_multiplier": _clamp(base_profile.speed_multiplier * 0.97, 0.5, 2.0),
                "risk_appetite": _clamp(base_profile.risk_appetite + 0.12, 0.0, 1.0),
            }
        )
    if "red" in rid or "wuzhongxiang" in rid:
        # Red route: faster & steadier on objective MCQs/Fills, calmer SAN under exam pressure
        return base_profile.model_copy(
            update={
                "display_name": f"{base_profile.display_name} · 红开武忠祥",
                "speed_multiplier": _clamp(base_profile.speed_multiplier * 1.06, 0.5, 2.0),
                "san_sensitivity": _clamp(base_profile.san_sensitivity * 0.88, 0.2, 2.5),
                "skip_willingness": _clamp(base_profile.skip_willingness + 0.06, 0.0, 1.0),
            }
        )
    return base_profile


def judge_math1_exam(
    paper: ExamPaper,
    kb: KnowledgeBase,
    mastery_map: Mapping[str, NodeMasteryInput],
    archetype: str | Archetype | ExamBehaviorProfile,
    route_id: str | None = None,
    initial_san: float = 85.0,
    seed: int = 42,
) -> ExamTrace:
    """Run ExamJudge on a Math-I exam with route-specific effective mastery & temperament modifiers."""
    base_profile = get_behavior_profile(archetype)
    effective_profile = apply_math1_route_modifier(base_profile, route_id)

    # Apply subtle route-specific exam trait boosts onto a shallow copy of mastery_map
    adjusted_map: dict[str, NodeMasteryInput] = {}
    rid = (route_id or "").lower()
    is_blue = "blue" in rid or "zhangyu" in rid
    is_red = "red" in rid or "wuzhongxiang" in rid

    for nid, m in mastery_map.items():
        if not m.unlocked:
            adjusted_map[nid] = m
            continue
        node = kb.get_node(nid) if nid in {n.node_id for n in kb.nodes} else None
        if node and node.subject == Subject.MATH1:
            if is_blue:
                # Blue (Zhang Yu): counterexample intuition & hard-problem depth boost
                d_boost = 0.07 if node.dimension_weights.depth >= 0.55 else 0.03
                adjusted_map[nid] = m.model_copy(
                    update={"depth": _clamp(m.depth + d_boost, 0.0, 1.0)}
                )
            elif is_red:
                # Red (Wu Zhongxiang): 17-lessons templates & MCQ special-value proficiency boost
                adjusted_map[nid] = m.model_copy(
                    update={"proficiency": _clamp(m.proficiency + 0.06, 0.0, 1.0)}
                )
            else:
                adjusted_map[nid] = m
        else:
            adjusted_map[nid] = m

    return ExamJudge().run_exam(
        paper=paper,
        kb=kb,
        mastery_map=adjusted_map,
        profile=effective_profile,
        initial_san=initial_san,
        seed=seed,
    )
