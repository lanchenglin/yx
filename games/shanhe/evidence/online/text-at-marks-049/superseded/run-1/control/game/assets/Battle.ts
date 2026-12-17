import { BUILDINGS, REGIONS, RESOURCE_KEYS, UNITS } from "./Rules.ts";
import type { Resources } from "./Rules.ts";
export type { Resources } from "./Rules.ts";

// Pure authoritative rules: integer server ticks, no clocks, engine or randomness.
// BattleState is private server state, NOT a wire snapshot. Only send BattleView.
export type Side = "a" | "b";
export type BattleInput = {
  army: Record<string, number>;
  resources: Resources;
  buildings: Record<string, number>;
  policies: Record<string, "civil" | "military">;
};
export type BattleCommand =
  | { type: "move"; squadId: string; to: string }
  | { type: "split"; squadId: string; unit: string; count: number }
  | { type: "merge"; squadId: string; targetId: string }
  | { type: "recruit"; unit: string; count: number; nodeId: string }
  | { type: "surrender" };
export type BattleNode = {
  id: string;
  name: string;
  x: number;
  y: number;
  kind: "home" | "food" | "iron" | "pass" | "ford" | "tower" | "camp" | "city";
  neighbors: string[];
};
export type BattleSquadView = {
  id: string;
  side: Side;
  nodeId: string;
  units: Record<string, number>;
  moving: null | { from: string; to: string; remaining: number };
  supplied: boolean;
};
export type BattleView = {
  version: 1;
  tick: number;
  status: "playing" | "ended";
  winner: Side | "draw" | null;
  reason: string;
  side: Side;
  resources: Resources;
  // Own expedition technology only; older snapshots may omit this capability list.
  unlockedUnits?: string[];
  scores: { a: number; b: number };
  squads: BattleSquadView[];
  nodes: Array<{
    id: string;
    visible: boolean;
    owner: Side | null;
    stock: number | null;
    homeHp: number | null;
  }>;
  events: string[];
  timeLimit: number;
};
type Squad = Omit<BattleSquadView, "moving"> & {
  moving: null | { from: string; to: string; remaining: number; total: number };
  hungry: number;
};
type NodeState = {
  owner: Side | null;
  stock: number | null;
  homeHp: number | null;
  capturedAt: number;
};
export type BattleState = {
  version: 1;
  tick: number;
  status: "playing" | "ended";
  winner: Side | "draw" | null;
  reason: string;
  timeLimit: number;
  players: Record<Side, Omit<BattleInput, "army">>;
  scores: Record<Side, number>;
  squads: Squad[];
  nodes: Record<string, NodeState>;
  events: Record<Side, string[]>;
};
export const BATTLE_RULES = Object.freeze({
  armyCapacity: 400,
  squadSlots: 3,
  resourceCap: 10000,
  timeLimit: 1800,
  scoreTarget: 100,
  combatInterval: 5,
  economyInterval: 10,
  maxAdvance: 60,
  eventLimit: 40,
});
const SIDES: Side[] = ["a", "b"];
const UNIT_BUILDING: Record<string, string> = {
  militia: "barracks",
  archer: "archery",
  cavalry: "stable",
  siege: "workshop",
};
const other = (side: Side): Side => (side === "a" ? "b" : "a");

function makeMap(): BattleNode[] {
  const nodes: BattleNode[] = [];
  const layout: Array<[string, string, number, number, BattleNode["kind"]]> = [
    ["home", "本营", 0.06, 0.5, "home"],
    ["food", "稻原", 0.19, 0.25, "food"],
    ["iron", "铁谷", 0.19, 0.75, "iron"],
    ["pass", "石门关", 0.34, 0.22, "pass"],
    ["ford", "芦苇渡", 0.34, 0.78, "ford"],
    ["tower", "望山台", 0.42, 0.06, "tower"],
    ["camp", "前营", 0.42, 0.5, "camp"],
  ];
  for (const side of SIDES)
    for (const [id, name, x, y, kind] of layout) {
      nodes.push({
        id: `${id}-${side}`,
        name: `${side === "a" ? "西" : "东"}${name}`,
        x: side === "a" ? x : 1 - x,
        y,
        kind,
        neighbors: [],
      });
    }
  nodes.push({
    id: "center",
    name: "山河中城",
    x: 0.5,
    y: 0.5,
    kind: "city",
    neighbors: [],
  });
  function connect(a: string, b: string): void {
    nodes.find((node) => node.id === a)!.neighbors.push(b);
    nodes.find((node) => node.id === b)!.neighbors.push(a);
  }
  for (const side of SIDES) {
    for (const [a, b] of [
      ["home", "food"],
      ["home", "iron"],
      ["food", "pass"],
      ["iron", "ford"],
      ["pass", "tower"],
      ["pass", "camp"],
      ["ford", "camp"],
    ])
      connect(`${a}-${side}`, `${b}-${side}`);
    connect(`camp-${side}`, "center");
    connect(`tower-${side}`, "center");
  }
  connect("tower-a", "tower-b");
  connect("ford-a", "ford-b");
  for (const node of nodes) {
    Object.freeze(node.neighbors);
    Object.freeze(node);
  }
  Object.freeze(nodes);
  return nodes;
}
export const BATTLE_NODES: BattleNode[] = makeMap();
const nodeDefinition = (id: string): BattleNode | undefined =>
  BATTLE_NODES.find((node) => node.id === id);
const troopCount = (units: Record<string, number>): number =>
  UNITS.reduce((sum, unit) => sum + units[unit.id], 0);
const emptyArmy = (): Record<string, number> =>
  Object.fromEntries(UNITS.map((unit) => [unit.id, 0]));
const atNode = (state: BattleState, id: string, side: Side): Squad[] =>
  state.squads.filter(
    (squad) => squad.side === side && !squad.moving && squad.nodeId === id,
  );

function invalid(message: string): never {
  throw new Error(message);
}
// How a squad is named wherever the game speaks of it — on the map's buttons, in the answer to
// an order and in the log ("A1") — never as the bare "a1" the rules keep.
export function squadLabel(id: string): string {
  return id.toUpperCase();
}
function plain(value: unknown): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null)
  )
    invalid("必须为普通对象。");
  const keys = Reflect.ownKeys(value);
  if (keys.length > 32) invalid("字段过多。");
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (
      typeof key !== "string" ||
      ["__proto__", "constructor", "prototype"].includes(key) ||
      !descriptor.enumerable ||
      !("value" in descriptor)
    )
      invalid("不支持的字段。");
  }
  return value as Record<string, unknown>;
}
function exact(source: Record<string, unknown>, keys: string[]): void {
  if (
    Object.keys(source).length !== keys.length ||
    keys.some((key) => !Object.prototype.hasOwnProperty.call(source, key))
  )
    invalid("字段不完整或含未知字段。");
}
function integer(value: unknown, min: number, max: number): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    invalid("数量超出整数范围。");
  return value === 0 ? 0 : value;
}
function checkedSide(side: unknown): asserts side is Side {
  if (side !== "a" && side !== "b") invalid("未知阵营。");
}
function checkedInput(value: BattleInput): BattleInput {
  const source = plain(value);
  exact(source, ["army", "resources", "buildings", "policies"]);
  const army = emptyArmy();
  for (const [key, count] of Object.entries(plain(source.army))) {
    if (!UNITS.some((unit) => unit.id === key)) invalid("未知兵种。");
    army[key] = integer(count, 0, BATTLE_RULES.armyCapacity);
  }
  const troops = troopCount(army);
  if (troops < 1 || troops > BATTLE_RULES.armyCapacity)
    invalid("出征军额须为1至400。");
  const resources = plain(source.resources);
  exact(resources, [...RESOURCE_KEYS]);
  const copiedResources = Object.fromEntries(
    RESOURCE_KEYS.map((key) => [
      key,
      integer(resources[key], 0, BATTLE_RULES.resourceCap),
    ]),
  ) as Resources;
  if (copiedResources.food < Math.ceil(troops / 2)) invalid("行军粮草不足。");
  const buildings: Record<string, number> = Object.fromEntries(
    BUILDINGS.map((building) => [building.id, 0]),
  );
  for (const [key, level] of Object.entries(plain(source.buildings))) {
    const building = BUILDINGS.find((entry) => entry.id === key);
    if (!building) invalid("未知建筑。");
    buildings[key] = integer(level, 0, building.maxLevel);
  }
  const policies: Record<string, "civil" | "military"> = {};
  for (const [key, policy] of Object.entries(plain(source.policies))) {
    if (
      !REGIONS.some((region) => String(region.id) === key) ||
      (policy !== "civil" && policy !== "military")
    )
      invalid("未知政策。");
    policies[key] = policy;
  }
  for (const unit of UNITS)
    if (
      army[unit.id] > 0 &&
      (buildings.hall < unit.hall || buildings[UNIT_BUILDING[unit.id]] < 1)
    )
      invalid("出征含未解锁兵种。");
  return { army, resources: copiedResources, buildings, policies };
}
/** Structural bounds only. The authority must authenticate/archive-check loadouts first. */
export function createBattle(a: BattleInput, b: BattleInput): BattleState {
  const inputs = { a: checkedInput(a), b: checkedInput(b) };
  const state: BattleState = {
    version: 1,
    tick: 0,
    status: "playing",
    winner: null,
    reason: "",
    timeLimit: BATTLE_RULES.timeLimit,
    players: { a: inputs.a, b: inputs.b },
    scores: { a: 0, b: 0 },
    squads: [],
    nodes: {},
    events: { a: [], b: [] },
  };
  for (const side of SIDES) {
    const { army, resources, buildings, policies } = inputs[side];
    state.players[side] = { resources, buildings, policies };
    state.squads.push({
      id: `${side}1`,
      side,
      nodeId: `home-${side}`,
      units: army,
      moving: null,
      supplied: true,
      hungry: 0,
    });
  }
  for (const node of BATTLE_NODES)
    state.nodes[node.id] = {
      owner: node.kind === "home" ? (node.id === "home-a" ? "a" : "b") : null,
      stock: node.kind === "food" ? 1200 : node.kind === "iron" ? 800 : null,
      homeHp: node.kind === "home" ? 100 : null,
      capturedAt: 0,
    };
  return state;
}

function visibleNodes(state: BattleState, side: Side): Set<string> {
  const visible = new Set<string>();
  function reveal(id: string, depth: number): void {
    let frontier = [id];
    visible.add(id);
    for (let step = 0; step < depth; step++) {
      const next: string[] = [];
      for (const current of frontier)
        for (const neighbor of nodeDefinition(current)!.neighbors) {
          // Do not prune by global visibility: a previous seed may have less reach.
          visible.add(neighbor);
          next.push(neighbor);
        }
      frontier = next;
    }
  }
  for (const node of BATTLE_NODES)
    if (state.nodes[node.id].owner === side)
      reveal(node.id, node.kind === "tower" ? 2 : 1);
  for (const squad of state.squads)
    if (squad.side === side) {
      if (!squad.moving) reveal(squad.nodeId, 1);
      else visible.add(squad.nodeId);
    }
  return visible;
}
function event(state: BattleState, text: string, sides: Side[]): void {
  for (const side of sides.filter((side, index) => sides.indexOf(side) === index)) {
    state.events[side].push(`${state.tick}秒 · ${text}`);
    if (state.events[side].length > BATTLE_RULES.eventLimit)
      state.events[side].splice(
        0,
        state.events[side].length - BATTLE_RULES.eventLimit,
      );
  }
}
// The sides that may read of something at these places: those taking part, and those who see every place.
function readersOf(
  state: BattleState,
  nodes: string[],
  participants: Side[],
): Side[] {
  return SIDES.filter(
    (side) =>
      participants.includes(side) ||
      nodes.every((id) => visibleNodes(state, side).has(id)),
  );
}
function localEvent(
  state: BattleState,
  text: string,
  nodes: string[],
  participants: Side[] = [],
): void {
  event(state, text, readersOf(state, nodes, participants));
}
/** A versioned, detached wire snapshot. Unknown is visible:false, never stale truth.
 * Marching enemies require BOTH endpoints visible; otherwise even route metadata
 * could disclose a hidden destination. Historical events retain their tick, not live intel.
 */
export function getBattleView(state: BattleState, side: Side): BattleView {
  checkedSide(side);
  const visible = visibleNodes(state, side);
  return {
    version: 1,
    tick: state.tick,
    status: state.status,
    winner: state.winner,
    reason: state.reason,
    side,
    resources: { ...state.players[side].resources },
    unlockedUnits: UNITS.filter(unit => state.players[side].buildings.hall >= unit.hall
      && state.players[side].buildings[UNIT_BUILDING[unit.id]] >= 1).map(unit => unit.id),
    scores: { ...state.scores },
    timeLimit: state.timeLimit,
    squads: state.squads
      .filter(
        (squad) =>
          squad.side === side ||
          (squad.moving
            ? visible.has(squad.moving.from) && visible.has(squad.moving.to)
            : visible.has(squad.nodeId)),
      )
      .map((squad) => ({
        id: squad.id,
        side: squad.side,
        nodeId: squad.nodeId,
        units: { ...squad.units },
        moving: squad.moving
          ? {
              from: squad.moving.from,
              to: squad.moving.to,
              remaining: squad.moving.remaining,
            }
          : null,
        supplied: squad.supplied,
      })),
    nodes: BATTLE_NODES.map((node) => ({
      id: node.id,
      visible: visible.has(node.id),
      owner: visible.has(node.id) ? state.nodes[node.id].owner : null,
      stock: visible.has(node.id) ? state.nodes[node.id].stock : null,
      homeHp: visible.has(node.id) ? state.nodes[node.id].homeHp : null,
    })),
    events: [...state.events[side]],
  };
}
/** Trusted authority only (disconnect/abort), never an accepted client command.
 * First terminal outcome wins; validating arguments never mutates the battle.
 */
export function endBattle(
  state: BattleState,
  winner: Side | "draw",
  reason: string,
): void {
  if (winner !== "a" && winner !== "b" && winner !== "draw")
    invalid("未知胜负。");
  if (typeof reason !== "string" || !reason.trim() || reason.length > 160)
    invalid("结束原因须为1至160字。");
  if (state.status === "ended") return;
  state.status = "ended";
  state.winner = winner;
  state.reason = reason;
  // Each side reads its own result; the reason is told by the page that shows it.
  for (const reader of SIDES)
    event(
      state,
      `战斗结束：${winner === "draw" ? "平局" : reader === winner ? "我方获胜" : "我方落败"}。`,
      [reader],
    );
}

function supplyNodes(state: BattleState, side: Side): Set<string> {
  const connected = new Set<string>();
  const home = `home-${side}`;
  if (
    state.nodes[home].owner !== side ||
    state.nodes[home].homeHp! <= 0 ||
    atNode(state, home, other(side)).length
  )
    return connected;
  const queue = [home];
  connected.add(home);
  for (let index = 0; index < queue.length; index++)
    for (const id of nodeDefinition(queue[index])!.neighbors) {
      if (
        !connected.has(id) &&
        state.nodes[id].owner === side &&
        !atNode(state, id, other(side)).length
      ) {
        connected.add(id);
        queue.push(id);
      }
    }
  return connected;
}
function refreshSupply(state: BattleState): void {
  for (const side of SIDES) {
    const connected = supplyNodes(state, side);
    for (const squad of state.squads)
      if (squad.side === side)
        squad.supplied =
          state.players[side].resources.food > 0 &&
          // nodeId stays at the last actually visited node until arrival.
          // Reversing swaps geometric road endpoints, not the supply anchor.
          connected.has(squad.nodeId);
  }
}
function freeSlot(state: BattleState, side: Side): string | undefined {
  return [1, 2, 3]
    .map((index) => `${side}${index}`)
    .find((id) => !state.squads.some((squad) => squad.id === id));
}
function travelTime(squad: Squad, from: string, to: string): number {
  const kinds = [nodeDefinition(from)!.kind, nodeDefinition(to)!.kind];
  if (squad.units.siege > 0) return 16;
  if (kinds.includes("pass") || kinds.includes("ford")) return 14;
  return squad.units.cavalry * 2 >= troopCount(squad.units) ? 8 : 12;
}
function parseCommand(value: unknown): BattleCommand {
  const source = plain(value);
  const fields: Record<string, string[]> = {
    move: ["type", "squadId", "to"],
    split: ["type", "squadId", "unit", "count"],
    merge: ["type", "squadId", "targetId"],
    recruit: ["type", "unit", "count", "nodeId"],
    surrender: ["type"],
  };
  if (
    typeof source.type !== "string" ||
    !Object.prototype.hasOwnProperty.call(fields, source.type)
  )
    invalid("未知指令。");
  exact(source, fields[source.type]);
  for (const key of fields[source.type]) {
    if (key === "count") integer(source[key], 1, BATTLE_RULES.armyCapacity);
    else if (
      typeof source[key] !== "string" ||
      (source[key] as string).length > 32
    )
      invalid("指令标识无效。");
  }
  return source as BattleCommand;
}
export function submitOrder(
  state: BattleState,
  side: Side,
  command: BattleCommand,
): { ok: boolean; message: string } {
  const fail = (message: string): { ok: boolean; message: string } => ({
    ok: false,
    message,
  });
  let order: BattleCommand;
  try {
    checkedSide(side);
    order = parseCommand(command);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "无效指令。");
  }
  if (state.status !== "playing") return fail("战斗已经结束。");
  if (order.type === "surrender") {
    endBattle(state, other(side), "surrender");
    return { ok: true, message: "已认输。" };
  }
  let message: string;
  if (order.type === "recruit") {
    const unit = UNITS.find((entry) => entry.id === order.unit);
    const node = nodeDefinition(order.nodeId);
    if (!unit || !node) return fail("未知兵种或地点。");
    const player = state.players[side];
    if (
      player.buildings.hall < unit.hall ||
      player.buildings[UNIT_BUILDING[unit.id]] < 1
    )
      return fail("兵种尚未解锁。");
    if (
      (node.kind !== "home" && node.kind !== "camp") ||
      state.nodes[node.id].owner !== side ||
      !supplyNodes(state, side).has(node.id) ||
      atNode(state, node.id, other(side)).length
    )
      return fail("须在己方有补给的本营或营地招募。");
    const slot = freeSlot(state, side);
    if (!slot) return fail("最多三支部队，请先合并。");
    if (
      state.squads
        .filter((squad) => squad.side === side)
        .reduce((sum, squad) => sum + troopCount(squad.units), 0) +
        order.count >
      BATTLE_RULES.armyCapacity
    )
      return fail("超过400军额。");
    if (
      RESOURCE_KEYS.some(
        (key) => player.resources[key] < (unit.cost[key] || 0) * order.count,
      )
    )
      return fail("招募物资不足。");
    for (const key of RESOURCE_KEYS)
      player.resources[key] -= (unit.cost[key] || 0) * order.count;
    const units = emptyArmy();
    units[unit.id] = order.count;
    state.squads.push({
      id: slot,
      side,
      nodeId: node.id,
      units,
      moving: null,
      supplied: player.resources.food > 0,
      hungry: 0,
    });
    message = `${node.name}招募${order.count}${unit.name}，编为${squadLabel(slot)}。`;
  } else {
    const squad = state.squads.find(
      (entry) => entry.id === order.squadId && entry.side === side,
    );
    if (!squad) return fail("无此己方部队。");
    if (order.type === "move") {
      const destination = nodeDefinition(order.to);
      if (!destination) return fail("未知地点。");
      if (squad.moving) {
        const march = squad.moving;
        if (order.to === march.to) return fail("已在前往该地点。");
        if (order.to !== march.from)
          return fail("途中只能继续或撤回当前道路端点。");
        const elapsed = march.total - march.remaining;
        if (elapsed === 0) {
          squad.nodeId = march.from;
          squad.moving = null;
        } else {
          squad.moving = {
            from: march.to,
            to: march.from,
            total: march.total,
            remaining: elapsed,
          };
        }
        message = `${squadLabel(squad.id)}撤回${destination.name}。`;
      } else {
        if (!nodeDefinition(squad.nodeId)!.neighbors.includes(destination.id))
          return fail("只能沿相邻道路行军。");
        const total = travelTime(squad, squad.nodeId, destination.id);
        squad.moving = {
          from: squad.nodeId,
          to: destination.id,
          remaining: total,
          total,
        };
        message = `${squadLabel(squad.id)}前往${destination.name}。`;
      }
    } else if (order.type === "split") {
      if (squad.moving) return fail("行军中不能拆分。");
      if (
        !UNITS.some((unit) => unit.id === order.unit) ||
        squad.units[order.unit] < order.count
      )
        return fail("拆分兵员不足或兵种无效。");
      if (order.count >= troopCount(squad.units))
        return fail("拆分须保留原部队兵员。");
      const slot = freeSlot(state, side);
      if (!slot) return fail("最多三支部队。");
      const units = emptyArmy();
      units[order.unit] = order.count;
      squad.units[order.unit] -= order.count;
      state.squads.push({
        id: slot,
        side,
        nodeId: squad.nodeId,
        units,
        moving: null,
        supplied: squad.supplied,
        hungry: squad.hungry,
      });
      message = `${squadLabel(squad.id)}拆分出${squadLabel(slot)}。`;
    } else {
      const target = state.squads.find(
        (entry) => entry.id === order.targetId && entry.side === side,
      );
      if (
        !target ||
        target.id === squad.id ||
        squad.moving ||
        target.moving ||
        squad.nodeId !== target.nodeId
      )
        return fail("只能合并同地点驻守的两支己方部队。");
      for (const unit of UNITS) target.units[unit.id] += squad.units[unit.id];
      // Neither splitting nor merging resets starvation's warning/grace timer.
      target.hungry = Math.max(target.hungry, squad.hungry);
      state.squads = state.squads.filter((entry) => entry.id !== squad.id);
      message = `${squadLabel(squad.id)}并入${squadLabel(target.id)}。`;
    }
  }
  refreshSupply(state);
  event(state, message, [side]);
  return { ok: true, message };
}

type Engagement = { ids: string[]; nodes: string[]; nodeId: string | null };
function edgePosition(squad: Squad, next = false): number {
  const march = squad.moving!;
  const progress =
    (march.total - march.remaining + (next ? 1 : 0)) / march.total;
  return march.from < march.to ? progress : 1 - progress;
}
/** Freeze crossing proposals BEFORE arrival, so opposite marches never swap nodes
 * invisibly. A reverse order moves away from contact and is a real timed retreat.
 */
function march(state: BattleState): Engagement[] {
  const moving = state.squads.filter((squad) => squad.moving);
  const blocked = new Set<string>();
  const edges = new Map<string, Engagement>();
  for (let i = 0; i < moving.length; i++)
    for (let j = i + 1; j < moving.length; j++) {
      const a = moving[i];
      const b = moving[j];
      if (a.side === b.side) continue;
      const aNodes = [a.moving!.from, a.moving!.to].sort();
      const bNodes = [b.moving!.from, b.moving!.to].sort();
      if (aNodes[0] !== bNodes[0] || aNodes[1] !== bNodes[1]) continue;
      const before = edgePosition(a) - edgePosition(b);
      const after = edgePosition(a, true) - edgePosition(b, true);
      if (
        (before !== 0 && before * after <= 0) ||
        (before === 0 && a.moving!.from !== b.moving!.from)
      ) {
        blocked.add(a.id);
        blocked.add(b.id);
        const key = aNodes.join("|");
        const engagement = edges.get(key) || {
          ids: [],
          nodes: aNodes,
          nodeId: null,
        };
        engagement.ids = Array.from(new Set(engagement.ids.concat(a.id, b.id)));
        edges.set(key, engagement);
      }
    }
  for (const squad of moving)
    if (!blocked.has(squad.id)) {
      squad.moving!.remaining--;
      if (squad.moving!.remaining === 0) {
        squad.nodeId = squad.moving!.to;
        squad.moving = null;
        event(state, `${squadLabel(squad.id)}抵达${nodeDefinition(squad.nodeId)!.name}。`, [
          squad.side,
        ]);
      }
    }
  return Array.from(edges.values());
}
function policyCount(
  state: BattleState,
  side: Side,
  policy: "civil" | "military",
): number {
  return Object.values(state.players[side].policies).filter(
    (value) => value === policy,
  ).length;
}
function strength(
  state: BattleState,
  squad: Squad,
  nodeId: string | null,
): number {
  const player = state.players[squad.side];
  const node = nodeId ? nodeDefinition(nodeId)! : null;
  const defending = nodeId !== null && state.nodes[nodeId].owner === squad.side;
  let result = 0;
  for (const unit of UNITS) {
    let power = unit.power;
    if (
      unit.id === "siege" &&
      node &&
      ["home", "city", "pass"].includes(node.kind)
    )
      power += 30;
    let terrain = 100;
    if (unit.id === "militia" && node?.kind === "pass" && defending)
      terrain = 150;
    if (unit.id === "archer" && node?.kind === "ford") terrain = 140;
    if (
      unit.id === "cavalry" &&
      node &&
      !["home", "city", "pass", "ford"].includes(node.kind)
    )
      terrain = 125;
    if (unit.id === "cavalry" && node && ["pass", "ford"].includes(node.kind))
      terrain = 80;
    if (defending && node && ["home", "city"].includes(node.kind))
      terrain += 20;
    result +=
      (squad.units[unit.id] *
        power *
        (100 + player.buildings[UNIT_BUILDING[unit.id]] * 6) *
        (100 + policyCount(state, squad.side, "military") * 4) *
        terrain) /
      1000000;
  }
  return result * (squad.supplied ? 1 : 0.55);
}
/** Proportional largest-remainder casualties, with stable per-side slot/unit ties.
 * Accumulate a complete round before applying ANY losses, including wall volleys.
 */
function allocateLosses(
  squads: Squad[],
  amount: number,
  losses: Map<string, Record<string, number>>,
): void {
  const total = squads.reduce((sum, squad) => sum + troopCount(squad.units), 0);
  const count = Math.min(total, amount);
  if (!count) return;
  const entries = squads.flatMap((squad) =>
    UNITS.filter((unit) => squad.units[unit.id] > 0).map((unit, rank) => ({
      squad,
      unit: unit.id,
      rank,
      count: Math.floor((count * squad.units[unit.id]) / total),
      remainder: (count * squad.units[unit.id]) % total,
    })),
  );
  let left = count - entries.reduce((sum, entry) => sum + entry.count, 0);
  entries.sort(
    (a, b) =>
      b.remainder - a.remainder ||
      (a.squad.id < b.squad.id ? -1 : a.squad.id > b.squad.id ? 1 : 0) ||
      a.rank - b.rank,
  );
  for (const entry of entries)
    if (left > 0) {
      entry.count++;
      left--;
    }
  for (const entry of entries) {
    const loss = losses.get(entry.squad.id) || emptyArmy();
    loss[entry.unit] += entry.count;
    losses.set(entry.squad.id, loss);
  }
}
function combat(state: BattleState, edges: Engagement[]): void {
  const engagements = [...edges];
  for (const node of BATTLE_NODES) {
    const a = atNode(state, node.id, "a");
    const b = atNode(state, node.id, "b");
    const homeEnemy =
      node.kind === "home" && (node.id === "home-a" ? b.length : a.length);
    if ((a.length && b.length) || homeEnemy)
      engagements.push({
        ids: [...a, ...b].map((squad) => squad.id),
        nodes: [node.id],
        nodeId: node.id,
      });
  }
  const losses = new Map<string, Record<string, number>>();
  const wallDamage: Record<string, number> = {};
  for (const engagement of engagements) {
    const squads = state.squads.filter((squad) =>
      engagement.ids.includes(squad.id),
    );
    const groups = {
      a: squads.filter((squad) => squad.side === "a"),
      b: squads.filter((squad) => squad.side === "b"),
    };
    const node = engagement.nodeId ? nodeDefinition(engagement.nodeId)! : null;
    for (const side of SIDES) {
      let attack = groups[side].reduce(
        (sum, squad) => sum + strength(state, squad, engagement.nodeId),
        0,
      );
      if (node?.kind === "home" && node.id === `home-${side}`)
        attack += state.nodes[node.id].homeHp! * 2;
      if (attack > 0)
        allocateLosses(
          groups[other(side)],
          Math.max(1, Math.floor(attack / 120)),
          losses,
        );
      if (
        node?.kind === "home" &&
        node.id !== `home-${side}` &&
        groups[side].length
      ) {
        let damage = 0;
        for (const squad of groups[side])
          for (const unit of UNITS) {
            damage +=
              ((((squad.units[unit.id] *
                (unit.id === "siege" ? 8 : unit.id === "cavalry" ? 0.2 : 0.1) *
                (100 +
                  state.players[side].buildings[UNIT_BUILDING[unit.id]] * 6)) /
                100) *
                (100 + policyCount(state, side, "military") * 4)) /
                100) *
              (squad.supplied ? 1 : 0.55);
          }
        wallDamage[node.id] = Math.max(
          1,
          Math.floor(damage * (groups[other(side)].length ? 0.5 : 1)),
        );
      }
    }
    localEvent(
      state,
      `${engagement.nodes.map((id) => nodeDefinition(id)!.name).join("—")}交锋。`,
      engagement.nodes,
      SIDES.filter((side) => groups[side].length > 0),
    );
  }
  for (const squad of state.squads) {
    const loss = losses.get(squad.id);
    if (loss)
      for (const unit of UNITS)
        squad.units[unit.id] = Math.max(
          0,
          squad.units[unit.id] - loss[unit.id],
        );
  }
  for (const [id, damage] of Object.entries(wallDamage))
    state.nodes[id].homeHp = Math.max(0, state.nodes[id].homeHp! - damage);
  removeEmpty(state);
}
function removeEmpty(state: BattleState): void {
  for (const squad of state.squads)
    if (troopCount(squad.units) === 0)
      event(state, `${squadLabel(squad.id)}已全军覆没。`, [squad.side]);
  state.squads = state.squads.filter((squad) => troopCount(squad.units) > 0);
}
function capture(state: BattleState): void {
  for (const node of BATTLE_NODES) {
    if (node.kind === "home") continue;
    const a = atNode(state, node.id, "a").length > 0;
    const b = atNode(state, node.id, "b").length > 0;
    if (a === b) continue;
    const side: Side = a ? "a" : "b";
    const previous = state.nodes[node.id].owner;
    if (previous === side) continue;
    state.nodes[node.id].owner = side;
    state.nodes[node.id].capturedAt = state.tick;
    // Who took it, as each reader names the sides: their own, or the other one.
    for (const reader of readersOf(state, [node.id], previous ? [previous, side] : [side]))
      event(state, `${reader === side ? "我方" : "敌方"}占领${node.name}。`, [reader]);
  }
}
function economy(state: BattleState): void {
  for (const side of SIDES) {
    const connected = supplyNodes(state, side);
    const player = state.players[side];
    for (const node of BATTLE_NODES)
      if (
        connected.has(node.id) &&
        (node.kind === "food" || node.kind === "iron")
      ) {
        const key = node.kind;
        const rate =
          (key === "food"
            ? 12 + player.buildings.farm * 2
            : 8 + player.buildings.mine * 2) +
          policyCount(state, side, "civil") * 2;
        const amount = Math.min(
          state.nodes[node.id].stock!,
          rate,
          BATTLE_RULES.resourceCap - player.resources[key],
        );
        state.nodes[node.id].stock! -= amount;
        player.resources[key] += amount;
      }
    const mouths = state.squads
      .filter(
        (squad) =>
          squad.side === side &&
          // Match refreshSupply: retreat swaps geometric endpoints, not the
          // last visited node from which this squad can actually draw supplies.
          connected.has(squad.nodeId),
      )
      .reduce(
        (sum, squad) =>
          sum +
          troopCount(squad.units) *
            (!squad.moving && nodeDefinition(squad.nodeId)!.kind === "camp"
              ? 0.5
              : 1),
        0,
      );
    player.resources.food = Math.max(
      0,
      player.resources.food - Math.ceil(mouths / 40),
    );
  }
}
function starvation(state: BattleState): void {
  refreshSupply(state);
  const losses = new Map<string, Record<string, number>>();
  for (const squad of state.squads) {
    if (squad.supplied) {
      squad.hungry = 0;
      continue;
    }
    squad.hungry++;
    if (squad.hungry >= 30 && squad.hungry % 10 === 0)
      allocateLosses(
        [squad],
        Math.max(1, Math.ceil(troopCount(squad.units) * 0.03)),
        losses,
      );
  }
  for (const squad of state.squads) {
    const loss = losses.get(squad.id);
    if (loss) for (const unit of UNITS) squad.units[unit.id] -= loss[unit.id];
  }
  removeEmpty(state);
}
function canRebuild(state: BattleState, side: Side): boolean {
  const connected = supplyNodes(state, side);
  if (
    !BATTLE_NODES.some(
      (node) =>
        connected.has(node.id) &&
        (node.kind === "home" || node.kind === "camp"),
    )
  )
    return false;
  const player = state.players[side];
  const potential = { ...player.resources };
  // A finite connected harvest that can pay for a future recruit is not elimination.
  for (const node of BATTLE_NODES)
    if (
      connected.has(node.id) &&
      (node.kind === "food" || node.kind === "iron")
    ) {
      potential[node.kind] = Math.min(
        BATTLE_RULES.resourceCap,
        potential[node.kind] + state.nodes[node.id].stock!,
      );
    }
  return UNITS.some(
    (unit) =>
      player.buildings.hall >= unit.hall &&
      player.buildings[UNIT_BUILDING[unit.id]] >= 1 &&
      RESOURCE_KEYS.every((key) => potential[key] >= (unit.cost[key] || 0)),
  );
}
function conclude(state: BattleState): void {
  function winners(a: boolean, b: boolean, reason: string): boolean {
    if (!a && !b) return false;
    endBattle(state, a && b ? "draw" : a ? "a" : "b", reason);
    return true;
  }
  if (
    winners(
      state.nodes["home-b"].homeHp === 0,
      state.nodes["home-a"].homeHp === 0,
      "home",
    )
  )
    return;
  if (
    winners(
      state.scores.a >= BATTLE_RULES.scoreTarget,
      state.scores.b >= BATTLE_RULES.scoreTarget,
      "score",
    )
  )
    return;
  const eliminated = (side: Side): boolean =>
    !state.squads.some((squad) => squad.side === side) &&
    !canRebuild(state, side);
  if (winners(eliminated("b"), eliminated("a"), "elimination")) return;
  if (state.tick >= state.timeLimit) {
    const winner = state.scores.a === state.scores.b ? "draw" : state.scores.a > state.scores.b ? "a" : "b";
    endBattle(state, winner, "timeout");
  }
}
/** Every call is equivalent to repeated one-second ticks. Valid large requests
 * clamp to60; invalid/fractional/negative input throws without advancing anything.
 */
export function advanceBattle(state: BattleState, seconds = 1): void {
  integer(seconds, 0, Number.MAX_SAFE_INTEGER);
  for (
    let step = 0;
    step < Math.min(seconds, BATTLE_RULES.maxAdvance) &&
    state.status === "playing";
    step++
  ) {
    state.tick++;
    const edges = march(state);
    refreshSupply(state);
    if (state.tick % BATTLE_RULES.combatInterval === 0) combat(state, edges);
    if (state.tick % BATTLE_RULES.economyInterval === 0) economy(state);
    starvation(state);
    // Both combat and attrition casualties precede the sole capture pass: a
    // squad dying this tick cannot claim a point or interrupt enemy control.
    capture(state);
    refreshSupply(state);
    // An arrival may reconnect through the point just captured. Publish only
    // the settled supply state, without undoing attrition already resolved.
    for (const squad of state.squads) {
      if (squad.supplied) squad.hungry = 0;
      else if (squad.hungry === 1)
        event(state, `${squadLabel(squad.id)}补给中断，战力降；30秒起损耗。`, [
          squad.side,
        ]);
    }
    if (state.tick % BATTLE_RULES.economyInterval === 0) {
      const center = state.nodes.center;
      if (
        center.owner &&
        state.tick - center.capturedAt >= BATTLE_RULES.economyInterval &&
        !atNode(state, "center", other(center.owner)).length
      )
        state.scores[center.owner]++;
    }
    conclude(state);
  }
}
