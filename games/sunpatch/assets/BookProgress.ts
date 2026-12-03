// Cocos maps this storage contract to Web localStorage or tt synchronous storage.
export const BOOK_KEY = "sunpatch.book.v1";
export interface BookStorage {
  getItem(key: string): unknown;
  setItem(key: string, value: string): unknown;
}
export function bookProgress(storage: BookStorage, levels: number) {
  let cleared = 0;
  let writable = true;
  let persisted = true;
  try {
    const raw = storage.getItem(BOOK_KEY);
    // tt.getStorageSync uses an empty string for a missing key, unlike Web's null.
    if (raw !== null && raw !== undefined && raw !== "") {
      if (
        typeof raw === "string" &&
        /^\d{1,4}$/.test(raw) &&
        Number(raw) < 2 ** levels
      )
        cleared = Number(raw);
      else writable = false; // Preserve unreadable/future data; stamps stay session-only.
    }
  } catch {
    writable = false; // An unreadable value might be a real save; do not replace it.
  }
  persisted = writable;
  return {
    get cleared() {
      return cleared;
    },
    get persisted() {
      return persisted;
    },
    complete(stage: number) {
      if (!Number.isInteger(stage) || stage < 0 || stage >= levels)
        return false;
      cleared |= 1 << stage;
      persisted = false;
      if (writable) {
        try {
          storage.setItem(BOOK_KEY, String(cleared));
          persisted = true;
        } catch {
          /* Storage quota / denial never blocks a commission. */
        }
      }
      return persisted;
    },
  };
}
