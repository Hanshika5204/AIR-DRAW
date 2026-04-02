// Gesture classification with robust finger analysis and tuned hysteresis.
// Outputs: 'draw' | 'erase' | 'move' | 'idle' | 'colorPicker' | 'undo' | 'resize'
//
// KEY DESIGN DECISIONS:
// 1. Our own landmark checks take PRIORITY over MediaPipe's gesture name
//    because MediaPipe often misclassifies (e.g. returns Open_Palm when
//    only index is extended).
// 2. "draw" (index pointing) is checked FIRST because it's the primary action
//    and should be the easiest to trigger.
// 3. "erase" (open palm) requires ALL FIVE fingers clearly extended — stricter
//    than before to prevent false positives.
// 4. Hysteresis uses different thresholds per gesture — draw enters fast,
//    erase enters slow.

const ENTER_THRESHOLDS = {
  draw: 3,         // fast — primary action
  erase: 6,        // slow — prevent accidental erase
  move: 4,
  idle: 3,
  colorPicker: 5,
  undo: 5,
  resize: 6,
};
const EXIT_THRESHOLD = 4;

let stableGesture = 'idle';
let candidateGesture = 'idle';
let candidateCount = 0;
let exitCount = 0;

export function classifyGesture(gestureName, landmarks) {
  let raw = 'idle';

  if (!landmarks) {
    raw = 'idle';
  } else {
    const fingers = getFingerStates(landmarks);
    const thumbExtended = isThumbExtended(landmarks);

    // 1. INDEX POINTING (draw) — checked FIRST, most important
    //    Index extended, middle+ring+pinky curled
    if (fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
      raw = 'draw';
    }
    // 2. PINCH (move) — thumb and index tips very close
    else if (isPinching(landmarks)) {
      raw = 'move';
    }
    // 3. PEACE SIGN (colorPicker) — index+middle extended, ring+pinky curled
    else if (fingers.index && fingers.middle && !fingers.ring && !fingers.pinky) {
      raw = 'colorPicker';
    }
    // 4. RESIZE — thumb extended + index+middle extended, ring+pinky curled
    //    (three-finger salute — easier than the old gesture)
    else if (thumbExtended && fingers.index && fingers.middle && !fingers.ring && !fingers.pinky
             && !isPinching(landmarks)) {
      raw = 'resize';
    }
    // 5. THUMBS UP (undo) — only trust MediaPipe for this one
    else if (gestureName === 'Thumb_Up') {
      raw = 'undo';
    }
    // 6. OPEN PALM (erase) — ALL five fingers must be clearly extended
    //    This is the STRICTEST check to prevent false positives
    else if (fingers.index && fingers.middle && fingers.ring && fingers.pinky && thumbExtended) {
      raw = 'erase';
    }
    // 7. CLOSED FIST — all fingers curled
    else if (!fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
      raw = 'idle';
    }
    // 8. Fallback: trust MediaPipe if our checks don't match
    else if (gestureName === 'Pointing_Up') {
      raw = 'draw';
    }
    else if (gestureName === 'Closed_Fist') {
      raw = 'idle';
    }
    else {
      raw = 'idle';
    }
  }

  // ---- Hysteresis stability filter ----
  const enterThreshold = ENTER_THRESHOLDS[raw] || 4;

  if (raw === stableGesture) {
    // Still in current gesture — reset exit counter
    exitCount = 0;
    candidateGesture = raw;
    candidateCount = 0;
  } else if (raw === candidateGesture) {
    // Building evidence for new gesture
    candidateCount++;
    exitCount++;
    if (candidateCount >= enterThreshold && exitCount >= EXIT_THRESHOLD) {
      stableGesture = candidateGesture;
      exitCount = 0;
      candidateCount = 0;
    }
  } else {
    // Different candidate — restart
    candidateGesture = raw;
    candidateCount = 1;
    exitCount++;
    if (exitCount >= EXIT_THRESHOLD * 3 && stableGesture !== 'idle') {
      stableGesture = 'idle';
      exitCount = 0;
    }
  }

  return stableGesture;
}

// ===== Finger state detection =====
// Uses BOTH Y-position comparison AND distance-ratio for robustness.
// A finger is "extended" only if BOTH methods agree.

function fingerExtendedByDistance(landmarks, tipIdx, pipIdx, mcpIdx) {
  const tip = landmarks[tipIdx];
  const pip = landmarks[pipIdx];
  const mcp = landmarks[mcpIdx];
  const tipToMcp = Math.sqrt((tip.x - mcp.x) ** 2 + (tip.y - mcp.y) ** 2);
  const pipToMcp = Math.sqrt((pip.x - mcp.x) ** 2 + (pip.y - mcp.y) ** 2);
  return tipToMcp > pipToMcp * 0.9;
}

function fingerExtendedByY(landmarks, tipIdx, pipIdx) {
  // Tip is above PIP joint (lower Y value = higher on screen)
  return landmarks[tipIdx].y < landmarks[pipIdx].y - 0.01;
}

function isFingerExtended(landmarks, tipIdx, pipIdx, mcpIdx) {
  // Require BOTH checks to agree — reduces false positives
  return fingerExtendedByDistance(landmarks, tipIdx, pipIdx, mcpIdx) &&
         fingerExtendedByY(landmarks, tipIdx, pipIdx);
}

function getFingerStates(landmarks) {
  return {
    index:  isFingerExtended(landmarks, 8, 6, 5),
    middle: isFingerExtended(landmarks, 12, 10, 9),
    ring:   isFingerExtended(landmarks, 16, 14, 13),
    pinky:  isFingerExtended(landmarks, 20, 18, 17),
  };
}

function isThumbExtended(landmarks) {
  // Thumb: tip is far from palm center (landmark 9 = middle MCP)
  const thumbTip = landmarks[4];
  const thumbIp = landmarks[3];
  const wrist = landmarks[0];
  const tipDist = Math.sqrt((thumbTip.x - wrist.x) ** 2 + (thumbTip.y - wrist.y) ** 2);
  const ipDist = Math.sqrt((thumbIp.x - wrist.x) ** 2 + (thumbIp.y - wrist.y) ** 2);
  return tipDist > ipDist * 0.85;
}

function isPinching(landmarks) {
  const thumb = landmarks[4];
  const index = landmarks[8];
  const dist = Math.sqrt((thumb.x - index.x) ** 2 + (thumb.y - index.y) ** 2);
  // Stricter: also ensure other fingers are NOT all extended (else it's open palm)
  const fingers = {
    middle: fingerExtendedByY(landmarks, 12, 10),
    ring: fingerExtendedByY(landmarks, 16, 14),
  };
  return dist < 0.055 && !(fingers.middle && fingers.ring);
}

export function resetGesture() {
  stableGesture = 'idle';
  candidateGesture = 'idle';
  candidateCount = 0;
  exitCount = 0;
}

// ===== Hand Skeleton Visualization =====
const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],
  [0,5],[5,6],[6,7],[7,8],
  [0,9],[9,10],[10,11],[11,12],
  [0,13],[13,14],[14,15],[15,16],
  [0,17],[17,18],[18,19],[19,20],
  [5,9],[9,13],[13,17],
];

export function drawHandSkeleton(ctx, landmarks, canvasWidth, canvasHeight) {
  if (!landmarks) return;

  const pts = landmarks.map((l) => ({
    x: (1 - l.x) * canvasWidth,
    y: l.y * canvasHeight,
  }));

  ctx.strokeStyle = 'rgba(0, 255, 255, 0.4)';
  ctx.lineWidth = 2;
  ctx.shadowColor = '#00FFFF';
  ctx.shadowBlur = 6;

  for (const [i, j] of HAND_CONNECTIONS) {
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[j].x, pts[j].y);
    ctx.stroke();
  }

  for (let i = 0; i < pts.length; i++) {
    const isTip = [4, 8, 12, 16, 20].includes(i);
    const radius = isTip ? 5 : 3;
    const color = isTip ? '#FF00FF' : '#00FFFF';

    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(pts[i].x, pts[i].y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.shadowBlur = 0;
}
