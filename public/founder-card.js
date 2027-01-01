import { CITY_COUNT } from '/city-count.js';

export function founderCard(canvas, name, number) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#12100e'); bg.addColorStop(1, '#050608');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(width - 60, 40, 10, width - 60, 40, 380);
  glow.addColorStop(0, 'rgba(255,122,26,.55)'); glow.addColorStop(1, 'rgba(255,122,26,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
  const edge = ctx.createLinearGradient(0, 0, width, 0);
  edge.addColorStop(0, '#ffb15c'); edge.addColorStop(1, '#e8560c');
  ctx.strokeStyle = edge; ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, width - 32, height - 32);
  /* #94 the seal: a ring and a V, the brand's own initial. The card is drawn at 680x314 and the passport panel shows it at
     about 305px wide, so everything here is sized for that half scale rather than for the drawing. A drawing of the Hub
     spire was tried twice and read as an antenna at 60px; a letter survives the size. */
  const cx = 600, cy = 150, R = 58;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  const sg = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  sg.addColorStop(0, '#ffc07a'); sg.addColorStop(1, '#e8560c');
  ctx.strokeStyle = sg; ctx.lineWidth = 6; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, R - 11, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,154,69,.30)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R - 6, 0, Math.PI * 2); ctx.clip();
  const vg = ctx.createLinearGradient(cx - 30, cy - 34, cx + 30, cy + 34);
  vg.addColorStop(0, '#ffd0a0'); vg.addColorStop(1, '#ff8a2e');
  ctx.fillStyle = vg; ctx.font = 'bold 74px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('V', cx, cy + 3);
  ctx.restore(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ff9a45'; ctx.font = 'bold 28px sans-serif';
  ctx.fillText('VAGRO  /  EXPLORER PASSPORT', 44, 70);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 74px sans-serif';
  ctx.fillText('Founder #' + number, 42, 178, 400);
  ctx.fillStyle = '#ffd2ad'; ctx.font = '600 36px sans-serif';
  ctx.fillText(name, 44, 240, 470);
  const rule = ctx.createLinearGradient(44, 0, 340, 0);
  rule.addColorStop(0, '#ff9a45'); rule.addColorStop(1, 'rgba(255,154,69,0)');
  ctx.fillStyle = rule; ctx.fillRect(44, 254, 296, 3);
  ctx.fillStyle = 'rgba(255,210,173,.95)'; ctx.font = '28px sans-serif';
  /* #1624 the number comes from city-count.js, the same constant the landing share line and the tests use. It was a literal 37 and
     the world has 40 cities: a share card that undercounts the world is the first thing a stranger reads about it. */
  ctx.fillText(CITY_COUNT + ' cities, one world', 44, 289);
  ctx.fillStyle = '#ff9a45'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('vagro.xyz', width - 44, 289); ctx.textAlign = 'left';
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(new File([blob], 'vagro-founder-' + number + '.png', { type: 'image/png' }));
    else reject(new Error('Card unavailable'));
  }, 'image/png'));
}

export async function shareFounderCard(file) {
  const data = { files: [file] };
  if (navigator.canShare?.(data)) {
    try { await navigator.share(data); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
