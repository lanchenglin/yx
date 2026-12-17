// The campaign is drawn on one sheet of 780x1688 design pixels that the engine scales to fit the
// window (SHOW_ALL). Held sideways, in a split screen or in a short desktop window, the sheet is
// scaled by the window's short side until nothing on it can be read: sideways, a phone shows a
// strip about 180 CSS pixels wide. This says when that has happened.

export const SHEET = { width: 780, height: 1688 };
// The smallest portrait phone windows stay above this: a 320x568 phone keeps about 500 CSS
// pixels of height under the browser's bars. Every phone held sideways falls below it.
export const SHORTEST_SHEET = 460; // CSS pixels

/** CSS pixels per design pixel: whichever window side is tighter decides. */
export function sheetScale(width: number, height: number) { return Math.min(width / SHEET.width, height / SHEET.height); }

/** True when the window is too small for the sheet to be read. */
export function sheetTooSmall(width: number, height: number) { return sheetScale(width, height) < SHORTEST_SHEET / SHEET.height; }
