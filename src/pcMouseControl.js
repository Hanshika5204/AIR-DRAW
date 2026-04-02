// PC Mouse Control Mode: map hand gestures to system cursor via companion bridge.
// Index finger = cursor, Pinch = click, Two-finger scroll, Grab = drag.

import {
  sendMouseMove, sendClick, sendScroll, sendAction, isBridgeConnected,
} from './bridge.js';
import { OneEuroFilter } from './oneEuroFilter.js';

let active = false;

// Screen mapping — user's physical screen resolution
let screenW = 1920;
let screenH = 1080;

// Smoothing for cursor (aggressive — system cursor needs to be stable)
const cursorX = new OneEuroFilter(30, 0.8, 0.004);
const cursorY = new OneEuroFilter(30, 0.8, 0.004);

// State
let prevPinching = false;
let isDragging = false;
let scrollCooldown = 0;
let clickCooldown = 0;
let lastCursorX = 0;
let lastCursorY = 0;

// Deadzone for cursor (don't send micro-movements)
const CURSOR_DEADZONE = 3; // pixels on screen

export function isMouseControlActive() { return active; }

export function startMouseControl(sw = 1920, sh = 1080) {
  active = true;
  screenW = sw;
  screenH = sh;
  cursorX.reset();
  cursorY.reset();
  prevPinching = false;
  isDragging = false;
}

export function stopMouseControl() {
  active = false;
  if (isDragging) {
    sendAction({ action: 'mouseUp' });
    isDragging = false;
  }
}

/**
 * Process one frame of hand landmarks for mouse control.
 * @returns {object} { cursorX, cursorY, action } for UI rendering
 */
export function processMouseControlFrame(landmarks, gesture, canvasW, canvasH) {
  if (!active || !landmarks || !isBridgeConnected()) {
    return null;
  }

  const now = performance.now();

  // Get index finger tip position (mirrored), apply heavy smoothing
  const rawX = (1 - landmarks[8].x) * screenW;
  const rawY = landmarks[8].y * screenH;
  const sx = cursorX.filter(rawX, now);
  const sy = cursorY.filter(rawY, now);

  // Deadzone: only send if cursor moved enough
  const dx = Math.abs(sx - lastCursorX);
  const dy = Math.abs(sy - lastCursorY);
  const result = {
    screenX: sx,
    screenY: sy,
    normX: (1 - landmarks[8].x),
    normY: landmarks[8].y,
    action: 'move',
  };

  if (dx > CURSOR_DEADZONE || dy > CURSOR_DEADZONE) {
    sendMouseMove(Math.round(sx), Math.round(sy));
    lastCursorX = sx;
    lastCursorY = sy;
  }

  // Pinch detection for click/drag
  const thumb = landmarks[4];
  const index = landmarks[8];
  const pinchDist = Math.sqrt((thumb.x - index.x) ** 2 + (thumb.y - index.y) ** 2);
  const isPinching = pinchDist < 0.05;

  // Two-finger detection for scroll
  const middle = landmarks[12];
  const indexMiddleDist = Math.sqrt((index.x - middle.x) ** 2 + (index.y - middle.y) ** 2);
  const twoFingers = indexMiddleDist < 0.06 && isFingerExtended(landmarks, 8) && isFingerExtended(landmarks, 12);

  // Scroll
  if (twoFingers && now - scrollCooldown > 150) {
    // Use velocity of middle finger Y for scroll direction
    const scrollAmount = landmarks[12].y > 0.5 ? -3 : 3;
    sendScroll(scrollAmount);
    scrollCooldown = now;
    result.action = 'scroll';
    return result;
  }

  // Click/drag via pinch
  if (isPinching && !prevPinching && now - clickCooldown > 300) {
    // Pinch started
    sendClick('left');
    clickCooldown = now;
    result.action = 'click';
  }

  // Right click via open palm (all fingers extended)
  if (gesture === 'erase' && now - clickCooldown > 800) {
    sendClick('right');
    clickCooldown = now;
    result.action = 'rightClick';
  }

  prevPinching = isPinching;
  return result;
}

function isFingerExtended(landmarks, tipIdx) {
  const mcpIdx = tipIdx - 3; // MCP is 3 joints before tip
  return landmarks[tipIdx].y < landmarks[mcpIdx].y;
}

/**
 * Render mouse control overlay on UI canvas.
 */
export function renderMouseControl(ctx, w, h, result) {
  if (!active || !result) return;

  // Draw crosshair at mapped position
  const x = result.normX * w;
  const y = result.normY * h;

  ctx.save();

  // Outer reticle
  ctx.strokeStyle = result.action === 'click' ? '#00FF66' :
                    result.action === 'rightClick' ? '#FF4444' :
                    result.action === 'scroll' ? '#FFCC00' : '#00FFFF';
  ctx.lineWidth = 2;
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 8;

  // Crosshair lines
  const size = 15;
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x - 5, y);
  ctx.moveTo(x + 5, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y - 5);
  ctx.moveTo(x, y + 5);
  ctx.lineTo(x, y + size);
  ctx.stroke();

  // Center dot
  ctx.fillStyle = ctx.strokeStyle;
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fill();

  // Action label
  const labels = { move: '', click: 'CLICK', rightClick: 'RIGHT', scroll: 'SCROLL' };
  if (labels[result.action]) {
    ctx.font = '600 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labels[result.action], x, y - 22);
  }

  // Mode badge
  ctx.fillStyle = 'rgba(0, 255, 255, 0.8)';
  ctx.font = '600 12px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MOUSE CONTROL', w / 2, 18);

  ctx.restore();
}
