// Media Controller Mode: dedicated gesture HUD for controlling media playback.
// Gestures → media keys via bridge. Visual feedback on screen.

import { sendKey, isBridgeConnected } from './bridge.js';

let active = false;
let lastAction = '';
let lastActionTime = 0;
let volumeLevel = 50; // visual only
let volumeChangeAccum = 0;

// Gesture → action mapping
const ACTIONS = {
  draw: 'playPause',     // point = toggle play/pause
  erase: 'volumeDown',   // open palm sweep down = volume down
  move: 'volumeUp',      // pinch = volume up
  colorPicker: 'next',   // peace sign = next track
  undo: 'prev',          // thumbs up = previous track
  idle: null,             // fist = do nothing
};

const ACTION_KEYS = {
  playPause: 'playpause',
  volumeUp: 'volumeup',
  volumeDown: 'volumedown',
  next: 'nexttrack',
  prev: 'prevtrack',
  mute: 'volumemute',
};

const ACTION_LABELS = {
  playPause: 'Play / Pause',
  volumeUp: 'Volume Up',
  volumeDown: 'Volume Down',
  next: 'Next Track',
  prev: 'Previous Track',
  mute: 'Mute',
};

const ACTION_ICONS = {
  playPause: '\u23EF',
  volumeUp: '\uD83D\uDD0A',
  volumeDown: '\uD83D\uDD09',
  next: '\u23ED',
  prev: '\u23EE',
  mute: '\uD83D\uDD07',
};

// Cooldowns per action
const COOLDOWNS = {
  playPause: 1000,
  volumeUp: 200,
  volumeDown: 200,
  next: 1200,
  prev: 1200,
  mute: 1000,
};

let actionCooldowns = {};

export function isMediaControlActive() { return active; }

export function startMediaControl() {
  active = true;
  lastAction = '';
  actionCooldowns = {};
  volumeLevel = 50;
}

export function stopMediaControl() {
  active = false;
}

/**
 * Process one frame. Returns action taken (or null).
 */
export function processMediaFrame(gesture, landmarks) {
  if (!active || !landmarks) return null;

  const actionName = ACTIONS[gesture];
  if (!actionName) return null;

  const now = performance.now();
  const cooldown = COOLDOWNS[actionName] || 500;
  const lastTime = actionCooldowns[actionName] || 0;

  if (now - lastTime < cooldown) return null;

  // Execute
  if (isBridgeConnected()) {
    const key = ACTION_KEYS[actionName];
    if (key) sendKey(key);
  }

  actionCooldowns[actionName] = now;
  lastAction = actionName;
  lastActionTime = now;

  // Visual volume tracking
  if (actionName === 'volumeUp') {
    volumeLevel = Math.min(100, volumeLevel + 5);
  } else if (actionName === 'volumeDown') {
    volumeLevel = Math.max(0, volumeLevel - 5);
  }

  return actionName;
}

/**
 * Render media controller HUD on the UI canvas.
 */
export function renderMediaController(ctx, w, h) {
  if (!active) return;

  ctx.save();

  // Center HUD background
  const hudW = 280;
  const hudH = 160;
  const hudX = (w - hudW) / 2;
  const hudY = h - hudH - 40;

  ctx.fillStyle = 'rgba(10, 10, 20, 0.7)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(hudX, hudY, hudW, hudH, 16);
  ctx.fill();
  ctx.stroke();

  // Title
  ctx.fillStyle = 'rgba(0, 255, 255, 0.9)';
  ctx.font = '600 13px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MEDIA CONTROLLER', w / 2, hudY + 24);

  // Current action display (big icon)
  const timeSinceAction = performance.now() - lastActionTime;
  if (lastAction && timeSinceAction < 2000) {
    const fadeAlpha = Math.max(0, 1 - timeSinceAction / 2000);
    ctx.globalAlpha = fadeAlpha;
    ctx.font = '40px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(ACTION_ICONS[lastAction] || '', w / 2, hudY + 70);
    ctx.font = '500 14px Inter, sans-serif';
    ctx.fillStyle = '#00FFFF';
    ctx.fillText(ACTION_LABELS[lastAction] || '', w / 2, hudY + 95);
    ctx.globalAlpha = 1;
  }

  // Volume bar
  const barW = hudW - 40;
  const barH = 6;
  const barX = hudX + 20;
  const barY = hudY + hudH - 30;

  // Background
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 3);
  ctx.fill();

  // Fill
  const fillW = (volumeLevel / 100) * barW;
  const gradient = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  gradient.addColorStop(0, '#00FFFF');
  gradient.addColorStop(1, '#FF00FF');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.roundRect(barX, barY, fillW, barH, 3);
  ctx.fill();

  // Volume label
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.font = '500 10px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`VOL ${volumeLevel}%`, barX, barY - 6);

  // Gesture hints at bottom
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.font = '400 9px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Point=Play  Palm=Vol-  Pinch=Vol+  Peace=Next  Thumb=Prev', w / 2, hudY + hudH - 6);

  ctx.restore();
}
