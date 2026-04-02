// Multiplayer Drawing: real-time collaborative canvas via PeerJS (WebRTC).
// One peer creates a room, others join via room ID in URL hash.

import Peer from 'peerjs';

let peer = null;
let connections = []; // active DataConnections
let roomId = null;
let isHost = false;
let onRemoteStroke = null;
let onPeerCount = null;
let onStatusChange = null;

const ROOM_PREFIX = 'airdraw-';

export function setMultiplayerCallbacks({ onStroke, onPeerCountChange, onStatus }) {
  onRemoteStroke = onStroke;
  onPeerCount = onPeerCountChange;
  onStatusChange = onStatus;
}

function setStatus(status) {
  if (onStatusChange) onStatusChange(status);
}

function updatePeerCount() {
  if (onPeerCount) onPeerCount(connections.length);
}

/**
 * Create a new room (you are the host).
 * @returns {Promise<string>} the room ID
 */
export async function createRoom() {
  const id = ROOM_PREFIX + Math.random().toString(36).slice(2, 8);
  return new Promise((resolve, reject) => {
    peer = new Peer(id);

    peer.on('open', (peerId) => {
      roomId = peerId;
      isHost = true;
      setStatus('hosting');

      // Listen for incoming connections
      peer.on('connection', (conn) => {
        setupConnection(conn);
      });

      resolve(peerId);
    });

    peer.on('error', (err) => {
      console.error('[multiplayer] Peer error:', err);
      setStatus('error');
      reject(err);
    });
  });
}

/**
 * Join an existing room.
 * @param {string} hostId - the room ID to join
 */
export async function joinRoom(hostId) {
  return new Promise((resolve, reject) => {
    peer = new Peer();

    peer.on('open', () => {
      const conn = peer.connect(hostId, { reliable: true });
      conn.on('open', () => {
        roomId = hostId;
        isHost = false;
        setupConnection(conn);
        setStatus('connected');
        resolve();
      });
      conn.on('error', (err) => {
        setStatus('error');
        reject(err);
      });
    });

    peer.on('error', (err) => {
      console.error('[multiplayer] Peer error:', err);
      setStatus('error');
      reject(err);
    });
  });
}

function setupConnection(conn) {
  connections.push(conn);
  updatePeerCount();

  conn.on('data', (data) => {
    handleIncomingData(data, conn);
  });

  conn.on('close', () => {
    connections = connections.filter(c => c !== conn);
    updatePeerCount();
  });

  conn.on('error', () => {
    connections = connections.filter(c => c !== conn);
    updatePeerCount();
  });
}

function handleIncomingData(data, fromConn) {
  if (!data || !data.type) return;

  switch (data.type) {
    case 'stroke':
      // A remote user completed a stroke
      if (onRemoteStroke) onRemoteStroke(data.stroke);
      // If host, relay to all other peers
      if (isHost) {
        broadcast(data, fromConn);
      }
      break;

    case 'strokeStart':
    case 'strokePoint':
    case 'strokeEnd':
      if (onRemoteStroke) onRemoteStroke(data);
      if (isHost) broadcast(data, fromConn);
      break;

    case 'clear':
      if (onRemoteStroke) onRemoteStroke({ type: 'clear' });
      if (isHost) broadcast(data, fromConn);
      break;

    case 'undo':
      if (onRemoteStroke) onRemoteStroke({ type: 'undo' });
      if (isHost) broadcast(data, fromConn);
      break;
  }
}

/**
 * Send data to all connected peers (or through host).
 */
function broadcast(data, excludeConn = null) {
  for (const conn of connections) {
    if (conn !== excludeConn && conn.open) {
      conn.send(data);
    }
  }
}

// ===== Public send methods =====

export function sendStroke(stroke) {
  const msg = {
    type: 'stroke',
    stroke: {
      points: stroke.points,
      color: stroke.color,
      thickness: stroke.thickness,
      glow: stroke.glow,
      brushType: stroke.brushType,
    },
  };
  broadcast(msg);
}

export function sendStrokeStart(x, y, color, thickness, glow, brushType) {
  broadcast({
    type: 'strokeStart',
    x, y, color, thickness, glow, brushType,
  });
}

export function sendStrokePoint(x, y) {
  broadcast({ type: 'strokePoint', x, y });
}

export function sendStrokeEnd() {
  broadcast({ type: 'strokeEnd' });
}

export function sendClear() {
  broadcast({ type: 'clear' });
}

export function sendUndo() {
  broadcast({ type: 'undo' });
}

// ===== Status =====

export function isMultiplayerActive() {
  return peer !== null && connections.length > 0;
}

export function getRoomId() { return roomId; }
export function getIsHost() { return isHost; }
export function getPeerCount() { return connections.length; }

export function disconnect() {
  for (const conn of connections) {
    conn.close();
  }
  connections = [];
  if (peer) {
    peer.destroy();
    peer = null;
  }
  roomId = null;
  isHost = false;
  setStatus('disconnected');
  updatePeerCount();
}

/**
 * Check URL hash for room ID on load.
 * @returns {string|null} room ID if present
 */
export function getRoomFromURL() {
  const hash = window.location.hash.slice(1);
  if (hash.startsWith('room=')) {
    return hash.slice(5);
  }
  return null;
}

export function setRoomInURL(id) {
  window.location.hash = `room=${id}`;
}
