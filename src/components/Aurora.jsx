import React from 'react';

/** Fixed, slowly drifting colour field behind every glass panel. Pure CSS (see .aurora in styles.css). */
export default function Aurora() {
  return (
    <div className="aurora" aria-hidden="true">
      <span className="blob b1" />
      <span className="blob b2" />
      <span className="blob b3" />
      <span className="blob b4" />
      <span className="grain" />
    </div>
  );
}
