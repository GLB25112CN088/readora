import React from 'react';
import { formatTime } from '../lib/scoring.js';

/** Circular countdown. Shows remaining time, then overtime in warning colour. */
export default function TimerRing({ spent, target, running }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const over = spent > target;
  const ratio = target ? Math.min(1, spent / target) : 0;
  const state = over ? 'over' : ratio >= 0.8 ? 'warn' : 'ok';
  const remaining = target - spent;
  return (
    <div className={`timer ${state} ${running ? '' : 'stopped'}`} role="timer" aria-label={`${formatTime(Math.abs(remaining))} ${over ? 'over target' : 'left'}`}>
      <svg viewBox="0 0 180 180" aria-hidden="true">
        <defs>
          <linearGradient id="tr-ok" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--aqua)" />
            <stop offset="1" stopColor="var(--rose)" />
          </linearGradient>
          <linearGradient id="tr-warn" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--saffron)" />
            <stop offset="1" stopColor="var(--rose)" />
          </linearGradient>
        </defs>
        <circle className="track" cx="90" cy="90" r={r} />
        <circle
          className="progress"
          cx="90"
          cy="90"
          r={r}
          strokeDasharray={c}
          strokeDashoffset={over ? 0 : c * (1 - ratio)}
          transform="rotate(-90 90 90)"
        />
      </svg>
      <div className="timer-text">
        <span className="timer-digits mono">
          {over ? '+' : ''}
          {formatTime(Math.abs(remaining))}
        </span>
        <span className="timer-sub">{over ? 'over target' : running ? 'left' : 'paused'}</span>
        <span className="timer-target mono">target {formatTime(target)}</span>
      </div>
    </div>
  );
}
