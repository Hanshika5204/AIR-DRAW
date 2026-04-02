// Mouse/Touch fallback input module
import {
  startStroke, addPoint, endStroke,
  eraseAt,
} from './drawingEngine.js';
import { recordAction } from './recorder.js';

let enabled = false;
let isDrawing = false;
let isErasing = false;
let uiCanvas = null;

// Shared settings — updated from main.js via setSettings()
let settings = {
  color: '#00FFFF',
  thickness: 6,
  glow: 60,
  brush: 'normal',
};

export function setSettings(s) {
  Object.assign(settings, s);
}

export function isMouseMode() {
  return enabled;
}

export function enableMouseInput(canvas) {
  uiCanvas = canvas;
  if (enabled) return;
  enabled = true;
  uiCanvas.style.pointerEvents = 'auto';
  uiCanvas.style.cursor = 'crosshair';
  addListeners();
}

export function disableMouseInput() {
  if (!enabled) return;
  enabled = false;
  if (isDrawing) {
    endStroke();
    recordAction('endStroke', {});
    isDrawing = false;
  }
  isErasing = false;
  if (uiCanvas) {
    uiCanvas.style.pointerEvents = 'none';
    uiCanvas.style.cursor = '';
  }
  removeListeners();
}

function getCanvasCoords(e) {
  const rect = uiCanvas.getBoundingClientRect();
  const scaleX = uiCanvas.width / rect.width;
  const scaleY = uiCanvas.height / rect.height;

  let clientX, clientY;
  if (e.touches && e.touches.length > 0) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else if (e.changedTouches && e.changedTouches.length > 0) {
    clientX = e.changedTouches[0].clientX;
    clientY = e.changedTouches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }

  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

// --- Event handlers ---

function onPointerDown(e) {
  if (!enabled) return;

  // Right-click or two-finger touch = erase
  if (e.button === 2 || (e.touches && e.touches.length >= 2)) {
    isErasing = true;
    const { x, y } = getCanvasCoords(e);
    eraseAt(x, y);
    e.preventDefault();
    return;
  }

  e.preventDefault();
  const { x, y } = getCanvasCoords(e);
  startStroke(x, y, settings.color, settings.thickness, settings.glow, settings.brush);
  recordAction('startStroke', {
    x, y,
    color: settings.color,
    thickness: settings.thickness,
    glow: settings.glow,
    brushType: settings.brush,
  });
  isDrawing = true;
  uiCanvas.style.cursor = 'crosshair';
}

function onPointerMove(e) {
  if (!enabled) return;

  if (isErasing) {
    e.preventDefault();
    const { x, y } = getCanvasCoords(e);
    eraseAt(x, y);
    return;
  }

  if (!isDrawing) return;
  e.preventDefault();
  const { x, y } = getCanvasCoords(e);
  addPoint(x, y);
  recordAction('addPoint', { x, y });
}

function onPointerUp(e) {
  if (!enabled) return;

  if (isErasing) {
    isErasing = false;
    return;
  }

  if (isDrawing) {
    endStroke();
    recordAction('endStroke', {});
    isDrawing = false;
  }
}

function onContextMenu(e) {
  if (enabled) {
    e.preventDefault();
  }
}

function addListeners() {
  // Mouse events
  uiCanvas.addEventListener('mousedown', onPointerDown);
  window.addEventListener('mousemove', onPointerMove);
  window.addEventListener('mouseup', onPointerUp);

  // Touch events
  uiCanvas.addEventListener('touchstart', onPointerDown, { passive: false });
  window.addEventListener('touchmove', onPointerMove, { passive: false });
  window.addEventListener('touchend', onPointerUp);

  // Prevent context menu on right-click
  uiCanvas.addEventListener('contextmenu', onContextMenu);
}

function removeListeners() {
  uiCanvas.removeEventListener('mousedown', onPointerDown);
  window.removeEventListener('mousemove', onPointerMove);
  window.removeEventListener('mouseup', onPointerUp);

  uiCanvas.removeEventListener('touchstart', onPointerDown);
  window.removeEventListener('touchmove', onPointerMove);
  window.removeEventListener('touchend', onPointerUp);

  uiCanvas.removeEventListener('contextmenu', onContextMenu);
}
