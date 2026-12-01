// Run: npm test   (uses Node's built-in test runner, no extra packages)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateDifficulty, computePace, adaptiveTarget } from '../src/lib/difficulty.js';
import { focusScore, understandingScore, revisionList, sessionStats } from '../src/lib/scoring.js';

test('title slide is very easy', () => {
  const r = estimateDifficulty({ text: 'Unit 3: Sorting', imageCount: 0, pathOps: 0 });
  assert.equal(r.difficulty, 1);
  assert.equal(r.seconds, 45);
});

test('cover page with logo + photo is a 45 s title slide, not a diagram', () => {
  const r = estimateDifficulty({
    page: 1,
    text: 'RotoSenseIQ HEAR THE MACHINE THINK Project Report Continuous Motor Condition Monitoring System Hardware Firmware Backend Analytics Dashboard Go-to-Market rotosenseiq.com October 2026 Status: development',
    imageCount: 2,
    pathOps: 40,
  });
  assert.equal(r.difficulty, 1);
  assert.equal(r.seconds, 45);
  assert.equal(r.reasons[0], 'Cover page');
});

test('definition slide is easier than algorithm slide', () => {
  const def = estimateDifficulty({
    text: 'Definition: A stack is defined as a linear data structure that follows LIFO order. It refers to a collection where insertion and deletion happen at one end called the top.',
  });
  const algo = estimateDifficulty({
    text: `Algorithm QuickSort(A, lo, hi)
if lo < hi then
  p = Partition(A, lo, hi)
  QuickSort(A, lo, p − 1)
  QuickSort(A, p + 1, hi)
return
Complexity: average O(n log n), worst O(n^2) when pivot = min or max. Recursion depth ≈ log n.`,
    pathOps: 4,
  });
  assert.ok(def.seconds < algo.seconds, `${def.seconds} < ${algo.seconds}`);
  assert.ok(def.difficulty <= algo.difficulty);
  assert.ok(algo.seconds >= 90);
});

test('diagram-only slide gets extra time', () => {
  const r = estimateDifficulty({ text: 'Figure 2', imageCount: 2 });
  assert.ok(r.seconds >= 60, `seconds ${r.seconds}`);
});

test('pace adapts but stays clamped', () => {
  const slow = Array.from({ length: 5 }, () => ({ status: 'done', timeSpent: 400, baseSec: 100 }));
  assert.equal(computePace(slow), 1.5);
  const few = [{ status: 'done', timeSpent: 50, baseSec: 100 }];
  assert.equal(computePace(few), 1);
  assert.equal(adaptiveTarget(240, 1.2), 285);
});

const baseSlide = (page, extra = {}) => ({
  page,
  difficulty: 3,
  targetSec: 120,
  timeSpent: 0,
  status: 'unvisited',
  overtime: false,
  beatTimer: false,
  rushed: false,
  stuckCount: 0,
  ...extra,
});

test('focus score penalties', () => {
  const s = {
    tabSwitches: 3,
    idleSeconds: 120,
    slides: [baseSlide(1, { status: 'done', timeSpent: 100 }), baseSlide(2, { status: 'done', timeSpent: 200, overtime: true })],
  };
  const f = focusScore(s);
  // 100 - 12 (tabs) - 6 (2 idle min) - 13 (half slides overtime -> 12.5 rounds to 13)
  assert.equal(f.score, 69);
});

test('understanding score from quiz with stuck penalty', () => {
  const s = {
    slides: [baseSlide(1, { stuckCount: 1 })],
    quizzes: [{ questions: [{ answer: 0, chosen: 0, page: 1 }, { answer: 1, chosen: 0, page: 1 }] }],
    selfChecks: [],
  };
  assert.equal(understandingScore(s).score, 48); // 50 - 2
  assert.equal(understandingScore({ slides: [], quizzes: [], selfChecks: [] }).score, null);
});

test('revision list prioritises quiz mistakes and stuck slides', () => {
  const s = {
    slides: [
      baseSlide(1, { status: 'done', timeSpent: 100 }),
      baseSlide(2, { status: 'done', timeSpent: 300 }),
      baseSlide(3, { status: 'skipped' }),
      baseSlide(4, { status: 'done', timeSpent: 90, stuckCount: 1 }),
    ],
    quizzes: [{ questions: [{ answer: 0, chosen: 2, page: 4 }] }],
    selfChecks: [],
  };
  const list = revisionList(s);
  assert.deepEqual(
    list.map((x) => x.page),
    [4, 2, 3],
  );
  const st = sessionStats(s);
  assert.equal(st.completed, 3);
  assert.equal(st.slowest.page, 2);
});

test('cover/title slides done quickly do not make the pace faster', () => {
  const quickTitles = Array.from({ length: 6 }, () => ({ status: 'done', timeSpent: 12, baseSec: 45 }));
  assert.equal(computePace(quickTitles), 1);
});

test('45 words + drawn diagram (bubble sort figure) gets under 2 minutes, not 4', () => {
  const text = 'Bubble Sort - One Pass (Figure) 5 1 4 2 8 compare index 0,1 1 5 4 2 8 compare index 1,2 1 4 5 2 8 compare index 2,3 1 4 2 5 8 compare index 3,4 Data Structures - Unit 3 | 6';
  const r = estimateDifficulty({ page: 6, text, imageCount: 0, pathOps: 40 });
  assert.ok(r.seconds >= 60 && r.seconds < 120, `seconds ${r.seconds}`);
});

test('long text page still gets real reading time', () => {
  const text = 'Bearing wear heat build-up imbalance and winding faults develop gradually over weeks. '.repeat(16);
  const r = estimateDifficulty({ page: 4, text, imageCount: 1, pathOps: 0 });
  assert.ok(r.seconds >= 120 && r.seconds <= 240, `seconds ${r.seconds}`);
});
