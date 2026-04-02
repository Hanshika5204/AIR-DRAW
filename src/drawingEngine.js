// Drawing engine: strokes, rendering, erase, move, undo/redo, symmetry, pressure

import { renderBrushStroke } from './brushes.js';
import { recognizeShape } from './shapeRecognition.js';
import { renderBackground } from './backgrounds.js';

const ERASE_RADIUS = 28;

// Jitter dead zone: ignore movements smaller than this (in pixels)
const JITTER_THRESHOLD = 2.5;
// Minimum distance to add a new point (prevents overdense strokes)
const MIN_POINT_DISTANCE = 3;
// Weighted moving average window size for drawing smoothing
const SMOOTH_WINDOW = 4;

let strokes = [];
let redoStack = [];
let currentStroke = null;
let grabTarget = null;
let grabOffset = { x: 0, y: 0 };
let particles = [];

// Settings
let symmetryMode = 'off'; // 'off', '2-axis', '4-axis', 'radial'
let shapeRecognitionEnabled = true;
let backgroundType = 'plain';
let lastPointTime = 0;

// Smoothing ring buffer for weighted moving average
let smoothBuffer = [];

// ===== Symmetry =====
export function setSymmetryMode(mode) {
  symmetryMode = mode;
}
export function getSymmetryMode() {
  return symmetryMode;
}

// ===== Shape Recognition =====
export function setShapeRecognition(enabled) {
  shapeRecognitionEnabled = enabled;
}

// ===== Background =====
export function setBackgroundType(type) {
  backgroundType = type;
}
export function getBackgroundType() {
  return backgroundType;
}

// ===== Strokes =====
export function startStroke(x, y, color, thickness, glow, brushType = 'normal') {
  redoStack = []; // clear redo on new action
  currentStroke = {
    points: [{ x, y, pressure: thickness }],
    color,
    thickness,
    glow,
    brushType,
    isShape: false,
    shapeRender: null,
  };
  smoothBuffer = [{ x, y }];
  lastPointTime = performance.now();
}

export function addPoint(x, y) {
  if (!currentStroke) return;
  const prev = currentStroke.points[currentStroke.points.length - 1];

  // Dead zone: ignore tiny jitter movements
  const rawDist = Math.sqrt((x - prev.x) ** 2 + (y - prev.y) ** 2);
  if (rawDist < JITTER_THRESHOLD) return;

  // Minimum distance: prevent overdense points
  if (rawDist < MIN_POINT_DISTANCE && currentStroke.points.length > 2) return;

  // Weighted moving average smoothing (recent points weighted more)
  smoothBuffer.push({ x, y });
  if (smoothBuffer.length > SMOOTH_WINDOW) {
    smoothBuffer.shift();
  }
  const smoothed = weightedAverage(smoothBuffer);

  // Speed-based pressure sensitivity (using smoothed distance)
  const now = performance.now();
  const dt = now - lastPointTime;
  const dist = Math.sqrt((smoothed.x - prev.x) ** 2 + (smoothed.y - prev.y) ** 2);
  const speed = dt > 0 ? dist / dt : 0;
  // Map speed to pressure: slow = 1.3x thick, fast = 0.4x thick
  const pressureFactor = Math.max(0.4, Math.min(1.3, 1.15 - speed * 0.6));
  const pressure = currentStroke.thickness * pressureFactor;
  lastPointTime = now;

  currentStroke.points.push({ x: smoothed.x, y: smoothed.y, pressure });
}

function weightedAverage(buffer) {
  // Linearly increasing weights: newest point has highest weight
  let totalW = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < buffer.length; i++) {
    const w = i + 1; // 1, 2, 3, 4...
    sx += buffer[i].x * w;
    sy += buffer[i].y * w;
    totalW += w;
  }
  return { x: sx / totalW, y: sy / totalW };
}

export function endStroke() {
  if (!currentStroke || currentStroke.points.length < 2) {
    currentStroke = null;
    return;
  }

  // Try shape recognition
  if (shapeRecognitionEnabled) {
    const shape = recognizeShape(currentStroke.points);
    if (shape) {
      currentStroke.isShape = true;
      currentStroke.shapeRender = shape.render;
      currentStroke.shapeType = shape.type;
    }
  }

  // Add symmetry copies
  const symmetryStrokes = generateSymmetryStrokes(currentStroke);
  strokes.push(currentStroke, ...symmetryStrokes);

  currentStroke = null;
}

function generateSymmetryStrokes(stroke) {
  if (symmetryMode === 'off') return [];

  const copies = [];
  const canvasW = window.innerWidth;
  const canvasH = window.innerHeight;
  const cx = canvasW / 2;
  const cy = canvasH / 2;

  if (symmetryMode === '2-axis' || symmetryMode === '4-axis' || symmetryMode === 'radial') {
    // Horizontal mirror
    copies.push(mirrorStroke(stroke, cx, cy, 'horizontal'));
  }

  if (symmetryMode === '4-axis' || symmetryMode === 'radial') {
    // Vertical mirror
    copies.push(mirrorStroke(stroke, cx, cy, 'vertical'));
    // Both axes
    copies.push(mirrorStroke(stroke, cx, cy, 'both'));
  }

  if (symmetryMode === 'radial') {
    // Add 45-degree rotations
    for (let angle = 45; angle < 360; angle += 90) {
      if (angle === 90 || angle === 180 || angle === 270) continue;
      copies.push(rotateStroke(stroke, cx, cy, (angle * Math.PI) / 180));
    }
  }

  return copies;
}

function mirrorStroke(stroke, cx, cy, axis) {
  const mirrored = {
    ...stroke,
    points: stroke.points.map((p) => {
      let x = p.x, y = p.y;
      if (axis === 'horizontal' || axis === 'both') x = 2 * cx - x;
      if (axis === 'vertical' || axis === 'both') y = 2 * cy - y;
      return { ...p, x, y };
    }),
  };
  return mirrored;
}

function rotateStroke(stroke, cx, cy, angle) {
  return {
    ...stroke,
    points: stroke.points.map((p) => {
      const dx = p.x - cx;
      const dy = p.y - cy;
      return {
        ...p,
        x: cx + dx * Math.cos(angle) - dy * Math.sin(angle),
        y: cy + dx * Math.sin(angle) + dy * Math.cos(angle),
      };
    }),
  };
}

export function eraseAt(x, y) {
  const before = strokes.length;
  strokes = strokes.filter((stroke) => {
    return !stroke.points.some((p) => {
      const dist = Math.sqrt((p.x - x) ** 2 + (p.y - y) ** 2);
      return dist < ERASE_RADIUS;
    });
  });
  if (strokes.length < before) redoStack = [];
}

export function tryGrab(x, y) {
  let minDist = Infinity;
  grabTarget = null;
  for (const stroke of strokes) {
    for (const p of stroke.points) {
      const dist = Math.sqrt((p.x - x) ** 2 + (p.y - y) ** 2);
      if (dist < 40 && dist < minDist) {
        minDist = dist;
        grabTarget = stroke;
        grabOffset.x = x - p.x;
        grabOffset.y = y - p.y;
      }
    }
  }
  return grabTarget !== null;
}

export function moveGrab(x, y) {
  if (!grabTarget) return;
  const dx = x - grabOffset.x - grabTarget.points[0].x;
  const dy = y - grabOffset.y - grabTarget.points[0].y;
  for (const p of grabTarget.points) {
    p.x += dx;
    p.y += dy;
  }
  grabOffset.x = x - grabTarget.points[0].x;
  grabOffset.y = y - grabTarget.points[0].y;
}

export function releaseGrab() {
  grabTarget = null;
}

export function undo() {
  if (strokes.length === 0) return;
  const removed = strokes.pop();
  redoStack.push(removed);
}

export function redo() {
  if (redoStack.length === 0) return;
  const restored = redoStack.pop();
  strokes.push(restored);
}

export function clearAll() {
  if (strokes.length > 0) {
    redoStack = []; // can't redo after clear
  }
  strokes = [];
  currentStroke = null;
  particles = [];
}

export function spawnParticles(x, y, color) {
  for (let i = 0; i < 3; i++) {
    particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 3,
      vy: (Math.random() - 0.5) * 3,
      life: 1,
      color,
      size: Math.random() * 3 + 1,
    });
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life -= 0.04;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

export function render(ctx, width, height, overrideStrokes, overrideCurrent) {
  ctx.clearRect(0, 0, width, height);

  // Background
  renderBackground(ctx, width, height, backgroundType);

  const strokesToRender = overrideStrokes || strokes;
  const currentToRender = overrideCurrent !== undefined ? overrideCurrent : currentStroke;

  // Render completed strokes
  for (const stroke of strokesToRender) {
    renderStroke(ctx, stroke);
  }

  // Render current stroke
  if (currentToRender && currentToRender.points.length > 1) {
    renderStroke(ctx, currentToRender);
  }

  // Render particles
  updateParticles();
  for (const p of particles) {
    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
}

function renderStroke(ctx, stroke) {
  // Shape rendering
  if (stroke.isShape && stroke.shapeRender) {
    stroke.shapeRender(ctx, stroke.color, stroke.thickness, stroke.glow);
    return;
  }

  // Custom brush rendering
  if (stroke.brushType && stroke.brushType !== 'normal') {
    const handled = renderBrushStroke(ctx, stroke, stroke.brushType);
    if (handled) return;
  }

  // Default rendering with pressure
  if (stroke.points.length < 2) return;
  const glowAmount = (stroke.glow / 100) * 30;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;

  // Glow layers
  if (glowAmount > 0) {
    ctx.shadowColor = stroke.color;
    ctx.shadowBlur = glowAmount;
    drawPressurePath(ctx, stroke.points, stroke.thickness);
    ctx.shadowBlur = glowAmount * 2;
    ctx.globalAlpha = 0.4;
    drawPressurePath(ctx, stroke.points, stroke.thickness);
    ctx.globalAlpha = 1;
  }

  ctx.shadowBlur = 0;
  drawPressurePath(ctx, stroke.points, stroke.thickness);
}

function drawPressurePath(ctx, points, baseThickness) {
  // Draw segments with varying width based on pressure
  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const thickness = p1.pressure || baseThickness;

    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);

    if (i < points.length - 1) {
      const p2 = points[i + 1];
      const xc = (p1.x + p2.x) / 2;
      const yc = (p1.y + p2.y) / 2;
      ctx.quadraticCurveTo(p1.x, p1.y, xc, yc);
    } else {
      ctx.lineTo(p1.x, p1.y);
    }
    ctx.stroke();
  }
}

export function getStrokes() {
  return strokes;
}

export function setStrokes(newStrokes) {
  strokes = newStrokes;
  redoStack = [];
  currentStroke = null;
}

export function hasRedo() {
  return redoStack.length > 0;
}

export function saveAsPNG(cameraCanvas, drawCanvas) {
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = drawCanvas.width;
  exportCanvas.height = drawCanvas.height;
  const ctx = exportCanvas.getContext('2d');
  ctx.fillStyle = '#0a0a0f';
  ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  ctx.drawImage(drawCanvas, 0, 0);

  const link = document.createElement('a');
  link.download = 'air-draw-' + Date.now() + '.png';
  link.href = exportCanvas.toDataURL('image/png');
  link.click();
}
