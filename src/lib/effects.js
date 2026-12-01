// Small reward effects: confetti burst on a canvas + a soft chime via Web Audio.

export function confetti({ big = false } = {}) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const colors = ['#ff4f8b', '#ffb547', '#2ec4b6', '#ffffff', '#ff8a5c', '#7b6cff'];
  const n = big ? 160 : 70;
  const parts = Array.from({ length: n }, () => ({
    x: canvas.width / 2 + (Math.random() - 0.5) * 120,
    y: canvas.height * 0.45,
    vx: (Math.random() - 0.5) * (big ? 16 : 11),
    vy: -Math.random() * (big ? 15 : 11) - 4,
    s: 4 + Math.random() * 5,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    c: colors[(Math.random() * colors.length) | 0],
  }));
  const start = performance.now();
  const dur = big ? 2200 : 1400;
  function frame(t) {
    const p = (t - start) / dur;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const q of parts) {
      q.vy += 0.35;
      q.x += q.vx;
      q.y += q.vy;
      q.r += q.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.translate(q.x, q.y);
      ctx.rotate(q.r);
      ctx.fillStyle = q.c;
      ctx.fillRect(-q.s / 2, -q.s / 4, q.s, q.s / 2);
      ctx.restore();
    }
    if (p < 1) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}

let audioCtx;
export function chime({ big = false, warn = false } = {}) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = warn ? [440, 349] : big ? [523, 659, 784, 1047] : [659, 880];
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t = audioCtx.currentTime + i * 0.11;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + 0.4);
    });
  } catch {
    /* audio not available */
  }
}
