import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Compass,
  Flame,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import type { StudioSlotContext } from '../../App';
import { formatWinRatePct, SUBJECT_SHORT_LABELS } from '../../lib/formatters';
import type { ExamYearDifficulty, KnowledgeNode } from '../../types/schema';

export interface HumanCopilotViewProps {
  ctx: StudioSlotContext;
}

type FoundationTier = 'weak' | 'average' | 'strong';

interface CounterfactualPlan {
  id: string;
  name: string;
  tag: string;
  description: string;
  p10: number;
  p50: number;
  p90: number;
  winRate: number;
  winDelta: number;
  recommended: boolean;
}

function normalCdf(z: number): number {
  // Abramowitz & Stegun approximation
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804 * Math.exp((-z * z) / 2);
  const p =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - p : p;
}

export const HumanCopilotView: React.FC<HumanCopilotViewProps> = ({ ctx }) => {
  const [week, setWeek] = useState<number>(Math.min(40, Math.max(1, ctx.currentWeek.week)));
  const [schoolId, setSchoolId] = useState<string>(ctx.schoolCutoff.school_id);
  const [foundation, setFoundation] = useState<FoundationTier>('average');
  const [mockMath1, setMockMath1] = useState<number>(() => {
    const traj = ctx.run.summary.math1_mock_trajectory;
    return traj.length > 0 ? Math.round(traj[traj.length - 1][1]) : 96;
  });
  const [passiveVideoPct, setPassiveVideoPct] = useState<number>(28);
  const [yearDiff, setYearDiff] = useState<ExamYearDifficulty>(
    ctx.run.exam_year_difficulty ?? 'normal'
  );

  const selectedSchool = useMemo(
    () =>
      ctx.catalogs.schools.find((s) => s.school_id === schoolId) ?? ctx.schoolCutoff,
    [ctx.catalogs.schools, schoolId, ctx.schoolCutoff]
  );

  // Bayesian bias & false-effort diagnostic
  const diagnosis = useMemo(() => {
    const foundationOffset = foundation === 'strong' ? 14 : foundation === 'weak' ? -14 : 0;
    const progressFactor = 0.55 + 0.45 * (week / 40);
    const expectedMath1 = Math.round((88 + foundationOffset) * progressFactor + 18);
    const residual = mockMath1 - expectedMath1;
    // Posterior shrinkage (tau^2 / (tau^2 + sigma^2) ≈ 0.58)
    const posteriorBias = Number((residual * 0.58).toFixed(1));
    const falseEffortPenalty =
      passiveVideoPct > 35 ? Number(((passiveVideoPct - 35) * 0.42).toFixed(1)) : 0;
    const yearPenalty = yearDiff === 'hard' ? -11.5 : yearDiff === 'easy' ? 7.5 : 0;

    const remainingWeeks = Math.max(1, 40 - week);
    const baseProjectedTotal =
      318 +
      foundationOffset * 1.3 +
      (mockMath1 - 90) * 0.85 +
      posteriorBias * 0.45 -
      falseEffortPenalty +
      yearPenalty +
      Math.min(26, remainingWeeks * 0.85);

    const std = Math.max(12, 22 - (week / 40) * 7 + (yearDiff === 'hard' ? 4 : 0));
    const cutoff = selectedSchool.cutoff_model.total_mean;
    const baseWinRate = normalCdf((baseProjectedTotal - cutoff) / std);

    let verdict = '当前进度与模考残差匹配良好，建议保持高强度刷题 + 间隔复习节奏。';
    if (falseEffortPenalty >= 6) {
      verdict =
        '检测到高比例被动看网课（虚假努力风险）：知识提取率 R 会虚高，考场易“看得懂但动笔卡死”，建议立刻砍半网课转为限时套卷。';
    } else if (posteriorBias <= -8) {
      verdict =
        '模考显著低于贝叶斯先验：疑似前置基础未闭环或考场时间止损失控，建议优先回补高权重薄弱考点并启用两轮回马枪策略。';
    } else if (posteriorBias >= 8) {
      verdict =
        '模考表现强于先验预期！当前手感正佳，注意防止高估稳定度 S 导致后期遗忘反弹，建议引入 408 跨科综合压轴题冲刺高分。';
    }

    return {
      expectedMath1,
      residual,
      posteriorBias,
      falseEffortPenalty,
      baseProjectedTotal,
      std,
      cutoff,
      baseWinRate,
      verdict,
    };
  }, [week, foundation, mockMath1, passiveVideoPct, yearDiff, selectedSchool]);

  // Top-5 urgent nodes from current run week snapshot
  const urgentNodes = useMemo(() => {
    const wkRec = ctx.run.weeks[Math.min(ctx.run.weeks.length - 1, Math.max(0, week - 1))];
    const states = wkRec?.node_states ?? {};
    const cardMap = new Map<string, KnowledgeNode>();
    for (const c of ctx.catalogs.cards) cardMap.set(c.node_id, c);

    const candidates =
      ctx.catalogs.cards.length > 0
        ? ctx.catalogs.cards
        : Object.keys(states).map(
            (id) =>
              ({
                node_id: id,
                title: id.split('.').slice(1).join(' · ') || id,
                subject: id.startsWith('cs408')
                  ? 'cs408'
                  : id.startsWith('eng1')
                    ? 'eng1'
                    : id.startsWith('politics')
                      ? 'politics'
                      : 'math1',
                chapter: '核心章节',
                exam_weight: 8,
              }) as KnowledgeNode
          );

    return candidates
      .map((node) => {
        const st = states[node.node_id];
        const unlocked = Boolean(st);
        const r = st ? st[0] : 0.25;
        const d = st ? st[1] : 0.2;
        const urgency = node.exam_weight * (1.15 - r) * (1.1 - 0.45 * d);
        return {
          node,
          unlocked,
          r,
          d,
          urgency,
          prescription: !unlocked
            ? '尚未解锁高权重点，建议本周优先安排精讲 + 例题闭环'
            : r < 0.65
              ? 'FSRS 提取率跌破警戒线，考场极易公式畸变，立刻执行间隔召回'
              : '概念深度 D 偏低，建议做 3 道真题大题补足采分步骤',
        };
      })
      .sort((a, b) => b.urgency - a.urgency)
      .slice(0, 5);
  }, [ctx.run.weeks, ctx.catalogs.cards, week]);

  // 4 Counterfactual Strategy Plans
  const plans = useMemo<CounterfactualPlan[]>(() => {
    const remScale = Math.max(0.25, (40 - week) / 25);
    const { baseProjectedTotal, std, cutoff, baseWinRate, falseEffortPenalty } = diagnosis;

    const specs = [
      {
        id: 'disciplined_review',
        name: '方案 A · FSRS 防遗忘 + 真题两轮止损',
        tag: '稳健提分',
        description:
          '将网课压降至 ≤15%，每周锁定 35% 精力给临界遗忘节点，严格执行数一 180 分钟两轮回马枪与三轮验算。',
        meanDelta: (8.5 + falseEffortPenalty * 0.75) * remScale,
        stdMult: 0.86,
      },
      {
        id: 'hybrid_math_sprint',
        name: '方案 B · 武基张强混搭突击数一大题',
        tag: '冲刺高分',
        description:
          '主攻高数中值定理/曲面积分与线代相似压轴大题，拉高概念深度 D，搏取偶数年拉分红利（方差略增）。',
        meanDelta: (11.2 + (yearDiff === 'hard' ? 4.5 : 0)) * remScale,
        stdMult: 1.08,
      },
      {
        id: 'cs408_cross_synergy',
        name: '方案 C · 408 跨科联动抢分（计组+OS+DS）',
        tag: '均衡护城河',
        description:
          '集中打通虚存/页表/Cache/TCP 跨科综合大题，稳住 408 单科高分缓冲数一波折风险。',
        meanDelta: 7.4 * remScale,
        stdMult: 0.9,
      },
      {
        id: 'passive_video_trap',
        name: '方案 D · 盲目二刷网课（虚假努力对照反例）',
        tag: '高危反例',
        description:
          '继续维持 60% 以上被动听课不做限时套卷，短期 SAN 舒适但考场计算熟练度与提取率同步滑坡。',
        meanDelta: -14.5 * remScale,
        stdMult: 1.18,
      },
    ];

    const computed = specs.map((sp) => {
      const p50 = Math.max(220, Math.min(460, baseProjectedTotal + sp.meanDelta));
      const s = std * sp.stdMult;
      const p10 = Math.max(200, p50 - 1.28 * s);
      const p90 = Math.min(485, p50 + 1.28 * s);
      const wr = normalCdf((p50 - cutoff) / s);
      return {
        id: sp.id,
        name: sp.name,
        tag: sp.tag,
        description: sp.description,
        p10,
        p50,
        p90,
        winRate: wr,
        winDelta: wr - baseWinRate,
        recommended: false,
      };
    });

    const bestIdx = computed.reduce(
      (best, cur, idx, arr) => (cur.winRate > arr[best].winRate ? idx : best),
      0
    );
    if (computed[bestIdx]) computed[bestIdx].recommended = true;
    return computed;
  }, [diagnosis, week, yearDiff]);

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center px-3 sm:px-5 pt-[88px] pb-[84px] bg-[#0d0a08]/76 backdrop-blur-xs">
      <div
        role="region"
        aria-label="人类 What-If 备考参谋"
        className="spire-panel rounded-xl w-full h-full max-w-[1340px] flex flex-col overflow-hidden text-[#f3ede2]"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#d4aa5c]/30 bg-[#0d0a08]/85 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-[#d4aa5c]/15 border border-[#d4aa5c]/40 text-[#d4aa5c]">
              <Compass className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#f3ede2]">
                人类 What-If 备考参谋（Human Copilot）
              </h2>
              <div className="text-[11px] text-[#f3ede2]/65">
                输入真实备考周次、目标院校、模考实测与网课占比，实时生成贝叶斯偏差诊断、Top-5 急修考点与 4 路反事实策略分支
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => ctx.onChangeViewMode('replay')}
            className="px-3 py-1.5 rounded-md bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] text-xs font-bold flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回 40 周演播
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Panel: Human Input Controls (4 cols) */}
          <div className="lg:col-span-4 space-y-3.5">
            <div className="rounded-xl bg-[#0d0a08]/85 border border-[#d4aa5c]/25 p-3.5 space-y-3 text-xs">
              <div className="font-bold text-[#d4aa5c] flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5" />
                真实考生状态参数输入
              </div>

              {/* School selector */}
              <div>
                <label className="block text-[11px] text-[#f3ede2]/70 mb-1">
                  目标 985 / 11408 院校
                </label>
                <select
                  aria-label="目标院校"
                  value={schoolId}
                  onChange={(e) => setSchoolId(e.target.value)}
                  className="w-full rounded bg-[#18130e] border border-[#d4aa5c]/30 px-2.5 py-1.5 text-xs text-[#f3ede2] outline-none"
                >
                  {(ctx.catalogs.schools.length > 0
                    ? ctx.catalogs.schools
                    : [ctx.schoolCutoff]
                  ).map((sc) => (
                    <option key={sc.school_id} value={sc.school_id}>
                      {sc.school_name}（均线 {sc.cutoff_model.total_mean}）
                    </option>
                  ))}
                </select>
              </div>

              {/* Current Week */}
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#f3ede2]/70">当前备考进度</span>
                  <span className="font-mono text-[#d4aa5c] font-bold">
                    W{week}/40（距初试 {Math.max(0, 40 - week)} 周）
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={40}
                  value={week}
                  onChange={(e) => setWeek(Number(e.target.value))}
                  className="w-full accent-[#d4aa5c]"
                />
              </div>

              {/* Foundation Tier */}
              <div>
                <div className="text-[11px] text-[#f3ede2]/70 mb-1">本科数学与 408 基础</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'weak', label: '跨考/弱基' },
                      { id: 'average', label: '科班中等' },
                      { id: 'strong', label: '强基高绩点' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFoundation(f.id)}
                      className={`py-1.5 rounded border text-[11px] font-semibold transition-colors ${
                        foundation === f.id
                          ? 'bg-[#d4aa5c] text-[#0d0a08] border-[#d4aa5c]'
                          : 'bg-[#18130e] border-[#d4aa5c]/25 text-[#f3ede2]/75 hover:text-[#f3ede2]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Recent Math-I Mock */}
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#f3ede2]/70">最近一次数一限时模考</span>
                  <span className="font-mono text-[#f5d999] font-bold">{mockMath1} / 150 分</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={145}
                  value={mockMath1}
                  onChange={(e) => setMockMath1(Number(e.target.value))}
                  className="w-full accent-[#d4aa5c]"
                />
              </div>

              {/* Passive Video Ratio */}
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#f3ede2]/70">被动刷网课占比（虚假努力指标）</span>
                  <span
                    className={`font-mono font-bold ${
                      passiveVideoPct > 35 ? 'text-red-300' : 'text-emerald-300'
                    }`}
                  >
                    {passiveVideoPct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={passiveVideoPct}
                  onChange={(e) => setPassiveVideoPct(Number(e.target.value))}
                  className="w-full accent-[#dc2626]"
                />
              </div>

              {/* Exam Year Difficulty */}
              <div>
                <div className="text-[11px] text-[#f3ede2]/70 mb-1">目标年份命题难度预设</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'easy', label: '奇数年偏易' },
                      { id: 'normal', label: '常年标准' },
                      { id: 'hard', label: '偶数年压轴难' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setYearDiff(d.id)}
                      className={`py-1.5 rounded border text-[11px] font-semibold transition-colors ${
                        yearDiff === d.id
                          ? 'bg-[#d4aa5c]/25 border-[#d4aa5c] text-[#d4aa5c]'
                          : 'bg-[#18130e] border-[#d4aa5c]/20 text-[#f3ede2]/70'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Bayesian Diagnosis Card */}
            <div className="rounded-xl bg-[#16110d] border border-[#d4aa5c]/30 p-3.5 space-y-2 text-xs">
              <div className="font-bold text-[#d4aa5c] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                贝叶斯模考校准与基线评估
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="rounded bg-[#0d0a08]/80 p-2 border border-[#d4aa5c]/15">
                  <div className="text-[10px] text-[#f3ede2]/55">后验残差偏差</div>
                  <div
                    className={`text-sm font-bold ${
                      diagnosis.posteriorBias >= 0 ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {diagnosis.posteriorBias >= 0
                      ? `+${diagnosis.posteriorBias}`
                      : diagnosis.posteriorBias}{' '}
                    分
                  </div>
                </div>
                <div className="rounded bg-[#0d0a08]/80 p-2 border border-[#d4aa5c]/15">
                  <div className="text-[10px] text-[#f3ede2]/55">当前基线上岸率</div>
                  <div className="text-sm font-bold text-[#f5d999]">
                    {formatWinRatePct(diagnosis.baseWinRate)}
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-[#f3ede2]/85 leading-relaxed">{diagnosis.verdict}</p>
            </div>
          </div>

          {/* Right Panel: 4 Counterfactual Plans + Top-5 Urgent Nodes (8 cols) */}
          <div className="lg:col-span-8 space-y-4">
            {/* 4 Counterfactual Plans */}
            <div className="rounded-xl bg-[#0d0a08]/85 border border-[#d4aa5c]/25 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#d4aa5c] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  4 路反事实策略分支预测（目标复试均线 {diagnosis.cutoff.toFixed(1)} 分）
                </div>
                <span className="text-[10px] font-mono text-[#f3ede2]/55">
                  展示 P10 / P50 / P90 总分区间与上岸胜率增益 Δ
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {plans.map((pl) => {
                  const isTrap = pl.id === 'passive_video_trap';
                  const deltaPct = (pl.winDelta * 100).toFixed(1);
                  const barStart = Math.max(0, ((pl.p10 - 240) / 220) * 100);
                  const barWidth = Math.max(8, ((pl.p90 - pl.p10) / 220) * 100);
                  const cutoffPos = Math.max(2, Math.min(98, ((diagnosis.cutoff - 240) / 220) * 100));

                  return (
                    <div
                      key={pl.id}
                      className={`rounded-lg border p-3 space-y-2 ${
                        pl.recommended
                          ? 'bg-emerald-950/25 border-emerald-500/50'
                          : isTrap
                            ? 'bg-red-950/25 border-red-500/40'
                            : 'bg-[#17120e] border-[#d4aa5c]/25'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[#f3ede2]">{pl.name}</div>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              pl.recommended
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : isTrap
                                  ? 'bg-red-500/20 text-red-300'
                                  : 'bg-[#d4aa5c]/15 text-[#d4aa5c]'
                            }`}
                          >
                            {pl.recommended ? '★ 最优推荐 · ' : ''}
                            {pl.tag}
                          </span>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-sm font-bold text-[#f5d999]">
                            {formatWinRatePct(pl.winRate)}
                          </div>
                          <div
                            className={`text-[10px] font-bold ${
                              pl.winDelta >= 0 ? 'text-emerald-300' : 'text-red-300'
                            }`}
                          >
                            {pl.winDelta >= 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-[#f3ede2]/75 leading-relaxed">
                        {pl.description}
                      </p>

                      {/* P10-P50-P90 Visual Band vs School Cutoff */}
                      <div className="space-y-1 pt-1">
                        <div className="flex justify-between font-mono text-[10px] text-[#f3ede2]/70">
                          <span>P10 {pl.p10.toFixed(0)}</span>
                          <span className="text-[#f3ede2] font-bold">
                            P50 {pl.p50.toFixed(1)}
                          </span>
                          <span>P90 {pl.p90.toFixed(0)}</span>
                        </div>
                        <div className="relative h-2.5 rounded-full bg-[#0d0a08] border border-[#d4aa5c]/20 overflow-hidden">
                          <div
                            className="absolute top-0 bottom-0 rounded-full"
                            style={{
                              left: `${barStart}%`,
                              width: `${Math.min(100 - barStart, barWidth)}%`,
                              backgroundColor: pl.recommended
                                ? '#34d399'
                                : isTrap
                                  ? '#ef4444'
                                  : '#d4aa5c',
                              opacity: 0.78,
                            }}
                          />
                          <div
                            title={`复试均线 ${diagnosis.cutoff}`}
                            className="absolute top-0 bottom-0 w-0.5 bg-white"
                            style={{ left: `${cutoffPos}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top-5 Urgent Nodes */}
            <div className="rounded-xl bg-[#0d0a08]/85 border border-[#d4aa5c]/25 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[#d4aa5c] flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-red-400" />
                W{week} 最急需抢修的 Top-5 高危考点（权重 × 遗忘缺口排序）
              </div>
              <div className="space-y-2">
                {urgentNodes.map((item, idx) => (
                  <div
                    key={item.node.node_id}
                    className="rounded-lg bg-[#17120e] border border-[#d4aa5c]/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[#d4aa5c] font-bold">#{idx + 1}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#0d0a08] border border-[#d4aa5c]/25 text-[10px]">
                          {SUBJECT_SHORT_LABELS[item.node.subject]}
                        </span>
                        <span className="font-semibold text-[#f3ede2] truncate">
                          {item.node.title}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#f3ede2]/70 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                        <span>{item.prescription}</span>
                      </div>
                    </div>
                    <div className="font-mono text-[11px] text-right shrink-0">
                      <div className="text-[#f5d999]">权重 {item.node.exam_weight}分</div>
                      <div className={item.r < 0.6 ? 'text-red-300' : 'text-emerald-300'}>
                        {item.unlocked
                          ? `R ${(item.r * 100).toFixed(0)}% · D ${(item.d * 100).toFixed(0)}%`
                          : '未解锁'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
