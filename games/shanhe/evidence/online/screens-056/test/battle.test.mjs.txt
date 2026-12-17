import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import * as battleStatus from "../assets/BattleStatus.ts";
import {
  BATTLE_NODES,
  BATTLE_RULES,
  createBattle,
  submitOrder,
  advanceBattle,
  getBattleView,
  endBattle,
  squadLabel,
} from "../assets/Battle.ts";
import { BUILDINGS, RESOURCE_KEYS, UNITS } from "../assets/Rules.ts";
import { homeStatus, ownSquadStatus, campSupplyReason } from "../assets/BattleStatus.ts";
import {
  sealArchive,
  emptyLoadout,
  assessLoadout,
} from "../assets/Archives.ts";
import { lineWidth, FONTS } from "./font-widths.mjs"; // from 054: the page’s measure, for the plate under a strength
import { completeCampaign } from "./campaign-helper.mjs";

const clone = (value) => JSON.parse(JSON.stringify(value));
const opposite = (side) => (side === "a" ? "b" : "a");
const swap = (text) =>
  text
    .replace(/-a\b/g, "-X")
    .replace(/-b\b/g, "-a")
    .replace(/-X\b/g, "-b")
    .replace(/^a([123])$/, "X$1")
    .replace(/^b([123])$/, "a$1")
    .replace(/^X([123])$/, "b$1");
const army = (values) =>
  Object.assign(Object.fromEntries(UNITS.map((unit) => [unit.id, 0])), values);
function input(units = { militia: 60 }, options = {}) {
  return {
    army: army(units),
    resources: { food: 3000, wood: 3000, stone: 100, iron: 3000, gold: 3000 },
    buildings: Object.fromEntries(
      BUILDINGS.map((building) => [building.id, 4]),
    ),
    policies: {},
    ...options,
  };
}
function battle(a = input(), b = input()) {
  return createBattle(a, b);
}
function tick(state, seconds = 1) {
  for (let left = seconds; left > 0 && state.status === "playing"; left -= 60)
    advanceBattle(state, Math.min(left, 60));
}
function order(state, side, command) {
  const result = submitOrder(state, side, command);
  assert.equal(
    result.ok,
    true,
    JSON.stringify(command) + ": " + result.message,
  );
  return result;
}
function rejects(state, side, command) {
  const before = clone(state);
  assert.equal(
    submitOrder(state, side, command).ok,
    false,
    "command must be rejected",
  );
  assert.deepEqual(state, before, "rejected commands must be atomic");
}
function walk(state, side, id, route) {
  for (const to of route) {
    order(state, side, { type: "move", squadId: id, to });
    let guard = 0;
    while (
      state.status === "playing" &&
      state.squads.find((squad) => squad.id === id)?.moving
    ) {
      advanceBattle(state);
      assert.ok(++guard < 200, "walk unexpectedly blocked");
    }
    assert.equal(state.squads.find((squad) => squad.id === id)?.nodeId, to);
  }
}
function total(state, side) {
  return state.squads
    .filter((squad) => squad.side === side)
    .reduce(
      (sum, squad) =>
        sum + Object.values(squad.units).reduce((a, b) => a + b, 0),
      0,
    );
}
// Direct positions/stock are explicit unit fixtures, never used to manufacture the
// completed-match evidence below. All public match tests issue ordinary orders.
function place(state, id, nodeId) {
  const squad = state.squads.find((squad) => squad.id === id);
  squad.nodeId = nodeId;
  squad.moving = null;
  return squad;
}
function claim(state, side, ids) {
  for (const id of ids) state.nodes[id].owner = side;
}
// Execute the actual panel method with drawing/network adapters only. This is
// not a Cocos/browser test; it catches callback/count/disabled-state divergence.
async function recruitmentPanel(state, unit = 'militia', count = 5, squadId = undefined) {
  const source = await readFile(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const section = source.slice(source.indexOf('  private battleOrders() {'), source.indexOf('  private codeInput('))
    .replace('private battleOrders()', 'function battleOrders()');
  assert.ok(section.startsWith('  function battleOrders() {'));
  const dependencies = { BATTLE_NODES, BATTLE_RULES, squadLabel, ...battleStatus, UNITS, RESOURCE_KEYS,
    RESOURCE_NAMES: { food: '粮食', wood: '木材', stone: '石料', iron: '铁锭', gold: '银两' },
    C: { ink: '', muted: '' }, ORDER_PANEL_HEIGHT: 1400, ORDER_FEEDBACK_Y: 948 };
  const draw = new Function(...Object.keys(dependencies), `${stripTypeScriptTypes(section)}; return battleOrders;`)(...Object.values(dependencies));
  const buttons = new Map(), texts = [];
  const ctx = {
    serverView: { room: { side: 'a', players: [], battle: getBattleView(state, 'a') } },
    selectedSquad: squadId || state.squads.find(s => s.side === 'a')?.id || '',
    battleNode: 'home-a', battleUnit: unit, battleRecruitCount: count, toast: '',
    overlay: () => 0, text: value => texts.push(value), render: () => {},
    button: (id, label, x, y, w, h, run, style, enabled = true) => buttons.set(id, { label, enabled, run }),
    battleOrder: command => { ctx.lastOrder = command; ctx.lastReply = submitOrder(state, 'a', command); },
  };
  draw.call(ctx);
  return { buttons, texts, ctx };
}
test('room action and input targets fit small screens without overlapping each other', async () => {
  const source = await readFile(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const section = source.slice(source.indexOf('  private networkPage() {'), source.indexOf('  private battleOrders() {'))
    .replace('private networkPage()', 'function networkPage()');
  assert.ok(section.startsWith('  function networkPage() {'));
  const dependencies = { BATTLE_NODES, BATTLE_RULES, assessLoadout, ...battleStatus,
    C: { paper: '', ink: '', muted: '', green: '' } };
  const draw = new Function(...Object.keys(dependencies), `${stripTypeScriptTypes(section)}; return networkPage;`)(...Object.values(dependencies));
  const sealed = sealArchive(completeCampaign({ route: 'siege' }), 'room-targets');
  const loadout = clone(emptyLoadout(sealed)); loadout.army.archer = 5; loadout.resources.food = 100;
  const ended = battle(); endBattle(ended, 'a', 'surrender');
  const cases = [
    { online: false, room: null, ids: ['connect-online'] },
    { online: true, room: null, ids: ['room-create', 'room-join', 'room-configure', 'room-code-input'] },
    { online: true, room: { phase: 'waiting', code: 'ABCDEF', side: 'a', players: [{ side: 'a', ready: false, connected: true }] }, ids: ['room-ready', 'room-leave'] },
    { online: true, room: { phase: 'ended', side: 'a', battle: getBattleView(ended, 'a') }, ids: ['room-leave'] },
    { online: true, room: { phase: 'ended', side: 'a', battle: null, result: { winner: 'a', reason: 'surrender' } }, ids: ['room-leave'] },
    { online: true, room: { phase: 'ended', side: 'a', battle: null, reason: 'server restart' }, ids: ['room-leave'] },
  ];
  for (const scenario of cases) {
    const controls = [];
    draw.call({
      online: scenario.online, serverView: { room: scenario.room }, state: { owned: {} },
      profile: { loadouts: { [sealed.id]: loadout } }, roomCode: 'ABCDEF', netError: '',
      selectedArchive: () => sealed, section: () => {}, rect: () => {}, castle: () => {},
      text: () => {}, battleMap: () => {}, battleReason: () => '', networkReminder: () => false, connectNote: (text) => text, // from 054: no reminder in these cases (no netError); from 056: the sentence under the button is given back as it is (not read here)
      button: (id, label, x, y, w, h) => controls.push({ id, x, y, w, h }),
      codeInput: (x, y, w, h) => controls.push({ id: 'room-code-input', x, y, w, h }),
    });
    for (const id of scenario.ids) {
      const target = controls.find(c => c.id === id); assert.ok(target, id);
      for (const [width, height] of [[360, 640], [1280, 900]]) {
        const scale = Math.min(width / 780, height / 1688);
        assert.ok(Math.min(target.w, target.h) * scale >= 44, `${id}: ${Math.min(target.w, target.h) * scale} CSS px`);
      }
      assert.ok(target.x >= 0 && target.x + target.w <= 780 && target.y >= 0 && target.y + target.h <= 1374, id);
      for (const other of controls.filter(c => c.id !== id)) {
        assert.ok(target.x + target.w <= other.x || other.x + other.w <= target.x ||
          target.y + target.h <= other.y || other.y + other.h <= target.y, `${id} overlaps ${other.id}`);
      }
    }
  }
});

test('recruitment panel disables locked cavalry even when five are affordable', async () => {
  const sealed = sealArchive(completeCampaign({ route: 'siege' }), 'recruit-tech');
  const loadout = clone(emptyLoadout(sealed));
  Object.assign(loadout.army, { archer: 5 });
  Object.assign(loadout.resources, { food: 200, iron: 100, gold: 150 });
  assert.equal(assessLoadout(sealed, loadout).ready, true);
  const chosen = { army: loadout.army, resources: loadout.resources, buildings: sealed.buildings, policies: sealed.policies };
  const state = battle(chosen, chosen), before = clone(state);
  const panel = await recruitmentPanel(state, 'cavalry');
  assert.equal(sealed.buildings.stable, 0);
  const button = panel.buttons.get('battle-recruit');
  assert.equal(button.enabled, false);
  assert.equal(button.label, '兵种尚未解锁');
  assert.deepEqual(state, before);
  rejects(state, 'a', { type: 'recruit', unit: 'cavalry', count: 5, nodeId: 'home-a' });
});
test('recruitment panel can rebuild one soldier after a normal battle wipes out own army', async () => {
  const sealed = sealArchive(completeCampaign({ route: 'siege' }), 'recruit-rebuild'), original = clone(sealed);
  function chosen(units, resources) {
    const loadout = clone(emptyLoadout(sealed));
    Object.assign(loadout.army, units); Object.assign(loadout.resources, resources);
    assert.equal(assessLoadout(sealed, loadout).ready, true);
    return { army: loadout.army, resources: loadout.resources, buildings: sealed.buildings, policies: sealed.policies };
  }
  const state = battle(chosen({ archer: 5 }, { food: 100, wood: 50, gold: 50 }), chosen({ siege: 40 }, { food: 100 }));
  order(state, 'a', { type: 'recruit', unit: 'militia', count: 5, nodeId: 'home-a' });
  order(state, 'a', { type: 'merge', squadId: 'a2', targetId: 'a1' });
  walk(state, 'a', 'a1', ['iron-a', 'ford-a']);
  walk(state, 'b', 'b1', ['iron-b', 'ford-b', 'ford-a']);
  for (let guard = 0; total(state, 'a') && state.status === 'playing'; guard++) {
    assert.ok(guard < 200); advanceBattle(state);
  }
  assert.equal(total(state, 'a'), 0); assert.equal(state.status, 'playing');
  assert.equal(state.players.a.resources.gold, 10);
  const batch = await recruitmentPanel(state);
  assert.equal(batch.buttons.get('battle-recruit').enabled, false);
  assert.ok(batch.buttons.get('battle-recruit-count')?.enabled, 'player needs an accessible amount control');
  batch.buttons.get('battle-recruit-count').run();
  assert.equal(batch.ctx.battleRecruitCount, 1);
  const single = await recruitmentPanel(state, 'militia', batch.ctx.battleRecruitCount);
  assert.equal(single.buttons.get('battle-recruit').enabled, true);
  assert.equal(single.buttons.get('battle-recruit').label, '补充1乡勇');
  assert.ok(single.texts.includes('补充1乡勇：粮15  木5  银8'));
  const resources = clone(state.players.a.resources);
  single.buttons.get('battle-recruit').run();
  assert.equal(single.ctx.lastOrder.count, 1); assert.equal(single.ctx.lastReply.ok, true);
  assert.equal(total(state, 'a'), 1);
  assert.equal(state.players.a.resources.food, resources.food - 15);
  assert.equal(state.players.a.resources.wood, resources.wood - 5);
  assert.equal(state.players.a.resources.gold, resources.gold - 8);
  assert.deepEqual(sealed, original);
});

test('battle view exposes only own detached recruitment unlocks and reflects hall requirements', () => {
  const a = input(), b = input();
  a.buildings.stable = 0; b.buildings.hall = 1;
  b.army = army({ militia: 60 });
  const state = battle(a, b), before = clone(state);
  assert.deepEqual(getBattleView(state, 'a').unlockedUnits, ['militia', 'archer', 'siege']);
  assert.deepEqual(getBattleView(state, 'b').unlockedUnits, ['militia']);
  const view = getBattleView(state, 'a'); view.unlockedUnits.push('cavalry');
  assert.equal(getBattleView(state, 'a').unlockedUnits.includes('cavalry'), false);
  assert.deepEqual(state, before);
});
test('recruit hints handle one/five costs, military limits and legacy views without mutation', () => {
  const state = battle(input({ militia: 399 })), view = getBattleView(state, 'a');
  const reason = battleStatus.battleRecruitReason;
  assert.equal(reason(view, 'home-a', 'militia', 1), '');
  assert.equal(reason(view, 'home-a', 'militia', 5), '超过战场军额');
  for (const count of [0, -1, 1.5, 401, NaN]) assert.equal(reason(view, 'home-a', 'militia', count), '补兵数量无效');
  const old = clone(view); delete old.unlockedUnits;
  assert.equal(reason(old, 'home-a', 'militia', 1), '请同步兵种科技');
  const before = clone(view);
  assert.equal(reason(view, 'home-a', 'unknown', 1), '未知兵种');
  assert.deepEqual(view, before);
  order(state, 'a', { type: 'split', squadId: 'a1', unit: 'militia', count: 1 });
  order(state, 'a', { type: 'split', squadId: 'a1', unit: 'militia', count: 1 });
  assert.equal(reason(getBattleView(state, 'a'), 'home-a', 'militia', 1), '队伍已满，先合并');
  const poor = getBattleView(battle(input({ militia: 1 }, {
    resources: { food: 15, wood: 5, stone: 0, iron: 0, gold: 8 },
  })), 'a');
  assert.equal(reason(poor, 'home-a', 'militia', 1), '');
  assert.equal(reason(poor, 'home-a', 'militia', 5), '战场物资不足');
  poor.resources.food = 14;
  assert.equal(reason(poor, 'home-a', 'militia', 1), '战场物资不足');
  poor.status = 'ended';
  assert.equal(reason(poor, 'home-a', 'militia', 1), '战场已结束');
});

test('camp supply hints follow visible roads, alternatives and contested nodes on both sides', () => {
  for (const side of ['a', 'b']) {
    const enemy=opposite(side),state=battle(),camp=`camp-${side}`,pass=`pass-${side}`;
    claim(state,side,[`food-${side}`,pass,camp]);
    place(state,`${side}1`,camp);
    let view=getBattleView(state,side),before=clone(view);
    assert.equal(campSupplyReason(view,camp),'');assert.deepEqual(view,before);
    assert.equal(campSupplyReason(view,`home-${enemy}`),'需要己方营地');
    assert.equal(campSupplyReason(view,'center'),'请选择本营或前营');
    state.nodes[pass].owner=enemy;
    assert.equal(campSupplyReason(getBattleView(state,side),camp),'未连通己方粮道');
    claim(state,side,[`iron-${side}`,`ford-${side}`]);
    assert.equal(campSupplyReason(getBattleView(state,side),camp),'','alternative friendly road supplies camp');
    place(state,`${enemy}1`,`ford-${side}`);
    assert.equal(campSupplyReason(getBattleView(state,side),camp),'未连通己方粮道');
    state.nodes[pass].owner=side;
    assert.equal(campSupplyReason(getBattleView(state,side),camp),'','contested south does not block north');
    place(state,`${enemy}1`,camp);
    assert.equal(campSupplyReason(getBattleView(state,side),camp),'营地有敌军，无法补兵');
    place(state,`${enemy}1`,`home-${side}`);
    assert.equal(campSupplyReason(getBattleView(state,side),camp),'本营受阻，补给未连通');
    place(state,`${enemy}1`,`home-${enemy}`);state.nodes[`home-${side}`].homeHp=0;
    assert.equal(campSupplyReason(getBattleView(state,side),camp),'本营受阻，补给未连通');
  }
});
test('camp supply hints never use hidden ownership or confuse food with road connectivity', () => {
  const state=battle();claim(state,'a',['food-a','pass-a','camp-a']);place(state,'a1','camp-a');
  state.players.a.resources.food=0;
  const view=getBattleView(state,'a');
  assert.equal(campSupplyReason(view,'camp-a'),'','resource affordability is checked separately');
  view.nodes.find(node=>node.id==='pass-a').visible=false;
  assert.equal(campSupplyReason(view,'camp-a'),'未连通己方粮道','hidden owner data cannot supply the route');
  assert.equal(campSupplyReason(view,'unknown'),'请选择本营或前营');
});
test('normal captures cut and restore camp supply hints consistently with authority', () => {
  const state=battle();
  walk(state,'a','a1',['food-a','pass-a','camp-a']);
  assert.equal(campSupplyReason(getBattleView(state,'a'),'camp-a'),'');
  walk(state,'b','b1',['food-b','pass-b','tower-b','tower-a','pass-a']);
  assert.equal(campSupplyReason(getBattleView(state,'a'),'camp-a'),'未连通己方粮道');
  rejects(state,'a',{type:'recruit',unit:'militia',count:5,nodeId:'camp-a'});
  walk(state,'b','b1',['tower-a']);
  walk(state,'a','a1',['pass-a']);
  assert.equal(campSupplyReason(getBattleView(state,'a'),'camp-a'),'');
  order(state,'a',{type:'recruit',unit:'militia',count:5,nodeId:'camp-a'});
});

test('own squad details include zero counts and reject missing or enemy selections', () => {
  const state = battle(input({ archer: 15, siege: 30 }));
  const view = getBattleView(state, 'a'), before = clone(view);
  assert.deepEqual(ownSquadStatus(view, 'a1'), {
    composition: '乡勇 0 · 弓手 15\n骑兵 0 · 攻城车 30',
    position: '驻地：西本营', supply: '补给畅通',
  });
  assert.equal(ownSquadStatus(view, 'missing'), null);
  assert.equal(ownSquadStatus(view, 'b1'), null);
  assert.deepEqual(view, before);
  place(state, 'b1', 'home-a');
  assert.ok(getBattleView(state, 'a').squads.some(s => s.id === 'b1'));
  assert.equal(ownSquadStatus(getBattleView(state, 'a'), 'b1'), null);
});
test('own squad details follow ordinary split, merge, march and retreat snapshots', () => {
  const state = battle(input({ archer: 15, siege: 30 }));
  order(state, 'a', { type: 'split', squadId: 'a1', unit: 'archer', count: 5 });
  assert.equal(ownSquadStatus(getBattleView(state, 'a'), 'a1').composition, '乡勇 0 · 弓手 10\n骑兵 0 · 攻城车 30');
  assert.equal(ownSquadStatus(getBattleView(state, 'a'), 'a2').composition, '乡勇 0 · 弓手 5\n骑兵 0 · 攻城车 0');
  order(state, 'a', { type: 'merge', squadId: 'a2', targetId: 'a1' });
  assert.equal(ownSquadStatus(getBattleView(state, 'a'), 'a2'), null);
  order(state, 'a', { type: 'move', squadId: 'a1', to: 'food-a' });
  tick(state, 3);
  assert.match(ownSquadStatus(getBattleView(state, 'a'), 'a1').position, /^行军：西本营 → 西稻原 · \d+秒$/);
  order(state, 'a', { type: 'move', squadId: 'a1', to: 'home-a' });
  assert.match(ownSquadStatus(getBattleView(state, 'a'), 'a1').position, /^行军：西稻原 → 西本营 · \d+秒$/);
  const view = getBattleView(state, 'a');
  view.squads.find(s => s.id === 'a1').supplied = false; // explicit UI fixture
  assert.equal(ownSquadStatus(view, 'a1').supply, '补给中断 · 尽快连通粮道');
});
test('home status stays neutral with unseen enemies, preserves its view, and mirrors sides', () => {
  const state = battle();
  for (const side of ['a', 'b']) {
    const view = getBattleView(state, side), before = clone(view);
    assert.deepEqual(homeStatus(view), { hp: 100, warning: 'unseen', text: '本营城防 100 · 当前视野未见近营敌军' });
    assert.deepEqual(view, before);
  }
});
test('home status uses only visible near-home enemies, not distant or incomplete routes', () => {
  for (const side of ['a', 'b']) {
    const enemy = opposite(side), state = battle();
    place(state, `${enemy}1`, `iron-${side}`);
    let view = getBattleView(state, side);
    assert.equal(homeStatus(view).warning, 'nearby');
    place(state, `${enemy}1`, `home-${side}`);
    assert.equal(homeStatus(getBattleView(state, side)).warning, 'occupied');
    place(state, `${enemy}1`, `ford-${side}`);
    assert.equal(homeStatus(getBattleView(state, side)).warning, 'unseen');
    view = getBattleView(state, side);
    // Explicit malformed-view fixture: even a caller-provided hidden endpoint
    // must not produce an alert from stale route metadata.
    view.squads.push({ id: 'fixture', side: enemy, nodeId: `ford-${side}`,
      units: army({ militia: 1 }), supplied: true,
      moving: { from: `ford-${side}`, to: `iron-${side}`, remaining: 1 } });
    assert.equal(homeStatus(view).warning, 'unseen');
    view.nodes.find(node => node.id === `ford-${side}`).visible = true;
    assert.equal(homeStatus(view).warning, 'nearby');
  }
});
test('home status reports damaged, destroyed, and unknown HP without declaring safety', () => {
  const state = battle();
  state.nodes['home-a'].homeHp = 63;
  assert.equal(homeStatus(getBattleView(state, 'a')).warning, 'damaged');
  state.nodes['home-a'].homeHp = 0;
  assert.equal(homeStatus(getBattleView(state, 'a')).warning, 'destroyed');
  const view = getBattleView(state, 'a');
  view.nodes.find(node => node.id === 'home-a').visible = false;
  assert.deepEqual(homeStatus(view), { hp: null, warning: 'unknown', text: '本营城防未知 · 请同步战场' });
});
test('ordinary march exposes a home warning only after both enemy endpoints are visible', () => {
  for (const side of ['a', 'b']) {
    const enemy = opposite(side), state = battle();
    walk(state, enemy, `${enemy}1`, [`iron-${enemy}`, `ford-${enemy}`, `ford-${side}`]);
    assert.equal(homeStatus(getBattleView(state, side)).warning, 'unseen');
    order(state, enemy, { type: 'move', squadId: `${enemy}1`, to: `iron-${side}` });
    assert.equal(homeStatus(getBattleView(state, side)).warning, 'unseen');
    while (state.squads.find(squad => squad.id === `${enemy}1`).moving) tick(state);
    assert.equal(homeStatus(getBattleView(state, side)).warning, 'nearby');
    order(state, enemy, { type: 'move', squadId: `${enemy}1`, to: `home-${side}` });
    assert.equal(homeStatus(getBattleView(state, side)).warning, 'nearby');
  }
});
function mirroredCommand(command) {
  return Object.fromEntries(
    Object.entries(command).map(([key, value]) => [
      key,
      typeof value === "string" && key !== "type" && key !== "unit"
        ? swap(value)
        : value,
    ]),
  );
}
function mechanicalSide(state, side, mirror = false) {
  const id = (text) => (mirror ? swap(text) : text);
  return {
    tick: state.tick,
    status: state.status,
    winner:
      mirror && state.winner !== "draw" && state.winner
        ? opposite(state.winner)
        : state.winner,
    reason: state.reason,
    player: state.players[side],
    score: state.scores[side],
    squads: state.squads
      .filter((squad) => squad.side === side)
      .map((squad) => ({
        ...squad,
        id: id(squad.id),
        side: mirror ? opposite(squad.side) : squad.side,
        nodeId: id(squad.nodeId),
        moving: squad.moving
          ? {
              ...squad.moving,
              from: id(squad.moving.from),
              to: id(squad.moving.to),
            }
          : null,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    nodes: Object.fromEntries(
      Object.entries(state.nodes)
        .map(([key, node]) => [
          id(key),
          {
            ...node,
            owner: mirror && node.owner ? opposite(node.owner) : node.owner,
          },
        ])
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
}

test("all 15 immutable normalized nodes are connected, reciprocal and exactly mirrored", () => {
  const expected = ["home", "food", "iron", "pass", "ford", "tower", "camp"]
    .flatMap((id) => [`${id}-a`, `${id}-b`])
    .concat("center")
    .sort();
  assert.deepEqual(BATTLE_NODES.map((node) => node.id).sort(), expected);
  const seen = new Set(["home-a"]);
  for (const id of seen)
    for (const neighbor of BATTLE_NODES.find((node) => node.id === id)
      .neighbors)
      seen.add(neighbor);
  assert.equal(seen.size, 15);
  for (const node of BATTLE_NODES) {
    assert.ok(
      node.x >= 0 && node.x <= 1 && node.y >= 0 && node.y <= 1 && node.name,
    );
    assert.equal(new Set(node.neighbors).size, node.neighbors.length);
    for (const neighbor of node.neighbors)
      assert.ok(
        BATTLE_NODES.find((entry) => entry.id === neighbor).neighbors.includes(
          node.id,
        ),
      );
    const mirror = BATTLE_NODES.find((entry) => entry.id === swap(node.id));
    assert.equal(mirror.kind, node.kind);
    assert.ok(Math.abs(mirror.x - (1 - node.x)) < 1e-9);
    assert.equal(mirror.y, node.y);
    assert.deepEqual(
      mirror.neighbors.slice().sort(),
      node.neighbors.map(swap).sort(),
    );
    assert.ok(Object.isFrozen(node) && Object.isFrozen(node.neighbors));
  }
  assert.ok(Object.isFrozen(BATTLE_NODES));
});

test("creation makes independent battle copies, one owned home/squad each, version1 JSON state", () => {
  const source = input();
  const before = clone(source);
  const state = battle(source, source);
  assert.deepEqual(
    state.squads.map((squad) => [squad.id, squad.nodeId]),
    [
      ["a1", "home-a"],
      ["b1", "home-b"],
    ],
  );
  assert.equal(state.nodes["home-a"].owner, "a");
  assert.equal(state.nodes["home-b"].homeHp, 100);
  assert.equal(state.version, 1);
  assert.equal(state.timeLimit, 1800);
  order(state, "a", {
    type: "recruit",
    unit: "militia",
    count: 1,
    nodeId: "home-a",
  });
  state.players.a.buildings.farm = 0;
  state.players.a.policies["0"] = "civil";
  assert.deepEqual(source, before);
  assert.deepEqual(state.players.b.resources, source.resources);
  assert.deepEqual(clone(state), state);
  const restored = clone(state);
  tick(state, 60);
  tick(restored, 60);
  assert.deepEqual(
    restored,
    state,
    "JSON roundtrip preserves deterministic continuation",
  );
});

test("input rejects bad units, food, capacities, keys, tech/policy and getters without mutation", () => {
  const changes = [
    (v) => (v.army.militia = -1),
    (v) => (v.army.militia = 1.5),
    (v) => (v.army.militia = Infinity),
    (v) => (v.army.militia = 401),
    (v) => (v.army.archer = 400),
    (v) => (v.army = {}),
    (v) => (v.army.dragon = 1),
    (v) => (v.resources.food = 29),
    (v) => (v.resources.wood = -1),
    (v) => (v.resources.iron = 10001),
    (v) => delete v.resources.gold,
    (v) => (v.resources.gems = 1),
    (v) => (v.buildings.hall = 7),
    (v) => (v.buildings.barracks = 0),
    (v) => (v.buildings.secret = 1),
    (v) => (v.policies["6"] = "military"),
    (v) => (v.policies["0"] = "cheat"),
    (v) => (v.extra = true),
    (v) => (v.army = JSON.parse('{"__proto__":3}')),
    (v) => (v.resources = []),
  ];
  for (const change of changes) {
    const bad = input();
    change(bad);
    assert.throws(() => battle(bad));
  }
  let called = false;
  const bad = input();
  Object.defineProperty(bad, "army", {
    enumerable: true,
    get() {
      called = true;
      return {};
    },
  });
  assert.throws(() => battle(bad));
  assert.equal(called, false);
  const minimum = input(
    { militia: 1 },
    {
      resources: { food: 1, wood: 0, stone: 0, iron: 0, gold: 0 },
      buildings: { hall: 1, barracks: 1 },
    },
  );
  assert.equal(battle(minimum).squads[0].units.militia, 1);
});

test("unsupported/hostile commands reject atomically and enforce ownership", () => {
  const state = battle();
  for (const command of [
    null,
    [],
    {},
    { type: "cheat" },
    { type: "surrender", winner: "a" },
    { type: "move", squadId: "b1", to: "food-b" },
    { type: "move", squadId: "a1", to: "home-b" },
    { type: "move", squadId: "a1", to: "__proto__" },
    { type: "move", squadId: "a1", to: "home-a" },
    { type: "split", squadId: "a1", unit: "militia", count: 0 },
    { type: "split", squadId: "a1", unit: "militia", count: -5 },
    { type: "split", squadId: "a1", unit: "militia", count: 2.5 },
    { type: "split", squadId: "a1", unit: "militia", count: NaN },
    { type: "split", squadId: "a1", unit: "dragon", count: 1 },
    { type: "split", squadId: "a1", unit: "militia", count: 60 },
    { type: "merge", squadId: "a1", targetId: "a1" },
    { type: "merge", squadId: "a1", targetId: "b1" },
    { type: "recruit", unit: "dragon", count: 1, nodeId: "home-a" },
    { type: "recruit", unit: "militia", count: 1, nodeId: "home-b" },
  ])
    rejects(state, "a", command);
  rejects(state, "c", { type: "surrender" });
  const getter = { type: "move", to: "food-a" };
  Object.defineProperty(getter, "squadId", {
    enumerable: true,
    get() {
      throw new Error("should not execute");
    },
  });
  rejects(state, "a", getter);
});

test("movement accepts adjacent roads, duplicate move fails, timed reversal cannot teleport or scout hidden destination", () => {
  const state = battle();
  order(state, "a", { type: "move", squadId: "a1", to: "food-a" });
  const squad = state.squads[0];
  assert.equal(squad.moving.remaining, 12);
  rejects(state, "a", { type: "move", squadId: "a1", to: "food-a" });
  rejects(state, "a", { type: "move", squadId: "a1", to: "iron-a" });
  rejects(state, "a", {
    type: "split",
    squadId: "a1",
    unit: "militia",
    count: 1,
  });
  tick(state, 3);
  order(state, "a", { type: "move", squadId: "a1", to: "home-a" });
  assert.equal(squad.moving.remaining, 3);
  assert.equal(squad.nodeId, "home-a");
  assert.equal(
    getBattleView(state, "a").nodes.find((node) => node.id === "pass-a")
      .visible,
    false,
  );
  tick(state, 2);
  assert.ok(squad.moving);
  tick(state);
  assert.equal(squad.moving, null);
  order(state, "a", { type: "move", squadId: "a1", to: "food-a" });
  order(state, "a", { type: "move", squadId: "a1", to: "home-a" });
  assert.equal(
    squad.moving,
    null,
    "immediate cancellation has zero travelled time",
  );
  walk(state, "a", "a1", ["food-a", "pass-a"]);
  assert.equal(state.nodes["pass-a"].owner, "a");
});

test("reversing a march preserves the last visited supply anchor and cannot repair a cut road", () => {
  for (const side of ["a", "b"]) {
    const state = battle();
    const id = `${side}1`, home = `home-${side}`, food = `food-${side}`;
    const squad = state.squads.find((entry) => entry.id === id);
    order(state, side, { type: "move", squadId: id, to: food });
    tick(state, 4);
    order(state, side, { type: "move", squadId: id, to: home });
    assert.equal(squad.supplied, true, "turning back must not use the unvisited neutral endpoint for supply");
    tick(state, 2);
    order(state, side, { type: "move", squadId: id, to: food });
    assert.equal(squad.supplied, true, "changing direction twice retains the same supply anchor");
    order(state, side, { type: "move", squadId: id, to: home });
    tick(state, 2);
    assert.equal(squad.moving, null);
    assert.equal(squad.hungry, 0);
    assert.equal(getBattleView(state, side).events.some(line => line.includes("补给中断")), false);
    walk(state, side, id, [food, `pass-${side}`, `camp-${side}`]);
    order(state, side, { type: "move", squadId: id, to: "center" });
    tick(state, 4);
    claim(state, opposite(side), [`pass-${side}`]);
    tick(state);
    assert.equal(squad.supplied, false);
    const hunger = squad.hungry;
    order(state, side, { type: "move", squadId: id, to: `camp-${side}` });
    assert.equal(squad.supplied, false, "a real cut remains cut after retreat");
    tick(state);
    assert.equal(squad.hungry, hunger + 1);
    assert.equal(getBattleView(state, side).events.filter(line => line.includes("补给中断")).length, 1);
  }
});

test('retreat across an economy tick consumes food from the last visited connected node', () => {
  for (const side of ['a', 'b']) {
    const state=battle(),id=`${side}1`,home=`home-${side}`,destination=`food-${side}`;
    const food=state.players[side].resources.food;
    order(state,side,{type:'move',squadId:id,to:destination});
    tick(state,8);
    order(state,side,{type:'move',squadId:id,to:home});
    tick(state,2);
    const squad=state.squads.find(s=>s.id===id);
    assert.equal(state.tick,10);
    assert.equal(squad.nodeId,home,'unvisited endpoint is not the supply anchor');
    assert.equal(squad.moving.from,destination);
    assert.equal(squad.supplied,true);
    assert.equal(state.players[side].resources.food,food-2,'60 supplied marching soldiers consume ceil(60/40), including on retreat');
    order(state,side,{type:'move',squadId:id,to:destination});
    order(state,side,{type:'move',squadId:id,to:home});
    assert.equal(state.players[side].resources.food,food-2,'direction changes do not charge or refund food');
    tick(state,10);
    assert.equal(state.players[side].resources.food,food-4,'arrived home continues ordinary upkeep');
  }
});
test('a disconnected retreat origin does not consume food through the unvisited connected endpoint', () => {
  const state=battle(),squad=place(state,'a1','camp-a');
  claim(state,'a',['food-a','pass-a','camp-a']);
  order(state,'a',{type:'move',squadId:'a1',to:'pass-a'});tick(state,8);
  state.nodes['camp-a'].owner='b'; // explicit supply-cut unit fixture
  const before=state.players.a.resources.food;
  order(state,'a',{type:'move',squadId:'a1',to:'camp-a'});tick(state,2);
  assert.equal(squad.supplied,false);
  assert.equal(squad.nodeId,'camp-a');
  assert.equal(squad.moving.from,'pass-a');
  const harvest=12+state.players.a.buildings.farm*2;
  assert.equal(state.players.a.resources.food,before+harvest,'disconnected soldiers do not draw from a still-connected but unvisited endpoint');
});

test("split/merge conserve units, reuse only free slots, reject full slots and non-colocated merges", () => {
  const state = battle();
  order(state, "a", {
    type: "split",
    squadId: "a1",
    unit: "militia",
    count: 10,
  });
  order(state, "a", {
    type: "split",
    squadId: "a1",
    unit: "militia",
    count: 20,
  });
  assert.deepEqual(
    state.squads.filter((squad) => squad.side === "a").map((squad) => squad.id),
    ["a1", "a2", "a3"],
  );
  assert.equal(total(state, "a"), 60);
  rejects(state, "a", {
    type: "split",
    squadId: "a1",
    unit: "militia",
    count: 1,
  });
  rejects(state, "a", {
    type: "recruit",
    unit: "militia",
    count: 1,
    nodeId: "home-a",
  });
  order(state, "a", { type: "merge", squadId: "a2", targetId: "a3" });
  assert.equal(
    state.squads.find((squad) => squad.id === "a3").units.militia,
    30,
  );
  rejects(state, "a", { type: "merge", squadId: "a2", targetId: "a3" });
  order(state, "a", {
    type: "split",
    squadId: "a1",
    unit: "militia",
    count: 2,
  });
  assert.equal(
    state.squads.find((squad) => squad.id === "a2").units.militia,
    2,
  );
  walk(state, "a", "a2", ["food-a"]);
  rejects(state, "a", { type: "merge", squadId: "a2", targetId: "a3" });
  assert.equal(total(state, "a"), 60);
});

test("recruitment pays every M1 resource, checks unlocks, capacity, own connected camps, no funds", () => {
  for (const unit of UNITS) {
    const state = battle();
    const before = clone(state.players.a.resources);
    order(state, "a", {
      type: "recruit",
      unit: unit.id,
      count: 2,
      nodeId: "home-a",
    });
    for (const key of RESOURCE_KEYS)
      assert.equal(
        state.players.a.resources[key],
        before[key] - 2 * (unit.cost[key] || 0),
      );
    assert.equal(
      state.squads.find((squad) => squad.id === "a2").units[unit.id],
      2,
    );
    const unavailable = battle();
    unavailable.players.a.buildings[
      {
        militia: "barracks",
        archer: "archery",
        cavalry: "stable",
        siege: "workshop",
      }[unit.id]
    ] = 0;
    rejects(unavailable, "a", {
      type: "recruit",
      unit: unit.id,
      count: 1,
      nodeId: "home-a",
    });
  }
  const state = battle();
  state.players.a.resources.gold = 0;
  rejects(state, "a", {
    type: "recruit",
    unit: "militia",
    count: 1,
    nodeId: "home-a",
  });
  const capacity = battle(input({ militia: 400 }));
  rejects(capacity, "a", {
    type: "recruit",
    unit: "militia",
    count: 1,
    nodeId: "home-a",
  });
  const camp = battle();
  walk(camp, "a", "a1", ["food-a", "pass-a", "camp-a"]);
  order(camp, "a", {
    type: "recruit",
    unit: "archer",
    count: 2,
    nodeId: "camp-a",
  });
  rejects(camp, "a", {
    type: "recruit",
    unit: "militia",
    count: 1,
    nodeId: "food-a",
  });
  camp.nodes["pass-a"].owner = "b";
  rejects(camp, "a", {
    type: "recruit",
    unit: "militia",
    count: 1,
    nodeId: "camp-a",
  });
});

test("connected neutral captures settle supplied without a false cutoff warning or hunger", () => {
  const state = battle();
  for (const side of ["a", "b"]) {
    for (const node of ["food", "pass", "tower", "pass", "camp"]) {
      walk(state, side, `${side}1`, [`${node}-${side}`]);
      const squad = state.squads.find((entry) => entry.id === `${side}1`);
      assert.equal(squad.supplied, true);
      assert.equal(squad.hungry, 0, "same-tick restored supply clears hunger");
      assert.equal(
        getBattleView(state, side).events.some((line) => line.includes("补给中断")),
        false,
        "arrival and capture must not report a cutoff absent from final state",
      );
    }
  }
});

test("cut supply disables remote camp, warns first, then attrits; connected camp halves upkeep only", () => {
  const state = battle();
  walk(state, "a", "a1", ["food-a", "pass-a", "camp-a"]);
  const original = total(state, "a");
  assert.equal(state.squads[0].supplied, true);
  const food = state.players.a.resources.food;
  state.nodes["food-a"].stock = 0;
  tick(state, 10);
  assert.equal(state.players.a.resources.food, food - 1);
  const warnings = () => getBattleView(state, "a").events.filter((line) => line.includes("补给中断"));
  assert.equal(warnings().length, 0);
  claim(state, "b", ["pass-a"]);
  advanceBattle(state);
  assert.equal(state.squads[0].supplied, false);
  assert.equal(warnings().length, 1, "genuine cutoff warns on its first tick");
  assert.ok(warnings()[0].includes("30秒起"));
  tick(state, 28);
  assert.equal(warnings().length, 1, "continuous cutoff does not repeat the warning");
  assert.equal(total(state, "a"), original);
  tick(state);
  assert.ok(total(state, "a") < original);
  order(state, "a", {
    type: "split",
    squadId: "a1",
    unit: "militia",
    count: 10,
  });
  assert.equal(state.squads.find((squad) => squad.id === "a2").hungry, 30);
  order(state, "a", { type: "merge", squadId: "a2", targetId: "a1" });
  assert.equal(state.squads[0].hungry, 30);
  claim(state, "a", ["pass-a"]);
  tick(state);
  assert.equal(state.squads[0].supplied, true);
  assert.equal(state.squads[0].hungry, 0);
  claim(state, "b", ["pass-a"]);
  tick(state);
  assert.equal(warnings().length, 2, "a fresh cutoff warns after recovery");
});

test("food/iron harvesting is finite, capped, tech/policy affect rate not stock, capture never pays", () => {
  const state = battle();
  order(state, "a", {
    type: "split",
    squadId: "a1",
    unit: "militia",
    count: 10,
  });
  walk(state, "a", "a1", ["food-a"]);
  walk(state, "a", "a2", ["iron-a"]);
  const initialIron = state.players.a.resources.iron;
  const remainingIron = state.nodes["iron-a"].stock;
  tick(state, 600);
  assert.equal(state.nodes["food-a"].stock, 0);
  assert.equal(state.nodes["iron-a"].stock, 0);
  assert.equal(state.players.a.resources.iron, initialIron + remainingIron);
  const depletedIron = state.players.a.resources.iron;
  state.nodes["iron-a"].owner = "b";
  tick(state);
  assert.equal(state.nodes["iron-a"].owner, "a");
  assert.equal(state.nodes["iron-a"].stock, 0);
  assert.equal(state.players.a.resources.iron, depletedIron);
  const capped = battle();
  claim(capped, "a", ["iron-a"]);
  capped.players.a.resources.iron = 9999;
  tick(capped, 10);
  assert.equal(capped.players.a.resources.iron, 10000);
  assert.equal(capped.nodes["iron-a"].stock, 799);
  tick(capped, 20);
  assert.equal(
    capped.nodes["iron-a"].stock,
    799,
    "full pool must not discard finite stock",
  );
  const low = battle();
  const high = battle();
  for (const entry of [low, high]) claim(entry, "a", ["iron-a"]);
  low.players.a.buildings.mine = 0;
  high.players.a.policies = { 0: "civil", 5: "civil" };
  tick(low, 10);
  tick(high, 10);
  assert.ok(high.players.a.resources.iron > low.players.a.resources.iron);
  assert.equal(
    high.players.a.resources.iron + high.nodes["iron-a"].stock,
    low.players.a.resources.iron + low.nodes["iron-a"].stock,
  );
});

test("fog reveals controlled neighbors/tower2 but no hidden owner, stock, army, resources or enemy events", () => {
  const state = battle(input(), input({ militia: 12, siege: 7 }));
  order(state, "b", { type: "split", squadId: "b1", unit: "siege", count: 2 });
  const view = getBattleView(state, "a");
  assert.deepEqual(
    Object.keys(view).sort(),
    [
      "version",
      "tick",
      "status",
      "winner",
      "reason",
      "side",
      "resources",
      "unlockedUnits",
      "scores",
      "squads",
      "nodes",
      "events",
      "timeLimit",
    ].sort(),
  );
  assert.equal(view.squads.length, 1);
  assert.equal(view.squads[0].side, "a");
  for (const id of ["home-b", "iron-b", "food-b", "center"]) {
    assert.deepEqual(
      view.nodes.find((node) => node.id === id),
      { id, visible: false, owner: null, stock: null, homeHp: null },
    );
  }
  assert.equal(view.nodes.find((node) => node.id === "food-a").visible, true);
  assert.ok(!JSON.stringify(view).includes("b1"));
  assert.ok(!JSON.stringify(view).includes("players"));
  assert.deepEqual(view.events, []);
  const before = clone(state);
  view.resources.food = 0;
  view.scores.a = 999;
  view.squads[0].units.militia = 999;
  view.nodes[0].owner = "b";
  view.events.push("tampered");
  assert.deepEqual(state, before);
  claim(state, "a", ["tower-a"]);
  const tower = getBattleView(state, "a");
  assert.equal(tower.nodes.find((node) => node.id === "pass-b").visible, true);
  assert.equal(tower.nodes.find((node) => node.id === "food-b").visible, false);
  place(state, "b1", "camp-b");
  assert.ok(
    getBattleView(state, "a").squads.some((squad) => squad.id === "b1"),
  );
  order(state, "b", { type: "move", squadId: "b1", to: "ford-b" });
  assert.equal(
    getBattleView(state, "a").squads.some((squad) => squad.id === "b1"),
    false,
    "hidden endpoint must not leak route/army",
  );
  // The log writes a squad as the player reads it ("B1"), so its code is looked for either way.
  assert.equal(
    getBattleView(state, "a").events.some((line) => /b1/i.test(line)),
    false,
  );
  const own = getBattleView(state, "b");
  own.squads.find((squad) => squad.id === "b1").moving.remaining = 900;
  assert.notEqual(
    state.squads.find((squad) => squad.id === "b1").moving.remaining,
    900,
  );
  assert.throws(() => getBattleView(state, "spectator"));
});

test("opposing marches fight before crossing, remain on edge, can retreat; caller and array order do not bias losses", () => {
  function scenario(reverse) {
    const state = battle();
    place(state, "a1", "ford-a");
    place(state, "b1", "ford-b");
    claim(state, "a", ["iron-a", "ford-a"]);
    claim(state, "b", ["iron-b", "ford-b"]);
    for (const side of reverse ? ["b", "a"] : ["a", "b"])
      order(state, side, {
        type: "move",
        squadId: `${side}1`,
        to: `ford-${opposite(side)}`,
      });
    if (reverse) state.squads.reverse();
    tick(state, 10);
    assert.equal(total(state, "a"), total(state, "b"));
    assert.ok(total(state, "a") < 60);
    for (const squad of state.squads) {
      assert.ok(squad.moving);
      assert.equal(squad.nodeId, `ford-${squad.side}`);
    }
    return state;
  }
  const first = scenario(false);
  const reversed = scenario(true);
  assert.deepEqual(mechanicalSide(first, "a"), mechanicalSide(reversed, "a"));
  order(first, "a", { type: "move", squadId: "a1", to: "ford-a" });
  tick(first, 6);
  assert.equal(first.squads.find((squad) => squad.id === "a1").moving, null);
  assert.equal(
    first.squads.find((squad) => squad.id === "a1").nodeId,
    "ford-a",
  );
});

test("simultaneous arrivals stay contested and equal final blows kill both without a capture or firstcaller winner", () => {
  const poor = input(
    { militia: 1 },
    { resources: { food: 1, wood: 0, stone: 0, iron: 0, gold: 0 } },
  );
  const state = battle(poor, poor);
  place(state, "a1", "camp-a");
  place(state, "b1", "camp-b");
  order(state, "a", { type: "move", squadId: "a1", to: "center" });
  order(state, "b", { type: "move", squadId: "b1", to: "center" });
  tick(state, 12);
  assert.equal(state.nodes.center.owner, null);
  assert.equal(total(state, "a"), 1);
  assert.equal(total(state, "b"), 1);
  tick(state, 3);
  assert.equal(state.nodes.center.owner, null);
  assert.equal(state.squads.length, 0);
  assert.equal(state.status, "ended");
  assert.equal(state.winner, "draw");
  assert.equal(state.reason, "elimination");
});

test("terrain, tech and policy modify actual casualties; policy count not raw region number matters", () => {
  function losses(kind, own, technology = 0, policies = {}) {
    const state = battle(input(own), input({ militia: 300 }));
    const id = kind === "city" ? "center" : `${kind}-a`;
    place(state, "a1", id);
    place(state, "b1", id);
    state.nodes[id].owner = "a";
    for (const unit of UNITS)
      state.players.a.buildings[
        {
          militia: "barracks",
          archer: "archery",
          cavalry: "stable",
          siege: "workshop",
        }[unit.id]
      ] = technology;
    state.players.a.policies = policies;
    tick(state, 5);
    return 300 - total(state, "b");
  }
  assert.ok(
    losses("pass", { militia: 120 }) > losses("food", { militia: 120 }),
  );
  assert.ok(losses("ford", { archer: 120 }) > losses("food", { archer: 120 }));
  assert.ok(
    losses("food", { cavalry: 120 }) > losses("ford", { cavalry: 120 }),
  );
  assert.ok(losses("city", { siege: 60 }) > losses("food", { siege: 60 }));
  assert.ok(
    losses("food", { militia: 200 }, 6, { 0: "military", 1: "military" }) >
      losses("food", { militia: 200 }),
  );
  assert.equal(
    losses("food", { militia: 200 }, 2, { 0: "military" }),
    losses("food", { militia: 200 }, 2, { 5: "military" }),
  );
  const militia = battle(input({ militia: 20 }));
  const cavalry = battle(input({ cavalry: 20 }));
  const siege = battle(input({ siege: 20 }));
  for (const state of [militia, cavalry, siege])
    order(state, "a", { type: "move", squadId: "a1", to: "food-a" });
  assert.equal(cavalry.squads[0].moving.remaining, 8);
  assert.equal(militia.squads[0].moving.remaining, 12);
  assert.equal(siege.squads[0].moving.remaining, 16);
});

test("home wall exchanges and home destruction resolve simultaneously, siege outdamages militia", () => {
  function siegeRound(units) {
    const state = battle(input(units));
    place(state, "a1", "home-b");
    place(state, "b1", "home-a");
    tick(state, 5);
    return state;
  }
  const militia = siegeRound({ militia: 5 });
  const siege = siegeRound({ siege: 5 });
  assert.ok(siege.nodes["home-b"].homeHp < militia.nodes["home-b"].homeHp);
  assert.ok(
    siege.nodes["home-b"].homeHp > 0,
    "one small siege round wears rather than deletes walls",
  );
  const simultaneous = battle(input({ siege: 30 }), input({ siege: 30 }));
  place(simultaneous, "a1", "home-b");
  place(simultaneous, "b1", "home-a");
  tick(simultaneous, 5);
  assert.equal(simultaneous.nodes["home-a"].homeHp, 0);
  assert.equal(simultaneous.nodes["home-b"].homeHp, 0);
  assert.equal(simultaneous.winner, "draw");
  assert.equal(simultaneous.reason, "home");
});

test("score requires continuous control, no capture payout, contest suspends; reaching target ends", () => {
  const state = battle();
  place(state, "a1", "center");
  tick(state);
  assert.equal(state.scores.a, 0);
  assert.equal(state.nodes.center.capturedAt, 1);
  tick(state, 9);
  assert.equal(
    state.scores.a,
    0,
    "global tick10 is not ten seconds of control",
  );
  tick(state, 10);
  assert.equal(state.scores.a, 1);
  place(state, "b1", "center");
  tick(state, 10);
  assert.equal(state.scores.a, 1, "contested city cannot score");
  place(state, "b1", "home-b");
  state.nodes.center.owner = "b";
  tick(state);
  assert.equal(state.nodes.center.owner, "a");
  assert.equal(state.scores.a, 1, "recapture has no reward");
  state.scores.a = 99;
  tick(state, 20);
  assert.equal(state.winner, "a");
  assert.equal(state.reason, "score");
});

test("surrender/trusted termination is single-shot, terminal orders/ticks no-op; invalid termination atomic", () => {
  const state = battle();
  order(state, "b", { type: "surrender" });
  assert.equal(state.winner, "a");
  assert.equal(state.reason, "surrender");
  const before = clone(state);
  endBattle(state, "b", "disconnect");
  advanceBattle(state, 60);
  assert.deepEqual(state, before);
  rejects(state, "a", { type: "surrender" });
  for (const [winner, reason] of [
    ["c", "disconnect"],
    ["a", ""],
    ["draw", "x".repeat(161)],
  ]) {
    assert.throws(() => endBattle(state, winner, reason));
    assert.deepEqual(state, before);
  }
  const failed = battle();
  endBattle(failed, "draw", "server-restart");
  assert.equal(getBattleView(failed, "b").reason, "server-restart");
});

test("tick validation clamps to60, batched/single ticks agree and timeout compares objective scores", () => {
  const state = battle();
  for (const seconds of [
    -1,
    0.5,
    NaN,
    Infinity,
    "1",
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    const before = clone(state);
    assert.throws(() => advanceBattle(state, seconds));
    assert.deepEqual(state, before);
  }
  advanceBattle(state, 0);
  assert.equal(state.tick, 0);
  advanceBattle(state, 100000);
  assert.equal(state.tick, 60);
  const single = battle();
  for (let i = 0; i < 60; i++) advanceBattle(single);
  assert.deepEqual(state, single);
  state.scores.a = 7;
  tick(state, 1800);
  assert.equal(state.tick, 1800);
  assert.equal(state.winner, "a");
  assert.equal(state.reason, "timeout");
  const tie = battle();
  tick(tie, 1800);
  assert.equal(tie.winner, "draw");
  assert.equal(tie.reason, "timeout");
  const away = battle();
  away.scores.b = 7;
  tick(away, 1800);
  assert.equal(away.winner, "b");
});

test("no army and no possible recruitment ends; affordable or finite-future recruitment prevents false elimination", () => {
  const state = battle();
  state.squads = state.squads.filter((squad) => squad.side !== "a");
  tick(state);
  assert.equal(state.status, "playing");
  state.players.a.resources.food = 0;
  claim(state, "a", ["food-a"]);
  tick(state);
  assert.equal(
    state.status,
    "playing",
    "connected finite harvest can enable rebuilding",
  );
  state.nodes["food-a"].stock = 0;
  tick(state);
  assert.equal(state.winner, "b");
  assert.equal(state.reason, "elimination");
});

test("same inputs and mirrored normal command schedules have exact dual symmetry across movement, supply, combat, split, merge and recruit", () => {
  const left = battle(
    input({ militia: 80, archer: 40 }),
    input({ militia: 60, cavalry: 30 }),
  );
  const right = battle(
    input({ militia: 60, cavalry: 30 }),
    input({ militia: 80, archer: 40 }),
  );
  const actions = [
    [0, "a", { type: "split", squadId: "a1", unit: "archer", count: 20 }],
    [0, "b", { type: "split", squadId: "b1", unit: "cavalry", count: 10 }],
    [1, "a", { type: "move", squadId: "a1", to: "iron-a" }],
    [1, "b", { type: "move", squadId: "b1", to: "iron-b" }],
    [1, "a", { type: "move", squadId: "a2", to: "food-a" }],
    [1, "b", { type: "move", squadId: "b2", to: "food-b" }],
    [15, "a", { type: "move", squadId: "a1", to: "ford-a" }],
    [15, "b", { type: "move", squadId: "b1", to: "ford-b" }],
    [15, "a", { type: "move", squadId: "a2", to: "pass-a" }],
    [15, "b", { type: "move", squadId: "b2", to: "pass-b" }],
    [30, "a", { type: "move", squadId: "a1", to: "ford-b" }],
    [30, "b", { type: "move", squadId: "b1", to: "ford-a" }],
    [30, "a", { type: "move", squadId: "a2", to: "camp-a" }],
    [30, "b", { type: "move", squadId: "b2", to: "camp-b" }],
    [45, "a", { type: "recruit", unit: "archer", count: 3, nodeId: "camp-a" }],
    [45, "b", { type: "recruit", unit: "militia", count: 4, nodeId: "camp-b" }],
    [46, "a", { type: "merge", squadId: "a3", targetId: "a2" }],
    [46, "b", { type: "merge", squadId: "b3", targetId: "b2" }],
    [47, "a", { type: "move", squadId: "a2", to: "center" }],
    [47, "b", { type: "move", squadId: "b2", to: "center" }],
  ];
  for (let time = 0; time < 150; time++) {
    for (const [, side, command] of actions.filter(([at]) => at === time)) {
      order(left, side, command);
      order(right, opposite(side), mirroredCommand(command));
    }
    advanceBattle(left);
    advanceBattle(right);
    assert.deepEqual(
      mechanicalSide(left, "a"),
      mechanicalSide(right, "b", true),
    );
    assert.deepEqual(
      mechanicalSide(left, "b"),
      mechanicalSide(right, "a", true),
    );
  }
});

test("attrition happens before the sole capture pass; a dead last soldier cannot claim a point", () => {
  const state = battle(input({ militia: 1 }));
  const squad = place(state, "a1", "center");
  squad.hungry = 29;
  tick(state);
  assert.equal(
    state.squads.some((entry) => entry.id === "a1"),
    false,
  );
  assert.equal(state.nodes.center.owner, null);
  assert.equal(state.nodes.center.capturedAt, 0);
  assert.equal(state.scores.a, 0);
});

test("no-funds duplicate recruitment never adds free troops or silently overwrites existing slots", () => {
  const state = battle(
    input(
      { militia: 1 },
      {
        resources: { food: 15, wood: 5, stone: 0, iron: 0, gold: 8 },
      },
    ),
  );
  order(state, "a", {
    type: "recruit",
    unit: "militia",
    count: 1,
    nodeId: "home-a",
  });
  rejects(state, "a", {
    type: "recruit",
    unit: "militia",
    count: 1,
    nodeId: "home-a",
  });
  assert.equal(total(state, "a"), 2);
  assert.deepEqual(
    state.squads.filter((squad) => squad.side === "a").map((squad) => squad.id),
    ["a1", "a2"],
  );
  assert.equal(state.players.a.resources.food, 0);
});

test("events are bounded per side, hidden opponent actions do not fill own log", () => {
  const state = battle();
  for (let index = 0; index < 80; index++) {
    order(state, "b", { type: "move", squadId: "b1", to: "food-b" });
    order(state, "b", { type: "move", squadId: "b1", to: "home-b" });
  }
  assert.equal(state.events.b.length, BATTLE_RULES.eventLimit);
  assert.equal(getBattleView(state, "a").events.length, 0);
});

test("long deterministic mixed-command replay preserves bounds, rejection atomicity and termination", () => {
  let seed = 14551;
  const random = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  for (let run = 0; run < 6; run++) {
    const state = battle(
      input({ militia: 80, archer: 20, cavalry: 10, siege: 3 }),
      input({ militia: 80, archer: 20, cavalry: 10, siege: 3 }),
    );
    for (let time = 0; time < 1800 && state.status === "playing"; time++) {
      for (const side of ["a", "b"])
        if (random(3) === 0) {
          const own = state.squads.filter((squad) => squad.side === side);
          const squad = own[random(own.length)];
          let command;
          if (!squad)
            command = {
              type: "recruit",
              unit: "militia",
              count: 1,
              nodeId: `home-${side}`,
            };
          else {
            const neighbors = BATTLE_NODES.find(
              (node) => node.id === squad.nodeId,
            ).neighbors;
            const choices = [
              {
                type: "split",
                squadId: squad.id,
                unit: UNITS[random(4)].id,
                count: 1,
              },
              {
                type: "merge",
                squadId: squad.id,
                targetId: own[random(own.length)].id,
              },
              {
                type: "recruit",
                unit: UNITS[random(4)].id,
                count: 1,
                nodeId: squad.nodeId,
              },
              {
                type: "move",
                squadId: squad.id,
                to: squad.moving
                  ? random(5) === 0
                    ? squad.moving.from
                    : squad.moving.to
                  : neighbors[random(neighbors.length)],
              },
            ];
            command = choices[random(4)];
          }
          const before = clone(state);
          if (!submitOrder(state, side, command).ok)
            assert.deepEqual(state, before);
        }
      advanceBattle(state);
      for (const side of ["a", "b"]) {
        const own = state.squads.filter((squad) => squad.side === side);
        assert.ok(own.length <= 3);
        assert.equal(new Set(own.map((squad) => squad.id)).size, own.length);
        assert.ok(total(state, side) <= 400);
        for (const value of Object.values(state.players[side].resources))
          assert.ok(
            Number.isSafeInteger(value) && value >= 0 && value <= 10000,
          );
      }
      for (const squad of state.squads) {
        assert.ok(
          Object.values(squad.units).every(
            (n) => Number.isSafeInteger(n) && n >= 0,
          ),
        );
        if (squad.moving)
          assert.ok(
            squad.moving.remaining > 0 &&
              squad.moving.remaining <= squad.moving.total,
          );
      }
    }
    assert.equal(state.status, "ended");
  }
});

test("battle rules remain pure TypeScript with no engine, clocks, platform, randomness or I/O", async () => {
  const source = await readFile(
    new URL("../assets/Battle.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /from ['"](?:cc|node:|https?:|fs|crypto)/);
  assert.doesNotMatch(
    source,
    /\b(?:Date|setTimeout|setInterval|fetch|localStorage|window|document)\s*[.(]|Math\.random\s*\(/,
  );
});

test("complete normal-command score match from real M1 sealed archive/loadout, no fabricated win or archive deduction", () => {
  const sealed = sealArchive(
    completeCampaign({ route: "siege" }),
    "battle-proof",
  );
  const loadout = clone(emptyLoadout(sealed));
  loadout.army.archer = 10;
  loadout.resources.food = 600;
  assert.ok(sealed.army.archer >= 10 && sealed.resources.food >= 600);
  assert.equal(assessLoadout(sealed, loadout).ready, true);
  const selected = {
    army: loadout.army,
    resources: loadout.resources,
    buildings: sealed.buildings,
    policies: sealed.policies,
  };
  const before = clone(sealed);
  const state = battle(selected, selected);
  order(state, "a", { type: "split", squadId: "a1", unit: "archer", count: 2 });
  order(state, "a", { type: "merge", squadId: "a2", targetId: "a1" });
  walk(state, "a", "a1", ["food-a", "pass-a", "camp-a", "center"]);
  tick(state, 1100);
  assert.equal(state.status, "ended");
  assert.equal(state.winner, "a");
  assert.equal(state.reason, "score");
  assert.equal(state.scores.a, 100);
  assert.ok(state.tick > 1000 && state.tick < 1200);
  assert.deepEqual(sealed, before);
  assert.equal(state.nodes["home-b"].homeHp, 100);
  assert.ok(state.squads.some((squad) => squad.side === "b"));
});

test("complete normal-command home siege and mirrored home siege end identically without direct state writes", () => {
  function play(attacker) {
    const defender = opposite(attacker);
    const strong = input({ militia: 60, siege: 10 });
    const weak = input({ militia: 1 });
    const state =
      attacker === "a" ? battle(strong, weak) : battle(weak, strong);
    const squad = `${attacker}1`;
    // Defender takes its own food site; its surviving force keeps this a home,
    // rather than total-elimination, victory. Both armies use ordinary commands.
    walk(state, defender, `${defender}1`, [`food-${defender}`]);
    // Avoid center scoring: take the southern ford crossing and sever the enemy route.
    walk(state, attacker, squad, [
      `iron-${attacker}`,
      `ford-${attacker}`,
      `ford-${defender}`,
      `iron-${defender}`,
      `home-${defender}`,
    ]);
    tick(state, 300);
    assert.equal(state.winner, attacker);
    assert.equal(state.reason, "home");
    assert.equal(state.nodes[`home-${defender}`].homeHp, 0);
    return state;
  }
  const a = play("a");
  const b = play("b");
  assert.deepEqual(mechanicalSide(a, "a"), mechanicalSide(b, "b", true));
  assert.deepEqual(mechanicalSide(a, "b"), mechanicalSide(b, "a", true));
});

// The main battle page and the command panel are executed from source with drawing
// and network adapters only; this is not a Cocos or browser test. Every state below is
// reached by ordinary orders, and each control is compared with the authoritative result
// for the same command: an enabled control is always accepted, a disabled one never is.
async function battlePageMethods() {
  const source = await readFile(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
  const page = source.slice(source.indexOf('  private networkPage() {'), source.indexOf('  private battleOrders() {'))
    .replace('private networkPage()', 'function networkPage()');
  const map = source.slice(source.indexOf('  private battleMap() {'), source.indexOf('  private selectedArchive('))
    .replace('private battleMap()', 'function battleMap()');
  assert.ok(page.startsWith('  function networkPage() {') && map.startsWith('  function battleMap() {'));
  // The page asks the real helper whether the network reminder leaves room for its orders.
  const helper = source.match(/^  private networkReminder\(\) \{.*\}$/m)?.[0].replace('private networkReminder()', 'function networkReminder()') ?? '';
  // From 054: the page measures the plate under the strength of a place with the canvas of a browser: here with the widths measured for
  // the font the game is played in, as the harness gives it.
  const dependencies = { BATTLE_NODES, BATTLE_RULES, squadLabel, assessLoadout, ...battleStatus, W: 780, H: 1688,
    measureText: (text, size) => lineWidth(text, size, FONTS[0][1]), C: new Proxy({}, { get: () => '' }) };
  return new Function(...Object.keys(dependencies),
    `${stripTypeScriptTypes(helper)}\n${stripTypeScriptTypes(page)}\n${stripTypeScriptTypes(map)}\nreturn { networkPage, battleMap, networkReminder: typeof networkReminder === 'undefined' ? () => false : networkReminder };`)(...Object.values(dependencies));
}
function battlePage(methods, state, squadId, nodeId) {
  const buttons = new Map(), hits = [];
  const ctx = {
    online: true, modal: '', netError: '', roomCode: '', battleHelpPage: 0, renders: 0, orders: [],
    serverView: { room: { side: 'a', phase: 'playing', players: [], battle: getBattleView(state, 'a') } },
    state: { owned: {} }, profile: { loadouts: {} }, selectedArchive: () => undefined,
    selectedSquad: squadId, battleNode: nodeId, battleMap: methods.battleMap, battleReason: () => '',
    networkReminder: methods.networkReminder, netBusy: false,
    section: () => {}, rect: () => {}, castle: () => {}, text: () => {}, line: () => {}, circle: () => {},
    render: () => { ctx.renders++; },
    button: (id, label, x, y, w, h, run, style, enabled = true) => buttons.set(id, { label, enabled, run }),
    hit: (id, x, y, w, h, run) => hits.push({ id, run }),
    battleOrder: command => { ctx.orders.push(command); ctx.lastReply = submitOrder(clone(state), 'a', command); },
  };
  methods.networkPage.call(ctx);
  return { buttons, hits, ctx };
}
function commandStates() {
  const states = [];
  // Each recorded state is an independent snapshot reached by the orders above.
  const record = (name) => states.push([name, clone(state)]);
  const state = battle(input({ archer: 20, militia: 10 }), input());
  const settle = () => { while (state.squads.find(s => s.id === 'a1').moving) advanceBattle(state); };
  record('at home');
  order(state, 'a', { type: 'move', squadId: 'a1', to: 'food-a' }); record('marching');
  settle(); record('arrived');
  order(state, 'a', { type: 'split', squadId: 'a1', unit: 'archer', count: 5 }); record('two stationary squads');
  order(state, 'a', { type: 'move', squadId: 'a1', to: 'pass-a' }); record('one marching one stationary');
  settle();
  order(state, 'a', { type: 'split', squadId: 'a1', unit: 'militia', count: 5 }); record('three squads, slots full');
  order(state, 'a', { type: 'move', squadId: 'a3', to: 'tower-a' }); record('third squad marching');
  return states;
}
function wipedState() {
  // The defender is destroyed away from its home, so the match stays active with no
  // own squad left: the same situation as the one-soldier rebuilding scenario.
  const state = battle(input({ archer: 5 }), input());
  walk(state, 'a', 'a1', ['food-a']);
  walk(state, 'b', 'b1', ['iron-b', 'ford-b', 'camp-b', 'center', 'camp-a', 'pass-a', 'food-a']);
  tick(state, 60);
  assert.equal(state.squads.some(s => s.side === 'a'), false);
  assert.equal(state.status, 'playing');
  return state;
}

test('battle page move control agrees with authoritative move orders in every legal state', async () => {
  const methods = await battlePageMethods();
  const states = [...commandStates(), ['own army wiped out', wipedState()]];
  let compared = 0, offered = 0;
  for (const [name, state] of states) {
    const own = state.squads.filter(s => s.side === 'a');
    for (const selected of [...own.map(s => s.id), 'a9']) for (const node of BATTLE_NODES) {
      // A selection that no longer names an own squad falls back to the first one.
      const squadId = own.some(s => s.id === selected) ? selected : own[0]?.id || '';
      const { buttons, ctx } = battlePage(methods, state, selected, node.id);
      const button = buttons.get('battle-move');
      const command = { type: 'move', squadId, to: node.id };
      const reply = submitOrder(clone(state), 'a', command);
      assert.equal(button.enabled, reply.ok, `${name}: ${squadId} → ${node.id}`);
      assert.equal(ctx.orders.length, 0, 'drawing a control must not send an order');
      const squad = own.find(s => s.id === squadId);
      if (reply.ok) {
        offered++;
        assert.equal(button.label, squad.moving ? '撤回出发点' : '向目标行军', `${name}: ${node.id}`);
        button.run();
        assert.deepEqual(ctx.orders, [command]);
        assert.equal(ctx.lastReply.ok, true, JSON.stringify(command));
      } else {
        assert.notEqual(button.label, '向目标行军');
        assert.notEqual(button.label, '撤回出发点');
      }
      compared++;
    }
  }
  assert.equal(compared, 315);
  assert.equal(offered, 40);
  const wiped = states.at(-1)[1];
  const empty = battlePage(methods, wiped, 'a1', 'food-a');
  assert.equal(empty.ctx.selectedSquad, '');
  assert.equal(empty.buttons.get('battle-move').enabled, false);
  assert.equal(empty.buttons.get('battle-move').label, '请选择己方部队');
});

test('squad buttons and map targets change selection only; stale selection falls back', async () => {
  const methods = await battlePageMethods();
  const state = commandStates().find(([name]) => name === 'three squads, slots full')[1];
  const before = clone(state);
  const page = battlePage(methods, state, 'a2', 'home-a');
  assert.deepEqual([...page.buttons.keys()].filter(id => id.startsWith('squad:')).map(id => id.split(':')[1]), ['a1', 'a2', 'a3']);
  for (const [id, button] of page.buttons) {
    if (!id.startsWith('squad:')) continue;
    button.run();
    assert.equal(page.ctx.selectedSquad, id.split(':')[1]);
  }
  assert.deepEqual(page.hits.map(hit => hit.id.split(':')[1]).sort(), BATTLE_NODES.map(node => node.id).sort());
  for (const hit of page.hits) { hit.run(); assert.equal(page.ctx.battleNode, hit.id.split(':')[1]); }
  assert.equal(page.ctx.renders, 18);
  assert.equal(battlePage(methods, state, 'a9', 'home-a').ctx.selectedSquad, 'a1');
  assert.equal(page.ctx.orders.length, 0, 'selection never sends an order');
  assert.deepEqual(state, before, 'selection never changes the shared battle state');
});

test('panel split and merge controls agree with authoritative orders in every legal state', async () => {
  const states = commandStates();
  let compared = 0, offered = 0;
  for (const [name, state] of states) {
    const own = state.squads.filter(s => s.side === 'a');
    for (const selected of [...own.map(s => s.id), 'a9']) for (const unit of UNITS) {
      // A control's own submission mutates its state, so each comparison draws a copy.
      const { buttons, ctx } = await recruitmentPanel(clone(state), unit.id, 5, selected);
      const split = buttons.get('battle-split'), merge = buttons.get('battle-merge');
      const command = { type: 'split', squadId: selected, unit: unit.id, count: 5 };
      const reply = submitOrder(clone(state), 'a', command);
      assert.equal(split.enabled, reply.ok, `${name}: split ${selected} ${unit.id}`);
      assert.equal(ctx.lastOrder, undefined, 'drawing the panel must not send an order');
      if (reply.ok) {
        offered++;
        assert.equal(split.label, '分兵 5');
        split.run();
        assert.deepEqual(ctx.lastOrder, command);
        assert.equal(ctx.lastReply.ok, true);
      }
      const targets = own.filter(other => other.id !== selected &&
        submitOrder(clone(state), 'a', { type: 'merge', squadId: selected, targetId: other.id }).ok);
      assert.equal(merge.enabled, targets.length > 0, `${name}: merge ${selected}`);
      delete ctx.lastOrder;
      merge.run();
      if (targets.length) {
        assert.ok(targets.some(target => target.id === ctx.lastOrder?.targetId), `${name}: merge target`);
        assert.equal(ctx.lastReply.ok, true);
      } else {
        assert.equal(ctx.lastOrder, undefined, 'a disabled merge must not send an order');
        assert.equal(merge.label, '需同地停驻两队');
      }
      compared++;
    }
  }
  assert.equal(compared, 80);
  assert.equal(offered, 6);
  const find = name => states.find(([label]) => label === name)[1];
  const label = async (state, unit, squadId) => (await recruitmentPanel(clone(state), unit, 5, squadId)).buttons.get('battle-split');
  const pair = find('two stationary squads');
  assert.equal((await label(pair, 'archer', 'a1')).enabled, true);
  assert.equal((await label(pair, 'archer', 'a2')).label, '需保留原队兵员');
  assert.equal((await label(pair, 'cavalry', 'a1')).label, '骑兵不足5名');
  assert.equal((await label(find('marching'), 'archer', 'a1')).label, '行军中不可分兵');
  assert.equal((await label(find('three squads, slots full'), 'archer', 'a1')).label, '队伍已满');
  assert.equal((await label(pair, 'archer', 'a9')).label, '请选择部队');
  assert.equal((await recruitmentPanel(clone(pair), 'archer', 5, 'a1')).buttons.get('battle-merge').label, '合并同地部队');
  assert.equal((await recruitmentPanel(clone(find('one marching one stationary')), 'archer', 5, 'a1')).buttons.get('battle-merge').enabled, false);
});
test("the answer to an order and the log name squads as the buttons do, and say which side took a place", () => {
  const last = (state, side) => getBattleView(state, side).events.at(-1);
  const telling = (state, side) =>
    getBattleView(state, side).events.filter((line) =>
      line.includes("占领"),
    );
  const state = battle();
  assert.equal(
    order(state, "a", { type: "move", squadId: "a1", to: "food-a" }).message,
    "A1前往西稻原。",
  );
  assert.equal(
    order(state, "a", { type: "move", squadId: "a1", to: "home-a" }).message,
    "A1撤回西本营。",
  );
  assert.equal(
    order(state, "a", {
      type: "split",
      squadId: "a1",
      unit: "militia",
      count: 5,
    }).message,
    "A1拆分出A2。",
  );
  assert.equal(
    order(state, "a", { type: "merge", squadId: "a2", targetId: "a1" })
      .message,
    "A2并入A1。",
  );
  assert.equal(
    order(state, "a", {
      type: "recruit",
      unit: "militia",
      count: 5,
      nodeId: "home-a",
    }).message,
    "西本营招募5乡勇，编为A2。",
  );
  // Every answer is in the log as well, where the map shows its last line.
  assert.deepEqual(getBattleView(state, "a").events, [
    "0秒 · A1前往西稻原。",
    "0秒 · A1撤回西本营。",
    "0秒 · A1拆分出A2。",
    "0秒 · A2并入A1。",
    "0秒 · 西本营招募5乡勇，编为A2。",
  ]);
  assert.deepEqual(getBattleView(state, "b").events, []);
  order(state, "a", { type: "move", squadId: "a1", to: "food-a" });
  tick(state, 120);
  assert.equal(
    state.squads.find((squad) => squad.id === "a1").nodeId,
    "food-a",
    "the squad has arrived",
  );
  assert.deepEqual(
    getBattleView(state, "a")
      .events.slice(5)
      .map((line) => line.replace(/^\d+秒/, "N秒")),
    ["N秒 · A1前往西稻原。", "N秒 · A1抵达西稻原。", "N秒 · 我方占领西稻原。"],
  );
  // A place taken is told to each side as its own doing or the other side's, and not at all
  // to a side that cannot see the place.
  const taken = battle();
  place(taken, "a1", "camp-a");
  place(taken, "b1", "center");
  advanceBattle(taken);
  assert.deepEqual(telling(taken, "a"), [
    "1秒 · 我方占领西前营。",
    "1秒 · 敌方占领山河中城。",
  ]);
  assert.deepEqual(telling(taken, "b"), [
    "1秒 · 敌方占领西前营。",
    "1秒 · 我方占领山河中城。",
  ]);
  place(taken, "b1", "home-b");
  place(taken, "a1", "center");
  advanceBattle(taken);
  assert.equal(last(taken, "a"), "2秒 · 我方占领山河中城。");
  assert.equal(last(taken, "b"), "2秒 · 敌方占领山河中城。");
  const unseen = battle();
  place(unseen, "b1", "food-b");
  advanceBattle(unseen);
  assert.deepEqual(telling(unseen, "b"), ["1秒 · 我方占领东稻原。"]);
  assert.deepEqual(getBattleView(unseen, "a").events, []);
  // A squad lost and a supply cut are named the same way.
  const cut = battle(input({ militia: 60 }), input({ militia: 400 }));
  order(cut, "a", {
    type: "split",
    squadId: "a1",
    unit: "militia",
    count: 5,
  });
  place(cut, "a2", "camp-a");
  place(cut, "b1", "camp-a");
  tick(cut, 6);
  assert.equal(last(cut, "a"), "5秒 · A2已全军覆没。");
  assert.equal(
    getBattleView(cut, "a").events.some((line) =>
      line.endsWith("A2补给中断，战力降；30秒起损耗。"),
    ),
    true,
  );
  // The end is told to each side as its own result.
  const over = battle();
  endBattle(over, "a", "surrender");
  assert.deepEqual([last(over, "a"), last(over, "b")], [
    "0秒 · 战斗结束：我方获胜。",
    "0秒 · 战斗结束：我方落败。",
  ]);
  const drawn = battle();
  endBattle(drawn, "draw", "timeout");
  assert.deepEqual([last(drawn, "a"), last(drawn, "b")], [
    "0秒 · 战斗结束：平局。",
    "0秒 · 战斗结束：平局。",
  ]);
});
