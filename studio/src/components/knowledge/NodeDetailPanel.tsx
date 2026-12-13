import React, { useMemo } from 'react';
import { AlertTriangle, BookOpen, Brain, GitBranch, ShieldAlert } from 'lucide-react';
import { SUBJECT_CARD_ART } from '../../lib/artCatalog';
import {
  getMetricHeatColor,
  simulateRecallPreview,
  type DagLayoutNode,
} from '../../lib/dagLayout';
import { SUBJECT_LABELS } from '../../lib/formatters';
import type { FullKnowledgeCard, KnowledgeNode, NodeStateTuple } from '../../types/schema';

export interface NodeDetailPanelProps {
  selected: DagLayoutNode | null;
  allCards: KnowledgeNode[];
  fullCards: FullKnowledgeCard[];
  nodeStates: Record<string, NodeStateTuple>;
  week: number;
  onSelectNodeId: (nodeId: string) => void;
}

const DECAY_LABELS: Record<string, string> = {
  concept_slow: '概念慢遗忘',
  rote_fast: '背诵快遗忘',
  skill_steady: '题型稳健型',
};

const FREQ_LABELS: Record<string, string> = {
  very_high: '超高频必考',
  high: '高频重点',
  medium: '中频轮考',
  low: '低频压轴',
};

export const NodeDetailPanel: React.FC<NodeDetailPanelProps> = ({
  selected,
  allCards,
  fullCards,
  nodeStates,
  week,
  onSelectNodeId,
}) => {
  const cardById = useMemo(() => {
    const map = new Map<string, KnowledgeNode>();
    for (const c of allCards) map.set(c.node_id, c);
    return map;
  }, [allCards]);

  const downstreamNodes = useMemo(() => {
    if (!selected) return [];
    return allCards.filter((c) => c.prereq_ids.includes(selected.id));
  }, [allCards, selected]);

  const recall = useMemo(() => {
    if (!selected) return null;
    return simulateRecallPreview(selected.node, nodeStates[selected.id], fullCards);
  }, [selected, nodeStates, fullCards]);

  if (!selected || !recall) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-5 text-[#f3ede2]/55 text-xs">
        <Brain className="w-7 h-7 text-[#d4aa5c]/50 mb-2" />
        <div className="font-semibold text-[#f3ede2]/80">点击左侧任意考点节点</div>
        <p className="mt-1 leading-relaxed">
          查看该考点的 FSRS-5 记忆状态（提取率 R / 概念深度 D / 熟练度 P / 稳定度 S）、前置依赖链、关联细粒度知识卡以及考场提取模拟。
        </p>
      </div>
    );
  }

  const { node, unlocked, r, d, p, sDays } = selected;
  const rStyle = getMetricHeatColor(unlocked, r);

  const recallBadgeClass =
    recall.level === 'clear'
      ? 'bg-emerald-950/80 border-emerald-500/45 text-emerald-300'
      : recall.level === 'foggy'
        ? 'bg-amber-950/75 border-[#d4aa5c]/50 text-[#f5d999]'
        : 'bg-red-950/80 border-red-500/50 text-red-300';

  return (
    <div className="h-full overflow-y-auto thin-scroll p-4 space-y-3.5 text-xs text-[#f3ede2]">
      {/* Subject Woodcut Card Art Banner (v1 Inscryption Art) */}
      <div className="rounded-lg overflow-hidden border border-[#d4aa5c]/30 bg-[#0d0a08] relative h-24">
        <img
          src={SUBJECT_CARD_ART[node.subject]}
          alt={`${SUBJECT_LABELS[node.subject]}木刻版画卡图`}
          className="w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d0a08] via-transparent to-transparent" />
        <span className="absolute bottom-1.5 left-2 px-1.5 py-0.5 rounded bg-[#0d0a08]/85 border border-[#d4aa5c]/40 text-[10px] text-[#d4aa5c] font-semibold">
          {SUBJECT_LABELS[node.subject]} · {node.chapter}
        </span>
      </div>

      {/* Title & Taxonomy */}
      <div className="border-b border-[#d4aa5c]/25 pb-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-[#d4aa5c]">{node.node_id}</span>
          <span className="font-mono text-[10px] text-[#f3ede2]/55">
            权重 {node.exam_weight}分 · W{node.unlock_week} 解锁
          </span>
        </div>
        <h3 className="mt-1 text-sm font-bold text-[#f3ede2] leading-snug">{node.title}</h3>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-mono text-[#f3ede2]/55">
          <span>{FREQ_LABELS[node.frequency] ?? node.frequency}</span>
          <span>·</span>
          <span>{DECAY_LABELS[node.decay_profile] ?? node.decay_profile}</span>
          <span>·</span>
          <span>基础难度 {(node.difficulty_base * 100).toFixed(0)}</span>
        </div>
      </div>

      {/* FSRS-5 Memory Telemetry */}
      <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#d4aa5c]">W{week} FSRS-5 记忆与掌握度</span>
          <span
            className="text-[10px] font-mono px-1.5 py-0.5 rounded border"
            style={{
              backgroundColor: rStyle.bg,
              borderColor: rStyle.border,
              color: rStyle.text,
            }}
          >
            {unlocked ? `稳定度 S=${sDays.toFixed(1)}d` : '未学习'}
          </span>
        </div>

        {(
          [
            { label: '提取率 R（遗忘曲线）', value: r, color: rStyle.bar },
            { label: '概念深度 D（大题思维）', value: d, color: '#d4aa5c' },
            { label: '题型熟练度 P（算力与速度）', value: p, color: '#60a5fa' },
          ] as const
        ).map((m) => (
          <div key={m.label} className="space-y-0.5">
            <div className="flex justify-between text-[11px]">
              <span className="text-[#f3ede2]/75">{m.label}</span>
              <span className="font-mono font-semibold">{(m.value * 100).toFixed(1)}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#241d17] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.max(2, Math.min(100, m.value * 100))}%`,
                  backgroundColor: unlocked ? m.color : '#4a433b',
                }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Exam-Hall Recall Simulation */}
      <div className="rounded-lg bg-[#16110d] border border-[#d4aa5c]/25 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[#f3ede2] flex items-center gap-1.5">
            <Brain className="w-3.5 h-3.5 text-[#d4aa5c]" />
            考场记忆提取模拟
          </span>
          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${recallBadgeClass}`}>
            {recall.levelLabel}
          </span>
        </div>
        <p className="text-[11px] text-[#f3ede2]/75 leading-relaxed">{recall.explanation}</p>

        {recall.formulaText && (
          <div className="rounded bg-[#0d0a08] border border-[#d4aa5c]/20 px-2.5 py-2 font-mono text-[11px] text-[#f5d999] break-all">
            <div className="text-[9px] text-[#f3ede2]/45 mb-0.5">考场脑内浮现公式/表达式：</div>
            {recall.formulaText}
          </div>
        )}

        {recall.trapWarning && (
          <div className="flex items-start gap-1.5 rounded bg-red-950/45 border border-red-500/35 px-2.5 py-1.5 text-[11px] text-red-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-400" />
            <span>{recall.trapWarning}</span>
          </div>
        )}
      </div>

      {/* Prerequisite & Downstream DAG Links */}
      <div className="rounded-lg bg-[#0d0a08]/75 border border-[#d4aa5c]/20 p-3 space-y-2.5">
        <div className="font-semibold text-[#d4aa5c] flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5" />
          前置与后继依赖链
        </div>

        <div>
          <div className="text-[10px] text-[#f3ede2]/55 mb-1">
            前置考点（{node.prereq_ids.length}）
          </div>
          {node.prereq_ids.length === 0 ? (
            <div className="text-[11px] text-[#f3ede2]/45">根节点（无前置依赖）</div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {node.prereq_ids.map((pid) => {
                const pCard = cardById.get(pid);
                const pst = nodeStates[pid];
                const ok = Boolean(pst && pst[0] >= 0.65);
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => onSelectNodeId(pid)}
                    className={`px-2 py-1 rounded border text-[11px] text-left transition-colors ${
                      ok
                        ? 'bg-emerald-950/40 border-emerald-500/35 text-emerald-200 hover:bg-emerald-900/50'
                        : 'bg-[#1d1610] border-[#d4aa5c]/30 text-[#f3ede2]/85 hover:border-[#d4aa5c]'
                    }`}
                  >
                    {pCard ? pCard.title : pid}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="text-[10px] text-[#f3ede2]/55 mb-1">
            后继解锁考点（{downstreamNodes.length}）
          </div>
          {downstreamNodes.length === 0 ? (
            <div className="text-[11px] text-[#f3ede2]/45">终结考点（无下游依赖）</div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {downstreamNodes.map((dn) => (
                <button
                  key={dn.node_id}
                  type="button"
                  onClick={() => onSelectNodeId(dn.node_id)}
                  className="px-2 py-1 rounded border bg-[#1d1610] border-[#d4aa5c]/25 text-[#f3ede2]/85 hover:border-[#d4aa5c] text-[11px] transition-colors"
                >
                  {dn.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Key Points & Common Traps */}
      {node.key_points.length > 0 && (
        <div className="rounded-lg bg-[#0d0a08]/75 border border-[#d4aa5c]/15 p-3 space-y-1.5">
          <div className="font-semibold text-[#d4aa5c] flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5" />
            核心采分要点
          </div>
          <ul className="list-disc pl-4 space-y-1 text-[11px] text-[#f3ede2]/80">
            {node.key_points.map((kp, i) => (
              <li key={i}>{kp}</li>
            ))}
          </ul>
        </div>
      )}

      {node.common_traps.length > 0 && (
        <div className="rounded-lg bg-[#1d1110]/80 border border-red-500/25 p-3 space-y-1.5">
          <div className="font-semibold text-red-300 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" />
            高频易错陷阱
          </div>
          <ul className="list-disc pl-4 space-y-1 text-[11px] text-red-200/85">
            {node.common_traps.map((trap, i) => (
              <li key={i}>{trap}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Linked 168-Card Full Pool Subcards */}
      {recall.relatedFullCards.length > 0 && (
        <div className="rounded-lg bg-[#0d0a08]/75 border border-[#d4aa5c]/20 p-3 space-y-1.5">
          <div className="font-semibold text-[#d4aa5c]">
            关联 168 细粒度知识卡（{recall.relatedFullCards.length} 张）
          </div>
          <div className="space-y-1.5">
            {recall.relatedFullCards.map((fc) => (
              <div
                key={fc.card_id}
                className="rounded bg-[#18130e] border border-[#d4aa5c]/15 px-2 py-1.5"
              >
                <div className="flex justify-between gap-2 text-[11px] font-medium text-[#f3ede2]">
                  <span>{fc.title}</span>
                  <span className="font-mono text-[10px] text-[#d4aa5c]">
                    {fc.estimated_learn_hours}h · {fc.exam_weight}分
                  </span>
                </div>
                {fc.canonical_formula?.sympy_expr && (
                  <div className="mt-0.5 font-mono text-[10px] text-[#f3ede2]/60 truncate">
                    {fc.canonical_formula.latex || fc.canonical_formula.sympy_expr}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
