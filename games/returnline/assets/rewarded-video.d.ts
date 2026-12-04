export function createRewardedVideo(
  adUnitId?: string,
  host?: any,
): {
  readonly available: boolean;
  show(opportunityId: string): Promise<string>;
  dispose(): void;
};
