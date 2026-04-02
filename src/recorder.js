// Recording module: drawing replay + WebM video export

let strokeHistory = []; // { action, data, timestamp }
let replayActive = false;
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;
let recordStartTime = 0;

// ===== Stroke History (for replay) =====

export function recordAction(action, data) {
  strokeHistory.push({
    action,
    data: JSON.parse(JSON.stringify(data)),
    timestamp: performance.now(),
  });
}

export function clearHistory() {
  strokeHistory = [];
}

export function getHistory() {
  return strokeHistory;
}

export function hasHistory() {
  return strokeHistory.length > 0;
}

// ===== Replay =====

export async function replayDrawing(drawCtx, width, height, renderFn, onComplete) {
  if (strokeHistory.length === 0 || replayActive) return;
  replayActive = true;

  const history = [...strokeHistory];
  const startTime = history[0].timestamp;
  const speedMultiplier = 3; // 3x speed replay

  let i = 0;
  const replayStrokes = [];
  let currentStroke = null;

  function replayFrame(now) {
    if (!replayActive) {
      if (onComplete) onComplete();
      return;
    }

    const elapsed = (now - replayStartNow) * speedMultiplier;

    while (i < history.length && (history[i].timestamp - startTime) <= elapsed) {
      const entry = history[i];
      switch (entry.action) {
        case 'startStroke':
          currentStroke = {
            points: [{ x: entry.data.x, y: entry.data.y }],
            color: entry.data.color,
            thickness: entry.data.thickness,
            glow: entry.data.glow,
            brushType: entry.data.brushType || 'normal',
          };
          break;
        case 'addPoint':
          if (currentStroke) {
            currentStroke.points.push({
              x: entry.data.x,
              y: entry.data.y,
              pressure: entry.data.pressure,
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
      i++;
    }

    // Render current state
    renderFn(drawCtx, width, height, replayStrokes, currentStroke);

    if (i < history.length && replayActive) {
      requestAnimationFrame(replayFrame);
    } else {
      replayActive = false;
      if (onComplete) onComplete();
    }
  }

  const replayStartNow = performance.now();
  requestAnimationFrame(replayFrame);
}

export function stopReplay() {
  replayActive = false;
}

export function isReplaying() {
  return replayActive;
}

// ===== Video Recording (MediaRecorder) =====

export function startRecording(canvas) {
  if (isRecording) return;

  const stream = canvas.captureStream(30);
  recordedChunks = [];

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  mediaRecorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 5000000,
  });

  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) {
      recordedChunks.push(e.data);
    }
  };

  mediaRecorder.onstop = () => {
    const blob = new Blob(recordedChunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'air-draw-' + Date.now() + '.webm';
    a.click();
    URL.revokeObjectURL(url);
    recordedChunks = [];
  };

  mediaRecorder.start(100); // collect data every 100ms
  isRecording = true;
  recordStartTime = performance.now();
}

export function stopRecording() {
  if (!isRecording || !mediaRecorder) return;
  mediaRecorder.stop();
  isRecording = false;
}

export function getIsRecording() {
  return isRecording;
}

export function getRecordingDuration() {
  if (!isRecording) return 0;
  return Math.floor((performance.now() - recordStartTime) / 1000);
}
