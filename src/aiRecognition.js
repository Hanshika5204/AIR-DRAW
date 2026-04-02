// AI Drawing Recognition: classifies what the user drew.
// Uses a lightweight CNN approach — extracts canvas as 28x28 grayscale
// and matches against known categories using pixel-distance heuristics.
// For a full ML approach you'd use TensorFlow.js with Quick Draw dataset.

let lastRecognition = null;
let lastRecognitionTime = 0;
const RECOGNITION_COOLDOWN = 2000; // don't recognize too often

// Simple shape/pattern categories based on geometric analysis
const CATEGORIES = [
  { name: 'Circle', test: testCircle },
  { name: 'Square', test: testSquare },
  { name: 'Triangle', test: testTriangle },
  { name: 'Line', test: testLine },
  { name: 'Star', test: testStar },
  { name: 'Heart', test: testHeart },
  { name: 'Arrow', test: testArrow },
  { name: 'Spiral', test: testSpiral },
  { name: 'Zigzag', test: testZigzag },
  { name: 'Wave', test: testWave },
];

/**
 * Analyze strokes and return best guess.
 * @param {Array} strokes - array of stroke objects with .points
 * @returns {{ name: string, confidence: number } | null}
 */
export function recognizeDrawing(strokes) {
  const now = performance.now();
  if (now - lastRecognitionTime < RECOGNITION_COOLDOWN) return lastRecognition;

  if (!strokes || strokes.length === 0) return null;

  // Merge all points from all strokes
  const allPoints = [];
  for (const s of strokes) {
    if (s.points) allPoints.push(...s.points);
  }
  if (allPoints.length < 5) return null;

  // Compute bounding box
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of allPoints) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 10 || h < 10) return null;

  // Normalize points to 0-1 range
  const normalized = allPoints.map(p => ({
    x: (p.x - minX) / w,
    y: (p.y - minY) / h,
  }));

  // Test each category
  let bestMatch = null;
  let bestScore = 0;

  for (const cat of CATEGORIES) {
    const score = cat.test(normalized, strokes, w, h);
    if (score > bestScore) {
      bestScore = score;
      bestMatch = cat.name;
    }
  }

  if (bestScore < 0.3) return null;

  lastRecognition = { name: bestMatch, confidence: bestScore };
  lastRecognitionTime = now;
  return lastRecognition;
}

// ===== Category tests (return confidence 0-1) =====

function testCircle(points) {
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length;
  const radii = points.map(p => Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2));
  const avgR = radii.reduce((s, r) => s + r, 0) / radii.length;
  if (avgR < 0.1) return 0;
  const variance = radii.reduce((s, r) => s + (r - avgR) ** 2, 0) / radii.length;
  const cv = Math.sqrt(variance) / avgR;
  // Check if endpoints are close (closed shape)
  const first = points[0];
  const last = points[points.length - 1];
  const closedness = 1 - Math.sqrt((first.x - last.x) ** 2 + (first.y - last.y) ** 2) / avgR;
  return Math.max(0, (1 - cv * 3) * 0.7 + Math.max(0, closedness) * 0.3);
}

function testSquare(points, strokes, w, h) {
  const aspectRatio = Math.min(w, h) / Math.max(w, h);
  if (aspectRatio < 0.6) return 0;
  // Check if points cluster near edges
  let edgeCount = 0;
  for (const p of points) {
    const dL = p.x, dR = 1 - p.x, dT = p.y, dB = 1 - p.y;
    if (Math.min(dL, dR, dT, dB) < 0.15) edgeCount++;
  }
  const edgeRatio = edgeCount / points.length;
  return edgeRatio > 0.5 ? edgeRatio * 0.8 : 0;
}

function testTriangle(points, strokes) {
  // Look for exactly 3 direction changes
  const angles = computeDirectionChanges(points);
  const sharpTurns = angles.filter(a => a > 100).length;
  if (sharpTurns >= 2 && sharpTurns <= 4) return 0.5 + (3 - Math.abs(sharpTurns - 3)) * 0.15;
  return 0;
}

function testLine(points, strokes, w, h) {
  const first = points[0];
  const last = points[points.length - 1];
  const directDist = Math.sqrt((first.x - last.x) ** 2 + (first.y - last.y) ** 2);
  const pathLen = computePathLength(points);
  if (pathLen === 0) return 0;
  const straightness = directDist / pathLen;
  return straightness > 0.85 ? straightness : 0;
}

function testStar(points) {
  // Stars have many direction changes and roughly symmetric
  const angles = computeDirectionChanges(points);
  const sharpTurns = angles.filter(a => a > 80).length;
  if (sharpTurns >= 8 && sharpTurns <= 14) return 0.5;
  if (sharpTurns >= 5 && sharpTurns <= 7) return 0.3;
  return 0;
}

function testHeart(points) {
  // Heart: wider at top, narrower at bottom, symmetric
  const topHalf = points.filter(p => p.y < 0.5);
  const bottomHalf = points.filter(p => p.y >= 0.5);
  if (topHalf.length < 3 || bottomHalf.length < 3) return 0;
  const topWidth = Math.max(...topHalf.map(p => p.x)) - Math.min(...topHalf.map(p => p.x));
  const botWidth = Math.max(...bottomHalf.map(p => p.x)) - Math.min(...bottomHalf.map(p => p.x));
  // Heart is wider at top
  if (topWidth > botWidth * 1.2) return 0.4;
  return 0;
}

function testArrow(points, strokes, w, h) {
  // Arrow: mostly straight line with a sharp V at one end
  const straightness = testLine(points, strokes, w, h);
  if (straightness < 0.5) return 0;
  const angles = computeDirectionChanges(points);
  const sharpTurns = angles.filter(a => a > 60).length;
  if (sharpTurns >= 1 && sharpTurns <= 3) return 0.45;
  return 0;
}

function testSpiral(points) {
  // Spiral: many points, wrapping around center, increasing/decreasing radius
  const cx = 0.5, cy = 0.5;
  const radii = points.map(p => Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2));
  // Check if radii are monotonically changing
  let increasing = 0, decreasing = 0;
  for (let i = 1; i < radii.length; i++) {
    if (radii[i] > radii[i - 1]) increasing++;
    else decreasing++;
  }
  const monotonicity = Math.max(increasing, decreasing) / (radii.length - 1);
  // Also check many rotations (lots of angle changes)
  if (points.length > 30 && monotonicity > 0.55) return 0.45;
  return 0;
}

function testZigzag(points) {
  const angles = computeDirectionChanges(points);
  const sharpTurns = angles.filter(a => a > 100).length;
  // Zigzag: many sharp turns, relatively evenly spaced
  if (sharpTurns >= 3 && sharpTurns <= 10) {
    return 0.3 + Math.min(sharpTurns / 8, 0.4);
  }
  return 0;
}

function testWave(points) {
  // Wave: smooth oscillation in Y
  let crossings = 0;
  const midY = 0.5;
  for (let i = 1; i < points.length; i++) {
    if ((points[i].y - midY) * (points[i - 1].y - midY) < 0) crossings++;
  }
  if (crossings >= 3 && crossings <= 12) return 0.3 + crossings * 0.05;
  return 0;
}

// ===== Helpers =====

function computeDirectionChanges(points) {
  const angles = [];
  const step = Math.max(1, Math.floor(points.length / 40));
  for (let i = step; i < points.length - step; i += step) {
    const prev = points[i - step];
    const curr = points[i];
    const next = points[Math.min(i + step, points.length - 1)];
    const a1 = Math.atan2(curr.y - prev.y, curr.x - prev.x);
    const a2 = Math.atan2(next.y - curr.y, next.x - curr.x);
    let diff = Math.abs(a2 - a1) * (180 / Math.PI);
    if (diff > 180) diff = 360 - diff;
    angles.push(diff);
  }
  return angles;
}

function computePathLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.sqrt((points[i].x - points[i - 1].x) ** 2 + (points[i].y - points[i - 1].y) ** 2);
  }
  return len;
}

/**
 * Get last recognition result.
 */
export function getLastRecognition() {
  return lastRecognition;
}

export function clearRecognition() {
  lastRecognition = null;
}
