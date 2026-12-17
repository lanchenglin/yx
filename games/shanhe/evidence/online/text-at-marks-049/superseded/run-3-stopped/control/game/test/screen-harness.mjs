// Screen recorder for the node tests. It runs the real drawing code of the game script —
// pages, header, footer, dialogs, the online screens and the archive editor — with only
// the drawing and engine parts replaced by recorders, and gives back every control, text
// box and rectangle a screen registers. Tests and reports build on it; nothing here
// decides what is right.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import * as rules from '../assets/Rules.ts';
import { BATTLE_RULES, BATTLE_NODES, createBattle, submitOrder, advanceBattle, getBattleView, squadLabel } from '../assets/Battle.ts';
import { homeStatus, ownSquadStatus, battleRecruitReason, foeAwayNotice } from '../assets/BattleStatus.ts';
import { loadoutLockReason } from '../assets/NetworkClient.ts';
import { emptyLoadout, assessLoadout, setLoadoutAmount, EXPEDITION_RULES, sealArchive, validateLoadout } from '../assets/Archives.ts';
import { completeCampaign } from './campaign-helper.mjs';
import { lineWidth, FONTS } from './font-widths.mjs';

// Every screen — campaign pages, footer, dialogs, the archive editor and the online
// screens — is drawn with fixed 780x1688 coordinates. These tests run the real drawing
// code in ordinary game states and read back the controls it registers, so a small or
// overlapping target fails here before a 25 minute browser run. They never replace what
// the browser checks with real input.
export const SCALE = 640 / 1688; // SHOW_ALL scale of the smallest supported viewport
export const MINIMUM = 44 / SCALE; // 116.07 design pixels
export const FEEDBACK_TOP = 1320; // lowest band where toast, save and network feedback are painted
export const ARCHIVE_FEEDBACK_TOP = 1218; // archive views keep feedback between guidance and actions
export const FOOTER_TOP = 1442; // the footer buttons start here on every page
const COLORS = Object.fromEntries(['bg', 'paper', 'ink', 'muted', 'line', 'green', 'owned', 'deep', 'mint', 'gold', 'light', 'red', 'sand', 'grass', 'hill', 'river'].map(key => [key, `#${key}`]));
export const RESOURCE_NAMES = { food: '粮食', wood: '木材', stone: '石料', iron: '铁锭', gold: '银两' };
const KINDS = { bandit: '山寨', village: '村镇', mine: '矿区', pass: '关隘', city: '州城', fort: '要塞', capital: '帝都' };
const TACTICS = [{ id: 'steady', name: '稳扎稳打', note: '均衡推进' }, { id: 'assault', name: '正面强攻', note: '高攻高损' }, { id: 'ambush', name: '迂回奇袭', note: '骑兵机动' }];
const format = value => Math.floor(value).toLocaleString('en-US');
const short = value => value >= 10000 ? `${(value / 1000).toFixed(1)}k` : format(value);
export const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const inside = (a, b) => a.x >= b.x && a.x + a.w <= b.x + b.w && a.y >= b.y && a.y + a.h <= b.y + b.h;
export const overlapSize = (a, b) => ({ w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) });

const source = await readFile(new URL('../assets/ShanheGame.ts', import.meta.url), 'utf8');
// The screen code is everything from render() up to the read-only snapshot: pages, header,
// footer, dialogs, the online screens and the archive editor.
const start = source.indexOf('  private render() {'), end = source.indexOf('  getSnapshot() {');
assert.ok(start > 0 && end > start, 'screen code found in the game script');
const block = source.slice(start, end);
// Four screen helpers sit outside the screen code: the network reminder above render(), the
// cost list next to it, the reason a battle ended and where a text of two lines breaks (atMarks).
// They are brought in by their lines so a script without them still loads here and fails inside
// the tests that need them; cost lists are printed with real names and amounts, as a player reads
// them, and the reason is the real one the page shows, not a stand-in. The first two are one line
// each; the others are several, taken whole from their signature to the line that closes them.
const lines = source.split('\n');
const helpers = lines.filter(line => /^  private (networkReminder|costs)\(/.test(line)).join('\n')
  + (source.match(/  private battleReason\([\s\S]*?\n  \}\n/) ?? [''])[0]
  + (source.match(/  private atMarks\([\s\S]*?\n  \}\n/) ?? [''])[0];
for (const mark of ['  private header() {', '  private footer() {', '  private dialog() {', '  private networkPage() {', '  private codeInput(',
  '  private battleMap() {', '  private archives() {', '  private ledgerDialog() {', '  private policyDialog() {']) {
  assert.ok(block.includes(mark), `${mark.trim()} is inside the screen code`);
}
const canvas = source.match(/const W = (\d+), H = (\d+);\nconst ORDER_PANEL_HEIGHT = (\d+), ORDER_FEEDBACK_Y = (\d+);/);
assert.ok(canvas, 'canvas and order panel constants found in the game script');
export const [WIDTH, HEIGHT, ORDER_PANEL_HEIGHT, ORDER_FEEDBACK_Y] = canvas.slice(1).map(Number);
const colorNames = [...source.match(/const C = \{([^}]*)\}/)[1].matchAll(/(\w+):/g)].map(match => match[1]);
for (const key of colorNames) assert.ok(COLORS[key], `recorder knows the colour ${key}`);
// Engine classes the room code field creates; only recorded, never laid out.
class Transform { setContentSize(width, height) { this.size = [width, height]; } setAnchorPoint() {} }
class TextLabel {
  static HorizontalAlign = { CENTER: 1, LEFT: 0, RIGHT: 2 }; static VerticalAlign = { CENTER: 1 }; static Overflow = { SHRINK: 2 };
}
class RoomCodeBox { static InputMode = { SINGLE_LINE: 0 }; }
class TestNode {
  constructor(name) { this.name = name; this.children = []; this.active = true; this.layer = 0; this.isValid = true; this.handlers = []; }
  addChild(child) { this.children.push(child); }
  destroy() { this.destroyed = true; }
  setPosition() {}
  addComponent(Type) { const part = new Type(); part.node = this; return part; }
  on(event, handler) { this.handlers.push({ event, handler }); }
}
const dependencies = { ...rules, BATTLE_NODES, BATTLE_RULES, squadLabel, homeStatus, ownSquadStatus, battleRecruitReason, foeAwayNotice, loadoutLockReason,
  emptyLoadout, assessLoadout, setLoadoutAmount, EXPEDITION_RULES,
  // The page measures a text with the canvas of a browser in the font it draws in: here with the widths
  // measured for that font, Noto Sans SC, the first of FONTS.
  measureText: (text, size) => lineWidth(text, size, FONTS[0][1]),
  Node: TestNode, UITransform: Transform, Label: TextLabel, EditBox: RoomCodeBox,
  W: WIDTH, H: HEIGHT, C: COLORS, ORDER_PANEL_HEIGHT, ORDER_FEEDBACK_Y, RESOURCE_NAMES, KIND_NAMES: KINDS, TACTICS, f: format, short };
// The methods stay a class; only the types are stripped. Its prototype is mixed into the
// recorder below, so every screen runs unchanged next to stand-ins for what it draws.
const screens = `${stripTypeScriptTypes(`class Screens {\n${helpers}\n${block}}`)}\nreturn Screens.prototype;`; // the stripper takes no top-level return
const prototype = new Function(...Object.keys(dependencies), screens)(...Object.values(dependencies));
// Class methods are not enumerable; list them by name so the recorder can take each one.
const pages = Object.fromEntries(Object.getOwnPropertyNames(prototype).filter(name => name !== 'constructor').map(name => [name, prototype[name]]));
export // The game's own rule for a label's line height, taken from its text helper; the text
// report needs it to tell the size a player sees from the size written in the source.
const lineRule = source.match(/private lineHeight\(size: number, h: number\) \{([\s\S]*?)\n  \}/);
export const lineHeightOf = lineRule ? new Function('size', 'h', lineRule[1]) : (size => Math.ceil(size * 1.4));
// Every label must take its line height from that rule, with its own box height.
export const lineHeightAssignments = () => [...source.matchAll(/\.lineHeight = ([^;]+);/g)].map(match => match[1]);
export const clone = value => structuredClone(value);

// Ordinary states reached by the M1-tested route with rule actions only.
export const snapshots = (() => {
  let firstRegion, beforeFinal, opened, fourthRegion;
  const won = completeCampaign({ route: 'siege', observe(state) {
    const owned = Object.keys(state.owned).length;
    if (owned === 1 && !opened) opened = clone(state);
    if (owned === 7) firstRegion = clone(state);
    if (owned === 41) beforeFinal = clone(state);
  }, after(state, site) { if (site.region === 3 && !fourthRegion) fourthRegion = clone(state); } });
  // fourthRegion: after the first capture of the fourth region — the report of a battle whose loot has amounts
  // of three digits, on the map of that region.
  return { start: rules.newGame(4242), opened, firstRegion, fourthRegion, beforeFinal, won };
})();
// A defeat report needs a lost battle. The campaign is the ordinary route's; the small army
// is a display fixture and the battle itself is the real rule action.
export function lostBattle() {
  const state = clone(snapshots.firstRegion);
  state.army = { militia: 1, archer: 0, cavalry: 0, siege: 0 };
  assert.equal(rules.attackReason(state, 'r2-bandit'), '');
  assert.equal(rules.attack(state, 'r2-bandit', 'steady').ok, true);
  assert.equal(state.lastBattle.won, false, 'fixture loses the battle');
  return state;
}
// A sealed archive with a saved, affordable loadout, as a finished server campaign holds it.
export const sealed = sealArchive(snapshots.won, 'siege');
export const readyLoadout = (() => {
  const draft = clone(emptyLoadout(sealed));
  Object.assign(draft.army, { archer: 5 }); Object.assign(draft.resources, { food: 100 });
  const loadout = validateLoadout(sealed, draft);
  assert.equal(assessLoadout(sealed, loadout).ready, true, 'fixture loadout is ready');
  return loadout;
})();
// A match in progress: both sides have marched, side a has split a second squad and is
// still on the road to the centre when the screens are drawn. Orders and ticks are the
// real rule actions.
export function matchFixture() {
  const expedition = values => ({
    army: Object.assign(Object.fromEntries(rules.UNITS.map(unit => [unit.id, 0])), values),
    resources: { food: 3000, wood: 3000, stone: 100, iron: 3000, gold: 3000 },
    buildings: Object.fromEntries(rules.BUILDINGS.map(building => [building.id, 4])), policies: {} });
  const state = createBattle(expedition({ militia: 60, archer: 20 }), expedition({ militia: 40, siege: 10 }));
  const order = (side, command) => assert.equal(submitOrder(state, side, command).ok, true, JSON.stringify(command));
  const marching = () => ['a', 'b'].some(side => getBattleView(state, side).squads.some(squad => squad.moving));
  const arrive = () => { for (let seconds = 0; seconds < 600 && marching(); seconds++) advanceBattle(state, 1); assert.equal(marching(), false); };
  order('a', { type: 'split', squadId: 'a1', unit: 'archer', count: 5 });
  for (const to of ['food-a', 'pass-a', 'camp-a']) { order('a', { type: 'move', squadId: 'a1', to }); arrive(); }
  order('b', { type: 'split', squadId: 'b1', unit: 'militia', count: 10 });
  for (const to of ['iron-b', 'ford-b', 'camp-b']) { order('b', { type: 'move', squadId: 'b1', to }); arrive(); }
  order('a', { type: 'move', squadId: 'a1', to: 'center' });
  advanceBattle(state, 2);
  const players = [{ side: 'a', ready: true, connected: true }, { side: 'b', ready: true, connected: true }];
  const room = side => ({ code: 'QINGHE', side, phase: 'playing', players, battle: getBattleView(state, side) });
  assert.equal(room('a').battle.squads.find(squad => squad.id === 'a1').moving !== null, true, 'fixture squad is marching');
  return room;
}
// Nearly the fullest a place can be under the rules: side a's whole army of 400 in three
// squads, side b's 350 in one. The splits are real orders; only where the squads then stand
// is set by hand. "centre" stacks both sides on one place, "apart" puts all of side a on its
// camp and all of side b on the centre (an enemy in sight with none of ours there), "home"
// leaves both at home, out of each other's sight.
export function crowdedFixture(standing = 'centre') {
  const expedition = militia => ({
    army: Object.assign(Object.fromEntries(rules.UNITS.map(unit => [unit.id, 0])), { militia }),
    resources: { food: 3000, wood: 3000, stone: 100, iron: 3000, gold: 3000 },
    buildings: Object.fromEntries(rules.BUILDINGS.map(building => [building.id, 4])), policies: {} });
  const state = createBattle(expedition(400), expedition(350));
  for (let count = 0; count < 2; count++) assert.equal(submitOrder(state, 'a', { type: 'split', squadId: 'a1', unit: 'militia', count: 100 }).ok, true);
  const [ours, theirs] = { centre: ['center', 'center'], apart: ['camp-a', 'center'], home: ['home-a', 'home-b'] }[standing];
  for (const squad of state.squads) squad.nodeId = squad.side === 'a' ? ours : theirs;
  const players = [{ side: 'a', ready: true, connected: true }, { side: 'b', ready: true, connected: true }];
  const room = side => ({ code: 'QINGHE', side, phase: 'playing', players, battle: getBattleView(state, side) });
  const strength = squad => Object.values(squad.units).reduce((sum, count) => sum + count, 0);
  const seen = side => room(side).battle.squads.map(squad => `${squad.id}:${strength(squad)}@${squad.nodeId}`).sort();
  const expected = ['a1:200@' + ours, 'a2:100@' + ours, 'a3:100@' + ours].concat(standing === 'home' ? [] : ['b1:350@' + theirs]);
  assert.deepEqual(seen('a'), expected, 'side a sees what stands there');
  assert.deepEqual(seen('b'), standing === 'home' ? ['b1:350@home-b'] : expected, 'side b sees what stands there');
  return room;
}
export function finishedFixture(side = 'a') {
  const expedition = { army: Object.fromEntries(rules.UNITS.map(unit => [unit.id, unit.id === 'militia' ? 60 : 0])),
    resources: { food: 3000, wood: 3000, stone: 100, iron: 3000, gold: 3000 },
    buildings: Object.fromEntries(rules.BUILDINGS.map(building => [building.id, 4])), policies: {} };
  const state = createBattle(expedition, { ...expedition, army: { ...expedition.army, militia: 40 } });
  assert.equal(submitOrder(state, 'b', { type: 'surrender' }).ok, true);
  const battle = getBattleView(state, 'a');
  assert.equal(battle.status, 'ended', 'fixture match is over');
  return getBattleView(state, side);
}

// Everything a screen may call is either the real function above or a recorder.
export function screen(state = snapshots.start, setup = {}) {
  const controls = new Map(), labels = new Map(), texts = [], rectangles = [], actions = [], switches = [], saved = [], retried = [], sent = [];
  const ctx = {
    state: clone(state), tab: 'home', selected: 'farm', region: 0, siteId: 'r1-bandit', tactic: 'steady', hits: [], root: null, ready: true,
    online: false, serverView: null, saveError: '', toast: '', toastTime: 0, netError: '', netBusy: false, busy: null, paused: false, modal: '', auto: false,
    profile: { archives: [], loadouts: {} }, profileDurable: false, unreadable: false, chroniclePage: 'regions', policyChoice: 'civil', ledgerRegion: -1,
    battleHelpPage: 0, archiveIndex: 0, archiveView: 'summary', draftPage: 'army', draft: null, editingCode: false, roomCode: '',
    selectedSquad: 'a1', battleNode: 'center', battleUnit: 'militia', battleRecruitCount: 5,
    windowSmall: false, windowDismissed: false,
    clock: 0, node: { layer: 0, addChild() {} }, layer: { addChild() {} }, currentLayer: 'Page',
    g: new Proxy({}, { get: (target, key) => (typeof key === 'string' && ['fillColor', 'strokeColor', 'lineWidth'].includes(key) ? '' : () => {}) }),
    color: value => value,
    doAction(work, notify = true, command) {
      const result = work();
      actions.push({ notify, command, ok: result.ok, message: result.message });
      if (notify || !result.ok) { ctx.toast = result.message; ctx.toastTime = 3.5; }
      return result;
    },
    switchTab: id => { switches.push(id); ctx.tab = id; },
    notice: message => { ctx.toast = message; ctx.toastTime = 3.5; },
    sendServer: async command => { sent.push(command); return true; }, retryServer: async () => { retried.push(true); }, connectOnline: async () => { sent.push('connect'); },
    persist: () => { saved.push('persist'); }, scheduleOnce() {},
    storage: { saveCampaign: () => ({ ok: true, profile: { archives: [] } }), saveLoadout: () => ({ ok: true, profile: { archives: [] } }),
      startNewCampaign: () => ({ ok: true, profile: { archives: [], active: { state: rules.newGame(7) } } }),
      selectArchive: () => ({ ok: true, profile: { archives: [sealed], loadouts: { [sealed.id]: readyLoadout }, selectedArchiveId: sealed.id } }) },
    rect: (x, y, w, h) => rectangles.push({ x, y, w, h, layer: ctx.currentLayer }),
    line() {}, circle() {}, poly() {},
    text: (value, x, y, size, color, w, align, h = size * 1.5) => { texts.push({ value, x, y, w, h, size, color, lineHeight: lineHeightOf(size, h), layer: ctx.currentLayer }); },
    makeLayer: name => { ctx.currentLayer = name; },
    button: (id, label, x, y, w, h, run, style, enabled = true) => {
      labels.set(id, label); ctx.hits.push({ id, x, y, w, h, run, enabled });
    },
    hit: (id, x, y, w, h, run) => { ctx.hits.push({ id, x, y, w, h, run, enabled: true }); },
  };
  Object.assign(ctx, pages, setup);
  const view = { ctx, controls, texts, rectangles, actions, switches, saved, retried, sent,
    draw() {
      controls.clear(); texts.length = 0; rectangles.length = 0; ctx.hits = []; ctx.currentLayer = 'Page';
      pages.render.call(ctx);
      // The live hit list is the truth: an overlay clears it, so page actions behind a dialog are gone.
      for (const entry of ctx.hits) controls.set(entry.id, { ...entry, label: labels.get(entry.id) });
      return view;
    } };
  return view.draw();
}
// The server mode as applyServer leaves it: the view's archives and loadouts are the profile.
export function online(state = snapshots.won, { room = null, archives = [sealed], ...setup } = {}) {
  const loadouts = Object.fromEntries(archives.map(archive => [archive.id, readyLoadout]));
  const serverView = { playerId: 'player-test', revision: 1, campaign: clone(state), archives, loadouts, selectedArchiveId: archives.at(-1)?.id, room, verifiedCampaigns: [], identity: 'localhost-demo' };
  return screen(state, { online: true, serverView, profileDurable: true,
    profile: { version: 1, active: { campaignId: `server-${serverView.playerId}`, state: serverView.campaign }, archives, loadouts, selectedArchiveId: serverView.selectedArchiveId }, ...setup });
}
// A control's short side on the smallest supported viewport, in CSS pixels.
export const cssSize = control => Math.round(Math.min(control.w, control.h) * SCALE * 100) / 100;
