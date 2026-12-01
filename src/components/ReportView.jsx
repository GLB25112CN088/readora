import React, { useMemo, useState } from 'react';
import { sessionStats, focusScore, understandingScore, revisionList, formatTime } from '../lib/scoring.js';
import { revisionPlan } from '../lib/ai.js';
import { Markdown } from '../lib/markdown.jsx';
import { Wordmark, Signature } from './Brand.jsx';
import { CREATOR } from '../config.js';

function TimeChart({ slides }) {
  const data = slides.filter((s) => s.timeSpent > 0);
  if (!data.length) return <p className="muted">No slides studied yet.</p>;
  const H = 180;
  const bw = 14;
  const gap = 6;
  const left = 40;
  const W = left + data.length * (bw + gap) + 10;
  const max = Math.max(...data.map((s) => Math.max(s.timeSpent, s.targetSec)));
  const niceMax = Math.ceil(max / 60) * 60 || 60;
  const y = (v) => H - (v / niceMax) * (H - 20);
  const ticks = [0, niceMax / 2, niceMax];
  return (
    <div className="chart-wrap">
      <svg width={W} height={H + 24} role="img" aria-label="Time spent per slide compared with target">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W} y1={y(t)} y2={y(t)} className="grid" />
            <text x={left - 6} y={y(t) + 4} className="axis" textAnchor="end">
              {Math.round(t / 60)}m
            </text>
          </g>
        ))}
        {data.map((s, i) => {
          const x = left + i * (bw + gap);
          const cls = s.beatTimer ? 'beat' : s.timeSpent > s.targetSec ? 'late' : s.status === 'skipped' ? 'skip' : 'done';
          return (
            <g key={s.page}>
              <title>{`Slide ${s.page}: ${formatTime(s.timeSpent)} (target ${formatTime(s.targetSec)})`}</title>
              <rect x={x} y={y(s.timeSpent)} width={bw} height={H - y(s.timeSpent)} rx="2" className={`bar-${cls}`} />
              <line x1={x - 2} x2={x + bw + 2} y1={y(s.targetSec)} y2={y(s.targetSec)} className="target-tick" />
              {(data.length <= 30 || i % 5 === 0) && (
                <text x={x + bw / 2} y={H + 16} className="axis" textAnchor="middle">
                  {s.page}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="legend">
        <span className="key beat" /> on time <span className="key late" /> over target <span className="key done" /> done <span className="key tick" /> target
      </p>
    </div>
  );
}

function scoreWord(v) {
  if (v == null) return '';
  if (v >= 85) return 'Excellent';
  if (v >= 70) return 'Good';
  if (v >= 50) return 'Okay';
  return 'Needs work';
}

export default function ReportView({ session, pages, settings, onBack, onNew }) {
  const stats = useMemo(() => sessionStats(session), [session]);
  const focus = useMemo(() => focusScore(session), [session]);
  const und = useMemo(() => understandingScore(session), [session]);
  const revise = useMemo(() => revisionList(session), [session]);
  const [plan, setPlan] = useState('');
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState('');

  const makePlan = async () => {
    setPlanLoading(true);
    setPlanError('');
    try {
      setPlan(
        await revisionPlan(
          settings,
          revise,
          pages.map((p) => p.text),
          stats,
        ),
      );
    } catch (e) {
      setPlanError(e.message);
    } finally {
      setPlanLoading(false);
    }
  };

  const downloadMd = () => {
    const lines = [
      `# Readora report — ${session.fileName}`,
      `Date: ${new Date(session.endedAt || Date.now()).toLocaleString()}`,
      '',
      `- Slides completed: ${stats.completed}/${stats.total} (skipped ${stats.skipped})`,
      `- Total study time: ${formatTime(stats.totalTime)}`,
      `- Average time per slide: ${formatTime(stats.avgTime)}`,
      stats.slowest ? `- Slowest slide: #${stats.slowest.page} (${formatTime(stats.slowest.time)}, target ${formatTime(stats.slowest.target)})` : '',
      `- Focus score: ${focus.score}/100`,
      `- Understanding score: ${und.score ?? 'n/a'}${und.score != null ? '/100' : ''} (${und.source})`,
      `- Best streak: ${stats.bestStreak}`,
      '',
      '## Revise these slides',
      ...(revise.length ? revise.map((r) => `- Slide ${r.page}${r.topic ? ` — ${r.topic}` : ''}: ${r.reasons.join(', ')}`) : ['- Nothing flagged.']),
      plan ? `\n## AI revision plan\n\n${plan}` : '',
    ];
    const blob = new Blob([lines.filter((l) => l !== '').join('\n')], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Readora report - ${session.fileName.replace(/\.pdf$/i, '')}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <main className="report home">
      <header className="home-top">
        <Wordmark />
        <div className="row">
          <Signature compact />
          <button className="btn" onClick={() => onBack()}>
            Back to slides
          </button>
          <button className="btn ghost" onClick={onNew}>
            New PDF
          </button>
        </div>
      </header>

      <section className="report-head">
        <p className="eyebrow">Session report</p>
        <h1>{session.fileName}</h1>
        <p className="muted">
          {formatTime(stats.totalTime)} of study · {stats.completed} of {stats.total} slides done
        </p>
      </section>

      <section className="scores">
        <div className="glass score-card">
          <p className="label">Focus score</p>
          <p className="big-num mono">{focus.score}</p>
          <p className="muted">{scoreWord(focus.score)}</p>
          <ul className="breakdown">
            {focus.breakdown.map((b) => (
              <li key={b.label}>
                <span>
                  {b.label}: {b.value}
                </span>
                <span className="mono">{b.penalty ? `−${b.penalty}` : '0'}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="glass score-card">
          <p className="label">Understanding score</p>
          <p className="big-num mono">{und.score ?? '—'}</p>
          <p className="muted">{und.score != null ? scoreWord(und.score) : ''}</p>
          <p className="small">{und.source}</p>
          {und.stuckPenalty > 0 && <p className="small muted">−{und.stuckPenalty} for "I'm Stuck" uses</p>}
        </div>
        <dl className="glass facts">
          <div>
            <dt>Slides completed</dt>
            <dd className="mono">
              {stats.completed}/{stats.total}
            </dd>
          </div>
          <div>
            <dt>Average per slide</dt>
            <dd className="mono">{formatTime(stats.avgTime)}</dd>
          </div>
          <div>
            <dt>Slowest slide</dt>
            <dd className="mono">{stats.slowest ? `#${stats.slowest.page} · ${formatTime(stats.slowest.time)}` : '—'}</dd>
          </div>
          <div>
            <dt>On-time slides</dt>
            <dd className="mono">{stats.beatTimer}</dd>
          </div>
          <div>
            <dt>Best streak</dt>
            <dd className="mono">{stats.bestStreak}</dd>
          </div>
          <div>
            <dt>Skipped</dt>
            <dd className="mono">{stats.skipped}</dd>
          </div>
        </dl>
      </section>

      <section className="glass panel">
        <h2>Time per slide</h2>
        <TimeChart slides={session.slides} />
      </section>

      <section className="glass panel">
        <div className="row between">
          <h2>Revise these slides</h2>
          <span className="muted">{revise.length} flagged</span>
        </div>
        {revise.length ? (
          <ol className="revise-list">
            {revise.map((r) => (
              <li key={r.page}>
                <div className="rev-main">
                  <span className="mono rev-page">#{r.page}</span>
                  <div>
                    <p className="rev-topic">{r.topic || `Slide ${r.page}`}</p>
                    <p className="rev-why">{r.reasons.join(' · ')}</p>
                  </div>
                </div>
                <button className="btn small-btn" onClick={() => onBack(r.page)}>
                  Revise
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">Nothing flagged. Every slide you finished was on time and understood.</p>
        )}
      </section>

      <section className="glass panel">
        <div className="row between">
          <h2>AI revision plan</h2>
          {settings.apiKey ? (
            <button className="btn primary" onClick={makePlan} disabled={planLoading || !revise.length}>
              {planLoading ? 'Writing plan…' : plan ? 'Make again' : 'Make my revision plan'}
            </button>
          ) : (
            <span className="ai-chip off" title="Paste VITE_GEMINI_API_KEY in .env">
              <i /> AI off
            </span>
          )}
        </div>
        {planError && <p className="error">{planError}</p>}
        {plan ? <Markdown text={plan} /> : <p className="muted">Gemini groups your flagged slides into topics and tells you how to revise each one.</p>}
      </section>

      <div className="row between">
        <p className="report-sign">
          Keep going. Every slide counts. <span className="foot-name">{CREATOR}</span>
        </p>
        <button className="btn" onClick={downloadMd}>
          Download report (.md)
        </button>
      </div>
    </main>
  );
}
