import { BYTEDANCE } from "cc/env";

export type SidebarOpenResult = "opened" | "unavailable" | "failed" | "busy";
type Options<T> = {
  scene: "sidebar";
  success: (result: T) => void;
  fail: () => void;
};
type ShowEvent = { launch_from?: string; location?: string };
type ShowListener = (event: ShowEvent) => void;

export interface SidebarHost {
  canIUse?(name: string): boolean;
  checkScene?(options: Options<{ isExist: boolean }>): void;
  navigateToScene?(options: Options<unknown>): void;
  onShow?(listener: ShowListener): void;
  offShow?(listener: ShowListener): void;
}

declare const tt: SidebarHost | undefined;

// canIUse describes the API, not the player's entry point or scene availability.
function supportsSidebar(
  api: SidebarHost | undefined,
): api is SidebarHost &
  Required<Pick<SidebarHost, "checkScene" | "navigateToScene">> {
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

type Pending<T> = { promise: Promise<T>; finish: (value: T) => void };

// One settlement path for a callback, exception, disposal or silent host.
function pending<T>(timeoutValue: T, onFinish: (value: T) => void): Pending<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  let done = false;
  const timer = setTimeout(() => finish(timeoutValue), 3000);
  function finish(value: T): void {
    if (done) return;
    done = true;
    clearTimeout(timer);
    onFinish(value);
    resolve(value);
  }
  return { promise, finish };
}

export function createSidebarVisit(host?: SidebarHost) {
  const api = BYTEDANCE
    ? (host ?? (typeof tt !== "undefined" ? tt : undefined))
    : undefined;
  let disposed = false;
  let ready = false;
  let checking: Pending<boolean> | undefined;
  let opening: Pending<SidebarOpenResult> | undefined;
  let fromSidebar: boolean | null = null;
  let listening = false;
  const onShow: ShowListener = (event) => {
    if (disposed) return;
    fromSidebar =
      typeof event?.launch_from === "string" &&
      typeof event.location === "string"
        ? event.launch_from === "homepage" && event.location === "sidebar_card"
        : null;
  };
  // Register synchronously; never retain the full launch parameters or remove other listeners.
  try {
    if (
      typeof api?.onShow === "function" &&
      typeof api.offShow === "function"
    ) {
      api.onShow(onShow);
      listening = true;
    }
  } catch {
    /* Source observation is optional; navigation is independent. */
  }

  return {
    get lastShowFromSidebar(): boolean | null {
      return fromSidebar;
    },

    check(): Promise<boolean> {
      if (checking) return checking.promise;
      ready = false;
      if (disposed || !supportsSidebar(api)) return Promise.resolve(false);
      const op = pending(false, (value) => {
        ready = value;
        checking = undefined;
      });
      checking = op;
      try {
        api.checkScene({
          scene: "sidebar",
          success: (r) => op.finish(r?.isExist === true),
          fail: () => op.finish(false),
        });
      } catch {
        op.finish(false);
      }
      return op.promise;
    },

    open(): Promise<SidebarOpenResult> {
      if (opening) return Promise.resolve("busy");
      if (disposed || !ready || !supportsSidebar(api)) {
        ready = false;
        return Promise.resolve("unavailable");
      }
      const op = pending<SidebarOpenResult>("failed", (result) => {
        opening = undefined;
        if (result !== "opened") ready = false;
      });
      opening = op;
      try {
        // Stay on the player's click stack: no await, microtask or timer before this call.
        api.navigateToScene({
          scene: "sidebar",
          success: () => op.finish("opened"),
          fail: () => op.finish("failed"),
        });
      } catch {
        op.finish("failed");
      }
      return op.promise;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      ready = false;
      fromSidebar = null;
      checking?.finish(false);
      opening?.finish("unavailable");
      if (listening) {
        try {
          api?.offShow?.(onShow);
        } catch {
          /* Ignore late events on a torn-down host. */
        }
      }
    },
  };
}
