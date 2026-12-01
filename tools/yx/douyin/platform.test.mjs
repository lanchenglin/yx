import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { createGamePlatform } from "./platform.js";
import { latchWav } from "./demo/click.js";
import { openLocks } from "./demo/locks.js";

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

const clip = {
  webData: `data:audio/wav;base64,${Buffer.from(latchWav()).toString("base64")}`,
  packagePath: "demo/click.wav",
};

test("inline Web sound and package-local tt sound are byte-identical original PCM", async () => {
  const bytes = await readFile(new URL("./demo/click.wav", import.meta.url));
  assert.deepEqual(bytes, Buffer.from(latchWav()));
  assert.equal(bytes.toString("ascii", 8, 12), "WAVE");
  assert.equal(bytes.readUInt32LE(40), bytes.length - 44);
});

function webAudio() {
  const document = Object.assign(new EventTarget(), { hidden: true });
  const activation = { isActive: false };
  const players = [];
  class Audio extends EventTarget {
    constructor() {
      super();
      players.push(this);
    }
    play() {
      return new Promise((resolve, reject) =>
        Object.assign(this, { resolve, reject }),
      );
    }
    pause() {
      this.paused = true;
    }
    removeAttribute(key) {
      delete this[key];
    }
    load() {
      this.releases = (this.releases ?? 0) + 1;
    }
  }
  const host = { Audio, document, navigator: { userActivation: activation } };
  const hide = (hidden) => {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  return { host, activation, players, hide };
}

test("Web: gesture/initial visibility gates; hide, mute and dispose abort pending audio without replay", async () => {
  const { host, activation, players, hide } = webAudio();
  const sound = createGamePlatform("web", host).createSound(clip);
  activation.isActive = true;
  assert.equal(await sound.playFromGesture(), false); // Born in a background tab.
  activation.isActive = false;
  hide(false);
  assert.equal(await sound.playFromGesture(), false);
  assert.equal(players.length, 0);
  activation.isActive = true;
  const first = sound.playFromGesture();
  assert.equal(players[0].src, clip.webData);
  hide(true);
  assert.equal(players[0].releases, 1);
  assert.equal(players[0].paused, true);
  assert.equal(players[0].src, undefined);
  assert.equal(await sound.playFromGesture(), false);
  hide(false);
  assert.equal(players.length, 1);
  const second = sound.playFromGesture();
  players[0].reject(Error("late rejection"));
  assert.equal(await first, false);
  assert.equal(players[1].releases, undefined);
  players[1].resolve();
  assert.equal(await second, true);
  sound.setMuted(true);
  assert.equal(players[1].releases, 1);
  assert.equal(await sound.playFromGesture(), false);
  sound.setMuted(false);
  assert.equal(players.length, 2);
  const last = sound.playFromGesture();
  sound.dispose();
  sound.dispose();
  players[2].resolve();
  assert.equal(await last, false);
  assert.equal(players[2].releases, 1);
  hide(true);
  hide(false);
  sound.setMuted(false);
  assert.equal(await sound.playFromGesture(), false);
});

test("Web: denied play or media error releases the voice; natural end and rapid taps are safe", async () => {
  const { host, activation, players, hide } = webAudio();
  hide(false);
  activation.isActive = true;
  const sound = createGamePlatform("web", host).createSound(clip);
  const denied = sound.playFromGesture();
  players[0].reject(Error("NotAllowedError"));
  assert.equal(await denied, false);
  const decoding = sound.playFromGesture();
  players[1].dispatchEvent(new Event("error"));
  players[1].resolve();
  assert.equal(await decoding, false);
  const superseded = sound.playFromGesture();
  const accepted = sound.playFromGesture();
  players[2].resolve();
  players[3].resolve();
  assert.equal(await superseded, false);
  assert.equal(await accepted, true);
  players[3].dispatchEvent(new Event("ended"));
  sound.dispose();
  assert.deepEqual(
    players.map((p) => p.releases),
    [1, 1, 1, 1],
  );
});

function ttAudio() {
  const events = { Show: new Set(), Hide: new Set() },
    players = [],
    store = new Map();
  const tt = {
    onShow: (f) => events.Show.add(f),
    offShow: (f) => events.Show.delete(f),
    onHide: (f) => events.Hide.add(f),
    offHide: (f) => events.Hide.delete(f),
    getStorageSync: (k) => store.get(k),
    setStorageSync: (k, v) => store.set(k, v),
    createInnerAudioContext() {
      const p = {
        stops: 0,
        destroys: 0,
        onEnded(f) {
          this.ended = f;
        },
        offEnded(f) {
          if (this.ended === f) delete this.ended;
        },
        onError(f) {
          this.error = f;
        },
        offError(f) {
          if (this.error === f) delete this.error;
        },
        play() {
          this.played = true;
        },
        stop() {
          this.stops++;
        },
        destroy() {
          this.destroys++;
        },
      };
      players.push(p);
      return p;
    },
  };
  return {
    tt,
    players,
    store,
    events,
    emit: (name) => events[name].forEach((f) => f()),
  };
}

test("tt: local source, one voice, stale native callbacks, hide/show, mute and scene teardown", async () => {
  const { tt, players, emit, events } = ttAudio();
  const sound = createGamePlatform("tt", { tt }).createSound(clip);
  assert.equal(players.length, 0);
  assert.equal(await sound.playFromGesture(), true);
  const first = players[0],
    late = first.error;
  assert.equal(first.autoplay, false);
  assert.equal(first.src, clip.packagePath);
  assert.equal(first.played, true);
  assert.equal(await sound.playFromGesture(), true);
  late();
  assert.equal(first.destroys, 1);
  assert.equal(first.ended, undefined);
  assert.equal(first.error, undefined);
  assert.equal(players[1].destroys, 0);
  emit("Hide");
  assert.equal(players[1].stops, 1);
  assert.equal(players[1].destroys, 1);
  assert.equal(await sound.playFromGesture(), false);
  emit("Show");
  assert.equal(players.length, 2);
  await sound.playFromGesture();
  players[2].error();
  await sound.playFromGesture();
  players[3].ended();
  await sound.playFromGesture();
  sound.setMuted(true);
  emit("Hide");
  emit("Show");
  assert.equal(await sound.playFromGesture(), false);
  sound.setMuted(false);
  assert.equal(players.length, 5);
  await sound.playFromGesture();
  sound.dispose();
  sound.dispose();
  assert.ok(
    players.every(
      (p) => p.stops === 1 && p.destroys === 1 && !p.error && !p.ended,
    ),
  );
  assert.equal(events.Show.size + events.Hide.size, 0);
  assert.equal(await sound.playFromGesture(), false);
});

test("sound fails silent on unavailable or broken host; network and escaping sources are rejected", async () => {
  const { tt, players } = ttAudio();
  for (const host of [
    {},
    { tt: {} },
    { tt: { ...tt, createInnerAudioContext: undefined } },
    {
      tt: {
        ...tt,
        onHide() {
          throw Error("cannot observe hide");
        },
      },
    },
    {
      document: new EventTarget(),
      Audio: class {
        constructor() {
          throw Error("unavailable");
        }
      },
    },
  ]) {
    const sound = createGamePlatform("guest", host).createSound(clip);
    assert.equal(await sound.playFromGesture(), false);
    sound.dispose();
  }
  assert.equal(players.length, 0);
  const create = tt.createInnerAudioContext;
  tt.createInnerAudioContext = () =>
    Object.assign(create(), {
      play() {
        throw Error("device busy");
      },
      stop() {
        throw Error("already stopped");
      },
    });
  const broken = createGamePlatform("test", { tt }).createSound(clip);
  assert.equal(await broken.playFromGesture(), false);
  assert.equal(players[0].destroys, 1);
  broken.dispose();
  for (const value of [
    "https://example.invalid/sfx.wav",
    "//outside/file.wav",
    "../escape.wav",
    "/root.wav",
    "data:audio/mpeg;base64,AAAA",
  ]) {
    assert.throws(
      () => createGamePlatform("test", {}).createSound({ webData: value }),
      TypeError,
    );
    assert.throws(
      () =>
        createGamePlatform("test", { tt }).createSound({ packagePath: value }),
      TypeError,
    );
  }
});

test("Fog Locks plays through the shared tt adapter, a silent round and a restored mute preference", () => {
  const { tt, players, emit, events, store } = ttAudio();
  let state;
  const open = () =>
    openLocks(
      createGamePlatform("fog-locks.v1", { tt }),
      { packagePath: clip.packagePath },
      (s) => {
        state = s;
      },
    );
  let scene = open();
  assert.equal(state.lamps, 2);
  assert.equal(players.length, 0);
  scene.turn(0);
  assert.equal(state.lamps, 1);
  assert.equal(players.length, 1);
  emit("Hide");
  scene.turn(2);
  assert.equal(state.turns, 1);
  assert.equal(players[0].destroys, 1);
  emit("Show");
  scene.toggleMute();
  scene.turn(2);
  scene.turn(0);
  assert.equal(state.turns, 2);
  assert.equal(state.won, true);
  assert.equal(players.length, 1);
  scene.reset();
  assert.equal(state.lamps, 2);
  assert.equal(state.turns, 0);
  assert.equal(store.get("fog-locks.v1:muted"), "1");
  scene.dispose();
  scene.turn(2);
  assert.equal(state.turns, 0);
  delete tt.createInnerAudioContext;
  scene = open();
  assert.equal(state.muted, true);
  scene.toggleMute();
  scene.turn(0);
  scene.turn(2);
  assert.equal(state.won, true);
  scene.dispose();
  assert.equal(events.Show.size + events.Hide.size, 0);
});
