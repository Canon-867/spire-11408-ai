import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';
import { buildWeekDecisionDeck } from '../lib/decisionCards';
import { createFallbackRunLog } from '../lib/logLoader';
import type { KnowledgeNode, RandomEventDef } from '../types/schema';

afterEach(() => {
  cleanup();
});

function loadRealCatalogs(): { events: RandomEventDef[]; cards: KnowledgeNode[] } {
  const eventsPath = path.resolve(process.cwd(), 'public', 'data', 'events', 'events.json');
  const eventsRaw = fs.existsSync(eventsPath)
    ? JSON.parse(fs.readFileSync(eventsPath, 'utf-8'))
    : [];
  const events: RandomEventDef[] = Array.isArray(eventsRaw)
    ? eventsRaw
    : eventsRaw.events ?? [];

  const cardsDir = path.resolve(process.cwd(), 'public', 'data', 'cards');
  const cards: KnowledgeNode[] = [];
  for (const file of ['math1.json', 'cs408.json', 'eng1.json', 'politics.json']) {
    const p = path.join(cardsDir, file);
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
      const arr = Array.isArray(parsed) ? parsed : parsed.nodes ?? [];
      cards.push(...arr);
    }
  }
  return { events, cards };
}

describe('v0.4.1 Centered Slay-the-Spire 3-Choice Decision Deck', () => {
  it('builds 3 contrasting choice cards with 1 chosen and concrete effects across study/mock/switch/event weeks', () => {
    const run = createFallbackRunLog();
    const { events, cards } = loadRealCatalogs();

    for (let i = 0; i < run.weeks.length; i++) {
      const wk = run.weeks[i];
      const prev = i > 0 ? run.weeks[i - 1] : null;
      const deck = buildWeekDecisionDeck({
        run,
        weekRec: wk,
        prevWeekRec: prev,
        eventsCatalog: events,
        cardsCatalog: cards,
      });

      expect(deck.cards).toHaveLength(3);
      const chosen = deck.cards.filter((c) => c.chosen);
      const unchosen = deck.cards.filter((c) => !c.chosen);
      expect(chosen).toHaveLength(1);
      expect(unchosen).toHaveLength(2);
      expect(chosen[0].tag).toContain('AI 已选');

      for (const c of deck.cards) {
        expect(c.headline.trim().length).toBeGreaterThan(2);
        expect(c.subSummary.trim().length).toBeGreaterThan(2);
        expect(c.effects.length).toBeGreaterThanOrEqual(2);
        expect(c.artUrl).toMatch(/^\/assets\/art\/.+\.webp$/);
        const combined = `${c.headline} ${c.subSummary} ${c.effects.map((e) => `${e.label}${e.value}`).join(' ')}`;
        expect(combined).not.toMatch(/遗物|药水|怪物/);
      }
    }

    // Specific weeks check
    const w16 = buildWeekDecisionDeck({
      run,
      weekRec: run.weeks[15],
      prevWeekRec: run.weeks[14],
      eventsCatalog: events,
      cardsCatalog: cards,
    });
    expect(w16.kind).toBe('mock');

    const w17 = buildWeekDecisionDeck({
      run,
      weekRec: run.weeks[16],
      prevWeekRec: run.weeks[15],
      eventsCatalog: events,
      cardsCatalog: cards,
    });
    expect(w17.kind).toBe('route_switch');

    const w24 = buildWeekDecisionDeck({
      run,
      weekRec: run.weeks[23],
      prevWeekRec: run.weeks[22],
      eventsCatalog: events,
      cardsCatalog: cards,
    });
    expect(w24.kind).toBe('event');
    expect(w24.promptTitle).toContain('自习室邻桌通宵背书外放');

    // Period-specific events catalog validation (v0.4.0)
    expect(events.length).toBeGreaterThanOrEqual(36);
    const periods = new Set(events.map((e) => e.period_id).filter(Boolean));
    expect(periods.size).toBeGreaterThanOrEqual(8);
    for (const ev of events) {
      expect(ev.choices).toHaveLength(3);
      expect(ev.period_label).toBeTruthy();
    }

    const milestoneEv = events.find((e) => e.event_tier === 'milestone') ?? events[0];
    const syntheticPeriodDeck = buildWeekDecisionDeck({
      run,
      weekRec: {
        ...run.weeks[24],
        event: {
          event_id: milestoneEv.event_id,
          title: milestoneEv.title,
          act: milestoneEv.act,
          period_id: milestoneEv.period_id,
          period_label: milestoneEv.period_label,
          calendar_month: milestoneEv.calendar_month,
          event_tier: milestoneEv.event_tier,
          description: milestoneEv.description,
          choice_id: milestoneEv.choices[0].choice_id,
          choice_label: milestoneEv.choices[0].label,
          choice_description: milestoneEv.choices[0].description,
          san_delta: milestoneEv.choices[0].san_delta,
        },
      },
      prevWeekRec: run.weeks[23],
      eventsCatalog: events,
      cardsCatalog: cards,
    });
    expect(syntheticPeriodDeck.phaseBadge).toContain(milestoneEv.period_label!);
  });

  it('renders centered 3-choice decision cards, minimalist HUD, and 场景与局 popover in App', () => {
    const run = createFallbackRunLog();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
    );

    render(<App initialRun={run} />);

    // Default W1 decision spread renders 3 cards (1 chosen, 2 unchosen)
    const w1Modal = screen.getByRole('region', { name: '第 1 周策略抉择卡' });
    const spread = within(w1Modal).getByLabelText('策略三选一卡牌');
    const cards = within(spread).getAllByRole('article');
    expect(cards).toHaveLength(3);
    expect(cards.filter((c) => c.getAttribute('data-chosen') === 'true')).toHaveLength(1);
    expect(cards.filter((c) => c.getAttribute('data-chosen') === 'false')).toHaveLength(2);
    expect(within(spread).getAllByText('AI 已选 ✓')).toHaveLength(1);
    expect(within(spread).getAllByText('未选')).toHaveLength(2);

    // Collapse & restore centered decision spread
    fireEvent.click(within(w1Modal).getByRole('button', { name: '收起弹窗查看桌面' }));
    const expandBtn = screen.getByRole('button', { name: /展开 W1 本周抉择卡/i });
    expect(expandBtn).toBeTruthy();
    fireEvent.click(expandBtn);
    expect(screen.getByRole('region', { name: '第 1 周策略抉择卡' })).toBeTruthy();

    // Open minimalist HUD 场景与局 popover dialog
    fireEvent.click(screen.getByRole('button', { name: /场景与局/i }));
    const settingsDialog = screen.getByRole('dialog', { name: '场景与实况设置' });
    expect(within(settingsDialog).getByLabelText('切换实况局日志')).toBeTruthy();
    expect(within(settingsDialog).getByRole('button', { name: /🕯 冥刻台灯/ })).toBeTruthy();
    expect(within(settingsDialog).getByLabelText('桌面曝光')).toBeTruthy();
    fireEvent.click(within(settingsDialog).getByRole('button', { name: '关闭场景与实况设置' }));
    expect(screen.queryByRole('dialog', { name: '场景与实况设置' })).toBeNull();

    // Verify W17 route switch and W24 event still render cleanly in 3-card layout
    fireEvent.click(screen.getByRole('button', { name: '跳转到第 17 周' }));
    const w17Modal = screen.getByRole('region', { name: '第 17 周策略抉择卡' });
    expect(within(w17Modal).getByText(/数学一换轨/)).toBeTruthy();
    expect(within(w17Modal).getAllByRole('article')).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: '跳转到第 24 周' }));
    const w24Modal = screen.getByRole('region', { name: '第 24 周策略抉择卡' });
    expect(within(w24Modal).getByText(/自习室邻桌通宵背书外放/)).toBeTruthy();
    expect(within(w24Modal).getAllByRole('article')).toHaveLength(3);

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/遗物|药水|怪物/);

    fetchSpy.mockRestore();
  });
});
