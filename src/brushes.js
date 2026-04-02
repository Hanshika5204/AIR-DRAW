// Advanced brush types: rainbow, spray, calligraphy, neon tube

let rainbowHue = 0;

export const BRUSH_TYPES = ['normal', 'rainbow', 'spray', 'calligraphy', 'neonTube'];

export function renderBrushStroke(ctx, stroke, brushType) {
  if (stroke.points.length < 2) return;

  switch (brushType || stroke.brushType || 'normal') {
    case 'rainbow':
      renderRainbow(ctx, stroke);
      break;
    case 'spray':
      renderSpray(ctx, stroke);
      break;
    case 'calligraphy':
      renderCalligraphy(ctx, stroke);
      break;
    case 'neonTube':
      renderNeonTube(ctx, stroke);
      break;
    default:
      return false; // signal to use default renderer
  }
  return true;
}

function renderRainbow(ctx, stroke) {
  const pts = stroke.points;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 1; i < pts.length; i++) {
    const hue = (i * 3) % 360;
    const color = `hsl(${hue}, 100%, 55%)`;
    const thickness = pts[i].pressure || stroke.thickness;

    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.shadowColor = color;
    ctx.shadowBlur = (stroke.glow / 100) * 20;

    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

function renderSpray(ctx, stroke) {
  const pts = stroke.points;
  const density = Math.max(10, stroke.thickness * 3);
  const radius = stroke.thickness * 2;

  for (const p of pts) {
    for (let i = 0; i < density; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      const x = p.x + Math.cos(angle) * r;
      const y = p.y + Math.sin(angle) * r;
      const size = Math.random() * 1.5 + 0.5;

      ctx.globalAlpha = Math.random() * 0.6 + 0.2;
      ctx.fillStyle = stroke.color;
      ctx.shadowColor = stroke.color;
      ctx.shadowBlur = (stroke.glow / 100) * 8;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
}

function renderCalligraphy(ctx, stroke) {
  const pts = stroke.points;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = stroke.color;
  ctx.shadowColor = stroke.color;
  ctx.shadowBlur = (stroke.glow / 100) * 15;

  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    const angle = Math.atan2(dy, dx);

    // Vary width based on direction: horizontal = thick, vertical = thin
    const widthFactor = Math.abs(Math.cos(angle));
    const thickness = (pts[i].pressure || stroke.thickness) * (0.3 + widthFactor * 0.9);

    ctx.lineWidth = Math.max(1, thickness);
    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

function renderNeonTube(ctx, stroke) {
  const pts = stroke.points;
  if (pts.length < 2) return;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer glow (wide, faint)
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.thickness * 3;
  ctx.globalAlpha = 0.15;
  ctx.shadowColor = stroke.color;
  ctx.shadowBlur = 40;
  drawSmoothPath(ctx, pts);

  // Middle glow
  ctx.lineWidth = stroke.thickness * 1.8;
  ctx.globalAlpha = 0.3;
  ctx.shadowBlur = 20;
  drawSmoothPath(ctx, pts);

  // Core (bright, thin)
  ctx.lineWidth = stroke.thickness * 0.6;
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#ffffff';
  ctx.shadowColor = stroke.color;
  ctx.shadowBlur = 15;
  drawSmoothPath(ctx, pts);

  // Reset
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
}

function drawSmoothPath(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const xc = (points[i].x + points[i + 1].x) / 2;
    const yc = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

export function getNextRainbowHue() {
  rainbowHue = (rainbowHue + 2) % 360;
  return rainbowHue;
}
