// Voice Commands module using Web Speech API

let recognition = null;
let isListening = false;
let onCommandCallback = null;

const COLOR_MAP = {
  red: '#FF3333',
  blue: '#3388FF',
  green: '#00FF66',
  yellow: '#FFCC00',
  white: '#FFFFFF',
  purple: '#AA55FF',
  pink: '#FF3388',
  orange: '#FF8833',
  cyan: '#00FFFF',
};

const BRUSH_MAP = {
  normal: 'normal',
  rainbow: 'rainbow',
  spray: 'spray',
  calligraphy: 'calligraphy',
  neon: 'neonTube',
};

/**
 * Initialize voice commands.
 * @param {function} onCommand - callback receiving { type, value } objects
 * @returns {boolean} true if speech recognition is supported
 */
export function initVoiceCommands(onCommand) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    return false;
  }

  onCommandCallback = onCommand;

  recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.lang = 'en-US';
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    const last = event.results[event.results.length - 1];
    if (!last.isFinal) return;

    const transcript = last[0].transcript.trim().toLowerCase();
    const command = parseCommand(transcript);
    if (command && onCommandCallback) {
      onCommandCallback(command);
    }
  };

  recognition.onerror = (event) => {
    // 'no-speech' and 'aborted' are expected during normal use
    if (event.error === 'no-speech' || event.error === 'aborted') return;
    console.warn('Speech recognition error:', event.error);
  };

  recognition.onend = () => {
    // Auto-restart if still supposed to be listening
    if (isListening) {
      try {
        recognition.start();
      } catch (e) {
        // Already started, ignore
      }
    }
  };

  return true;
}

function parseCommand(transcript) {
  // Check for "stop recording" first (multi-word)
  if (transcript.includes('stop recording') || transcript.includes('stop record')) {
    return { type: 'stopRecording' };
  }

  // Split into words and check the last meaningful word(s)
  const words = transcript.split(/\s+/);
  const lastWord = words[words.length - 1];

  // Actions
  if (lastWord === 'undo') return { type: 'undo' };
  if (lastWord === 'redo') return { type: 'redo' };
  if (lastWord === 'clear') return { type: 'clear' };
  if (lastWord === 'save') return { type: 'save' };
  if (lastWord === 'bigger' || lastWord === 'larger' || lastWord === 'thicker') return { type: 'bigger' };
  if (lastWord === 'smaller' || lastWord === 'thinner') return { type: 'smaller' };
  if (lastWord === 'record' || lastWord === 'recording') return { type: 'record' };

  // Colors - check last word
  if (COLOR_MAP[lastWord]) return { type: 'color', value: COLOR_MAP[lastWord] };

  // Brushes - check last word
  if (BRUSH_MAP[lastWord]) return { type: 'brush', value: BRUSH_MAP[lastWord] };

  // Compound voice+gesture commands
  if (transcript.includes('pick color') || transcript.includes('eyedrop')) {
    return { type: 'compound', value: 'eyedrop' };
  }
  if (transcript.includes('delete this') || transcript.includes('remove this')) {
    return { type: 'compound', value: 'deleteAt' };
  }
  if (transcript.includes('select')) {
    return { type: 'compound', value: 'selectArea' };
  }

  // Mode switching
  if (lastWord === 'present' || lastWord === 'presentation') return { type: 'present' };
  if (lastWord === 'music') return { type: 'music' };
  if (lastWord === 'piano') return { type: 'piano' };
  if (lastWord === 'drums') return { type: 'drums' };
  if (lastWord === 'theremin') return { type: 'theremin' };

  return null;
}

export function startListening() {
  if (!recognition) return false;
  if (isListening) return true;

  try {
    recognition.start();
    isListening = true;
    return true;
  } catch (e) {
    console.warn('Failed to start speech recognition:', e);
    return false;
  }
}

export function stopListening() {
  if (!recognition) return;
  isListening = false;
  try {
    recognition.stop();
  } catch (e) {
    // Ignore
  }
}

export function getIsListening() {
  return isListening;
}
