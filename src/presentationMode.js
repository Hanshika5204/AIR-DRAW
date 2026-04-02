// Presentation Mode: slide control, laser pointer, annotations, swipe detection.

import { sendKey, isBridgeConnected } from './bridge.js';

let active = false;
let laserPos = null;
let annotations = []; // {points, color, createdAt}

// Swipe detection state
const SWIPE_HISTORY = 15;
const SWIPE_THRESHOLD = 0.15; // normalized X distance
const SWIPE_COOLDOWN = 600; // ms
let posHistory = [];
let lastSwipeTime = 0;

export function isPresenting() { return active; }

export function startPresentation() {
  active = true;
  annotations = [];
  posHistory = [];
  laserPos = null;
}

export function stopPresentation() {
  active = false;
  annotations = [];
  posHistory = [];
  laserPos = null;
}

/**
 * Called every frame with current gesture + finger position.
 * Returns actions performed for UI feedback.
 */
export function processPresentationFrame(gesture, fingerX, fingerY, canvasW, canvasH, landmarks) {
  if (!active) return null;

  const normX = fingerX / canvasW;
  const normY = fingerY / canvasH;
  const now = performance.now();
  const result = { laser: null, swipe: null, annotation: null };

  // Track position history for swipe detection
  posHistory.push({ x: normX, y: normY, t: now });
  if (posHistory.length > SWIPE_HISTORY) posHistory.shift();

  // Fade old annotations
  annotations = annotations.filter(a => now - a.createdAt < 3000);
  // Update opacity for fading
  for (const a of annotations) {
    a.opacity = Math.max(0, 1 - (now - a.createdAt) / 3000);
  }

  switch (gesture) {
    case 'draw':
      // Index finger = laser pointer
      laserPos = { x: fingerX, y: fingerY };
      result.laser = laserPos;

      // Also add to current annotation trail
      if (annotations.length === 0 || now - annotations[annotations.length - 1].createdAt > 100) {
        // Start new annotation segment
        annotations.push({
          points: [{ x: fingerX, y: fingerY }],
          color: '#FF4444',
          createdAt: now,
          opacity: 1,
        });
      } else {
        // Append to latest annotation
        const latest = annotations[annotations.length - 1];
        latest.points.push({ x: fingerX, y: fingerY });
        latest.createdAt = now; // keep it alive while drawing
      }
      result.annotation = true;
      break;

    case 'erase':
      // Open palm = swipe detection for navigation
      laserPos = null;
      const swipe = detectSwipe(now);
      if (swipe) {
        result.swipe = swipe;
        if (isBridgeConnected()) {
          sendKey(swipe === 'right' ? 'right' : 'left');
        }
      }
      break;

    case 'idle':
      // Fist = blank screen
      laserPos = null;
      break;

    case 'undo':
      // Thumbs up = end presentation
      laserPos = null;
      if (isBridgeConnected()) {
        sendKey('escape');
      }
      stopPresentation();
      result.swipe = 'end';
      break;

    default:
      laserPos = null;
      break;
  }

  return result;
}

function detectSwipe(now) {
  if (now - lastSwipeTime < SWIPE_COOLDOWN) return null;
  if (posHistory.length < SWIPE_HISTORY * 0.6) return null;

  const first = posHistory[0];
  const last = posHistory[posHistory.length - 1];
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const dt = last.t - first.t;

  // Must be fast enough (under 500ms) and horizontal enough
  if (dt > 500) return null;
  if (Math.abs(dx) < SWIPE_THRESHOLD) return null;
  if (Math.abs(dy) > Math.abs(dx) * 0.7) return null; // too vertical

  lastSwipeTime = now;
  posHistory = [];
  return dx > 0 ? 'right' : 'left';
}

/**
 * Render presentation overlay on UI canvas.
 */
export function renderPresentation(ctx, w, h) {
  if (!active) return;

  // Render annotations (fading strokes)
  for (const ann of annotations) {
    if (ann.points.length < 2) continue;
    ctx.globalAlpha = ann.opacity;
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = 3;
    ctx.shadowColor = ann.color;
    ctx.shadowBlur = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ann.points[0].x, ann.points[0].y);
    for (let i = 1; i < ann.points.length; i++) {
      ctx.lineTo(ann.points[i].x, ann.points[i].y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;

  // Render laser pointer
  if (laserPos) {
    // Outer glow
    ctx.fillStyle = 'rgba(255, 0, 0, 0.15)';
    ctx.beginPath();
    ctx.arc(laserPos.x, laserPos.y, 20, 0, Math.PI * 2);
    ctx.fill();

    // Inner bright dot
    ctx.fillStyle = '#FF0000';
    ctx.shadowColor = '#FF0000';
    ctx.shadowBlur = 15;
    ctx.beginPath();
    ctx.arc(laserPos.x, laserPos.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Presentation mode badge
  ctx.fillStyle = 'rgba(255, 68, 68, 0.8)';
  ctx.font = '600 12px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PRESENTING', w / 2, 18);
  ctx.textAlign = 'left';
}

export function getAnnotations() { return annotations; }
