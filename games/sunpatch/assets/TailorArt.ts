import { sunDisk } from "./CutTable";
import { Color, Graphics } from "cc";

// Artwork is drafted on a 390 × 820 sheet, with the origin at its top left.
const X = (x: number): number => x - 195;
const Y = (y: number): number => 410 - y;
const inks = new Map<number, Color>();
function ink(rgb: number): Color {
  let color = inks.get(rgb);
  if (!color) {
    color = new Color(rgb >>> 16, (rgb >>> 8) & 255, rgb & 255, 255);
    inks.set(rgb, color);
  }
  return color;
}

function box(
  g: Graphics,
  c: number,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  g.fillColor = ink(c);
  g.fillRect(X(x), Y(y + h), w, h);
}

function cut(g: Graphics, c: number, p: number[]): void {
  g.fillColor = ink(c);
  g.moveTo(X(p[0]), Y(p[1]));
  for (let i = 2; i < p.length; i += 2) g.lineTo(X(p[i]), Y(p[i + 1]));
  g.close();
  g.fill();
}

function bead(g: Graphics, c: number, x: number, y: number, r: number): void {
  g.fillColor = ink(c);
  g.circle(X(x), Y(y), r);
  g.fill();
}

// Cubic cuts have tapered ends; an open cut with a width is a length of thread.
function curl(
  g: Graphics,
  c: number,
  x: number,
  y: number,
  knots: number[],
  width = 0,
): void {
  g.moveTo(X(x), Y(y));
  for (let i = 0; i < knots.length; i += 6) {
    g.bezierCurveTo(
      X(knots[i]),
      Y(knots[i + 1]),
      X(knots[i + 2]),
      Y(knots[i + 3]),
      X(knots[i + 4]),
      Y(knots[i + 5]),
    );
  }
  if (width > 0) {
    g.strokeColor = ink(c);
    g.lineWidth = width;
    g.stroke();
  } else {
    g.fillColor = ink(c);
    g.close();
    g.fill();
  }
}

function evening(g: Graphics): void {
  const dusk = [
    0x282e4c, 0x2b304f, 0x303451, 0x353853, 0x3c3d59, 0x46435e, 0x534b65,
    0x65576f, 0x796576, 0x937480, 0xaa8589, 0xc49a91,
  ];
  for (let i = 0; i < dusk.length; i++) box(g, dusk[i], 0, i * 13, 390, 13);
  // Keep the middle of the upper sky quiet for the title. Only the selvages sparkle.
  const stars = [
    [14, 36, 1],
    [46, 19, 0.8],
    [30, 76, 1.2],
    [64, 62, 0.7],
    [102, 88, 0.8],
    [279, 85, 0.8],
    [329, 62, 0.7],
    [353, 24, 1],
    [378, 57, 1.1],
  ];
  for (const s of stars) bead(g, 0xa9a1a7, s[0], s[1], s[2]);
  for (const [x, y, r] of [
    [21, 57, 3.1],
    [365, 78, 2.8],
  ]) {
    cut(g, 0xd8c2ab, [
      x,
      y - r,
      x + 0.7,
      y - 0.6,
      x + r * 0.78,
      y,
      x + 0.7,
      y + 0.6,
      x,
      y + r,
      x - 0.7,
      y + 0.6,
      x - r * 0.78,
      y,
      x - 0.7,
      y - 0.6,
    ]);
  }
  // Low islands of vapour; the chimney ribbons unwind into them.
  cut(
    g,
    0x887483,
    [0, 109, 24, 107, 36, 103, 67, 104, 91, 107, 58, 107, 48, 110, 0, 111],
  );
  cut(
    g,
    0xa0868b,
    [
      249, 119, 279, 116, 298, 116, 306, 113, 336, 114, 351, 117, 310, 118, 296,
      120,
    ],
  );
  curl(
    g,
    0x8f7c88,
    86,
    126,
    [
      96, 117, 78, 116, 83, 109, 89, 103, 72, 103, 70, 97, 77, 102, 95, 102, 87,
      111, 82, 116, 100, 119, 87, 126,
    ],
  );
  curl(
    g,
    0x817182,
    356,
    122,
    [
      346, 115, 364, 110, 359, 105, 355, 101, 344, 101, 345, 94, 347, 100, 359,
      99, 362, 105, 367, 111, 352, 116, 358, 122,
    ],
  );
  curl(
    g,
    0x454356,
    0,
    96,
    [43, 111, 83, 114, 134, 103, 207, 126, 295, 121, 390, 92],
    1.25,
  );
  curl(g, 0x655c6d, 0, 101, [41, 115, 91, 118, 134, 105], 0.8);
  box(g, 0x575060, 133, 101, 2, 41);
  box(g, 0xc6a59b, 131.5, 101, 5, 2);
}

function tenements(g: Graphics): void {
  // Three separate blocks of solid plaster. No frames, panes or curtains here.
  box(g, 0x665665, 0, 144, 390, 154);
  box(g, 0x534b5e, 79, 122, 13, 15);
  box(g, 0xaa8182, 79, 123, 4, 12);
  box(g, 0x584e5e, 77, 120, 17, 4);
  box(g, 0xbf9691, 77, 120, 17, 1);
  cut(g, 0x977776, [0, 147, 51, 125, 132, 142, 132, 295, 0, 295]);
  cut(g, 0x645665, [0, 141, 50, 117, 136, 136, 136, 144, 50, 127, 0, 150]);
  cut(g, 0xc39a91, [0, 139, 49, 116, 135, 135, 135, 137, 50, 120, 0, 143]);
  cut(g, 0xad8781, [0, 149, 49, 127, 70, 132, 51, 132, 0, 155]);
  for (let i = 0; i < 7; i++) {
    const x = 60 + i * 10,
      y = 122 + i * 2.25;
    cut(g, 0x80707a, [x, y, x + 2, y + 0.5, x - 0.4, y + 5, x - 2, y + 4.5]);
  }
  // The middle dyer's loft has a folded zinc cap and a band of small corbels.
  box(g, 0x897982, 133, 134, 122, 162);
  cut(
    g,
    0x646579,
    [129, 136, 144, 110, 235, 113, 258, 137, 255, 142, 131, 142],
  );
  cut(g, 0x76778a, [142, 132, 149, 113, 225, 115, 242, 133]);
  cut(g, 0xb1a0a3, [142, 111, 146, 109.9, 236, 112, 238, 114.5, 144, 113.5]);
  for (let i = 0; i < 4; i++) {
    const x = 151 + i * 22;
    cut(g, 0x93909a, [
      x,
      115,
      x + 1,
      115,
      x + 1 + i * 1.6,
      132,
      x - 1 + i * 1.6,
      132,
    ]);
  }
  box(g, 0xb19a98, 130, 135, 128, 2);
  box(g, 0x645d70, 132, 138, 124, 5);
  for (let x = 138; x < 255; x += 16)
    cut(g, 0x736875, [x, 143, x + 5, 143, x + 3, 148, x, 149]);
  // High parapet on one side, low tool shed on the other.
  box(g, 0x544e60, 351, 118, 11, 19);
  box(g, 0xb8958f, 349, 117, 15, 2);
  box(g, 0x766c78, 350, 120, 5, 14);
  cut(
    g,
    0xa18980,
    [253, 148, 276, 142, 276, 137, 377, 125, 390, 127, 390, 296, 253, 296],
  );
  cut(
    g,
    0x685d69,
    [
      251, 145, 273, 139, 273, 134, 377, 121, 390, 124, 390, 130, 377, 128, 279,
      141, 279, 146, 251, 153,
    ],
  );
  cut(
    g,
    0xc4a49a,
    [273, 134, 377, 121, 390, 124, 390, 126, 377, 123.5, 273, 136],
  );
  // Rain pipes and a few exposed printer's marks, confined to the party walls.
  for (const [x, c] of [
    [126, 0x79656d],
    [246, 0x736977],
  ]) {
    box(g, c, x, 150, 3.5, 133);
    box(g, 0xae9090, x, 151, 0.9, 130);
    for (const y of [166, 216, 276]) box(g, c, x - 1, y, 6, 2);
  }
  for (const [x, y, w] of [
    [8, 161, 11],
    [4, 165, 7],
    [116, 210, 6],
    [138, 177, 9],
    [139, 181, 5],
    [258, 226, 10],
    [372, 155, 14],
    [381, 159, 7],
  ]) {
    box(g, 0x8a7578, x, y, w, 1.4);
  }
  // A low stone course leaves the order sign at y=252 on uninterrupted plaster.
  box(g, 0x7d6a72, 0, 278, 390, 16);
  box(g, 0xa18985, 0, 278, 390, 1.5);
  for (const x of [27, 86, 149, 208, 278, 341])
    box(g, 0x72646f, x, 281, 1.3, 11);
  box(g, 0x514c59, 0, 293, 390, 5);
  // A pot of night jasmine, cut from just three inks, on the far-right stoop.
  curl(g, 0x4c5b5b, 377, 280, [369, 267, 378, 248, 365, 236], 1.5);
  curl(g, 0x4c5b5b, 376, 276, [376, 267, 382, 259, 387, 252], 1.1);
  for (const [x, y, dx, dy] of [
    [373, 264, -13, -6],
    [373, 258, 10, -11],
    [371, 250, -12, -7],
    [370, 246, 4, -12],
    [380, 266, 10, -5],
    [367, 240, -7, -7],
  ]) {
    curl(g, 0x586761, x, y, [
      x + dx * 0.5,
      y + 2,
      x + dx,
      y + dy * 0.6,
      x + dx,
      y + dy,
      x + dx * 0.45,
      y + dy,
      x + 1,
      y + dy * 0.45,
      x,
      y,
    ]);
  }
  bead(g, 0xe0bd9e, 365, 236, 1.4);
  bead(g, 0xe0bd9e, 387, 252, 1.2);
  cut(g, 0xae796c, [366, 280, 387, 280, 383, 293, 370, 293]);
  box(g, 0xd09d86, 364.5, 278, 23.5, 3);
}

function worktable(g: Graphics): void {
  box(g, 0xcdab89, 0, 298, 390, 522);
  box(g, 0xe4c5a1, 0, 300, 390, 516);
  cut(g, 0xcbae8f, [6, 310, 382, 307, 388, 802, 375, 812, 5, 815]);
  cut(g, 0xf4e5c9, [4, 306, 383, 304, 385, 794, 372, 808, 7, 811]);
  // Notches in the brass measuring edge, not a grid on the playing field.
  for (let i = 0; i < 45; i++) {
    const y = 321 + i * 10.7;
    box(g, 0xd5b995, 0, y, i % 5 === 0 ? 5.2 : 2.6, 0.85);
  }
  // Sparse deckle fibres are laid by hand. The central cutting area stays plain.
  for (const [x, y, n] of [
    [14, 327, 11],
    [48, 312, 6],
    [332, 319, 8],
    [369, 348, 4],
    [26, 370, 5],
    [12, 400, 7],
    [375, 429, 4],
    [11, 482, 5],
    [377, 538, 4],
    [12, 626, 5],
    [367, 675, 7],
    [25, 704, 10],
    [357, 747, 6],
    [285, 793, 7],
    [80, 799, 5],
  ]) {
    cut(g, 0xe6d4b9, [
      x,
      y,
      x + n,
      y - 1.2,
      x + n * 0.6,
      y + 0.3,
      x + 1,
      y + 0.8,
    ]);
  }
  // A tissue-paper fold, a little winding card and a needle lying in its loose end.
  cut(g, 0xe6d2af, [372, 808, 372, 797, 385, 794]);
  curl(
    g,
    0xc19f87,
    23,
    789,
    [
      48, 780, 34, 808, 57, 802, 72, 799, 76, 786, 85, 792, 92, 799, 76, 804,
      75, 797,
    ],
    1.0,
  );
  cut(
    g,
    0xa58370,
    [
      12, 781, 24, 774, 27, 778, 25, 780, 33, 792, 36, 792, 38, 796, 25, 804,
      22, 800, 24, 798, 16, 786, 14, 786,
    ],
  );
  cut(g, 0xc98c76, [15, 783, 25, 777, 35, 793, 24, 800]);
  for (let i = 0; i < 5; i++) {
    const x = 16 + i * 1.8,
      y = 785 + i * 2.8;
    cut(g, 0xe5b49a, [
      x,
      y,
      x + 10,
      y - 6.7,
      x + 10.4,
      y - 5.9,
      x + 0.4,
      y + 0.8,
    ]);
  }
  cut(g, 0x8d8b80, [74, 797, 99, 782, 76, 799, 74, 799]);
  cut(g, 0xf4e5c9, [75.2, 797.7, 78.4, 795.8, 76, 797.9]);
}

/** Append the street and drafting table. The caller owns clearing and all overlays. */
export function drawAlley(g: Graphics): void {
  const width = g.lineWidth;
  evening(g);
  tenements(g);
  worktable(g);
  g.lineWidth = width;
}

// Master woodcut: convex pieces of opaque ink on a 240 × 160 design. Bounds let
// a one-cell scrap skip most of the print. No marks depend on the scrap's origin.
const PW = 240,
  PH = 160;
interface Block {
  c: number;
  p: number[];
  l: number;
  t: number;
  r: number;
  b: number;
}
let lastRatio = 0;
let lastPrint: Block[] = [];

function master(ratio: number): Block[] {
  if (ratio === lastRatio) return lastPrint;
  const blocks: Block[] = [];
  function plate(c: number, p: number[]): void {
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      l = Math.min(l, p[i]);
      r = Math.max(r, p[i]);
      t = Math.min(t, p[i + 1]);
      b = Math.max(b, p[i + 1]);
    }
    blocks.push({ c, p, l, t, r, b });
  }
  function ribbon(
    c: number,
    x: number,
    y: number,
    w: number,
    h: number,
    rise = 0,
  ): void {
    plate(c, [
      x,
      y,
      x + w * 0.22,
      y - h * 0.55 + rise * 0.22,
      x + w,
      y + rise,
      x + w * 0.63,
      y + h * 0.5 + rise * 0.63,
    ]);
  }
  // Adjacent trapezoids follow a hand-cut skyline, with a single common underprint.
  function ridge(c: number, p: number[]): void {
    let floor = 0;
    for (let i = 1; i < p.length; i += 2) floor = Math.max(floor, p[i]);
    if (floor < PH) plate(c, [0, floor, PW, floor, PW, PH, 0, PH]);
    for (let i = 0; i + 3 < p.length; i += 2) {
      if (p[i + 1] < floor || p[i + 3] < floor) {
        plate(c, [
          p[i],
          p[i + 1],
          p[i + 2],
          p[i + 3],
          p[i + 2],
          floor,
          p[i],
          floor,
        ]);
      }
    }
  }
  // Oblique dye baths darken to indigo at the upper left and pool gold near the sun.
  plate(0x58638c, [0, 0, PW, 0, PW, PH, 0, PH]);
  const sky = [
    0x6c6d96, 0x87799e, 0xa183a1, 0xbc8ca1, 0xd3969d, 0xe6a196, 0xf0af91,
    0xf5bd93, 0xf8cb9e, 0xf8d5aa,
  ];
  for (let i = 0; i < sky.length; i++) {
    const y = 6 + i * 7.5;
    const lower = i === sky.length - 1 ? PH + 6 : y + 7.5;
    plate(sky[i], [0, y + 6, PW, y - 6, PW, lower - 6, 0, lower + 6]);
  }
  for (const [x, y, w, h, slope] of [
    [0, 29, 53, 2, -3],
    [27, 19, 48, 1.4, -1.8],
    [68, 34, 43, 1.6, -2],
    [106, 11, 27, 1, -1.3],
    [195, 23, 45, 2.1, -2.8],
  ]) {
    ribbon(0xc99ba9, x, y, w, h, slope);
  }
  // In cell units the sun is round, including on non-square sheets.
  const disc = sunDisk({ w: ratio, h: 1 });
  const rx = (disc.radius * PW) / ratio,
    ry = disc.radius * PH;
  const sun: number[] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24;
    sun.push(
      (disc.x * PW) / ratio + rx * Math.cos(a),
      disc.y * PH + ry * Math.sin(a),
    );
  }
  plate(0xffe7ae, sun);
  ribbon(0xf1b398, 132, 63, 46, 2.4, -0.8);
  ribbon(0xf8c499, 151, 70, 46, 2.1, -1.3);
  ribbon(0xfbd0a2, 5, 57, 67, 3.7, -5);
  ribbon(0xfbd0a2, 41, 51, 57, 2.2, -3);
  ribbon(0xfbd0a2, 200, 48, 40, 2.9, -1.7);
  ridge(
    0xcd9295,
    [
      0, 76, 15, 72, 35, 78, 61, 67, 75, 70, 99, 60, 118, 68, 133, 73, 156, 66,
      175, 74, 197, 68, 218, 58, 227, 61, 240, 56,
    ],
  );
  ridge(
    0xae7888,
    [
      0, 84, 26, 91, 52, 81, 62, 82, 79, 73, 107, 88, 126, 86, 151, 78, 165, 79,
      184, 71, 203, 79, 226, 69, 240, 74,
    ],
  );
  plate(0xbf8791, [52, 81, 79, 73, 70, 80, 58, 84]);
  plate(0xca9093, [157, 83, 184, 71, 174, 79]);
  ridge(
    0x865e79,
    [
      0, 83, 15, 87, 33, 96, 53, 98, 84, 109, 102, 105, 130, 91, 149, 97, 169,
      91, 196, 94, 219, 82, 240, 76,
    ],
  );
  plate(0x986d82, [88, 110, 130, 91, 117, 102, 98, 109]);
  // The estuary is framed by two banks. The reflection is made of shuttle-shaped cuts.
  ridge(
    0xd69a91,
    [0, 123, 48, 117, 97, 112, 130, 103, 166, 101, 199, 102, 240, 96],
  );
  for (const [x, y, w, h] of [
    [147, 105, 31, 1.6],
    [129, 109, 26, 1.1],
    [152, 113, 44, 2.3],
    [118, 116, 20, 1],
    [82, 123, 52, 2],
    [100, 128, 32, 1.4],
    [50, 138, 45, 2.4],
  ]) {
    ribbon(0xf6cb9e, x, y, w, h, -0.8);
  }
  // A headland comes in from the left only; its underside leaves water visible below.
  plate(0x68536e, [0, 93, 17, 101, 17, 131, 0, 134]);
  plate(0x68536e, [17, 101, 32, 103, 32, 129, 17, 131]);
  plate(0x68536e, [32, 103, 58, 113, 58, 126, 32, 129]);
  plate(0x68536e, [58, 113, 90, 118, 90, 122, 58, 126]);
  plate(0x68536e, [90, 118, 112, 119.5, 90, 122]);
  ridge(
    0x485c70,
    [
      0, 134, 22, 133, 42, 138, 65, 141, 90, 144, 109, 137, 131, 135, 154, 126,
      174, 122, 191, 114, 215, 108, 240, 97,
    ],
  );
  plate(0x6d7680, [152, 128, 191, 114, 183, 121, 165, 127]);
  ridge(
    0x384c60,
    [
      0, 142, 26, 146, 53, 148, 71, 153, 95, 150, 122, 147, 140, 140, 165, 139,
      190, 130, 210, 129, 240, 121,
    ],
  );
  // Running stitches follow the shoulders of the hills instead of the cell grid.
  for (const [x, y, w, dy] of [
    [4, 100, 6, 2.5],
    [13, 104, 5, 1.5],
    [21, 107, 6, 1],
    [31, 109, 5, 1.4],
    [40, 112, 4, 1.8],
    [49, 116, 4, 1.4],
    [188, 135, 6, -2.4],
    [197, 132, 5, -1],
    [206, 131, 6, -0.5],
    [216, 129, 5, -2],
    [225, 126, 7, -2.2],
  ]) {
    ribbon(x < 100 ? 0xbd8f9b : 0x94a0a0, x, y, w, 1.7, dy);
  }
  // Three reed plumes catch the last light on the left bank.
  for (const [x, y, lean, h] of [
    [7, 143, 6, 20],
    [11, 145, 9, 13],
    [4, 141, -3, 16],
  ]) {
    plate(0x434d61, [x - 0.8, y, x + lean, y - h, x + 0.5, y]);
    plate(0xaf8990, [
      x + lean - 1.6,
      y - h + 3,
      x + lean - 0.4,
      y - h - 3,
      x + lean + 2,
      y - h - 6,
      x + lean + 1,
      y - h,
    ]);
  }
  lastRatio = ratio;
  lastPrint = blocks;
  return blocks;
}

// Clip filled polygons, not their centre lines: even the needle-fine stitches
// cannot bleed past a cut edge. Every plate is convex, so no masks are required.
function trim(
  p: number[],
  axis: number,
  edge: number,
  greater: boolean,
): number[] {
  const out: number[] = [];
  let j = p.length - 2;
  for (let i = 0; i < p.length; j = i, i += 2) {
    const a = p[j + axis],
      b = p[i + axis];
    const insideA = greater ? a >= edge : a <= edge;
    const insideB = greater ? b >= edge : b <= edge;
    if (insideA !== insideB) {
      const t = (edge - a) / (b - a);
      if (axis === 0) out.push(edge, p[j + 1] + t * (p[i + 1] - p[j + 1]));
      else out.push(p[j] + t * (p[i] - p[j]), edge);
    }
    if (insideB) out.push(p[i], p[i + 1]);
  }
  return out;
}

/** Print a source rectangle (in original sheet cells) into a top-left canvas rectangle. */
export function drawSwatch(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  sourceX: number,
  sourceY: number,
  sourceW: number,
  sourceH: number,
  sheetW: number,
  sheetH: number,
  rotated = false,
): void {
  if (!(
    w > 0 &&
    h > 0 &&
    sourceW > 0 &&
    sourceH > 0 &&
    sheetW > 0 &&
    sheetH > 0
  ))
    return;
  const l = (PW * sourceX) / sheetW,
    r = (PW * (sourceX + sourceW)) / sheetW;
  const t = (PH * sourceY) / sheetH,
    b = (PH * (sourceY + sourceH)) / sheetH;
  // Intersect with the sheet too, so an out-of-sheet request prints only existing cloth.
  const left = Math.max(0, l),
    top = Math.max(0, t),
    right = Math.min(PW, r),
    bottom = Math.min(PH, b);
  if (!(right > left && bottom > top)) return;
  for (const block of master(sheetW / sheetH)) {
    if (
      block.r <= left ||
      block.l >= right ||
      block.b <= top ||
      block.t >= bottom
    )
      continue;
    let p = block.p;
    if (block.l < left) p = trim(p, 0, left, true);
    if (block.r > right) p = trim(p, 0, right, false);
    if (block.t < top) p = trim(p, 1, top, true);
    if (block.b > bottom) p = trim(p, 1, bottom, false);
    if (p.length < 6) continue;
    g.fillColor = ink(block.c);
    for (let i = 0; i < p.length; i += 2) {
      const u = Math.min(1, Math.max(0, (p[i] - l) / (r - l)));
      const v = Math.min(1, Math.max(0, (p[i + 1] - t) / (b - t)));
      const px = X(x + (rotated ? 1 - v : u) * w),
        py = Y(y + (rotated ? u : v) * h);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.close();
    g.fill();
  }
}
