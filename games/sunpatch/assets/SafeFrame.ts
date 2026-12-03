// Top-left coordinates in CSS screen pixels, independent of Cocos and devicePixelRatio.
export type ScreenBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};
export type ScreenInfo = {
  windowWidth: number;
  windowHeight: number;
  screenWidth?: number;
  screenHeight?: number;
  safeArea?: ScreenBox;
};
export interface FrameHost {
  getSystemInfoSync?(): ScreenInfo;
  getMenuButtonBoundingClientRect?(): ScreenBox;
}
export function safeInsets(info?: ScreenInfo, menu?: ScreenBox) {
  // Creator 3.8.8's ByteDance screen adapter uses screenWidth/Height, not window size.
  const w = info?.screenWidth ?? info?.windowWidth,
    h = info?.screenHeight ?? info?.windowHeight;
  if (
    !w ||
    !h ||
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    w <= 0 ||
    h <= 0
  )
    return { top: 0, bottom: 0, left: 0, right: 0 };
  const valid = (b?: ScreenBox): b is ScreenBox =>
    !!b &&
    [b.left, b.top, b.right, b.bottom].every(Number.isFinite) &&
    b.left >= 0 &&
    b.top >= 0 &&
    b.right <= w &&
    b.bottom <= h &&
    b.right > b.left &&
    b.bottom > b.top;
  const s = valid(info?.safeArea)
    ? info!.safeArea!
    : { left: 0, top: 0, right: w, bottom: h };
  let top = s.top;
  // If a host lacks capsule geometry, leave a conservative top strip after the status bar.
  top = Math.max(
    top,
    valid(menu) && menu.bottom < h / 3 ? menu.bottom + 8 : s.top + 48,
  );
  if (top >= s.bottom) top = s.top;
  return {
    top: top / h,
    bottom: (h - s.bottom) / h,
    left: s.left / w,
    right: (w - s.right) / w,
  };
}
export function readFrame(host: FrameHost | undefined) {
  if (!host) return { top: 0, bottom: 0, left: 0, right: 0 };
  let info: ScreenInfo | undefined, menu: ScreenBox | undefined;
  try {
    info = host.getSystemInfoSync?.();
  } catch {
    /* Optional host API. */
  }
  try {
    menu = host.getMenuButtonBoundingClientRect?.();
  } catch {
    /* Use status-bar fallback. */
  }
  return safeInsets(info, menu);
}
