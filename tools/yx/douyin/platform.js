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

  function onVisibility(listener) {
    let active = true;
    const cleanups = [];
    const watch = (api, on, off, callback) => {
      if (typeof api?.[on] !== "function" || typeof api?.[off] !== "function")
        return;
      try {
        api[on](callback);
        cleanups.push(() => api[off](callback));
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
      doc.addEventListener("visibilitychange", changed);
      cleanups.push(() => doc.removeEventListener("visibilitychange", changed));
    }
    return () => {
      active = false;
      for (const remove of cleanups.splice(0)) {
        try {
          remove();
        } catch {
          /* Already inactive. */
        }
      }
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

  return { read, write, onVisibility, login };
}
