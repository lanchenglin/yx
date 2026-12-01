// Game-side example. Import into the game, not the editor/daemon. No ad, network or upload code.
export function createGamePlatform(namespace, host = globalThis) {
  if (!namespace) throw new TypeError("Use a game-specific save namespace");
  const tt = host.tt;
  const memory = new Map();
  const keyOf = (key) => `${namespace}:${key}`;

  function read(key) {
    const id = keyOf(key);
    if (memory.has(id)) return memory.get(id);
    try {
      const value = tt ? tt.getStorageSync(id) : host.localStorage.getItem(id);
      return typeof value === "string" && value !== "" ? value : null;
    } catch {
      return null;
    }
  }

  function write(key, value) {
    if (typeof value !== "string" || value === "")
      throw new TypeError("Save a non-empty string");
    const id = keyOf(key);
    memory.set(id, value);
    try {
      if (tt) tt.setStorageSync(id, value);
      else host.localStorage.setItem(id, value);
      return true;
    } catch {
      return false; // Session-only; do not promise persistence after restart.
    }
  }

  function subscribeVisibility(listener) {
    let active = true;
    const cleanups = [];
    const watch = (api, on, off, ...args) => {
      if (typeof api?.[on] !== "function" || typeof api?.[off] !== "function")
        return;
      try {
        api[on](...args);
        cleanups.push(() => api[off](...args));
      } catch {
        /* Lifecycle is optional. */
      }
    };
    const notify = (visible) => {
      if (active) listener(visible);
    };
    if (tt) {
      watch(tt, "onHide", "offHide", () => notify(false));
      watch(tt, "onShow", "offShow", () => notify(true));
    } else if (host.document) {
      const doc = host.document;
      const changed = () => notify(!doc.hidden);
      watch(
        doc,
        "addEventListener",
        "removeEventListener",
        "visibilitychange",
        changed,
      );
    }
    return {
      complete: cleanups.length === (tt ? 2 : 1),
      off() {
        active = false;
        for (const remove of cleanups.splice(0)) {
          try {
            remove();
          } catch {
            /* Already inactive. */
          }
        }
      },
    };
  }

  function onVisibility(listener) {
    return subscribeVisibility(listener).off;
  }

  // One scene, one packaged sound, at most one voice. Never play on show/unmute.
  function createSound({ webData, packagePath }) {
    const source = tt ? packagePath : webData;
    const local = tt
      ? /^(?:[\w-]+\/)*[\w-]+\.wav$/
      : /^data:audio\/wav;base64,[A-Za-z0-9+/]+={0,2}$/;
    if (typeof source !== "string" || !local.test(source))
      throw new TypeError(
        tt
          ? "Use a package-relative WAV path on tt"
          : "Use an inline WAV on Web",
      );

    let visible = tt ? true : !host.document?.hidden;
    let muted = false,
      disposed = false,
      voice = null;
    function stop() {
      const previous = voice;
      voice = null; // Invalidate late callbacks before touching the native player.
      for (const release of previous ?? []) {
        try {
          release();
        } catch {
          /* Still release the remaining resources. */
        }
      }
    }
    const lifecycle = subscribeVisibility((next) => {
      visible = next;
      if (!next) stop();
    });

    // Call synchronously from a real tap/click/key handler, not after an await.
    async function playFromGesture() {
      if (disposed || muted || !visible || !lifecycle.complete) return false;
      if (
        !tt &&
        (host.document?.hidden ||
          host.navigator?.userActivation?.isActive === false)
      )
        return false;
      stop();
      let current;
      try {
        const player = tt ? tt.createInnerAudioContext() : new host.Audio();
        const done = () => {
          if (voice === current) stop();
        };
        current = voice = tt
          ? [
              () => player.offEnded(done),
              () => player.offError(done),
              () => player.stop(),
              () => player.destroy(),
            ]
          : [
              () => player.removeEventListener("ended", done),
              () => player.removeEventListener("error", done),
              () => player.pause(),
              () => player.removeAttribute("src"),
              () => player.load(),
            ];
        if (tt) {
          if (
            typeof player.destroy !== "function" ||
            typeof player.stop !== "function"
          ) {
            stop();
            return false;
          }
          player.autoplay = false;
          player.onEnded(done);
          player.onError(done);
        } else {
          player.addEventListener("ended", done);
          player.addEventListener("error", done);
        }
        player.src = source;
        if (voice !== current) return false;
        await player.play(); // tt normally returns void; Web may reject autoplay/decode.
        return voice === current; // Accepted request, NOT proof of audible output.
      } catch {
        // A rejected old Web play() must not stop a newer sound.
        if (voice === current) stop();
        return false;
      }
    }
    return {
      playFromGesture,
      setMuted(value) {
        muted = Boolean(value);
        if (muted) stop();
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        lifecycle.off();
        stop();
      },
    };
  }

  // User-initiated only. Cancel stops our wait, not a native prompt. No network exchange;
  // receiving a transient code is not authentication. Ignore late/duplicate callbacks.
  function login({ timeoutMs = 5000 } = {}) {
    let cancel;
    const result = new Promise((resolve) => {
      let pending = true;
      let timer;
      const finish = (outcome) => {
        if (!pending) return;
        pending = false;
        clearTimeout(timer);
        resolve(outcome);
      };
      const guest = (reason) => finish({ kind: "guest", reason });
      cancel = () => guest("cancelled");
      if (typeof tt?.login !== "function") return guest("unavailable");
      timer = setTimeout(() => guest("timeout"), timeoutMs);
      try {
        tt.login({
          force: false,
          success: (value) =>
            typeof value?.code === "string" && value.code
              ? finish({ kind: "code", code: value.code })
              : guest("unavailable"),
          fail: (error) =>
            guest(
              /cancel/i.test(error?.errMsg ?? "") ? "cancelled" : "unavailable",
            ),
        });
      } catch {
        guest("unavailable");
      }
    });
    return { result, cancel };
  }

  return { read, write, onVisibility, login, createSound };
}
