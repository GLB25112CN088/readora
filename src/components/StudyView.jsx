import React, { useCallback, useEffect, useRef, useState } from 'react';
import TimerRing from './TimerRing.jsx';
import ProgressStrip from './ProgressStrip.jsx';
import StuckPanel from './StuckPanel.jsx';
import OvertimeModal from './OvertimeModal.jsx';
import SlideQuiz from './SlideQuiz.jsx';
import { Wordmark, Signature } from './Brand.jsx';
import { renderPage, pageToBase64 } from '../lib/pdf.js';
import { computePace, adaptiveTarget } from '../lib/difficulty.js';
import { focusScore, formatTime } from '../lib/scoring.js';
import { beginRevision } from '../lib/session.js';
import { generateSlideQuestion } from '../lib/ai.js';
import { confetti, chime } from '../lib/effects.js';

const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'scroll'];

export default function StudyView({ pdf, pages, session, setSession, settings, analysis, onToggleSound, onEnd }) {
  const cur = session.current;
  const slide = session.slides[cur - 1];
  const effTarget = slide.targetSec + slide.extraSec;
  const revise = session.revise;
  const revising = !!revise && revise.queue[0] === cur;
  const quizOn = !!settings.apiKey && settings.quizInterval > 0;

  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(!document.hidden);
  const [idle, setIdle] = useState(false);
  const [overtimeOpen, setOvertimeOpen] = useState(false);
  const [stuckOpen, setStuckOpen] = useState(false);
  const [quiz, setQuiz] = useState(null); // { pages:number[], returnTo:number|null }
  const [toast, setToast] = useState(null);
  const [finished, setFinished] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const lastActivity = useRef(Date.now());
  const hiddenAt = useRef(null);
  const chats = useRef(new Map()); // page → "I'm Stuck" chat
  const questions = useRef(new Map()); // page → Promise<question|null>
  const stageRef = useRef(null);
  const canvasRef = useRef(null);

  const running = !paused && visible && !idle && !overtimeOpen && !quiz && !finished && !confirmEnd;

  // ---------- helpers ----------
  const patchSlide = useCallback(
    (page, patch) =>
      setSession((s) => {
        const slides = s.slides.slice();
        const old = slides[page - 1];
        slides[page - 1] = { ...old, ...(typeof patch === 'function' ? patch(old) : patch) };
        return { ...s, slides };
      }),
    [setSession],
  );

  const showToast = (kind, text) => setToast({ kind, text, id: Date.now() });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  /** Quiz question for a slide — started in the background the moment the slide is completed. */
  const getQuestion = useCallback(
    (page) => {
      if (!questions.current.has(page)) {
        const p = (async () => {
          const text = pages[page - 1]?.text || '';
          const words = text.trim().split(/\s+/).filter(Boolean).length;
          let img = null;
          // Text-heavy slides: text alone is enough and much faster. Image only when the text is thin.
          if (words < 60) {
            try {
              img = await pageToBase64(pdf, page, 800);
            } catch {
              /* text only */
            }
          }
          return generateSlideQuestion(settings, { page, text, imageBase64: img });
        })();
        p.catch(() => questions.current.delete(page)); // allow retry next time
        questions.current.set(page, p);
      }
      return questions.current.get(page);
    },
    [pdf, pages, settings],
  );

  // ---------- start the quiz question as soon as a slide is opened ----------
  // By the time the student finishes reading, the question is ready, so the checkpoint opens instantly.
  useEffect(() => {
    if (quizOn && slide.status === 'unvisited' && !revising) getQuestion(cur);
  }, [cur, quizOn, slide.status, revising, getQuestion]);

  // ---------- page view: fit + zoom (remembered in this browser) ----------
  const [view, setView] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('pdfocus.view.v1')) || { fit: 'auto', zoom: 1 };
    } catch {
      return { fit: 'auto', zoom: 1 };
    }
  });
  const [resolvedFit, setResolvedFit] = useState('width');
  useEffect(() => {
    try {
      localStorage.setItem('pdfocus.view.v1', JSON.stringify(view));
    } catch {
      /* ignore */
    }
  }, [view]);
  const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const zoomBy = (dir) =>
    setView((v) => {
      const i = ZOOMS.findIndex((z) => z >= v.zoom - 0.001);
      const next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 4 : i) + dir))];
      return { ...v, zoom: next };
    });
  const setFit = (fit) => setView({ fit, zoom: 1 });
  const scrollRef = useRef(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, left: 0 });
  }, [cur]);

  // ---------- render current slide (serialised: pdf.js forbids two renders on one canvas) ----------
  const renderChain = useRef(Promise.resolve());
  const renderVersion = useRef(0);
  const renderTask = useRef(null);
  useEffect(() => {
    let resizeTimer;
    const draw = () => {
      const version = ++renderVersion.current;
      renderTask.current?.cancel?.();
      renderChain.current = renderChain.current.then(async () => {
        const box = scrollRef.current;
        if (!box || !canvasRef.current || version !== renderVersion.current) return;
        try {
          const r = await renderPage(pdf, cur, canvasRef.current, box.clientWidth - 40, box.clientHeight - 96, () => version !== renderVersion.current, view);
          if (!r) return;
          setResolvedFit(r.fit);
          renderTask.current = r.task;
          await r.task.promise;
        } catch (e) {
          if (e?.name !== 'RenderingCancelledException') console.warn(e);
        }
      });
    };
    draw();
    const ro = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(draw, 120);
    });
    if (stageRef.current) ro.observe(stageRef.current);
    return () => {
      clearTimeout(resizeTimer);
      ro.disconnect();
      renderVersion.current++;
      renderTask.current?.cancel?.();
    };
  }, [pdf, cur, view]);

  // ---------- focus tracking: tab switches + away time ----------
  useEffect(() => {
    const onVis = () => {
      const v = !document.hidden;
      setVisible(v);
      lastActivity.current = Date.now();
      if (!v) {
        hiddenAt.current = Date.now();
        setSession((s) => ({ ...s, tabSwitches: s.tabSwitches + 1 }));
      } else if (hiddenAt.current) {
        const away = Math.round((Date.now() - hiddenAt.current) / 1000);
        hiddenAt.current = null;
        setSession((s) => ({ ...s, idleSeconds: s.idleSeconds + away }));
        if (away > 20) showToast('info', `You were away for ${formatTime(away)}. The timer waited for you.`);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [setSession]);

  useEffect(() => {
    const act = () => {
      lastActivity.current = Date.now();
      setIdle(false);
    };
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, act, { passive: true }));
    return () => ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, act));
  }, []);

  // ---------- the 1-second tick ----------
  useEffect(() => {
    const id = setInterval(() => {
      if (paused || !visible || quiz || finished) return;
      if (idle) {
        setSession((s) => ({ ...s, idleSeconds: s.idleSeconds + 1 }));
        return;
      }
      if (!running) return;
      if (!stuckOpen && Date.now() - lastActivity.current > settings.idleSeconds * 1000) {
        setIdle(true);
        return;
      }
      setSession((s) => {
        const slides = s.slides.slice();
        const sl = slides[s.current - 1];
        slides[s.current - 1] = { ...sl, timeSpent: sl.timeSpent + 1 };
        return { ...s, slides };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, idle, paused, visible, quiz, finished, stuckOpen, settings.idleSeconds, setSession]);

  // ---------- time's up (only on a first read, or while revising) ----------
  useEffect(() => {
    if (!running || slide.timeSpent < effTarget) return;
    if (slide.status !== 'unvisited' && !revising) return;
    if (stuckOpen) {
      patchSlide(cur, (s) => ({ overtime: true, extraSec: s.extraSec + 120 }));
      return;
    }
    if (!revising) patchSlide(cur, { overtime: true });
    setOvertimeOpen(true);
    if (settings.sound) chime({ warn: true });
  }, [slide.timeSpent, slide.status, effTarget, running, stuckOpen, revising, cur, patchSlide, settings.sound]);

  // ---------- navigation ----------
  const goTo = useCallback(
    (page) => {
      setOvertimeOpen(false);
      setFinished(false);
      setStuckOpen(false);
      setSession((s) => ({ ...s, current: Math.max(1, Math.min(s.numPages, page)) }));
      lastActivity.current = Date.now();
    },
    [setSession],
  );

  const advance = () => {
    if (cur < session.numPages) goTo(cur + 1);
    else {
      setFinished(true);
      if (settings.sound) chime({ big: true });
    }
  };

  const finishRevisionStep = () => {
    const queue = revise.queue.slice(1);
    patchSlide(cur, (s) => ({ revisedCount: (s.revisedCount || 0) + 1, status: 'done' }));
    setOvertimeOpen(false);
    if (queue.length) {
      setSession((s) => ({ ...s, revise: { ...revise, queue } }));
      goTo(queue[0]);
      showToast('info', `Slide ${cur} revised ✓  Next: slide ${queue[0]}`);
    } else {
      setSession((s) => ({ ...s, revise: null }));
      showToast('win', revise.returnTo ? `Revision done ✓  On to slide ${revise.returnTo}` : 'Revision done ✓');
      if (revise.returnTo) goTo(revise.returnTo);
      else {
        const next = session.slides.find((s) => s.status === 'unvisited' && s.page !== cur);
        if (next) goTo(next.page);
        else setFinished(true);
      }
    }
  };

  /** Main "Done" button. */
  const completeSlide = () => {
    if (revising) return finishRevisionStep();
    const sl = slide;
    const next = { streak: session.streak, bestStreak: session.bestStreak, pace: session.pace, quizPages: session.quizPages || [], slides: session.slides };
    if (sl.status !== 'done') {
      const minSec = Math.max(8, Math.round(sl.targetSec * 0.15));
      const rushed = sl.timeSpent < minSec && sl.words > 25;
      let patch;
      if (rushed) {
        patch = { status: 'done', rushed: true };
        next.streak = 0;
        const lbl = sl.label.toLowerCase();
        showToast('warn', `Only ${sl.timeSpent}s on ${/^[aeiou]/.test(lbl) ? 'an' : 'a'} ${lbl} slide. No reward this time. Read it properly.`);
      } else if (!sl.overtime && sl.timeSpent <= sl.targetSec) {
        patch = { status: 'done', beatTimer: true };
        next.streak = session.streak + 1;
        next.bestStreak = Math.max(session.bestStreak, next.streak);
        const big = next.streak % 10 === 0;
        confetti({ big });
        if (settings.sound) chime({ big });
        showToast('win', big ? `${next.streak} slides in a row on time! 🔥` : `Done in ${formatTime(sl.timeSpent)}, on time! Streak ${next.streak} 🎉`);
      } else {
        patch = { status: 'done' };
        next.streak = 0;
        showToast('info', 'Done. This one took longer, so it goes on your revision list.');
      }
      const slides = session.slides.slice();
      slides[cur - 1] = { ...sl, ...patch };
      // Adaptive targets: learn this student's pace and retune slides not yet started.
      const pace = computePace(slides);
      for (let i = 0; i < slides.length; i++) {
        if (slides[i].status === 'unvisited' && slides[i].timeSpent === 0) slides[i] = { ...slides[i], targetSec: adaptiveTarget(slides[i].baseSec, pace, slides[i].minSec || 0) };
      }
      next.slides = slides;
      next.pace = pace;
      next.quizPages = [...next.quizPages, cur];
      if (quizOn) getQuestion(cur);
    }
    const cp = checkpoint(next.quizPages, { [cur]: 'done' });
    setSession((s) => ({
      ...s,
      streak: next.streak,
      bestStreak: next.bestStreak,
      pace: next.pace,
      quizPages: cp.pages,
      slides: s.slides.map((x, i) => (next.slides[i] === session.slides[i] ? x : { ...next.slides[i], timeSpent: x.timeSpent })),
    }));
    setOvertimeOpen(false);
    if (!cp.opened) advance();
  };

  /**
   * Quiz checkpoint: every QUIZ_EVERY slides passed (done OR skipped), ask one question for each
   * slide that was actually studied. Returns the new quizPages list and whether the quiz opened.
   */
  const checkpoint = (quizPages, statusNow) => {
    if (settings.quizInterval <= 0 || quizPages.length < settings.quizInterval) return { pages: quizPages, opened: false };
    if (!quizOn) {
      showToast('info', 'Quiz checkpoint needs AI: paste your Gemini key in the .env file and restart npm run dev.');
      return { pages: [], opened: false };
    }
    const ask = quizPages.filter((p) => (statusNow[p] ?? session.slides[p - 1]?.status) === 'done');
    if (!ask.length) {
      showToast('info', `No quiz this time: you skipped slides ${quizPages[0]}–${quizPages[quizPages.length - 1]}.`);
      return { pages: [], opened: false };
    }
    setQuiz({ pages: ask, returnTo: cur < session.numPages ? cur + 1 : null });
    return { pages: [], opened: true };
  };

  const skipSlide = () => {
    if (revising) {
      // skipping during revision just moves on in the queue
      const queue = revise.queue.slice(1);
      setSession((s) => ({ ...s, revise: queue.length ? { ...revise, queue } : null }));
      setOvertimeOpen(false);
      return goTo(queue[0] || revise.returnTo || Math.min(cur + 1, session.numPages));
    }
    const firstPass = slide.status === 'unvisited';
    if (slide.status !== 'done') patchSlide(cur, { status: 'skipped' });
    // A skipped slide still counts toward the next quiz checkpoint (it just gets no question).
    const cp = firstPass ? checkpoint([...(session.quizPages || []), cur], { [cur]: 'skipped' }) : { pages: session.quizPages || [], opened: false };
    setSession((s) => ({ ...s, streak: 0, quizPages: cp.pages }));
    setOvertimeOpen(false);
    if (!cp.opened) advance();
  };

  const openStuck = () => {
    patchSlide(cur, (s) => ({ stuckCount: s.stuckCount + 1 }));
    setStuckOpen(true);
  };

  const exitRevision = () => {
    const back = revise?.returnTo;
    setSession((s) => ({ ...s, revise: null }));
    if (back) goTo(back);
  };

  // ---------- keyboard shortcuts ----------
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, select, [contenteditable]')) return;
      if (overtimeOpen || quiz || confirmEnd) return;
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        completeSlide();
      } else if (e.key === 'ArrowLeft') goTo(cur - 1);
      else if (e.key.toLowerCase() === 's' && !stuckOpen) openStuck();
      else if (e.key.toLowerCase() === 'p') setPaused((p) => !p);
      else if (e.key === '+' || e.key === '=') zoomBy(1);
      else if (e.key === '-' || e.key === '_') zoomBy(-1);
      else if (e.key === '0') setFit('auto');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const focusNow = focusScore(session).score;
  const doneCount = session.slides.filter((s) => s.status === 'done').length;
  const firstUnvisited = session.slides.find((s) => s.status === 'unvisited');
  const quizLeft = settings.quizInterval > 0 ? (quizOn ? settings.quizInterval - (session.quizPages || []).length : 'no key') : null;
  const aiPill =
    !settings.apiKey ? { cls: 'off', text: 'AI off', title: 'Paste VITE_GEMINI_API_KEY in .env to enable AI' }
    : analysis.ai === 'running' ? { cls: 'is-busy', text: `AI tuning timers ${analysis.rated || 0}/${analysis.total || session.numPages}`, title: 'Gemini is rating slide difficulty in the background' }
    : analysis.ai === 'error' ? { cls: 'warn', text: 'AI timers unavailable', title: analysis.aiError }
    : { cls: 'on', text: 'AI ready', title: 'Gemini connected' };

  return (
    <div className="study">
      <header className="study-top glass-bar">
        <div className="row nowrap min0">
          <Wordmark small />
          <span className="file-name" title={session.fileName}>
            {session.fileName}
          </span>
        </div>
        <div className="top-actions">
          <span className={`ai-chip ${aiPill.cls}`} title={aiPill.title}>
            <i /> {aiPill.text}
          </span>
          <span className="counter mono">
            {cur}
            <span className="muted"> / {session.numPages}</span>
          </span>
          <button className="btn icon" onClick={onToggleSound} aria-label={settings.sound ? 'Mute sounds' : 'Turn sounds on'} title={settings.sound ? 'Sound on' : 'Sound off'}>
            {settings.sound ? '🔊' : '🔇'}
          </button>
          <button className="btn" onClick={() => setConfirmEnd(true)}>
            End session
          </button>
          <Signature compact />
        </div>
      </header>

      <ProgressStrip slides={session.slides} current={cur} onJump={goTo} />

      {revise && (
        <div className="revise-banner glass" role="status">
          <span className="rb-tag">Revision</span>
          <span>
            {revising ? (
              <>
                Revising slide <strong>{cur}</strong>
                {revise.queue.length > 1 && ` · ${revise.queue.length - 1} more after this`}. Fresh {formatTime(slide.targetSec)} on the clock.
                {revise.returnTo && ` Then back to slide ${revise.returnTo}.`}
              </>
            ) : (
              <>
                Slide {revise.queue[0]} is waiting for revision.{' '}
                <button className="link" onClick={() => goTo(revise.queue[0])}>
                  Go there
                </button>
              </>
            )}
          </span>
          <button className="link" onClick={exitRevision}>
            Exit revision
          </button>
        </div>
      )}

      <div className="study-main">
        <section className="stage glass" ref={stageRef} aria-label={`Slide ${cur}`}>
          <div className="stage-scroll" ref={scrollRef}>
            <canvas key={cur} ref={canvasRef} className="page-canvas turn-in" />
          </div>
          <div className="zoom-bar glass-strong" role="toolbar" aria-label="Page zoom">
            <button onClick={() => zoomBy(-1)} aria-label="Zoom out" title="Zoom out (−)">
              −
            </button>
            <span className="mono zoom-val">{Math.round(view.zoom * 100)}%</span>
            <button onClick={() => zoomBy(1)} aria-label="Zoom in" title="Zoom in (+)">
              +
            </button>
            <span className="zsep" aria-hidden="true" />
            <button className={resolvedFit === 'width' ? 'on' : ''} onClick={() => setFit('width')}>
              Fit width
            </button>
            <button className={resolvedFit === 'page' ? 'on' : ''} onClick={() => setFit('page')}>
              Fit page
            </button>
            <span className="zsep" aria-hidden="true" />
            <span className="page-pill mono">
              {cur}/{session.numPages}
            </span>
          </div>
          {(idle || paused) && !finished && (
            <div className="stage-overlay">
              <p className="overlay-title">{paused ? 'Paused' : 'Still with me?'}</p>
              <p className="muted">
                {paused ? 'The timer is stopped.' : `No activity for ${Math.round(settings.idleSeconds / 60)} minutes, so the timer paused. Idle time lowers your focus score.`}
              </p>
              <button
                className="btn primary"
                onClick={() => {
                  setPaused(false);
                  setIdle(false);
                  lastActivity.current = Date.now();
                }}
              >
                {paused ? 'Resume' : "I'm back"}
              </button>
            </div>
          )}
          {finished && (
            <div className="stage-overlay">
              <p className="overlay-title">You reached the last slide 🎉</p>
              <p className="muted">
                {doneCount} of {session.numPages} slides completed.
              </p>
              <div className="row center">
                {firstUnvisited && (
                  <button className="btn" onClick={() => goTo(firstUnvisited.page)}>
                    Go to slide {firstUnvisited.page} (not done)
                  </button>
                )}
                <button className="btn primary" onClick={onEnd}>
                  See my report
                </button>
              </div>
            </div>
          )}
        </section>

        <aside className="coach glass">
          <TimerRing spent={slide.timeSpent} target={effTarget} running={running} />

          <div className="diff">
            <span className={`chip d${slide.difficulty}`}>
              {slide.label}
              {slide.source === 'ai' ? ' · AI' : ''}
            </span>
            {slide.status === 'done' && !revising && <span className="chip ok">{slide.beatTimer ? 'Done on time' : 'Done'}</span>}
            {slide.status === 'skipped' && !revising && <span className="chip muted-chip">Skipped</span>}
            {revising && <span className="chip rev">Revising</span>}
            {analysis.ai === 'running' && slide.source !== 'ai' && slide.status === 'unvisited' && (
              <span className="chip ai-wait">
                <i /> AI is timing this page…
              </span>
            )}
            <details>
              <summary>Why {formatTime(slide.targetSec)}?</summary>
              <ul>
                {slide.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
                {session.pace !== 1 && <li>Adjusted to your pace (×{session.pace})</li>}
                {slide.extraSec > 0 && !revising && <li>+{formatTime(slide.extraSec)} extra time added</li>}
              </ul>
            </details>
          </div>

          <div className="controls">
            <button className="btn primary big" onClick={completeSlide}>
              {revising ? 'Revised, continue →' : slide.status === 'done' ? 'Next slide →' : 'Done, next →'}
            </button>
            <div className="row stretch">
              <button className="btn" onClick={() => goTo(cur - 1)} disabled={cur === 1}>
                ← Back
              </button>
              <button className="btn" onClick={() => setPaused((p) => !p)}>
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button className="btn" onClick={skipSlide}>
                Skip
              </button>
            </div>
            <button className="btn stuck" onClick={openStuck}>
              <span aria-hidden="true">✦</span> I'm stuck, explain this slide
            </button>
          </div>

          <dl className="mini-stats">
            <div>
              <dt>Streak</dt>
              <dd className="mono">{session.streak}🔥</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd className="mono">{doneCount}</dd>
            </div>
            <div>
              <dt>Focus</dt>
              <dd className="mono">{focusNow}</dd>
            </div>
            <div>
              <dt>Quiz in</dt>
              <dd className="mono">{quizLeft == null ? 'off' : quizLeft}</dd>
            </div>
          </dl>
          <p className="keys muted">
            <kbd>→</kbd> done · <kbd>←</kbd> back · <kbd>S</kbd> stuck · <kbd>P</kbd> pause
          </p>
        </aside>
      </div>

      {stuckOpen && (
        <StuckPanel key={cur} pdf={pdf} page={cur} text={pages[cur - 1]?.text || ''} settings={settings} chats={chats.current} onClose={() => setStuckOpen(false)} />
      )}

      {overtimeOpen && (
        <OvertimeModal
          slide={slide}
          target={effTarget}
          revising={revising}
          onContinue={() => {
            patchSlide(cur, (s) => ({ extraSec: s.extraSec + 120 }));
            setOvertimeOpen(false);
            lastActivity.current = Date.now();
          }}
          onSkip={skipSlide}
          onDone={completeSlide}
          onAskAI={() => {
            patchSlide(cur, (s) => ({ extraSec: s.extraSec + 120, stuckCount: s.stuckCount + 1 }));
            setOvertimeOpen(false);
            setStuckOpen(true);
          }}
        />
      )}

      {quiz && (
        <SlideQuiz
          pageNums={quiz.pages}
          getQuestion={getQuestion}
          returnTo={quiz.returnTo}
          onDone={({ questions: qs, revise: wrongPages }) => {
            const returnTo = quiz.returnTo;
            setQuiz(null);
            if (qs.length && qs.every((q) => q.chosen === q.answer)) {
              confetti({ big: true });
              if (settings.sound) chime({ big: true });
            }
            setSession((s) => {
              let ns = qs.length ? { ...s, quizzes: [...s.quizzes, { afterPage: cur, at: Date.now(), questions: qs }] } : s;
              if (wrongPages) ns = beginRevision(ns, wrongPages, returnTo);
              return ns;
            });
            if (wrongPages) {
              setStuckOpen(false);
              lastActivity.current = Date.now();
            } else advance();
          }}
        />
      )}

      {confirmEnd && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="end-title">
          <div className="modal glass-strong small">
            <h2 id="end-title">End this session?</h2>
            <p>
              You'll see your report now. {doneCount} of {session.numPages} slides done. You can come back to the slides from the report.
            </p>
            <div className="row end">
              <button className="btn" onClick={() => setConfirmEnd(false)}>
                Keep studying
              </button>
              <button className="btn primary" onClick={onEnd}>
                Show report
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div key={toast.id} className={`toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
