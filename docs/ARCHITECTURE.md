# 系统架构设计（ARCHITECTURE）

本文档定义 **Spire-11408-AI** 的核心子系统架构、数据流、反作弊机理以及五条战线（`WS-1` ~ `WS-5`）之间的接口边界。

---

## 1. 设计目标与核心约束

1. **真实认知约束（Anti-Omniscience）**：现代 LLM 在预训练阶段已经见过大量数学一与 408 公式。若不加限制，AI 考生会直接“满分通关”。本系统通过 **FSRS 记忆腐蚀工具 `recall_memory` + 公式强制代入反作弊 Verifier**，强迫 AI 的考场表现真实受限于其在 40 周内投入的复习时间与遗忘曲线状态。
2. **长期策略张力（Spire Roguelike Loop）**：总时长限定为 **40 周、约 2500 小时**（周均 ~62.5h，受精力/SAN 值浮动影响）。卡池前置依赖 DAG、遗忘衰减与阶段性 Mini-Mock 迫使不同流派 AI 在“开新卡 / 复习旧卡 / 刷真题 / 调整心态 / 押题赌博”之间做不可逆权衡。
3. **数据驱动解耦（Log-First Studio）**：后端仿真引擎（Python）与演播室前端（TypeScript/React）通过单一契约文件 `run_log.json`（见 [DATA_SCHEMA.md](DATA_SCHEMA.md)）彻底解耦。前端可零后端依赖回放单局或多流派同台对战日志。
4. **可复现性（Determinism）**：在固定随机种子 `seed` 下，FSRS 动力学、记忆腐蚀掩码、随机事件与 5000 次蒙特卡洛抽样结果均可严格复现，便于对比不同策略流派与超参数。

---

## 2. 总体架构与数据流

```mermaid
flowchart TB
    subgraph DataLayer["静态数据层 (WS-1 / WS-2 / WS-4)"]
        CARDS["data/cards/*.json<br/>11408 知识卡池 & DAG"]
        SCHOOLS["data/schools/*.json<br/>985 院校历年分数线库"]
        EVENTS["data/events/*.json<br/>备考随机事件卡池"]
    end

    subgraph Engine["Python 仿真与验证引擎 (engine/spire_sim)"]
        subgraph WS2["WS-2: 动力学与胜率"]
            FSRS["FSRS 记忆动力学<br/>S / D / R(t, S)"]
            RESOURCE["2500h 时间与精力/SAN 槽"]
            BAYES["贝叶斯模考校准"]
            MC["5000 次蒙特卡洛<br/>985 胜率引擎"]
        end

        subgraph WS3["WS-3: 考场与验证器"]
            MOCK["Mini-Mock / 初试组卷器"]
            CORRUPT["recall_memory 记忆腐蚀器<br/>Clear/Foggy/Corrupted/Blank"]
            VERIFY["公式强制代入 Verifier<br/>SymPy + 受限代码沙盒"]
        end

        subgraph WS4["WS-4: 策略与跑局器"]
            AGENT["多流派策略 AI<br/>steady / gambler / anxious"]
            LOOP["40 周三幕主循环<br/>Act I -> Act II -> Act III -> Final"]
        end
    end

    CARDS --> LOOP
    CARDS --> MOCK
    SCHOOLS --> MC
    EVENTS --> LOOP

    LOOP <--> AGENT
    LOOP <--> FSRS
    LOOP <--> RESOURCE
    LOOP --> MOCK
    MOCK --> AGENT
    AGENT <--> CORRUPT
    FSRS --> CORRUPT
    AGENT --> VERIFY
    CORRUPT --> VERIFY
    VERIFY --> BAYES
    FSRS --> BAYES
    BAYES --> MC
    MC --> LOOP

    LOOP --> RUNLOG["runs/<run_id>.run_log.json"]

    subgraph Studio["WS-5: 尖塔风格演播室前端 (studio/)"]
        PLAYER["时间轴播放器 & 倍速控制"]
        GRAPH["知识星图 DAG 热力网"]
        HUD["实时 985 胜率 HUD + 内心独白流"]
        DRAWER["模考真卷 & AI 答卷/Verifier 审计抽屉"]
    end

    RUNLOG --> PLAYER
    PLAYER --> GRAPH
    PLAYER --> HUD
    PLAYER --> DRAWER
```

---

## 3. 五大核心子系统详解

### 3.1 WS-1：两层 11408 知识架构（客观大纲地基 + 轻量教材覆盖层）

- **第一层：11408 客观大纲地基（Canonical Knowledge Graph，唯一真相）**
  - 已在 `data/cards/{math1,cs408,eng1,politics}.json` 落地 **78 个核心节点**，四科 `exam_weight` 严格对齐 **500.0 分**（数学一 150 / 408 150 [DS 45 + CO 45 + OS 35 + CN 25] / 英语一 100 / 政治 100），一轮开荒总工时 **1500.0h**，含 **101 条严格无环 DAG 前置边**（含 9 条 408 跨科联动，如 `Cache -> OS 分页`、`DS 最短路 -> CN OSPF`）。
  - **二维掌握度建模**：每个知识点维护 `(depth 概念深度, proficiency 题型熟练度)` 两个正交维度，并叠加 FSRS 记忆清晰度 $R(t, S)$。
  - **四科非对称特性**：数一深 DAG 强依赖；408 四支线并行与跨科联动；英语一低衰减但高分段边际递减；政治强时间窗解锁（时政 W30、肖八 W31、肖四 W35）。
- **第二层：轻量名师/教材体系覆盖层（Curriculum Overlay，M1 接入）**
  - 如“张宇30讲蓝开”“武忠祥讲义红开”“王道408”“肖八肖四”等不复制地基，只作为轻量配置表达：章节推进顺序、`(depth, proficiency, SAN, 耗时)` 转化侧重与换轨切换成本。

### 3.2 WS-2：FSRS 遗忘动力学与 5000 次蒙特卡洛 985 胜率引擎

- **FSRS 状态演化**：每张已解锁节点维护 $(S, D, R, \text{reps}, \text{lapses})$，按周步长推进遗忘曲线：
  $$R(t, S) = \left(1 + \frac{19}{81} \cdot \frac{t}{S}\right)^{-1/2}$$
  同时按节点 `decay_profile`（`concept_slow` / `rote_fast` / `skill_steady`）调整稳定性衰减特征；未满足前置依赖强行开荒时触发学习效率与初始稳定性惩罚。
- **2500h 时间与精力/SAN 动力学**：
  - 40 周基准可用时间预算约 **2500 小时**（相对 1500h 一轮开荒 + 40 周维持复习总需求 ~3000–3400h 构成真实稀缺张力）。
  - **SAN 值（0~100）**与**疲劳度**构成负反馈：连续透支降低吸收率并放大考场发挥方差；主动休息可回复 SAN。
- **贝叶斯模考校准（M1 `#6`）**：利用每次 Mini-Mock 的真实裁判得分与理论预期分残差更新各科隐含偏移与考场方差。
- **5000 次蒙特卡洛 985 胜率引擎**：NumPy 向量化单次 `< 30ms` 完成 5000 次初试抽样，对照 985 目标院校总分线与四科单科线输出实时 `win_rate` 与 P10/P50/P90。

### 3.3 WS-3：考场引擎（分阶段演进：先裁判判定，后升级做题 AI 防作弊）

- **Phase 1（M0–M1 当前方案）：考场裁判判定引擎（Exam Judge）**
  - 暂不做直接自由答题的 LLM，避免早期陷入对抗预训练作弊的深水区；由确定性/可复现的 **考场裁判引擎** 根据当前节点 `(R, depth, proficiency)`、`common_traps`、`SAN` 及流派止损策略，通过**多检查点门控（审题关键词 → 记忆提取 → 计算执行）**判定每道题的耗时、得分、是否踩坑与失分归因。
  - 输出标准化考场事件流 **`ExamTrace`**（含时间戳、注视目标、黑笔圈画/漏看词、草稿行、答题卡落笔、红笔批注与胜率震荡），供前端演播室直接回放。
- **Phase 2（后续进阶升级）：真实做题 AI + `recall_memory` 记忆腐蚀 + SymPy 反作弊 Verifier**
  - 在 `ExamTrace` 契约不变的前提下，可无痛热插拔接入受控 `recall_memory` 腐蚀与 SymPy 强制代入 Verifier，防止 LLM 凭预训练先验裸算偷跑。

### 3.4 WS-4：跳脱策略 AI 与 40 周三幕跑局器

- **三大预设策略流派（Archetypes）**：稳健派（`steady`）、赌狗派（`gambler`）、焦虑派（`anxious`），后续叠加蓝开/红开课程覆盖层。
- **40 周三幕终幕节奏**：Act I 基础夯实（W1–W16）/ Act II 强化冲刺（W17–W30）/ Act III 模考押题（W31–W40）/ Final 11408 初试 Boss 战。

### 3.5 WS-5：第一人称实拍考桌 × 尖塔实况 HUD 演播室

- **视觉定位（已定调，见 `studio/assets/exam_desk_baseplate.jpg`）**：
  - **Web 2.5D 实拍俯视桌面**：75° 第一人称微透视深胡桃木课桌，**居中 ~70% 屏幕严格按真实考研物理分工铺设「左试题册 + 右官方答题卡」**，左桌露出横线草稿纸/橡皮/铅笔，右桌摆放实体秒表/中性笔。
  - **零怪物、零卡通人物、去网页化**：用 `matrix3d` 透视映射 + `mix-blend-mode: multiply` 将清晰宋体试卷、黑笔圈画、蓝黑手写笔迹与红笔批注自然融进真实纸纹；通过克制的**视线聚焦点与眼动轨迹**表现 AI 注意力。
  - **边缘极细尖塔直播 HUD（Overlay）**：顶部细长状态栏（SAN、剩余工时、当前周次、计时器）+ 顶栏正中黑金 **`AI 预测胜率`** 浮窗 + 左上角可折叠紧凑 **`知识卡组`** 小窗；平时备考周在同张书桌上弹出居中尖塔抉择框。
  - **首版精简范围**：暂不做遗物（Relics）与药水（Potions）系统，先聚焦核心循环、实拍考场与胜率/知识卡组实况。

---

## 4. 战线接口契约边界

| 生产者 | 消费者 | 契约载体 | 冻结里程碑 |
| :--- | :--- | :--- | :--- |
| WS-1 | WS-2, WS-3, WS-4, WS-5 | `KnowledgeCard` (`data/cards/*.json`) | M0 `#1` 初版 / M1 `#4` 稳定 |
| WS-2 | WS-3, WS-4 | `CardMemoryState`, `MonteCarloSnapshot`, `SchoolCutoff` | M0 `#2` 验证 / M1 `#6` 稳定 |
| WS-3 | WS-2, WS-4, WS-5 | `RecallMemoryResponse`, `ExamSubmission`, `VerifierResult` | M0 `#3` 验证 / M1 `#5` 稳定 |
| WS-4 | WS-5 | `RunLog` (`runs/*.run_log.json`) | M0 `#1` 初版 / M1 `#7` 稳定 |

---

## 5. 安全与沙盒约束

- **受限代码沙盒**：Verifier 执行表达式求值或代码题验证时，仅允许 SymPy 安全解析器（禁用 `eval` 任意导入/文件/网络操作）或独立受限子进程（CPU 时间上限、内存上限、无网络权限）。
- **无密钥硬编码**：若策略 AI 调用外部 LLM API，一律通过环境变量注入，严禁写入仓库或 `run_log.json`。
