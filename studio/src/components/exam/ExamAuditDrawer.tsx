import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { evaluateRubricStepProb, type UnifiedExamQuestion } from '../../lib/irtEngine';
import type { ExamYearDifficulty, KnowledgeNode, NodeStateTuple } from '../../types/schema';

export interface ExamAuditDrawerProps {
  question: UnifiedExamQuestion | null;
  nodeCard?: KnowledgeNode | null;
  nodeState?: NodeStateTuple | null;
  yearDifficulty?: ExamYearDifficulty;
  onClose: () => void;
}

const METHOD_LABELS: Record<string, string> = {
  direct_solve: '正面完整推导',
  elimination_trick: '选择题特值 / 排除法',
  blind_guess: '盲蒙 (25%)',
  partial_rubric: '大题按采分点抢分',
  deferred_unsolved: '一轮跳过未及回马枪',
  timeout_blank: '超时交白卷',
};

const LOSS_LABELS: Record<string, string> = {
  unlearned: '未学考点',
  forgotten: 'FSRS 记忆遗忘',
  low_depth: '概念深度不足',
  low_proficiency: '计算熟练度不足',
  time_pressure: '时间压迫',
  san_tilt: '心态波动失误',
};

export const ExamAuditDrawer: React.FC<ExamAuditDrawerProps> = ({
  question,
  nodeCard,
  nodeState,
  yearDifficulty = 'normal',
  onClose,
}) => {
  const [simulateBoostR, setSimulateBoostR] = useState(false);

  const whatIfSteps = useMemo(() => {
    if (!question || !simulateBoostR || question.rubricSteps.length === 0) return null;
    const baseR = nodeState ? nodeState[0] : 0.72;
    const baseD = nodeState ? nodeState[1] : 0.72;
    const baseP = nodeState ? nodeState[2] : 0.7;

    return question.rubricSteps.map((step) => {
      const sim = evaluateRubricStepProb(
        {
          depthWeight: 0.55,
          profWeight: 0.45,
          stepDifficulty: step.step_difficulty,
          memoryWeight: 0.5,
          dependsOnPrev: step.step_index > 1,
        },
        {
          unlocked: true,
          retrievability: Math.max(baseR, 0.95),
          depth: Math.min(1, baseD + 0.08),
          proficiency: Math.min(1, baseP + 0.08),
        },
        null,
        {
          examYearDifficulty: yearDifficulty,
          prevPassed: true,
        }
      );
      return {
        stepIndex: step.step_index,
        simProb: sim.passProb,
        simTheta: sim.effectiveTheta,
      };
    });
  }, [question, simulateBoostR, nodeState, yearDifficulty]);

  if (!question) return null;

  const isFull = question.awardedScore >= question.maxScore && question.maxScore > 0;
  const isZero = question.awardedScore <= 0;

  return (
    <aside
      aria-label="单题采分点与 IRT 审计抽屉"
      className="absolute right-3 top-[88px] bottom-20 w-[min(94vw,430px)] z-40 rounded-xl spire-panel flex flex-col overflow-hidden text-xs text-[#f3ede2]"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#d4aa5c]/30 bg-[#0d0a08]/85 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-[#d4aa5c]/20 border border-[#d4aa5c]/45 text-[#d4aa5c] font-mono font-bold text-[11px]">
              第 {question.num} 题 ·{' '}
              {question.qType === 'mcq' ? '选择题' : question.qType === 'fill' ? '填空题' : '解答大题'}
            </span>
            <span
              className={`font-mono font-bold text-sm ${
                isFull ? 'text-emerald-300' : isZero ? 'text-red-300' : 'text-[#f5d999]'
              }`}
            >
              {question.awardedScore.toFixed(1)} / {question.maxScore} 分
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#f3ede2]/65 font-mono truncate">
            {nodeCard ? `${nodeCard.title} (${question.nodeId})` : question.nodeId}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭单题审计抽屉"
          className="p-1.5 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/30 text-[#f3ede2]/80"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-3.5">
        {/* Stem */}
        <div className="rounded-lg bg-[#16110d] border border-[#d4aa5c]/25 p-3">
          <div className="text-[10px] text-[#d4aa5c] font-semibold mb-1">原题题干</div>
          <p className="text-xs leading-relaxed text-[#f3ede2]/95 exam-serif">{question.stem}</p>
        </div>

        {/* Execution Telemetry Badges */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-2.5">
            <div className="text-[10px] text-[#f3ede2]/55">作答路径 / 方法</div>
            <div className="mt-0.5 font-semibold text-[#f5d999]">
              {METHOD_LABELS[question.method] ?? question.method}
            </div>
          </div>
          <div className="rounded-lg bg-[#0d0a08]/80 border border-[#d4aa5c]/20 p-2.5">
            <div className="text-[10px] text-[#f3ede2]/55 flex items-center gap-1">
              <Clock className="w-3 h-3" /> 耗费考场时间
            </div>
            <div className="mt-0.5 font-mono font-bold text-[#f3ede2]">
              {question.timeSpentMin.toFixed(1)} min
            </div>
          </div>
        </div>

        {/* Recovery / Pass Badges */}
        {(question.deferredInPass1 ||
          question.comebackGain > 0 ||
          question.reviewFixedGain > 0 ||
          question.arithmeticSlip) && (
          <div className="flex flex-wrap gap-1.5">
            {question.deferredInPass1 && (
              <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-[#d4aa5c]/45 text-[#f5d999] text-[10px]">
                一轮止损跳过 → 二轮回马枪
              </span>
            )}
            {question.comebackGain > 0 && (
              <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/45 text-emerald-300 text-[10px] font-semibold">
                二轮回马枪追回 +{question.comebackGain.toFixed(1)} 分
              </span>
            )}
            {question.reviewFixedGain > 0 && (
              <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-400/50 text-emerald-200 text-[10px] font-semibold">
                三轮复查揪出算术失误 +{question.reviewFixedGain.toFixed(1)} 分
              </span>
            )}
            {question.arithmeticSlip && question.reviewFixedGain === 0 && (
              <span className="px-2 py-0.5 rounded bg-red-950/70 border border-red-500/45 text-red-200 text-[10px]">
                发生末步算术/符号失误
              </span>
            )}
          </div>
        )}

        {/* Current Node Mastery Snapshot */}
        {nodeState && (
          <div className="rounded-lg bg-[#0d0a08]/75 border border-[#d4aa5c]/20 px-3 py-2 flex items-center justify-between font-mono text-[11px]">
            <span className="text-[#f3ede2]/65">考前节点能力：</span>
            <span className="text-[#d4aa5c]">
              R {(nodeState[0] * 100).toFixed(0)}% · D {(nodeState[1] * 100).toFixed(0)}% · P{' '}
              {(nodeState[2] * 100).toFixed(0)}% · S {nodeState[3].toFixed(0)}d
            </span>
          </div>
        )}

        {/* IRT Rubric Steps Breakdown */}
        {question.rubricSteps.length > 0 && (
          <div className="rounded-lg bg-[#0d0a08]/85 border border-[#d4aa5c]/25 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-[#d4aa5c] flex items-center gap-1.5">
                <ClipboardCheck className="w-3.5 h-3.5" />
                步骤级采分点 IRT 审计
              </div>
              <button
                type="button"
                onClick={() => setSimulateBoostR((v) => !v)}
                className={`px-2 py-0.5 rounded border text-[10px] flex items-center gap-1 transition-colors ${
                  simulateBoostR
                    ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200'
                    : 'bg-[#1a140e] border-[#d4aa5c]/35 text-[#d4aa5c] hover:bg-[#241c14]'
                }`}
              >
                {simulateBoostR ? (
                  <>
                    <RotateCcw className="w-3 h-3" /> 还原实况
                  </>
                ) : (
                  <>
                    <FlaskConical className="w-3 h-3" /> What-If：考前复习 R→95%
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2">
              {question.rubricSteps.map((step, idx) => {
                const sim = whatIfSteps?.[idx];
                const barPct = Math.round((sim ? sim.simProb : step.pass_prob) * 100);
                return (
                  <div
                    key={step.step_index}
                    className={`rounded-md border p-2.5 space-y-1.5 ${
                      step.passed
                        ? 'bg-emerald-950/25 border-emerald-500/30'
                        : 'bg-red-950/25 border-red-500/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-1.5">
                        {step.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                        )}
                        <span className="font-semibold text-[#f3ede2] leading-snug">
                          {step.label}
                        </span>
                      </div>
                      <span
                        className={`font-mono font-bold shrink-0 ${
                          step.passed ? 'text-emerald-300' : 'text-red-300'
                        }`}
                      >
                        +{step.awarded_points}/{step.max_points}
                      </span>
                    </div>

                    {/* Theta vs b IRT bar */}
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#f3ede2]/70">
                      <span>
                        θ={sim ? sim.simTheta.toFixed(2) : step.effective_theta.toFixed(2)} vs b=
                        {step.step_difficulty.toFixed(2)}
                      </span>
                      <span className={sim ? 'text-emerald-300 font-bold' : ''}>
                        {sim
                          ? `模拟过关率 ${barPct}% (原 ${Math.round(step.pass_prob * 100)}%)`
                          : `过关率 P=${Math.round(step.pass_prob * 100)}%`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#241d17] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, barPct)}%`,
                          backgroundColor: sim
                            ? '#34d399'
                            : step.passed
                              ? '#10b981'
                              : '#ef4444',
                        }}
                      />
                    </div>

                    {step.linked_node_id && (
                      <div className="text-[10px] text-amber-300/90">
                        跨章关联考点：<span className="font-mono">{step.linked_node_id}</span>
                      </div>
                    )}
                    {step.fixed_in_review && (
                      <div className="text-[10px] text-emerald-300 flex items-center gap-1">
                        <Sparkles className="w-3 h-3" /> 三轮复查验算挽回此步算术失误
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Legacy Checkpoints (if present) */}
        {question.attempt && question.attempt.checkpoints.length > 0 && (
          <div className="rounded-lg bg-[#0d0a08]/75 border border-[#d4aa5c]/20 p-3 space-y-1.5">
            <div className="font-semibold text-[#d4aa5c]">三段式答题检定记录</div>
            {question.attempt.checkpoints.map((cp, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 text-[11px] border-b border-[#d4aa5c]/10 last:border-b-0 pb-1 last:pb-0"
              >
                <span className={cp.passed ? 'text-emerald-400' : 'text-red-400'}>
                  {cp.passed ? '✓' : '✗'}
                </span>
                <div>
                  <span className="font-mono text-[#d4aa5c] mr-1.5">{cp.phase}</span>
                  <span className="text-[#f3ede2]/80">{cp.note}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Trap / Loss Attribution */}
        {(question.trapNote || question.attempt?.loss_attribution) && (
          <div className="rounded-lg bg-red-950/35 border border-red-500/35 p-3 space-y-1">
            <div className="font-semibold text-red-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              失分归因与陷阱诊断
            </div>
            {question.attempt?.loss_attribution && (
              <div className="text-[11px] text-red-200 font-semibold">
                主因：{LOSS_LABELS[question.attempt.loss_attribution] ?? question.attempt.loss_attribution}
              </div>
            )}
            {question.trapNote && (
              <div className="text-[11px] text-red-200/85 leading-relaxed">{question.trapNote}</div>
            )}
          </div>
        )}

        {/* Common Traps from Node Catalog */}
        {nodeCard && nodeCard.common_traps.length > 0 && (
          <div className="rounded-lg bg-[#0d0a08]/70 border border-[#d4aa5c]/15 p-3 space-y-1">
            <div className="font-semibold text-[#d4aa5c] flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" />
              本考点考场高频坑点
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[#f3ede2]/75">
              {nodeCard.common_traps.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
};
