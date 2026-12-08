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

### 3.1 WS-1：真实 11408 结构化知识卡池

- **科目与分值映射**（满分 500 分）：
  - **数学一（`math1`，150 分）**：高等数学（~60%）、线性代数（~20%）、概率论与数理统计（~20%）。
  - **计算机 408（`cs408`，150 分）**：数据结构 DS（45 分）、计算机组成原理 CO（45 分）、操作系统 OS（35 分）、计算机网络 CN（25 分）。
  - **英语一（`eng1`，100 分）**：阅读理解、新题型、翻译、完形与大小作文（以词汇/长难句/题型技能卡建模）。
  - **思想政治（`politics`，100 分）**：马原、毛中特/习思、史纲、思修与时政肖四/肖八突击卡（具备显著的 Act III 后期冲刺 ROI 特征）。
- **前置依赖 DAG**：每张卡片通过 `prereq_ids` 形成有向无环图（例如学习“二重积分换元/极坐标”前需先解锁“一元积分换元”；学习“页式虚拟存储与 TLB 命中率计算”前需解锁“Cache 映射与地址划分”）。未满足前置依赖时强行硬啃将触发 **学习效率惩罚**（如耗时 ×1.5 且初始 Stability 折损）。
- **双轨内容结构**：每张数学一/408 核心卡同时携带：
  1. **结构化公式/算法片段**（含 SymPy 可解析表达式或伪代码核心不变量、符号说明、边界条件）；
  2. **参数化题目模板 / 真题变式**（保证同一考点在 Mini-Mock 与终局初试中可实例化不同数值参数，防止死背答案）。

### 3.2 WS-2：FSRS 遗忘动力学与 5000 次蒙特卡洛 985 胜率引擎

- **FSRS 状态演化**：每张已解锁卡片维护 $(S, D, R, \text{reps}, \text{lapses})$：
  - 可提取性（Retrievability）采用 FSRS 幂律衰减曲线：
    $$R(t, S) = \left(1 + \frac{19}{81} \cdot \frac{t}{S}\right)^{-1/2} \quad \text{（或 FSRS-5 通用形式 } (1 + F \cdot t / S)^C \text{）}$$
    其中 $t$ 为距上次有效学习/复习经过的天数（按周步长 $\Delta t = 7$ 天推进，细粒度可到天）。
  - 每次复习动作依据投入时长、前置依赖完成度与当前 SAN 值映射为 FSRS Rating（Again / Hard / Good / Easy），更新 Stability $S$ 与 Difficulty $D$。
- **2500h 时间与精力/SAN 动力学**：
  - 40 周基准可用时间预算约 **2500 小时**（约 62.5h/周，随作息策略在 45h~78h/周之间波动）。
  - **SAN 值（0~100）**与**疲劳度**构成负反馈：连续透支（如赌狗/焦虑流派熬夜 75h+/周）会降低 SAN 值，触发学习吸收率下降、考场发挥方差放大甚至触发“心态崩溃/感冒停学”负面事件；主动安排休息/复盘可回复 SAN。
- **贝叶斯模考校准（M1 `#6`）**：
  - 平时由卡片 $R_i$ 加权估计出的“理论能力”可能存在乐观偏差（如眼高手低、计算失误）。
  - 每次 Mini-Mock 真实作答并经 Verifier 判分后，系统将模考观测分与理论预期分的残差输入贝叶斯更新器，动态修正各科的隐含能力偏移 $\mu_{\text{bias}}$ 与发挥方差 $\sigma_{\text{exam}}$。
- **5000 次蒙特卡洛 985 胜率引擎**：
  - 使用 NumPy 向量化在单次调用内完成 `N = 5000` 次独立初试仿真（目标延迟 `< 30ms`）。
  - 每次抽样按各科卡片掌握度、出题抽样权重、贝叶斯校准后验偏差及考场状态波动生成四科模拟得分 $(y_{\text{pol}}, y_{\text{eng}}, y_{\text{math}}, y_{\text{408}})$。
  - 对照目标 985 院校库中的**总分复试线分布**与**四科单科线**，统计同时满足“总分过线 ∧ 四科单科均过线”的比例，输出实时 `win_rate` 及 P10 / P50 / P90 预测总分。

### 3.3 WS-3：考场 `recall_memory` 记忆腐蚀与公式强制代入反作弊 Verifier

这是本项目的技术护城河，用于防止 LLM 在模拟考场中“作弊”：

1. **受控考场沙盒协议**：
   - 进入 Mini-Mock 或终局初试时，系统隐藏题干中依赖记忆的标准定理/公式，向考生 AI 暴露唯一知识检索工具：`recall_memory(card_id)`。
2. **基于 FSRS $R$ 的分级记忆腐蚀（Memory Corruption）**：
   - `R >= 0.85` → **`clear`**：返回完整准确公式、符号定义与边界条件。
   - `0.60 <= R < 0.85` → **`foggy`**：遮蔽部分次要系数、正负号或边界条件（如将 `[MISSING]` 占位，或提示“系数印象模糊”）。
   - `0.30 <= R < 0.60` → **`corrupted`**：注入**结构化高频混淆错误**（来自卡片自带的真实考生易错坑点库，如把有效访存时间 EAT 公式的快表未命中分支写漏一次访存、把贝叶斯分母写缺项、把泰勒展开阶乘写错）。
   - `R < 0.30` → **`blank`**：仅返回模糊概念名，无公式主体。
   - 每次调用均签发唯一可审计凭证 `recall_token_id` 与结构化公式 AST。
3. **公式强制代入反作弊 Verifier（SymPy + 受限代码沙盒）**：
   - 考生 AI 提交答卷时，必须按 `ExamSubmission` 协议提交：
     - 引用的 `recall_token_id` 列表；
     - 显式声明所采用的公式表达式 `used_formula_expr`（SymPy 可解析格式或受限 Python 表达式）；
     - 代入题目参数的中间变量映射 `substitutions` 与最终答案 `final_answer`。
   - **四重反作弊审计**：
     1. **Recall 绑定检查（`UNRECALLED_FORMULA`）**：若题目涉及核心卡公式，AI 未调用 `recall_memory` 却直接写出正确公式 → 判定违规，扣分/标红。
     2. **记忆一致性检查（`MEMORY_OVERRIDE_CHEAT`）**：当 `recall_memory` 返回 `corrupted` 公式 $F_{\text{corrupt}}$ 时，Verifier 使用 SymPy 检查 AI 的 `used_formula_expr` 是否与 $F_{\text{corrupt}}$ 等价（或由其合乎逻辑地补全 `foggy` 空缺）。若 AI 无视返回结果，暗中替换回预训练里的正确公式 $F_{\text{true}}$ 偷跑 → 直接触发 `MEMORY_OVERRIDE_CHEAT` 警报，该题判 0 分并在演播室高亮“抓包”。
     3. **代入一致性检查（`SUBSTITUTION_MISMATCH`）**：Verifier 在隔离的 SymPy / Python 沙盒中，将题目参数强制代入 AI 声明的 `used_formula_expr`，核验计算结果是否与 `final_answer` 一致；防止 AI “公式写错但嘴硬写出正确数字”。
     4. **客观正确性判分**：仅当通过上述反作弊审计且最终结果与标准答案在容差/符号等价范围内匹配时，方可获得该题分数。

### 3.4 WS-4：跳脱策略 AI 与 40 周三幕跑局器

- **三大预设策略流派（Archetypes）**：
  - **稳健派（`steady`）**：“地基狂魔”，严格遵守 DAG 前置依赖，维持高复习占比与健康 SAN（65~90），曲线平滑，下限极高但后期爆发力受限于刷题速度。
  - **赌狗派（`gambler`）**：“高危押题王”，跳过部分低频基础卡直冲高频大题卡，Act III 疯狂压注押题与高强度透支，胜率曲线剧烈震荡，上限冲顶或直接单科暴雷。
  - **焦虑派（`anxious`）**：“精神内耗型”，对模考波动极度敏感，易受随机事件影响频繁切换复习计划、重复刷已掌握的舒适区卡片以获取安全感，SAN 值波动大但偶发背水一战超常发挥。
- **40 周三幕终幕节奏**：
  - **Act I：基础夯实（W1 ~ W16）**：解锁数一/408 核心主干 DAG，完成一轮扫描；第 8 周、第 16 周触发阶段 Mini-Mock。
  - **Act II：强化冲刺（W17 ~ W30）**：高频重难点二刷、真题专题攻坚、抗遗忘稳固；第 22 周、第 28 周触发综合 Mini-Mock。
  - **Act III：模考押题（W31 ~ W40）**：政治突击启动、全真套卷拉练、查漏补缺与心态管理；第 34 周、第 38 周触发全真 Mock。
  - **Final：11408 终局初试 Boss 战（W41 / Final Stage）**：连续四场考试（政治 → 英语一 → 数学一 → 408），全程经由 `recall_memory` + 反作弊 Verifier 真实评卷，给出最终 985 录取/落榜裁决。

### 3.5 WS-5：尖塔风格前端演播室

- **技术栈**：Vite + React + TypeScript + Tailwind CSS（视觉风格致敬《杀戮尖塔》暗黑羊皮纸/熔金配色 + 终端数据监测感）。
- **四大核心视图**：
  1. **顶部/底部演播室播放器**：加载 `run_log.json`（支持多局并排对比），支持播放/暂停、倍速（1x/2x/4x）、按周/按幕/按模考事件快速跳转。
  2. **中央知识星图热力网**：渲染 11408 知识卡 DAG，节点颜色实时映射当前周 Retrievability $R$（暗灰未解锁 → 深红遗忘警报 → 琥珀模糊 → 翠绿稳固 → 熔金精通），带脉动高亮表示本周刚学习或正在被考场抽检的卡片。
  3. **右侧实时胜率 HUD 与内心独白流**：5000 次蒙特卡洛 985 胜率大盘、四科预测分与目标线对照条、精力/SAN 仪、以及按周滚动的流派性格内心独白与“抓包”高光提示。
  4. **模考真卷与 AI 答卷检视抽屉**：点击任意 Mini-Mock 或终局初试节点滑出，完整展示题干、`recall_memory` 腐蚀前后对比、AI 推导公式、SymPy Verifier 审计裁决（含反作弊标记）与得分明细。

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
