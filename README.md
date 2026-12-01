# Readora
### AI study coach — designed & built by **Amrita**

Readora turns a long lecture PDF (100–300+ slides) into a focused study session.
Every slide gets a smart time budget, you get a reward when you finish on time, an **I'm Stuck**
button explains any slide with AI, and after every 5 slides you answer one question per slide.

## Quick start

Requirements: **Node.js 20+**

```bash
npm install
npm run dev        # opens http://localhost:5173
```

### Add your Gemini API key (turns on AI)

1. Get a free key: https://aistudio.google.com/apikey → **Create API key** → copy.
2. Open the **`.env`** file in the project root and paste it:
   ```
   VITE_GEMINI_API_KEY=AIza...your_key...
   ```
3. Stop and restart `npm run dev` (Vite reads `.env` only at start).

The home screen chip changes from **AI off** to **AI ready**.

> `.env` is in `.gitignore`, so the key is not pushed to GitHub.
> The key is still sent to the browser. That's fine for your own laptop or a college demo.
> If you host the site publicly, anyone can find the key in the page code, so move the Gemini
> calls (`src/lib/ai.js`) behind a small backend first.

Other settings (language, quiz interval, idle time, name, maker note) are in **`src/config.js`**.

## Features

| Feature | How it works |
|---|---|
| Fast start | 300-slide PDF opens in ~1–2 s. Text is read in parallel; images/diagrams and AI difficulty are analysed in the background while you already study. |
| Genuine AI timing | Gemini looks at every page (image + full text) and estimates *read time + understand time*. First pages are timed before you start (max 10 s wait); the rest are timed in the background, nearest pages first. Sanity limits (150 wpm skim … 40 wpm + 6 min) only catch clear AI mistakes. Without a key, a built-in rule builds the time up: 110 wpm reading + 40–60 s per figure + extra for formulas/algorithms. |
| Adaptive pace | Learns if you're faster/slower than estimates and retunes upcoming slides (×0.7–×1.5). |
| Rewards | Finish within target → confetti, chime, streak 🔥. Flipping too fast → no reward. |
| Time's up | *I've understood it* / *Continue +2 min* / *Ask AI* / *Skip*. |
| I'm Stuck | Sends slide image + text to Gemini → simple Hinglish explanation, key points, analogy, follow-up chat. |
| Slide check (every 5 slides) | One 4-option question **per slide** (generated in the background as you finish each slide). Solution shown after every answer. Wrong answers → **Revise slide N** (fresh timer, then back to slide 6) or **Continue to slide 6**. |
| Focus tracking | Tab switches, away time, idle time, overtime and rushed slides. |
| Report | Slides done, avg time/slide, slowest slide, focus & understanding scores, chart, revision list, AI revision plan, Markdown download. |
| Resume & history | Progress saved in the browser; re-upload the same PDF to resume. |

## Commands

```bash
npm test           # unit tests (difficulty, scoring, session)
npm run build      # production build in dist/
npm run preview    # serve the build
```

## Project structure

```
.env                      Gemini key + model
src/
  config.js               app name, maker, language, quiz interval, idle time
  App.jsx                 screens, fast upload, background analysis, resume
  styles.css              liquid-glass theme (light + dark)
  components/
    Splash.jsx            "Amrita presents" intro (once per tab)
    Aurora.jsx            moving colour background
    Brand.jsx             logo, wordmark, Amrita signature chip
    UploadScreen.jsx      home: upload, features, maker note, history
    StudyView.jsx         slide, timer, rewards, focus tracking, quiz + revision flow
    SlideQuiz.jsx         one question per slide, solutions, revise/continue
    StuckPanel.jsx        I'm Stuck AI chat
    OvertimeModal.jsx     time's-up choices
    TimerRing.jsx, ProgressStrip.jsx, ReportView.jsx
  lib/
    pdf.js                parallel text extraction, background visual analysis, rendering
    ai.js                 Gemini calls + prompts
    session.js            session model, background updates, revision
    difficulty.js         rule-based difficulty + adaptive pace
    scoring.js            focus/understanding scores, revision list
    storage.js, effects.js, markdown.jsx, pool.js
tests/                    node:test unit tests
public/sample-lecture.pdf demo lecture
```

## Scoring

- **Focus** = 100 − tab switches×4 (max 30) − idle/away minutes×3 (max 30) − overtime share×25 − rushed share×15
- **Understanding** = % of slide-check answers correct, −2 per I'm Stuck use (max −15)

---
Made with ♥ by Amrita
