import assert from "node:assert/strict";
import test from "node:test";
import { createGamePlatform } from "./platform.js";

test("Web substitute: namespaced persistence across instances and lifecycle cleanup", async () => {
  const db = new Map();
  const document = Object.assign(new EventTarget(), { hidden: false });
  const host = {
    document,
    localStorage: {
      getItem: (k) => db.get(k),
      setItem: (k, v) => db.set(k, v),
    },
  };
  const game = createGamePlatform("tap.v1", host);
  assert.equal(game.read("best"), null);
  assert.equal(game.write("best", "3"), true);
  assert.equal(createGamePlatform("tap.v1", host).read("best"), "3");
  assert.equal(createGamePlatform("another-game", host).read("best"), null);
  const events = [];
  const off = game.onVisibility((v) => events.push(v));
  for (const hidden of [true, false, true]) {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
    if (!hidden) off();
  }
  assert.deepEqual(events, [false, true]);
  assert.deepEqual(await game.login().result, {
    kind: "guest",
    reason: "unavailable",
  });
});

test("tt fixture: lifecycle, storage, and code delivery (not an authenticated account)", async () => {
  const callbacks = new Map();
  const db = new Map();
  const tt = {
    login: ({ force, success }) => {
      assert.equal(force, false);
      success({ code: "fixture" });
    },
    setStorageSync: (key, val) => db.set(key, val),
    getStorageSync: (key) => db.get(key),
  };
  for (const name of ["Show", "Hide"]) {
    tt[`on${name}`] = (f) => callbacks.set(name, f);
    tt[`off${name}`] = (f) => {
      assert.equal(f, callbacks.get(name));
      callbacks.delete(name);
    };
  }
  const game = createGamePlatform("test", { tt });
  assert.equal(game.write("count", "1"), true);
  assert.equal(createGamePlatform("test", { tt }).read("count"), "1");
  const events = [];
  const off = game.onVisibility((v) => events.push(v));
  callbacks.get("Hide")();
  callbacks.get("Show")();
  off();
  off();
  assert.deepEqual(events, [false, true]);
  assert.equal(callbacks.size, 0);
  assert.deepEqual(await game.login().result, {
    kind: "code",
    code: "fixture",
  });
});

test("broken or unavailable host APIs leave gameplay in guest/session mode", async () => {
  const tt = {
    setStorageSync() {
      throw Error("quota");
    },
    login() {
      throw Error("offline");
    },
  };
  const game = createGamePlatform("test", { tt });
  assert.equal(game.read("count"), null);
  assert.equal(game.write("count", "0"), false);
  assert.equal(game.read("count"), "0");
  game.onVisibility(() => assert.fail())();
  assert.deepEqual(await game.login().result, {
    kind: "guest",
    reason: "unavailable",
  });
});

test("caller cancel, platform cancel, timeout and late callbacks", async () => {
  let request;
  const game = createGamePlatform("test", {
    tt: {
      login(opts) {
        request = opts;
      },
    },
  });
  const attempt = game.login();
  attempt.cancel();
  request.success({ code: "late" });
  attempt.cancel();
  assert.deepEqual(await attempt.result, {
    kind: "guest",
    reason: "cancelled",
  });
  const dismissed = game.login();
  request.fail({ errMsg: "login:fail cancel" });
  assert.deepEqual(await dismissed.result, {
    kind: "guest",
    reason: "cancelled",
  });
  const idle = game.login({ timeoutMs: 1 });
  assert.deepEqual(await idle.result, { kind: "guest", reason: "timeout" });
  request.success({ code: "late" });
});
