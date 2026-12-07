// Football match clock and score. Pure logic: no DOM, no network, no storage, no points or rewards.
// A timed solo match against the keeper: you score goals, the keeper counts saves.
export const MATCH_SECONDS = 120;
export function createMatch(seconds = MATCH_SECONDS) {
  const m = { left: seconds, total: seconds, goals: 0, saves: 0, over: false, running: false };
  return {
    start() { m.left = m.total; m.goals = 0; m.saves = 0; m.over = false; m.running = true; },
    tick(dt) { if (!m.running || m.over) return m.over; m.left = Math.max(0, m.left - Math.max(0, dt)); if (m.left <= 0) { m.over = true; m.running = false; } return m.over; },
    goal() { if (m.running && !m.over) m.goals++; },
    save() { if (m.running && !m.over) m.saves++; },
    stop() { m.running = false; },
    get state() { return { ...m }; },
  };
}
export function clockText(left) { const s = Math.max(0, Math.ceil(left)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
export function fullTimeText(goals, saves) {
  const tail = goals > saves ? 'You win.' : goals < saves ? 'The keeper wins.' : 'A draw.';
  return 'Full time. You ' + goals + ', keeper saves ' + saves + '. ' + tail;
}
export function botFullTimeText(goals, bot) {
  const tail = goals > bot ? 'You win.' : goals < bot ? 'The bot wins.' : 'A draw.';
  return 'Full time. You ' + goals + ', bot ' + bot + '. ' + tail;
}
