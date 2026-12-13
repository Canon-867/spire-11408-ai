import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../App';
import {
  computeKnowledgeDagLayout,
  getRelatedDagNodeIds,
  simulateRecallPreview,
} from '../lib/dagLayout';
import { evaluateRubricStepProb, verifyFillAnswer } from '../lib/irtEngine';
import { createFallbackRunLog, getSchoolCutoffOrFallback } from '../lib/logLoader';
import { generateBattleReportMarkdown } from '../lib/reportCanvas';
import type { KnowledgeNode } from '../types/schema';

afterEach(() => {
  cleanup();
});

function loadReal78Cards(): KnowledgeNode[] {
  const dir = path.resolve(process.cwd(), 'public', 'data', 'cards');
  if (!fs.existsSync(dir)) return [];
  const files = ['math1.json', 'cs408.json', 'eng1.json', 'politics.json'];
  const all: KnowledgeNode[] = [];
  for (const f of files) {
    const p = path.join(dir, f);
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
      const arr = Array.isArray(parsed) ? parsed : parsed.nodes ?? [];
      all.push(...arr);
    }
  }
  return all;
}

describe('dagLayout.ts (WS-5 Knowledge StarMap)', () => {
  it('computes finite, NaN-free coordinates for all 78 real canonical 11408 nodes', () => {
    const cards = loadReal78Cards();
    expect(cards.length).toBe(78);

    const run = createFallbackRunLog();
    const layout = computeKnowledgeDagLayout(cards, run.weeks[39].node_states, 'all');

    expect(layout.nodes).toHaveLength(78);
    expect(Number.isFinite(layout.width)).toBe(true);
    expect(Number.isFinite(layout.height)).toBe(true);
    expect(layout.laneHeaders).toHaveLength(4);

    for (const n of layout.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
      expect(Number.isNaN(n.x)).toBe(false);
      expect(Number.isNaN(n.y)).toBe(false);
    }
    for (const e of layout.edges) {
      expect(Number.isFinite(e.x1)).toBe(true);
      expect(Number.isFinite(e.y1)).toBe(true);
      expect(Number.isFinite(e.x2)).toBe(true);
      expect(Number.isFinite(e.y2)).toBe(true);
    }

    // Verify ancestor/descendant traversal on a node that has prereqs
    const nodeWithPrereq = layout.nodes.find((n) => n.node.prereq_ids.length > 0);
    expect(nodeWithPrereq).toBeTruthy();
    if (nodeWithPrereq) {
      const rel = getRelatedDagNodeIds(nodeWithPrereq.id, layout.edges);
      expect(rel.ancestors.size).toBeGreaterThan(0);
    }
  });

  it('simulates exam-hall recall corruption tiers accurately across R thresholds', () => {
    const cards = loadReal78Cards();
    const sample = cards[0];
    expect(simulateRecallPreview(sample, undefined, []).level).toBe('blank');
    expect(simulateRecallPreview(sample, [0.91, 0.8, 0.8, 30], []).level).toBe('clear');
    expect(simulateRecallPreview(sample, [0.72, 0.7, 0.7, 15], []).level).toBe('foggy');
    expect(simulateRecallPreview(sample, [0.45, 0.6, 0.6, 8], []).level).toBe('corrupted');
    expect(simulateRecallPreview(sample, [0.2, 0.5, 0.5, 4], []).level).toBe('blank');
  });
});

describe('irtEngine.ts (WS-5 Exam Desk & IRT Mirror)', () => {
  it('matches Python logistic IRT monotonicity, year difficulty shift, and prevPassed cascade', () => {
    const step = {
      depthWeight: 0.6,
      profWeight: 0.4,
      stepDifficulty: 0.55,
      memoryWeight: 0.5,
      dependsOnPrev: true,
      linkedNodeId: 'math1.calculus.indefinite_integral',
    };

    const strong = evaluateRubricStepProb(
      step,
      { unlocked: true, retrievability: 0.92, depth: 0.85, proficiency: 0.82 },
      { unlocked: true, retrievability: 0.9, depth: 0.84, proficiency: 0.8 }
    );
    const weak = evaluateRubricStepProb(
      step,
      { unlocked: true, retrievability: 0.45, depth: 0.5, proficiency: 0.48 },
      { unlocked: true, retrievability: 0.4, depth: 0.45, proficiency: 0.4 }
    );
    const hardYear = evaluateRubricStepProb(
      step,
      { unlocked: true, retrievability: 0.92, depth: 0.85, proficiency: 0.82 },
      { unlocked: true, retrievability: 0.9, depth: 0.84, proficiency: 0.8 },
      { examYearDifficulty: 'hard' }
    );
    const prevFailed = evaluateRubricStepProb(
      step,
      { unlocked: true, retrievability: 0.92, depth: 0.85, proficiency: 0.82 },
      { unlocked: true, retrievability: 0.9, depth: 0.84, proficiency: 0.8 },
      { prevPassed: false }
    );

    expect(strong.passProb).toBeGreaterThan(weak.passProb);
    expect(strong.passProb).toBeGreaterThan(hardYear.passProb);
    expect(prevFailed.passProb).toBeCloseTo(strong.passProb * 0.25, 2);
    expect(verifyFillAnswer(' 1 / 2 ', ['1/2', '0.5'])).toBe(true);
    expect(verifyFillAnswer('0.5', ['1/2', '0.5'])).toBe(true);
    expect(verifyFillAnswer('3', ['1/2', '0.5'])).toBe(false);
  });
});

describe('Wave 2 Integrated Studio Views (#9, #11, #12, #14)', () => {
  it('renders ExamDesk + Audit Drawer + Hand-Play, Arena, Copilot, and Battle Report without forbidden terms', () => {
    const run = createFallbackRunLog();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
    );

    render(<App initialRun={run} />);

    // 1. Exam Desk (#11): switch to exam mode, open Audit Drawer, toggle Hand-Play
    fireEvent.click(screen.getByRole('button', { name: '考桌真卷与手操' }));
    expect(screen.getByRole('region', { name: /考桌真卷与交互手操/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '采分审计' }));
    expect(screen.getByRole('complementary', { name: /单题采分点与 IRT 审计抽屉/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '关闭单题审计抽屉' }));

    // Switch to Hand-Play mode and submit an answer
    fireEvent.click(screen.getByRole('button', { name: /亲自手操做题/i }));
    expect(screen.getByText(/考研数学（一）考桌手操精练卷/)).toBeTruthy();
    fireEvent.click(screen.getByText(/a = 1\/6, k = 3/));
    fireEvent.click(screen.getByRole('button', { name: /立即交卷并红笔阅卷/i }));
    expect(screen.getByText(/5 \/ 35 分/)).toBeTruthy();

    // 2. Arena (#12)
    fireEvent.click(screen.getByRole('button', { name: '多流派同台' }));
    expect(screen.getByRole('region', { name: /多流派同台竞速擂台/i })).toBeTruthy();
    expect(screen.getByText(/同场初试排行榜/)).toBeTruthy();

    // 3. Human Copilot (#12 What-If)
    fireEvent.click(screen.getByRole('button', { name: '人类What-If参谋' }));
    expect(screen.getByRole('region', { name: /人类 What-If 备考参谋/i })).toBeTruthy();
    expect(screen.getByText(/4 路反事实策略分支预测/)).toBeTruthy();

    // 4. Battle Report (#14)
    fireEvent.click(screen.getByRole('button', { name: '战报导出' }));
    expect(screen.getByRole('region', { name: /40 周战报与高清分享导出/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Markdown 战报/i }));
    expect(screen.getByText(/Spire-11408-AI 40 周考研战报/)).toBeTruthy();

    // Verify markdown report generator output & zero forbidden terms
    const school = getSchoolCutoffOrFallback([], run.target_school_id, run.target_school_name);
    const md = generateBattleReportMarkdown(run, school);
    expect(md).toContain('初试四科成绩单');
    expect(md).not.toMatch(/遗物|药水|怪物/);

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/遗物|药水|怪物/);

    fetchSpy.mockRestore();
  });
});
