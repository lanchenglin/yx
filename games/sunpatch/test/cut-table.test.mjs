import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CutTable,
  patchRect,
  readSeam,
  hasSun,
  sunDisk,
} from "../assets/CutTable.ts";
import { PATTERNS, PER_TIER } from "../assets/Orders.ts";
import { readFileSync } from "node:fs";
const routes = JSON.parse(
  readFileSync(new URL("./routes.json", import.meta.url), "utf8"),
);
function play(t, route) {
  for (const [action, i, at] of route) {
    if (action === "hang") hang(t, t.pieces[i]);
    else cut(t, t.pieces[i], action, at);
  }
}

// Check the actual source cells, not just total area (overlap can hide a hole).
function partition(t) {
  const cells = new Set();
  for (const p of [...t.pieces, ...t.hung]) {
    for (let x = p.x; x < p.x + p.w; x++)
      for (let y = p.y; y < p.y + p.h; y++) {
        assert.ok(x >= 0 && x < t.pattern.w && y >= 0 && y < t.pattern.h);
        assert.ok(!cells.has(`${x},${y}`));
        cells.add(`${x},${y}`);
      }
  }
  assert.equal(cells.size, t.pattern.w * t.pattern.h);
}
function cut(t, p, axis, at) {
  assert.ok(t.cut(p.id, { axis, at }));
  partition(t);
}
function hang(t, p) {
  assert.ok(t.hang(p.id));
  partition(t);
}
function first(t) {
  cut(t, t.pieces[0], "x", 1);
  hang(t, t.pieces[0]);
}

test("three evenings, rotated handoff, locked finish and replay", () => {
  const t = new CutTable();
  assert.equal(t.next(), false);
  first(t);
  assert.equal(t.cut(t.pieces[0].id, { axis: "y", at: 1 }), false);
  assert.ok(t.next());
  cut(t, t.pieces[0], "x", 1);
  hang(t, t.pieces[0]);
  hang(t, t.pieces[0]);
  assert.ok(t.next());
  cut(t, t.pieces[0], "x", 3);
  cut(t, t.pieces[0], "y", 2);
  assert.deepEqual(
    t.pieces.map((p) => [p.x, p.y, p.w, p.h]),
    [
      [0, 0, 3, 2],
      [0, 2, 3, 2],
      [3, 0, 2, 4],
    ],
  );
  for (let i = 0; i < 3; i++) hang(t, t.pieces[0]);
  assert.ok(t.finished);
  assert.ok(t.next());
  assert.equal(t.stage, 3);
  play(t, routes[3]);
  assert.equal(t.next(), false); // The end of a tier returns to the book, not the next difficulty.
  assert.ok(t.select(0));
  assert.deepEqual(t, new CutTable());
});
test("wrong first cut still fills first order, remaining area is nine but no frame fits", () => {
  const t = new CutTable();
  first(t);
  t.next();
  cut(t, t.pieces[0], "y", 2);
  cut(t, t.pieces[1], "x", 3);
  hang(t, t.pieces[1]);
  assert.equal(
    t.pieces.reduce((a, p) => a + p.w * p.h, 0),
    9,
  );
  const { piece, frame, overlap } = t.compare(t.order);
  assert.deepEqual(
    [piece.w, piece.h, frame.w, frame.h, overlap],
    [4, 2, 3, 3, 6],
  );
  assert.equal(t.hang(piece.id), false);
  assert.equal(t.next(), false);
  t.reset();
  assert.equal(t.stage, 1);
  assert.deepEqual(t.pieces, [{ id: 0, x: 0, y: 0, w: 4, h: 3 }]);
  assert.equal(t.hung.length, 0);
});
test("invalid cuts, stale pieces and wrong-sized orders are inert", () => {
  const t = new CutTable();
  for (const at of [-1, 0, 3, 1.5, NaN])
    assert.equal(t.cut(0, { axis: "x", at }), false);
  assert.equal(t.hang(0), false);
  assert.equal(t.cuts, 0);
  cut(t, t.pieces[0], "x", 1);
  assert.equal(t.cut(0, { axis: "y", at: 1 }), false);
  assert.equal(t.hang(0), false);
  assert.equal(t.cuts, 1);
});
test("a short tap, outer edge, diagonal or cell-centre swipe is not a snip", () => {
  const t = new CutTable(),
    p = t.pieces[0],
    r = patchRect(t.pattern, p),
    x = r.x + r.w / 3,
    y = r.y + 12;
  const swipe = (a, b, dx, dy) =>
    readSeam(p, r, { x: a, y: b }, { x: a + dx, y: b + dy });
  assert.equal(swipe(x, y, 0, 4), null);
  assert.equal(swipe(x, y, 35, 38), null);
  assert.equal(swipe(r.x, y, 0, 65), null);
  assert.equal(swipe(x + r.w / 6, y, 1, 70), null);
  assert.deepEqual(swipe(x + 3, y, -1, 50), { axis: "x", at: 1 });
  assert.deepEqual(swipe(r.x + 40, r.y + r.h / 2, -40, 1), {
    axis: "y",
    at: 1,
  });
});

test("all twelve commissions have playable solutions with intact source cells", () => {
  assert.equal(PATTERNS.length, 12);
  assert.equal(routes.length, 12);
  for (let stage = 0; stage < PATTERNS.length; stage++) {
    const t = new CutTable();
    assert.ok(t.select(stage));
    assert.equal(t.tier, Math.floor(stage / PER_TIER));
    assert.equal(
      t.pattern.orders.filter((o) => o.sun).length,
      stage < 8 ? 0 : 1,
    );
    play(t, routes[stage]);
    assert.ok(t.finished, `unsolved commission ${stage}`);
    assert.equal(t.hung.length, t.pattern.orders.length);
    t.hung.forEach((p, i) => {
      assert.ok(t.accepts(p, t.pattern.orders[i]));
    });
  }
});
test("unlocked selection validates indices, and replay resets pieces, not difficulty", () => {
  const t = new CutTable();
  for (const stage of [-1, 12, 1.5, NaN]) assert.equal(t.select(stage), false);
  assert.ok(t.select(11));
  cut(t, t.pieces[0], "x", 1);
  t.reset();
  assert.equal(t.stage, 11);
  assert.equal(t.cuts, 0);
  assert.equal(t.pieces.length, 1);
  assert.equal(t.hung.length, 0);
});
test("sun order rejects an exact-sized wrong swatch without consuming it", () => {
  let tested = false;
  for (let stage = 8; stage < 12; stage++) {
    const t = new CutTable();
    t.select(stage);
    for (const step of routes[stage]) {
      if (t.order?.sun) {
        const wrong = t.pieces.find(
          (p) =>
            !hasSun(p, t.pattern) &&
            ((p.w === t.order.w && p.h === t.order.h) ||
              (p.h === t.order.w && p.w === t.order.h)),
        );
        if (wrong) {
          const before = JSON.stringify(t);
          assert.equal(t.hang(wrong.id), false);
          assert.equal(JSON.stringify(t), before);
          tested = true;
        }
      }
      play(t, [step]);
    }
  }
  assert.ok(tested, "fixtures must contain a real same-size false choice");
});
test("a sun cut through its edge is not complete, even when its centre survives", () => {
  const sheet = { w: 6, h: 4 },
    disk = sunDisk(sheet);
  assert.equal(hasSun({ x: 3, y: 0, w: 3, h: 4 }, sheet), true);
  assert.ok(disk.x > 4);
  assert.equal(hasSun({ x: 4, y: 0, w: 2, h: 4 }, sheet), false);
  const t = new CutTable();
  t.select(8);
  const best = t.compare({ ...t.order, sun: true });
  assert.ok(best.usable);
  assert.ok(
    hasSun(
      {
        x: best.piece.x + best.offset.x,
        y: best.piece.y + best.offset.y,
        ...best.frame,
      },
      t.pattern,
    ),
  );
});
