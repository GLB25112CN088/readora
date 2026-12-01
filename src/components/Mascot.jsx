import React, { useEffect, useRef, useState } from 'react';

/**
 * Readora's mascot — an original study robot drawn in SVG (no image files).
 * Sits on a stack of books, reads a Readora book, wears a graduation cap.
 *  - eyes follow the mouse, blinks every few seconds
 *  - `excited` (e.g. while a PDF is dragged over the page) makes it bounce and smile wider
 *  - `variant="head"` draws only the face, for small spots like the I'm Stuck panel
 */
export default function Mascot({ excited = false, variant = 'full', className = '' }) {
  const svgRef = useRef(null);
  const [look, setLook] = useState({ x: 0, y: 0 });

  useEffect(() => {
    let frame = 0;
    const onMove = (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = svgRef.current?.getBoundingClientRect();
        if (!box) return;
        const cx = box.left + box.width * (variant === 'head' ? 0.5 : 0.52);
        const cy = box.top + box.height * (variant === 'head' ? 0.55 : 0.36);
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, d / 300);
        setLook({ x: (dx / d) * 6 * k, y: (dy / d) * 4 * k });
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, [variant]);

  const face = (
    <g className="m-face">
      {/* ear pods */}
      <circle cx="137" cy="146" r="13" fill="url(#m-pod)" />
      <circle cx="283" cy="146" r="13" fill="url(#m-pod)" />
      <circle cx="137" cy="146" r="5" fill="#7ff3ff" className="m-glow" />
      <circle cx="283" cy="146" r="5" fill="#7ff3ff" className="m-glow" />
      {/* head */}
      <rect x="142" y="92" width="136" height="108" rx="48" fill="url(#m-shell)" stroke="#ffffff" strokeWidth="2" />
      <rect x="158" y="112" width="104" height="70" rx="32" fill="url(#m-screen)" />
      <ellipse cx="186" cy="120" rx="22" ry="5" fill="#ffffff" opacity=".18" />
      {/* eyes (follow the cursor) */}
      <g transform={`translate(${look.x} ${look.y})`}>
        <g className="m-eyes">
          {excited ? (
            <>
              <path d="M180 148 l5 -12 l5 12 l-10 -7 h10 z" fill="#7ff3ff" />
              <path d="M228 148 l5 -12 l5 12 l-10 -7 h10 z" fill="#7ff3ff" />
            </>
          ) : (
            <>
              <rect x="178" y="133" width="15" height="19" rx="7.5" fill="#7ff3ff" />
              <rect x="227" y="133" width="15" height="19" rx="7.5" fill="#7ff3ff" />
              <circle cx="188" cy="138" r="3" fill="#ffffff" />
              <circle cx="237" cy="138" r="3" fill="#ffffff" />
            </>
          )}
        </g>
        <path d={excited ? 'M194 160 q16 16 32 0 z' : 'M197 162 q13 9 26 0'} stroke="#7ff3ff" strokeWidth="4" strokeLinecap="round" fill={excited ? '#7ff3ff' : 'none'} />
      </g>
      <ellipse cx="172" cy="166" rx="7" ry="4" fill="#ff7aa8" opacity=".55" />
      <ellipse cx="248" cy="166" rx="7" ry="4" fill="#ff7aa8" opacity=".55" />
    </g>
  );

  const cap = (
    <g className="m-cap">
      <path d="M170 92 q40 -14 80 0 v14 q-40 12 -80 0 z" fill="#2a2350" />
      <path d="M210 52 L292 78 L210 104 L128 78 Z" fill="url(#m-capTop)" />
      <path d="M210 52 L292 78 L210 66 L128 78 Z" fill="#ffffff" opacity=".12" />
      <circle cx="210" cy="78" r="4.5" fill="#ffc35c" />
      <g className="m-tassel">
        <path d="M210 78 Q262 82 268 96 L268 128" stroke="#ffc35c" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M262 126 h12 l-2 16 h-8 z" fill="#ffb02e" />
      </g>
    </g>
  );

  const defs = (
    <defs>
      <linearGradient id="m-shell" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="1" stopColor="#e6defb" />
      </linearGradient>
      <linearGradient id="m-screen" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#2b2a5c" />
        <stop offset="1" stopColor="#141533" />
      </linearGradient>
      <radialGradient id="m-pod">
        <stop offset="0" stopColor="#c9b8ff" />
        <stop offset="1" stopColor="#8f78f0" />
      </radialGradient>
      <linearGradient id="m-capTop" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#3b3270" />
        <stop offset="1" stopColor="#1e1842" />
      </linearGradient>
      <linearGradient id="m-book" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#7a5cf0" />
        <stop offset="1" stopColor="#5537c9" />
      </linearGradient>
      <linearGradient id="m-flame" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ff4f8b" />
        <stop offset="1" stopColor="#ffb547" />
      </linearGradient>
      <radialGradient id="m-halo">
        <stop offset="0" stopColor="var(--blob-4)" stopOpacity=".55" />
        <stop offset="1" stopColor="var(--blob-4)" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="m-bulb">
        <stop offset="0" stopColor="#fff6c9" />
        <stop offset="1" stopColor="#ffc93c" />
      </radialGradient>
    </defs>
  );

  if (variant === 'head') {
    return (
      <svg ref={svgRef} className={`mascot head ${className}`} viewBox="120 44 180 166" aria-hidden="true">
        {defs}
        {face}
        {cap}
      </svg>
    );
  }

  return (
    <svg ref={svgRef} className={`mascot ${excited ? 'excited' : ''} ${className}`} viewBox="0 0 420 400" role="img" aria-label="Readora's study robot reading a book">
      {defs}
      <circle cx="215" cy="210" r="175" fill="url(#m-halo)" />

      {/* floating notes card (top left) */}
      <g className="m-float f1">
        <rect x="34" y="70" width="70" height="56" rx="14" fill="#ffffff" opacity=".9" />
        <rect x="46" y="84" width="20" height="28" rx="3" fill="none" stroke="#8f78f0" strokeWidth="3" />
        <rect x="70" y="84" width="20" height="28" rx="3" fill="none" stroke="#8f78f0" strokeWidth="3" />
        <path d="M51 92 h10 M51 99 h10 M75 92 h10 M75 99 h10" stroke="#c9b8ff" strokeWidth="2.5" strokeLinecap="round" />
      </g>

      {/* light bulb (top right) */}
      <g className="m-bulb">
        <circle cx="366" cy="120" r="30" fill="#ffd95c" opacity=".25" className="m-glow" />
        <circle cx="366" cy="116" r="16" fill="url(#m-bulb)" />
        <rect x="359" y="130" width="14" height="10" rx="3" fill="#b9a8ff" />
        <path d="M366 82 v-10 M392 94 l8 -6 M340 94 l-8 -6 M400 118 h10 M332 118 h-10" stroke="#ffc93c" strokeWidth="3" strokeLinecap="round" />
      </g>

      {/* check badge card (right) */}
      <g className="m-float f2">
        <rect x="330" y="214" width="66" height="60" rx="16" fill="#ffffff" opacity=".9" />
        <circle cx="363" cy="244" r="17" fill="none" stroke="#8f78f0" strokeWidth="4" />
        <path d="M355 244 l6 6 l11 -12" stroke="#8f78f0" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* plant (left) */}
      <g className="m-plant">
        <path d="M78 300 q-30 -40 -6 -86 q14 30 6 86" fill="#5fbf7f" />
        <path d="M84 300 q-6 -60 30 -88 q4 44 -30 88" fill="#7fd69a" />
        <path d="M80 300 q-44 -18 -50 -56 q34 6 50 56" fill="#4caf6e" />
        <path d="M58 296 h48 l-6 46 q-18 8 -36 0 z" fill="#ffffff" />
        <path d="M58 296 h48 l-1 8 h-46 z" fill="#ffd1e0" />
      </g>

      {/* stack of books */}
      <g className="m-books">
        <rect x="120" y="342" width="196" height="34" rx="8" fill="#ff8a5c" />
        <rect x="128" y="348" width="180" height="6" rx="3" fill="#ffffff" opacity=".7" />
        <rect x="132" y="310" width="176" height="34" rx="8" fill="#ff5c8d" />
        <rect x="140" y="316" width="160" height="6" rx="3" fill="#ffffff" opacity=".7" />
        <rect x="124" y="280" width="186" height="32" rx="8" fill="#8f78f0" />
        <rect x="132" y="286" width="170" height="6" rx="3" fill="#ffffff" opacity=".7" />
      </g>

      {/* the robot */}
      <g className="m-bot">
        {/* body */}
        <rect x="166" y="198" width="88" height="84" rx="34" fill="url(#m-shell)" stroke="#ffffff" strokeWidth="2" />
        {/* open book held in front */}
        <g className="m-readbook">
          <path d="M150 236 q30 -10 60 4 v46 q-30 -12 -60 -4 z" fill="url(#m-book)" />
          <path d="M270 236 q-30 -10 -60 4 v46 q30 -12 60 -4 z" fill="url(#m-book)" />
          <path d="M210 240 v46" stroke="#3d24a8" strokeWidth="2" />
          <path d="M240 248 c4 6 7 10 7 14 a7 7 0 0 1 -14 0 c0 -4 3 -8 7 -14z" fill="url(#m-flame)" />
          <path d="M162 252 q18 -6 36 0 M162 262 q18 -6 36 0" stroke="#c9b8ff" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </g>
        {/* hands */}
        <circle cx="154" cy="262" r="11" fill="url(#m-shell)" stroke="#ffffff" strokeWidth="2" />
        <circle cx="266" cy="262" r="11" fill="url(#m-shell)" stroke="#ffffff" strokeWidth="2" />
        {face}
        {cap}
      </g>

      {/* sparkles */}
      <path className="m-spark s1" d="M120 160 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 z" fill="#ffffff" />
      <path className="m-spark s2" d="M316 176 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" fill="#ffd95c" />
      <path className="m-spark s3" d="M300 40 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" fill="#ff8fb4" />
      <path className="m-spark s4" d="M40 220 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" fill="#b9a8ff" />
    </svg>
  );
}
