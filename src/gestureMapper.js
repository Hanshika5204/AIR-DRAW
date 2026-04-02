// Custom Gesture Mapper: record, store, match hand poses to actions.
// Uses normalized landmark positions for position/scale invariance.

import { sendHotkey, sendKey, isBridgeConnected } from './bridge.js';

const STORAGE_KEY = 'airDraw_customGestures';
const MATCH_THRESHOLD = 0.35; // Euclidean distance threshold for a match
const RECORD_FRAMES = 15;

let customGestures = []; // [{id, name, samples, action, actionData}]
let recording = false;
let recordBuffer = [];
let recordCallback = null;

// ===== Normalization =====

function normalizeLandmarks(landmarks) {
  // Subtract wrist position (landmark 0) and scale by palm size
  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  const palmSize = Math.sqrt(
    (middleMcp.x - wrist.x) ** 2 +
    (middleMcp.y - wrist.y) ** 2
  );
  if (palmSize < 0.001) return null;

  const normalized = [];
  for (let i = 0; i < 21; i++) {
    normalized.push({
      x: (landmarks[i].x - wrist.x) / palmSize,
      y: (landmarks[i].y - wrist.y) / palmSize,
    });
  }
  return normalized;
}

function landmarksToVector(normalized) {
  const vec = [];
  for (const lm of normalized) {
    vec.push(lm.x, lm.y);
  }
  return vec; // 42-element array
}

function euclideanDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += (a[i] - b[i]) ** 2;
  }
  return Math.sqrt(sum);
}

// ===== Gesture centroid (average of samples) =====

function computeCentroid(samples) {
  if (samples.length === 0) return null;
  const dim = samples[0].length;
  const centroid = new Array(dim).fill(0);
  for (const s of samples) {
    for (let i = 0; i < dim; i++) centroid[i] += s[i];
  }
  for (let i = 0; i < dim; i++) centroid[i] /= samples.length;
  return centroid;
}

// ===== Recording =====

export function startRecording(callback) {
  recording = true;
  recordBuffer = [];
  recordCallback = callback;
}

export function isRecordingGesture() { return recording; }

export function feedRecordFrame(landmarks) {
  if (!recording) return;

  const norm = normalizeLandmarks(landmarks);
  if (!norm) return;
  const vec = landmarksToVector(norm);
  recordBuffer.push(vec);

  if (recordCallback) {
    recordCallback({ progress: recordBuffer.length / RECORD_FRAMES });
  }

  if (recordBuffer.length >= RECORD_FRAMES) {
    recording = false;
    const samples = [...recordBuffer];
    const centroid = computeCentroid(samples);
    recordBuffer = [];
    if (recordCallback) {
      recordCallback({ done: true, samples, centroid });
    }
    recordCallback = null;
  }
}

// ===== Gesture CRUD =====

export function addGesture(name, samples, centroid, action, actionData) {
  const gesture = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name,
    samples,
    centroid,
    action,   // 'key' | 'hotkey' | 'browserAction'
    actionData, // e.g. {key:'right'} or {keys:['ctrl','s']} or {cmd:'undo'}
  };
  customGestures.push(gesture);
  saveGestures();
  return gesture;
}

export function removeGesture(id) {
  customGestures = customGestures.filter(g => g.id !== id);
  saveGestures();
}

export function updateGesture(id, updates) {
  const g = customGestures.find(g => g.id === id);
  if (g) Object.assign(g, updates);
  saveGestures();
}

export function getGestures() {
  return customGestures;
}

// ===== Matching =====

/**
 * Match current landmarks against all stored gestures.
 * Returns {gesture, distance, confidence} or null.
 */
export function matchGesture(landmarks) {
  if (customGestures.length === 0) return null;

  const norm = normalizeLandmarks(landmarks);
  if (!norm) return null;
  const vec = landmarksToVector(norm);

  let bestMatch = null;
  let bestDist = Infinity;

  for (const g of customGestures) {
    if (!g.centroid) continue;
    const dist = euclideanDistance(vec, g.centroid);
    if (dist < bestDist) {
      bestDist = dist;
      bestMatch = g;
    }
  }

  if (!bestMatch || bestDist > MATCH_THRESHOLD) return null;

  // Confidence: 1 at dist=0, 0 at dist=threshold
  const confidence = Math.max(0, 1 - bestDist / MATCH_THRESHOLD);

  return { gesture: bestMatch, distance: bestDist, confidence };
}

/**
 * Execute the action associated with a matched gesture.
 */
export function executeGestureAction(gesture) {
  if (!gesture || !gesture.action) return;

  switch (gesture.action) {
    case 'key':
      if (isBridgeConnected()) sendKey(gesture.actionData.key);
      break;
    case 'hotkey':
      if (isBridgeConnected()) sendHotkey(gesture.actionData.keys);
      break;
    case 'browserAction':
      // Return the command for main.js to handle
      return gesture.actionData.cmd;
  }
  return null;
}

// ===== Persistence =====

function saveGestures() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(customGestures));
  } catch (e) {
    console.error('Failed to save custom gestures:', e);
  }
}

export function loadGestures() {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (data) customGestures = JSON.parse(data);
  } catch (e) {
    customGestures = [];
  }
}

// Auto-load on import
loadGestures();
