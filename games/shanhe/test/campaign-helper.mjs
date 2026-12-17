import assert from 'node:assert/strict';
import {
  SITES, newGame, build, buildReason, buildingCost, capacity, endDay,
  recruit, recruitReason, forecast, attack, attackReason, canAttack, choosePolicy,
} from '../assets/Rules.ts';

// Every message the rules hand back while a campaign is played, the longest of each shape (digits as #): the
// layout tests see that the notice which shows a message holds it.
export const campaignMessages = [];
function ok(result) {
  assert.equal(result.ok, true, result.message);
  const shape = message => message.replace(/\d+/g, '#');
  const at = campaignMessages.findIndex(message => shape(message) === shape(result.message));
  if (at < 0) campaignMessages.push(result.message); else if (result.message.length > campaignMessages[at].length) campaignMessages[at] = result.message;
}
function waitFor(state, predicate) {
  for (let count = 0; !predicate(); count++) {
    assert.ok(count < 2000, `campaign stalled at day ${state.day}`);
    ok(endDay(state));
  }
}
function upgrade(state, id, target) {
  while (state.buildings[id] < target) {
    for (const cost of Object.values(buildingCost(state, id))) assert.ok(cost <= capacity(state));
    waitFor(state, () => !buildReason(state, id));
    ok(build(state, id));
    waitFor(state, () => state.construction === null);
  }
}
function train(state, id, count) {
  waitFor(state, () => !recruitReason(state, id, count));
  ok(recruit(state, id, count));
}

// Replays the existing M1-tested strategies using ONLY ordinary rule actions.
// observe is called immediately before each attack, so callers can clone 41/42; after, once it is won.
// mineLast demonstrates a legitimate capital-owning but unfinished campaign.
export function completeCampaign({ route = 'siege', observe = () => {}, mineLast = false, seed = 4242, after = () => {} } = {}) {
  assert.ok(['balanced', 'cavalry', 'siege'].includes(route));
  const state = newGame(seed);
  upgrade(state, 'farm', 2);
  upgrade(state, 'lumber', 2);
  for (const site of SITES.filter(site => site.region === 0)) {
    while (forecast(state, site.id, 'steady').ratio < 1.25) train(state, 'militia', 3);
    waitFor(state, () => !attackReason(state, site.id));
    observe(state, site);
    ok(attack(state, site.id, 'steady'));
    assert.equal(state.lastBattle.won, true);
    after(state, site);
  }
  ok(choosePolicy(state, 0, route === 'siege' ? 'civil' : 'military'));
  upgrade(state, 'warehouse', 1);
  upgrade(state, 'hall', 2);
  for (const [id, level] of [
    ['farm', 3], ['lumber', 3], ['quarry', 3], ['mine', 2], ['market', 2], ['homes', 2],
    ['archery', 1], ['warehouse', 2], ['hall', 3], ['warehouse', 3], ['hall', 4],
    ['farm', 4], ['mine', 3], ['market', 3], ['homes', 4], ['workshop', route === 'siege' ? 4 : 1],
  ]) upgrade(state, id, level);
  if (route === 'balanced') {
    upgrade(state, 'archery', 3);
    upgrade(state, 'barracks', 3);
  } else if (route === 'cavalry') {
    upgrade(state, 'stable', 5);
    upgrade(state, 'archery', 2);
  } else upgrade(state, 'archery', 2);
  const order = SITES.filter(site => site.region > 0 && (!mineLast || site.id !== 'r6-mine'));
  if (mineLast) order.push(SITES.find(site => site.id === 'r6-mine'));
  for (const site of order) {
    if (route === 'balanced' && site.id === 'r4-bandit') {
      for (const [id, level] of [['hall', 5], ['homes', 6], ['archery', 6], ['barracks', 5]]) upgrade(state, id, level);
    }
    assert.equal(canAttack(state, site.id), true);
    const targets = route === 'balanced' ? { militia: 35 + site.region * 8, archer: 25 + site.region * 35, siege: 4 + site.region * 3 }
      : route === 'cavalry' ? { archer: 20, cavalry: 25 + site.region * 20, siege: 5 + site.region * 2 }
      : { archer: 18, siege: 15 + site.region * 14 };
    for (const [id, target] of Object.entries(targets)) {
      if (state.army[id] < target) train(state, id, target - state.army[id]);
    }
    while (forecast(state, site.id, 'steady').ratio < 1.18) {
      train(state, route === 'balanced' ? 'archer' : route === 'cavalry' ? 'cavalry' : 'siege', 3);
    }
    waitFor(state, () => !attackReason(state, site.id));
    observe(state, site);
    ok(attack(state, site.id, 'steady'));
    assert.equal(state.lastBattle.won, true, `${route}: ${site.id}`);
    after(state, site);
    if (site.kind === 'city') {
      ok(choosePolicy(state, site.region,
        route === 'siege' || (route === 'cavalry' && site.region % 2 === 0) ? 'civil' : 'military'));
    }
  }
  assert.equal(state.won, true);
  assert.equal(state.battles, 42);
  assert.equal(Object.keys(state.owned).length, 42);
  assert.ok(state.day < 1500);
  return state;
}
