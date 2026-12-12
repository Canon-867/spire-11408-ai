import React from 'react';
import { ArrowLeft, Compass, FileText, Network, Swords, X } from 'lucide-react';
import { formatWinRatePct } from '../../lib/formatters';
import type { CompactRunLog, SchoolCutoff, StaticCatalogsBundle } from '../../types/schema';

export type Wave2ViewKey = 'exam' | 'arena' | 'copilot' | 'report' | 'starmap';

export interface Wave2PlaceholderBannerProps {
  view: Wave2ViewKey;
  run: CompactRunLog;
  currentStep: number;
  focusedMockWeek: number | null;
  schoolCutoff: SchoolCutoff;
  catalogs: StaticCatalogsBundle;
  manifestCount: number;
  onBackToReplay: () => void;
  onCloseStarMap?: () => void;
}

const VIEW_META: Record<
  Wave2ViewKey,
  {
    title: string;
    issueRef: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  exam: {
    title: '考桌真卷与交互手操（ExamDesk）',
    issueRef: 'Wave 2 · #11',
    subtitle: '将在 75° 实拍纸面投影区渲染「左试题册 + 右官方答题卡 + 草稿纸 + 实时手操/AI 三轮回马枪演播」。',
    icon: FileText,
  },
  arena: {
    title: '多流派同台竞速擂台（Arena）',
    issueRef: 'Wave 2 · #12',
    subtitle: '将在同一随机种子与同套试卷下，并排对比稳健红开 / 激进蓝开 / 武基张强混搭 / 赌狗破防的 40 周曲线与胜率。',
    icon: Swords,
  },
  copilot: {
    title: '人类 What-If 备考参谋（Human Copilot）',
    issueRef: 'Wave 2 · #12 / What-If',
    subtitle: '支持基于当前周 FSRS 记忆快照与模考残差，对比不同复习配比、防虚假努力与换轨决策的 5000x 胜率分支。',
    icon: Compass,
  },
  report: {
    title: '40 周战报与高清分享导出（Report Exporter）',
    issueRef: 'Wave 2 · #14',
    subtitle: '支持汇总 40 周三幕高光、6 次模考贝叶斯校准轨迹、初试四科成绩单并导出高清 PNG / Markdown 战报。',
    icon: FileText,
  },
  starmap: {
    title: '78 节点 11408 知识星图 DAG（StarMap）',
    issueRef: 'Wave 2 · #9',
    subtitle: '支持交互式拓扑 DAG 热力网络，实时映射 FSRS 提取率 R、概念深度 D、熟练度 P 与跨科前置依赖链。',
    icon: Network,
  },
};

export const Wave2PlaceholderBanner: React.FC<Wave2PlaceholderBannerProps> = ({
  view,
  run,
  currentStep,
  focusedMockWeek,
  schoolCutoff,
  catalogs,
  manifestCount,
  onBackToReplay,
  onCloseStarMap,
}) => {
  const meta = VIEW_META[view];
  const Icon = meta.icon;
  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const mockForWeek =
    focusedMockWeek !== null
      ? run.weeks.find((w) => w.week === focusedMockWeek)?.mock_exam ?? null
      : weekRec.mock_exam;

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center px-4 py-20 bg-[#0d0a08]/68 backdrop-blur-xs"
      onClick={view === 'starmap' ? onCloseStarMap : undefined}
    >
      <div
        role="region"
        aria-label={meta.title}
        className="spire-panel rounded-xl w-full max-w-[640px] p-5 text-[#f3ede2]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#d4aa5c]/30 pb-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-[#d4aa5c]/15 border border-[#d4aa5c]/40 text-[#d4aa5c]">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-mono text-[#d4aa5c]">{meta.issueRef} · 槽位已就绪</div>
              <h2 className="mt-0.5 text-base font-bold text-[#f3ede2]">{meta.title}</h2>
            </div>
          </div>

          {view === 'starmap' && onCloseStarMap ? (
            <button
              type="button"
              onClick={onCloseStarMap}
              aria-label="关闭知识星图占位弹窗"
              className="p-1.5 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/30 text-[#f3ede2]/80"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        <p className="mt-3 text-xs sm:text-sm text-[#f3ede2]/85 leading-relaxed">{meta.subtitle}</p>

        {/* Live Wired Data Diagnostics */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-2.5">
            <div className="text-[10px] text-[#f3ede2]/60">当前实况局</div>
            <div className="mt-0.5 font-semibold text-[#d4aa5c] truncate">{run.profile_name}</div>
            <div className="text-[10px] font-mono text-[#f3ede2]/65">
              {currentStep > run.weeks.length ? 'Final' : `W${weekRec.week}/40`} · 胜率{' '}
              {formatWinRatePct(weekRec.monte_carlo.win_rate)}
            </div>
          </div>

          <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-2.5">
            <div className="text-[10px] text-[#f3ede2]/60">静态知识与院校库</div>
            <div className="mt-0.5 font-mono font-bold text-[#f3ede2]">
              {catalogs.cards.length || Object.keys(weekRec.node_states).length} 考点 ·{' '}
              {catalogs.schools.length} 校
            </div>
            <div className="text-[10px] text-[#f3ede2]/65 truncate">
              {schoolCutoff.school_name}
            </div>
          </div>

          <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-2.5 col-span-2 sm:col-span-1">
            <div className="text-[10px] text-[#f3ede2]/60">
              {view === 'exam' ? '待检视试卷焦点' : view === 'arena' ? '可用对战局数' : '图谱 / 事件状态'}
            </div>
            <div className="mt-0.5 font-mono font-bold text-emerald-300 truncate">
              {view === 'exam'
                ? mockForWeek
                  ? mockForWeek.title
                  : '2026 初试 11408 全真卷'
                : view === 'arena'
                  ? `${manifestCount} 局已接入列表`
                  : `${weekRec.unlocked_count}/78 已解锁 · ${catalogs.events.length} 事件`}
            </div>
            <div className="text-[10px] text-[#f3ede2]/65">Wave 2 组件可直接挂载至此视图槽位</div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          {view === 'starmap' && onCloseStarMap ? (
            <button
              type="button"
              onClick={onCloseStarMap}
              className="px-3.5 py-1.5 rounded-md bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] text-xs font-bold transition-colors"
            >
              返回 40 周演播桌面
            </button>
          ) : (
            <button
              type="button"
              onClick={onBackToReplay}
              className="px-3.5 py-1.5 rounded-md bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回 40 周演播</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
