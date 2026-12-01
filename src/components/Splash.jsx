import React, { useEffect, useState } from 'react';
import { Mark } from './Brand.jsx';
import { APP_NAME, APP_MEANING, CREATOR } from '../config.js';

/** 2.6-second intro: "Amrita presents" → Readora wordmark → handwritten signature. Click to skip. */
export default function Splash({ onDone }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t1 = setTimeout(() => setLeaving(true), reduce ? 900 : 2600);
    const t2 = setTimeout(onDone, reduce ? 1100 : 3100);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [onDone]);

  const skip = () => {
    setLeaving(true);
    setTimeout(onDone, 350);
  };

  return (
    <div className={`splash ${leaving ? 'leaving' : ''}`} onClick={skip} role="presentation">
      <div className="splash-card">
        <p className="splash-presents">{CREATOR} presents</p>
        <div className="splash-mark">
          <Mark size={72} />
        </div>
        <h1 className="splash-name">{APP_NAME}</h1>
        <p className="splash-meaning">{APP_MEANING}</p>
        <p className="splash-sign" aria-label={`by ${CREATOR}`}>
          <span>{CREATOR}</span>
        </p>
      </div>
      <button className="splash-skip" onClick={skip}>
        Skip
      </button>
    </div>
  );
}
