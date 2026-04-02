// Air Musical Instrument: Piano, Drums, Theremin
// Tracks per-finger velocity to detect "strikes" and triggers sounds.

let active = false;
let instrument = 'piano'; // 'piano' | 'drums' | 'theremin'
let audioCtx = null;

// Per-finger state (index 0-4 maps to landmarks 4,8,12,16,20)
const FINGER_TIPS = [4, 8, 12, 16, 20]; // thumb, index, middle, ring, pinky
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'];
let prevY = [0, 0, 0, 0, 0];
let prevVelocity = [0, 0, 0, 0, 0];
let lastStrikeTime = [0, 0, 0, 0, 0];
const STRIKE_COOLDOWN = 150; // ms
const STRIKE_VELOCITY_THRESHOLD = 0.012; // normalized Y velocity (downward)

// Visual feedback: active note ripples
let ripples = [];

// Theremin state
let thereminOsc = null;
let thereminGain = null;

// ===== Piano notes =====
const BASE_NOTES = [261.63, 293.66, 329.63, 349.23, 392.00]; // C4, D4, E4, F4, G4
const NOTE_NAMES = ['C', 'D', 'E', 'F', 'G'];

// ===== Drum synthesis =====
function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

function playPianoNote(fingerIdx, octaveShift) {
  const ctx = getAudioCtx();
  const freq = BASE_NOTES[fingerIdx] * Math.pow(2, octaveShift);

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  gain.gain.setValueAtTime(0.3, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.8);

  return NOTE_NAMES[fingerIdx] + (4 + octaveShift);
}

function playDrumHit(fingerIdx) {
  const ctx = getAudioCtx();
  const now = ctx.currentTime;

  // Different drum per finger
  switch (fingerIdx) {
    case 0: // thumb = kick
    case 1: // index = kick
      playKick(ctx, now);
      return 'KICK';
    case 2: // middle = snare
      playSnare(ctx, now);
      return 'SNARE';
    case 3: // ring = hi-hat
      playHiHat(ctx, now);
      return 'HI-HAT';
    case 4: // pinky = cymbal
      playCymbal(ctx, now);
      return 'CYMBAL';
  }
  return '';
}

function playKick(ctx, now) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(150, now);
  osc.frequency.exponentialRampToValueAtTime(40, now + 0.15);
  gain.gain.setValueAtTime(0.8, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.3);
}

function playSnare(ctx, now) {
  // Noise burst
  const bufferSize = ctx.sampleRate * 0.15;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * 0.5;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.5, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1000;
  noise.connect(hp);
  hp.connect(gain);
  gain.connect(ctx.destination);
  noise.start(now);
  noise.stop(now + 0.15);

  // Tone body
  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(180, now);
  oscGain.gain.setValueAtTime(0.3, now);
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.08);
}

function playHiHat(ctx, now) {
  const bufferSize = ctx.sampleRate * 0.06;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * 0.3;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.3, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 5000;
  noise.connect(hp);
  hp.connect(gain);
  gain.connect(ctx.destination);
  noise.start(now);
  noise.stop(now + 0.06);
}

function playCymbal(ctx, now) {
  const bufferSize = ctx.sampleRate * 0.4;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * 0.2;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.25, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 8000;
  bp.Q.value = 0.5;
  noise.connect(bp);
  bp.connect(gain);
  gain.connect(ctx.destination);
  noise.start(now);
  noise.stop(now + 0.4);
}

// ===== Theremin =====
function startTheremin() {
  const ctx = getAudioCtx();
  thereminOsc = ctx.createOscillator();
  thereminGain = ctx.createGain();
  thereminOsc.type = 'sine';
  thereminOsc.frequency.setValueAtTime(440, ctx.currentTime);
  thereminGain.gain.setValueAtTime(0, ctx.currentTime);
  thereminOsc.connect(thereminGain);
  thereminGain.connect(ctx.destination);
  thereminOsc.start();
}

function updateTheremin(normX, normY) {
  if (!thereminOsc || !thereminGain) return;
  const ctx = getAudioCtx();
  // Y = pitch (top=high, bottom=low): 100Hz - 1200Hz
  const freq = 100 + (1 - normY) * 1100;
  // X = volume (left=quiet, right=loud): 0 - 0.4
  const vol = normX * 0.4;
  thereminOsc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.05);
  thereminGain.gain.setTargetAtTime(vol, ctx.currentTime, 0.05);
}

function stopTheremin() {
  if (thereminOsc) {
    thereminOsc.stop();
    thereminOsc = null;
  }
  thereminGain = null;
}

// ===== Public API =====

export function isMusicMode() { return active; }
export function getInstrument() { return instrument; }

export function startMusic(inst = 'piano') {
  active = true;
  instrument = inst;
  prevY = [0, 0, 0, 0, 0];
  prevVelocity = [0, 0, 0, 0, 0];
  lastStrikeTime = [0, 0, 0, 0, 0];
  ripples = [];
  if (instrument === 'theremin') startTheremin();
}

export function stopMusic() {
  active = false;
  if (instrument === 'theremin') stopTheremin();
  ripples = [];
}

export function setInstrument(inst) {
  const wasTheremin = instrument === 'theremin';
  instrument = inst;
  if (wasTheremin && inst !== 'theremin') stopTheremin();
  if (inst === 'theremin' && active) startTheremin();
}

/**
 * Process one frame of landmarks. Returns array of triggered notes.
 */
export function processMusicFrame(landmarks, canvasW, canvasH) {
  if (!active || !landmarks) return [];

  const now = performance.now();
  const triggered = [];

  for (let i = 0; i < 5; i++) {
    const lm = landmarks[FINGER_TIPS[i]];
    const y = lm.y; // normalized 0-1
    const x = 1 - lm.x; // mirror

    const velocity = y - prevY[i]; // positive = moving down
    const screenX = x * canvasW;
    const screenY = y * canvasH;

    if (instrument === 'theremin') {
      // Only use index finger for theremin
      if (i === 1) {
        updateTheremin(x, y);
      }
    } else {
      // Strike detection: downward velocity exceeds threshold
      const isStrike = velocity > STRIKE_VELOCITY_THRESHOLD &&
                       prevVelocity[i] > 0 && // was already moving down
                       now - lastStrikeTime[i] > STRIKE_COOLDOWN;

      if (isStrike) {
        lastStrikeTime[i] = now;
        let label = '';

        if (instrument === 'piano') {
          // Octave shift based on hand X position
          const octaveShift = Math.floor(x * 3) - 1; // -1, 0, 1
          label = playPianoNote(i, octaveShift);
        } else if (instrument === 'drums') {
          label = playDrumHit(i);
        }

        triggered.push({ finger: i, label, x: screenX, y: screenY });

        // Visual ripple
        ripples.push({
          x: screenX,
          y: screenY,
          radius: 0,
          maxRadius: 40,
          opacity: 1,
          label,
          color: ['#FF00FF', '#00FFFF', '#00FF66', '#FFCC00', '#FF3388'][i],
        });
      }
    }

    prevVelocity[i] = velocity;
    prevY[i] = y;
  }

  return triggered;
}

/**
 * Render music visuals on UI canvas.
 */
export function renderMusic(ctx, w, h, landmarks) {
  if (!active) return;

  // Update and render ripples
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.radius += 2;
    r.opacity -= 0.03;

    if (r.opacity <= 0) {
      ripples.splice(i, 1);
      continue;
    }

    ctx.globalAlpha = r.opacity;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2;
    ctx.shadowColor = r.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Note label
    if (r.label) {
      ctx.fillStyle = r.color;
      ctx.font = '600 14px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.label, r.x, r.y - r.radius - 8);
    }
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.textAlign = 'left';

  // Render finger zone indicators
  if (landmarks) {
    for (let i = 0; i < 5; i++) {
      const lm = landmarks[FINGER_TIPS[i]];
      const x = (1 - lm.x) * w;
      const y = lm.y * h;

      ctx.globalAlpha = 0.3;
      ctx.fillStyle = ['#FF00FF', '#00FFFF', '#00FF66', '#FFCC00', '#FF3388'][i];
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Mode badge
  const labels = { piano: 'PIANO', drums: 'DRUMS', theremin: 'THEREMIN' };
  ctx.fillStyle = 'rgba(0, 255, 255, 0.8)';
  ctx.font = '600 12px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`MUSIC: ${labels[instrument] || 'PIANO'}`, w / 2, 18);
  ctx.textAlign = 'left';
}
