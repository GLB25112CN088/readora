# Notes for AI coding agents (Antigravity, Claude, etc.)

Readora (by Amrita) is a client-only React 18 + Vite 6 app (plain JavaScript/JSX, no TypeScript, no router, no state library).

## Commands
- `npm install`, `npm run dev` (http://localhost:5173), `npm test`, `npm run build` (must pass before finishing).

## Config
- Gemini key: `.env` → `VITE_GEMINI_API_KEY` (read in `src/config.js`; placeholder value = AI off). Restart dev server after editing `.env`.
- Everything else (name, creator, explanation language `AI_LANGUAGE`, quiz language `QUIZ_LANGUAGE` (English), quiz interval, idle time) is in `src/config.js`. Quiz questions are deliberately short: ≤15-word question, ≤6-word options, one-line solution (prompt in `generateSlideQuestion`). There is no in-app settings screen by design. Do not add one.
- Never hardcode an API key in source files.

## Architecture
- `App.jsx`: screens `upload | study | report`, global `session`, auto-saved to localStorage.
- Timing: `aiDifficulty()` sends each page's image + full text to Gemini (groups of 4, then 8, nearest to the current page first) and gets `read_sec` + `understand_sec`. `applyAi()` uses that as the budget, clamped by `aiBounds()`; pace may trim it down to the bound minimum only. The upload waits max 10 s for the first group.
- Upload must stay fast: only `extractText()` (parallel) blocks the UI. Slow work (`analyseVisuals`, `aiDifficulty`) runs in the background after the study screen opens and updates the session through `applyVisuals` / `applyAi` in `lib/session.js`, which only retune slides the student hasn't started.
- Quiz: every `QUIZ_EVERY` slides passed on first read (Done OR Skip, see `checkpoint()` in StudyView) → `SlideQuiz` asks one question per slide that was Done (skipped slides get none). Without an API key the checkpoint shows a toast instead. Questions are prefetched by `getQuestion(page)` in `StudyView.jsx` as soon as a slide is OPENED (image only for slides under 60 words). `SlideQuiz` shows ready questions first, gives up on any still pending after 15 s, and has Skip question / Skip quiz. Only I'm Stuck calls are foreground; timing AND quiz-question calls pass `background: true` (they run side by side and only wait while an I'm Stuck call is running). Wrong answers → `beginRevision(session, pages, returnTo)` which sets `session.revise = {queue, returnTo}` and gives each slide a fresh timer (`extraSec = timeSpent`).
- Slide fields: `page, difficulty, label, reasons, topic, words, source (rules|ai), baseSec, targetSec, extraSec, timeSpent, status (unvisited|done|skipped), overtime, beatTimer, rushed, stuckCount, revisedCount`. New fields need defaults so old saved sessions still load.
- Pure logic in `lib/difficulty.js`, `lib/scoring.js`, `lib/session.js`. Keep them free of browser APIs and add tests.
- All Gemini calls go through `callGemini()` in `lib/ai.js`.

## Design
- Liquid glass: all colors are CSS variables in `:root` of `src/styles.css` (dark mode in the media query). Use `.glass` / `.glass-strong` for panels, pill-shaped `.btn` / `.btn.primary`.
- Fonts: Bricolage Grotesque (display), Manrope (body), JetBrains Mono (numbers), Great Vibes (Amrita's signature only).
- Keep Amrita branding: splash, header signature chip, maker note, footer.
- Mascot: `components/Mascot.jsx` is an original SVG study robot (eyes follow the pointer, blinks, `excited` while a PDF is dragged; `variant="head"` for small spots like the I'm Stuck panel). Its animations are the `.m-*` rules in styles.css.
- pdf.js: never start two renders on one canvas. Use the serialized render chain in `StudyView.jsx`. `renderPage(…, view)` supports fit `auto|width|page` + zoom; portrait pages default to fit-width inside the scrollable `.stage-scroll`, rendered at ≥2× for sharp text.
