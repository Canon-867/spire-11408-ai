import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Download, FileText, Image as ImageIcon } from 'lucide-react';
import type { StudioSlotContext } from '../../App';
import {
  generateBattleReportMarkdown,
  renderBattleReportCanvas,
} from '../../lib/reportCanvas';

export interface BattleReportViewProps {
  ctx: StudioSlotContext;
}

export const BattleReportView: React.FC<BattleReportViewProps> = ({ ctx }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tab, setTab] = useState<'poster' | 'markdown'>('poster');
  const [copied, setCopied] = useState(false);

  const markdown = useMemo(
    () => generateBattleReportMarkdown(ctx.run, ctx.schoolCutoff),
    [ctx.run, ctx.schoolCutoff]
  );

  useEffect(() => {
    if (tab !== 'poster') return;
    if (!canvasRef.current) return;
    renderBattleReportCanvas(canvasRef.current, ctx.run, ctx.schoolCutoff);
  }, [tab, ctx.run, ctx.schoolCutoff]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderBattleReportCanvas(canvas, ctx.run, ctx.schoolCutoff);
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${ctx.run.run_id}_battle_report.png`;
    a.click();
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ctx.run.run_id}_battle_report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center px-3 sm:px-5 pt-[88px] pb-[84px] bg-[#0d0a08]/76 backdrop-blur-xs">
      <div
        role="region"
        aria-label="40 周战报与高清分享导出"
        className="spire-panel rounded-xl w-full h-full max-w-[1260px] flex flex-col overflow-hidden text-[#f3ede2]"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#d4aa5c]/30 bg-[#0d0a08]/85 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-[#d4aa5c]/15 border border-[#d4aa5c]/40 text-[#d4aa5c]">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#f3ede2]">
                40 周战报与高清分享导出（Battle Report · #14）
              </h2>
              <div className="text-[11px] text-[#f3ede2]/65">
                {ctx.run.profile_name} · {ctx.schoolCutoff.school_name} · 总分{' '}
                {ctx.run.final_exam.total_score.toFixed(1)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex rounded-md bg-[#18130e] border border-[#d4aa5c]/25 p-0.5">
              <button
                type="button"
                onClick={() => setTab('poster')}
                className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 ${
                  tab === 'poster'
                    ? 'bg-[#d4aa5c] text-[#0d0a08]'
                    : 'text-[#f3ede2]/75 hover:text-[#f3ede2]'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                高清战报图
              </button>
              <button
                type="button"
                onClick={() => setTab('markdown')}
                className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 ${
                  tab === 'markdown'
                    ? 'bg-[#d4aa5c] text-[#0d0a08]'
                    : 'text-[#f3ede2]/75 hover:text-[#f3ede2]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Markdown 战报
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadPng}
              className="px-2.5 py-1.5 rounded bg-emerald-900/70 hover:bg-emerald-800/80 border border-emerald-500/45 text-emerald-200 text-xs font-semibold flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              下载高清 PNG
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMarkdown()}
              className="px-2.5 py-1.5 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/35 text-[#f3ede2] text-xs font-semibold flex items-center gap-1"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? '已复制 MD' : '复制 Markdown'}
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="px-2.5 py-1.5 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/35 text-[#d4aa5c] text-xs font-semibold flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              下载 .md
            </button>
            <button
              type="button"
              onClick={() => ctx.onChangeViewMode('replay')}
              className="px-2.5 py-1.5 rounded bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] text-xs font-bold flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              返回演播
            </button>
          </div>
        </div>

        {/* Content Preview */}
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 bg-[#0b0806]">
          {tab === 'poster' ? (
            <div className="flex flex-col items-center">
              <canvas
                ref={canvasRef}
                className="w-full max-w-[660px] h-auto rounded-lg shadow-2xl border border-[#d4aa5c]/30"
              />
            </div>
          ) : (
            <pre className="max-w-[920px] mx-auto rounded-xl bg-[#15110d] border border-[#d4aa5c]/25 p-5 text-xs font-mono leading-relaxed text-[#f3ede2]/90 whitespace-pre-wrap">
              {markdown}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
