/** Sizes and timings for the fluid panes (docs/superpowers/specs/2026-11-12-fluid-panes-design.md). Pixels unless noted. */

/** Width of a collapsed side bar (the strip). */
export const RAIL = 40;
/** A side bar never rests open narrower than this. */
export const MIN_OPEN = 170;
export const TREE_DEFAULT = 220;
export const TREE_MAX = 360;
export const HL_DEFAULT = 290;
export const HL_MAX = 460;
export const PDF_DEFAULT = 380;
export const PDF_MIN = 240;
export const NOTES_MIN = 260;
/** Space between cards (the drag handles live in it). */
export const GAP = 8;
/** Padding between the window edge and the cards. */
export const WINDOW_PAD = 8;

/** A release whose projected width is under this collapses the bar. */
export const COLLAPSE_BELOW = 120;
/** Seconds of travel the release velocity projects: velocity (px/s) * PROJECTION = extra px. */
export const PROJECTION = 0.099;
/** A floating bar closes this long after the pointer has left it. */
export const CLOSE_MS = 350;
/** Release velocity is capped here (px/s) so a hard flick cannot fling the spring far past its target. */
export const MAX_RELEASE_VELOCITY = 3000;
/** Spring response in seconds (critically damped, so no bounce). */
export const SPRING_RESPONSE = 0.34;

/** Zoom limits (1 = 100%). */
export const PDF_ZOOM_MIN = 0.25;
export const PDF_ZOOM_MAX = 4;
export const NOTES_ZOOM_MIN = 0.6;
export const NOTES_ZOOM_MAX = 2.2;

/** The wide PDF width a double-click on the PDF/notes handle toggles to. */
export const PDF_WIDE = 640;
