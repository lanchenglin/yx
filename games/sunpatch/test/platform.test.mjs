import { test } from "node:test";
import assert from "node:assert/strict";
import { bookProgress, BOOK_KEY } from "../assets/BookProgress.ts";
import { readFrame, safeInsets } from "../assets/SafeFrame.ts";

const memory = (value) => ({
  getItem(key) {
    assert.equal(key, BOOK_KEY);
    return value;
  },
  setItem(key, next) {
    assert.equal(key, BOOK_KEY);
    value = next;
  },
});
test("Web null and Douyin empty-string storage both persist the first stamp", () => {
  for (const initial of [null, undefined, "", "0"]) {
    const store = memory(initial),
      progress = bookProgress(store, 12);
    assert.equal(progress.cleared, 0);
    assert.equal(progress.complete(8), true);
    assert.equal(bookProgress(store, 12).cleared, 256);
    assert.equal(progress.complete(0), true);
    assert.equal(bookProgress(store, 12).cleared, 257);
  }
});
test("bad data, future data and failed reads are never overwritten", () => {
  for (const value of ["{}", "4096", "65535", "-1", "NaN", "1.5", 3]) {
    const store = memory(value),
      progress = bookProgress(store, 12);
    assert.equal(progress.complete(0), false);
    assert.equal(progress.cleared, 1);
    assert.equal(store.getItem(BOOK_KEY), value);
  }
  const p = bookProgress(
    {
      getItem() {
        throw Error("denied");
      },
      setItem() {
        assert.fail("must not overwrite unreadable storage");
      },
    },
    12,
  );
  assert.equal(p.complete(0), false);
});
test("quota failures retain all stamps in memory, invalid stage is inert", () => {
  const p = bookProgress(
    {
      getItem: () => "1",
      setItem() {
        throw Error("quota");
      },
    },
    12,
  );
  assert.equal(p.complete(11), false);
  assert.equal(p.cleared, 2049);
  assert.equal(p.persisted, false);
  for (const stage of [-1, 12, NaN, 1.5])
    assert.equal(p.complete(stage), false);
  assert.equal(p.cleared, 2049);
});
test("safe layout clears capsule and home indicator, with screen rather than window dimensions", () => {
  const info = {
    windowWidth: 390,
    windowHeight: 800,
    screenWidth: 390,
    screenHeight: 844,
    safeArea: { left: 0, top: 44, right: 390, bottom: 810 },
  };
  const menu = { left: 278, top: 50, right: 374, bottom: 82 };
  assert.deepEqual(safeInsets(info, menu), {
    left: 0,
    right: 0,
    top: 90 / 844,
    bottom: 34 / 844,
  });
  assert.deepEqual(
    readFrame({
      getSystemInfoSync: () => info,
      getMenuButtonBoundingClientRect: () => menu,
    }),
    safeInsets(info, menu),
  );
});
test("missing or throwing capsule API uses a bounded fallback; Web stays unchanged", () => {
  const info = {
    windowWidth: 360,
    windowHeight: 640,
    safeArea: { left: 0, top: 24, right: 360, bottom: 620 },
  };
  assert.equal(
    readFrame({
      getSystemInfoSync: () => info,
      getMenuButtonBoundingClientRect() {
        throw Error();
      },
    }).top,
    72 / 640,
  );
  assert.equal(
    safeInsets(info, { left: 0, top: 500, right: 360, bottom: 600 }).top,
    72 / 640,
  );
  assert.deepEqual(readFrame(undefined), {
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  });
  assert.deepEqual(
    readFrame({
      getSystemInfoSync() {
        throw Error();
      },
    }),
    readFrame(undefined),
  );
  assert.deepEqual(
    safeInsets({ windowWidth: NaN, windowHeight: 640 }),
    readFrame(undefined),
  );
});
