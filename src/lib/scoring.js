// Session scoring: focus score, understanding score, revision list, summary stats.
// Pure functions — unit tested in tests/scoring.test.js

/**
 * Focus score (0-100). Transparent formula so students can trust it:
 *  - Tab switches: -4 each (max -30)
 *  - Idle time (no mouse/keyboard/scroll): -3 per idle minute (max -30)
 *  - Overtime slides: up to -25 based on share of slides that went over target
 *  - Rushed slides (flipped too fast): up to -15
 */
export function focusScore(session) {
  const finished = session.slides.filter((s) => s.status === 'done' || s.status === 'skipped');
  const tab = Math.min(30, (session.tabSwitches || 0) * 4);
  const idle = Math.min(30, Math.round(((session.idleSeconds || 0) / 60) * 3));
  const overShare = finished.length ? finished.filter((s) => s.overtime).length / finished.length : 0;
  const over = Math.round(overShare * 25);
  const rushShare = finished.length ? finished.filter((s) => s.rushed).length / finished.length : 0;
  const rush = Math.round(rushShare * 15);
  const score = Math.max(0, Math.min(100, 100 - tab - idle - over - rush));
  return {
    score,
    breakdown: [
      { label: 'Tab switches', value: session.tabSwitches || 0, penalty: tab },
      { label: 'Idle minutes', value: Math.round((session.idleSeconds || 0) / 60), penalty: idle },
      { label: 'Overtime slides', value: finished.filter((s) => s.overtime).length, penalty: over },
      { label: 'Rushed slides', value: finished.filter((s) => s.rushed).length, penalty: rush },
    ],
  };
}

/**
 * Understanding score (0-100) or null if there is no evidence yet.
 * Quiz accuracy is the main signal; self-check ratings are used when no AI quiz ran.
 * Each "I'm Stuck" use costs 2 points (max -15) — it signals confusion, but asking is good, so it's small.
 */
export function understandingScore(session) {
  const answered = (session.quizzes || []).flatMap((q) => q.questions || []).filter((q) => q.chosen != null);
  const checks = session.selfChecks || [];
  let base = null;
  let source = '';
  if (answered.length) {
    const correct = answered.filter((q) => q.chosen === q.answer).length;
    base = (correct / answered.length) * 100;
    source = `${correct}/${answered.length} quiz answers correct`;
    if (checks.length) {
      const self = (checks.reduce((a, c) => a + c.rating, 0) / checks.length / 5) * 100;
      base = base * 0.8 + self * 0.2;
      source += ` + ${checks.length} self-check(s)`;
    }
  } else if (checks.length) {
    base = (checks.reduce((a, c) => a + c.rating, 0) / checks.length / 5) * 100;
    source = `${checks.length} self-check rating(s)`;
  }
  if (base == null) return { score: null, source: 'No quiz or self-check yet' };
  const stuck = session.slides.reduce((a, s) => a + (s.stuckCount || 0), 0);
  const penalty = Math.min(15, stuck * 2);
  return { score: Math.max(0, Math.min(100, Math.round(base - penalty))), source, stuckPenalty: penalty };
}

/** Slides to revise, highest priority first. */
export function revisionList(session) {
  const wrongPages = new Map();
  (session.quizzes || []).forEach((quiz) =>
    (quiz.questions || []).forEach((q) => {
      if (q.chosen != null && q.chosen !== q.answer && q.page) {
        wrongPages.set(q.page, (wrongPages.get(q.page) || 0) + 1);
      }
    }),
  );
  const lowSelf = new Set();
  (session.selfChecks || []).forEach((c) => (c.hardPages || []).forEach((p) => lowSelf.add(p)));

  const items = [];
  for (const s of session.slides) {
    const reasons = [];
    let priority = 0;
    const ratio = s.targetSec ? s.timeSpent / s.targetSec : 0;
    if (wrongPages.has(s.page)) {
      reasons.push(`Quiz mistake${wrongPages.get(s.page) > 1 ? 's' : ''}`);
      priority += 3 * wrongPages.get(s.page);
    }
    if (s.stuckCount > 0) {
      reasons.push(`Used "I'm Stuck"${s.stuckCount > 1 ? ` ×${s.stuckCount}` : ''}`);
      priority += 2;
    }
    if (lowSelf.has(s.page)) {
      reasons.push('You marked it as hard');
      priority += 2;
    }
    if (s.status === 'skipped') {
      reasons.push('Skipped');
      priority += 2;
    }
    if (s.status === 'done' && ratio >= 1.3) {
      reasons.push(`Took ${Math.round(ratio * 100)}% of target time`);
      priority += ratio >= 2 ? 2 : 1;
    }
    if (s.rushed && s.difficulty >= 3) {
      reasons.push('Read too fast for a hard slide');
      priority += 1;
    }
    if (priority > 0 && s.revisedCount > 0) {
      reasons.push(`Revised${s.revisedCount > 1 ? ` ×${s.revisedCount}` : ''} ✓`);
      priority = Math.max(1, priority - 2);
    }
    if (priority > 0) items.push({ page: s.page, topic: s.topic || '', difficulty: s.difficulty, reasons, priority });
  }
  return items.sort((a, b) => b.priority - a.priority || a.page - b.page);
}

export function sessionStats(session) {
  const done = session.slides.filter((s) => s.status === 'done');
  const visited = session.slides.filter((s) => s.timeSpent > 0);
  const totalTime = session.slides.reduce((a, s) => a + s.timeSpent, 0);
  const avg = done.length ? Math.round(done.reduce((a, s) => a + s.timeSpent, 0) / done.length) : 0;
  const slowest = visited.slice().sort((a, b) => b.timeSpent - a.timeSpent)[0] || null;
  const beat = done.filter((s) => s.beatTimer).length;
  return {
    completed: done.length,
    skipped: session.slides.filter((s) => s.status === 'skipped').length,
    total: session.slides.length,
    totalTime,
    avgTime: avg,
    slowest: slowest ? { page: slowest.page, time: slowest.timeSpent, target: slowest.targetSec } : null,
    beatTimer: beat,
    bestStreak: session.bestStreak || 0,
  };
}

export function formatTime(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
