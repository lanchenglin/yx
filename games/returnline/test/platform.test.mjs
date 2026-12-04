import assert from "node:assert/strict";
import test from "node:test";
import { createPlatform } from "../assets/Platform.ts";

const key = "returnline.profile.v1";
const tick = () => new Promise((done) => setImmediate(done));
const ended = { isEnded: true };

function storageFixture(native = false, initial = null) {
  const values = new Map(initial === null ? [] : [[key, initial]]);
  const reads = [],
    writes = [];
  const get = (name) => {
    reads.push(name);
    return values.get(name) ?? (native ? "" : null);
  };
  const set = (name, value) => {
    writes.push([name, value]);
    values.set(name, value);
  };
  const host = native
    ? { tt: { getStorageSync: get, setStorageSync: set } }
    : { localStorage: { getItem: get, setItem: set } };
  return { host, values, reads, writes, platform: createPlatform(host) };
}

function lifecycleFixture(native = false) {
  const hide = new Set(),
    show = new Set(),
    changes = new Set();
  const removed = [];
  const doc = {
    hidden: false,
    addEventListener(name, fn) {
      assert.equal(this, doc);
      assert.equal(name, "visibilitychange");
      changes.add(fn);
    },
    removeEventListener(name, fn) {
      assert.equal(this, doc);
      assert.equal(name, "visibilitychange");
      removed.push(fn);
      changes.delete(fn);
    },
  };
  const api = {
    onHide(fn) {
      assert.equal(this, api);
      hide.add(fn);
    },
    onShow(fn) {
      assert.equal(this, api);
      show.add(fn);
    },
    offHide(fn) {
      assert.equal(this, api);
      removed.push(fn);
      hide.delete(fn);
    },
    offShow(fn) {
      assert.equal(this, api);
      removed.push(fn);
      show.delete(fn);
    },
  };
  const host = native ? { tt: api, document: doc } : { document: doc };
  return {
    host,
    hide,
    show,
    changes,
    removed,
    doc,
    platform: createPlatform(host),
  };
}

function sidebarFixture() {
  const checks = [],
    opens = [],
    probes = [];
  const api = {
    canIUse(name) {
      assert.equal(this, api);
      probes.push(name);
      return true;
    },
    checkScene(options) {
      assert.equal(this, api);
      assert.equal(options.scene, "sidebar");
      checks.push(options);
    },
    navigateToScene(options) {
      assert.equal(this, api);
      assert.equal(options.scene, "sidebar");
      opens.push(options);
    },
  };
  return { api, checks, opens, probes, platform: createPlatform({ tt: api }) };
}

async function enableSidebar(fixture) {
  const checking = fixture.platform.checkSidebar();
  fixture.checks.at(-1).success({ isExist: true });
  assert.equal(await checking, true);
}

function gate() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function videoFixture(configure = () => {}) {
  const ads = [];
  let native;
  const host = {
    RETURNLINE_CONFIG: { rewardedAdUnitId: " fixture-only " },
    tt: {
      createRewardedVideoAd(options) {
        assert.equal(this, host.tt);
        assert.deepEqual(options, { adUnitId: "fixture-only" });
        assert.equal(
          native,
          undefined,
          "wait for confirmed native destruction",
        );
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
          loads: 0,
          shows: 0,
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
  return { host, ads, platform: createPlatform(host) };
}

function listener(listeners) {
  assert.equal(listeners.size, 1);
  return [...listeners][0];
}

function cleaned(ad) {
  assert.equal(ad.close.size, 0);
  assert.equal(ad.error.size, 0);
  assert.equal(ad.destroys, 1);
}

for (const native of [false, true]) {
  const target = native ? "tt" : "Web";
  test(`${target} storage treats missing/empty keys as absent and uses only its namespace`, () => {
    const f = storageFixture(native);
    f.values.set("another-game.profile.v1", "keep-other-game");
    assert.equal(f.platform.read(), null);
    f.values.set(key, "");
    assert.equal(f.platform.read(), null);
    const profile = '{"version":1,"bestScore":120}';
    assert.equal(f.platform.write(profile), true);
    assert.equal(f.platform.read(), profile);
    assert.equal(f.values.get("another-game.profile.v1"), "keep-other-game");
    assert.ok(f.reads.every((name) => name === key));
    assert.deepEqual(f.writes, [[key, profile]]);
    for (const value of ["", undefined, null, 0, {}, false]) {
      assert.equal(f.platform.write(value), false);
    }
    assert.equal(f.writes.length, 1);
    f.platform.dispose();
    assert.equal(f.platform.read(), null);
    assert.equal(f.platform.write(profile), false);
  });

  test(`${target} preserves corrupt/future raw saves for the profile owner's read-only guard`, () => {
    for (const value of [
      "{corrupt",
      "null",
      "   ",
      '{"version":99,"unknown":"preserve"}',
    ]) {
      const f = storageFixture(native, value);
      assert.equal(f.platform.read(), value);
      f.platform.dispose();
      assert.equal(f.values.get(key), value);
      assert.deepEqual(f.writes, []);
    }
  });

  test(`${target} unreadable records and failed reads cannot be overwritten`, () => {
    for (const value of [42, false, { version: 99 }, ["existing"]]) {
      const f = storageFixture(native, value);
      // Even a write-before-read must discover a pre-existing unreadable record.
      assert.equal(f.platform.write("new profile"), false);
      assert.equal(f.platform.read(), null);
      assert.deepEqual(f.values.get(key), value);
      assert.deepEqual(f.writes, []);
    }
    const f = storageFixture(native, "keep");
    const api = native ? f.host.tt : f.host.localStorage;
    const readMethod = native ? "getStorageSync" : "getItem";
    const saved = api[readMethod];
    api[readMethod] = () => {
      throw Error("storage read denied");
    };
    assert.equal(f.platform.read(), null);
    api[readMethod] = saved;
    assert.equal(f.platform.read(), "keep");
    assert.equal(f.platform.write("overwrite"), false);
    assert.deepEqual(f.writes, []);
    assert.equal(f.values.get(key), "keep");
  });

  test(`${target} write errors return false without claiming persistence`, () => {
    const f = storageFixture(native, "old");
    const api = native ? f.host.tt : f.host.localStorage;
    const method = native ? "setStorageSync" : "setItem";
    api[method] = () => {
      throw Error("quota exhausted");
    };
    assert.equal(f.platform.write("new"), false);
    assert.equal(f.platform.read(), "old");
    assert.equal(f.values.get(key), "old");
  });
}

test("storage accessors may throw; a failing native store never falls through to Web storage", () => {
  let webReads = 0,
    webWrites = 0;
  const localStorage = {
    getItem() {
      webReads++;
      return null;
    },
    setItem() {
      webWrites++;
    },
  };
  const native = createPlatform({
    tt: {
      getStorageSync() {
        throw Error("bridge unavailable");
      },
    },
    localStorage,
  });
  assert.equal(native.write("new"), false);
  assert.equal(native.read(), null);
  assert.deepEqual([webReads, webWrites], [0, 0]);
  const locked = createPlatform({
    get localStorage() {
      throw Error("private mode");
    },
  });
  assert.equal(locked.read(), null);
  assert.equal(locked.write("new"), false);
  for (const host of [{}, null, { tt: {} }]) {
    const platform = createPlatform(host);
    assert.equal(platform.read(), null);
    assert.equal(platform.write("new"), false);
    platform.dispose();
  }
});

test("safe area uses screen dimensions, includes capsule bottom, and scales to logical height", () => {
  const api = {
    getSystemInfoSync() {
      assert.equal(this, api);
      return {
        screenWidth: 390,
        screenHeight: 844,
        windowWidth: 390,
        windowHeight: 760,
        pixelRatio: 3,
        safeArea: { top: 47, bottom: 810 },
      };
    },
    getMenuButtonBoundingClientRect() {
      assert.equal(this, api);
      return { top: 50, bottom: 88, left: 280, right: 380 };
    },
  };
  const platform = createPlatform({ tt: api });
  assert.deepEqual(platform.safeInsets(780, 1688), { top: 176, bottom: 68 });
  assert.deepEqual(platform.safeInsets(390, 844), { top: 88, bottom: 34 });
  // X and Y use independent dimensions, not pixelRatio or a width-only scale.
  assert.deepEqual(platform.safeInsets(780, 844), { top: 88, bottom: 34 });
  api.getMenuButtonBoundingClientRect = () => {
    throw Error("missing capsule");
  };
  assert.deepEqual(platform.safeInsets(780, 1688), { top: 94, bottom: 68 });
});

test("safe area fallback is bounded and finite across missing, invalid, and tiny screens", () => {
  const fallback = { top: 24, bottom: 20 };
  const web = createPlatform({});
  assert.deepEqual(web.safeInsets(390, 844), fallback);
  assert.deepEqual(web.safeInsets(20, 40), { top: 10, bottom: 10 });
  for (const height of [0, -1, Infinity, NaN]) {
    assert.deepEqual(web.safeInsets(390, height), { top: 0, bottom: 0 });
  }
  const api = {
    getSystemInfoSync() {
      throw Error("not available");
    },
  };
  const platform = createPlatform({ tt: api });
  assert.deepEqual(platform.safeInsets(390, 844), fallback);
  for (const system of [
    undefined,
    {},
    { screenWidth: 390, screenHeight: 0 },
    { screenWidth: Infinity, screenHeight: 844 },
  ]) {
    api.getSystemInfoSync = () => system;
    assert.deepEqual(platform.safeInsets(390, 844), fallback);
  }
  api.getSystemInfoSync = () => ({
    screenWidth: 390,
    screenHeight: 844,
    safeArea: { top: "47", bottom: -1 },
  });
  api.getMenuButtonBoundingClientRect = () => ({ bottom: Infinity });
  assert.deepEqual(platform.safeInsets(390, 844), fallback);
  api.getSystemInfoSync = () => ({
    screenWidth: 390,
    screenHeight: 844,
    statusBarHeight: 32,
  });
  assert.deepEqual(platform.safeInsets(390, 844), { top: 32, bottom: 20 });
  api.getSystemInfoSync = () => ({
    screenWidth: 390,
    screenHeight: 844,
    safeArea: { top: 0, bottom: 844 },
  });
  assert.deepEqual(platform.safeInsets(390, 844), { top: 0, bottom: 0 });
  api.getSystemInfoSync = () => ({
    screenWidth: 390,
    screenHeight: 844,
    safeArea: { top: 800, bottom: 20 },
  });
  api.getMenuButtonBoundingClientRect = () => ({ bottom: 840 });
  assert.deepEqual(platform.safeInsets(390, 844), { top: 211, bottom: 211 });
  assert.deepEqual(platform.safeInsets(NaN, 844), fallback);
  platform.dispose();
  assert.deepEqual(platform.safeInsets(390, 844), fallback);
});

for (const native of [false, true]) {
  test(`${native ? "tt" : "Web"} visibility subscriptions remove only their own listeners`, () => {
    const f = lifecycleFixture(native);
    const values = [],
      others = [];
    const off = f.platform.subscribeVisibility((visible) =>
      values.push(visible),
    );
    const secondOff = f.platform.subscribeVisibility((visible) =>
      others.push(visible),
    );
    const foreign = () => {};
    const watched = native ? f.hide : f.changes;
    const late = [...watched][0];
    watched.add(foreign);
    if (native) {
      assert.equal(f.changes.size, 0, "native lifecycle is authoritative");
      for (const fn of f.hide) fn();
      for (const fn of f.show) fn();
    } else {
      f.doc.hidden = true;
      for (const fn of f.changes) fn();
      f.doc.hidden = false;
      for (const fn of f.changes) fn();
    }
    assert.deepEqual(values, [false, true]);
    assert.deepEqual(others, [false, true]);
    off();
    off();
    late();
    assert.deepEqual(values, [false, true]);
    assert.equal(watched.size, 2);
    f.platform.dispose();
    f.platform.dispose();
    secondOff();
    assert.deepEqual([...watched], [foreign]);
    assert.equal(f.removed.length, native ? 4 : 2);
    assert.equal(f.show.size, 0);
    f.platform.subscribeVisibility(() =>
      assert.fail("subscribed after disposal"),
    )();
    late();
    assert.deepEqual(values, [false, true]);
  });
}

test("visibility skips incomplete APIs and cleans remaining hooks even when teardown throws", () => {
  const f = lifecycleFixture(true);
  delete f.host.tt.offHide;
  f.platform.subscribeVisibility(() => {});
  assert.equal(f.hide.size, 0);
  assert.equal(f.show.size, 1);
  f.platform.dispose();
  assert.equal(f.show.size, 0);
  const g = lifecycleFixture(true);
  let called = 0;
  g.host.tt.onHide = (fn) => {
    g.hide.add(fn);
    throw Error("registered then failed");
  };
  g.host.tt.offHide = () => {
    throw Error("already detached");
  };
  g.platform.subscribeVisibility(() => {
    called++;
  });
  const late = listener(g.hide);
  g.platform.dispose();
  assert.equal(g.show.size, 0);
  late();
  assert.equal(called, 0);
  const platform = createPlatform({
    get document() {
      throw Error("no document");
    },
  });
  platform.subscribeVisibility(() => assert.fail("unexpected callback"))();
  platform.dispose();
});

test("constructing a platform never starts storage, network, login, ads, or sidebar APIs", () => {
  const unexpected = () => assert.fail("automatic platform activity");
  const platform = createPlatform({
    RETURNLINE_CONFIG: { rewardedAdUnitId: "fixture-only" },
    fetch: unexpected,
    tt: {
      login: unexpected,
      request: unexpected,
      createRewardedVideoAd: unexpected,
      getStorageSync: unexpected,
      setStorageSync: unexpected,
      checkScene: unexpected,
      navigateToScene: unexpected,
    },
  });
  assert.equal(platform.video.available, true);
  platform.dispose();
});

test("sidebar requires both functions and both optional capability probes", async () => {
  for (const change of [
    { checkScene: undefined },
    { navigateToScene: undefined },
    { canIUse: (name) => name !== "checkScene" },
    { canIUse: (name) => name !== "navigateToScene" },
    { canIUse: () => "true" },
    { canIUse: null },
    {
      canIUse() {
        throw Error("unsupported bridge");
      },
    },
  ]) {
    const f = sidebarFixture();
    Object.assign(f.api, change);
    assert.equal(await f.platform.checkSidebar(), false);
    assert.equal(await f.platform.openSidebar(), "unavailable");
    assert.deepEqual([f.checks.length, f.opens.length], [0, 0]);
    f.platform.dispose();
  }
  const f = sidebarFixture();
  await enableSidebar(f);
  assert.deepEqual(f.probes, ["checkScene", "navigateToScene"]);
  delete f.api.canIUse;
  await enableSidebar(f);
  delete f.api.navigateToScene;
  assert.equal(await f.platform.openSidebar(), "unavailable");
  assert.equal(await createPlatform({}).checkSidebar(), false);
});

test("sidebar accepts only isExist === true, deduplicates checks, and does not auto-navigate", async () => {
  const f = sidebarFixture();
  assert.equal(await f.platform.openSidebar(), "unavailable");
  for (const result of [
    undefined,
    null,
    {},
    { isExist: false },
    { isExist: 1 },
    { isExist: "true" },
  ]) {
    await enableSidebar(f);
    const count = f.checks.length;
    const pending = f.platform.checkSidebar();
    assert.equal(f.platform.checkSidebar(), pending);
    assert.equal(f.checks.length, count + 1);
    assert.equal(await f.platform.openSidebar(), "unavailable");
    f.checks.at(-1).success(result);
    f.checks.at(-1).success({ isExist: true });
    assert.equal(await pending, false);
    assert.equal(await f.platform.openSidebar(), "unavailable");
  }
  assert.equal(f.opens.length, 0);
  const failed = f.platform.checkSidebar();
  f.checks.at(-1).fail();
  assert.equal(await failed, false);
  f.api.checkScene = () => {
    throw Error("bridge failed");
  };
  assert.equal(await f.platform.checkSidebar(), false);
  f.platform.dispose();
});

test("sidebar navigation stays on the explicit click stack and settles only once", async () => {
  const f = sidebarFixture();
  await enableSidebar(f);
  assert.equal(f.opens.length, 0);
  const click = f.platform.openSidebar();
  assert.equal(f.opens.length, 1, "navigation must happen before any await");
  assert.equal(await f.platform.openSidebar(), "busy");
  f.opens[0].success({});
  f.opens[0].fail();
  assert.equal(await click, "opened");
  const retry = f.platform.openSidebar();
  f.opens[1].fail();
  f.opens[1].success({});
  assert.equal(await retry, "failed");
  assert.equal(await f.platform.openSidebar(), "unavailable");
  await enableSidebar(f);
  f.api.navigateToScene = () => {
    throw Error("navigation denied");
  };
  assert.equal(await f.platform.openSidebar(), "failed");
  f.platform.dispose();
});

test("sidebar waits at most 3 seconds; late callbacks cannot unlock newer operations", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = sidebarFixture();
  let settled = false;
  const check = f.platform.checkSidebar();
  check.then(() => {
    settled = true;
  });
  t.mock.timers.tick(2999);
  await Promise.resolve();
  assert.equal(settled, false);
  t.mock.timers.tick(1);
  assert.equal(await check, false);
  const next = f.platform.checkSidebar();
  f.checks[0].success({ isExist: true });
  assert.equal(await f.platform.openSidebar(), "unavailable");
  f.checks[1].success({ isExist: true });
  assert.equal(await next, true);
  const click = f.platform.openSidebar();
  t.mock.timers.tick(3000);
  assert.equal(await click, "failed");
  await enableSidebar(f);
  const retry = f.platform.openSidebar();
  f.opens[0].success({});
  assert.equal(await f.platform.openSidebar(), "busy");
  f.opens[1].success({});
  assert.equal(await retry, "opened");
  f.platform.dispose();
});

test("sidebar disposal settles all pending work and ignores late callbacks", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = sidebarFixture();
  await enableSidebar(f);
  const click = f.platform.openSidebar();
  const check = f.platform.checkSidebar();
  f.platform.dispose();
  f.platform.dispose();
  assert.equal(await click, "unavailable");
  assert.equal(await check, false);
  f.checks.at(-1).success({ isExist: true });
  f.opens[0].success({});
  t.mock.timers.tick(3000);
  assert.equal(await f.platform.checkSidebar(), false);
  assert.equal(await f.platform.openSidebar(), "unavailable");
  assert.equal(f.opens.length, 1);
});

test("synchronous sidebar callbacks remain settled if the bridge subsequently throws", async () => {
  const f = sidebarFixture();
  f.api.checkScene = (options) => {
    options.success({ isExist: true });
    throw Error("late");
  };
  f.api.navigateToScene = (options) => {
    options.success({});
    throw Error("late");
  };
  assert.equal(await f.platform.checkSidebar(), true);
  assert.equal(await f.platform.openSidebar(), "opened");
  assert.equal(await f.platform.openSidebar(), "opened");
  f.platform.dispose();
});

test("video is unavailable without an explicit string placement and native factory", async () => {
  const f = videoFixture();
  for (const config of [
    undefined,
    {},
    { rewardedAdUnitId: undefined },
    { rewardedAdUnitId: "" },
    { rewardedAdUnitId: "  " },
    { rewardedAdUnitId: 1 },
  ]) {
    const platform = createPlatform({
      tt: f.host.tt,
      RETURNLINE_CONFIG: config,
    });
    assert.equal(platform.video.available, false);
    assert.equal(await platform.video.show("round"), "unavailable");
    platform.dispose();
  }
  for (const host of [
    {},
    { RETURNLINE_CONFIG: { rewardedAdUnitId: "fixture-only" } },
    {
      tt: f.host.tt,
      get RETURNLINE_CONFIG() {
        throw Error("not configured");
      },
    },
  ]) {
    const platform = createPlatform(host);
    assert.equal(platform.video.available, false);
    assert.equal(await platform.video.show("round"), "unavailable");
  }
  await assert.rejects(f.platform.video.show("  "), TypeError);
  assert.equal(f.ads.length, 0);
  f.platform.dispose();
  assert.equal(await f.platform.video.show("round"), "disposed");
});

test("video requires show fulfillment and strict completion; concurrent and repeated requests cannot double-pay", async () => {
  const f = videoFixture();
  const video = f.platform.video;
  const other = createPlatform(f.host);
  const result = video.show("round-1");
  const ad = f.ads[0];
  const close = listener(ad.close),
    error = listener(ad.error);
  assert.equal(await video.show("round-1"), "busy");
  assert.equal(await other.video.show("round-2"), "busy");
  close(ended); // Loading is not showing.
  ad.loading.resolve();
  await ad.started.promise;
  ad.showing.resolve();
  let settled = false;
  result.then(() => {
    settled = true;
  });
  await tick();
  assert.equal(settled, false, "show fulfillment alone never grants a reward");
  close(ended);
  close(ended);
  error({});
  assert.equal(await result, "completed");
  cleaned(ad);
  assert.equal(await video.show("round-1"), "already-completed");
  assert.equal(await other.video.show("round-2"), "busy");
  ad.destroying.resolve();
  await tick();
  f.platform.dispose();
  assert.equal(await other.video.show("round-1"), "already-completed");
  const next = other.video.show("round-2");
  const ad2 = f.ads[1];
  ad2.loading.resolve();
  await ad2.started.promise;
  close(ended);
  error({}); // Queued old callbacks cannot affect the new opportunity.
  ad2.showing.resolve();
  listener(ad2.close)({ isEnded: false });
  assert.equal(await next, "cancelled");
  cleaned(ad2);
  ad2.destroying.resolve();
  await tick();
  const retry = other.video.show("round-2");
  const ad3 = f.ads[2];
  ad3.loading.resolve();
  await ad3.started.promise;
  listener(ad3.close)(ended);
  ad3.showing.resolve();
  assert.equal(
    await retry,
    "completed",
    "cancellation did not consume the opportunity",
  );
  cleaned(ad3);
  other.dispose();
});

test("video latches first close and accepts only literal isEnded true, not count/share substitutes", async () => {
  for (const event of [
    ended,
    undefined,
    null,
    {},
    { isEnded: false },
    { isEnded: 1 },
    { isEnded: "true" },
    { count: 1 },
    { count: 9, isEnded: false },
  ]) {
    const f = videoFixture();
    const result = f.platform.video.show("round");
    const ad = f.ads[0];
    ad.loading.resolve();
    await ad.started.promise;
    const close = listener(ad.close);
    close(event);
    close({ isEnded: event !== ended });
    assert.equal(await f.platform.video.show("round"), "busy");
    ad.showing.resolve();
    assert.equal(await result, event === ended ? "completed" : "cancelled");
    cleaned(ad);
    f.platform.dispose();
  }
});

test("video load/show failures and errors never reward an earlier completed close", async () => {
  for (const failure of [
    "load-reject",
    "load-error",
    "show-reject",
    "show-error",
  ]) {
    const f = videoFixture();
    const result = f.platform.video.show("round");
    const ad = f.ads[0];
    if (failure.startsWith("load")) {
      listener(ad.close)(ended);
      if (failure === "load-reject") ad.loading.reject(Error("no fill"));
      else {
        listener(ad.error)({});
        ad.loading.resolve();
      }
    } else {
      ad.loading.resolve();
      await ad.started.promise;
      listener(ad.close)(ended);
      if (failure === "show-reject") ad.showing.reject(Error("display failed"));
      else {
        listener(ad.error)({});
        ad.showing.resolve();
      }
    }
    assert.equal(await result, "failed");
    if (failure.startsWith("load")) assert.equal(ad.shows, 0);
    cleaned(ad);
    f.platform.dispose();
  }
});

test("video timeouts do not infer completion and disposal cleans listeners during load/show", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const phase of ["loading", "showing", "shown"]) {
    const f = videoFixture();
    const result = f.platform.video.show("round");
    const ad = f.ads[0];
    const late = listener(ad.close);
    if (phase !== "loading") {
      ad.loading.resolve();
      await ad.started.promise;
      if (phase === "shown") {
        ad.showing.resolve();
        await tick();
      }
    }
    t.mock.timers.tick(180_000);
    assert.equal(await result, "timeout");
    cleaned(ad);
    late(ended);
    f.platform.dispose();
    assert.equal(f.platform.video.available, false);
  }
  for (const showing of [false, true]) {
    const f = videoFixture();
    const result = f.platform.video.show("round");
    const ad = f.ads[0],
      late = listener(ad.close);
    if (showing) {
      ad.loading.resolve();
      await ad.started.promise;
      late(ended);
    }
    f.platform.dispose();
    f.platform.dispose();
    assert.equal(await result, "disposed");
    cleaned(ad);
    ad.loading.resolve();
    ad.showing.resolve();
    late(ended);
    await tick();
    if (!showing) assert.equal(ad.shows, 0);
    assert.equal(await f.platform.video.show("round"), "disposed");
  }
});

test("video missing required cleanup or unconfirmed destruction permanently fails closed", async () => {
  const missing = videoFixture((ad) => {
    delete ad.offClose;
  });
  assert.equal(await missing.platform.video.show("round"), "unavailable");
  assert.equal(missing.ads[0].loads, 0);
  assert.equal(missing.ads[0].shows, 0);
  for (const destroy of [
    () => undefined,
    () => {
      throw Error("destruction failed");
    },
    () => Promise.reject(Error("destruction rejected")),
  ]) {
    const f = videoFixture((ad) => {
      ad.destroy = destroy;
    });
    const result = f.platform.video.show("round");
    const ad = f.ads[0];
    listener(ad.error)({});
    assert.equal(await result, "failed");
    await tick();
    assert.equal(f.platform.video.available, false);
    const next = createPlatform(f.host);
    assert.equal(next.video.available, false);
    assert.equal(await next.video.show("next"), "unavailable");
    f.platform.dispose();
    next.dispose();
  }
});
