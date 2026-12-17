import { readFile } from 'node:fs/promises';
import { SCALE, snapshots, screen, online, lineHeightOf } from './screen-harness.mjs';
import { FONTS, advance, closer, scaled, lineWidth } from './font-widths.mjs';

const NOTO = FONTS[0][1]; // the font the game is played in, what the readings below take by default
import { campaignPages, campaignDialogViews, onlineScreens, archived, feedbackMessages, textScreens } from './screen-scenarios.mjs';

// How large a text really is on screen. The game draws every text as a Label with
// lineHeight = ceil(size * 1.4), overflow SHRINK and wrapping: whatever does not fit its
// box is scaled down silently, so a size in the source is a ceiling, not what a player
// reads. This estimates the size after shrinking from measured advance widths of a system
// sans-serif (CJK ideographs and fullwidth punctuation are square, Latin letters, digits
// and spaces are narrower) and a character-level greedy line break. It is an estimate for
// finding candidates; the browser screenshots remain the evidence.
// Read in two fonts (FONTS): the one the game is played in, and the one a browser set to English draws.
// A wrapped text is drawn one above its written size when the box has lines to spare: see drawnSize.
// test/wrap-readback.py reads the engine's own sizes and lines back on a build and sets them
// against this estimate.

// The widths of the fonts and the width of a line in them are kept in a module of their own, font-widths.mjs,
// which needs nothing of the harness: this module takes the harness for its report, and the harness takes the
// measure it gives the page's atMarks() from there. They are passed on here for what imports them from this file.
export { FONTS, advance, closer, scaled, lineWidth } from './font-widths.mjs';

// Line breaking as the engine does it (cocos/2d/utils/text-utils.ts fragmentText): a line
// takes word tokens while they fit — a run of Latin letters or digits is one token, any
// other character is one token — and a line never starts with a closing symbol; the
// previous token is carried to the next line instead.
// Given back line by line, so that a test can read what the last line of a wrapped text
// holds. `font` is the widths the text is read with, as in advance; a size may be passed
// with them (drawnSize) or alone (lineWidth). A sign the font sets closer before the next
// token is set so only when the two stay on one line: the engine measures a line with what
// follows in it, and a sign that ends a line is whole.
const NOT_AT_LINE_START = /^[!,.:;'}\]%\?>、‘“》？。，！]/;
export function wrappedLines(text, size, width, font = NOTO) {
  const lines = [];
  for (const paragraph of String(text).split('\n')) {
    const parts = paragraph.match(/[a-zA-Z0-9]+|\s|\S/g) ?? [];
    const widths = parts.map(part => lineWidth(part, size, font));
    let start = 0, current = 0, line = '';
    for (let i = 0; i < parts.length; i++) {
      // The token before this one, set closer before it if the two share a line.
      const nearer = i > start ? closer(font, parts[i - 1], parts[i]) * size : 0;
      if (current - nearer + widths[i] > width + 0.01 && i > start) {
        const carry = NOT_AT_LINE_START.test(parts[i]) && i - 1 > start ? 1 : 0;
        start = i - carry;
        lines.push(carry ? line.slice(0, -parts[i - 1].length) : line);
        line = carry ? parts[i - 1] : '';
        current = carry ? widths[i - 1] + widths[i] - nearer : widths[i];
      } else current += widths[i] - nearer;
      line += parts[i];
    }
    lines.push(line);
  }
  return lines;
}
function lineCount(text, size, width, font = NOTO) {
  return wrappedLines(text, size, width, font).length;
}

// The font size a player sees in shrink mode (cocos/2d/assembler/label/text-processing.ts
// _calculateShrinkFont): the largest whole size not above the declared one whose wrapped
// lines, at a line height scaled in proportion, fit the box. Returns null when the declared
// lineHeight is not the one the game's text helper derives from this box.
export function renderedSize(text, w, h, size, lineHeight = Math.ceil(size * 1.4), font = NOTO) {
  for (let candidate = Math.floor(size); candidate >= 1; candidate--) {
    if (lineCount(text, candidate, w, font) * lineHeight * candidate / size <= h + 0.01) return candidate;
  }
  return 1;
}

export const PHONE = 390 / 780; // scale of a 390x844 phone (SHOW_ALL is width-bound there)

// The size the engine draws a text at (the same search, up to one above the declared size): a box with a line
// to spare has its text one larger than written, and at that size a line breaks sooner. Measured on the 045
// build through the page's own text(): 22 was drawn at 23 in a box of two lines and of four, and stayed 22 in
// a box of one; 23 became 24; 25 became 26 in four lines and stayed 25 in one.
export function drawnSize(text, w, h, size, lineHeight = Math.ceil(size * 1.4), font = NOTO) {
  for (let candidate = Math.floor(size) + 1; candidate >= 1; candidate--) {
    if (lineCount(text, candidate, w, font) * lineHeight * candidate / size <= h + 0.01) return candidate;
  }
  return 1;
}

// How wide the lines of a text are as the engine draws them, and where they begin: the widest line at the size drawn,
// set by the alignment inside the box. The height is the box's own, for a longer text would fill it. A test reads
// with it whether a text reaches a control (pages.test.mjs, from 052).
export function drawnWidth(box, font = NOTO) {
  const size = drawnSize(box.value, box.w, box.h, box.size, lineHeightOf(box.size, box.h), font);
  const width = Math.min(box.w, Math.max(0, ...wrappedLines(box.value, size, box.w, font).map(line => lineWidth(line, size, font))));
  return { x: box.align === 'center' ? box.x + (box.w - width) / 2 : box.align === 'right' ? box.x + box.w - width : box.x, y: box.y, w: width, h: box.h, size };
}

export function textReport() {
  // Every box once for each font of FONTS.
  const seen = new Map();
  for (const [name, view, dialog] of textScreens()) {
    for (const box of view.texts) {
      if (!box.value || (dialog ? box.layer === 'Page' : box.layer !== 'Page' && !['Notice', 'SaveWarning', 'NetworkError', 'WindowNotice'].includes(box.layer))) continue;
      for (const [font, widths] of FONTS) {
        const rendered = renderedSize(box.value, box.w, box.h, box.size, lineHeightOf(box.size, box.h), widths);
        const key = `${font}|${box.size}|${rendered}|${box.w}x${box.h}|${box.value}`;
        const entry = seen.get(key) ?? { font, widths, value: box.value, declared: box.size, rendered, w: box.w, h: box.h, lines: lineCount(box.value, rendered, box.w, widths), where: [] };
        if (entry.where.length < 3 && !entry.where.includes(name)) entry.where.push(name);
        seen.set(key, entry);
      }
    }
  }
  const all = [...seen.values()];
  return {
    total: all.filter(entry => entry.font === FONTS[0][0]).length,
    fonts: [...new Set(all.map(entry => entry.font))],
    grown: all.filter(entry => drawnSize(entry.value, entry.w, entry.h, entry.declared, lineHeightOf(entry.declared, entry.h), entry.widths) > entry.declared),
    shrunk: all.filter(entry => entry.rendered < entry.declared - 0.25).sort((a, b) => a.rendered / a.declared - b.rendered / b.declared || a.rendered - b.rendered),
    small: all.filter(entry => entry.font === FONTS[0][0] && entry.rendered < 22).sort((a, b) => a.rendered - b.rendered),
    small: all.filter(entry => entry.rendered < 22).sort((a, b) => a.rendered - b.rendered),
  };
}

if (process.argv[1] && process.argv[1].endsWith('text-fit.mjs')) {
  const report = textReport();
  const px = size => `${(size * SCALE).toFixed(1)}/${(size * PHONE).toFixed(1)}px`;
  const show = entry => `  ${entry.declared}→${entry.rendered} (${px(entry.rendered)} at 360x640/390x844) ${entry.w}x${entry.h} ${entry.lines}行  “${entry.value.slice(0, 46)}”  [${entry.where.join(', ')}]`;
  console.log(`distinct text boxes: ${report.total}`);
  const perFont = (font, entries) => entries.filter(entry => !font || entry.font === font);
  for (const [font] of FONTS) {
    console.log(`\nin ${font}${font === FONTS[0][0] ? ', the font the game is played in' : ', a browser set to English'}:`);
    console.log(`shrunk by the engine (${perFont(font, report.shrunk).length}):`);
    for (const entry of perFont(font, report.shrunk)) console.log(show(entry));
    const grown = perFont(font, report.grown);
    console.log(`drawn one above the written size, the box having lines to spare (${grown.length}): the sizes ${[...new Set(grown.map(entry => `${entry.declared}→${entry.declared + 1}`))].sort().join(', ')}`);
  }
  console.log(`\nrendered below 22 design pixels, in ${FONTS[0][0]} (${report.small.length}):`);
  for (const entry of report.small) console.log(show(entry));
}
