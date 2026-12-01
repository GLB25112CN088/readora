import React, { useEffect, useRef, useState } from 'react';

/**
 * Checkpoint after every 5 completed slides: ONE question per slide, 4 options.
 * After each answer the solution is shown. At the end, wrong slides can be revised,
 * or the student continues to the next slide (e.g. slide 6).
 *
 * Questions are generated in the background as each slide is completed (see StudyView prefetch),
 * so usually they are ready the moment the quiz opens.
 *
 * props:
 *   pageNums      slides covered, e.g. [1,2,3,4,5]
 *   getQuestion   (page) => Promise<question|null>   (null = nothing to test, e.g. title slide)
 *   returnTo      slide to continue to (6), or null if this was the last slide
 *   onDone        ({questions, revise:number[]|null}) => void
 */
const WAIT_LIMIT_MS = 15000; // a question still not ready after this is skipped

export default function SlideQuiz({ pageNums, getQuestion, returnTo, onDone }) {
  const [entries, setEntries] = useState(() => pageNums.map((page) => ({ page, state: 'pending' })));
  const [viewing, setViewing] = useState(null); // index of the question on screen
  const [phase, setPhase] = useState('questions'); // questions | summary
  const firstBtn = useRef(null);

  const setEntry = (i, patch) => setEntries((es) => es.map((e, j) => (j === i ? { ...e, ...patch } : e)));

  useEffect(() => {
    let alive = true;
    pageNums.forEach((page, i) => {
      getQuestion(page)
        .then((q) => alive && setEntries((es) => es.map((e, j) => (j === i && e.state === 'pending' ? (q ? { ...e, state: 'ready', q: { ...q, chosen: null } } : { ...e, state: 'skip' }) : e))))
        .catch((err) => alive && setEntries((es) => es.map((e, j) => (j === i && e.state === 'pending' ? { ...e, state: 'error', error: err.message } : e))));
    });
    // Never keep the student waiting forever: give up on questions that are still not ready.
    const t = setTimeout(() => {
      if (alive) setEntries((es) => es.map((e) => (e.state === 'pending' ? { ...e, state: 'error', error: 'Took too long, skipped.' } : e)));
    }, WAIT_LIMIT_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Show whichever question is ready next (in slide order), instead of waiting on a slow one.
  useEffect(() => {
    if (phase !== 'questions' || viewing != null) return;
    const next = entries.findIndex((e) => e.state === 'ready' && !e.seen);
    if (next >= 0) setViewing(next);
    else if (!entries.some((e) => e.state === 'pending')) setPhase('summary');
  }, [entries, viewing, phase]);

  useEffect(() => {
    firstBtn.current?.focus();
  }, [viewing, phase]);

  const idx = viewing ?? -1;
  const answered = entries.filter((e) => e.state === 'ready' && e.q.chosen != null);
  const wrong = answered.filter((e) => e.q.chosen !== e.q.answer).map((e) => e.page);
  const correct = answered.length - wrong.length;
  const errors = entries.filter((e) => e.state === 'error');
  const waitingFor = entries.find((e) => e.state === 'pending');
  const q = idx >= 0 ? entries[idx].q : null;
  const position = entries.filter((e) => e.seen).length + 1;
  const moreToCome = entries.some((e, j) => j !== idx && (e.state === 'pending' || (e.state === 'ready' && !e.seen)));

  const next = () => {
    setEntry(idx, { seen: true });
    setViewing(null);
  };
  const skipWaiting = () => {
    const i = entries.findIndex((e) => e.state === 'pending');
    if (i >= 0) setEntry(i, { state: 'skip' });
  };

  const choose = (i) => {
    if (!q || q.chosen != null) return;
    setEntries((es) => es.map((e, j) => (j === idx ? { ...e, q: { ...e.q, chosen: i } } : e)));
  };

  const finish = (revise) => onDone({ questions: answered.map((e) => e.q), revise: revise?.length ? revise : null });
  const range = `${pageNums[0]}–${pageNums[pageNums.length - 1]}`;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="quiz-title">
      <div className="modal glass-strong quiz">
        <div className="quiz-head">
          <p className="eyebrow">Checkpoint · slides {range}</p>
          {phase === 'questions' && (
            <button className="link skip-quiz" onClick={() => finish(null)}>
              Skip quiz →
            </button>
          )}
          <div className="quiz-dots" aria-hidden="true">
            {entries.map((e, i) => {
              const s =
                e.state === 'ready' && e.q.chosen != null ? (e.q.chosen === e.q.answer ? 'right' : 'wrong') : e.state === 'skip' || e.state === 'error' ? 'skip' : i === idx ? 'now' : e.state === 'pending' ? 'wait' : '';
              return <span key={e.page} className={`qdot ${s}`} />;
            })}
          </div>
        </div>

        {phase === 'questions' && !q && (
          <div className="quiz-loading">
            <div className="spinner" />
            <h2 id="quiz-title">Preparing a question from slide {waitingFor?.page}…</h2>
            <p className="muted">Almost ready. If it takes too long, it will be skipped automatically.</p>
            <button className="btn small-btn" onClick={skipWaiting}>
              Skip this question
            </button>
          </div>
        )}

        {phase === 'questions' && q && (
          <>
            <div className="row between">
              <h2 id="quiz-title">Question {position}</h2>
              <span className="chip glass-chip">From slide {q.page}</span>
            </div>
            <p className="question">{q.q}</p>
            <div className="options">
              {q.options.map((opt, i) => {
                const state = q.chosen == null ? '' : i === q.answer ? 'right' : i === q.chosen ? 'wrong' : 'dim';
                return (
                  <button key={i} ref={i === 0 ? firstBtn : null} className={`option ${state}`} onClick={() => choose(i)} disabled={q.chosen != null}>
                    <span className="opt-letter">{'ABCD'[i]}</span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
            {q.chosen != null && (
              <div className={`solution ${q.chosen === q.answer ? 'good' : 'bad'}`}>
                <p className="sol-title">{q.chosen === q.answer ? 'Correct!' : `Not quite. The answer is ${'ABCD'[q.answer]}.`}</p>
                <p>
                  <strong>Solution: </strong>
                  {q.explanation}
                </p>
                {q.chosen !== q.answer && <p className="small muted">You can revise slide {q.page} at the end of this check.</p>}
              </div>
            )}
            <div className="row end">
              {q.chosen == null && (
                <button
                  className="btn"
                  onClick={() => {
                    setEntry(idx, { state: 'skip', seen: true });
                    setViewing(null);
                  }}
                >
                  Skip question
                </button>
              )}
              {q.chosen != null && (
                <button className="btn primary" onClick={next}>
                  {moreToCome ? 'Next question →' : 'See result →'}
                </button>
              )}
            </div>
          </>
        )}

        {phase === 'summary' && (
          <>
            <h2 id="quiz-title">{answered.length ? `${correct} of ${answered.length} correct` : 'No questions this time'}</h2>
            {answered.length === 0 && (
              <p className="muted">{errors.length ? errors[0].error : 'These slides had nothing to test (title or agenda slides).'}</p>
            )}
            {answered.length > 0 && (
              <ul className="result-list">
                {answered.map((e) => {
                  const ok = e.q.chosen === e.q.answer;
                  return (
                    <li key={e.page} className={ok ? 'ok' : 'bad'}>
                      <span className="res-icon" aria-hidden="true">
                        {ok ? '✓' : '✕'}
                      </span>
                      <span className="res-text">
                        <strong>Slide {e.page}</strong> <span className="muted">{e.q.q}</span>
                      </span>
                      {!ok && (
                        <button className="btn small-btn" onClick={() => finish([e.page])}>
                          Revise
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {wrong.length > 0 ? (
              <>
                <p>
                  {wrong.length === 1 ? `Slide ${wrong[0]} needs another look.` : `Slides ${wrong.join(', ')} need another look.`} Revise now, or keep going. They will
                  also be in your revision list.
                </p>
                <div className="row end">
                  <button className="btn" onClick={() => finish(null)}>
                    {returnTo ? `Continue to slide ${returnTo}` : 'Continue'}
                  </button>
                  <button ref={firstBtn} className="btn primary" onClick={() => finish(wrong)}>
                    Revise {wrong.length === 1 ? `slide ${wrong[0]}` : `${wrong.length} slides`}
                  </button>
                </div>
              </>
            ) : (
              <>
                {answered.length > 0 && <p>All correct. You understood these slides, not just read them. 🎉</p>}
                <div className="row end">
                  <button ref={firstBtn} className="btn primary" onClick={() => finish(null)}>
                    {returnTo ? `Continue to slide ${returnTo} →` : 'Continue'}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
