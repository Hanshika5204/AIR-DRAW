import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision';
import { OneEuroFilter } from './oneEuroFilter.js';

let gestureRecognizer = null;
let lastVideoTime = -1;
let results = null;

// Per-landmark One Euro Filters (21 landmarks × 2 axes)
let landmarkFilters = null;

// Confidence threshold — ignore detections below this
const MIN_HAND_CONFIDENCE = 0.65;
const MIN_GESTURE_CONFIDENCE = 0.45;

function initLandmarkFilters() {
  // Create a filter pair for each of the 21 hand landmarks.
  // minCutoff=1.0 → strong smoothing when still
  // beta=0.005    → moderate lag reduction when moving fast
  // Fingertips (4,8,12,16,20) get slightly more responsive settings
  // since they are the action points.
  const filters = [];
  const tipIndices = new Set([4, 8, 12, 16, 20]);
  for (let i = 0; i < 21; i++) {
    if (tipIndices.has(i)) {
      // Fingertips: less smoothing, more responsive
      filters.push({
        x: new OneEuroFilter(30, 1.8, 0.04),
        y: new OneEuroFilter(30, 1.8, 0.04),
      });
    } else {
      // Other joints: more smoothing, less jitter
      filters.push({
        x: new OneEuroFilter(30, 0.8, 0.003),
        y: new OneEuroFilter(30, 0.8, 0.003),
      });
    }
  }
  return filters;
}

function resetLandmarkFilters() {
  if (!landmarkFilters) return;
  for (const f of landmarkFilters) {
    f.x.reset();
    f.y.reset();
  }
}

export async function initHandTracker() {
  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
  );

  gestureRecognizer = await GestureRecognizer.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: MIN_HAND_CONFIDENCE,
    minHandPresenceConfidence: MIN_HAND_CONFIDENCE,
    minTrackingConfidence: 0.6,
  });

  landmarkFilters = initLandmarkFilters();

  return gestureRecognizer;
}

export function detectGesture(video) {
  if (!gestureRecognizer || video.currentTime === lastVideoTime) {
    return results;
  }
  lastVideoTime = video.currentTime;
  results = gestureRecognizer.recognizeForVideo(video, performance.now());
  return results;
}

/**
 * Returns smoothed landmarks, or null if hand not detected / below confidence.
 */
export function getLandmarks(detectionResults) {
  if (
    !detectionResults ||
    !detectionResults.landmarks ||
    detectionResults.landmarks.length === 0
  ) {
    // No hand: reset filters so next detection starts fresh
    resetLandmarkFilters();
    return null;
  }

  // Check hand confidence from handedness score
  if (detectionResults.handedness && detectionResults.handedness.length > 0) {
    const confidence = detectionResults.handedness[0][0]?.score ?? 1;
    if (confidence < MIN_HAND_CONFIDENCE) {
      return null;
    }
  }

  const raw = detectionResults.landmarks[0];
  if (!landmarkFilters) return raw;

  // Apply One Euro Filter to each landmark
  const now = performance.now();
  const smoothed = raw.map((lm, i) => ({
    x: landmarkFilters[i].x.filter(lm.x, now),
    y: landmarkFilters[i].y.filter(lm.y, now),
    z: lm.z, // z is not used for drawing, keep raw
  }));

  return smoothed;
}

/**
 * Returns gesture name only if above confidence threshold.
 */
export function getGestureName(detectionResults) {
  if (
    !detectionResults ||
    !detectionResults.gestures ||
    detectionResults.gestures.length === 0 ||
    detectionResults.gestures[0].length === 0
  ) {
    return 'None';
  }

  const gesture = detectionResults.gestures[0][0];
  // Reject low-confidence gesture classifications
  if (gesture.score < MIN_GESTURE_CONFIDENCE) {
    return 'None';
  }
  return gesture.categoryName;
}
