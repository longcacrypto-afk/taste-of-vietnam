// =============================================================================
// 1080×1920 (9:16) Viral Story Card PNG Exporter (Pure HTML5 Canvas)
// Used across Fortune Sticks, Blind Box, Taste Match, Streak Milestones & Fridge Survival
// Zero external dependencies, works offline/mobile, supports Web Share API File share + Download.
// =============================================================================

export interface StoryCardSpec {
  eyebrow: string;
  badgeText?: string;
  emoji?: string;
  bigNumber?: string;
  headline: string;
  subline?: string;
  quote?: string;
  bullets?: string[];
  accentColor?: string;
  ctaLine?: string;
  filename: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

export async function renderStoryCardBlob(spec: StoryCardSpec): Promise<Blob> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ tạo ảnh Story');

  const accent = spec.accentColor || '#E8452C';

  // 1. Atmospheric Deep-Roast Culinary Background
  const bgGrad = ctx.createLinearGradient(0, 0, W * 0.6, H);
  bgGrad.addColorStop(0, '#18120F');
  bgGrad.addColorStop(0.5, '#251B16');
  bgGrad.addColorStop(1, '#140F0C');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Ambient warm culinary glows
  const g1 = ctx.createRadialGradient(W * 0.5, H * 0.16, 40, W * 0.5, H * 0.16, 620);
  g1.addColorStop(0, 'rgba(232, 69, 44, 0.34)');
  g1.addColorStop(1, 'rgba(232, 69, 44, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(W * 0.85, H * 0.8, 30, W * 0.85, H * 0.8, 520);
  g2.addColorStop(0, 'rgba(46, 125, 82, 0.25)');
  g2.addColorStop(1, 'rgba(46, 125, 82, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative border frame
  drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 56);
  ctx.strokeStyle = 'rgba(250, 245, 238, 0.12)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 2. Top Brand Pill
  ctx.textAlign = 'center';
  drawRoundedRect(ctx, W / 2 - 220, 118, 440, 74, 37);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = '700 30px "Inter", system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#FAF5EE';
  ctx.fillText('🍜  TASTE OF VIETNAM', W / 2, 166);

  // 3. Eyebrow
  let y = 278;
  ctx.font = '700 28px "Inter", system-ui, sans-serif';
  ctx.fillStyle = '#F59E0B';
  ctx.fillText(spec.eyebrow.toUpperCase(), W / 2, y);
  y += 66;

  // 4. Optional Badge Pill
  if (spec.badgeText) {
    ctx.font = '700 32px "Inter", system-ui, sans-serif';
    const bw = Math.min(760, Math.max(280, ctx.measureText(spec.badgeText).width + 88));
    drawRoundedRect(ctx, (W - bw) / 2, y - 42, bw, 76, 38);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(spec.badgeText, W / 2, y + 8);
    y += 116;
  }

  // 5. Centerpiece Hero Card
  const cardX = 88;
  const cardW = W - 176;
  const cardY = y;
  const cardH = 1040;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 48);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(250, 245, 238, 0.14)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  let cy = cardY + 130;

  if (spec.emoji) {
    ctx.font = '128px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.fillText(spec.emoji, W / 2, cy + 20);
    cy += 110;
  }

  if (spec.bigNumber) {
    ctx.font = '800 132px "Georgia", serif';
    ctx.fillStyle = '#FDBA74';
    ctx.fillText(spec.bigNumber, W / 2, cy + 72);
    cy += 130;
  }

  // Headline
  ctx.font = '800 62px "Georgia", "Times New Roman", serif';
  ctx.fillStyle = '#FAF5EE';
  const headLines = wrapText(ctx, spec.headline, cardW - 110, 3);
  for (const hl of headLines) {
    ctx.fillText(hl, W / 2, cy + 44);
    cy += 78;
  }

  // Subline
  if (spec.subline) {
    cy += 16;
    ctx.font = '500 34px "Inter", system-ui, sans-serif';
    ctx.fillStyle = '#D6C9BC';
    const subLines = wrapText(ctx, spec.subline, cardW - 120, 2);
    for (const sl of subLines) {
      ctx.fillText(sl, W / 2, cy + 28);
      cy += 48;
    }
  }

  // Quote box
  if (spec.quote) {
    cy += 34;
    ctx.font = 'italic 500 32px "Georgia", serif';
    const qLines = wrapText(ctx, `“${spec.quote}”`, cardW - 160, 4);
    const qh = qLines.length * 46 + 48;
    drawRoundedRect(ctx, cardX + 48, cy, cardW - 96, qh, 28);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#FEF3C7';
    let qy = cy + 52;
    for (const ql of qLines) {
      ctx.fillText(ql, W / 2, qy);
      qy += 46;
    }
    cy += qh + 24;
  }

  // Bullets (e.g., 3 shared dishes or fridge ingredients)
  if (spec.bullets && spec.bullets.length > 0) {
    cy += 18;
    ctx.textAlign = 'left';
    for (const b of spec.bullets.slice(0, 3)) {
      if (cy + 74 > cardY + cardH - 36) break;
      drawRoundedRect(ctx, cardX + 52, cy, cardW - 104, 68, 22);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.font = '600 29px "Inter", system-ui, sans-serif';
      ctx.fillStyle = '#FAF5EE';
      const trimmed = b.length > 42 ? `${b.slice(0, 41)}…` : b;
      ctx.fillText(`✦  ${trimmed}`, cardX + 84, cy + 44);
      cy += 84;
    }
    ctx.textAlign = 'center';
  }

  // 6. Footer Viral CTA Pill
  const footY = H - 236;
  drawRoundedRect(ctx, 120, footY, W - 240, 118, 59);
  ctx.fillStyle = '#FAF5EE';
  ctx.fill();
  ctx.font = '800 32px "Inter", system-ui, sans-serif';
  ctx.fillStyle = '#18120F';
  ctx.fillText(spec.ctaLine || 'Thử ngay với Măm AI · Hôm nay ăn gì?', W / 2, footY + 54);
  ctx.font = '600 24px "Inter", system-ui, sans-serif';
  ctx.fillStyle = '#B84323';
  const host = typeof window !== 'undefined' ? window.location.host : 'taste-of-vietnam.onrender.com';
  ctx.fillText(`${host}/gioi-thieu`, W / 2, footY + 92);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Không thể xuất ảnh PNG'));
    }, 'image/png', 0.95);
  });
}

export async function exportOrShareStoryCard(spec: StoryCardSpec): Promise<'shared' | 'downloaded'> {
  const blob = await renderStoryCardBlob(spec);
  const file = new File([blob], spec.filename.endsWith('.png') ? spec.filename : `${spec.filename}.png`, { type: 'image/png' });

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const canShareFiles = typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShareFiles) {
        await navigator.share({
          title: spec.headline,
          text: `${spec.headline} — Taste of Vietnam`,
          files: [file],
        });
        return 'shared';
      }
    } catch {
      /* fallback to download */
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'downloaded';
}
