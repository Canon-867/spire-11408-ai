import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Eye,
  EyeOff,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import type { ExamDeskSlotRenderResult, StudioSlotContext } from '../../App';
import {
  extractUnifiedExamPayload,
  HANDPLAY_MATH1_QUESTIONS,
  verifyFillAnswer,
  type HandPlayQuestion,
  type UnifiedExamQuestion,
} from '../../lib/irtEngine';
import { ExamAuditDrawer } from './ExamAuditDrawer';

type DeskExamSubMode = 'ai_replay' | 'handplay';

interface HandPlayState {
  mcqAnswers: Record<number, 'A' | 'B' | 'C' | 'D'>;
  fillAnswers: Record<number, string>;
  bigStepChoices: Record<string, string>; // key: `${qNum}-${stepIndex}` -> optionId
  deferredNums: Record<number, boolean>;
  submitted: boolean;
  elapsedSec: number;
  scratchNote: string;
}

const INITIAL_HANDPLAY: HandPlayState = {
  mcqAnswers: {},
  fillAnswers: {},
  bigStepChoices: {},
  deferredNums: {},
  submitted: false,
  elapsedSec: 0,
  scratchNote: '草稿演算：\n1) sin x = x - x^3/6\n2) f(λ)=λ^2-2λ+3\n3) D(2X-Y)=4D(X)+D(Y)',
};

function formatClock(totalMinutes: number): string {
  const clamped = Math.max(0, totalMinutes);
  const mins = Math.floor(clamped);
  const secs = Math.round((clamped - mins) * 60) % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function deterministicChoiceLetter(qNum: number, status: string): 'A' | 'B' | 'C' | 'D' {
  const letters: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
  const offset = status === 'solved' ? 0 : 1;
  return letters[(qNum + offset) % 4];
}

/**
 * Unconditional React hook powering the Exam Desk view (#11).
 * Supports both the real-time 3D desk interactive overlay and 2D projected paper fallback.
 */
export function useExamDeskController(
  ctx: StudioSlotContext,
  active: boolean
): ExamDeskSlotRenderResult {
  const [subMode, setSubMode] = useState<DeskExamSubMode>('ai_replay');
  const [selectedMockWeek, setSelectedMockWeek] = useState<number | null>(ctx.focusedMockWeek);
  const [selectedQNum, setSelectedQNum] = useState<number>(17);
  const [isAuditOpen, setIsAuditOpen] = useState<boolean>(false);
  const [showInteractiveSheet, setShowInteractiveSheet] = useState<boolean>(true);

  // AI Pass-Event playback state
  const [eventIdx, setEventIdx] = useState<number>(-1); // -1 means full exam summary view
  const [isPassPlaying, setIsPassPlaying] = useState<boolean>(false);

  // Interactive Hand-Play state
  const [handPlayQIdx, setHandPlayQIdx] = useState<number>(0);
  const [handPlay, setHandPlay] = useState<HandPlayState>(INITIAL_HANDPLAY);

  // Sync external mock focus whenever user clicks a mock exam from WeekDecisionModal
  useEffect(() => {
    setSelectedMockWeek(ctx.focusedMockWeek);
    setEventIdx(-1);
    setIsPassPlaying(false);
  }, [ctx.focusedMockWeek, ctx.run.run_id]);

  const availableMocks = useMemo(
    () => ctx.run.weeks.filter((w) => w.mock_exam !== null),
    [ctx.run.weeks]
  );

  const examPayload = useMemo(
    () => extractUnifiedExamPayload(ctx.run, selectedMockWeek),
    [ctx.run, selectedMockWeek]
  );

  // Ensure selectedQNum always exists in current paper
  useEffect(() => {
    if (examPayload.questions.length === 0) return;
    if (!examPayload.questions.some((q) => q.num === selectedQNum)) {
      const firstBig = examPayload.questions.find((q) => q.qType === 'big');
      setSelectedQNum(firstBig ? firstBig.num : examPayload.questions[0].num);
    }
  }, [examPayload.questions, selectedQNum]);

  // AI Pass playback ticker
  useEffect(() => {
    if (!active || subMode !== 'ai_replay' || !isPassPlaying) return;
    if (examPayload.passEvents.length === 0) {
      setIsPassPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setEventIdx((prev) => {
        const next = prev + 1;
        if (next >= examPayload.passEvents.length) {
          setIsPassPlaying(false);
          return examPayload.passEvents.length - 1;
        }
        const ev = examPayload.passEvents[next];
        if (ev) setSelectedQNum(ev.q_num);
        return next;
      });
    }, 900);
    return () => window.clearInterval(timer);
  }, [active, subMode, isPassPlaying, examPayload.passEvents]);

  // Hand-play live stopwatch ticker
  useEffect(() => {
    if (!active || subMode !== 'handplay' || handPlay.submitted) return;
    const timer = window.setInterval(() => {
      setHandPlay((prev) => ({ ...prev, elapsedSec: prev.elapsedSec + 1 }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active, subMode, handPlay.submitted]);

  const activeQuestion: UnifiedExamQuestion | null = useMemo(
    () =>
      examPayload.questions.find((q) => q.num === selectedQNum) ??
      examPayload.questions[0] ??
      null,
    [examPayload.questions, selectedQNum]
  );

  const activePassEvent =
    eventIdx >= 0 && eventIdx < examPayload.passEvents.length
      ? examPayload.passEvents[eventIdx]
      : null;

  const activeNodeCard = useMemo(() => {
    if (!activeQuestion) return null;
    return ctx.catalogs.cards.find((c) => c.node_id === activeQuestion.nodeId) ?? null;
  }, [activeQuestion, ctx.catalogs.cards]);

  const activeNodeState = useMemo(() => {
    if (!activeQuestion) return null;
    const wk =
      selectedMockWeek !== null
        ? ctx.run.weeks.find((w) => w.week === selectedMockWeek) ?? ctx.currentWeek
        : ctx.run.weeks[ctx.run.weeks.length - 1];
    return wk?.node_states[activeQuestion.nodeId] ?? null;
  }, [activeQuestion, selectedMockWeek, ctx.run.weeks, ctx.currentWeek]);

  // Compute Hand-play live score breakdown
  const handPlayScore = useMemo(() => {
    let total = 0;
    let max = 0;
    const perQ: Record<number, { awarded: number; max: number; answered: boolean }> = {};

    for (const q of HANDPLAY_MATH1_QUESTIONS) {
      max += q.maxScore;
      let awarded = 0;
      let answered = false;
      if (q.qType === 'mcq') {
        const picked = handPlay.mcqAnswers[q.num];
        answered = Boolean(picked);
        if (picked && picked === q.correctChoice) awarded = q.maxScore;
      } else if (q.qType === 'fill') {
        const val = handPlay.fillAnswers[q.num] ?? '';
        answered = val.trim().length > 0;
        if (q.acceptedAnswers && verifyFillAnswer(val, q.acceptedAnswers)) {
          awarded = q.maxScore;
        }
      } else if (q.qType === 'big' && q.rubricSteps) {
        let anyStep = false;
        for (const step of q.rubricSteps) {
          const pickedOpt = handPlay.bigStepChoices[`${q.num}-${step.stepIndex}`];
          if (pickedOpt) {
            anyStep = true;
            const opt = step.options.find((o) => o.id === pickedOpt);
            if (opt?.correct) awarded += step.points;
          }
        }
        answered = anyStep;
      }
      total += awarded;
      perQ[q.num] = { awarded, max: q.maxScore, answered };
    }

    return { total, max, perQ };
  }, [handPlay]);

  if (!active) {
    return {};
  }

  const currentHpQ: HandPlayQuestion =
    HANDPLAY_MATH1_QUESTIONS[Math.min(HANDPLAY_MATH1_QUESTIONS.length - 1, Math.max(0, handPlayQIdx))];

  const jumpToPass = (targetPass: number) => {
    setIsPassPlaying(false);
    const idx = examPayload.passEvents.findIndex((e) => e.pass_num === targetPass);
    if (idx >= 0) {
      setEventIdx(idx);
      setSelectedQNum(examPayload.passEvents[idx].q_num);
    }
  };

  // --- Surface A: Admission Card (240x150) ---
  const cardSlot = (
    <div className="w-full h-full px-3 py-2 flex flex-col justify-between exam-serif text-[#181715] pointer-events-none select-none">
      <div className="border-b border-[#2b261f] pb-1 flex items-center justify-between">
        <span className="text-[11px] font-bold tracking-widest">准 考 证 · 考场实况</span>
        <span className="text-[9px] font-mono opacity-80">11408</span>
      </div>
      <div className="text-[10px] space-y-0.5 leading-tight">
        <div className="font-bold truncate">
          {subMode === 'handplay' ? '人类手操考生（实战试卷）' : ctx.run.profile_name}
        </div>
        <div className="truncate opacity-80">科目：数学（一）· 180 分钟</div>
        <div className="truncate opacity-80">
          策略：{subMode === 'handplay' ? '自由做题 + 回马枪标记' : examPayload.strategyName}
        </div>
      </div>
      <div className="border-t border-dashed border-[#44403a] pt-1 flex justify-between text-[9.5px] font-mono">
        <span>种子 #{ctx.run.seed}</span>
        <span className="font-bold text-[#991b1b]">
          {subMode === 'handplay'
            ? handPlay.submitted
              ? `${handPlayScore.total}/${handPlayScore.max}`
              : '作答中'
            : `${examPayload.totalAwarded.toFixed(1)}/${examPayload.totalMax}`}
        </span>
      </div>
    </div>
  );

  // --- Surface B: Scratch Pad (210x340) ---
  const scratchSlot = (
    <div className="w-full h-full px-3 py-3 flex flex-col justify-between handwrite text-[#1c1a17] pointer-events-none select-none">
      <div>
        <div className="text-xs font-bold border-b border-[#3a352e]/50 pb-1 mb-2">
          {subMode === 'handplay' ? '草稿演算提示' : '考场草稿 / 止损清单'}
        </div>
        {subMode === 'handplay' ? (
          <div className="space-y-2 text-[12px] leading-snug">
            <div className="font-bold text-[#991b1b]">第 {currentHpQ.num} 题提示：</div>
            <div>{currentHpQ.scratchHint}</div>
            <div className="pt-2 border-t border-dashed border-[#3a352e]/40 text-[11px] whitespace-pre-wrap opacity-85">
              {handPlay.scratchNote}
            </div>
          </div>
        ) : (
          <div className="space-y-1.5 text-[12px] leading-snug">
            {activePassEvent ? (
              <>
                <div className="font-bold text-[#991b1b]">
                  Pass {activePassEvent.pass_num} · Q{activePassEvent.q_num}
                </div>
                <div>{activePassEvent.note}</div>
                <div className="font-mono text-[11px]">
                  {activePassEvent.start_min.toFixed(1)} → {activePassEvent.end_min.toFixed(1)} min
                </div>
              </>
            ) : activeQuestion ? (
              <>
                <div className="font-bold">Q{activeQuestion.num} 验算摘记</div>
                <div className="text-[11px] opacity-85">
                  得分：{activeQuestion.awardedScore.toFixed(1)} / {activeQuestion.maxScore}
                </div>
                {activeQuestion.trapNote && (
                  <div className="text-[#991b1b] text-[11px]">坑点：{activeQuestion.trapNote}</div>
                )}
              </>
            ) : null}
            <div className="pt-2 border-t border-dashed border-[#3a352e]/40 text-[11px] space-y-0.5">
              <div>一轮跳过：{examPayload.deferredCount} 题</div>
              <div>回马枪追回：+{examPayload.comebackRecovered.toFixed(1)} 分</div>
              <div>三轮复查：+{examPayload.reviewRecovered.toFixed(1)} 分</div>
            </div>
          </div>
        )}
      </div>
      <div className="text-[10px] font-mono opacity-65 text-right">
        {subMode === 'handplay' ? 'HAND-PLAY' : '3-PASS TRACE'}
      </div>
    </div>
  );

  // --- Surface C: Digital Stopwatch LCD (112x64) ---
  const remainingMin =
    subMode === 'handplay'
      ? Math.max(0, 35 - handPlay.elapsedSec / 60)
      : activePassEvent
        ? Math.max(0, examPayload.durationMinutes - activePassEvent.end_min)
        : Math.max(0, examPayload.durationMinutes);

  const lcdSlot = (
    <div className="w-full h-full flex flex-col items-center justify-center font-mono text-[#131a15] pointer-events-none select-none leading-none">
      <div className="text-[9px] uppercase tracking-wider opacity-70">
        {subMode === 'handplay' ? 'REM 35M' : activePassEvent ? `PASS ${activePassEvent.pass_num}` : 'EXAM'}
      </div>
      <div className="text-[20px] font-bold tracking-tight mt-0.5">
        {formatClock(remainingMin)}
      </div>
    </div>
  );

  // --- Surface D: Center ~70% Unfolded A3 Exam Booklet + Official Answer Sheet (1040x640) ---
  const mcqs = examPayload.questions.filter((q) => q.qType === 'mcq');
  const fills = examPayload.questions.filter((q) => q.qType === 'fill');
  const bigs = examPayload.questions.filter((q) => q.qType === 'big');

  const paperSlot =
    subMode === 'ai_replay' ? (
      <div
        role="region"
        aria-label="考桌真卷与交互手操"
        className="w-full h-full flex exam-serif text-[#181715] select-none"
      >
        {/* Left Binding Seal */}
        <div className="w-9 shrink-0 border-r border-dashed border-[#44403a] flex flex-col items-center justify-between py-8 opacity-70">
          <span className="seal-vertical text-xs">考生编号</span>
          <span className="seal-vertical text-xs font-bold">密封线内不准答题</span>
          <span className="seal-vertical text-xs">数学（一）</span>
        </div>

        {/* Two-Page Spread */}
        <div className="flex-1 grid grid-cols-2 gap-7 px-5 py-4 min-w-0 h-full">
          {/* LEFT PAGE: Printed Question Booklet */}
          <div className="flex flex-col justify-between h-full min-w-0 pr-1">
            <div className="space-y-3">
              <div className="text-center border-b-2 border-[#26231e] pb-2">
                <div className="text-[11px] tracking-[0.2em] opacity-75">
                  全国硕士研究生招生考试试题册
                </div>
                <div className="text-sm font-bold tracking-wide mt-0.5 truncate">
                  {examPayload.title}
                </div>
                <div className="text-[11px] opacity-75 mt-0.5 truncate">
                  {examPayload.subtitle} · 限时 {examPayload.durationMinutes} 分钟
                </div>
              </div>

              {activeQuestion && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between border-b border-black/20 pb-1">
                    <span className="text-xs font-bold">
                      {activeQuestion.qType === 'mcq'
                        ? `一、选择题 · 第 ${activeQuestion.num} 题（${activeQuestion.maxScore}分）`
                        : activeQuestion.qType === 'fill'
                          ? `二、填空题 · 第 ${activeQuestion.num} 题（${activeQuestion.maxScore}分）`
                          : `三、解答题 · 第 ${activeQuestion.num} 题（${activeQuestion.maxScore}分）`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsAuditOpen(true)}
                      className="px-2 py-0.5 rounded border border-[#991b1b]/60 bg-[#991b1b]/10 text-[#991b1b] text-[11px] font-bold hover:bg-[#991b1b]/20 cursor-pointer"
                    >
                      展开 IRT 采分审计
                    </button>
                  </div>

                  {/* Printed Question Stem */}
                  <div className="p-2.5 rounded border border-black/20 bg-black/[0.03] text-[13px] leading-relaxed">
                    {activeQuestion.stem}
                  </div>

                  {/* Rubric Steps Preview on Paper */}
                  {activeQuestion.rubricSteps.length > 0 ? (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold opacity-80">阅卷采分点核定（红笔批注）：</div>
                      {activeQuestion.rubricSteps.map((st) => (
                        <div
                          key={st.step_index}
                          className="flex items-start justify-between gap-2 text-[11.5px] border-b border-dotted border-black/20 pb-1"
                        >
                          <span className="leading-snug">{st.label}</span>
                          <span
                            className={`handwrite text-sm font-bold shrink-0 ${
                              st.passed ? 'text-[#991b1b]' : 'text-[#555]'
                            }`}
                          >
                            {st.passed ? `+${st.awarded_points}` : '✗ 0'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs space-y-1">
                      <div>
                        考点索引：<span className="font-mono">{activeQuestion.nodeId}</span>
                      </div>
                      <div>
                        耗时：<span className="font-mono">{activeQuestion.timeSpentMin.toFixed(1)} min</span> ·
                        实得：
                        <span className="handwrite text-base font-bold text-[#991b1b] ml-1">
                          {activeQuestion.awardedScore.toFixed(1)} / {activeQuestion.maxScore}
                        </span>
                      </div>
                      {activeQuestion.trapNote && (
                        <div className="text-[#991b1b] text-[11.5px]">
                          阅卷批注：{activeQuestion.trapNote}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Paper Bottom Nav */}
            <div className="border-t border-dashed border-[#44403a] pt-2 flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const idx = examPayload.questions.findIndex((q) => q.num === selectedQNum);
                    if (idx > 0) setSelectedQNum(examPayload.questions[idx - 1].num);
                  }}
                  className="px-2 py-0.5 rounded border border-black/30 hover:bg-black/10 cursor-pointer"
                >
                  上一题
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const idx = examPayload.questions.findIndex((q) => q.num === selectedQNum);
                    if (idx >= 0 && idx < examPayload.questions.length - 1) {
                      setSelectedQNum(examPayload.questions[idx + 1].num);
                    }
                  }}
                  className="px-2 py-0.5 rounded border border-black/30 hover:bg-black/10 cursor-pointer"
                >
                  下一题
                </button>
              </div>
              <span className="font-mono opacity-80">
                点击右侧答题卡任意题号切换审计
              </span>
            </div>
          </div>

          {/* RIGHT PAGE: Official Answer Sheet with OMR Bubbles + Fill Lines + Big Grids */}
          <div className="flex flex-col justify-between h-full min-w-0 pl-1">
            <div className="space-y-3">
              <div className="flex items-baseline justify-between border-b-2 border-[#26231e] pb-1.5">
                <span className="text-sm font-bold tracking-wider">官方标准答题卡（点击题号审计）</span>
                <span className="handwrite text-xl font-bold text-[#991b1b]">
                  {examPayload.totalAwarded.toFixed(1)} / {examPayload.totalMax}
                </span>
              </div>

              {/* Section I: OMR Bubbles */}
              {mcqs.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold mb-1">一、选择题涂卡区（每题 5 分）</div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {mcqs.map((q) => {
                      const picked = deterministicChoiceLetter(q.num, q.status);
                      const isSel = q.num === selectedQNum;
                      return (
                        <button
                          key={q.num}
                          type="button"
                          onClick={() => {
                            setSelectedQNum(q.num);
                            setIsAuditOpen(true);
                          }}
                          className={`flex items-center justify-between px-1.5 py-0.5 rounded text-left cursor-pointer border transition-colors ${
                            isSel
                              ? 'border-[#991b1b] bg-[#991b1b]/10'
                              : 'border-transparent hover:border-black/25'
                          }`}
                        >
                          <span className="font-mono text-[11px] font-bold w-6">{q.num}.</span>
                          <span className="flex items-center gap-0.5">
                            {(['A', 'B', 'C', 'D'] as const).map((ltr) => (
                              <span
                                key={ltr}
                                className={`omr-box ${
                                  q.status !== 'timeout' && q.status !== 'skipped' && picked === ltr
                                    ? 'omr-filled'
                                    : ''
                                }`}
                              >
                                {ltr}
                              </span>
                            ))}
                          </span>
                          <span
                            className={`handwrite text-xs font-bold w-7 text-right ${
                              q.awardedScore >= q.maxScore ? 'text-[#991b1b]' : 'text-[#555]'
                            }`}
                          >
                            {q.awardedScore >= q.maxScore ? '✓' : '✗'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Section II: Fill-in-the-blank Lines */}
              {fills.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold mb-1">二、填空题作答区（每题 5 分）</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {fills.map((q) => {
                      const isSel = q.num === selectedQNum;
                      return (
                        <button
                          key={q.num}
                          type="button"
                          onClick={() => {
                            setSelectedQNum(q.num);
                            setIsAuditOpen(true);
                          }}
                          className={`flex items-center justify-between px-2 py-1 rounded border text-left cursor-pointer ${
                            isSel
                              ? 'border-[#991b1b] bg-[#991b1b]/10'
                              : 'border-black/20 hover:border-black/45'
                          }`}
                        >
                          <span className="font-mono text-[11px] font-bold">{q.num}.</span>
                          <span className="handwrite text-xs truncate mx-1">
                            {q.status === 'timeout'
                              ? '（空白）'
                              : q.awardedScore >= q.maxScore
                                ? '解析命中'
                                : '算式偏差'}
                          </span>
                          <span
                            className={`handwrite text-xs font-bold ${
                              q.awardedScore >= q.maxScore ? 'text-[#991b1b]' : 'text-[#555]'
                            }`}
                          >
                            {q.awardedScore >= q.maxScore ? '+5' : '0'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Section III: Big Questions Grid */}
              {bigs.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold mb-1">三、解答题分步采分框（Q17–Q22）</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {bigs.map((q) => {
                      const isSel = q.num === selectedQNum;
                      return (
                        <button
                          key={q.num}
                          type="button"
                          onClick={() => {
                            setSelectedQNum(q.num);
                            setIsAuditOpen(true);
                          }}
                          className={`rounded border p-1.5 text-left cursor-pointer transition-colors ${
                            isSel
                              ? 'border-[#991b1b] bg-[#991b1b]/10'
                              : 'border-black/25 hover:border-black/50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-bold">Q{q.num}</span>
                            <span className="handwrite text-sm font-bold text-[#991b1b]">
                              {q.awardedScore.toFixed(0)}/{q.maxScore}
                            </span>
                          </div>
                          <div className="text-[9.5px] opacity-75 truncate mt-0.5">
                            {q.deferredInPass1
                              ? '回马枪'
                              : q.reviewFixedGain > 0
                                ? '复查挽回'
                                : q.status === 'timeout'
                                  ? '超时未作'
                                  : '已批阅'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Pass Summary Strip */}
            <div className="border-t border-dashed border-[#44403a] pt-1.5 flex items-center justify-between text-[11px] font-mono">
              <span>选填特值命中 {examPayload.mcqTrickHits} 次</span>
              <span>超时白卷 {examPayload.timeoutBlanks} 题</span>
            </div>
          </div>
        </div>
      </div>
    ) : (
      /* INTERACTIVE HAND-PLAY MODE ON THE 75° EXAM PAPER */
      <div className="w-full h-full flex exam-serif text-[#181715]">
        {/* Left Binding Seal */}
        <div className="w-9 shrink-0 border-r border-dashed border-[#44403a] flex flex-col items-center justify-between py-8 opacity-70">
          <span className="seal-vertical text-xs">人类手操实战</span>
          <span className="seal-vertical text-xs font-bold">密封线内不准答题</span>
          <span className="seal-vertical text-xs">数学（一）</span>
        </div>

        <div className="flex-1 grid grid-cols-2 gap-7 px-5 py-4 min-w-0 h-full">
          {/* LEFT PAGE: Active Hand-Play Problem */}
          <div className="flex flex-col justify-between h-full min-w-0 pr-1">
            <div className="space-y-3 overflow-y-auto thin-scroll pr-1">
              <div className="text-center border-b-2 border-[#26231e] pb-1.5">
                <div className="text-[11px] tracking-[0.2em] opacity-75">
                  考研数学（一）考桌手操精练卷（35分实战）
                </div>
                <div className="text-sm font-bold mt-0.5">{currentHpQ.chapter}</div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-bold">
                  第 {currentHpQ.num} 题（满分 {currentHpQ.maxScore} 分）
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setHandPlay((prev) => ({
                      ...prev,
                      deferredNums: {
                        ...prev.deferredNums,
                        [currentHpQ.num]: !prev.deferredNums[currentHpQ.num],
                      },
                    }))
                  }
                  className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                    handPlay.deferredNums[currentHpQ.num]
                      ? 'border-[#991b1b] bg-[#991b1b]/15 text-[#991b1b] font-bold'
                      : 'border-black/30 hover:bg-black/10'
                  }`}
                >
                  {handPlay.deferredNums[currentHpQ.num] ? '已标二轮回马枪 ★' : '标记跳过待回马枪'}
                </button>
              </div>

              <div className="p-3 rounded border border-black/25 bg-black/[0.03] text-[13.5px] leading-relaxed">
                {currentHpQ.stem}
              </div>

              {/* Interactive Answer Controls on Paper */}
              {currentHpQ.qType === 'mcq' && currentHpQ.choices && (
                <div className="space-y-1.5">
                  {currentHpQ.choices.map((ch) => {
                    const picked = handPlay.mcqAnswers[currentHpQ.num] === ch.key;
                    return (
                      <button
                        key={ch.key}
                        type="button"
                        disabled={handPlay.submitted}
                        onClick={() =>
                          setHandPlay((prev) => ({
                            ...prev,
                            mcqAnswers: { ...prev.mcqAnswers, [currentHpQ.num]: ch.key },
                          }))
                        }
                        className={`w-full text-left px-2.5 py-1.5 rounded border text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                          picked
                            ? 'border-[#181715] bg-[#181715]/12 font-bold'
                            : 'border-black/20 hover:border-black/45'
                        }`}
                      >
                        <span className={`omr-box ${picked ? 'omr-filled' : ''}`}>{ch.key}</span>
                        <span>{ch.text}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {currentHpQ.qType === 'fill' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold block">
                    在下方答题横线填入最终结果（如 1/2 或 2）：
                  </label>
                  <input
                    type="text"
                    disabled={handPlay.submitted}
                    value={handPlay.fillAnswers[currentHpQ.num] ?? ''}
                    onChange={(e) =>
                      setHandPlay((prev) => ({
                        ...prev,
                        fillAnswers: { ...prev.fillAnswers, [currentHpQ.num]: e.target.value },
                      }))
                    }
                    placeholder="输入数值或分数..."
                    className="w-full px-3 py-1.5 rounded border-b-2 border-[#181715] bg-black/[0.04] font-mono text-sm text-[#181715] outline-none"
                  />
                  {handPlay.submitted && (
                    <div className="text-xs text-[#991b1b] font-bold">
                      标准答案：{currentHpQ.canonicalAnswerDisplay}
                    </div>
                  )}
                </div>
              )}

              {currentHpQ.qType === 'big' && currentHpQ.rubricSteps && (
                <div className="space-y-2">
                  {currentHpQ.rubricSteps.map((step) => {
                    const key = `${currentHpQ.num}-${step.stepIndex}`;
                    const picked = handPlay.bigStepChoices[key];
                    return (
                      <div key={step.stepIndex} className="rounded border border-black/20 p-2 space-y-1">
                        <div className="text-[11.5px] font-bold">{step.label}</div>
                        <div className="text-[11px] opacity-80">{step.prompt}</div>
                        <div className="space-y-1">
                          {step.options.map((opt) => {
                            const isSel = picked === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={handPlay.submitted}
                                onClick={() =>
                                  setHandPlay((prev) => ({
                                    ...prev,
                                    bigStepChoices: { ...prev.bigStepChoices, [key]: opt.id },
                                  }))
                                }
                                className={`w-full text-left px-2 py-1 rounded border text-[11.5px] cursor-pointer ${
                                  isSel
                                    ? 'border-[#181715] bg-[#181715]/12 font-bold'
                                    : 'border-black/20 hover:border-black/45'
                                }`}
                              >
                                {opt.text}
                              </button>
                            );
                          })}
                        </div>
                        {handPlay.submitted && picked && (
                          <div className="text-[11px] text-[#991b1b] font-semibold">
                            {step.options.find((o) => o.id === picked)?.feedback}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {handPlay.submitted && (
                <div className="rounded border border-[#991b1b]/50 bg-[#991b1b]/8 p-2 text-[11.5px] text-[#7f1d1d]">
                  <strong>解析：</strong>
                  {currentHpQ.explanation}
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-[#44403a] pt-2 flex items-center justify-between text-xs">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setHandPlayQIdx((i) => Math.max(0, i - 1))}
                  className="px-2 py-0.5 rounded border border-black/30 hover:bg-black/10 cursor-pointer"
                >
                  上一题
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setHandPlayQIdx((i) => Math.min(HANDPLAY_MATH1_QUESTIONS.length - 1, i + 1))
                  }
                  className="px-2 py-0.5 rounded border border-black/30 hover:bg-black/10 cursor-pointer"
                >
                  下一题
                </button>
              </div>
              <span className="font-mono text-[11px]">
                第 {handPlayQIdx + 1} / {HANDPLAY_MATH1_QUESTIONS.length} 题
              </span>
            </div>
          </div>

          {/* RIGHT PAGE: Live Interactive Answer Sheet + Grading */}
          <div className="flex flex-col justify-between h-full min-w-0 pl-1">
            <div className="space-y-3">
              <div className="flex items-baseline justify-between border-b-2 border-[#26231e] pb-1.5">
                <span className="text-sm font-bold tracking-wider">手操实时答题卡</span>
                <span className="handwrite text-xl font-bold text-[#991b1b]">
                  {handPlay.submitted
                    ? `${handPlayScore.total} / ${handPlayScore.max} 分`
                    : '未交卷'}
                </span>
              </div>

              <div className="space-y-1.5">
                {HANDPLAY_MATH1_QUESTIONS.map((q, idx) => {
                  const st = handPlayScore.perQ[q.num];
                  const isCur = idx === handPlayQIdx;
                  const deferred = Boolean(handPlay.deferredNums[q.num]);
                  return (
                    <button
                      key={q.num}
                      type="button"
                      onClick={() => setHandPlayQIdx(idx)}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded border text-left cursor-pointer transition-colors ${
                        isCur
                          ? 'border-[#991b1b] bg-[#991b1b]/10'
                          : 'border-black/20 hover:border-black/45'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold">
                          Q{q.num} · {q.qType === 'mcq' ? '选择' : q.qType === 'fill' ? '填空' : '解答大题'}（{q.maxScore}分）
                        </div>
                        <div className="text-[10.5px] opacity-75">{q.chapter}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        {deferred && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-900/15 text-[#991b1b] font-bold">
                            回马枪
                          </span>
                        )}
                        <span className="handwrite text-sm font-bold text-[#991b1b]">
                          {handPlay.submitted
                            ? `${st.awarded}/${st.max}`
                            : st.answered
                              ? '已填'
                              : '待答'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pt-2">
                {!handPlay.submitted ? (
                  <button
                    type="button"
                    onClick={() => setHandPlay((prev) => ({ ...prev, submitted: true }))}
                    className="flex-1 py-2 rounded bg-[#991b1b] hover:bg-[#7f1d1d] text-[#f3ede2] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    立即交卷并红笔阅卷
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setHandPlay(INITIAL_HANDPLAY);
                      setHandPlayQIdx(0);
                    }}
                    className="flex-1 py-2 rounded border border-[#181715] hover:bg-black/10 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    重做本套手操卷
                  </button>
                )}
              </div>
            </div>

            <div className="border-t border-dashed border-[#44403a] pt-1.5 text-[11px] opacity-80 flex justify-between">
              <span>支持直接填涂 OMR / 填空解析 / 大题四步采分点</span>
              <span className="font-mono">35 PTS</span>
            </div>
          </div>
        </div>
      </div>
    );

  // --- 3D Desk Interactive Overlay (keeps 3D modeled curved paper visible in center-left) ---
  const desk3dOverlay = !showInteractiveSheet ? null : subMode === 'ai_replay' ? (
    <div
      role="region"
      aria-label="考桌真卷与交互手操"
      className="pointer-events-auto absolute right-3 top-[88px] bottom-[84px] w-[min(92vw,376px)] z-20 rounded-xl spire-panel flex flex-col overflow-hidden text-xs text-[#f3ede2]"
    >
      <div className="px-3.5 py-2.5 border-b border-[#d4aa5c]/30 bg-[#0d0a08]/90 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-[#d4aa5c] truncate">{examPayload.title}</div>
          <div className="text-[11px] font-mono text-[#f3ede2]/70">
            实得 {examPayload.totalAwarded.toFixed(1)} / {examPayload.totalMax} ·{' '}
            {examPayload.strategyName}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsAuditOpen(true)}
          className="shrink-0 px-2 py-1 rounded bg-[#991b1b] hover:bg-[#7f1d1d] text-[#f3ede2] text-[11px] font-bold"
        >
          展开 IRT 采分审计
        </button>
      </div>

      <div className="flex-1 overflow-y-auto thin-scroll p-3 space-y-3">
        {activeQuestion && (
          <div className="rounded-lg bg-[#f3ebd8] text-[#181715] border border-[#d4aa5c]/45 p-2.5 exam-serif space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold border-b border-black/15 pb-1">
              <span>
                第 {activeQuestion.num} 题（{activeQuestion.maxScore}分）
              </span>
              <span className="text-[#991b1b] font-mono">
                {activeQuestion.awardedScore.toFixed(1)} / {activeQuestion.maxScore}
              </span>
            </div>
            <div className="text-xs leading-relaxed">{activeQuestion.stem}</div>
          </div>
        )}

        {mcqs.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-[#d4aa5c] mb-1">
              一、选择题（点击同步 3D 考卷与审计）
            </div>
            <div className="grid grid-cols-5 gap-1">
              {mcqs.map((q) => {
                const isSel = q.num === selectedQNum;
                const full = q.awardedScore >= q.maxScore;
                return (
                  <button
                    key={q.num}
                    type="button"
                    onClick={() => {
                      setSelectedQNum(q.num);
                      setIsAuditOpen(true);
                    }}
                    className={`py-1 rounded border text-[11px] font-mono font-bold transition-colors ${
                      isSel
                        ? 'bg-[#d4aa5c] text-[#0d0a08] border-[#d4aa5c]'
                        : full
                          ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200 hover:border-[#d4aa5c]'
                          : 'bg-red-950/60 border-red-500/40 text-red-200 hover:border-[#d4aa5c]'
                    }`}
                  >
                    Q{q.num}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {fills.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-[#d4aa5c] mb-1">二、填空题</div>
            <div className="grid grid-cols-3 gap-1">
              {fills.map((q) => {
                const isSel = q.num === selectedQNum;
                const full = q.awardedScore >= q.maxScore;
                return (
                  <button
                    key={q.num}
                    type="button"
                    onClick={() => {
                      setSelectedQNum(q.num);
                      setIsAuditOpen(true);
                    }}
                    className={`px-2 py-1 rounded border text-[11px] font-mono flex items-center justify-between transition-colors ${
                      isSel
                        ? 'bg-[#d4aa5c] text-[#0d0a08] border-[#d4aa5c] font-bold'
                        : 'bg-[#18130e] border-[#d4aa5c]/25 text-[#f3ede2] hover:border-[#d4aa5c]'
                    }`}
                  >
                    <span>Q{q.num}</span>
                    <span className={isSel ? '' : full ? 'text-emerald-300' : 'text-red-300'}>
                      {full ? '+5' : '0'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {bigs.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-[#d4aa5c] mb-1">
              三、解答大题（Q17–Q22 分步采分）
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {bigs.map((q) => {
                const isSel = q.num === selectedQNum;
                return (
                  <button
                    key={q.num}
                    type="button"
                    onClick={() => {
                      setSelectedQNum(q.num);
                      setIsAuditOpen(true);
                    }}
                    className={`px-2.5 py-1.5 rounded border text-left transition-colors ${
                      isSel
                        ? 'bg-[#d4aa5c]/20 border-[#d4aa5c] text-[#f3ede2]'
                        : 'bg-[#18130e] border-[#d4aa5c]/25 text-[#f3ede2]/85 hover:border-[#d4aa5c]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono font-bold">
                      <span>Q{q.num}</span>
                      <span className="text-[#d4aa5c]">
                        {q.awardedScore.toFixed(0)}/{q.maxScore}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#f3ede2]/60 truncate">{q.nodeId}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="px-3.5 py-2 border-t border-[#d4aa5c]/20 bg-[#0d0a08]/90 text-[10.5px] font-mono text-[#f3ede2]/75 flex justify-between">
        <span>回马枪 +{examPayload.comebackRecovered.toFixed(1)}</span>
        <span>复查 +{examPayload.reviewRecovered.toFixed(1)}</span>
        <span>白卷 {examPayload.timeoutBlanks}</span>
      </div>
    </div>
  ) : (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4 pt-[88px] pb-[84px]">
      <div
        role="region"
        aria-label="考桌真卷与交互手操"
        className="pointer-events-auto w-full max-w-[980px] h-full max-h-[580px] rounded-xl border-2 border-[#4e3823] bg-[#f4ecda] shadow-2xl overflow-hidden"
      >
        {paperSlot}
      </div>
    </div>
  );

  // --- Modal Overlay: Exam Audit Drawer ---
  const modalOverlay =
    isAuditOpen && subMode === 'ai_replay' ? (
      <ExamAuditDrawer
        question={activeQuestion}
        nodeCard={activeNodeCard}
        nodeState={activeNodeState}
        yearDifficulty={ctx.run.exam_year_difficulty ?? 'normal'}
        onClose={() => setIsAuditOpen(false)}
      />
    ) : null;

  // --- Bottom Dock: Exam Transport & Pass-Event Stepper ---
  const bottomDock = (
    <div className="absolute bottom-0 inset-x-0 z-30 spire-dock px-3 py-2.5">
      <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-[#f3ede2]">
        {/* Left: Mode Toggle + Exam Selector */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex rounded-md bg-[#120e0a]/90 border border-[#d4aa5c]/30 p-0.5">
            <button
              type="button"
              onClick={() => {
                setSubMode('ai_replay');
                setShowInteractiveSheet(true);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                subMode === 'ai_replay'
                  ? 'bg-[#d4aa5c] text-[#0d0a08]'
                  : 'text-[#f3ede2]/75 hover:text-[#f3ede2]'
              }`}
            >
              AI 考卷演播
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPassPlaying(false);
                setIsAuditOpen(false);
                setSubMode('handplay');
                setShowInteractiveSheet(true);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                subMode === 'handplay'
                  ? 'bg-[#d4aa5c] text-[#0d0a08]'
                  : 'text-[#f3ede2]/75 hover:text-[#f3ede2]'
              }`}
            >
              <Edit3 className="w-3 h-3" />
              亲自手操做题
            </button>
          </div>

          {subMode === 'ai_replay' && (
            <select
              aria-label="选择检视试卷"
              value={selectedMockWeek === null ? 'final' : String(selectedMockWeek)}
              onChange={(e) => {
                setIsPassPlaying(false);
                setEventIdx(-1);
                setSelectedMockWeek(e.target.value === 'final' ? null : Number(e.target.value));
              }}
              className="rounded bg-[#15110d] border border-[#d4aa5c]/35 px-2 py-1 text-[11px] text-[#f3ede2] outline-none"
            >
              <option value="final">终局初试 · 数学（一）全真卷</option>
              {availableMocks.map((w) => (
                <option key={w.week} value={w.week}>
                  W{w.week} 模考 · {w.mock_exam?.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Center: Pass-Event Playback Controls (AI Replay) */}
        {subMode === 'ai_replay' && examPayload.passEvents.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-label="上一条作答事件"
              onClick={() => {
                setIsPassPlaying(false);
                setEventIdx((i) => {
                  const next = Math.max(0, i - 1);
                  const ev = examPayload.passEvents[next];
                  if (ev) setSelectedQNum(ev.q_num);
                  return next;
                });
              }}
              className="p-1.5 rounded bg-[#18130e] border border-[#d4aa5c]/30 hover:bg-[#261e16]"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (eventIdx < 0 || eventIdx >= examPayload.passEvents.length - 1) {
                  setEventIdx(0);
                }
                setIsPassPlaying((p) => !p);
              }}
              className="px-2.5 py-1 rounded bg-[#d4aa5c] hover:bg-[#e0b86b] text-[#0d0a08] font-bold flex items-center gap-1 text-[11px]"
            >
              {isPassPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPassPlaying ? '暂停三轮演播' : '播放三轮作答'}</span>
            </button>
            <button
              type="button"
              aria-label="下一条作答事件"
              onClick={() => {
                setIsPassPlaying(false);
                setEventIdx((i) => {
                  const next = Math.min(examPayload.passEvents.length - 1, i + 1);
                  const ev = examPayload.passEvents[next];
                  if (ev) setSelectedQNum(ev.q_num);
                  return next;
                });
              }}
              className="p-1.5 rounded bg-[#18130e] border border-[#d4aa5c]/30 hover:bg-[#261e16]"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <div className="hidden xl:flex items-center gap-1 ml-1">
              {[1, 2, 3].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => jumpToPass(p)}
                  className="px-2 py-0.5 rounded bg-[#18130e] border border-[#d4aa5c]/25 hover:border-[#d4aa5c] text-[10px] text-[#f3ede2]/80"
                >
                  {p === 1 ? 'Pass 1 扫荡' : p === 2 ? 'Pass 2 回马枪' : 'Pass 3 复查'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Right: Interactive Toggle + Audit Drawer Toggle + Back to Replay */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowInteractiveSheet((s) => !s)}
            className="hidden sm:inline-flex px-2 py-1 rounded bg-[#18130e] border border-[#d4aa5c]/30 text-[#f3ede2]/80 hover:border-[#d4aa5c] text-[11px] items-center gap-1"
            title="收起或展开悬浮交互答题面板（随时纯享 3D 考桌光影）"
          >
            {showInteractiveSheet ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            <span>{showInteractiveSheet ? '纯 3D 观赏' : '展开交互面板'}</span>
          </button>

          {subMode === 'ai_replay' && (
            <button
              type="button"
              onClick={() => setIsAuditOpen((o) => !o)}
              className={`px-2.5 py-1 rounded border text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                isAuditOpen
                  ? 'bg-[#d4aa5c]/25 border-[#d4aa5c] text-[#d4aa5c]'
                  : 'bg-[#18130e] border-[#d4aa5c]/35 text-[#f3ede2]/85 hover:border-[#d4aa5c]'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>采分审计</span>
            </button>
          )}
          {subMode === 'handplay' && (
            <span className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded bg-[#18130e] border border-[#d4aa5c]/30 text-[11px] text-[#d4aa5c]">
              <Sparkles className="w-3 h-3" />
              交互手操模式
            </span>
          )}
          <button
            type="button"
            onClick={() => ctx.onChangeViewMode('replay')}
            className="px-2.5 py-1 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/35 text-[#f3ede2] text-[11px] font-semibold flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>返回 40 周演播</span>
          </button>
        </div>
      </div>
    </div>
  );

  return {
    cardSlot,
    scratchSlot,
    lcdSlot,
    paperSlot,
    modalOverlay,
    bottomDock,
    examPayload,
    activeQuestion,
    desk3dOverlay,
  };
}
