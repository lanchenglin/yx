// Set only this game's approved rewarded-video placement before a release build.
// Empty means unavailable. Never use another game's placement or a fabricated ID.
// A trusted launcher may instead supply globalThis.RETURNLINE_CONFIG.
export const RUNTIME_CONFIG = Object.freeze({ rewardedAdUnitId: '' });
