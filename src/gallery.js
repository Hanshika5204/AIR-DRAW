// Gallery module: save/load/delete/rename drawings with localStorage persistence

const STORAGE_KEY = 'airDraw_gallery';
const MAX_STORAGE_BYTES = 5 * 1024 * 1024; // ~5MB localStorage limit

function getDrawings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveDrawings(drawings) {
  const json = JSON.stringify(drawings);
  const bytes = new Blob([json]).size;
  if (bytes > MAX_STORAGE_BYTES * 0.9) {
    throw new Error('Storage nearly full. Delete some drawings to free space.');
  }
  try {
    localStorage.setItem(STORAGE_KEY, json);
  } catch (e) {
    throw new Error('Storage full. Delete some drawings to free space.');
  }
}

function generateThumbnail(canvas, maxWidth = 300) {
  const aspect = canvas.height / canvas.width;
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = maxWidth;
  thumbCanvas.height = Math.round(maxWidth * aspect);
  const ctx = thumbCanvas.getContext('2d');
  ctx.fillStyle = '#0a0a0f';
  ctx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
  ctx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  return thumbCanvas.toDataURL('image/png', 0.7);
}

function serializeStrokes(strokes) {
  return strokes.map((s) => ({
    points: s.points,
    color: s.color,
    thickness: s.thickness,
    glow: s.glow,
    brushType: s.brushType,
    isShape: s.isShape,
    shapeType: s.shapeType || null,
    // shapeRender is a function and cannot be serialized; it will be null on load
  }));
}

function deserializeStrokes(data) {
  return data.map((s) => ({
    ...s,
    shapeRender: null, // functions can't be restored from JSON
  }));
}

export function listDrawings() {
  return getDrawings().map((d) => ({
    id: d.id,
    name: d.name,
    date: d.date,
    thumbnail: d.thumbnail,
  }));
}

export function saveDrawing(name, strokes, canvas) {
  const drawings = getDrawings();
  const entry = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: name || `Drawing ${drawings.length + 1}`,
    date: new Date().toISOString(),
    thumbnail: generateThumbnail(canvas),
    strokes: serializeStrokes(strokes),
  };
  drawings.unshift(entry);
  saveDrawings(drawings);
  return entry;
}

export function loadDrawing(id) {
  const drawings = getDrawings();
  const entry = drawings.find((d) => d.id === id);
  if (!entry) return null;
  return deserializeStrokes(entry.strokes);
}

export function deleteDrawing(id) {
  const drawings = getDrawings();
  const filtered = drawings.filter((d) => d.id !== id);
  saveDrawings(filtered);
}

export function renameDrawing(id, newName) {
  const drawings = getDrawings();
  const entry = drawings.find((d) => d.id === id);
  if (entry) {
    entry.name = newName;
    saveDrawings(drawings);
  }
}

export function getStorageUsage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || '';
    const bytes = new Blob([raw]).size;
    return { bytes, maxBytes: MAX_STORAGE_BYTES, percent: Math.round((bytes / MAX_STORAGE_BYTES) * 100) };
  } catch {
    return { bytes: 0, maxBytes: MAX_STORAGE_BYTES, percent: 0 };
  }
}

// ===== Gallery Modal UI =====

let modalEl = null;

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function openGalleryModal({ getStrokes, getCanvas, onLoad, showToast }) {
  if (modalEl) return; // already open

  const drawings = listDrawings();
  const usage = getStorageUsage();

  modalEl = document.createElement('div');
  modalEl.className = 'modal gallery-modal';
  modalEl.innerHTML = `
    <div class="modal-backdrop gallery-backdrop"></div>
    <div class="modal-content gallery-content">
      <button class="gallery-close" title="Close">&times;</button>
      <h2>Gallery</h2>
      <p class="modal-subtitle">Save and manage your drawings</p>

      <div class="gallery-top-actions">
        <button class="btn-primary gallery-save-btn">Save Current Drawing</button>
      </div>

      ${usage.percent > 75 ? `<div class="gallery-storage-warn">Storage ${usage.percent}% full (${(usage.bytes / 1024).toFixed(0)} KB / ${(usage.maxBytes / 1024).toFixed(0)} KB)</div>` : ''}

      <div class="gallery-grid" id="gallery-grid">
        ${drawings.length === 0
          ? '<div class="gallery-empty">No saved drawings yet. Save your current work to get started!</div>'
          : drawings.map((d) => `
            <div class="gallery-card" data-id="${d.id}">
              <div class="gallery-thumb-wrap">
                <img class="gallery-thumb" src="${d.thumbnail}" alt="${d.name}" />
              </div>
              <div class="gallery-card-info">
                <span class="gallery-card-name" data-id="${d.id}" title="Click to rename">${d.name}</span>
                <span class="gallery-card-date">${formatDate(d.date)}</span>
              </div>
              <div class="gallery-card-actions">
                <button class="gallery-load-btn" data-id="${d.id}" title="Load">Load</button>
                <button class="gallery-delete-btn" data-id="${d.id}" title="Delete">Delete</button>
              </div>
            </div>
          `).join('')
        }
      </div>
    </div>
  `;

  document.body.appendChild(modalEl);

  // Force reflow then show
  requestAnimationFrame(() => modalEl.classList.add('visible'));

  // Close handlers
  const close = () => {
    modalEl.classList.remove('visible');
    setTimeout(() => {
      modalEl.remove();
      modalEl = null;
    }, 300);
  };

  modalEl.querySelector('.gallery-backdrop').addEventListener('click', close);
  modalEl.querySelector('.gallery-close').addEventListener('click', close);

  // Save current
  modalEl.querySelector('.gallery-save-btn').addEventListener('click', () => {
    const strokes = getStrokes();
    if (!strokes || strokes.length === 0) {
      showToast('Nothing to save - draw something first!');
      return;
    }
    const name = prompt('Name your drawing:', `Drawing ${listDrawings().length + 1}`);
    if (name === null) return; // cancelled
    try {
      saveDrawing(name, strokes, getCanvas());
      showToast('Drawing saved!');
      close();
    } catch (e) {
      showToast(e.message);
    }
  });

  // Load buttons
  modalEl.querySelectorAll('.gallery-load-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const strokes = loadDrawing(id);
      if (strokes) {
        onLoad(strokes);
        showToast('Drawing loaded!');
        close();
      }
    });
  });

  // Delete buttons
  modalEl.querySelectorAll('.gallery-delete-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      if (!confirm('Delete this drawing? This cannot be undone.')) return;
      deleteDrawing(id);
      showToast('Drawing deleted');
      // Refresh the modal
      close();
      setTimeout(() => openGalleryModal({ getStrokes, getCanvas, onLoad, showToast }), 350);
    });
  });

  // Rename on name click
  modalEl.querySelectorAll('.gallery-card-name').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = el.dataset.id;
      const newName = prompt('Rename drawing:', el.textContent);
      if (newName === null || newName.trim() === '') return;
      renameDrawing(id, newName.trim());
      el.textContent = newName.trim();
      showToast('Drawing renamed');
    });
  });
}
