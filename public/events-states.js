// Plain copy for the Stage events panel. Text in the panel only: no dialog, toast, or popup.
export const EVENTS_LOAD_ERROR = 'Shows could not load.';
export const EVENTS_EMPTY = 'No shows yet.';
export const EVENTS_NO_STAGE = 'No stage in this city yet.';
export const EVENTS_BOARD_EMPTY = 'No shows live or coming up.';
export const EVENTS_BOARD_ERROR = 'Other cities could not load.';

export function eventsStatus(doc, { message, onRetry } = {}) {
  const li = doc.createElement('li');
  li.className = 'lk-events-state';
  const note = doc.createElement('p');
  note.className = 'lk-sub';
  note.setAttribute('role', 'status');
  note.textContent = message;
  li.append(note);
  if (typeof onRetry === 'function') {
    const retry = doc.createElement('button');
    retry.type = 'button';
    retry.className = 'lk-events-retry';
    retry.textContent = 'Retry';
    retry.onclick = onRetry;
    li.append(retry);
  }
  return li;
}
