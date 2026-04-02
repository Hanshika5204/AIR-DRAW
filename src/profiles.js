// App-Aware Gesture Profiles: auto-switch gesture mappings based on active window.

import { sendKey, sendHotkey, sendScroll, isBridgeConnected } from './bridge.js';

const STORAGE_KEY = 'airDraw_profiles';

// ===== Built-in profiles =====

const BUILTIN_PROFILES = [
  {
    id: 'default',
    name: 'Drawing',
    appMatch: null, // default fallback
    builtin: true,
    gestures: {
      draw: { type: 'draw' },
      erase: { type: 'erase' },
      move: { type: 'move' },
      idle: { type: 'idle' },
      colorPicker: { type: 'colorPicker' },
      undo: { type: 'undo' },
    },
  },
  {
    id: 'browser',
    name: 'Browser',
    appMatch: /chrome|firefox|edge|brave|opera|safari|browser/i,
    builtin: true,
    gestures: {
      draw: { type: 'scroll', params: { direction: 'finger' } }, // finger Y = scroll
      erase: { type: 'bridge', action: 'hotkey', keys: ['alt', 'left'] }, // back
      move: { type: 'bridge', action: 'hotkey', keys: ['ctrl', 'tab'] }, // switch tab
      idle: { type: 'idle' },
      colorPicker: { type: 'bridge', action: 'hotkey', keys: ['ctrl', 'w'] }, // close tab
      undo: { type: 'bridge', action: 'hotkey', keys: ['ctrl', 'z'] },
    },
  },
  {
    id: 'media',
    name: 'Media Player',
    appMatch: /vlc|spotify|music|media|player|itunes|groove|foobar/i,
    builtin: true,
    gestures: {
      draw: { type: 'bridge', action: 'key', key: 'space' }, // play/pause
      erase: { type: 'bridge', action: 'key', key: 'volumedown' },
      move: { type: 'bridge', action: 'key', key: 'volumeup' },
      idle: { type: 'idle' },
      colorPicker: { type: 'bridge', action: 'key', key: 'nexttrack' },
      undo: { type: 'bridge', action: 'key', key: 'prevtrack' },
    },
  },
  {
    id: 'presentation',
    name: 'Presentation',
    appMatch: /powerpoint|slides|keynote|impress|reveal|prezi|present/i,
    builtin: true,
    gestures: {
      draw: { type: 'presentation' }, // laser pointer
      erase: { type: 'bridge', action: 'key', key: 'right' }, // next slide
      move: { type: 'bridge', action: 'key', key: 'left' }, // prev slide
      idle: { type: 'idle' },
      colorPicker: { type: 'bridge', action: 'key', key: 'b' }, // blank screen
      undo: { type: 'bridge', action: 'key', key: 'escape' }, // end
    },
  },
  {
    id: 'vscode',
    name: 'VS Code',
    appMatch: /visual studio code|code - |vscode/i,
    builtin: true,
    gestures: {
      draw: { type: 'scroll', params: { direction: 'finger' } },
      erase: { type: 'bridge', action: 'hotkey', keys: ['ctrl', 'shift', 'p'] }, // command palette
      move: { type: 'bridge', action: 'hotkey', keys: ['ctrl', 'tab'] }, // switch tab
      idle: { type: 'idle' },
      colorPicker: { type: 'bridge', action: 'hotkey', keys: ['ctrl', '`'] }, // terminal
      undo: { type: 'bridge', action: 'hotkey', keys: ['ctrl', 'z'] },
    },
  },
];

let customProfiles = [];
let activeProfile = BUILTIN_PROFILES[0]; // default
let autoSwitchEnabled = true;

// ===== Profile matching =====

export function matchProfile(windowTitle) {
  if (!windowTitle || !autoSwitchEnabled) return activeProfile;

  // Check custom profiles first
  for (const p of customProfiles) {
    if (p.appMatch && new RegExp(p.appMatch, 'i').test(windowTitle)) {
      return p;
    }
  }

  // Then built-in profiles (skip default which has no appMatch)
  for (const p of BUILTIN_PROFILES) {
    if (p.appMatch && p.appMatch.test(windowTitle)) {
      return p;
    }
  }

  return BUILTIN_PROFILES[0]; // default
}

export function getActiveProfile() { return activeProfile; }

export function setActiveProfile(profile) {
  activeProfile = profile;
}

export function setAutoSwitch(enabled) {
  autoSwitchEnabled = enabled;
}

export function isAutoSwitch() { return autoSwitchEnabled; }

// ===== Execute profile action =====

export function executeProfileAction(gesture, fingerX, fingerY, canvasH) {
  const mapping = activeProfile.gestures[gesture];
  if (!mapping) return { type: 'idle' };

  switch (mapping.type) {
    case 'draw':
    case 'erase':
    case 'move':
    case 'idle':
    case 'colorPicker':
    case 'undo':
    case 'presentation':
      // Pass through to normal handler
      return mapping;

    case 'bridge':
      if (isBridgeConnected()) {
        if (mapping.action === 'key') sendKey(mapping.key);
        if (mapping.action === 'hotkey') sendHotkey(mapping.keys);
      }
      return { type: 'bridgeAction', executed: isBridgeConnected() };

    case 'scroll':
      if (isBridgeConnected() && mapping.params?.direction === 'finger') {
        // Map finger Y to scroll: top = scroll up, bottom = scroll down
        const center = canvasH / 2;
        const delta = fingerY - center;
        const amount = Math.round(delta / 50) * -1; // invert: up = positive scroll
        if (Math.abs(amount) > 0) sendScroll(amount);
      }
      return { type: 'scroll' };

    default:
      return { type: 'idle' };
  }
}

// ===== Profile CRUD =====

export function getAllProfiles() {
  return [...BUILTIN_PROFILES, ...customProfiles];
}

export function addCustomProfile(name, appMatch, gestures) {
  const profile = {
    id: Date.now().toString(36),
    name,
    appMatch,
    builtin: false,
    gestures: gestures || { ...BUILTIN_PROFILES[0].gestures },
  };
  customProfiles.push(profile);
  saveProfiles();
  return profile;
}

export function removeCustomProfile(id) {
  customProfiles = customProfiles.filter(p => p.id !== id);
  if (activeProfile.id === id) activeProfile = BUILTIN_PROFILES[0];
  saveProfiles();
}

// ===== Persistence =====

function saveProfiles() {
  try {
    const data = customProfiles.map(p => ({
      ...p,
      appMatch: p.appMatch instanceof RegExp ? p.appMatch.source : p.appMatch,
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {}
}

export function loadProfiles() {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (data) {
      customProfiles = JSON.parse(data).map(p => ({
        ...p,
        appMatch: p.appMatch ? new RegExp(p.appMatch, 'i') : null,
      }));
    }
  } catch (e) {
    customProfiles = [];
  }
}

// Auto-load
loadProfiles();
