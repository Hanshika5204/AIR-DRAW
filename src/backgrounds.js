// Background renderers: plain, grid, dots, gradient

export const BACKGROUND_TYPES = ['plain', 'grid', 'dots', 'gradient'];

export function renderBackground(ctx, width, height, type, color = '#0a0a0f') {
  ctx.clearRect(0, 0, width, height);

  switch (type) {
    case 'grid':
      renderGrid(ctx, width, height, color);
      break;
    case 'dots':
      renderDots(ctx, width, height, color);
      break;
    case 'gradient':
      renderGradient(ctx, width, height);
      break;
    case 'plain':
    default:
      // Plain dark background is handled by CSS
      break;
  }
}

function renderGrid(ctx, width, height, color) {
  const spacing = 40;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;

  ctx.beginPath();
  for (let x = spacing; x < width; x += spacing) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = spacing; y < height; y += spacing) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // Accent lines every 4th
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  for (let x = spacing * 4; x < width; x += spacing * 4) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = spacing * 4; y < height; y += spacing * 4) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
}

function renderDots(ctx, width, height, color) {
  const spacing = 30;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';

  for (let x = spacing; x < width; x += spacing) {
    for (let y = spacing; y < height; y += spacing) {
      ctx.beginPath();
      ctx.arc(x, y, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function renderGradient(ctx, width, height) {
  const gradient = ctx.createRadialGradient(
    width / 2, height / 2, 0,
    width / 2, height / 2, Math.max(width, height) * 0.6
  );
  gradient.addColorStop(0, 'rgba(0, 40, 60, 0.3)');
  gradient.addColorStop(0.5, 'rgba(10, 10, 30, 0.2)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}
