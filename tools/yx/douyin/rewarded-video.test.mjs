import assert from "node:assert/strict";
import test from "node:test";
import { createRewardedVideo } from "./rewarded-video.js";

function gate() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

// Enforce the singleton: destroying it is asynchronous, and its event queue may
// already hold copies of listeners even after offX(listener).
function fixture(configure = () => {}) {
  const ads = [];
  let native;
  const host = {
    tt: {
      createRewardedVideoAd(options) {
        assert.equal(this, host.tt);
        assert.deepEqual(options, { adUnitId: "fixture-only" });
        assert.equal(native, undefined, "recreated before destroy resolved");
        const close = new Set(),
          error = new Set();
        const loading = gate(),
          showing = gate(),
          destroying = gate(),
          started = gate();
        const ad = {
          close,
          error,
          loading,
          showing,
          destroying,
          started,
          shows: 0,
          loads: 0,
          destroys: 0,
          onClose(fn) {
            close.add(fn);
          },
          offClose(fn) {
            close.delete(fn);
          },
          onError(fn) {
            error.add(fn);
          },
          offError(fn) {
            error.delete(fn);
          },
          load() {
            assert.equal(close.size, 1);
            assert.equal(error.size, 1);
            this.loads++;
            return loading.promise;
          },
          show() {
            this.shows++;
            started.resolve();
            return showing.promise;
          },
          destroy() {
            this.destroys++;
            return destroying.promise.then(() => {
              native = undefined;
            });
          },
        };
        configure(ad);
        ads.push(ad);
        native = ad;
        return ad;
      },
    },
  };
  return { host, ads, video: createRewardedVideo("fixture-only", host) };
}

function listener(set) {
  assert.equal(set.size, 1);
  return [...set][0];
}
function cleaned(ad) {
  assert.equal(ad.close.size, 0);
  assert.equal(ad.error.size, 0);
  assert.equal(ad.destroys, 1);
}

const ended = { isEnded: true };
const tick = () => new Promise((done) => setImmediate(done));

test("Web is unavailable, and an absent runtime placement never reaches tt", async () => {
  const { host, ads } = fixture();
  for (const video of [
    createRewardedVideo("fixture-only"),
    createRewardedVideo("fixture-only", {}),
    createRewardedVideo(undefined, host),
    createRewardedVideo("  ", host),
  ]) {
    assert.equal(video.available, false);
    assert.equal(await video.show("round"), "unavailable");
  }
  const video = createRewardedVideo("fixture-only", host);
  await assert.rejects(video.show("  "), TypeError);
  assert.equal(ads.length, 0);
});

test("requires both positive signals; concurrent callers don't share a reward", async () => {
  const { video, ads, host } = fixture();
  const other = createRewardedVideo("fixture-only", host);
  const first = video.show("round-1");
  const ad = ads[0];
  const close = listener(ad.close),
    error = listener(ad.error);
  assert.equal(await video.show("round-1"), "busy");
  assert.equal(await other.show("round-2"), "busy");
  close(ended); // Before show was even requested: ignore.
  ad.loading.resolve();
  await ad.started.promise;
  ad.showing.resolve();
  let settled = false;
  first.then(() => {
    settled = true;
  });
  await tick();
  assert.equal(settled, false, "load/show fulfillment alone cannot pay");
  close(ended);
  close(ended);
  error();
  assert.equal(await first, "completed");
  cleaned(ad);
  video.dispose();
  assert.equal(await other.show("round-2"), "busy"); // Destroy still pending.
  ad.destroying.resolve();
  await tick();
  assert.equal(await other.show("round-1"), "already-completed");
  const second = other.show("round-2");
  const next = ads[1];
  next.loading.resolve();
  await next.started.promise;
  close(ended);
  error(); // Old, queued callbacks cannot complete or fail round 2.
  next.showing.resolve();
  listener(next.close)({ isEnded: false });
  assert.equal(await second, "cancelled");
  cleaned(next);
});

test("close racing show fulfillment: latch the first close, require literal true", async () => {
  for (const event of [
    ended,
    undefined,
    null,
    {},
    { isEnded: false },
    { isEnded: 1 },
    { isEnded: "true" },
    { count: 1 },
  ]) {
    const { video, ads } = fixture();
    const result = video.show("round");
    const ad = ads[0];
    ad.loading.resolve();
    await ad.started.promise;
    const close = listener(ad.close);
    close(event);
    close({ isEnded: event !== ended });
    assert.equal(await video.show("round"), "busy");
    ad.showing.resolve();
    assert.equal(await result, event === ended ? "completed" : "cancelled");
    cleaned(ad);
  }
});

test("an early completed close cannot beat subsequent show rejection or onError", async () => {
  for (const fail of ["reject", "error"]) {
    const { video, ads } = fixture();
    const result = video.show("round");
    const ad = ads[0];
    ad.loading.resolve();
    await ad.started.promise;
    const close = listener(ad.close);
    close(ended);
    if (fail === "error") {
      listener(ad.error)({});
      ad.showing.resolve();
    } else ad.showing.reject(Error("show failed"));
    assert.equal(await result, "failed");
    close(ended);
    cleaned(ad);
  }
});

test("load rejection or platform error stops show, including late load success", async () => {
  for (const fail of ["reject", "error"]) {
    const { video, ads } = fixture();
    const result = video.show("round");
    const ad = ads[0];
    listener(ad.close)(ended);
    if (fail === "reject") ad.loading.reject(Error("no fill"));
    else {
      listener(ad.error)({});
      ad.loading.resolve();
    }
    assert.equal(await result, "failed");
    assert.equal(ad.shows, 0);
    cleaned(ad);
  }
});

test("missing methods, throws, and non-Promise SDK results fail closed", async () => {
  for (const [method, impl, expect] of [
    ["offError", undefined, "unavailable"],
    [
      "onClose",
      () => {
        throw Error("listener");
      },
      "failed",
    ],
    ["load", () => undefined, "failed"],
    [
      "load",
      () => {
        throw Error("load");
      },
      "failed",
    ],
    ["show", () => undefined, "failed"],
    [
      "show",
      function () {
        listener(this.close)(ended);
        throw Error("show");
      },
      "failed",
    ],
  ]) {
    const { video, ads } = fixture((ad) => {
      ad[method] = impl;
    });
    const result = video.show("round");
    const ad = ads[0];
    ad.loading.resolve();
    assert.equal(await result, expect);
    if (method !== "show") assert.equal(ad.shows, 0);
    cleaned(ad);
  }
  const tt = {
    createRewardedVideoAd() {
      throw Error("host");
    },
  };
  const video = createRewardedVideo("fixture-only", { tt });
  assert.equal(await video.show("round"), "failed");
  assert.equal(await video.show("round"), "unavailable");

  const legacy = fixture((ad) => {
    delete ad.destroy;
  });
  assert.equal(await legacy.video.show("round"), "unavailable");
  assert.equal(legacy.ads[0].loads, 0);
  assert.equal(legacy.video.available, false);
});

test("an unearned opportunity can be retried after confirmed destruction", async () => {
  const { video, ads } = fixture();
  const first = video.show("same-revive");
  const ad = ads[0];
  const late = listener(ad.close);
  ad.loading.resolve();
  await ad.started.promise;
  ad.showing.resolve();
  listener(ad.close)({ isEnded: false });
  assert.equal(await first, "cancelled");
  assert.equal(await video.show("same-revive"), "busy");
  ad.destroying.resolve();
  await tick();
  const retry = video.show("same-revive");
  const fresh = ads[1];
  fresh.loading.resolve();
  await fresh.started.promise;
  late({ isEnded: false });
  listener(fresh.close)(ended);
  fresh.showing.resolve();
  assert.equal(await retry, "completed");
  assert.equal(await video.show("same-revive"), "already-completed");
});

test("scene teardown during load, show or close wait settles locally without reward", async () => {
  for (const phase of ["loading", "showing", "shown"]) {
    const { video, ads } = fixture();
    const result = video.show("round");
    const ad = ads[0];
    const close = listener(ad.close);
    if (phase !== "loading") {
      ad.loading.resolve();
      await ad.started.promise;
    }
    if (phase === "shown") {
      ad.showing.resolve();
      await tick();
    }
    video.dispose();
    video.dispose();
    ad.loading.resolve();
    ad.showing.resolve();
    close(ended);
    assert.equal(await result, "disposed");
    assert.equal(video.available, false);
    assert.equal(await video.show("round"), "disposed");
    assert.equal(ad.shows, phase === "loading" ? 0 : 1);
    cleaned(ad);
  }
});

test("no close: timeout neither pays nor reopens a singleton of unknown state", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const failure of ["reject", "void", "throw"]) {
    const { video, ads, host } = fixture((ad) => {
      if (failure === "void") ad.destroy = () => undefined;
      if (failure === "throw")
        ad.destroy = () => {
          throw Error("destroy");
        };
    });
    const result = video.show("round");
    const ad = ads[0];
    ad.loading.resolve();
    await ad.started.promise;
    ad.showing.resolve();
    await tick();
    const lateClose = listener(ad.close);
    t.mock.timers.tick(180_000);
    assert.equal(await result, "timeout");
    assert.equal(ad.close.size + ad.error.size, 0);
    const other = createRewardedVideo("fixture-only", host);
    if (failure === "reject") {
      assert.equal(await other.show("other"), "busy");
      ad.destroying.reject(Error("destroy"));
      await tick();
    }
    lateClose(ended);
    assert.equal(await other.show("other"), "unavailable");
    assert.equal(ads.length, 1);
  }
});
