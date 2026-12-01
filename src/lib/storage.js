// localStorage helpers. (Keys keep the old 'pdfocus.' prefix on purpose, so saved progress survives the rename.) Everything stays in the student's own browser.
// The PDF itself is NOT stored (too big) — only session progress, keyed by file fingerprint.

const SOUND_KEY = 'pdfocus.sound.v1';
const SESSION_PREFIX = 'pdfocus.session.v1.';
const HISTORY_KEY = 'pdfocus.history.v1';
const SPLASH_KEY = 'pdfocus.splash.v1';

function read(key, fallback, store = localStorage) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function write(key, value, store = localStorage) {
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const loadSound = () => read(SOUND_KEY, true);
export const saveSound = (v) => write(SOUND_KEY, v);

/** Intro splash shows once per browser tab session. */
export const splashSeen = () => {
  try {
    return sessionStorage.getItem(SPLASH_KEY) === '1';
  } catch {
    return false;
  }
};
export const markSplashSeen = () => {
  try {
    sessionStorage.setItem(SPLASH_KEY, '1');
  } catch {
    /* ignore */
  }
};

export const fileKey = (file, numPages) => `${file.name}|${file.size}|${numPages}`;

export const loadSession = (key) => read(SESSION_PREFIX + key, null);
export const saveSession = (key, session) => write(SESSION_PREFIX + key, session);
export const clearSession = (key) => {
  try {
    localStorage.removeItem(SESSION_PREFIX + key);
  } catch {
    /* ignore */
  }
};

export const loadHistory = () => read(HISTORY_KEY, []);
export function addHistory(entry) {
  const list = loadHistory().filter((h) => h.id !== entry.id);
  list.unshift(entry);
  write(HISTORY_KEY, list.slice(0, 20));
}
export const clearHistory = () => write(HISTORY_KEY, []);
