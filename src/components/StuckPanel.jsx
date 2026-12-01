import React, { useEffect, useRef, useState } from 'react';
import { callGemini, stuckSystem, stuckFirstTurn } from '../lib/ai.js';
import { pageToBase64 } from '../lib/pdf.js';
import { Markdown } from '../lib/markdown.jsx';
import Mascot from './Mascot.jsx';

const QUICK = ['Explain even simpler', 'Give a real-life example', 'Explain the diagram step by step', 'What will be asked in exams?'];

/**
 * "I'm Stuck" side panel. Keeps one chat per slide (stored in `chats` Map owned by StudyView),
 * so reopening the panel shows the earlier explanation without a new API call.
 */
export default function StuckPanel({ pdf, page, text, settings, chats, onClose }) {
  const [messages, setMessages] = useState(() => chats.get(page) || []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const abortRef = useRef(null);
  const endRef = useRef(null);
  const hasKey = !!settings.apiKey;

  // keep history when panel closes
  useEffect(() => {
    chats.set(page, messages);
  }, [messages, page, chats]);

  const send = async (history) => {
    setLoading(true);
    setError('');
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const contents = history.map((m) => m.content);
      const reply = await callGemini({ ...settings, system: stuckSystem(settings.language), contents, signal: ctrl.signal });
      setMessages([...history, { role: 'model', content: { role: 'model', parts: [{ text: reply }] }, text: reply }]);
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  // first explanation
  useEffect(() => {
    if (!hasKey || messages.length) return;
    let alive = true;
    (async () => {
      setLoading(true);
      let img = null;
      try {
        img = await pageToBase64(pdf, page);
      } catch {
        /* text only */
      }
      if (!alive) return;
      const first = { role: 'user', content: stuckFirstTurn({ imageBase64: img, text, page }), text: `Explain slide ${page}` };
      setMessages([first]);
      send([first]);
    })();
    return () => {
      alive = false;
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, hasKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const ask = (q) => {
    const question = q.trim();
    if (!question || loading) return;
    const msg = { role: 'user', content: { role: 'user', parts: [{ text: question }] }, text: question };
    const history = [...messages, msg];
    setMessages(history);
    setInput('');
    send(history);
  };

  const retry = () => {
    const lastUser = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUser < 0) return;
    const cut = messages.slice(0, messages.length - lastUser);
    setMessages(cut);
    send(cut);
  };

  return (
    <aside className="drawer glass-strong" role="dialog" aria-label={`Help for slide ${page}`}>
      <header className="drawer-head">
        <div className="drawer-title">
          <Mascot variant="head" />
          <div>
          <p className="eyebrow">✦ I'm stuck</p>
          <h2>Slide {page}, explained</h2>
          </div>
        </div>
        <button className="btn ghost" onClick={onClose} aria-label="Close help">
          Close
        </button>
      </header>

      <div className="drawer-body">
        {!hasKey ? (
          <div className="empty">
            <p>
              AI explanations need a Gemini API key. Get one free at <strong>aistudio.google.com/apikey</strong>, paste it in the <code>.env</code> file
              as <code>VITE_GEMINI_API_KEY=your_key</code>, then restart <code>npm run dev</code>.
            </p>
            <h3>Meanwhile, try this</h3>
            <ul>
              <li>Read only the heading. What question is this slide answering?</li>
              <li>Write each unknown term on paper and look it up.</li>
              <li>Cover the slide and explain it out loud in 3 sentences.</li>
              <li>Check the previous slide — the context is often there.</li>
            </ul>
          </div>
        ) : (
          <>
            {messages
              .filter((m, i) => !(i === 0 && m.role === 'user'))
              .map((m, i) =>
                m.role === 'model' ? (
                  <div key={i} className="msg ai">
                    <Markdown text={m.text} />
                  </div>
                ) : (
                  <div key={i} className="msg me">
                    {m.text}
                  </div>
                ),
              )}
            {loading && (
              <div className="msg ai loading" aria-live="polite">
                <span className="dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                Reading the slide…
              </div>
            )}
            {error && (
              <div className="error" role="alert">
                {error}{' '}
                <button className="link" onClick={retry}>
                  Try again
                </button>
              </div>
            )}
            <div ref={endRef} />
          </>
        )}
      </div>

      {hasKey && (
        <footer className="drawer-foot">
          <div className="quick">
            {QUICK.map((q) => (
              <button key={q} className="pill" onClick={() => ask(q)} disabled={loading}>
                {q}
              </button>
            ))}
          </div>
          <form
            className="ask"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <label htmlFor="ask-input" className="sr-only">
              Ask a follow-up question
            </label>
            <input id="ask-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask a follow-up about this slide…" />
            <button className="btn primary" disabled={loading || !input.trim()}>
              Ask
            </button>
          </form>
        </footer>
      )}
    </aside>
  );
}
