import React from 'react';
import { APP_NAME, CREATOR } from '../config.js';

/** The Readora mark: a glass droplet with a focus ring — a lamp flame seen from above. */
export function Mark({ size = 34 }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="mk-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--rose)" />
          <stop offset="1" stopColor="var(--saffron)" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="17" fill="none" stroke="url(#mk-g)" strokeWidth="3" strokeDasharray="80 27" strokeLinecap="round" transform="rotate(-60 20 20)" />
      <path d="M20 9c4.5 5.2 7 8.8 7 12.2A7 7 0 0 1 13 21.2C13 17.8 15.5 14.2 20 9z" fill="url(#mk-g)" />
      <ellipse cx="17.6" cy="18.5" rx="1.6" ry="2.6" fill="#fff" opacity=".75" />
    </svg>
  );
}

export function Wordmark({ small = false }) {
  return (
    <div className={`wordmark ${small ? 'small' : ''}`}>
      <Mark size={small ? 28 : 34} />
      <span className="wm-name">{APP_NAME}</span>
    </div>
  );
}

/** "crafted by Amrita" chip — appears in every header. */
export function Signature({ compact = false }) {
  return (
    <span className={`signature-chip ${compact ? 'compact' : ''}`} title={`Designed and built by ${CREATOR}`}>
      {!compact && <span className="sig-pre">crafted by</span>}
      <span className="sig-name">{CREATOR}</span>
    </span>
  );
}
