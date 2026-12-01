import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, applyVisuals, applyAi, beginRevision } from '../src/lib/session.js';

const pages = [
  { page: 1, text: 'Sorting', imageCount: 0, pathOps: 0 },
  { page: 2, text: 'Figure 2', imageCount: 0, pathOps: 0 },
  { page: 3, text: 'Merge sort splits the array into halves and merges them back in sorted order using extra memory.', imageCount: 0, pathOps: 0 },
];

test('visuals refine only untouched rule-based slides', () => {
  let s = createSession('x.pdf', pages);
  assert.equal(s.slides[1].baseSec, 45); // looks like a title slide before visuals are known
  s = applyVisuals(s, new Map([[2, { imageCount: 3, pathOps: 0 }]]), pages);
  assert.ok(s.slides[1].baseSec > 45, `baseSec ${s.slides[1].baseSec}`); // 3 images found → a figure slide
});

test('AI overrides estimates but not slides already studied', () => {
  let s = createSession('x.pdf', pages);
  s.slides[0] = { ...s.slides[0], status: 'done', timeSpent: 40 };
  s = applyAi(s, new Map([
    [1, { difficulty: 5, minutes: 7, topic: 'x' }],
    [3, { difficulty: 4, minutes: 5, topic: 'Merge sort' }],
  ]));
  assert.equal(s.slides[0].difficulty, 1);
  assert.equal(s.slides[2].difficulty, 4);
  assert.equal(s.slides[2].baseSec, 300);
  assert.equal(s.slides[2].source, 'ai');
});

test('revision gives each slide a fresh budget and remembers where to return', () => {
  let s = createSession('x.pdf', pages);
  s.slides[1] = { ...s.slides[1], status: 'done', timeSpent: 200 };
  s = beginRevision(s, [2], 4);
  assert.equal(s.current, 2);
  assert.deepEqual(s.revise, { queue: [2], returnTo: 4 });
  assert.equal(s.slides[1].targetSec + s.slides[1].extraSec - s.slides[1].timeSpent, s.slides[1].targetSec);
});

test('AI can correct the slide on screen, without causing an instant time-up', () => {
  let s = createSession('x.pdf', [{ page: 1, text: 'A long paragraph '.repeat(40), imageCount: 0, pathOps: 0 }, ...pages.slice(1)]);
  s.slides[0] = { ...s.slides[0], timeSpent: 50 };
  s = applyAi(s, new Map([[1, { difficulty: 1, seconds: 30, readSec: 30, understandSec: 0, topic: 'Intro' }]]));
  assert.equal(s.slides[0].source, 'ai');
  assert.equal(s.slides[0].targetSec, 70); // 50 s already spent + 20 s grace
});

const longText = 'Bearing wear heat build-up imbalance and winding faults develop gradually. '.repeat(20).trim(); // 200 words
const longPages = [{ page: 1, text: 'Cover', imageCount: 0, pathOps: 0 }, { page: 2, text: longText, imageCount: 1, pathOps: 0 }];

test('Gemini\'s genuine time is used as the budget (read + understand)', () => {
  let s = createSession('x.pdf', longPages);
  s = applyAi(s, new Map([[2, { difficulty: 3, readSec: 120, understandSec: 75, seconds: 195, topic: 'Problem', why: '200 words + trend chart' }]]));
  const sl = s.slides[1];
  assert.equal(sl.baseSec, 195);
  assert.equal(sl.targetSec, 195);
  assert.equal(sl.reasons[0], 'AI: 200 words + trend chart');
  assert.ok(sl.reasons[1].includes('to read') && sl.reasons[1].includes('to understand'));
});

test('a clearly too-short AI time is raised, a clearly too-long one is capped', () => {
  let s = createSession('x.pdf', longPages);
  s = applyAi(s, new Map([[2, { difficulty: 1, seconds: 20, readSec: 20, understandSec: 0 }]]));
  assert.ok(s.slides[1].targetSec >= 80, `too short: ${s.slides[1].targetSec}`); // 200 words cannot be read in 20 s
  let t = createSession('x.pdf', [{ page: 1, text: 'Short slide with twenty words only here to check the cap works fine okay done now', imageCount: 0, pathOps: 0 }]);
  t = { ...t, current: 2 };
  t = applyAi(t, new Map([[1, { difficulty: 5, seconds: 900, readSec: 300, understandSec: 600 }]]));
  assert.ok(t.slides[0].targetSec <= 400, `too long: ${t.slides[0].targetSec}`);
});

test('fast pace trims the AI time but never below the reading minimum', () => {
  let s = { ...createSession('x.pdf', longPages), pace: 0.8, current: 1 };
  s = applyAi(s, new Map([[2, { difficulty: 3, seconds: 195, readSec: 120, understandSec: 75 }]]));
  assert.equal(s.slides[1].targetSec, 150); // 195 × 0.8 = 156 → 150 (15 s steps), still ≥ minimum 95
  assert.ok(s.slides[1].targetSec >= s.slides[1].minSec);
});
