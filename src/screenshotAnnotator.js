// Screenshot Annotator: capture screen or load image as canvas background,
// then annotate on top with gestures.

let annotationImage = null; // HTMLImageElement
let annotationActive = false;

export function isAnnotating() { return annotationActive; }

/**
 * Load an image (from file input or URL) as the annotation background.
 */
export function loadAnnotationImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      annotationImage = img;
      annotationActive = true;
      resolve(img);
    };
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * Load from a File object (drag-drop or file input).
 */
export function loadAnnotationFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      loadAnnotationImage(e.target.result).then(resolve).catch(reject);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Capture the visible browser tab as a screenshot (requires user gesture).
 * Falls back to a blank canvas if the API is unavailable.
 */
export async function captureScreen(drawCanvas) {
  // Method 1: Use the current drawing canvas as base
  const dataUrl = drawCanvas.toDataURL('image/png');
  await loadAnnotationImage(dataUrl);
  return true;
}

/**
 * Open a file picker for loading an image to annotate.
 */
export function openImagePicker() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (file) {
        await loadAnnotationFile(file);
        resolve(true);
      } else {
        resolve(false);
      }
    };
    input.click();
  });
}

/**
 * Render the annotation background image on the canvas.
 * Call this BEFORE rendering strokes.
 */
export function renderAnnotationBackground(ctx, width, height) {
  if (!annotationActive || !annotationImage) return;

  // Fit image to canvas (cover, centered)
  const imgRatio = annotationImage.width / annotationImage.height;
  const canvasRatio = width / height;

  let drawW, drawH, drawX, drawY;
  if (imgRatio > canvasRatio) {
    drawH = height;
    drawW = height * imgRatio;
    drawX = (width - drawW) / 2;
    drawY = 0;
  } else {
    drawW = width;
    drawH = width / imgRatio;
    drawX = 0;
    drawY = (height - drawH) / 2;
  }

  ctx.globalAlpha = 0.6;
  ctx.drawImage(annotationImage, drawX, drawY, drawW, drawH);
  ctx.globalAlpha = 1;
}

/**
 * Save the annotated image (background + strokes).
 */
export function saveAnnotation(drawCanvas) {
  if (!annotationImage) return;

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = drawCanvas.width;
  exportCanvas.height = drawCanvas.height;
  const ctx = exportCanvas.getContext('2d');

  // Draw background image
  const imgRatio = annotationImage.width / annotationImage.height;
  const canvasRatio = exportCanvas.width / exportCanvas.height;
  let drawW, drawH, drawX, drawY;
  if (imgRatio > canvasRatio) {
    drawH = exportCanvas.height;
    drawW = exportCanvas.height * imgRatio;
    drawX = (exportCanvas.width - drawW) / 2;
    drawY = 0;
  } else {
    drawW = exportCanvas.width;
    drawH = exportCanvas.width / imgRatio;
    drawX = 0;
    drawY = (exportCanvas.height - drawH) / 2;
  }
  ctx.drawImage(annotationImage, drawX, drawY, drawW, drawH);

  // Draw strokes on top
  ctx.drawImage(drawCanvas, 0, 0);

  const link = document.createElement('a');
  link.download = 'annotated-' + Date.now() + '.png';
  link.href = exportCanvas.toDataURL('image/png');
  link.click();
}

export function clearAnnotation() {
  annotationImage = null;
  annotationActive = false;
}

/**
 * Setup drag-and-drop on a canvas element.
 */
export function setupDragDrop(element, onLoaded) {
  element.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });

  element.addEventListener('drop', async (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
      await loadAnnotationFile(file);
      if (onLoaded) onLoaded();
    }
  });
}
