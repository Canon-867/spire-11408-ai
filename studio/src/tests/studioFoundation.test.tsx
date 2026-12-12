import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';
import {
  computeDeskTransforms,
  computeMatrix3d,
  DESK_QUADS,
  type QuadPoints,
} from '../lib/homography';
import { createFallbackRunLog, parseAndValidateRunLog } from '../lib/logLoader';

afterEach(() => {
  cleanup();
});

function applyMatrix3dToPoint(matrixCss: string, x: number, y: number): [number, number] {
  const nums = matrixCss
    .replace(/^matrix3d\(/, '')
    .replace(/\)$/, '')
    .split(',')
    .map(Number);
  expect(nums).toHaveLength(16);
  // CSS matrix3d is column-major
  const X = nums[0] * x + nums[4] * y + nums[12];
  const Y = nums[1] * x + nums[5] * y + nums[13];
  const W = nums[3] * x + nums[7] * y + nums[15];
  return [X / W, Y / W];
}

describe('homography.ts', () => {
  it('maps 4 rectangle corners accurately onto arbitrary destination quad', () => {
    const w = DESK_QUADS.paper.w;
    const h = DESK_QUADS.paper.h;
    const dst: QuadPoints = [
      [331.6, 102.1],
      [1067.8, 96.8],
      [1159.9, 639.0],
      [266.9, 635.9],
    ];

    const css = computeMatrix3d(w, h, dst);
    expect(css).toMatch(/^matrix3d\(/);

    const srcCorners: Array<[number, number]> = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ];
    srcCorners.forEach(([sx, sy], idx) => {
      const [px, py] = applyMatrix3dToPoint(css, sx, sy);
      expect(px).toBeCloseTo(dst[idx][0], 2);
      expect(py).toBeCloseTo(dst[idx][1], 2);
    });
  });

  it('computes all 4 desk surface transforms and guards zero stage size', () => {
    const t = computeDeskTransforms(1376, 768);
    expect(t.paper).toContain('matrix3d(');
    expect(t.card).toContain('matrix3d(');
    expect(t.scratch).toContain('matrix3d(');
    expect(t.lcd).toContain('matrix3d(');

    const id = computeDeskTransforms(0, 0);
    expect(id.paper).toBe('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)');
  });
});

describe('logLoader.ts', () => {
  it('parses and normalizes both 0.2.0 and 0.3.0 run logs cleanly', () => {
    const base = createFallbackRunLog();
    const v3 = {
      ...base,
      schema_version: '0.3.0',
      candidate_id: 'ordinary_fulltime',
      exam_year_difficulty: 'hard',
      math1_exam_strategy: 'two_pass_disciplined',
    };
    const parsed = parseAndValidateRunLog(JSON.stringify(v3));
    expect(parsed.schema_version).toBe('0.3.0');
    expect(parsed.candidate_id).toBe('ordinary_fulltime');
    expect(parsed.exam_year_difficulty).toBe('hard');
    expect(parsed.math1_exam_strategy).toBe('two_pass_disciplined');
    expect(parsed.weeks).toHaveLength(40);
    expect(parsed.weeks[16].route_switch?.to_route).toBe('math1_hybrid_wu_zhang_reinforce');
    expect(parsed.weeks[23].event?.title).toBe('自习室邻桌通宵背书外放');
  });

  it('validates all real repository runs/*.run_log.json files', () => {
    const runsDir = path.resolve(process.cwd(), '..', 'runs');
    if (!fs.existsSync(runsDir)) return;
    const files = fs.readdirSync(runsDir).filter((f) => f.endsWith('.run_log.json'));
    expect(files.length).toBeGreaterThanOrEqual(4);
    for (const file of files) {
      const text = fs.readFileSync(path.join(runsDir, file), 'utf-8');
      const log = parseAndValidateRunLog(text);
      expect(log.weeks).toHaveLength(40);
      expect(log.final_exam.total_score).toBeGreaterThan(0);
      expect(Object.keys(log.weeks[39].node_states).length).toBeGreaterThan(20);
    }
  });

  it('throws clear errors on malformed JSON or missing weeks', () => {
    expect(() => parseAndValidateRunLog('{not json')).toThrow(/JSON 解析失败/);
    expect(() => parseAndValidateRunLog(JSON.stringify({ run_id: 'x' }))).toThrow(/weeks/);
  });
});

describe('Spire Studio Shell (Wave 1)', () => {
  it('renders 75° walnut desk, top HUD, AI Win-Rate popover, timeline scrubber, and decision modal', () => {
    const run = createFallbackRunLog();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
    );

    render(<App initialRun={run} />);

    // Stage & image
    expect(screen.getByTestId('desk-stage')).toBeTruthy();
    const img = screen.getByAltText('75° 俯视实拍胡桃木考研书桌') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/assets/exam_desk_daylight.webp');

    // Top HUD & AI Win-Rate badge
    const winBadge = screen.getByRole('button', { name: /AI 预测胜率/i });
    fireEvent.click(winBadge);
    expect(screen.getByRole('dialog', { name: /40周 985 胜率/i })).toBeTruthy();
    expect(screen.getByRole('img', { name: /40周胜率折线图/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '关闭胜率曲线' }));

    // Jump to W17 (route_switch)
    fireEvent.click(screen.getByRole('button', { name: '跳转到第 17 周' }));
    const w17Modal = screen.getByRole('region', { name: '第 17 周策略抉择卡' });
    expect(within(w17Modal).getByText(/数学一换轨/)).toBeTruthy();

    // Jump to W24 (? random event)
    fireEvent.click(screen.getByRole('button', { name: '跳转到第 24 周' }));
    const w24Modal = screen.getByRole('region', { name: '第 24 周策略抉择卡' });
    expect(within(w24Modal).getByText(/自习室邻桌通宵背书外放/)).toBeTruthy();

    // Jump to W16 (mini_mock) and click inspect button
    fireEvent.click(screen.getByRole('button', { name: '跳转到第 16 周' }));
    const inspectMockBtn = screen.getByRole('button', { name: /查看 W16 模考真卷与答题卡/i });
    fireEvent.click(inspectMockBtn);
    expect(screen.getByRole('region', { name: /考桌真卷与交互手操/i })).toBeTruthy();

    // Knowledge Deck & StarMap placeholder
    fireEvent.click(screen.getByRole('button', { name: /知识卡组/i }));
    expect(screen.getByRole('complementary', { name: /11408 知识卡组抽屉/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /展开 78 节点知识星图/i }));
    expect(screen.getByRole('region', { name: /78 节点 11408 知识星图/i })).toBeTruthy();

    // Verify NO forbidden Spire monster/relic/potion terminology
    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/遗物|药水|怪物/);

    fetchSpy.mockRestore();
  });

  it('supports Wave 2 custom slot renderers for exam and arena modes', () => {
    const run = createFallbackRunLog();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
    );

    render(
      <App
        initialRun={run}
        renderExamView={(ctx) => ({
          paperSlot: <div data-testid="wave2-exam-paper">Custom Exam W{ctx.currentWeek.week}</div>,
        })}
        renderArenaView={() => <div data-testid="wave2-arena">Custom Arena</div>}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '考桌真卷与手操' }));
    expect(screen.getByTestId('wave2-exam-paper').textContent).toContain('Custom Exam W1');

    fireEvent.click(screen.getByRole('button', { name: '多流派同台' }));
    expect(screen.getByTestId('wave2-arena').textContent).toContain('Custom Arena');

    fetchSpy.mockRestore();
  });
});
