/* Postcard: the current view plus a small dark footer strip with the city name and "Vagro".
   Client only. The image is built in memory from the photo-mode snapshot and saved to the device; nothing is uploaded.
   No player names are drawn. */
export const POSTCARD_BRAND = 'VAGRO';
export const footerText = city => ({ left: String(city || '').trim() || 'Vagro', right: POSTCARD_BRAND });
// Footer size in px for an image of width w: about 11% of the width, never under 56.
export const footerHeight = w => Math.max(56, Math.round(w * 0.11));
export function footerLayout(w, h) {
  const f = footerHeight(w), pad = Math.round(f * 0.4);
  return { total: h + f, strip: f, top: h, pad, font: Math.round(f * 0.4), rule: Math.max(2, Math.round(f * 0.06)), baseline: h + Math.round(f * 0.64) };
}
export async function makePostcard(blob, city) {
  const bmp = await createImageBitmap(blob);
  const w = bmp.width, L = footerLayout(w, bmp.height), t = footerText(city);
  const c = document.createElement('canvas'); c.width = w; c.height = L.total;
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0); bmp.close?.();
  g.fillStyle = '#0d0b0a'; g.fillRect(0, L.top, w, L.strip);
  g.fillStyle = '#ff8a2a'; g.fillRect(0, L.top, w, L.rule);
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#f4eee6'; g.font = '600 ' + L.font + 'px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(t.left, L.pad, L.baseline);
  g.fillStyle = '#ff8a2a'; g.font = '700 ' + Math.round(L.font * 0.85) + 'px system-ui, sans-serif'; g.textAlign = 'right';
  if ('letterSpacing' in g) g.letterSpacing = Math.round(L.font * 0.18) + 'px';
  g.fillText(t.right, w - L.pad, L.baseline);
  return new Promise(res => c.toBlob(res, 'image/png'));
}
