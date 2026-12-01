// PDF loading, rendering and per-page analysis using Mozilla pdf.js.
//
// Speed design (upload → first slide in a few seconds, even for 300 pages):
//   1. extractText()     — text of every page, 16 pages in parallel (fast).  Blocks the upload screen.
//   2. analyseVisuals()  — images / drawn diagrams per page (slow).  Runs in the BACKGROUND while
//                          the student is already studying, and refines timers of upcoming slides.
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { pool } from './pool.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export async function loadPdf(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  return pdfjsLib.getDocument({ data }).promise;
}

/** @returns {Promise<Array<{page:number, text:string, imageCount:number, pathOps:number}>>} */
export async function extractText(pdf, onProgress) {
  const n = pdf.numPages;
  const out = new Array(n);
  let done = 0;
  await pool(n, 16, async (i) => {
    let text = '';
    try {
      const page = await pdf.getPage(i + 1);
      const tc = await page.getTextContent();
      text = tc.items
        .map((it) => (it.str || '') + (it.hasEOL ? '\n' : ' '))
        .join('')
        .replace(/[ \t]+/g, ' ')
        .trim();
    } catch {
      /* scanned page: no text layer */
    }
    out[i] = { page: i + 1, text, imageCount: 0, pathOps: 0 };
    done++;
    onProgress?.(done, n);
  });
  return out;
}

const IMAGE_OPS = new Set(
  [pdfjsLib.OPS.paintImageXObject, pdfjsLib.OPS.paintInlineImageXObject, pdfjsLib.OPS.paintImageMaskXObject, pdfjsLib.OPS.paintImageXObjectRepeat].filter(
    (x) => x != null,
  ),
);

/** Background: count images + vector drawing ops per page. Calls onResult(page, {imageCount, pathOps}). */
export async function analyseVisuals(pdf, numPages, onResult, isCancelled) {
  await pool(numPages, 3, async (i) => {
    if (isCancelled()) return;
    try {
      const page = await pdf.getPage(i + 1);
      const ops = await page.getOperatorList();
      let imageCount = 0;
      let pathOps = 0;
      for (const fn of ops.fnArray) {
        if (IMAGE_OPS.has(fn)) imageCount++;
        else if (fn === pdfjsLib.OPS.constructPath) pathOps++;
      }
      page.cleanup();
      if (!isCancelled()) onResult(i + 1, { imageCount, pathOps });
    } catch {
      /* document closed or page broken — ignore */
    }
  });
}

/**
 * Render a page into a canvas.
 *   view.fit  'auto' (portrait → width, landscape → page) | 'width' | 'page'
 *   view.zoom  multiplier on top of the fit (1 = 100%)
 * Text is drawn at ≥ 2× the on-screen size so it stays sharp at any zoom.
 * `isStale()` is checked after the async page load so an outdated render never touches the canvas.
 * Returns { task, fit } (fit = what 'auto' resolved to), or null if the render became stale.
 */
export async function renderPage(pdf, pageNum, canvas, boxWidth, boxHeight, isStale = () => false, view = { fit: 'auto', zoom: 1 }) {
  const page = await pdf.getPage(pageNum);
  if (isStale()) return null;
  const base = page.getViewport({ scale: 1 });
  const portrait = base.height > base.width * 1.05;
  const fit = view.fit === 'auto' ? (portrait ? 'width' : 'page') : view.fit;
  const widthScale = Math.min(boxWidth, 1100) / base.width; // cap so huge monitors don't get absurd lines
  const scale = (fit === 'width' ? widthScale : Math.min(boxWidth / base.width, boxHeight / base.height)) * (view.zoom || 1);
  const dpr = window.devicePixelRatio || 1;
  let quality = Math.min(3, Math.max(2, dpr));
  // keep the canvas under ~5000 px on its longest side (memory)
  quality = Math.min(quality, 5000 / (Math.max(base.width, base.height) * scale));
  const viewport = page.getViewport({ scale: scale * quality });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.width = `${Math.floor(base.width * scale)}px`;
  canvas.style.height = `${Math.floor(base.height * scale)}px`;
  return { task: page.render({ canvasContext: canvas.getContext('2d'), viewport }), fit };
}

/** Page image as base64 JPEG (no data: prefix) for sending to Gemini. Kept small to save tokens. */
export async function pageToBase64(pdf, pageNum, maxWidth = 1000) {
  const page = await pdf.getPage(pageNum);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(2, maxWidth / base.width) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
}
