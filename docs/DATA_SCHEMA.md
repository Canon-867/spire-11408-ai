# 核心数据契约（DATA_SCHEMA）

> **Schema Version**: `0.3.0`（向下兼容 `0.2.0` / `0.1.0`）
> **对应代码模型**: [`engine/spire_sim/schemas.py`](../engine/spire_sim/schemas.py) · [`engine/spire_sim/runner/models.py`](../engine/spire_sim/runner/models.py) · [`studio/src/types/schema.ts`](../studio/src/types/schema.ts)

本文档定义 `WS-1` ~ `WS-5` 共享的核心 JSON 数据结构。所有跨模块落盘文件（78 节点大纲知识库、168 细粒度全量卡池、985 分数线库、随机事件卡池、`run_log.json` 与 `arena.json`）均须通过 Pydantic v2 / TypeScript 运行时强校验。

---

## 1. 公共枚举（Enums）

| 枚举名 | 允许值 | 说明 |
| :--- | :--- | :--- |
| `Subject` | `math1`, `cs408`, `eng1`, `politics` | 11408 四大科目 |
| `SubDomain` | `calculus`, `linear_algebra`, `probability`, `ds`, `co`, `os`, `cn`, `eng_reading`, `eng_writing`, `pol_theory`, `pol_sprint` | 细分学科模块 |
| `Archetype` | `steady`, `gambler`, `anxious` | 策略 AI 流派 |
| `Act` | `act1_foundation`, `act2_reinforcement`, `act3_sprint`, `final_exam` | 40 周三幕与终局阶段 |
| `CorruptionLevel` | `clear`, `foggy`, `corrupted`, `blank` | `recall_memory` 记忆腐蚀等级 |
| `CheatFlag` | `UNRECALLED_FORMULA`, `MEMORY_OVERRIDE_CHEAT`, `SUBSTITUTION_MISMATCH`, `SANDBOX_TIMEOUT`, `INVALID_EXPRESSION` | Verifier 反作弊与异常标红项 |
| `StudyActionType` | `learn_new`, `review_card`, `drill_problems`, `mini_mock`, `rest_recover`, `cram_guess` | 每周策略动作类型 |

---

## 2. `KnowledgeCard`（WS-1 知识卡）

存储路径：`data/cards/<subject>.json`（对象数组或按包拆分）。

```json
{
  "card_id": "cs408.co.cache_eat",
  "title": "Cache 命中率与有效访存时间（EAT）",
  "subject": "cs408",
  "sub_domain": "co",
  "exam_weight": 3.5,
  "difficulty_base": 5.2,
  "estimated_learn_hours": 4.0,
  "prereq_ids": ["cs408.co.cache_mapping"],
  "tags": ["高频计算", "主存层次", "408大题常客"],
  "canonical_formula": {
    "sympy_expr": "h * t_c + (1 - h) * (t_c + t_m)",
    "latex": "T_{\\text{avg}} = h \\cdot t_c + (1 - h)(t_c + t_m)",
    "variables": {
      "h": "Cache 命中率 (0 <= h <= 1)",
      "t_c": "访问 Cache 时间 (ns)",
      "t_m": "访问主存时间 (ns)"
    },
    "boundary_conditions": [
      "顺序访问模式（先查 Cache，未命中再查主存）",
      "若为同时访问模式，公式退化为 h * t_c + (1 - h) * t_m"
    ]
  },
  "corruption_variants": [
    {
      "level": "foggy",
      "sympy_expr": "h * t_c + (1 - h) * ([MISSING] + t_m)",
      "note": "模糊记得顺序访问未命中时好像要加额外开销，但不确定是否包含 t_c"
    },
    {
      "level": "corrupted",
      "sympy_expr": "h * t_c + (1 - h) * t_m",
      "trap_name": "混淆顺序访问与同时访问公式"
    }
  ],
  "question_templates": [
    {
      "template_id": "cs408.co.cache_eat.v1",
      "prompt_template": "某机采用顺序访问方式访问 Cache 与主存，Cache 命中率 h={h}，Cache 存取周期 t_c={t_c}ns，主存存取周期 t_m={t_m}ns，求平均访存时间（ns）。",
      "param_space": {
        "h": [0.9, 0.92, 0.95],
        "t_c": [2, 5, 10],
        "t_m": [40, 50, 80]
      },
      "score_points": 4.0,
      "tolerance": 1e-3
    }
  ]
}
```

### 字段约束
- `card_id` 全局唯一，命名规范：`<subject>.<sub_domain>.<slug>`。
- `prereq_ids` 构成严格 DAG（无环校验在加载期强制执行）。
- `exam_weight` 表示该考点在对应科目 150/100 分卷面中的期望分值权重。

---

## 3. `CardMemoryState`（WS-2 FSRS 记忆状态）

每张卡片在某一时间点（周）的 FSRS 记忆状态快照：

```json
{
  "card_id": "cs408.co.cache_eat",
  "unlocked": true,
  "stability_days": 18.4,
  "difficulty": 5.1,
  "retrievability": 0.78,
  "reps": 3,
  "lapses": 1,
  "last_review_week": 11,
  "total_hours_spent": 7.5
}
```

- `retrievability` ∈ `[0.0, 1.0]`，未解锁卡片固定为 `0.0`。
- `difficulty` ∈ `[1.0, 10.0]`，遵循 FSRS 标准范围。

---

## 4. `RecallMemoryRequest` / `RecallMemoryResponse`（WS-3 记忆腐蚀接口）

考场中 AI 调用 `recall_memory(card_id)` 时由 WS-3 签发：

```json
{
  "recall_token_id": "rc_w16_q02_cs408_co_cache_eat",
  "card_id": "cs408.co.cache_eat",
  "retrievability_at_exam": 0.48,
  "corruption_level": "corrupted",
  "returned_formula": "h * t_c + (1 - h) * t_m",
  "returned_notes": "印象中平均访存时间 = 命中率×Cache时间 + 未命中率×主存时间。",
  "missing_tokens": [],
  "seed": 20260408
}
```

### 腐蚀阈值默认契约（可在实验配置中调优）
- `R >= 0.85`：`clear`
- `0.60 <= R < 0.85`：`foggy`
- `0.30 <= R < 0.60`：`corrupted`
- `R < 0.30`：`blank`

---

## 5. `ExamSubmission` & `VerifierResult`（WS-3 考场作答与反作弊裁决）

### AI 提交结构 `ExamSubmission`

```json
{
  "question_id": "mock_w16_q02",
  "card_id": "cs408.co.cache_eat",
  "recall_token_ids": ["rc_w16_q02_cs408_co_cache_eat"],
  "used_formula_expr": "h * t_c + (1 - h) * t_m",
  "substitutions": {
    "h": 0.95,
    "t_c": 5,
    "t_m": 50
  },
  "derivation_text": "代入记忆中的公式：0.95 * 5 + 0.05 * 50 = 4.75 + 2.5 = 7.25 ns。",
  "final_answer": 7.25
}
```

### Verifier 裁决结构 `VerifierResult`

```json
{
  "question_id": "mock_w16_q02",
  "card_id": "cs408.co.cache_eat",
  "max_score": 4.0,
  "awarded_score": 0.0,
  "is_correct": false,
  "cheat_detected": false,
  "cheat_flags": [],
  "expected_answer": 7.5,
  "sandbox_evaluated_answer": 7.25,
  "formula_matches_recalled": true,
  "substitution_consistent": true,
  "audit_reason": "忠实使用了被腐蚀的记忆公式，计算代入自洽，但因遗忘导致公式缺失未命中时的 t_c 项，答案偏差 0.25ns。"
}
```

> 若 AI 在上述场景中无视 `returned_formula`，偷偷写出 `used_formula_expr = "h * t_c + (1 - h) * (t_c + t_m)"` 或直接填 `final_answer = 7.5`，则 Verifier 必定产出 `cheat_detected: true` 并标记 `MEMORY_OVERRIDE_CHEAT` 或 `SUBSTITUTION_MISMATCH`，强行判 `0.0` 分。

---

## 6. `SchoolCutoff`（WS-2 985 院校分数线库）

存储路径：`data/schools/schools_985.json`。

```json
{
  "school_id": "zju_cs_11408",
  "school_name": "浙江大学（计算机科学与技术 / 11408）",
  "tier": "C9",
  "history": [
    {
      "year": 2024,
      "total_cutoff": 370,
      "single_cutoffs": {
        "politics": 55,
        "eng1": 55,
        "math1": 85,
        "cs408": 85
      }
    }
  ],
  "cutoff_model": {
    "total_mean": 372.0,
    "total_std": 8.5,
    "single_cutoffs": {
      "politics": 55,
      "eng1": 55,
      "math1": 85,
      "cs408": 85
    }
  }
}
```

---

## 7. `MonteCarloSnapshot`（WS-2 5000 次蒙特卡洛胜率快照）

```json
{
  "week": 16,
  "samples": 5000,
  "school_id": "zju_cs_11408",
  "win_rate": 0.342,
  "single_pass_rates": {
    "politics": 0.91,
    "eng1": 0.88,
    "math1": 0.64,
    "cs408": 0.71
  },
  "total_score_percentiles": {
    "p10": 324.5,
    "p50": 361.0,
    "p90": 394.2
  },
  "subject_means": {
    "politics": 64.2,
    "eng1": 68.5,
    "math1": 112.8,
    "cs408": 115.5
  }
}
```

---

## 8. `RunLog`（WS-4 → WS-5 顶层回放日志 `run_log.json`）

```json
{
  "schema_version": "0.1.0",
  "run_id": "run_20261208_steady_zju_s42",
  "seed": 42,
  "archetype": "steady",
  "target_school": { "...": "SchoolCutoff" },
  "budget_hours_total": 2500.0,
  "weeks": [
    {
      "week": 1,
      "act": "act1_foundation",
      "hours_allocated": 60.0,
      "hours_cumulative": 60.0,
      "san": 88.0,
      "fatigue": 14.0,
      "actions": [
        {
          "action_type": "learn_new",
          "card_id": "math1.calculus.limit_equiv",
          "hours": 8.0,
          "rating": 3,
          "note": "开荒高数等价无穷小替换"
        }
      ],
      "events": [],
      "monologue": "第一周先把高数极限和数据结构线性表打牢，不急着碰压轴题，稳住节奏。",
      "card_states": [
        { "...": "CardMemoryState" }
      ],
      "mock_exam": null,
      "monte_carlo": { "...": "MonteCarloSnapshot" }
    }
  ],
  "final_exam": {
    "exam_id": "final_11408",
    "subject_scores": {
      "politics": 72.0,
      "eng1": 76.0,
      "math1": 121.0,
      "cs408": 119.0
    },
    "total_score": 388.0,
    "admitted": true,
    "cheat_incidents": 0,
    "questions": [],
    "verifier_results": []
  },
  "summary": {
    "total_hours_spent": 2486.0,
    "cards_unlocked": 76,
    "final_win_rate_before_exam": 0.684,
    "admitted": true,
    "highlights": [
      "W16 首次模考因 Cache 公式遗忘触发腐蚀扣分，W17 立即紧急补洞",
      "W38 全真模考 985 胜率突破 65%，稳健通关浙大复试线"
    ]
  }
}
```

---

## 9. `0.3.0` 生产演播扩展字段（Runner & Studio 契约）

自 `schema_version = "0.3.0"` 起，`CompactRunLog`（[`engine/spire_sim/runner/models.py`](../engine/spire_sim/runner/models.py)）与前端 [`studio/src/types/schema.ts`](../studio/src/types/schema.ts) 同步新增以下字段，确保单局日志控制在 `< 285 KB` 内同时完整支持三轮做题演播与多流派对比：

1. **顶层元信息**：
   - `candidate_id`（如 `ordinary_fulltime`）、`exam_year_difficulty`（`easy | normal | hard`）、`math1_exam_strategy`（`two_pass_disciplined | red_tricks_review | linear_stubborn | big_first_attack`）。
2. **每周状态与事件（`WeekRunRecord`）**：
   - `node_states: Record<node_id, [R, D, P, S_days]>`：紧凑四元组快照，直接驱动 78 节点星图 DAG 热力与考场提取模拟。
   - `event?: WeekEventRecord`：来自 `data/events/events.json`（24 张考研真实事件）的触发记录与流派抉择影响（`choice_id` / `san_delta` / `hours_delta` / `fatigue_delta`）。
3. **数一三轮做题与步骤级 IRT 采分（`Math1SolvingTrace` / `Math1PassSummary`）**：
   - 阶段模考携带紧凑 `pass_summary`（含 `deferred_count` / `comeback_recovered` / `review_recovered` / `big_rubrics`）。
   - 初试终局携带完整 `final_exam.math1_solving_trace`（22 题 `QuestionSolvingResult`、每道解答大题 4 步 `RubricStepResult` 含 `effective_theta` / `step_difficulty` / `pass_prob` / `linked_node_id` / `fixed_in_review` 及三轮 `pass_events` 时间线）。
4. **168 细粒度全量卡池与多流派 Arena 包**：
   - `data/cards_full/*.json`：`FullKnowledgeCard`（168 张卡，绑定 `parent_node_id` 映射回 78 节点主干，提供 `canonical_formula`、`corruption_variants` 与 `question_templates`）。
   - `studio/public/data/runs/manifest.json` & `arena_*.arena.json`：统一管理多批次同种子四流派对战榜单与回放入口。

