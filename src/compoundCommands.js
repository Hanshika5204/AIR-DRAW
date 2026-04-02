// Voice + Gesture compound commands.
// Voice says "what", gesture says "where/confirm".

const TIMEOUT = 5000; // ms to wait for gesture after voice
let pendingCommand = null;
let pendingTime = 0;
let onExecute = null;

/**
 * Set callback for when a compound command executes.
 * callback({type, data})
 */
export function setCompoundHandler(callback) {
  onExecute = callback;
}

/**
 * Called by voice system when a compound command is spoken.
 */
export function setPendingCommand(cmd) {
  pendingCommand = cmd; // 'eyedrop' | 'deleteAt' | 'selectArea'
  pendingTime = performance.now();
}

export function getPendingCommand() {
  if (!pendingCommand) return null;
  // Timeout check
  if (performance.now() - pendingTime > TIMEOUT) {
    pendingCommand = null;
    return null;
  }
  return pendingCommand;
}

export function cancelPending() {
  pendingCommand = null;
}

/**
 * Called each frame with gesture data while a compound command is pending.
 * Returns true if the compound was consumed, false if not yet.
 */
export function processCompoundFrame(gesture, fingerX, fingerY, drawCtx, strokes) {
  if (!pendingCommand) return false;

  // Timeout
  if (performance.now() - pendingTime > TIMEOUT) {
    pendingCommand = null;
    if (onExecute) onExecute({ type: 'timeout' });
    return true;
  }

  switch (pendingCommand) {
    case 'eyedrop':
      // Wait for a point gesture (draw), then pick color at that position
      if (gesture === 'draw') {
        const color = pickColorAt(drawCtx, fingerX, fingerY);
        pendingCommand = null;
        if (onExecute) onExecute({ type: 'eyedrop', color });
        return true;
      }
      break;

    case 'deleteAt':
      // Wait for a point gesture, delete nearest stroke
      if (gesture === 'draw') {
        const deleted = deleteNearestStroke(fingerX, fingerY, strokes);
        pendingCommand = null;
        if (onExecute) onExecute({ type: 'deleteAt', deleted });
        return true;
      }
      break;

    case 'selectArea':
      // This is handled differently — collect points while drawing
      // then compute selection on endStroke. For now, simplified version:
      // just select the stroke nearest to where the user points
      if (gesture === 'draw') {
        const selected = findNearestStroke(fingerX, fingerY, strokes);
        pendingCommand = null;
        if (onExecute) onExecute({ type: 'selectArea', stroke: selected });
        return true;
      }
      break;
  }

  return false;
}

function pickColorAt(ctx, x, y) {
  try {
    const pixel = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
    const r = pixel[0], g = pixel[1], b = pixel[2];
    // Ignore near-black (background)
    if (r < 10 && g < 10 && b < 10) return null;
    return '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join('');
  } catch (e) {
    return null;
  }
}

function deleteNearestStroke(x, y, strokes) {
  let minDist = Infinity;
  let minIdx = -1;

  for (let s = 0; s < strokes.length; s++) {
    for (const p of strokes[s].points) {
      const dist = Math.sqrt((p.x - x) ** 2 + (p.y - y) ** 2);
      if (dist < minDist) {
        minDist = dist;
        minIdx = s;
      }
    }
  }

  if (minIdx >= 0 && minDist < 50) {
    const removed = strokes.splice(minIdx, 1);
    return removed[0];
  }
  return null;
}

function findNearestStroke(x, y, strokes) {
  let minDist = Infinity;
  let nearest = null;

  for (const s of strokes) {
    for (const p of s.points) {
      const dist = Math.sqrt((p.x - x) ** 2 + (p.y - y) ** 2);
      if (dist < minDist) {
        minDist = dist;
        nearest = s;
      }
    }
  }
  return minDist < 50 ? nearest : null;
}

/**
 * Render compound command indicator on UI canvas.
 */
export function renderCompoundIndicator(ctx, fingerX, fingerY) {
  if (!pendingCommand) return;

  const elapsed = performance.now() - pendingTime;
  const remaining = 1 - elapsed / TIMEOUT;

  // Pulsing ring around cursor
  const pulse = 0.5 + 0.5 * Math.sin(elapsed / 150);
  const radius = 25 + pulse * 5;

  ctx.save();
  ctx.strokeStyle = `rgba(255, 204, 0, ${0.4 + pulse * 0.3})`;
  ctx.lineWidth = 3;
  ctx.shadowColor = '#FFCC00';
  ctx.shadowBlur = 12;

  // Progress arc (shows time remaining)
  ctx.beginPath();
  ctx.arc(fingerX, fingerY, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remaining);
  ctx.stroke();

  // Label
  const labels = {
    eyedrop: 'PICK COLOR',
    deleteAt: 'DELETE',
    selectArea: 'SELECT',
  };
  ctx.fillStyle = '#FFCC00';
  ctx.font = '600 11px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(labels[pendingCommand] || '', fingerX, fingerY - radius - 10);

  ctx.restore();
}
