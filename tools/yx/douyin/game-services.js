// Composition root. The base SDK, game rules and offline demo never import ad code.
import { createGamePlatform } from "./platform.js";
import { createRewardedVideo } from "./rewarded-video.js";

export function createGameServices(namespace, { rewardedAdUnitId } = {}, host = globalThis) {
  const platform = createGamePlatform(namespace, host);
  const rewarded = createRewardedVideo(rewardedAdUnitId, host);
  return { ...platform, rewarded };
}
