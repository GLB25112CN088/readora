// Gemini API — called directly from the browser via REST.
// Key comes from .env → src/config.js. Docs: https://ai.google.dev/gemini-api/docs

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export class AIError extends Error {}

function friendlyError(status, message = '') {
  const m = message.toLowerCase();
  const code = ` (error ${status})`;
  if (status === 400 && m.includes('api key')) return `Gemini API key is not valid. Check VITE_GEMINI_API_KEY in the .env file and restart npm run dev.${code}`;
  if (status === 401 || status === 403) return `This API key is not allowed to use Gemini. Create a new key at aistudio.google.com/apikey.${code}`;
  if (status === 404) return `Gemini model not found. Change VITE_GEMINI_MODEL in .env (see ai.google.dev/models).${code}`;
  if (status === 429) return `Gemini free-tier limit reached. Wait about a minute and try again.${code}`;
  if (status >= 500) return `Gemini's servers are overloaded right now. Wait a minute and try again.${code}`;
  return (message || 'Request failed.') + code;
}

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

// If the main model is overloaded, these are tried next (each has its own free-tier quota).
const BACKUP_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash'];
// After a backup model works, keep using it for a few minutes instead of waiting on the busy one.
let sticky = { model: null, until: 0 };

/**
 * Calls Gemini with automatic recovery:
 *  - 500/502/503/504 (overloaded): retry the same model twice with a short wait
 *  - still failing, or 429 (quota) / 404 (model gone): switch to a backup model
 * @param {object} o
 * @param {string} o.apiKey
 * @param {string} o.model
 * @param {Array}  o.contents  Gemini "contents": [{role:'user'|'model', parts:[...]}]
 * @param {string} [o.system]
 * @param {boolean}[o.json]
 * @param {AbortSignal} [o.signal]
 * @param {boolean}[o.background]  true = low priority (waits while quiz / I'm Stuck calls run)
 */
export async function callGemini(opts) {
  if (!opts.apiKey) throw new AIError('AI is off. Paste your Gemini key in the .env file (VITE_GEMINI_API_KEY) and restart npm run dev.');
  // Student-facing calls (quiz, I'm Stuck) go first; background timing waits while they run,
  // so the free-tier quota is not used up by background work at the moment the student is waiting.
  if (opts.background) {
    while (foregroundCalls > 0) await sleep(400, opts.signal);
    return requestWithRecovery(opts);
  }
  foregroundCalls++;
  try {
    return await requestWithRecovery(opts);
  } finally {
    foregroundCalls--;
  }
}

let foregroundCalls = 0;

async function requestWithRecovery({ apiKey, model, contents, system, json = false, signal }) {
  const body = JSON.stringify({
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    generationConfig: json ? { responseMimeType: 'application/json', temperature: 0.3 } : { temperature: 0.6 },
  });
  const first = sticky.model && Date.now() < sticky.until ? sticky.model : model;
  const models = [...new Set([first, model, ...BACKUP_MODELS])];

  let lastError = null;
  for (const m of models) {
    for (let attempt = 0; attempt < 3; attempt++) {
      let res;
      try {
        res = await fetch(`${ENDPOINT}/${encodeURIComponent(m)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal,
          body,
        });
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        throw new AIError('No internet connection, or Gemini could not be reached.');
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (m !== model) sticky = { model: m, until: Date.now() + 5 * 60 * 1000 };
        else sticky = { model: null, until: 0 };
        return readText(data);
      }
      console.warn(`[Readora] Gemini ${m} → ${res.status}`, data?.error?.message || '');
      lastError = new AIError(friendlyError(res.status, data?.error?.message));
      lastError.status = res.status;
      if (res.status >= 500 && attempt < 2) {
        await sleep(1200 * (attempt + 1) + Math.random() * 400, signal);
        continue;
      }
      break;
    }
    // Only these errors are worth trying another model for; a bad key fails the same everywhere.
    if (!(lastError.status >= 500 || lastError.status === 429 || lastError.status === 404)) throw lastError;
  }
  throw lastError;
}

function readText(data) {
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!text) {
    if (data.promptFeedback?.blockReason || cand?.finishReason === 'SAFETY') throw new AIError('Gemini declined to answer this slide.');
    throw new AIError('Gemini returned an empty answer. Try again.');
  }
  return text;
}

export function parseJson(text) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.search(/[[{]/);
    const end = Math.max(cleaned.lastIndexOf(']'), cleaned.lastIndexOf('}'));
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new AIError('Could not read the AI response. Try again.');
  }
}

const languageNote = (lang) =>
  lang === 'Hinglish'
    ? 'Reply in Hinglish (Hindi written in Roman/English letters mixed with English technical terms), like a friendly senior explaining to a college student.'
    : lang === 'Hindi'
      ? 'Reply in simple Hindi (Devanagari), keeping technical terms in English.'
      : 'Reply in simple English.';

/**
 * Background: Gemini looks at EVERY page (image + full text) and estimates how long a student
 * needs to read it and to understand it.
 *  - pages go in small groups (4 first, then 8) so each one gets a careful look
 *  - the group closest to the page the student is on goes next (getCurrent)
 *  - onBatch(Map(page → {difficulty, readSec, understandSec, seconds, topic, why})) fires per group
 * @param {object} o
 * @param {(page:number)=>Promise<string|null>} o.getImage  base64 JPEG of a page
 * @param {()=>number} o.getCurrent                         page the student is on
 */
export async function aiDifficulty(settings, pages, { onBatch, getImage, getCurrent = () => 1, signal }) {
  const FIRST = 4;
  const BATCH = 8;
  const chunks = [pages.slice(0, FIRST)];
  for (let i = FIRST; i < pages.length; i += BATCH) chunks.push(pages.slice(i, i + BATCH));
  const pending = chunks.map((_, i) => i).filter((i) => chunks[i].length);

  // Next group: the one that contains or follows the current page; groups already passed go last.
  const pickNext = () => {
    const cur = getCurrent();
    let best = 0;
    let bestKey = Infinity;
    pending.forEach((ci, idx) => {
      const first = chunks[ci][0].page;
      const last = chunks[ci][chunks[ci].length - 1].page;
      const key = last < cur ? 100000 + first : Math.max(0, first - cur);
      if (key < bestKey) {
        bestKey = key;
        best = idx;
      }
    });
    return pending.splice(best, 1)[0];
  };

  let lastError = null;
  let ok = 0;
  const worker = async () => {
    while (pending.length && !signal?.aborted) {
      const ci = pickNext();
      try {
        onBatch(await rateChunk(settings, chunks[ci], getImage, signal));
        ok++;
      } catch (e) {
        if (e.name === 'AbortError') return;
        lastError = e;
      }
    }
  };
  await Promise.all([worker(), worker()]);
  if (!ok && lastError) throw lastError;
}

const TIMING_SYSTEM = `You are an expert study planner for Indian college students preparing for exams.
For EACH page you get the page image and its extracted text. Decide how long an average, focused student needs to:
  read_sec       = read the whole page once, carefully
  understand_sec = then understand it well enough to answer an exam question on it
Look at the IMAGE: count the real text, tables, code, formulas, charts, diagrams. Logos, photos and decoration add nothing.
Calibration (be realistic, not generous and not stingy):
- careful technical reading ≈ 110 words per minute (simple prose ≈ 150 wpm)
- simple chart or graph: +20–40 s; complex diagram / architecture / flowchart / circuit: +60–120 s
- table: ≈ 5 s per row; code: ≈ 30–60 s per 10 lines; formula / derivation / algorithm steps: +1–3 min
- understand_sec: 0 for pure facts already clear on reading; more for new concepts, cause-effect, numbers to remember
- cover, title, agenda, contents, thank-you, questions pages: total 15–30 s
The student must be able to finish in the time if focused, without being left with spare minutes.
difficulty 1–5: 1 = title/very simple, 2 = easy, 3 = medium, 4 = hard, 5 = very hard (derivations, algorithms).`;

async function rateChunk(settings, chunk, getImage, signal) {
  const parts = [
    {
      text: `Estimate study time for these ${chunk.length} pages. Return JSON array only, one object per page:
[{"page": number, "read_sec": number, "understand_sec": number, "difficulty": 1-5, "topic": "max 6 words", "why": "max 12 words, what drives the time, e.g. '205 words + trend chart'"}]`,
    },
  ];
  for (const p of chunk) {
    const words = (p.text || '').trim().split(/\s+/).filter(Boolean).length;
    parts.push({ text: `\n### Page ${p.page} (${words} words of extracted text)\n${(p.text || '[no text layer — read the image]').slice(0, 3000)}` });
    let img = null;
    try {
      img = await getImage?.(p.page);
    } catch {
      /* text only */
    }
    if (img) parts.push({ inline_data: { mime_type: 'image/jpeg', data: img } });
  }
  const text = await callGemini({ ...settings, json: true, signal, background: true, system: TIMING_SYSTEM, contents: [{ role: 'user', parts }] });
  return parseTiming(parseJson(text));
}

/** Normalise Gemini's timing JSON. Exported for tests. */
export function parseTiming(arr) {
  const map = new Map();
  (Array.isArray(arr) ? arr : arr?.pages || arr?.slides || []).forEach((r) => {
    const page = Number(r.page);
    if (!page) return;
    const readSec = Math.max(0, Number(r.read_sec) || 0);
    const understandSec = Math.max(0, Number(r.understand_sec) || 0);
    let seconds = readSec + understandSec;
    if (!seconds && r.minutes) seconds = Number(r.minutes) * 60;
    if (!seconds) return;
    map.set(page, {
      difficulty: Math.max(1, Math.min(5, Math.round(Number(r.difficulty) || 3))),
      readSec: Math.round(readSec),
      understandSec: Math.round(understandSec),
      seconds: Math.round(Math.min(900, Math.max(10, seconds))),
      topic: String(r.topic || '').slice(0, 60),
      why: String(r.why || '').slice(0, 90),
    });
  });
  return map;
}

/** "I'm Stuck" system prompt. */
export function stuckSystem(lang) {
  return `You are Readora's study coach. A college student is stuck on a lecture slide. ${languageNote(lang)}
Format (use these markdown headings, keep it short and scannable):
## Simple meaning
2-4 sentences, plain words.
## Key points
3-5 bullets.
## Example / analogy
One everyday analogy or a tiny worked example.
## Check yourself
One short question the student can answer to confirm understanding (do not give the answer).
If the slide has a diagram, explain what each part shows. If it has a formula, explain every symbol.`;
}

export function stuckFirstTurn({ imageBase64, text, page }) {
  const parts = [{ text: `I'm stuck on slide ${page}. Explain it simply.\n\nExtracted slide text (may be incomplete):\n${(text || '(none)').slice(0, 3000)}` }];
  if (imageBase64) parts.push({ inline_data: { mime_type: 'image/jpeg', data: imageBase64 } });
  return { role: 'user', parts };
}

/**
 * One multiple-choice question about ONE slide (slide image + text).
 * Returns {q, options[4], answer, explanation, page} or null if the slide has nothing to test
 * (title, agenda, "thank you" slides).
 */
export async function generateSlideQuestion(settings, { page, text, imageBase64 }, signal) {
  const parts = [
    {
      text: `Slide ${page} of a lecture. Extracted text (may be incomplete):\n${(text || '(no text — read the image)').slice(0, 2500)}

Write ONE short multiple-choice question on the MOST IMPORTANT point of this slide: the key definition, fact, formula, step or result a student must remember for the exam.
Keep it short:
- question: one line, at most 15 words, no long scenario or story
- exactly 4 options, each at most 6 words, one correct, the wrong ones plausible
- "solution": ONE sentence (max 25 words) saying why the answer is right
If the slide has nothing to test (title, agenda, outline, thank-you, questions), return {"skip": true}.
Return JSON only: {"q": string, "options": [4 strings], "answer": 0-3, "solution": string}`,
    },
  ];
  if (imageBase64) parts.push({ inline_data: { mime_type: 'image/jpeg', data: imageBase64 } });
  const out = parseJson(
    await callGemini({
      ...settings,
      background: true, // prefetched while reading: must not hold up page timing
      json: true,
      signal,
      system: `You write short, exam-style concept-check questions for college students. ${languageNote(settings.quizLanguage || 'English')} Be brief: short question, short options, one-line solution.`,
      contents: [{ role: 'user', parts }],
    }),
  );
  if (!out || out.skip || !out.q || !Array.isArray(out.options) || out.options.length < 2) return null;
  const options = out.options.slice(0, 4).map(String);
  return {
    page,
    q: String(out.q),
    options,
    answer: Math.max(0, Math.min(options.length - 1, Number(out.answer) || 0)),
    explanation: String(out.solution || out.explanation || ''),
    chosen: null,
  };
}

/** Revision plan from the report's revision list. */
export async function revisionPlan(settings, items, pagesText, stats, signal) {
  const listing = items
    .slice(0, 25)
    .map((it) => `- Slide ${it.page}${it.topic ? ` (${it.topic})` : ''}: ${it.reasons.join(', ')}\n  Text: ${(pagesText[it.page - 1] || '').slice(0, 300).replace(/\s+/g, ' ')}`)
    .join('\n');
  return callGemini({
    ...settings,
    signal,
    system: `You are a study coach. ${languageNote(settings.language)} Be practical and short. Use markdown headings and bullets.`,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `My study session: ${stats.completed}/${stats.total} slides done, average ${stats.avgTime}s per slide.
Slides I need to revise (with reasons):
${listing}

Make a revision plan:
## Priority order
Group related slides into topics, hardest first, with suggested minutes each.
## How to revise
One specific technique per topic (e.g. redraw the diagram, solve one example, explain aloud).
## Quick recap
3-6 one-line key facts I must remember from these slides.`,
          },
        ],
      },
    ],
  });
}
