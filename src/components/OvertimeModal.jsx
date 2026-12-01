import React, { useEffect, useRef } from 'react';
import { formatTime } from '../lib/scoring.js';

export default function OvertimeModal({ slide, target, revising, onContinue, onSkip, onDone, onAskAI }) {
  const first = useRef(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ot-title">
      <div className="modal glass-strong small">
        <p className="eyebrow warn-text">Time's up ⏰</p>
        <h2 id="ot-title">
          {formatTime(slide.timeSpent)} on slide {slide.page}
        </h2>
        <p>
          The target was {formatTime(target)} for this {slide.label.toLowerCase()} slide. What would you like to do?
        </p>
        <div className="choice-list">
          <button ref={first} className="choice" onClick={onDone}>
            <strong>I've understood it</strong>
            <span>{revising ? 'Finish revising this slide' : 'Mark done and go to the next slide'}</span>
          </button>
          <button className="choice" onClick={onContinue}>
            <strong>Continue +2 min</strong>
            <span>I'm almost there</span>
          </button>
          <button className="choice accent" onClick={onAskAI}>
            <strong>✦ Ask AI to explain</strong>
            <span>Get a simple explanation of this slide</span>
          </button>
          <button className="choice" onClick={onSkip}>
            <strong>Skip for now</strong>
            <span>It goes to your revision list</span>
          </button>
        </div>
      </div>
    </div>
  );
}
