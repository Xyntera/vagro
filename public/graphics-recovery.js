/* "Graphics paused" overlay gate. A WebGL context that drops and comes back
   inside GRAPHICS_NOTICE_DELAY ms (common right after load) never shows the
   overlay. Movement stays paused the whole time; only the notice is delayed.
   Timers are injectable so the unit test needs no real clock. */
export const GRAPHICS_NOTICE_DELAY = 1000;
export function createRecoveryNotice(show, hide, delay = GRAPHICS_NOTICE_DELAY, timers = { set: (f, ms) => setTimeout(f, ms), clear: id => clearTimeout(id) }) {
  let t = null, shown = false;
  return {
    lost() { if (t || shown) return; t = timers.set(() => { t = null; shown = true; show(); }, delay); },
    restored() { if (t) { timers.clear(t); t = null; } if (shown) { shown = false; hide(); } },
    get shown() { return shown; },
    get pending() { return !!t; },
  };
}
