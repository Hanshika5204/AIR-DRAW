// Simple audio feedback using Web Audio API

let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

export function playTone(freq = 440, duration = 0.1, type = 'sine', volume = 0.15) {
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) {
    // Audio not available, silently fail
  }
}

const GESTURE_SOUNDS = {
  draw: () => playTone(660, 0.08, 'sine'),
  erase: () => playTone(330, 0.12, 'triangle'),
  move: () => playTone(520, 0.1, 'sine'),
  idle: () => playTone(220, 0.06, 'sine', 0.08),
};

export function playGestureSound(gesture) {
  if (GESTURE_SOUNDS[gesture]) {
    GESTURE_SOUNDS[gesture]();
  }
}

export function playUISound() {
  playTone(880, 0.06, 'sine', 0.1);
}
