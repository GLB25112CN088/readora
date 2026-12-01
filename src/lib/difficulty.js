// Rule-based slide difficulty estimator.
// Pure functions (no browser APIs) so they can be unit tested with `npm test`.
// AI (Gemini) can later override these estimates — see lib/ai.js -> aiDifficulty().

const FORMULA_CHARS = /[=+\-−×÷*/^∑∫√≤≥≈≠∂∆λθπσμαβγεΣΠ∞→⇒∈∀∃]/g;
const ALGO_WORDS = /\b(algorithm|pseudo-?code|procedure|step\s*\d|for each|while|repeat|until|return|if\b.*\bthen|else|loop|recursion|recursive|complexity|o\([^)]*\)|theorem|lemma|proof|derive|derivation|prove|induction|matrix|integral|differentiat|equation|solve|compute|calculate)\b/gi;
const DIAGRAM_WORDS = /\b(figure|fig\.|diagram|flowchart|graph|chart|architecture|block diagram|circuit|tree|layer|pipeline|cycle)\b/gi;
const DEFINITION_WORDS = /\b(is defined as|definition|refers to|is called|means|introduction|overview|agenda|outline|objectives|summary|thank you|questions\?)\b/gi;
// Words that appear on cover / title / agenda / closing slides.
const TITLE_WORDS = /\b(project report|report|presented by|submitted by|submitted to|prepared by|guided by|under the guidance|unit\s*\d+|chapter\s*\d+|lecture\s*\d*|module\s*\d+|course|semester|department|university|college|institute|roll no|thank you|thanks|any questions|questions\??|agenda|outline|contents|table of contents)\b/gi;
export const TITLE_SECONDS = 45;

export const DIFFICULTY_LABELS = { 1: 'Very easy', 2: 'Easy', 3: 'Medium', 4: 'Hard', 5: 'Very hard' };

/**
 * Minimum time to READ a slide once carefully: ~110 words/min for technical text,
 * +30 s if it has a figure / chart / diagram. The pace factor may not go below this.
 */
export function minStudySeconds(words, visual) {
  return Math.min(600, Math.round((words / 110) * 60 + (visual ? 30 : 0)));
}

/**
 * Sanity limits for Gemini's estimate. AI decides the time; these only catch clear mistakes:
 *   min = skim-reading speed (150 wpm) + a little for a figure
 *   max = very slow reading (40 wpm) + 6 minutes of thinking
 */
export function aiBounds(words, visual) {
  const min = Math.max(15, Math.round((words / 150) * 60 + (visual ? 15 : 0)));
  const max = Math.min(900, Math.round((words / 40) * 60 + 360));
  return { min, max: Math.max(min, max) };
}

/** Difficulty label that matches a time budget (so a 4-minute slide is never called "Easy"). */
export function difficultyForSeconds(sec) {
  return sec >= 300 ? 4 : sec >= 180 ? 3 : sec >= 75 ? 2 : 1;
}

export function countWords(text = '') {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

/**
 * @param {{text:string, imageCount?:number, pathOps?:number, page?:number}} page
 * @returns {{difficulty:number, label:string, seconds:number, reasons:string[], words:number}}
 */
export function estimateDifficulty({ text = '', imageCount = 0, pathOps = 0, page = 0 }) {
  const words = countWords(text);
  const reasons = [];

  // 0. Cover / title / agenda / thank-you slides: nothing to study, ~45 seconds.
  //    (A logo or photo on a cover page is decoration, not a diagram.)
  const formulaCount = (text.match(FORMULA_CHARS) || []).length;
  const algoCount = (text.match(ALGO_WORDS) || []).length;
  const titleHits = (text.match(TITLE_WORDS) || []).length;
  const looksLikeTitle =
    algoCount < 2 && formulaCount < 6 && ((page === 1 && words < 80) || (words < 40 && titleHits > 0) || (words < 12 && imageCount <= 1 && pathOps <= 15));
  if (looksLikeTitle) {
    return { difficulty: 1, label: DIFFICULTY_LABELS[1], seconds: TITLE_SECONDS, reasons: [page === 1 ? 'Cover page' : 'Title / intro slide', `${words} words`], words, minSec: 0, visual: false };
  }

  // Time is BUILT UP from what is on the slide (same idea Gemini is asked to use):
  //   reading time + figure time + extra thinking for formulas / algorithms.
  let sec = (words / 110) * 60;
  reasons.push(words < 15 ? (words === 0 ? 'No text (image/diagram slide)' : 'Very little text') : `${words} words ≈ ${Math.round(sec)} s to read`);

  // Formulas / symbols
  const formulaHits = formulaCount;
  const formulaDensity = text.length ? formulaHits / text.length : 0;
  const hasFormula = formulaHits >= 6 && formulaDensity > 0.02;
  if (hasFormula) {
    sec += Math.min(60, formulaHits * 3);
    reasons.push('Formulas / symbols');
  }

  // Algorithm / proof / problem-solving steps
  const algoHits = algoCount;
  if (algoHits >= 2) {
    sec += Math.min(90, algoHits * 15);
    reasons.push('Algorithm / derivation steps');
  }

  // Diagrams (embedded images or many vector drawing ops)
  const diagramWordHits = (text.match(DIAGRAM_WORDS) || []).length;
  const hasDiagram = imageCount > 0 || pathOps > 15 || diagramWordHits >= 2;
  if (hasDiagram) {
    const big = imageCount > 1 || pathOps > 60;
    sec += big ? 60 : 40;
    reasons.push(`${imageCount > 0 ? 'Image / diagram' : 'Drawn diagram'} +${big ? 60 : 40} s`);
  }

  // Definitions / intro slides are quicker to understand
  const defHits = (text.match(DEFINITION_WORDS) || []).length;
  if (defHits > 0 && algoHits < 2 && !hasFormula) {
    sec -= 10;
    reasons.push('Definition / intro style');
  }

  const minSec = minStudySeconds(words, hasDiagram);
  const seconds = Math.min(600, Math.ceil(Math.max(30, minSec, sec) / 15) * 15);
  const difficulty = Math.max(1, Math.min(5, difficultyForSeconds(seconds) + (algoHits >= 2 || hasFormula ? 1 : 0)));

  return { difficulty, label: DIFFICULTY_LABELS[difficulty], seconds, reasons, words, minSec, visual: hasDiagram };
}

/**
 * Adaptive pace: how fast this student is compared to estimates.
 * Uses real study slides finished normally. Returns factor in [0.8, 1.5].
 * 1.0 = estimates are right, 1.3 = student needs 30% more time.
 */
export function computePace(slides) {
  // Only real study slides count: cover/title slides (≤ 60 s) and rushed flips say nothing about pace.
  const ratios = slides
    .filter((s) => s.status === 'done' && s.timeSpent >= 10 && s.baseSec > 60 && !s.rushed)
    .map((s) => s.timeSpent / s.baseSec)
    .sort((a, b) => a - b);
  if (ratios.length < 4) return 1;
  const mid = Math.floor(ratios.length / 2);
  const median = ratios.length % 2 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2;
  // Move only halfway toward the measured pace to avoid overreacting.
  const factor = 1 + (median - 1) * 0.5;
  return Math.max(0.8, Math.min(1.5, Math.round(factor * 100) / 100));
}

/** Target seconds for a slide after applying pace, rounded to 15 s, never below the reading minimum. */
export function adaptiveTarget(baseSec, pace, minSec = 0) {
  const t = Math.round((baseSec * pace) / 15) * 15;
  const floor = Math.ceil(minSec / 15) * 15;
  return Math.max(15, floor, Math.min(900, t));
}
