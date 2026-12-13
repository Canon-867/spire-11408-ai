import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CodexModal } from '../components/codex/CodexModal';
import { StartScreen } from '../components/start/StartScreen';
import {
  acknowledgeHumanMockExam,
  applyHumanEventChoice,
  applyHumanRouteSelection,
  applyHumanStudyCard,
  computeSanHealthRisk,
  createNewHumanGame,
} from '../lib/humanGameEngine';
import type {
  KaoyanRoutesAndResourcesCatalog,
  RandomEventDef,
  SchoolCutoff,
} from '../types/schema';

const DEMO_SCHOOL: SchoolCutoff = {
  school_id: 'zju_cs',
  school_name: '浙江大学（计算机学院）',
  tier: 'C9',
  history: [],
  cutoff_model: {
    total_mean: 392,
    total_std: 9,
    single_cutoffs: { math1: 85, cs408: 85, eng1: 55, politics: 55 },
  },
};

describe('v0.5.0 Human Playable Mode, Kaoyan Routes/Resources Catalog, and Event Codex', () => {
  it('validates kaoyan_routes_and_resources.json schema, 蓝基础·红强化派, and T0-T3 resource tiers', () => {
    const raw = readFileSync(
      resolve(__dirname, '../../public/data/curricula/kaoyan_routes_and_resources.json'),
      'utf-8'
    );
    const catalog = JSON.parse(raw) as KaoyanRoutesAndResourcesCatalog;

    expect(catalog.routes.length).toBeGreaterThanOrEqual(6);
    expect(catalog.routes.some((r) => r.route_id === 'blue_base_red_reinforce')).toBe(true);
    expect(catalog.resources.length).toBeGreaterThanOrEqual(32);

    const tiers = new Set(catalog.resources.map((r) => r.tier));
    expect(tiers.has('T0')).toBe(true);
    expect(tiers.has('T1')).toBe(true);
    expect(tiers.has('T2')).toBe(true);
    expect(tiers.has('T3')).toBe(true);

    // Zero forbidden terms
    expect(raw).not.toMatch(/遗物|药水|怪物|卡通人物/);
  });

  it('runs human playable loop through W1-W2 fixed intel events, W3 route choice, W4-W7 study cards, and W8 auto mock exam', () => {
    const eventsRaw = JSON.parse(
      readFileSync(resolve(__dirname, '../../public/data/events/events.json'), 'utf-8')
    ) as { events: RandomEventDef[] };
    const guide = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../public/data/curricula/kaoyan_routes_and_resources.json'),
        'utf-8'
      )
    ) as KaoyanRoutesAndResourcesCatalog;

    let state = createNewHumanGame({
      school: DEMO_SCHOOL,
      yearDifficulty: 'normal',
      backgroundId: 'cs_steady',
      seed: 11408,
    });

    // W1 fixed onboarding event
    expect(state.week).toBe(1);
    expect(state.phase).toBe('onboarding_event');
    expect(state.activeEvent?.event_id).toBe('evt_onboard_w1_school_intel');
    state = applyHumanEventChoice(state, state.activeEvent!.choices[0], eventsRaw.events);

    // W2 fixed onboarding event
    expect(state.week).toBe(2);
    expect(state.phase).toBe('onboarding_event');
    expect(state.activeEvent?.event_id).toBe('evt_onboard_w2_resource_audit');
    state = applyHumanEventChoice(state, state.activeEvent!.choices[1], eventsRaw.events);

    // W3 fixed senior route selection (choose 蓝基础·红强化派)
    expect(state.week).toBe(3);
    expect(state.phase).toBe('route_selection');
    const blueRed = guide.routes.find((r) => r.route_id === 'blue_base_red_reinforce')!;
    state = applyHumanRouteSelection(state, blueRed, eventsRaw.events);
    expect(state.chosenRoute?.route_id).toBe('blue_base_red_reinforce');

    // Advance W4 -> W10 (first auto-simulated mock exam in 48-week default with zero manual solving)
    while (state.week < 10) {
      if (state.phase === 'weekly_decision') {
        state = applyHumanStudyCard(state, state.activeStudyCards[0], eventsRaw.events);
      } else if (state.phase === 'random_event' && state.activeEvent) {
        state = applyHumanEventChoice(state, state.activeEvent.choices[0], eventsRaw.events);
      } else {
        break;
      }
    }

    expect(state.week).toBe(10);
    expect(state.phase).toBe('mock_exam');
    expect(state.activeExam).not.toBeNull();
    expect(state.activeExam!.totalScore).toBeGreaterThan(100);

    state = acknowledgeHumanMockExam(state, eventsRaw.events);
    expect(state.week).toBe(11);
  });

  it('increases negative/low-yield event weight and rebound SAN recovery when SAN and Health are low', () => {
    const healthy = computeSanHealthRisk(88, 92);
    const stressed = computeSanHealthRisk(38, 45);

    expect(stressed.negativeWeightMult).toBeGreaterThan(healthy.negativeWeightMult);
    expect(stressed.lowYieldWeightMult).toBeGreaterThan(healthy.lowYieldWeightMult);
    expect(stressed.reboundSanRecovery).toBeGreaterThan(healthy.reboundSanRecovery);
    expect(stressed.riskLabel).toBe('高压预警');
  });

  it('renders StartScreen and CodexModal with Event Pool Compendium, Routes, and Resource Tiers', () => {
    const eventsRaw = JSON.parse(
      readFileSync(resolve(__dirname, '../../public/data/events/events.json'), 'utf-8')
    ) as { events: RandomEventDef[] };
    const guide = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../public/data/curricula/kaoyan_routes_and_resources.json'),
        'utf-8'
      )
    ) as KaoyanRoutesAndResourcesCatalog;

    const { unmount } = render(
      <StartScreen
        schools={[DEMO_SCHOOL]}
        savedHumanGame={null}
        onStartNewHumanGame={() => {}}
        onContinueHumanGame={() => {}}
        onEnterAiStudio={() => {}}
        onOpenCodex={() => {}}
        onOpenSettings={() => {}}
      />
    );
    expect(screen.getByText(/人类玩家模式/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /进入 AI 实况演播室/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: '设置' })).toBeTruthy();
    unmount();

    render(
      <CodexModal
        initialTab="events"
        events={eventsRaw.events}
        kaoyanGuide={guide}
        encounteredEventIds={['evt_onboard_w1_school_intel']}
        onClose={() => {}}
      />
    );
    const dialog = screen.getByRole('dialog', { name: '考研图鉴与资料评级' });
    expect(within(dialog).getByText(/事件池图鉴 \(63\)/)).toBeTruthy();
    expect(within(dialog).getByText('本局已触发 ✓')).toBeTruthy();

    // Switch to Routes tab
    fireEvent.click(within(dialog).getByRole('button', { name: /考研流派路线/ }));
    expect(within(dialog).getByText('蓝基础·红强化派')).toBeTruthy();

    // Switch to Resources tab
    fireEvent.click(within(dialog).getByRole('button', { name: /视频课\/教材\/习题评级/ }));
    expect(within(dialog).getAllByText(/T0 · 必入神作/).length).toBeGreaterThan(0);
  });
});
