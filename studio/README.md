# Spire-11408-AI Broadcast Studio (WS-5)

本目录为《杀戮尖塔》风格前端演播室工作区，将在 **M2（#8 ~ #11）** 正式搭建（Vite + React + TypeScript + Tailwind CSS）。

前端通过消费 `runs/*.run_log.json`（见 [`docs/DATA_SCHEMA.md`](../docs/DATA_SCHEMA.md)）实现：

1. `#8` 演播室播放器框架（周级时间轴、倍速、三幕视觉切换）
2. `#9` 知识星图 DAG 热力网（实时映射 FSRS Retrievability）
3. `#10` 实时 985 胜率 HUD 与内心独白流
4. `#11` 模考真卷与 AI 答卷 / Verifier 反作弊检视抽屉
