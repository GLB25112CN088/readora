import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Splash from './components/Splash.jsx';
import Aurora from './components/Aurora.jsx';
import UploadScreen from './components/UploadScreen.jsx';
import StudyView from './components/StudyView.jsx';
import ReportView from './components/ReportView.jsx';
import { loadPdf, extractText, analyseVisuals, pageToBase64 } from './lib/pdf.js';
import { createSession, applyVisuals, applyAi, beginRevision } from './lib/session.js';
import { aiDifficulty } from './lib/ai.js';
import { sessionStats, focusScore, understandingScore } from './lib/scoring.js';
import { fileKey, loadSession, saveSession, clearSession, addHistory, loadSound, saveSound, splashSeen, markSplashSeen } from './lib/storage.js';
import { GEMINI_API_KEY, GEMINI_MODEL, AI_LANGUAGE, QUIZ_LANGUAGE, QUIZ_EVERY, IDLE_SECONDS, AI_DIFFICULTY } from './config.js';

export default function App() {
  const [showSplash, setShowSplash] = useState(() => !splashSeen());
  const [sound, setSound] = useState(loadSound);
  const settings = useMemo(
    () => ({ apiKey: GEMINI_API_KEY, model: GEMINI_MODEL, language: AI_LANGUAGE, quizLanguage: QUIZ_LANGUAGE, quizInterval: QUIZ_EVERY, idleSeconds: IDLE_SECONDS, sound }),
    [sound],
  );

  const [screen, setScreen] = useState('upload'); // upload | study | report
  const [pdf, setPdf] = useState(null);
  const [pages, setPages] = useState([]);
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(null); // {label, done, total}
  const [error, setError] = useState('');
  const [resumeOffer, setResumeOffer] = useState(null);
  const [analysis, setAnalysis] = useState({ ai: 'idle', aiError: '' });
  const keyRef = useRef(null);
  const runRef = useRef(0);
  const abortRef = useRef(null);
  const currentRef = useRef(1); // page the student is on (AI times pages near it first)

  const toggleSound = () =>
    setSound((v) => {
      saveSound(!v);
      return !v;
    });

  // Persist progress (PDF not stored, only session data).
  useEffect(() => {
    if (session && keyRef.current) saveSession(keyRef.current, session);
    if (session) currentRef.current = session.current;
  }, [session]);

  /** Slow work happens here, AFTER the student is already studying. */
  const startBackground = useCallback((doc, extracted, runId) => {
    const alive = () => runRef.current === runId;

    // 1. images / diagrams → refine rule-based timers (batched state updates)
    const pending = new Map();
    let timer = null;
    const flush = () => {
      timer = null;
      if (!alive() || !pending.size) return;
      const batch = new Map(pending);
      pending.clear();
      setSession((s) => (s ? applyVisuals(s, batch, extracted) : s));
    };
    setTimeout(() => {
      analyseVisuals(
        doc,
        extracted.length,
        (page, v) => {
          pending.set(page, v);
          if (!timer) timer = setTimeout(flush, 400);
        },
        () => !alive(),
      ).then(flush);
    }, 600);

    // 2. Gemini looks at every page (image + full text) and sets a genuine time for it.
    //    Resolves `firstReady` as soon as the first group of pages is rated (or fails).
    let markReady;
    const firstReady = new Promise((r) => (markReady = r));
    if (GEMINI_API_KEY && AI_DIFFICULTY) {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setAnalysis({ ai: 'running', aiError: '', rated: 0, total: extracted.length });
      aiDifficulty({ apiKey: GEMINI_API_KEY, model: GEMINI_MODEL, language: AI_LANGUAGE }, extracted, {
        onBatch: (map) => {
          if (!alive()) return;
          setSession((s) => (s ? applyAi(s, map) : s));
          setAnalysis((a) => ({ ...a, rated: Math.min(a.total, (a.rated || 0) + map.size) }));
          markReady();
        },
        getImage: (page) => pageToBase64(doc, page, 700),
        getCurrent: () => currentRef.current,
        signal: ctrl.signal,
      })
        .then(() => alive() && setAnalysis((a) => ({ ...a, ai: 'done', aiError: '' })))
        .catch((e) => e.name !== 'AbortError' && alive() && setAnalysis({ ai: 'error', aiError: e.message }))
        .finally(markReady);
    } else {
      setAnalysis({ ai: GEMINI_API_KEY ? 'done' : 'off', aiError: '' });
      markReady();
    }
    return firstReady;
  }, []);

  const begin = async (doc, extracted, sess, key, background) => {
    const runId = ++runRef.current;
    keyRef.current = key;
    currentRef.current = sess.current || 1;
    setPdf(doc);
    setPages(extracted);
    setSession(sess);
    if (background) {
      const firstReady = startBackground(doc, extracted, runId);
      if (GEMINI_API_KEY && AI_DIFFICULTY) {
        // Wait (max 10 s) for Gemini to time the first pages, so the very first timer is genuine.
        setBusy({ label: 'AI is reading your first pages', done: 0, total: 0, ai: true });
        await Promise.race([firstReady, new Promise((r) => setTimeout(r, 10000))]);
        if (runRef.current !== runId) return;
      }
    } else setAnalysis({ ai: GEMINI_API_KEY ? 'done' : 'off', aiError: '' });
    setBusy(null);
    setScreen('study');
  };

  const handleFile = async (file) => {
    setError('');
    if (!file) return;
    const name = file.name.toLowerCase();
    if (/\.(pptx?|key|odp)$/.test(name)) {
      setError('PowerPoint files cannot be read directly. In PowerPoint / Google Slides choose File → Save As / Download → PDF, then upload the PDF.');
      return;
    }
    if (!name.endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Please upload a PDF file.');
      return;
    }
    try {
      setBusy({ label: 'Opening your PDF', done: 0, total: 1 });
      const doc = await loadPdf(file);
      setBusy({ label: 'Reading slides', done: 0, total: doc.numPages });
      let last = 0;
      const extracted = await extractText(doc, (d, t) => {
        const now = performance.now();
        if (d === t || now - last > 60) {
          last = now;
          setBusy({ label: 'Reading slides', done: d, total: t });
        }
      });
      const key = fileKey(file, doc.numPages);
      const saved = loadSession(key);
      if (saved && !saved.endedAt && saved.slides?.length === doc.numPages) {
        setBusy(null);
        setResumeOffer({ key, saved, file, pages: extracted, pdf: doc });
        return;
      }
      begin(doc, extracted, createSession(file.name, extracted), key, true);
    } catch (e) {
      console.error(e);
      setBusy(null);
      setError(e?.name === 'PasswordException' ? 'This PDF is password protected. Remove the password and try again.' : 'Could not open this PDF. It may be damaged.');
    }
  };

  const resume = (yes) => {
    const r = resumeOffer;
    setResumeOffer(null);
    if (yes) begin(r.pdf, r.pages, { revise: null, quizPages: [], ...r.saved }, r.key, false);
    else {
      clearSession(r.key);
      begin(r.pdf, r.pages, createSession(r.file.name, r.pages), r.key, true);
    }
  };

  const endSession = () => {
    setSession((s) => {
      const ended = { ...s, endedAt: Date.now(), revise: null };
      const st = sessionStats(ended);
      addHistory({
        id: ended.id,
        fileName: ended.fileName,
        date: ended.endedAt,
        completed: st.completed,
        total: st.total,
        totalTime: st.totalTime,
        focus: focusScore(ended).score,
        understanding: understandingScore(ended).score,
      });
      return ended;
    });
    setScreen('report');
  };

  const backToStudy = (page) => {
    setSession((s) => (page ? beginRevision({ ...s, endedAt: null }, [page], null) : { ...s, endedAt: null }));
    setScreen('study');
  };

  const newPdf = () => {
    runRef.current++;
    abortRef.current?.abort();
    pdf?.destroy?.();
    setPdf(null);
    setPages([]);
    setSession(null);
    keyRef.current = null;
    setScreen('upload');
  };

  return (
    <>
      <Aurora />
      <div className="app">
        {screen === 'upload' && (
          <UploadScreen onFile={handleFile} busy={busy} error={error} hasKey={!!GEMINI_API_KEY} resumeOffer={resumeOffer} onResume={resume} />
        )}
        {screen === 'study' && session && (
          <StudyView
            pdf={pdf}
            pages={pages}
            session={session}
            setSession={setSession}
            settings={settings}
            analysis={analysis}
            onToggleSound={toggleSound}
            onEnd={endSession}
          />
        )}
        {screen === 'report' && session && <ReportView session={session} pages={pages} settings={settings} onBack={backToStudy} onNew={newPdf} />}
      </div>
      {showSplash && (
        <Splash
          onDone={() => {
            markSplashSeen();
            setShowSplash(false);
          }}
        />
      )}
    </>
  );
}
