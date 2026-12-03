import { PATTERNS, PER_TIER } from "./Orders.ts";
import type { Order } from "./Orders.ts";
// Integer rectangles retain their coordinates in the original printed cloth.
export type Size = { w: number; h: number };
export type Piece = Size & { x: number; y: number; id: number };
export type Seam = { axis: "x" | "y"; at: number };
export type Point = { x: number; y: number };
export type Rect = Point & Size;
export const matches = (p: Size, s: Size) =>
  (p.w === s.w && p.h === s.h) || (p.h === s.w && p.w === s.h);
export const fits = (p: Size, s: Size) =>
  (p.w >= s.w && p.h >= s.h) || (p.h >= s.w && p.w >= s.h);

// The print and the order stamp use the same circle in original sheet coordinates.
export function sunDisk(sheet: Size) {
  return {
    x: (sheet.w * 163) / 240,
    y: (sheet.h * 58) / 160,
    radius: 0.146 * Math.min(sheet.w, sheet.h),
  };
}
export function hasSun(piece: Rect, sheet: Size) {
  const { x, y, radius: r } = sunDisk(sheet);
  return (
    piece.x <= x - r &&
    piece.y <= y - r &&
    piece.x + piece.w >= x + r &&
    piece.y + piece.h >= y + r
  );
}
// Find a grid-aligned placement of the paper pattern inside this one remnant.
// A larger piece containing the disc may still have no fitting sun-bearing placement.
function placement(
  p: Piece,
  frame: Size,
  sun: boolean,
  sheet: Size,
): Point | undefined {
  for (let y = 0; y <= p.h - frame.h; y++)
    for (let x = 0; x <= p.w - frame.w; x++) {
      if (!sun || hasSun({ ...frame, x: p.x + x, y: p.y + y }, sheet))
        return { x, y };
    }
  return undefined;
}

export class CutTable {
  stage = 0;
  pieces: Piece[] = [];
  hung: Piece[] = [];
  cuts = 0;
  private serial = 0;
  constructor() {
    this.reset();
  }
  get pattern() {
    return PATTERNS[this.stage];
  }
  get tier() {
    return Math.floor(this.stage / PER_TIER);
  }
  get number() {
    return (this.stage % PER_TIER) + 1;
  }
  get order(): Order | undefined {
    return this.pattern.orders[this.hung.length];
  }
  get finished() {
    return this.order === undefined;
  }
  reset() {
    const { w, h } = this.pattern;
    this.serial = 1;
    this.pieces = [{ id: 0, x: 0, y: 0, w, h }];
    this.hung = [];
    this.cuts = 0;
  }
  select(stage: number) {
    if (!Number.isInteger(stage) || stage < 0 || stage >= PATTERNS.length)
      return false;
    this.stage = stage;
    this.reset();
    return true;
  }
  next() {
    return (
      this.finished && this.number < PER_TIER && this.select(this.stage + 1)
    );
  }
  accepts(p: Piece, order: Order) {
    return matches(p, order) && (!order.sun || hasSun(p, this.pattern));
  }
  cut(id: number, seam: Seam) {
    const i = this.pieces.findIndex((p) => p.id === id);
    if (this.finished || i < 0) return false;
    const p = this.pieces[i],
      { axis, at } = seam,
      span = axis === "x" ? "w" : "h";
    if (!Number.isInteger(at) || at <= 0 || at >= p[span]) return false;
    const left = { ...p, id: this.serial++, [span]: at };
    const right = {
      ...p,
      id: this.serial++,
      [axis]: p[axis] + at,
      [span]: p[span] - at,
    };
    this.pieces.splice(i, 1, left, right);
    this.cuts++;
    return true;
  }
  hang(id: number) {
    const i = this.pieces.findIndex((p) => p.id === id);
    if (!this.order || i < 0 || !this.accepts(this.pieces[i], this.order))
      return false;
    this.hung.push(this.pieces.splice(i, 1)[0]);
    return true;
  }
  // Compare against a single real remnant, not the bounding box of all scraps.
  compare(order: Order) {
    let best:
      | {
          piece: Piece;
          frame: Size;
          overlap: number;
          offset: Point;
          usable: boolean;
        }
      | undefined;
    for (const piece of this.pieces) {
      for (const frame of [
        { w: order.w, h: order.h },
        { w: order.h, h: order.w },
      ]) {
        const overlap = Math.min(piece.w, frame.w) * Math.min(piece.h, frame.h);
        const offset = placement(piece, frame, !!order.sun, this.pattern);
        if (offset) return { piece, frame, overlap, offset, usable: true };
        if (!best || overlap > best.overlap)
          best = {
            piece,
            frame,
            overlap,
            offset: { x: 0, y: 0 },
            usable: false,
          };
      }
    }
    return best;
  }
}

export function patchRect(sheet: Size, p: Piece): Rect {
  const step = Math.min(68, 314 / sheet.w, 204 / sheet.h);
  return {
    x: 195 + (p.x - sheet.w / 2) * step + 3,
    y: 533 + (p.y - sheet.h / 2) * step + 3,
    w: p.w * step - 6,
    h: p.h * step - 6,
  };
}

// Start on an internal grid line. A decisive swipe along it snips the whole piece.
export function readSeam(
  p: Piece,
  r: Rect,
  start: Point,
  end: Point,
): Seam | null {
  const dx = Math.abs(end.x - start.x),
    dy = Math.abs(end.y - start.y);
  if (Math.max(dx, dy) < 16 || Math.min(dx, dy) > Math.max(dx, dy) * 0.55)
    return null;
  const vertical = dy > dx,
    step = vertical ? r.w / p.w : r.h / p.h;
  const offset = vertical ? start.x - r.x : start.y - r.y;
  const at = Math.round(offset / step);
  if (
    at <= 0 ||
    at >= (vertical ? p.w : p.h) ||
    Math.abs(offset - at * step) > step * 0.34
  )
    return null;
  return { axis: vertical ? "x" : "y", at };
}
