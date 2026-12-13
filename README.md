# Spire-11408-AI

> **《杀戮尖塔》式 11408 考研 AI 实况模拟沙盒**
>
> 当 LLM 戴上 FSRS 遗忘镣铐与反作弊验证器，在 40 周、2500 小时的资源约束下冲击 985 计算机（11408）初试——稳健派、赌狗派、焦虑派谁能登顶？

---

## 项目定位

**Spire-11408-AI** 将中国计算机考研最硬核的 **11408 组合（政治 101 + 英语一 201 + 数学一 301 + 计算机 408）** 转化为一场高可观测、可复现、反作弊的 Roguelike 策略推演与实况演播系统：

- **不是“AI 刷题基准”，而是“认知动力学 + 长期规划 + 考场抗压”沙盒**：模型不能依靠预训练先验直接裸算得分，而是必须像真实考生一样在 40 周（~2500 小时）内平衡学习新卡、对抗遗忘、管理精力/SAN 值，并在模考与终极初试中接受记忆腐蚀的考验。
- **硬核工程与演出感并重**：底层是 FSRS 记忆动力学、SymPy/代码沙盒反作弊验证器与 5000 次蒙特卡洛 985 胜率引擎；上层是《杀戮尖塔》风格的暗金演播室前端，实时播放知识星图热力演化、胜率曲线跳动、AI 内心独白与真卷答卷审计。

---

## 核心架构

```mermaid
flowchart LR
    WS1["WS-1 知识卡池<br/>11408 结构化卡片 & DAG"] --> WS4["WS-4 策略与跑局器<br/>稳健 / 赌狗 / 焦虑 AI<br/>40 周三幕主循环"]
    WS2["WS-2 动力学与胜率<br/>FSRS 遗忘 + 贝叶斯校准<br/>5000次蒙特卡洛 985 胜率"] <--> WS4
    WS1 --> WS3["WS-3 考场与验证器<br/>recall_memory 记忆腐蚀<br/>SymPy/沙盒公式强制代入 Verifier"]
    WS2 --> WS3
    WS3 <--> WS4
    WS4 --> LOG["run_log.json<br/>40 周三幕终幕完整实况"]
    LOG --> WS5["WS-5 尖塔风格演播室前端<br/>播放器 / 星图热力网 / HUD / 答卷抽屉"]
```

### 七大核心组件

1. **跳脱策略 AI（Multi-Archetype Agents）**：内置稳健派（`steady`）、赌狗派（`gambler`）、焦虑派（`anxious`）等多流派人格，各自拥有差异化的时间分配效用函数、押题/止损倾向与内心独白风格。
2. **真实 11408 结构化知识卡池**：覆盖数学一（高数/线代/概率）与 408（数据结构/计组/操作系统/计网）及英一/政治关键考点，包含前置依赖 DAG、标准公式 AST、高频易错点与真题变式模板。
3. **FSRS 驱动的 `recall_memory` 记忆腐蚀工具**：依据每张知识卡的 Stability ($S$)、Difficulty ($D$) 与当前周距上次复习间隔计算的 Retrievability ($R$)，在考场调取记忆时对公式符号、边界条件与推导步骤施加分级腐蚀。
4. **公式强制代入反作弊 Verifier**：接入 SymPy 与受限 Python 沙盒，强制要求 AI 的推导步骤必须绑定并代入 `recall_memory` 返回的记忆片段（即便已腐蚀），阻断 LLM 凭预训练记忆“裸算偷跑”。
5. **5000 次蒙特卡洛 985 胜率引擎**：结合知识卡掌握度分布、模考贝叶斯后验校准与 985 目标院校历年总分/单科复试线库，每周实时估算 985 上岸胜率及各科分位数区间。
6. **40 周三幕终幕 `run_log.json`**：将 Act I（基础夯实 W1–W16）、Act II（强化冲刺 W17–W30）、Act III（模考押题 W31–W40）及 Final（11408 初试 Boss 战）完整序列化为可回放日志。
7. **尖塔风格前端演播室**：基于 `run_log.json` 驱动的时间轴播放器、知识星图热力网、实时胜率 HUD、内心独白流与模考真卷/AI 答卷检视抽屉。

---

## 战线分工（Workstreams）

| 战线 | 名称 | 核心职责 | 代码目录 |
| :--- | :--- | :--- | :--- |
| **WS-1** | 知识卡池 | 11408 考点卡片 schema 落地、前置依赖 DAG、真题变式与半自动扩充 | `data/cards/`, `engine/spire_sim/knowledge/` |
| **WS-2** | 动力学与胜率 | FSRS 遗忘曲线、2500h 精力动力学、贝叶斯校准、985 分数线库、5000 次蒙特卡洛 | `data/schools/`, `engine/spire_sim/dynamics/` |
| **WS-3** | 考场与验证器 | `recall_memory` 记忆腐蚀、Mini-Mock 自动组卷、SymPy/代码沙盒反作弊 Verifier | `engine/spire_sim/exam/` |
| **WS-4** | 策略与跑局器 | 稳健/赌狗/焦虑策略 AI、40 周三幕状态机、随机事件与 `run_log.json` 生成 | `data/events/`, `engine/spire_sim/runner/` |
| **WS-5** | 演播室前端 | 尖塔风格播放器、知识星图热力网、实时胜率 HUD、独白流、答卷检视抽屉与战报导出 | `studio/` |

---

## 里程碑与路线图（M0–M3 全部收官 · v0.3.0）

完整规划与验收标准见 [docs/ROADMAP.md](docs/ROADMAP.md)：

- **M0（已完成）**：`#1` 建仓与文档契约 · `#2` 验证① 40周 FSRS 遗忘 + 2500h + 蒙特卡洛胜率 PoC · `#3` 验证② Exam Judge + ExamTrace 事件流 PoC
- **M1（已完成）**：`#4` 78 节点核心卡池 + 蓝开/红开课程覆盖层 · `#5` Mini-Mock 出卷与数一三轮做题/IRT 采分引擎 · `#6` 贝叶斯校准与 985 分数线库 · `#7` 40 周主循环产出 `run_log.json`
- **M2（已完成）**：`#8` 75° 实拍考桌演播室框架 · `#9` 知识卡组与 78 节点知识星图 DAG · `#10` 实时胜率 HUD 与独白字幕流 · `#11` 考桌真卷演播、IRT 审计抽屉与交互手操
- **M3（已完成）**：`#12` 多流派同台竞速擂台 & 人类 What-If 备考参谋 · `#13` 168 张细粒度全量卡池 + SymPy 反作弊 Verifier & QC 流水线 · `#14` 24 张考研真实随机事件卡 + 高清 PNG/Markdown 战报导出

---

## 仓库目录结构

```text
spire-11408-ai/
├── docs/
│   ├── ARCHITECTURE.md       # 系统架构与五大子系统设计
│   ├── ART_PIPELINE.md       # 《邪恶冥刻》暗黑木刻风美术规范与 P0/P1/P2 资产排期
│   ├── DATA_SCHEMA.md        # 跨战线 JSON / Pydantic 数据契约 (v0.3.0)
│   └── ROADMAP.md            # M0-M3 里程碑、WS-1~WS-5 分工与 #1-#14 验收标准
├── data/
│   ├── cards/                # WS-1: 78 节点 11408 客观大纲地基 DAG
│   ├── cards_full/           # WS-1 (#13): 168 张细粒度知识卡（88 量化公式卡 + 变式模板）
│   ├── curricula/            # WS-1 (#4): 数学一红开/蓝开/武基张强混搭课程覆盖层与题集
│   ├── schools/              # WS-2 (#6): 985 院校 11408 历年复试线库
│   └── events/               # WS-4 (#14): 24 张真实考研随机事件卡池
├── engine/
│   ├── spire_sim/            # Python 仿真与验证引擎 (schema 0.3.0)
│   │   ├── schemas.py        # 对应 DATA_SCHEMA.md 的 Pydantic v2 契约定义
│   │   ├── knowledge/        # WS-1 卡池加载、DAG 校验、168 全量卡池与 card_qc 质检
│   │   ├── dynamics/         # WS-2 FSRS-5 + 贝叶斯校准 + 5000x 蒙特卡洛胜率引擎
│   │   ├── exam/             # WS-3 recall_memory 腐蚀 + SymPy Verifier + 数一三轮 IRT 裁判
│   │   └── runner/           # WS-4 策略 AI + 40 周跑局器 + Arena 对比 + Markdown 战报导出
│   └── tests/                # 97 项核心引擎与验证器单测
├── poc/                      # M0 双核心 PoC 验证脚本 (#2, #3)
├── studio/                   # WS-5 Three.js 3D 建模考桌 × 线性进度地图 × 尖塔前端演播室 (v0.4.0)
│   ├── public/assets/art/    # v1 8 套《邪恶冥刻》风格木板/卷轴/木刻插画 WebP 资产
│   ├── public/data/          # 预置 12 局 0.3.0 实况日志、3 套 Arena 对战包与全量静态库
│   └── playable/             # 零依赖离线单页数一手操考桌生成脚本
└── runs/                     # CLI 产出的 run_log.json 与战报
```

---

## 文档索引

- [系统架构设计（ARCHITECTURE.md）](docs/ARCHITECTURE.md)
- [核心数据契约（DATA_SCHEMA.md）](docs/DATA_SCHEMA.md)
- [美术规范与排期（ART_PIPELINE.md）](docs/ART_PIPELINE.md)
- [里程碑与路线图（ROADMAP.md）](docs/ROADMAP.md)
- [前端演播室说明（studio/README.md）](studio/README.md)

---

## 快速开始（开发环境）

```bash
# 1. Python 引擎 (Python >= 3.12)
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# 运行 168 全量卡池质检与 97 项引擎测试
PYTHONPATH=engine python3 -m spire_sim.knowledge.card_qc
PYTHONPATH=engine pytest -q

# 运行单局或同种子四流派 Arena 对战并导出 Markdown 战报
PYTHONPATH=engine python3 -m spire_sim.runner.cli --school zju_cs_11408 --seed 42 --arena --export-md

# 2. 前端 3D 演播室 (Node.js >= 20)
cd studio
npm install
npm test -- --run
npm run dev -- --open
```
