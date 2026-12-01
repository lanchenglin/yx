// Game-side only. Douyin owns one native rewarded-video instance per tt runtime.
const sessions = new WeakMap();
const waitLimitMs = 180_000;

function sdkPromise(value) {
  if (typeof value?.then !== "function")
    throw new TypeError("Expected an SDK Promise");
  return value;
}

async function release(session, ad) {
  try {
    await sdkPromise(ad?.destroy?.());
    session.slot = "idle";
  } catch {
    // Destruction was not confirmed. Never attach a new opportunity to this instance.
    session.slot = "blocked";
  }
}

export function createRewardedVideo(adUnitId, host = globalThis) {
  const tt = host?.tt;
  const unit = typeof adUnitId === "string" ? adUnitId.trim() : "";
  let disposed = false;
  let stop;

  function available() {
    return (
      !disposed &&
      !!unit &&
      typeof tt?.createRewardedVideoAd === "function" &&
      sessions.get(tt)?.slot !== "blocked"
    );
  }

  async function show(opportunityId) {
    if (disposed) return "disposed";
    if (!available()) return "unavailable";
    const id = typeof opportunityId === "string" && opportunityId.trim();
    if (!id)
      throw new TypeError("Use a stable, non-empty reward opportunity ID");
    let session = sessions.get(tt);
    if (!session) {
      session = { slot: "idle", completed: new Set() };
      sessions.set(tt, session);
    }
    if (session.completed.has(id)) return "already-completed";
    if (session.slot === "busy") return "busy";
    session.slot = "busy";

    let ad, closeResult, finish;
    let phase = "loading";
    const result = new Promise((resolve) => {
      finish = (outcome) => {
        if (phase === "done") return;
        phase = "done";
        resolve(outcome);
      };
    });
    stop = () => finish("disposed");
    const timer = setTimeout(() => finish("timeout"), waitLimitMs);
    const onError = () => finish("failed");
    const onClose = (event) => {
      if (phase !== "showing" && phase !== "shown") return;
      // close may precede show()'s Promise resolution. Latch only the first close.
      closeResult ??= event?.isEnded === true ? "completed" : "cancelled";
      if (phase === "shown") finish(closeResult);
    };

    async function play() {
      ad = tt.createRewardedVideoAd({ adUnitId: unit });
      const methods = [
        "load",
        "show",
        "onError",
        "offError",
        "onClose",
        "offClose",
        "destroy",
      ];
      if (!methods.every((name) => typeof ad?.[name] === "function"))
        return finish("unavailable");
      ad.onError(onError);
      ad.onClose(onClose);
      if (phase === "done") return;
      await sdkPromise(ad.load());
      if (phase === "done") return;
      phase = "showing";
      await sdkPromise(ad.show());
      if (phase === "done") return;
      phase = "shown";
      if (closeResult) finish(closeResult);
    }

    play().catch(onError);
    const outcome = await result;
    clearTimeout(timer);
    stop = undefined;
    if (outcome === "completed") session.completed.add(id);
    for (const [off, fn] of [
      ["offClose", onClose],
      ["offError", onError],
    ]) {
      try {
        ad?.[off]?.(fn);
      } catch {
        // Still remove the other listener and attempt native destruction.
      }
    }
    // Free gameplay now, not the native slot: only successful destruction frees it.
    void release(session, ad);
    return outcome;
  }

  return {
    get available() {
      return available();
    },
    show,
    dispose() {
      disposed = true;
      stop?.();
    },
  };
}
