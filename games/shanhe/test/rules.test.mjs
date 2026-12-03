import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  RESOURCE_KEYS, BUILDINGS, UNITS, REGIONS, SITES,
  newGame, income, capacity, armySize, armyCapacity, power, buildingCost,
  build, recruit, endDay, pacify, canAttack, forecast, attack, decodeSave, encodeSave,
  buildReason, recruitReason, attackReason, pacifyCost,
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
function assertState(state) {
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
    assert.ok(count < limit, `progress stalled at day ${state.day}: ${JSON.stringify(state)}`);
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

// A normal-action campaign strategy, not a resource fixture or save injection:
// 1. Farm/lumber 2 and quarry 1; grow the hall and warehouse before expensive
//    upgrades. Never recruit a large force while waiting on home construction.
// 2. Reach hall 4, farm 5, homes 4, market 3 and workshop 3. A small home guard
//    keeps all five resource streams positive throughout the economic opening.
// 3. Use a growing siege corps (12 + 10 per region) and 14 archers. Steady
//    attacks at >= 1.3 projected ratio are cheap in casualties. Top up between
//    fights; wait for training costs/food rather than borrowing resources.
// 4. Pacify newly captured sites twice if affordable, otherwise let daily +3
//    stability recover. Territories sustain the growing army and add army slots.
// 5. Follow roads, capture each city to open the next state, then its fortress.
//    Every one of the 42 sites is conquered exactly once; victory is not merely
//    capturing the capital. No direct state assignment is used in this replay.
function campaign() {
  const state = newGame();
  const checkpoint = () => assertState(state);
  upgrade(state, 'farm', 2);
  upgrade(state, 'lumber', 2);
  upgrade(state, 'quarry', 1);
  upgrade(state, 'warehouse', 1);
  upgrade(state, 'hall', 2);
  upgrade(state, 'farm', 3);
  upgrade(state, 'lumber', 3);
  upgrade(state, 'quarry', 3);
  upgrade(state, 'mine', 2);
  upgrade(state, 'market', 2);
  upgrade(state, 'homes', 2);
  upgrade(state, 'archery', 1);
  upgrade(state, 'warehouse', 2);
  upgrade(state, 'hall', 3);
  upgrade(state, 'farm', 4);
  upgrade(state, 'lumber', 4);
  upgrade(state, 'quarry', 4);
  upgrade(state, 'mine', 3);
  upgrade(state, 'market', 3);
  upgrade(state, 'homes', 4);
  upgrade(state, 'stable', 1);
  upgrade(state, 'warehouse', 3);
  upgrade(state, 'hall', 4);
  upgrade(state, 'farm', 5);
  upgrade(state, 'workshop', 3);
  upgrade(state, 'barracks', 2);
  upgrade(state, 'archery', 2);
  checkpoint();
  for (const site of SITES) {
    assert.equal(canAttack(state, site.id), true, `road to ${site.name}`);
    const siegeTarget = 12 + site.region * 10;
    if (state.army.siege < siegeTarget) train(state, 'siege', siegeTarget - state.army.siege);
    if (state.army.archer < 14) train(state, 'archer', 14 - state.army.archer);
    while (forecast(state, site.id, 'steady').ratio < 1.3) train(state, 'siege', 3);
    waitFor(state, () => !attackReason(state, site.id, 'steady'));
    ok(attack(state, site.id, 'steady'));
    assert.equal(state.lastBattle.won, true, `${site.name} should be conquered`);
    const after = clone(state);
    rejected(state, () => attack(state, site.id, 'steady'));
    assert.deepEqual(state, after);
    for (let count = 0; count < 2; count++) {
      if (state.resources.gold >= pacifyCost(state, site.id)) ok(pacify(state, site.id));
    }
    checkpoint();
  }
  assert.equal(state.won, true);
  assert.equal(state.battles, 42);
  assert.equal(Object.keys(state.owned).length, 42);
  assert.ok(state.day < 1500, `campaign too slow: ${state.day} days`);
  days(state, 30);
  checkpoint();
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
  assert.equal(state.version, 1);
  assert.equal(state.day, 1);
  assert.equal(state.army.militia, 12);
  assert.equal(armySize(state), 12);
  assert.equal(state.buildings.hall, 1);
  for (const id of ['farm', 'lumber', 'homes', 'barracks']) assert.equal(state.buildings[id], 1);
  for (const id of ['quarry', 'mine', 'archery', 'stable', 'workshop', 'market', 'warehouse']) assert.equal(state.buildings[id], 0);
  assert.deepEqual(SITES.filter(site => canAttack(state, site.id)).map(site => site.id), [first]);
  state.resources.food--;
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
  state.resources = { food: 0, wood: 0, stone: 0, iron: 0, gold: 0 };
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
  state.resources = Object.fromEntries(RESOURCE_KEYS.map(key => [key, capacity(state)]));
  ok(recruit(state, 'militia', armyCapacity(state) - armySize(state)));
  assert.equal(armySize(state), armyCapacity(state));
  rejected(state, () => recruit(state, 'militia', 1));
  assertState(state);
});

test('economy applies net upkeep and conscription; every resource is capped and logs are bounded', () => {
  const state = newGame();
  const before = clone(state.resources);
  const daily = income(state);
  ok(endDay(state));
  for (const key of RESOURCE_KEYS) assert.equal(state.resources[key], before[key] + daily[key]);
  const peaceful = income(state);
  ok(recruit(state, 'militia', 10));
  assert.ok(income(state).food < peaceful.food - 9);
  assert.ok(income(state).wood <= peaceful.wood);
  days(state, 1000);
  for (const key of RESOURCE_KEYS) assert.equal(state.resources[key], capacity(state));
  for (let i = 0; i < 110; i++) {
    ok(recruit(state, 'militia', 1));
    state.army.militia--; // fixture isolates log trimming from population
    ok(endDay(state));
  }
  assert.equal(state.logs.length, 80);
  assertState(state);
});

test('starvation loses troops, never resources below zero, and recovers from zero resources/army', () => {
  const state = newGame();
  state.resources.food = 0;
  state.army.militia = armyCapacity(state);
  const original = armySize(state);
  assert.ok(income(state).food < 0);
  ok(endDay(state));
  assert.ok(armySize(state) < original);
  assert.equal(state.resources.food, 0);
  assert.match(state.logs.at(-1), /离队/);
  for (let i = 0; i < 100; i++) { ok(endDay(state)); assertState(state); }
  assert.ok(income(state).food >= 0);
  const recovery = newGame();
  recovery.resources = Object.fromEntries(RESOURCE_KEYS.map(key => [key, 0]));
  recovery.army.militia = 0;
  rejected(recovery, () => attack(recovery, first, 'steady'));
  days(recovery, 30);
  train(recovery, 'militia', 12);
  winFirst(recovery);
  assertState(recovery);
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
  capped.resources = Object.fromEntries(RESOURCE_KEYS.map(key => [key, capacity(capped)]));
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
  natural.resources.gold = 0;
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
    s => { s.version = 2; }, s => { s.version = '1'; }, s => { delete s.day; },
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

test('empty balanced granaries cannot permanently trap an army even at maximum farm level', () => {
  const state = newGame();
  state.buildings.hall = 6;
  state.buildings.farm = 6;
  state.resources.food = 0;
  state.army.militia = 0;
  let balanced = false;
  for (let count = 1; count <= armyCapacity(state); count++) {
    state.army.militia = count;
    if (income(state).food === 0) { balanced = true; break; }
  }
  assert.ok(balanced, 'fixture must have exactly zero net food');
  const before = armySize(state);
  ok(endDay(state));
  assert.equal(armySize(state), before - 1);
  ok(endDay(state));
  assert.ok(state.resources.food > 0);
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
    const type = random(6);
    const id = type === 0 ? BUILDINGS[random(BUILDINGS.length)].id
      : type === 1 ? UNITS[random(UNITS.length)].id : SITES[random(SITES.length)].id;
    const count = random(7) - 1;
    const tactic = ['steady', 'assault', 'ambush'][random(3)];
    const run = target => type === 0 ? build(target, id)
      : type === 1 ? recruit(target, id, count)
      : type === 2 ? attack(target, id, tactic)
      : type === 3 ? pacify(target, id) : endDay(target);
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
  state.battles = Number.MAX_SAFE_INTEGER;
  rejected(state, () => attack(state, 'r1-village', 'steady'));
  assertState(state);
});

test('full 42-conquest campaign succeeds using only documented normal actions and resumes after victory', t => {
  const state = campaign();
  t.diagnostic(`Unified all 42 sites on day ${state.day - 30}; ${state.battles} battles; ${armySize(state)} survivors; ${state.logs.length} retained logs.`);
  assert.equal(SITES.filter(site => canAttack(state, site.id)).length, 0);
  const forged = clone(state); forged.won = false;
  assert.throws(() => decodeSave(JSON.stringify(forged)));
  const missing = clone(state); delete missing.owned['r6-capital'];
  assert.throws(() => decodeSave(JSON.stringify(missing)));
  const continued = decodeSave(encodeSave(state));
  ok(endDay(continued));
  assert.equal(continued.day, state.day + 1);
  assert.equal(continued.won, true);
  for (const building of BUILDINGS) upgrade(continued, building.id, building.maxLevel);
  for (const building of BUILDINGS) {
    assert.equal(continued.buildings[building.id], building.maxLevel);
    rejected(continued, () => build(continued, building.id));
    assert.deepEqual(buildingCost(continued, building.id), {});
  }
  assertState(continued);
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
