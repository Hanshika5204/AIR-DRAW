// GIF Export module: replays stroke history and encodes an animated GIF
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { getHistory, hasHistory } from './recorder.js';
import { renderBackground } from './backgrounds.js';
import { renderBrushStroke } from './brushes.js';
import { getBackgroundType } from './drawingEngine.js';

// Max dimensions to keep GIF file size reasonable
const MAX_GIF_WIDTH = 800;
const MAX_GIF_HEIGHT = 600;
const FRAME_INTERVAL_MS = 100; // capture a frame every 100ms of replay time
const REPLAY_SPEED = 3; // same as recorder.js replay speed

/**
 * Export the stroke history as an animated GIF.
 * @param {Function} showToast - toast notification callback
 */
export async function exportGIF(showToast) {
  if (!hasHistory()) {
    showToast('No strokes to export as GIF');
    return;
  }

  const history = getHistory();
  if (history.length === 0) {
    showToast('No strokes to export as GIF');
    return;
  }

  showToast('Generating GIF...', 10000);

  // Use a short delay so the toast renders before we block
  await new Promise((r) => setTimeout(r, 50));

  try {
    // Determine canvas size (scale down for reasonable file size)
    const fullW = window.innerWidth;
    const fullH = window.innerHeight;
    const scale = Math.min(1, MAX_GIF_WIDTH / fullW, MAX_GIF_HEIGHT / fullH);
    const width = Math.round(fullW * scale);
    const height = Math.round(fullH * scale);

    // Create offscreen canvas
    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const ctx = offscreen.getContext('2d');

    // Simulate replay to collect frames
    const startTime = history[0].timestamp;
    const endTime = history[history.length - 1].timestamp;
    const totalDuration = endTime - startTime;
    const replayDuration = totalDuration / REPLAY_SPEED;

    // Calculate frame timestamps (in original timeline)
    const frameTimestamps = [];
    for (let t = 0; t <= totalDuration; t += FRAME_INTERVAL_MS * REPLAY_SPEED) {
      frameTimestamps.push(startTime + t);
    }
    // Always include the final state
    if (frameTimestamps[frameTimestamps.length - 1] < endTime) {
      frameTimestamps.push(endTime);
    }

    // Cap frame count to prevent huge GIFs
    const MAX_FRAMES = 200;
    if (frameTimestamps.length > MAX_FRAMES) {
      const step = Math.ceil(frameTimestamps.length / MAX_FRAMES);
      const reduced = [];
      for (let i = 0; i < frameTimestamps.length; i += step) {
        reduced.push(frameTimestamps[i]);
      }
      // Ensure last frame is included
      if (reduced[reduced.length - 1] !== frameTimestamps[frameTimestamps.length - 1]) {
        reduced.push(frameTimestamps[frameTimestamps.length - 1]);
      }
      frameTimestamps.length = 0;
      frameTimestamps.push(...reduced);
    }

    // Add a few extra frames at the end to hold the final image
    const holdFrames = 10; // hold final frame for ~1 second
    for (let i = 0; i < holdFrames; i++) {
      frameTimestamps.push(endTime + 1);
    }

    // Initialize GIF encoder
    const gif = GIFEncoder();

    const bgType = getBackgroundType();

    // Process each frame
    let actionIdx = 0;
    const replayStrokes = [];
    let currentStroke = null;

    for (let f = 0; f < frameTimestamps.length; f++) {
      const frameTime = frameTimestamps[f];

      // Advance actions up to this timestamp
      while (actionIdx < history.length && history[actionIdx].timestamp <= frameTime) {
        const entry = history[actionIdx];
        switch (entry.action) {
          case 'startStroke':
            currentStroke = {
              points: [{ x: entry.data.x * scale, y: entry.data.y * scale }],
              color: entry.data.color,
              thickness: entry.data.thickness * scale,
              glow: entry.data.glow,
              brushType: entry.data.brushType || 'normal',
              isShape: false,
              shapeRender: null,
            };
            break;
          case 'addPoint':
            if (currentStroke) {
              currentStroke.points.push({
                x: entry.data.x * scale,
                y: entry.data.y * scale,
                pressure: entry.data.pressure ? entry.data.pressure * scale : currentStroke.thickness,
              });
            }
            break;
          case 'endStroke':
            if (currentStroke && currentStroke.points.length > 1) {
              replayStrokes.push(currentStroke);
            }
            currentStroke = null;
            break;
          case 'clear':
            replayStrokes.length = 0;
            currentStroke = null;
            break;
          case 'undo':
            replayStrokes.pop();
            break;
        }
        actionIdx++;
      }

      // Render frame
      ctx.clearRect(0, 0, width, height);

      // Dark background
      ctx.fillStyle = '#0a0a0f';
      ctx.fillRect(0, 0, width, height);

      // Background pattern
      renderBackground(ctx, width, height, bgType);

      // Draw completed strokes
      for (const stroke of replayStrokes) {
        renderStrokeToCtx(ctx, stroke);
      }

      // Draw in-progress stroke
      if (currentStroke && currentStroke.points.length > 1) {
        renderStrokeToCtx(ctx, currentStroke);
      }

      // Get image data and quantize for GIF
      const imageData = ctx.getImageData(0, 0, width, height);
      const { data } = imageData;

      // Convert RGBA to RGB for quantization
      const palette = quantize(data, 256);
      const index = applyPalette(data, palette);

      gif.writeFrame(index, width, height, {
        palette,
        delay: FRAME_INTERVAL_MS,
      });

      // Yield to main thread periodically for responsiveness
      if (f % 10 === 0) {
        showToast(`Generating GIF... ${Math.round((f / frameTimestamps.length) * 100)}%`, 10000);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    gif.finish();

    const buffer = gif.bytes();
    const blob = new Blob([buffer], { type: 'image/gif' });
    const url = URL.createObjectURL(blob);

    // Trigger download
    const a = document.createElement('a');
    a.href = url;
    a.download = 'air-draw-' + Date.now() + '.gif';
    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast('GIF saved!');
  } catch (err) {
    console.error('GIF export failed:', err);
    showToast('GIF export failed: ' + err.message);
  }
}

/**
 * Render a single stroke onto a canvas context.
 * Mirrors the rendering logic from drawingEngine.js.
 */
function renderStrokeToCtx(ctx, stroke) {
  // Custom brush rendering
  if (stroke.brushType && stroke.brushType !== 'normal') {
    try {
      const handled = renderBrushStroke(ctx, stroke, stroke.brushType);
      if (handled) return;
    } catch (e) {
      // Fall through to default rendering
    }
  }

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
