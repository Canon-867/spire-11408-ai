import React, { useMemo, useState } from 'react';
import { Network, Search, X } from 'lucide-react';
import { SUBJECT_LABELS, SUBJECT_SHORT_LABELS } from '../../lib/formatters';
import type {
  CompactRunLog,
  KnowledgeNode,
  NodeStateTuple,
  Subject,
} from '../../types/schema';

export interface KnowledgeDeckDrawerProps {
  run: CompactRunLog;
  currentStep: number;
  cards: KnowledgeNode[];
  onOpenStarMap: () => void;
  onSelectNode?: (nodeId: string) => void;
  onClose: () => void;
}

const SUBJECT_FILTERS: Array<{ id: 'all' | Subject; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'math1', label: '数学一' },
  { id: 'cs408', label: '408' },
  { id: 'eng1', label: '英语一' },
  { id: 'politics', label: '政治' },
];

export const KnowledgeDeckDrawer: React.FC<KnowledgeDeckDrawerProps> = ({
  run,
  currentStep,
  cards,
  onOpenStarMap,
  onSelectNode,
  onClose,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<'all' | Subject>('all');
  const [query, setQuery] = useState('');

  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const nodeStates: Record<string, NodeStateTuple> = weekRec.node_states;

  const displayList = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sourceCards: Array<{
      node_id: string;
      title: string;
      subject: Subject;
      chapter: string;
      exam_weight: number;
    }> =
      cards.length > 0
        ? cards
        : Object.keys(nodeStates).map((nid) => {
            const prefix = nid.split('.')[0] as Subject;
            const validSubj: Subject =
              prefix === 'math1' || prefix === 'cs408' || prefix === 'eng1' || prefix === 'politics'
                ? prefix
                : 'math1';
            return {
              node_id: nid,
              title: nid.split('.').slice(1).join(' · '),
              subject: validSubj,
              chapter: SUBJECT_LABELS[validSubj],
              exam_weight: 5,
            };
          });

    return sourceCards
      .filter((c) => subjectFilter === 'all' || c.subject === subjectFilter)
      .filter(
        (c) =>
          q === '' ||
          c.title.toLowerCase().includes(q) ||
          c.node_id.toLowerCase().includes(q) ||
          c.chapter.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aUnlocked = Boolean(nodeStates[a.node_id]);
        const bUnlocked = Boolean(nodeStates[b.node_id]);
        if (aUnlocked !== bUnlocked) return aUnlocked ? -1 : 1;
        return b.exam_weight - a.exam_weight;
      });
  }, [cards, nodeStates, query, subjectFilter]);

  const unlockedInView = displayList.filter((c) => Boolean(nodeStates[c.node_id])).length;

  return (
    <aside
      aria-label="11408 知识卡组抽屉"
      className="absolute left-3 top-[88px] bottom-[84px] w-[min(92vw,360px)] z-40 rounded-xl spire-panel flex flex-col overflow-hidden text-xs"
    >
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-[#d4aa5c]/25 bg-[#0d0a08]/60 flex items-center justify-between gap-2">
        <div>
          <div className="font-bold text-[#d4aa5c] text-sm">
            11408 知识卡组（W{weekRec.week} 快照）
          </div>
          <div className="text-[11px] text-[#f3ede2]/65">
            已解锁 {weekRec.unlocked_count}/78 · 均 R {(weekRec.mean_r_unlocked * 100).toFixed(1)}%
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭知识卡组"
          className="p-1.5 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/25 text-[#f3ede2]/80"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* StarMap Expand Button (Wave 2 Plug-in Trigger) */}
      <div className="px-3 py-2 border-b border-[#d4aa5c]/20 bg-[#1a140e]/80 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenStarMap}
          className="w-full px-2.5 py-1.5 rounded bg-[#d4aa5c]/15 hover:bg-[#d4aa5c]/25 border border-[#d4aa5c]/45 text-[#d4aa5c] font-semibold flex items-center justify-center gap-1.5 transition-colors"
        >
          <Network className="w-3.5 h-3.5" />
          <span>展开 78 节点知识星图 DAG（StarMap）</span>
        </button>
      </div>

      {/* Subject Filters + Search */}
      <div className="px-3 py-2 border-b border-[#d4aa5c]/15 space-y-2">
        <div className="flex flex-wrap gap-1">
          {SUBJECT_FILTERS.map((f) => {
            const active = subjectFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setSubjectFilter(f.id)}
                className={`px-2 py-0.5 rounded-xs text-[11px] border transition-colors ${
                  active
                    ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#d4aa5c] font-semibold'
                    : 'bg-[#0d0a08]/70 border-[#d4aa5c]/20 text-[#f3ede2]/70 hover:text-[#f3ede2]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
          <span className="ml-auto text-[10px] font-mono text-[#f3ede2]/55 self-center">
            {unlockedInView}/{displayList.length}
          </span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#f3ede2]/45 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="检索考点名称或 node_id..."
            className="w-full rounded bg-[#0d0a08]/85 border border-[#d4aa5c]/25 pl-7 pr-2 py-1 text-xs text-[#f3ede2] placeholder:text-[#f3ede2]/40 outline-none focus:border-[#d4aa5c]/60"
          />
        </div>
      </div>

      {/* Node List */}
      <div className="flex-1 overflow-y-auto thin-scroll p-2.5 space-y-1.5">
        {displayList.map((node) => {
          const st = nodeStates[node.node_id];
          const unlocked = Boolean(st);
          const [r, d, p, sDays] = st ?? [0, 0, 0, 0];
          const rColor =
            r >= 0.85
              ? 'text-emerald-300'
              : r >= 0.6
                ? 'text-[#d4aa5c]'
                : 'text-red-300';

          return (
            <div
              key={node.node_id}
              onClick={() => onSelectNode?.(node.node_id)}
              role={onSelectNode ? 'button' : undefined}
              tabIndex={onSelectNode ? 0 : undefined}
              onKeyDown={(e) => {
                if (onSelectNode && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelectNode(node.node_id);
                }
              }}
              className={`rounded-md border p-2 transition-colors ${
                onSelectNode ? 'cursor-pointer hover:border-[#d4aa5c]/70' : ''
              } ${
                unlocked
                  ? 'bg-[#1a1510]/90 border-[#d4aa5c]/25'
                  : 'bg-[#0d0a08]/75 border-[#dc2626]/25 opacity-60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[#f3ede2] truncate" title={node.title}>
                    <span className="text-[#d4aa5c] mr-1">
                      [{SUBJECT_SHORT_LABELS[node.subject]}]
                    </span>
                    {node.title}
                  </div>
                  <div className="text-[10px] text-[#f3ede2]/55 truncate">
                    权重 {node.exam_weight}分 · {node.node_id}
                  </div>
                </div>
                {unlocked ? (
                  <span className={`shrink-0 font-mono text-[11px] font-bold ${rColor}`}>
                    R {(r * 100).toFixed(0)}%
                  </span>
                ) : (
                  <span className="shrink-0 font-mono text-[10px] text-red-300/80">未解锁</span>
                )}
              </div>

              {unlocked && (
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-[10px] font-mono text-[#f3ede2]/75">
                  <div>
                    <div className="flex justify-between">
                      <span>D 深度</span>
                      <span>{(d * 100).toFixed(0)}%</span>
                    </div>
                    <div className="mt-0.5 h-1 rounded-xs bg-[#2c241c] overflow-hidden">
                      <div className="h-full bg-[#d4aa5c]" style={{ width: `${d * 100}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span>P 熟练</span>
                      <span>{(p * 100).toFixed(0)}%</span>
                    </div>
                    <div className="mt-0.5 h-1 rounded-xs bg-[#2c241c] overflow-hidden">
                      <div className="h-full bg-emerald-500" style={{ width: `${p * 100}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span>S 稳定</span>
                      <span>{sDays.toFixed(0)}d</span>
                    </div>
                    <div className="mt-0.5 h-1 rounded-xs bg-[#2c241c] overflow-hidden">
                      <div
                        className="h-full bg-sky-400"
                        style={{ width: `${Math.min(100, (sDays / 90) * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
