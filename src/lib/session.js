// Session model. One session = one study run through one PDF.
// Pure functions (no browser APIs) — tested in tests/session.test.js
import { estimateDifficulty, adaptiveTarget, difficultyForSeconds, aiBounds, DIFFICULTY_LABELS } from './difficulty.js';

export function createSession(fileName, pages) {
  const slides = pages.map((p) => {
    const rule = estimateDifficulty(p);
    return {
      page: p.page,
      difficulty: rule.difficulty,
      label: rule.label,
      reasons: rule.reasons,
      topic: firstLine(p.text),
      words: rule.words,
      visual: rule.visual, // has image / chart / diagram
      minSec: rule.minSec, // reading minimum: the timer never goes below this
      source: 'rules', // rules → refined by visuals → overridden by 'ai'
      baseSec: rule.seconds,
      targetSec: rule.seconds,
      extraSec: 0, // "Continue +2 min" and revision budgets
      timeSpent: 0,
      status: 'unvisited', // unvisited | done | skipped
      overtime: false,
      beatTimer: false,
      rushed: false,
      stuckCount: 0,
      revisedCount: 0,
    };
  });
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    numPages: pages.length,
    startedAt: Date.now(),
    endedAt: null,
    current: 1,
    slides,
    tabSwitches: 0,
    idleSeconds: 0,
    quizzes: [],
    selfChecks: [],
    streak: 0,
    bestStreak: 0,
    pace: 1,
    quizPages: [], // pages finished since the last quiz
    revise: null, // { queue: number[], returnTo: number|null }
  };
}

/**
 * A slide's timer may be re-estimated while it is still unfinished: slides not opened yet,
 * and the slide on screen right now (so a wrong first guess gets corrected when AI answers).
 */
function canRetune(s, session) {
  return s.status === 'unvisited' && (s.timeSpent === 0 || s.page === session.current) && !session.revise;
}

/** New target; on the open slide never drop below time already spent + 20 s (no instant "time's up"). */
function retunedTarget(s, baseSec, session, minSec = s.minSec || 0) {
  const t = adaptiveTarget(baseSec, session.pace, minSec);
  return s.timeSpent > 0 ? Math.max(t, s.timeSpent + 20) : t;
}

/** Background visual analysis arrived: refine rule-based estimates. visuals: Map(page → {imageCount, pathOps}) */
export function applyVisuals(session, visuals, pages) {
  let changed = false;
  const slides = session.slides.map((s) => {
    const v = visuals.get(s.page);
    if (!v || !canRetune(s, session)) return s;
    const rule = estimateDifficulty({ text: pages[s.page - 1]?.text || '', page: s.page, ...v });
    if (s.source === 'ai') return s; // Gemini already looked at the page image
    if (rule.difficulty === s.difficulty && rule.seconds === s.baseSec) return s;
    changed = true;
    return {
      ...s,
      difficulty: rule.difficulty,
      label: rule.label,
      reasons: rule.reasons,
      visual: rule.visual,
      minSec: rule.minSec,
      baseSec: rule.seconds,
      targetSec: retunedTarget(s, rule.seconds, session, rule.minSec),
    };
  });
  return changed ? { ...session, slides } : session;
}

const fmt = (sec) => (sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m${sec % 60 ? ` ${sec % 60}s` : ''}`);

/**
 * Gemini's timing arrived: ai = Map(page → {difficulty, readSec, understandSec, seconds, topic, why}).
 * Gemini looked at the page image + full text, so its time is used as the budget.
 * aiBounds() only clamps clear mistakes; the student's pace can trim it down to the bound minimum.
 */
export function applyAi(session, ai) {
  let changed = false;
  const slides = session.slides.map((s) => {
    const a = ai.get(s.page);
    if (!a || !canRetune(s, session)) return s;
    changed = true;
    const seconds = a.seconds ?? Math.round((a.minutes || 3) * 60); // older format: minutes
    const { min, max } = aiBounds(s.words || 0, !!s.visual);
    const baseSec = Math.ceil(Math.min(max, Math.max(min, seconds)) / 15) * 15;
    const difficulty = Math.max(a.difficulty, difficultyForSeconds(baseSec) - 1, 1);
    const reasons = [`AI: ${a.why || a.topic || 'rated from the page image'}`];
    if (a.readSec != null && a.understandSec != null) reasons.push(`≈ ${fmt(a.readSec)} to read + ${fmt(a.understandSec)} to understand`);
    if (seconds < min) reasons.push(`Raised to the minimum reading time for ${s.words} words`);
    if (seconds > max) reasons.push('Capped: AI estimate was too long');
    return {
      ...s,
      difficulty,
      label: DIFFICULTY_LABELS[difficulty],
      reasons,
      topic: a.topic || s.topic,
      source: 'ai',
      minSec: min,
      baseSec,
      targetSec: retunedTarget(s, baseSec, session, min),
    };
  });
  return changed ? { ...session, slides } : session;
}

/**
 * Start revising some slides. Each gets a fresh full time budget (extraSec = time already spent).
 * After the last one, the student goes to `returnTo` (e.g. slide 6 after the quiz).
 */
export function beginRevision(session, pages, returnTo = null) {
  const set = new Set(pages);
  return {
    ...session,
    current: pages[0],
    revise: { queue: [...pages], returnTo },
    slides: session.slides.map((s) => (set.has(s.page) ? { ...s, extraSec: s.timeSpent } : s)),
  };
}

function firstLine(text = '') {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 2) || '';
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
}
