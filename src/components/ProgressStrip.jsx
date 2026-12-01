import React from 'react';
import { formatTime } from '../lib/scoring.js';

/** One segment per slide, coloured by status. Click to jump. Works for 300+ slides. */
export default function ProgressStrip({ slides, current, onJump }) {
  const done = slides.filter((s) => s.status === 'done').length;
  const pct = slides.length ? Math.round((done / slides.length) * 100) : 0;
  return (
    <nav className="strip" aria-label="Slides">
      <span className="strip-pct mono" title={`${done} of ${slides.length} slides done`}>
        {pct}%
      </span>
      {slides.map((s) => {
        const cls = s.status === 'done' ? (s.beatTimer ? 'beat' : s.overtime ? 'late' : 'done') : s.status;
        return (
          <button
            key={s.page}
            className={`seg ${cls} ${s.page === current ? 'cur' : ''}`}
            onClick={() => onJump(s.page)}
            title={`Slide ${s.page} · ${s.label}${s.timeSpent ? ` · ${formatTime(s.timeSpent)}` : ''}${s.status === 'skipped' ? ' · skipped' : ''}`}
            aria-label={`Go to slide ${s.page}`}
            aria-current={s.page === current ? 'step' : undefined}
          />
        );
      })}
    </nav>
  );
}
