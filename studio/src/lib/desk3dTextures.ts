import {
  ACT_LABELS,
  formatRouteDisplay,
  formatWinRatePct,
  SUBJECT_LABELS,
  SUBJECT_MAX_SCORES,
  SUBJECT_ORDER,
} from './formatters';
import type { UnifiedExamPayload, UnifiedExamQuestion } from './irtEngine';
import type { CompactRunLog, StudioViewMode } from '../types/schema';

export interface ExamPaperRenderOptions {
  run: CompactRunLog;
  currentStep: number;
  viewMode: StudioViewMode;
  examPayload?: UnifiedExamPayload | null;
  activeQuestion?: UnifiedExamQuestion | null;
}

function drawArchivalPaperBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  warmTone = true
): void {
  const grad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.45,
    w * 0.1,
    w * 0.5,
    h * 0.5,
    w * 0.72
  );
  if (warmTone) {
    grad.addColorStop(0, '#f3ebd8');
    grad.addColorStop(0.75, '#e7dabf');
    grad.addColorStop(1, '#d3c19f');
  } else {
    grad.addColorStop(0, '#f0e7d5');
    grad.addColorStop(1, '#d8c8a8');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle deterministic paper grain flecks
  ctx.fillStyle = 'rgba(72, 54, 34, 0.045)';
  for (let i = 0; i < 140; i++) {
    const px = ((i * 197 + 31) % 997) / 997;
    const py = ((i * 353 + 73) % 991) / 991;
    ctx.fillRect(px * w, py * h, 2, 2);
  }
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  let line = '';
  let curY = y;
  let count = 0;
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, curY);
      line = ch;
      curY += lineHeight;
      count += 1;
      if (count >= maxLines - 1) {
        break;
      }
    } else {
      line = test;
    }
  }
  if (line.length > 0 && count < maxLines) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

/**
 * Render the 1400x900 two-spread archival A3 exam booklet + official answer sheet onto Canvas2D
 * for Three.js dynamic CanvasTexture mapping onto the curved 3D paper mesh.
 */
export function renderExamPaperCanvas(
  canvas: HTMLCanvasElement,
  opts: ExamPaperRenderOptions
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = 1400;
  const H = 900;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  const { run, currentStep, viewMode, examPayload, activeQuestion } = opts;
  const isFinal = currentStep > run.weeks.length;
  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];

  drawArchivalPaperBase(ctx, W, H, true);

  // Subtle center spine crease shadow
  const spineGrad = ctx.createLinearGradient(W * 0.47, 0, W * 0.53, 0);
  spineGrad.addColorStop(0, 'rgba(30, 20, 12, 0)');
  spineGrad.addColorStop(0.5, 'rgba(30, 20, 12, 0.22)');
  spineGrad.addColorStop(1, 'rgba(30, 20, 12, 0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(W * 0.47, 0, W * 0.06, H);

  // Outer page border
  ctx.strokeStyle = 'rgba(42, 33, 24, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, W - 28, H - 28);

  // Left vertical sealing line ("密封线内不准答题")
  ctx.save();
  ctx.strokeStyle = 'rgba(55, 44, 34, 0.58)';
  ctx.setLineDash([10, 7]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(76, 26);
  ctx.lineTo(76, H - 26);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = 'rgba(45, 36, 28, 0.72)';
  ctx.font = '700 18px "Noto Serif SC", Georgia, serif';
  ctx.textAlign = 'center';
  const sealChars = ['密', '封', '线', '内', '不', '准', '答', '题'];
  sealChars.forEach((ch, idx) => {
    ctx.fillText(ch, 45, 190 + idx * 72);
  });
  ctx.restore();

  const leftX = 108;
  const leftW = 556;
  const rightX = 742;
  const rightW = 616;

  // Decide whether rendering Exam Sheet or 40-Week Study Dossier
  if (viewMode === 'exam' && examPayload) {
    // --- LEFT SPREAD: Printed Math-I Question Booklet ---
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1b1713';
    ctx.font = '600 17px "Noto Serif SC", Georgia, serif';
    ctx.fillText('2026 年全国硕士研究生招生考试试题册', leftX + leftW / 2, 68);
    ctx.font = '700 26px "Noto Serif SC", Georgia, serif';
    ctx.fillText(examPayload.title, leftX + leftW / 2, 108);
    ctx.font = '500 16px ui-monospace, Menlo, monospace';
    ctx.fillStyle = '#473c31';
    ctx.fillText(
      `${examPayload.subtitle} · ${examPayload.durationMinutes} 分钟`,
      leftX + leftW / 2,
      138
    );

    ctx.strokeStyle = '#241e18';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(leftX, 158);
    ctx.lineTo(leftX + leftW, 158);
    ctx.stroke();

    ctx.textAlign = 'left';
    const q = activeQuestion ?? examPayload.questions[0];
    if (q) {
      ctx.fillStyle = '#1b1713';
      ctx.font = '700 22px "Noto Serif SC", Georgia, serif';
      const typeLabel =
        q.qType === 'mcq' ? '一、选择题' : q.qType === 'fill' ? '二、填空题' : '三、解答题';
      ctx.fillText(`${typeLabel} · 第 ${q.num} 题（${q.maxScore} 分）`, leftX, 206);

      // Printed stem box
      ctx.fillStyle = 'rgba(40, 30, 20, 0.05)';
      ctx.fillRect(leftX, 224, leftW, 164);
      ctx.strokeStyle = 'rgba(40, 30, 20, 0.3)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(leftX, 224, leftW, 164);

      ctx.fillStyle = '#161310';
      ctx.font = '600 21px "Noto Serif SC", Georgia, serif';
      wrapText(ctx, q.stem, leftX + 18, 266, leftW - 36, 32, 4);

      // Rubric / grading steps
      let stepY = 434;
      ctx.fillStyle = '#3b3025';
      ctx.font = '700 18px "Noto Serif SC", Georgia, serif';
      ctx.fillText('采分点核定与红笔批注：', leftX, stepY);
      stepY += 34;

      if (q.rubricSteps.length > 0) {
        for (const st of q.rubricSteps.slice(0, 4)) {
          ctx.fillStyle = '#1e1a16';
          ctx.font = '500 17px "Noto Serif SC", Georgia, serif';
          const lbl = st.label.length > 28 ? `${st.label.slice(0, 28)}…` : st.label;
          ctx.fillText(lbl, leftX, stepY);

          ctx.textAlign = 'right';
          ctx.fillStyle = st.passed ? '#991b1b' : '#57534e';
          ctx.font = '700 22px "Kaiti SC", "Noto Serif SC", serif';
          ctx.fillText(st.passed ? `+${st.awarded_points}` : '✗ 0', leftX + leftW, stepY);
          ctx.textAlign = 'left';

          ctx.strokeStyle = 'rgba(40, 30, 20, 0.16)';
          ctx.beginPath();
          ctx.moveTo(leftX, stepY + 12);
          ctx.lineTo(leftX + leftW, stepY + 12);
          ctx.stroke();
          stepY += 54;
        }
      } else {
        ctx.fillStyle = '#2d241c';
        ctx.font = '500 18px ui-monospace, Menlo, monospace';
        ctx.fillText(`考点节点：${q.nodeId}`, leftX, stepY);
        stepY += 36;
        ctx.fillText(`耗时：${q.timeSpentMin.toFixed(1)} min`, leftX, stepY);
        stepY += 42;
        ctx.fillStyle = '#991b1b';
        ctx.font = '700 24px "Kaiti SC", serif';
        ctx.fillText(`得分：${q.awardedScore.toFixed(1)} / ${q.maxScore}`, leftX, stepY);
      }

      if (q.trapNote) {
        ctx.fillStyle = '#881313';
        ctx.font = '600 17px "Kaiti SC", "Noto Serif SC", serif';
        wrapText(ctx, `批注：${q.trapNote}`, leftX, 742, leftW, 25, 3);
      }
    }

    // Bottom left margin footer
    ctx.strokeStyle = 'rgba(40, 30, 20, 0.32)';
    ctx.beginPath();
    ctx.moveTo(leftX, 832);
    ctx.lineTo(leftX + leftW, 832);
    ctx.stroke();
    ctx.fillStyle = '#473c31';
    ctx.font = '500 15px ui-monospace, Menlo, monospace';
    ctx.fillText(`策略：${examPayload.strategyName}`, leftX, 858);

    // --- RIGHT SPREAD: Official Answer Sheet (OMR + Fill + Big Rubric Grids) ---
    ctx.fillStyle = '#1b1713';
    ctx.font = '700 24px "Noto Serif SC", Georgia, serif';
    ctx.fillText('官方标准答题卡（物理考卷实时同步）', rightX, 82);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#991b1b';
    ctx.font = '700 34px "Kaiti SC", Georgia, serif';
    ctx.fillText(
      `${examPayload.totalAwarded.toFixed(1)} / ${examPayload.totalMax}`,
      rightX + rightW,
      84
    );
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#241e18';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(rightX, 102);
    ctx.lineTo(rightX + rightW, 102);
    ctx.stroke();

    // OMR Choice Bubbles
    const mcqs = examPayload.questions.filter((item) => item.qType === 'mcq');
    ctx.fillStyle = '#1b1713';
    ctx.font = '700 18px "Noto Serif SC", Georgia, serif';
    ctx.fillText('一、选择题涂卡区（2B 铅笔）', rightX, 138);

    mcqs.slice(0, 10).forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = rightX + col * 308;
      const by = 160 + row * 40;
      const isActive = q && item.num === q.num;

      if (isActive) {
        ctx.fillStyle = 'rgba(153, 27, 27, 0.12)';
        ctx.fillRect(bx - 6, by - 4, 290, 32);
      }

      ctx.fillStyle = '#1d1915';
      ctx.font = '700 16px ui-monospace, Menlo, monospace';
      ctx.fillText(`${String(item.num).padStart(2, '0')}.`, bx, by + 18);

      const letters = ['A', 'B', 'C', 'D'];
      const picked = letters[(item.num + (item.status === 'solved' ? 0 : 1)) % 4];
      letters.forEach((ltr, li) => {
        const ox = bx + 44 + li * 48;
        const filled = item.status !== 'timeout' && item.status !== 'skipped' && picked === ltr;
        ctx.fillStyle = filled ? '#22201d' : 'transparent';
        ctx.fillRect(ox, by, 36, 22);
        ctx.strokeStyle = '#332c24';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ox, by, 36, 22);

        ctx.fillStyle = filled ? '#f3ebd8' : '#2e2720';
        ctx.font = '700 14px ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(ltr, ox + 18, by + 16);
      });

      ctx.textAlign = 'right';
      ctx.fillStyle = item.awardedScore >= item.maxScore ? '#991b1b' : '#57534e';
      ctx.font = '700 18px "Kaiti SC", serif';
      ctx.fillText(item.awardedScore >= item.maxScore ? '✓' : '✗', bx + 276, by + 17);
      ctx.textAlign = 'left';
    });

    // Fill-in Lines
    const fills = examPayload.questions.filter((item) => item.qType === 'fill');
    ctx.fillStyle = '#1b1713';
    ctx.font = '700 18px "Noto Serif SC", Georgia, serif';
    ctx.fillText('二、填空题作答区', rightX, 392);

    fills.slice(0, 6).forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = rightX + col * 308;
      const by = 412 + row * 44;
      const isActive = q && item.num === q.num;

      ctx.strokeStyle = isActive ? '#991b1b' : 'rgba(40, 32, 24, 0.35)';
      ctx.lineWidth = isActive ? 2 : 1.2;
      ctx.strokeRect(bx, by, 286, 34);

      ctx.fillStyle = '#1d1915';
      ctx.font = '700 15px ui-monospace, Menlo, monospace';
      ctx.fillText(`${item.num}.`, bx + 10, by + 23);

      ctx.fillStyle = '#1d2d44';
      ctx.font = '600 16px "Kaiti SC", serif';
      ctx.fillText(
        item.status === 'timeout'
          ? '（空白）'
          : item.awardedScore >= item.maxScore
            ? '解析表达式命中'
            : '步骤偏差',
        bx + 46,
        by + 23
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = item.awardedScore >= item.maxScore ? '#991b1b' : '#57534e';
      ctx.fillText(item.awardedScore >= item.maxScore ? '+5' : '0', bx + 274, by + 23);
      ctx.textAlign = 'left';
    });

    // Big Rubric Boxes (Q17-Q22)
    const bigs = examPayload.questions.filter((item) => item.qType === 'big');
    ctx.fillStyle = '#1b1713';
    ctx.font = '700 18px "Noto Serif SC", Georgia, serif';
    ctx.fillText('三、解答大题分步采分框（Q17–Q22）', rightX, 578);

    bigs.slice(0, 6).forEach((item, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const bx = rightX + col * 204;
      const by = 598 + row * 106;
      const isActive = q && item.num === q.num;

      ctx.fillStyle = isActive ? 'rgba(153, 27, 27, 0.1)' : 'rgba(40, 30, 20, 0.03)';
      ctx.fillRect(bx, by, 192, 92);
      ctx.strokeStyle = isActive ? '#991b1b' : 'rgba(40, 32, 24, 0.35)';
      ctx.lineWidth = isActive ? 2.4 : 1.3;
      ctx.strokeRect(bx, by, 192, 92);

      ctx.fillStyle = '#1d1915';
      ctx.font = '700 18px ui-monospace, Menlo, monospace';
      ctx.fillText(`Q${item.num}`, bx + 12, by + 28);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#991b1b';
      ctx.font = '700 22px "Kaiti SC", serif';
      ctx.fillText(`${item.awardedScore.toFixed(0)}/${item.maxScore}`, bx + 180, by + 30);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#473c31';
      ctx.font = '500 14px "Noto Serif SC", serif';
      const tag = item.deferredInPass1
        ? '回马枪追回'
        : item.reviewFixedGain > 0
          ? '复查改错'
          : item.status === 'timeout'
            ? '超时未作'
            : '已阅采分';
      ctx.fillText(tag, bx + 12, by + 64);
    });

    ctx.fillStyle = '#473c31';
    ctx.font = '500 15px ui-monospace, Menlo, monospace';
    ctx.fillText(
      `回马枪 +${examPayload.comebackRecovered.toFixed(1)} · 三轮复查 +${examPayload.reviewRecovered.toFixed(1)} · 白卷 ${examPayload.timeoutBlanks}`,
      rightX,
      858
    );
    return;
  }

  // --- REPLAY MODE SPREAD: 40-Week Study Ledger & 6-Mock Calibration Sheet ---
  const mc = weekRec.monte_carlo;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#3b3025';
  ctx.font = '600 17px "Noto Serif SC", Georgia, serif';
  ctx.fillText('2026 全国硕士研究生招生考试 · 11408 备考实况卷', leftX + leftW / 2, 72);
  ctx.fillStyle = '#181410';
  ctx.font = '700 26px "Noto Serif SC", Georgia, serif';
  ctx.fillText(run.target_school_name, leftX + leftW / 2, 114);
  ctx.fillStyle = '#4a3e33';
  ctx.font = '500 17px ui-monospace, Menlo, monospace';
  ctx.fillText(
    `${run.profile_name} · ${ACT_LABELS[weekRec.act]} · Seed #${run.seed}`,
    leftX + leftW / 2,
    148
  );

  ctx.strokeStyle = '#241e18';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(leftX, 170);
  ctx.lineTo(leftX + leftW, 170);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#181410';
  ctx.font = '700 22px "Noto Serif SC", Georgia, serif';
  ctx.fillText(
    isFinal ? '一、初试四科卷面实得成绩' : `一、第 ${weekRec.week} 周四科预期得分与过线率`,
    leftX,
    220
  );

  let rowY = 278;
  for (const subj of SUBJECT_ORDER) {
    const score = isFinal ? run.final_exam.subject_scores[subj] : mc.subject_means[subj];
    const passRate = mc.single_pass_rates[subj] ?? 0;
    const maxScore = SUBJECT_MAX_SCORES[subj];

    ctx.fillStyle = '#1d1915';
    ctx.font = '600 20px "Noto Serif SC", Georgia, serif';
    ctx.fillText(`${SUBJECT_LABELS[subj]}（${maxScore}）`, leftX, rowY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#991b1b';
    ctx.font = '700 22px ui-monospace, Menlo, monospace';
    ctx.fillText(
      isFinal
        ? `${score.toFixed(1)} ${score >= run.final_exam.single_cutoffs[subj] ? '✓' : '✗'}`
        : `${score.toFixed(1)} · ${formatWinRatePct(passRate)}`,
      leftX + leftW,
      rowY
    );
    ctx.textAlign = 'left';

    // Ink progress bar
    ctx.fillStyle = 'rgba(40, 30, 20, 0.14)';
    ctx.fillRect(leftX, rowY + 14, leftW, 10);
    ctx.fillStyle = '#2b241c';
    ctx.fillRect(leftX, rowY + 14, leftW * Math.min(1, score / maxScore), 10);
    rowY += 86;
  }

  // Left footer stats
  ctx.strokeStyle = 'rgba(40, 30, 20, 0.32)';
  ctx.beginPath();
  ctx.moveTo(leftX, 742);
  ctx.lineTo(leftX + leftW, 742);
  ctx.stroke();

  ctx.fillStyle = '#181410';
  ctx.font = '700 22px "Noto Serif SC", Georgia, serif';
  ctx.fillText(
    isFinal
      ? `实得总分 ${run.final_exam.total_score.toFixed(1)} / 500`
      : `P50 预测总分 ${mc.p50.toFixed(1)}（${mc.p10.toFixed(0)}–${mc.p90.toFixed(0)}）`,
    leftX,
    788
  );
  ctx.fillStyle = '#991b1b';
  ctx.font = '700 24px ui-monospace, Menlo, monospace';
  ctx.fillText(`上岸胜率 ${formatWinRatePct(mc.win_rate)}`, leftX, 828);

  // --- RIGHT SPREAD: 6-Mock Trajectory + Week Notes ---
  ctx.fillStyle = '#181410';
  ctx.font = '700 24px "Noto Serif SC", Georgia, serif';
  ctx.fillText('二、阶段模考与贝叶斯后验校准录', rightX, 86);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#991b1b';
  ctx.font = '700 32px "Kaiti SC", Georgia, serif';
  ctx.fillText(
    isFinal ? (run.final_exam.admitted ? '拟录取 ✓' : '未过线 ✗') : `W${weekRec.week}/40`,
    rightX + rightW,
    86
  );
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#241e18';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(rightX, 108);
  ctx.lineTo(rightX + rightW, 108);
  ctx.stroke();

  const mocks = run.weeks.filter((w) => w.mock_exam !== null && w.week <= weekRec.week);
  let my = 158;
  if (mocks.length === 0) {
    ctx.fillStyle = '#5c4e40';
    ctx.font = '600 19px "Kaiti SC", Georgia, serif';
    ctx.fillText('当前处于基础开荒期，首轮模考将于 W16 开启。', rightX, my);
  } else {
    for (const mw of mocks.slice(-6)) {
      const m = mw.mock_exam!;
      ctx.fillStyle = '#1d1915';
      ctx.font = '700 18px "Noto Serif SC", Georgia, serif';
      ctx.fillText(`W${mw.week} · ${m.title}`, rightX, my);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#991b1b';
      ctx.font = '700 20px ui-monospace, Menlo, monospace';
      ctx.fillText(`${m.awarded_score.toFixed(1)} / ${m.max_score}`, rightX + rightW, my);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#4a3e33';
      ctx.font = '500 15px ui-monospace, Menlo, monospace';
      const resid = m.awarded_score - m.expected_score;
      ctx.fillText(
        `预期 ${m.expected_score.toFixed(1)} · 残差 ${resid >= 0 ? `+${resid.toFixed(1)}` : resid.toFixed(1)} · 胜率 ${formatWinRatePct(mw.monte_carlo.win_rate)}`,
        rightX,
        my + 26
      );

      ctx.strokeStyle = 'rgba(40, 30, 20, 0.16)';
      ctx.beginPath();
      ctx.moveTo(rightX, my + 40);
      ctx.lineTo(rightX + rightW, my + 40);
      ctx.stroke();
      my += 68;
    }
  }

  // Handwritten Monologue Note at Bottom Right
  ctx.fillStyle = 'rgba(26, 40, 68, 0.06)';
  ctx.fillRect(rightX, 620, rightW, 198);
  ctx.strokeStyle = 'rgba(26, 40, 68, 0.25)';
  ctx.strokeRect(rightX, 620, rightW, 198);

  ctx.fillStyle = '#182b4d';
  ctx.font = '700 18px "Kaiti SC", Georgia, serif';
  ctx.fillText('本周备考手记与心理独白：', rightX + 18, 654);
  ctx.font = '600 19px "Kaiti SC", Georgia, serif';
  wrapText(ctx, weekRec.monologue, rightX + 18, 692, rightW - 36, 30, 4);
}

/**
 * Render the upper-left Admission Card (480x300) CanvasTexture.
 */
export function renderAdmissionCardCanvas(
  canvas: HTMLCanvasElement,
  run: CompactRunLog,
  currentStep: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = 480;
  const H = 300;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  const isFinal = currentStep > run.weeks.length;
  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];
  const route = formatRouteDisplay(weekRec.active_math1_route);

  drawArchivalPaperBase(ctx, W, H, false);
  ctx.strokeStyle = '#2d251d';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, W - 24, H - 24);

  ctx.fillStyle = '#1b1713';
  ctx.font = '700 22px "Noto Serif SC", Georgia, serif';
  ctx.fillText('准 考 证 · 11408', 28, 52);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#991b1b';
  ctx.font = '700 18px ui-monospace, Menlo, monospace';
  ctx.fillText(isFinal ? 'FINAL' : `W${String(weekRec.week).padStart(2, '0')}/40`, W - 28, 52);
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#2d251d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(28, 68);
  ctx.lineTo(W - 28, 68);
  ctx.stroke();

  ctx.fillStyle = '#1d1915';
  ctx.font = '700 19px "Noto Serif SC", Georgia, serif';
  ctx.fillText(run.profile_name, 28, 108);

  ctx.fillStyle = '#473c31';
  ctx.font = '500 16px "Noto Serif SC", Georgia, serif';
  ctx.fillText(`路线：${route.shortLabel}`, 28, 144);
  ctx.fillText(`心态 SAN：${Math.round(weekRec.san)} / 100`, 28, 178);
  ctx.fillText(
    `解锁考点：${weekRec.unlocked_count}/78 · 均 R ${(weekRec.mean_r_unlocked * 100).toFixed(0)}%`,
    28,
    212
  );

  // Red wax seal
  ctx.save();
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(W - 68, 224, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#991b1b';
  ctx.textAlign = 'center';
  ctx.font = '700 15px "Noto Serif SC", serif';
  ctx.fillText(isFinal && run.final_exam.admitted ? '拟录取' : '11408', W - 68, 230);
  ctx.restore();
}

/**
 * Render the lined Scratch Pad (420x680) CanvasTexture.
 */
export function renderScratchPadCanvas(
  canvas: HTMLCanvasElement,
  run: CompactRunLog,
  currentStep: number,
  activeQuestion?: UnifiedExamQuestion | null
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = 420;
  const H = 680;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  const weekRec = run.weeks[Math.min(run.weeks.length - 1, Math.max(0, currentStep - 1))];

  drawArchivalPaperBase(ctx, W, H, false);

  // Lined rule lines
  ctx.strokeStyle = 'rgba(42, 62, 92, 0.2)';
  ctx.lineWidth = 1.2;
  for (let y = 78; y < H - 30; y += 38) {
    ctx.beginPath();
    ctx.moveTo(22, y);
    ctx.lineTo(W - 22, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#2d241c';
  ctx.font = '700 22px "Kaiti SC", Georgia, serif';
  ctx.fillText('演 草 纸 · 验算笔迹', 26, 52);

  ctx.fillStyle = '#182b4d';
  ctx.font = '600 19px "Kaiti SC", Georgia, serif';

  if (activeQuestion) {
    ctx.fillText(`Q${activeQuestion.num} (${activeQuestion.nodeId})`, 26, 112);
    ctx.fillText(`耗时: ${activeQuestion.timeSpentMin.toFixed(1)} min`, 26, 150);
    ctx.fillStyle = '#991b1b';
    ctx.fillText(
      `采分: ${activeQuestion.awardedScore.toFixed(1)} / ${activeQuestion.maxScore}`,
      26,
      188
    );
    ctx.fillStyle = '#182b4d';
    if (activeQuestion.trapNote) {
      wrapText(ctx, `坑点提示: ${activeQuestion.trapNote}`, 26, 236, W - 52, 34, 6);
    }
  } else {
    ctx.fillText(`W${weekRec.week} 投入 ${weekRec.hours_allocated.toFixed(1)} h`, 26, 112);
    ctx.fillText(`累计 ${weekRec.hours_cumulative.toFixed(0)} / ${run.budget_hours_total} h`, 26, 150);
    let ay = 202;
    for (const act of weekRec.actions.slice(0, 6)) {
      wrapText(ctx, `• ${act.note}`, 26, ay, W - 52, 34, 2);
      ay += 74;
    }
  }
}

/**
 * Render the Digital Stopwatch LCD screen (256x144) CanvasTexture.
 */
export function renderStopwatchCanvas(
  canvas: HTMLCanvasElement,
  topLabel: string,
  digits: string
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = 256;
  const H = 144;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  ctx.fillStyle = '#8e9d7d';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#333b2d';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, W - 8, H - 8);

  ctx.fillStyle = '#1a2417';
  ctx.font = '700 20px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(topLabel, W / 2, 42);

  ctx.font = '700 54px ui-monospace, Menlo, monospace';
  ctx.fillText(digits, W / 2, 108);
  ctx.textAlign = 'left';
}

/**
 * Render the 1024x256 aged Linear Map Scroll overlay showing W1 -> W40 -> Final progress.
 */
export function renderMapScrollCanvas(
  canvas: HTMLCanvasElement,
  run: CompactRunLog,
  currentStep: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = 1024;
  const H = 256;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#c6ac82');
  grad.addColorStop(0.08, '#e8d7b5');
  grad.addColorStop(0.92, '#e8d7b5');
  grad.addColorStop(1, '#c6ac82');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(46, 33, 21, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  ctx.fillStyle = '#261b12';
  ctx.font = '700 20px "Noto Serif SC", Georgia, serif';
  ctx.fillText('四 十 周 备 考 征 程 图', 28, 42);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#991b1b';
  ctx.font = '700 18px ui-monospace, Menlo, monospace';
  ctx.fillText(
    currentStep > 40 ? 'FINAL · 11408 初试' : `CURRENT: W${String(currentStep).padStart(2, '0')} / 40`,
    W - 28,
    42
  );
  ctx.textAlign = 'left';

  const startX = 48;
  const endX = W - 48;
  const totalSteps = 41;
  const stepX = (s: number) => startX + ((s - 1) / (totalSteps - 1)) * (endX - startX);
  const stepY = (s: number) => 142 + Math.sin(s * 0.45) * 26;

  // Future dashed path
  ctx.save();
  ctx.strokeStyle = 'rgba(65, 50, 36, 0.38)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  for (let s = 1; s <= totalSteps; s++) {
    if (s === 1) ctx.moveTo(stepX(s), stepY(s));
    else ctx.lineTo(stepX(s), stepY(s));
  }
  ctx.stroke();
  ctx.restore();

  // Completed solid ink path
  ctx.save();
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let s = 1; s <= Math.min(totalSteps, Math.max(1, currentStep)); s++) {
    if (s === 1) ctx.moveTo(stepX(s), stepY(s));
    else ctx.lineTo(stepX(s), stepY(s));
  }
  ctx.stroke();
  ctx.restore();

  // Draw all 41 nodes
  for (let s = 1; s <= totalSteps; s++) {
    const x = stepX(s);
    const y = stepY(s);
    const w = s <= run.weeks.length ? run.weeks[s - 1] : null;
    const isMock = Boolean(w?.mock_exam);
    const isEvent = Boolean(w?.event);
    const isSwitch = Boolean(w?.route_switch);
    const isDone = s <= currentStep;

    ctx.beginPath();
    ctx.arc(x, y, s === 41 ? 11 : isMock ? 8.5 : isEvent || isSwitch ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle =
      s === 41 || isMock
        ? '#991b1b'
        : isEvent
          ? '#b45309'
          : isDone
            ? '#291f17'
            : '#b59d79';
    ctx.fill();
    ctx.strokeStyle = s === currentStep ? '#f5d999' : '#261b12';
    ctx.lineWidth = s === currentStep ? 3 : 1.5;
    ctx.stroke();

    if (s === 1 || s === 16 || s === 30 || s === 40 || s === 41) {
      ctx.fillStyle = '#2d2116';
      ctx.font = '700 13px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(s === 41 ? '初试' : `W${s}`, x, y + 26);
      ctx.textAlign = 'left';
    }
  }
}
