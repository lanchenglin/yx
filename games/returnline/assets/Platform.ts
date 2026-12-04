import { createRewardedVideo } from "./rewarded-video.js";

const profileKey = "returnline.profile.v1";

type Pending<T> = { promise: Promise<T>; finish(value: T): void };

function pending<T>(fallback: T, onFinish: (value: T) => void): Pending<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  let settled = false;
  const timer = setTimeout(() => finish(fallback), 3000);
  function finish(value: T): void {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    onFinish(value);
    resolve(value);
  }
  return { promise, finish };
}

export interface ReturnlinePlatform {
  read(): string | null;
  write(value: string): boolean;
  subscribeVisibility(fn: (visible: boolean) => void): () => void;
  safeInsets(width: number, height: number): { top: number; bottom: number };
  video: {
    readonly available: boolean;
    show(id: string): Promise<string>;
    dispose(): void;
  };
  checkSidebar(): Promise<boolean>;
  openSidebar(): Promise<string>;
  dispose(): void;
}

// Douyin's tt may be a lexical global rather than globalThis.tt. The owning
// component must inject `typeof tt !== "undefined" ? tt : undefined` in host.tt,
// alongside document/localStorage/RETURNLINE_CONFIG. No engine imports here.
export function createPlatform(host: any = globalThis): ReturnlinePlatform {
  let api: any;
  let adUnitId: string | undefined;
  try {
    api = host?.tt;
  } catch {
    // An inaccessible bridge is unavailable, not permission to simulate it.
  }
  try {
    const configured = host?.RETURNLINE_CONFIG?.rewardedAdUnitId;
    if (typeof configured === "string") adUnitId = configured;
  } catch {
    // Missing or inaccessible configuration never enables an advertisement.
  }
  const video = createRewardedVideo(adUnitId, { tt: api });
  let disposed = false;
  let storageChecked = false;
  let storageReadOnly = false;
  let sidebarReady = false;
  let checking: Pending<boolean> | undefined;
  let opening: Pending<string> | undefined;
  const subscriptions = new Set<() => void>();

  function read(): string | null {
    if (disposed) return null;
    storageChecked = true;
    try {
      const value = api
        ? api.getStorageSync(profileKey)
        : host?.localStorage?.getItem(profileKey);
      // tt returns "" for a missing key. Do not parse or repair nonempty strings:
      // the profile owner must keep corrupt/future versions read-only.
      if (value === "" || value === null || value === undefined) return null;
      if (typeof value === "string") return value;
      storageReadOnly = true; // A pre-existing non-string value is not an empty save.
    } catch {
      // The API cannot distinguish an absent key from a read failure to callers.
      // Lock writes for this lifetime so a fresh profile cannot replace unknown data.
      storageReadOnly = true;
    }
    return null;
  }

  function write(value: string): boolean {
    if (disposed || typeof value !== "string" || value === "") return false;
    if (!storageChecked) read();
    if (storageReadOnly) return false;
    try {
      if (api) api.setStorageSync(profileKey, value);
      else host.localStorage.setItem(profileKey, value);
      return true;
    } catch {
      return false; // Gameplay keeps its in-memory profile; persistence was not confirmed.
    }
  }

  function subscribeVisibility(fn: (visible: boolean) => void): () => void {
    if (disposed) return () => {};
    let active = true;
    const cleanups: Array<() => void> = [];
    const notify = (visible: boolean) => {
      if (active && !disposed) fn(visible);
    };
    function watch(target: any, on: string, off: string, ...args: any[]): void {
      try {
        const add = target?.[on];
        const remove = target?.[off];
        if (typeof add !== "function" || typeof remove !== "function") return;
        // Also remove a listener if a bridge registers it and then throws.
        const cleanup = () => remove.call(target, ...args);
        cleanups.push(cleanup);
        add.call(target, ...args);
      } catch {
        // Missing lifecycle APIs do not prevent ordinary play.
      }
    }
    if (api) {
      watch(api, "onHide", "offHide", () => notify(false));
      watch(api, "onShow", "offShow", () => notify(true));
    } else {
      try {
        const doc = host?.document;
        watch(
          doc,
          "addEventListener",
          "removeEventListener",
          "visibilitychange",
          () => notify(!doc.hidden),
        );
      } catch {
        // Browser lifecycle observation is optional too.
      }
    }
    const unsubscribe = () => {
      if (!active) return;
      active = false;
      subscriptions.delete(unsubscribe);
      for (const cleanup of cleanups.splice(0)) {
        try {
          cleanup();
        } catch {
          // Ignore queued callbacks after teardown; still clean the other listener.
        }
      }
    };
    subscriptions.add(unsubscribe);
    return unsubscribe;
  }

  function safeInsets(
    width: number,
    height: number,
  ): { top: number; bottom: number } {
    const logicalHeight = Number.isFinite(height) && height > 0 ? height : 0;
    const bound = (value: number) =>
      Math.min(logicalHeight / 4, Math.max(0, value));
    let top = bound(24);
    let bottom = bound(20);
    if (disposed || !Number.isFinite(width) || width <= 0 || !logicalHeight)
      return { top, bottom };
    let system: any;
    try {
      system = api?.getSystemInfoSync?.();
    } catch {
      return { top, bottom };
    }
    const screenWidth = system?.screenWidth;
    const screenHeight = system?.screenHeight;
    if (
      !Number.isFinite(screenWidth) ||
      screenWidth <= 0 ||
      !Number.isFinite(screenHeight) ||
      screenHeight <= 0
    )
      return { top, bottom };
    // Native safeArea/capsule coordinates use screen units (not canvas pixels or
    // windowHeight). Only vertical insets are exposed, so use the Y-axis scale.
    const scale = logicalHeight / screenHeight;
    const coordinate = (value: any): value is number =>
      typeof value === "number" &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= screenHeight;
    const safe = system.safeArea;
    if (coordinate(safe?.top)) top = bound(safe.top * scale);
    else if (coordinate(system.statusBarHeight))
      top = bound(system.statusBarHeight * scale);
    if (coordinate(safe?.bottom))
      bottom = bound((screenHeight - safe.bottom) * scale);
    try {
      const menu = api?.getMenuButtonBoundingClientRect?.();
      if (coordinate(menu?.bottom))
        top = bound(Math.max(top, menu.bottom * scale));
    } catch {
      // Keep the valid system safe area when capsule lookup is unavailable.
    }
    return { top, bottom };
  }

  function supportsSidebar(): boolean {
    try {
      return (
        typeof api?.checkScene === "function" &&
        typeof api.navigateToScene === "function" &&
        (api.canIUse === undefined ||
          (api.canIUse("checkScene") === true &&
            api.canIUse("navigateToScene") === true))
      );
    } catch {
      return false;
    }
  }

  function checkSidebar(): Promise<boolean> {
    if (checking) return checking.promise;
    sidebarReady = false;
    if (disposed || !supportsSidebar()) return Promise.resolve(false);
    const op = pending(false, (value) => {
      sidebarReady = value;
      checking = undefined;
    });
    checking = op;
    try {
      api.checkScene({
        scene: "sidebar",
        success: (result: any) => op.finish(result?.isExist === true),
        fail: () => op.finish(false),
      });
    } catch {
      op.finish(false);
    }
    return op.promise;
  }

  function openSidebar(): Promise<string> {
    if (opening) return Promise.resolve("busy");
    if (disposed || !sidebarReady || !supportsSidebar()) {
      sidebarReady = false;
      return Promise.resolve("unavailable");
    }
    const op = pending<string>("failed", (result) => {
      opening = undefined;
      if (result !== "opened") sidebarReady = false;
    });
    opening = op;
    try {
      // Explicit click only. No await/microtask before native navigation, no auto-open.
      api.navigateToScene({
        scene: "sidebar",
        success: () => op.finish("opened"),
        fail: () => op.finish("failed"),
      });
    } catch {
      op.finish("failed");
    }
    return op.promise;
  }

  return {
    read,
    write,
    subscribeVisibility,
    safeInsets,
    video,
    checkSidebar,
    openSidebar,
    dispose() {
      if (disposed) return;
      disposed = true;
      sidebarReady = false;
      checking?.finish(false);
      opening?.finish("unavailable");
      for (const unsubscribe of subscriptions) unsubscribe();
      video.dispose();
    },
  };
}
