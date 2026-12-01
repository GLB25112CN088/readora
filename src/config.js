// ─────────────────────────────────────────────────────────────
//  Readora — app configuration. Edit values here.
//  The Gemini API key lives in the `.env` file in the project root:
//      VITE_GEMINI_API_KEY=your_key_here
//  (restart `npm run dev` after editing .env)
// ─────────────────────────────────────────────────────────────

export const APP_NAME = 'Readora';
export const APP_MEANING = 'read with aura';
export const APP_TAGLINE = 'Your AI study coach, one slide at a time.';

export const CREATOR = 'Amrita';
export const CREATOR_NOTE =
  "Before every exam I'd open a 250-slide PDF and lose half an hour on one slide without noticing. So I built Readora: a timer that knows how hard each slide is, an AI friend for when I'm stuck, and a quick check every five slides. I hope it helps you study the way it helps me.";

const PLACEHOLDER = 'PASTE_YOUR_GEMINI_KEY_HERE';
const rawKey = (import.meta.env.VITE_GEMINI_API_KEY || '').trim();
export const GEMINI_API_KEY = rawKey === PLACEHOLDER ? '' : rawKey;
export const GEMINI_MODEL = (import.meta.env.VITE_GEMINI_MODEL || 'gemini-3.8-flash').trim();

/** Language for "I'm Stuck" explanations and the revision plan: 'English' | 'Hinglish' | 'Hindi' */
export const AI_LANGUAGE = 'Hinglish';

/** Language for quiz questions, options and solutions. */
export const QUIZ_LANGUAGE = 'English';

/** Quiz after this many completed slides (one question per slide). 0 = off. */
export const QUIZ_EVERY = 5;

/** No mouse/keyboard/scroll for this many seconds → timer pauses as idle. */
export const IDLE_SECONDS = 180;

/** Let Gemini rate slide difficulty in the background after upload. */
export const AI_DIFFICULTY = true;
