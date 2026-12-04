export type Profile = { version: 1; bestScore: number; bestSeconds: number; bestCombo: number; runs: number; wins: number; muted: boolean; tutorialDone: boolean };
export const freshProfile = (): Profile => ({ version: 1, bestScore: 0, bestSeconds: 0, bestCombo: 0, runs: 0, wins: 0, muted: false, tutorialDone: false });
export function readProfile(raw: string | null): { value: Profile; writable: boolean } {
  if (raw === null || raw === '') return { value: freshProfile(), writable: true };
  try {
    const p = JSON.parse(raw);
    if (!p || p.version !== 1 || typeof p.muted !== 'boolean' || !['bestScore', 'bestSeconds', 'bestCombo', 'runs', 'wins'].every(k => Number.isFinite(p[k]) && p[k] >= 0) || !['bestScore', 'bestCombo', 'runs', 'wins'].every(k => Number.isSafeInteger(p[k])) || p.wins > p.runs) throw new Error('Unrecognized save');
    // 0.3 adds an optional completion bit; older v1 profiles migrate without losing records.
    if (p.tutorialDone !== undefined && typeof p.tutorialDone !== 'boolean') throw new Error('Unrecognized tutorial progress');
    return { value: { version: 1, bestScore: p.bestScore, bestSeconds: p.bestSeconds, bestCombo: p.bestCombo, runs: p.runs, wins: p.wins, muted: p.muted, tutorialDone: p.tutorialDone ?? false }, writable: true };
  } catch { return { value: freshProfile(), writable: false }; }
}
export function updateBest(p: Profile, result: { score: number; time: number; bestCombo: number }): Profile {
  return { ...p, bestScore: Math.max(p.bestScore, Math.floor(result.score)), bestSeconds: Math.max(p.bestSeconds, result.time), bestCombo: Math.max(p.bestCombo, result.bestCombo) };
}
export function finishRun(p: Profile, result: { score: number; time: number; bestCombo: number; phase: string }): Profile {
  return { ...updateBest(p, result), runs: p.runs + 1, wins: p.wins + (result.phase === 'won' ? 1 : 0) };
}
