import React, { useRef, useState } from 'react';
import { Wordmark, Signature } from './Brand.jsx';
import Mascot from './Mascot.jsx';
import { loadHistory, clearHistory } from '../lib/storage.js';
import { formatTime } from '../lib/scoring.js';
import { APP_NAME, APP_TAGLINE, CREATOR, CREATOR_NOTE } from '../config.js';

/* Small line icons for the feature strip (drawn in code, inherit colour). */
const Icon = {
  timer: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2.5M9 2h6" />
    </svg>
  ),
  party: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20l5-14 9 9-14 5z" />
      <path d="M14 4l1-2M19 9l2-1M17 6l2-2" />
    </svg>
  ),
  help: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l2.2 5.3L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.7z" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M8 12l3 3 5-6" />
    </svg>
  ),
  chart: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  ),
  upload: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 17a4 4 0 0 1-.5-8A6 6 0 0 1 18 8a4.5 4.5 0 0 1-1 9" />
      <path d="M12 12v9M8.5 15.5L12 12l3.5 3.5" />
    </svg>
  ),
};

const FEATURES = [
  [Icon.timer, 'Smart timer', 'AI sets a real time for every page'],
  [Icon.party, 'Beat the clock', 'Confetti + streaks when you finish on time'],
  [Icon.help, "I'm stuck", 'Simple Hinglish explanation of any slide'],
  [Icon.check, 'Check yourself', '1 question per slide, every 5 slides'],
  [Icon.chart, 'Study smarter', 'Focus score + revision plan'],
];

const STEPS = [
  ['Upload your PDF', 'Drop a 100–300 slide lecture. Readora reads every page and gives each one a fair time.'],
  ['Study one slide at a time', 'Beat the timer, ask the robot when you are stuck, and keep your streak alive.'],
  ['Check and revise', 'Answer one question per slide, revise the ones you missed, and get your report.'],
];

export default function UploadScreen({ onFile, busy, error, hasKey, resumeOffer, onResume }) {
  const inputRef = useRef(null);
  const [drag, setDrag] = useState(false);
  const [history, setHistory] = useState(loadHistory);

  const loadSample = async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}sample-lecture.pdf`);
    const blob = await res.blob();
    onFile(new File([blob], 'Sample - Sorting Algorithms.pdf', { type: 'application/pdf' }));
  };

  const pct = busy?.total ? Math.round((busy.done / busy.total) * 100) : 0;

  const dragProps = {
    onDragOver: (e) => {
      e.preventDefault();
      setDrag(true);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false);
    },
    onDrop: (e) => {
      e.preventDefault();
      setDrag(false);
      onFile(e.dataTransfer.files?.[0]);
    },
  };

  return (
    <main className="home" {...dragProps}>
      <header className="home-top">
        <Wordmark />
        <div className="row">
          <span className={`ai-chip ${hasKey ? 'on' : 'off'}`} title={hasKey ? 'Gemini key found in .env' : 'Paste VITE_GEMINI_API_KEY in .env'}>
            <i /> {hasKey ? 'AI ready' : 'AI off'}
          </span>
          <Signature />
        </div>
      </header>

      <section className="hero hero-split">
        <div className="hero-text">
          <p className="eyebrow-pill">
            <span aria-hidden="true">✦</span> Read + Aura · study with a glow
          </p>
          <h1>
            Study every slide
            <br />
            <span className="shine-wrap">
              <span className="shine">with full focus.</span>
              <svg className="swash" viewBox="0 0 320 22" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="swash-g" x1="0" x2="1">
                    <stop offset="0" stopColor="var(--rose)" />
                    <stop offset="1" stopColor="var(--saffron)" />
                  </linearGradient>
                </defs>
                <path d="M6 15 C 90 3, 220 3, 314 11" stroke="url(#swash-g)" strokeWidth="6" fill="none" strokeLinecap="round" />
              </svg>
            </span>
          </h1>
          <p className="lede">{APP_TAGLINE} Upload your 100–300 slide lecture PDF. Each slide gets a time budget, you get help when you're stuck, and the app checks what you understood.</p>
        </div>
        <div className="hero-art">
          <Mascot excited={drag} />
          <p className="bubble" aria-hidden="true">
            {drag ? 'Drop it! I’m ready 📚' : 'Hi! Let’s study together ✨'}
          </p>
        </div>
      </section>

      <section className="glass upload-card">
        {resumeOffer ? (
          <div className="resume">
            <p className="eyebrow">Welcome back</p>
            <h2>Continue where you stopped?</h2>
            <p>
              <strong>{resumeOffer.saved.fileName}</strong>: {resumeOffer.saved.slides.filter((s) => s.status !== 'unvisited').length} of{' '}
              {resumeOffer.saved.numPages} slides done, last on slide {resumeOffer.saved.current}.
            </p>
            <div className="row">
              <button className="btn primary" onClick={() => onResume(true)}>
                Resume session
              </button>
              <button className="btn" onClick={() => onResume(false)}>
                Start over
              </button>
            </div>
          </div>
        ) : busy ? (
          <div className="busy" aria-live="polite">
            {busy.ai ? (
              <div className="spinner big-spinner" />
            ) : (
              <div className="busy-ring" style={{ '--p': pct }}>
                <span className="mono">{pct}%</span>
              </div>
            )}
            <p className="busy-label">{busy.label}…</p>
            {busy.ai ? (
              <p className="muted">Gemini is looking at each page to set a genuine reading time. The rest are timed while you study.</p>
            ) : (
              <p className="muted mono">
                {busy.done} / {busy.total}
              </p>
            )}
          </div>
        ) : (
          <div className={`dropzone ${drag ? 'drag' : ''}`}>
            <input
              ref={inputRef}
              id="pdf-input"
              type="file"
              accept="application/pdf,.pdf,.ppt,.pptx"
              hidden
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {/* decoration: soft study doodles in the corners */}
            <div className="dz-doodles" aria-hidden="true">
              {/* pencil */}
              <svg className="doodle d1" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 50l4-14L42 12a5 5 0 0 1 7 0l3 3a5 5 0 0 1 0 7L28 46z" />
                <path d="M38 16l10 10M18 36l10 10M14 50l6-2" />
                <path d="M8 58c6-3 12 2 18-1" opacity=".6" />
              </svg>
              {/* light bulb */}
              <svg className="doodle d2" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M24 42c0-6-8-9-8-19a16 16 0 0 1 32 0c0 10-8 13-8 19z" />
                <path d="M25 48h14M27 54h10" />
                <path d="M32 4v-2M54 23h3M7 23h3M48 8l2-2M14 6l2 2" />
                <path d="M28 30l4 4 4-4" opacity=".6" />
              </svg>
              {/* open book */}
              <svg className="doodle d3" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M32 16c-6-5-16-6-24-4v38c8-2 18-1 24 4 6-5 16-6 24-4V12c-8-2-18-1-24 4z" />
                <path d="M32 16v38" />
                <path d="M14 22c4-1 8-1 12 1M14 30c4-1 8-1 12 1M38 23c4-2 8-2 12-1M38 31c4-2 8-2 12-1" opacity=".6" />
              </svg>
              {/* atom */}
              <svg className="doodle d4" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                <ellipse cx="32" cy="32" rx="26" ry="10" />
                <ellipse cx="32" cy="32" rx="26" ry="10" transform="rotate(60 32 32)" />
                <ellipse cx="32" cy="32" rx="26" ry="10" transform="rotate(120 32 32)" />
                <circle cx="32" cy="32" r="4" fill="currentColor" />
              </svg>
              <span className="glow-orb o1" />
              <span className="glow-orb o2" />
            </div>
            {/* fanned paper stack with a bouncing upload arrow */}
            <div className="doc-stack" aria-hidden="true">
              <span className="sheet back" />
              <span className="sheet mid" />
              <span className="sheet front">
                <span className="sheet-lines" />
                <span className="sheet-label">PDF</span>
              </span>
            </div>
            <p className="drop-title">Drop your lecture PDF here</p>
            <p className="muted">PPT or PPTX? Save it as PDF first (File → Save As → PDF).</p>
            <div className="or-line" aria-hidden="true">
              <span>or</span>
            </div>
            <div className="row center">
              <button className="btn primary big browse" onClick={() => inputRef.current?.click()}>
                <span className="btn-icon">{Icon.upload}</span> Browse files
              </button>
            </div>
            <ul className="info-pills" aria-label="Good to know">
              <li>
                <span aria-hidden="true">📚</span> 100–300 slides
              </li>
              <li>
                <span aria-hidden="true">⚡</span> Ready in seconds
              </li>
              <li>
                <span aria-hidden="true">🔒</span> Stays in your browser
              </li>
            </ul>
            <p className="sample-link">
              No PDF handy?{' '}
              <button className="link" onClick={loadSample}>
                Try a sample lecture
              </button>
            </p>
            {!hasKey && (
              <p className="hint">
                The timer, rewards and report work now. To turn on AI help and quizzes, paste your Gemini key in the <code>.env</code> file as{' '}
                <code>VITE_GEMINI_API_KEY</code> and restart <code>npm run dev</code>.
              </p>
            )}
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="glass feature-strip" aria-label="What Readora does">
        {FEATURES.map(([icon, title, text]) => (
          <div key={title} className="fs-item">
            <span className="fs-icon" aria-hidden="true">
              {icon}
            </span>
            <span className="fs-text">
              <strong>{title}</strong>
              <span>{text}</span>
            </span>
          </div>
        ))}
      </section>

      <section className="steps" aria-label="How it works">
        <h2 className="section-title">How it works</h2>
        <ol className="step-list">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="glass step">
              <span className="step-num mono">{i + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="glass note">
        <div className="note-avatar" aria-hidden="true">
          {CREATOR[0]}
        </div>
        <div className="note-body">
          <p className="eyebrow">A note from the maker</p>
          <p className="note-text">“{CREATOR_NOTE}”</p>
          <p className="note-sign">{CREATOR}</p>
        </div>
      </section>

      {history.length > 0 && (
        <section className="glass history">
          <div className="row between">
            <h2>Your past sessions</h2>
            <button
              className="link"
              onClick={() => {
                clearHistory();
                setHistory([]);
              }}
            >
              Clear
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Date</th>
                  <th className="num">Slides</th>
                  <th className="num">Time</th>
                  <th className="num">Focus</th>
                  <th className="num">Understanding</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="file">{h.fileName}</td>
                    <td>{new Date(h.date).toLocaleDateString()}</td>
                    <td className="num">
                      {h.completed}/{h.total}
                    </td>
                    <td className="num">{formatTime(h.totalTime)}</td>
                    <td className="num">{h.focus}</td>
                    <td className="num">{h.understanding ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <footer className="foot">
        <p className="foot-sign">
          Designed &amp; built with <span className="heart">♥</span> by <span className="foot-name">{CREATOR}</span>
        </p>
        <p className="muted small">
          {APP_NAME} runs in your browser. Your PDF is not uploaded anywhere, except the slides you send to Gemini for AI help.
        </p>
      </footer>
    </main>
  );
}
