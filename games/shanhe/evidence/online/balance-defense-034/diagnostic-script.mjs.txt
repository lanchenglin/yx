// Offline diagnostic, not a balance test or a competitive-strength ranking.
// Node 22: node --experimental-strip-types test/balance-snapshot.mjs > snapshot.json
// Optional --objective-probes: 12 asymmetric objective matches, not a ranking.
// Optional --counterbalanced-objectives: both plan assignments and sides, 24 matches.
// Optional --defense-probes: two defenses, both attack/defense roles and sides, 24 matches.
// No files are written; stdout is one deterministic JSON document.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { RESOURCE_KEYS, UNITS } from "../assets/Rules.ts";
import {
  EXPEDITION_RULES,
  assessLoadout,
  emptyLoadout,
  sealArchive,
  validateLoadout,
} from "../assets/Archives.ts";
import {
  BATTLE_NODES,
  BATTLE_RULES,
  advanceBattle,
  createBattle,
  getBattleView,
  submitOrder,
} from "../assets/Battle.ts";
import { completeCampaign } from "./campaign-helper.mjs";

const args = process.argv.slice(2);
assert.ok(
  args.length === 0 || (args.length === 1 && ["--objective-probes", "--counterbalanced-objectives", "--defense-probes"].includes(args[0])),
  "Usage: balance-snapshot.mjs [--objective-probes | --counterbalanced-objectives | --defense-probes]",
);
const DEFENSE_PROBES = args[0] === "--defense-probes";
const OBJECTIVE_PROBES = args.length === 1 && !DEFENSE_PROBES;
const COUNTERBALANCED = args[0] === "--counterbalanced-objectives";
const SEED = 4242;
const MATCH_LIMIT = OBJECTIVE_PROBES && !COUNTERBALANCED ? 12 : 24;
const TICK_LIMIT = 1800;
const TARGET_VALUE = 2800;
const MIN_FOOD = 200;
const SIDES = ["a", "b"];
const ROUTES = ["balanced", "cavalry", "siege"];
const RECIPES = {
  balanced: { main: "archer", escorts: { militia: 40, siege: 4 } },
  cavalry: { main: "cavalry", escorts: { militia: 4, archer: 12 } },
  siege: { main: "siege", escorts: { militia: 4, archer: 16 } },
};
const SCENARIOS = [
  {
    id: "center-hold",
    main: ["food-self", "pass-self", "camp-self", "center"],
    purpose: "Contest the central city and hold for score.",
  },
  {
    id: "ford-pressure",
    main: [
      "iron-self",
      "ford-self",
      "ford-enemy",
      "iron-enemy",
      "home-enemy",
    ],
    purpose: "Use the southern crossing to pressure the enemy home; no food capture on approach.",
  },
  {
    id: "tower-pressure",
    main: [
      "food-self",
      "pass-self",
      "tower-self",
      "tower-enemy",
      "pass-enemy",
      "food-enemy",
      "home-enemy",
    ],
    purpose: "Secure food and northern vision, then pressure the enemy supply path and home.",
  },
  {
    id: "split-center-ford",
    main: ["food-self", "pass-self", "camp-self", "center"],
    wing: [
      "iron-self",
      "ford-self",
      "ford-enemy",
      "iron-enemy",
      "home-enemy",
    ],
    purpose: "Send one quarter of the most numerous unit south; the remaining force contests center.",
  },
];

const OBJECTIVE_SCENARIOS = [
  {
    id: "north-versus-south-home",
    plans: [SCENARIOS[2], SCENARIOS[1]],
    purpose: "The earlier-listed route pressures home via the north; the other pressures home via the south.",
  },
  {
    id: "center-versus-south-home",
    plans: [SCENARIOS[0], SCENARIOS[1]],
    purpose: "The earlier-listed route holds center for score; the other pressures home via the south.",
  },
];
const DEFENSE_SCENARIOS = [
  {
    id: "home-guard-versus-ford",
    plans: [{ id: "home-guard", main: [], defense: "hold" }, SCENARIOS[1]],
    purpose: "One force stays at its own home; the attacker follows ford-pressure. Both role assignments and physical sides are tested.",
  },
  {
    id: "visible-recall-versus-ford",
    plans: [{ id: "visible-recall", main: SCENARIOS[0].main, defense: "recall" }, SCENARIOS[1]],
    purpose: "The defender initially follows center-hold, permanently recalling home only after observing an enemy on its home/iron/ford or a visible march involving one of them.",
  },
];
const scenarios = DEFENSE_PROBES ? DEFENSE_SCENARIOS : OBJECTIVE_PROBES
  ? OBJECTIVE_SCENARIOS.map((scenario) => COUNTERBALANCED ? {
    ...scenario,
    purpose: `${scenario.plans[0].id} versus ${scenario.plans[1].id}; each route takes both plans, each allocation mirrored across physical sides.`,
  } : scenario)
  : SCENARIOS;

const other = (side) => (side === "a" ? "b" : "a");
const hash = (text) => createHash("sha256").update(text).digest("hex");
const count = (army) => UNITS.reduce((sum, unit) => sum + army[unit.id], 0);
const emptyArmy = () => Object.fromEntries(UNITS.map(({ id }) => [id, 0]));
const ownSquads = (view) => view.squads.filter(({ side }) => side === view.side);
const ownArmy = (view) => {
  const army = emptyArmy();
  for (const squad of ownSquads(view)) {
    for (const { id } of UNITS) army[id] += squad.units[id];
  }
  return army;
};
const difference = (before, after) =>
  Object.fromEntries(UNITS.map(({ id }) => [id, before[id] - after[id]]));
function assertFrozen(value) {
  if (value && typeof value === "object") {
    assert.ok(Object.isFrozen(value));
    for (const child of Object.values(value)) assertFrozen(child);
  }
}

// Observe actual M1 battle reports rather than inventing historical losses from
// the sealed archive's final army. The callback runs BEFORE each attack.
const campaigns = Object.fromEntries(
  ROUTES.map((route) => {
    let attacks = 0;
    let battleLosses = 0;
    const state = completeCampaign({
      route,
      seed: SEED,
      observe(before) {
        attacks++;
        if (before.lastBattle) battleLosses += before.lastBattle.losses;
      },
    });
    battleLosses += state.lastBattle.losses;
    assert.equal(attacks, 42);
    const archive = sealArchive(state, `balance-snapshot-${route}`);
    assertFrozen(archive);
    return [route, { archive, serialized: JSON.stringify(archive), battleLosses }];
  }),
);
function assertArchivesUnchanged() {
  for (const { archive, serialized } of Object.values(campaigns)) {
    assert.equal(JSON.stringify(archive), serialized);
    assertFrozen(archive);
  }
}

// Exact equal VALUE, not equal troop count. Keep owned escorts fixed, maximize
// the route's main unit subject to 200 food and both existing limits, then put
// the small integer-value remainder into usable food (never inert budget filler).
// 2800 deliberately leaves transport room for the siege route's owned escorts.
function makeLoadout(route) {
  const { archive } = campaigns[route];
  const recipe = RECIPES[route];
  for (const [id, amount] of Object.entries(recipe.escorts)) {
    assert.ok(archive.army[id] >= amount, `${route}: unsupported escort ${id}`);
  }
  for (
    let main = Math.min(archive.army[recipe.main], BATTLE_RULES.armyCapacity);
    main >= 1;
    main--
  ) {
    const draft = structuredClone(emptyLoadout(archive));
    Object.assign(draft.army, recipe.escorts, { [recipe.main]: main });
    draft.resources.food = MIN_FOOD;
    const base = assessLoadout(archive, draft);
    if (!base.ready || base.value > TARGET_VALUE) continue;
    draft.resources.food += TARGET_VALUE - base.value;
    if (draft.resources.food > archive.resources.food) continue;
    const assessment = assessLoadout(archive, draft);
    if (!assessment.ready) continue;
    assert.equal(assessment.value, TARGET_VALUE);
    const loadout = validateLoadout(archive, draft);
    const resourceWeight = RESOURCE_KEYS.reduce(
      (sum, key) => sum + loadout.resources[key] * EXPEDITION_RULES.resourceWeights[key],
      0,
    );
    const resourceValue = RESOURCE_KEYS.reduce(
      (sum, key) => sum + loadout.resources[key] * EXPEDITION_RULES.resourceValues[key],
      0,
    );
    return {
      route,
      loadout,
      assessment,
      troops: count(loadout.army),
      spent: {
        militaryWeight: assessment.weight - resourceWeight,
        resourceWeight,
        militaryValue: assessment.value - resourceValue,
        resourceValue,
      },
      unspent: {
        weight: assessment.weightLimit - assessment.weight,
        value: assessment.valueLimit - assessment.value,
      },
    };
  }
  assert.fail(`${route}: no owned equal-value loadout; do not fabricate inventory`);
}
const loadouts = Object.fromEntries(ROUTES.map((route) => [route, makeLoadout(route)]));

function resolvePath(path, side) {
  return path.map((id) =>
    id.replace(/-self$/, `-${side}`).replace(/-enemy$/, `-${other(side)}`),
  );
}
// The controller's ONLY changing input is its own detached public BattleView.
// It has no BattleState reference, opponent archive, or hidden-army oracle.
function makeController(scenario, side) {
  let initialized = false;
  const paths = new Map([[`${side}1`, resolvePath(scenario.main, side)]]);
  const progress = new Map();
  for (const path of [scenario.main, scenario.wing].filter(Boolean)) {
    let previous = `home-${side}`;
    for (const next of resolvePath(path, side)) {
      assert.ok(BATTLE_NODES.find(({ id }) => id === previous).neighbors.includes(next));
      previous = next;
    }
  }
  return (view) => {
    assert.equal(view.side, side);
    if (!initialized) {
      initialized = true;
      if (scenario.wing) {
        const squad = ownSquads(view)[0];
        const unit = UNITS.reduce((best, next) =>
          squad.units[next.id] > squad.units[best.id] ? next : best,
        );
        const detached = Math.floor(squad.units[unit.id] / 4);
        assert.ok(detached > 0 && detached < count(squad.units));
        paths.set(`${side}2`, resolvePath(scenario.wing, side));
        return [{ type: "split", squadId: squad.id, unit: unit.id, count: detached }];
      }
    }
    const orders = [];
    for (const squad of ownSquads(view)) {
      if (squad.moving) continue;
      const path = paths.get(squad.id);
      assert.ok(path, `missing public squad itinerary: ${squad.id}`);
      let index = progress.get(squad.id) || 0;
      if (squad.nodeId === path[index]) index++;
      progress.set(squad.id, index);
      const engaged = view.squads.some(
        (enemy) => enemy.side !== side && !enemy.moving && enemy.nodeId === squad.nodeId,
      );
      // Fight visible co-located opponents; do not flee through a contested node.
      if (!engaged && index < path.length) {
        orders.push({ type: "move", squadId: squad.id, to: path[index] });
      }
    }
    return orders;
  };
}
// Static public-map hop distances only; no owner, stock, army or supply oracle.
// Ties use self/enemy-relative node IDs so physical mirroring preserves the choice.
function homePaths(side) {
  const home = `home-${side}`;
  const distances = new Map([[home, 0]]);
  const queue = [home];
  for (const id of queue) {
    for (const neighbor of BATTLE_NODES.find((node) => node.id === id).neighbors) {
      if (!distances.has(neighbor)) {
        distances.set(neighbor, distances.get(id) + 1);
        queue.push(neighbor);
      }
    }
  }
  const relative = (id) => id.replace(new RegExp(`-${side}$`), "-self")
    .replace(new RegExp(`-${other(side)}$`), "-enemy");
  return {
    distances,
    next(id) {
      return [...BATTLE_NODES.find((node) => node.id === id).neighbors]
        .filter((neighbor) => distances.get(neighbor) === distances.get(id) - 1)
        .sort((a, b) => relative(a) < relative(b) ? -1 : relative(a) > relative(b) ? 1 : 0)[0];
    },
  };
}
function makeDefenseController(plan, side, evidence) {
  const initialController = makeController(plan, side);
  const home = `home-${side}`;
  const watched = [home, `iron-${side}`, `ford-${side}`];
  const paths = homePaths(side);
  return (view) => {
    assert.equal(view.side, side);
    if (plan.defense === "hold") return [];
    if (!evidence.trigger) {
      const enemies = view.squads.filter((squad) => squad.side !== side).flatMap((squad) => {
        const locations = squad.moving
          ? [squad.moving.from, squad.moving.to] : [squad.nodeId];
        const involved = locations.filter((id) => watched.includes(id));
        if (!involved.length) return [];
        assert.ok(locations.every((id) => view.nodes.find((node) => node.id === id).visible));
        return [{ squadId: squad.id, nodeId: squad.nodeId, moving: squad.moving,
          watchedNodes: involved, visibleLocations: locations }];
      });
      if (enemies.length) evidence.trigger = { tick: view.tick, enemies };
    }
    if (!evidence.trigger) return initialController(view);
    // Permanent recall. Do not chase, estimate hidden routes, optimize ETA, or
    // wait for combat to finish. A moving force may ONLY reverse to moving.from.
    return ownSquads(view).flatMap((squad) => {
      if (squad.moving) {
        if (paths.distances.get(squad.moving.from) < paths.distances.get(squad.moving.to)) {
          return [{ type: "move", squadId: squad.id, to: squad.moving.from }];
        }
        return [];
      }
      if (squad.nodeId === home) return [];
      const to = paths.next(squad.nodeId);
      assert.ok(to, "a public shortest-hop home path must exist");
      return [{ type: "move", squadId: squad.id, to }];
    });
  };
}
function battleInput(route) {
  const { archive } = campaigns[route];
  const { loadout, assessment } = loadouts[route];
  assert.equal(assessment.ready, true);
  return {
    army: loadout.army,
    resources: loadout.resources,
    buildings: archive.buildings,
    policies: archive.policies,
  };
}
function play(scenario, a, b, plans = { a: scenario, b: scenario }, allocation) {
  const routes = { a, b };
  const state = createBattle(battleInput(a), battleInput(b));
  const defenseEvidence = Object.fromEntries(SIDES.filter((side) => plans[side].defense).map((side) => [side, {
    stationedAtHomeSinceTick: 0,
    firstHomeDepartureOrderTick: null,
    returnHomeArrivalTick: null,
    trigger: null,
  }]));
  const controllers = Object.fromEntries(SIDES.map((side) => [side, plans[side].defense
    ? makeDefenseController(plans[side], side, defenseEvidence[side])
    : makeController(plans[side], side)]));
  const observations = Object.fromEntries(SIDES.map((side) => [side, {
    orders: [],
    arrivals: DEFENSE_PROBES ? { [`home-${side}`]: 0 } : {},
    unsuppliedSquadTicks: 0,
    firstLoss: null,
  }]));
  let views = Object.fromEntries(SIDES.map((side) => [side, getBattleView(state, side)]));
  const initialHomeHp = Object.fromEntries(SIDES.map((side) => [
    side, views[side].nodes.find(({ id }) => id === `home-${side}`).homeHp,
  ]));
  assert.equal(views.a.timeLimit, TICK_LIMIT);
  while (views.a.status === "playing" && views.a.tick < TICK_LIMIT) {
    // Snapshot BOTH decisions before submitting either side's commands. Alternate
    // submission order by tick; no controller observes its opponent's new orders.
    const proposals = Object.fromEntries(SIDES.map((side) => [side, controllers[side](views[side])]));
    for (const side of views.a.tick % 2 === 0 ? SIDES : [...SIDES].reverse()) {
      for (const command of proposals[side]) {
        const result = submitOrder(state, side, command);
        assert.equal(result.ok, true, `${scenario.id}/${routes[side]}: ${result.message}`);
        observations[side].orders.push({ tick: views[side].tick, ...command });
        const evidence = defenseEvidence[side];
        if (evidence && evidence.firstHomeDepartureOrderTick === null && command.type === "move") {
          const squad = ownSquads(views[side]).find(({ id }) => id === command.squadId);
          if (!squad.moving && squad.nodeId === `home-${side}` && command.to !== squad.nodeId) {
            evidence.firstHomeDepartureOrderTick = views[side].tick;
          }
        }
      }
    }
    const afterOrders = DEFENSE_PROBES
      ? Object.fromEntries(SIDES.map((side) => [side, getBattleView(state, side)])) : views;
    advanceBattle(state, 1);
    const next = Object.fromEntries(SIDES.map((side) => [side, getBattleView(state, side)]));
    for (const side of SIDES) {
      const observation = observations[side];
      for (const squad of ownSquads(next[side])) {
        if (!squad.supplied) observation.unsuppliedSquadTicks++;
        if (!squad.moving && observation.arrivals[squad.nodeId] === undefined) {
          observation.arrivals[squad.nodeId] = next[side].tick;
        }
      }
      const evidence = defenseEvidence[side];
      if (evidence && evidence.firstHomeDepartureOrderTick !== null && evidence.returnHomeArrivalTick === null) {
        const returned = ownSquads(next[side]).some((squad) => {
          const previous = ownSquads(afterOrders[side]).find(({ id }) => id === squad.id);
          return !squad.moving && squad.nodeId === `home-${side}`
            && previous?.moving?.to === `home-${side}`;
        });
        if (returned) evidence.returnHomeArrivalTick = next[side].tick;
      }
      const losses = difference(ownArmy(views[side]), ownArmy(next[side]));
      assert.ok(Object.values(losses).every((amount) => amount >= 0));
      if (!observation.firstLoss && count(losses) > 0) {
        observation.firstLoss = {
          tick: next[side].tick,
          losses,
          positionsBeforeTick: ownSquads(views[side]).map(({ id, nodeId, moving, supplied }) => ({
            id, nodeId, moving, supplied,
          })),
          publicEvents: next[side].events.slice(-4),
        };
      }
    }
    views = next;
  }
  assert.equal(views.a.status, "ended", "rules must terminate without a forced diagnostic winner");
  assert.ok(views.a.tick <= TICK_LIMIT);
  assertArchivesUnchanged();
  return {
    id: `${scenario.id}${allocation ? `__${allocation}` : ""}__${a}-a__${b}-b`,
    scenario: scenario.id,
    ...(allocation ? { allocation } : {}),
    winner: views.a.winner,
    winnerRoute: views.a.winner === "draw" ? "draw" : routes[views.a.winner],
    reason: views.a.reason,
    ticks: views.a.tick,
    scores: views.a.scores,
    sides: Object.fromEntries(SIDES.map((side) => {
      const view = views[side];
      const selected = loadouts[routes[side]];
      const remaining = ownArmy(view);
      const casualties = difference(selected.loadout.army, remaining);
      assert.ok(Object.values(casualties).every((amount) => amount >= 0));
      return [side, {
        route: routes[side],
        loadoutId: selected.loadout.archiveId,
        initialTroops: selected.troops,
        weight: selected.assessment.weight,
        value: selected.assessment.value,
        remainingArmy: remaining,
        casualties,
        totalCasualties: count(casualties),
        remainingResources: view.resources,
        homeHp: view.nodes.find(({ id }) => id === `home-${side}`).homeHp,
        ...observations[side],
        ...(DEFENSE_PROBES ? {
          role: plans[side].defense ? "defender" : "attacker",
          plan: plans[side].id,
          ownHomeDamage: initialHomeHp[side] - view.nodes.find(({ id }) => id === `home-${side}`).homeHp,
          enemyHomeDamage: initialHomeHp[other(side)] - views[other(side)].nodes.find(
            ({ id }) => id === `home-${other(side)}`,
          ).homeHp,
          ...(defenseEvidence[side] ? { defense: defenseEvidence[side] } : {
            enemyHomeArrivalTick: observations[side].arrivals[`home-${other(side)}`] ?? null,
          }),
        } : {}),
        ...(OBJECTIVE_PROBES ? {
          objective: {
            plan: plans[side].id,
            target: resolvePath(plans[side].main, side).at(-1),
            reachedAtTick: observations[side].arrivals[
              resolvePath(plans[side].main, side).at(-1)
            ] ?? null,
            // Post-match diagnostic from each home's owner's public view, never
            // passed to a controller or used to decide a command.
            enemyHomeDamage: initialHomeHp[other(side)] - views[other(side)].nodes.find(
              ({ id }) => id === `home-${other(side)}`,
            ).homeHp,
          },
        } : {}),
      }];
    })),
    archivesUnchanged: true,
  };
}

const matches = [];
const mirrors = [];
function comparable(match) {
  return {
    winnerRoute: match.winnerRoute,
    reason: match.reason,
    ticks: match.ticks,
    routes: Object.fromEntries([...ROUTES].filter((route) =>
      SIDES.some((side) => match.sides[side].route === route),
    ).map((route) => {
      const side = SIDES.find((side) => match.sides[side].route === route);
      const result = match.sides[side];
      return [route, {
        remainingArmy: result.remainingArmy,
        casualties: result.casualties,
        resources: result.remainingResources,
        score: match.scores[side],
        homeHp: result.homeHp,
        unsuppliedSquadTicks: result.unsuppliedSquadTicks,
        ...(DEFENSE_PROBES ? {
          role: result.role,
          plan: result.plan,
          homeArrivalTick: result.defense ? result.defense.returnHomeArrivalTick : result.enemyHomeArrivalTick,
          triggerTick: result.defense?.trigger?.tick ?? null,
          enemyHomeDamage: result.enemyHomeDamage,
        } : {}),
        ...(OBJECTIVE_PROBES ? {
          objectivePlan: result.objective.plan,
          objectiveReachedAtTick: result.objective.reachedAtTick,
          enemyHomeDamage: result.objective.enemyHomeDamage,
        } : {}),
      }];
    })),
  };
}
for (const scenario of scenarios) {
  for (let left = 0; left < ROUTES.length; left++) {
    for (let right = left + 1; right < ROUTES.length; right++) {
      const originalPlans = scenario.plans || [scenario, scenario];
      const allocations = COUNTERBALANCED || DEFENSE_PROBES
        ? [
          { id: DEFENSE_PROBES ? `${ROUTES[left]}-defends-${ROUTES[right]}-attacks` : "original-roles", plans: originalPlans },
          { id: DEFENSE_PROBES ? `${ROUTES[left]}-attacks-${ROUTES[right]}-defends` : "swapped-roles", plans: [...originalPlans].reverse() },
        ]
        : [{ id: undefined, plans: originalPlans }];
      for (const allocation of allocations) {
        assert.ok(matches.length + 2 <= MATCH_LIMIT);
        const [leftPlan, rightPlan] = allocation.plans;
        const forward = play(scenario, ROUTES[left], ROUTES[right], {
          a: leftPlan, b: rightPlan,
        }, allocation.id);
        // Mirror physical sides, NOT route-to-plan assignment within this pair.
        const reverse = play(scenario, ROUTES[right], ROUTES[left], {
          a: rightPlan, b: leftPlan,
        }, allocation.id);
        if (OBJECTIVE_PROBES) {
          assert.equal(forward.sides.a.objective.plan, reverse.sides.b.objective.plan);
          assert.equal(forward.sides.b.objective.plan, reverse.sides.a.objective.plan);
        }
        if (DEFENSE_PROBES) {
          assert.equal(forward.sides.a.plan, reverse.sides.b.plan);
          assert.equal(forward.sides.b.plan, reverse.sides.a.plan);
        }
        matches.push(forward, reverse);
        const equivalent = JSON.stringify(comparable(forward)) === JSON.stringify(comparable(reverse));
        mirrors.push({
          scenario: scenario.id,
          ...(allocation.id ? { allocation: allocation.id } : {}),
          routes: [ROUTES[left], ROUTES[right]],
          matches: [forward.id, reverse.id],
          equivalentOutcomeAndRouteTotals: equivalent,
          ...(equivalent ? {} : { forward: comparable(forward), reverse: comparable(reverse) }),
        });
      }
    }
  }
}
assert.equal(matches.length, MATCH_LIMIT);
assert.equal(new Set(matches.map(({ id }) => id)).size, matches.length);
if (COUNTERBALANCED || DEFENSE_PROBES) {
  // Every composition plays each plan against each opponent on EACH physical side.
  for (const scenario of scenarios) {
    for (const route of ROUTES) {
      for (const opponent of ROUTES.filter((candidate) => candidate !== route)) {
        for (const plan of scenario.plans) {
          for (const side of SIDES) {
            assert.equal(matches.filter((match) => match.scenario === scenario.id
              && match.sides[side].route === route
              && match.sides[other(side)].route === opponent
              && (DEFENSE_PROBES ? match.sides[side].plan : match.sides[side].objective.plan) === plan.id).length, 1);
          }
        }
      }
    }
  }
}
assertArchivesUnchanged();
const sources = ["../assets/Rules.ts", "../assets/Archives.ts", "../assets/Battle.ts", "./campaign-helper.mjs", "./balance-snapshot.mjs"];
const report = {
  schemaVersion: 1,
  diagnostic: DEFENSE_PROBES ? "shanhe-pure-rule-defense-probes"
    : COUNTERBALANCED ? "shanhe-pure-rule-counterbalanced-objectives"
    : OBJECTIVE_PROBES ? "shanhe-pure-rule-objective-probes" : "shanhe-pure-rule-balance-snapshot",
  ...(OBJECTIVE_PROBES ? {
    mode: COUNTERBALANCED ? "counterbalanced-objectives" : "objective-probes",
    interpretation: COUNTERBALANCED
      ? "24 objective probes with both plan allocations and physical side mirrors; not a balance ranking."
      : "12 asymmetric objective probes, not a balance ranking.",
  } : {}),
  ...(DEFENSE_PROBES ? {
    mode: "defense-probes",
    interpretation: "24 public-view defense probes, both attack/defense assignments and physical side mirrors; not a balance ranking.",
  } : {}),
  seed: SEED,
  sourceSha256: Object.fromEntries(sources.map((path) => [path, hash(readFileSync(new URL(path, import.meta.url)))])),
  rules: { expedition: EXPEDITION_RULES, battle: BATTLE_RULES },
  methodology: {
    campaigns: "Unmodified completeCampaign for balanced/cavalry/siege; normal M1 actions, immediate seal, no post-completion training or forged inventory.",
    loadouts: { targetValue: TARGET_VALUE, minimumFood: MIN_FOOD, recipes: RECIPES, selection: "Maximize main-unit count with fixed owned escorts; fill the small value remainder with food; validate using assessLoadout and validateLoadout." },
    policy: "Public getBattleView only; fixed adjacent itineraries, wait during travel and visible co-located combat, hold final destination. Split scenario detaches one quarter of the largest unit stack. No recruit, retreat, merge or surrender.",
    tickCap: TICK_LIMIT,
    matchCap: MATCH_LIMIT,
    casualties: "Initial minus final per-unit own-view totals: includes combat AND supply attrition; no recruitment. M1 losses separately accumulated from actual observed battle reports.",
    mirrorComparison: "Winner route, reason, ticks, per-route survivors/casualties/resources/score/home HP/unsupplied squad-ticks; not a full trace-equivalence proof.",
    ...(OBJECTIVE_PROBES ? {
      policy: "Same public-view controller and unchanged loadouts; asymmetric adjacent itineraries, wait during travel and visible co-located combat, hold final destination. No split, recruit, retreat, merge or surrender.",
      assignment: COUNTERBALANCED
        ? "Each pair plays both original-roles (earlier-listed route north-home/center-hold) and swapped-roles (earlier-listed route south-home). Each allocation has a physical side mirror retaining route-to-plan assignment. Coverage asserted for every scenario, opponent, route, plan and side; match IDs include allocation."
        : "Pairs follow balanced/cavalry/siege list order: earlier route gets north-home or center-hold, later route gets south-home. Mirrors swap sides while retaining each route's plan; inverse plan assignments are NOT tested.",
      objectiveEvidence: "Arrival requires a surviving stationary own squad in a post-tick public view; a squad killed on arrival may not be recorded. Home damage is initial minus final HP from the home's owner's view, combined only for post-match diagnostics. Mirror comparison also includes plan, arrival tick and home damage.",
    } : {}),
    ...(DEFENSE_PROBES ? {
      policy: "Attacker: unchanged ford-pressure. Defender: hold home, or unchanged center-hold until first visible enemy stationary on own home/iron/ford or visible moving.from/to involving one of them; then permanently recall. No strength comparison, hidden-state inference, recruitment, split, merge or surrender.",
      recall: "Stationary squads take one edge of a shortest-hop public-map path home, even if engaged. Equal-hop choices use self/enemy-relative lexical node IDs. Marching squads reverse only to moving.from when that endpoint is fewer hops from home than moving.to; otherwise continue. This does not optimize remaining travel time, avoid road contact, or prioritize supply.",
      trigger: "Controller records the first eligible own getBattleView tick and visible enemy location/march evidence. No opponent view reaches a controller. Null trigger on hold-home means not applicable; null on recall means no qualifying observation before termination.",
      arrival: "Home presence at initial deployment is tick 0, not a tick-1 march arrival. Defender returnHomeArrivalTick requires a previously issued home departure and a completed home-bound march with a surviving stationary squad in the post-tick view. Null return means none observed, including stay-home. Other arrivals are first observed presence; same-tick deaths may be missed.",
      assignment: "2 strategies x 3 unordered composition pairs x both attack/defense assignments x physical side mirrors = 24; full route/opponent/plan/side coverage asserted. IDs identify attacker and defender. Mirror comparison additionally includes role, plan, trigger tick, home-arrival tick and damage.",
      homeDamage: "Initial minus final HP in each home's owner's public view, combined only after the match for reporting.",
    } : {}),
  },
  campaigns: ROUTES.map((route) => {
    const { archive, serialized, battleLosses } = campaigns[route];
    return {
      route,
      archiveId: archive.id,
      verification: archive.verification,
      rulesVersion: archive.rulesVersion,
      completedSites: archive.completedSites.length,
      battles: archive.finalState.battles,
      day: archive.day,
      observedBattleCasualties: battleLosses,
      army: archive.army,
      resources: archive.resources,
      buildings: archive.buildings,
      policies: archive.policies,
      sha256: hash(serialized),
    };
  }),
  loadouts: ROUTES.map((route) => loadouts[route]),
  scenarios,
  matches,
  mirrors,
  summary: {
    campaigns: ROUTES.length,
    matches: matches.length,
    mirroredPairs: mirrors.length,
    mirrorDifferences: mirrors.filter((pair) => !pair.equivalentOutcomeAndRouteTotals).length,
    totalTicks: matches.reduce((sum, match) => sum + match.ticks, 0),
    maxTicks: Math.max(...matches.map((match) => match.ticks)),
    outcomes: Object.fromEntries([...ROUTES, "draw"].map((route) => [route, matches.filter((match) => match.winnerRoute === route).length])),
    reasons: Object.fromEntries([...new Set(matches.map((match) => match.reason))].map((reason) => [reason, matches.filter((match) => match.reason === reason).length])),
    archivesDeepFrozenAndUnchanged: true,
    ...(DEFENSE_PROBES ? {
      defenseStrategies: scenarios.map((scenario) => {
        const selected = matches.filter((match) => match.scenario === scenario.id);
        const defenders = selected.map((match) => Object.values(match.sides).find((side) => side.role === "defender"));
        return {
          scenario: scenario.id,
          matches: selected.length,
          triggered: defenders.filter((side) => side.defense.trigger).length,
          returnedHome: defenders.filter((side) => side.defense.returnHomeArrivalTick !== null).length,
          defenderWins: selected.filter((match) => match.winner !== "draw" && match.sides[match.winner].role === "defender").length,
          attackerWins: selected.filter((match) => match.winner !== "draw" && match.sides[match.winner].role === "attacker").length,
          draws: selected.filter((match) => match.winner === "draw").length,
          defenderHomeDestroyed: defenders.filter((side) => side.homeHp === 0).length,
        };
      }),
    } : {}),
  },
  limitations: [
    DEFENSE_PROBES
      ? "Defense probes only: 24 scripted matches on one fixed map with original owned loadouts. Both roles and physical sides are covered, but this is not a competitive ranking or a proof of adequate defense, reaction time, playtime or retention."
      : COUNTERBALANCED
      ? "Objective probes only: 24 matches, three scripted campaigns, one fixed map/seed, unchanged owned compositions, two asymmetric scenarios with both plan allocations and side mirrors. Role coverage is counterbalanced, but composition, archive and controller effects remain confounded. Aggregate outcomes are NOT a balance ranking; no competitive, playtime or retention claims."
      : OBJECTIVE_PROBES
        ? "Objective probes only: 12 matches, three scripted campaigns, one fixed map/seed, unchanged owned compositions, two asymmetric plans and side mirrors. Role assignment is fixed by pair order, not counterbalanced; aggregate outcomes are NOT a balance ranking. No competitive, playtime or retention claims."
        : "Diagnostic only: three scripted campaigns, one fixed map/seed, one hand-chosen owned composition per route, four simple policies and mirrored sides. Not representative competitive balance or evidence for real-world playtime/retention.",
    "Equal initial assessed VALUE (2800), same official caps (800 weight/4000 value), NOT equal weight or equal troops. Each side leaves 1200 official value unspent; unused transport and exact troop/food spending are reported. This is not a full-budget sweep.",
    "Escorts, main-unit counts, integer food remainders, building levels and civil/military policies differ. Owned siege-route escorts are scarce; these archive/composition effects are confounded, not isolated unit or policy coefficients.",
    "Military policies and training levels are charged by assessLoadout. Civil-policy harvesting and subsequently captured finite resources can change in-match economy, so equal initial value does not mean equal lifetime resources.",
    "Routes name strategic movement plans, not forced terrain duels: simultaneous crossings can fight on roads without node terrain bonuses. Orders, arrivals and first-loss evidence are included; no battle positions, resources or terminal outcomes were edited.",
    DEFENSE_PROBES
      ? "Recall uses minimum edge count, not travel-time optimization or safe/supplied routes. A moving squad reverses only if its current from endpoint has fewer hops home than to; ties continue. Stationary recall does not wait for visible combat. Visibility may reveal a threat late or never; home defense, timely arrival and contact-free travel are not guaranteed. Stay-home does not capture food, recruit or pursue; any siege slows the entire squad."
      : OBJECTIVE_PROBES
      ? "Any siege unit slows its whole squad; the cavalry recipe omits siege while balanced includes four. Asymmetric paths can still produce contact, supply cuts or elimination before the intended objective; no contact-free traversal or home victory is guaranteed. No recruitment/retreat counterplay is tested."
      : "Any siege unit slows its whole squad; the cavalry recipe omits siege while balanced includes four. Split wings are one unit type and differ in strength/mobility. Neither composition nor controller is optimized, and no recruitment/retreat counterplay is tested.",
    "Starting supplies contain only food. Without gold/wood and with no gold/wood battlefield harvest, depleted forces cannot rebuild; elimination can end these aggressive plans before score or home objectives are reached. The scenario labels do not imply those victory paths were exercised.",
    "Archives are immutable local-unverified fixtures produced by normal actions, not server-authenticated identities or live-server evidence. No server, database, networking, UI or device validation is performed.",
  ],
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
