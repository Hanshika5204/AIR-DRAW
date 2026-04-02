// WebSocket bridge to companion server for OS-level actions.
// Auto-reconnects with exponential backoff.

let ws = null;
let authToken = '';
let authenticated = false;
let messageHandler = null;
let statusHandler = null;
let reconnectDelay = 1000;
const MAX_RECONNECT_DELAY = 16000;
const WS_URL = 'ws://localhost:9765';

export function setBridgeToken(token) {
  authToken = token;
  // Save to localStorage for persistence
  try { localStorage.setItem('airDraw_bridgeToken', token); } catch (e) {}
}

export function getBridgeToken() {
  if (!authToken) {
    try { authToken = localStorage.getItem('airDraw_bridgeToken') || ''; } catch (e) {}
  }
  return authToken;
}

export function onBridgeMessage(handler) {
  messageHandler = handler;
}

export function onBridgeStatus(handler) {
  statusHandler = handler;
}

function setStatus(status) {
  if (statusHandler) statusHandler(status);
}

export function connectBridge() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }

  const token = getBridgeToken();
  if (!token) {
    setStatus('no-token');
    return;
  }

  setStatus('connecting');

  try {
    ws = new WebSocket(WS_URL);
  } catch (e) {
    setStatus('disconnected');
    scheduleReconnect();
    return;
  }

  ws.onopen = () => {
    // Send auth token
    ws.send(JSON.stringify({ token }));
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);

      if (msg.type === 'auth' && msg.status === 'ok') {
        authenticated = true;
        reconnectDelay = 1000; // reset backoff
        setStatus('connected');
        return;
      }

      if (msg.type === 'error') {
        console.error('[bridge] Server error:', msg.message);
        setStatus('auth-failed');
        authenticated = false;
        return;
      }

      // Forward to handler
      if (messageHandler) messageHandler(msg);
    } catch (e) {}
  };

  ws.onclose = () => {
    authenticated = false;
    setStatus('disconnected');
    scheduleReconnect();
  };

  ws.onerror = () => {
    // onclose will fire after this
  };
}

function scheduleReconnect() {
  setTimeout(() => {
    if (!ws || ws.readyState === WebSocket.CLOSED) {
      connectBridge();
    }
  }, reconnectDelay);
  reconnectDelay = Math.min(reconnectDelay * 2, MAX_RECONNECT_DELAY);
}

export function disconnectBridge() {
  if (ws) {
    ws.close();
    ws = null;
  }
  authenticated = false;
  setStatus('disconnected');
}

export function isBridgeConnected() {
  return authenticated && ws && ws.readyState === WebSocket.OPEN;
}

// ===== Action senders =====

export function sendAction(action) {
  if (!isBridgeConnected()) return false;
  ws.send(JSON.stringify(action));
  return true;
}

export function sendKey(key) {
  return sendAction({ action: 'key', key });
}

export function sendHotkey(keys) {
  return sendAction({ action: 'hotkey', keys });
}

export function sendType(text) {
  return sendAction({ action: 'type', text });
}

export function sendMouseMove(x, y) {
  return sendAction({ action: 'mouse', x, y });
}

export function sendClick(button = 'left') {
  return sendAction({ action: 'click', button });
}

export function sendScroll(amount) {
  return sendAction({ action: 'scroll', amount });
}
