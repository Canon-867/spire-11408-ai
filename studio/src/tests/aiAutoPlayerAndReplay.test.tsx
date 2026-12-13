import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  decideNextHumanTurnWithAi,
  decideWithBuiltinAi,
  type AiAgentConfig,
} from '../lib/aiAutoPlayer';
import {
  acknowledgeHumanMockExam,
  applyHumanEventChoice,
  applyHumanRouteSelection,
  applyHumanSchoolRegistration,
  applyHumanStudyCard,
  archiveHumanRun,
  buildHumanRunLog,
  createNewHumanGame,
  estimateScoresAndWinRate,
  loadArchivedRuns,
} from '../lib/humanGameEngine';
import type {
  KaoyanRoutesAndResourcesCatalog,
  RandomEventDef,
  SchoolCutoff,
} from '../types/schema';

describe('v0.6.2 48-Week (4x12) + Extra Turns, Real AI Auto-Player, Late Politics, English Strategies, Regional Grading Bias, and School Registration', () => {
  it('auto-plays full 48-week (4x12) run through W37 official school registration, records 1-sentence reasons, and archives for replay', () => {
    const eventsRaw = JSON.parse(
      readFileSync(resolve(__dirname, '../../public/data/events/events.json'), 'utf-8')
    ) as { events: RandomEventDef[] };
    const guide = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../public/data/curricula/kaoyan_routes_and_resources.json'),
        'utf-8'
      )
    ) as KaoyanRoutesAndResourcesCatalog;
    const schoolsRaw = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../public/data/schools/schools_11408_ranking.json'),
        'utf-8'
      )
    ) as { schools: SchoolCutoff[] };

    expect(schoolsRaw.schools).toHaveLength(24);
    const pku = schoolsRaw.schools.find((s) => s.school_id === 'pku_cs_11408') ?? schoolsRaw.schools[0];

    let state = createNewHumanGame({
      school: pku,
      yearDifficulty: 'hard',
      backgroundId: 'cs_steady',
      englishStrategy: 'app_vocab_first',
      politicsStrategy: 'sept_sprint',
      seed: 202606,
      playedBy: 'ai',
    });

    expect(state.totalWeeks).toBe(48);
    expect(state.extraWeeks).toBe(0);

    let sawRegistration = false;
    let earlyPoliticsScheduled = false;
    let safety = 0;

    while (state.phase !== 'final_exam' && safety < 80) {
      safety += 1;
      // For 48 weeks, sept_sprint starts at W31 (48 - 17)
      if (state.week < 31 && state.phase === 'weekly_decision') {
        if (state.activeStudyCards.some((c) => c.subject === 'politics')) {
          earlyPoliticsScheduled = true;
        }
      }

      const decision = decideWithBuiltinAi(state, guide.routes, 'balanced', schoolsRaw.schools);
      expect(decision.reason.length).toBeGreaterThanOrEqual(10);
      expect(decision.source).toBe('builtin');

      const meta = {
        reason: decision.reason,
        source: decision.source,
        modelLabel: decision.modelLabel,
      };

      if (
        (state.phase === 'onboarding_event' || state.phase === 'random_event') &&
        state.activeEvent
      ) {
        state = applyHumanEventChoice(
          state,
          state.activeEvent.choices[decision.choiceIndex],
          eventsRaw.events,
          meta
        );
      } else if (state.phase === 'route_selection') {
        state = applyHumanRouteSelection(
          state,
          guide.routes[decision.choiceIndex],
          eventsRaw.events,
          meta
        );
      } else if (state.phase === 'school_registration') {
        sawRegistration = true;
        expect(state.week).toBe(37); // 48 - 11 = W37
        state = applyHumanSchoolRegistration(
          state,
          schoolsRaw.schools[decision.choiceIndex],
          eventsRaw.events,
          meta
        );
      } else if (state.phase === 'weekly_decision') {
        state = applyHumanStudyCard(
          state,
          state.activeStudyCards[decision.choiceIndex],
          eventsRaw.events,
          meta
        );
      } else if (state.phase === 'mock_exam') {
        state = acknowledgeHumanMockExam(state, eventsRaw.events, meta);
      }
    }

    expect(earlyPoliticsScheduled).toBe(false);
    expect(sawRegistration).toBe(true);
    expect(state.registeredSchoolLocked).toBe(true);
    expect(state.phase).toBe('final_exam');
    expect(state.week).toBe(49);
    expect(state.weeksHistory).toHaveLength(48);
    expect(state.chosenRoute).not.toBeNull();
    expect(state.weeksHistory.every((w) => w.monologue.includes('【AI'))).toBe(true);

    const archive = loadArchivedRuns();
    expect(archive.some((a) => a.runId === state.runId && a.isFinished)).toBe(true);

    const archivedManually = archiveHumanRun(state);
    const replayLog = buildHumanRunLog(state);
    expect(archivedManually.runLog.weeks).toHaveLength(48);
    expect(replayLog.profile_name).toContain('AI代打');

    // Verify extraWeeks (+8 -> 56 total weeks, registration at W45)
    let extended = createNewHumanGame({
      school: pku,
      yearDifficulty: 'normal',
      backgroundId: 'cs_steady',
      extraWeeks: 8,
      seed: 202656,
      playedBy: 'ai',
    });
    expect(extended.totalWeeks).toBe(56);
    expect(extended.extraWeeks).toBe(8);
    let extRegWeek = -1;
    let extSafety = 0;
    while (extended.phase !== 'final_exam' && extSafety < 90) {
      extSafety += 1;
      const d = decideWithBuiltinAi(extended, guide.routes, 'steady', schoolsRaw.schools);
      if ((extended.phase === 'onboarding_event' || extended.phase === 'random_event') && extended.activeEvent) {
        extended = applyHumanEventChoice(extended, extended.activeEvent.choices[d.choiceIndex], eventsRaw.events);
      } else if (extended.phase === 'route_selection') {
        extended = applyHumanRouteSelection(extended, guide.routes[d.choiceIndex], eventsRaw.events);
      } else if (extended.phase === 'school_registration') {
        extRegWeek = extended.week;
        extended = applyHumanSchoolRegistration(extended, schoolsRaw.schools[d.choiceIndex], eventsRaw.events);
      } else if (extended.phase === 'weekly_decision') {
        extended = applyHumanStudyCard(extended, extended.activeStudyCards[d.choiceIndex], eventsRaw.events);
      } else if (extended.phase === 'mock_exam') {
        extended = acknowledgeHumanMockExam(extended, eventsRaw.events);
      }
    }
    expect(extRegWeek).toBe(45); // 56 - 11
    expect(extended.phase).toBe('final_exam');
    expect(extended.week).toBe(57);
    expect(extended.weeksHistory).toHaveLength(56);
  });

  it('applies regional drought vs lenient grading bias on English-I and Politics scores', () => {
    const schoolsRaw = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../public/data/schools/schools_11408_ranking.json'),
        'utf-8'
      )
    ) as { schools: SchoolCutoff[] };

    const droughtSchool = schoolsRaw.schools.find((s) => s.grading_zone === 'drought')!;
    const lenientSchool = schoolsRaw.schools.find((s) => s.grading_zone === 'lenient')!;
    const mastery = { math1: 72, cs408: 72, eng1: 72, politics: 68 };

    const estDrought = estimateScoresAndWinRate(mastery, 82, 85, droughtSchool, 'normal', 38, null);
    const estLenient = estimateScoresAndWinRate(mastery, 82, 85, lenientSchool, 'normal', 38, null);

    expect(estLenient.subjectMeans.eng1).toBeGreaterThan(estDrought.subjectMeans.eng1 + 4);
    expect(estLenient.subjectMeans.politics).toBeGreaterThan(estDrought.subjectMeans.politics + 5);
  });

  it('supports real OpenAI-compatible LLM API JSON response parsing and graceful fallback on network failure', async () => {
    const guide = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../public/data/curricula/kaoyan_routes_and_resources.json'),
        'utf-8'
      )
    ) as KaoyanRoutesAndResourcesCatalog;
    const schoolsRaw = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../public/data/schools/schools_11408_ranking.json'),
        'utf-8'
      )
    ) as { schools: SchoolCutoff[] };

    const state = createNewHumanGame({
      school: schoolsRaw.schools[0],
      yearDifficulty: 'normal',
      backgroundId: 'cs_steady',
      seed: 99,
      playedBy: 'ai',
    });

    const llmConfig: AiAgentConfig = {
      provider: 'openai_compatible',
      persona: 'steady',
      dataAccessMode: 'hybrid_verified',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      apiKey: 'sk-test-mock-key',
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"choiceIndex": 1, "reason": "联系直系上岸学长能快速避开408资料坑并大幅稳住开局心态。"}\n```',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const llmRes = await decideNextHumanTurnWithAi(
      state,
      guide.routes,
      llmConfig,
      undefined,
      schoolsRaw.schools
    );
    expect(llmRes.source).toBe('llm');
    expect(llmRes.choiceIndex).toBe(1);
    expect(llmRes.reason).toContain('联系直系上岸学长');

    fetchSpy.mockResolvedValueOnce(new Response('Internal Error', { status: 500 }));
    const fallbackRes = await decideNextHumanTurnWithAi(
      state,
      guide.routes,
      llmConfig,
      undefined,
      schoolsRaw.schools
    );
    expect(fallbackRes.source).toBe('builtin');
    expect(fallbackRes.fallbackNote).toContain('HTTP 500');
    expect(fallbackRes.reason.length).toBeGreaterThanOrEqual(10);

    fetchSpy.mockRestore();
  });

  it('v0.6.1: runs fast headless training across all 6 rational personas, produces paired A/B benchmark, enforces version fingerprint anti-stale guard, and supports no-data blind mode', async () => {
    const {
      computeRulesFingerprint,
      evaluatePriorTrust,
      loadTrainingPriors,
    } = await import('../lib/aiPolicyPriors');
    const { runHeadlessFastTraining } = await import('../lib/headlessTrainer');
    const { AI_PERSONA_ORDER } = await import('../lib/aiAutoPlayer');
    const { loadSavedHumanGame, saveHumanGame } = await import('../lib/humanGameEngine');

    const eventsRaw = JSON.parse(
      readFileSync(resolve(__dirname, '../../public/data/events/events.json'), 'utf-8')
    ) as { events: RandomEventDef[] };
    const guide = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../public/data/curricula/kaoyan_routes_and_resources.json'),
        'utf-8'
      )
    ) as KaoyanRoutesAndResourcesCatalog;
    const schoolsRaw = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../public/data/schools/schools_11408_ranking.json'),
        'utf-8'
      )
    ) as { schools: SchoolCutoff[] };

    // Sentinel human save must NOT be overwritten by headless batch training
    const sentinel = createNewHumanGame({
      school: schoolsRaw.schools[0],
      yearDifficulty: 'normal',
      backgroundId: 'cs_steady',
      seed: 11111,
      playedBy: 'human',
    });
    saveHumanGame(sentinel);

    const fp = computeRulesFingerprint(guide.routes, eventsRaw.events, schoolsRaw.schools);
    expect(fp).toMatch(/^v0\.6\.2-[0-9a-f]{8}$/);

    const res = runHeadlessFastTraining({
      episodes: 36,
      routes: guide.routes,
      events: eventsRaw.events,
      schools: schoolsRaw.schools,
      includeAbBenchmark: true,
      saveToStorage: true,
      collectSampleTrajectories: 2,
    });

    expect(res.episodes).toHaveLength(36);
    expect(res.priors.rulesFingerprint).toBe(fp);
    expect(res.priors.abBenchmark).toBeDefined();
    expect(res.sampleTrajectories.length).toBeGreaterThan(20);
    for (const p of AI_PERSONA_ORDER) {
      expect(res.priors.personaStats[p]?.runs).toBeGreaterThan(0);
    }

    // Verify user live save was untouched
    expect(loadSavedHumanGame()?.runId).toBe(sentinel.runId);

    // Verify version-guard trust evaluation
    const savedPriors = loadTrainingPriors();
    expect(savedPriors?.rulesFingerprint).toBe(fp);

    const verified = evaluatePriorTrust(savedPriors, fp, 'hybrid_verified');
    expect(verified.status).toBe('verified');
    expect(verified.trustWeight).toBeGreaterThan(0);
    expect(verified.trustWeight).toBeLessThanOrEqual(0.32);

    const stale = evaluatePriorTrust(savedPriors, 'v0.7.0-changed1', 'hybrid_verified');
    expect(stale.status).toBe('stale_invalidated');
    expect(stale.trustWeight).toBe(0);

    const blind = evaluatePriorTrust(savedPriors, fp, 'no_data_blind');
    expect(blind.status).toBe('blind_mode');
    expect(blind.trustWeight).toBe(0);

    // Blind mode decision must strictly have usedPriorWeight === 0
    const blindDecision = decideWithBuiltinAi(
      sentinel,
      guide.routes,
      'ambitious',
      schoolsRaw.schools,
      { dataAccessMode: 'no_data_blind', rulesFingerprint: fp, priors: savedPriors }
    );
    expect(blindDecision.usedPriorWeight).toBe(0);

    // Rational guardrail: at W29 with mid-tier mastery, even ambitious persona refuses hopeless (<18%) top school when viable schools exist
    const regState = {
      ...sentinel,
      week: 29,
      phase: 'school_registration' as const,
      subjectMastery: { math1: 68, cs408: 68, eng1: 68, politics: 62 },
      san: 72,
      health: 75,
    };
    const regDecision = decideWithBuiltinAi(
      regState,
      guide.routes,
      'ambitious',
      schoolsRaw.schools,
      { dataAccessMode: 'no_data_blind', rulesFingerprint: fp }
    );
    const chosenSchool = schoolsRaw.schools[regDecision.choiceIndex];
    const chosenEst = estimateScoresAndWinRate(
      regState.subjectMastery,
      regState.san,
      regState.health,
      chosenSchool,
      regState.yearDifficulty,
      29,
      null
    );
    expect(chosenEst.winRate).toBeGreaterThanOrEqual(0.35);
  });
});

