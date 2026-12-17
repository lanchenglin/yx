import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  RESOURCE_KEYS, BUILDINGS, UNITS, REGIONS, SITES,
  newGame, income, capacity, armySize, armyCapacity, power, buildingCost,
  build, recruit, endDay, pacify, canAttack, forecast, attack, decodeSave, encodeSave,
  buildReason, recruitReason, attackReason, pacifyCost,
  reserveSummary, reserveRows, budgetWarning, choosePolicy, policyReason, policyDescription,
  checkpointInfo, restoreCheckpoint,
} from '../assets/Rules.ts';

const first = SITES[0].id;
const clone = value => structuredClone(value);
function ok(result) { assert.equal(result.ok, true, result.message); return result; }
function rejected(state, action) {
  const before = clone(state);
  const resources = state.resources;
  const logs = state.logs;
  const result = action();
  assert.equal(result.ok, false, result.message);
  assert.ok(result.message.length);
  assert.deepEqual(state, before, 'failed action mutated state');
  assert.equal(state.resources, resources, 'failed action replaced resource reference');
  assert.equal(state.logs, logs, 'failed action replaced log reference');
}
// Constructed boundary fixtures always book inventory changes; campaign replays
// below never use this helper, direct assignments, or injected resources.
function fixtureStock(state, values) {
  for (const [key, amount] of Object.entries(values)) {
    const delta = amount - state.resources[key];
    if (delta > 0) {
      assert.ok(state.ledger.sources.home.remaining[key] >= delta);
      state.ledger.sources.home.remaining[key] -= delta;
    } else state.ledger.consumed[key] -= delta;
    state.resources[key] = amount;
  }
}
function conservation(state) {
  for (const key of RESOURCE_KEYS) {
    const budget = state.ledger.initial[key] + Object.values(state.ledger.sources).reduce((n, s) => n + s.budget[key], 0)
      + Object.values(state.ledger.loot).reduce((n, loot) => n + loot[key], 0);
    const accounted = state.resources[key] + state.ledger.consumed[key] + state.ledger.discarded[key]
      + Object.values(state.ledger.sources).reduce((n, s) => n + s.remaining[key], 0);
    assert.equal(accounted, budget, `${key} must be conserved`);
  }
}
function assertState(state) {
  conservation(state);
  conservation(state.checkpoint.snapshot);
  assert.deepEqual(decodeSave(encodeSave(state)), state);
  for (const key of RESOURCE_KEYS) {
    assert.ok(Number.isSafeInteger(state.resources[key]));
    assert.ok(state.resources[key] >= 0 && state.resources[key] <= capacity(state));
  }
  assert.ok(armySize(state) <= armyCapacity(state));
  assert.ok(state.logs.length <= 80);
}
function days(state, count) { for (let index = 0; index < count; index++) ok(endDay(state)); }
function waitFor(state, predicate, limit = 2000) {
  for (let count = 0; !predicate(); count++) {
    assert.ok(count < limit, `progress stalled at day ${state.day}: ${JSON.stringify({ resources: state.resources, reserves: reserveSummary(state), army: state.army })}`);
    ok(endDay(state));
  }
}
function upgrade(state, id, target) {
  while (state.buildings[id] < target) {
    const cost = buildingCost(state, id);
    for (const amount of Object.values(cost)) assert.ok(amount <= capacity(state), `${id} cost exceeds storage`);
    waitFor(state, () => !buildReason(state, id));
    ok(build(state, id));
    waitFor(state, () => state.construction === null);
    assertState(state);
  }
}
function train(state, id, count) {
  waitFor(state, () => !recruitReason(state, id, count));
  ok(recruit(state, id, count));
}
function winFirst(state) {
  assert.ok(forecast(state, first, 'steady').ratio >= 1);
  ok(attack(state, first, 'steady'));
  assert.equal(state.lastBattle.won, true);
}

// Three reproducible, same-seed NORMAL-ACTION routes. No resource/army/owned
// fixtures: common farm/lumber opening, militia first region, then specialize.
// Balanced invests in archery + homes, cavalry in stables, siege in workshops.
// Steady >=1.18 forecasts, replenish between fights, never lose or borrow loot.
function firstRegion(state) {
  upgrade(state, 'farm', 2);
  upgrade(state, 'lumber', 2);
  for (const site of SITES.filter(site => site.region === 0)) {
    while (forecast(state, site.id, 'steady').ratio < 1.25) train(state, 'militia', 3);
    waitFor(state, () => !attackReason(state, site.id));
    ok(attack(state, site.id, 'steady'));
    assert.equal(state.lastBattle.won, true);
  }
}
function campaign(route, observe = () => {}, mineLast = false) {
  const state = newGame();
  firstRegion(state);
  ok(choosePolicy(state, 0, route === 'siege' ? 'civil' : 'military'));
  upgrade(state, 'warehouse', 1);
  upgrade(state, 'hall', 2);
  for (const [id, level] of [['farm', 3], ['lumber', 3], ['quarry', 3], ['mine', 2], ['market', 2], ['homes', 2], ['archery', 1], ['warehouse', 2], ['hall', 3], ['warehouse', 3], ['hall', 4], ['farm', 4], ['mine', 3], ['market', 3], ['homes', 4], ['workshop', route === 'siege' ? 4 : 1]]) upgrade(state, id, level);
  if (route === 'balanced') {
    for (const [id, level] of [['archery', 3], ['barracks', 3]]) upgrade(state, id, level);
  } else if (route === 'cavalry') {
    upgrade(state, 'stable', 5);
    upgrade(state, 'archery', 2);
  } else upgrade(state, 'archery', 2);
  observe(state);
  const order = SITES.filter(site => site.region > 0 && (!mineLast || site.id !== 'r6-mine'));
  if (mineLast) order.push(SITES.find(site => site.id === 'r6-mine'));
  for (const site of order) {
    if (route === 'balanced' && site.id === 'r4-bandit') {
      for (const [id, level] of [['hall', 5], ['homes', 6], ['archery', 6], ['barracks', 5]]) upgrade(state, id, level);
    }
    assert.equal(canAttack(state, site.id), true, `road to ${site.name}`);
    const targets = route === 'balanced' ? { militia: 35 + site.region * 8, archer: 25 + site.region * 35, siege: 4 + site.region * 3 }
      : route === 'cavalry' ? { archer: 20, cavalry: 25 + site.region * 20, siege: 5 + site.region * 2 }
      : { archer: 18, siege: 15 + site.region * 14 };
    for (const [id, target] of Object.entries(targets)) if (state.army[id] < target) train(state, id, target - state.army[id]);
    while (forecast(state, site.id, 'steady').ratio < 1.18) train(state, route === 'balanced' ? 'archer' : route === 'cavalry' ? 'cavalry' : 'siege', 3);
    waitFor(state, () => !attackReason(state, site.id));
    observe(state, site);
    const result = ok(attack(state, site.id, 'steady'));
    if (state.won) assert.match(result.message, /四十二地已统一，经济已冻结；请到档案页查看成果与出征配置。/);
    assert.equal(state.lastBattle.won, true, `${route}: ${site.name}`);
    rejected(state, () => attack(state, site.id, 'steady'));
    if (site.kind === 'city') {
      assert.equal(policyReason(state, site.region, 'civil'), '');
      assert.equal(policyReason(state, site.region, 'military'), '');
      const beforePolicy = clone({ resources: state.resources, ledger: state.ledger });
      const cap = [capacity(state), armyCapacity(state)];
      ok(choosePolicy(state, site.region,
        route === 'siege' || (route === 'cavalry' && site.region % 2 === 0) ? 'civil' : 'military'));
      assert.deepEqual({ resources: state.resources, ledger: state.ledger }, beforePolicy);
      assert.deepEqual([capacity(state), armyCapacity(state)], cap);
      rejected(state, () => choosePolicy(state, site.region, 'civil'));
      rejected(state, () => choosePolicy(state, site.region, 'military'));
    }
    assertState(state);
  }
  assert.equal(state.won, true);
  assert.equal(state.battles, 42);
  assert.equal(Object.keys(state.owned).length, 42);
  assert.equal(Object.keys(state.policies).length, 6);
  assert.ok(state.day < 1500, `${route} campaign too slow: ${state.day}`);
  return state;
}

test('public contract: original six regions, 42 connected normalized sites, all building/unit IDs', () => {
  assert.deepEqual(RESOURCE_KEYS, ['food', 'wood', 'stone', 'iron', 'gold']);
  assert.deepEqual(BUILDINGS.map(b => b.id), ['hall', 'farm', 'lumber', 'quarry', 'mine', 'homes', 'barracks', 'archery', 'stable', 'workshop', 'market', 'warehouse']);
  assert.deepEqual(UNITS.map(u => u.id), ['militia', 'archer', 'cavalry', 'siege']);
  assert.equal(REGIONS.length, 6);
  assert.equal(SITES.length, 42);
  assert.equal(new Set(SITES.map(s => s.id)).size, 42);
  assert.equal(new Set(SITES.map(s => s.name)).size, 42);
  for (const region of REGIONS) {
    const sites = SITES.filter(site => site.region === region.id);
    assert.equal(sites.length, 7);
    assert.equal(sites.filter(site => site.kind === 'bandit').length, 2);
    for (const kind of ['village', 'mine', 'pass', 'city']) assert.equal(sites.filter(site => site.kind === kind).length, 1);
    assert.equal(sites.filter(site => site.kind === (region.id === 5 ? 'capital' : 'fort')).length, 1);
  }
  for (const site of SITES) {
    assert.ok(site.x >= 0 && site.x <= 1 && site.y >= 0 && site.y <= 1);
    assert.ok(site.power > 0 && site.description);
    assert.equal(new Set(site.neighbors).size, site.neighbors.length);
    assert.ok(site.neighbors.length);
    for (const id of site.neighbors) assert.ok(SITES.find(s => s.id === id).neighbors.includes(site.id), 'roads must be reciprocal');
  }
  for (const building of BUILDINGS) {
    assert.ok([6, 8].includes(building.maxLevel));
    assert.ok(Number.isInteger(building.days) && building.days > 0);
    assert.ok(building.description && building.name);
  }
  assert.throws(() => { SITES[0].power = 0; }, TypeError);
  assert.throws(() => { UNITS[0].cost.gold = 0; }, TypeError);
});

test('newGame returns independent, fully valid modest states and the first bandit alone is open', () => {
  const state = newGame();
  const other = newGame();
  assert.equal(state.version, 2);
  assert.equal(state.rulesVersion, 'm1-finite-1');
  assert.equal(state.seed, 4242);
  assert.equal(state.day, 1);
  assert.equal(state.army.militia, 12);
  assert.equal(armySize(state), 12);
  assert.equal(state.buildings.hall, 1);
  for (const id of ['farm', 'lumber', 'homes', 'barracks']) assert.equal(state.buildings[id], 1);
  for (const id of ['quarry', 'mine', 'archery', 'stable', 'workshop', 'market', 'warehouse']) assert.equal(state.buildings[id], 0);
  assert.deepEqual(SITES.filter(site => canAttack(state, site.id)).map(site => site.id), [first]);
  fixtureStock(state, { food: state.resources.food - 1 });
  state.logs.push('independent');
  assert.equal(other.resources.food, 220);
  assert.equal(other.logs.length, 1);
  assertState(state);
  assertState(other);
});

test('build deducts exactly once, queues one project, and completes on game days only', () => {
  const state = newGame();
  const before = clone(state.resources);
  const cost = buildingCost(state, 'farm');
  const day = state.day;
  ok(build(state, 'farm'));
  assert.equal(state.buildings.farm, 1);
  assert.equal(state.construction.remaining, 1);
  assert.equal(state.day, day);
  for (const key of RESOURCE_KEYS) assert.equal(state.resources[key], before[key] - (cost[key] || 0));
  rejected(state, () => build(state, 'farm'));
  rejected(state, () => build(state, 'lumber'));
  const expected = income(state);
  const paid = clone(state.resources);
  ok(endDay(state));
  assert.equal(state.buildings.farm, 2);
  assert.equal(state.construction, null);
  for (const key of RESOURCE_KEYS) assert.equal(state.resources[key], paid[key] + expected[key]);
  rejected(state, () => build(state, 'farm')); // hall 1 cannot support farm 3
  assert.match(buildReason(state, 'farm'), /议事厅2/);
  assertState(state);
});

test('unknown IDs, unavailable facilities, insufficient resources, and invalid tactics are atomic', () => {
  const state = newGame();
  for (const id of ['unknown', '__proto__', 'constructor', 'toString', '', null, undefined]) {
    rejected(state, () => build(state, id));
    rejected(state, () => recruit(state, id, 1));
    rejected(state, () => pacify(state, id));
    rejected(state, () => attack(state, id, 'steady'));
    assert.equal(canAttack(state, id), false);
  }
  for (const id of ['mine', 'archery', 'stable', 'workshop', 'market']) rejected(state, () => build(state, id));
  for (const id of ['archer', 'cavalry', 'siege']) rejected(state, () => recruit(state, id, 1));
  for (const tactic of ['random', 'constructor', '', 0, undefined, null]) {
    rejected(state, () => attack(state, first, tactic));
    assert.throws(() => forecast(state, first, tactic));
  }
  fixtureStock(state, Object.fromEntries(RESOURCE_KEYS.map(key => [key, 0])));
  rejected(state, () => build(state, 'farm'));
  rejected(state, () => recruit(state, 'militia', 1));
  rejected(state, () => attack(state, first, 'steady'));
});

test('recruitment rejects nonpositive/fractional/nonfinite counts and enforces exact costs/population', () => {
  const state = newGame();
  for (const count of [-1, -0, 0, 0.5, 2.5, NaN, Infinity, -Infinity, '1', null, undefined, true, {}, Number.MAX_SAFE_INTEGER + 1]) {
    rejected(state, () => recruit(state, 'militia', count));
  }
  const before = clone(state.resources);
  ok(recruit(state, 'militia', 3));
  assert.equal(armySize(state), 15);
  for (const key of RESOURCE_KEYS) assert.equal(state.resources[key], before[key] - (UNITS[0].cost[key] || 0) * 3);
  rejected(state, () => recruit(state, 'militia', armyCapacity(state)));
  fixtureStock(state, Object.fromEntries(RESOURCE_KEYS.map(key => [key, capacity(state)])));
  ok(recruit(state, 'militia', armyCapacity(state) - armySize(state)));
  assert.equal(armySize(state), armyCapacity(state));
  rejected(state, () => recruit(state, 'militia', 1));
  assertState(state);
});

test('finite economy has no idle upkeep or conscription penalty; caps preserve uncollected sources and bound logs', () => {
  const state = newGame();
  const before = clone(state.resources);
  const daily = income(state);
  ok(endDay(state));
  for (const key of RESOURCE_KEYS) assert.equal(state.resources[key], before[key] + daily[key]);
  const peaceful = income(state);
  ok(recruit(state, 'militia', 10));
  assert.deepEqual(income(state), peaceful, 'recruitment does not impose passive upkeep');
  days(state, 800);
  for (const key of RESOURCE_KEYS) assert.equal(state.resources[key], capacity(state));
  const reserves = clone(state.ledger.sources);
  days(state, 30);
  assert.deepEqual(state.ledger.sources, reserves, 'full storage must leave sources untouched');
  assert.deepEqual(income(state), Object.fromEntries(RESOURCE_KEYS.map(key => [key, 0])));
  for (let i = 0; i < 110; i++) {
    ok(recruit(state, 'militia', 1));
    state.army.militia--; // constructed casualty isolates log trimming from population
    ok(endDay(state));
  }
  assert.equal(state.logs.length, 80);
  assertState(state);
});

test('replaces v1 starvation: empty granaries never remove idle troops; finite recovery stops at exhaustion', () => {
  const state = newGame();
  fixtureStock(state, { food: 0 });
  const original = clone(state.army);
  ok(endDay(state));
  assert.deepEqual(state.army, original);
  assert.ok(state.resources.food > 0);
  const recovery = newGame();
  fixtureStock(recovery, Object.fromEntries(RESOURCE_KEYS.map(key => [key, 0])));
  recovery.army.militia = 0;
  rejected(recovery, () => attack(recovery, first, 'steady'));
  days(recovery, 30);
  train(recovery, 'militia', 12);
  winFirst(recovery);
  assertState(recovery);
  // Constructed fully spent source boundary, with every missing unit booked.
  for (const key of RESOURCE_KEYS) {
    state.ledger.consumed[key] += state.ledger.sources.home.remaining[key];
    state.ledger.sources.home.remaining[key] = 0;
  }
  fixtureStock(state, { food: 0 });
  const spent = clone(state.resources);
  days(state, 1000);
  assert.deepEqual(state.resources, spent);
  assert.deepEqual(state.army, original);
  assert.deepEqual(reserveSummary(state), Object.fromEntries(RESOURCE_KEYS.map(key => [key, 0])));
  rejected(state, () => attack(state, first, 'steady'));
  assertState(state);
  ok(restoreCheckpoint(state));
  assert.deepEqual(state.resources, newGame().resources);
  assert.equal(state.rewinds, 1);
});

test('deterministic victory, forecast equality, clipping rewards and rejecting duplicate conquest', () => {
  const state = newGame();
  const other = newGame();
  const estimate = forecast(state, first, 'steady');
  const beforeArmy = armySize(state);
  const beforeDay = state.day;
  winFirst(state);
  winFirst(other);
  assert.deepEqual(state, other);
  assert.equal(state.lastBattle.attack, estimate.attack);
  assert.equal(state.lastBattle.defense, estimate.defense);
  assert.equal(beforeArmy - armySize(state), state.lastBattle.losses);
  assert.equal(state.day, beforeDay, 'combat does not secretly advance time');
  assert.equal(state.owned[first], 45);
  assert.equal(state.battles, 1);
  assert.equal(state.won, false);
  for (const key of RESOURCE_KEYS) assert.equal(state.resources[key], newGame().resources[key] - (key === 'food' ? estimate.food : 0) + state.lastBattle.reward[key]);
  rejected(state, () => attack(state, first, 'steady'));
  const capped = newGame();
  fixtureStock(capped, Object.fromEntries(RESOURCE_KEYS.map(key => [key, capacity(capped)])));
  const food = forecast(capped, first, 'steady').food;
  winFirst(capped);
  assert.equal(capped.lastBattle.reward.food, food);
  for (const key of ['wood', 'stone', 'iron', 'gold']) assert.equal(capped.lastBattle.reward[key], 0);
  assertState(capped);
});

test('a combat defeat is a successful committed action with no reward; rebuilding can retry', () => {
  const state = newGame();
  state.army.militia = 1;
  const before = clone(state.resources);
  const estimate = forecast(state, first, 'steady');
  ok(attack(state, first, 'steady'));
  assert.equal(state.lastBattle.won, false);
  assert.equal(state.lastBattle.losses, 1);
  assert.deepEqual(state.lastBattle.reward, {});
  assert.equal(state.resources.food, before.food - estimate.food);
  for (const key of ['wood', 'stone', 'iron', 'gold']) assert.equal(state.resources[key], before[key]);
  assert.equal(state.battles, 1);
  assert.deepEqual(state.owned, {});
  assert.equal(armySize(state), 0);
  assertState(state);
  rejected(state, () => attack(state, first, 'steady'));
  train(state, 'militia', 12);
  winFirst(state);
  assert.equal(state.battles, 2);
  assertState(state);
});

test('adjacency and city gates prevent remote attacks, including capital-first progression', () => {
  const state = newGame();
  for (const id of ['r1-city', 'r1-fort', 'r2-bandit', 'r6-capital']) rejected(state, () => attack(state, id, 'steady'));
  winFirst(state);
  assert.equal(canAttack(state, 'r1-village'), true);
  assert.equal(canAttack(state, 'r1-mine'), true);
  assert.equal(canAttack(state, 'r1-raiders'), false);
  assert.equal(canAttack(state, 'r2-bandit'), false);
  assert.equal(canAttack(state, first), false);
});

test('tactics trade food and casualties; siege provides extra power only against fortifications', () => {
  const state = newGame();
  const steady = forecast(state, first, 'steady');
  const assault = forecast(state, first, 'assault');
  const ambush = forecast(state, first, 'ambush');
  assert.ok(assault.attack > steady.attack && assault.food > steady.food);
  assert.ok(ambush.attack > steady.attack && ambush.food < steady.food);
  assert.ok(forecast(state, 'r1-city', 'ambush').attack < forecast(state, 'r1-city', 'steady').attack);
  const baseCity = forecast(state, 'r1-city', 'steady').attack;
  const baseBandit = forecast(state, first, 'steady').attack;
  state.army.siege = 2; // forecast-only fixture isolates matchup math
  assert.equal(forecast(state, 'r1-city', 'steady').attack - baseCity, 136);
  assert.equal(forecast(state, first, 'steady').attack - baseBandit, 76);
  const a = newGame();
  const b = newGame();
  ok(attack(a, first, 'steady'));
  ok(attack(b, first, 'assault'));
  assert.ok(b.lastBattle.losses >= a.lastBattle.losses);
});

test('pacification costs silver, increases real income, stops at 100 and daily recovery works', () => {
  const state = newGame();
  rejected(state, () => pacify(state, first));
  winFirst(state);
  const before = income(state);
  const cost = pacifyCost(state, first);
  const gold = state.resources.gold;
  ok(pacify(state, first));
  assert.equal(state.resources.gold, gold - cost);
  assert.equal(state.owned[first], 70);
  assert.ok(income(state).food > before.food);
  ok(pacify(state, first));
  assert.equal(state.owned[first], 95);
  const reduced = pacifyCost(state, first);
  assert.ok(reduced < cost);
  ok(pacify(state, first));
  assert.equal(state.owned[first], 100);
  assert.equal(pacifyCost(state, first), 0);
  rejected(state, () => pacify(state, first));
  const natural = newGame();
  winFirst(natural);
  fixtureStock(natural, { gold: 0 });
  rejected(natural, () => pacify(natural, first));
  days(natural, 19);
  assert.equal(natural.owned[first], 100);
  assertState(natural);
});

test('save roundtrip reconstructs known fields, strips benign unknowns and preserves active construction', () => {
  const state = newGame();
  ok(build(state, 'quarry'));
  ok(endDay(state));
  assert.equal(state.construction.remaining, 1);
  const extra = clone(state);
  extra.debug = { hello: ['world'] };
  extra.resources.diamonds = 99;
  extra.buildings.unknown = 5;
  extra.army.unknown = 2;
  extra.construction.debug = 'remove me';
  assert.deepEqual(decodeSave(JSON.stringify(extra)), state);
  assert.deepEqual(JSON.parse(encodeSave(extra)), state);
  const restored = decodeSave(encodeSave(state));
  ok(endDay(restored));
  assert.equal(restored.buildings.quarry, 1);
  assert.equal(state.buildings.quarry, 0);
  assertState(restored);
  assert.equal(Object.getPrototypeOf(restored.resources), Object.prototype);
});

test('malformed, unsupported, missing, nonfinite, fractional, overcapacity and inconsistent saves throw', () => {
  for (const raw of ['', ' ', '{', 'null', '[]', 'false', '1', '"state"', ' '.repeat(100001)]) assert.throws(() => decodeSave(raw));
  for (const raw of [null, undefined, {}, 1]) assert.throws(() => decodeSave(raw));
  const mutations = [
    s => { s.version = 1; }, s => { s.version = '1'; }, s => { delete s.day; },
    s => { s.day = 0; }, s => { s.day = -1; }, s => { s.day = 1.5; }, s => { s.day = Number.MAX_SAFE_INTEGER + 1; },
    s => { s.resources.food = -1; }, s => { s.resources.food = 0.5; }, s => { s.resources.food = '22'; },
    s => { s.resources.food = capacity(s) + 1; }, s => { delete s.resources.iron; },
    s => { s.buildings.hall = 0; }, s => { s.buildings.farm = 7; }, s => { s.buildings.farm = 3; },
    s => { s.buildings.stable = 1; }, s => { delete s.buildings.quarry; },
    s => { s.army.militia = -1; }, s => { s.army.militia = 1.1; }, s => { s.army.militia = armyCapacity(s) + 1; },
    s => { s.army.archer = 1; }, s => { s.army.siege = 1; }, s => { delete s.army.archer; },
    s => { s.owned.unknown = 50; }, s => { s.owned[first] = 101; }, s => { s.owned[first] = -1; },
    s => { s.owned[first] = 50.5; }, s => { s.owned['r1-city'] = 50; }, s => { s.owned['r2-bandit'] = 50; },
    s => { s.won = true; }, s => { s.won = 1; }, s => { s.battles = -1; }, s => { s.battles = 1; },
    s => { s.construction = {}; }, s => { s.construction = { id: 'farm', remaining: 0 }; },
    s => { s.construction = { id: 'farm', remaining: 2 }; }, s => { s.construction = { id: 'stable', remaining: 1 }; },
    s => { s.construction = { id: '__proto__', remaining: 1 }; },
    s => { s.logs = []; }, s => { s.logs = ['']; }, s => { s.logs = [42]; },
    s => { s.logs = ['x'.repeat(401)]; }, s => { s.logs = Array(81).fill('x'); },
    s => { delete s.lastBattle; }, s => { s.lastBattle = {}; },
  ];
  for (const mutation of mutations) {
    const state = newGame(); mutation(state);
    assert.throws(() => decodeSave(JSON.stringify(state)), undefined, mutation.toString());
    assert.throws(() => encodeSave(state), undefined, mutation.toString());
  }
  assert.throws(() => decodeSave(encodeSave(newGame()).replace('"food":220', '"food":1e999')));
  for (const invalid of [NaN, Infinity, -Infinity, undefined]) {
    const state = newGame(); state.resources.food = invalid;
    assert.throws(() => encodeSave(state));
  }
});

test('prototype keys anywhere, custom prototypes, accessors and cycles are rejected without pollution', () => {
  const raw = encodeSave(newGame());
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    assert.throws(() => decodeSave(`{"${key}":{"polluted":true},${raw.slice(1)}`));
    assert.throws(() => decodeSave(raw.replace('"owned":{}', `"owned":{"${key}":50}`)));
    assert.throws(() => decodeSave(raw.replace('"owned":{}', `"owned":{},"extra":{"nested":{"${key}":{}}}`)));
  }
  assert.equal({}.polluted, undefined);
  const state = newGame();
  const custom = Object.assign(Object.create({ sneaky: true }), state);
  assert.throws(() => encodeSave(custom));
  const accessor = newGame();
  Object.defineProperty(accessor, 'day', { enumerable: true, get() { throw new Error('must not invoke getter'); } });
  assert.throws(() => encodeSave(accessor), /访问器/);
  const circular = newGame(); circular.extra = circular;
  assert.throws(() => encodeSave(circular));
  let nested = {}; for (let i = 0; i < 15; i++) nested = { nested };
  state.extra = nested;
  assert.throws(() => encodeSave(state));
});

test('battle/save cross-fields reject forged rewards, results, history, disconnected territory and won mismatch', () => {
  const state = newGame();
  winFirst(state);
  const mutations = [
    s => { s.battles = 0; }, s => { s.lastBattle = null; }, s => { s.lastBattle.won = false; },
    s => { s.lastBattle.defense++; }, s => { s.lastBattle.attack = 1; },
    s => { s.lastBattle.reward.gold = 1_000_000; }, s => { s.lastBattle.reward.food = -1; },
    s => { s.lastBattle.losses = 0; }, s => { s.lastBattle.losses = armyCapacity(s) + 1; },
    s => { s.lastBattle.siteId = 'r2-city'; }, s => { s.lastBattle.text = null; },
    s => { s.owned['r1-city'] = 50; s.battles = 2; },
    s => { s.owned['r2-bandit'] = 50; s.battles = 2; },
    s => { s.won = true; },
  ];
  for (const mutation of mutations) {
    const bad = clone(state); mutation(bad);
    assert.throws(() => decodeSave(JSON.stringify(bad)), undefined, mutation.toString());
  }
  const loss = newGame(); loss.army.militia = 1; ok(attack(loss, first, 'steady'));
  loss.lastBattle.reward.gold = 1;
  assert.throws(() => decodeSave(JSON.stringify(loss)));
  const history = newGame(); winFirst(history); history.army.militia = 1;
  ok(attack(history, 'r1-village', 'steady'));
  assert.equal(history.lastBattle.won, false);
  assertState(history);
  history.battles = 1;
  assert.throws(() => decodeSave(JSON.stringify(history)));
});

test('invalid input states fail atomically instead of being repaired or partially charged', () => {
  for (const mutation of [s => { s.resources.food = -1; }, s => { s.won = true; }, s => { s.buildings.hall = 0; }]) {
    const state = newGame(); mutation(state);
    for (const action of [() => build(state, 'farm'), () => recruit(state, 'militia', 1), () => endDay(state), () => pacify(state, first), () => attack(state, first, 'steady')]) rejected(state, action);
  }
});

test('exhaustion includes food/gold: waiting cannot replenish any spent source or locked site', () => {
  const state = newGame();
  // Near-exhaustion fixture forces each resource to hit its precise finite edge.
  for (const key of RESOURCE_KEYS) {
    state.ledger.consumed[key] += state.ledger.sources.home.remaining[key] - 1;
    state.ledger.sources.home.remaining[key] = 1;
  }
  const before = clone(state.resources);
  ok(endDay(state));
  for (const key of RESOURCE_KEYS) assert.equal(state.resources[key], before[key] + 1);
  const exhausted = clone(state.resources);
  days(state, 200);
  assert.deepEqual(state.resources, exhausted);
  assert.ok(reserveRows(state).filter(row => !row.unlocked).some(row => row.remaining.food > 0));
  assert.deepEqual(reserveSummary(state), Object.fromEntries(RESOURCE_KEYS.map(key => [key, 0])));
  assertState(state);
});

test('frozen or partly read-only states are rejected without a partial commit', () => {
  const frozen = Object.freeze(newGame());
  rejected(frozen, () => build(frozen, 'farm'));
  rejected(frozen, () => endDay(frozen));
  const state = newGame();
  Object.defineProperty(state, 'logs', { writable: false });
  rejected(state, () => attack(state, first, 'steady'));
  rejected(state, () => recruit(state, 'militia', 1));
  const sparse = newGame();
  sparse.logs = Array(1);
  assert.throws(() => encodeSave(sparse));
});

test('first region is playable promptly with farm development and militia only', () => {
  const state = newGame();
  upgrade(state, 'farm', 2);
  upgrade(state, 'lumber', 2);
  for (const site of SITES.filter(site => site.region === 0)) {
    while (forecast(state, site.id, 'steady').ratio < 1.25) train(state, 'militia', 3);
    waitFor(state, () => !attackReason(state, site.id));
    ok(attack(state, site.id, 'steady'));
    assert.equal(state.lastBattle.won, true);
    assertState(state);
  }
  assert.equal(Object.keys(state.owned).length, 7);
  assert.equal(canAttack(state, 'r2-bandit'), true);
  assert.ok(state.day < 35, `first region took ${state.day} days`);
  assert.equal(state.buildings.hall, 1);
});

test('mixed ordinary actions remain finite, deterministic and save-valid over a long replay', () => {
  const state = newGame();
  let seed = 7919;
  const random = max => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % max; };
  for (let turn = 0; turn < 1500; turn++) {
    const type = random(8);
    const id = type === 0 ? BUILDINGS[random(BUILDINGS.length)].id
      : type === 1 ? UNITS[random(UNITS.length)].id : SITES[random(SITES.length)].id;
    const count = random(7) - 1;
    const region = random(7) - 1;
    const policy = random(2) ? 'civil' : 'military';
    const tactic = ['steady', 'assault', 'ambush'][random(3)];
    const run = target => type === 0 ? build(target, id)
      : type === 1 ? recruit(target, id, count)
      : type === 2 ? attack(target, id, tactic)
      : type === 3 ? pacify(target, id)
      : type === 4 ? choosePolicy(target, region, policy)
      : type === 5 ? restoreCheckpoint(target) : endDay(target);
    const replay = decodeSave(encodeSave(state));
    const before = clone(state);
    const result = run(state);
    assert.deepEqual(run(replay), result);
    assert.deepEqual(replay, state);
    if (!result.ok) assert.deepEqual(state, before);
    assertState(state);
  }
});

test('safe-integer guards never overflow dates or counters', () => {
  const state = newGame();
  state.day = Number.MAX_SAFE_INTEGER;
  rejected(state, () => endDay(state));
  winFirst(state);
  assertState(state);
  state.battles = Number.MAX_SAFE_INTEGER;
  rejected(state, () => attack(state, 'r1-village', 'steady'));
  assert.throws(() => encodeSave(state), /粮食支出/);
  const rewinds = newGame(); rewinds.rewinds = Number.MAX_SAFE_INTEGER;
  rejected(rewinds, () => restoreCheckpoint(rewinds));
  assertState(rewinds);
});

const completedRoutes = {};
for (const route of ['balanced', 'cavalry', 'siege']) {
  test(`all42 ${route} normal-action campaign: distinct finite result, 41 is not victory, 42 freezes`, t => {
    let saw41 = false;
    const state = campaign(route, current => {
      if (Object.keys(current.owned).length === 41) { assert.equal(current.won, false); saw41 = true; }
    });
    assert.ok(saw41);
    completedRoutes[route] = { resources: clone(state.resources), army: clone(state.army), day: state.day };
    t.diagnostic(`${route}: ${JSON.stringify(completedRoutes[route])}; consumed=${JSON.stringify(state.ledger.consumed)}; remaining=${JSON.stringify(reserveSummary(state))}`);
    assert.equal(SITES.filter(site => canAttack(state, site.id)).length, 0);
    assert.match(state.logs.at(-1), /四十二地已统一，经济已冻结；请到档案页查看成果与出征配置。/);
    const forged = clone(state); forged.won = false;
    assert.throws(() => decodeSave(JSON.stringify(forged)));
    const missing = clone(state); delete missing.owned['r6-capital'];
    assert.throws(() => decodeSave(JSON.stringify(missing)));
    // Old sealed history is data: loading must not rewrite its M1-era wording.
    const legacy = clone(state);
    legacy.logs[legacy.logs.length - 1] = `第${legacy.day}日 · 六州四十二地尽归一统！本地有限资源战役已完成；统一档案与PVP尚未实现，经济状态已冻结。`;
    assert.deepEqual(decodeSave(encodeSave(legacy)), legacy);
    const continued = decodeSave(encodeSave(state));
    for (const action of [() => endDay(continued), () => build(continued, 'farm'), () => recruit(continued, 'militia', 1),
      () => attack(continued, first, 'steady'), () => pacify(continued, first), () => choosePolicy(continued, 5, 'civil'),
      () => restoreCheckpoint(continued)]) rejected(continued, action);
    assert.deepEqual(income(continued), Object.fromEntries(RESOURCE_KEYS.map(key => [key, 0])));
    assertState(continued);
  });
}
test('three routes produce different final inventory and armies from the same seed', () => {
  for (const [a, b] of [['balanced', 'cavalry'], ['balanced', 'siege'], ['cavalry', 'siege']]) {
    assert.ok(completedRoutes[a] && completedRoutes[b]);
    assert.notDeepEqual(completedRoutes[a].resources, completedRoutes[b].resources);
    assert.notDeepEqual(completedRoutes[a].army, completedRoutes[b].army);
  }
});

test('reserve APIs separate locked sources, detach rows, and warn about inventory/storage/source limits', () => {
  const state = newGame();
  const rows = reserveRows(state);
  assert.equal(rows.length, 43);
  assert.deepEqual(rows[0], { id: 'home', name: '家园储备', region: -1,
    remaining: state.ledger.sources.home.remaining, unlocked: true });
  assert.equal(rows.filter(row => row.unlocked).length, 1);
  assert.deepEqual(reserveSummary(state), rows[0].remaining);
  rows[0].remaining.food = 0;
  assert.ok(reserveSummary(state).food > 0, 'UI rows cannot mutate reserves');
  assert.equal(budgetWarning(state, { food: 1 }), '');
  assert.match(budgetWarning(state, { food: 500 }), /库存不足/);
  assert.match(budgetWarning(state, { food: capacity(state) + 1 }), /仓储上限/);
  assert.match(budgetWarning(state, { food: 999999 }), /来源不足.*检查点/);
  for (const value of [-1, 0.5, Infinity, NaN, '2', undefined]) assert.ok(budgetWarning(state, { food: value }));
  for (const value of [null, [], { diamonds: 1 }, JSON.parse('{"__proto__":1}')]) assert.ok(budgetWarning(state, value));
  const home = clone(reserveSummary(state));
  winFirst(state);
  for (const key of RESOURCE_KEYS) assert.equal(reserveSummary(state)[key], home[key] + state.ledger.sources[first].remaining[key]);
  const spent = newGame();
  for (const key of RESOURCE_KEYS) {
    spent.ledger.consumed[key] += spent.ledger.sources.home.remaining[key];
    spent.ledger.sources.home.remaining[key] = 0;
  }
  assert.match(budgetWarning(spent, { food: spent.resources.food }), /耗尽/);
  assert.match(budgetWarning(spent, { food: spent.resources.food + 1 }), /来源不足/);
});

test('six immutable policies change actual throughput or training, never stocks, budgets or capacities', () => {
  const locked = newGame();
  for (const region of [-1, 0, 0.5, 6, NaN, '0', '__proto__', null]) {
    rejected(locked, () => choosePolicy(locked, region, 'civil'));
    assert.ok(policyReason(locked, region, 'civil'));
  }
  firstRegion(locked);
  for (const policy of ['unknown', '__proto__', null, 1]) rejected(locked, () => choosePolicy(locked, 0, policy));
  const civil = clone(locked);
  const military = clone(locked);
  const initialResources = clone(locked.resources);
  const ledger = clone(locked.ledger);
  ok(choosePolicy(civil, 0, 'civil'));
  ok(choosePolicy(military, 0, 'military'));
  assert.ok(income(civil).food > income(military).food);
  assert.ok(income(civil).gold > income(military).gold);
  assert.ok(income(civil).wood > income(military).wood);
  assert.ok(power(military) > power(civil));
  assert.ok(forecast(military, 'r2-bandit', 'steady').attack > forecast(civil, 'r2-bandit', 'steady').attack);
  for (const state of [civil, military]) {
    assert.equal(capacity(state), capacity(locked));
    assert.equal(armyCapacity(state), armyCapacity(locked));
    assert.deepEqual(state.resources, initialResources);
    assert.deepEqual(state.ledger, ledger);
    rejected(state, () => choosePolicy(state, 0, 'civil'));
    rejected(state, () => choosePolicy(state, 0, 'military'));
    assertState(state);
  }
  const civilHarvest = income(civil);
  const militaryHarvest = income(military);
  ok(endDay(civil)); ok(endDay(military));
  for (const key of RESOURCE_KEYS) {
    assert.equal(civil.resources[key] - initialResources[key], civilHarvest[key]);
    assert.equal(military.resources[key] - initialResources[key], militaryHarvest[key]);
  }
  assert.match(policyDescription('civil'), /50%/);
  assert.match(policyDescription('military'), /24%/);
  assertState(civil); assertState(military);
});

test('regional production/combat modifiers give cavalry plains, siege mountains and archers marsh niches', () => {
  const state = newGame();
  state.army = { militia: 0, archer: 0, cavalry: 20, siege: 0 }; // forecast-only fixture
  assert.ok(forecast(state, 'r3-bandit', 'steady').attack > forecast(state, 'r1-bandit', 'steady').attack);
  assert.ok(forecast(state, 'r4-bandit', 'steady').attack < forecast(state, 'r1-bandit', 'steady').attack);
  state.army = { militia: 0, archer: 20, cavalry: 0, siege: 0 };
  assert.ok(forecast(state, 'r5-bandit', 'steady').attack > forecast(state, 'r1-bandit', 'steady').attack);
  state.army = { militia: 0, archer: 0, cavalry: 0, siege: 20 };
  assert.ok(forecast(state, 'r4-pass', 'steady').attack > forecast(state, 'r1-pass', 'steady').attack);
  const budgets = reserveRows(newGame());
  assert.ok(budgets.find(row => row.id === 'r2-village').remaining.food > budgets.find(row => row.id === 'r1-village').remaining.food);
  assert.ok(budgets.find(row => row.id === 'r5-village').remaining.food > budgets.find(row => row.id === 'r4-village').remaining.food);
  const baseline = newGame();
  const developed = clone(baseline);
  developed.buildings.farm = 2; // forecast-only construction fixture
  assert.ok(income(developed).food > income(baseline).food);
  assert.deepEqual(reserveRows(developed), reserveRows(baseline), 'buildings never increase source yields');
});

test('checkpoint restores complete pre-entry state, saves construction/history, and loops cannot retain loot', () => {
  const state = newGame();
  assert.deepEqual(checkpointInfo(state), { region: 0, day: 1, ownedCount: 0 });
  firstRegion(state);
  waitFor(state, () => !buildReason(state, 'quarry'));
  ok(build(state, 'quarry'));
  const preEntry = clone(state);
  assert.ok(forecast(state, 'r2-bandit', 'steady').ratio >= 1);
  ok(attack(state, 'r2-bandit', 'steady'));
  assert.deepEqual(checkpointInfo(state), { region: 1, day: preEntry.day, ownedCount: 7 });
  const { checkpoint: _old, rewinds: _count, ...expected } = preEntry;
  assert.deepEqual(state.checkpoint.snapshot, expected, 'capture happens before food/casualties/loot');
  assert.equal('checkpoint' in state.checkpoint.snapshot, false);
  assert.equal('rewinds' in state.checkpoint.snapshot, false);
  assert.equal('rewinds' in state.checkpoint.snapshot.ledger, false);
  assert.notEqual(state.checkpoint.snapshot.resources, state.resources);
  assert.notEqual(state.checkpoint.snapshot.ledger, state.ledger);
  const saved = encodeSave(state);
  Object.assign(state, decodeSave(saved));
  for (let loop = 1; loop <= 12; loop++) {
    ok(choosePolicy(state, 0, loop % 2 ? 'civil' : 'military'));
    days(state, 3);
    ok(recruit(state, 'militia', 1));
    rejected(state, () => attack(state, 'r2-bandit', 'steady'));
    ok(restoreCheckpoint(state));
    const { checkpoint, rewinds, ...restored } = state;
    assert.equal(rewinds, loop);
    assert.deepEqual(restored, expected);
    assert.deepEqual(checkpoint.snapshot, expected);
    assert.equal(state.construction.id, 'quarry');
    assert.equal(state.ledger.loot['r2-bandit'], undefined);
    ok(attack(state, 'r2-bandit', 'steady'));
    assert.equal(state.lastBattle.won, true);
    assert.equal(encodeSave(state).length, saved.length + String(loop).length - 1, 'rewinds must not grow nested history');
    assertState(state);
  }
  // Failed first entry must also have a coherent pre-loss safety point.
  const weak = clone(preEntry); weak.army.militia = 1;
  ok(attack(weak, 'r2-bandit', 'steady'));
  assert.equal(weak.lastBattle.won, false);
  assert.equal(checkpointInfo(weak).region, 1);
  assert.equal(weak.checkpoint.snapshot.army.militia, 1);
  ok(restoreCheckpoint(weak));
  assert.equal(weak.army.militia, 1);
  assertState(weak);
});

test('initial checkpoint loot loops, rejected entry and old-region backtracking cannot move a safety point', () => {
  const state = newGame();
  const initial = clone(state.checkpoint);
  for (let loop = 1; loop <= 8; loop++) {
    winFirst(state);
    rejected(state, () => attack(state, first, 'steady'));
    ok(restoreCheckpoint(state));
    assert.equal(state.rewinds, loop);
    assert.deepEqual(state.checkpoint, initial);
    const { rewinds, ...actual } = state;
    const { rewinds: _zero, ...expected } = newGame();
    assert.deepEqual(actual, expected);
  }
  firstRegion(state);
  // Leave an old branch mine unowned using a separate normal-action replay.
  const branch = newGame();
  upgrade(branch, 'farm', 2); upgrade(branch, 'lumber', 2);
  for (const site of SITES.filter(site => site.region === 0 && site.kind !== 'mine')) {
    while (forecast(branch, site.id, 'steady').ratio < 1.25) train(branch, 'militia', 3);
    waitFor(branch, () => !attackReason(branch, site.id));
    ok(attack(branch, site.id, 'steady'));
  }
  const oldCheckpoint = clone(branch.checkpoint);
  rejected(branch, () => attack(branch, 'r2-bandit', 'invalid'));
  assert.deepEqual(branch.checkpoint, oldCheckpoint, 'rejected entry is atomic');
  ok(attack(branch, 'r2-bandit', 'steady'));
  const entered = clone(branch.checkpoint);
  ok(attack(branch, 'r1-mine', 'steady'));
  assert.deepEqual(branch.checkpoint, entered, 'backtracking must not replace a later safety point');
  assertState(branch);
});

test('v2 validates finite ledger, policies and nonrecursive checkpoint cross-fields; v1 is unchanged/rejected', () => {
  const state = newGame(); firstRegion(state);
  ok(choosePolicy(state, 0, 'military'));
  ok(attack(state, 'r2-bandit', 'steady'));
  const mutations = [
    s => { s.rulesVersion = 'm1-other'; }, s => { delete s.rulesVersion; },
    s => { s.seed = -1; }, s => { s.seed = 0.5; }, s => { s.seed = 0x100000000; },
    s => { delete s.ledger; }, s => { s.ledger.initial.food++; },
    s => { s.resources.food++; }, s => { s.ledger.consumed.wood--; }, s => { s.ledger.discarded.food++; },
    s => { s.ledger.sources.home.budget.food++; }, s => { s.ledger.sources.home.remaining.food++; },
    s => { s.ledger.sources.home.remaining.food = -1; }, s => { s.ledger.sources.home.remaining.food = 0.5; },
    s => { s.ledger.sources['r6-city'].remaining.gold--; s.ledger.consumed.gold++; },
    s => { delete s.ledger.sources['r6-city']; }, s => { s.ledger.sources.extra = clone(s.ledger.sources.home); },
    s => { delete s.ledger.loot[first]; }, s => { s.ledger.loot[first].gold++; },
    s => { s.ledger.loot['r3-city'] = clone(s.ledger.loot[first]); },
    s => { s.policies['1'] = 'civil'; }, s => { s.policies['0'] = 'unknown'; },
    s => { s.policies['00'] = 'military'; }, s => { s.policies['0'] = 'civil'; },
    s => { s.rewinds = -1; }, s => { s.rewinds = 1.5; },
    s => { delete s.checkpoint; }, s => { s.checkpoint.region = 6; }, s => { s.checkpoint.region = 0; },
    s => { s.checkpoint.region = 1.5; }, s => { s.checkpoint.snapshot.seed++; },
    s => { s.checkpoint.snapshot.resources.food++; }, s => { s.checkpoint.snapshot.ledger.sources.home.budget.food++; },
    s => { s.checkpoint.snapshot.day = s.day + 1; }, s => { s.checkpoint.snapshot.rewinds = 0; },
    s => { s.checkpoint.snapshot.checkpoint = clone(s.checkpoint); },
    s => { s.checkpoint.snapshot.policies['0'] = 'civil'; },
  ];
  for (const mutation of mutations) {
    const bad = clone(state); mutation(bad);
    assert.throws(() => decodeSave(JSON.stringify(bad)), undefined, mutation.toString());
    assert.throws(() => encodeSave(bad), undefined, mutation.toString());
    for (const action of [() => endDay(bad), () => choosePolicy(bad, 1, 'civil'), () => restoreCheckpoint(bad)]) rejected(bad, action);
  }
  const initial = newGame(); initial.checkpoint.snapshot.day++;
  assert.throws(() => encodeSave(initial));
  const v1 = clone(newGame()); v1.version = 1;
  const raw = JSON.stringify(v1);
  assert.throws(() => decodeSave(raw), /旧版不迁移/);
  assert.equal(JSON.stringify(v1), raw);
  for (const seed of [-1, 0.1, Infinity, NaN, '1', null, 0x100000000]) assert.throws(() => newGame(seed));
  for (const seed of [0, 4242, 0xffffffff]) {
    assert.deepEqual(newGame(seed), newGame(seed));
    assertState(newGame(seed));
  }
});

test('owning capital and 41 sites is not victory; last skipped mine completes through normal actions', () => {
  let sawCapitalAt41 = false;
  const state = campaign('siege', (current, site) => {
    if (site?.id === 'r6-mine') {
      assert.equal(Object.keys(current.owned).length, 41);
      assert.equal(current.won, false);
      assert.ok(current.owned['r6-capital']);
      sawCapitalAt41 = true;
    }
  }, true);
  assert.equal(sawCapitalAt41, true);
  assert.equal(state.won, true);
  assert.equal(state.lastBattle.siteId, 'r6-mine');
  assertState(state);
});

test('maximum building costs and gates remain bounded even in constructed late-game views', () => {
  // Post-victory upgrading is intentionally unsupported in v2. Keep v1's
  // maximum-level helper coverage without pretending every upgrade is free.
  const state = newGame();
  state.buildings.hall = 6;
  state.buildings.warehouse = 6;
  for (const building of BUILDINGS) {
    for (let level = 0; level < building.maxLevel; level++) {
      const view = clone(state); view.buildings[building.id] = level;
      for (const amount of Object.values(buildingCost(view, building.id))) {
        assert.ok(amount <= capacity(state), `${building.id} L${level + 1} must fit maximum storage`);
      }
    }
    state.buildings[building.id] = building.maxLevel;
    assert.deepEqual(buildingCost(state, building.id), {});
    assert.match(buildReason(state, building.id), /最高等级/);
  }
  const military = clone(state);
  military.policies = Object.fromEntries(REGIONS.map(region => [String(region.id), 'military']));
  assert.equal(capacity(state), capacity(military));
  assert.equal(armyCapacity(state), armyCapacity(military));
  assert.equal(power(military), Math.floor(12 * 8 * 1.36 * 1.24));
});

test('rules have no engine/platform imports, clocks, randomness, or hidden pause behavior', async () => {
  const source = await readFile(new URL('../assets/Rules.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\bimport\s|\brequire\s*\(|\bDate\b|Math\.random|setTimeout|setInterval|globalThis|localStorage|\bcc\b/);
  const state = newGame();
  const before = encodeSave(state);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(encodeSave(state), before, 'waiting is not a game action; UI owns pause/animation');
  assert.equal('paused' in state, false);
  assert.equal('pendingBattle' in state, false);
});

test('every sentence of a battle in a campaign played to its end writes its amounts with their thousands separator', () => {
  // From 061: the sentence read “攻克玄京城，战力7128对5766，损失10。” under the title of the report while the line under that read
  // “我军战力 7,128 / 敌军 5,766” (read on the 058 build's pictures). The sentence is kept — in the chronicle and in lastBattle —, so
  // the rules write it with its separators. Read on a campaign played by rule actions to its end: every battle the helper shows.
  const sentences = [];
  const state = campaign('balanced', current => { if (current.lastBattle) sentences.push(current.lastBattle.text); });
  assert.equal(state.won, true);
  assert.equal(sentences.length, 36, 'the last battle of the first region, the battle before each of the 34 next, and the last');
  const AMOUNT = String.raw`\d{1,3}(?:,\d{3})*`, TOLD = new RegExp(String.raw`^(攻克|未能攻克).+?，战力(${AMOUNT})对(${AMOUNT})，损失(${AMOUNT})。`);
  for (const sentence of sentences) assert.match(sentence, TOLD, `“${sentence.slice(0, 24)}…”: every amount with its separator, by threes`);
  const thousands = sentence => [/战力([\d,]+)对/, /对([\d,]+)，/].some(pick => pick.exec(sentence)[1].replaceAll(',', '').length > 3);   // a strength past 999
  assert.ok(sentences.filter(thousands).length >= 20, `${sentences.filter(thousands).length} battles with a strength of a thousand or more`);
  assert.match(state.lastBattle.text, /^攻克山河帝都，战力\d{1,3},\d{3}对\d{1,3},\d{3}，损失\d+。/, 'the last: the capital, both strengths with their separator');
  // The chronicle keeps its latest eighty entries; those that tell of a battle are written so too.
  const entries = state.logs.filter(entry => /^第\d+日 · (攻克|未能攻克)/.test(entry));
  assert.ok(entries.length >= 5, `${entries.length} entries of the chronicle tell of a battle`);
  for (const entry of entries) assert.match(entry.replace(/^第\d+日 · /, ''), TOLD, entry.slice(0, 24));
});

test('the sentences that say what is short write their amounts with their thousands separator, as the header and the ledger do', () => {
  // From 062: “木材库存不足：需405，现有96，可采17944” stood under the button of the home card while the line over the button read
  // “仓储上限 1,400” and the ledger “18,000” (read on the 058 build's pictures). The sentences of budgetWarning that carry an amount;
  // the page reads them back with a regular expression that takes an amount with its separator for one (pages.test.mjs).
  const grouped = amount => String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const state = newGame(), reserve = reserveSummary(state), room = capacity(state), stock = state.resources.food;
  assert.ok(room >= 1000 && reserve.food >= 1000, `a storehouse of ${room} and a reserve of ${reserve.food} on the first day`);
  const over = want => `粮食费用${grouped(want)}超过仓储上限${grouped(room)}，先扩仓`, short = want => `粮食来源不足：库存${grouped(stock)}、可采${grouped(reserve.food)}，缺${grouped(want - stock - reserve.food)}；未占领储备不计入，可回退检查点`;
  assert.equal(budgetWarning(state, { food: 10 ** 6 }), `${over(10 ** 6)}；${short(10 ** 6)}。`, 'more than the storehouse holds and short of everything: both sentences, every amount with its separator');
  assert.equal(budgetWarning(state, { food: room + 1 }), `${over(room + 1)}；粮食库存不足：需${grouped(room + 1)}，现有${grouped(stock)}，可采${grouped(reserve.food)}。`, 'more than the storehouse holds, to be made up from what can be collected');
  fixtureStock(state, { food: 0 });
  assert.equal(budgetWarning(state, { food: 1000 }), `粮食库存不足：需1,000，现有0，可采${grouped(reserve.food)}。`, 'short in stock alone: what can be collected makes it up');
  assert.equal(budgetWarning(state, { food: 999 }), `粮食库存不足：需999，现有0，可采${grouped(reserve.food)}。`, 'an amount under a thousand is written as it is');
});
