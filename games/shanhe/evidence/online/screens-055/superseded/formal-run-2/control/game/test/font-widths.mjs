// The widths of the two fonts the texts of the tests are read in, and the width of a line in them. A module of
// its own, with nothing of the harness in it: the harness gives the page's atMarks() its measure from here — the
// page measures with the canvas of a browser — and text-fit.mjs, which needs the harness for its report, takes
// them from here and passes them on.
// The width of a character in em, under two fonts. Each was measured the same way on the machine the game
// is played on: Chrome's canvas measures every character at 1000 px in the page's font (sans-serif; the page
// states no language). A CJK ideograph and a fullwidth sign are one em in both.
// NOTO: the browser with its language set to Chinese. It draws the page in Noto Sans SC, Latin letters,
// digits and signs included — a digit 0.555, a space 0.224, a slash 0.392 — and in it the signs the page
// draws are one em too (· × ± ○ ● ■ □ ↑ ↓ ◆ ◇), where Arial's are half. The browser of the tests draws the
// same font under tools/yx/playtest/wsl-device-fonts.conf and measured the same widths to the third decimal.
// ARIAL: the browser with its language set to English: Arial's Latin, digits and signs, and a font of the
// system for the signs Arial lacks. It is what the browser of the tests drew before that file, in every
// record up to 045.
const widthsOf = rows => new Map(rows.flatMap(([width, characters]) => [...characters].map(character => [character, width])));
const NOTO = widthsOf([
  [0.224, ' '], [0.27, '|'], [0.275, 'ij'], [0.278, ',.:;'], [0.279, '\''], [0.284, 'l'], [0.293, 'I'], [0.302, '‹›'], [0.323, '!'], [0.325, 'f'], [0.338, '()[]{}'], [0.347, '-'], [0.377, 't'],
  [0.388, 'r'], [0.392, '/\\'], [0.467, '*'], [0.468, 's'], [0.474, '?„'], [0.475, '"z'], [0.498, 'x'], [0.51, 'c'], [0.521, 'vy'], [0.531, 'Y'], [0.535, 'J'], [0.536, '–'], [0.543, 'L'],
  [0.552, 'Fk'], [0.554, 'e'], [0.555, '#$+0123456789<=>^~'], [0.559, '_'], [0.563, 'a'], [0.564, 'g'], [0.573, 'X'], [0.575, 'V'], [0.589, 'E'], [0.596, 'S'], [0.599, 'T'], [0.603, 'Z'],
  [0.606, '`o'], [0.607, 'hu'], [0.608, 'A'], [0.61, 'n'], [0.618, 'b'], [0.62, 'dpq'], [0.633, 'P'], [0.635, 'R'], [0.638, 'C'], [0.646, 'K'], [0.657, 'B'], [0.68, '&'], [0.683, '✓'],
  [0.688, 'D'], [0.689, 'G'], [0.721, 'U'], [0.723, 'N'], [0.728, 'H'], [0.742, 'OQ'], [0.802, 'w'], [0.812, 'M'], [0.878, 'W'], [0.894, '—'], [0.921, '%'], [0.926, 'm'], [0.946, '@']]);
const ARIAL = widthsOf([
  [0.191, '\''], [0.222, 'ijl‘’'], [0.26, '|'], [0.278, ' !,./:;I[\\]ft'], [0.333, '()-`r·“”„‹›'], [0.334, '{}'], [0.35, '•'], [0.355, '"'], [0.389, '*'], [0.469, '^'], [0.5, 'Jcksvxyz↑↓'],
  [0.549, '±÷≈'], [0.556, '#$0123456789?L_abdeghnopqu–'], [0.584, '+<=>~×'], [0.604, '■□○●'], [0.611, 'FTZ'], [0.667, '&ABEKPSVXY'], [0.722, 'CDHNRUw'], [0.749, '✓'], [0.778, 'GOQ'],
  [0.833, 'Mm★'], [0.835, '◆◇'], [0.889, '%'], [0.944, 'W']]);
// The fonts a text is read in: the one the game is played in, then the other. A reading names its font.
export const FONTS = [['Noto Sans SC', NOTO], ['Arial', ARIAL]];
// How much closer a font sets a sign before another, both on one line — in em, taken off the first of the
// pair. Noto Sans SC sets some at half width before another (its own rule, read in the browser to the
// thousandth): one of 、。，：）」 before any of those, before （ or 「; one of ；“”‘’· before one of them; one
// of （「 before （ or 「; and the second of two em dashes overlaps the first by an eighth. Arial's Chinese
// has none of it. What begins or ends a line is set whole: the engine measures and draws a line at a time.
const CLOSE = '，。、：）》」』】〉〕', QUOTE = '；“”‘’·', OPENING = '（《「『【〈〔';
const CLOSER = new WeakMap([[NOTO, (before, after) => before === '—' && after === '—' ? 0.112
  : CLOSE.includes(before) && (CLOSE + OPENING).includes(after) || QUOTE.includes(before) && QUOTE.includes(after) || OPENING.includes(before) && OPENING.includes(after) ? 0.5 : 0]]);
export function closer(font, before, after) { const rule = CLOSER.get(font); return rule && before && after ? rule(before, after) : 0; }
// A measured font with every width under one em scaled, and the same rule between signs: a reading with a
// margin around it.
export function scaled(font, by) {
  const scaled = new Map([...font].map(([char, width]) => [char, width < 1 ? width * by : width]));
  if (CLOSER.has(font)) CLOSER.set(scaled, CLOSER.get(font));
  return scaled;
}
export function advance(char, font = NOTO) {
  const measured = font.get(char);
  if (measured !== undefined) return measured;
  const code = char.codePointAt(0);
  if ((code >= 0x2E80 && code <= 0x9FFF) || (code >= 0xF900 && code <= 0xFAFF) || (code >= 0xFF01 && code <= 0xFF60) || code === 0x3000) return 1; // CJK and fullwidth
  if (code >= 0x2010 && code <= 0x2027) return 1; // dashes and the ellipsis
  if (code >= 0x2190 && code <= 0x21FF) return 1; // arrows
  return 1; // anything else is read as one em, the widest it may be
}

export function lineWidth(text, size, font = NOTO) {
  let width = 0, before = '';
  for (const char of String(text)) { width += advance(char, font) * size - closer(font, before, char) * size; before = char; }
  return width;
}

