import React from 'react';
import { ChevronLeft, ChevronRight, Flag, Pause, Play } from 'lucide-react';
import { formatWinRatePct } from '../../lib/formatters';
import type { CompactRunLog } from '../../types/schema';

export type PlaybackSpeed = 1 | 2 | 4;

export interface TimelineDockProps {
  run: CompactRunLog;
  currentStep: number; // 1..40 or 41 (Final)
  isPlaying: boolean;
  speed: PlaybackSpeed;
  hideMonologuePill?: boolean;
  onTogglePlay: () => void;
  onChangeSpeed: (speed: PlaybackSpeed) => void;
  onSelectStep: (step: number) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
}

const SPEEDS: PlaybackSpeed[] = [1, 2, 4];

export const TimelineDock: React.FC<TimelineDockProps> = ({
  run,
  currentStep,
  isPlaying,
  speed,
  hideMonologuePill = false,
  onTogglePlay,
  onChangeSpeed,
  onSelectStep,
  onPrevStep,
  onNextStep,
}) => {
  const totalWeeks = run.weeks.length;
  const finalStep = totalWeeks + 1;
  const isFinal = currentStep > totalWeeks;
  const activeWeek = run.weeks[Math.min(totalWeeks - 1, Math.max(0, currentStep - 1))];

  const hasMock = !isFinal && activeWeek.mock_exam !== null;
  const mockResidual = activeWeek.mock_exam?.calibration?.residual ?? 0;
  const hasSwitch = !isFinal && activeWeek.route_switch !== null;
  const activeEvent = !isFinal ? (activeWeek.event ?? activeWeek.events?.[0] ?? null) : null;
  const isLowSanShock = !isFinal && activeWeek.san < 50;

  let monologueTone = 'border-[#d4aa5c]/25 bg-[#0d0a08]/80 text-[#f3ede2]/95';
  let tagBadge: { text: string; cls: string } | null = null;

  if (isFinal) {
    monologueTone = run.final_exam.admitted
      ? 'border-emerald-500/45 bg-[#0c1812]/85 text-emerald-100'
      : 'border-[#dc2626]/50 bg-[#1a0d0d]/85 text-red-100';
    tagBadge = {
      text: run.final_exam.admitted ? '初试捷报' : '终局复盘',
      cls: run.final_exam.admitted
        ? 'bg-emerald-900/70 text-emerald-200 border-emerald-500/40'
        : 'bg-red-900/70 text-red-200 border-red-500/40',
    };
  } else if (hasSwitch) {
    monologueTone = 'border-[#d4aa5c]/65 bg-[#1d150c]/88 text-[#f3ede2]';
    tagBadge = {
      text: '⚑ 换轨时刻',
      cls: 'bg-[#d4aa5c]/20 text-[#d4aa5c] border-[#d4aa5c]/50',
    };
  } else if (hasMock && (mockResidual <= -6 || isLowSanShock)) {
    monologueTone = 'border-[#dc2626]/55 bg-[#1b0e0d]/88 text-red-100';
    tagBadge = {
      text: '◆ 模考震荡',
      cls: 'bg-red-900/75 text-red-200 border-red-500/45',
    };
  } else if (hasMock) {
    monologueTone = 'border-emerald-500/45 bg-[#0e1713]/88 text-emerald-50';
    tagBadge = {
      text: '◆ 阶段模考',
      cls: 'bg-emerald-900/70 text-emerald-200 border-emerald-500/40',
    };
  } else if (activeEvent) {
    monologueTone = 'border-[#d4aa5c]/55 bg-[#1a140d]/88 text-[#f3ede2]';
    tagBadge = {
      text: '? 随机事件',
      cls: 'bg-[#d4aa5c]/20 text-[#d4aa5c] border-[#d4aa5c]/45',
    };
  }

  const monologueText = isFinal
    ? (run.summary.highlights[run.summary.highlights.length - 1] ??
      `11408 初试总分 ${run.final_exam.total_score.toFixed(1)} 分（数学一 ${run.final_exam.subject_scores.math1} / 408 ${run.final_exam.subject_scores.cs408}）。`)
    : activeWeek.monologue;

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(speed);
    onChangeSpeed(SPEEDS[(idx + 1) % SPEEDS.length]);
  };

  return (
    <footer className="spire-dock absolute inset-x-0 bottom-0 z-30 px-3 pt-2.5 pb-2 select-none">
      {/* Restrained Single-Line Inner Monologue Subtitle Pill */}
      {!hideMonologuePill && (
        <div className="max-w-4xl mx-auto flex justify-center mb-1.5">
          <div
            title={monologueText}
            className={`inline-flex items-center gap-2 max-w-full px-3.5 py-1 rounded-md border text-xs transition-colors ${monologueTone}`}
          >
            {tagBadge && (
              <span
                className={`shrink-0 px-1.5 py-0.5 rounded-xs border text-[11px] font-semibold ${tagBadge.cls}`}
              >
                {tagBadge.text}
              </span>
            )}
            <span className="truncate font-medium tracking-wide">{monologueText}</span>
          </div>
        </div>
      )}

      {/* Compact 40-Week + Final Timeline Scrubber Bar */}
      <div className="max-w-6xl mx-auto rounded-lg bg-[#15110d]/92 border border-[#d4aa5c]/30 px-3 py-2 flex items-center gap-2.5 text-xs">
        {/* Playback Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onPrevStep}
            disabled={currentStep <= 1}
            aria-label="上一周"
            className="p-1.5 rounded bg-[#1e1812] hover:bg-[#2a2119] border border-[#d4aa5c]/25 text-[#f3ede2] disabled:opacity-35"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? '暂停演播' : '播放演播'}
            className="px-2.5 py-1 rounded bg-[#d4aa5c]/20 hover:bg-[#d4aa5c]/30 border border-[#d4aa5c]/55 text-[#d4aa5c] font-semibold flex items-center gap-1 transition-colors"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? '暂停' : '播放'}</span>
          </button>

          <button
            type="button"
            onClick={onNextStep}
            disabled={currentStep >= finalStep}
            aria-label="下一周"
            className="p-1.5 rounded bg-[#1e1812] hover:bg-[#2a2119] border border-[#d4aa5c]/25 text-[#f3ede2] disabled:opacity-35"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={cycleSpeed}
            aria-label="切换播放倍速"
            className="px-2 py-1 rounded bg-[#1e1812] hover:bg-[#2a2119] border border-[#d4aa5c]/25 font-mono text-[#f3ede2]/90 tabular-nums"
          >
            {speed}x
          </button>
        </div>

        {/* Act Quick Jump Pills */}
        <div className="hidden md:flex items-center gap-1 shrink-0 border-l border-[#d4aa5c]/20 pl-2.5">
          {[
            { label: 'Act I', step: 1, active: currentStep >= 1 && currentStep <= 16 },
            { label: 'Act II', step: 17, active: currentStep >= 17 && currentStep <= 30 },
            { label: 'Act III', step: 31, active: currentStep >= 31 && currentStep <= totalWeeks },
            { label: 'Final', step: finalStep, active: currentStep === finalStep },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() => onSelectStep(btn.step)}
              className={`px-2 py-0.5 rounded-xs font-mono text-[11px] transition-colors ${
                btn.active
                  ? 'bg-[#d4aa5c]/25 text-[#d4aa5c] border border-[#d4aa5c]/50 font-bold'
                  : 'bg-[#1b1510] text-[#f3ede2]/65 hover:text-[#f3ede2] border border-[#d4aa5c]/15'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {/* 40-Week + Final Interactive Scrubber Rail with Mock/Event/Switch Markers */}
        <div className="flex-1 min-w-0 flex items-center gap-0.5 px-1" role="group" aria-label="40周时间轴刻度">
          {run.weeks.map((w) => {
            const isSelected = currentStep === w.week;
            const isPast = w.week <= currentStep;
            const wkMock = w.mock_exam !== null;
            const wkSwitch = w.route_switch !== null;
            const wkEvent = Boolean(w.event || (w.events && w.events.length > 0));

            const tooltipParts = [
              `W${w.week}`,
              `胜率 ${formatWinRatePct(w.monte_carlo.win_rate)}`,
              `SAN ${Math.round(w.san)}`,
            ];
            if (wkMock) tooltipParts.push(`◆ 模考 ${w.mock_exam!.awarded_score}/${w.mock_exam!.max_score}`);
            if (wkSwitch) tooltipParts.push('⚑ 换轨');
            if (wkEvent) {
              const ev = w.event ?? w.events?.[0];
              const monthTag = ev?.calendar_month ? `[${ev.calendar_month}] ` : '';
              tooltipParts.push(`? ${monthTag}${ev?.title ?? ''}`);
            }

            return (
              <button
                key={w.week}
                type="button"
                onClick={() => onSelectStep(w.week)}
                title={tooltipParts.join(' · ')}
                aria-label={`跳转到第 ${w.week} 周`}
                className="relative flex-1 h-6 flex flex-col items-center justify-center group"
              >
                {/* Top Marker: Route Switch Flag or ? Event Dot */}
                <span className="h-2.5 flex items-center justify-center leading-none">
                  {wkSwitch ? (
                    <Flag className="w-2.5 h-2.5 text-[#d4aa5c]" />
                  ) : wkEvent ? (
                    <span className="text-[9px] font-bold text-[#d4aa5c]">?</span>
                  ) : null}
                </span>

                {/* Track segment */}
                <span
                  className={`w-full h-1.5 rounded-xs transition-colors ${
                    isSelected
                      ? 'bg-[#f3ede2]'
                      : isPast
                        ? 'bg-[#d4aa5c]/75 group-hover:bg-[#d4aa5c]'
                        : 'bg-[#2c241c] group-hover:bg-[#3f3327]'
                  }`}
                />

                {/* Bottom / Overlay Diamond Marker for Mini-Mock */}
                {wkMock && (
                  <span
                    className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border border-[#0d0a08] ${
                      isSelected
                        ? 'bg-emerald-300'
                        : isPast
                          ? 'bg-[#d4aa5c]'
                          : 'bg-[#786545]'
                    }`}
                  />
                )}
              </button>
            );
          })}

          {/* Final Exam Boss Node */}
          <button
            type="button"
            onClick={() => onSelectStep(finalStep)}
            title={`Final 11408 初试 · 总分 ${run.final_exam.total_score.toFixed(1)} (${run.final_exam.admitted ? '过线' : '未过线'})`}
            aria-label="跳转到 Final 初试结算"
            className={`ml-1 shrink-0 px-2 py-0.5 rounded-xs font-mono text-[10px] font-bold border transition-colors ${
              isFinal
                ? 'bg-[#d4aa5c] text-[#0d0a08] border-[#f3ede2]'
                : 'bg-[#1d1711] text-[#d4aa5c] border-[#d4aa5c]/40 hover:bg-[#2a2017]'
            }`}
          >
            终局
          </button>
        </div>

        {/* Accessible Range Sync Label */}
        <div className="hidden sm:block shrink-0 font-mono text-[10px] text-[#f3ede2]/65 tabular-nums pl-1">
          {isFinal ? 'FINAL' : `W${String(activeWeek.week).padStart(2, '0')}/${totalWeeks}`}
        </div>
      </div>
    </footer>
  );
};
