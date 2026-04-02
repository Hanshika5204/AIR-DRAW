import { initHandTracker, detectGesture, getLandmarks, getGestureName } from './handTracker.js';
import { classifyGesture, resetGesture, drawHandSkeleton } from './gestureClassifier.js';
import { createPointFilter } from './oneEuroFilter.js';
import {
  startStroke, addPoint, endStroke,
  eraseAt, tryGrab, moveGrab, releaseGrab,
  undo, redo, clearAll, spawnParticles,
  render, saveAsPNG, getStrokes, setStrokes, hasRedo,
  setSymmetryMode, getSymmetryMode,
  setShapeRecognition,
  setBackgroundType, getBackgroundType,
} from './drawingEngine.js';
import { playGestureSound, playUISound } from './audio.js';
import { exportSVG, copyToClipboard } from './exporters.js';
import { exportGIF } from './gifExporter.js';
import {
  recordAction, clearHistory, hasHistory,
  replayDrawing, stopReplay, isReplaying,
  startRecording, stopRecording, getIsRecording, getRecordingDuration,
} from './recorder.js';
import { initVoiceCommands, startListening, stopListening, getIsListening } from './voiceCommands.js';
import {
  enableMouseInput, disableMouseInput, isMouseMode, setSettings as setMouseSettings,
} from './mouseInput.js';
import { openGalleryModal } from './gallery.js';
import {
  connectBridge, setBridgeToken, getBridgeToken,
  onBridgeMessage, onBridgeStatus, isBridgeConnected,
} from './bridge.js';
import {
  isPresenting, startPresentation, stopPresentation,
  processPresentationFrame, renderPresentation,
} from './presentationMode.js';
import {
  isMusicMode, startMusic, stopMusic, setInstrument,
  processMusicFrame, renderMusic,
} from './musicMode.js';
import {
  matchGesture, executeGestureAction, isRecordingGesture, feedRecordFrame,
  startRecording as startGestureRecord, addGesture, getGestures, removeGesture,
} from './gestureMapper.js';
import {
  setPendingCommand, getPendingCommand, cancelPending,
  processCompoundFrame, renderCompoundIndicator, setCompoundHandler,
} from './compoundCommands.js';
import {
  matchProfile, getActiveProfile, setActiveProfile,
  getAllProfiles, executeProfileAction, isAutoSwitch,
} from './profiles.js';
import {
  isMouseControlActive, startMouseControl, stopMouseControl,
  processMouseControlFrame, renderMouseControl,
} from './pcMouseControl.js';
import {
  isMediaControlActive, startMediaControl, stopMediaControl,
  processMediaFrame, renderMediaController,
} from './mediaController.js';
import { recognizeDrawing, getLastRecognition, clearRecognition } from './aiRecognition.js';
import {
  setMultiplayerCallbacks, createRoom, joinRoom, disconnect as disconnectMultiplayer,
  sendStroke, sendClear, sendUndo, isMultiplayerActive,
  getRoomId, getPeerCount, getRoomFromURL, setRoomInURL,
} from './multiplayer.js';
import {
  isAnnotating, openImagePicker, clearAnnotation,
  renderAnnotationBackground, saveAnnotation, setupDragDrop,
} from './screenshotAnnotator.js';

// ===== DOM Elements =====
const loadingScreen = document.getElementById('loading-screen');
const onboardingModal = document.getElementById('onboarding-modal');
const startBtn = document.getElementById('start-btn');
const video = document.getElementById('webcam');
const cameraCanvas = document.getElementById('camera-canvas');
const drawCanvas = document.getElementById('draw-canvas');
const uiCanvas = document.getElementById('ui-canvas');
const cameraCtx = cameraCanvas.getContext('2d');
const drawCtx = drawCanvas.getContext('2d');
const uiCtx = uiCanvas.getContext('2d');

const gestureHud = document.getElementById('gesture-hud');
const gestureIcon = document.getElementById('gesture-icon');
const gestureLabel = document.getElementById('gesture-label');
const cameraStatusText = document.getElementById('camera-status-text');
const shapeBadge = document.getElementById('shape-badge');
const shapeBadgeText = document.getElementById('shape-badge-text');
const toastEl = document.getElementById('toast');
const recordIndicator = document.getElementById('record-indicator');
const recordTimeEl = document.getElementById('record-time');

const colorBtns = document.querySelectorAll('.color-btn');
const brushBtns = document.querySelectorAll('.brush-btn');
const thicknessSlider = document.getElementById('thickness-slider');
const thicknessVal = document.getElementById('thickness-val');
const glowSlider = document.getElementById('glow-slider');
const glowVal = document.getElementById('glow-val');
const customColorInput = document.getElementById('custom-color');
const symmetrySelect = document.getElementById('symmetry-select');
const backgroundSelect = document.getElementById('background-select');
const shapeToggleBtn = document.getElementById('shape-toggle-btn');
const skeletonToggleBtn = document.getElementById('skeleton-toggle-btn');

const undoBtn = document.getElementById('undo-btn');
const redoBtn = document.getElementById('redo-btn');
const clearBtn = document.getElementById('clear-btn');
const cameraToggleBtn = document.getElementById('camera-toggle-btn');
const fullscreenBtn = document.getElementById('fullscreen-btn');
const saveBtn = document.getElementById('save-btn');
const saveSvgBtn = document.getElementById('save-svg-btn');
const copyBtn = document.getElementById('copy-btn');
const recordBtn = document.getElementById('record-btn');
const replayBtn = document.getElementById('replay-btn');
const galleryBtn = document.getElementById('gallery-btn');
const saveGifBtn = document.getElementById('save-gif-btn');
const micBtn = document.getElementById('mic-btn');
const micIndicator = document.getElementById('mic-indicator');
const mouseCtrlBtn = document.getElementById('mouse-ctrl-btn');
const mediaCtrlBtn = document.getElementById('media-ctrl-btn');
const multiplayerBtn = document.getElementById('multiplayer-btn');
const annotateBtn = document.getElementById('annotate-btn');
const aiRecogBadge = document.getElementById('ai-recog-badge');
const multiplayerStatus = document.getElementById('multiplayer-status');
const presentBtn = document.getElementById('present-btn');
const musicBtn = document.getElementById('music-btn');
const gestureMapBtn = document.getElementById('gesture-map-btn');
const bridgeStatusEl = document.getElementById('bridge-status');
const bridgeTokenInput = document.getElementById('bridge-token-input');
const bridgeConnectBtn = document.getElementById('bridge-connect-btn');
const profileBadgeEl = document.getElementById('profile-badge');
const inputModeBtn = document.getElementById('input-mode-btn');
const inputModeIconHand = document.getElementById('input-mode-icon-hand');
const inputModeIconMouse = document.getElementById('input-mode-icon-mouse');
const inputModeLabel = document.getElementById('input-mode-label');

// ===== State =====
let inputMode = 'hand'; // 'hand' or 'mouse'
let currentColor = '#00FFFF';
let currentThickness = 6;
let currentGlow = 60;
let currentBrush = 'normal';
let cameraMode = 0;
const cameraModes = [
  { opacity: 0.3, label: 'Camera ON' },
  { opacity: 0.1, label: 'Camera DIM' },
  { opacity: 0, label: 'Dark Canvas' },
];
let prevGesture = 'idle';
let isDrawing = false;
let isGrabbing = false;
let running = false;
let showSkeleton = false;
let shapeRecEnabled = true;
let shapeBadgeTimer = null;
let recordTimer = null;
let colorPickerActive = false;
let undoGestureThrottle = 0;
let gestureMapperCooldown = 0; // throttle custom gesture execution

// Screen-space One Euro Filter for the drawing cursor
// This is a SECOND layer of smoothing on top of the landmark filters.
// minCutoff=3.0 → light smoothing (landmarks are already filtered)
// beta=0.08     → stays responsive during fast strokes
const cursorFilter = createPointFilter(30, 3.0, 0.08);
let prevFingerX = 0;
let prevFingerY = 0;
let handLostFrames = 0;
const HAND_LOST_THRESHOLD = 8; // frames without hand before resetting

// ===== Sync mouse settings helper =====
function syncMouseSettings() {
  setMouseSettings({
    color: currentColor,
    thickness: currentThickness,
    glow: currentGlow,
    brush: currentBrush,
  });
}

// ===== Toast =====
function showToast(msg, duration = 2000) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  setTimeout(() => toastEl.classList.add('hidden'), duration);
}

// ===== Shape Badge =====
function showShapeBadge(type) {
  shapeBadgeText.textContent = `Shape: ${type}`;
  shapeBadge.classList.remove('hidden');
  if (shapeBadgeTimer) clearTimeout(shapeBadgeTimer);
  shapeBadgeTimer = setTimeout(() => shapeBadge.classList.add('hidden'), 2000);
}

// ===== Resize =====
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  cameraCanvas.width = w;
  cameraCanvas.height = h;
  drawCanvas.width = w;
  drawCanvas.height = h;
  uiCanvas.width = w;
  uiCanvas.height = h;
}
window.addEventListener('resize', resize);
resize();

// ===== Camera Setup =====
async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 1280, height: 720, facingMode: 'user' },
  });
  video.srcObject = stream;
  await new Promise((resolve) => {
    video.onloadedmetadata = resolve;
  });
  video.play();
}

// ===== Input Mode Toggle =====
function setInputMode(mode) {
  inputMode = mode;
  if (mode === 'mouse') {
    if (isDrawing) { endStroke(); recordAction('endStroke', {}); isDrawing = false; }
    if (isGrabbing) { releaseGrab(); isGrabbing = false; }
    document.body.classList.add('mouse-mode');
    document.body.classList.remove('hand-mode');
    syncMouseSettings();
    enableMouseInput(uiCanvas);
    if (inputModeIconHand) inputModeIconHand.classList.add('hidden');
    if (inputModeIconMouse) inputModeIconMouse.classList.remove('hidden');
    if (inputModeLabel) inputModeLabel.textContent = 'Mouse';
    if (inputModeBtn) inputModeBtn.classList.remove('active');
    showToast('Switched to Mouse/Touch mode');
  } else {
    disableMouseInput();
    document.body.classList.remove('mouse-mode');
    document.body.classList.add('hand-mode');
    if (inputModeIconHand) inputModeIconHand.classList.remove('hidden');
    if (inputModeIconMouse) inputModeIconMouse.classList.add('hidden');
    if (inputModeLabel) inputModeLabel.textContent = 'Hand';
    if (inputModeBtn) inputModeBtn.classList.add('active');
    showToast('Switched to Hand Tracking mode');
  }
  playUISound();
}

if (inputModeBtn) {
  inputModeBtn.addEventListener('click', () => {
    setInputMode(inputMode === 'hand' ? 'mouse' : 'hand');
  });
}

document.body.classList.add('hand-mode');

// ===== Toolbar Events =====

// Colors
colorBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    colorBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentColor = btn.dataset.color;
    customColorInput.value = currentColor;
    syncMouseSettings();
    playUISound();
  });
});

customColorInput.addEventListener('input', () => {
  currentColor = customColorInput.value;
  colorBtns.forEach((b) => b.classList.remove('active'));
  syncMouseSettings();
  playUISound();
});

// Brushes
brushBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    brushBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentBrush = btn.dataset.brush;
    syncMouseSettings();
    playUISound();
  });
});

// Sliders
thicknessSlider.addEventListener('input', () => {
  currentThickness = parseInt(thicknessSlider.value);
  thicknessVal.textContent = currentThickness;
  syncMouseSettings();
});

glowSlider.addEventListener('input', () => {
  currentGlow = parseInt(glowSlider.value);
  glowVal.textContent = currentGlow;
  syncMouseSettings();
});

// Symmetry
symmetrySelect.addEventListener('change', () => {
  setSymmetryMode(symmetrySelect.value);
  showToast(`Symmetry: ${symmetrySelect.value === 'off' ? 'Off' : symmetrySelect.value}`);
  playUISound();
});

// Background
backgroundSelect.addEventListener('change', () => {
  setBackgroundType(backgroundSelect.value);
  playUISound();
});

// Toggles
shapeToggleBtn.addEventListener('click', () => {
  shapeRecEnabled = !shapeRecEnabled;
  shapeToggleBtn.classList.toggle('active', shapeRecEnabled);
  setShapeRecognition(shapeRecEnabled);
  showToast(`Shape recognition: ${shapeRecEnabled ? 'ON' : 'OFF'}`);
  playUISound();
});

skeletonToggleBtn.addEventListener('click', () => {
  showSkeleton = !showSkeleton;
  skeletonToggleBtn.classList.toggle('active', showSkeleton);
  showToast(`Hand skeleton: ${showSkeleton ? 'ON' : 'OFF'}`);
  playUISound();
});

// Actions
undoBtn.addEventListener('click', () => {
  undo();
  recordAction('undo', {});
  playUISound();
});

redoBtn.addEventListener('click', () => {
  redo();
  playUISound();
});

clearBtn.addEventListener('click', () => {
  clearAll();
  clearHistory();
  recordAction('clear', {});
  if (isMultiplayerActive()) sendClear();
  playUISound();
});

cameraToggleBtn.addEventListener('click', () => {
  cameraMode = (cameraMode + 1) % cameraModes.length;
  cameraCanvas.style.opacity = cameraModes[cameraMode].opacity;
  cameraStatusText.textContent = cameraModes[cameraMode].label;
  playUISound();
});

fullscreenBtn.addEventListener('click', () => {
  toggleFullscreen();
  playUISound();
});

// Exports
saveBtn.addEventListener('click', () => {
  saveAsPNG(cameraCanvas, drawCanvas);
  showToast('Saved as PNG');
  playUISound();
});

saveSvgBtn.addEventListener('click', () => {
  exportSVG(getStrokes(), drawCanvas.width, drawCanvas.height);
  showToast('Saved as SVG');
  playUISound();
});

saveGifBtn.addEventListener('click', () => {
  exportGIF(showToast);
  playUISound();
});

copyBtn.addEventListener('click', async () => {
  const success = await copyToClipboard(drawCanvas);
  showToast(success ? 'Copied to clipboard!' : 'Copy failed');
  playUISound();
});

// Recording
recordBtn.addEventListener('click', () => {
  if (getIsRecording()) {
    stopRecording();
    recordBtn.classList.remove('recording');
    recordIndicator.classList.add('hidden');
    if (recordTimer) clearInterval(recordTimer);
    showToast('Video saved!');
  } else {
    startRecording(drawCanvas);
    recordBtn.classList.add('recording');
    recordIndicator.classList.remove('hidden');
    recordTimer = setInterval(() => {
      const s = getRecordingDuration();
      const m = Math.floor(s / 60);
      const sec = s % 60;
      recordTimeEl.textContent = `REC ${m}:${sec.toString().padStart(2, '0')}`;
    }, 1000);
    showToast('Recording started...');
  }
  playUISound();
});

// Replay
replayBtn.addEventListener('click', () => {
  if (isReplaying()) {
    stopReplay();
    showToast('Replay stopped');
  } else if (hasHistory()) {
    showToast('Replaying...');
    replayDrawing(drawCtx, drawCanvas.width, drawCanvas.height, render, () => {
      showToast('Replay complete');
    });
  } else {
    showToast('Nothing to replay');
  }
  playUISound();
});

// Gallery
galleryBtn.addEventListener('click', () => {
  openGalleryModal({
    getStrokes: () => getStrokes(),
    getCanvas: () => drawCanvas,
    onLoad: (strokes) => setStrokes(strokes),
    showToast,
  });
  playUISound();
});

// ===== Presentation Mode =====
if (presentBtn) {
  presentBtn.addEventListener('click', () => {
    if (isPresenting()) {
      stopPresentation();
      presentBtn.classList.remove('recording');
      showToast('Presentation ended');
    } else {
      startPresentation();
      presentBtn.classList.add('recording');
      showToast('Presentation mode ON — Swipe to navigate slides');
    }
    playUISound();
  });
}

// ===== Music Mode =====
if (musicBtn) {
  musicBtn.addEventListener('click', () => {
    if (isMusicMode()) {
      stopMusic();
      musicBtn.classList.remove('recording');
      showToast('Music mode OFF');
    } else {
      // Cycle instruments on subsequent clicks
      const instruments = ['piano', 'drums', 'theremin'];
      const inst = instruments[0];
      startMusic(inst);
      musicBtn.classList.add('recording');
      showToast(`Music mode: ${inst.toUpperCase()} — Strike fingers to play`);
    }
    playUISound();
  });
}

// ===== Gesture Mapper =====
if (gestureMapBtn) {
  gestureMapBtn.addEventListener('click', () => {
    // Simple gesture recording flow via prompts
    const name = prompt('Name for this gesture:');
    if (!name) return;
    showToast('Hold your gesture for 2 seconds...');
    startGestureRecord((event) => {
      if (event.progress) {
        // recording in progress
      }
      if (event.done) {
        const action = prompt('Action: key shortcut (e.g. "ctrl+s") or browser action (undo/redo/clear/save):');
        if (!action) return;
        let actionType, actionData;
        if (['undo', 'redo', 'clear', 'save'].includes(action.toLowerCase())) {
          actionType = 'browserAction';
          actionData = { cmd: action.toLowerCase() };
        } else if (action.includes('+')) {
          actionType = 'hotkey';
          actionData = { keys: action.toLowerCase().split('+').map(k => k.trim()) };
        } else {
          actionType = 'key';
          actionData = { key: action.toLowerCase() };
        }
        addGesture(name, event.samples, event.centroid, actionType, actionData);
        showToast(`Gesture "${name}" saved!`);
      }
    });
    playUISound();
  });
}

// ===== Bridge Connection =====
onBridgeStatus((status) => {
  if (bridgeStatusEl) {
    const labels = {
      connected: 'Bridge: Connected',
      disconnected: 'Bridge: Disconnected',
      connecting: 'Bridge: Connecting...',
      'no-token': 'Bridge: No Token',
      'auth-failed': 'Bridge: Auth Failed',
    };
    bridgeStatusEl.textContent = labels[status] || status;
    bridgeStatusEl.className = 'bridge-status ' + status;
  }
});

onBridgeMessage((msg) => {
  // Handle active window updates for profile switching
  if (msg.type === 'activeWindow' && isAutoSwitch()) {
    const profile = matchProfile(msg.title);
    if (profile.id !== getActiveProfile().id) {
      setActiveProfile(profile);
      if (profileBadgeEl) profileBadgeEl.textContent = profile.name;
      showToast(`Profile: ${profile.name}`);
    }
  }
});

if (bridgeConnectBtn) {
  bridgeConnectBtn.addEventListener('click', () => {
    const token = bridgeTokenInput ? bridgeTokenInput.value.trim() : '';
    if (token) {
      setBridgeToken(token);
      connectBridge();
      showToast('Connecting to companion server...');
    } else {
      showToast('Enter the token from bridge.py');
    }
    playUISound();
  });
}

// Auto-connect if token exists
if (getBridgeToken()) {
  connectBridge();
}

// ===== PC Mouse Control =====
if (mouseCtrlBtn) {
  mouseCtrlBtn.addEventListener('click', () => {
    if (isMouseControlActive()) {
      stopMouseControl();
      mouseCtrlBtn.classList.remove('recording');
      showToast('Mouse control OFF');
    } else {
      if (!isBridgeConnected()) {
        showToast('Connect to bridge server first');
        return;
      }
      const sw = window.screen.width || 1920;
      const sh = window.screen.height || 1080;
      startMouseControl(sw, sh);
      mouseCtrlBtn.classList.add('recording');
      showToast(`Mouse control ON (${sw}x${sh})`);
    }
    playUISound();
  });
}

// ===== Media Controller =====
if (mediaCtrlBtn) {
  mediaCtrlBtn.addEventListener('click', () => {
    if (isMediaControlActive()) {
      stopMediaControl();
      mediaCtrlBtn.classList.remove('recording');
      showToast('Media controller OFF');
    } else {
      if (!isBridgeConnected()) {
        showToast('Connect to bridge server first');
        return;
      }
      startMediaControl();
      mediaCtrlBtn.classList.add('recording');
      showToast('Media controller ON');
    }
    playUISound();
  });
}

// ===== Multiplayer =====
setMultiplayerCallbacks({
  onStroke: (data) => {
    // Handle remote stroke events
    if (data.type === 'stroke' && data.stroke) {
      getStrokes().push(data.stroke);
    } else if (data.type === 'clear') {
      clearAll();
    } else if (data.type === 'undo') {
      undo();
    }
  },
  onPeerCountChange: (count) => {
    if (multiplayerStatus) {
      multiplayerStatus.textContent = count > 0 ? `${count + 1} artists` : '';
    }
  },
  onStatus: (status) => {
    if (multiplayerStatus) {
      const labels = { hosting: 'Hosting...', connected: 'Connected', error: 'Error', disconnected: '' };
      multiplayerStatus.textContent = labels[status] || status;
    }
  },
});

if (multiplayerBtn) {
  multiplayerBtn.addEventListener('click', async () => {
    if (isMultiplayerActive()) {
      disconnectMultiplayer();
      multiplayerBtn.classList.remove('recording');
      showToast('Disconnected from room');
    } else {
      try {
        const id = await createRoom();
        setRoomInURL(id);
        multiplayerBtn.classList.add('recording');
        showToast(`Room created! Share URL to invite`);
        // Copy URL to clipboard
        navigator.clipboard.writeText(window.location.href).catch(() => {});
      } catch (e) {
        showToast('Failed to create room');
      }
    }
    playUISound();
  });
}

// Auto-join room from URL hash
const roomFromURL = getRoomFromURL();
if (roomFromURL) {
  joinRoom(roomFromURL).then(() => {
    showToast('Joined multiplayer room!');
    if (multiplayerBtn) multiplayerBtn.classList.add('recording');
  }).catch(() => {
    showToast('Failed to join room');
  });
}

// ===== Screenshot Annotator =====
if (annotateBtn) {
  annotateBtn.addEventListener('click', async () => {
    if (isAnnotating()) {
      clearAnnotation();
      annotateBtn.classList.remove('recording');
      showToast('Annotation cleared');
    } else {
      const loaded = await openImagePicker();
      if (loaded) {
        annotateBtn.classList.add('recording');
        showToast('Annotating image — draw on top!');
      }
    }
    playUISound();
  });
}

// Setup drag-and-drop for images
setupDragDrop(document.body, () => {
  showToast('Image loaded — draw on top!');
  if (annotateBtn) annotateBtn.classList.add('recording');
});

// ===== Compound Commands Handler =====
setCompoundHandler((result) => {
  switch (result.type) {
    case 'eyedrop':
      if (result.color) {
        currentColor = result.color;
        customColorInput.value = currentColor;
        colorBtns.forEach(b => b.classList.remove('active'));
        syncMouseSettings();
        showToast(`Picked color: ${result.color}`);
      } else {
        showToast('No color found at that position');
      }
      break;
    case 'deleteAt':
      showToast(result.deleted ? 'Stroke deleted' : 'No stroke found there');
      break;
    case 'selectArea':
      showToast(result.stroke ? 'Stroke selected' : 'No stroke found');
      break;
    case 'timeout':
      showToast('Command timed out');
      break;
  }
});

// ===== Voice Commands =====
function toggleMic() {
  if (getIsListening()) {
    stopListening();
    micBtn.classList.remove('mic-active');
    micIndicator.classList.add('hidden');
    showToast('Voice commands OFF');
  } else {
    const started = startListening();
    if (started) {
      micBtn.classList.add('mic-active');
      micIndicator.classList.remove('hidden');
      showToast('Voice commands ON');
    } else {
      showToast('Could not start voice recognition');
    }
  }
  playUISound();
}

function handleVoiceCommand(cmd) {
  switch (cmd.type) {
    case 'undo':
      undo();
      recordAction('undo', {});
      showToast('Voice: Undo');
      break;
    case 'redo':
      redo();
      showToast('Voice: Redo');
      break;
    case 'clear':
      clearAll();
      clearHistory();
      recordAction('clear', {});
      showToast('Voice: Clear');
      break;
    case 'save':
      saveAsPNG(cameraCanvas, drawCanvas);
      showToast('Voice: Saved as PNG');
      break;
    case 'color':
      currentColor = cmd.value;
      customColorInput.value = cmd.value;
      colorBtns.forEach((b) => b.classList.remove('active'));
      colorBtns.forEach((b) => {
        if (b.dataset.color.toLowerCase() === cmd.value.toLowerCase()) {
          b.classList.add('active');
        }
      });
      showToast('Voice: Color ' + cmd.value);
      break;
    case 'brush':
      currentBrush = cmd.value;
      brushBtns.forEach((b) => b.classList.remove('active'));
      brushBtns.forEach((b) => {
        if (b.dataset.brush === cmd.value) b.classList.add('active');
      });
      showToast('Voice: Brush ' + cmd.value);
      break;
    case 'bigger':
      currentThickness = Math.min(24, currentThickness + 4);
      thicknessSlider.value = currentThickness;
      thicknessVal.textContent = currentThickness;
      showToast('Voice: Thickness ' + currentThickness + 'px');
      break;
    case 'smaller':
      currentThickness = Math.max(2, currentThickness - 4);
      thicknessSlider.value = currentThickness;
      thicknessVal.textContent = currentThickness;
      showToast('Voice: Thickness ' + currentThickness + 'px');
      break;
    case 'record':
      if (!getIsRecording()) {
        startRecording(drawCanvas);
        recordBtn.classList.add('recording');
        recordIndicator.classList.remove('hidden');
        recordTimer = setInterval(() => {
          const s = getRecordingDuration();
          const m = Math.floor(s / 60);
          const sec = s % 60;
          recordTimeEl.textContent = 'REC ' + m + ':' + sec.toString().padStart(2, '0');
        }, 1000);
        showToast('Voice: Recording started');
      }
      break;
    case 'stopRecording':
      if (getIsRecording()) {
        stopRecording();
        recordBtn.classList.remove('recording');
        recordIndicator.classList.add('hidden');
        if (recordTimer) clearInterval(recordTimer);
        showToast('Voice: Recording saved');
      }
      break;
    // Compound voice+gesture commands
    case 'compound':
      setPendingCommand(cmd.value);
      showToast(`Voice: ${cmd.value} — now point to target`);
      break;
    // Mode switches
    case 'present':
      if (!isPresenting()) {
        startPresentation();
        if (presentBtn) presentBtn.classList.add('recording');
        showToast('Voice: Presentation mode ON');
      }
      break;
    case 'music':
      if (!isMusicMode()) {
        startMusic('piano');
        if (musicBtn) musicBtn.classList.add('recording');
        showToast('Voice: Music mode ON');
      }
      break;
    case 'piano':
      setInstrument('piano');
      if (!isMusicMode()) startMusic('piano');
      showToast('Voice: Piano');
      break;
    case 'drums':
      setInstrument('drums');
      if (!isMusicMode()) startMusic('drums');
      showToast('Voice: Drums');
      break;
    case 'theremin':
      setInstrument('theremin');
      if (!isMusicMode()) startMusic('theremin');
      showToast('Voice: Theremin');
      break;
  }
  playUISound();
}

// Initialize voice commands
const voiceSupported = initVoiceCommands(handleVoiceCommand);

micBtn.addEventListener('click', () => {
  if (!voiceSupported) {
    showToast('Voice commands not supported in this browser');
    return;
  }
  toggleMic();
});

// ===== Fullscreen =====
function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
}

// ===== Keyboard Shortcuts =====
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

  switch (e.key.toLowerCase()) {
    case 'z':
      if (e.ctrlKey || e.metaKey) {
        e.shiftKey ? redo() : undo();
      } else {
        undo();
        recordAction('undo', {});
      }
      break;
    case 'y':
      redo();
      break;
    case 'c':
      if (!e.ctrlKey && !e.metaKey) {
        clearAll();
        clearHistory();
        recordAction('clear', {});
      }
      break;
    case 's':
      if (!e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        saveAsPNG(cameraCanvas, drawCanvas);
        showToast('Saved as PNG');
      }
      break;
    case 'f':
      toggleFullscreen();
      break;
    case 'v':
      if (voiceSupported) toggleMic();
      else showToast('Voice commands not supported in this browser');
      break;
    case 'g':
      galleryBtn.click();
      break;
    case 'p':
      if (presentBtn) presentBtn.click();
      break;
    case 'i':
      if (musicBtn) musicBtn.click();
      break;
    case 'k':
      if (gestureMapBtn) gestureMapBtn.click();
      break;
    case 't':
      setInputMode(inputMode === 'hand' ? 'mouse' : 'hand');
      break;
    case 'm':
      // Cycle symmetry
      const modes = ['off', '2-axis', '4-axis', 'radial'];
      const currentIdx = modes.indexOf(getSymmetryMode());
      const nextMode = modes[(currentIdx + 1) % modes.length];
      setSymmetryMode(nextMode);
      symmetrySelect.value = nextMode;
      showToast(`Symmetry: ${nextMode === 'off' ? 'Off' : nextMode}`);
      break;
    case '1': case '2': case '3': case '4':
    case '5': case '6': case '7': case '8': {
      const idx = parseInt(e.key) - 1;
      const btn = colorBtns[idx];
      if (btn) {
        colorBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentColor = btn.dataset.color;
        customColorInput.value = currentColor;
        syncMouseSettings();
      }
      break;
    }
    case '[':
      currentThickness = Math.max(2, currentThickness - 2);
      thicknessSlider.value = currentThickness;
      thicknessVal.textContent = currentThickness;
      syncMouseSettings();
      break;
    case ']':
      currentThickness = Math.min(24, currentThickness + 2);
      thicknessSlider.value = currentThickness;
      thicknessVal.textContent = currentThickness;
      syncMouseSettings();
      break;
  }
});

// ===== Gesture → HUD Mapping =====
const GESTURE_HUD = {
  draw: { icon: '\u261D', label: 'Drawing' },
  erase: { icon: '\u270B', label: 'Erasing' },
  move: { icon: '\uD83E\uDD0F', label: 'Moving' },
  idle: { icon: '\u270A', label: 'Idle' },
  colorPicker: { icon: '\u270C', label: 'Color Picker' },
  undo: { icon: '\uD83D\uDC4D', label: 'Undo!' },
  resize: { icon: '\uD83E\uDD0C', label: 'Resize Brush' },
};

function updateHud(gesture) {
  const info = GESTURE_HUD[gesture] || GESTURE_HUD.idle;
  gestureIcon.textContent = info.icon;
  gestureLabel.textContent = info.label;
  gestureHud.classList.remove('hidden');
}

// ===== Color Picker from Gesture =====
// When peace sign is detected, cycle through colors
let colorPickerCycle = 0;

function handleColorPickerGesture(fingerX) {
  // Map finger X position to color index
  const colorIdx = Math.floor((fingerX / drawCanvas.width) * 8);
  const clamped = Math.max(0, Math.min(7, colorIdx));
  const btn = colorBtns[clamped];
  if (btn) {
    colorBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentColor = btn.dataset.color;
    customColorInput.value = currentColor;
  }
}

// ===== Resize Brush via Gesture =====
// Maps distance between thumb tip (4) and middle fingertip (12) to brush thickness.
function handleResizeGesture(landmarks) {
  const thumb = landmarks[4];
  const middle = landmarks[12];
  const dist = Math.sqrt((thumb.x - middle.x) ** 2 + (thumb.y - middle.y) ** 2);
  // Normalized distance range: ~0.03 (pinched) to ~0.25 (spread)
  const MIN_DIST = 0.03;
  const MAX_DIST = 0.25;
  const clamped = Math.max(MIN_DIST, Math.min(MAX_DIST, dist));
  const t = (clamped - MIN_DIST) / (MAX_DIST - MIN_DIST);
  const newThickness = Math.round(2 + t * 22); // 2-24 range
  currentThickness = newThickness;
  thicknessSlider.value = currentThickness;
  thicknessVal.textContent = currentThickness;
}

// ===== Main Loop =====
function loop() {
  if (!running) return;

  // In mouse mode, skip hand tracking but still render
  if (inputMode === 'mouse') {
    render(drawCtx, drawCanvas.width, drawCanvas.height);
    uiCtx.clearRect(0, 0, uiCanvas.width, uiCanvas.height);
    if (getSymmetryMode() !== 'off') {
      drawSymmetryGuides(uiCtx, uiCanvas.width, uiCanvas.height);
    }
    const allStrokes = getStrokes();
    if (allStrokes.length > 0) {
      const last = allStrokes[allStrokes.length - 1];
      if (last.isShape && last.shapeType && !last._badgeShown) {
        showShapeBadge(last.shapeType);
        last._badgeShown = true;
      }
    }
    requestAnimationFrame(loop);
    return;
  }

  const results = detectGesture(video);
  const landmarks = getLandmarks(results);
  const rawGesture = getGestureName(results);
  const gesture = classifyGesture(rawGesture, landmarks);

  // Draw camera feed (mirrored)
  cameraCtx.save();
  cameraCtx.translate(cameraCanvas.width, 0);
  cameraCtx.scale(-1, 1);
  cameraCtx.drawImage(video, 0, 0, cameraCanvas.width, cameraCanvas.height);
  cameraCtx.restore();

  // Get finger position (mirrored) with screen-space smoothing
  let fingerX = prevFingerX;
  let fingerY = prevFingerY;
  if (landmarks) {
    handLostFrames = 0;
    // Convert normalized coords → screen pixels
    const rawX = (1 - landmarks[8].x) * drawCanvas.width;
    const rawY = landmarks[8].y * drawCanvas.height;
    // Apply screen-space One Euro Filter (second smoothing layer)
    const filtered = cursorFilter.filter(rawX, rawY, performance.now());
    fingerX = filtered.x;
    fingerY = filtered.y;
    prevFingerX = fingerX;
    prevFingerY = fingerY;
  } else {
    handLostFrames++;
    if (handLostFrames >= HAND_LOST_THRESHOLD) {
      // Hand has been gone long enough — end any active stroke
      if (isDrawing) {
        endStroke();
        recordAction('endStroke', {});
        isDrawing = false;
      }
      if (isGrabbing) {
        releaseGrab();
        isGrabbing = false;
      }
      cursorFilter.reset();
    }
  }

  // Handle gesture transitions
  if (gesture !== prevGesture) {
    // End previous action
    if (prevGesture === 'draw' && isDrawing) {
      endStroke();
      recordAction('endStroke', {});
      // Broadcast completed stroke to multiplayer peers
      if (isMultiplayerActive()) {
        const allS = getStrokes();
        if (allS.length > 0) sendStroke(allS[allS.length - 1]);
      }
      isDrawing = false;
    }
    if (prevGesture === 'move' && isGrabbing) {
      releaseGrab();
      isGrabbing = false;
    }

    playGestureSound(gesture);
    updateHud(gesture);
    prevGesture = gesture;
  }

  // Feed gesture recorder if active
  if (isRecordingGesture() && landmarks) {
    feedRecordFrame(landmarks);
  }

  // ===== PC Mouse Control Mode =====
  if (isMouseControlActive() && landmarks) {
    const mcResult = processMouseControlFrame(landmarks, gesture, drawCanvas.width, drawCanvas.height);
    // Render + skip normal drawing
    render(drawCtx, drawCanvas.width, drawCanvas.height);
    uiCtx.clearRect(0, 0, uiCanvas.width, uiCanvas.height);
    renderMouseControl(uiCtx, uiCanvas.width, uiCanvas.height, mcResult);
    if (showSkeleton && landmarks) drawHandSkeleton(uiCtx, landmarks, uiCanvas.width, uiCanvas.height);
    requestAnimationFrame(loop);
    return;
  }

  // ===== Media Controller Mode =====
  if (isMediaControlActive() && landmarks) {
    processMediaFrame(gesture, landmarks);
    render(drawCtx, drawCanvas.width, drawCanvas.height);
    uiCtx.clearRect(0, 0, uiCanvas.width, uiCanvas.height);
    renderMediaController(uiCtx, uiCanvas.width, uiCanvas.height);
    if (showSkeleton && landmarks) drawHandSkeleton(uiCtx, landmarks, uiCanvas.width, uiCanvas.height);
    drawCursor(uiCtx, fingerX, fingerY, gesture);
    requestAnimationFrame(loop);
    return;
  }

  // ===== Presentation Mode =====
  if (isPresenting() && landmarks) {
    processPresentationFrame(gesture, fingerX, fingerY, drawCanvas.width, drawCanvas.height, landmarks);
    // Skip normal drawing in presentation mode
  }
  // ===== Music Mode =====
  else if (isMusicMode() && landmarks) {
    processMusicFrame(landmarks, drawCanvas.width, drawCanvas.height);
    // Skip normal drawing in music mode
  }
  // ===== Compound command pending =====
  else if (getPendingCommand() && landmarks) {
    processCompoundFrame(gesture, fingerX, fingerY, drawCtx, getStrokes());
  }
  // ===== Normal gesture execution =====
  else if (landmarks) {
    // Try custom gesture match first (throttled)
    let customHandled = false;
    if (getGestures().length > 0 && gesture === 'idle' && performance.now() - gestureMapperCooldown > 1500) {
      const match = matchGesture(landmarks);
      if (match && match.confidence > 0.5) {
        const browserCmd = executeGestureAction(match.gesture);
        if (browserCmd) {
          // Handle browser actions locally
          switch (browserCmd) {
            case 'undo': undo(); recordAction('undo', {}); break;
            case 'redo': redo(); break;
            case 'clear': clearAll(); clearHistory(); break;
            case 'save': saveAsPNG(cameraCanvas, drawCanvas); break;
          }
        }
        gestureMapperCooldown = performance.now();
        showToast(`Gesture: ${match.gesture.name}`);
        customHandled = true;
      }
    }

    if (!customHandled) {
      switch (gesture) {
        case 'draw':
          if (!isDrawing) {
            startStroke(fingerX, fingerY, currentColor, currentThickness, currentGlow, currentBrush);
            recordAction('startStroke', {
              x: fingerX, y: fingerY,
              color: currentColor, thickness: currentThickness,
              glow: currentGlow, brushType: currentBrush,
            });
            isDrawing = true;
          } else {
            addPoint(fingerX, fingerY);
            recordAction('addPoint', { x: fingerX, y: fingerY });
          }
          spawnParticles(fingerX, fingerY, currentColor);
          break;

        case 'erase':
          eraseAt(fingerX, fingerY);
          break;

        case 'move':
          if (!isGrabbing) {
            isGrabbing = tryGrab(fingerX, fingerY);
          } else {
            moveGrab(fingerX, fingerY);
          }
          break;

        case 'colorPicker':
          handleColorPickerGesture(fingerX);
          break;

        case 'resize':
          handleResizeGesture(landmarks);
          break;

        case 'undo':
          if (performance.now() - undoGestureThrottle > 1000) {
            undo();
            recordAction('undo', {});
            undoGestureThrottle = performance.now();
            showToast('Undo!');
          }
          break;

        case 'idle':
        default:
          break;
      }
    }
  }

  // Check for recognized shapes on last stroke
  const allStrokes = getStrokes();
  if (allStrokes.length > 0) {
    const last = allStrokes[allStrokes.length - 1];
    if (last.isShape && last.shapeType && !last._badgeShown) {
      showShapeBadge(last.shapeType);
      last._badgeShown = true;
    }
  }

  // Render annotation background if active
  if (isAnnotating()) {
    renderAnnotationBackground(drawCtx, drawCanvas.width, drawCanvas.height);
  }

  // Render drawing
  render(drawCtx, drawCanvas.width, drawCanvas.height);

  // AI Drawing Recognition (check periodically)
  const allStrokesForAI = getStrokes();
  if (allStrokesForAI.length > 0 && !isDrawing) {
    const recognition = recognizeDrawing(allStrokesForAI);
    if (recognition && aiRecogBadge) {
      aiRecogBadge.textContent = `AI: ${recognition.name} (${Math.round(recognition.confidence * 100)}%)`;
      aiRecogBadge.classList.remove('hidden');
    }
  } else if (allStrokesForAI.length === 0 && aiRecogBadge) {
    aiRecogBadge.classList.add('hidden');
  }

  // Render UI layer (cursor + optional skeleton)
  uiCtx.clearRect(0, 0, uiCanvas.width, uiCanvas.height);
  if (landmarks) {
    if (showSkeleton) {
      drawHandSkeleton(uiCtx, landmarks, uiCanvas.width, uiCanvas.height);
    }
    drawCursor(uiCtx, fingerX, fingerY, gesture);
  }

  // Render presentation overlay
  if (isPresenting()) {
    renderPresentation(uiCtx, uiCanvas.width, uiCanvas.height);
  }

  // Render music overlay
  if (isMusicMode()) {
    renderMusic(uiCtx, uiCanvas.width, uiCanvas.height, landmarks);
  }

  // Render compound command indicator
  if (getPendingCommand() && landmarks) {
    renderCompoundIndicator(uiCtx, fingerX, fingerY);
  }

  // Draw symmetry axis guides
  if (getSymmetryMode() !== 'off') {
    drawSymmetryGuides(uiCtx, uiCanvas.width, uiCanvas.height);
  }

  requestAnimationFrame(loop);
}

function drawCursor(ctx, x, y, gesture) {
  ctx.save();

  const colors = {
    draw: currentColor,
    erase: '#FF4444',
    move: '#FFCC00',
    idle: '#666666',
    colorPicker: '#FFFFFF',
    undo: '#00FF66',
    resize: '#FFA500',
  };
  const radius = gesture === 'erase' ? 28 : 12;
  const color = colors[gesture] || '#666';

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (gesture === 'draw') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Color picker: show color preview ring
  if (gesture === 'colorPicker') {
    ctx.lineWidth = 4;
    ctx.strokeStyle = currentColor;
    ctx.shadowColor = currentColor;
    ctx.shadowBlur = 15;
    ctx.beginPath();
    ctx.arc(x, y, 20, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Resize: show size preview circle that reflects current thickness
  if (gesture === 'resize') {
    const previewRadius = currentThickness / 2;
    // Outer ring at brush size
    ctx.lineWidth = 2;
    ctx.strokeStyle = currentColor;
    ctx.shadowColor = currentColor;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(previewRadius, 2), 0, Math.PI * 2);
    ctx.stroke();

    // Semi-transparent fill preview
    ctx.fillStyle = currentColor;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(previewRadius, 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;

    // Thickness label above the preview
    ctx.font = '600 13px Inter, sans-serif';
    ctx.fillStyle = '#FFA500';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 4;
    ctx.textAlign = 'center';
    ctx.fillText(`${currentThickness}px`, x, y - Math.max(previewRadius, 12) - 10);
  }

  ctx.restore();
}

function drawSymmetryGuides(ctx, w, h) {
  const mode = getSymmetryMode();
  ctx.save();
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;

  if (mode === '2-axis' || mode === '4-axis' || mode === 'radial') {
    // Vertical center line
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
  }

  if (mode === '4-axis' || mode === 'radial') {
    // Horizontal center line
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
  }

  if (mode === 'radial') {
    // Diagonal lines
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, h);
    ctx.moveTo(w, 0);
    ctx.lineTo(0, h);
    ctx.stroke();
  }

  ctx.restore();
}

// ===== Init =====
async function init() {
  try {
    await startCamera();
    await initHandTracker();

    loadingScreen.classList.add('hidden');
    onboardingModal.classList.remove('hidden');

    startBtn.addEventListener('click', () => {
      onboardingModal.classList.add('hidden');
      running = true;
      requestAnimationFrame(loop);
    });
  } catch (err) {
    console.error('Initialization failed:', err);
    document.querySelector('.loader-text').textContent =
      'Failed to initialize. Please allow camera access and reload.';
  }
}

init();
