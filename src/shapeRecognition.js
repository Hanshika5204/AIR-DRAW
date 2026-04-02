// Shape recognition: detect circles, rectangles, lines, triangles, arrows
// Uses geometric heuristics (no ML needed)

export function recognizeShape(points) {
  if (points.length < 5) return null;

  const simplified = douglasPeucker(points, 3);
  const isClosed = isClosedShape(points);

  // Try line first (simplest)
  const lineResult = detectLine(points, simplified);
  if (lineResult) return lineResult;

  // Must be closed for shapes
  if (!isClosed) return null;

  // Try circle
  const circleResult = detectCircle(points);
  if (circleResult) return circleResult;

  // Try rectangle
  const rectResult = detectRectangle(simplified);
  if (rectResult) return rectResult;

  // Try triangle
  const triResult = detectTriangle(simplified);
  if (triResult) return triResult;

  return null;
}

function isClosedShape(points) {
  const first = points[0];
  const last = points[points.length - 1];
  const dist = Math.sqrt((first.x - last.x) ** 2 + (first.y - last.y) ** 2);
  const totalLength = getPathLength(points);
  return dist < totalLength * 0.15;
}

function getPathLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.sqrt(
      (points[i].x - points[i - 1].x) ** 2 +
      (points[i].y - points[i - 1].y) ** 2
    );
  }
  return len;
}

function detectLine(points, simplified) {
  if (simplified.length > 4) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const directDist = Math.sqrt((first.x - last.x) ** 2 + (first.y - last.y) ** 2);
  const pathLen = getPathLength(points);

  if (directDist < 30) return null; // too short
  if (pathLen / directDist < 1.15) {
    return {
      type: 'line',
      render: (ctx, color, thickness, glow) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = thickness;
        ctx.lineCap = 'round';
        ctx.shadowColor = color;
        ctx.shadowBlur = (glow / 100) * 30;
        ctx.beginPath();
        ctx.moveTo(first.x, first.y);
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
        ctx.shadowBlur = 0;
      },
    };
  }
  return null;
}

function detectCircle(points) {
  // Calculate centroid
  let cx = 0, cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= points.length;
  cy /= points.length;

  // Calculate average radius and variance
  let totalR = 0;
  const radii = [];
  for (const p of points) {
    const r = Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2);
    radii.push(r);
    totalR += r;
  }
  const avgR = totalR / points.length;

  if (avgR < 15) return null; // too small

  let variance = 0;
  for (const r of radii) {
    variance += (r - avgR) ** 2;
  }
  variance /= radii.length;
  const stdDev = Math.sqrt(variance);
  const coefficient = stdDev / avgR;

  // Low coefficient of variation = circle
  if (coefficient < 0.2) {
    return {
      type: 'circle',
      render: (ctx, color, thickness, glow) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = thickness;
        ctx.lineCap = 'round';
        ctx.shadowColor = color;
        ctx.shadowBlur = (glow / 100) * 30;
        ctx.beginPath();
        ctx.arc(cx, cy, avgR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
      },
    };
  }
  return null;
}

function detectRectangle(simplified) {
  // Need roughly 4 corners + closing point
  const corners = simplified.filter((_, i) => i > 0 && i < simplified.length - 1);
  if (corners.length < 3 || corners.length > 6) return null;

  // Use bounding box approach
  const allPts = simplified;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of allPts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }

  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 20 || h < 20) return null;

  // Check if points lie close to the bounding box edges
  let onEdge = 0;
  for (const p of allPts) {
    const distToLeft = Math.abs(p.x - minX);
    const distToRight = Math.abs(p.x - maxX);
    const distToTop = Math.abs(p.y - minY);
    const distToBottom = Math.abs(p.y - maxY);
    const minDist = Math.min(distToLeft, distToRight, distToTop, distToBottom);
    if (minDist < Math.max(w, h) * 0.15) onEdge++;
  }

  if (onEdge / allPts.length > 0.7) {
    return {
      type: 'rectangle',
      render: (ctx, color, thickness, glow) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = thickness;
        ctx.lineJoin = 'miter';
        ctx.shadowColor = color;
        ctx.shadowBlur = (glow / 100) * 30;
        ctx.beginPath();
        ctx.rect(minX, minY, w, h);
        ctx.stroke();
        ctx.shadowBlur = 0;
      },
    };
  }
  return null;
}

function detectTriangle(simplified) {
  if (simplified.length < 4 || simplified.length > 6) return null;

  // Find 3 most extreme points
  const pts = [...simplified];
  if (pts.length > 4) return null; // 3 corners + close = 4 points max

  const corners = pts.slice(0, 3);
  if (corners.length < 3) return null;

  // Check angles are reasonable (not too flat)
  const angles = [];
  for (let i = 0; i < 3; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 3];
    const c = corners[(i + 2) % 3];
    const angle = getAngle(a, b, c);
    angles.push(angle);
  }

  const allReasonable = angles.every((a) => a > 15 && a < 150);
  if (!allReasonable) return null;

  return {
    type: 'triangle',
    render: (ctx, color, thickness, glow) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = thickness;
      ctx.lineJoin = 'miter';
      ctx.shadowColor = color;
      ctx.shadowBlur = (glow / 100) * 30;
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      ctx.lineTo(corners[1].x, corners[1].y);
      ctx.lineTo(corners[2].x, corners[2].y);
      ctx.closePath();
      ctx.stroke();
      ctx.shadowBlur = 0;
    },
  };
}

function getAngle(a, b, c) {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const magAB = Math.sqrt(ab.x ** 2 + ab.y ** 2);
  const magCB = Math.sqrt(cb.x ** 2 + cb.y ** 2);
  if (magAB === 0 || magCB === 0) return 0;
  const cos = Math.max(-1, Math.min(1, dot / (magAB * magCB)));
  return (Math.acos(cos) * 180) / Math.PI;
}

// Douglas-Peucker line simplification
function douglasPeucker(points, epsilon) {
  if (points.length <= 2) return [...points];

  let maxDist = 0;
  let maxIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const dist = perpendicularDist(points[i], first, last);
    if (dist > maxDist) {
      maxDist = dist;
      maxIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = douglasPeucker(points.slice(0, maxIdx + 1), epsilon);
    const right = douglasPeucker(points.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [first, last];
}

function perpendicularDist(point, lineStart, lineEnd) {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.sqrt((point.x - lineStart.x) ** 2 + (point.y - lineStart.y) ** 2);
  const t = Math.max(0, Math.min(1, ((point.x - lineStart.x) * dx + (point.y - lineStart.y) * dy) / lenSq));
  const projX = lineStart.x + t * dx;
  const projY = lineStart.y + t * dy;
  return Math.sqrt((point.x - projX) ** 2 + (point.y - projY) ** 2);
}
