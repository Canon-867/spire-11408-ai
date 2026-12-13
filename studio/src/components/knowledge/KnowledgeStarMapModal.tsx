import React, { useEffect, useMemo, useState } from 'react';
import { Network, RotateCcw, Search, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  computeKnowledgeDagLayout,
  getMetricHeatColor,
  getRelatedDagNodeIds,
  type StarMapHeatMetric,
} from '../../lib/dagLayout';
import type { CompactRunLog, StaticCatalogsBundle, Subject } from '../../types/schema';
import { NodeDetailPanel } from './NodeDetailPanel';

export interface KnowledgeStarMapModalProps {
  run: CompactRunLog;
  currentStep: number;
  catalogs: StaticCatalogsBundle;
  initialNodeId?: string | null;
  onClose: () => void;
}

const SUBJECT_TABS: Array<{ id: 'all' | Subject; label: string }> = [
  { id: 'all', label: '全科 78 节点' },
  { id: 'math1', label: '数学一' },
  { id: 'cs408', label: '计算机 408' },
  { id: 'eng1', label: '英语一' },
  { id: 'politics', label: '思想政治' },
];

const METRIC_TABS: Array<{ id: StarMapHeatMetric; label: string }> = [
  { id: 'r', label: '提取率 R' },
  { id: 'd', label: '深度 D' },
  { id: 'p', label: '熟练度 P' },
];

export const KnowledgeStarMapModal: React.FC<KnowledgeStarMapModalProps> = ({
  run,
  currentStep,
  catalogs,
  initialNodeId = null,
  onClose,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<'all' | Subject>('all');
  const [metric, setMetric] = useState<StarMapHeatMetric>('r');
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState<number>(0.92);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initialNodeId);

  useEffect(() => {
    if (initialNodeId) {
      setSelectedNodeId(initialNodeId);
    }
  }, [initialNodeId]);

  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const nodeStates = weekRec.node_states;

  const layout = useMemo(
    () => computeKnowledgeDagLayout(catalogs.cards, nodeStates, subjectFilter),
    [catalogs.cards, nodeStates, subjectFilter]
  );

  // Auto-select first unlocked node if nothing is selected
  useEffect(() => {
    if (selectedNodeId && layout.nodes.some((n) => n.id === selectedNodeId)) return;
    const firstUnlocked = layout.nodes.find((n) => n.unlocked) ?? layout.nodes[0] ?? null;
    if (firstUnlocked) {
      setSelectedNodeId(firstUnlocked.id);
    }
  }, [layout.nodes, selectedNodeId]);

  const selectedNode = useMemo(
    () => layout.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [layout.nodes, selectedNodeId]
  );

  const { ancestors, descendants } = useMemo(
    () => getRelatedDagNodeIds(selectedNodeId, layout.edges),
    [selectedNodeId, layout.edges]
  );

  const searchMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const matched = new Set<string>();
    for (const n of layout.nodes) {
      if (
        n.node.title.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q) ||
        n.node.chapter.toLowerCase().includes(q)
      ) {
        matched.add(n.id);
      }
    }
    return matched;
  }, [layout.nodes, query]);

  const handleJumpToNode = (nodeId: string) => {
    const existsInView = layout.nodes.some((n) => n.id === nodeId);
    if (!existsInView) {
      setSubjectFilter('all');
    }
    setSelectedNodeId(nodeId);
  };

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center px-3 sm:px-5 pt-[88px] pb-[84px] bg-[#0d0a08]/78 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="region"
        aria-label="78 节点 11408 知识星图 DAG"
        className="spire-panel rounded-xl w-full h-full max-w-[1360px] flex flex-col overflow-hidden text-[#f3ede2]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Toolbar */}
        <div className="px-4 py-2.5 border-b border-[#d4aa5c]/30 bg-[#0d0a08]/85 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-[#d4aa5c]/15 border border-[#d4aa5c]/40 text-[#d4aa5c]">
              <Network className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#f3ede2]">
                11408 知识星图 DAG（W{weekRec.week}/40 快照）
              </div>
              <div className="text-[11px] text-[#f3ede2]/65">
                已解锁 {weekRec.unlocked_count}/{Math.max(78, catalogs.cards.length)} 考点 · 均 R{' '}
                {(weekRec.mean_r_unlocked * 100).toFixed(1)}% · 细粒度卡池 {catalogs.fullCards.length} 张
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Subject Filter Tabs */}
            <div className="flex items-center rounded-md bg-[#18130e] border border-[#d4aa5c]/25 p-0.5">
              {SUBJECT_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubjectFilter(t.id)}
                  className={`px-2 py-1 rounded text-[11px] transition-colors ${
                    subjectFilter === t.id
                      ? 'bg-[#d4aa5c] text-[#0d0a08] font-bold'
                      : 'text-[#f3ede2]/75 hover:text-[#f3ede2]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Heat Metric Toggle */}
            <div className="flex items-center rounded-md bg-[#18130e] border border-[#d4aa5c]/25 p-0.5">
              {METRIC_TABS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetric(m.id)}
                  className={`px-2 py-1 rounded text-[11px] transition-colors ${
                    metric === m.id
                      ? 'bg-[#d4aa5c]/25 text-[#d4aa5c] font-semibold'
                      : 'text-[#f3ede2]/70 hover:text-[#f3ede2]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#f3ede2]/45 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选考点..."
                className="w-32 sm:w-40 rounded bg-[#18130e] border border-[#d4aa5c]/25 pl-7 pr-2 py-1 text-[11px] text-[#f3ede2] placeholder:text-[#f3ede2]/40 outline-none focus:border-[#d4aa5c]"
              />
            </div>

            {/* Zoom */}
            <div className="flex items-center gap-0.5 rounded bg-[#18130e] border border-[#d4aa5c]/25 p-0.5">
              <button
                type="button"
                aria-label="缩小星图"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.12).toFixed(2))))}
                className="p-1 rounded hover:bg-[#2a2119] text-[#f3ede2]/80"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1 font-mono text-[10px] text-[#d4aa5c]">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="放大星图"
                onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.12).toFixed(2))))}
                className="p-1 rounded hover:bg-[#2a2119] text-[#f3ede2]/80"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="重置缩放"
                onClick={() => setZoom(0.92)}
                className="p-1 rounded hover:bg-[#2a2119] text-[#f3ede2]/80"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭知识星图"
              className="p-1.5 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/30 text-[#f3ede2]/85"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Body: Interactive SVG DAG + Node Inspector */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* SVG Canvas Viewport */}
          <div className="flex-1 min-w-0 min-h-0 overflow-auto thin-scroll bg-[#0c0907] relative">
            <svg
              width={layout.width * zoom}
              height={layout.height * zoom}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              className="block select-none"
            >
              <defs>
                <marker
                  id="dag-arrow-default"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="rgba(212,170,92,0.42)" />
                </marker>
                <marker
                  id="dag-arrow-active"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#f5d999" />
                </marker>
              </defs>

              {/* Subject Swimlanes */}
              {layout.laneHeaders.map((lane) => (
                <g key={lane.subject}>
                  <rect
                    x={12}
                    y={lane.yStart}
                    width={layout.width - 24}
                    height={lane.yEnd - lane.yStart}
                    rx={10}
                    fill="rgba(26, 20, 14, 0.42)"
                    stroke="rgba(212, 170, 92, 0.16)"
                    strokeWidth={1}
                  />
                  <text
                    x={26}
                    y={lane.yStart + 24}
                    fill="#d4aa5c"
                    fontSize={12}
                    fontWeight={700}
                  >
                    {lane.label}
                  </text>
                  <text
                    x={26}
                    y={lane.yStart + 42}
                    fill="rgba(243,237,226,0.55)"
                    fontSize={10}
                    fontFamily="ui-monospace, monospace"
                  >
                    {lane.unlockedCount}/{lane.nodeCount}
                  </text>
                </g>
              ))}

              {/* Dependency Edges */}
              {layout.edges.map((edge) => {
                const isSelectedEdge =
                  selectedNodeId !== null &&
                  (edge.from === selectedNodeId ||
                    edge.to === selectedNodeId ||
                    (ancestors.has(edge.from) &&
                      (ancestors.has(edge.to) || edge.to === selectedNodeId)) ||
                    (descendants.has(edge.to) &&
                      (descendants.has(edge.from) || edge.from === selectedNodeId)));

                const midX = (edge.x1 + edge.x2) / 2;
                const dPath = `M ${edge.x1} ${edge.y1} C ${midX} ${edge.y1}, ${midX} ${edge.y2}, ${edge.x2} ${edge.y2}`;

                return (
                  <path
                    key={edge.id}
                    d={dPath}
                    fill="none"
                    stroke={
                      isSelectedEdge
                        ? '#f5d999'
                        : edge.crossSubject
                          ? 'rgba(96, 165, 250, 0.48)'
                          : edge.satisfied
                            ? 'rgba(52, 211, 153, 0.34)'
                            : 'rgba(212, 170, 92, 0.24)'
                    }
                    strokeWidth={isSelectedEdge ? 2.2 : 1.2}
                    strokeDasharray={edge.crossSubject ? '5 3' : undefined}
                    markerEnd={
                      isSelectedEdge ? 'url(#dag-arrow-active)' : 'url(#dag-arrow-default)'
                    }
                    opacity={selectedNodeId && !isSelectedEdge ? 0.22 : 0.92}
                  />
                );
              })}

              {/* Nodes */}
              {layout.nodes.map((n) => {
                const val = metric === 'r' ? n.r : metric === 'd' ? n.d : n.p;
                const colors = getMetricHeatColor(n.unlocked, val);
                const isSelected = n.id === selectedNodeId;
                const isRelated =
                  isSelected || ancestors.has(n.id) || descendants.has(n.id);
                const matchesSearch = searchMatches === null || searchMatches.has(n.id);
                const dimmed =
                  !matchesSearch || (selectedNodeId !== null && !isRelated);

                const shortTitle =
                  n.node.title.length > 12 ? `${n.node.title.slice(0, 12)}…` : n.node.title;

                return (
                  <g
                    key={n.id}
                    transform={`translate(${n.x}, ${n.y})`}
                    onClick={() => setSelectedNodeId(n.id)}
                    style={{ cursor: 'pointer', opacity: dimmed ? 0.32 : 1 }}
                  >
                    <rect
                      width={n.width}
                      height={n.height}
                      rx={7}
                      fill={colors.bg}
                      stroke={isSelected ? '#f5d999' : colors.border}
                      strokeWidth={isSelected ? 2.4 : 1.1}
                    />
                    <text
                      x={9}
                      y={19}
                      fill={isSelected ? '#ffffff' : '#f3ede2'}
                      fontSize={11.5}
                      fontWeight={600}
                    >
                      {shortTitle}
                    </text>
                    <text
                      x={9}
                      y={35}
                      fill={colors.text}
                      fontSize={9.5}
                      fontFamily="ui-monospace, monospace"
                    >
                      {n.unlocked
                        ? `R${Math.round(n.r * 100)} D${Math.round(n.d * 100)} P${Math.round(n.p * 100)}`
                        : `未解锁 · ${n.node.exam_weight}分`}
                    </text>
                    {/* Bottom heat progress bar */}
                    <rect
                      x={9}
                      y={43}
                      width={n.width - 18}
                      height={4}
                      rx={2}
                      fill="rgba(255,255,255,0.08)"
                    />
                    <rect
                      x={9}
                      y={43}
                      width={Math.max(4, (n.width - 18) * (n.unlocked ? val : 0))}
                      height={4}
                      rx={2}
                      fill={colors.bar}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Right Detail Sidebar */}
          <div className="w-full lg:w-[360px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#d4aa5c]/25 bg-[#120e0a]/95 min-h-[220px] max-h-[42vh] lg:max-h-none">
            <NodeDetailPanel
              selected={selectedNode}
              allCards={catalogs.cards}
              fullCards={catalogs.fullCards}
              nodeStates={nodeStates}
              week={weekRec.week}
              onSelectNodeId={handleJumpToNode}
            />
          </div>
        </div>

        {/* Footer Legend */}
        <div className="px-4 py-1.5 border-t border-[#d4aa5c]/20 bg-[#0d0a08]/90 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#f3ede2]/65">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-400 inline-block" />
              稳固 (≥82%)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#d4aa5c] inline-block" />
              临界 (60–82%)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-500 inline-block" />
              高危遗忘 (&lt;60%)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#4a433b] inline-block" />
              未解锁
            </span>
          </div>
          <span>点击节点高亮全部前置/后继依赖路径 · 虚线为跨科关联</span>
        </div>
      </div>
    </div>
  );
};
