// Export module: SVG export + clipboard copy

export function exportSVG(strokes, width, height) {
  let paths = '';

  for (const stroke of strokes) {
    if (stroke.points.length < 2) continue;

    // Build SVG path data
    let d = `M ${stroke.points[0].x} ${stroke.points[0].y}`;
    for (let i = 1; i < stroke.points.length - 1; i++) {
      const xc = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
      const yc = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
      d += ` Q ${stroke.points[i].x} ${stroke.points[i].y} ${xc} ${yc}`;
    }
    const last = stroke.points[stroke.points.length - 1];
    d += ` L ${last.x} ${last.y}`;

    // Glow filter reference
    const filterId = stroke.glow > 0 ? ` filter="url(#glow-${Math.round(stroke.glow)})"` : '';

    paths += `  <path d="${d}" stroke="${stroke.color}" stroke-width="${stroke.thickness}" fill="none" stroke-linecap="round" stroke-linejoin="round"${filterId}/>\n`;
  }

  // Build glow filters
  const glowValues = [...new Set(strokes.filter(s => s.glow > 0).map(s => Math.round(s.glow)))];
  let filters = '';
  for (const glow of glowValues) {
    const blur = (glow / 100) * 30;
    filters += `  <filter id="glow-${glow}" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="${blur}" result="blur"/>
    <feMerge>
      <feMergeNode in="blur"/>
      <feMergeNode in="SourceGraphic"/>
    </feMerge>
  </filter>\n`;
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="#0a0a0f"/>
  <defs>
${filters}  </defs>
${paths}</svg>`;

  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'air-draw-' + Date.now() + '.svg';
  a.click();
  URL.revokeObjectURL(url);
}

export async function copyToClipboard(canvas) {
  try {
    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, 'image/png');
    });
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': blob }),
    ]);
    return true;
  } catch (err) {
    console.error('Failed to copy to clipboard:', err);
    // Fallback: copy data URL as text
    try {
      await navigator.clipboard.writeText(canvas.toDataURL('image/png'));
      return true;
    } catch (e) {
      return false;
    }
  }
}
