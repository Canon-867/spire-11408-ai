import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileCheck2,
  Flag,
  HelpCircle,
  Map as MapIcon,
  Play,
  Sparkles,
} from 'lucide-react';
import type { StudioSlotContext } from '../../App';
import {
  ACT_LABELS,
  formatRouteDisplay,
  formatWinRatePct,
} from '../../lib/formatters';
import type { Act } from '../../types/schema';

export interface LinearProgressMapViewProps {
  ctx: StudioSlotContext;
  onInspectMock?: (week: number) => void;
  onInspectFinal?: () => void;
}

interface TrailNodeMeta {
  step: number; // 1..40 for weeks, 41 for Final
  label: string;
  act: Act;
  isFinal: boolean;
  isMock: boolean;
  isEvent: boolean;
  isSwitch: boolean;
  mockScore?: number;
  mockTitle?: string;
  eventTitle?: string;
  eventPeriod?: string;
  switchLabel?: string;
  winRate: number;
  san: number;
  p50: number;
  hoursCum: number;
  unlockedCount: number;
  monologue: string;
}

export const LinearProgressMapView: React.FC<LinearProgressMapViewProps> = ({
  ctx,
  onInspectMock,
  onInspectFinal,
}) => {
  const { run, currentStep } = ctx;
  const totalSteps = run.weeks.length + 1;
  const [selectedStep, setSelectedStep] = useState<number>(currentStep);
  const activeNodeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setSelectedStep(currentStep);
  }, [currentStep]);

  useEffect(() => {
    if (activeNodeRef.current && typeof activeNodeRef.current.scrollIntoView === 'function') {
      activeNodeRef.current.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
  }, [currentStep]);

  const trailNodes = useMemo<TrailNodeMeta[]>(() => {
    const nodes: TrailNodeMeta[] = run.weeks.map((w) => {
      const ev = w.event ?? w.events?.[0];
      return {
        step: w.week,
        label: `W${w.week}`,
        act: w.act,
        isFinal: false,
        isMock: Boolean(w.mock_exam),
        isEvent: Boolean(ev),
        isSwitch: Boolean(w.route_switch),
        mockScore: w.mock_exam?.awarded_score,
        mockTitle: w.mock_exam?.title,
        eventTitle: ev?.title,
        eventPeriod: ev?.period_label ?? ev?.calendar_month ?? undefined,
        switchLabel: w.route_switch ? formatRouteDisplay(w.route_switch.to_route).shortLabel : undefined,
        winRate: w.monte_carlo.win_rate,
        san: w.san,
        p50: w.monte_carlo.p50,
        hoursCum: w.hours_cumulative,
        unlockedCount: w.unlocked_count,
        monologue: w.monologue,
      };
    });

    nodes.push({
      step: totalSteps,
      label: '初试',
      act: 'final_exam',
      isFinal: true,
      isMock: true,
      isEvent: false,
      isSwitch: false,
      mockScore: run.final_exam.total_score,
      mockTitle: '2026 全国 11408 初试统考',
      winRate: run.summary.admitted ? 1 : 0,
      san: run.summary.final_san,
      p50: run.final_exam.total_score,
      hoursCum: run.summary.total_hours_spent,
      unlockedCount: run.summary.cards_unlocked,
      monologue: run.final_exam.admitted
        ? `初试总分 ${run.final_exam.total_score.toFixed(1)} 过线拟录取！`
        : `初试总分 ${run.final_exam.total_score.toFixed(1)}（目标线 ${run.final_exam.target_total_cutoff.toFixed(1)}），复盘再战。`,
    });

    return nodes;
  }, [run, totalSteps]);

  const selectedNode =
    trailNodes.find((n) => n.step === selectedStep) ?? trailNodes[trailNodes.length - 1];
  const progressPct = Math.round((Math.min(currentStep, totalSteps) / totalSteps) * 100);

  // SVG serpentine coordinates
  const svgW = 1480;
  const svgH = 228;
  const nodePos = (step: number) => {
    const x = 44 + ((step - 1) / Math.max(1, totalSteps - 1)) * (svgW - 88);
    const y = 114 + Math.sin((step - 1) * 0.42) * 44;
    return { x, y };
  };

  const completedPoints = trailNodes
    .filter((n) => n.step <= currentStep)
    .map((n) => {
      const p = nodePos(n.step);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  const futurePoints = trailNodes
    .filter((n) => n.step >= currentStep)
    .map((n) => {
      const p = nodePos(n.step);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center px-3 sm:px-5 pt-[88px] pb-[84px] bg-[#0d0a08]/76 backdrop-blur-xs">
      <div
        role="region"
        aria-label="40周线性进度地图"
        className="spire-panel rounded-xl w-full h-full max-w-[1360px] flex flex-col overflow-hidden text-[#f3ede2]"
      >
        {/* Header Bar */}
        <div className="px-4 py-2.5 border-b border-[#d4aa5c]/30 bg-[#0d0a08]/90 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-[#d4aa5c]/15 border border-[#d4aa5c]/40 text-[#d4aa5c]">
              <MapIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#f3ede2]">
                {run.weeks.length} 周线性征程进度地图（Inscryption 羊皮卷轴路线）
              </h2>
              <div className="text-[11px] text-[#f3ede2]/70 font-mono">
                当前进度：{currentStep > run.weeks.length ? 'Final 初试终局' : `W${currentStep}/${run.weeks.length}`}（{progressPct}%） ·{' '}
                {run.profile_name}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={currentStep <= 1}
              onClick={() => {
                const prev = Math.max(1, currentStep - 1);
                ctx.onSelectStep(prev);
                setSelectedStep(prev);
              }}
              className="px-2.5 py-1 rounded bg-[#18130e] hover:bg-[#261e16] disabled:opacity-40 border border-[#d4aa5c]/35 text-xs flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              后退一步
            </button>
            <button
              type="button"
              disabled={currentStep >= totalSteps}
              onClick={() => {
                const next = Math.min(totalSteps, currentStep + 1);
                ctx.onSelectStep(next);
                setSelectedStep(next);
              }}
              className="px-2.5 py-1 rounded bg-[#18130e] hover:bg-[#261e16] disabled:opacity-40 border border-[#d4aa5c]/35 text-xs flex items-center gap-1"
            >
              前进一步
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => ctx.onChangeViewMode('replay')}
              className="px-3 py-1.5 rounded-md bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] text-xs font-bold flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              返回 3D 考桌
            </button>
          </div>
        </div>

        {/* Center Parchment Scroll Map */}
        <div className="flex-1 min-h-0 flex flex-col justify-between p-3 sm:p-4 gap-3 overflow-y-auto thin-scroll">
          <div className="relative rounded-xl border-2 border-[#4e3823] shadow-2xl overflow-hidden shrink-0">
            {/* Generated Inscryption Parchment Background */}
            <div
              className="relative w-full overflow-x-auto thin-scroll"
              style={{
                backgroundImage: `linear-gradient(rgba(235, 217, 182, 0.72), rgba(226, 204, 164, 0.78)), url('/assets/art/parchment_map_tex.webp')`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              {/* Act Phase Strip */}
              {(() => {
                const totalW = Math.max(1, run.weeks.length);
                const act1End = Math.round(totalW * 0.4);
                const act2End = Math.round(totalW * 0.75);
                return (
                  <div className="min-w-[1480px] flex border-b border-[#4a3520]/30 bg-[#3a2817]/10 text-[11px] font-bold text-[#2f2012] exam-serif">
                    <div
                      style={{ flex: act1End }}
                      className="px-4 py-1.5 border-r border-dashed border-[#4a3520]/35"
                    >
                      Act I · 基础奠基（W1–W{act1End}）
                    </div>
                    <div
                      style={{ flex: Math.max(1, act2End - act1End) }}
                      className="px-4 py-1.5 border-r border-dashed border-[#4a3520]/35"
                    >
                      Act II · 强化突击（W{act1End + 1}–W{act2End}）
                    </div>
                    <div
                      style={{ flex: Math.max(1, totalW - act2End) }}
                      className="px-4 py-1.5 border-r border-dashed border-[#4a3520]/35"
                    >
                      Act III · 冲刺押题（W{act2End + 1}–W{totalW}）
                    </div>
                    <div className="w-12 px-1 py-1.5 text-center text-[#991b1b]">终局</div>
                  </div>
                );
              })()}

              {/* Scrollable Trail Canvas */}
              <div className="relative w-[1480px] h-[228px]">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  {futurePoints && (
                    <polyline
                      fill="none"
                      stroke="rgba(64, 46, 28, 0.35)"
                      strokeWidth={3.5}
                      strokeDasharray="8 6"
                      points={futurePoints}
                    />
                  )}
                  {completedPoints && (
                    <polyline
                      fill="none"
                      stroke="#7f1d1d"
                      strokeWidth={5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={completedPoints}
                    />
                  )}
                </svg>

                {trailNodes.map((node) => {
                  const pos = nodePos(node.step);
                  const isCurrent = node.step === currentStep;
                  const isSelected = node.step === selectedStep;
                  const isCompleted = node.step < currentStep;

                  return (
                    <button
                      key={node.step}
                      ref={isCurrent ? activeNodeRef : undefined}
                      type="button"
                      onClick={() => setSelectedStep(node.step)}
                      aria-label={`地图节点 ${node.label}`}
                      style={{
                        left: `${pos.x}px`,
                        top: `${pos.y}px`,
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 group flex flex-col items-center focus:outline-none`}
                    >
                      {/* Carved Wooden Pawn Token above Current Step */}
                      {isCurrent && (
                        <span
                          data-testid="map-wooden-pawn"
                          className="mb-1 px-1.5 py-0.5 rounded-full bg-[#991b1b] text-[#f5efe4] text-[10px] font-bold shadow-md border border-[#f5d999] animate-bounce whitespace-nowrap"
                        >
                          ♟ 当前
                        </span>
                      )}

                      {/* Node Glyph */}
                      <span
                        className={`flex items-center justify-center rounded-full border-2 transition-transform group-hover:scale-115 ${
                          node.isFinal
                            ? 'w-10 h-10 bg-[#7f1d1d] border-[#f5d999] text-[#f5efe4] shadow-lg'
                            : node.isMock
                              ? 'w-8 h-8 bg-[#991b1b] border-[#291d12] text-[#f5efe4] shadow'
                              : node.isEvent
                                ? 'w-7 h-7 bg-[#b45309] border-[#291d12] text-[#f5efe4]'
                                : node.isSwitch
                                  ? 'w-7 h-7 bg-[#1f4d36] border-[#291d12] text-[#f5efe4]'
                                  : isCompleted
                                    ? 'w-5 h-5 bg-[#2a1e13] border-[#2a1e13] text-[#e8d7b5]'
                                    : 'w-5 h-5 bg-[#e8d7b5] border-[#4e3823] text-[#2a1e13]'
                        } ${isSelected ? 'ring-3 ring-[#d4aa5c] scale-115' : ''}`}
                      >
                        {node.isFinal ? (
                          <Flag className="w-4 h-4" />
                        ) : node.isMock ? (
                          <FileCheck2 className="w-3.5 h-3.5" />
                        ) : node.isEvent ? (
                          <HelpCircle className="w-3.5 h-3.5" />
                        ) : node.isSwitch ? (
                          <Compass className="w-3.5 h-3.5" />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-current" />
                        )}
                      </span>

                      {/* Node Label */}
                      <span
                        className={`mt-1 px-1 rounded text-[10px] font-mono font-bold whitespace-nowrap ${
                          isCurrent || isSelected
                            ? 'bg-[#2a1e13] text-[#f5d999]'
                            : 'text-[#2a1e13]/85'
                        }`}
                      >
                        {node.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Map Legend Strip */}
            <div className="px-4 py-1.5 bg-[#1a130d] border-t border-[#4e3823] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#f3ede2]/80">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#991b1b] inline-block" />
                  阶段模考（火漆印）
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#b45309] inline-block" />
                  ? 随机事件
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1f4d36] inline-block" />
                  数学换轨
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2a1e13] border border-[#d4aa5c] inline-block" />
                  常规备考周
                </span>
              </div>
              <span>可横向滚动或点击任意周次查看档案并同步 3D 桌面进度</span>
            </div>
          </div>

          {/* Selected Node Dossier Card */}
          <div className="rounded-xl bg-[#120d09]/92 border border-[#d4aa5c]/30 p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center">
            <div className="lg:col-span-3">
              <img
                src="/assets/art/event_art_midnight_desk.webp"
                alt="木屋书桌插画"
                className="w-full h-28 object-cover rounded-lg border border-[#d4aa5c]/30"
              />
            </div>

            <div className="lg:col-span-6 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#d4aa5c]/20 border border-[#d4aa5c]/45 text-[#d4aa5c] font-mono font-bold">
                  {selectedNode.isFinal ? 'FINAL · 初试 Boss' : `${selectedNode.label} / 40`}
                </span>
                <span className="text-[#f3ede2]/75 font-semibold">
                  {ACT_LABELS[selectedNode.act]}
                </span>
                {selectedNode.mockTitle && (
                  <span className="px-2 py-0.5 rounded bg-red-950/70 border border-red-500/40 text-red-200 text-[11px]">
                    {selectedNode.mockTitle}（{selectedNode.mockScore?.toFixed(1)} 分）
                  </span>
                )}
                {selectedNode.eventTitle && (
                  <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-500/40 text-amber-200 text-[11px]">
                    {selectedNode.eventPeriod ? `${selectedNode.eventPeriod} · ` : ''}事件：{selectedNode.eventTitle}
                  </span>
                )}
                {selectedNode.switchLabel && (
                  <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 text-[11px]">
                    换轨 → {selectedNode.switchLabel}
                  </span>
                )}
              </div>

              <p className="text-[#f3ede2]/90 leading-relaxed flex items-start gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#d4aa5c] shrink-0 mt-0.5" />
                <span>“{selectedNode.monologue}”</span>
              </p>

              <div className="flex flex-wrap gap-4 font-mono text-[11px] text-[#f3ede2]/70 pt-0.5">
                <span>累计学时：{selectedNode.hoursCum.toFixed(0)}h</span>
                <span>SAN：{Math.round(selectedNode.san)}</span>
                <span>解锁考点：{selectedNode.unlockedCount}/78</span>
                <span>
                  {selectedNode.isFinal ? '总分' : 'P50'}：{selectedNode.p50.toFixed(1)} · 胜率{' '}
                  {formatWinRatePct(selectedNode.winRate)}
                </span>
              </div>
            </div>

            <div className="lg:col-span-3 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  ctx.onSelectStep(selectedNode.step);
                  ctx.onChangeViewMode('replay');
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                同步进度并回放 {selectedNode.label}
              </button>

              {selectedNode.isMock && (
                <button
                  type="button"
                  onClick={() => {
                    ctx.onSelectStep(selectedNode.step);
                    if (selectedNode.isFinal && onInspectFinal) {
                      onInspectFinal();
                    } else if (!selectedNode.isFinal && onInspectMock) {
                      onInspectMock(selectedNode.step);
                    } else {
                      ctx.onChangeViewMode('exam');
                    }
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/45 text-[#d4aa5c] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  在 3D 考桌看本场试卷
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
