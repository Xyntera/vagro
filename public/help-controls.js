/* #179 Help wording follows the primary pointer, never the user agent.
   A coarse pointer is a phone or tablet. A fine pointer keeps the keyboard lines
   even when the machine also reports touch points (a laptop with a touchscreen).
   When the pointer query is missing or matches neither, maxTouchPoints decides. */

export function helpUsesTouch(matchMedia, maxTouchPoints) {
  let coarse = false;
  let fine = false;
  try {
    if (typeof matchMedia === 'function') {
      const coarseQ = matchMedia('(pointer: coarse)');
      const fineQ = matchMedia('(pointer: fine)');
      coarse = !!(coarseQ && coarseQ.matches);
      fine = !!(fineQ && fineQ.matches);
    }
  } catch { /* query unavailable: fall through to touch points */ }
  if (coarse) return true;
  if (fine) return false;
  const points = Number(maxTouchPoints);
  return Number.isFinite(points) && points > 0;
}

export function applyHelpControls(root, matchMedia, maxTouchPoints) {
  if (!root || typeof root.setAttribute !== 'function') return false;
  const touch = helpUsesTouch(matchMedia, maxTouchPoints);
  root.setAttribute('data-controls', touch ? 'touch' : 'keys');
  return touch;
}

export function watchHelpControls(root, matchMedia, maxTouchPoints) {
  const media = typeof matchMedia === 'function'
    ? matchMedia
    : (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : null);
  const points = maxTouchPoints != null
    ? maxTouchPoints
    : (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0);
  applyHelpControls(root, media, points);
  if (typeof media !== 'function') return;
  const refresh = () => applyHelpControls(root, media, typeof navigator !== 'undefined' ? navigator.maxTouchPoints : points);
  for (const q of ['(pointer: coarse)', '(pointer: fine)']) {
    try {
      const m = media(q);
      if (!m) continue;
      if (typeof m.addEventListener === 'function') m.addEventListener('change', refresh);
      else if (typeof m.addListener === 'function') m.addListener(refresh);
    } catch { /* this query is unsupported here */ }
  }
}
