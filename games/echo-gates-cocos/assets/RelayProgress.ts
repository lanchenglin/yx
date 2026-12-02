// Save only the current station and how many have been cleared. No account, identity or analytics.
export const ROUTES: readonly (readonly number[])[] = [[1, 0, 2], [2, 1, 0, 1], [0, 2, 1, 2, 0]];
export const SAVE_KEY = 'yx.echo-gates.progress.v1';
interface Checkpoint { station: number; cleared: number }
interface Store { getItem(key: string): string | null; setItem(key: string, value: string): void }

export function localProgress(store: Store) {
    let checkpoint: Checkpoint = { station: 0, cleared: 0 };
    let writable = true;
    try {
        const raw = store.getItem(SAVE_KEY);
        if (raw !== null && raw !== '') {
            const v = JSON.parse(raw);
            // Never overwrite an unsupported or damaged record with default progress.
            writable = v?.version === 1 && Number.isInteger(v.station) && Number.isInteger(v.cleared)
                && v.cleared >= 0 && v.cleared <= ROUTES.length && v.station >= 0
                && v.station < ROUTES.length && v.station <= v.cleared;
            if (writable) checkpoint = { station: v.station, cleared: v.cleared };
        }
    } catch { writable = false; }
    function persist() {
        if (!writable) return;
        try { store.setItem(SAVE_KEY, JSON.stringify({ version: 1, ...checkpoint })); }
        catch { writable = false; } // Unavailable storage must not stop an offline game.
    }
    return {
        get station() { return checkpoint.station; },
        get cleared() { return checkpoint.cleared; },
        clearStation() {
            if (checkpoint.cleared <= checkpoint.station) {
                checkpoint.cleared = checkpoint.station + 1;
                persist();
            }
        },
        advance() {
            if (checkpoint.cleared <= checkpoint.station) return false;
            checkpoint.station = (checkpoint.station + 1) % ROUTES.length;
            persist();
            return true;
        },
    };
}
