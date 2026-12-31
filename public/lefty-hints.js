/* #238 the movement hints have to say the side the controls are really on. A left-handed player has the stick on the
   right, so "drag the right side to look" is wrong for them, and so is "drag the left side to walk".
   One source of truth for every one of those sentences, so they can never drift apart again. */
export function walkSide(leftyOn) { return leftyOn ? 'right' : 'left'; }
export function lookSide(leftyOn) { return leftyOn ? 'left' : 'right'; }

/* the second line of the movement hint, and the same words written back after the idle nudge */
/* #296 the first line names the thing to walk to instead of describing the controls: one instruction, and the look cue
   is discovered by dragging, which is what a thumb does anyway. */
export function moveHintLook() { return 'Drag the pad to walk. Push it all the way to run. Swipe up to jump.'; }

/* the first-run tip that tells a new player how to walk */
export function walkTip() { return 'Drag the pad to walk. Push it all the way to run. Swipe up to jump.'; }

/* the canvas label, which is what a screen reader reads out on the first screen */
export function canvasLabel(leftyOn) {
  return 'Vagro 3D world. Use W A S D or arrow keys to walk, drag to look around. On touchscreens drag '
    + walkSide(leftyOn) + ' to walk, ' + lookSide(leftyOn) + ' to look, or pinch on the ' + lookSide(leftyOn) + ' to zoom.';
}
