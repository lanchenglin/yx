import { BYTEDANCE } from "cc/env";

type Scene<T> = {
  scene: "sidebar";
  success: (value: T) => void;
  fail: () => void;
};
declare const tt: {
  canIUse?: (name: string) => boolean;
  checkScene: (options: Scene<{ isExist?: boolean }>) => void;
  navigateToScene: (options: Scene<unknown>) => void;
};

// Local capability checks only. No reward, identifier collection or automatic navigation.
export class DouyinSidebar {
  available = false;
  private generation = 0;
  private cancel?: () => void;

  reset() {
    this.generation++;
    this.available = false;
    this.cancel?.();
  }

  private request(fn: (done: (ok: boolean) => void) => void) {
    const generation = this.generation;
    return new Promise<boolean>((resolve) => {
      let pending = true;
      const done = (ok: boolean) => {
        if (!pending) return;
        pending = false;
        clearTimeout(timer);
        this.cancel = undefined;
        this.available = ok && generation === this.generation;
        resolve(this.available);
      };
      const timer = setTimeout(() => done(false), 3000);
      this.cancel = () => done(false);
      try {
        fn(done);
      } catch {
        done(false);
      }
    });
  }

  check() {
    this.reset();
    if (!BYTEDANCE || typeof tt === "undefined") return Promise.resolve(false);
    return this.request((done) => {
      if (
        typeof tt.checkScene !== "function" ||
        typeof tt.navigateToScene !== "function" ||
        (tt.canIUse &&
          (!tt.canIUse("checkScene") || !tt.canIUse("navigateToScene")))
      ) {
        done(false);
        return;
      }
      tt.checkScene({
        scene: "sidebar",
        success: (r) => done(r?.isExist === true),
        fail: () => done(false),
      });
    });
  }

  open() {
    if (!BYTEDANCE || !this.available || this.cancel)
      return Promise.resolve(false);
    // Must run in the user's confirmed touch-end handler, not after another host callback.
    return this.request((done) =>
      tt.navigateToScene({
        scene: "sidebar",
        success: () => done(true),
        fail: () => done(false),
      }),
    );
  }
}
