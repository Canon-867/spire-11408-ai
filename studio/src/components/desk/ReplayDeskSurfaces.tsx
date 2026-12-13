import React from 'react';
import {
  ACT_SHORT_LABELS,
  formatRouteDisplay,
  formatWinRatePct,
  SUBJECT_LABELS,
  SUBJECT_MAX_SCORES,
  SUBJECT_ORDER,
} from '../../lib/formatters';
import type { CompactRunLog } from '../../types/schema';

export interface ReplayDeskSurfacesProps {
  run: CompactRunLog;
  currentStep: number;
}

export const AdmissionCardSurface: React.FC<ReplayDeskSurfacesProps> = ({ run, currentStep }) => {
  const isFinal = currentStep > run.weeks.length;
  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const route = formatRouteDisplay(weekRec.active_math1_route);
  const unlocked = isFinal ? run.summary.cards_unlocked : weekRec.unlocked_count;
  const pct = Math.min(100, Math.round((unlocked / 78) * 100));

  return (
    <div className="w-full h-full px-3.5 py-2.5 exam-serif text-[#1e1d1b] flex flex-col justify-between">
      <div className="border-b border-[#3a3630] pb-1 flex items-baseline justify-between">
        <span className="text-sm font-bold tracking-wider">准考证</span>
        <span className="text-[11px] font-mono opacity-85">11408 · 演播</span>
      </div>
      <div className="space-y-0.5 text-xs leading-tight">
        <div className="flex justify-between gap-1">
          <span className="opacity-70 shrink-0">路线</span>
          <span className="font-bold truncate">{route.shortLabel}</span>
        </div>
        <div className="flex justify-between">
          <span className="opacity-70">阶段</span>
          <span className="font-bold">
            {ACT_SHORT_LABELS[isFinal ? 'final_exam' : weekRec.act]}
          </span>
        </div>
      </div>
      <div className="pt-1 border-t border-dashed border-[#57524a] space-y-1 font-sans">
        <div className="flex justify-between text-[11px] font-mono">
          <span className="font-bold">卡池 {unlocked}/78</span>
          <span>R {(weekRec.mean_r_unlocked * 100).toFixed(0)}%</span>
        </div>
        <div className="h-1.5 w-full bg-black/15 rounded-xs overflow-hidden">
          <div className="h-full bg-[#1e293b] transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
};

export const ScratchPadSurface: React.FC<ReplayDeskSurfacesProps> = ({ run, currentStep }) => {
  const isFinal = currentStep > run.weeks.length;
  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const eventObj = weekRec.event ?? weekRec.events?.[0] ?? null;

  const lines: string[] = [];
  if (isFinal) {
    lines.push(`初试总分 ${run.final_exam.total_score.toFixed(1)} / 500`);
    lines.push(`数一 ${run.final_exam.subject_scores.math1} · 408 ${run.final_exam.subject_scores.cs408}`);
    lines.push(`英语 ${run.final_exam.subject_scores.eng1} · 政治 ${run.final_exam.subject_scores.politics}`);
    lines.push(run.final_exam.admitted ? '✓ 拟录取达线！' : '✗ 复试线差一步');
  } else {
    lines.push(`W${weekRec.week} 投入 ${weekRec.hours_allocated.toFixed(1)}h (累 ${weekRec.hours_cumulative.toFixed(0)}h)`);
    weekRec.actions.slice(0, 4).forEach((a) => {
      lines.push(`· ${a.note.slice(0, 22)}${a.note.length > 22 ? '…' : ''}`);
    });
    if (weekRec.route_switch) {
      lines.push(`⚑ 换轨: ×${weekRec.route_switch.efficiency_multiplier.toFixed(2)}`);
    }
    if (eventObj) {
      lines.push(`? 事件: ${eventObj.title.slice(0, 16)}`);
    }
    if (weekRec.mock_exam) {
      lines.push(`◆ 模考 ${weekRec.mock_exam.awarded_score}/${weekRec.mock_exam.max_score}`);
    }
  }

  return (
    <div className="w-full h-full px-3 pt-4 pb-16 handwrite text-[#17284a] text-xs leading-[1.6] overflow-hidden">
      <div className="opacity-55 font-sans text-[11px] border-b border-black/15 pb-0.5 mb-1.5">
        演草纸 · 备考周记
      </div>
      <div className="space-y-1.5">
        {lines.map((l, i) => (
          <div key={i} className="ink-appear">
            {l}
          </div>
        ))}
      </div>
    </div>
  );
};

export const StopwatchLcdSurface: React.FC<ReplayDeskSurfacesProps> = ({ run, currentStep }) => {
  const isFinal = currentStep > run.weeks.length;
  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const san = isFinal ? run.summary.final_san : weekRec.san;

  return (
    <div className="w-full h-full flex flex-col items-center justify-center text-[#162016] lcd-digits">
      <div className="text-[19px] font-bold leading-none tabular-nums">
        {isFinal ? 'FINAL' : `W${String(weekRec.week).padStart(2, '0')}:${run.weeks.length}`}
      </div>
      <div className="text-[10px] font-bold leading-tight mt-0.5 opacity-85 tabular-nums">
        SAN {Math.round(san)} · {Math.round(weekRec.hours_cumulative)}h
      </div>
    </div>
  );
};

export const WeeklyPaperSurface: React.FC<ReplayDeskSurfacesProps> = ({ run, currentStep }) => {
  const isFinal = currentStep > run.weeks.length;
  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const mc = weekRec.monte_carlo;
  const mockRecords = run.weeks.filter((w) => w.mock_exam !== null);

  return (
    <div className="w-full h-full flex exam-serif text-[#181715] pointer-events-none">
      {/* Left Binding Seal */}
      <div className="w-9 shrink-0 border-r border-dashed border-[#44403a] flex flex-col items-center justify-between py-8 opacity-70">
        <span className="seal-vertical text-xs">考生编号</span>
        <span className="seal-vertical text-xs font-bold">密封线内不准答题</span>
        <span className="seal-vertical text-xs">装订线</span>
      </div>

      {/* Physical A3 Two-Column Spread */}
      <div className="flex-1 grid grid-cols-2 gap-8 px-5 py-4 min-w-0 h-full">
        {/* Left Page: 40-Week Syllabus & Subject Snapshot */}
        <div className="flex flex-col justify-between h-full min-w-0 pr-1">
          <div>
            <div className="text-center border-b border-[#26231e] pb-1.5 mb-3">
              <div className="text-xs tracking-[0.22em] opacity-75">
                2026年全国硕士研究生招生考试（11408 演播档）
              </div>
              <div className="text-base font-bold tracking-wider mt-0.5">
                {run.target_school_name}
              </div>
              <div className="text-xs opacity-75 mt-0.5">
                流派：{run.profile_name} · 种子 #{run.seed}
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="font-bold border-b border-black/15 pb-1">
                {isFinal
                  ? '一、初试四科实得卷面成绩'
                  : `一、第 ${weekRec.week} 周四科预期得分与单科过线率`}
              </div>
              <div className="space-y-2">
                {SUBJECT_ORDER.map((subj) => {
                  const score = isFinal
                    ? run.final_exam.subject_scores[subj]
                    : mc.subject_means[subj];
                  const passRate = mc.single_pass_rates[subj] ?? 0;
                  return (
                    <div
                      key={subj}
                      className="flex items-center justify-between border-b border-dotted border-black/20 pb-1"
                    >
                      <span className="font-semibold">
                        {SUBJECT_LABELS[subj]}（满分 {SUBJECT_MAX_SCORES[subj]}）
                      </span>
                      <span className="font-mono">
                        <strong>{score.toFixed(1)}</strong> ·{' '}
                        {isFinal
                          ? score >= run.final_exam.single_cutoffs[subj]
                            ? '过线 ✓'
                            : '未过线 ✗'
                          : `过线率 ${formatWinRatePct(passRate)}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="border-t border-dashed border-[#4c463d] pt-2 text-xs text-[#2d2924] flex justify-between">
            <span>
              {isFinal
                ? `总分 ${run.final_exam.total_score.toFixed(1)} / 500`
                : `P50 预测总分 ${mc.p50.toFixed(1)}（P10 ${mc.p10.toFixed(0)} ~ P90 ${mc.p90.toFixed(0)}）`}
            </span>
            <span className="font-mono">胜率 {formatWinRatePct(mc.win_rate)}</span>
          </div>
        </div>

        {/* Right Page: 6-Mock Calibration Trajectory & Notes */}
        <div className="flex flex-col justify-between h-full min-w-0 pl-1">
          <div>
            <div className="flex items-baseline justify-between border-b-2 border-[#26231e] pb-1 mb-3">
              <span className="text-sm font-bold tracking-wider">阶段模考与贝叶斯校准记录</span>
              <span className="handwrite text-base font-bold text-[#991b1b]">
                {isFinal ? `${run.final_exam.total_score.toFixed(1)} 分` : `W${weekRec.week}`}
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              {mockRecords.map((w) => {
                const mk = w.mock_exam!;
                const reached = isFinal || w.week <= weekRec.week;
                return (
                  <div
                    key={w.week}
                    className={`flex items-center justify-between border-b border-black/15 pb-1 ${
                      reached ? 'opacity-95' : 'opacity-30'
                    }`}
                  >
                    <span className="truncate pr-2">
                      <strong>W{w.week}</strong> · {mk.title}
                    </span>
                    <span className="font-mono shrink-0">
                      {reached ? (
                        <strong className="text-[#17284a]">
                          {mk.awarded_score.toFixed(0)}/{mk.max_score.toFixed(0)}
                        </strong>
                      ) : (
                        '待开考'
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border border-[#3a3630]/50 p-2.5 bg-black/[0.015] text-xs space-y-1">
            <div className="font-bold">考场手记</div>
            <div className="handwrite text-[#17284a] leading-relaxed">
              {isFinal ? run.summary.highlights[0] ?? '完成 40 周征程。' : weekRec.monologue}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
