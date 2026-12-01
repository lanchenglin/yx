import assert from "node:assert/strict";
import test from "node:test";
import { createGameServices } from "./game-services.js";

test('a game without configured ads can store progress and continue as a guest', async () => {
  const game = createGameServices('test.game', {}, {});
  assert.equal(game.rewarded.available, false);
  assert.equal(await game.rewarded.show('revive-1'), 'unavailable');
  assert.equal(game.write('score','2'), false); // in-memory fallback
  assert.equal(game.read('score'), '2');
  assert.equal((await game.login().result).kind, 'guest');
  game.rewarded.dispose();
});
test('configured game shares one host without creating an ad before a player request', () => {
  let calls = 0;
  const game = createGameServices('test.game', {rewardedAdUnitId:'fixture'}, {tt:{createRewardedVideoAd(){calls++;}}});
  assert.equal(game.rewarded.available, true);
  assert.equal(calls, 0);
  game.rewarded.dispose();
  assert.equal(game.rewarded.available, false);
});
